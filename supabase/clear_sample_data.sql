-- ===========================================================================
-- REMOVE TEMPORARY SAMPLE DATA
-- ===========================================================================
-- Deletes the test jobs/emails added by seed_sample_data.sql. Every sample row
-- is tagged with "[SAMPLE DATA]" in raw_message (a field the app's edit form
-- never touches), so this catches them all — even ones you approved, scheduled,
-- confirmed or edited during testing.
--
-- HOW TO RUN: Supabase → SQL Editor → New query → paste all of this → Run.
-- Safe to run more than once. Your real jobs are left untouched.
-- ===========================================================================

-- Job history rows first (they reference jobs).
delete from job_events
where job_id in (select id from jobs where raw_message like '%[SAMPLE DATA]%');

-- Then the sample jobs / inbox emails themselves.
delete from jobs
where raw_message like '%[SAMPLE DATA]%';
