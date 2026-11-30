import { estimateUsage, normalizeUsage } from './cost'
import { parseSse } from './sse'
import type { ChatMessage, Usage } from './types'

export const LLM_PROVIDERS = {
  deepseek: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', deepModel: 'deepseek-v4-pro' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
} as const

export type LlmProviderId = keyof typeof LLM_PROVIDERS | 'mock'

export interface LlmProviderConfig {
  id: LlmProviderId
  apiKey?: string
  model?: string
  deepModel?: string
  baseUrl?: string
}

export interface LlmRequest {
  messages: readonly ChatMessage[]
  deep?: boolean
  signal?: AbortSignal
  onProvider?: (provider: LlmProviderId, model: string) => void
  onToken?: (token: string) => void
}

export interface LlmResult {
  provider: LlmProviderId
  model: string
  text: string
  usage: Usage
}

type Fetch = typeof fetch

const mockAnswer = 'I’d start by defining what reliability means for this system.\n\n- **Measure the baseline:** Track latency, error rate, and recovery time.\n- **Handle the common failures:** Add timeouts, bounded retries, and a fallback where it makes sense.\n- **Prove the change:** Test a dependency outage and compare the result to the baseline.'

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function readUsage(value: unknown): Usage | undefined {
  const usage = record(value)
  if (!usage || typeof usage.prompt_tokens !== 'number' || typeof usage.completion_tokens !== 'number') return
  const cache = record(usage.prompt_tokens_details)?.cached_tokens ?? usage.prompt_cache_hit_tokens
  return normalizeUsage({
    inputTokens: usage.prompt_tokens,
    cachedInputTokens: typeof cache === 'number' ? cache : 0,
    outputTokens: usage.completion_tokens,
  })
}

export async function streamChat(config: LlmProviderConfig, request: LlmRequest, fetcher: Fetch = fetch): Promise<LlmResult> {
  request.signal?.throwIfAborted()
  let text = ''
  const emit = (token: string) => {
    request.signal?.throwIfAborted()
    text += token
    request.onToken?.(token)
  }

  if (config.id === 'mock') {
    request.onProvider?.('mock', 'mock')
    for (const token of mockAnswer.match(/\S+\s*/g) ?? []) {
      await new Promise<void>(resolve => setTimeout(resolve, 20))
      emit(token)
    }
    return { provider: 'mock', model: 'mock', text, usage: estimateUsage(request.messages, text) }
  }

  if (!config.apiKey?.trim()) throw new Error(`Missing API key for ${config.id}`)
  const defaults = LLM_PROVIDERS[config.id]
  const model = (request.deep && config.id === 'deepseek' ? config.deepModel ?? LLM_PROVIDERS.deepseek.deepModel : config.model)
    ?? ('model' in defaults ? defaults.model : undefined)
  if (!model) throw new Error(`Missing model for ${config.id}`)
  const endpoint = `${(config.baseUrl ?? defaults.baseUrl).replace(/\/+$/, '')}/chat/completions`
  let response: Response
  try {
    response = await fetcher(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${config.apiKey.trim()}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        model,
        messages: request.messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(config.id === 'deepseek' ? { thinking: { type: request.deep ? 'enabled' : 'disabled' } } : {}),
      }),
      signal: request.signal,
    })
  } catch {
    request.signal?.throwIfAborted()
    throw new Error(`${config.id} request failed`)
  }
  if (!response.ok || !response.body) {
    if (response.body) void response.body.cancel().catch(() => {})
    throw new Error(`${config.id} returned HTTP ${response.status}`)
  }

  let usage: Usage | undefined
  let done = false
  for await (const data of parseSse(response.body, request.signal)) {
    request.signal?.throwIfAborted()
    if (data.trim() === '[DONE]') {
      done = true
      break
    }
    if (!data.trim()) continue
    let packet: Record<string, unknown> | undefined
    try {
      packet = record(JSON.parse(data))
    } catch {
      throw new Error(`${config.id} sent invalid stream data`)
    }
    if (!packet || packet.error != null) throw new Error(`${config.id} sent a streaming error`)
    usage = readUsage(packet.usage) ?? usage
    if (Array.isArray(packet.choices)) {
      const choice = record(packet.choices.find(value => record(value)?.index === 0) ?? packet.choices[0])
      if (choice?.finish_reason === 'error') throw new Error(`${config.id} sent a streaming error`)
      const token = record(choice?.delta)?.content
      if (typeof token === 'string' && token) {
        if (!text) request.onProvider?.(config.id, model)
        emit(token)
      }
    }
  }
  if (!done) throw new Error(`${config.id} stream ended before completion`)
  if (!text) throw new Error(`${config.id} returned no answer text`)
  return { provider: config.id, model, text, usage: usage ?? estimateUsage(request.messages, text) }
}

export async function streamWithFallback(
  providers: readonly LlmProviderConfig[],
  request: LlmRequest,
  fetcher: Fetch = fetch,
): Promise<LlmResult> {
  let lastError: unknown
  for (const [index, provider] of providers.entries()) {
    request.signal?.throwIfAborted()
    if (provider.id === 'mock' ? index !== 0 : !provider.apiKey?.trim()) continue
    let emitted = false
    try {
      return await streamChat(provider, {
        ...request,
        onToken: token => {
          emitted = true
          request.onToken?.(token)
        },
      }, fetcher)
    } catch (error) {
      request.signal?.throwIfAborted()
      if (emitted) throw error
      lastError = error
    }
  }
  request.signal?.throwIfAborted()
  throw lastError ?? new Error('No configured LLM provider')
}
