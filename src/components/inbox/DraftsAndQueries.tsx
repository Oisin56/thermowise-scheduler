"use client";

import { useState, useTransition } from "react";
import type { Job, Query } from "@/lib/types";
import { typeLabel, sizeSummary } from "@/lib/jobs";
import {
  approveDraft,
  confirmFromQuery,
  discardDraft,
  resolveQuery,
} from "@/app/actions";

function DraftCard({ job }: { job: Job }) {
  const [isPending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const act = (fn: () => Promise<unknown>) => {
    setErr(null);
    startTransition(async () => {
      try {
        await fn();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  };

  return (
    <div className="card draft">
      <table>
        <tbody>
          <tr>
            <td>Contractor</td>
            <td>
              {job.contractor ?? "—"} · ref {job.job_ref ?? "—"}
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
              {sizeSummary(job) ? ` · ${sizeSummary(job)}` : ""}
            </td>
          </tr>
        </tbody>
      </table>
      {err && <div className="error">{err}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          className="btn btn-primary"
          onClick={() => act(() => approveDraft(job.id))}
          disabled={isPending}
        >
          {isPending ? "Working…" : "Approve job"}
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => act(() => discardDraft(job.id))}
          disabled={isPending}
        >
          Discard
        </button>
      </div>
    </div>
  );
}

function QueryCard({ query }: { query: Query }) {
  const [isPending, startTransition] = useTransition();

  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      try {
        await fn();
      } catch {
        /* surfaced via revalidation; keep the inbox resilient */
      }
    });

  return (
    <div className={`card query-item ${query.resolved ? "resolved" : ""}`}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>
        {query.summary ?? "Query"}
      </div>
      <div
        style={{
          fontSize: 12,
          color: "var(--muted)",
          whiteSpace: "pre-wrap",
          maxHeight: 70,
          overflow: "hidden",
        }}
      >
        {query.raw_message}
      </div>
      {!query.resolved && (
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          {query.related_job_id && (
            <button
              className="btn btn-blue"
              onClick={() =>
                act(() =>
                  confirmFromQuery(query.id, query.related_job_id as string),
                )
              }
              disabled={isPending}
            >
              Mark linked job confirmed
            </button>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => act(() => resolveQuery(query.id))}
            disabled={isPending}
          >
            Mark resolved
          </button>
        </div>
      )}
    </div>
  );
}

export function DraftsAndQueries({
  drafts,
  queries,
}: {
  drafts: Job[];
  queries: Query[];
}) {
  const openCount = queries.filter((q) => !q.resolved).length;

  if (drafts.length === 0 && queries.length === 0) {
    return (
      <div className="card empty">
        Extracted jobs and queries land here for a one-tap review.
      </div>
    );
  }

  return (
    <div>
      {drafts.length > 0 && (
        <>
          <div className="section-title">Needs review</div>
          {drafts.map((job) => (
            <DraftCard key={job.id} job={job} />
          ))}
        </>
      )}
      {queries.length > 0 && (
        <>
          <div className="section-title">Queries ({openCount} open)</div>
          {queries.map((q) => (
            <QueryCard key={q.id} query={q} />
          ))}
        </>
      )}
    </div>
  );
}
