import { describe, expect, it, vi } from 'vitest'
import { buildContext } from '../src/core/contextBuilder'
import { streamChat, streamWithFallback } from '../src/core/llm'
import { parseSse } from '../src/core/sse'

const encoder = new TextEncoder()
function stream(parts: Array<string | Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(typeof part === 'string' ? encoder.encode(part) : part)
      controller.close()
    },
  })
}
const messages = [{ role: 'user', content: 'What is SSE?' }] as const
const deepseek = { id: 'deepseek', apiKey: 'test-key' } as const
const gemini = { id: 'gemini', apiKey: 'alternate-key' } as const
const tokenEvent = 'data: {"choices":[{"delta":{"content":"Answer"}}]}\n\n'
const doneEvent = 'data: [DONE]\n\n'

describe('parseSse', () => {
  it('handles CRLF, CR, line and UTF-8 splits, comments, and multiline data', async () => {
    const utf8 = encoder.encode('é')
    const parts = ['event: answer\r\n: heartbeat\r\nda', 'ta: caf', utf8.slice(0, 1),
      utf8.slice(1), '\r', '\ndata: next\r\r', 'data: [DONE]\n\n']
    const events: string[] = []
    for await (const event of parseSse(stream(parts))) events.push(event)
    expect(events).toEqual(['café\nnext', '[DONE]'])
  })

  it('does not dispatch an unterminated event', async () => {
    const iterator = parseSse(stream(['data: unfinished\n']))
    expect(await iterator.next()).toMatchObject({ done: true })
  })

  it('cancels a stalled stream on abort', async () => {
    const abort = new AbortController()
    const cancel = vi.fn()
    const next = parseSse(new ReadableStream<Uint8Array>({ cancel }), abort.signal).next()
    abort.abort()
    await expect(next).rejects.toMatchObject({ name: 'AbortError' })
    expect(cancel).toHaveBeenCalledOnce()
  })
})

describe('streamChat', () => {
  it('requests stream usage, selects deep model and emits tokens before usage', async () => {
    const usageEvent = 'data: {"choices":[],"usage":{"prompt_tokens":40,"prompt_cache_hit_tokens":12,"completion_tokens":8}}\n\n'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream([
      'da', tokenEvent.slice(2), tokenEvent.replace('Answer', ' here'), usageEvent, doneEvent,
    ])))
    const onToken = vi.fn()
    const result = await streamChat(deepseek, { messages, deep: true, onToken }, fetcher)
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://api.deepseek.com/chat/completions')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'deepseek-v4-pro', stream: true, stream_options: { include_usage: true }, messages,
    })
    expect(onToken.mock.calls).toEqual([['Answer'], [' here']])
    expect(result).toEqual({
      provider: 'deepseek', model: 'deepseek-v4-pro', text: 'Answer here',
      usage: { inputTokens: 40, cachedInputTokens: 12, outputTokens: 8 },
    })
  })

  it('estimates missing usage and supports Gemini image messages', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream([tokenEvent, doneEvent])))
    const vision = [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] }] as const
    const result = await streamChat(gemini, { messages: [{ ...vision[0], content: [...vision[0].content] }] }, fetcher)
    expect(fetcher.mock.calls[0][0]).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).messages).toEqual(vision)
    expect(result).toMatchObject({ provider: 'gemini', model: 'gemini-2.5-flash', usage: { estimated: true } })
  })

  it.each([
    [[doneEvent], /no answer/], [['data: broken\n\n'], /invalid stream/],
    [[tokenEvent], /before completion/], [['data: {"error":{"message":"private"}}\n\n'], /streaming error/],
  ] as const)('rejects invalid, empty or incomplete streams', async (parts, error) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream([...parts])))
    await expect(streamChat(deepseek, { messages }, fetcher)).rejects.toThrow(error)
  })

  it('streams the no-key demo in separate tokens without using fetch', async () => {
    vi.useFakeTimers()
    try {
      const onToken = vi.fn()
      const fetcher = vi.fn<typeof fetch>()
      const result = streamChat({ id: 'mock' }, { messages, onToken }, fetcher)
      await vi.runAllTimersAsync()
      const { text, provider } = await result
      expect(onToken.mock.calls.flat().join('')).toBe(text)
      expect(onToken.mock.calls.length).toBeGreaterThan(1)
      expect(provider).toBe('mock')
      expect(text).toMatch(/^- Define what reliability means/)
      expect(fetcher).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['behavioral', '**Situation:**', 'my job was'],
    ['technical', '**Approach:**', 'I’d use a set'],
    ['system-design', '**Requirements:**', 'I’d first ask'],
    ['general', 'Define what reliability means', 'I’d start by defining'],
  ] as const)('streams different %s bullet and spoken demo answers from the built context', async (mode, bulletText, spokenText) => {
    vi.useFakeTimers()
    try {
      const onProvider = vi.fn()
      const onToken = vi.fn()
      const question = 'How would you do that?'
      const resume = buildContext({ mode: 'technical', style: 'spoken' })[0].content
      const bullets = streamChat({ id: 'mock' }, {
        messages: buildContext({ mode, style: 'concise-bullets', question, resume }),
      })
      const spoken = streamChat({ id: 'mock' }, {
        messages: buildContext({ mode, style: 'spoken', question, resume }), deep: true, onProvider, onToken,
      })
      await vi.runAllTimersAsync()
      const bulletResult = await bullets
      const spokenResult = await spoken
      expect(bulletResult.text).toContain(`- ${bulletText}`)
      expect(bulletResult.model).toBe('mock')
      expect(spokenResult.text).toContain(spokenText)
      expect(spokenResult.text).not.toMatch(/^- /m)
      if (mode === 'technical') {
        expect(bulletResult.text).toContain('**Complexity:**')
        expect(spokenResult.text).toContain('```js')
      }
      expect(spokenResult.model).toBe('mock-deep')
      expect(onProvider).toHaveBeenCalledExactlyOnceWith('mock', 'mock-deep')
      expect(onToken.mock.calls.flat().join('')).toBe(spokenResult.text)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('streamWithFallback', () => {
  it('skips keyless alternatives and reports the provider that answered', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('private provider error', { status: 429 }))
      .mockResolvedValueOnce(new Response(stream([tokenEvent, doneEvent])))
    const result = await streamWithFallback([deepseek, { id: 'openrouter' }, gemini], { messages }, fetcher)
    expect(result.provider).toBe('gemini')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('does not switch once a token has been delivered', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream([tokenEvent])))
    await expect(streamWithFallback([deepseek, gemini], { messages }, fetcher)).rejects.toThrow(/before completion/)
    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('surfaces cancellation and does not fall back', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      controller.abort()
      throw new Error('network aborted')
    })
    await expect(streamWithFallback([deepseek, gemini], { messages, signal: controller.signal }, fetcher))
      .rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('errors if no key is configured rather than silently claiming a mock answer', async () => {
    const fetcher = vi.fn<typeof fetch>()
    await expect(streamWithFallback([{ id: 'deepseek' }, { id: 'mock' }], { messages }, fetcher))
      .rejects.toThrow('No configured LLM provider')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
