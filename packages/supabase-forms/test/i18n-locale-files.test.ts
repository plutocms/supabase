import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Checks every locale file of this layer against en: same keys, same placeholders.
const dir = join(__dirname, '..', 'i18n', 'locales')
const codes = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -'.json'.length))

type FlatMessages = Record<string, string>

function flatten(
  value: unknown,
  prefix = '',
  out: FlatMessages = {}
): FlatMessages {
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key

    if (typeof child === 'string') {
      out[path] = child
    } else {
      flatten(child, path, out)
    }
  }

  return out
}

const locales: Record<string, FlatMessages> = {}
for (const code of codes) {
  locales[code] = flatten(
    JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8'))
  )
}

function placeholders(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort()
}

describe('supabase-forms locale files', () => {
  it('include en and pt-BR', () => {
    expect(codes).toContain('en')
    expect(codes).toContain('pt-BR')
  })

  it('have the error key that the store uses', () => {
    for (const code of codes) {
      expect(
        locales[code]!['supabase-forms.errors.noServiceKey'],
        code
      ).toBeTruthy()
    }
  })

  for (const code of codes.filter((name) => name !== 'en')) {
    it(`${code} has every key of en, and no other key`, () => {
      expect(Object.keys(locales[code]!).sort()).toEqual(
        Object.keys(locales.en!).sort()
      )
    })

    it(`${code} uses the same placeholders as en`, () => {
      for (const [key, message] of Object.entries(locales.en!)) {
        expect(placeholders(locales[code]![key] ?? ''), key).toEqual(
          placeholders(message)
        )
      }
    })
  }

  for (const code of codes) {
    it(`${code} has only the supabase-forms namespace, with no empty value`, () => {
      for (const [key, message] of Object.entries(locales[code]!)) {
        expect(key.split('.')[0]).toBe('supabase-forms')
        expect(message.trim(), key).not.toBe('')
      }
    })
  }
})
