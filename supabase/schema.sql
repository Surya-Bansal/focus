-- Run this once in the Supabase SQL editor.
-- The anon key in the app can read and write this table.
-- Keep the project URL private. This is a household app, not a public API.
-- Each person gets one row keyed by id (a clean slug of their name).

create table if not exists focus_profiles (
  id text primary key,
  name text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table focus_profiles enable row level security;

drop policy if exists "household focus profiles" on focus_profiles;
create policy "household focus profiles" on focus_profiles
  for all using (true) with check (true);

-- New Supabase projects do not let the app see tables until these grants exist.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.focus_profiles to anon, authenticated, service_role;

notify pgrst, 'reload schema';
