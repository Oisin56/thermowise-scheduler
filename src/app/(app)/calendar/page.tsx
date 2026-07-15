import { supabaseConfigured, missingSupabaseKeys } from "@/lib/env";
import { getActiveJobs, getCrews, getSettings } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { CalendarClient } from "@/components/screens/CalendarClient";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>Calendar</h2>
        <MissingKeysNotice missing={missingSupabaseKeys()} />
      </>
    );
  }

  const [jobs, crews, settings] = await Promise.all([
    getActiveJobs(),
    getCrews(),
    getSettings(),
  ]);

  return (
    <>
      <h2>Calendar</h2>
      <p className="sub">
        Amber = scheduled, awaiting confirmation. Blue = confirmed. Tap an event
        to open the job.
      </p>
      <CalendarClient jobs={jobs} crews={crews} settings={settings} />
    </>
  );
}
