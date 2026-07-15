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
// Areas + hour estimates
//
// A job can cover several houses, with cumulative attic and/or walls areas.
// est_hours = attic_m²/atticRate + walls_m²/wallsRate + setup×houses.
// New builds are estimated the same way (so they can be scheduled normally);
// if a new build has no areas, its hours are entered manually.
// ---------------------------------------------------------------------------

export type AreaFields = {
  job_type: JobType | null;
  area_sqm?: number | null;
  attic_sqm?: number | null;
  walls_sqm?: number | null;
  house_count?: number | null;
};

/** Resolve the attic and walls areas, falling back to the legacy area_sqm. */
export function effectiveAreas(job: AreaFields): {
  attic: number;
  walls: number;
} {
  const explicitAttic = job.attic_sqm ?? null;
  const explicitWalls = job.walls_sqm ?? null;
  if (explicitAttic != null || explicitWalls != null) {
    return { attic: explicitAttic ?? 0, walls: explicitWalls ?? 0 };
  }
  // Legacy rows: split the single area_sqm figure by job type.
  const a = job.area_sqm ?? 0;
  switch (job.job_type) {
    case "walls":
      return { attic: 0, walls: a };
    case "both":
      return { attic: a, walls: a };
    case "attic":
    case "attic_storage":
    case "new_build":
      return { attic: a, walls: 0 };
    default:
      return { attic: 0, walls: 0 };
  }
}

export function houseCount(job: Pick<AreaFields, "house_count">): number {
  const n = job.house_count ?? 1;
  return n >= 1 ? n : 1;
}

export function estimateHours(
  job: AreaFields,
  settings: Settings,
): number | null {
  const { attic, walls } = effectiveAreas(job);
  if (attic <= 0 && walls <= 0) return null;

  const houses = houseCount(job);
  const atticSetup = settings.setup_mins_attic / 60;
  const wallsSetup = settings.setup_mins_walls / 60;

  let hours = 0;
  if (attic > 0) hours += attic / settings.rate_attic_sqm_per_hr + atticSetup * houses;
  if (walls > 0) hours += walls / settings.rate_walls_sqm_per_hr + wallsSetup * houses;

  return Math.round(hours * 10) / 10;
}

/** Estimated whole days a job needs, given the daily capacity. */
export function estimateDays(
  estHours: number | null,
  settings: Settings,
): number {
  if (!estHours || estHours <= 0) return 1;
  return Math.max(1, Math.ceil(estHours / settings.day_capacity_hours));
}

/** Short human summary of the work, e.g. "3 houses · Attic 210 m² · Walls 90 m²". */
export function sizeSummary(job: AreaFields): string {
  const { attic, walls } = effectiveAreas(job);
  const parts: string[] = [];
  const houses = houseCount(job);
  if (houses > 1) parts.push(`${houses} houses`);
  if (attic > 0) parts.push(`Attic ${round(attic)} m²`);
  if (walls > 0) parts.push(`Walls ${round(walls)} m²`);
  if (parts.length === 0 && job.area_sqm) parts.push(`${round(job.area_sqm)} m²`);
  return parts.join(" · ");
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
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
