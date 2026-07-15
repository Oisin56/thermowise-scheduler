"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Crew, Job, JobEvent, Settings } from "@/lib/types";
import {
  ageDays,
  typeLabel,
  townLabel,
  sizeSummary,
  estimateDays,
  houseCount,
} from "@/lib/jobs";
import { fmtDate, fmtDateTime, inDaysISO, telHref } from "@/lib/format";
import { StatusChip, NewBuildBadge } from "@/components/Chips";
import {
  fetchJobEvents,
  logContact,
  regeocodeJob,
  scheduleJob,
  setStatus,
  togglePriority,
  updateJob,
} from "@/app/actions";

export function JobDetailPanel({
  job,
  crews,
  settings,
  onClose,
  onRequestPinDrag,
}: {
  job: Job;
  crews: Crew[];
  settings: Settings;
  onClose: () => void;
  onRequestPinDrag?: (jobId: string) => void;
}) {
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [schedDate, setSchedDate] = useState(
    job.scheduled_date ?? inDaysISO(1),
  );

  const activeCrews = crews.filter((c) => c.active);
  const multiCrew = activeCrews.length > 1;

  const reloadEvents = () => {
    fetchJobEvents(job.id)
      .then(setEvents)
      .catch(() => setEvents([]));
  };

  useEffect(() => {
    reloadEvents();
    setSchedDate(job.scheduled_date ?? inDaysISO(1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id]);

  const run = (fn: () => Promise<unknown>) => {
    setErr(null);
    startTransition(async () => {
      try {
        await fn();
        reloadEvents();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  };

  const save = () => {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    run(async () => {
      await updateJob(job.id, fd);
      setEditing(false);
    });
  };

  // Pre-filled contact messages.
  const smsBody = encodeURIComponent(
    `Hi ${job.homeowner_name ?? ""}, Thermowise Insulations here. Your ${typeLabel(
      job.job_type,
    ).toLowerCase()} insulation is provisionally booked for ${
      job.scheduled_date ? fmtDate(job.scheduled_date) : "[date]"
    }. Reply YES to confirm. Thanks!`,
  );
  const mailSubject = encodeURIComponent(`${job.job_ref ?? "Job"} — scheduling`);
  const phone = telHref(job.homeowner_phone);

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <h3>
          {job.priority_flag && <span className="star">★</span>}
          {townLabel(job)}
          <StatusChip job={job} />
          <button
            className={`star-btn ${job.priority_flag ? "on" : ""}`}
            title="Toggle priority"
            onClick={() => run(() => togglePriority(job.id, !job.priority_flag))}
            disabled={isPending}
          >
            ★
          </button>
          <button
            className="btn btn-ghost"
            style={{ marginLeft: "auto" }}
            onClick={onClose}
          >
            ✕
          </button>
        </h3>

        <NewBuildBadge job={job} />

        {err && <div className="error">{err}</div>}

        {!editing ? (
          <>
            <table className="detail-table">
              <tbody>
                <tr>
                  <td>Job</td>
                  <td>{typeLabel(job.job_type)}</td>
                </tr>
                <tr>
                  <td>Size</td>
                  <td>{sizeSummary(job) || "—"}</td>
                </tr>
                <tr>
                  <td>Effort</td>
                  <td>
                    {job.est_hours != null
                      ? `~${job.est_hours} h${(() => {
                          const days = estimateDays(job.est_hours, settings);
                          return days > 1 ? ` · ~${days} days (multi-day)` : "";
                        })()}`
                      : "—"}
                  </td>
                </tr>
                <tr>
                  <td>Contractor</td>
                  <td>
                    {job.contractor ?? "—"} · ref <b>{job.job_ref ?? "—"}</b>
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
                  <td>Confirm with</td>
                  <td>{job.confirm_with}</td>
                </tr>
                <tr>
                  <td>Received</td>
                  <td>
                    {fmtDate(job.received_at.slice(0, 10))} ({ageDays(job)} days
                    ago)
                  </td>
                </tr>
                {job.notes && (
                  <tr>
                    <td>Notes</td>
                    <td>{job.notes}</td>
                  </tr>
                )}
              </tbody>
            </table>
            <button
              className="btn btn-ghost"
              onClick={() => setEditing(true)}
              style={{ width: "100%" }}
            >
              Edit details
            </button>
          </>
        ) : (
          <form ref={formRef}>
            <label className="field" htmlFor="d_contractor">
              Contractor
            </label>
            <input id="d_contractor" name="contractor" defaultValue={job.contractor ?? ""} />

            <label className="field" htmlFor="d_job_ref">
              Job reference
            </label>
            <input id="d_job_ref" name="job_ref" defaultValue={job.job_ref ?? ""} />

            <label className="field" htmlFor="d_homeowner_name">
              Homeowner name
            </label>
            <input
              id="d_homeowner_name"
              name="homeowner_name"
              defaultValue={job.homeowner_name ?? ""}
            />

            <label className="field" htmlFor="d_homeowner_phone">
              Homeowner phone
            </label>
            <input
              id="d_homeowner_phone"
              name="homeowner_phone"
              defaultValue={job.homeowner_phone ?? ""}
            />

            <label className="field" htmlFor="d_address_text">
              Address
            </label>
            <input
              id="d_address_text"
              name="address_text"
              defaultValue={job.address_text ?? ""}
            />

            <label className="field" htmlFor="d_eircode">
              Eircode
            </label>
            <input id="d_eircode" name="eircode" defaultValue={job.eircode ?? ""} />

            <label className="field" htmlFor="d_job_type">
              Job type
            </label>
            <select id="d_job_type" name="job_type" defaultValue={job.job_type ?? "attic"}>
              <option value="attic">Attic</option>
              <option value="walls">Walls</option>
              <option value="both">Attic + Walls</option>
              <option value="attic_storage">Attic (storage)</option>
              <option value="new_build">New build</option>
            </select>

            <label className="field" htmlFor="d_house_count">
              Number of houses
            </label>
            <input
              id="d_house_count"
              name="house_count"
              type="number"
              min="1"
              step="1"
              defaultValue={houseCount(job)}
            />

            <label className="field" htmlFor="d_attic_sqm">
              Attic m² (total across houses)
            </label>
            <input
              id="d_attic_sqm"
              name="attic_sqm"
              type="number"
              step="any"
              defaultValue={job.attic_sqm ?? ""}
            />

            <label className="field" htmlFor="d_walls_sqm">
              Walls m² (total across houses)
            </label>
            <input
              id="d_walls_sqm"
              name="walls_sqm"
              type="number"
              step="any"
              defaultValue={job.walls_sqm ?? ""}
            />

            <label className="field" htmlFor="d_est_hours">
              Est. hours (leave blank to auto-calculate)
            </label>
            <input
              id="d_est_hours"
              name="est_hours"
              type="number"
              step="any"
              defaultValue={job.est_hours ?? ""}
            />

            <label className="field" htmlFor="d_confirm_with">
              Confirm with
            </label>
            <select
              id="d_confirm_with"
              name="confirm_with"
              defaultValue={job.confirm_with}
            >
              <option value="homeowner">Homeowner</option>
              <option value="contractor">Contractor</option>
            </select>

            <label className="field" htmlFor="d_notes">
              Notes
            </label>
            <textarea
              id="d_notes"
              name="notes"
              defaultValue={job.notes ?? ""}
              style={{ minHeight: 70 }}
            />

            <div className="m-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={save}
                disabled={isPending}
              >
                {isPending ? "Saving…" : "Save changes"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Schedule / reschedule */}
        {job.status !== "done" && job.status !== "lost" && (
          <div className="m-sched">
            <label>
              {job.scheduled_date ? "Reschedule" : "Schedule manually"}
            </label>
            <div className="row">
              <input
                type="date"
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
              />
              {multiCrew && (
                <select defaultValue={job.crew_id ?? activeCrews[0]?.id}>
                  {activeCrews.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                className="btn btn-primary"
                onClick={() => run(() => scheduleJob(job.id, schedDate))}
                disabled={isPending}
              >
                {job.scheduled_date ? "Move job" : "Schedule"}
              </button>
            </div>
          </div>
        )}

        {/* Contact actions — each logs a job event */}
        <div className="m-actions">
          <a
            className="btn btn-ghost"
            href={phone ? `tel:${phone}` : undefined}
            aria-disabled={!phone}
            onClick={() => phone && logContact(job.id, "call")}
          >
            Call homeowner
          </a>
          <a
            className="btn btn-ghost"
            href={phone ? `sms:${phone}?body=${smsBody}` : undefined}
            aria-disabled={!phone}
            onClick={() => phone && logContact(job.id, "sms")}
          >
            Text homeowner
          </a>
          <a
            className="btn btn-ghost"
            href={`mailto:?subject=${mailSubject}`}
            onClick={() => logContact(job.id, "email")}
          >
            Email contractor
          </a>
        </div>

        {/* Status actions */}
        <div className="m-actions">
          {job.status === "scheduled" && (
            <button
              className="btn btn-blue"
              onClick={() => run(() => setStatus(job.id, "confirmed"))}
              disabled={isPending}
            >
              Mark confirmed
            </button>
          )}
          {(job.status === "confirmed" || job.status === "scheduled") && (
            <button
              className="btn btn-ghost"
              onClick={() => run(() => setStatus(job.id, "done"))}
              disabled={isPending}
            >
              Mark done
            </button>
          )}
          {job.status !== "done" && job.status !== "lost" && (
            <button
              className="btn btn-danger"
              onClick={() => run(() => setStatus(job.id, "lost"))}
              disabled={isPending}
            >
              Mark lost
            </button>
          )}
        </div>

        {/* Location correction */}
        <div className="m-actions">
          <button
            className="btn btn-ghost"
            onClick={() =>
              run(async () => {
                setGeoMsg(null);
                const r = await regeocodeJob(job.id);
                setGeoMsg(r.message);
              })
            }
            disabled={isPending}
          >
            Re-locate from address
          </button>
          {onRequestPinDrag && job.lat != null && job.lng != null && (
            <button
              className="btn btn-ghost"
              onClick={() => {
                onClose();
                onRequestPinDrag(job.id);
              }}
            >
              Correct pin on map
            </button>
          )}
        </div>
        {geoMsg && (
          <p className="sub" style={{ marginTop: 6 }}>
            {geoMsg}
          </p>
        )}

        {/* Raw source email */}
        <details className="disclosure">
          <summary>Source email</summary>
          <div className="raw-email">
            {job.raw_message ?? "No original message stored."}
          </div>
        </details>

        {/* Event log */}
        <details className="disclosure" open>
          <summary>Activity log</summary>
          {events.length === 0 ? (
            <p className="sub" style={{ marginTop: 8 }}>
              Nothing logged yet.
            </p>
          ) : (
            <ul className="event-log">
              {events.map((ev) => (
                <li key={ev.id}>
                  <div>{ev.body}</div>
                  <div className="when">
                    {ev.event_type} · {fmtDateTime(ev.created_at)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </div>
  );
}
