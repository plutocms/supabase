export default defineNuxtPlugin(() => {
  definePlutoExtension({
    id: 'supabase-forms',
    contentTypes: [{ id: 'form', type: supabaseFormType }],
  })
})
