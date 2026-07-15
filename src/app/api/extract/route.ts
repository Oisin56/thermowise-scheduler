import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { anthropicConfigured, supabaseConfigured } from "@/lib/env";
import { extractEmail } from "@/lib/anthropic";
import { defaultConfirmWith } from "@/lib/jobs";

// Shared extraction path used by the manual paste box now, and by the Postmark
// webhook in a later stage. Extraction results ALWAYS land as drafts (jobs with
// status 'received') or queries — never auto-approved.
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
    return NextResponse.json(
      { error: "Paste an email first." },
      { status: 400 },
    );
  }

  let extracted;
  try {
    extracted = await extractEmail(text);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Extraction failed." },
      { status: 502 },
    );
  }

  // ---- Non-job email → file as a query ----
  if (!extracted.is_job) {
    let relatedJobId: string | null = null;
    if (extracted.job_ref) {
      const { data: match } = await supabase
        .from("jobs")
        .select("id")
        .eq("job_ref", extracted.job_ref)
        .limit(1)
        .maybeSingle();
      relatedJobId = match?.id ?? null;
    }

    const { error } = await supabase.from("queries").insert({
      summary: extracted.summary ?? "Query",
      raw_message: text,
      related_job_id: relatedJobId,
      resolved: false,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      kind: "query",
      matched_job: Boolean(relatedJobId),
      is_confirmation: extracted.is_confirmation,
    });
  }

  // ---- Job email → land as a DRAFT (status 'received') awaiting approval ----
  const confirmWith =
    extracted.confirm_with ??
    defaultConfirmWith(extracted.job_type, extracted.homeowner, extracted.phone);

  const atticSqm = extracted.attic_sqm;
  const wallsSqm = extracted.walls_sqm;
  const areaTotal =
    atticSqm != null || wallsSqm != null
      ? (atticSqm ?? 0) + (wallsSqm ?? 0)
      : extracted.sqm;

  const { error } = await supabase.from("jobs").insert({
    contractor: extracted.contractor,
    job_ref: extracted.job_ref,
    homeowner_name: extracted.homeowner,
    homeowner_phone: extracted.phone,
    address_text: extracted.address,
    eircode: extracted.eircode,
    job_type: extracted.job_type,
    house_count: extracted.house_count ?? 1,
    attic_sqm: atticSqm,
    walls_sqm: wallsSqm,
    area_sqm: areaTotal,
    confirm_with: confirmWith,
    status: "received", // draft — never auto-approved
    raw_message: text,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ kind: "draft" });
}
