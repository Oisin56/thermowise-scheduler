import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractBatch } from "@/lib/anthropic";
import { defaultConfirmWith } from "@/lib/jobs";
import type { ExtractedJob } from "@/lib/types";

export type IngestInput = {
  /** Full "From/Subject/body(+attachment note)" blob stored on every row. */
  storedText: string;
  /** The email body only, fed to extraction as shared context. */
  bodyText: string;
  /** Compact spreadsheet tables parsed from attachments ("" if none). */
  sheetText: string;
  /** PDF attachments passed to Claude as native document input. */
  pdfDocuments: { name: string; base64: string }[];
  /** Attachment filename(s) that produced the rows, for batch_source. */
  sourceName: string | null;
  /** Attachments we couldn't read — each becomes a review query. */
  readErrorNames: string[];
  /** Body contains a Google Sheets link we won't fetch — flag for review. */
  hasGoogleSheetsLink: boolean;
};

export type IngestSummary = {
  jobs_created: number;
  queries_created: number;
  duplicates: number;
  needs_attention: number;
  batch_id: string | null;
};

function dedupeKey(contractor: string | null, ref: string | null): string | null {
  if (!ref || !ref.trim()) return null;
  return `${(contractor ?? "").trim().toLowerCase()}|${ref.trim().toLowerCase()}`;
}

/**
 * Inbound email → inbox pipeline. Extracts every job (single email, or a dozen
 * rows from a spreadsheet/PDF) plus any non-job queries, de-duplicates against
 * existing jobs and pending drafts, and lands everything for human review.
 * Multi-job emails are tagged with a shared batch_id so the inbox can group
 * them; single-job emails get a null batch_id and behave exactly as before.
 * Throws only on a hard DB failure, so the caller's catch can park the email.
 */
export async function ingestInbound(
  supabase: SupabaseClient,
  input: IngestInput,
): Promise<IngestSummary> {
  const summary: IngestSummary = {
    jobs_created: 0,
    queries_created: 0,
    duplicates: 0,
    needs_attention: 0,
    batch_id: null,
  };

  // Guard-rail queries: unreadable attachments + Google Sheets links.
  for (const name of input.readErrorNames) {
    await fileRawQuery(
      supabase,
      `Attachment could not be read: ${name}`,
      `${input.storedText}\n\n(The attachment "${name}" couldn't be parsed automatically — open the original email.)`,
    );
    summary.queries_created += 1;
  }
  if (input.hasGoogleSheetsLink) {
    await fileRawQuery(
      supabase,
      "Contains a Google Sheets link — needs manual review",
      `${input.storedText}\n\n(The email links to a Google Sheet, which isn't fetched automatically. Open it and add the jobs by hand or export to a spreadsheet attachment.)`,
    );
    summary.queries_created += 1;
  }

  const { jobs, queries } = await extractBatch({
    bodyText: input.bodyText,
    sheetText: input.sheetText,
    pdfDocuments: input.pdfDocuments,
  });

  // ---- Non-job messages → queries ----
  for (const q of queries) {
    let relatedJobId: string | null = null;
    if (q.job_ref) {
      const { data: match } = await supabase
        .from("jobs")
        .select("id")
        .eq("job_ref", q.job_ref)
        .limit(1)
        .maybeSingle();
      relatedJobId = match?.id ?? null;
    }
    const { error } = await supabase.from("queries").insert({
      summary: q.summary,
      raw_message: input.storedText,
      related_job_id: relatedJobId,
      resolved: false,
    });
    if (error) throw new Error(error.message);
    summary.queries_created += 1;
  }

  // ---- Jobs → drafts (status 'received') ----
  const isBatch = jobs.length > 1;
  const batchId = isBatch ? randomUUID() : null;
  summary.batch_id = batchId;

  // Existing contractor+ref pairs (any job, including other pending drafts).
  const existing = new Map<string, string>();
  const { data: existingRows } = await supabase
    .from("jobs")
    .select("id, contractor, job_ref")
    .not("job_ref", "is", null);
  for (const r of existingRows ?? []) {
    const k = dedupeKey(r.contractor as string | null, r.job_ref as string | null);
    if (k && !existing.has(k)) existing.set(k, r.id as string);
  }

  // De-dup within this same batch too (first row wins).
  const seenInBatch = new Map<string, string>();

  for (const job of jobs) {
    const key = dedupeKey(job.contractor, job.job_ref);
    let duplicateOf: string | null = null;
    if (key) {
      duplicateOf = existing.get(key) ?? seenInBatch.get(key) ?? null;
    }

    const insertedId = await insertDraft(supabase, job, {
      batchId,
      batchSource: isBatch ? input.sourceName : null,
      storedText: input.storedText,
      duplicateOf,
    });

    if (key && !existing.has(key) && !seenInBatch.has(key)) {
      seenInBatch.set(key, insertedId);
    }
    summary.jobs_created += 1;
    if (duplicateOf) summary.duplicates += 1;
    if (job.needs_attention) summary.needs_attention += 1;
  }

  // Never lose an email: if it produced nothing at all, park it as a query.
  if (
    summary.jobs_created === 0 &&
    summary.queries_created === 0
  ) {
    await fileRawQuery(supabase, "Unread email (nothing extracted)", input.storedText);
    summary.queries_created += 1;
  }

  return summary;
}

async function insertDraft(
  supabase: SupabaseClient,
  job: ExtractedJob,
  opts: {
    batchId: string | null;
    batchSource: string | null;
    storedText: string;
    duplicateOf: string | null;
  },
): Promise<string> {
  const confirmWith =
    job.confirm_with ??
    defaultConfirmWith(job.job_type, job.homeowner, job.phone);

  const areaTotal =
    job.attic_sqm != null || job.walls_sqm != null
      ? (job.attic_sqm ?? 0) + (job.walls_sqm ?? 0)
      : job.sqm;

  // raw_message = the email PLUS this row's source, so the original is always
  // inspectable even for a single row lifted out of a big spreadsheet.
  const rawMessage = job.source_row
    ? `${opts.storedText}\n\n--- Source row ---\n${job.source_row}`
    : opts.storedText;

  const { data, error } = await supabase
    .from("jobs")
    .insert({
      contractor: job.contractor,
      job_ref: job.job_ref,
      homeowner_name: job.homeowner,
      homeowner_phone: job.phone,
      address_text: job.address,
      eircode: job.eircode,
      job_type: job.job_type,
      house_count: job.house_count ?? 1,
      attic_sqm: job.attic_sqm,
      walls_sqm: job.walls_sqm,
      area_sqm: areaTotal,
      confirm_with: confirmWith,
      status: "received",
      raw_message: rawMessage,
      batch_id: opts.batchId,
      batch_source: opts.batchSource,
      needs_attention: job.needs_attention,
      attention_reason: job.attention_reason,
      duplicate_of: opts.duplicateOf,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data!.id as string;
}

/** Store an email as a plain query without AI — used as a no-loss fallback. */
export async function fileRawQuery(
  supabase: SupabaseClient,
  summary: string,
  text: string,
): Promise<void> {
  await supabase.from("queries").insert({
    summary,
    raw_message: text,
    resolved: false,
  });
}
