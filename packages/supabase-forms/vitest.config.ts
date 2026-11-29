import { defineConfig } from 'vitest/config'

// Matches @plutocms/core's own vitest.config.ts (and supabase-shop's): plain `vitest run` never
// sets `import.meta.dev` on its own.
//
// `PLUTO_FORMS_PATH` points `@plutocms/forms` (the form type and the store contract) at a local
// checkout, the same variable as in nuxt.config.ts. Unset, they come from the npm package.
const formsPath = process.env.PLUTO_FORMS_PATH

export default defineConfig({
  define: {
    'import.meta.dev': 'true',
  },
  resolve: {
    alias: formsPath ? { '@plutocms/forms': formsPath } : {},
  },
})
