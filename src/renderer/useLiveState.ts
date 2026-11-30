import { useEffect, useState } from 'react'
import type { TranscriptTurn, Usage, Speaker } from '../core/types'
import type { AnswerStatus, CopilotApi, SessionState } from '../shared/ipc'

export interface LiveAnswer extends AnswerStatus {
  question: string
  text: string
  phase: 'streaming' | 'done' | 'error' | 'cancelled'
  message?: string
}

const initialSession: SessionState = { active: false, captureAudio: false, demoMode: false, id: null }
const initialCost = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, usd: 0 }

export function useLiveState(api: CopilotApi, notice: (message: string) => void) {
  const [session, setSession] = useState(initialSession)
  const [cost, setCost] = useState<Usage & { usd: number }>(initialCost)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])
  const [partials, setPartials] = useState<Partial<Record<Speaker, TranscriptTurn>>>({})
  const [answer, setAnswer] = useState<LiveAnswer>()

  useEffect(() => {
    const handlers = [
      api.onSession(state => { setSession(state); if (!state.active) setPartials({}) }),
      api.onCost(setCost),
      api.onClear(() => { setTurns([]); setPartials({}); setAnswer(undefined) }),
      api.onTranscript(({ final, ...turn }) => {
        if (final) {
          setTurns(previous => [...previous.slice(-249), turn])
          setPartials(previous => ({ ...previous, [turn.speaker]: undefined }))
        } else setPartials(previous => ({ ...previous, [turn.speaker]: turn }))
      }),
      api.onAnswerStart(payload => setAnswer({ ...payload, text: '', phase: 'streaming' })),
      api.onAnswerToken(({ token, ...status }) => setAnswer(previous =>
        previous?.id === status.id ? { ...previous, ...status, text: previous.text + token } : previous)),
      api.onAnswerDone(({ answer: saved, ...status }) => setAnswer(previous =>
        previous?.id === status.id ? { ...previous, ...status, text: saved.answer, phase: 'done' } : previous)),
      api.onAnswerError(({ message, cancelled, ...status }) => setAnswer(previous =>
        previous?.id === status.id ? { ...previous, ...status, message, phase: cancelled ? 'cancelled' : 'error' } : previous)),
      api.onNotice(({ message }) => notice(message)),
    ]
    let alive = true
    void api.getSessionState().then(state => { if (alive) setSession(state) }).catch(() => {})
    return () => { alive = false; handlers.forEach(unsubscribe => unsubscribe()) }
  }, [api, notice])

  return { session, cost, turns, partials, answer }
}
