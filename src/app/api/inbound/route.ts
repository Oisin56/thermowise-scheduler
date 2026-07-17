import { NextResponse, after } from "next/server";
import { timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/server";
import {
  anthropicConfigured,
  cloudmailinConfigured,
  env,
  serviceRoleConfigured,
  supabaseConfigured,
} from "@/lib/env";
import { fileRawQuery, ingestInbound } from "@/lib/ingest";
import { parseCloudMailinEmail, type CloudMailinPayload } from "@/lib/cloudmailin";
import { hasGoogleSheetsLink, processAttachments } from "@/lib/attachments";

// CloudMailin inbound webhook. CloudMailin receives email at our address and
// POSTs it here as "JSON (Normalized)": a body of { envelope, headers, plain,
// html, reply_plain, attachments }, with header keys lowercased-and-underscored
// (so `headers.subject`, `headers.message_id`, `headers.from`). We run the body
// through the same AI pipeline as the paste box, so job emails land as drafts
// and everything else lands as a query. Payload parsing lives in
// `@/lib/cloudmailin` so it can be tested against real captured payloads.
//
// Auth is a shared secret on the URL (…/api/inbound?token=SECRET). This route
// has no logged-in user, so it writes with the service-role admin client.
//
// De-duplication: CloudMailin retries on non-2xx, so we record each Message-ID
// in `processed_emails` before doing any work and skip anything we've seen.

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// The secret arrives as ?token=… on the target URL CloudMailin is configured
// with. We don't accept it anywhere else.
function providedSecret(request: Request): string | null {
  return new URL(request.url).searchParams.get("token");
}

export async function POST(request: Request) {
  // Guard rails: we require the secret + service role so this is never open.
  if (!supabaseConfigured() || !serviceRoleConfigured()) {
    return NextResponse.json(
      { error: "Supabase service role not configured." },
      { status: 503 },
    );
  }
  if (!cloudmailinConfigured()) {
    return NextResponse.json(
      { error: "CLOUDMAILIN_WEBHOOK_SECRET is not set." },
      { status: 503 },
    );
  }

  const secret = providedSecret(request);
  if (!secret || !safeEqual(secret, env.cloudmailinWebhookSecret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let payload: CloudMailinPayload;
  try {
    payload = (await request.json()) as CloudMailinPayload;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  // Pull the interesting bits out (defensive parsing lives in @/lib/cloudmailin).
  const { subject, text, bodyText, dedupeKey, attachments } =
    parseCloudMailinEmail(payload);

  const supabase = createAdminClient();

  // Insert-then-check: with ignoreDuplicates, a brand-new key returns the row
  // and a repeat returns nothing. This is atomic, so concurrent retries can't
  // both win. If the dedupe write itself errors we proceed rather than drop the
  // email — a rare double-process is better than a lost job.
  const { data: inserted, error: dedupeErr } = await supabase
    .from("processed_emails")
    .upsert(
      { message_id: dedupeKey },
      { onConflict: "message_id", ignoreDuplicates: true },
    )
    .select("message_id");

  if (!dedupeErr && Array.isArray(inserted) && inserted.length === 0) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  // If the AI key is missing, don't drop the email — file it as a query so the
  // owner still sees it in the inbox. Do it now (there's no AI call to defer).
  if (!anthropicConfigured()) {
    await fileRawQuery(
      supabase,
      `Unread email: ${subject}`,
      text + "\n\n(Filed automatically — set ANTHROPIC_API_KEY to auto-read emails.)",
    );
    return NextResponse.json({ ok: true, kind: "query-no-ai" });
  }

  // Acknowledge immediately, then run the (slow) AI extraction after the
  // response is sent. We've already recorded the Message-ID, so CloudMailin
  // retries are ignored; and any failure still parks the email as a query, so
  // nothing is ever lost.
  after(async () => {
    try {
      // Parse attachments outside the try's AI call so a bad file can't crash
      // the webhook (processAttachments never throws; it flags instead).
      const processed = processAttachments(attachments);
      await ingestInbound(supabase, {
        storedText: text,
        bodyText,
        sheetText: processed.sheetText,
        pdfDocuments: processed.pdfDocuments,
        sourceName: processed.sourceNames.join(", ") || null,
        readErrorNames: processed.readErrorNames,
        hasGoogleSheetsLink: hasGoogleSheetsLink(bodyText),
      });
    } catch (e) {
      await fileRawQuery(
        supabase,
        `Couldn't auto-read: ${subject}`,
        text +
          `\n\n(Automatic reading failed: ${
            e instanceof Error ? e.message : "unknown error"
          })`,
      );
    }
  });

  return NextResponse.json({ ok: true, accepted: true });
}
