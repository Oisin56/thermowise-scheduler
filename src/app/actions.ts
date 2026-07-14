"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getJobEvents, getSettings } from "@/lib/data";
import type { JobEvent } from "@/lib/types";
import { geocode } from "@/lib/mapbox";
import {
  defaultConfirmWith,
  estimateHours,
} from "@/lib/jobs";
import type { ConfirmWith, JobStatus, JobType } from "@/lib/types";

// Revalidate every screen that shows job data after a change.
function revalidateAll() {
  revalidatePath("/inbox");
  revalidatePath("/jobs");
  revalidatePath("/map");
  revalidatePath("/calendar");
}

export async function fetchJobEvents(jobId: string): Promise<JobEvent[]> {
  return getJobEvents(jobId);
}

async function logEvent(
  jobId: string,
  eventType: string,
  body: string,
): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("job_events")
    .insert({ job_id: jobId, event_type: eventType, body });
}

// ---------------------------------------------------------------------------
// Inbox: approve / discard drafts, resolve queries
// ---------------------------------------------------------------------------

export async function approveDraft(jobId: string) {
  const supabase = await createClient();
  const { data: job, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("id", jobId)
    .single();
  if (error || !job) throw new Error(error?.message ?? "Job not found");

  // Geocode on approval (Mapbox, biased to Ireland). Non-fatal if it fails.
  const geo = await geocode(job.address_text, job.eircode);

  const settings = await getSettings();
  const est =
    job.est_hours ??
    estimateHours(job.job_type as JobType | null, job.area_sqm, settings);

  const { error: upErr } = await supabase
    .from("jobs")
    .update({
      status: "approved",
      lat: geo?.lat ?? job.lat,
      lng: geo?.lng ?? job.lng,
      est_hours: est,
    })
    .eq("id", jobId);
  if (upErr) throw new Error(upErr.message);

  await logEvent(
    jobId,
    "status_change",
    geo
      ? "Approved and geocoded from the inbox."
      : "Approved from the inbox (couldn't geocode automatically — drop the pin on the map).",
  );
  revalidateAll();
}

export async function discardDraft(jobId: string) {
  const supabase = await createClient();
  // Remove the draft entirely — it was never a real job.
  await supabase.from("job_events").delete().eq("job_id", jobId);
  const { error } = await supabase.from("jobs").delete().eq("id", jobId);
  if (error) throw new Error(error.message);
  revalidateAll();
}

export async function resolveQuery(queryId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("queries")
    .update({ resolved: true })
    .eq("id", queryId);
  if (error) throw new Error(error.message);
  revalidatePath("/inbox");
}

// Contractor "date works for us" reply → one-tap mark the linked job confirmed.
export async function confirmFromQuery(queryId: string, jobId: string) {
  const supabase = await createClient();
  await supabase
    .from("jobs")
    .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
    .eq("id", jobId);
  await supabase.from("queries").update({ resolved: true }).eq("id", queryId);
  await logEvent(jobId, "status_change", "Confirmed from a contractor reply.");
  revalidateAll();
}

// ---------------------------------------------------------------------------
// Manual job entry (phone-call jobs)
// ---------------------------------------------------------------------------

export async function addManualJob(formData: FormData) {
  const supabase = await createClient();
  const settings = await getSettings();

  const contractor = str(formData, "contractor");
  const job_ref = str(formData, "job_ref");
  const homeowner_name = str(formData, "homeowner_name");
  const homeowner_phone = str(formData, "homeowner_phone");
  const address_text = str(formData, "address_text");
  const eircode = str(formData, "eircode");
  const job_type = (str(formData, "job_type") ?? "attic") as JobType;
  const area_sqm = num(formData, "area_sqm");
  const manualHours = num(formData, "est_hours");

  const est =
    job_type === "new_build"
      ? manualHours
      : estimateHours(job_type, area_sqm, settings);

  const confirm_with = defaultConfirmWith(
    job_type,
    homeowner_name,
    homeowner_phone,
  );

  const geo = await geocode(address_text, eircode);

  const { data, error } = await supabase
    .from("jobs")
    .insert({
      contractor,
      job_ref,
      homeowner_name,
      homeowner_phone,
      address_text,
      eircode,
      job_type,
      area_sqm,
      est_hours: est,
      confirm_with,
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      // Phone jobs are entered by the owner, so they start approved (on the map).
      status: "approved",
      raw_message: "Entered manually (phone call).",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  if (data?.id) {
    await logEvent(data.id, "note", "Job created manually from a phone call.");
  }
  revalidateAll();
}

// ---------------------------------------------------------------------------
// Job detail panel: edit, priority, schedule, status, contact, pin
// ---------------------------------------------------------------------------

export async function updateJob(jobId: string, formData: FormData) {
  const supabase = await createClient();
  const settings = await getSettings();

  const job_type = (str(formData, "job_type") ?? "attic") as JobType;
  const area_sqm = num(formData, "area_sqm");
  const manualHours = num(formData, "est_hours");
  const est =
    job_type === "new_build"
      ? manualHours
      : estimateHours(job_type, area_sqm, settings);

  const { error } = await supabase
    .from("jobs")
    .update({
      contractor: str(formData, "contractor"),
      job_ref: str(formData, "job_ref"),
      homeowner_name: str(formData, "homeowner_name"),
      homeowner_phone: str(formData, "homeowner_phone"),
      address_text: str(formData, "address_text"),
      eircode: str(formData, "eircode"),
      job_type,
      area_sqm,
      est_hours: est,
      confirm_with: (str(formData, "confirm_with") ??
        "homeowner") as ConfirmWith,
      notes: str(formData, "notes"),
    })
    .eq("id", jobId);
  if (error) throw new Error(error.message);
  revalidateAll();
}

export async function togglePriority(jobId: string, next: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .update({ priority_flag: next })
    .eq("id", jobId);
  if (error) throw new Error(error.message);
  await logEvent(
    jobId,
    "note",
    next ? "Marked as priority." : "Priority removed.",
  );
  revalidateAll();
}

export async function scheduleJob(jobId: string, date: string) {
  if (!date) throw new Error("Pick a date first.");
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("status")
    .eq("id", jobId)
    .single();
  const wasScheduled =
    job?.status === "scheduled" || job?.status === "confirmed";

  const { error } = await supabase
    .from("jobs")
    .update({ scheduled_date: date, status: "scheduled" })
    .eq("id", jobId);
  if (error) throw new Error(error.message);

  await logEvent(
    jobId,
    "status_change",
    wasScheduled ? `Rescheduled to ${date}.` : `Scheduled for ${date}.`,
  );
  revalidateAll();
}

export async function setStatus(jobId: string, status: JobStatus) {
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status };
  if (status === "confirmed") patch.confirmed_at = new Date().toISOString();
  if (status === "done") patch.completed_at = new Date().toISOString();

  const { error } = await supabase.from("jobs").update(patch).eq("id", jobId);
  if (error) throw new Error(error.message);
  await logEvent(jobId, "status_change", `Marked ${status}.`);
  revalidateAll();
}

export async function updatePin(jobId: string, lat: number, lng: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .update({ lat, lng })
    .eq("id", jobId);
  if (error) throw new Error(error.message);
  await logEvent(jobId, "note", "Map pin location corrected by hand.");
  revalidateAll();
}

// Logs that the owner reached out; called by the tel:/sms:/mailto: buttons.
export async function logContact(jobId: string, kind: "call" | "sms" | "email") {
  const labels = {
    call: "Called the homeowner.",
    sms: "Texted the homeowner.",
    email: "Emailed the contractor.",
  } as const;
  const type = kind === "email" ? "note" : kind === "call" ? "call" : "note";
  await logEvent(jobId, type, labels[kind]);
  revalidatePath("/jobs");
}

// ---------------------------------------------------------------------------
// Settings + crews
// ---------------------------------------------------------------------------

export async function updateSettings(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("settings")
    .update({
      day_capacity_hours: num(formData, "day_capacity_hours") ?? 8,
      rate_attic_sqm_per_hr: num(formData, "rate_attic_sqm_per_hr") ?? 40,
      rate_walls_sqm_per_hr: num(formData, "rate_walls_sqm_per_hr") ?? 25,
      setup_mins_attic: num(formData, "setup_mins_attic") ?? 30,
      setup_mins_walls: num(formData, "setup_mins_walls") ?? 45,
      base_lat: num(formData, "base_lat") ?? 53.093,
      base_lng: num(formData, "base_lng") ?? -7.913,
    })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
  revalidatePath("/map");
}

export async function addCrew(formData: FormData) {
  const supabase = await createClient();
  const name = str(formData, "name");
  if (!name) throw new Error("Give the crew a name.");
  const { error } = await supabase.from("crews").insert({
    name,
    can_pump_walls: formData.get("can_pump_walls") === "on",
    active: true,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}

// ---------------------------------------------------------------------------
// small form helpers
// ---------------------------------------------------------------------------

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

function num(fd: FormData, key: string): number | null {
  const v = fd.get(key);
  if (v == null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
