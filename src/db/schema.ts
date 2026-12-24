import {
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  passwordHash: text('password_hash'),
  googleId: text('google_id').unique(),
})

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  languages: text('languages').array().notNull().default([]),
  frameworks: text('frameworks').array().notNull().default([]),
  focus: text('focus').array().notNull().default([]),
  interfaceLanguage: text('interface_language').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const questions = pgTable('questions', {
  id: uuid('id').defaultRandom().primaryKey(),
  contentHash: text('content_hash').notNull().unique(),
  statement: text('statement').notNull(),
  options: text('options').array().notNull(),
  correctIndex: integer('correct_index').notNull(),
  explanation: text('explanation').notNull(),
  difficulty: text('difficulty').notNull(),
  topic: text('topic').notNull(),
  language: text('language').notNull(),
})

// Questões já entregues a cada usuário: evita repetir as do cache
export const userSeenQuestions = pgTable(
  'user_seen_questions',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    seenAt: timestamp('seen_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.questionId] })],
)

// Primeira resposta do usuário a cada questão; novas tentativas não são gravadas
export const answers = pgTable(
  'answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    selectedIndex: integer('selected_index').notNull(),
    isCorrect: boolean('is_correct').notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique('answers_user_id_question_id_unique').on(table.userId, table.questionId)],
)

export type User = typeof users.$inferSelect // linha retornada num SELECT
export type NewUser = typeof users.$inferInsert // objeto aceito num INSERT
export type UserPreferences = typeof userPreferences.$inferSelect
export type NewUserPreferences = typeof userPreferences.$inferInsert
export type Question = typeof questions.$inferSelect
export type NewQuestion = typeof questions.$inferInsert
export type Answer = typeof answers.$inferSelect
export type NewAnswer = typeof answers.$inferInsert
