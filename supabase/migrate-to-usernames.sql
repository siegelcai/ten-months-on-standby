-- One-time upgrade from email logins to username logins. Keeps every existing flight and trip.
-- 1. (Already filled in for user 'cai'. To reuse, change the username below.)
-- 2. Supabase Dashboard → SQL Editor → New query → paste → Run.

begin;

create table if not exists public.users (
  username text primary key check (username ~ '^[a-z0-9_.-]{1,32}$'),
  created_at timestamptz not null default now()
);
insert into public.users (username) values ('cai') on conflict do nothing;

drop policy if exists "own flights" on public.flights;
drop policy if exists "own trips" on public.trips;

alter table public.flights add column if not exists username text references public.users on update cascade on delete cascade;
alter table public.trips add column if not exists username text references public.users on update cascade on delete cascade;
update public.flights set username = 'cai' where username is null;
update public.trips set username = 'cai' where username is null;
alter table public.flights alter column username set not null;
alter table public.trips alter column username set not null;

alter table public.flights drop column if exists user_id;
alter table public.trips drop column if exists user_id;
drop index if exists flights_user_updated;
drop index if exists trips_user_updated;
create index if not exists flights_username on public.flights (username);
create index if not exists trips_username on public.trips (username);

alter table public.users enable row level security;
drop policy if exists "app reads users" on public.users;
create policy "app reads users" on public.users for select to anon, authenticated using (true);
drop policy if exists "app flights" on public.flights;
create policy "app flights" on public.flights for all to anon, authenticated using (true) with check (true);
drop policy if exists "app trips" on public.trips;
create policy "app trips" on public.trips for all to anon, authenticated using (true) with check (true);

commit;
