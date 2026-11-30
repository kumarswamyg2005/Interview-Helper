import { describe, expect, it } from 'vitest'
import { approximateTokens, buildContext } from '../src/core/contextBuilder'
import { getSystemPrompt } from '../src/prompts'

const base = { mode: 'general', style: 'spoken' } as const

describe('buildContext', () => {
  it('caps both budgets, favors recent turns, and keeps the prefix stable', () => {
    const options = {
      ...base, resume: 'res-'.repeat(100), jobDescription: 'jd-'.repeat(100),
      maxResumeChars: 12, maxJobDescriptionChars: 12, maxChars: 460, maxTokens: 110,
      question: 'How would you ship it?', screenshotOcr: 'x = 1',
    }
    const oldest = { speaker: 'system', text: 'OLD'.repeat(100), ts: 1 } as const
    const recent = { speaker: 'mic', text: 'new answer', ts: 2 } as const
    const messages = buildContext({ ...options, transcript: [oldest, recent] })
    expect(messages[0]).toEqual(buildContext({ ...options, transcript: [oldest] })[0])
    expect(messages[0].content).toContain('Resume:\nres-res-res-\n\nJob description:\njd-jd-jd-jd-')
    expect(messages[1].content).toContain('Me: new answer')
    expect(messages[1].content).not.toContain('OLD')
    expect(messages[1].content).toMatch(/Screenshot text:\nx = 1\n\nQuestion:\nHow would you ship it\?$/)
    expect(messages.reduce((sum, { content }) => sum + content.length, 0)).toBeLessThanOrEqual(460)
    expect(messages.reduce((sum, { content }) => sum + approximateTokens(content), 0)).toBeLessThanOrEqual(110)
  })

  it('preserves chronology and the last N turns', () => {
    const transcript = ['oldest', 'middle', 'newest'].map((text, ts) => ({ text, ts, speaker: ts === 2 ? 'mic' : 'system' } as const))
    expect(buildContext({ ...base, transcript, maxTurns: 2 })[1].content)
      .toBe('Recent transcript:\nInterviewer: middle\nMe: newest')
    expect(buildContext({ ...base, transcript, maxTurns: 0 })[1].content).toBe('')
  })

  it('keeps the newest tail without splitting UTF-16 pairs', () => {
    const header = getSystemPrompt(base.mode, base.style).length
    const content = buildContext({
      ...base, maxChars: header + 40,
      transcript: [{ speaker: 'system', ts: 0, text: '🙂'.repeat(60) + 'last' }],
    })[1].content
    expect(content).toMatch(/^Recent transcript:\nInterviewer: (?:🙂)*last$/u)
  })

  it('handles empty input and rejects a budget smaller than the prompt', () => {
    expect(buildContext(base)[1]).toEqual({ role: 'user', content: '' })
    expect(() => buildContext({ ...base, maxTokens: 1 })).toThrow(RangeError)
  })
})

describe('getSystemPrompt', () => {
  it.each([
    ['behavioral', /STAR/], ['technical', /code.*complexity/],
    ['system-design', /requirements.*scaling/], ['general', /directly/],
    ['practice-interviewer', /one realistic interview question/], ['practice-scorer', /1 to 10/],
  ] as const)('keeps the %s instructions and selected style', (mode, pattern) => {
    expect(getSystemPrompt(mode, 'spoken')).toMatch(pattern)
    expect(getSystemPrompt(mode, 'spoken')).toContain('say aloud')
    expect(getSystemPrompt(mode, 'concise-bullets')).toContain('concise bullets')
  })
})
