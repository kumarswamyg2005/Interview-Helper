import type { TranscriptTurn } from './types'

export interface QuestionResult {
  isQuestion: boolean
  confidence: number
  question: string
}

export interface QuestionDetectorOptions {
  minWords?: number
  dedupeSeconds?: number
  systemOnly?: boolean
}

const noQuestion: QuestionResult = { isQuestion: false, confidence: 0, question: '' }
const fillerPrefix = /^(?:(?:okay|ok|right|so|well|um+|uh+|all right)[,.:!?]*\s+)+/i
const filler = /^(?:(?:okay|ok|right|so|well|um+|uh+|all right|yes|yeah|no|sure|thanks|thank you|got it|sounds good|you know)[\s,.!?]*)+$/i
const opener = /^(?:what|why|how|when|where|which|who|whom|whose|can you|could you|would you|will you|do you|did you|have you|are you|is there|tell me about|walk me through|describe|explain|design|implement|write|give me an example)\b/i

const normalize = (text: string) =>
  text.trim().replace(fillerPrefix, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function createQuestionDetector(options: QuestionDetectorOptions = {}) {
  const { minWords = 3, dedupeSeconds = 30, systemOnly = true } = options
  const dedupeMs = dedupeSeconds * 1000
  const answered = new Map<string, number>()

  return {
    detect(turn: TranscriptTurn): QuestionResult {
      if (systemOnly && turn.speaker !== 'system') return { ...noQuestion }
      const question = turn.text.trim().replace(/\s+/g, ' ').replace(fillerPrefix, '')
      const normalized = normalize(question)
      if (!normalized || normalized.split(' ').length < minWords || filler.test(question)) return { ...noQuestion }

      for (const [key, time] of answered) {
        if (turn.ts - time > dedupeMs) answered.delete(key)
      }
      const lastAnswered = answered.get(normalized)
      if (dedupeMs > 0 && lastAnswered !== undefined && turn.ts >= lastAnswered &&
          turn.ts - lastAnswered <= dedupeMs) return { ...noQuestion }

      const punctuation = /\?["'’”)\]]*$/.test(question)
      const startsWithOpener = opener.test(question)
      if (!punctuation && !startsWithOpener) return { ...noQuestion }
      return { isQuestion: true, confidence: punctuation ? (startsWithOpener ? 0.99 : 0.9) : 0.8, question }
    },

    markAnswered(question: string, ts: number): void {
      const key = normalize(question)
      if (key) answered.set(key, ts)
    },

    clear(): void {
      answered.clear()
    },
  }
}

export function detectQuestion(turn: TranscriptTurn, options?: QuestionDetectorOptions): QuestionResult {
  return createQuestionDetector(options).detect(turn)
}
