import { type ZodError } from 'zod'

/** Resume os erros do Zod em um texto único, ex.: "password: Password must contain at least 1 number". */
export function formatZodError(error: ZodError): string {
  return error.issues
    .map(({ path, message }) => (path.length > 0 ? `${path.join('.')}: ${message}` : message))
    .join('; ')
}
