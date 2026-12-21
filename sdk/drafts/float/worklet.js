import { instantiate } from './model.js'
const { AudioWorkletProcessor, sampleRate, registerProcessor } = globalThis
class FloatProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, patch } }) {
    super()
    this.api = instantiate(module, sampleRate, patch)
    this.samples = new Int32Array(this.api.memory.buffer, this.api.process(), 128)
    this.index = 128
    this.port.onmessage = ({ data: [action, a, b, c] }) => {
      this.api[action](a, b, c)
      if (action === 'stop') this.index = 128
    }
  }
  process(_, outputs) {
    const out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      if (this.index === 128) {
        this.api.process()
        this.index = 0
      }
      out[i] = this.samples[this.index++] / 8388608
    }
    return true
  }
}
registerProcessor('float-synth', FloatProcessor)
