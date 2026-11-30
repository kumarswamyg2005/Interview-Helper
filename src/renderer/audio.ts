import workletUrl from './pcm-capture.worklet.js?url&no-inline'
import type { Speaker } from '../core/types'
import type { CopilotApi } from '../shared/ipc'

export interface AudioInputs {
  mic?: string
  system?: string
  captureWindowsLoopback: boolean
}

export interface CapturedAudio {
  mic: boolean
  system: boolean
}

export function createAudioCapture(api: Pick<CopilotApi, 'sendAudio' | 'reportAudioError'>) {
  let generation = 0
  const cleanup: Array<() => void> = []

  function stop(): void {
    generation++
    for (const release of cleanup.splice(0)) release()
  }

  async function start(options: AudioInputs): Promise<CapturedAudio> {
    stop()
    const current = generation

    async function capture(source: Speaker, streamPromise: Promise<MediaStream>): Promise<boolean> {
      let stream: MediaStream | undefined
      let context: AudioContext | undefined
      let worklet: AudioWorkletNode | undefined
      const release = () => {
        worklet?.disconnect()
        stream?.getTracks().forEach(track => track.stop())
        if (context && context.state !== 'closed') void context.close().catch(() => {})
      }

      try {
        stream = await streamPromise
        if (current !== generation) { release(); return false }
        if (!stream.getAudioTracks().length) throw new Error('No audio track')
        stream.getVideoTracks().forEach(track => track.stop())
        cleanup.push(release)

        context = new AudioContext({ sampleRate: 48_000 })
        await context.audioWorklet.addModule(workletUrl)
        if (current !== generation) { release(); return false }
        worklet = new AudioWorkletNode(context, 'copilot-pcm-capture')
        worklet.port.onmessage = ({ data }) => {
          if (current === generation && data instanceof ArrayBuffer) api.sendAudio(source, data)
        }
        worklet.onprocessorerror = () => {
          if (current === generation) api.reportAudioError(source)
          release()
        }
        for (const track of stream.getAudioTracks()) {
          track.addEventListener('ended', () => {
            if (current === generation) api.reportAudioError(source)
          }, { once: true })
        }
        context.createMediaStreamSource(stream).connect(worklet)
        worklet.connect(context.destination)
        await context.resume()
        return current === generation
      } catch {
        release()
        if (current === generation) api.reportAudioError(source)
        return false
      }
    }

    const system = options.captureWindowsLoopback
      ? capture('system', navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }))
      : options.system
        ? capture('system', navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: options.system }, echoCancellation: false, autoGainControl: false, noiseSuppression: false } }))
        : undefined
    const mic = capture('mic', navigator.mediaDevices.getUserMedia({
      audio: options.mic ? { deviceId: { exact: options.mic } } : true,
    }))
    const [micStarted, systemStarted] = await Promise.all([mic, system ?? false])
    return { mic: micStarted, system: systemStarted }
  }

  return { start, stop }
}
