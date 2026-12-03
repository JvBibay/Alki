-- "Where you're logged in": a list of the phones and browsers signed in to your account. Run once in Supabase:
-- SQL Editor > New query > paste > Run.
--
-- What the server learns: a device label such as "Chrome (Windows)", a rough place (city and country, worked out
-- from the connection by the web host, never the IP address itself), and when you signed in and were last active.
-- Nothing about your money. Each device adds and refreshes only its own row.

create table if not exists public.login_devices (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) <= 80),
  location    text check (char_length(location) <= 120),
  created_at  timestamptz not null default now(),
  last_active timestamptz not null default now()
);

create index if not exists login_devices_user on public.login_devices (user_id);

alter table public.login_devices enable row level security;

revoke all on public.login_devices from anon;
grant usage on schema public to authenticated;
-- Read and remove your own devices. Adding and refreshing go through touch_login_device() below.
grant select, delete on public.login_devices to authenticated;

drop policy if exists "login devices select own" on public.login_devices;
create policy "login devices select own" on public.login_devices
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "login devices delete own" on public.login_devices;
create policy "login devices delete own" on public.login_devices
  for delete to authenticated using (user_id = (select auth.uid()));

-- Called by each device when the app opens (and now and then while it stays open). Returns 'ok', or 'revoked' when
-- you removed this device from another one: the app then signs itself out. p_seen is true once this device has
-- been listed before, which is how a removed device is told apart from a brand-new one.
create or replace function public.touch_login_device(p_id uuid, p_name text, p_location text, p_seen boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in first.'; end if;
  if p_seen and not exists (select 1 from public.login_devices where id = p_id and user_id = uid) then
    return 'revoked';
  end if;
  if (select count(*) from public.login_devices where user_id = uid and id <> p_id) >= 20 then
    -- Keep the list short: drop the ones that have been quiet the longest.
    delete from public.login_devices where id in (
      select id from public.login_devices where user_id = uid and id <> p_id order by last_active asc limit 5
    );
  end if;
  -- A device id that belonged to another account on this browser moves to this one.
  delete from public.login_devices where id = p_id and user_id <> uid;
  insert into public.login_devices (id, user_id, name, location)
  values (p_id, uid, left(coalesce(nullif(trim(p_name), ''), 'Unknown device'), 80), left(nullif(trim(p_location), ''), 120))
  on conflict (id) do update
    set name = excluded.name,
        location = coalesce(excluded.location, public.login_devices.location),
        last_active = now();
  return 'ok';
end $$;

revoke all on function public.touch_login_device(uuid, text, text, boolean) from public;
revoke all on function public.touch_login_device(uuid, text, text, boolean) from anon;
grant execute on function public.touch_login_device(uuid, text, text, boolean) to authenticated;
