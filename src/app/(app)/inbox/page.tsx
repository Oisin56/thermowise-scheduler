import { supabaseConfigured, missingSupabaseKeys } from "@/lib/env";
import { getDraftJobs, getQueries } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { InboxClient } from "@/components/inbox/InboxClient";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>Inbox</h2>
        <MissingKeysNotice missing={missingSupabaseKeys()} />
      </>
    );
  }

  const [drafts, queries] = await Promise.all([getDraftJobs(), getQueries()]);

  return <InboxClient drafts={drafts} queries={queries} />;
}
