import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createAssemblyAiStt, createDeepgramStt, createMockStt, type WebSocketFactory } from '../src/core/stt'

class FakeSocket extends EventEmitter {
  send = vi.fn<(data: string | Buffer) => void>()
  close = vi.fn(() => { this.emit('close') })
  packet(message: unknown): void {
    this.emit('message', Buffer.from(JSON.stringify(message)))
  }
}
const callbacks = () => ({ sampleRate: 16000, onPartial: vi.fn(), onFinal: vi.fn(), onError: vi.fn() })

describe('AssemblyAI STT', () => {
  it('sends queued PCM, reads partial and final turns, and stops cleanly', () => {
    const socket = new FakeSocket()
    const factory = vi.fn<WebSocketFactory>().mockReturnValue(socket)
    const provider = createAssemblyAiStt('test', factory)
    const options = callbacks()
    const frame = Buffer.from([2, 5])
    provider.start(options)
    provider.sendAudio(frame)
    const [address, headers] = factory.mock.calls[0]
    expect(new URL(address).origin + new URL(address).pathname).toBe('wss://streaming.assemblyai.com/v3/ws')
    expect(Object.fromEntries(new URL(address).searchParams)).toMatchObject({
      sample_rate: '16000', encoding: 'pcm_s16le', format_turns: 'true',
    })
    expect(headers).toEqual({ Authorization: 'test' })
    expect(socket.send).not.toHaveBeenCalled()
    socket.emit('open')
    expect(socket.send).toHaveBeenCalledWith(frame)
    socket.packet({ type: 'Turn', transcript: 'Could you' })
    socket.packet({ type: 'Turn', transcript: 'Could you explain your approach?', end_of_turn: true })
    socket.packet({ type: 'Turn', transcript: '   ', end_of_turn: true })
    expect(options.onPartial).toHaveBeenCalledWith('Could you')
    expect(options.onFinal.mock.calls).toEqual([['Could you explain your approach?']])
    provider.stop()
    expect(socket.send).toHaveBeenLastCalledWith('{"type":"Terminate"}')
    expect(socket.close).toHaveBeenCalledOnce()
    expect(options.onError).not.toHaveBeenCalled()
  })

  it('sanitizes failures and ignores late messages after closing', () => {
    const socket = new FakeSocket()
    const provider = createAssemblyAiStt('test', () => socket)
    const options = callbacks()
    provider.start(options)
    socket.packet({ type: 'Error', error: 'private provider details' })
    socket.packet({ type: 'Turn', transcript: 'late', end_of_turn: true })
    expect(options.onError).toHaveBeenCalledExactlyOnceWith(new Error('AssemblyAI: transcription failed'))
    expect(options.onFinal).not.toHaveBeenCalled()
    expect(socket.close).toHaveBeenCalledOnce()
  })
})

describe('Deepgram STT', () => {
  it('parses interim, segment-final and speech-final packets', () => {
    const socket = new FakeSocket()
    const factory = vi.fn<WebSocketFactory>().mockReturnValue(socket)
    const provider = createDeepgramStt('test', factory)
    const options = callbacks()
    provider.start(options)
    const [address, headers] = factory.mock.calls[0]
    const url = new URL(address)
    expect(url.origin + url.pathname).toBe('wss://api.deepgram.com/v1/listen')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      encoding: 'linear16', sample_rate: '16000', channels: '1',
      interim_results: 'true', smart_format: 'true', endpointing: '300',
    })
    expect(headers).toEqual({ Authorization: 'Token test' })
    const result = (transcript: string, flags?: object) =>
      socket.packet({ type: 'Results', channel: { alternatives: [{ transcript }] }, ...flags })
    socket.emit('open')
    result('Where')
    result('Where would you deploy it?', { is_final: true })
    result('What about rollback?', { speech_final: true })
    result('', { is_final: true, speech_final: true })
    expect(options.onPartial.mock.calls).toEqual([['Where']])
    expect(options.onFinal.mock.calls).toEqual([['Where would you deploy it?'], ['What about rollback?']])
    provider.stop()
    expect(socket.send).toHaveBeenLastCalledWith('{"type":"CloseStream"}')
  })

  it('reports malformed packets and validates settings before connecting', () => {
    const socket = new FakeSocket()
    const factory = vi.fn<WebSocketFactory>().mockReturnValue(socket)
    const options = callbacks()
    createDeepgramStt('', factory).start(options)
    expect(factory).not.toHaveBeenCalled()
    expect(options.onError).toHaveBeenCalledOnce()
    options.onError.mockClear()
    createDeepgramStt('test', factory).start(options)
    socket.emit('message', 'bad JSON')
    expect(options.onError).toHaveBeenCalledExactlyOnceWith(new Error('Deepgram: invalid streaming data'))
  })
})

describe('mock STT', () => {
  it('emits partials and questions and stops scheduling after stop', () => {
    vi.useFakeTimers()
    try {
      const options = callbacks()
      const provider = createMockStt(undefined, 20)
      provider.start(options)
      vi.advanceTimersByTime(40)
      expect(options.onPartial).toHaveBeenCalledWith('Can you walk')
      expect(options.onFinal).toHaveBeenLastCalledWith('Can you walk me through a project you are proud of?')
      provider.stop()
      vi.runAllTimers()
      expect(options.onFinal).toHaveBeenCalledTimes(2)
      expect(options.onError).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
