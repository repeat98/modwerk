import { describe, expect, it } from 'vitest'
import { encodePcmWav, inspectOctatrackAudio } from './octatrack-audio'
import {
  convertCardSampleInPlace,
  convertCardSamplesBulk,
  createFolderOnCard,
  deleteFolderOnCard,
  deleteSampleOnCard,
  folderDeleteProtectionReason,
  moveSampleOnCard,
  parseProjectSampleReferences,
  renameSampleOnCard,
  scanOctatrackCard,
  uploadFilesToCard,
  type CardDirectoryHandle,
  type CardFileHandle,
} from './octatrack-card'

type MockNode = { kind: 'file'; data: Uint8Array; lastModified: number } | { kind: 'directory'; children: Map<string, MockNode> }

function createMockCard(name: string, tree: Record<string, Uint8Array | string | Record<string, unknown>>): CardDirectoryHandle {
  function build(obj: Record<string, unknown>): Map<string, MockNode> {
    const map = new Map<string, MockNode>()
    for (const [key, value] of Object.entries(obj)) {
      if (value instanceof Uint8Array) {
        map.set(key, { kind: 'file', data: value, lastModified: 1700000000000 })
      } else if (typeof value === 'string') {
        map.set(key, { kind: 'file', data: new TextEncoder().encode(value), lastModified: 1700000000000 })
      } else if (value && typeof value === 'object') {
        map.set(key, { kind: 'directory', children: build(value as Record<string, unknown>) })
      }
    }
    return map
  }

  function findKey(map: Map<string, MockNode>, target: string): string | undefined {
    if (map.has(target)) return target
    const lower = target.toLowerCase()
    for (const key of map.keys()) {
      if (key.toLowerCase() === lower) return key
    }
    return undefined
  }

  function makeFileHandle(fileName: string, node: Extract<MockNode, { kind: 'file' }>): CardFileHandle {
    return {
      kind: 'file',
      name: fileName,
      async getFile() {
        const bytes = new Uint8Array(node.data)
        const file = new File([bytes], fileName, { lastModified: node.lastModified })
        // Polyfill arrayBuffer/text/slice for jsdom reliability.
        Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer.slice(0) })
        Object.defineProperty(file, 'text', { value: async () => new TextDecoder('utf-8').decode(bytes) })
        Object.defineProperty(file, 'slice', {
          value: (start = 0, end = bytes.length) => {
            const sub = bytes.slice(start, end)
            return { arrayBuffer: async () => sub.buffer.slice(0) } as unknown as Blob
          },
        })
        return file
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
            const total = chunks.reduce((sum, c) => sum + c.length, 0)
            const merged = new Uint8Array(total)
            let off = 0
            for (const c of chunks) { merged.set(c, off); off += c.length }
            node.data = merged
            node.lastModified = Date.now()
          },
        }
      },
    }
  }

  function makeDirHandle(dirName: string, children: Map<string, MockNode>): CardDirectoryHandle {
    return {
      kind: 'directory',
      name: dirName,
      async *entries() {
        for (const [entryName, node] of children.entries()) {
          yield [entryName, node.kind === 'directory' ? makeDirHandle(entryName, node.children) : makeFileHandle(entryName, node)]
        }
      },
      async getDirectoryHandle(childName, options) {
        const key = findKey(children, childName)
        if (key) {
          const existing = children.get(key)!
          if (existing.kind !== 'directory') throw new Error(`${childName} is not a directory`)
          return makeDirHandle(key, existing.children)
        }
        if (!options?.create) throw new Error(`Directory not found: ${childName}`)
        const created: Extract<MockNode, { kind: 'directory' }> = { kind: 'directory', children: new Map() }
        children.set(childName, created)
        return makeDirHandle(childName, created.children)
      },
      async getFileHandle(childName, options) {
        const key = findKey(children, childName)
        if (key) {
          const existing = children.get(key)!
          if (existing.kind !== 'file') throw new Error(`${childName} is not a file`)
          return makeFileHandle(key, existing)
        }
        if (!options?.create) throw new Error(`File not found: ${childName}`)
        const created: Extract<MockNode, { kind: 'file' }> = { kind: 'file', data: new Uint8Array(0), lastModified: Date.now() }
        children.set(childName, created)
        return makeFileHandle(childName, created)
      },
      async removeEntry(childName) {
        const key = findKey(children, childName)
        if (!key) throw new Error(`Entry not found: ${childName}`)
        children.delete(key)
      },
    }
  }

  return makeDirHandle(name, build(tree))
}

