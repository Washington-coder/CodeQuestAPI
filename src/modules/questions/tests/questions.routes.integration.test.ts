import { beforeAll, afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../../app'
import { type FastifyInstance } from 'fastify'
import { db } from '../../../db'
import { questions, userPreferences, users } from '../../../db/schema'
import { ROUTES } from '../../../constants/routes'

let app: FastifyInstance

const validContent = JSON.stringify({
  statement: 'O que é uma closure em JavaScript?',
  options: ['Função que lembra do escopo', 'Um loop', 'Um objeto', 'Uma variável global'],
  correctIndex: 0,
  explanation: 'Uma closure captura o escopo léxico de onde a função foi criada.',
  difficulty: 'medium',
  topic: 'Closures',
  language: 'JavaScript',
})

const completionBody = {
  id: 'chatcmpl-test',
  choices: [{ message: { role: 'assistant', content: validContent }, finish_reason: 'stop' }],
}

function fakeResponse(body: unknown = completionBody) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: () => Promise.resolve(body),
  } as unknown as Response
}

// Faz a OpenRouter devolver um enunciado diferente a cada chamada
function stubDistinctQuestions() {
  let count = 0
  const fetchMock = vi.fn(() => {
    count += 1
    const output = JSON.parse(validContent) as Record<string, unknown>
    const content = JSON.stringify({ ...output, statement: `Questão ${count}` })
    return Promise.resolve(
      fakeResponse({
        id: 'chatcmpl-test',
        choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
      }),
    )
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function requestQuestion(token: string) {
  const res = await app.inject({
    method: 'GET',
    url: ROUTES.QUESTIONS.RANDOM,
    headers: { authorization: `Bearer ${token}` },
  })
  expect(res.statusCode).toBe(200)
  return res.json<{ id: string; statement: string }>()
}

beforeAll(async () => {
  app = await buildApp()
  await app.ready()
})

afterAll(async () => {
  await app.close()
})

beforeEach(async () => {
  await db.delete(questions)
  await db.delete(userPreferences)
  await db.delete(users)
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(fakeResponse())),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function authUser(name = 'ana') {
  const [user] = await db
    .insert(users)
    .values({ name, email: `${name}@teste.com`, googleId: `google-${name}` })
    .returning()
  if (!user) throw new Error('Falha ao criar usuário de teste')
  const token = app.jwt.sign({ sub: user.id })
  return { user, token }
}

async function savePreferences(token: string, languages = ['JavaScript', 'TypeScript']) {
  await app.inject({
    method: 'PUT',
    url: ROUTES.USERS.PREFERENCES,
    payload: {
      languages,
      frameworks: ['React'],
      focus: ['frontend'],
      interfaceLanguage: 'pt-BR',
    },
    headers: { authorization: `Bearer ${token}` },
  })
}

describe('GET /questions/random', () => {
  it('devolve 401 quando não há token', async () => {
    const res = await app.inject({ method: 'GET', url: ROUTES.QUESTIONS.RANDOM })

    expect(res.statusCode).toBe(401)
  })

  it('devolve 401 quando o token é inválido', async () => {
    const res = await app.inject({
      method: 'GET',
      url: ROUTES.QUESTIONS.RANDOM,
      headers: { authorization: 'Bearer token-invalido' },
    })

    expect(res.statusCode).toBe(401)
  })

  it('devolve 400 quando a difficulty é inválida', async () => {
    const { token } = await authUser()

    const res = await app.inject({
      method: 'GET',
      url: `${ROUTES.QUESTIONS.RANDOM}?difficulty=impossivel`,
      headers: { authorization: `Bearer ${token}` },
    })

    expect(res.statusCode).toBe(400)
  })

  it('devolve 404 quando o usuário ainda não tem preferências', async () => {
    const { token } = await authUser()

    const res = await app.inject({
      method: 'GET',
      url: ROUTES.QUESTIONS.RANDOM,
      headers: { authorization: `Bearer ${token}` },
    })

    expect(res.statusCode).toBe(404)
    expect(res.json<{ message: string }>().message).toContain('Preferências não encontradas')
  })

  it('gera a questão via OpenRouter e persiste no banco', async () => {
    const { token } = await authUser()
    await savePreferences(token)

    const res = await app.inject({
      method: 'GET',
      url: ROUTES.QUESTIONS.RANDOM,
      headers: { authorization: `Bearer ${token}` },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json<{
      id: string
      statement: string
      options: string[]
      correctIndex: number
      difficulty: string
    }>()
    expect(body.statement).toBe('O que é uma closure em JavaScript?')
    expect(body.options).toHaveLength(4)
    expect(body.correctIndex).toBe(0)
    expect(body.difficulty).toBe('medium')

    const [row] = await db.select().from(questions)
    expect(row).toBeDefined()
    expect(row?.language).toBe('JavaScript')
    expect(row?.contentHash).toBeTruthy()
    expect(row?.topic).toBe('Closures')
    expect(body.id).toBe(row?.id)
  })

  it('reusa a questão do cache para outro usuário sem chamar a OpenRouter de novo', async () => {
    const ana = await authUser('ana')
    const bia = await authUser('bia')
    await savePreferences(ana.token)
    await savePreferences(bia.token)

    const first = await requestQuestion(ana.token)
    const second = await requestQuestion(bia.token)

    expect(second.id).toBe(first.id)
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1)
  })

  it('acha no cache a linguagem gravada com outra combinação de maiúsculas', async () => {
    const { token } = await authUser()
    await savePreferences(token, ['TypeScript'])
    await db.insert(questions).values({
      contentHash: 'hash-1',
      statement: 'O que é um union type?',
      options: ['a', 'b', 'c', 'd'],
      correctIndex: 0,
      explanation: 'explicação',
      difficulty: 'easy',
      topic: 'Tipos',
      language: 'typescript',
    })

    const question = await requestQuestion(token)

    expect(question.statement).toBe('O que é um union type?')
    expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled()
  })

  it('não repete questão para o mesmo usuário: gera outra quando já viu todas do cache', async () => {
    const fetchMock = stubDistinctQuestions()
    const { token } = await authUser()
    await savePreferences(token)

    const received = [
      await requestQuestion(token),
      await requestQuestion(token),
      await requestQuestion(token),
    ]

    expect(new Set(received.map((q) => q.id)).size).toBe(3)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('entrega todas as questões não vistas do cache antes de gerar uma nova', async () => {
    const fetchMock = stubDistinctQuestions()
    const ana = await authUser('ana')
    const bia = await authUser('bia')
    await savePreferences(ana.token)
    await savePreferences(bia.token)
    const seenByAna = [await requestQuestion(ana.token), await requestQuestion(ana.token)]
    fetchMock.mockClear()

    const seenByBia = [await requestQuestion(bia.token), await requestQuestion(bia.token)]

    expect(seenByBia.map((q) => q.id).sort()).toEqual(seenByAna.map((q) => q.id).sort())
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
