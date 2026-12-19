import type { StubError } from './fixtures/stub-pluto-error'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseFormStore } from '../server/utils/forms-supabase-store'
import { createFakeSupabase } from './fixtures/fake-supabase'
import { stubPlutoError } from './fixtures/stub-pluto-error'

beforeEach(() => {
  stubPlutoError()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createSupabaseFormStore', () => {
  it('has the id supabase', () => {
    expect(createSupabaseFormStore(() => null).id).toBe('supabase')
  })

  it('writes the form, the values and the date, and maps the row', async () => {
    const fake = createFakeSupabase()
    const store = createSupabaseFormStore(() => fake.client)

    const added = await store.add({
      form: 'contact',
      values: { name: 'Ana' },
      createdAt: '2026-01-01T10:00:00.250Z',
    })

    expect(fake.rows).toHaveLength(1)
    expect(fake.rows[0]).toMatchObject({
      form: 'contact',
      values: { name: 'Ana' },
    })
    expect(added).toEqual({
      id: fake.rows[0]!.id,
      form: 'contact',
      values: { name: 'Ana' },
      createdAt: '2026-01-01T10:00:00.250Z',
    })
  })

  it('leaves the date to the database when the input has none', async () => {
    const fake = createFakeSupabase()
    const store = createSupabaseFormStore(() => fake.client)
    const before = Date.now()

    const added = await store.add({ form: 'contact', values: {} })

    expect(Date.parse(added.createdAt)).toBeGreaterThanOrEqual(before - 1)
  })

  it('returns null for an id that is not a uuid, with no query', async () => {
    const fake = createFakeSupabase()
    const store = createSupabaseFormStore(() => fake.client)

    expect(await store.get('contact', 'not-an-id')).toBeNull()
    expect(await store.get('contact', '0000000000000-00000000')).toBeNull()
    expect(fake.calls).toEqual([])
  })

  it('does nothing when it deletes an id that is not a uuid', async () => {
    const fake = createFakeSupabase()
    const store = createSupabaseFormStore(() => fake.client)

    await store.delete('contact', 'x or true')

    expect(fake.calls).toEqual([])
  })

  it('does not read or delete a submission through another form', async () => {
    const fake = createFakeSupabase()
    const store = createSupabaseFormStore(() => fake.client)
    const added = await store.add({ form: 'a', values: {} })

    expect(await store.get('b', added.id)).toBeNull()
    await store.delete('b', added.id)

    expect(fake.rows).toHaveLength(1)
  })

  it('answers 503 and names the secret key when there is no service client', async () => {
    const store = createSupabaseFormStore(() => null)
    const id = '00000000-0000-4000-8000-000000000000'
    const calls = [
      () => store.add({ form: 'contact', values: {} }),
      () => store.list('contact', { limit: 10, offset: 0 }),
      () => store.get('contact', id),
      () => store.delete('contact', id),
      () => store.purge('contact', new Date()),
    ]

    for (const call of calls) {
      const error = (await call().catch(
        (caught: unknown) => caught
      )) as StubError

      expect(error.statusCode).toBe(503)
      expect(error.message).toContain('SUPABASE_SECRET_KEY')
      expect(error.key).toBe('supabase-forms.errors.noServiceKey')
    }
  })

  it('turns a database error into a 500', async () => {
    const store = createSupabaseFormStore(
      () =>
        ({
          from: () => ({
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { message: 'boom', code: 'XX000' },
                }),
              }),
            }),
          }),
        }) as never
    )

    const error = (await store
      .add({ form: 'contact', values: {} })
      .catch((caught: unknown) => caught)) as StubError

    expect(error.statusCode).toBe(500)
    expect(error.message).toContain('boom')
  })
})
