import { questionProperties, questionRequired } from './questions.docs'

const selectedIndex = {
  type: 'integer',
  minimum: 0,
  maximum: 3,
  description: 'Posição da opção marcada em `options`',
  example: 0,
} as const

const answerProperties = {
  id: { type: 'string', format: 'uuid' },
  selectedIndex,
  isCorrect: { type: 'boolean', example: true },
  answeredAt: { type: 'string', format: 'date-time', example: '2026-10-31T12:00:00.000Z' },
} as const

const answerRecorded = {
  type: 'object',
  properties: { ...answerProperties, questionId: { type: 'string', format: 'uuid' } },
  required: ['id', 'questionId', 'selectedIndex', 'isCorrect', 'answeredAt'],
} as const

export const createAnswerDocs = {
  tags: ['Answers'],
  summary: 'Registra a resposta do usuário a uma questão',
  description:
    'Só a primeira tentativa conta: responder de novo não altera nada e devolve a resposta já registrada. ' +
    'Quem decide se está correta é a API. Requer JWT.',
  security: [{ bearerAuth: [] }],
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid', description: 'Id da questão' } },
  },
  body: {
    type: 'object',
    required: ['selectedIndex'],
    properties: { selectedIndex },
  },
  response: {
    200: { description: 'A questão já tinha sido respondida', ...answerRecorded },
    201: { description: 'Resposta registrada', ...answerRecorded },
    400: { $ref: 'ValidationError#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const

export const listAnswersDocs = {
  tags: ['Answers'],
  summary: 'Lista as respostas do usuário, da mais recente para a mais antiga',
  description: 'Cada item traz a questão completa. Requer JWT.',
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      description: 'Histórico de respostas',
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ...answerProperties,
          question: {
            type: 'object',
            properties: questionProperties,
            required: questionRequired,
          },
        },
        required: ['id', 'selectedIndex', 'isCorrect', 'answeredAt', 'question'],
      },
    },
    401: { $ref: 'ErrorResponse#' },
  },
} as const
