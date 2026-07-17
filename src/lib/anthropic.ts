import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import type {
  ExtractedJob,
  ExtractedQuery,
  ExtractionBatch,
  JobType,
} from "@/lib/types";

const MODEL = "claude-sonnet-4-6";

const EXTRACT_SYSTEM = `You triage inbound email for Thermowise Insulations, an Irish attic and cavity-wall insulation SUBCONTRACTOR based in Birr, Co. Offaly. Jobs are allocated to them by upstream one-stop-shop contractors (EnergyFirst-type companies).

You receive one email. It may contain: a single job in the body; MANY jobs in an attached spreadsheet or PDF (a dozen addresses is normal); a non-job message (a question, chaser, or a "that date works" reply); or a mix. Extract every job and every non-job message.

Respond with ONLY valid JSON — no markdown fences, no preamble, no commentary — in exactly this shape:
{
  "jobs": [
    {
      "summary": "one short line describing this job",
      "contractor": "sending/allocating company name or null",
      "job_ref": "the sender's job reference for THIS job or null",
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
      "needs_attention": true | false,
      "attention_reason": "short reason or null",
      "source_row": "the original spreadsheet row / where this came from, or null"
    }
  ],
  "queries": [
    { "summary": "one short line", "job_ref": "related job ref or null", "is_confirmation": true | false }
  ]
}

Rules:
- One job per property/allocation. A spreadsheet with 12 rows of addresses = 12 job objects. A plain single-job email = an array of ONE job. If there are no jobs, "jobs" is [].
- SPREADSHEET COLUMN MAPPING: column headings vary wildly between contractors ("Address"/"Site"/"Property", "Ref"/"Job No"/"Order", "Attic m2"/"Roof"/"Loft area", "Walls"/"Cavity", "Client"/"Customer"/"Homeowner", "Tel"/"Phone/"Mobile", "Eircode"/"Postcode"). Map each column onto the fields above intelligently, per row. Ignore purely administrative columns.
- SHARED CONTEXT: use the email body for details common to all rows (e.g. the contractor/company name, a job-type that applies to the whole sheet) when a row doesn't state it itself.
- house_count: usually 1. A row/email covering an estate or "10 units" sets house_count to that count.
- attic_sqm / walls_sqm: CUMULATIVE m² across the houses for that element. If only one combined figure is given, put it under the element implied by job_type and leave the other null. For "both", split if possible else estimate.
- sqm: the primary/total m² figure (roughly attic_sqm + walls_sqm), else null.
- confirm_with: "contractor" for new_build or when there is no homeowner contact; otherwise "homeowner".
- needs_attention: set true when a row is missing critical data (NO address AND NO eircode), or the data is ambiguous/garbled and a human should look. Put a short attention_reason. NEVER drop such a row — include it with needs_attention true.
- source_row: for spreadsheet/PDF-derived jobs, copy the original row text (or a compact version) so the reviewer can trace it. Null for a single body-only job.
- queries: non-job messages only — questions, chasers, replies about EXISTING jobs. is_confirmation is true only for "that date suits / yes go ahead" style replies. Set job_ref if the message references an existing job.
- Do NOT invent coordinates or data. Output ONLY the JSON object.`;

export async function extractBatch(input: {
  bodyText: string;
  sheetText: string;
  pdfDocuments: { name: string; base64: string }[];
}): Promise<ExtractionBatch> {
  const client = new Anthropic({ apiKey: env.anthropicApiKey });

  const textParts = [`EMAIL BODY:\n${input.bodyText || "(empty body)"}`];
  if (input.sheetText.trim()) {
    textParts.push(
      `SPREADSHEET DATA (parsed from attachments — headings are the contractor's own):\n${input.sheetText}`,
    );
  }
  if (input.pdfDocuments.length > 0) {
    textParts.push(
      `There ${input.pdfDocuments.length === 1 ? "is 1 PDF attachment" : `are ${input.pdfDocuments.length} PDF attachments`} included above as document input(s); extract any jobs from them too.`,
    );
  }

  const content: Anthropic.ContentBlockParam[] = [
    ...input.pdfDocuments.map(
      (pdf): Anthropic.ContentBlockParam => ({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: pdf.base64,
        },
        title: pdf.name,
      }),
    ),
    { type: "text", text: textParts.join("\n\n") },
  ];

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 8192,
    system: EXTRACT_SYSTEM,
    messages: [{ role: "user", content }],
  });

  const raw = msg.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = parseJsonLoose(raw);
  } catch {
    throw new Error(
      "The AI reply wasn't valid JSON. Please try reading this email again.",
    );
  }

  const rawJobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
  const rawQueries = Array.isArray(parsed.queries) ? parsed.queries : [];

  const jobs = rawJobs
    .map((j) => normaliseJob(j as Record<string, unknown>))
    .filter((j): j is ExtractedJob => j !== null);
  const queries = rawQueries
    .map((q) => normaliseQuery(q as Record<string, unknown>))
    .filter((q): q is ExtractedQuery => q !== null);

  return { jobs, queries };
}

