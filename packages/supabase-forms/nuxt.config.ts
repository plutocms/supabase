// Unset: the workspace link gives @plutocms/supabase (outside this repo, the npm package).
// Set it to the path of another checkout to test unpublished changes.
const supabaseLayer = process.env.PLUTO_SUPABASE_PATH || '@plutocms/supabase'
// The same for the forms add-on of core (`plutoLayer` of an app sets it for a local checkout).
const formsLayer = process.env.PLUTO_FORMS_PATH || '@plutocms/forms'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  // @plutocms/forms: the blocks, the form component, the submit route and the admin pages, for
  // every backend. This layer gives it the tables and the store of the submissions.
  extends: [[supabaseLayer, { install: true }], formsLayer],

  $meta: {
    name: 'supabase-forms',
  },
})
