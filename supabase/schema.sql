-- Fresh install: Supabase Dashboard → SQL Editor → New query → paste → Run,
-- then run migrate-to-pins.sql the same way (accounts, PINs, sessions and the privacy rules),
-- then migrate-add-countries.sql (the Countries tab).
-- (Upgrading a project that used email logins? Run migrate-to-usernames.sql, then migrate-to-pins.sql.)
--
-- People create their own accounts in the app (Settings → Cloud sync → Create account).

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
