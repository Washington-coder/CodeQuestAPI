import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { type FastifyInstance } from 'fastify'
import { buildApp } from '../app'
import { ROUTES } from '../constants/routes'
import { env } from '../env/env'

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp()
  await app.ready()
})

afterAll(async () => {
  await app.close()
})

// Simula o preflight (OPTIONS) que o navegador envia antes da requisição real
function preflight(url: string, method: string) {
  return app.inject({
    method: 'OPTIONS',
    url,
    headers: {
      origin: env.FRONTEND_URL,
      'access-control-request-method': method,
      'access-control-request-headers': 'authorization,content-type',
    },
  })
}

describe('CORS', () => {
  it.each([
    ['PUT', ROUTES.USERS.PREFERENCES],
    ['PATCH', ROUTES.USERS.PREFERENCES],
    ['DELETE', ROUTES.USERS.PREFERENCES],
    ['POST', ROUTES.AUTH.LOGIN],
    ['GET', ROUTES.QUESTIONS.RANDOM],
  ])('libera %s %s no preflight do frontend', async (method, url) => {
    const res = await preflight(url, method)

    const allowedMethods = String(res.headers['access-control-allow-methods']).split(/,\s*/)

    expect(res.statusCode).toBe(204)
    expect(res.headers['access-control-allow-origin']).toBe(env.FRONTEND_URL)
    expect(allowedMethods).toContain(method)
  })
})
