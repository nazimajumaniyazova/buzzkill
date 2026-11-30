-- The grants of the API roles, stated here rather than left to the project (#214).
--
-- The migrations so far kept what Supabase grants on a new table to `anon`, `authenticated` and
-- `service_role`, and revoked the statements a role must not use. Whether a project grants them at
-- all is a choice made when it is created ("Grant API access to new tables automatically"). A
-- project made without it could not read the boards, while every test passed on the local stack.
-- So every table starts from nothing here, and each role gets exactly what the game uses. Row
-- Level Security still decides which rows (20261120114512_row_level_security.sql).

grant usage on schema public to anon, authenticated, service_role;

-- Revoking a table's privileges revokes the column privileges on it too, so they are granted again.
revoke all on table public.runs, public.profiles, public.achievements, public.suspicious_runs
  from anon, authenticated, service_role;

-- Anyone reads the runs, the profiles and the achievements.
grant select on table public.runs, public.profiles, public.achievements to anon, authenticated;

-- A player names their profile, and adds their achievements; the merge function does the rest.
grant insert (id, nickname), update (nickname) on table public.profiles to authenticated;
grant insert (user_id, achievement_id, unlocked_at) on table public.achievements to authenticated;

-- The server key: the submit-run function stores runs and logs suspicious ones, and the smoke test
-- seeds and reads them. It bypasses Row Level Security, not the grants.
grant all on table public.runs, public.profiles, public.achievements, public.suspicious_runs
  to service_role;
