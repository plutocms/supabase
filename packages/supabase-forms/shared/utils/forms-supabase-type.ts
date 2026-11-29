const columns: Record<string, string> = {
  successMessage: 'success_message',
  retentionDays: 'retention_days',
}

const formType = definePlutoFormType({
  source: 'forms',
  timestamps: {
    created: 'created_at',
    updated: 'updated_at',
  },
  capabilities: {
    write: 'forms:write',
    delete: 'forms:write',
  },
  defaultSort: {
    field: 'slug',
    direction: 'asc',
  },
})

export const supabaseFormType: PlutoContentType = {
  ...formType,
  fields: formType.fields.map((field) =>
    columns[field.name] ? { ...field, column: columns[field.name] } : field
  ),
  // The public route of the forms layer is /api/pluto/v1/forms/<handle>. The anon role has no
  // grant on `forms`, so the public content API has nothing to read.
  api: { public: false },
}
