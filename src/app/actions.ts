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
  const est = job.est_hours ?? estimateHours(job, settings);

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

// Approve every CLEAN draft in a batch — skips rows flagged needs_attention or
// already in the system (duplicate_of). Each approved row is geocoded as usual.
export async function approveBatch(
  batchId: string,
): Promise<{ approved: number; skipped: number }> {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("batch_id", batchId)
    .eq("status", "received");
  if (error) throw new Error(error.message);

  const settings = await getSettings();
  let approved = 0;
  let skipped = 0;

  for (const job of rows ?? []) {
    if (job.duplicate_of || job.needs_attention) {
      skipped += 1;
      continue;
    }
    const geo = await geocode(job.address_text, job.eircode);
    const est = job.est_hours ?? estimateHours(job, settings);
    const { error: upErr } = await supabase
      .from("jobs")
      .update({
        status: "approved",
        lat: geo?.lat ?? job.lat,
        lng: geo?.lng ?? job.lng,
        est_hours: est,
      })
      .eq("id", job.id);
    if (upErr) continue;
    await logEvent(
      job.id,
      "status_change",
      geo
        ? "Approved from a batch and geocoded."
        : "Approved from a batch (couldn't geocode — drop the pin on the map).",
    );
    approved += 1;
  }

  revalidateAll();
  return { approved, skipped };
}

// Discard all remaining drafts in a batch (already-approved rows are left).
export async function discardBatch(
  batchId: string,
): Promise<{ discarded: number }> {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("jobs")
    .select("id")
    .eq("batch_id", batchId)
    .eq("status", "received");
  const ids = (rows ?? []).map((r) => r.id);
  if (ids.length === 0) return { discarded: 0 };

  await supabase.from("job_events").delete().in("job_id", ids);
  const { error } = await supabase.from("jobs").delete().in("id", ids);
  if (error) throw new Error(error.message);
  revalidateAll();
  return { discarded: ids.length };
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

// Permanently delete all resolved (archived) queries.
export async function clearQueryArchive(): Promise<{ cleared: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("queries")
    .delete()
    .eq("resolved", true)
    .select("id");
  if (error) throw new Error(error.message);
  revalidatePath("/inbox");
  return { cleared: data?.length ?? 0 };
}

// Permanently delete archived jobs (done + lost) and their event history.
export async function clearJobArchive(): Promise<{ cleared: number }> {
  const supabase = await createClient();
  const { data: archived, error: selErr } = await supabase
    .from("jobs")
    .select("id")
    .in("status", ["done", "lost"]);
  if (selErr) throw new Error(selErr.message);

  const ids = (archived ?? []).map((j) => j.id);
  if (ids.length === 0) return { cleared: 0 };

  await supabase.from("job_events").delete().in("job_id", ids);
  const { error } = await supabase.from("jobs").delete().in("id", ids);
  if (error) throw new Error(error.message);

  revalidateAll();
  return { cleared: ids.length };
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
  const house_count = num(formData, "house_count") ?? 1;
  const attic_sqm = num(formData, "attic_sqm");
  const walls_sqm = num(formData, "walls_sqm");
  const manualHours = num(formData, "est_hours");
  const area_sqm = totalArea(attic_sqm, walls_sqm);

  const auto = estimateHours(
    { job_type, attic_sqm, walls_sqm, area_sqm, house_count },
    settings,
  );
  const est = manualHours ?? auto;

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
      house_count,
      attic_sqm,
      walls_sqm,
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
  const house_count = num(formData, "house_count") ?? 1;
  const attic_sqm = num(formData, "attic_sqm");
  const walls_sqm = num(formData, "walls_sqm");
  const manualHours = num(formData, "est_hours");
  const area_sqm = totalArea(attic_sqm, walls_sqm);
  const auto = estimateHours(
    { job_type, attic_sqm, walls_sqm, area_sqm, house_count },
    settings,
  );
  const est = manualHours ?? auto;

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
      house_count,
      attic_sqm,
      walls_sqm,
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

export type ApplyAssignment = {
  id: string;
  date: string;
  crew_id: string | null;
};

// Commit a plan proposed by the AI planner. Sets each job to 'scheduled' and
// logs an event. Confirmed jobs are never touched.
export async function applyPlan(
  assignments: ApplyAssignment[],
): Promise<{ scheduled: number }> {
  const supabase = await createClient();
  let scheduled = 0;

  for (const a of assignments) {
    if (!a?.id || !a?.date) continue;
    const { data: job } = await supabase
      .from("jobs")
      .select("status")
      .eq("id", a.id)
      .single();
    if (!job || job.status === "confirmed" || job.status === "done") continue;

    const patch: Record<string, unknown> = {
      scheduled_date: a.date,
      status: "scheduled",
    };
    if (a.crew_id) patch.crew_id = a.crew_id;

    const { error } = await supabase.from("jobs").update(patch).eq("id", a.id);
    if (error) continue;
    await logEvent(a.id, "status_change", `Scheduled for ${a.date} by the planner.`);
    scheduled += 1;
  }

  revalidateAll();
  return { scheduled };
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

// Re-run geocoding from the job's current address/eircode. Handy when the
// saved pin is wrong (or after editing the address).
export async function regeocodeJob(
  jobId: string,
): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data: job, error } = await supabase
    .from("jobs")
    .select("address_text, eircode")
    .eq("id", jobId)
    .single();
  if (error || !job) throw new Error(error?.message ?? "Job not found");

  const geo = await geocode(job.address_text, job.eircode);
  if (!geo) {
    return {
      ok: false,
      message:
        "Couldn't find that address automatically. Drag the pin to the right spot instead.",
    };
  }

  const { error: upErr } = await supabase
    .from("jobs")
    .update({ lat: geo.lat, lng: geo.lng })
    .eq("id", jobId);
  if (upErr) throw new Error(upErr.message);

  await logEvent(jobId, "note", "Pin re-located from the address.");
  revalidateAll();
  return { ok: true, message: "Pin updated from the address." };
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
// Planner rules (standing preferences, migration 004)
// ---------------------------------------------------------------------------

function revalidatePlanner() {
  revalidatePath("/settings");
  revalidatePath("/map");
}

export async function addPlannerRule(formData: FormData) {
  const rule_text = str(formData, "rule_text");
  if (!rule_text) throw new Error("Type a rule first.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("planner_rules")
    .insert({ rule_text, source: "manual", active: true });
  if (error) throw new Error(error.message);
  revalidatePlanner();
}

// Called from the planner chat when the owner accepts a captured preference.
export async function saveRuleFromChat(text: string): Promise<void> {
  const rule_text = text.trim();
  if (!rule_text) throw new Error("Empty rule.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("planner_rules")
    .insert({ rule_text, source: "from_chat", active: true });
  if (error) throw new Error(error.message);
  revalidatePlanner();
}

export async function updatePlannerRule(id: string, text: string) {
  const rule_text = text.trim();
  if (!rule_text) throw new Error("Rule can't be empty.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("planner_rules")
    .update({ rule_text })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePlanner();
}

export async function togglePlannerRule(id: string, active: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("planner_rules")
    .update({ active })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePlanner();
}

export async function deletePlannerRule(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("planner_rules").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePlanner();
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

// Total area kept in sync with the attic/walls breakdown (for reference and
// backward compatibility with the legacy area_sqm column).
function totalArea(attic: number | null, walls: number | null): number | null {
  if (attic == null && walls == null) return null;
  return (attic ?? 0) + (walls ?? 0);
}
