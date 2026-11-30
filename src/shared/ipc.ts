import { z } from 'zod'
import type { AnswerRecord, SessionDetail, SessionSummary } from '../core/history'
import type { PracticeScore } from '../core/practice'
import type { LlmProviderId } from '../core/llm'
import type { Speaker, TranscriptTurn, Usage } from '../core/types'
import { EVENTS, IPC } from './channels'
import { keyAccounts, settingsPatch, type KeyAccount, type KeyStatus, type Settings } from './settings'

export { EVENTS, IPC } from './channels'
export const appInfoResponse = z.strictObject({
  version: z.string().min(1).max(64),
  platform: z.string().min(1).max(20),
})
const sessionId = z.uuid()
const audioSources = ['system', 'mic'] as const
const questionText = z.string().trim().min(1).max(4000)
export const ipcSchemas = {
  [IPC.appInfo]: z.undefined(),
  [IPC.acceptEthics]: z.undefined(),
  [IPC.hideOverlay]: z.undefined(),
  [IPC.closeOverlay]: z.undefined(),
  [IPC.copyText]: z.string().min(1).max(100_000),
  [IPC.openKeyPage]: z.enum(keyAccounts),
  [IPC.getSettings]: z.undefined(),
  [IPC.updateSettings]: settingsPatch.omit({ ethicalAccepted: true }),
  [IPC.setKey]: z.strictObject({
    account: z.enum(keyAccounts),
    value: z.string().trim().min(1).max(2048).regex(/^[!-~]+$/),
  }),
  [IPC.deleteKey]: z.enum(keyAccounts),
  [IPC.startSession]: z.strictObject({ micOnly: z.boolean() }).optional(),
  [IPC.getSessionState]: z.undefined(),
  [IPC.stopSession]: z.undefined(),
  [IPC.clearSession]: z.undefined(),
  [IPC.listSessions]: z.undefined(),
  [IPC.getSession]: sessionId,
  [IPC.deleteSession]: sessionId,
  [IPC.exportMarkdown]: sessionId,
  [IPC.audioChunk]: z.strictObject({
    source: z.enum(audioSources),
    data: z.instanceof(ArrayBuffer).refine(data => data.byteLength >= 2 && data.byteLength <= 6400 && data.byteLength % 2 === 0),
  }),
  [IPC.audioError]: z.enum(audioSources),
  [IPC.ask]: z.strictObject({ question: questionText.optional() }).optional(),
  [IPC.screenshot]: z.undefined(),
  [IPC.practiceNext]: z.undefined(),
  [IPC.practiceSubmit]: z.strictObject({ question: questionText, answer: z.string().trim().min(1).max(12_000) }),
} as const

export interface SettingsState {
  settings: Settings
  keys: KeyStatus
  demoMode: boolean
  warning?: string
}

export interface SessionState {
  id: string | null
  active: boolean
  demoMode: boolean
  captureAudio: boolean
}

export interface AnswerStatus {
  id: string
  provider: LlmProviderId | null
  model: string | null
  ttftMs: number | null
}

export interface EventPayloads {
  [EVENTS.settings]: SettingsState
  [EVENTS.session]: SessionState
  [EVENTS.transcript]: TranscriptTurn & { final: boolean }
  [EVENTS.answerStart]: AnswerStatus & { question: string }
  [EVENTS.answerToken]: AnswerStatus & { token: string }
  [EVENTS.answerDone]: AnswerStatus & { answer: AnswerRecord }
  [EVENTS.answerError]: AnswerStatus & { message: string; cancelled?: boolean }
  [EVENTS.cost]: Usage & { usd: number }
  [EVENTS.notice]: { message: string; source?: Speaker }
  [EVENTS.clear]: undefined
}

type Unsubscribe = () => void
type Listener<K extends keyof EventPayloads> = (payload: EventPayloads[K]) => void
export type SettingsUpdate = Partial<Omit<Settings, 'ethicalAccepted'>>

export interface CopilotApi {
  getAppInfo(): Promise<z.infer<typeof appInfoResponse>>
  acceptEthics(): Promise<SettingsState>
  hideOverlay(): Promise<void>
  closeOverlay(): Promise<void>
  copyText(text: string): Promise<void>
  openKeyPage(account: KeyAccount): Promise<void>
  getSettings(): Promise<SettingsState>
  updateSettings(patch: SettingsUpdate): Promise<SettingsState>
  setKey(account: KeyAccount, value: string): Promise<SettingsState>
  deleteKey(account: KeyAccount): Promise<SettingsState>
  startSession(options?: { micOnly: boolean }): Promise<SessionState>
  getSessionState(): Promise<SessionState>
  stopSession(): Promise<SessionState>
  clearSession(): Promise<SessionState>
  listSessions(): Promise<SessionSummary[]>
  getSession(id: string): Promise<SessionDetail | null>
  deleteSession(id: string): Promise<boolean>
  exportMarkdown(id: string): Promise<boolean>
  sendAudio(source: Speaker, data: ArrayBuffer): void
  reportAudioError(source: Speaker): void
  ask(question?: string): Promise<boolean>
  screenshot(): Promise<boolean>
  practiceNext(): Promise<string>
  practiceSubmit(question: string, answer: string): Promise<PracticeScore>
  onSettings(listener: Listener<typeof EVENTS.settings>): Unsubscribe
  onSession(listener: Listener<typeof EVENTS.session>): Unsubscribe
  onTranscript(listener: Listener<typeof EVENTS.transcript>): Unsubscribe
  onAnswerStart(listener: Listener<typeof EVENTS.answerStart>): Unsubscribe
  onAnswerToken(listener: Listener<typeof EVENTS.answerToken>): Unsubscribe
  onAnswerDone(listener: Listener<typeof EVENTS.answerDone>): Unsubscribe
  onAnswerError(listener: Listener<typeof EVENTS.answerError>): Unsubscribe
  onCost(listener: Listener<typeof EVENTS.cost>): Unsubscribe
  onNotice(listener: Listener<typeof EVENTS.notice>): Unsubscribe
  onClear(listener: Listener<typeof EVENTS.clear>): Unsubscribe
}
