import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { formatZodError } from '../format-zod-error'

function errorFrom(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value)
  if (result.success) throw new Error('O valor deveria ser inválido')
  return result.error
}

describe('formatZodError', () => {
  it('identifica o campo com erro', () => {
    const error = errorFrom(z.object({ name: z.string().min(1, 'required') }), { name: '' })

    expect(formatZodError(error)).toBe('name: required')
  })

  it('junta vários erros e mostra o caminho de campos aninhados', () => {
    const schema = z.object({
      name: z.string().min(1, 'required'),
      tags: z.array(z.string().min(1, 'empty')),
    })
    const error = errorFrom(schema, { name: '', tags: ['ok', ''] })

    expect(formatZodError(error)).toBe('name: required; tags.1: empty')
  })

  it('omite o caminho quando o erro é do valor inteiro', () => {
    const error = errorFrom(z.string('must be text'), 1)

    expect(formatZodError(error)).toBe('must be text')
  })
})
