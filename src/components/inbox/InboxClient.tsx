"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type { Job, Query } from "@/lib/types";
import { typeLabel, sizeSummary, townLabel, ageDays } from "@/lib/jobs";
import { fmtDateTime } from "@/lib/format";
import { AgeChip, NewBuildBadge } from "@/components/Chips";
import { ManualJobForm } from "@/components/inbox/ManualJobForm";
import {
  approveBatch,
  approveDraft,
  clearQueryArchive,
  confirmFromQuery,
  discardBatch,
  discardDraft,
  resolveQuery,
} from "@/app/actions";

type Tab = "jobs" | "queries" | "archive";
type Selection =
  | { kind: "job"; id: string }
  | { kind: "query"; id: string }
  | { kind: "batch"; batchId: string }
  | null;

type Batch = { batchId: string; source: string | null; jobs: Job[] };

// Group multi-job emails by their shared batch_id, preserving arrival order.
function groupBatches(drafts: Job[]): Batch[] {
  const map = new Map<string, Batch>();
  for (const j of drafts) {
    if (!j.batch_id) continue;
    const existing = map.get(j.batch_id);
    if (existing) existing.jobs.push(j);
    else map.set(j.batch_id, { batchId: j.batch_id, source: j.batch_source, jobs: [j] });
  }
  return [...map.values()];
}

function batchContractor(jobs: Job[]): string {
  return jobs.find((j) => j.contractor)?.contractor ?? "Unknown contractor";
}

