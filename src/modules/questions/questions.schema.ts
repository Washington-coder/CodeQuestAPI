import { toJSONSchema, z } from 'zod'

export const difficultyEnum = z.enum(['easy', 'medium', 'hard'])

export type Difficulty = z.infer<typeof difficultyEnum>

// Query da rota (validação de entrada rejeitada pelo JSON Schema antes, refinada aqui)
export const difficultyQuerySchema = z.object({
  difficulty: difficultyEnum.optional(),
})

// Contrato do que a LLM deve devolver (validado após o JSON.parse do content)
export const questionOutputSchema = z.object({
  statement: z.string().min(1).max(2000),
  options: z.array(z.string().min(1).max(500)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(1).max(4000),
  difficulty: difficultyEnum,
  topic: z.string().min(1).max(200),
  language: z.string().min(1).max(100),
})

export type QuestionOutput = z.infer<typeof questionOutputSchema>

// JSON Schema derivado do zod para o response_format (strict) da OpenRouter.
// O $schema do zod é removido: o modo strict do OpenAI pede apenas type/properties/required.
const jsonSchemaWithMeta = toJSONSchema(questionOutputSchema)
delete jsonSchemaWithMeta.$schema

export const questionJsonSchema = jsonSchemaWithMeta
