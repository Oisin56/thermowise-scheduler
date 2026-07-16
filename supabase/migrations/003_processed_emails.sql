-- Migration 003 — inbound email de-duplication
--
-- CloudMailin (our inbound email provider) retries a webhook if it doesn't get
-- a quick 2xx, so the same email can arrive more than once. We record each
-- email's Message-ID header the moment we accept it; if we see that id again we
-- skip it. This makes the webhook safely idempotent.
--
-- Emails with no Message-ID fall back to a content hash key (see /api/inbound).

create table if not exists processed_emails (
  message_id text primary key,          -- Message-ID header, or "sha256:<hash>" fallback
  processed_at timestamptz not null default now()
);

alter table processed_emails enable row level security;

-- Same policy shape as every other table: logged-in users get full access,
-- anonymous is blocked. The webhook itself writes with the service-role key,
-- which bypasses RLS.
create policy "authenticated full access" on processed_emails
  for all to authenticated using (true) with check (true);
