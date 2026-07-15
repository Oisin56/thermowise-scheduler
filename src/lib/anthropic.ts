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
  house_count: number; // number of houses in the allocation (1 unless stated)
  attic_sqm: number | null; // cumulative attic m² across all houses
  walls_sqm: number | null; // cumulative walls m² across all houses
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
  "house_count": number,
  "attic_sqm": number or null,
  "walls_sqm": number or null,
  "confirm_with": "homeowner" | "contractor",
  "is_confirmation": true | false
}

Rules:
- is_job is true ONLY when the email allocates a NEW job. Chasers, follow-ups, questions, and replies about EXISTING jobs are NOT jobs (is_job false) — file them as queries.
- job_type: "both" means attic + cavity walls; "new_build" for new-build sites; "attic_storage" for attic jobs that keep a floored storage area. Choose null if unclear.
- house_count: some allocations cover MULTIPLE houses/units at once. Set house_count to how many houses are covered (default 1 if not stated). A whole estate or "10 units" means house_count = 10.
- attic_sqm / walls_sqm: the CUMULATIVE area in square metres across ALL the houses for that element (attic and cavity walls respectively). If only a single combined figure is given, put it under the element the job_type implies (attic for attic/attic_storage/new_build, walls for walls) and leave the other null. For "both", split if possible, otherwise estimate each.
- sqm: the primary/total area figure in square metres (roughly attic_sqm + walls_sqm), for reference. Use null if unknown.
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

  let parsed: Partial<ExtractionJson>;
  try {
    parsed = parseJsonLoose(raw) as unknown as Partial<ExtractionJson>;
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
    house_count: houseCountOrOne(parsed.house_count),
    attic_sqm: numOrNull(parsed.attic_sqm),
    walls_sqm: numOrNull(parsed.walls_sqm),
    confirm_with: parsed.confirm_with === "contractor" ? "contractor" : "homeowner",
    is_confirmation: Boolean(parsed.is_confirmation),
  };
}

// ---------------------------------------------------------------------------
// Planning chat (/api/plan)
// ---------------------------------------------------------------------------

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type PlanAssignment = {
  id: string;
  date: string; // YYYY-MM-DD
  crew_id: string | null;
};

export type PlanResult = {
  reply: string;
  assignments: PlanAssignment[];
};

const PLAN_SYSTEM = `You are the scheduling assistant for Thermowise Insulations, an attic and cavity-wall insulation contractor based in Birr, Co. Offaly, Ireland, working across the midlands.

You are given the current jobs, crews, settings, the existing calendar, and a driving-time table (minutes) between the base and job locations. Propose a schedule.

Hard rules:
- Pack each working day up to (but not over) the crew's daily capacity hours, using each job's est_hours.
- Cluster jobs that are close together (use the drive-time table) to cut driving.
- Jobs with priority_flag = true MUST be scheduled soonest, before age is considered.
- After priority, prefer the OLDEST jobs (highest age_days) first.
- NEVER move or reschedule a job whose status is "confirmed".
- Treat "new_build" jobs like any other job: schedule them normally based on their size, hours and location. (New builds are a large part of the workload.)
- Multi-day jobs: some jobs need more than one day (see est_days) — often multi-house allocations. Set such a job's date to its STARTING weekday and reserve the following consecutive weekdays for it (don't stack other jobs onto days it occupies).
- Weekdays only (Mon–Fri). Don't schedule in the past.
- If there is more than one active crew, assign a crew_id to each job; jobs of type "walls" or "both" may only go to a crew where can_pump_walls is true. With a single crew, use that crew's id.
- Only include a job in "assignments" if you are actually scheduling/moving it.

Respond with ONLY valid JSON — no markdown fences, no preamble:
{"reply": "short, friendly, plain-text explanation of the plan mentioning towns and days", "assignments": [{"id": "job uuid", "date": "YYYY-MM-DD", "crew_id": "crew uuid or null"}]}
"assignments" may be an empty array if the user is only asking a question.`;

export async function planSchedule(
  contextJson: string,
  history: ChatMessage[],
  todayISO: string,
  weekday: string,
): Promise<PlanResult> {
  const client = new Anthropic({ apiKey: env.anthropicApiKey });

  const priorTurns = history.slice(0, -1);
  const latest = history[history.length - 1];
  const userContent = `Today is ${todayISO} (${weekday}).

CONTEXT (jobs, crews, settings, calendar, drive-times in minutes):
${contextJson}

USER REQUEST: ${latest?.content ?? ""}`;

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    system: PLAN_SYSTEM,
    messages: [
      ...priorTurns,
      { role: "user", content: userContent },
      // Prefill the reply with "{" so the model MUST continue as JSON.
      { role: "assistant", content: "{" },
    ],
  });

  const continued = msg.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();
  // Re-add the prefilled opening brace the model was told to continue from.
  const raw = "{" + continued;

  let parsed: Record<string, unknown>;
  try {
    parsed = parseJsonLoose(raw);
  } catch {
    console.error("Planner returned unparseable output:", raw.slice(0, 2000));
    throw new Error(
      "The planner's reply couldn't be read. Try again, or ask it to plan fewer jobs at a time.",
    );
  }

  const assignments: PlanAssignment[] = Array.isArray(parsed.assignments)
    ? parsed.assignments
        .map((a): PlanAssignment | null => {
          const rec = a as Record<string, unknown>;
          const id = typeof rec.id === "string" ? rec.id : null;
          const date = typeof rec.date === "string" ? rec.date : null;
          if (!id || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
          return {
            id,
            date,
            crew_id: typeof rec.crew_id === "string" ? rec.crew_id : null,
          };
        })
        .filter((a): a is PlanAssignment => a !== null)
    : [];

  return {
    reply:
      typeof parsed.reply === "string" ? parsed.reply : "Here's a suggestion.",
    assignments,
  };
}

// Tolerant JSON parse: strips markdown fences and any prose around the object
// by slicing from the first "{" to the last "}".
function parseJsonLoose(raw: string): Record<string, unknown> {
  let s = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    s = s.slice(start, end + 1);
  }
  return JSON.parse(s);
}

function strOrNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s === "" || s.toLowerCase() === "null" ? null : s;
}

function houseCountOrOne(v: unknown): number {
  const n = numOrNull(v);
  return n != null && n >= 1 ? Math.round(n) : 1;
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
