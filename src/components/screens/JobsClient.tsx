"use client";

import { useMemo, useState, useTransition } from "react";
import type { Crew, Job, Settings } from "@/lib/types";
import { sortJobs, townLabel, typeLabel, sizeSummary } from "@/lib/jobs";
import { StatusChip, NewBuildBadge } from "@/components/Chips";
import {
  JobPanelProvider,
  useJobPanel,
} from "@/components/job-panel/JobPanelProvider";
import { clearJobArchive } from "@/app/actions";

type Tab = "pending" | "scheduled" | "confirmed" | "archive";

const MONO_COLORS = [
  "#207034",
  "#2f6fe4",
  "#e8871e",
  "#7c5cf0",
  "#0e9488",
  "#c2410c",
];

function monogram(name: string | null | undefined): {
  text: string;
  color: string;
} {
  const clean = (name ?? "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const text = clean
    ? (words.length > 1
        ? words[0][0] + words[1][0]
        : clean.slice(0, 2)
      ).toUpperCase()
    : "?";
  let h = 0;
  for (let i = 0; i < clean.length; i++) h = (h * 31 + clean.charCodeAt(i)) >>> 0;
  return { text, color: MONO_COLORS[h % MONO_COLORS.length] };
}

function JobCard({ job }: { job: Job }) {
  const { openJob } = useJobPanel();
  const { text, color } = monogram(job.contractor ?? job.homeowner_name);
  const size = sizeSummary(job);
  return (
    <button className="review-card" type="button" onClick={() => openJob(job.id)}>
      <span className="mono" style={{ background: color }}>
        {text}
      </span>
      <div className="rc-main">
        <div className="rc-title">
          {job.priority_flag && <span className="star">★</span>}
          {townLabel(job)}
          <NewBuildBadge job={job} />
        </div>
        <div className="rc-sub">
          {job.contractor ?? "Unknown contractor"}
          {job.job_ref ? ` · ref ${job.job_ref}` : ""}
        </div>
        <div className="rc-meta">
          {typeLabel(job.job_type)}
          {size ? ` · ${size}` : ""}
          {job.homeowner_name ? ` · ${job.homeowner_name}` : ""}
        </div>
      </div>
      <div className="rc-side">
        <StatusChip job={job} />
        <span className="rc-chevron" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

function JobGroup({ jobs, empty }: { jobs: Job[]; empty: React.ReactNode }) {
  const sorted = useMemo(() => sortJobs(jobs), [jobs]);
  if (sorted.length === 0) return <>{empty}</>;
  return (
    <div className="review-list">
      {sorted.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <div className="es-title">{title}</div>
      <p>{body}</p>
    </div>
  );
}

function ClearArchiveButton({ count }: { count: number }) {
  const [isPending, startTransition] = useTransition();
  return (
    <button
      className="btn btn-ghost"
      disabled={isPending}
      onClick={() => {
        if (
          !window.confirm(
            `Permanently delete ${count} archived job${
              count === 1 ? "" : "s"
            } (done & lost) and their history? This can't be undone.`,
          )
        )
          return;
        startTransition(async () => {
          try {
            await clearJobArchive();
          } catch {
            /* revalidation keeps the list consistent */
          }
        });
      }}
    >
      {isPending ? "Clearing…" : "Clear archive"}
    </button>
  );
}

function JobsBoard({ jobs }: { jobs: Job[] }) {
  const groups = useMemo(() => {
    const g: Record<Tab, Job[]> = {
      pending: [],
      scheduled: [],
      confirmed: [],
      archive: [],
    };
    for (const j of jobs) {
      if (j.status === "approved") g.pending.push(j);
      else if (j.status === "scheduled") g.scheduled.push(j);
      else if (j.status === "confirmed") g.confirmed.push(j);
      else if (j.status === "done" || j.status === "lost") g.archive.push(j);
    }
    return g;
  }, [jobs]);

  const initial: Tab =
    (["pending", "scheduled", "confirmed", "archive"] as Tab[]).find(
      (t) => groups[t].length > 0,
    ) ?? "pending";
  const [tab, setTab] = useState<Tab>(initial);

  return (
    <>
      <div className="stat-row stat-row-4">
        <div className="stat">
          <div className="stat-num">{groups.pending.length}</div>
          <div className="stat-label">Pending scheduling</div>
        </div>
        <div className={`stat${groups.scheduled.length > 0 ? " warn" : ""}`}>
          <div className="stat-num">{groups.scheduled.length}</div>
          <div className="stat-label">Scheduled</div>
        </div>
        <div className="stat">
          <div className="stat-num">{groups.confirmed.length}</div>
          <div className="stat-label">Confirmed</div>
        </div>
        <div className="stat">
          <div className="stat-num">{groups.archive.length}</div>
          <div className="stat-label">Archived</div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          className={`tab${tab === "pending" ? " active" : ""}`}
          onClick={() => setTab("pending")}
        >
          Pending <span className="count">{groups.pending.length}</span>
        </button>
        <button
          className={`tab${tab === "scheduled" ? " active" : ""}`}
          onClick={() => setTab("scheduled")}
        >
          Scheduled <span className="count">{groups.scheduled.length}</span>
        </button>
        <button
          className={`tab${tab === "confirmed" ? " active" : ""}`}
          onClick={() => setTab("confirmed")}
        >
          Confirmed <span className="count">{groups.confirmed.length}</span>
        </button>
        <button
          className={`tab${tab === "archive" ? " active" : ""}`}
          onClick={() => setTab("archive")}
        >
          Archive <span className="count">{groups.archive.length}</span>
        </button>
      </div>

      {tab === "pending" && (
        <JobGroup
          jobs={groups.pending}
          empty={
            <EmptyState
              title="Nothing to schedule"
              body="Approved jobs waiting for a date land here. Approve one from the Inbox to get started."
            />
          }
        />
      )}
      {tab === "scheduled" && (
        <JobGroup
          jobs={groups.scheduled}
          empty={
            <EmptyState
              title="No jobs scheduled"
              body="Jobs you've given a date but that aren't confirmed yet appear here."
            />
          }
        />
      )}
      {tab === "confirmed" && (
        <JobGroup
          jobs={groups.confirmed}
          empty={
            <EmptyState
              title="No confirmed jobs"
              body="Once a homeowner or contractor confirms a scheduled date, the job moves here."
            />
          }
        />
      )}
      {tab === "archive" && (
        <>
          <div className="archive-head">
            <p className="sub" style={{ marginBottom: 0 }}>
              Completed and lost jobs are kept here out of the way.
            </p>
            {groups.archive.length > 0 && (
              <ClearArchiveButton count={groups.archive.length} />
            )}
          </div>
          <JobGroup
            jobs={groups.archive}
            empty={
              <EmptyState
                title="Archive is empty"
                body="Jobs marked done (or lost) are filed here so your active lists stay clean."
              />
            }
          />
        </>
      )}
    </>
  );
}

export function JobsClient({
  jobs,
  crews,
  settings,
}: {
  jobs: Job[];
  crews: Crew[];
  settings: Settings;
}) {
  return (
    <JobPanelProvider jobs={jobs} crews={crews} settings={settings}>
      <JobsBoard jobs={jobs} />
    </JobPanelProvider>
  );
}
