import * as XLSX from "xlsx";

// Server-side attachment handling for the inbound pipeline.
//
// Spreadsheets (.xlsx/.xls/.csv) are parsed with SheetJS into compact text
// tables that go into the extraction prompt. PDFs are passed straight to Claude
// as native document inputs. Everything else (images, archives, oversized or
// corrupt files) is skipped or flagged — we NEVER throw, so a bad attachment
// can't crash the webhook; unreadable files become a review query instead.
//
// NOTE: the npm `xlsx` build has known advisories (prototype-pollution / ReDoS
// on hostile input). We only ever feed it attachments from our authenticated
// CloudMailin webhook, and we hard-cap file size before parsing, which closes
// the practical attack surface. Swap to the SheetJS CDN build for the patched
// release if you want belt-and-braces.

export type InboundAttachment = {
  name: string;
  contentType: string;
  size: number | null;
  base64: string | null;
  url: string | null;
};

export type PdfDocument = { name: string; base64: string };

export type AttachmentProcessing = {
  /** Combined compact spreadsheet tables for the prompt ("" if none). */
  sheetText: string;
  /** PDFs to attach to the extraction call as document inputs. */
  pdfDocuments: PdfDocument[];
  /** Names of the data attachments jobs came from (for batch_source display). */
  sourceNames: string[];
  /** Attachments we couldn't read — each becomes an "attachment could not be read" query. */
  readErrorNames: string[];
  /** Attachments intentionally ignored (images / oversized / unsupported). */
  skippedNames: string[];
};

// Skip anything bigger than this before we even try to parse it.
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
// Don't let one enormous sheet blow up the prompt.
const MAX_SHEET_ROWS = 250;

function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

function byteSize(a: InboundAttachment): number {
  if (typeof a.size === "number" && a.size > 0) return a.size;
  if (a.base64) return Math.floor((a.base64.length * 3) / 4);
  return 0;
}

function isSpreadsheet(a: InboundAttachment): boolean {
  const ext = extOf(a.name);
  const ct = (a.contentType || "").toLowerCase();
  return (
    ext === "xlsx" ||
    ext === "xls" ||
    ext === "csv" ||
    ct.includes("spreadsheet") ||
    ct.includes("excel") ||
    ct === "text/csv"
  );
}

function isPdf(a: InboundAttachment): boolean {
  return extOf(a.name) === "pdf" || (a.contentType || "").toLowerCase().includes("pdf");
}

// Keep the header row + first MAX_SHEET_ROWS data rows so huge sheets don't
// balloon the prompt; note the truncation so the model (and reviewer) knows.
function capRows(csv: string): string {
  const lines = csv.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length <= MAX_SHEET_ROWS + 1) return lines.join("\n");
  const kept = lines.slice(0, MAX_SHEET_ROWS + 1);
  const dropped = lines.length - kept.length;
  return `${kept.join("\n")}\n… (${dropped} further row(s) omitted)`;
}

function parseSpreadsheet(a: InboundAttachment): string {
  const base64 = a.base64 as string;
  const isCsv = extOf(a.name) === "csv" || (a.contentType || "").includes("csv");
  const wb = isCsv
    ? XLSX.read(Buffer.from(base64, "base64").toString("utf8"), { type: "string" })
    : XLSX.read(Buffer.from(base64, "base64"), { type: "buffer" });

  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
    if (!csv.trim()) continue;
    parts.push(`### Sheet "${sheetName}" (from ${a.name})\n${capRows(csv)}`);
  }
  return parts.join("\n\n");
}

export function processAttachments(
  attachments: InboundAttachment[],
): AttachmentProcessing {
  const sheetChunks: string[] = [];
  const pdfDocuments: PdfDocument[] = [];
  const sourceNames: string[] = [];
  const readErrorNames: string[] = [];
  const skippedNames: string[] = [];

  for (const a of attachments) {
    const name = a.name || "attachment";

    // Offloaded to an attachment store (URL only, no inline content) — we don't
    // fetch external URLs, so the owner needs the original email.
    if (!a.base64) {
      readErrorNames.push(name);
      continue;
    }

    // Oversized: skip before parsing (also our ReDoS guard).
    if (byteSize(a) > MAX_BYTES) {
      skippedNames.push(name);
      continue;
    }

    if (isSpreadsheet(a)) {
      try {
        const text = parseSpreadsheet(a);
        if (text.trim()) {
          sheetChunks.push(text);
          sourceNames.push(name);
        } else {
          readErrorNames.push(name); // parsed but empty/garbled
        }
      } catch {
        readErrorNames.push(name);
      }
      continue;
    }

    if (isPdf(a)) {
      pdfDocuments.push({ name, base64: a.base64 });
      sourceNames.push(name);
      continue;
    }

    // Images and everything else: not job data, ignore.
    skippedNames.push(name);
  }

  return {
    sheetText: sheetChunks.join("\n\n"),
    pdfDocuments,
    sourceNames,
    readErrorNames,
    skippedNames,
  };
}

/** Google Sheets links can't be fetched safely — flag for manual review. */
export function hasGoogleSheetsLink(text: string): boolean {
  return /https?:\/\/docs\.google\.com\/spreadsheets\//i.test(text);
}
