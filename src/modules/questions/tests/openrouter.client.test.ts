import { describe, expect, it, vi } from 'vitest'
import {
  createOpenRouterClient,
  OpenRouterCreditsError,
  OpenRouterRateLimitError,
  OpenRouterTimeoutError,
  OpenRouterUpstreamError,
} from '../openrouter.client'
import { type OpenRouterMessage } from '../types'

const validContent = JSON.stringify({
  statement: 'O que é uma closure?',
  options: ['a', 'b', 'c', 'd'],
  correctIndex: 0,
  explanation: 'explicação',
  difficulty: 'easy',
  topic: 'closures',
  language: 'JavaScript',
})

const completion = (content: string) => ({
  id: 'chatcmpl-1',
  choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
})

function fakeResponse(options: { status?: number; body?: unknown; retryAfter?: string } = {}) {
  const { status = 200, body = completion(validContent), retryAfter } = options
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name === 'retry-after' ? (retryAfter ?? null) : null) },
    json: () => Promise.resolve(body),
  } as unknown as Response
}

const messages: OpenRouterMessage[] = [
  { role: 'system', content: 'seja um examinador' },
  { role: 'user', content: 'gere uma questão' },
]

function makeClient(fetchImpl: typeof fetch) {
  return createOpenRouterClient({
    apiKey: 'sk-test',
    model: 'model-teste',
    baseUrl: 'https://openrouter.ai/api/v1',
    timeoutMs: 5_000,
    retryDelayMs: 0,
    fetchImpl,
  })
}

describe('openrouter client', () => {
  it('retorna o content parseado quando a resposta é 200', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(fakeResponse()) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    const result = await client.completeJson({ messages, jsonSchema: { type: 'object' } })

    expect(result).toEqual(JSON.parse(validContent))
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('repete 429 uma vez (honrando Retry-After) e tem sucesso na segunda tentativa', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(fakeResponse({ status: 429, retryAfter: '1' }))
      .mockResolvedValueOnce(fakeResponse()) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    const result = await client.completeJson({ messages, jsonSchema: { type: 'object' } })

    expect(result).toEqual(JSON.parse(validContent))
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('lança OpenRouterRateLimitError quando 429 persiste', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(fakeResponse({ status: 429 })) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    await expect(
      client.completeJson({ messages, jsonSchema: { type: 'object' } }),
    ).rejects.toBeInstanceOf(OpenRouterRateLimitError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('lança OpenRouterCreditsError no 402 sem repetir a chamada', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(fakeResponse({ status: 402 })) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    await expect(
      client.completeJson({ messages, jsonSchema: { type: 'object' } }),
    ).rejects.toBeInstanceOf(OpenRouterCreditsError)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('lança OpenRouterTimeoutError quando a requisição estoura o tempo', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValue(
        new DOMException('The operation was aborted', 'TimeoutError'),
      ) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    await expect(
      client.completeJson({ messages, jsonSchema: { type: 'object' } }),
    ).rejects.toBeInstanceOf(OpenRouterTimeoutError)
  })

  it('repete erro 5xx uma vez e lança OpenRouterUpstreamError se persistir', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(fakeResponse({ status: 500 })) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    await expect(
      client.completeJson({ messages, jsonSchema: { type: 'object' } }),
    ).rejects.toBeInstanceOf(OpenRouterUpstreamError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('lança OpenRouterUpstreamError quando o content não é JSON válido', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        fakeResponse({ body: completion('isto não é json') }),
      ) as unknown as typeof fetch
    const client = makeClient(fetchImpl)

    await expect(
      client.completeJson({ messages, jsonSchema: { type: 'object' } }),
    ).rejects.toBeInstanceOf(OpenRouterUpstreamError)
  })
})
