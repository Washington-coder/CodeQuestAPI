import { type Answer, type NewAnswer, type Question } from '../../db/schema'

export class QuestionNotFoundError extends Error {
  constructor() {
    super('Question not found')
    this.name = 'QuestionNotFoundError'
  }
}

export type AnswersServiceDeps = {
  findQuestion: (questionId: string) => Promise<Question | null>
  findAnswer: (userId: string, questionId: string) => Promise<Answer | null>
  /** Devolve null quando o usuário já tinha respondido a questão. */
  insertAnswer: (data: NewAnswer) => Promise<Answer | null>
}

export function createAnswersService(deps: AnswersServiceDeps) {
  return {
    /** Só a primeira tentativa conta: depois dela o usuário já viu a resposta certa. */
    recordAnswer: async (
      userId: string,
      questionId: string,
      selectedIndex: number,
    ): Promise<{ answer: Answer; created: boolean }> => {
      const question = await deps.findQuestion(questionId)
      if (!question) {
        throw new QuestionNotFoundError()
      }

      const inserted = await deps.insertAnswer({
        userId,
        questionId,
        selectedIndex,
        isCorrect: selectedIndex === question.correctIndex,
      })
      if (inserted) return { answer: inserted, created: true }

      const existing = await deps.findAnswer(userId, questionId)
      if (!existing) {
        throw new Error('Resposta duplicada não encontrada após conflito')
      }
      return { answer: existing, created: false }
    },
  }
}
