import { describe, expect, it, vi } from 'vitest'
import { type Answer, type Question } from '../../../db/schema'
import {
  type AnswersServiceDeps,
  createAnswersService,
  QuestionNotFoundError,
} from '../answers.service'

const question: Question = {
  id: 'q-1',
  contentHash: 'hash',
  statement: 'O que é uma closure?',
  options: ['a', 'b', 'c', 'd'],
  correctIndex: 2,
  explanation: 'explicação',
  difficulty: 'easy',
  topic: 'closures',
  language: 'JavaScript',
}

const answerRow: Answer = {
  id: 'a-1',
  userId: 'user-1',
  questionId: 'q-1',
  selectedIndex: 2,
  isCorrect: true,
  answeredAt: new Date('2026-01-01T00:00:00Z'),
}

function makeService(overrides: Partial<AnswersServiceDeps> = {}) {
  const insertAnswer = vi.fn<AnswersServiceDeps['insertAnswer']>().mockResolvedValue(answerRow)
  const service = createAnswersService({
    findQuestion: vi.fn().mockResolvedValue(question),
    findAnswer: vi.fn().mockResolvedValue(null),
    insertAnswer,
    ...overrides,
  })
  return { insertAnswer, recordAnswer: service.recordAnswer }
}

describe('recordAnswer', () => {
  it.each([
    [2, true],
    [0, false],
  ])('com a opção %i marcada, grava isCorrect = %s', async (selectedIndex, isCorrect) => {
    const { insertAnswer, recordAnswer } = makeService()

    const result = await recordAnswer('user-1', 'q-1', selectedIndex)

    expect(insertAnswer).toHaveBeenCalledExactlyOnceWith({
      userId: 'user-1',
      questionId: 'q-1',
      selectedIndex,
      isCorrect,
    })
    expect(result).toEqual({ answer: answerRow, created: true })
  })

  it('devolve a primeira resposta quando a questão já foi respondida', async () => {
    const { recordAnswer } = makeService({
      insertAnswer: vi.fn().mockResolvedValue(null),
      findAnswer: vi.fn().mockResolvedValue(answerRow),
    })

    expect(await recordAnswer('user-1', 'q-1', 0)).toEqual({ answer: answerRow, created: false })
  })

  it('lança QuestionNotFoundError e não grava quando a questão não existe', async () => {
    const { insertAnswer, recordAnswer } = makeService({
      findQuestion: vi.fn().mockResolvedValue(null),
    })

    await expect(recordAnswer('user-1', 'q-x', 0)).rejects.toBeInstanceOf(QuestionNotFoundError)
    expect(insertAnswer).not.toHaveBeenCalled()
  })
})
