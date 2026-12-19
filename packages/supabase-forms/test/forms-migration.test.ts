import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// The copy test of 001_forms.sql. It runs every base migration of @plutocms/supabase, then the
// migration of this layer, in PGlite (Postgres in memory). It never connects to a real database.
// The Supabase parts that the migrations need (the roles, the auth and storage schemas,
// auth.uid) are stubs. The default privileges copy a Supabase project, which grants every new table
// in public to anon and authenticated: the migration must revoke them.
const baseDir = join(__dirname, '..', '..', 'supabase', 'db', 'migrations')
const layerDir = join(__dirname, '..', 'db', 'migrations')
const baseFiles = readdirSync(baseDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
const layerFile = '001_forms.sql'

const BOOTSTRAP = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role dashboard_user nologin;
create schema auth;
create schema storage;
create schema extensions;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`

const user = (n: number) => `00000000-0000-0000-0000-00000000000${n}`
const PLAIN = user(1)
const FORM_EDITOR = user(2)
const FIRST = user(9)

let db: PGlite

async function as(
  role: string,
  userId: string | null,
  query: string
): Promise<{ rows: Array<Record<string, unknown>>; error?: string }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.exec(
        `set local role ${role}; select set_config('request.jwt.claim.sub', '${userId ?? ''}', true);`
      )
      const result = await tx.query<Record<string, unknown>>(query)
      return { rows: result.rows }
    })
  } catch (error) {
    return { rows: [], error: (error as Error).message }
  }
}

async function privileges(
  table: string,
  role: string
): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {}

  for (const privilege of [
    'select',
    'insert',
    'update',
    'delete',
    'truncate',
    'references',
    'trigger',
  ]) {
    const answer = await db.query<{ allowed: boolean }>(
      `select has_table_privilege('${role}', 'public.${table}', '${privilege}') as allowed`
    )
    result[privilege] = answer.rows[0]!.allowed
  }

  return result
}

function slugs(rows: Array<Record<string, unknown>>): string {
  return rows
    .map((row) => row.slug)
    .sort()
    .join(',')
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(BOOTSTRAP)
  for (const name of baseFiles) {
    await db.exec(readFileSync(join(baseDir, name), 'utf8'))
  }
  await db.exec(readFileSync(join(layerDir, layerFile), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email) values
      ('${FIRST}', 'first@example.com'),
      ('${PLAIN}', 'plain@example.com'),
      ('${FORM_EDITOR}', 'forms@example.com');
    insert into public.roles (key, label) values ('t_forms', 'Forms');
    insert into public.role_capabilities (role_key, capability) values ('t_forms', 'forms:write');
    insert into public.user_roles (user_id, role_key) values ('${FORM_EDITOR}', 't_forms');
    insert into public.forms (slug, title, recipients) values ('contact', 'Contact', 'boss@example.com');
    insert into public.form_submissions (form, values) values ('contact', '{"name": "Ana"}');
  `)
}, 120000)

afterAll(async () => {
  await db.close()
})

