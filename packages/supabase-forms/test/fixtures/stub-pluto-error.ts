import { vi } from 'vitest'

export interface StubError extends Error {
  statusCode: number
  key: string
}

/** Stands in for `createPlutoError`, which Nitro auto-imports. */
export function stubPlutoError(): void {
  vi.stubGlobal(
    'createPlutoError',
    (options: { statusCode: number; message: string; key: string }) =>
      Object.assign(new Error(options.message), {
        statusCode: options.statusCode,
        key: options.key,
      })
  )
}
