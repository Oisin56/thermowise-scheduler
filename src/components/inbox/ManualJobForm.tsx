"use client";

import { useRef, useState, useTransition } from "react";
import { addManualJob } from "@/app/actions";

// The "job came in by phone" form. Rendered inside the Add-job modal on the
// Inbox. Creates an approved job straight away and geocodes the address.
export function ManualJobForm({
  onDone,
  onCancel,
}: {
  onDone: () => void;
  onCancel: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function submit() {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    setErr(null);
    startTransition(async () => {
      try {
        await addManualJob(fd);
        onDone();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't save the job.");
      }
    });
  }

  return (
    <form ref={formRef} className="manual-form">
      <p className="sub" style={{ marginBottom: 12 }}>
        Adds an approved job straight away and geocodes the address for the map.
      </p>

      {err && <div className="error">{err}</div>}

      <div className="form-grid">
        <div className="fg">
          <label className="field" htmlFor="m_contractor">
            Contractor
          </label>
          <input
            id="m_contractor"
            name="contractor"
            placeholder="e.g. EnergyFirst OSS"
          />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_job_ref">
            Job reference
          </label>
          <input id="m_job_ref" name="job_ref" placeholder="e.g. EF-2500" />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_homeowner_name">
            Homeowner name
          </label>
          <input id="m_homeowner_name" name="homeowner_name" />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_homeowner_phone">
            Homeowner phone
          </label>
          <input id="m_homeowner_phone" name="homeowner_phone" type="tel" />
        </div>

        <div className="fg span-2">
          <label className="field" htmlFor="m_address_text">
            Address
          </label>
          <input
            id="m_address_text"
            name="address_text"
            placeholder="Street, town, county"
          />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_eircode">
            Eircode
          </label>
          <input id="m_eircode" name="eircode" placeholder="e.g. R42 K2W8" />
        </div>

        <div className="fg">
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
        </div>

        <div className="fg">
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
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_est_hours">
            Est. hours (blank = auto)
          </label>
          <input id="m_est_hours" name="est_hours" type="number" step="any" />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_attic_sqm">
            Attic m² (total)
          </label>
          <input id="m_attic_sqm" name="attic_sqm" type="number" step="any" />
        </div>

        <div className="fg">
          <label className="field" htmlFor="m_walls_sqm">
            Walls m² (total)
          </label>
          <input id="m_walls_sqm" name="walls_sqm" type="number" step="any" />
        </div>
      </div>

      <div className="modal-actions">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancel
        </button>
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
  );
}
