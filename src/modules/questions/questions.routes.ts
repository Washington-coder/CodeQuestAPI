import { and, desc, eq, inArray, notExists, sql } from 'drizzle-orm'
import { type FastifyInstance } from 'fastify'
import { db } from '../../db'
import { questions, userPreferences, userSeenQuestions } from '../../db/schema'
import { ROUTES } from '../../constants/routes'
import { randomQuestionDocs } from '../../docs/questions.docs'
import { env } from '../../env/env'
import {
  createOpenRouterClient,
  OpenRouterCreditsError,
  OpenRouterRateLimitError,
  OpenRouterTimeoutError,
  OpenRouterUpstreamError,
} from './openrouter.client'
import { difficultyQuerySchema, questionJsonSchema } from './questions.schema'
import {
  createQuestionsService,
  InvalidModelOutputError,
  UserPreferencesNotFoundError,
} from './questions.service'

const RECENT_TOPICS_LIMIT = 20

export function questionsRoutes(app: FastifyInstance) {
  const openRouter = createOpenRouterClient({
    apiKey: env.OPENROUTER_API_KEY,
    model: env.OPENROUTER_MODEL,
    baseUrl: env.OPENROUTER_API_URL,
    timeoutMs: env.OPENROUTER_TIMEOUT_MS,
  })

  const questionsService = createQuestionsService({
    findPreferences: async (userId) => {
      const [row] = await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
      return row ?? null
    },

    findUnseenQuestion: async ({ userId, languages, difficulty }) => {
      const seenByUser = db
        .select({ questionId: userSeenQuestions.questionId })
        .from(userSeenQuestions)
        .where(
          and(eq(userSeenQuestions.userId, userId), eq(userSeenQuestions.questionId, questions.id)),
        )
      // A LLM nem sempre devolve a linguagem com as maiúsculas das preferências ("typescript")
      const sameLanguage = inArray(
        sql`lower(${questions.language})`,
        languages.map((language) => language.toLowerCase()),
      )
      const conditions = [sameLanguage, notExists(seenByUser)]
      if (difficulty) {
        conditions.push(eq(questions.difficulty, difficulty))
      }
      const [row] = await db
        .select()
        .from(questions)
        .where(and(...conditions))
        .orderBy(sql`random()`)
        .limit(1)
      return row ?? null
    },

    findRecentTopics: async (userId) => {
      const rows = await db
        .select({ topic: questions.topic })
        .from(userSeenQuestions)
        .innerJoin(questions, eq(questions.id, userSeenQuestions.questionId))
        .where(eq(userSeenQuestions.userId, userId))
        .orderBy(desc(userSeenQuestions.seenAt))
        .limit(RECENT_TOPICS_LIMIT)
      return [...new Set(rows.map((row) => row.topic))]
    },

    markQuestionSeen: async (userId, questionId) => {
      await db.insert(userSeenQuestions).values({ userId, questionId }).onConflictDoNothing()
    },

    insertQuestion: async (data) => {
      const [inserted] = await db
        .insert(questions)
        .values(data)
        .onConflictDoNothing({ target: questions.contentHash })
        .returning()
      if (inserted) return inserted
      const [existing] = await db
        .select()
        .from(questions)
        .where(eq(questions.contentHash, data.contentHash))
      if (!existing) {
        throw new Error('Questão duplicada não encontrada após conflito')
      }
      return existing
    },

    generateQuestion: async (messages) =>
      openRouter.completeJson({ messages, jsonSchema: questionJsonSchema }),
  })

  app.get(
    ROUTES.QUESTIONS.RANDOM,
    {
      onRequest: [app.authenticate],
      schema: randomQuestionDocs,
    },
    async (request, reply) => {
      const { difficulty } = difficultyQuerySchema.parse(request.query)
      const userId = request.user.sub

      try {
        const question = await questionsService.getRandomQuestion(
          userId,
          difficulty ? { difficulty } : undefined,
        )

        return await reply.status(200).send({
          id: question.id,
          statement: question.statement,
          options: question.options,
          correctIndex: question.correctIndex,
          explanation: question.explanation,
          difficulty: question.difficulty,
          topic: question.topic,
          language: question.language,
        })
      } catch (error) {
        if (error instanceof UserPreferencesNotFoundError) {
          return reply.status(404).send({
            message: 'Preferências não encontradas. Complete o onboarding antes de gerar questões.',
          })
        }
        if (error instanceof OpenRouterRateLimitError) {
          return reply.status(429).send({
            message: 'Limite de requisições da OpenRouter atingido. Tente novamente em instantes.',
          })
        }
        if (error instanceof OpenRouterCreditsError) {
          return reply.status(503).send({
            message: 'Serviço de geração de questões indisponível (créditos insuficientes).',
          })
        }
        if (error instanceof OpenRouterTimeoutError) {
          return reply
            .status(504)
            .send({ message: 'Tempo limite excedido ao gerar a questão. Tente novamente.' })
        }
        if (error instanceof InvalidModelOutputError || error instanceof OpenRouterUpstreamError) {
          return reply.status(502).send({ message: 'Falha ao gerar a questão. Tente novamente.' })
        }
        return reply.send(error)
      }
    },
  )
}
