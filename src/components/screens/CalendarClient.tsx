"use client";

import { useMemo, useState } from "react";
import type { Crew, Job, Settings } from "@/lib/types";
import { townLabel, sizeSummary } from "@/lib/jobs";
import { JobPanelProvider, useJobPanel } from "@/components/job-panel/JobPanelProvider";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Local YYYY-MM-DD (avoids UTC off-by-one from toISOString()).
function localISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function CalendarGrid({ jobs }: { jobs: Job[] }) {
  const { openJob } = useJobPanel();
  const today = useMemo(() => new Date(), []);
  const [month, setMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );

  const todayISOStr = localISO(today);

  const byDate = useMemo(() => {
    const map = new Map<string, Job[]>();
    for (const j of jobs) {
      if (
        !j.scheduled_date ||
        j.status === "done" ||
        j.status === "lost"
      )
        continue;
      const arr = map.get(j.scheduled_date) ?? [];
      arr.push(j);
      map.set(j.scheduled_date, arr);
    }
    return map;
  }, [jobs]);

  const cells = useMemo(() => {
    const first = new Date(month);
    const startDow = (first.getDay() + 6) % 7; // Monday-first
    const start = new Date(first);
    start.setDate(1 - startDow);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  const shift = (n: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <>
      <div className="cal-head">
        <button className="btn btn-ghost" onClick={() => shift(-1)}>
          ‹
        </button>
        <h3>
          {month.toLocaleDateString("en-IE", {
            month: "long",
            year: "numeric",
          })}
        </h3>
        <button className="btn btn-ghost" onClick={() => shift(1)}>
          ›
        </button>
      </div>
      <div className="cal">
        {DOW.map((d) => (
          <div key={d} className="dow">
            {d}
          </div>
        ))}
        {cells.map((d, i) => {
          const iso = localISO(d);
          const other = d.getMonth() !== month.getMonth();
          const isToday = iso === todayISOStr;
          const evs = byDate.get(iso) ?? [];
          return (
            <div
              key={i}
              className={`day ${other ? "other" : ""} ${isToday ? "today" : ""}`}
            >
              <div className="dnum">{d.getDate()}</div>
              {evs.map((j) => (
                <button
                  key={j.id}
                  className={`ev ${j.status === "confirmed" ? "confirmed" : "scheduled"}`}
                  title={`${j.homeowner_name ?? ""}${
                    sizeSummary(j) ? ` · ${sizeSummary(j)}` : ""
                  }`}
                  onClick={() => openJob(j.id)}
                >
                  {townLabel(j)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

export function CalendarClient({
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
      <CalendarGrid jobs={jobs} />
    </JobPanelProvider>
  );
}
