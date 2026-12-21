import process from 'node:process'
import console from 'node:console'
import { dirname, join } from 'node:path'
import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Exercise the actual inline script and worklet with a simulated audio device and MIDI input.
const input = {}
const localFile = process.argv.includes('--file')
let Processor, processor
const { window } = new JSDOM(readFileSync(process.argv[2], 'utf8'), {
  url: localFile ? 'file:///FLOAT.html#dusk' : 'http://localhost/FLOAT.html#dusk',
  runScripts: 'dangerously',
  beforeParse(w) {
    w.navigator.requestMIDIAccess = async () => ({ inputs: new Map([[0, input]]) })
    w.AudioContext = class {
      resume() {}
      audioWorklet = {
        addModule: async (url) => {
          const prefix = 'data:text/javascript;charset=utf-8,'
          if (localFile) assert(url.startsWith(prefix))
          else assert.equal(url, './float-worklet.js')
          const source = localFile
            ? decodeURIComponent(url.slice(prefix.length))
            : readFileSync(join(dirname(process.argv[2]), url), 'utf8')
          assert.equal(source, w.floatPreview.processor)
          const load = new Function('globalThis', source)
          load({
            AudioWorkletProcessor: class {
              port = {}
            },
            sampleRate: 48000,
            registerProcessor: (_, ctor) => {
              Processor = ctor
            },
            WebAssembly: globalThis.WebAssembly,
          })
        },
      }
    }
    w.AudioWorkletNode = class {
      constructor(ctx, name, options) {
        processor = new Processor(options)
        this.port = { postMessage: (data) => processor.port.onmessage({ data }) }
      }
      connect() {}
    }
  },
})
const get = (s) => window.document.querySelector(s)
const buttons = window.document.querySelectorAll('nav button')
assert.equal(buttons.length, 4)
assert.equal(get('input').value, '4')
get('#reset').click()
assert.equal(get('input').value, '64')
get('#dusk').click()
assert.equal(get('input').value, '4')
for (const b of buttons) {
  b.click()
  assert.equal(window.document.querySelectorAll('input').length, 6)
}
buttons[2].click()
get('input').value = '65'
get('input').oninput()
get('input').onchange()
if (!localFile) assert.equal(JSON.parse(window.localStorage.getItem('float-preview-v1'))[12], 65)
await get('#midi').onclick()
assert.match(get('#status').textContent, /connected/)
const keyboard = (event, key) => window.dispatchEvent(new window.KeyboardEvent(event, { key }))
for (const k of 'adgj') keyboard('keydown', k)
assert.equal(processor.api.active(), 4)
get('#record').click()
assert.equal(get('#chord').textContent, '60 · 64 · 67 · 71')
keyboard('keydown', 'k')
get('#record').click()
assert.match(get('#status').textContent, /preserved/)
get('#stop').click()
get('#play').click()
assert.equal(processor.api.active(), 4)
get('#stop').click()
const audio = new Float32Array(128)
input.onmidimessage({ data: [144, 69, 105] })
processor.process([], [[audio]])
assert(audio.some(Boolean))
input.onmidimessage({ data: [144, 69, 0] })
for (let i = 0; i < 260; i++) processor.process([], [[audio]])
assert(!audio.some(Boolean))
window.close()
console.log('PASS · DOM, controls, storage, chord capture, worklet and simulated MIDI')
