# ThermoWise Scheduler — Build Brief

## What this is

A scheduling tool for Thermowise Insulations (Birr, Co. Offaly — SEAI-registered attic
and cavity-wall insulation contractor). One sentence, test every feature against it:

> **Turn a messy jobs inbox into a confirmed calendar.**

Jobs arrive as unstructured emails from upstream one-stop-shop contractors
(EnergyFirst-type companies). The app extracts them with AI, maps them, helps plan
efficient days, and closes the loop with a confirmation request. It is NOT an
invoicing tool, CRM, or job-completion/evidence tool. The pipeline ends at "done".

A working HTML prototype exists (`prototype/thermowise-scheduler.html`) — treat it as
the design spec for look, feel, and interaction patterns.

## Stack

- **Next.js (App Router) on Vercel**, TypeScript
- **Supabase**: Postgres + Auth (single email/password login for v1). Schema lives in
  SQL migration files in the repo — never edit schema via dashboard.
- **CloudMailin inbound** webhook for email ingestion (v1 interim: owner auto-forwards
  from his existing inbox to the CloudMailin address; custom MX on
  thermowise.ie comes later)
- **Mapbox**: GL JS (map), Geocoding (Eircode/address → lat/lng, pin draggable to
  correct), Directions/Matrix (routes + drive times)
- **Anthropic API** (server-side only): email extraction + planning chat
- **No Twilio in v1.** Confirmation SMS = button that opens the native SMS app with a
  pre-filled message (`sms:` link). Real Twilio loop is a later stage.

## Data model

```sql
-- crews: schema supports many, v1 UI assumes one
create table crews (
  id uuid primary key default gen_random_uuid(),
  name text not null,              -- "Crew 1"
  base_lat numeric, base_lng numeric,  -- defaults to Birr
  can_pump_walls boolean default true,
  active boolean default true
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  contractor text,                 -- sending company name
  job_ref text,                    -- THEIR reference — prominent everywhere
  homeowner_name text,
  homeowner_phone text,
  address_text text,
  eircode text,
  lat numeric, lng numeric,        -- geocoded; user-correctable via pin drag
  job_type text check (job_type in ('attic','walls','both','attic_storage','new_build')),
  area_sqm numeric,                -- nullable
  est_hours numeric,               -- computed from rates; manual for new_build
  status text not null default 'received'
    check (status in ('received','approved','scheduled','confirmed','done','lost')),
  confirm_with text default 'homeowner'
    check (confirm_with in ('homeowner','contractor')),
  priority_flag boolean default false,   -- manual override; starred on map/list
  crew_id uuid references crews(id),   -- nullable until scheduled
  received_at timestamptz not null default now(),
  scheduled_date date,
  scheduled_slot int,              -- order within the day
  confirmed_at timestamptz,
  completed_at timestamptz,
  notes text,
  raw_message text                 -- original email body, always kept
);

create table queries (              -- non-job emails that hit the inbox
  id uuid primary key default gen_random_uuid(),
  summary text,
  raw_message text,
  related_job_id uuid references jobs(id),  -- set when AI matches a job_ref
  resolved boolean default false,
  received_at timestamptz default now()
);

create table job_events (           -- lightweight activity log per job
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id),
  event_type text,                 -- 'note','call','status_change','confirmation_sent'
  body text,
  created_at timestamptz default now()
);

create table settings (             -- single row
  id int primary key default 1,
  day_capacity_hours numeric default 8,
  rate_attic_sqm_per_hr numeric default 40,
  rate_walls_sqm_per_hr numeric default 25,
  setup_mins_attic int default 30,
  setup_mins_walls int default 45,
  base_lat numeric default 53.093,   -- Birr
  base_lng numeric default -7.913
);
```

### Rules baked into the model

- **Age is computed, never stored**: `now() - received_at`, bucketed
  green (<14d) / orange (14–41d) / red (42d+). Applies to unscheduled jobs only.
- **`est_hours`** = `attic_sqm / attic_rate + walls_sqm / walls_rate + setup × house_count`.
  For `new_build`: hours can be entered manually, or auto-calculated from its
  areas like any other job. New builds are a large share of the workload and are
  scheduled normally (NOT excluded from day-packing).
- **Multi-house allocations** (migration 002): a job may cover several houses.
  `house_count`, plus cumulative `attic_sqm` / `walls_sqm`, drive the hour
  estimate and can push a job to multiple days (`est_days = ceil(est_hours /
  day_capacity_hours)`). `area_sqm` is retained as a total for reference.
- **`confirm_with` defaults**: 'homeowner'; auto-switch to 'contractor' when
  `job_type = 'new_build'` OR homeowner fields are empty. Always user-overridable.
- **Priority**: waiting time (age bucket) is the default priority signal.
  `priority_flag` is a manual override — starred jobs sort first everywhere and the
  planner must schedule them soonest. Star rendered beside the pin on the map and
  before the town name in lists.
- **Rates are the owner's to tune** in Settings — defaults above are placeholders.

## Status machine

`received → approved → scheduled → confirmed → done` (+ `lost` exit from any
pre-scheduled state). Every UI element is a projection of this field:

| status    | list chip                        | map pin                          |
|-----------|----------------------------------|----------------------------------|
| received  | (in Inbox, not on map)           | —                                |
| approved  | age chip green/orange/red        | dot coloured by age bucket       |
| scheduled | amber "awaiting confirmation"    | age-coloured dot + dark ring     |
| confirmed | blue chip with date              | solid blue dot + dark ring       |
| done      | grey                             | removed from map                 |

## Screens (5 + the job detail panel)

