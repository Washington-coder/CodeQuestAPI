export const ROUTES = {
  ROOT: '/',
  HEALTH: '/health',
  USERS: {
    CREATE: '/users',
    ME: '/users/me',
    PREFERENCES: '/users/me/preferences',
    ANSWERS: '/users/me/answers',
  },
  AUTH: {
    LOGIN: '/auth/login',
    GOOGLE_CALLBACK: '/auth/google/callback',
  },
  QUESTIONS: { RANDOM: '/questions/random', ANSWERS: '/questions/:id/answers' },
} as const
