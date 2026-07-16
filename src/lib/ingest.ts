import type { SupabaseClient } from "@supabase/supabase-js";
import { extractEmail } from "@/lib/anthropic";
import { defaultConfirmWith } from "@/lib/jobs";

export type IngestResult =
  | { kind: "draft" }
  | { kind: "query"; matched_job: boolean; is_confirmation: boolean };

/**
 * The single email → inbox pipeline, shared by the manual paste box and the
 * CloudMailin inbound webhook. Classifies the email with Claude and lands it as a
 * DRAFT job (status 'received', never auto-approved) or as a query. Keeps the
 * full raw message. Throws if extraction fails so the caller can decide how to
 * recover.
 */
export async function ingestEmail(
  supabase: SupabaseClient,
  text: string,
): Promise<IngestResult> {
  const extracted = await extractEmail(text);

  // ---- Non-job email → file as a query ----
  if (!extracted.is_job) {
    let relatedJobId: string | null = null;
    if (extracted.job_ref) {
      const { data: match } = await supabase
        .from("jobs")
        .select("id")
        .eq("job_ref", extracted.job_ref)
        .limit(1)
        .maybeSingle();
      relatedJobId = match?.id ?? null;
    }

    const { error } = await supabase.from("queries").insert({
      summary: extracted.summary ?? "Query",
      raw_message: text,
      related_job_id: relatedJobId,
      resolved: false,
    });
    if (error) throw new Error(error.message);

    return {
      kind: "query",
      matched_job: Boolean(relatedJobId),
      is_confirmation: extracted.is_confirmation,
    };
  }

  // ---- Job email → land as a DRAFT awaiting human approval ----
  const confirmWith =
    extracted.confirm_with ??
    defaultConfirmWith(extracted.job_type, extracted.homeowner, extracted.phone);

  const atticSqm = extracted.attic_sqm;
  const wallsSqm = extracted.walls_sqm;
  const areaTotal =
    atticSqm != null || wallsSqm != null
      ? (atticSqm ?? 0) + (wallsSqm ?? 0)
      : extracted.sqm;

  const { error } = await supabase.from("jobs").insert({
    contractor: extracted.contractor,
    job_ref: extracted.job_ref,
    homeowner_name: extracted.homeowner,
    homeowner_phone: extracted.phone,
    address_text: extracted.address,
    eircode: extracted.eircode,
    job_type: extracted.job_type,
    house_count: extracted.house_count ?? 1,
    attic_sqm: atticSqm,
    walls_sqm: wallsSqm,
    area_sqm: areaTotal,
    confirm_with: confirmWith,
    status: "received", // draft — never auto-approved
    raw_message: text,
  });
  if (error) throw new Error(error.message);

  return { kind: "draft" };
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
