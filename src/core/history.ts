import type { InterviewMode } from '../prompts'
import type { TranscriptTurn } from './types'

export interface SessionSummary {
  id: string
  startedAt: number
  endedAt: number | null
  mode: InterviewMode
  title: string
}

export interface AnswerRecord {
  question: string
  answer: string
  mode: InterviewMode
  model: string
  provider: string
  inputTokens: number
  outputTokens: number
  costUsd: number
  ts: number
}

export interface SessionDetail extends SessionSummary {
  transcripts: TranscriptTurn[]
  answers: AnswerRecord[]
}

function inline(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}\[\]<>#|]/g, '\\$&')
}

const time = (ms: number) => new Date(ms).toISOString()

export function formatSessionMarkdown(session: SessionDetail): string {
  return [
    `# ${inline(session.title)}`,
    `- Mode: ${session.mode}\n- Started: ${time(session.startedAt)}\n- Ended: ${session.endedAt === null ? 'In progress' : time(session.endedAt)}`,
    '## Transcript',
    session.transcripts.map(({ speaker, text, ts }) =>
      `- ${time(ts)} — **${speaker === 'system' ? 'Interviewer' : 'Me'}:** ${inline(text)}`).join('\n') || '_No transcript._',
    '## Answers',
    session.answers.map(answer =>
      `### ${inline(answer.question)}\n\n${answer.answer}\n\n` +
      `_${inline(answer.provider)} / ${inline(answer.model)} · ${answer.inputTokens} in / ${answer.outputTokens} out · $${answer.costUsd.toFixed(6)}_`,
    ).join('\n\n') || '_No answers._',
  ].join('\n\n') + '\n'
}
