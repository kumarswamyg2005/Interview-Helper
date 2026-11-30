import { z } from 'zod'
import { answerStyles, interviewModes } from '../prompts'

export const keyAccounts = ['deepseek', 'openrouter', 'gemini', 'assemblyai', 'deepgram'] as const
export type KeyAccount = (typeof keyAccounts)[number]
export type KeyStatus = Record<KeyAccount, boolean>

export const hotkeyActions = ['toggle', 'ask', 'screenshot', 'clear', 'deep'] as const
export type HotkeyAction = (typeof hotkeyActions)[number]
const accelerator = z.string().max(100).regex(/^(?:(?:CommandOrControl|Command|Control|Alt|Option|Shift|Super)\+)+(?:[A-Z0-9]|Space|Enter|F(?:[1-9]|1[0-9]|2[0-4]))$/)

export const settingsSchema = z.strictObject({
  ethicalAccepted: z.boolean(),
  llmProvider: z.enum(['deepseek', 'openrouter']),
  model: z.string().max(128).regex(/^[a-zA-Z0-9./:_-]*$/),
  deepModel: z.string().min(1).max(128).regex(/^[a-zA-Z0-9./:_-]+$/),
  deepMode: z.boolean(),
  sttProvider: z.enum(['assemblyai', 'deepgram', 'mock']),
  mode: z.enum(interviewModes),
  style: z.enum(answerStyles),
  autoAnswer: z.boolean(),
  lastNTurns: z.number().int().min(1).max(50),
  contentProtection: z.boolean(),
  opacity: z.number().min(0.25).max(1),
  visionStrategy: z.enum(['gemini', 'ocr']),
  demoMode: z.boolean(),
  resumeText: z.string().max(50_000),
  jdText: z.string().max(50_000),
  hotkeys: z.strictObject(Object.fromEntries(hotkeyActions.map(action => [action, accelerator])) as Record<HotkeyAction, typeof accelerator>)
    .refine(keys => new Set(Object.values(keys)).size === hotkeyActions.length, 'Hotkeys must be unique'),
})

export type Settings = z.infer<typeof settingsSchema>
export const defaults: Settings = {
  ethicalAccepted: false,
  llmProvider: 'deepseek', model: '', deepModel: 'deepseek-v4-pro', deepMode: false,
  sttProvider: 'assemblyai', mode: 'general', style: 'concise-bullets', autoAnswer: true,
  lastNTurns: 12, contentProtection: false, opacity: 0.96, visionStrategy: 'ocr', demoMode: false,
  resumeText: '', jdText: '',
  hotkeys: {
    toggle: 'CommandOrControl+Shift+Space',
    ask: 'CommandOrControl+Enter',
    screenshot: 'CommandOrControl+Shift+S',
    clear: 'CommandOrControl+Shift+K',
    deep: 'CommandOrControl+Shift+D',
  },
}
export const settingsPatch = settingsSchema.partial()
