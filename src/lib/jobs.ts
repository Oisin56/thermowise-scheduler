import type { Job, JobType, Settings } from "@/lib/types";

// ---------------------------------------------------------------------------
// Age — computed from received_at at read time, never stored (per CLAUDE.md).
// ---------------------------------------------------------------------------

export type AgeBucket = "green" | "orange" | "red";

const DAY_MS = 86_400_000;

export function ageDays(job: Pick<Job, "received_at">): number {
  return Math.floor((Date.now() - new Date(job.received_at).getTime()) / DAY_MS);
}

/** green < 14 days, orange 14–41, red 42+. */
export function ageBucket(job: Pick<Job, "received_at">): AgeBucket {
  const a = ageDays(job);
  if (a >= 42) return "red";
  if (a >= 14) return "orange";
  return "green";
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

const TYPE_LABELS: Record<JobType, string> = {
  attic: "Attic",
  walls: "Walls",
  both: "Attic + Walls",
  attic_storage: "Attic (storage)",
  new_build: "New build",
};

export function typeLabel(type: JobType | null): string {
  if (!type) return "—";
  return TYPE_LABELS[type] ?? type;
}

/** First line of the address is the closest thing we have to a "town". */
export function townLabel(job: Pick<Job, "address_text" | "eircode">): string {
  const addr = (job.address_text ?? "").trim();
  if (!addr) return job.eircode?.trim() || "Unknown";
  // Use the most specific meaningful part of the address for a short label.
  const parts = addr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts[parts.length - 1] || parts[0] || "Unknown";
}

// ---------------------------------------------------------------------------
// est_hours = area_sqm / rate + setup, per type. 'both' sums both.
// new_build is manual and returns null (excluded from auto-estimates).
// ---------------------------------------------------------------------------

export function estimateHours(
  type: JobType | null,
  areaSqm: number | null,
  settings: Settings,
): number | null {
  if (type === "new_build") return null; // manual entry only
  if (areaSqm == null || areaSqm <= 0) return null;

  const atticSetup = settings.setup_mins_attic / 60;
  const wallsSetup = settings.setup_mins_walls / 60;
  const atticRate = settings.rate_attic_sqm_per_hr;
  const wallsRate = settings.rate_walls_sqm_per_hr;

  let hours = 0;
  switch (type) {
    case "attic":
    case "attic_storage":
      hours = areaSqm / atticRate + atticSetup;
      break;
    case "walls":
      hours = areaSqm / wallsRate + wallsSetup;
      break;
    case "both":
      hours =
        areaSqm / atticRate + atticSetup + areaSqm / wallsRate + wallsSetup;
      break;
    default:
      return null;
  }
  return Math.round(hours * 10) / 10;
}

// ---------------------------------------------------------------------------
// confirm_with default: 'homeowner', but 'contractor' when the job is a
// new_build OR there's no homeowner to contact. Always user-overridable.
// ---------------------------------------------------------------------------

export function defaultConfirmWith(
  type: JobType | null,
  homeownerName: string | null,
  homeownerPhone: string | null,
): "homeowner" | "contractor" {
  if (type === "new_build") return "contractor";
  if (!homeownerName?.trim() && !homeownerPhone?.trim()) return "contractor";
  return "homeowner";
}

// ---------------------------------------------------------------------------
// Sorting: starred first everywhere; then unscheduled oldest-first.
// ---------------------------------------------------------------------------

export function isScheduledStatus(status: Job["status"]): boolean {
  return (
    status === "scheduled" || status === "confirmed" || status === "done"
  );
}

export function sortJobs(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => {
    // 1. starred first
    if (a.priority_flag !== b.priority_flag) return a.priority_flag ? -1 : 1;
    // 2. unscheduled before scheduled
    const aSched = isScheduledStatus(a.status);
    const bSched = isScheduledStatus(b.status);
    if (aSched !== bSched) return aSched ? 1 : -1;
    // 3. oldest first (largest age / earliest received_at)
    return (
      new Date(a.received_at).getTime() - new Date(b.received_at).getTime()
    );
  });
}