**Job detail panel** — the app's workhorse, opened by tapping ANY job anywhere
(list row, map pin, calendar event), scheduled or not. Slide-over on desktop,
full-sheet on mobile. Contains:
- All fields (editable), the raw source email, and the job_events log
- **Manual schedule / reschedule**: date picker (+ crew picker when multi-crew) —
  the AI planner is a convenience, never the only path to scheduling
- **Priority star toggle** (`priority_flag`)
- **Contact actions**: Call homeowner (`tel:`), Text homeowner (`sms:` pre-filled),
  Email contractor (`mailto:` with job_ref in the subject) — each logs a job_event
- Status actions in context: request confirmation, mark confirmed, mark done,
  mark lost
- Draggable map pin to correct the geocode

1. **Inbox** — extracted drafts awaiting one-tap approve/discard (AI output is NEVER
   auto-trusted); open queries with resolve action and badge count. Also a manual
   paste-to-extract box (same code path as the webhook) and a quick manual job form
   for phone-call jobs.
2. **Jobs** — list sorted starred-first, then unscheduled-oldest-first. Row: star
   (if flagged), town, type (new_build gets a distinct badge), m², contractor +
   job_ref, homeowner, status chip, actions. Row tap opens the detail panel.
3. **Map** — Mapbox, pins per the table above; starred jobs get a ★ beside the pin.
   Pin tap opens the detail panel; hover shows the summary card (town, type, m²,
   contractor, ref, wait days, schedule date; new_build badge). Day routes drawn via
   Directions API, one colour per day (per crew per day once >1 crew). Base pin at
   Birr. **Planning chat panel** lives here.
4. **Calendar** — month view; amber = scheduled, blue = confirmed. Becomes one lane
   per crew when a second active crew exists. Tap event → job card.
5. **Settings** — rates, day capacity, crew management (add crew = unlocks
   multi-crew UI), base location.

## AI integration (two server routes)

### `/api/extract` (manual paste) and `/api/inbound` (CloudMailin webhook) share one pipeline
Claude Sonnet classifies job vs query and returns strict JSON:
contractor, job_ref, homeowner, phone, address, eircode, job_type, sqm,
confirm_with suggestion, summary. Then geocode via Mapbox (NOT the LLM). Queries:
attempt job_ref match to link `related_job_id`; recognise "date works for us"
contractor replies and offer one-tap "mark job confirmed".

### `/api/plan` (chat panel)
Context: unscheduled + scheduled jobs (id, town, lat/lng, type, sqm, est_hours,
age_days, priority_flag, status), crew list, settings, existing calendar, and a
Mapbox Matrix drive-time table between base + job locations. Rules in prompt: pack
days by est_hours vs capacity; cluster by drive time; **priority_flag jobs are
scheduled soonest, before age is considered**; then prioritise oldest; never move
confirmed jobs; new_build scheduled normally like any other job (by size,
location and hours); multi-day jobs (often multi-house) start on their assigned
day and reserve the following consecutive weekdays; if >1 crew, assign crew_id
respecting can_pump_walls.
Output contract: `{"reply": string, "assignments":[{"id","date","crew_id"}]}`.
**Chat proposes; a human-tapped Apply button commits.** Applying sets
status='scheduled' and logs a job_event.

## Confirmation flow (v1, no Twilio)

On schedule: job card shows "Request confirmation" → generates message per
`confirm_with` (homeowner: friendly booking text; contractor: "Job {ref} scheduled
for {date}, please confirm site access") → opens `sms:`/`mailto:` pre-filled →
logs 'confirmation_sent' event. "Mark confirmed" is a manual tap when the reply
lands. Nag indicator: scheduled + unconfirmed within 48h of the date = warning
banner on Jobs, Map, and Calendar.

## Design tokens (from the prototype — keep them)

- Brand green `#207034` (site theme colour), dark variant `#174F25` — header, primary buttons
- Background `#EEF2ED`, cards white, lines `#D6DDD4`
- Age: green `#3CB35C` / orange `#E8871E` / red `#D64545`; confirmed blue `#2F6FE4`;
  scheduled amber `#F5C518` accents
- Type: Barlow Semi Condensed (display, uppercase, tracked) + Inter (body)
- **Phone-first**: big tap targets, minimal typing, works one-thumbed in a van.
  Owner's logo SVGs (wordmark + square badge) to be added to `/public` when supplied.

## Build order (each stage shippable)

1. Scaffold: create-next-app, Supabase client, auth, migration 001 (full schema),
   deploy walking skeleton to Vercel.
2. Jobs list + manual job form + Settings. App is already usable.
3. `/api/extract` + Inbox with paste-to-extract + approve flow + queries.
4. CloudMailin inbound webhook (`/api/inbound`) → same extract path, with
   Message-ID de-duplication.
5. Map: Mapbox pins with full status/age encoding + geocode-on-approve + pin drag.
6. Calendar view.
7. `/api/plan` chat + Apply, with Matrix drive times.
8. Day routes drawn on map.
9. Confirmation flow (sms:/mailto: version) + nag banner.
10. Multi-crew UI activation (lanes, per-crew routes) — build only when crew #2 is real.

## Explicit non-features (do not build)

Invoicing/payments, job photos/completion evidence, contractor-facing portal,
homeowner accounts, quotes (work is subcontracted — no quoting stage), push
notifications, native app. If a request maps to one of these, flag it instead of
building it.

## Env vars

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_MAPBOX_TOKEN`,
`CLOUDMAILIN_WEBHOOK_SECRET`. All in Vercel + `.env.local`; `.env*` gitignored.

## Open items (get from the owner, don't guess)

1. Real m²/hour rates per job type → Settings defaults.
2. Logo SVG files (wordmark + square badge).
3. Whether attic_storage jobs are common enough to need their own rate row.
