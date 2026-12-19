# Forms layer for Pluto with Supabase

This layer stores the forms and their submissions in Supabase, with [`@plutocms/supabase`](https://github.com/plutocms/supabase). The forms themselves (the blocks, the form component, the spam protection, the email and the admin pages) come from [`@plutocms/forms`](https://pluto.vulmix.dev/docs/layers/forms).

## Installation

Install the `supabase-forms` layer. Your app extends only this layer, in place of `@plutocms/forms`. It brings `@plutocms/supabase` (and with it `@plutocms/core`) and `@plutocms/forms`.

```bash
# npm
npm i @plutocms/supabase-forms

# pnpm
pnpm add @plutocms/supabase-forms

# bun
bun add @plutocms/supabase-forms
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  extends: ['@plutocms/supabase-forms'],
})
```

## The migration

The layer has one migration, `db/migrations/001_forms.sql`. The server applies it with the migrations of `@plutocms/supabase` (the layer key is `supabase-forms`), and the admin shows it as pending. It creates two tables:

- `forms`: the forms that an editor builds in the admin. Row level security lets a user with the `forms:write` capability read and write them.
- `form_submissions`: what the visitors send. It has row level security and no policy.

The migration is safe to run twice.

## The service key

The submissions have personal data, so only the server reads them. The store uses the Supabase secret key (the service role key). Set it on the server:

```bash
SUPABASE_SECRET_KEY=your-secret-key
```

Without it, a form cannot save a submission. The store answers `503` and the message names the variable. Never put this key in the browser or in a public variable.

## Why neither table has anon access

The anon key is public. It is in the page of every visitor. If `anon` had a grant on `forms`, anyone could read the email addresses of the recipients through the API of Supabase. If it had a grant on `form_submissions`, anyone could read what the visitors sent.

So neither table has a grant for `anon`, and `form_submissions` has none for `authenticated` either. The server reads a form with the service key. A visitor gets the fields of a form from the public route of the forms layer (`/api/pluto/v1/forms/<handle>`), which never shows the settings. For the same reason, the `form` type is not on the public content API of Pluto.

Who can do what:

| Table              | `anon` | `authenticated`                                   | `service_role`    |
| ------------------ | ------ | ------------------------------------------------- | ----------------- |
| `forms`            | none   | read and write, with the `forms:write` capability | all four commands |
| `form_submissions` | none   | none                                              | all four commands |

The admin lists the submissions through a route of the forms layer that checks the `forms:read_submissions` capability, and then reads the table with the service key.

## Development

This package lives in the [`plutocms/supabase`](https://github.com/plutocms/supabase) monorepo, in `packages/supabase-forms`. Run `bun install` at the root of the repo, then the scripts of the package (`bun run --cwd packages/supabase-forms test`). Bun links `@plutocms/supabase` from the workspace, so you do not need `PLUTO_SUPABASE_PATH`.

To test a local checkout of `@plutocms/forms`, set `PLUTO_FORMS_PATH` to its folder. The layer and the tests then use it.
