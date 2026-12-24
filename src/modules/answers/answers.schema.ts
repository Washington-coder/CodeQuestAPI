import { z } from 'zod'

export const answerParamsSchema = z.object({
  id: z.uuid(),
})

export const createAnswerSchema = z.object({
  selectedIndex: z.number().int().min(0).max(3),
})

export type CreateAnswerBody = z.infer<typeof createAnswerSchema>
