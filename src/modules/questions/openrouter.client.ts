import { type OpenRouterChatCompletion, type OpenRouterMessage } from './types'

export type OpenRouterClientOptions = {
  apiKey: string
  model: string
  baseUrl: string
  timeoutMs: number
  retryDelayMs?: number
  fetchImpl?: typeof fetch
}

export class OpenRouterRateLimitError extends Error {
  constructor() {
    super('OpenRouter rate limit exceeded')
    this.name = 'OpenRouterRateLimitError'
  }
}

export class OpenRouterCreditsError extends Error {
  constructor() {
    super('OpenRouter account has insufficient credits')
    this.name = 'OpenRouterCreditsError'
  }
}

export class OpenRouterTimeoutError extends Error {
  constructor() {
    super('OpenRouter request timed out')
    this.name = 'OpenRouterTimeoutError'
  }
}

export class OpenRouterUpstreamError extends Error {
  constructor(message = 'OpenRouter upstream error') {
    super(message)
    this.name = 'OpenRouterUpstreamError'
  }
}

const MAX_RETRIES = 1
const MAX_RETRY_DELAY_MS = 3_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function createOpenRouterClient(opts: OpenRouterClientOptions) {
  const retryDelay = opts.retryDelayMs ?? 500

  return {
    /** Faz a chamada de chat completion e devolve o `content` já parseado (unknown). */
    async completeJson(input: {
      messages: OpenRouterMessage[]
      jsonSchema: Record<string, unknown>
    }): Promise<unknown> {
      // Lido a cada chamada (não na criação) para permitir stub global em testes de integração
      const fetchImpl = opts.fetchImpl ?? globalThis.fetch

      const body = {
        model: opts.model,
        messages: input.messages,
        temperature: 0.7,
        max_tokens: 1000,
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'question', strict: true, schema: input.jsonSchema },
        },
        provider: { require_parameters: true },
      }

      let retryAfterMs = 0

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (attempt > 0 && retryAfterMs > 0) {
          await sleep(retryAfterMs)
        }

        let response: Response
        try {
          response = await fetchImpl(`${opts.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${opts.apiKey}`,
              'Content-Type': 'application/json',
              'X-Title': 'CodeQuest',
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(opts.timeoutMs),
          })
        } catch (error) {
          if (error instanceof Error && error.name === 'TimeoutError') {
            throw new OpenRouterTimeoutError()
          }
          throw new OpenRouterUpstreamError('OpenRouter network error')
        }

        // 429 é transitório: tenta de novo uma vez respeitando Retry-After
        if (response.status === 429) {
          const retryAfter = response.headers.get('retry-after')
          retryAfterMs = Math.min(
            Number.parseInt(retryAfter ?? '0', 10) || retryDelay,
            MAX_RETRY_DELAY_MS,
          )
          continue
        }

        // 402 (sem créditos) não é transitório: nunca repetir
        if (response.status === 402) {
          throw new OpenRouterCreditsError()
        }

        if (response.status >= 500) {
          if (attempt < MAX_RETRIES) {
            retryAfterMs = retryDelay
            continue
          }
          throw new OpenRouterUpstreamError()
        }

        if (!response.ok) {
          throw new OpenRouterUpstreamError(`OpenRouter returned status ${response.status}`)
        }

        let data: OpenRouterChatCompletion
        try {
          data = (await response.json()) as OpenRouterChatCompletion
        } catch {
          throw new OpenRouterUpstreamError('OpenRouter returned a non-JSON response')
        }

        const content = data.choices[0]?.message.content
        if (content === undefined) {
          throw new OpenRouterUpstreamError('OpenRouter response has no content')
        }

        try {
          return JSON.parse(content) as unknown
        } catch {
          throw new OpenRouterUpstreamError('OpenRouter content is not valid JSON')
        }
      }

      throw new OpenRouterRateLimitError()
    },
  }
}
