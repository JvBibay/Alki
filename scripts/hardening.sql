-- Hardening pass. Run in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once, in any order.
-- Needs the other scripts to have been run first (feedback, testimonials-secure, admin, feedback-attachments, limits).
--
-- RUN THIS LAST, and run it again after re-running any of: testimonials.sql, testimonials-secure.sql,
-- feedback-attachments.sql. Those older scripts recreate looser rules (full names for the public, no upload limits);
-- this file puts the strict versions back.
--
-- 1. Testimonial names: the public could read the full display_name straight from the table (the "J***" mask only
--    existed in the view). Now a masked `author` column is the only name anyone but an admin can read.
-- 2. Feedback screenshot paths: a row may only point at a file inside the sender's own folder.
-- 3. Feedback screenshot uploads: re-asserts the strict upload rule from limits.sql (own folder, plain file name,
--    at most 10 a day and 50 in total), in case feedback-attachments.sql was run after it.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Masked testimonial author
-- ---------------------------------------------------------------------------------------------------------------
-- Computed by the database from display_name, so it can never be less masked than "J***".
alter table public.feedback add column if not exists author text generated always as (
  coalesce(nullif(left(btrim(display_name), 1), '') || '***', 'Kwenta user')
) stored;

-- The public view reads only the masked column.
drop view if exists public.public_testimonials;
create view public.public_testimonials with (security_invoker = true) as
  select id, message, author, created_at
  from public.feedback
  where approved = true and public_ok = true
  order by created_at desc
  limit 30;

revoke all on public.public_testimonials from public;
grant select on public.public_testimonials to anon, authenticated;

-- Column access: nobody reads display_name from the table any more (admins get it through admin_feedback(),
-- which runs with the owner's rights). user_id was never readable.
revoke select on public.feedback from anon;
grant usage on schema public to anon;
grant select (id, message, author, created_at, approved, public_ok) on public.feedback to anon;

revoke select on public.feedback from authenticated;
grant select (id, kind, message, rating, contact_ok, public_ok, author, approved, status, screen, app_version, created_at, attachment)
  on public.feedback to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Attachment path must be inside the sender's own folder
-- ---------------------------------------------------------------------------------------------------------------
-- NOT VALID: checks every new or changed row, and leaves rows saved earlier alone (they were all written by the app,
-- which uses exactly this shape: "<user id>/<letters and digits>.jpg").
alter table public.feedback drop constraint if exists feedback_attachment_own_folder;
alter table public.feedback add constraint feedback_attachment_own_folder check (
  attachment is null or attachment ~ ('^' || user_id::text || '/[a-z0-9]{6,40}[.]jpg$')
) not valid;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Strict screenshot upload rule (same as limits.sql)
-- ---------------------------------------------------------------------------------------------------------------
update storage.buckets
set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg']
where id = 'feedback-files';

drop policy if exists "feedback files upload own" on storage.objects;
create policy "feedback files upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback-files'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ ('^' || auth.uid()::text || '/[a-z0-9]{6,40}[.]jpg$')
    and private.can_upload_feedback_file(auth.uid())
  );

-- ---------------------------------------------------------------------------------------------------------------
-- CHECKS (run each; expected result in the comment)
-- ---------------------------------------------------------------------------------------------------------------
--   -- anon: only these columns, and no display_name
--   select column_name from information_schema.column_privileges
--   where table_name = 'feedback' and grantee = 'anon' and privilege_type = 'SELECT' order by 1;
--   --> approved, author, created_at, id, message, public_ok
--
--   -- authenticated: no display_name, no user_id
--   select column_name from information_schema.column_privileges
--   where table_name = 'feedback' and grantee = 'authenticated' and privilege_type = 'SELECT' order by 1;
--
--   -- the public view still works and shows masked names
--   select author, left(message, 40) from public.public_testimonials;
--
--   -- the upload rule has the name check and the limit function in it
--   select qual, with_check from pg_policies where policyname = 'feedback files upload own';
--
--   -- the attachment rule exists
--   select conname, convalidated from pg_constraint where conname = 'feedback_attachment_own_folder';
--   --> one row, convalidated = false (that is expected: older rows are not re-checked)
