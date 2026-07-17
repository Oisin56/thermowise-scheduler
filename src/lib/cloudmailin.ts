import { createHash } from "crypto";

// Parsing for CloudMailin's "JSON (Normalized)" inbound webhook, kept separate
// from the HTTP route so it can be unit-tested against real captured payloads.
//
// Verified against a real CloudMailin (iCloud-origin) payload: top-level
// `envelope`, `headers` (keys lowercased_with_underscores, e.g. `from`,
// `subject`, `message_id`; repeated headers like `received` are arrays),
// `plain`, `html` (may be null), `reply_plain` (may be null), and `attachments`
// (an array, possibly empty).

export type CloudMailinAttachment = {
  file_name?: string | null;
  content_type?: string | null;
  size?: number | null;
  disposition?: string | null;
  content?: string | null; // base64 (unless offloaded to an attachment store)
  url?: string | null; // present instead of content when using an attachment store
};

export type CloudMailinPayload = {
  envelope?: {
    from?: string | null;
    to?: string | null;
    recipients?: string[] | null;
  } | null;
  // Header values are strings, or arrays of strings for repeated headers.
  headers?: Record<string, string | string[] | null | undefined> | null;
  plain?: string | null;
  html?: string | null;
  reply_plain?: string | null;
  attachments?: CloudMailinAttachment[] | null;
};

// A normalised attachment with its inline content decoded-ready. Structurally
// matches `InboundAttachment` in @/lib/attachments (kept separate so this
// module stays free of the server-only xlsx dependency).
export type ParsedAttachment = {
  name: string;
  contentType: string;
  size: number | null;
  base64: string | null;
  url: string | null;
};

export type ParsedEmail = {
  from: string;
  subject: string;
  bodyText: string;
  /** The "From/Subject/body" blob fed to the AI + stored as raw_message. */
  text: string;
  messageId: string | null;
  /** Message-ID if present, else a stable content hash, for de-duplication. */
  dedupeKey: string;
  attachmentNames: string[];
  hasPdf: boolean;
  /** Full attachments (with inline base64) for the attachment pipeline. */
  attachments: ParsedAttachment[];
};

// Headers may be a string or (for repeated headers) an array; take the first
// non-empty value. Tolerant of unexpected casing just in case.
export function pickHeader(
  headers: CloudMailinPayload["headers"],
  ...names: string[]
): string | null {
  if (!headers) return null;
  for (const name of names) {
    const raw = headers[name] ?? headers[name.toLowerCase()];
    if (raw == null) continue;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function parseCloudMailinEmail(payload: CloudMailinPayload): ParsedEmail {
  const from =
    pickHeader(payload.headers, "from") ??
    payload.envelope?.from ??
    "unknown sender";
  const subject = pickHeader(payload.headers, "subject") ?? "(no subject)";

  const plain = payload.plain?.trim();
  const replyPlain = payload.reply_plain?.trim();
  const html = payload.html;
  const bodyText =
    plain || replyPlain || (html ? stripHtml(html) : "") || "(empty email)";

  // Attachments: normalise into a tidy shape (with inline base64) for the
  // attachment pipeline, and note their names on the stored text.
  const rawAttachments = Array.isArray(payload.attachments)
    ? payload.attachments
    : [];
  const attachments: ParsedAttachment[] = rawAttachments.map((a) => ({
    name: a?.file_name?.trim() || "attachment",
    contentType: (a?.content_type ?? "").trim(),
    size: typeof a?.size === "number" ? a.size : null,
    base64: a?.content ?? null,
    url: a?.url ?? null,
  }));
  const attachmentNames = attachments
    .map((a) => a.name)
    .filter((n) => n && n !== "attachment");
  const hasPdf = attachments.some(
    (a) =>
      a.contentType.toLowerCase().includes("pdf") ||
      a.name.toLowerCase().endsWith(".pdf"),
  );

  let text = `From: ${from}\nSubject: ${subject}\n\n${bodyText}`.trim();
  if (attachmentNames.length > 0) {
    text += `\n\n[Attachments: ${attachmentNames.join(", ")}]`;
  }

  // Prefer Message-ID; else a content hash so retries of a message with no
  // Message-ID are still harmless.
  const messageId = pickHeader(payload.headers, "message_id", "message-id");
  const dedupeKey =
    messageId ??
    "sha256:" +
      createHash("sha256").update(`${from}\n${subject}\n${bodyText}`).digest("hex");

  return {
    from,
    subject,
    bodyText,
    text,
    messageId,
    dedupeKey,
    attachmentNames,
    hasPdf,
    attachments,
  };
}