function normaliseJob(rec: Record<string, unknown>): ExtractedJob | null {
  if (!rec || typeof rec !== "object") return null;
  const address = strOrNull(rec.address);
  const eircode = strOrNull(rec.eircode);

  // Belt-and-braces: even if the model forgets, a row with no address AND no
  // eircode is always flagged rather than silently accepted.
  let needsAttention = Boolean(rec.needs_attention);
  let attentionReason = strOrNull(rec.attention_reason);
  if (!address && !eircode) {
    needsAttention = true;
    attentionReason = attentionReason ?? "No address or eircode — can't locate the job.";
  }

  return {
    summary: strOrNull(rec.summary),
    contractor: strOrNull(rec.contractor),
    job_ref: strOrNull(rec.job_ref),
    homeowner: strOrNull(rec.homeowner),
    phone: strOrNull(rec.phone),
    address,
    eircode,
    job_type: normaliseType(rec.job_type),
    sqm: numOrNull(rec.sqm),
    house_count: houseCountOrOne(rec.house_count),
    attic_sqm: numOrNull(rec.attic_sqm),
    walls_sqm: numOrNull(rec.walls_sqm),
    confirm_with: rec.confirm_with === "contractor" ? "contractor" : "homeowner",
    needs_attention: needsAttention,
    attention_reason: attentionReason,
    source_row: strOrNull(rec.source_row),
  };
}

function normaliseQuery(rec: Record<string, unknown>): ExtractedQuery | null {
  if (!rec || typeof rec !== "object") return null;
  const summary = strOrNull(rec.summary);
  if (!summary) return null;
  return {
    summary,
    job_ref: strOrNull(rec.job_ref),
    is_confirmation: Boolean(rec.is_confirmation),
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
  suggested_rule: string | null;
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

Standing rules: the owner may set STANDING PREFERENCES (listed at the end of these instructions). You MUST respect every active standing rule — they take precedence over the generic heuristics above. The ONLY things that override a standing rule are: priority_flag jobs going soonest, and NEVER moving a "confirmed" job.

Rule capture: also decide whether the user's latest message states a DURABLE preference worth remembering for the future, versus a one-off instruction.
- Durable (set "suggested_rule" to a concise plain-English rule): e.g. "never book Fridays after 2pm", "always keep Mondays for walls jobs", "leave 30 minutes between town jobs".
- One-off (set "suggested_rule" to null): e.g. "put the Nenagh job on Thursday", "plan next week", general questions.
Do NOT suggest a rule that merely repeats one already listed in the standing rules.

Respond with ONLY valid JSON — no markdown fences, no preamble:
{"reply": "short, friendly, plain-text explanation of the plan mentioning towns and days", "assignments": [{"id": "job uuid", "date": "YYYY-MM-DD", "crew_id": "crew uuid or null"}], "suggested_rule": "a durable preference to remember, or null"}
"assignments" may be an empty array if the user is only asking a question. "suggested_rule" is null unless the message clearly contains a durable preference.`;

export async function planSchedule(
  contextJson: string,
  history: ChatMessage[],
  todayISO: string,
  weekday: string,
  standingRules: string[] = [],
): Promise<PlanResult> {
  const client = new Anthropic({ apiKey: env.anthropicApiKey });

  const rulesBlock =
    standingRules.length > 0
      ? `\n\nOWNER STANDING RULES (active preferences — MUST be respected; they take precedence over the generic heuristics above, but priority_flag and never-moving-confirmed-jobs still override everything):\n${standingRules
          .map((r, i) => `${i + 1}. ${r}`)
          .join("\n")}`
      : `\n\nOWNER STANDING RULES: none set.`;

  const priorTurns = history.slice(0, -1);
  const latest = history[history.length - 1];
  const userContent = `Today is ${todayISO} (${weekday}).

CONTEXT (jobs, crews, settings, calendar, drive-times in minutes):
${contextJson}

USER REQUEST: ${latest?.content ?? ""}`;

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    system: PLAN_SYSTEM + rulesBlock,
    messages: [...priorTurns, { role: "user", content: userContent }],
  });

  const raw = msg.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();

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
    suggested_rule: strOrNull(parsed.suggested_rule),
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
