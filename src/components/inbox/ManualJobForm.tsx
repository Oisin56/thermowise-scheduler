"use client";

import { useRef, useState, useTransition } from "react";
import { addManualJob } from "@/app/actions";

export function ManualJobForm() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function submit() {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    setErr(null);
    startTransition(async () => {
      try {
        await addManualJob(fd);
        formRef.current?.reset();
        setDone(true);
        setTimeout(() => setDone(false), 3000);
        setOpen(false);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't save the job.");
      }
    });
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div
        style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
      >
        <div className="section-title" style={{ margin: 0 }}>
          Phone-call job
        </div>
        <button
          className="btn btn-ghost"
          style={{ marginLeft: "auto" }}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Close" : "Add job by hand"}
        </button>
      </div>
      <p className="sub" style={{ marginTop: 6 }}>
        For jobs that come in by phone. This creates an approved job straight
        away and geocodes the address.
      </p>

      {done && (
        <div
          className="warn-banner"
          style={{ background: "#e3f3e9", borderColor: "var(--green)" }}
        >
          Job added — see it on the Jobs list and Map.
        </div>
      )}

      {open && (
        <form ref={formRef}>
          {err && <div className="error">{err}</div>}

          <label className="field" htmlFor="m_contractor">
            Contractor
          </label>
          <input id="m_contractor" name="contractor" placeholder="e.g. EnergyFirst OSS" />

          <label className="field" htmlFor="m_job_ref">
            Job reference
          </label>
          <input id="m_job_ref" name="job_ref" placeholder="e.g. EF-2500" />

          <label className="field" htmlFor="m_homeowner_name">
            Homeowner name
          </label>
          <input id="m_homeowner_name" name="homeowner_name" />

          <label className="field" htmlFor="m_homeowner_phone">
            Homeowner phone
          </label>
          <input id="m_homeowner_phone" name="homeowner_phone" type="tel" />

          <label className="field" htmlFor="m_address_text">
            Address
          </label>
          <input id="m_address_text" name="address_text" placeholder="Street, town, county" />

          <label className="field" htmlFor="m_eircode">
            Eircode
          </label>
          <input id="m_eircode" name="eircode" placeholder="e.g. R42 K2W8" />

          <label className="field" htmlFor="m_job_type">
            Job type
          </label>
          <select id="m_job_type" name="job_type" defaultValue="attic">
            <option value="attic">Attic</option>
            <option value="walls">Walls</option>
            <option value="both">Attic + Walls</option>
            <option value="attic_storage">Attic (storage)</option>
            <option value="new_build">New build</option>
          </select>

          <label className="field" htmlFor="m_house_count">
            Number of houses
          </label>
          <input
            id="m_house_count"
            name="house_count"
            type="number"
            min="1"
            step="1"
            defaultValue={1}
          />

          <label className="field" htmlFor="m_attic_sqm">
            Attic m² (total across houses)
          </label>
          <input id="m_attic_sqm" name="attic_sqm" type="number" step="any" />

          <label className="field" htmlFor="m_walls_sqm">
            Walls m² (total across houses)
          </label>
          <input id="m_walls_sqm" name="walls_sqm" type="number" step="any" />

          <label className="field" htmlFor="m_est_hours">
            Est. hours (leave blank to auto-calculate)
          </label>
          <input id="m_est_hours" name="est_hours" type="number" step="any" />

          <div style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={submit}
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <span className="spin" />
                  Saving…
                </>
              ) : (
                "Add job"
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
