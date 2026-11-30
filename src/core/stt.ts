import WebSocket from 'ws'

export interface SttStartOptions {
  sampleRate: number
  onPartial: (text: string) => void
  onFinal: (text: string) => void
  onError: (error: Error) => void
}

export interface SttProvider {
  start(options: SttStartOptions): void
  sendAudio(pcm16: Buffer): void
  stop(): void
}

export type SttProviderId = 'assemblyai' | 'deepgram' | 'mock'

export interface SttSocket {
  on(event: 'open' | 'error' | 'close', handler: () => void): unknown
  on(event: 'message', handler: (data: unknown) => void): unknown
  send(data: string | Buffer): void
  close(): void
}

export type WebSocketFactory = (url: string, headers: Record<string, string>) => SttSocket
const defaultSocket: WebSocketFactory = (url, headers) => new WebSocket(url, { headers })

interface WireProtocol {
  name: string
  connection(sampleRate: number, key: string): { url: string; headers: Record<string, string> }
  parse(message: Record<string, unknown>, options: SttStartOptions): void
  closeMessage: string
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function socketText(data: unknown): string {
  if (typeof data === 'string') return data
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8')
  if (Buffer.isBuffer(data)) return data.toString('utf8')
  if (Array.isArray(data) && data.every(Buffer.isBuffer)) return Buffer.concat(data).toString('utf8')
  return ''
}

function createSocketStt(protocol: WireProtocol, key: string, factory: WebSocketFactory): SttProvider {
  let active: {
    socket: SttSocket
    options: SttStartOptions
    open: boolean
    queue: Buffer[]
    queuedBytes: number
    maxBytes: number
  } | undefined

  function stop(): void {
    const state = active
    if (!state) return
    active = undefined
    try {
      if (state.open) state.socket.send(protocol.closeMessage)
    } catch {
      // The socket may already be closing.
    }
    state.socket.close()
  }

  function fail(state: NonNullable<typeof active>, message: string): void {
    if (active !== state) return
    active = undefined
    state.socket.close()
    state.options.onError(new Error(`${protocol.name}: ${message}`))
  }

  return {
    start(options): void {
      stop()
      const apiKey = key.trim()
      if (!apiKey || !Number.isInteger(options.sampleRate) || options.sampleRate < 8000 || options.sampleRate > 48000) {
        options.onError(new Error(`${protocol.name}: API key and valid PCM sample rate required`))
        return
      }
      const { url, headers } = protocol.connection(options.sampleRate, apiKey)
      let socket: SttSocket
      try {
        socket = factory(url, headers)
      } catch {
        options.onError(new Error(`${protocol.name}: could not open socket`))
        return
      }
      const state: NonNullable<typeof active> = {
        socket, options, open: false, queue: [], queuedBytes: 0, maxBytes: options.sampleRate * 2 * 2,
      }
      active = state
      socket.on('open', () => {
        if (active !== state) return
        state.open = true
        try {
          for (const frame of state.queue) socket.send(frame)
        } catch {
          fail(state, 'could not send audio')
        } finally {
          state.queue = []
          state.queuedBytes = 0
        }
      })
      socket.on('message', data => {
        if (active !== state) return
        let packet: Record<string, unknown> | undefined
        try {
          packet = asRecord(JSON.parse(socketText(data)))
        } catch {
          fail(state, 'invalid streaming data')
          return
        }
        if (!packet || packet.type === 'Error' || packet.type === 'error' || packet.error != null) {
          fail(state, 'transcription failed')
          return
        }
        protocol.parse(packet, options)
      })
      socket.on('error', () => fail(state, 'socket error'))
      socket.on('close', () => {
        if (active !== state) return
        active = undefined
        options.onError(new Error(`${protocol.name}: socket closed unexpectedly`))
      })
    },
    sendAudio(pcm16): void {
      const state = active
      if (!state || !pcm16.length || pcm16.length % 2) return
      if (state.open) {
        try {
          state.socket.send(pcm16)
        } catch {
          fail(state, 'could not send audio')
        }
      } else if (pcm16.length <= state.maxBytes) {
        while (state.queuedBytes + pcm16.length > state.maxBytes) {
          state.queuedBytes -= state.queue.shift()?.length ?? 0
        }
        state.queue.push(Buffer.from(pcm16))
        state.queuedBytes += pcm16.length
      }
    },
    stop,
  }
}

export function createAssemblyAiStt(key: string, factory: WebSocketFactory = defaultSocket): SttProvider {
  return createSocketStt({
    name: 'AssemblyAI',
    connection: (sampleRate, apiKey) => ({
      url: `wss://streaming.assemblyai.com/v3/ws?sample_rate=${sampleRate}&encoding=pcm_s16le&format_turns=true&speech_model=universal-streaming`,
      headers: { Authorization: apiKey },
    }),
    parse(message, { onPartial, onFinal }) {
      if (message.type !== 'Turn' || typeof message.transcript !== 'string') return
      const text = message.transcript.trim()
      if (!text) return
      if (message.end_of_turn === true) onFinal(text)
      else onPartial(text)
    },
    closeMessage: JSON.stringify({ type: 'Terminate' }),
  }, key, factory)
}

export function createDeepgramStt(key: string, factory: WebSocketFactory = defaultSocket): SttProvider {
  return createSocketStt({
    name: 'Deepgram',
    connection: (sampleRate, apiKey) => ({
      url: `wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=${sampleRate}&channels=1&interim_results=true&smart_format=true&endpointing=300&model=nova-3`,
      headers: { Authorization: `Token ${apiKey}` },
    }),
    parse(message, { onPartial, onFinal }) {
      if (message.type !== 'Results') return
      const alternatives = asRecord(message.channel)?.alternatives
      const transcript = Array.isArray(alternatives) ? asRecord(alternatives[0])?.transcript : undefined
      if (typeof transcript !== 'string' || !transcript.trim()) return
      const text = transcript.trim()
      if (message.is_final === true || message.speech_final === true) onFinal(text)
      else onPartial(text)
    },
    closeMessage: JSON.stringify({ type: 'CloseStream' }),
  }, key, factory)
}

export function createMockStt(lines: readonly string[] = [
  'Thanks for joining us today.',
  'Can you walk me through a project you are proud of?',
  'How would you make that system more reliable?',
], intervalMs = 2200): SttProvider {
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0

  function stop(): void {
    generation++
    clearTimeout(timer)
    timer = undefined
  }

  return {
    start({ onPartial, onFinal }): void {
      stop()
      const current = generation
      let index = 0
      function schedule(): void {
        if (current !== generation || index >= lines.length) return
        const text = lines[index++]
        timer = setTimeout(() => {
          onPartial(text.split(/\s+/).slice(0, 3).join(' '))
          if (current !== generation) return
          timer = setTimeout(() => {
            onFinal(text)
            schedule()
          }, intervalMs / 2)
        }, intervalMs / 2)
      }
      schedule()
    },
    sendAudio(): void {},
    stop,
  }
}
