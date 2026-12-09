import 'dotenv/config'

import { z } from 'zod'

// Variáveis de ambiente vazias ("") contam como ausentes, ativando os defaults
const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is missing!')
    .url('DATABASE_URL needs  to be valid!'),
  PORT: z.coerce.number().int().positive().default(3333),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('15m'),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  GOOGLE_REDIRECT_URI: z.string().url({ message: 'Invalid GOOGLE_REDIRECT_URI' }),
  FRONTEND_URL: z
    .string()
    .url({ message: 'Invalid FRONTEND_URL' })
    .default('http://localhost:3000'),
  OPENROUTER_API_KEY: z.preprocess(
    emptyToUndefined,
    z.string().min(1, 'OPENROUTER_API_KEY is missing!'),
  ),
  OPENROUTER_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default('openai/gpt-4o-mini')),
  OPENROUTER_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://openrouter.ai/api/v1'),
  ),
  OPENROUTER_TIMEOUT_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(60_000),
  ),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('invalid environment variables', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
