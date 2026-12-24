import { and, desc, eq } from 'drizzle-orm'
import { type FastifyInstance } from 'fastify'
import { ROUTES } from '../../constants/routes'
import { db } from '../../db'
import { answers, questions } from '../../db/schema'
import { createAnswerDocs, listAnswersDocs } from '../../docs/answers.docs'
import { answerParamsSchema, createAnswerSchema } from './answers.schema'
import { createAnswersService, QuestionNotFoundError } from './answers.service'

export function answersRoutes(app: FastifyInstance) {
  const answersService = createAnswersService({
    findQuestion: async (questionId) => {
      const [row] = await db.select().from(questions).where(eq(questions.id, questionId))
      return row ?? null
    },

    findAnswer: async (userId, questionId) => {
      const [row] = await db
        .select()
        .from(answers)
        .where(and(eq(answers.userId, userId), eq(answers.questionId, questionId)))
      return row ?? null
    },

    insertAnswer: async (data) => {
      const [row] = await db.insert(answers).values(data).onConflictDoNothing().returning()
      return row ?? null
    },
  })

  app.post(
    ROUTES.QUESTIONS.ANSWERS,
    { onRequest: [app.authenticate], schema: createAnswerDocs },
    async (request, reply) => {
      const { id } = answerParamsSchema.parse(request.params)
      const { selectedIndex } = createAnswerSchema.parse(request.body)

      try {
        const { answer, created } = await answersService.recordAnswer(
          request.user.sub,
          id,
          selectedIndex,
        )

        return await reply.status(created ? 201 : 200).send({
          id: answer.id,
          questionId: answer.questionId,
          selectedIndex: answer.selectedIndex,
          isCorrect: answer.isCorrect,
          answeredAt: answer.answeredAt.toISOString(),
        })
      } catch (error) {
        if (error instanceof QuestionNotFoundError) {
          return reply.status(404).send({ message: 'Questão não encontrada' })
        }
        throw error
      }
    },
  )

  app.get(
    ROUTES.USERS.ANSWERS,
    { onRequest: [app.authenticate], schema: listAnswersDocs },
    async (request, reply) => {
      const rows = await db
        .select()
        .from(answers)
        .innerJoin(questions, eq(questions.id, answers.questionId))
        .where(eq(answers.userId, request.user.sub))
        .orderBy(desc(answers.answeredAt))

      return reply.status(200).send(
        rows.map(({ answers: answer, questions: question }) => ({
          id: answer.id,
          selectedIndex: answer.selectedIndex,
          isCorrect: answer.isCorrect,
          answeredAt: answer.answeredAt.toISOString(),
          question: {
            id: question.id,
            statement: question.statement,
            options: question.options,
            correctIndex: question.correctIndex,
            explanation: question.explanation,
            difficulty: question.difficulty,
            topic: question.topic,
            language: question.language,
          },
        })),
      )
    },
  )
}
