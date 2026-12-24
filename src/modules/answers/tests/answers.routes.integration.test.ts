import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type FastifyInstance } from 'fastify'
import { buildApp } from '../../../app'
import { ROUTES } from '../../../constants/routes'
import { db } from '../../../db'
import { answers, questions, users } from '../../../db/schema'

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp()
  await app.ready()
})

afterAll(async () => {
  await app.close()
})

beforeEach(async () => {
  await db.delete(questions)
  await db.delete(users)
})

async function authUser(name = 'ana') {
  const [user] = await db
    .insert(users)
    .values({ name, email: `${name}@teste.com` })
    .returning()
  return app.jwt.sign({ sub: user.id })
}

async function createQuestion(statement = 'O que é uma closure?') {
  const [question] = await db
    .insert(questions)
    .values({
      contentHash: statement,
      statement,
      options: ['a', 'b', 'c', 'd'],
      correctIndex: 1,
      explanation: 'explicação',
      difficulty: 'easy',
      topic: 'Closures',
      language: 'JavaScript',
    })
    .returning()
  return question
}

function answer(token: string, questionId: string, selectedIndex: number) {
  return app.inject({
    method: 'POST',
    url: ROUTES.QUESTIONS.ANSWERS.replace(':id', questionId),
    payload: { selectedIndex },
    headers: { authorization: `Bearer ${token}` },
  })
}

async function history(token: string) {
  const res = await app.inject({
    method: 'GET',
    url: ROUTES.USERS.ANSWERS,
    headers: { authorization: `Bearer ${token}` },
  })
  expect(res.statusCode).toBe(200)
  return res.json<
    { selectedIndex: number; isCorrect: boolean; answeredAt: string; question: { id: string } }[]
  >()
}

describe('POST /questions/:id/answers', () => {
  it('devolve 401 sem token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: ROUTES.QUESTIONS.ANSWERS.replace(':id', crypto.randomUUID()),
      payload: { selectedIndex: 0 },
    })

    expect(res.statusCode).toBe(401)
  })

  it('devolve 400 para opção inexistente e para id que não é uuid', async () => {
    const token = await authUser()
    const question = await createQuestion()

    expect((await answer(token, question.id, 4)).statusCode).toBe(400)
    expect((await answer(token, 'nao-uuid', 0)).statusCode).toBe(400)
  })

  it('devolve 404 quando a questão não existe', async () => {
    const token = await authUser()

    const res = await answer(token, crypto.randomUUID(), 0)

    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ message: 'Questão não encontrada' })
  })

  it('grava a resposta e diz se está correta', async () => {
    const token = await authUser()
    const question = await createQuestion()

    const res = await answer(token, question.id, 1)

    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({
      questionId: question.id,
      selectedIndex: 1,
      isCorrect: true,
    })
  })

  it('mantém a primeira resposta quando o usuário tenta de novo', async () => {
    const token = await authUser()
    const question = await createQuestion()
    await answer(token, question.id, 0)

    const res = await answer(token, question.id, 1)

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ selectedIndex: 0, isCorrect: false })
    expect(await db.select().from(answers)).toHaveLength(1)
  })
})

describe('GET /users/me/answers', () => {
  it('devolve 401 sem token', async () => {
    const res = await app.inject({ method: 'GET', url: ROUTES.USERS.ANSWERS })

    expect(res.statusCode).toBe(401)
  })

  it('devolve lista vazia para quem ainda não respondeu', async () => {
    expect(await history(await authUser())).toEqual([])
  })

  it('lista só as respostas do próprio usuário, da mais recente para a mais antiga', async () => {
    const ana = await authUser('ana')
    const bia = await authUser('bia')
    const first = await createQuestion('Primeira')
    const second = await createQuestion('Segunda')
    await answer(ana, first.id, 1)
    await answer(ana, second.id, 3)
    await answer(bia, first.id, 0)

    const items = await history(ana)

    expect(items.map((item) => item.question.id)).toEqual([second.id, first.id])
    expect(items[1]).toMatchObject({
      selectedIndex: 1,
      isCorrect: true,
      question: { statement: 'Primeira', options: ['a', 'b', 'c', 'd'], correctIndex: 1 },
    })
    expect(new Date(items[0].answeredAt).toISOString()).toBe(items[0].answeredAt)
  })
})
