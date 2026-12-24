export const questionProperties = {
  id: { type: 'string', format: 'uuid', example: '6f1a2b3c-4d5e-4f6a-8b7c-9d0e1f2a3b4c' },
  statement: { type: 'string', example: 'O que é uma closure em JavaScript?' },
  options: {
    type: 'array',
    minItems: 4,
    maxItems: 4,
    items: { type: 'string' },
    example: [
      'Uma função que lembra do escopo onde foi criada',
      'Um objeto imutável',
      'Um tipo de loop',
      'Uma variável global',
    ],
  },
  correctIndex: { type: 'integer', minimum: 0, maximum: 3, example: 0 },
  explanation: {
    type: 'string',
    example:
      'Uma closure é criada quando uma função é declarada dentro de outra e mantém acesso ao escopo externo.',
  },
  difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'], example: 'medium' },
  topic: { type: 'string', example: 'Closures' },
  language: { type: 'string', example: 'JavaScript' },
} as const

export const questionRequired = [
  'id',
  'statement',
  'options',
  'correctIndex',
  'explanation',
  'difficulty',
  'topic',
  'language',
] as const

export const randomQuestionDocs = {
  tags: ['Questions'],
  summary: 'Gera uma questão de programação com base nas preferências do usuário',
  description:
    'Busca uma questão já gerada para o stack que o usuário ainda não viu ou chama a OpenRouter ' +
    'para criar uma nova. Requer JWT e preferências de onboarding salvas.',
  security: [{ bearerAuth: [] }],
  querystring: {
    type: 'object',
    properties: {
      difficulty: {
        type: 'string',
        enum: ['easy', 'medium', 'hard'],
        description: 'Dificuldade desejada (opcional)',
      },
    },
  },
  response: {
    200: {
      description: 'Questão gerada (pode ter vindo do cache)',
      type: 'object',
      properties: questionProperties,
      required: questionRequired,
    },
    400: { $ref: 'ValidationError#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
    429: { $ref: 'ErrorResponse#' },
    502: { $ref: 'ErrorResponse#' },
    503: { $ref: 'ErrorResponse#' },
    504: { $ref: 'ErrorResponse#' },
  },
} as const
