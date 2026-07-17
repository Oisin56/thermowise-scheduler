import { createClient } from "@/lib/supabase/server";
import type {
  Crew,
  Job,
  JobEvent,
  PlannerMessage,
  PlannerRule,
  Query,
  Settings,
} from "@/lib/types";

// All reads go through the request-scoped server client, so RLS applies and
// only a logged-in user sees anything.

export async function getJobs(): Promise<Job[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .order("received_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

/** Approved+ jobs — everything except the still-in-inbox 'received' drafts. */
export async function getActiveJobs(): Promise<Job[]> {
  const jobs = await getJobs();
  return jobs.filter((j) => j.status !== "received");
}

/** Drafts awaiting approval in the Inbox. */
export async function getDraftJobs(): Promise<Job[]> {
  const jobs = await getJobs();
  return jobs.filter((j) => j.status === "received");
}

export async function getQueries(): Promise<Query[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("queries")
    .select("*")
    .order("received_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Query[];
}

export async function getJobEvents(jobId: string): Promise<JobEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_events")
    .select("*")
    .eq("job_id", jobId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as JobEvent[];
}

export async function getSettings(): Promise<Settings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .select("*")
    .eq("id", 1)
    .single();
  if (error) throw new Error(error.message);
  return data as Settings;
}

export async function getCrews(): Promise<Crew[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("crews")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Crew[];
}

// ---------------------------------------------------------------------------
// Planner memory (migration 004). All reads tolerate a missing table (return
// empty) so the app keeps working if the migration hasn't been run yet.
// ---------------------------------------------------------------------------

/** Every planner rule (active and inactive) — for the Settings manager. */
export async function getPlannerRules(): Promise<PlannerRule[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("planner_rules")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []) as PlannerRule[];
}

/** Just the active rules — injected into planning calls. */
export async function getActivePlannerRules(): Promise<PlannerRule[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("planner_rules")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []) as PlannerRule[];
}

/** Most recent chat messages (oldest-first) for planner continuity. */
export async function getRecentPlannerMessages(
  limit = 20,
): Promise<PlannerMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("planner_messages")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return ((data ?? []) as PlannerMessage[]).reverse();
}

/** Inbox badge count: unapproved drafts + unresolved queries. */
export async function getInboxCount(): Promise<number> {
  const supabase = await createClient();
  const [drafts, queries] = await Promise.all([
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "received"),
    supabase
      .from("queries")
      .select("id", { count: "exact", head: true })
      .eq("resolved", false),
  ]);
  return (drafts.count ?? 0) + (queries.count ?? 0);
}
