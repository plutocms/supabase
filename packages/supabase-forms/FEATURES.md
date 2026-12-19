# Features

This file lists every implemented feature of this project.

See the workspace-level `CLAUDE.md` (one directory up) for the delegation, writing, and git
policies shared by every project here.

- Forms on Supabase: the migration `001_forms.sql` creates the `forms` table (the forms of the
  admin) and the `form_submissions` table (what the visitors send). Capability: `forms:write`.
- No `anon` access: neither table has an anon grant, so the public key cannot read the recipient
  emails or the submissions. `form_submissions` has no policy, and only `service_role` has a grant.
- The `form` content type for Supabase (`supabaseFormType`): the `forms` table, the trash, and the
  columns `success_message` and `retention_days`. It is not on the public content API.
- The submissions store (`createSupabaseFormStore`), registered with `registerFormStore`: add,
  list (newest first, with a total), get, delete and purge. It uses the service role key. Without
  the key, it answers `503` and names `SUPABASE_SECRET_KEY`.
- Tests: the migration in PGlite, the grants, the type, the plugins, the store, and the shared
  store contract of `@plutocms/forms` over an in-memory stand-in of supabase-js.
