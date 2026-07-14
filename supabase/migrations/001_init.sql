-- ThermoWise Scheduler — initial schema (migration 001)
-- This is the exact data model from CLAUDE.md. Do not edit the schema via the
-- Supabase dashboard; change it only by adding new migration files.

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

-- ---------------------------------------------------------------------------
-- Seed rows the app expects to exist
-- ---------------------------------------------------------------------------

-- The single settings row (id = 1).
insert into settings (id) values (1);

-- v1 runs with a single crew based in Birr.
insert into crews (name, base_lat, base_lng, can_pump_walls, active)
values ('Crew 1', 53.093, -7.913, true, true);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Single-user internal tool: any authenticated (logged-in) user has full
-- access; anonymous requests are blocked. All app access happens behind the
-- email/password login.
-- ---------------------------------------------------------------------------

alter table crews      enable row level security;
alter table jobs       enable row level security;
alter table queries    enable row level security;
alter table job_events enable row level security;
alter table settings   enable row level security;

create policy "authenticated full access" on crews
  for all to authenticated using (true) with check (true);
create policy "authenticated full access" on jobs
  for all to authenticated using (true) with check (true);
create policy "authenticated full access" on queries
  for all to authenticated using (true) with check (true);
create policy "authenticated full access" on job_events
  for all to authenticated using (true) with check (true);
create policy "authenticated full access" on settings
  for all to authenticated using (true) with check (true);
