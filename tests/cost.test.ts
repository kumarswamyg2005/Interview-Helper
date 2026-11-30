import { describe, expect, it } from 'vitest'
import { costFor, createSessionCost, estimateUsage } from '../src/core/cost'

const prices = { test: { input: 2, cachedInput: 1, output: 3 } }
const usage = { inputTokens: 1000, cachedInputTokens: 250, outputTokens: 500 }

describe('cost', () => {
  it('charges cached and uncached tokens separately', () => {
    expect(costFor(usage, 'test', prices)).toBeCloseTo(0.00325)
    expect(costFor(usage, 'unknown', prices)).toBe(0)
    expect(costFor({ ...usage, cachedInputTokens: 3000, outputTokens: -1 }, 'test', prices)).toBe(0.001)
  })

  it('estimates from text and not image bytes', () => {
    expect(estimateUsage([{ role: 'user', content: [
      { type: 'text', text: 'Hello' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,long' } },
    ] }], 'Okay')).toEqual({ inputTokens: 2, cachedInputTokens: 0, outputTokens: 1, estimated: true })
    expect(estimateUsage([], '')).toMatchObject({ inputTokens: 0, outputTokens: 0 })
  })

  it('accumulates and resets session usage', () => {
    const session = createSessionCost(prices)
    expect(session.total.usd).toBe(0)
    session.add(usage, 'test')
    session.add({ ...usage, estimated: true }, 'test')
    expect(session.total).toMatchObject({ inputTokens: 2000, cachedInputTokens: 500, outputTokens: 1000, estimated: true })
    expect(session.total.usd).toBeCloseTo(0.0065)
    session.clear()
    expect(session.total).toEqual({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, usd: 0 })
  })
})
