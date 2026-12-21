// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { encodePcmWav } from '../config/octatrack-audio'
import * as cardModule from '../config/octatrack-card'
import type { CardDirectoryHandle, CardFileHandle } from '../config/octatrack-card'
import { OctatrackSamples } from './OctatrackSamples'

let container: HTMLDivElement, root: ReturnType<typeof createRoot>
const createURL = vi.fn(() => 'blob:local-preview'), revokeURL = vi.fn()

function makeWav(sampleRate: number, bitDepth: 16 | 24 = 16): Uint8Array {
  const buf = new Float32Array(128)
  for (let i = 0; i < buf.length; i++) buf[i] = Math.sin(i * 0.25) * 0.4
  return encodePcmWav([buf], sampleRate, bitDepth)
}

function makeMockCardHandle(): {
  handle: CardDirectoryHandle
  files: Map<string, Uint8Array>
} {
  type Node = { kind: 'file'; data: Uint8Array } | { kind: 'directory'; children: Map<string, Node> }
  const audioChildren = new Map<string, Node>([
    ['kick.wav', { kind: 'file', data: makeWav(44100, 16) }],
    ['kick.ot', { kind: 'file', data: new Uint8Array(832) }],
    ['synth_48k.wav', { kind: 'file', data: makeWav(48000, 24) }],
  ])
  const projectChildren = new Map<string, Node>([
    ['project.work', { kind: 'file', data: new TextEncoder().encode('[SAMPLE]\r\nTYPE=FLEX\r\nSLOT=004\r\nPATH=../AUDIO/kick.wav\r\n[/SAMPLE]\r\n') }],
  ])
  const drumsChildren = new Map<string, Node>([
    ['hat_48k.wav', { kind: 'file', data: makeWav(48000, 16) }],
  ])
  audioChildren.set('Drums', { kind: 'directory', children: drumsChildren })
  const rootChildren = new Map<string, Node>([
    ['AUDIO', { kind: 'directory', children: audioChildren }],
    ['Set01', { kind: 'directory', children: projectChildren }],
  ])

  const flatFiles = new Map<string, Uint8Array>()

  function syncFlat(map: Map<string, Node>, prefix = '') {
    if (!prefix) flatFiles.clear()
    for (const [name, node] of map.entries()) {
      const path = prefix ? `${prefix}/${name}` : name
      if (node.kind === 'file') flatFiles.set(path, node.data)
      else syncFlat(node.children, path)
    }
  }
  syncFlat(rootChildren)

  function makeFileHandle(name: string, node: Extract<Node, { kind: 'file' }>): CardFileHandle {
    return {
      kind: 'file',
      name,
      async getFile() {
        const bytes = new Uint8Array(node.data)
        const f = new File([bytes], name, { type: 'audio/wav' })
        Object.defineProperty(f, 'arrayBuffer', { value: async () => bytes.buffer.slice(0) })
        Object.defineProperty(f, 'text', { value: async () => new TextDecoder().decode(bytes) })
        Object.defineProperty(f, 'slice', {
          value: (start = 0, end = bytes.length) => ({ arrayBuffer: async () => bytes.slice(start, end).buffer.slice(0) }) as unknown as Blob,
        })
        return f
      },
      async createWritable() {
        const chunks: Uint8Array[] = []
        return {
          async write(data) {
            if (data instanceof Uint8Array) chunks.push(new Uint8Array(data))
            else if (data instanceof ArrayBuffer) chunks.push(new Uint8Array(data))
            else if (typeof data === 'string') chunks.push(new TextEncoder().encode(data))
            else chunks.push(new Uint8Array(await data.arrayBuffer()))
          },
          async close() {
            const total = chunks.reduce((s, c) => s + c.length, 0)
            const out = new Uint8Array(total)
            let off = 0
            for (const c of chunks) { out.set(c, off); off += c.length }
            node.data = out
            syncFlat(rootChildren)
          },
        }
      },
    }
  }

  function makeDir(name: string, map: Map<string, Node>): CardDirectoryHandle {
    return {
      kind: 'directory',
      name,
      async *entries() {
        for (const [n, node] of map.entries()) {
          yield [n, node.kind === 'directory' ? makeDir(n, node.children) : makeFileHandle(n, node)]
        }
      },
      async getDirectoryHandle(child, options) {
        const hit = map.get(child)
        if (hit && hit.kind === 'directory') return makeDir(child, hit.children)
        if (!options?.create) throw new Error(`Missing dir ${child}`)
        const created: Extract<Node, { kind: 'directory' }> = { kind: 'directory', children: new Map() }
        map.set(child, created)
        return makeDir(child, created.children)
      },
      async getFileHandle(child, options) {
        const hit = map.get(child)
        if (hit && hit.kind === 'file') return makeFileHandle(child, hit)
        if (!options?.create) throw new Error(`Missing file ${child}`)
        const created: Extract<Node, { kind: 'file' }> = { kind: 'file', data: new Uint8Array(0) }
        map.set(child, created)
        return makeFileHandle(child, created)
      },
      async removeEntry(child) {
        map.delete(child)
        syncFlat(rootChildren)
      },
    }
  }

  return { handle: makeDir('OCTATRACK', rootChildren), files: flatFiles }
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  createURL.mockClear(); revokeURL.mockClear()
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Samples workspace must stay local') }))
  localStorage.clear()
  vi.stubGlobal('URL', class extends URL { static createObjectURL = createURL; static revokeObjectURL = revokeURL })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps local preview working without a card and revokes audio URLs on clear', async () => {
  await act(async () => root.render(createElement(OctatrackSamples)))
  expect(container.textContent).toContain('No USB connection is needed')
  const input = container.querySelector<HTMLInputElement>('input[aria-label="Choose sample files"]')!
  Object.defineProperty(input, 'files', { value: [new File(['audio'], 'kick.wav', { type: 'audio/wav' }), new File(['text'], 'notes.txt')], configurable: true })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  expect(container.textContent).toContain('1 sample')
  expect(container.textContent).not.toContain('notes.txt')
  expect(createURL).not.toHaveBeenCalled()
  const sample = container.querySelector<HTMLButtonElement>('.samples-tree button')!
  await act(async () => sample.click())
  expect(createURL).toHaveBeenCalledTimes(1)
  expect(container.querySelector('audio')?.autoplay).toBe(false)
  await act(async () => container.querySelector('audio')!.dispatchEvent(new Event('error')))
  expect(container.textContent).toContain('can’t preview this format')
  const clear = [...container.querySelectorAll('button')].find(button => button.textContent === 'Clear selection')!
  await act(async () => clear.click())
  expect(revokeURL).toHaveBeenCalledWith('blob:local-preview')
  expect(container.querySelector('audio')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('opens a CF card, shows compatibility and project warnings, uploads with 48 kHz conversion, and deletes with confirmation', async () => {
  const mock = makeMockCardHandle()
  ;(window as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => mock.handle)

  await act(async () => root.render(createElement(OctatrackSamples)))
  const openBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes('Open CF card'))!
  await act(async () => openBtn.click())

  expect(container.textContent).toContain('OCTATRACK')
  expect(container.textContent).toContain('3 samples')
  expect(container.textContent).toContain('2 need conversion')
  expect(container.textContent).toContain('kick.wav')
  expect(container.textContent).toContain('synth_48k.wav')
  expect(container.textContent).toContain('hat_48k.wav')

  // Selecting kick.wav shows .ot sidecar and FLEX slot 004 project reference warning.
  const kickBtn = [...container.querySelectorAll<HTMLButtonElement>('.samples-file-row')].find(btn => btn.textContent?.includes('kick.wav'))!
  await act(async () => kickBtn.click())
  expect(container.textContent).toContain('Ready for Octatrack')
  expect(container.textContent).toContain('kick.ot')
  expect(container.textContent).toContain('FLEX 004')

  // Upload a 48 kHz WAV into AUDIO and verify it auto-converts to 44.1 kHz 16-bit WAV.
  const wav48 = makeWav(48000, 16)
  const dropFile = new File([new Uint8Array(wav48)], 'bass_48k.wav', { type: 'audio/wav' })
  Object.defineProperty(dropFile, 'arrayBuffer', { value: async () => wav48.buffer.slice(0) })
  const uploadInput = container.querySelector<HTMLInputElement>('input[aria-label="Upload sample files to card"]')!
  Object.defineProperty(uploadInput, 'files', { value: [dropFile], configurable: true })
  await act(async () => uploadInput.dispatchEvent(new Event('change', { bubbles: true })))

  expect(mock.files.has('AUDIO/bass_48k.wav')).toBe(true)
  expect(container.textContent).toContain('1 converted to 44.1 kHz 16-bit WAV')

  // Delete kick.wav shows confirmation mentioning .ot and project slot warning.
  const kickBtnAgain = [...container.querySelectorAll<HTMLButtonElement>('.samples-file-row')].find(btn => btn.textContent?.includes('kick.wav'))!
  await act(async () => kickBtnAgain.click())
  const deleteBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent === 'Delete from card')!
  await act(async () => deleteBtn.click())
  expect(container.textContent).toContain('Confirm delete')
  expect(container.textContent).toContain('kick.ot')
  expect(container.textContent).toContain('Warning: referenced in 1 project slot')

  const confirmDelete = [...container.querySelectorAll('button')].find(btn => btn.textContent === 'Confirm delete')!
  await act(async () => confirmDelete.click())
  expect(mock.files.has('AUDIO/kick.wav')).toBe(false)
  expect(mock.files.has('AUDIO/kick.ot')).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
})

