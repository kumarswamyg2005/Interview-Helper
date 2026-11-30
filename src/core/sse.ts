export async function* parseSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<string> {
  signal?.throwIfAborted()
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let data: string[] = []
  let reachedEof = false
  const abort = () => { void reader.cancel().catch(() => {}) }
  signal?.addEventListener('abort', abort, { once: true })

  try {
    for (;;) {
      signal?.throwIfAborted()
      const { value, done } = await reader.read()
      signal?.throwIfAborted()
      reachedEof = done
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      let start = 0
      for (let i = 0; i < buffer.length; i++) {
        const char = buffer[i]
        if (char !== '\r' && char !== '\n') continue
        if (char === '\r' && i + 1 === buffer.length && !done) break
        const line = buffer.slice(start, i)
        if (char === '\r' && buffer[i + 1] === '\n') i++
        start = i + 1
        if (!line) {
          if (data.length) {
            const event = data.join('\n')
            data = []
            yield event
          }
        } else if (line === 'data' || line.startsWith('data:')) {
          data.push(line.slice(5).replace(/^ /, ''))
        }
      }
      buffer = buffer.slice(start)
      if (done) return
    }
  } finally {
    signal?.removeEventListener('abort', abort)
    if (!reachedEof && !signal?.aborted) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
