import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import type { ConfirmWith, JobType } from "@/lib/types";

// The strict shape we ask Claude to return. Coordinates are NOT requested —
// geocoding happens later via Mapbox on approval.
export type ExtractionJson = {
  is_job: boolean;
  summary: string | null;
  contractor: string | null;
  job_ref: string | null;
  homeowner: string | null;
  phone: string | null;
  address: string | null;
  eircode: string | null;
  job_type: JobType | null;
  sqm: number | null;
  confirm_with: ConfirmWith | null;
  // Query-only helpers:
  is_confirmation: boolean; // contractor/homeowner "that date works" reply
};

const MODEL = "claude-sonnet-4-6";

const SYSTEM = `You triage emails for Thermowise Insulations, an Irish attic and cavity-wall insulation SUBCONTRACTOR based in Birr, Co. Offaly. Jobs are allocated to them by upstream one-stop-shop contractors (EnergyFirst-type companies).

Classify the email and extract structured data. Respond with ONLY valid JSON — no markdown fences, no preamble, no commentary.

Return exactly this shape:
{
  "is_job": true | false,
  "summary": "one short line describing the email",
  "contractor": "sending company name or null",
  "job_ref": "the sender's job reference or null",
  "homeowner": "homeowner full name or null",
  "phone": "homeowner phone or null",
  "address": "full postal address of the property or null",
  "eircode": "Irish eircode or null",
  "job_type": "attic" | "walls" | "both" | "attic_storage" | "new_build" | null,
  "sqm": number or null,
  "confirm_with": "homeowner" | "contractor",
  "is_confirmation": true | false
}

Rules:
- is_job is true ONLY when the email allocates a NEW job. Chasers, follow-ups, questions, and replies about EXISTING jobs are NOT jobs (is_job false) — file them as queries.
- job_type: "both" means attic + cavity walls; "new_build" for new-build sites; "attic_storage" for attic jobs that keep a floored storage area. Choose null if unclear.
- sqm: the primary area figure in square metres, as a plain number.
- confirm_with: suggest "contractor" for new_build jobs or when there is no homeowner contact; otherwise "homeowner".
- is_confirmation: true only when the email is someone confirming that a proposed date/appointment works (e.g. "that date suits", "yes go ahead"). Otherwise false.
- Do NOT invent coordinates. Do NOT output anything except the JSON object.`;

export async function extractEmail(text: string): Promise<ExtractionJson> {
  const client = new Anthropic({ apiKey: env.anthropicApiKey });

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: SYSTEM,
    messages: [{ role: "user", content: `EMAIL:\n${text}` }],
  });

  const raw = msg.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();

  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();

  let parsed: Partial<ExtractionJson>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(
      "The AI reply wasn't valid JSON. Please try extracting again.",
    );
  }

  // Normalise into a fully-shaped object with safe fallbacks.
  return {
    is_job: Boolean(parsed.is_job),
    summary: strOrNull(parsed.summary),
    contractor: strOrNull(parsed.contractor),
    job_ref: strOrNull(parsed.job_ref),
    homeowner: strOrNull(parsed.homeowner),
    phone: strOrNull(parsed.phone),
    address: strOrNull(parsed.address),
    eircode: strOrNull(parsed.eircode),
    job_type: normaliseType(parsed.job_type),
    sqm: numOrNull(parsed.sqm),
    confirm_with: parsed.confirm_with === "contractor" ? "contractor" : "homeowner",
    is_confirmation: Boolean(parsed.is_confirmation),
  };
}

function strOrNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s === "" || s.toLowerCase() === "null" ? null : s;
}

function numOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[^\d.]/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

const VALID_TYPES: JobType[] = [
  "attic",
  "walls",
  "both",
  "attic_storage",
  "new_build",
];

function normaliseType(v: unknown): JobType | null {
  return typeof v === "string" && VALID_TYPES.includes(v as JobType)
    ? (v as JobType)
    : null;
}
