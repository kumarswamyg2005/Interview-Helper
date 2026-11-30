import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAudioCapture } from '../src/renderer/audio'

function mockAudio() {
  const microphone = { stop: vi.fn(), addEventListener: vi.fn() }
  const connect = vi.fn()
  const disconnect = vi.fn()
  const close = vi.fn(async () => {})
  const getDisplayMedia = vi.fn()
  const getUserMedia = vi.fn().mockResolvedValue({
    getTracks: () => [microphone],
    getAudioTracks: () => [microphone],
    getVideoTracks: () => [],
  })
  const api = { sendAudio: vi.fn(), reportAudioError: vi.fn() }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, getDisplayMedia } })
  vi.stubGlobal('AudioContext', class {
    audioWorklet = { addModule: vi.fn(async () => {}) }
    state = 'running'
    resume = vi.fn(async () => {})
    close = close
    createMediaStreamSource() { return { connect } }
  })
  vi.stubGlobal('AudioWorkletNode', class {
    port = {}
    connect = connect
    disconnect = disconnect
  })
  return { api, microphone, getUserMedia, getDisplayMedia, close }
}

afterEach(() => vi.unstubAllGlobals())

describe('renderer audio capture', () => {
  it('reports mic-only success, without requesting a system stream, and cleans up', async () => {
    const { api, microphone, getUserMedia, getDisplayMedia, close } = mockAudio()
    const capture = createAudioCapture(api)
    await expect(capture.start({ mic: 'selected-mic', captureWindowsLoopback: false }))
      .resolves.toEqual({ mic: true, system: false })
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: { deviceId: { exact: 'selected-mic' } } })
    expect(getDisplayMedia).not.toHaveBeenCalled()
    expect(api.reportAudioError).not.toHaveBeenCalled()
    capture.stop()
    expect(microphone.stop).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
  })

  it('reports permission failure so practice does not claim to be recording', async () => {
    const { api, getUserMedia } = mockAudio()
    getUserMedia.mockRejectedValueOnce(new Error('Permission denied'))
    const capture = createAudioCapture(api)
    await expect(capture.start({ captureWindowsLoopback: false })).resolves.toEqual({ mic: false, system: false })
    expect(api.reportAudioError).toHaveBeenCalledExactlyOnceWith('mic')
  })
})
