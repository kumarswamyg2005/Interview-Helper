import { buildContext } from '../core/contextBuilder'
import { streamWithFallback } from '../core/llm'
import { parsePracticeScore, type PracticeScore } from '../core/practice'
import { configureLlm, readSettingsState } from './providers'
import type { createSecretsStore } from './secrets'
import type { createSettingsStore } from './settings'

const demoQuestions = {
  behavioral: 'Tell me about a time you received difficult feedback. What did you do next?',
  technical: 'How would you find the first non-repeating character in a string?',
  'system-design': 'How would you design a service that sends scheduled reminders at scale?',
  general: 'Walk me through a project you are proud of and explain your contribution.',
}

export function createPractice(store: ReturnType<typeof createSettingsStore>, secrets: ReturnType<typeof createSecretsStore>) {
  async function generate(kind: 'practice-interviewer' | 'practice-scorer', question?: string, answer?: string): Promise<string | PracticeScore> {
    const settings = store.get()
    const { demoMode } = await readSettingsState(settings, secrets)
    if (demoMode) {
      if (kind === 'practice-interviewer') return demoQuestions[settings.mode]
      return {
        score: (answer?.split(/\s+/).length ?? 0) < 20 ? 4 : 6,
        strengths: ['You provided a response to the prompt.'],
        improvements: ['Add a specific example or implementation detail and explain why it worked.'],
        betterAnswer: 'State your main point, describe one concrete action and explain how you would measure the result.',
      }
    }
    const messages = buildContext({
      mode: kind, style: 'spoken', resume: settings.resumeText, jobDescription: settings.jdText,
      question: question || `Ask one interview question in the ${settings.mode} category.`,
      transcript: answer ? [{ speaker: 'mic', text: answer, ts: 0 }] : [],
      maxChars: 24_000, maxTokens: 6000,
    })
    const result = await streamWithFallback(await configureLlm(settings, secrets, false, false), {
      messages, signal: AbortSignal.timeout(45_000),
    })
    return kind === 'practice-scorer' ? parsePracticeScore(result.text) : result.text.trim().slice(0, 4000)
  }

  return {
    next: async () => await generate('practice-interviewer') as string,
    submit: async (question: string, answer: string) => await generate('practice-scorer', question, answer) as PracticeScore,
  }
}
