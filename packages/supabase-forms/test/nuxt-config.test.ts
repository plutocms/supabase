import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// nuxt.config.ts calls the global `defineNuxtConfig`, which Nuxt normally auto-imports. Outside a
// Nuxt build it is the identity function, so the test stubs it the same way.
declare global {
  function defineNuxtConfig<T>(config: T): T
}

beforeEach(() => {
  vi.stubEnv('PLUTO_SUPABASE_PATH', '')
  vi.stubEnv('PLUTO_FORMS_PATH', '')
  vi.stubGlobal('defineNuxtConfig', (config: unknown) => config)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('layer resolution', () => {
  it('defaults both layers to their npm packages when unset', async () => {
    const { default: config } = await import('../nuxt.config')

    expect(config.extends).toEqual([
      ['@plutocms/supabase', { install: true }],
      '@plutocms/forms',
    ])
  })

  it('reads PLUTO_SUPABASE_PATH and PLUTO_FORMS_PATH', async () => {
    vi.stubEnv('PLUTO_SUPABASE_PATH', '/local/supabase')
    vi.stubEnv('PLUTO_FORMS_PATH', '/local/forms')

    const { default: config } = await import('../nuxt.config')

    expect(config.extends).toEqual([
      ['/local/supabase', { install: true }],
      '/local/forms',
    ])
  })

  it('names the layer supabase-forms, which is the key of its migrations', async () => {
    const { default: config } = await import('../nuxt.config')

    expect(config.$meta.name).toBe('supabase-forms')
  })
})
