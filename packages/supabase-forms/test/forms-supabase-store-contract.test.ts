import { describeFormStoreContract } from '@plutocms/forms/testing/store-contract'
import { afterAll, beforeAll, vi } from 'vitest'
import { createSupabaseFormStore } from '../server/utils/forms-supabase-store'
import { createFakeSupabase } from './fixtures/fake-supabase'
import { stubPlutoError } from './fixtures/stub-pluto-error'

beforeAll(() => {
  stubPlutoError()
})

afterAll(() => {
  vi.unstubAllGlobals()
})

// The shared contract of @plutocms/forms, over the in-memory stand-in of supabase-js.
describeFormStoreContract('createSupabaseFormStore', () => {
  const fake = createFakeSupabase()

  return createSupabaseFormStore(() => fake.client)
})
