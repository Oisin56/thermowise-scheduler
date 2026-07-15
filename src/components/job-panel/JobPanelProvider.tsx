"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { Crew, Job, Settings } from "@/lib/types";
import { JobDetailPanel } from "./JobDetailPanel";

type Ctx = {
  openJob: (id: string) => void;
  closeJob: () => void;
  activeId: string | null;
};

const JobPanelContext = createContext<Ctx | null>(null);

export function useJobPanel(): Ctx {
  const ctx = useContext(JobPanelContext);
  if (!ctx)
    throw new Error("useJobPanel must be used inside a JobPanelProvider");
  return ctx;
}

export function JobPanelProvider({
  jobs,
  crews,
  settings,
  children,
}: {
  jobs: Job[];
  crews: Crew[];
  settings: Settings;
  children: React.ReactNode;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const openJob = useCallback((id: string) => setActiveId(id), []);
  const closeJob = useCallback(() => setActiveId(null), []);

  // Derive the active job from the current jobs prop so the panel always
  // reflects the freshest data after a server action revalidates the page.
  const activeJob = useMemo(
    () => jobs.find((j) => j.id === activeId) ?? null,
    [jobs, activeId],
  );

  const value = useMemo(
    () => ({ openJob, closeJob, activeId }),
    [openJob, closeJob, activeId],
  );

  return (
    <JobPanelContext.Provider value={value}>
      {children}
      {activeJob && (
        <JobDetailPanel
          job={activeJob}
          crews={crews}
          settings={settings}
          onClose={closeJob}
        />
      )}
    </JobPanelContext.Provider>
  );
}
