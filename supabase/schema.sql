-- Fresh install: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- (Upgrading a project that used email logins? Run migrate-to-usernames.sql instead.)
--
-- Sign-in is just a username. To add a person:
--   insert into public.users (username) values ('alex');

create table if not exists public.users (
  username text primary key check (username ~ '^[a-z0-9_.-]{1,32}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.flights (
  id uuid primary key,
  username text not null references public.users on update cascade on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false
);
create table if not exists public.trips (
  id uuid primary key,
  username text not null references public.users on update cascade on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false
);
create index if not exists flights_username on public.flights (username);
create index if not exists trips_username on public.trips (username);

alter table public.users enable row level security;
alter table public.flights enable row level security;
alter table public.trips enable row level security;

-- The app can look users up but not create them (do that here, in SQL).
drop policy if exists "app reads users" on public.users;
create policy "app reads users" on public.users for select to anon, authenticated using (true);
-- Flights/trips are scoped by username in the app; the foreign key limits them to known users.
drop policy if exists "app flights" on public.flights;
create policy "app flights" on public.flights for all to anon, authenticated using (true) with check (true);
drop policy if exists "app trips" on public.trips;
create policy "app trips" on public.trips for all to anon, authenticated using (true) with check (true);
