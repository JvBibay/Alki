-- "Recent sign-ins": a short history of when and where your account was signed in, including devices that were since
-- signed out. Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run twice.
-- (Run scripts/devices.sql first if you have not already: this replaces its touch_login_device function.)
--
-- What the server learns is what it already has for "Where you're logged in": a device label such as
-- "Chrome (Windows)", a rough place (city and country, never the IP address) and the time. Nothing about your money.
-- Only the server writes to this table, so a signed-in device can't add or edit entries; you can only read your own.
-- The last 30 sign-ins are kept.

create table if not exists public.login_history (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  device_id    uuid not null,
  name         text not null check (char_length(name) <= 80),
  location     text check (char_length(location) <= 120),
  signed_in_at timestamptz not null default now()
);

create index if not exists login_history_user on public.login_history (user_id, signed_in_at desc);

alter table public.login_history enable row level security;

revoke all on public.login_history from anon;
grant usage on schema public to authenticated;
grant select on public.login_history to authenticated;

drop policy if exists "login history select own" on public.login_history;
create policy "login history select own" on public.login_history
  for select to authenticated using (user_id = (select auth.uid()));

-- Same as before, plus: when this device was not listed yet (a new sign-in), record it in the history.
create or replace function public.touch_login_device(p_id uuid, p_name text, p_location text, p_seen boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  existed boolean;
  label text := left(coalesce(nullif(trim(p_name), ''), 'Unknown device'), 80);
  place text := left(nullif(trim(p_location), ''), 120);
begin
  if uid is null then raise exception 'Please sign in first.'; end if;
  select exists (select 1 from public.login_devices where id = p_id and user_id = uid) into existed;
  if p_seen and not existed then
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
  values (p_id, uid, label, place)
  on conflict (id) do update
    set name = excluded.name,
        location = coalesce(excluded.location, public.login_devices.location),
        last_active = now();
  if not existed then
    insert into public.login_history (user_id, device_id, name, location) values (uid, p_id, label, place);
    delete from public.login_history where id in (
      select id from public.login_history where user_id = uid order by signed_in_at desc offset 30
    );
  end if;
  return 'ok';
end $$;

revoke all on function public.touch_login_device(uuid, text, text, boolean) from public;
revoke all on function public.touch_login_device(uuid, text, text, boolean) from anon;
grant execute on function public.touch_login_device(uuid, text, text, boolean) to authenticated;