describe('001_forms.sql in PGlite', () => {
  it('is the only migration of the layer', () => {
    expect(
      readdirSync(layerDir).filter((name) => name.endsWith('.sql'))
    ).toEqual([layerFile])
  })

  it('applies a second time with no error', async () => {
    await db.exec(readFileSync(join(layerDir, layerFile), 'utf8'))
  })

  it('has the columns of forms', async () => {
    const result = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'forms'
       order by column_name`
    )
    expect(result.rows.map((row) => row.column_name)).toEqual([
      'body',
      'created_at',
      'deleted_at',
      'id',
      'recipients',
      'redirect',
      'retention_days',
      'slug',
      'subject',
      'success_message',
      'title',
      'updated_at',
    ])
  })

  it('has the columns of form_submissions', async () => {
    const result = await db.query<{
      column_name: string
      data_type: string
      is_nullable: string
    }>(
      `select column_name, data_type, is_nullable from information_schema.columns
       where table_schema = 'public' and table_name = 'form_submissions'
       order by column_name`
    )
    expect(result.rows).toEqual([
      {
        column_name: 'created_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
      },
      { column_name: 'form', data_type: 'text', is_nullable: 'NO' },
      { column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
      { column_name: 'values', data_type: 'jsonb', is_nullable: 'NO' },
    ])
  })

  it('has the index of the submissions list', async () => {
    const result = await db.query<{ indexdef: string }>(
      `select indexdef from pg_indexes
       where tablename = 'form_submissions' and indexname = 'idx_form_submissions_form_created_at'`
    )
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.indexdef).toMatch(/\(form, created_at DESC\)/)
  })

  it('has row level security on both tables', async () => {
    for (const table of ['forms', 'form_submissions']) {
      const security = await db.query<{ relrowsecurity: boolean }>(
        `select relrowsecurity from pg_class where oid = 'public.${table}'::regclass`
      )
      expect(security.rows[0]?.relrowsecurity, table).toBe(true)
    }
  })

  it('has the four authenticated policies on forms, and none on form_submissions', async () => {
    const forms = await db.query<{ policyname: string; roles: string }>(
      `select policyname, roles::text as roles from pg_policies where tablename = 'forms' order by policyname`
    )
    expect(forms.rows).toEqual([
      { policyname: 'Allow authenticated delete', roles: '{authenticated}' },
      { policyname: 'Allow authenticated insert', roles: '{authenticated}' },
      { policyname: 'Allow authenticated read', roles: '{authenticated}' },
      { policyname: 'Allow authenticated update', roles: '{authenticated}' },
    ])

    const submissions = await db.query(
      `select 1 from pg_policies where tablename = 'form_submissions'`
    )
    expect(submissions.rows).toEqual([])
  })

  it('gives anon no privilege on either table', async () => {
    for (const table of ['forms', 'form_submissions']) {
      const anon = await privileges(table, 'anon')

      expect(Object.values(anon).some(Boolean), table).toBe(false)
    }
  })

  it('gives authenticated the four commands on forms and nothing on form_submissions', async () => {
    expect(await privileges('forms', 'authenticated')).toEqual({
      select: true,
      insert: true,
      update: true,
      delete: true,
      truncate: false,
      references: false,
      trigger: false,
    })

    const submissions = await privileges('form_submissions', 'authenticated')
    expect(Object.values(submissions).some(Boolean)).toBe(false)
  })

  it('gives service_role the four commands on both tables', async () => {
    for (const table of ['forms', 'form_submissions']) {
      expect(await privileges(table, 'service_role'), table).toEqual({
        select: true,
        insert: true,
        update: true,
        delete: true,
        truncate: false,
        references: false,
        trigger: false,
      })
    }
  })

  it('keeps the handle unique, with text and no slash', async () => {
    const same = await as(
      'service_role',
      null,
      `insert into public.forms (slug, title) values ('contact', 'Again')`
    )
    expect(same.error).toBeDefined()

    for (const slug of ['', 'a/b', '/a']) {
      const result = await as(
        'service_role',
        null,
        `insert into public.forms (slug, title) values ('${slug}', 'Bad')`
      )
      expect(result.error, slug).toBeDefined()
    }
  })

  it('defaults retention_days to 180 and rejects a negative number', async () => {
    const added = await as(
      'service_role',
      null,
      `insert into public.forms (slug, title) values ('retention', 'Retention') returning retention_days`
    )
    expect(added.rows[0]?.retention_days).toBe(180)

    const negative = await as(
      'service_role',
      null,
      `insert into public.forms (slug, title, retention_days) values ('negative', 'Negative', -1)`
    )
    expect(negative.error).toBeDefined()

    const forever = await as(
      'service_role',
      null,
      `insert into public.forms (slug, title, retention_days) values ('forever', 'Forever', 0)`
    )
    expect(forever.error).toBeUndefined()
  })

  it('hides forms from anon, and from a signed-in user with no capability', async () => {
    const anon = await as('anon', null, 'select slug from public.forms')
    expect(anon.error).toBeDefined()

    const plain = await as(
      'authenticated',
      PLAIN,
      'select slug from public.forms'
    )
    expect(plain.error).toBeUndefined()
    expect(plain.rows).toEqual([])
  })

  it('shows forms to a role with forms:write, and lets it write', async () => {
    const read = await as(
      'authenticated',
      FORM_EDITOR,
      'select slug from public.forms'
    )
    expect(slugs(read.rows)).toContain('contact')

    const insert = await as(
      'authenticated',
      FORM_EDITOR,
      `insert into public.forms (slug, title) values ('editor-made', 'Made') returning slug`
    )
    expect(insert.error).toBeUndefined()

    const update = await as(
      'authenticated',
      FORM_EDITOR,
      `update public.forms set title = 'Changed' where slug = 'editor-made' returning slug`
    )
    expect(update.rows).toHaveLength(1)

    const del = await as(
      'authenticated',
      FORM_EDITOR,
      `delete from public.forms where slug = 'editor-made' returning slug`
    )
    expect(del.rows).toHaveLength(1)
  })

  it('stops a user with no capability from writing forms', async () => {
    const insert = await as(
      'authenticated',
      PLAIN,
      `insert into public.forms (slug, title) values ('plain-made', 'Nope')`
    )
    expect(insert.error).toBeDefined()

    const update = await as(
      'authenticated',
      PLAIN,
      `update public.forms set title = 'Hacked' where slug = 'contact' returning slug`
    )
    expect(update.rows).toEqual([])

    const del = await as(
      'authenticated',
      PLAIN,
      `delete from public.forms where slug = 'contact' returning slug`
    )
    expect(del.rows).toEqual([])
  })

  it('lets service_role read and write the submissions', async () => {
    const read = await as(
      'service_role',
      null,
      'select form, values from public.form_submissions'
    )
    expect(read.rows).toEqual([{ form: 'contact', values: { name: 'Ana' } }])

    const insert = await as(
      'service_role',
      null,
      `insert into public.form_submissions (form, values) values ('contact', '{"name": "Bia"}') returning id, created_at`
    )
    expect(insert.rows[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(insert.rows[0]?.created_at).toBeTruthy()
  })

  it('stops anon, a plain user and a form editor from reading or writing the submissions', async () => {
    const actors: Array<[string, string | null]> = [
      ['anon', null],
      ['authenticated', PLAIN],
      ['authenticated', FORM_EDITOR],
    ]

    for (const [role, id] of actors) {
      const read = await as(role, id, 'select * from public.form_submissions')
      expect(read.error, `${role} read`).toBeDefined()

      const insert = await as(
        role,
        id,
        `insert into public.form_submissions (form, values) values ('contact', '{}')`
      )
      expect(insert.error, `${role} insert`).toBeDefined()
    }
  })
})