it('previews individual samples directly from each row and bulk converts all unsupported samples', async () => {
  const mock = makeMockCardHandle()
  ;(window as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => mock.handle)
  const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())

  await act(async () => root.render(createElement(OctatrackSamples)))
  const openBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes('Open CF card'))!
  await act(async () => openBtn.click())

  // Play kick.wav directly from its row without opening the inspector.
  const playKick = container.querySelector<HTMLButtonElement>('button[aria-label="Play kick.wav"]')!
  await act(async () => playKick.click())
  expect(playSpy).toHaveBeenCalledTimes(1)
  expect(container.querySelector('button[aria-label="Stop kick.wav"]')).not.toBeNull()

  // Playing another row stops the first and revokes its object URL.
  const playSynth = container.querySelector<HTMLButtonElement>('button[aria-label="Play synth_48k.wav"]')!
  await act(async () => playSynth.click())
  expect(playSpy).toHaveBeenCalledTimes(2)
  expect(revokeURL).toHaveBeenCalledWith('blob:local-preview')
  expect(container.querySelector('button[aria-label="Stop synth_48k.wav"]')).not.toBeNull()
  expect(container.querySelector('button[aria-label="Play kick.wav"]')).not.toBeNull()

  // Clicking Stop stops playback cleanly.
  const stopSynth = container.querySelector<HTMLButtonElement>('button[aria-label="Stop synth_48k.wav"]')!
  await act(async () => stopSynth.click())
  expect(container.querySelector('button[aria-label="Play synth_48k.wav"]')).not.toBeNull()

  // Bulk convert all 2 unsupported samples (synth_48k.wav and Drums/hat_48k.wav).
  const bulkBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes('Convert all 2 to 16-bit WAV'))!
  await act(async () => bulkBtn.click())
  const confirmBulk = [...container.querySelectorAll('button')].find(btn => btn.textContent === 'Convert 2 samples')!
  await act(async () => confirmBulk.click())

  expect(container.textContent).toContain('Converted 2 samples to 44.1 kHz 16-bit WAV')
  expect(container.textContent).not.toContain('unsupported sample')
  expect(container.querySelector('.samples-bulk-bar')).toBeNull()
})

