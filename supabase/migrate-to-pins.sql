-- One-time upgrade: self-serve accounts with a 4-digit PIN, and each user's data private to them.
-- Supabase Dashboard → SQL Editor → New query → paste → Run. Safe to run more than once.
--
-- Existing users (e.g. 'cai') have no PIN yet: the first sign-in after this upgrade sets it,
-- so sign in on your phone right after running this.
--
-- How it works: sign_in / create_account check the PIN and hand back a random session token.
-- The app sends it on every request as the `x-session` header, and row-level security only
-- shows or accepts rows whose username matches that session. Wrong PINs lock the account
-- (15 min after 5 misses, doubling each further 5, capped at 16 h), so 4 digits can't be brute-forced.

begin;

create extension if not exists pgcrypto with schema extensions;

alter table public.users add column if not exists pin_hash text;
alter table public.users add column if not exists failed_attempts int not null default 0;
alter table public.users add column if not exists locked_until timestamptz;

create table if not exists public.sessions (
  token text primary key,
  username text not null references public.users on update cascade on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists sessions_username on public.sessions (username);
alter table public.sessions enable row level security; -- no policies: only the functions below touch it

-- The username behind this request's x-session header (null if none or unknown).
create or replace function public.app_user() returns text
language sql stable security definer set search_path = public as $$
  select s.username from public.sessions s
  where s.token = (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-session')
$$;

create or replace function public.new_session(u text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text := encode(gen_random_bytes(32), 'hex');
begin
  insert into public.sessions (token, username) values (t, u);
  return t;
end $$;
revoke execute on function public.new_session(text) from public, anon, authenticated;

-- Returns {username, token} or {error}. (Errors are returned, not raised, so failed-attempt counts are kept.)
create or replace function public.create_account(p_username text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u text := lower(btrim(coalesce(p_username, '')));
begin
  if u !~ '^[a-z0-9_.-]{1,32}$' then
    return json_build_object('error', 'Usernames can use a–z, 0–9, dots, dashes and underscores (up to 32).');
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return json_build_object('error', 'PIN must be 4 digits.'); end if;
  insert into public.users (username, pin_hash) values (u, crypt(p_pin, gen_salt('bf', 8))) on conflict (username) do nothing;
  if not found then return json_build_object('error', 'That username is taken.'); end if;
  return json_build_object('username', u, 'token', public.new_session(u));
end $$;

create or replace function public.sign_in(p_username text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  u text := lower(btrim(coalesce(p_username, '')));
  r public.users;
  n int;
begin
  select * into r from public.users where username = u for update;
  if not found then return json_build_object('error', 'Wrong username or PIN.'); end if;
  if r.locked_until > now() then
    return json_build_object('error', format('Too many wrong PINs. Try again in %s min.', ceil(extract(epoch from r.locked_until - now()) / 60)));
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return json_build_object('error', 'PIN must be 4 digits.'); end if;

  if r.pin_hash is null then
    -- Account from before PINs: the first sign-in chooses its PIN.
    update public.users set pin_hash = crypt(p_pin, gen_salt('bf', 8)), failed_attempts = 0, locked_until = null where username = u;
  elsif r.pin_hash is distinct from crypt(p_pin, r.pin_hash) then
    n := r.failed_attempts + 1;
    update public.users set failed_attempts = n,
      locked_until = case when n % 5 = 0 then now() + interval '15 minutes' * power(2, least(n / 5 - 1, 6)) end
    where username = u;
    if n % 5 = 0 then
      return json_build_object('error', format('Too many wrong PINs. Try again in %s min.', 15 * power(2, least(n / 5 - 1, 6))::int));
    end if;
    return json_build_object('error', 'Wrong username or PIN.');
  else
    update public.users set failed_attempts = 0, locked_until = null where username = u;
  end if;
  return json_build_object('username', u, 'token', public.new_session(u));
end $$;

create or replace function public.sign_out(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.sessions where token = p_token
$$;

-- Lock the tables down: users is no longer readable, and rows are only visible to their owner.
drop policy if exists "app reads users" on public.users;
drop policy if exists "app flights" on public.flights;
drop policy if exists "app trips" on public.trips;
drop policy if exists "own flights" on public.flights;
drop policy if exists "own trips" on public.trips;
create policy "own flights" on public.flights for all to anon, authenticated
  using (username = (select public.app_user())) with check (username = (select public.app_user()));
create policy "own trips" on public.trips for all to anon, authenticated
  using (username = (select public.app_user())) with check (username = (select public.app_user()));

commit;
