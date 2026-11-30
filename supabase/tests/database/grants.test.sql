-- The grants of the API roles, stated by the migrations rather than left to the project (#214).
-- Supabase may or may not grant every statement on a new table to `anon`, `authenticated` and
-- `service_role`, as the project was made; the schema must not depend on it. Each role holds
-- exactly what the game uses: a visitor reads, a player writes a profile's nickname and their
-- achievements' columns, and only the server writes runs and the log of suspicious runs.
begin;

create extension if not exists pgtap with schema extensions;

select plan(17);

select table_privs_are('public', 'runs', 'anon', array['SELECT'], 'a visitor only reads the runs');
select table_privs_are(
  'public', 'runs', 'authenticated', array['SELECT'],
  'a player only reads the runs: the server writes them'
);
select table_privs_are('public', 'profiles', 'anon', array['SELECT'], 'a visitor only reads the profiles');
select table_privs_are(
  'public', 'profiles', 'authenticated', array['SELECT'],
  'a player reads the profiles, and writes only columns of them'
);
select column_privs_are(
  'public', 'profiles', 'id', 'authenticated', array['INSERT', 'SELECT'],
  'a player gives a new profile its id, and never changes it'
);
select column_privs_are(
  'public', 'profiles', 'nickname', 'authenticated', array['INSERT', 'SELECT', 'UPDATE'],
  'a player sets and changes the nickname'
);
select column_privs_are(
  'public', 'profiles', 'created_at', 'authenticated', array['SELECT'],
  'the time a profile was made is the database''s'
);
select table_privs_are(
  'public', 'achievements', 'anon', array['SELECT'], 'a visitor only reads the achievements'
);
select table_privs_are(
  'public', 'achievements', 'authenticated', array['SELECT'],
  'a player reads the achievements, and writes only columns of them'
);
select column_privs_are(
  'public', 'achievements', 'unlocked_at', 'authenticated', array['INSERT', 'SELECT'],
  'a player adds an achievement with its time, and never changes it'
);
select table_privs_are(
  'public', 'suspicious_runs', 'anon', array[]::text[], 'a visitor never touches the log'
);
select table_privs_are(
  'public', 'suspicious_runs', 'authenticated', array[]::text[], 'a player never touches the log'
);
select table_privs_are('public', 'best_runs', 'anon', array['SELECT'], 'a visitor reads the boards');
select table_privs_are(
  'public', 'best_runs', 'authenticated', array['SELECT'], 'a player reads the boards'
);
select ok(
  has_table_privilege('service_role', 'public.runs', 'select, insert'),
  'the server stores a run and reads it back'
);
select ok(
  has_table_privilege('service_role', 'public.suspicious_runs', 'select, insert'),
  'the server logs a suspicious run'
);
select ok(
  has_schema_privilege('anon', 'public', 'usage')
    and has_schema_privilege('authenticated', 'public', 'usage')
    and has_schema_privilege('service_role', 'public', 'usage'),
  'the API roles reach the schema'
);

select * from finish();
rollback;
