import { describe, expect, it } from 'vitest'
import { answerParamsSchema, createAnswerSchema } from '../answers.schema'

describe('createAnswerSchema', () => {
  it.each([0, 3])('aceita selectedIndex %i', (selectedIndex) => {
    expect(createAnswerSchema.safeParse({ selectedIndex }).success).toBe(true)
  })

  it.each([-1, 4, 1.5, '1', undefined])('rejeita selectedIndex %s', (selectedIndex) => {
    expect(createAnswerSchema.safeParse({ selectedIndex }).success).toBe(false)
  })
})

describe('answerParamsSchema', () => {
  it('rejeita id que não é uuid', () => {
    expect(answerParamsSchema.safeParse({ id: '123' }).success).toBe(false)
  })
})
