import type { SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

type Row = Record<string, unknown>

interface Filter {
  column: string
  op: 'eq' | 'lt'
  value: unknown
}

interface Result {
  data: unknown
  error: { message: string; code: string } | null
  count: number | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// PostgREST answers a timestamptz as `2026-01-01T00:00:00+00:00`, not as `...Z`.
function postgresTime(date: Date): string {
  return date.toISOString().replace('Z', '+00:00')
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function failure(message: string, code: string): Result {
  return { data: null, error: { message, code }, count: null }
}

export interface FakeSupabase {
  client: SupabaseClient
  /** The rows of the table `form_submissions`, as the database holds them. */
  rows: Row[]
  /** The table of every `from` call. */
  calls: string[]
}

/**
 * A small in-memory stand-in for the supabase-js query builder, for the table `form_submissions`
 * only. It implements what the store calls: insert, select (with a count), delete, eq, lt, order,
 * range, single, maybeSingle, and `select` after an insert or a delete. Like Postgres, it rejects
 * a text that is not a uuid in a filter on `id`, and it answers a timestamp in the Postgres format.
 */
export function createFakeSupabase(): FakeSupabase {
  const rows: Row[] = []
  const calls: string[] = []

  function builder() {
    let op: 'select' | 'insert' | 'delete' | undefined
    let payload: Row | undefined
    let returning = false
    let count = false
    let one: 'single' | 'maybe' | undefined
    let range: [number, number] | undefined
    const filters: Filter[] = []
    const orders: Array<{ column: string; ascending: boolean }> = []

    function matches(row: Row): boolean {
      return filters.every((filter) => {
        if (filter.op === 'eq') {
          return row[filter.column] === filter.value
        }

        return (
          Date.parse(String(row[filter.column])) <
          Date.parse(String(filter.value))
        )
      })
    }

    function shape(items: Row[]): Result {
      const copies = clone(items)

      if (one === 'single') {
        return copies.length === 1
          ? { data: copies[0], error: null, count: null }
          : failure(
              'JSON object requested, multiple (or no) rows returned',
              'PGRST116'
            )
      }

      if (one === 'maybe') {
        return { data: copies[0] ?? null, error: null, count: null }
      }

      return { data: copies, error: null, count: null }
    }

    function sortKey(row: Row, column: string): number | string {
      return column === 'created_at'
        ? Date.parse(String(row[column]))
        : String(row[column])
    }

    function run(): Result {
      for (const filter of filters) {
        if (filter.column === 'id' && !UUID.test(String(filter.value))) {
          return failure(
            `invalid input syntax for type uuid: "${String(filter.value)}"`,
            '22P02'
          )
        }
      }

      if (op === 'insert') {
        const row: Row = {
          id: randomUUID(),
          created_at: postgresTime(new Date()),
          ...clone(payload),
        }

        if (typeof row.created_at === 'string') {
          row.created_at = postgresTime(new Date(row.created_at))
        }

        if (typeof row.form !== 'string' || row.values === undefined) {
          return failure(
            'null value in column violates not-null constraint',
            '23502'
          )
        }

        rows.push(row)

        return returning
          ? shape([row])
          : { data: null, error: null, count: null }
      }

      const found = rows.filter(matches)

      if (op === 'delete') {
        for (const row of found) {
          rows.splice(rows.indexOf(row), 1)
        }

        return returning
          ? shape(found)
          : { data: null, error: null, count: null }
      }

      const sorted = [...found].sort((a, b) => {
        for (const order of orders) {
          const left = sortKey(a, order.column)
          const right = sortKey(b, order.column)

          if (left !== right) {
            return (left < right ? -1 : 1) * (order.ascending ? 1 : -1)
          }
        }

        return 0
      })
      const page = range ? sorted.slice(range[0], range[1] + 1) : sorted
      const result = shape(page)

      return count ? { ...result, count: found.length } : result
    }

    const api = {
      insert(row: Row) {
        op = 'insert'
        payload = row

        return api
      },
      delete() {
        op = 'delete'

        return api
      },
      select(_columns?: string, options?: { count?: 'exact' }) {
        if (op === undefined) {
          op = 'select'
        } else {
          returning = true
        }
        count = options?.count === 'exact'

        return api
      },
      eq(column: string, value: unknown) {
        filters.push({ column, op: 'eq', value })

        return api
      },
      lt(column: string, value: unknown) {
        filters.push({ column, op: 'lt', value })

        return api
      },
      order(column: string, options?: { ascending?: boolean }) {
        orders.push({ column, ascending: options?.ascending ?? true })

        return api
      },
      range(from: number, to: number) {
        range = [from, to]

        return api
      },
      single() {
        one = 'single'

        return api
      },
      maybeSingle() {
        one = 'maybe'

        return api
      },
      then(
        resolve: (value: Result) => unknown,
        reject?: (reason: unknown) => unknown
      ) {
        return Promise.resolve().then(run).then(resolve, reject)
      },
    }

    return api
  }

  const client = {
    from(table: string) {
      calls.push(table)

      if (table !== 'form_submissions') {
        throw new Error(`The fake knows no table "${table}".`)
      }

      return builder()
    },
  } as unknown as SupabaseClient

  return { client, rows, calls }
}
