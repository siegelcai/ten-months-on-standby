-- One-time upgrade: sync the Countries tab (every country you've ever been to, marked by hand).
-- Supabase Dashboard → SQL Editor → New query → paste → Run. Safe to run more than once.
-- Run migrate-to-pins.sql first. This only adds a table; flights and trips are not touched.

begin;

-- id is the ISO alpha-2 country code, so each user has at most one row per country.
create table if not exists public.countries (
  username text not null references public.users on update cascade on delete cascade,
  id text not null check (id ~ '^[A-Z]{2}$'),
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  primary key (username, id)
);

alter table public.countries enable row level security;
grant select, insert, update, delete on public.countries to anon, authenticated;
drop policy if exists "own countries" on public.countries;
create policy "own countries" on public.countries for all to anon, authenticated
  using (username = (select public.app_user())) with check (username = (select public.app_user()));

commit;

notify pgrst, 'reload schema';
