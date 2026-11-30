import { describe, expect, it } from 'vitest'
import { parsePracticeScore } from '../src/core/practice'

describe('parsePracticeScore', () => {
  const valid = { score: 7, strengths: ['Clear example'], improvements: [], betterAnswer: '  Describe the impact.  ' }

  it('supports plain and fenced JSON and normalizes feedback', () => {
    const json = JSON.stringify(valid)
    const expected = { ...valid, betterAnswer: 'Describe the impact.' }
    expect(parsePracticeScore(json)).toEqual(expected)
    expect(parsePracticeScore('Feedback follows\n```json\n' + json + '\n```')).toEqual(expected)
  })

  it.each(['', '{}', '{"score":', 'x'.repeat(24_001), ...[
    { ...valid, score: 0 }, { ...valid, score: 11 }, { ...valid, score: '7' },
    { ...valid, improvements: [12] }, { ...valid, betterAnswer: '' }, { ...valid, extra: 'foo' },
  ].map(value => JSON.stringify(value))])('rejects invalid output', text => {
    expect(() => parsePracticeScore(text)).toThrow(/Practice feedback/)
  })
})
