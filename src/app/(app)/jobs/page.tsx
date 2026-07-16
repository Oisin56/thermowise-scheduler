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
      <div className="inbox-head">
        <div>
          <h2>Jobs</h2>
          <p className="sub">
            Organised by stage. On waiting jobs, colour shows the wait — green
            under 2 weeks · orange 2–6 weeks · red 6 weeks plus. Starred jobs
            come first.
          </p>
        </div>
      </div>
      <JobsClient jobs={jobs} crews={crews} settings={settings} />
    </>
  );
}
