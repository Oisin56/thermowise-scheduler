-- Migration 005 — multi-job (batch) ingestion
--
-- One inbound email can now carry MANY jobs (a spreadsheet or PDF attachment
-- with a dozen addresses). Each row still becomes its own `jobs` draft, but we
-- tag the drafts so the inbox can group them and flag the awkward ones:
--
--   * batch_id        — groups drafts that came from the same email (null for
--                       ordinary single-job emails and manual entries, so those
--                       render exactly as before).
--   * batch_source    — where the rows came from, e.g. "jobs_wk29.xlsx".
--   * needs_attention — row is missing critical data (no address AND no
--                       eircode) or the model wasn't confident; shown, not lost.
--   * attention_reason— short plain-English why, for the reviewer.
--   * duplicate_of    — set when contractor+job_ref already exists (an existing
--                       job or another pending draft). Shown as "already in
--                       system" and skipped by "approve all clean rows".
--
-- All add to the existing `jobs` table; nothing is renamed or removed.

alter table jobs add column if not exists batch_id uuid;
alter table jobs add column if not exists batch_source text;
alter table jobs add column if not exists needs_attention boolean not null default false;
alter table jobs add column if not exists attention_reason text;
alter table jobs add column if not exists duplicate_of uuid references jobs(id) on delete set null;

create index if not exists jobs_batch_id_idx on jobs (batch_id);
