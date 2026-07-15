import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { anthropicConfigured, supabaseConfigured } from "@/lib/env";
import { planSchedule, type ChatMessage } from "@/lib/anthropic";
import { driveTimeMatrix, type MatrixPoint } from "@/lib/mapbox";
import { getCrews, getSettings } from "@/lib/data";
import { ageDays, effectiveAreas, estimateDays, houseCount, townLabel } from "@/lib/jobs";
import type { Job } from "@/lib/types";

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

  let history: ChatMessage[] = [];
  try {
    const body = await request.json();
    if (Array.isArray(body?.history)) {
      history = body.history
        .filter(
          (m: unknown) =>
            m &&
            typeof (m as ChatMessage).content === "string" &&
            ((m as ChatMessage).role === "user" ||
              (m as ChatMessage).role === "assistant"),
        )
        .slice(-12);
    }
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (history.length === 0 || history[history.length - 1].role !== "user") {
    return NextResponse.json({ error: "Ask the planner something." }, { status: 400 });
  }

  const [{ data: jobsData }, crews, settings] = await Promise.all([
    supabase.from("jobs").select("*").order("received_at", { ascending: true }),
    getCrews(),
    getSettings(),
  ]);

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
    );

    // Guard rail: never allow the planner to move a confirmed job.
    const confirmedIds = new Set(
      planning.filter((j) => j.status === "confirmed").map((j) => j.id),
    );
    const validIds = new Set(planning.map((j) => j.id));
    result.assignments = result.assignments.filter(
      (a) => validIds.has(a.id) && !confirmedIds.has(a.id),
    );

    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Planning failed." },
      { status: 502 },
    );
  }
}
