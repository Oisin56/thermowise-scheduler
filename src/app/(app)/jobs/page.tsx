import { supabaseConfigured, missingSupabaseKeys } from "@/lib/env";
import { getActiveJobs, getCrews, getSettings } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { JobsClient } from "@/components/screens/JobsClient";

export const dynamic = "force-dynamic";

export default async function JobsPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>All jobs</h2>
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
      <h2>All jobs</h2>
      <p className="sub">
        Colour shows how long a job has been waiting. Green under 2 weeks ·
        orange 2–6 weeks · red 6 weeks plus. Starred jobs come first.
      </p>
      <JobsClient jobs={jobs} crews={crews} settings={settings} />
    </>
  );
}
