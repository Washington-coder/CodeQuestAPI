import { describe, expect, it } from 'vitest'
import {
  difficultyQuerySchema,
  questionJsonSchema,
  questionOutputSchema,
} from '../questions.schema'

const validOutput = {
  statement: 'O que é uma closure?',
  options: ['Função que lembra do escopo', 'Um loop', 'Um objeto', 'Uma classe'],
  correctIndex: 0,
  explanation: 'Closures capturam o escopo léxico de onde foram criadas.',
  difficulty: 'medium',
  topic: 'Closures',
  language: 'JavaScript',
}

describe('difficultyQuerySchema', () => {
  it('aceita query vazia (dificuldade opcional)', () => {
    const result = difficultyQuerySchema.safeParse({})

    expect(result.success).toBe(true)
  })

  it('aceita difficulty válida', () => {
    const result = difficultyQuerySchema.safeParse({ difficulty: 'hard' })

    expect(result.success).toBe(true)
  })

  it('rejeita difficulty fora do enum', () => {
    const result = difficultyQuerySchema.safeParse({ difficulty: 'impossível' })

    expect(result.success).toBe(false)
  })
})

describe('questionOutputSchema', () => {
  it('aceita uma saída válida da LLM', () => {
    const result = questionOutputSchema.safeParse(validOutput)

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(validOutput)
    }
  })

  it('rejeita quando options não tem exatamente 4 itens', () => {
    const result = questionOutputSchema.safeParse({
      ...validOutput,
      options: ['a', 'b', 'c'],
    })

    expect(result.success).toBe(false)
  })

  it('rejeita correctIndex fora de 0 a 3', () => {
    const result = questionOutputSchema.safeParse({ ...validOutput, correctIndex: 4 })

    expect(result.success).toBe(false)
  })

  it('rejeita difficulty fora do enum', () => {
    const result = questionOutputSchema.safeParse({ ...validOutput, difficulty: 'expert' })

    expect(result.success).toBe(false)
  })

  it('rejeita statement vazio', () => {
    const result = questionOutputSchema.safeParse({ ...validOutput, statement: '' })

    expect(result.success).toBe(false)
  })

  it('rejeita campos ausentes', () => {
    const { topic: _topic, ...missing } = validOutput
    const result = questionOutputSchema.safeParse(missing)

    expect(result.success).toBe(false)
  })
})

describe('questionJsonSchema', () => {
  it('é um objeto com additionalProperties false e required completo (modo strict da OpenRouter)', () => {
    expect(questionJsonSchema.additionalProperties).toBe(false)
    expect(questionJsonSchema.required).toEqual([
      'statement',
      'options',
      'correctIndex',
      'explanation',
      'difficulty',
      'topic',
      'language',
    ])
    expect(questionJsonSchema.$schema).toBeUndefined()
  })
})