function makeWavBytes(sampleRate: number, bitDepth: 16 | 24 = 16): Uint8Array {
  const buf = new Float32Array(128)
  for (let i = 0; i < buf.length; i++) buf[i] = Math.sin(i * 0.2) * 0.4
  return encodePcmWav([buf], sampleRate, bitDepth)
}

function makeFileWithBytes(name: string, bytes: Uint8Array, type = 'audio/wav'): File {
  const file = new File([new Uint8Array(bytes)], name, { type })
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
  return file
}

describe('Octatrack CF card manager', () => {
  it('parses [SAMPLE] references from project.work and resolves relative paths', () => {
    const projectWork = [
      '[META]',
      'TYPE=OCTATRACK PROJECT',
      '[/META]',
      '[SAMPLE]',
      'TYPE=FLEX',
      'SLOT=003',
      'PATH=../AUDIO/Drums/kick.wav',
      '[/SAMPLE]',
      '[SAMPLE]',
      'TYPE=STATIC',
      'SLOT=012',
      'PATH=local_pad.wav',
      '[/SAMPLE]',
    ].join('\r\n')
    const refs = parseProjectSampleReferences('LIVE/TechnoSet', projectWork, 'project.work')
    expect(refs).toEqual([
      {
        resolvedPath: 'LIVE/AUDIO/Drums/kick.wav',
        ref: { project: 'LIVE/TechnoSet', slotType: 'FLEX', slot: 3, source: 'project.work' },
      },
      {
        resolvedPath: 'LIVE/TechnoSet/local_pad.wav',
        ref: { project: 'LIVE/TechnoSet', slotType: 'STATIC', slot: 12, source: 'project.work' },
      },
    ])
  })

  it('scans folders, ignores OS junk, pairs .ot files, badges incompatible files, and links project refs', async () => {
    const root = createMockCard('OCTATRACK', {
      '.DS_Store': 'junk',
      '.Spotlight-V100': { 'store': 'junk' },
      LIVE: {
        AUDIO: {
          Drums: {
            'kick.wav': makeWavBytes(44100, 16),
            'kick.ot': new Uint8Array(832),
            'snare_48k.wav': makeWavBytes(48000, 24),
            '._kick.wav': new Uint8Array(64),
          },
          EmptyFolder: {},
        },
        Set01: {
          'project.work': '[SAMPLE]\r\nTYPE=FLEX\r\nSLOT=001\r\nPATH=../AUDIO/Drums/kick.wav\r\n[/SAMPLE]\r\n',
        },
      },
    })

    const scan = await scanOctatrackCard(root)
    expect(scan.looksLikeOctatrackCard).toBe(true)
    expect(scan.projectCount).toBe(1)
    expect(scan.incompatibleCount).toBe(1)
    expect(scan.folders).toContain('LIVE/AUDIO/EmptyFolder')
    expect(scan.folders.some(f => f.includes('Spotlight'))).toBe(false)
    expect(scan.samples.map(s => s.path)).toEqual([
      'LIVE/AUDIO/Drums/kick.wav',
      'LIVE/AUDIO/Drums/snare_48k.wav',
    ])
    const kick = scan.samples[0]
    expect(kick.info.compatible).toBe(true)
    expect(kick.otPath).toBe('LIVE/AUDIO/Drums/kick.ot')
    expect(kick.references).toEqual([
      { project: 'LIVE/Set01', slotType: 'FLEX', slot: 1, source: 'project.work' },
    ])
    const snare = scan.samples[1]
    expect(snare.info.compatible).toBe(false)
    expect(snare.info.sampleRate).toBe(48000)
  })

  it('uploads mixed files, keeps compatible files untouched, converts 48 kHz WAVs, and avoids collisions', async () => {
    const root = createMockCard('OCTATRACK', {
      AUDIO: {
        'kick.wav': makeWavBytes(44100, 16),
      },
    })
    const compatBytes = makeWavBytes(44100, 24)
    const rate48Bytes = makeWavBytes(48000, 16)
    const summary = await uploadFilesToCard(root, 'AUDIO', [
      { file: makeFileWithBytes('kick.wav', compatBytes), relativeFolder: '' },
      { file: makeFileWithBytes('lead.wav', rate48Bytes), relativeFolder: 'Synths' },
      { file: new File(['hello'], 'readme.txt', { type: 'text/plain' }), relativeFolder: '' },
    ], { bitDepth: 16 })

    expect(summary.uploaded).toBe(2)
    expect(summary.passedThrough).toBe(1)
    expect(summary.converted).toBe(1)
    expect(summary.skipped).toBe(1)
    expect(summary.errors).toEqual([])

    const scan = await scanOctatrackCard(root)
    expect(scan.samples.map(s => s.path)).toEqual([
      'AUDIO/kick (2).wav',
      'AUDIO/kick.wav',
      'AUDIO/Synths/lead.wav',
    ])
    expect(scan.incompatibleCount).toBe(0)
    const lead = scan.samples.find(s => s.name === 'lead.wav')!
    expect(lead.info.sampleRate).toBe(44100)
    expect(lead.info.bitDepth).toBe(16)
    const kickCopy = scan.samples.find(s => s.name === 'kick (2).wav')!
    expect(kickCopy.info.bitDepth).toBe(24) // Passed through untouched
  })

  it('renames, moves, converts in place, and deletes samples alongside their paired .ot files', async () => {
    const root = createMockCard('OCTATRACK', {
      AUDIO: {
        'kick.wav': makeWavBytes(44100, 16),
        'kick.ot': new Uint8Array([1, 2, 3, 4]),
        'old_48k.wav': makeWavBytes(48000, 16),
      },
    })

    const created = await createFolderOnCard(root, 'AUDIO', 'Drums')
    expect(created).toBe('AUDIO/Drums')

    let scan = await scanOctatrackCard(root)
    let kick = scan.samples.find(s => s.name === 'kick.wav')!
    const renamed = await renameSampleOnCard(root, kick, 'bd_909', true)
    expect(renamed.path).toBe('AUDIO/bd_909.wav')
    expect(renamed.otPath).toBe('AUDIO/bd_909.ot')

    scan = await scanOctatrackCard(root)
    kick = scan.samples.find(s => s.name === 'bd_909.wav')!
    expect(kick.otPath).toBe('AUDIO/bd_909.ot')

    const moved = await moveSampleOnCard(root, kick, 'AUDIO/Drums', true)
    expect(moved.path).toBe('AUDIO/Drums/bd_909.wav')
    expect(moved.otPath).toBe('AUDIO/Drums/bd_909.ot')

    scan = await scanOctatrackCard(root)
    kick = scan.samples.find(s => s.path === 'AUDIO/Drums/bd_909.wav')!
    expect(kick.otPath).toBe('AUDIO/Drums/bd_909.ot')

    // Convert 48 kHz sample in place
    const old48 = scan.samples.find(s => s.name === 'old_48k.wav')!
    await convertCardSampleInPlace(root, old48, 24)
    scan = await scanOctatrackCard(root)
    const fixed = scan.samples.find(s => s.name === 'old_48k.wav')!
    expect(fixed.info.compatible).toBe(true)
    expect(fixed.info.sampleRate).toBe(44100)
    expect(fixed.info.bitDepth).toBe(24)
    const rawFixed = new Uint8Array(await (await fixed.handle!.getFile()).arrayBuffer())
    expect(inspectOctatrackAudio('old_48k.wav', rawFixed).compatible).toBe(true)

    // Delete sample + .ot sidecar, then empty folder
    await deleteSampleOnCard(root, kick, true)
    await deleteFolderOnCard(root, 'AUDIO/Drums')
    scan = await scanOctatrackCard(root)
    expect(scan.samples.map(s => s.path)).toEqual(['AUDIO/old_48k.wav'])
    expect(scan.folders).toEqual(['AUDIO'])
  })

  it('bulk converts unsupported samples and stops cleanly between files when cancelled', async () => {
    const root = createMockCard('OCTATRACK', {
      AUDIO: {
        'a_48k.wav': makeWavBytes(48000, 16),
        'b_48k.wav': makeWavBytes(48000, 24),
        'c_48k.wav': makeWavBytes(48000, 16),
        'ok_44k.wav': makeWavBytes(44100, 16),
      },
    })

    let scan = await scanOctatrackCard(root)
    const unsupported = scan.samples.filter(s => !s.info.compatible)
    expect(unsupported).toHaveLength(3)

    // Cancel after first file completes.
    let count = 0
    const partial = await convertCardSamplesBulk(root, unsupported, {
      bitDepth: 16,
      onProgress: () => { count++ },
      shouldCancel: () => count >= 1,
    })
    expect(partial.cancelled).toBe(true)
    expect(partial.converted).toBe(1)
    expect(partial.failed).toBe(0)

    // Now convert the remaining two without cancelling.
    scan = await scanOctatrackCard(root)
    const remaining = scan.samples.filter(s => !s.info.compatible)
    expect(remaining).toHaveLength(2)
    const done = await convertCardSamplesBulk(root, remaining, { bitDepth: 24 })
    expect(done.cancelled).toBe(false)
    expect(done.converted).toBe(2)
    expect(done.failed).toBe(0)

    scan = await scanOctatrackCard(root)
    expect(scan.incompatibleCount).toBe(0)
    expect(scan.samples.find(s => s.name === 'b_48k.wav')?.info.bitDepth).toBe(24)
  })

  it('refuses deleting project folders, folders containing projects, Set folders, and AUDIO pools', async () => {
    const root = createMockCard('OCTATRACK', {
      LIVE_SET: {
        AUDIO: {
          Drums: {
            'kick.wav': makeWavBytes(44100, 16),
          },
        },
        PROJ1: {
          'project.work': '[SAMPLE]\nTYPE=FLEX\nSLOT=001\nPATH=../AUDIO/Drums/kick.wav\n[/SAMPLE]\n',
        },
      },
      EMPTY_SET: {
        AUDIO: {},
      },
      AUDIO: {
        Scratch: {},
      },
    })

    const scan = await scanOctatrackCard(root)
    expect(scan.projectFolders).toEqual(['LIVE_SET/PROJ1'])

    // Project folder itself
    expect(folderDeleteProtectionReason('LIVE_SET/PROJ1', scan)).toMatch(/project folder/i)
    await expect(deleteFolderOnCard(root, 'LIVE_SET/PROJ1', scan)).rejects.toThrow(/project folder/i)

    // Set folder containing a project
    expect(folderDeleteProtectionReason('LIVE_SET', scan)).toMatch(/contains Octatrack project.*LIVE_SET\/PROJ1/i)
    await expect(deleteFolderOnCard(root, 'LIVE_SET', scan)).rejects.toThrow(/contains Octatrack project/i)

    // Set folder without projects yet (has AUDIO child)
    expect(folderDeleteProtectionReason('EMPTY_SET', scan)).toMatch(/Set folder/i)
    await expect(deleteFolderOnCard(root, 'EMPTY_SET', scan)).rejects.toThrow(/Set folder/i)

    // Set AUDIO pool and top-level AUDIO pool
    expect(folderDeleteProtectionReason('LIVE_SET/AUDIO', scan)).toMatch(/AUDIO pool/i)
    expect(folderDeleteProtectionReason('EMPTY_SET/AUDIO', scan)).toMatch(/AUDIO pool/i)
    expect(folderDeleteProtectionReason('AUDIO', scan)).toMatch(/AUDIO pool/i)
    await expect(deleteFolderOnCard(root, 'LIVE_SET/AUDIO', scan)).rejects.toThrow(/AUDIO pool/i)

    // Regular sample subfolders inside AUDIO remain deletable
    expect(folderDeleteProtectionReason('LIVE_SET/AUDIO/Drums', scan)).toBeUndefined()
    expect(folderDeleteProtectionReason('AUDIO/Scratch', scan)).toBeUndefined()
    await deleteFolderOnCard(root, 'AUDIO/Scratch', scan)

    const after = await scanOctatrackCard(root)
    expect(after.folders).not.toContain('AUDIO/Scratch')
    expect(after.projectFolders).toEqual(['LIVE_SET/PROJ1'])
  })
})
