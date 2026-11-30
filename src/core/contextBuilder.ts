import { getSystemPrompt, type AnswerStyle, type PromptMode } from '../prompts'
import type { TranscriptTurn } from './types'

export interface ContextOptions {
  mode: PromptMode
  style: AnswerStyle
  resume?: string
  jobDescription?: string
  transcript?: readonly TranscriptTurn[]
  question?: string
  screenshotOcr?: string
  maxTurns?: number
  maxChars?: number
  maxTokens?: number
  maxResumeChars?: number
  maxJobDescriptionChars?: number
}

export function approximateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

function boundedText(text: string, budget: number, fromEnd = false): string {
  if (budget <= 0) return ''
  return text.length > budget
    ? (fromEnd ? text.slice(-budget).replace(/^[\uDC00-\uDFFF]/, '') : text.slice(0, budget).replace(/[\uD800-\uDBFF]$/, ''))
    : text
}

function section(label: string, text: string | undefined, budget: number): string {
  const value = boundedText(text?.trim() ?? '', budget - label.length - 1)
  return value ? `${label}\n${value}` : ''
}

export function buildContext(options: ContextOptions): Array<{ role: 'system' | 'user'; content: string }> {
  const header = getSystemPrompt(options.mode, options.style)
  const charLimit = Math.floor(options.maxChars ?? 12000)
  const tokenLimit = Math.floor(options.maxTokens ?? 3000)
  if (!Number.isFinite(charLimit) || !Number.isFinite(tokenLimit) ||
      charLimit < header.length || tokenLimit < approximateTokens(header)) {
    throw new RangeError('Context budget must fit the system prompt')
  }

  const available = Math.min(charLimit, tokenLimit * 4) - header.length
  const documentBudget = Math.floor(available / 4)
  const system = [
    header,
    section('Resume:', options.resume, Math.min(documentBudget - 2, (options.maxResumeChars ?? 3000) + 8)),
    section('Job description:', options.jobDescription, Math.min(documentBudget - 2, (options.maxJobDescriptionChars ?? 3000) + 17)),
  ].filter(Boolean).join('\n\n')
  let remaining = Math.min(charLimit - system.length, (tokenLimit - approximateTokens(system)) * 4)

  const userParts: string[] = []
  function addPart(part: string): void {
    if (!part) return
    remaining -= part.length + (userParts.length ? 2 : 0)
    userParts.unshift(part)
  }
  const budgetForPart = () => remaining - (userParts.length ? 2 : 0)

  addPart(section('Question:', options.question, budgetForPart()))
  addPart(section('Screenshot text:', options.screenshotOcr, budgetForPart()))

  const transcript = options.transcript ?? []
  const maxTurns = Math.max(0, Math.floor(options.maxTurns ?? 12))
  const turns: string[] = []
  let transcriptBudget = budgetForPart() - 'Recent transcript:\n'.length
  for (let i = transcript.length - 1; i >= Math.max(0, transcript.length - maxTurns); i--) {
    const turn = transcript[i]
    if (!turn.text.trim()) continue
    const label = turn.speaker === 'system' ? 'Interviewer: ' : 'Me: '
    const gap = turns.length ? 1 : 0
    const textBudget = transcriptBudget - label.length - gap
    if (textBudget <= 0) break
    // Keep a tail from an oversized newest turn, but do not add fragments of older turns.
    if (turns.length && turn.text.trim().length > textBudget) break
    const text = boundedText(turn.text.trim(), textBudget, true)
    if (!text) break
    const line = label + text
    turns.unshift(line)
    transcriptBudget -= line.length + gap
  }
  if (turns.length) addPart(`Recent transcript:\n${turns.join('\n')}`)
  return [{ role: 'system', content: system }, { role: 'user', content: userParts.join('\n\n') }]
}
