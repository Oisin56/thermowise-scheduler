"use client";

import type { Crew, Job, Settings } from "@/lib/types";
import { JobPanelProvider } from "@/components/job-panel/JobPanelProvider";
import { MapView } from "./MapView";

export function MapClient({
  jobs,
  settings,
  crews,
}: {
  jobs: Job[];
  settings: Settings;
  crews: Crew[];
}) {
  return (
    <JobPanelProvider jobs={jobs} crews={crews}>
      <div className="map-grid">
        <MapView jobs={jobs} settings={settings} crews={crews} />
        <div className="card">
          <div
            style={{
              fontFamily: "var(--disp)",
              fontWeight: 700,
              fontSize: 15,
              textTransform: "uppercase",
              letterSpacing: ".04em",
              marginBottom: 8,
            }}
          >
            Planning assistant
          </div>
          <p className="sub">
            The AI planner that packs your week by drive time and job age is
            coming in the next update. For now, schedule jobs by tapping a pin
            and picking a date.
          </p>
        </div>
      </div>
    </JobPanelProvider>
  );
}
