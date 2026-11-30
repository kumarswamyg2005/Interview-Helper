const targetRate = 16_000
const chunkSamples = 1600

class CopilotPcmCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.phase = 0
    this.sum = 0
    this.samples = 0
    this.offset = 0
    this.chunk = new DataView(new ArrayBuffer(chunkSamples * 2))
  }

  process(inputs) {
    const channels = inputs[0]
    if (!channels?.length) return true
    for (let i = 0; i < channels[0].length; i++) {
      let sample = 0
      for (const channel of channels) sample += channel[i]
      this.sum += sample / channels.length
      this.samples++
      this.phase += targetRate
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      const mono = Math.max(-1, Math.min(1, this.sum / this.samples))
      this.chunk.setInt16(this.offset * 2, mono < 0 ? mono * 32768 : mono * 32767, true)
      this.sum = 0
      this.samples = 0
      this.offset++
      if (this.offset === chunkSamples) {
        const buffer = this.chunk.buffer
        this.port.postMessage(buffer, [buffer])
        this.chunk = new DataView(new ArrayBuffer(chunkSamples * 2))
        this.offset = 0
      }
    }
    return true
  }
}

registerProcessor('copilot-pcm-capture', CopilotPcmCapture)
