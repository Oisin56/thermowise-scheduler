// Types mirror the columns in supabase/migrations/001_init.sql exactly.

export type JobType =
  | "attic"
  | "walls"
  | "both"
  | "attic_storage"
  | "new_build";

export type JobStatus =
  | "received"
  | "approved"
  | "scheduled"
  | "confirmed"
  | "done"
  | "lost";

export type ConfirmWith = "homeowner" | "contractor";

export type Job = {
  id: string;
  contractor: string | null;
  job_ref: string | null;
  homeowner_name: string | null;
  homeowner_phone: string | null;
  address_text: string | null;
  eircode: string | null;
  lat: number | null;
  lng: number | null;
  job_type: JobType | null;
  area_sqm: number | null;
  house_count: number | null; // dwellings in this allocation (default 1)
  attic_sqm: number | null; // cumulative attic m² across houses
  walls_sqm: number | null; // cumulative walls m² across houses
  est_hours: number | null;
  status: JobStatus;
  confirm_with: ConfirmWith;
  priority_flag: boolean;
  crew_id: string | null;
  received_at: string;
  scheduled_date: string | null;
  scheduled_slot: number | null;
  confirmed_at: string | null;
  completed_at: string | null;
  notes: string | null;
  raw_message: string | null;
  // Batch ingestion (migration 005). Null on single-job emails / manual entry.
  batch_id: string | null;
  batch_source: string | null;
  needs_attention: boolean;
  attention_reason: string | null;
  duplicate_of: string | null;
};

export type Query = {
  id: string;
  summary: string | null;
  raw_message: string | null;
  related_job_id: string | null;
  resolved: boolean;
  received_at: string;
};

export type JobEvent = {
  id: string;
  job_id: string | null;
  event_type: string | null;
  body: string | null;
  created_at: string;
};

export type Crew = {
  id: string;
  name: string;
  base_lat: number | null;
  base_lng: number | null;
  can_pump_walls: boolean;
  active: boolean;
};

export type PlannerRule = {
  id: string;
  rule_text: string;
  active: boolean;
  source: "manual" | "from_chat";
  created_at: string;
};

export type PlannerMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

export type Settings = {
  id: number;
  day_capacity_hours: number;
  rate_attic_sqm_per_hr: number;
  rate_walls_sqm_per_hr: number;
  setup_mins_attic: number;
  setup_mins_walls: number;
  base_lat: number;
  base_lng: number;
};

// ---------------------------------------------------------------------------
// AI extraction contract (used by the inbound pipeline). One email can yield
// MANY jobs (from a spreadsheet/PDF) plus zero-or-more queries, so extraction
// returns arrays. A plain single-job email is just an array of one.
// ---------------------------------------------------------------------------

export type ExtractedJob = {
  summary: string | null;
  contractor: string | null;
  job_ref: string | null;
  homeowner: string | null;
  phone: string | null;
  address: string | null;
  eircode: string | null;
  job_type: JobType | null;
  sqm: number | null;
  house_count: number;
  attic_sqm: number | null;
  walls_sqm: number | null;
  confirm_with: ConfirmWith | null;
  // The model flags rows it couldn't fully resolve; we also flag rows with no
  // address AND no eircode ourselves. Never dropped — surfaced for review.
  needs_attention: boolean;
  attention_reason: string | null;
  // Where this job came from within the source (e.g. the spreadsheet row), so
  // it can be appended to raw_message for full inspectability.
  source_row: string | null;
};

export type ExtractedQuery = {
  summary: string;
  job_ref: string | null; // links the query to an existing job when possible
  is_confirmation: boolean; // "that date works" style reply
};

export type ExtractionBatch = {
  jobs: ExtractedJob[];
  queries: ExtractedQuery[];
};
