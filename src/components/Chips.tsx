import type { Job } from "@/lib/types";
import { ageBucket, ageDays } from "@/lib/jobs";
import { fmtDate } from "@/lib/format";

export function AgeChip({ job }: { job: Job }) {
  const bucket = ageBucket(job);
  return (
    <span className={`chip age-${bucket}`}>
      <span className="sw" />
      waiting {ageDays(job)}d
    </span>
  );
}

/** The single status projection used in lists and the detail panel. */
export function StatusChip({ job }: { job: Job }) {
  switch (job.status) {
    case "approved":
      return <AgeChip job={job} />;
    case "scheduled":
      return (
        <span className="chip st st-scheduled">
          Scheduled {fmtDate(job.scheduled_date)} — awaiting confirmation
        </span>
      );
    case "confirmed":
      return (
        <span className="chip st st-confirmed">
          Confirmed {fmtDate(job.scheduled_date)}
        </span>
      );
    case "done":
      return <span className="chip st st-done">Done</span>;
    case "lost":
      return <span className="chip st st-lost">Lost</span>;
    case "received":
      return <span className="chip st">Draft — needs review</span>;
    default:
      return null;
  }
}

export function NewBuildBadge({ job }: { job: Job }) {
  if (job.job_type !== "new_build") return null;
  return <span className="badge-newbuild">New build</span>;
}
