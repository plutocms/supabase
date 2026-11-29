import { definePlutoFormType } from '@plutocms/forms/shared/utils/forms-type'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// `definePlutoFormType` is auto-imported in a Nuxt build. The test stubs it, like the forms layer
// does for its own shared utils.
beforeEach(() => {
  vi.stubGlobal('definePlutoFormType', definePlutoFormType)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function load() {
  const { supabaseFormType } =
    await import('../shared/utils/forms-supabase-type')

  return supabaseFormType
}

describe('supabaseFormType', () => {
  it('is the form type, stored in the table forms', async () => {
    const type = await load()

    expect(type.name).toBe('form')
    expect(type.source).toBe('forms')
    expect(type.timestamps).toEqual({
      created: 'created_at',
      updated: 'updated_at',
    })
  })

  it('needs forms:write to write and to delete', async () => {
    const type = await load()

    expect(type.capabilities).toEqual({
      write: 'forms:write',
      delete: 'forms:write',
    })
  })

  it('keeps the form out of the public content API', async () => {
    const type = await load()

    expect(type.api).toEqual({ public: false })
  })

  it('has a trash, like the table has deleted_at', async () => {
    const type = await load()

    expect(type.trash).toBe(true)
  })

  it('maps the camel case fields to their snake case columns', async () => {
    const type = await load()
    const columns = Object.fromEntries(
      type.fields.map((field) => [field.name, field.column])
    )

    expect(columns.successMessage).toBe('success_message')
    expect(columns.retentionDays).toBe('retention_days')
  })

  it('gives no other field a column', async () => {
    const type = await load()
    const others = type.fields.filter(
      (field) => !['successMessage', 'retentionDays'].includes(field.name)
    )

    expect(others.map((field) => field.name)).toEqual([
      'title',
      'slug',
      'recipients',
      'subject',
      'redirect',
      'body',
    ])
    for (const field of others) {
      expect(field.column, field.name).toBeUndefined()
    }
  })

  it('does not change the type of the forms layer', async () => {
    const base = definePlutoFormType({ source: 'forms' })
    await load()

    expect(base.fields.every((field) => field.column === undefined)).toBe(true)
    expect(base.api).toEqual({
      public: true,
      fields: ['title', 'slug', 'successMessage'],
    })
  })
})
