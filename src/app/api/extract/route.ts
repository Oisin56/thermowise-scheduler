import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { anthropicConfigured, supabaseConfigured } from "@/lib/env";
import { ingestEmail } from "@/lib/ingest";

// Manual paste-to-extract. Same pipeline the CloudMailin webhook uses. Results
// ALWAYS land as drafts (status 'received') or queries — never auto-approved.
export async function POST(request: Request) {
  if (!supabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase isn't configured. Add your keys (see SETUP.md)." },
      { status: 503 },
    );
  }
  if (!anthropicConfigured()) {
    return NextResponse.json(
      {
        error:
          "The AI key (ANTHROPIC_API_KEY) isn't set, so emails can't be read automatically. Add it or enter the job by hand.",
      },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let text = "";
  try {
    const body = await request.json();
    text = String(body?.text ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!text) {
    return NextResponse.json({ error: "Paste an email first." }, { status: 400 });
  }

  try {
    const result = await ingestEmail(supabase, text);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Extraction failed." },
      { status: 502 },
    );
  }
}
