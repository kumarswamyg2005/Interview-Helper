import { LLM_PROVIDERS, type LlmProviderConfig } from '../core/llm'
import type { SettingsState } from '../shared/ipc'
import type { Settings } from '../shared/settings'
import type { createSecretsStore } from './secrets'

type Secrets = ReturnType<typeof createSecretsStore>

export async function readSettingsState(settings: Settings, secrets: Secrets): Promise<SettingsState> {
  const keys = await secrets.status()
  const hasText = keys.deepseek || keys.openrouter
  const hasStt = settings.sttProvider === 'mock' || keys[settings.sttProvider]
  const warning = secrets.warning()
  return { settings, keys, demoMode: settings.demoMode || !hasText || !hasStt, ...(warning ? { warning } : {}) }
}

export async function configureLlm(settings: Settings, secrets: Secrets, demo: boolean, vision: boolean): Promise<LlmProviderConfig[]> {
  if (demo) return [{ id: 'mock' }]
  if (vision) return [{ id: 'gemini', apiKey: await secrets.get('gemini') }]
  const primary = settings.llmProvider
  const alternate = primary === 'deepseek' ? 'openrouter' : 'deepseek'
  return Promise.all(([primary, alternate] as const).map(async (id): Promise<LlmProviderConfig> => ({
    id,
    apiKey: await secrets.get(id),
    model: (id === primary && settings.model) ||
      (id === 'deepseek' ? LLM_PROVIDERS.deepseek.model : 'openrouter/auto'),
    ...(id === 'deepseek' ? { deepModel: settings.deepModel } : {}),
  })))
}
