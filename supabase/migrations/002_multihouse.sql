-- Migration 002 — multi-house allocations
--
-- Some contractor allocations cover several houses at once. We capture the
-- number of houses and the CUMULATIVE attic / walls areas so hour estimates
-- (and possible multi-day jobs) are correct.
--
-- These add to the existing `jobs` table; nothing is renamed or removed.
-- `area_sqm` from migration 001 is kept as a total for backward compatibility.

alter table jobs add column if not exists house_count int default 1;
alter table jobs add column if not exists attic_sqm numeric;   -- cumulative attic m² across houses
alter table jobs add column if not exists walls_sqm numeric;   -- cumulative walls m² across houses
