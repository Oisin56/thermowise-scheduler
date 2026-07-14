"use client";

import type { Crew, Job } from "@/lib/types";
import { sortJobs, townLabel, typeLabel } from "@/lib/jobs";
import { StatusChip, NewBuildBadge } from "@/components/Chips";
import { JobPanelProvider, useJobPanel } from "@/components/job-panel/JobPanelProvider";

function JobList({ jobs }: { jobs: Job[] }) {
  const { openJob } = useJobPanel();
  const sorted = sortJobs(jobs);

  if (sorted.length === 0) {
    return (
      <div className="card empty">
        No jobs yet. Approve one from the Inbox, or add a phone-call job there.
      </div>
    );
  }

  return (
    <div>
      {sorted.map((job) => (
        <button
          key={job.id}
          className="job-row"
          onClick={() => openJob(job.id)}
          type="button"
        >
          <div className="town">
            {job.priority_flag && <span className="star">★</span>}
            {townLabel(job)}
          </div>
          <div className="meta">
            {typeLabel(job.job_type)}
            {job.area_sqm != null ? ` · ${job.area_sqm} m²` : ""} ·{" "}
            {job.contractor ?? "—"} · ref {job.job_ref ?? "—"} ·{" "}
            {job.homeowner_name ?? "—"}
          </div>
          <NewBuildBadge job={job} />
          <StatusChip job={job} />
        </button>
      ))}
    </div>
  );
}

export function JobsClient({ jobs, crews }: { jobs: Job[]; crews: Crew[] }) {
  return (
    <JobPanelProvider jobs={jobs} crews={crews}>
      <JobList jobs={jobs} />
    </JobPanelProvider>
  );
}
