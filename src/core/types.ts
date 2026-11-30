export type Speaker = 'system' | 'mic'

export interface TranscriptTurn {
  speaker: Speaker
  text: string
  ts: number
}

export type ChatContent = string | Array<
  { type: 'text'; text: string } |
  { type: 'image_url'; image_url: { url: string } }
>

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: ChatContent
}

export interface Usage {
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  estimated?: boolean
}