it('restores a saved CF card automatically when permission is granted, or offers one-click Reconnect on prompt', async () => {
  const mock = makeMockCardHandle()
  mock.handle.queryPermission = vi.fn(async () => 'granted' as const)
  ;(window as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => mock.handle)
  const loadSpy = vi.spyOn(cardModule, 'loadSavedCardSession').mockResolvedValue({
    handle: mock.handle,
    activeFolder: 'AUDIO/Drums',
    bitDepth: 24,
  })
  const clearSpy = vi.spyOn(cardModule, 'clearSavedCardSession').mockResolvedValue()

  await act(async () => root.render(createElement(OctatrackSamples)))
  expect(loadSpy).toHaveBeenCalledOnce()
  expect(container.textContent).toContain('Reconnected “OCTATRACK”')
  expect(container.textContent).toContain('hat_48k.wav')

  // Closing the card clears the saved session.
  const closeBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent === 'Close card')!
  await act(async () => closeBtn.click())
  expect(clearSpy).toHaveBeenCalledOnce()

  // When permission requires a user gesture ('prompt'), show one-click Reconnect button.
  await act(async () => root.unmount())
  root = createRoot(container)
  mock.handle.queryPermission = vi.fn(async () => 'prompt' as const)
  mock.handle.requestPermission = vi.fn(async () => 'granted' as const)
  await act(async () => root.render(createElement(OctatrackSamples)))
  const reconnectBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes('Reconnect “OCTATRACK”'))!
  expect(reconnectBtn).toBeDefined()
  await act(async () => reconnectBtn.click())
  expect(mock.handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' })
  expect(container.textContent).toContain('Reconnected “OCTATRACK”')
})

it('refuses deleting protected project and AUDIO folders in the UI while allowing sample subfolders', async () => {
  const mock = makeMockCardHandle()
  ;(window as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => mock.handle)

  await act(async () => root.render(createElement(OctatrackSamples)))
  const openBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes('Open CF card'))!
  await act(async () => openBtn.click())

  // Default active folder is AUDIO — Delete button must be disabled.
  const deleteAudioBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent === 'Delete “AUDIO”')!
  expect(deleteAudioBtn).toBeDefined()
  expect(deleteAudioBtn.disabled).toBe(true)
  expect(deleteAudioBtn.title).toMatch(/AUDIO pool/i)

  // Selecting Set01 (contains project.work) disables Delete.
  const projBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent?.includes('Set01'))!
  await act(async () => projBtn.click())
  const deleteProjBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent === 'Delete “Set01”')!
  expect(deleteProjBtn.disabled).toBe(true)
  expect(deleteProjBtn.title).toMatch(/project folder/i)

  // Selecting AUDIO/Drums allows Delete.
  const drumsBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent?.includes('Drums'))!
  await act(async () => drumsBtn.click())
  const deleteDrumsBtn = [...container.querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent === 'Delete “Drums”')!
  expect(deleteDrumsBtn.disabled).toBe(false)
})
