import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/server";
import {
  anthropicConfigured,
  env,
  postmarkConfigured,
  serviceRoleConfigured,
  supabaseConfigured,
} from "@/lib/env";
import { fileRawQuery, ingestEmail } from "@/lib/ingest";

// Postmark inbound webhook. Postmark POSTs the parsed email here; we run it
// through the same AI pipeline as the paste box so jobs land as drafts and
// other mail lands as queries. The request is authenticated with a shared
// secret (either ?token=… or HTTP Basic auth password) so randoms can't post.
//
// This route has no logged-in user, so it uses the service-role admin client.

type PostmarkInbound = {
  From?: string;
  FromName?: string;
  FromFull?: { Email?: string; Name?: string };
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  StrippedTextReply?: string;
};

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// Accept the secret from ?token=… or from Basic-auth password (user:secret).
function providedSecret(request: Request): string | null {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (token) return token;

  const auth = request.headers.get("authorization") ?? "";
  if (auth.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(auth.slice(6), "base64").toString("utf8");
      const pass = decoded.includes(":") ? decoded.split(":").slice(1).join(":") : decoded;
      return pass || null;
    } catch {
      return null;
    }
  }
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export async function POST(request: Request) {
  // Guard rails: we require the secret + service role so this is never open.
  if (!supabaseConfigured() || !serviceRoleConfigured()) {
    return NextResponse.json(
      { error: "Supabase service role not configured." },
      { status: 503 },
    );
  }
  if (!postmarkConfigured()) {
    return NextResponse.json(
      { error: "POSTMARK_WEBHOOK_SECRET is not set." },
      { status: 503 },
    );
  }

  const secret = providedSecret(request);
  if (!secret || !safeEqual(secret, env.postmarkWebhookSecret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let payload: PostmarkInbound;
  try {
    payload = (await request.json()) as PostmarkInbound;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const from =
    payload.FromFull?.Email ??
    payload.From ??
    payload.FromName ??
    "unknown sender";
  const subject = payload.Subject ?? "(no subject)";
  const bodyText =
    (payload.TextBody && payload.TextBody.trim()) ||
    (payload.StrippedTextReply && payload.StrippedTextReply.trim()) ||
    (payload.HtmlBody ? stripHtml(payload.HtmlBody) : "");

  const text = `From: ${from}\nSubject: ${subject}\n\n${bodyText}`.trim();

  const supabase = createAdminClient();

  // If the AI key is missing, don't drop the email — file it as a query so the
  // owner still sees it in the inbox.
  if (!anthropicConfigured()) {
    await fileRawQuery(
      supabase,
      `Unread email: ${subject}`,
      text + "\n\n(Filed automatically — set ANTHROPIC_API_KEY to auto-read emails.)",
    );
    return NextResponse.json({ ok: true, kind: "query-no-ai" });
  }

  try {
    const result = await ingestEmail(supabase, text);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    // Never lose an email: park it as a query the owner can read by hand.
    await fileRawQuery(
      supabase,
      `Couldn't auto-read: ${subject}`,
      text +
        `\n\n(Automatic reading failed: ${
          e instanceof Error ? e.message : "unknown error"
        })`,
    );
    return NextResponse.json({ ok: true, kind: "query-fallback" });
  }
}
