import { approximateTokens } from './contextBuilder'
import type { ChatMessage, Usage } from './types'

export interface ModelPrice {
  input: number
  cachedInput: number
  output: number
}

export type PriceTable = Readonly<Record<string, ModelPrice>>

export const defaultPrices: PriceTable = {
  'deepseek-flash': { input: 0.14, cachedInput: 0.014, output: 0.28 },
  'deepseek-v4-pro': { input: 1.74, cachedInput: 0.145, output: 3.48 },
  'gemini-2.5-flash': { input: 0.3, cachedInput: 0.03, output: 2.5 },
  openrouter: { input: 0.5, cachedInput: 0.5, output: 1.5 },
  mock: { input: 0, cachedInput: 0, output: 0 },
}

function tokenCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

export function normalizeUsage(usage: Usage): Usage {
  const inputTokens = tokenCount(usage.inputTokens)
  return {
    inputTokens,
    cachedInputTokens: Math.min(inputTokens, tokenCount(usage.cachedInputTokens)),
    outputTokens: tokenCount(usage.outputTokens),
    ...(usage.estimated ? { estimated: true } : {}),
  }
}

export function costFor(usage: Usage, model: string, prices: PriceTable = defaultPrices): number {
  const price = Object.hasOwn(prices, model) ? prices[model] : undefined
  if (!price) return 0
  const { inputTokens, cachedInputTokens, outputTokens } = normalizeUsage(usage)
  return ((inputTokens - cachedInputTokens) * price.input +
    cachedInputTokens * price.cachedInput + outputTokens * price.output) / 1_000_000
}

export function estimateUsage(messages: readonly ChatMessage[], answer: string): Usage {
  const inputTokens = messages.reduce((sum, { content }) => sum + (
    typeof content === 'string'
      ? approximateTokens(content)
      : content.reduce((n, part) => n + (part.type === 'text' ? approximateTokens(part.text) : 0), 0)
  ), 0)
  return { inputTokens, cachedInputTokens: 0, outputTokens: approximateTokens(answer), estimated: true }
}

export function createSessionCost(prices: PriceTable = defaultPrices) {
  let totals: Usage & { usd: number } = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, usd: 0 }
  return {
    add(usage: Usage, model: string): void {
      const next = normalizeUsage(usage)
      totals = {
        inputTokens: totals.inputTokens + next.inputTokens,
        cachedInputTokens: totals.cachedInputTokens + next.cachedInputTokens,
        outputTokens: totals.outputTokens + next.outputTokens,
        usd: totals.usd + costFor(next, model, prices),
        ...(totals.estimated || next.estimated ? { estimated: true } : {}),
      }
    },
    get total() {
      return { ...totals }
    },
    clear(): void {
      totals = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, usd: 0 }
    },
  }
}
