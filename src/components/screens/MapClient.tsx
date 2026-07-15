"use client";

import type { Crew, Job, Settings } from "@/lib/types";
import { JobPanelProvider } from "@/components/job-panel/JobPanelProvider";
import { MapView } from "./MapView";
import { PlanningChat } from "./PlanningChat";

export function MapClient({
  jobs,
  settings,
  crews,
  aiReady,
}: {
  jobs: Job[];
  settings: Settings;
  crews: Crew[];
  aiReady: boolean;
}) {
  return (
    <JobPanelProvider jobs={jobs} crews={crews} settings={settings}>
      <div className="map-grid">
        <MapView jobs={jobs} settings={settings} crews={crews} />
        <PlanningChat aiReady={aiReady} />
      </div>
    </JobPanelProvider>
  );
}
