import { describe, expect, it } from 'vitest'
import { formatSessionMarkdown, type SessionDetail } from '../src/core/history'

const empty: SessionDetail = {
  id: '1', startedAt: 0, endedAt: null, title: 'Interview #1', mode: 'general', transcripts: [], answers: [],
}

describe('formatSessionMarkdown', () => {
  it('labels both speakers and preserves answer code fences and cost', () => {
    const markdown = formatSessionMarkdown({
      ...empty, endedAt: 500,
      transcripts: [{ speaker: 'system', text: 'Why?', ts: 4 }, { speaker: 'mic', text: 'Because.', ts: 5 }],
      answers: [{
        question: 'Why?', answer: '```js\n1 + 1\n```', mode: 'technical', model: 'test',
        provider: 'deepseek', inputTokens: 20, outputTokens: 10, costUsd: 0.0001, ts: 9,
      }],
    })
    expect(markdown).toContain('# Interview \\#1')
    expect(markdown).toContain('1970-01-01T00:00:00.500Z')
    expect(markdown).toContain('**Interviewer:** Why?')
    expect(markdown).toContain('**Me:** Because.')
    expect(markdown).toContain('### Why?\n\n```js\n1 + 1\n```')
    expect(markdown).toContain('20 in / 10 out · $0.000100')
  })

  it('formats a valid empty, open session', () => {
    expect(formatSessionMarkdown(empty)).toContain('Ended: In progress')
    expect(formatSessionMarkdown(empty)).toContain('_No transcript._')
    expect(formatSessionMarkdown(empty)).toContain('_No answers._')
  })
})
