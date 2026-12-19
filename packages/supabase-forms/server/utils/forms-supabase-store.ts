import type {
  PlutoFormStore,
  PlutoFormSubmission,
  PlutoFormSubmissionInput,
} from '@plutocms/forms/shared/types/forms'
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'

const TABLE = 'form_submissions'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface SubmissionRow {
  id: string
  form: string
  values: Record<string, unknown>
  created_at: string
}

function toSubmission(row: SubmissionRow): PlutoFormSubmission {
  return {
    id: row.id,
    form: row.form,
    values: row.values,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

function fail(error: PostgrestError): never {
  throw createPlutoError({
    statusCode: 500,
    message: `The form submissions store failed: ${error.message}`,
    key: 'pluto.errors.unknown',
  })
}

/**
 * The store of the form submissions on the table `form_submissions` of Supabase. The table has no
 * policy for `anon` or `authenticated`, so the store needs the service role key. `getClient`
 * returns that client, or null when the key is not set: every call then answers 503.
 */
export function createSupabaseFormStore(
  getClient: () => SupabaseClient | null
): PlutoFormStore {
  function client(): SupabaseClient {
    const found = getClient()

    if (!found) {
      throw createPlutoError({
        statusCode: 503,
        message:
          'The form submissions need the Supabase secret key. Set SUPABASE_SECRET_KEY (or NUXT_SUPABASE_SECRET_KEY) on the server.',
        key: 'supabase-forms.errors.noServiceKey',
      })
    }

    return found
  }

  return {
    id: 'supabase',

    async add(input: PlutoFormSubmissionInput) {
      const row: Partial<SubmissionRow> = {
        form: input.form,
        values: input.values,
      }

      if (input.createdAt) {
        row.created_at = new Date(input.createdAt).toISOString()
      }

      const { data, error } = await client()
        .from(TABLE)
        .insert(row)
        .select()
        .single()

      if (error) {
        fail(error)
      }

      return toSubmission(data as SubmissionRow)
    },

    async list(form, query) {
      const { data, error, count } = await client()
        .from(TABLE)
        .select('*', { count: 'exact' })
        .eq('form', form)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(query.offset, query.offset + query.limit - 1)

      if (error) {
        fail(error)
      }

      return {
        data: ((data ?? []) as SubmissionRow[]).map(toSubmission),
        total: count ?? 0,
      }
    },

    async get(form, id) {
      if (!UUID.test(id)) {
        return null
      }

      const { data, error } = await client()
        .from(TABLE)
        .select('*')
        .eq('form', form)
        .eq('id', id)
        .maybeSingle()

      if (error) {
        fail(error)
      }

      return data ? toSubmission(data as SubmissionRow) : null
    },

    async delete(form, id) {
      if (!UUID.test(id)) {
        return
      }

      const { error } = await client()
        .from(TABLE)
        .delete()
        .eq('form', form)
        .eq('id', id)

      if (error) {
        fail(error)
      }
    },

    async purge(form, olderThan) {
      const { data, error } = await client()
        .from(TABLE)
        .delete()
        .eq('form', form)
        .lt('created_at', olderThan.toISOString())
        .select('id')

      if (error) {
        fail(error)
      }

      return data?.length ?? 0
    },
  }
}
