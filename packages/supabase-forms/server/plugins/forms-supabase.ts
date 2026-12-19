import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Registers the Supabase `form` type and the Supabase store of the submissions at Nitro startup.
 * The forms layer registers its own Git type only when the Git CMS is on, so the two never meet.
 * The store runs on the service role key: a system event gets it, and one event keeps the client.
 */
export default defineNitroPlugin(() => {
  let event: ReturnType<typeof createPlutoSystemEvent> | undefined

  registerContentType(supabaseFormType)

  registerFormStore(
    createSupabaseFormStore(() => {
      event ??= createPlutoSystemEvent()

      return optionalServiceClient(event) as unknown as SupabaseClient | null
    })
  )
})
