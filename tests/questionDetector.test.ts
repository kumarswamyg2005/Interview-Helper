import { describe, expect, it } from 'vitest'
import { createQuestionDetector, detectQuestion } from '../src/core/questionDetector'
import type { Speaker } from '../src/core/types'

const turn = (text: string, speaker: Speaker = 'system', ts = 0) => ({ text, speaker, ts })

describe('question detector', () => {
  it.each([
    'How would you ship this?', 'Walk me through your design',
    'Okay, explain that trade-off', 'Write a function that reverses the list',
    'You tested that design?',
  ])('detects %s', text => {
    expect(detectQuestion(turn(text))).toMatchObject({ isQuestion: true, confidence: expect.any(Number) })
  })

  it.each(['', 'Um, right, okay', 'Got it', 'How?', 'We tested the design', 'Thanks very much for sharing'])('ignores "%s"', text => {
    expect(detectQuestion(turn(text))).toEqual({ isQuestion: false, confidence: 0, question: '' })
  })

  it('ignores mic by default and lets callers opt in', () => {
    const mic = turn('How would you design that?', 'mic')
    expect(detectQuestion(mic).isQuestion).toBe(false)
    expect(detectQuestion(mic, { systemOnly: false }).isQuestion).toBe(true)
  })

  it('dedupes only answered questions within the configured window', () => {
    const detector = createQuestionDetector({ dedupeSeconds: 2 })
    expect(detector.detect(turn('How would you test it?')).isQuestion).toBe(true)
    expect(detector.detect(turn('How would you test it?')).isQuestion).toBe(true)
    detector.markAnswered('How would you test it?', 100)
    expect(detector.detect(turn('Okay, HOW would you test it', 'system', 500)).isQuestion).toBe(false)
    expect(detector.detect(turn('How would you ship it?', 'system', 500)).isQuestion).toBe(true)
    expect(detector.detect(turn('How would you test it?', 'system', 2101)).isQuestion).toBe(true)
    detector.markAnswered('How would you test it?', 2200)
    detector.clear()
    expect(detector.detect(turn('How would you test it?', 'system', 2300)).isQuestion).toBe(true)
  })
})
