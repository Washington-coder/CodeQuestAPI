import { createHash } from 'node:crypto'
import { type NewQuestion, type Question, type UserPreferences } from '../../db/schema'
import { type Difficulty, questionOutputSchema, type QuestionOutput } from './questions.schema'
import { type OpenRouterMessage } from './types'

export class UserPreferencesNotFoundError extends Error {
  constructor() {
    super('User preferences not found')
    this.name = 'UserPreferencesNotFoundError'
  }
}

export class InvalidModelOutputError extends Error {
  constructor() {
    super('Model returned an output that does not match the expected schema')
    this.name = 'InvalidModelOutputError'
  }
}

export type QuestionsServiceDeps = {
  findPreferences: (userId: string) => Promise<UserPreferences | null>
  /** Sorteia uma questão já gerada que o usuário ainda não recebeu. */
  findUnseenQuestion: (opts: {
    userId: string
    languages: string[]
    difficulty?: Difficulty
  }) => Promise<Question | null>
  /** Tópicos das últimas questões entregues ao usuário, para a LLM variar o assunto. */
  findRecentTopics: (userId: string) => Promise<string[]>
  markQuestionSeen: (userId: string, questionId: string) => Promise<void>
  insertQuestion: (data: NewQuestion) => Promise<Question>
  generateQuestion: (messages: OpenRouterMessage[]) => Promise<unknown>
}

function buildPrompt(
  preferences: UserPreferences,
  recentTopics: string[],
  difficulty?: Difficulty,
) {
  const system =
    'Você é um examinador sênior de programação que cria questões de múltipla escolha de alta ' +
    'qualidade para uma plataforma de prática. Responda APENAS com JSON válido no schema fornecido, ' +
    'sem markdown e sem texto fora do JSON.'

  const difficultyLine = difficulty ? `\n- Dificuldade desejada: ${difficulty}` : ''

  const recentTopicsLine =
    recentTopics.length > 0
      ? `- Tópicos já vistos pelo usuário (escolha outro): ${recentTopics.join(', ')}`
      : ''

  const user = [
    'Crie uma questão de múltipla escolha sobre programação com base nas preferências a seguir.',
    `- Linguagens: ${preferences.languages.join(', ')}`,
    `- Frameworks/bibliotecas: ${preferences.frameworks.join(', ')}`,
    `- Foco: ${preferences.focus.join(', ')}`,
    `- Idioma do texto da questão: ${preferences.interfaceLanguage}`,
    difficultyLine,
    recentTopicsLine,
    'Regras: escolha UMA das linguagens listadas; forneça exatamente 4 opções e apenas 1 correta; ' +
      'a explanation deve justificar a resposta com um exemplo curto quando ajudar; topic deve ser um ' +
      'tópico específico do dia a dia; language deve ser a linguagem de programação escolhida (não o ' +
      'idioma humano); difficulty deve usar exatamente "easy", "medium" ou "hard".',
  ]
    .filter((line) => line !== '')
    .join('\n')

  return { system, user }
}

function normalizeOutput(output: QuestionOutput): QuestionOutput {
  return {
    ...output,
    statement: output.statement.trim(),
    options: output.options.map((option) => option.trim()),
    explanation: output.explanation.trim(),
    topic: output.topic.trim(),
    language: output.language.trim(),
  }
}

function computeContentHash(output: QuestionOutput): string {
  const payload = `${output.statement}|${output.options.join('|')}|${output.correctIndex}`
  return createHash('sha256').update(payload).digest('hex')
}

export function createQuestionsService(deps: QuestionsServiceDeps) {
  // Single-flight por usuário+dificuldade: requests concorrentes não duplicam chamada à LLM.
  // (Em escala multi-instância, trocar por lock distribuído.)
  const inFlight = new Map<string, Promise<Question>>()

  async function findOrGenerate(userId: string, difficulty?: Difficulty): Promise<Question> {
    const preferences = await deps.findPreferences(userId)
    if (!preferences) {
      throw new UserPreferencesNotFoundError()
    }

    const unseen = await deps.findUnseenQuestion({
      userId,
      languages: preferences.languages,
      difficulty,
    })
    if (unseen) return unseen

    const recentTopics = await deps.findRecentTopics(userId)
    const { system, user } = buildPrompt(preferences, recentTopics, difficulty)
    const raw = await deps.generateQuestion([
      { role: 'system', content: system },
      { role: 'user', content: user },
    ])

    const parsed = questionOutputSchema.safeParse(raw)
    if (!parsed.success) {
      throw new InvalidModelOutputError()
    }

    const normalized = normalizeOutput(parsed.data)
    const question = await deps.insertQuestion({
      contentHash: computeContentHash(normalized),
      statement: normalized.statement,
      options: normalized.options,
      correctIndex: normalized.correctIndex,
      explanation: normalized.explanation,
      difficulty: normalized.difficulty,
      topic: normalized.topic,
      language: normalized.language,
    })

    return question
  }

  async function deliver(userId: string, difficulty?: Difficulty): Promise<Question> {
    const question = await findOrGenerate(userId, difficulty)
    await deps.markQuestionSeen(userId, question.id)
    return question
  }

  return {
    getRandomQuestion: (
      userId: string,
      options?: { difficulty?: Difficulty },
    ): Promise<Question> => {
      const difficulty = options?.difficulty
      const key = `${userId}:${difficulty ?? 'any'}`

      const running = inFlight.get(key)
      if (running) return running

      const promise = deliver(userId, difficulty).finally(() => inFlight.delete(key))
      inFlight.set(key, promise)
      return promise
    },
  }
}
