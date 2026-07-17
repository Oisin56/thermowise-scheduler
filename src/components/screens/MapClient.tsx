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
  plannerHistory = [],
  activeRuleCount = 0,
}: {
  jobs: Job[];
  settings: Settings;
  crews: Crew[];
  aiReady: boolean;
  plannerHistory?: { role: "user" | "assistant"; content: string }[];
  activeRuleCount?: number;
}) {
  return (
    <JobPanelProvider jobs={jobs} crews={crews} settings={settings}>
      <div className="map-grid">
        <MapView jobs={jobs} settings={settings} crews={crews} />
        <PlanningChat
          aiReady={aiReady}
          initialMessages={plannerHistory}
          activeRuleCount={activeRuleCount}
        />
      </div>
    </JobPanelProvider>
  );
}
