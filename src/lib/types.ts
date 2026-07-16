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

// Shape returned by the AI extraction contract (used by the inbound pipeline).
export type ExtractionResult = {
  is_job: boolean;
  summary: string | null;
  contractor: string | null;
  job_ref: string | null;
  homeowner: string | null;
  phone: string | null;
  address: string | null;
  town: string | null;
  eircode: string | null;
  job_type: JobType | null;
  sqm: number | null;
  house_count: number | null;
  attic_sqm: number | null;
  walls_sqm: number | null;
  confirm_with: ConfirmWith | null;
};
