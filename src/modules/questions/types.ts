export type OpenRouterMessage = {
  role: 'system' | 'user'
  content: string
}

export type OpenRouterChatCompletion = {
  id: string
  choices: Array<{
    message: { role: string; content: string }
    finish_reason: string
  }>
}
