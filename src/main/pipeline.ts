import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { buildContext } from '../core/contextBuilder'
import { costFor, createSessionCost } from '../core/cost'
import type { AnswerRecord } from '../core/history'
import { streamWithFallback } from '../core/llm'
import { createQuestionDetector } from '../core/questionDetector'
import { createAssemblyAiStt, createDeepgramStt, createMockStt, type SttProvider } from '../core/stt'
import type { ChatMessage, Speaker, TranscriptTurn } from '../core/types'
import type { InterviewMode } from '../prompts'
import { EVENTS } from '../shared/channels'
import type { AnswerStatus, EventPayloads, SessionState } from '../shared/ipc'
import type { createHistory } from './database'
import { configureLlm, readSettingsState } from './providers'
import type { createSecretsStore } from './secrets'
import type { createSettingsStore } from './settings'

export type Emit = <K extends keyof EventPayloads>(channel: K, payload: EventPayloads[K]) => void
interface Attachment { ocr?: string; imageUrl?: string; mode?: InterviewMode }
interface ActiveSession {
  id: string
  demo: boolean
  captureAudio: boolean
  stt: Partial<Record<Speaker, SttProvider>>
  turns: TranscriptTurn[]
  detector: ReturnType<typeof createQuestionDetector>
  costs: ReturnType<typeof createSessionCost>
  turnCount: number
}

