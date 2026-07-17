import {
  supabaseConfigured,
  missingSupabaseKeys,
  anthropicConfigured,
} from "@/lib/env";
import { getActiveJobs, getCrews, getSettings } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { MapClient } from "@/components/screens/MapClient";

export const dynamic = "force-dynamic";

export default async function MapPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>Map &amp; planning</h2>
        <MissingKeysNotice missing={missingSupabaseKeys()} />
      </>
    );
  }

  const [jobs, settings, crews] = await Promise.all([
    getActiveJobs(),
    getSettings(),
    getCrews(),
  ]);

  return (
    <>
      <h2>Map &amp; planning</h2>
      <p className="sub">
        Dot colour = waiting time. A dark ring means scheduled; blue means
        confirmed. ★ marks a priority job. Tap a pin to open the job, or pick a
        day to see that day&apos;s driving route from Birr.
      </p>
      <MapClient
        jobs={jobs}
        settings={settings}
        crews={crews}
        aiReady={anthropicConfigured()}
      />
    </>
  );
}
