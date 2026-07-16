"use client";

import { useMemo, useState, useTransition } from "react";
import type { Job, Query } from "@/lib/types";
import { typeLabel, sizeSummary, townLabel, ageDays } from "@/lib/jobs";
import { fmtDateTime } from "@/lib/format";
import { AgeChip, NewBuildBadge } from "@/components/Chips";
import { ManualJobForm } from "@/components/inbox/ManualJobForm";
import {
  approveDraft,
  clearQueryArchive,
  confirmFromQuery,
  discardDraft,
  resolveQuery,
} from "@/app/actions";

type Tab = "jobs" | "queries" | "archive";
type Selection =
  | { kind: "job"; job: Job }
  | { kind: "query"; query: Query }
  | null;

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

/** First non-empty line of the stored email, for a one-line preview. */
function firstLine(raw: string | null): string {
  if (!raw) return "No email body stored.";
  const line = raw
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !/^(from|subject):/i.test(l));
  return line ?? raw.split("\n")[0] ?? "";
}

export function InboxClient({
  drafts,
  queries,
}: {
  drafts: Job[];
  queries: Query[];
}) {
  const openQueries = useMemo(() => queries.filter((q) => !q.resolved), [queries]);
  const archived = useMemo(() => queries.filter((q) => q.resolved), [queries]);

  const [tab, setTab] = useState<Tab>(drafts.length === 0 && openQueries.length > 0 ? "queries" : "jobs");
  const [selected, setSelected] = useState<Selection>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [isPending, startTransition] = useTransition();
  const [actionErr, setActionErr] = useState<string | null>(null);

  const oldest = useMemo(() => {
    const pool = [...drafts, ...openQueries.map((q) => ({ received_at: q.received_at }))];
    if (pool.length === 0) return null;
    return Math.max(...pool.map((p) => ageDays(p as { received_at: string })));
  }, [drafts, openQueries]);

  function run(fn: () => Promise<unknown>, closeAfter = true) {
    setActionErr(null);
    startTransition(async () => {
      try {
        await fn();
        if (closeAfter) setSelected(null);
      } catch (e) {
        setActionErr(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  }

  return (
    <>
      <div className="inbox-head">
        <div>
          <h2>Inbox</h2>
          <p className="sub">
            Forwarded emails are read automatically and land here for your
            one-tap review. Nothing is scheduled without your say-so.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setManualOpen(true)}>
          + Add job manually
        </button>
      </div>

      <div className="stat-row">
        <div className="stat">
          <div className="stat-num">{drafts.length}</div>
          <div className="stat-label">Jobs to review</div>
        </div>
        <div className={`stat${openQueries.length > 0 ? " warn" : ""}`}>
          <div className="stat-num">{openQueries.length}</div>
          <div className="stat-label">Open queries</div>
        </div>
        <div className={`stat${oldest != null && oldest >= 42 ? " alert" : ""}`}>
          <div className="stat-num">{oldest != null ? oldest : "—"}</div>
          <div className="stat-label">Longest waiting (days)</div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          className={`tab${tab === "jobs" ? " active" : ""}`}
          onClick={() => setTab("jobs")}
        >
          Jobs for review <span className="count">{drafts.length}</span>
        </button>
        <button
          className={`tab${tab === "queries" ? " active" : ""}`}
          onClick={() => setTab("queries")}
        >
          Queries <span className="count">{openQueries.length}</span>
        </button>
        {archived.length > 0 && (
          <button
            className={`tab${tab === "archive" ? " active" : ""}`}
            onClick={() => setTab("archive")}
          >
            Archive <span className="count">{archived.length}</span>
          </button>
        )}
      </div>

      {tab === "jobs" &&
        (drafts.length === 0 ? (
          <EmptyState
            icon="✓"
            title="No jobs waiting"
            body="New job emails will appear here automatically. You can also add a phone-call job manually."
          />
        ) : (
          <div className="review-list">
            {drafts.map((job) => (
              <JobReviewCard
                key={job.id}
                job={job}
                onClick={() => setSelected({ kind: "job", job })}
              />
            ))}
          </div>
        ))}

      {tab === "queries" &&
        (openQueries.length === 0 ? (
          <EmptyState
            icon="✉"
            title="No open queries"
            body="Emails that aren't new jobs (questions, chasers, replies) land here."
          />
        ) : (
          <div className="review-list">
            {openQueries.map((q) => (
              <QueryReviewCard
                key={q.id}
                query={q}
                onClick={() => setSelected({ kind: "query", query: q })}
              />
            ))}
          </div>
        ))}

      {tab === "archive" && (
        <>
          <div className="archive-head">
            <p className="sub" style={{ marginBottom: 0 }}>
              Resolved queries are kept here out of the way.
            </p>
            <ClearArchiveButton count={archived.length} />
          </div>
          <div className="review-list">
            {archived.map((q) => (
              <QueryReviewCard
                key={q.id}
                query={q}
                onClick={() => setSelected({ kind: "query", query: q })}
              />
            ))}
          </div>
        </>
      )}

      {selected?.kind === "job" && (
        <JobReviewModal
          job={selected.job}
          pending={isPending}
          error={actionErr}
          onClose={() => setSelected(null)}
          onApprove={() => run(() => approveDraft(selected.job.id))}
          onDiscard={() => run(() => discardDraft(selected.job.id))}
        />
      )}

      {selected?.kind === "query" && (
        <QueryReviewModal
          query={selected.query}
          pending={isPending}
          error={actionErr}
          onClose={() => setSelected(null)}
          onResolve={() => run(() => resolveQuery(selected.query.id))}
          onConfirm={
            selected.query.related_job_id
              ? () =>
                  run(() =>
                    confirmFromQuery(
                      selected.query.id,
                      selected.query.related_job_id as string,
                    ),
                  )
              : undefined
          }
        />
      )}

      {manualOpen && (
        <div className="modal-bg" onClick={() => setManualOpen(false)}>
          <div
            className="modal modal-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Add a job by hand</h3>
            <ManualJobForm
              onDone={() => setManualOpen(false)}
              onCancel={() => setManualOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

function JobReviewCard({ job, onClick }: { job: Job; onClick: () => void }) {
  const { text, color } = monogram(job.contractor ?? job.homeowner_name);
  const size = sizeSummary(job);
  return (
    <button className="review-card" onClick={onClick}>
      <span className="mono" style={{ background: color }}>
        {text}
      </span>
      <div className="rc-main">
        <div className="rc-title">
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
        <AgeChip job={job} />
        <span className="rc-chevron" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

function QueryReviewCard({
  query,
  onClick,
}: {
  query: Query;
  onClick: () => void;
}) {
  return (
    <button className="review-card" onClick={onClick}>
      <span className="mono query-mono" aria-hidden>
        ✉
      </span>
      <div className="rc-main">
        <div className="rc-title">{query.summary ?? "Query"}</div>
        <div className="rc-meta">{firstLine(query.raw_message)}</div>
      </div>
      <div className="rc-side">
        {query.related_job_id && (
          <span className="chip st st-confirmed">linked</span>
        )}
        <span className="rc-chevron" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

function EmptyState({
  icon,
  title,
  body,
}: {
  icon: string;
  title: string;
  body: string;
}) {
  return (
    <div className="empty-state">
      <div className="es-icon" aria-hidden>
        {icon}
      </div>
      <div className="es-title">{title}</div>
      <p>{body}</p>
    </div>
  );
}

function EmailBody({ raw }: { raw: string | null }) {
  return (
    <>
      <div className="section-title">Original email</div>
      <div className="raw-email">{raw || "No email body was stored."}</div>
    </>
  );
}

function JobReviewModal({
  job,
  pending,
  error,
  onClose,
  onApprove,
  onDiscard,
}: {
  job: Job;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onApprove: () => void;
  onDiscard: () => void;
}) {
  const size = sizeSummary(job);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>
          {townLabel(job)}
          <NewBuildBadge job={job} />
        </h3>
        <p className="sub" style={{ marginBottom: 8 }}>
          Draft · received {fmtDateTime(job.received_at)}
        </p>

        <table className="detail-table">
          <tbody>
            <tr>
              <td>Contractor</td>
              <td>
                {job.contractor ?? "—"}
                {job.job_ref ? ` · ref ${job.job_ref}` : ""}
              </td>
            </tr>
            <tr>
              <td>Homeowner</td>
              <td>
                {job.homeowner_name ?? "—"}
                {job.homeowner_phone ? ` · ${job.homeowner_phone}` : ""}
              </td>
            </tr>
            <tr>
              <td>Location</td>
              <td>
                {job.address_text ?? "—"}
                {job.eircode ? ` · ${job.eircode}` : ""}
              </td>
            </tr>
            <tr>
              <td>Job</td>
              <td>
                {typeLabel(job.job_type)}
                {size ? ` · ${size}` : ""}
              </td>
            </tr>
          </tbody>
        </table>

        <EmailBody raw={job.raw_message} />

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button
            className="btn btn-ghost"
            onClick={onClose}
            disabled={pending}
          >
            Close
          </button>
          <button
            className="btn btn-danger"
            onClick={onDiscard}
            disabled={pending}
          >
            Discard
          </button>
          <button
            className="btn btn-primary"
            onClick={onApprove}
            disabled={pending}
          >
            {pending ? (
              <>
                <span className="spin" />
                Working…
              </>
            ) : (
              "Approve job"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function QueryReviewModal({
  query,
  pending,
  error,
  onClose,
  onResolve,
  onConfirm,
}: {
  query: Query;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onResolve: () => void;
  onConfirm?: () => void;
}) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{query.summary ?? "Query"}</h3>
        <p className="sub" style={{ marginBottom: 8 }}>
          Query · received {fmtDateTime(query.received_at)}
          {query.resolved ? " · resolved" : ""}
        </p>

        <EmailBody raw={query.raw_message} />

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button
            className="btn btn-ghost"
            onClick={onClose}
            disabled={pending}
          >
            Close
          </button>
          {onConfirm && !query.resolved && (
            <button className="btn btn-blue" onClick={onConfirm} disabled={pending}>
              Mark linked job confirmed
            </button>
          )}
          {!query.resolved && (
            <button
              className="btn btn-primary"
              onClick={onResolve}
              disabled={pending}
            >
              {pending ? (
                <>
                  <span className="spin" />
                  Working…
                </>
              ) : (
                "Mark resolved"
              )}
            </button>
          )}
        </div>
      </div>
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
            `Permanently delete ${count} archived quer${
              count === 1 ? "y" : "ies"
            }? This can't be undone.`,
          )
        )
          return;
        startTransition(async () => {
          try {
            await clearQueryArchive();
          } catch {
            /* revalidation keeps the inbox consistent */
          }
        });
      }}
    >
      {isPending ? "Clearing…" : "Clear archive"}
    </button>
  );
}
