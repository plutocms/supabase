-- The forms tables (the @plutocms/forms layer of Pluto). `forms` holds the forms that an editor
-- builds in the admin: a title, a handle (`contact`), the settings and a body of field blocks.
-- `form_submissions` holds what the visitors send.
-- Neither table has an anon grant. The anon key is public, so a grant would let anyone read the
-- email addresses of `forms` and the personal data of `form_submissions` through PostgREST. The
-- server reads a form with the service role key, and the public route of the forms layer shows a
-- visitor the fields only. Capability: forms:write (the built-in admin role holds it through its
-- wildcard). No role gets it from data in this migration: give it to another role in the admin.
-- Every statement is idempotent.

-- ---------- forms ----------

-- `slug` is the handle (contact). It is unique and has no slash. `recipients` is one address or
-- more, separated by commas. `retention_days` is how long the submissions stay: 0 keeps them for
-- ever. `body` holds the field blocks as Markdown. A form has no status: it is always live.
-- `deleted_at` is the trash. The content adapter writes created_at and updated_at.
create table if not exists public.forms (
  id bigint generated always as identity not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  slug text not null unique,
  title text not null,
  recipients text null,
  subject text null,
  success_message text null,
  redirect text null,
  retention_days integer not null default 180,
  body text null,
  deleted_at timestamp with time zone null,
  constraint forms_pkey primary key (id),
  -- A handle has text and no slash: contact, job-application.
  constraint forms_slug_check check (slug ~ '^[^/]+$'),
  constraint forms_retention_days_check check (retention_days >= 0)
);

-- The Trash tab and the purge read the trashed rows only.
create index if not exists idx_forms_deleted_at
  on public.forms (deleted_at) where deleted_at is not null;

alter table public.forms enable row level security;

-- forms:write reads, creates, edits, trashes and deletes. The core type uses one capability for
-- write and delete. Moving a row to the trash is an update of deleted_at. A visitor has no policy.
drop policy if exists "Allow authenticated read" on public.forms;
create policy "Allow authenticated read"
  on public.forms
  for select
  to authenticated
  using (public.has_capability('forms:write'));

drop policy if exists "Allow authenticated insert" on public.forms;
create policy "Allow authenticated insert"
  on public.forms
  for insert
  to authenticated
  with check (public.has_capability('forms:write'));

drop policy if exists "Allow authenticated update" on public.forms;
create policy "Allow authenticated update"
  on public.forms
  for update
  to authenticated
  using (public.has_capability('forms:write'))
  with check (public.has_capability('forms:write'));

drop policy if exists "Allow authenticated delete" on public.forms;
create policy "Allow authenticated delete"
  on public.forms
  for delete
  to authenticated
  using (public.has_capability('forms:write'));

-- No anon grant. service_role gets the four commands (the forms layer reads a form with it). The
-- revoke first removes the default grants of a Supabase project (all privileges, truncate too,
-- which row level security does not cover), then the grants give exactly the four commands.
revoke all on public.forms from anon, authenticated, service_role;
grant select, insert, update, delete on public.forms to authenticated;
grant select, insert, update, delete on public.forms to service_role;

-- ---------- form_submissions ----------

-- One row for each submission. `form` is the handle of the form (not a foreign key: a code form
-- has no row in `forms`). `values` holds what the visitor sent. The submissions have personal
-- data, so the table has no policy: only the service role key reads or writes it. The store
-- runs on the server, after the route checks the forms:read_submissions capability.
create table if not exists public.form_submissions (
  id uuid not null default gen_random_uuid(),
  form text not null,
  values jsonb not null,
  created_at timestamp with time zone not null default now(),
  constraint form_submissions_pkey primary key (id)
);

-- The admin list (newest first) and the purge of old submissions read by form and date.
create index if not exists idx_form_submissions_form_created_at
  on public.form_submissions (form, created_at desc);

alter table public.form_submissions enable row level security;

-- No policy, and no grant but service_role. Neither anon nor authenticated can read the table. The
-- revoke first removes the default grants of a Supabase project (all privileges, truncate too,
-- which row level security does not cover), then the grants give exactly the four commands.
revoke all on public.form_submissions from anon, authenticated, service_role;
grant select, insert, update, delete on public.form_submissions to service_role;
