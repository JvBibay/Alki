-- Cloud backup history: keeps earlier copies of your backup, so a bad sync can be undone.
-- Run once in Supabase (after snapshots.sql and limits.sql): SQL Editor > New query > paste > Run.
-- Safe to run more than once.
--
-- Every time the backup row is overwritten, the copy being replaced is saved here first, when
--   - nothing was saved for this user in the last hour (so you get roughly hourly points), or
--   - the new backup is much smaller than the old one (a quarter or more). The backup is encrypted, but its
--     size follows the size of your data, so a big drop is a sign something went wrong. That copy is kept
--     right away, whatever the hour.
-- The 15 newest copies are kept. Everything stays encrypted with your sync passphrase, same as the backup.
-- The app can list and read your own copies and delete them; only the trigger below can add them.

create table if not exists public.snapshot_history (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  data     jsonb not null,
  saved_at timestamptz not null            -- when that copy was originally saved to the cloud
);

create index if not exists snapshot_history_user_idx on public.snapshot_history (user_id, saved_at desc);

alter table public.snapshot_history enable row level security;
alter table public.snapshot_history force row level security;

revoke all on public.snapshot_history from anon, authenticated;
grant select, delete on public.snapshot_history to authenticated;

drop policy if exists "snapshot_history select own" on public.snapshot_history;
create policy "snapshot_history select own" on public.snapshot_history
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "snapshot_history delete own" on public.snapshot_history;
create policy "snapshot_history delete own" on public.snapshot_history
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.snapshots_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  last_saved timestamptz;
  shrank boolean;
begin
  shrank := octet_length(new.data::text) * 4 < octet_length(old.data::text) * 3;
  select max(saved_at) into last_saved from public.snapshot_history where user_id = old.user_id;
  if shrank or last_saved is null or last_saved < now() - interval '1 hour' then
    insert into public.snapshot_history (user_id, data, saved_at) values (old.user_id, old.data, old.updated_at);
    delete from public.snapshot_history
    where user_id = old.user_id
      and id not in (select id from public.snapshot_history where user_id = old.user_id order by saved_at desc, id desc limit 15);
  end if;
  return new;
end $$;

revoke all on function private.snapshots_keep_history() from public, anon, authenticated;

drop trigger if exists snapshots_keep_history on public.snapshots;
create trigger snapshots_keep_history after update on public.snapshots
  for each row execute function private.snapshots_keep_history();

-- ---------------------------------------------------------------------------------------------------------------
-- CHECK: after a few saves, this shows your earlier copies (run while signed in through the app, or as admin):
--   select user_id, count(*), min(saved_at), max(saved_at) from public.snapshot_history group by user_id;
