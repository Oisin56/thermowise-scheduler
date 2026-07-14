import {
  supabaseConfigured,
  missingSupabaseKeys,
  anthropicConfigured,
} from "@/lib/env";
import { getDraftJobs, getQueries } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { PasteExtract } from "@/components/inbox/PasteExtract";
import { ManualJobForm } from "@/components/inbox/ManualJobForm";
import { DraftsAndQueries } from "@/components/inbox/DraftsAndQueries";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>Jobs inbox</h2>
        <MissingKeysNotice missing={missingSupabaseKeys()} />
      </>
    );
  }

  const [drafts, queries] = await Promise.all([getDraftJobs(), getQueries()]);

  return (
    <>
      <h2>Jobs inbox</h2>
      <p className="sub">
        Paste an email from the jobs inbox — the AI extracts the job details, or
        files it as a query. Nothing is trusted automatically: every job waits
        for your one-tap approval. (In the live version this happens on arrival.)
      </p>
      <div className="inbox-grid">
        <div>
          <PasteExtract aiReady={anthropicConfigured()} />
          <ManualJobForm />
        </div>
        <div>
          <DraftsAndQueries drafts={drafts} queries={queries} />
        </div>
      </div>
    </>
  );
}
