import { pages, controls, dusk, defaults, validPatch, capture, decode } from './model.js'
const { document, window, navigator, AudioContext, AudioWorkletNode, WebAssembly, atob } = globalThis
const { processor, binary } = window.floatPreview
const el = (s) => document.querySelector(s)
const statusText = (message) => (el('#status').textContent = message)
const keys = 'awsedftgyhujk'
const panel = new Map()
let audio,
  node,
  starting,
  page = 0,
  base = 60,
  chord,
  midi,
  patch = defaults.slice()
const storeKey = 'float-preview-v1'
try {
  const saved = JSON.parse(window.localStorage.getItem(storeKey))
  if (Array.isArray(saved) && saved.length === 21) saved.push(...defaults.slice(21))
  if (validPatch(saved)) patch = saved
} catch {
  statusText('Browser storage unavailable. Settings are temporary.')
}
function save() {
  try {
    window.localStorage.setItem(storeKey, JSON.stringify(patch))
  } catch {
    statusText('Settings could not be saved in this browser.')
  }
}
function send(...message) {
  node?.port.postMessage(message)
}
async function start() {
  if (node) return audio.resume()
  if (starting) return starting
  starting = (async () => {
    audio = new AudioContext({ latencyHint: 'interactive' })
    await audio.resume()
    const module = await WebAssembly.compile(Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)))
    const url =
      window.location.protocol === 'file:'
        ? 'data:text/javascript;charset=utf-8,' + encodeURIComponent(processor)
        : './float-worklet.js'
    await audio.audioWorklet.addModule(url)
    node = new AudioWorkletNode(audio, 'float-synth', {
      numberOfInputs: 0,
      outputChannelCount: [1],
      processorOptions: { module, patch },
    })
    node.connect(audio.destination)
    el('#start').textContent = 'Audio on'
    statusText('Ready to play.')
  })()
  try {
    await starting
  } catch (error) {
    node = null
    if (audio && audio.state !== 'closed') await audio.close()
    throw error
  } finally {
    starting = null
  }
}
el('#start').onclick = () => start().catch((e) => statusText(e.message))
function stopAll() {
  panel.clear()
  send('stop')
  for (const key of el('#keys').children) key.classList.remove('held')
  el('#play').classList.remove('selected')
}
el('#stop').onclick = stopAll
window.onblur = stopAll
function showPage(index) {
  page = index
  Array.from(el('nav').children).forEach((b, i) => b.classList.toggle('selected', i === index))
  el('section').replaceChildren()
  controls.slice(index * 6, index * 6 + 6).forEach(([name, title, , max = 127, format = (x) => x], i) => {
    const slot = index * 6 + i
    const label = document.createElement('label')
    label.textContent = name + ' · ' + title
    const value = document.createElement('output'),
      input = document.createElement('input')
    input.type = 'range'
    input.max = max
    input.value = patch[slot]
    value.textContent = format(patch[slot])
    input.oninput = () => {
      patch[slot] = input.valueAsNumber
      value.textContent = format(patch[slot])
      send('control', slot, patch[slot])
    }
    input.onchange = save
    label.append(value, input)
    el('section').append(label)
  })
}
pages.forEach((name, i) => {
  const button = document.createElement('button')
  button.textContent = (i === 3 ? 'AMP' : 'SRC ' + (i + 1)) + ' · ' + name
  button.onclick = () => showPage(i)
  el('nav').append(button)
})
showPage(0)
function loadSound(values) {
  stopAll()
  patch = values.slice()
  patch.forEach((v, i) => send('control', i, v))
  showPage(page)
  statusText(
    (values === dusk ? 'Dusk' : 'Default') +
      ' loaded. ' +
      (node ? 'Play A D G J together.' : 'Press Start audio.'),
  )
}
el('#dusk').onclick = () => loadSound(dusk)
el('#reset').onclick = () => {
  loadSound(defaults)
  save()
}
if (window.location.hash === '#dusk') loadSound(dusk)
function octave(delta) {
  stopAll()
  base = Math.max(12, Math.min(108, base + delta))
  el('#oct').textContent = 'C' + (base / 12 - 1)
}
el('#down').onclick = () => octave(-12)
el('#up').onclick = () => octave(12)
octave(0)
function press(i) {
  if (!node) return statusText('Start audio first.')
  if (panel.has(i)) return
  panel.set(i, base + i)
  send('on', i, base + i, 108)
  el('#keys').children[i].classList.add('held')
}
function lift(i) {
  if (!panel.delete(i)) return
  send('off', i)
  el('#keys').children[i].classList.remove('held')
}
Array.from(keys).forEach((key, i) => {
  const b = document.createElement('button')
  b.textContent = key.toUpperCase()
  b.className = [1, 3, 6, 8, 10].includes(i) ? 'black' : 'white'
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId)
    press(i)
  }
  b.onlostpointercapture = () => lift(i)
  el('#keys').append(b)
})
window.onkeydown = (e) => {
  if (e.key === 'Escape') stopAll()
  const i = keys.indexOf(e.key.toLowerCase())
  if (i >= 0 && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) press(i)
}
window.onkeyup = (e) => lift(keys.indexOf(e.key.toLowerCase()))
el('#record').onclick = () => {
  const result = capture(panel.values())
  if (!result) return statusText('Hold 1–4 keys spanning at most 11 semitones. Previous capture preserved.')
  chord = result
  el('#chord').textContent = decode(chord).join(' · ')
  el('#play').disabled = false
  statusText('Release the keys and press Play chord.')
}
el('#play').onclick = () => {
  const play = el('#play').classList.toggle('selected')
  for (let i = 0; i < 4; i++) send('off', 32 + i)
  if (play) decode(chord).forEach((note, i) => send('on', 32 + i, note, 108))
}
function bindMidi() {
  for (const input of midi.inputs.values()) {
    input.onmidimessage = ({ data: [cmd, n, v] }) => {
      const id = 128 + (cmd & 15) * 128 + n
      switch (cmd >> 4) {
        case 9:
          send('on', id, n, v)
          break
        case 8:
          send('off', id)
          break
        case 11:
          if (n === 120 || n === 123) stopAll()
      }
    }
  }
  statusText(midi.inputs.size ? 'MIDI connected. Play your keyboard.' : 'Waiting for a MIDI input.')
}
el('#midi').onclick = async () => {
  try {
    await start()
    if (!navigator.requestMIDIAccess) return statusText('Web MIDI unavailable. Try Chrome on localhost.')
    midi = await navigator.requestMIDIAccess()
    midi.onstatechange = () => {
      stopAll()
      bindMidi()
    }
    bindMidi()
  } catch (e) {
    statusText(e.message)
  }
}
