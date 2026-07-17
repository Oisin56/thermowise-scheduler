import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { anthropicConfigured, supabaseConfigured } from "@/lib/env";
import { planSchedule, type ChatMessage } from "@/lib/anthropic";
import { driveTimeMatrix, type MatrixPoint } from "@/lib/mapbox";
import {
  getActivePlannerRules,
  getCrews,
  getRecentPlannerMessages,
  getSettings,
} from "@/lib/data";
import { ageDays, effectiveAreas, estimateDays, houseCount, townLabel } from "@/lib/jobs";
import type { Job } from "@/lib/types";

// Best-effort chat persistence — ignored if migration 004 hasn't been run.
async function persistMessage(
  supabase: SupabaseClient,
  role: "user" | "assistant",
  content: string,
): Promise<void> {
  try {
    await supabase.from("planner_messages").insert({ role, content });
  } catch {
    /* table may not exist yet; continuity is a nice-to-have */
  }
}

// Turn stored history into a clean user/assistant-alternating sequence that
// starts with a user turn and ends with an assistant turn, so we can safely
// append the new user message for the Anthropic call.
function alternating(msgs: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of msgs) {
    if (out.length === 0 && m.role !== "user") continue;
    if (out.length > 0 && out[out.length - 1].role === m.role) {
      out[out.length - 1] = m;
      continue;
    }
    out.push(m);
  }
  if (out.length > 0 && out[out.length - 1].role === "user") out.pop();
  return out;
}

// The planning chat. Gathers context (jobs, crews, settings, calendar, drive
// times) and asks Claude for a proposed plan. It ONLY proposes — a human taps
// Apply in the UI to commit. Never schedules anything here.
export async function POST(request: Request) {
  if (!supabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase isn't configured (see SETUP.md)." },
      { status: 503 },
    );
  }
  if (!anthropicConfigured()) {
    return NextResponse.json(
      { error: "The AI key (ANTHROPIC_API_KEY) isn't set, so the planner is off." },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  let message = "";
  try {
    const body = await request.json();
    message = String(body?.message ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!message) {
    return NextResponse.json({ error: "Ask the planner something." }, { status: 400 });
  }

  const [{ data: jobsData }, crews, settings, activeRules, recentMessages] =
    await Promise.all([
      supabase.from("jobs").select("*").order("received_at", { ascending: true }),
      getCrews(),
      getSettings(),
      getActivePlannerRules(),
      getRecentPlannerMessages(20),
    ]);

  // Continuity: prior chat (from the DB) + the new user message.
  const history: ChatMessage[] = [
    ...alternating(
      recentMessages.map((m) => ({ role: m.role, content: m.content })),
    ),
    { role: "user", content: message },
  ];

  // Persist the user's turn now (before the model call).
  await persistMessage(supabase, "user", message);

  const jobs = (jobsData ?? []) as Job[];
  // Plan over jobs that are on the board: approved / scheduled / confirmed.
  const planning = jobs.filter(
    (j) =>
      j.status === "approved" ||
      j.status === "scheduled" ||
      j.status === "confirmed",
  );

  const activeCrews = crews.filter((c) => c.active);

  // Drive-time table between base and job locations (best-effort).
  const points: MatrixPoint[] = planning
    .filter((j) => j.lat != null && j.lng != null)
    .map((j) => ({ id: j.id, lat: j.lat as number, lng: j.lng as number }));
  const driveTimes = await driveTimeMatrix(
    { lat: settings.base_lat, lng: settings.base_lng },
    points,
  );

  const context = {
    today: new Date().toISOString().slice(0, 10),
    settings: {
      day_capacity_hours: settings.day_capacity_hours,
      base: { lat: settings.base_lat, lng: settings.base_lng, name: "Birr" },
    },
    crews: activeCrews.map((c) => ({
      id: c.id,
      name: c.name,
      can_pump_walls: c.can_pump_walls,
    })),
    jobs: planning.map((j) => {
      const areas = effectiveAreas(j);
      return {
        id: j.id,
        town: townLabel(j),
        lat: j.lat,
        lng: j.lng,
        type: j.job_type,
        houses: houseCount(j),
        attic_sqm: areas.attic || null,
        walls_sqm: areas.walls || null,
        est_hours: j.est_hours,
        est_days: estimateDays(j.est_hours, settings),
        age_days: ageDays(j),
        priority_flag: j.priority_flag,
        status: j.status,
        scheduled_date: j.scheduled_date,
        crew_id: j.crew_id,
      };
    }),
    drive_times_minutes: driveTimes ?? "unavailable",
  };

  try {
    const result = await planSchedule(
      JSON.stringify(context),
      history,
      context.today,
      new Date().toLocaleDateString("en-IE", { weekday: "long" }),
      activeRules.map((r) => r.rule_text),
    );

    // Guard rail: never allow the planner to move a confirmed job.
    const confirmedIds = new Set(
      planning.filter((j) => j.status === "confirmed").map((j) => j.id),
    );
    const validIds = new Set(planning.map((j) => j.id));
    result.assignments = result.assignments.filter(
      (a) => validIds.has(a.id) && !confirmedIds.has(a.id),
    );

    // Persist the assistant's reply for continuity next session.
    await persistMessage(supabase, "assistant", result.reply);

    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Planning failed." },
      { status: 502 },
    );
  }
}
