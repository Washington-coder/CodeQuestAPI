import { createHash } from 'node:crypto'
import { describe, expect, it, vi, type Mock } from 'vitest'
import { type Question, type UserPreferences } from '../../../db/schema'
import {
  createQuestionsService,
  InvalidModelOutputError,
  type QuestionsServiceDeps,
  UserPreferencesNotFoundError,
} from '../questions.service'

const preferences: UserPreferences = {
  userId: 'user-1',
  languages: ['JavaScript', 'TypeScript'],
  frameworks: ['React'],
  focus: ['frontend'],
  interfaceLanguage: 'pt-BR',
  updatedAt: new Date('2026-01-01T00:00:00Z'),
}

const validOutput = {
  statement: 'O que é uma closure?',
  options: ['a', 'b', 'c', 'd'],
  correctIndex: 0,
  explanation: 'explicação',
  difficulty: 'easy',
  topic: 'closures',
  language: 'JavaScript',
}

const expectedHash = createHash('sha256')
  .update(`${validOutput.statement}|${validOutput.options.join('|')}|${validOutput.correctIndex}`)
  .digest('hex')

const questionRow: Question = {
  id: 'q-1',
  contentHash: expectedHash,
  ...validOutput,
}

type DepsMocks = {
  findPreferences: Mock<QuestionsServiceDeps['findPreferences']>
  findUnseenQuestion: Mock<QuestionsServiceDeps['findUnseenQuestion']>
  findRecentTopics: Mock<QuestionsServiceDeps['findRecentTopics']>
  markQuestionSeen: Mock<QuestionsServiceDeps['markQuestionSeen']>
  insertQuestion: Mock<QuestionsServiceDeps['insertQuestion']>
  generateQuestion: Mock<QuestionsServiceDeps['generateQuestion']>
}

function makeDeps(overrides: Partial<QuestionsServiceDeps> = {}) {
  const mocks: DepsMocks = {
    findPreferences: vi.fn().mockResolvedValue(preferences),
    findUnseenQuestion: vi.fn().mockResolvedValue(null),
    findRecentTopics: vi.fn().mockResolvedValue([]),
    markQuestionSeen: vi.fn().mockResolvedValue(undefined),
    insertQuestion: vi.fn().mockResolvedValue(questionRow),
    generateQuestion: vi.fn().mockResolvedValue({ ...validOutput }),
  }
  const getRandomQuestion = createQuestionsService({ ...mocks, ...overrides }).getRandomQuestion
  return { mocks, getRandomQuestion }
}

describe('getRandomQuestion', () => {
  it('lança UserPreferencesNotFoundError quando o usuário não tem preferências', async () => {
    const { getRandomQuestion } = makeDeps({
      findPreferences: vi.fn().mockResolvedValue(null),
    })

    await expect(getRandomQuestion('user-1')).rejects.toBeInstanceOf(UserPreferencesNotFoundError)
  })

  it('devolve a questão do cache sem chamar a LLM', async () => {
    const { mocks, getRandomQuestion } = makeDeps({
      findUnseenQuestion: vi.fn().mockResolvedValue(questionRow),
    })

    const result = await getRandomQuestion('user-1')

    expect(result).toBe(questionRow)
    expect(mocks.generateQuestion).not.toHaveBeenCalled()
    expect(mocks.insertQuestion).not.toHaveBeenCalled()
  })

  it('filtra o cache pela dificuldade quando informada', async () => {
    const { mocks, getRandomQuestion } = makeDeps()

    await getRandomQuestion('user-1', { difficulty: 'hard' })

    expect(mocks.findUnseenQuestion).toHaveBeenCalledWith({
      userId: 'user-1',
      languages: preferences.languages,
      difficulty: 'hard',
    })
  })

  it('gera uma questão nova quando o cache não tem nada, valida e persiste com hash', async () => {
    const { mocks, getRandomQuestion } = makeDeps()

    const result = await getRandomQuestion('user-1')

    expect(mocks.generateQuestion).toHaveBeenCalledTimes(1)
    const messages = mocks.generateQuestion.mock.calls[0]?.[0] ?? []
    expect(messages).toHaveLength(2)
    const prompt = messages.map((m) => m.content).join('\n')
    expect(prompt).toContain('JavaScript, TypeScript')
    expect(prompt).toContain('React')
    expect(prompt).toContain('pt-BR')
    expect(mocks.insertQuestion).toHaveBeenCalledWith({ ...validOutput, contentHash: expectedHash })
    expect(result).toBe(questionRow)
  })

  it('inclui a dificuldade no prompt quando informada', async () => {
    const { mocks, getRandomQuestion } = makeDeps()

    await getRandomQuestion('user-1', { difficulty: 'hard' })

    const messages = mocks.generateQuestion.mock.calls[0]?.[0] ?? []
    expect(messages.map((m) => m.content).join('\n')).toContain('hard')
  })

  it('marca como vista a questão entregue, seja do cache ou gerada', async () => {
    const cached = makeDeps({ findUnseenQuestion: vi.fn().mockResolvedValue(questionRow) })
    await cached.getRandomQuestion('user-1')
    expect(cached.mocks.markQuestionSeen).toHaveBeenCalledExactlyOnceWith('user-1', 'q-1')

    const generated = makeDeps()
    await generated.getRandomQuestion('user-2')
    expect(generated.mocks.markQuestionSeen).toHaveBeenCalledExactlyOnceWith('user-2', 'q-1')
  })

  it('pede à LLM para evitar os tópicos já vistos', async () => {
    const { mocks, getRandomQuestion } = makeDeps({
      findRecentTopics: vi.fn().mockResolvedValue(['closures', 'hoisting']),
    })

    await getRandomQuestion('user-1')

    const messages = mocks.generateQuestion.mock.calls[0]?.[0] ?? []
    expect(messages.map((m) => m.content).join('\n')).toContain('closures, hoisting')
  })

  it('lança InvalidModelOutputError quando a saída da LLM não passa no zod', async () => {
    const { getRandomQuestion } = makeDeps({
      generateQuestion: vi.fn().mockResolvedValue({ ...validOutput, options: ['a', 'b'] }),
    })

    await expect(getRandomQuestion('user-1')).rejects.toBeInstanceOf(InvalidModelOutputError)
  })

  it('não duplica geração em chamadas concorrentes do mesmo usuário (single-flight)', async () => {
    let resolveGenerate: ((value: unknown) => void) | undefined
    const generateQuestion = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          resolveGenerate = resolve
        }),
    )
    const { mocks, getRandomQuestion } = makeDeps({ generateQuestion })

    const first = getRandomQuestion('user-1')
    const second = getRandomQuestion('user-1')
    await vi.waitFor(() => {
      expect(resolveGenerate).toBeDefined()
    })
    resolveGenerate?.({ ...validOutput })
    const [resultA, resultB] = await Promise.all([first, second])

    expect(generateQuestion).toHaveBeenCalledTimes(1)
    expect(mocks.insertQuestion).toHaveBeenCalledTimes(1)
    expect(resultA).toBe(questionRow)
    expect(resultB).toBe(questionRow)
  })

  it('permite nova geração após a anterior terminar', async () => {
    const { mocks, getRandomQuestion } = makeDeps()

    await getRandomQuestion('user-1')
    await getRandomQuestion('user-1')

    expect(mocks.generateQuestion).toHaveBeenCalledTimes(2)
  })
})