export function createPipeline(
  history: ReturnType<typeof createHistory>,
  store: ReturnType<typeof createSettingsStore>,
  secrets: ReturnType<typeof createSecretsStore>,
  emit: Emit,
  dev: boolean,
) {
  let active: ActiveSession | undefined
  let lastId: string | null = null
  let starting: Promise<SessionState> | undefined
  let generation = 0
  let pending: { abort: AbortController; status: AnswerStatus; prompt: string } | undefined

  function state(): SessionState {
    return { id: active?.id ?? lastId, active: Boolean(active), demoMode: Boolean(active?.demo), captureAudio: Boolean(active?.captureAudio) }
  }

  function stop(): SessionState {
    generation++
    starting = undefined
    cancelAnswer()
    const current = active
    active = undefined
    if (current) {
      for (const provider of Object.values(current.stt)) provider.stop()
      history.end(current.id)
    }
    const next = state()
    emit(EVENTS.session, next)
    return next
  }

  function cancelAnswer(): void {
    const previous = pending
    if (!previous) return
    pending = undefined
    previous.abort.abort()
    emit(EVENTS.answerError, { ...previous.status, message: 'Answer cancelled.', cancelled: true })
  }

  function acceptTurn(current: ActiveSession, speaker: Speaker, text: string, final: boolean): void {
    if (active !== current) return
    const turn = { speaker, text: text.trim().slice(0, 12_000), ts: Date.now() }
    if (!turn.text) return
    if (final) {
      try {
        history.saveTurn(current.id, turn)
      } catch {
        emit(EVENTS.notice, { message: 'Could not save a transcript turn.' })
        return
      }
      current.turns.push(turn)
      if (current.turns.length > 50) current.turns.shift()
      current.turnCount++
      if (current.demo && dev) console.info(`Demo: transcript final count=${current.turnCount}`)
    }
    emit(EVENTS.transcript, { ...turn, final })
    if (final && store.get().autoAnswer) {
      const question = current.detector.detect(turn)
      if (question.isQuestion && pending?.prompt !== question.question) void ask(question.question)
    }
  }

  async function start(micOnly = false): Promise<SessionState> {
    if (active) return state()
    if (starting) return starting
    const currentGeneration = generation
    starting = (async () => {
      const settings = store.get()
      const { demoMode } = await readSettingsState(settings, secrets)
      const sttKey = !demoMode && settings.sttProvider !== 'mock' ? await secrets.get(settings.sttProvider) : undefined
      if (generation !== currentGeneration) return state()
      const demo = demoMode || (settings.sttProvider !== 'mock' && !sttKey)
      const captureAudio = !demo && settings.sttProvider !== 'mock'
      const current: ActiveSession = {
        id: history.start(settings.mode, demo), demo, captureAudio, stt: {},
        turns: [], detector: createQuestionDetector(), costs: createSessionCost(), turnCount: 0,
      }
      active = current
      lastId = current.id
      emit(EVENTS.clear, undefined)
      emit(EVENTS.cost, current.costs.total)
      emit(EVENTS.session, state())
      if (demo && dev) console.info('Demo: session started (no audio capture or provider traffic)')
      const sources: Speaker[] = captureAudio ? (micOnly ? ['mic'] : ['system', 'mic']) : ['system']
      for (const source of sources) {
        const provider = captureAudio && sttKey
          ? (settings.sttProvider === 'assemblyai' ? createAssemblyAiStt(sttKey) : createDeepgramStt(sttKey))
          : createMockStt()
        current.stt[source] = provider
        provider.start({
          sampleRate: 16000,
          onPartial: text => acceptTurn(current, source, text, false),
          onFinal: text => acceptTurn(current, source, text, true),
          onError: () => {
            if (active === current) emit(EVENTS.notice, { source, message: `The ${source} transcription connection failed. Check settings and restart the session.` })
          },
        })
      }
      return state()
    })()
    try {
      return await starting
    } finally {
      if (generation === currentGeneration) starting = undefined
    }
  }

  async function ask(question?: string, attachment: Attachment = {}): Promise<boolean> {
    if (!active) {
      try {
        await start()
      } catch {
        emit(EVENTS.notice, { message: 'Could not start a session.' })
        return false
      }
    }
    const current = active
    if (!current) return false
    const settings = store.get()
    const mode = attachment.mode ?? settings.mode
    const prompt = question?.trim().slice(0, 4000) || [...current.turns].reverse()
      .find(turn => turn.speaker === 'system')?.text.slice(0, 4000) || 'Give me a brief interview preparation tip.'
    cancelAnswer()
    const abort = new AbortController()
    const status: AnswerStatus = { id: randomUUID(), provider: null, model: null, ttftMs: null }
    const request = pending = { abort, status, prompt }
    const began = performance.now()
    let tokens = 0
    emit(EVENTS.answerStart, { ...status, question: prompt })

    try {
      const messages: ChatMessage[] = buildContext({
        mode, style: settings.style, resume: settings.resumeText, jobDescription: settings.jdText,
        transcript: current.turns, question: prompt, screenshotOcr: attachment.ocr, maxTurns: settings.lastNTurns,
      })
      if (attachment.imageUrl && !current.demo) {
        const questionMessage = messages[messages.length - 1]
        questionMessage.content = [
          { type: 'text', text: String(questionMessage.content) },
          { type: 'image_url', image_url: { url: attachment.imageUrl } },
        ]
      }
      const vision = Boolean(attachment.imageUrl)
      const providers = await configureLlm(settings, secrets, current.demo, vision)
      if (vision && !current.demo && !providers[0]?.apiKey) throw new Error('Gemini needs an API key for screenshot analysis.')
      const result = await streamWithFallback(providers, {
        messages, deep: settings.deepMode && !vision,
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(60_000)]),
        onProvider: (provider, model) => {
          status.provider = provider
          status.model = model
        },
        onToken: token => {
          if (pending !== request) return
          status.ttftMs ??= Math.round(performance.now() - began)
          tokens++
          if (current.demo && dev && tokens === 1) console.info(`Demo: answer token count=${tokens} ttftMs=${status.ttftMs}`)
          emit(EVENTS.answerToken, { ...status, token })
        },
      })
      if (pending !== request || active !== current) return false
      const costModel = result.provider === 'openrouter' ? 'openrouter' : result.model
      const answer: AnswerRecord = {
        question: prompt, answer: result.text, mode, provider: result.provider, model: result.model,
        inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens,
        costUsd: costFor(result.usage, costModel), ts: Date.now(),
      }
      history.saveAnswer(current.id, answer)
      current.detector.markAnswered(prompt, answer.ts)
      current.costs.add(result.usage, costModel)
      emit(EVENTS.answerDone, { ...status, answer })
      emit(EVENTS.cost, current.costs.total)
      if (current.demo && dev) console.info(`Demo: answer completed tokenCount=${tokens}`)
      return true
    } catch (error) {
      if (pending === request) {
        const message = error instanceof Error && error.message === 'Gemini needs an API key for screenshot analysis.'
          ? error.message
          : 'Could not complete the answer. Check the provider, model, and connection.'
        emit(EVENTS.answerError, { ...status, message })
      }
      return false
    } finally {
      if (pending === request) pending = undefined
    }
  }

  return {
    start, stop, ask, state,
    clear(): SessionState {
      cancelAnswer()
      if (active) {
        active.turns = []
        active.detector.clear()
      }
      emit(EVENTS.clear, undefined)
      return state()
    },
    sendAudio(source: Speaker, data: ArrayBuffer): void {
      if (active?.captureAudio) active.stt[source]?.sendAudio(Buffer.from(data))
    },
    audioError(source: Speaker): void {
      if (!active?.captureAudio) return
      active.stt[source]?.stop()
      emit(EVENTS.notice, { source, message: `Could not capture ${source} audio. Check device and OS permissions.` })
    },
  }
}
