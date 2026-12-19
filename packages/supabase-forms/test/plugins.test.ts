import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from './fixtures/fake-supabase'
import { stubPlutoError } from './fixtures/stub-pluto-error'

// The plugins call functions that Nuxt and Nitro auto-import. The test stubs them.
const marker = { type: 'form-type' }

beforeEach(() => {
  stubPlutoError()
  vi.stubGlobal('supabaseFormType', marker)
  vi.stubGlobal('defineNitroPlugin', (plugin: () => void) => plugin)
  vi.stubGlobal('defineNuxtPlugin', (plugin: () => void) => plugin)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('server plugin', () => {
  it('registers the form type and a store that uses the service client', async () => {
    const fake = createFakeSupabase()
    const registerContentType = vi.fn()
    const registerFormStore = vi.fn()
    const event = { context: {} }
    const optionalServiceClient = vi.fn(() => fake.client)
    vi.stubGlobal('registerContentType', registerContentType)
    vi.stubGlobal('registerFormStore', registerFormStore)
    vi.stubGlobal('createPlutoSystemEvent', () => event)
    vi.stubGlobal('optionalServiceClient', optionalServiceClient)
    vi.stubGlobal(
      'createSupabaseFormStore',
      (await import('../server/utils/forms-supabase-store'))
        .createSupabaseFormStore
    )

    const { default: plugin } = await import('../server/plugins/forms-supabase')
    ;(plugin as () => void)()

    expect(registerContentType).toHaveBeenCalledWith(marker)
    expect(registerFormStore).toHaveBeenCalledTimes(1)

    const store = registerFormStore.mock.calls[0]![0]
    expect(store.id).toBe('supabase')

    await store.add({ form: 'contact', values: { a: 1 } })
    await store.add({ form: 'contact', values: { a: 2 } })

    expect(fake.rows).toHaveLength(2)
    expect(optionalServiceClient).toHaveBeenCalledWith(event)
  })

  it('answers 503 when there is no service key', async () => {
    const registerFormStore = vi.fn()
    vi.stubGlobal('registerContentType', vi.fn())
    vi.stubGlobal('registerFormStore', registerFormStore)
    vi.stubGlobal('createPlutoSystemEvent', () => ({ context: {} }))
    vi.stubGlobal('optionalServiceClient', () => null)
    vi.stubGlobal(
      'createSupabaseFormStore',
      (await import('../server/utils/forms-supabase-store'))
        .createSupabaseFormStore
    )

    const { default: plugin } = await import('../server/plugins/forms-supabase')
    ;(plugin as () => void)()

    const error = await registerFormStore.mock.calls[0]![0].list('contact', {
      limit: 1,
      offset: 0,
    }).catch((caught: unknown) => caught)

    expect((error as { statusCode: number }).statusCode).toBe(503)
  })
})

describe('client plugin', () => {
  it('adds the form type to the admin', async () => {
    const definePlutoExtension = vi.fn()
    vi.stubGlobal('definePlutoExtension', definePlutoExtension)

    const { default: plugin } = await import('../app/plugins/forms-supabase')
    ;(plugin as () => void)()

    expect(definePlutoExtension).toHaveBeenCalledWith({
      id: 'supabase-forms',
      contentTypes: [{ id: 'form', type: marker }],
    })
  })
})
