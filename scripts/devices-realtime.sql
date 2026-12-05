-- Instant "signed out from another device": lets the app hear when a device's row in login_devices is deleted.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run twice.
-- Only the random id of a removed device is sent; the app compares it with its own id and ignores the rest.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'login_devices'
  ) then
    alter publication supabase_realtime add table public.login_devices;
  end if;
end $$;
