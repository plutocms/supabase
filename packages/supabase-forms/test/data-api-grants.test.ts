import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(__dirname, '..', 'db', 'migrations')
const files = readdirSync(dir).filter((name) => name.endsWith('.sql'))

function read(name: string): string {
  return readFileSync(join(dir, name), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
}

const allSql = files.map(read).join('\n')

const GRANT =
  /grant ([a-z]+(?:, [a-z]+)*) on (?:table )?public\.(\w+) to ([a-z_]+(?:, [a-z_]+)*);/gi

interface Grant {
  privileges: string[]
  table: string
  roles: string[]
}

function parseGrants(sql: string): Grant[] {
  return [...sql.matchAll(GRANT)].map((match) => ({
    privileges: match[1]!.toLowerCase().split(/\s*,\s*/),
    table: match[2]!,
    roles: match[3]!.toLowerCase().split(/\s*,\s*/),
  }))
}

describe('data API grants (supabase-forms)', () => {
  const tables = [
    ...allSql.matchAll(
      /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/gi
    ),
  ].map((match) => match[1]!)
  const grants = parseGrants(allSql)

  it('finds the tables of the layer', () => {
    expect([...new Set(tables)].sort()).toEqual(['form_submissions', 'forms'])
  })

  it('never grants anything to anon: the anon key is public', () => {
    expect(grants.filter((grant) => grant.roles.includes('anon'))).toEqual([])
    const anonStatements = allSql
      .split(';')
      .map((sql) => sql.trim())
      .filter((sql) => /\banon\b/i.test(sql))

    expect(anonStatements).toEqual([
      'revoke all on public.forms from anon, authenticated, service_role',
      'revoke all on public.form_submissions from anon, authenticated, service_role',
    ])
  })

  it('grants form_submissions to service_role only', () => {
    const submissions = grants.filter(
      (grant) => grant.table === 'form_submissions'
    )

    expect(submissions).toHaveLength(1)
    expect(submissions[0]!.roles).toEqual(['service_role'])
  })

  it('grants forms to authenticated and service_role the four commands', () => {
    const forms = grants.filter((grant) => grant.table === 'forms')

    expect(forms.map((grant) => grant.roles.join(',')).sort()).toEqual([
      'authenticated',
      'service_role',
    ])
    for (const grant of forms) {
      expect(grant.privileges.slice().sort()).toEqual([
        'delete',
        'insert',
        'select',
        'update',
      ])
    }
  })

  it('never grants truncate, references, trigger or all', () => {
    expect(allSql).not.toMatch(/grant\s+(all|truncate|references|trigger)\b/i)
  })

  it('enables row level security on every table', () => {
    for (const table of new Set(tables)) {
      expect(allSql, table).toMatch(
        new RegExp(
          `alter table public\\.${table} enable row level security`,
          'i'
        )
      )
    }
  })
})
