-- Migration 004 — planner memory
--
-- Gives the AI planner a memory across sessions:
--   * planner_rules   — the owner's STANDING scheduling preferences, in plain
--                       English (e.g. "never book Fridays after 2pm"). Injected
--                       into every planning call.
--   * planner_messages — the running chat history, so the planner keeps context
--                       even after a page reload / new session.
--
-- Both add to the schema; nothing existing is changed.

create table if not exists planner_rules (
  id uuid primary key default gen_random_uuid(),
  rule_text text not null,
  active boolean not null default true,
  source text not null default 'manual'
    check (source in ('manual', 'from_chat')),
  created_at timestamptz not null default now()
);

create table if not exists planner_messages (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists planner_messages_created_at_idx
  on planner_messages (created_at);

-- Same RLS shape as every other table: logged-in users get full access,
-- anonymous is blocked. Server actions/routes use the request-scoped client.
alter table planner_rules    enable row level security;
alter table planner_messages enable row level security;

create policy "authenticated full access" on planner_rules
  for all to authenticated using (true) with check (true);
create policy "authenticated full access" on planner_messages
  for all to authenticated using (true) with check (true);