function cleanRows(jobs: Job[]): Job[] {
  return jobs.filter((j) => !j.duplicate_of && !j.needs_attention);
}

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

  const singleDrafts = useMemo(() => drafts.filter((d) => !d.batch_id), [drafts]);
  const batches = useMemo(() => groupBatches(drafts), [drafts]);

  const [tab, setTab] = useState<Tab>(drafts.length === 0 && openQueries.length > 0 ? "queries" : "jobs");
  const [selected, setSelected] = useState<Selection>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [isPending, startTransition] = useTransition();
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Resolve the current selection against the latest props, so the open modal
  // stays live as rows are approved/discarded underneath it.
  const selectedJob =
    selected?.kind === "job" ? drafts.find((d) => d.id === selected.id) ?? null : null;
  const selectedQuery =
    selected?.kind === "query" ? queries.find((q) => q.id === selected.id) ?? null : null;
  const selectedBatch =
    selected?.kind === "batch"
      ? batches.find((b) => b.batchId === selected.batchId) ?? null
      : null;

  // Close the modal automatically once its subject is gone.
  useEffect(() => {
    if (selected?.kind === "job" && !selectedJob) setSelected(null);
    if (selected?.kind === "query" && !selectedQuery) setSelected(null);
    if (selected?.kind === "batch" && !selectedBatch) setSelected(null);
  }, [selected, selectedJob, selectedQuery, selectedBatch]);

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
            {batches.map((batch) => (
              <BatchReviewCard
                key={batch.batchId}
                batch={batch}
                onClick={() => setSelected({ kind: "batch", batchId: batch.batchId })}
              />
            ))}
            {singleDrafts.map((job) => (
              <JobReviewCard
                key={job.id}
                job={job}
                onClick={() => setSelected({ kind: "job", id: job.id })}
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
                onClick={() => setSelected({ kind: "query", id: q.id })}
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
                onClick={() => setSelected({ kind: "query", id: q.id })}
              />
            ))}
          </div>
        </>
      )}

      {selectedJob && (
        <JobReviewModal
          job={selectedJob}
          pending={isPending}
          error={actionErr}
          onClose={() => setSelected(null)}
          onApprove={() => run(() => approveDraft(selectedJob.id))}
          onDiscard={() => run(() => discardDraft(selectedJob.id))}
        />
      )}

      {selectedBatch && (
        <BatchReviewModal
          batch={selectedBatch}
          pending={isPending}
          error={actionErr}
          onClose={() => setSelected(null)}
          onApproveRow={(id) => run(() => approveDraft(id), false)}
          onDiscardRow={(id) => run(() => discardDraft(id), false)}
          onApproveAll={() => run(() => approveBatch(selectedBatch.batchId), false)}
          onDiscardAll={() => run(() => discardBatch(selectedBatch.batchId))}
        />
      )}

      {selectedQuery && (
        <QueryReviewModal
          query={selectedQuery}
          pending={isPending}
          error={actionErr}
          onClose={() => setSelected(null)}
          onResolve={() => run(() => resolveQuery(selectedQuery.id))}
          onConfirm={
            selectedQuery.related_job_id
              ? () =>
                  run(() =>
                    confirmFromQuery(
                      selectedQuery.id,
                      selectedQuery.related_job_id as string,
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

function RowFlags({ job }: { job: Job }) {
  return (
    <>
      {job.duplicate_of && (
        <span className="chip flag-dup" title="Contractor + reference already in the system">
          Already in system
        </span>
      )}
      {job.needs_attention && (
        <span
          className="chip flag-attn"
          title={job.attention_reason ?? "Needs a closer look"}
        >
          Needs attention
        </span>
      )}
    </>
  );
}

function BatchReviewCard({
  batch,
  onClick,
}: {
  batch: Batch;
  onClick: () => void;
}) {
  const contractor = batchContractor(batch.jobs);
  const { text, color } = monogram(contractor);
  const attn = batch.jobs.filter((j) => j.needs_attention).length;
  const dup = batch.jobs.filter((j) => j.duplicate_of).length;
  const clean = cleanRows(batch.jobs).length;
  return (
    <button className="review-card" onClick={onClick}>
      <span className="mono" style={{ background: color }}>
        {text}
      </span>
      <div className="rc-main">
        <div className="rc-title">
          {batch.jobs.length} jobs from {contractor}
          <span className="chip batch-chip">batch</span>
        </div>
        <div className="rc-sub">
          {batch.source ? `Attachment: ${batch.source}` : "Multiple jobs in one email"}
        </div>
        <div className="rc-meta">
          {clean} ready
          {attn > 0 ? ` · ${attn} need attention` : ""}
          {dup > 0 ? ` · ${dup} already in system` : ""}
        </div>
      </div>
      <div className="rc-side">
        <span className="rc-chevron" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

function BatchReviewModal({
  batch,
  pending,
  error,
  onClose,
  onApproveRow,
  onDiscardRow,
  onApproveAll,
  onDiscardAll,
}: {
  batch: Batch;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onApproveRow: (id: string) => void;
  onDiscardRow: (id: string) => void;
  onApproveAll: () => void;
  onDiscardAll: () => void;
}) {
  const contractor = batchContractor(batch.jobs);
  const cleanCount = cleanRows(batch.jobs).length;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h3>
          {batch.jobs.length} jobs from {contractor}
        </h3>
        <p className="sub" style={{ marginBottom: 12 }}>
          {batch.source ? `From attachment: ${batch.source}` : "Multiple jobs in one email"}
          {" · "}review each row, or approve every clean one.
        </p>

        <div className="batch-rows">
          {batch.jobs.map((job) => {
            const size = sizeSummary(job);
            const blocked = Boolean(job.duplicate_of);
            return (
              <div key={job.id} className={`batch-row${job.needs_attention ? " attn" : ""}`}>
                <div className="br-main">
                  <div className="br-title">
                    {townLabel(job)}
                    {job.job_ref ? <span className="br-ref">ref {job.job_ref}</span> : null}
                    <RowFlags job={job} />
                  </div>
                  <div className="br-meta">
                    {typeLabel(job.job_type)}
                    {size ? ` · ${size}` : ""}
                    {job.needs_attention && job.attention_reason
                      ? ` · ${job.attention_reason}`
                      : ""}
                  </div>
                </div>
                <div className="br-actions">
                  <button
                    className="btn btn-ghost br-btn"
                    disabled={pending}
                    onClick={() => onDiscardRow(job.id)}
                  >
                    Discard
                  </button>
                  <button
                    className="btn btn-primary br-btn"
                    disabled={pending}
                    title={blocked ? "Already in the system — approve only if you're sure" : undefined}
                    onClick={() => onApproveRow(job.id)}
                  >
                    Approve
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose} disabled={pending}>
            Close
          </button>
          <button className="btn btn-danger" onClick={onDiscardAll} disabled={pending}>
            Discard batch
          </button>
          <button
            className="btn btn-primary"
            onClick={onApproveAll}
            disabled={pending || cleanCount === 0}
          >
            {pending ? (
              <>
                <span className="spin" />
                Working…
              </>
            ) : (
              `Approve all clean rows (${cleanCount})`
            )}
          </button>
        </div>
      </div>
    </div>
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
