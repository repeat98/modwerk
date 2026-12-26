/**
 * Browser-side Octatrack CF card filesystem manager (File System Access API).
 *
 * Works when the Octatrack MK1/MK2 is mounted via USB DISK MODE or a CF card reader:
 * - Scans folders, audio files, paired `.ot` sidecars, and `project.work`/`project.strd` slot references
 * - Inspects only file headers during scan for fast compatibility badging
 * - Supports drag-and-drop upload (files & folders) with automatic 44.1 kHz WAV conversion
 * - Supports creating folders, renaming, moving (keeping `.ot` files paired), deleting, and in-place conversion
 */

import {
  inspectOctatrackAudio,
  isAudioFileName,
  otSidecarName,
  prepareSampleForOctatrack,
  sanitizeFatName,
  type OctatrackAudioInfo,
  type TargetBitDepth,
} from './octatrack-audio'

export type CardWritableStream = {
  write(data: Uint8Array | ArrayBuffer | Blob | string): Promise<void>
  close(): Promise<void>
  abort?(reason?: unknown): Promise<void>
}

export type CardFileHandle = {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<CardWritableStream>
}

export type CardPermissionState = 'granted' | 'denied' | 'prompt'

export type CardDirectoryHandle = {
  kind: 'directory'
  name: string
  entries(): AsyncIterable<[string, CardFileHandle | CardDirectoryHandle]>
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<CardDirectoryHandle>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<CardFileHandle>
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<CardPermissionState>
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<CardPermissionState>
}

export type SavedCardSession = {
  handle: CardDirectoryHandle
  activeFolder?: string
  bitDepth?: TargetBitDepth
  cachedScan?: CachedCardScan
}

export type SampleProjectRef = {
  project: string
  slotType: 'FLEX' | 'STATIC' | string
  slot: number
  source: 'project.work' | 'project.strd'
}

export type CardSample = {
  path: string
  folder: string
  name: string
  size: number
  lastModified: number
  handle?: CardFileHandle
  otPath?: string
  otName?: string
  info: OctatrackAudioInfo
  references: SampleProjectRef[]
}

export type CachedCardSample = Omit<CardSample, 'handle'>

export type CachedCardScan = Omit<CardScanResult, 'samples'> & {
  samples: CachedCardSample[]
}

export type CardScanResult = {
  rootName: string
  folders: string[]
  projectFolders: string[]
  samples: CardSample[]
  looksLikeOctatrackCard: boolean
  projectCount: number
  totalBytes: number
  incompatibleCount: number
}

export type DroppedInputFile = {
  file: File
  relativeFolder: string
}

export type UploadProgress = {
  completed: number
  total: number
  currentName: string
}

export type UploadSummary = {
  uploaded: number
  converted: number
  passedThrough: number
  skipped: number
  errors: string[]
  lastUploadedPath?: string
  addedSamples: CardSample[]
  addedFolders: string[]
}

export type BulkConvertSummary = {
  converted: number
  failed: number
  cancelled: boolean
  errors: string[]
  lastConvertedPath?: string
  updatedSamples: { oldPath: string; sample: CardSample }[]
}

const FAST_HEADER_BYTES = 4096
const HEADER_SLICE_BYTES = 65536
const SCAN_CONCURRENCY = 16
const HEADER_INSPECTABLE_EXT = /\.(wav|wave|aif|aiff|aifc)$/i
const CARD_DB_NAME = 'modwerk-octatrack-samples'
const CARD_STORE_NAME = 'card-session'
const CARD_SESSION_KEY = 'last-card'

function openCardDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(CARD_DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(CARD_STORE_NAME)) {
          db.createObjectStore(CARD_STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function loadSavedCardSession(): Promise<SavedCardSession | null> {
  const db = await openCardDb()
  if (!db) return null
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CARD_STORE_NAME, 'readonly')
      const req = tx.objectStore(CARD_STORE_NAME).get(CARD_SESSION_KEY)
      req.onsuccess = () => {
        const value = req.result as SavedCardSession | undefined
        resolve(value && value.handle && value.handle.kind === 'directory' ? value : null)
      }
      req.onerror = () => resolve(null)
      tx.oncomplete = () => db.close()
      tx.onerror = () => { db.close(); resolve(null) }
    } catch {
      db.close()
      resolve(null)
    }
  })
}

export async function saveCardSession(session: SavedCardSession): Promise<void> {
  const db = await openCardDb()
  if (!db) return
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CARD_STORE_NAME, 'readwrite')
      tx.objectStore(CARD_STORE_NAME).put(session, CARD_SESSION_KEY)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => { db.close(); resolve() }
    } catch {
      db.close()
      resolve()
    }
  })
}

export async function clearSavedCardSession(): Promise<void> {
  const db = await openCardDb()
  if (!db) return
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CARD_STORE_NAME, 'readwrite')
      tx.objectStore(CARD_STORE_NAME).delete(CARD_SESSION_KEY)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => { db.close(); resolve() }
    } catch {
      db.close()
      resolve()
    }
  })
}

export async function queryCardPermission(handle: CardDirectoryHandle): Promise<CardPermissionState> {
  if (typeof handle.queryPermission !== 'function') return 'granted'
  try {
    return await handle.queryPermission({ mode: 'readwrite' })
  } catch {
    return 'prompt'
  }
}

export async function requestCardPermission(handle: CardDirectoryHandle): Promise<CardPermissionState> {
  if (typeof handle.requestPermission !== 'function') return 'granted'
  try {
    return await handle.requestPermission({ mode: 'readwrite' })
  } catch {
    return 'denied'
  }
}
const IGNORED_NAMES = new Set([
  '.ds_store',
  '.spotlight-v100',
  '.trashes',
  '.fseventsd',
  '.temporaryitems',
  'system volume information',
  '$recycle.bin',
  'thumbs.db',
])

export function supportsCardAccess(): boolean {
  return typeof window !== 'undefined' && typeof (window as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

export async function pickCardDirectory(): Promise<CardDirectoryHandle> {
  const picker = (window as {
    showDirectoryPicker?: (options?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<CardDirectoryHandle>
  }).showDirectoryPicker
  if (!picker) throw new Error('This browser does not support direct folder access. Open Modwerk in Chrome or Edge.')
  return picker({ id: 'octatrack-cf-card', mode: 'readwrite' })
}

export function normalizeCardPath(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/')
  const out: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

export function parentFolderOf(path: string): string {
  const idx = path.lastIndexOf('/')
  return idx >= 0 ? path.slice(0, idx) : ''
}

export function baseNameOf(path: string): string {
  const idx = path.lastIndexOf('/')
  return idx >= 0 ? path.slice(idx + 1) : path
}

export function joinCardPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name
}

function isIgnoredEntry(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.startsWith('._') || IGNORED_NAMES.has(lower)
}

/**
 * Parse `[SAMPLE]...[/SAMPLE]` blocks from an Octatrack `project.work` or `project.strd` file
 * and resolve each `PATH=` relative to the project folder.
 */
export function parseProjectSampleReferences(
  projectFolder: string,
  text: string,
  source: 'project.work' | 'project.strd',
): { resolvedPath: string; ref: SampleProjectRef }[] {
  const results: { resolvedPath: string; ref: SampleProjectRef }[] = []
  const projectLabel = projectFolder || 'Root project'
  const pattern = /\[SAMPLE\]([\s\S]*?)\[\/SAMPLE\]/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    const body = match[1]
    const pathMatch = /^PATH=(.+)$/im.exec(body)
    const rawPath = pathMatch?.[1]?.trim()
    if (!rawPath) continue
    const typeMatch = /^TYPE=(.+)$/im.exec(body)
    const slotMatch = /^SLOT=(\d+)$/im.exec(body)
    const slotType = (typeMatch?.[1]?.trim().toUpperCase() || 'SAMPLE')
    const slot = slotMatch ? Number.parseInt(slotMatch[1], 10) : 0
    const normalizedRaw = rawPath.replace(/\\/g, '/')
    const resolvedPath = normalizedRaw.startsWith('/')
      ? normalizeCardPath(normalizedRaw)
      : normalizeCardPath(projectFolder ? `${projectFolder}/${normalizedRaw}` : normalizedRaw)
    if (!resolvedPath) continue
    results.push({
      resolvedPath,
      ref: { project: projectLabel, slotType, slot, source },
    })
  }
  return results
}

async function readHeaderSlice(file: File, limit: number): Promise<Uint8Array> {
  const slice = file.slice(0, limit)
  if (typeof slice.arrayBuffer === 'function') {
    return new Uint8Array(await slice.arrayBuffer())
  }
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer()).subarray(0, limit)
  }
  return new Uint8Array(0)
}

async function inspectCardFileHeader(name: string, file: File) {
  if (!HEADER_INSPECTABLE_EXT.test(name)) {
    return inspectOctatrackAudio(name, new Uint8Array(0))
  }
  const fast = await readHeaderSlice(file, FAST_HEADER_BYTES)
  const info = inspectOctatrackAudio(name, fast)
  if (info.container !== 'other' && info.durationSec !== undefined) return info
  if (file.size <= FAST_HEADER_BYTES) return info
  const wide = await readHeaderSlice(file, HEADER_SLICE_BYTES)
  return inspectOctatrackAudio(name, wide)
}

async function readFullBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer())
  }
  return new Uint8Array(await new Response(file).arrayBuffer())
}

async function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new TextDecoder('iso-8859-1').decode(await readFullBytes(file))
}

export function serializeCardScan(scan: CardScanResult): CachedCardScan {
  return {
    rootName: scan.rootName,
    folders: scan.folders,
    projectFolders: scan.projectFolders,
    looksLikeOctatrackCard: scan.looksLikeOctatrackCard,
    projectCount: scan.projectCount,
    totalBytes: scan.totalBytes,
    incompatibleCount: scan.incompatibleCount,
    samples: scan.samples.map(sample => ({
      path: sample.path,
      folder: sample.folder,
      name: sample.name,
      size: sample.size,
      lastModified: sample.lastModified,
      otPath: sample.otPath,
      otName: sample.otName,
      info: sample.info,
      references: sample.references,
    })),
  }
}

export async function getCardSampleFile(root: CardDirectoryHandle, sample: Pick<CardSample, 'folder' | 'name' | 'handle'>): Promise<File> {
  if (sample.handle) return sample.handle.getFile()
  const dir = await resolveDirectory(root, sample.folder)
  const handle = await dir.getFileHandle(sample.name)
  return handle.getFile()
}

/**
 * Recursively scan a mounted Octatrack CF card (or Set/AUDIO subfolder).
 * When `previous` is provided, files whose `(path, size, lastModified)` match
 * reuse their cached header inspection without reading audio bytes over USB.
 */
export async function scanOctatrackCard(root: CardDirectoryHandle, previous?: Pick<CardScanResult, 'samples'> | null): Promise<CardScanResult> {
  const prevByPath = new Map<string, CardSample>()
  if (previous) {
    for (const item of previous.samples) prevByPath.set(item.path, item)
  }
  const folders: string[] = []
  const rawAudio: { path: string; folder: string; name: string; handle: CardFileHandle }[] = []
  const otByLowerPath = new Map<string, { path: string; name: string }>()
  const projectFiles: { folder: string; source: 'project.work' | 'project.strd'; handle: CardFileHandle }[] = []
  const projectFolders = new Set<string>()
  let looksLikeOctatrackCard = root.name.toUpperCase() === 'AUDIO'

  async function walk(dir: CardDirectoryHandle, prefix: string): Promise<void> {
    for await (const [name, handle] of dir.entries()) {
      if (isIgnoredEntry(name)) continue
      const fullPath = joinCardPath(prefix, name)
      const lower = name.toLowerCase()
      if (handle.kind === 'directory') {
        if (lower === 'audio' || lower === 'presets') looksLikeOctatrackCard = true
        folders.push(fullPath)
        await walk(handle, fullPath)
      } else {
        if (lower === 'modwerk0.set' || lower === 'modwerk1.set' || lower === 'octamod.log') {
          looksLikeOctatrackCard = true
        } else if (lower === 'project.work' || lower === 'project.strd') {
          looksLikeOctatrackCard = true
          projectFolders.add(prefix)
          projectFiles.push({ folder: prefix, source: lower as 'project.work' | 'project.strd', handle })
        } else if (lower.endsWith('.ot')) {
          otByLowerPath.set(fullPath.toLowerCase(), { path: fullPath, name })
        } else if (isAudioFileName(name)) {
          rawAudio.push({ path: fullPath, folder: prefix, name, handle })
        }
      }
    }
  }

  await walk(root, '')

  // Parse project files to build sample reference index.
  const refsByLowerPath = new Map<string, SampleProjectRef[]>()
  for (const project of projectFiles) {
    try {
      const file = await project.handle.getFile()
      const text = await readText(file)
      const parsed = parseProjectSampleReferences(project.folder, text, project.source)
      for (const { resolvedPath, ref } of parsed) {
        const key = resolvedPath.toLowerCase()
        const existing = refsByLowerPath.get(key) ?? []
        const duplicate = existing.some(item =>
          item.project === ref.project && item.slotType === ref.slotType && item.slot === ref.slot,
        )
        if (!duplicate) {
          existing.push(ref)
          refsByLowerPath.set(key, existing)
        }
      }
    } catch {
      // Skip unreadable project files without breaking the scan.
    }
  }

  // Inspect audio headers in bounded concurrent batches (reusing cached info for unchanged files).
  let totalBytes = 0
  let incompatibleCount = 0
  const samples: CardSample[] = []
  for (let start = 0; start < rawAudio.length; start += SCAN_CONCURRENCY) {
    const batch = rawAudio.slice(start, start + SCAN_CONCURRENCY)
    const results = await Promise.all(batch.map(async entry => {
      try {
        const file = await entry.handle.getFile()
        const cached = prevByPath.get(entry.path)
        const info = cached && cached.info.compatible && cached.size === file.size && cached.lastModified === file.lastModified
          ? cached.info
          : await inspectCardFileHeader(entry.name, file)
        const expectedOtPath = joinCardPath(entry.folder, otSidecarName(entry.name))
        const pairedOt = otByLowerPath.get(expectedOtPath.toLowerCase())
        return {
          path: entry.path,
          folder: entry.folder,
          name: entry.name,
          size: file.size,
          lastModified: file.lastModified,
          handle: entry.handle,
          otPath: pairedOt?.path,
          otName: pairedOt?.name,
          info,
          references: refsByLowerPath.get(entry.path.toLowerCase()) ?? [],
        } satisfies CardSample
      } catch {
        return undefined
      }
    }))
    for (const item of results) {
      if (!item) continue
      if (!item.info.compatible) incompatibleCount++
      totalBytes += item.size
      samples.push(item)
    }
  }

  folders.sort((a, b) => a.localeCompare(b))
  samples.sort((a, b) => a.path.localeCompare(b.path))
  const sortedProjectFolders = [...projectFolders].sort((a, b) => a.localeCompare(b))
  return {
    rootName: root.name,
    folders,
    projectFolders: sortedProjectFolders,
    samples,
    looksLikeOctatrackCard,
    projectCount: sortedProjectFolders.length,
    totalBytes,
    incompatibleCount,
  }
}

export async function resolveDirectory(
  root: CardDirectoryHandle,
  folderPath: string,
  create = false,
): Promise<CardDirectoryHandle> {
  const normalized = normalizeCardPath(folderPath)
  if (!normalized) return root
  let current = root
  for (const segment of normalized.split('/')) {
    current = await current.getDirectoryHandle(segment, { create })
  }
  return current
}

async function listEntryNames(dir: CardDirectoryHandle): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  for await (const [name] of dir.entries()) {
    names.set(name.toLowerCase(), name)
  }
  return names
}

export async function uniqueFileNameInDir(dir: CardDirectoryHandle, desiredName: string): Promise<string> {
  const existing = await listEntryNames(dir)
  if (!existing.has(desiredName.toLowerCase())) return desiredName
  const dot = desiredName.lastIndexOf('.')
  const stem = dot > 0 ? desiredName.slice(0, dot) : desiredName
  const ext = dot > 0 ? desiredName.slice(dot) : ''
  for (let i = 2; i < 1000; i++) {
    const candidate = `${stem} (${i})${ext}`
    if (!existing.has(candidate.toLowerCase())) return candidate
  }
  return `${stem}-${Date.now()}${ext}`
}

export async function writeBytesToDir(dir: CardDirectoryHandle, fileName: string, bytes: Uint8Array): Promise<CardFileHandle> {
  const handle = await dir.getFileHandle(fileName, { create: true })
  const writable = await handle.createWritable()
  try {
    await writable.write(bytes)
    await writable.close()
  } catch (error) {
    await writable.abort?.(error).catch(() => {})
    throw error
  }
  return handle
}

export async function createFolderOnCard(root: CardDirectoryHandle, parentFolder: string, name: string): Promise<string> {
  const safe = sanitizeFatName(name)
  if (!safe || safe === '.' || safe === '..') throw new Error('Enter a valid folder name.')
  const parent = await resolveDirectory(root, parentFolder, true)
  const existing = await listEntryNames(parent)
  if (existing.has(safe.toLowerCase())) {
    throw new Error(`A file or folder named “${safe}” already exists here.`)
  }
  await parent.getDirectoryHandle(safe, { create: true })
  return joinCardPath(normalizeCardPath(parentFolder), safe)
}

export function folderDeleteProtectionReason(
  folderPath: string,
  scan: { folders: string[]; projectFolders?: string[] },
): string | undefined {
  const normalized = normalizeCardPath(folderPath)
  if (!normalized) return 'Cannot delete the card root folder.'
  const lower = normalized.toLowerCase()
  const prefixLower = `${lower}/`
  const projects = (scan.projectFolders ?? []).map(normalizeCardPath).filter(Boolean)

  if (projects.some(project => project.toLowerCase() === lower)) {
    return `Cannot delete “${normalized}” because it is an Octatrack project folder.`
  }

  const containedProjects = projects.filter(project => project.toLowerCase().startsWith(prefixLower))
  if (containedProjects.length > 0) {
    return `Cannot delete “${normalized}” because it contains Octatrack project${containedProjects.length === 1 ? '' : 's'} (${containedProjects.join(', ')}).`
  }

  const hasAudioChild = scan.folders.some(folder => {
    const candidate = normalizeCardPath(folder)
    return parentFolderOf(candidate).toLowerCase() === lower && baseNameOf(candidate).toUpperCase() === 'AUDIO'
  })
  if (hasAudioChild) {
    return `Cannot delete “${normalized}” because it is an Octatrack Set folder.`
  }

  const segments = normalized.split('/')
  if (segments.length <= 2 && baseNameOf(normalized).toUpperCase() === 'AUDIO') {
    return `Cannot delete “${normalized}” because it is an Octatrack AUDIO pool folder.`
  }

  return undefined
}

export async function deleteFolderOnCard(
  root: CardDirectoryHandle,
  folderPath: string,
  protection?: { folders: string[]; projectFolders?: string[] },
): Promise<void> {
  const normalized = normalizeCardPath(folderPath)
  if (!normalized) throw new Error('Cannot delete the card root folder.')
  if (protection) {
    const blocked = folderDeleteProtectionReason(normalized, protection)
    if (blocked) throw new Error(blocked)
  }
  const parent = await resolveDirectory(root, parentFolderOf(normalized))
  await parent.removeEntry(baseNameOf(normalized), { recursive: true })
}

export async function deleteSampleOnCard(
  root: CardDirectoryHandle,
  sample: Pick<CardSample, 'folder' | 'name' | 'otName'>,
  includeOt = true,
): Promise<void> {
  const dir = await resolveDirectory(root, sample.folder)
  await dir.removeEntry(sample.name)
  if (includeOt && sample.otName) {
    try {
      await dir.removeEntry(sample.otName)
    } catch {
      // Ignore if sidecar was already removed.
    }
  }
}

async function moveFileBetweenDirs(
  srcDir: CardDirectoryHandle,
  srcName: string,
  dstDir: CardDirectoryHandle,
  dstName: string,
  sameDirectory: boolean,
): Promise<CardFileHandle> {
  const srcHandle = await srcDir.getFileHandle(srcName)
  const bytes = await readFullBytes(await srcHandle.getFile())
  if (sameDirectory && srcName.toLowerCase() === dstName.toLowerCase()) {
    if (srcName === dstName) return srcHandle
    // Case-only rename on FAT32: move through a temporary name so we don't clobber ourselves.
    const tmpName = await uniqueFileNameInDir(srcDir, `${srcName}.mwtmp`)
    await writeBytesToDir(srcDir, tmpName, bytes)
    await srcDir.removeEntry(srcName)
    const finalHandle = await writeBytesToDir(dstDir, dstName, bytes)
    await srcDir.removeEntry(tmpName)
    return finalHandle
  }
  const finalHandle = await writeBytesToDir(dstDir, dstName, bytes)
  await srcDir.removeEntry(srcName)
  return finalHandle
}

export async function renameSampleOnCard(
  root: CardDirectoryHandle,
  sample: CardSample,
  requestedName: string,
  includeOt = true,
): Promise<CardSample> {
  let safe = sanitizeFatName(requestedName)
  if (!safe) throw new Error('Enter a valid file name.')
  const oldDot = sample.name.lastIndexOf('.')
  const oldExt = oldDot > 0 ? sample.name.slice(oldDot) : ''
  if (!safe.includes('.') && oldExt) safe += oldExt
  if (safe === sample.name) return sample

  const dir = await resolveDirectory(root, sample.folder)
  const existing = await listEntryNames(dir)
  if (safe.toLowerCase() !== sample.name.toLowerCase() && existing.has(safe.toLowerCase())) {
    throw new Error(`“${safe}” already exists in this folder.`)
  }
  const newHandle = await moveFileBetweenDirs(dir, sample.name, dir, safe, true)
  let nextOtName = sample.otName
  let nextOtPath = sample.otPath
  if (includeOt && sample.otName) {
    const newOt = otSidecarName(safe)
    if (newOt !== sample.otName) {
      try {
        await moveFileBetweenDirs(dir, sample.otName, dir, newOt, true)
        nextOtName = newOt
        nextOtPath = joinCardPath(sample.folder, newOt)
      } catch {
        // Don't fail the audio rename if sidecar couldn't be renamed.
      }
    }
  }
  const nextPath = joinCardPath(sample.folder, safe)
  return {
    ...sample,
    path: nextPath,
    name: safe,
    handle: newHandle,
    otName: nextOtName,
    otPath: nextOtPath,
    references: nextPath.toLowerCase() === sample.path.toLowerCase() ? sample.references : [],
  }
}

export async function moveSampleOnCard(
  root: CardDirectoryHandle,
  sample: CardSample,
  targetFolder: string,
  includeOt = true,
): Promise<CardSample> {
  const srcFolder = normalizeCardPath(sample.folder)
  const dstFolder = normalizeCardPath(targetFolder)
  if (srcFolder === dstFolder) return sample
  const srcDir = await resolveDirectory(root, srcFolder)
  const dstDir = await resolveDirectory(root, dstFolder, true)
  const finalName = await uniqueFileNameInDir(dstDir, sample.name)
  const newHandle = await moveFileBetweenDirs(srcDir, sample.name, dstDir, finalName, false)
  let nextOtName = sample.otName
  let nextOtPath = sample.otPath
  if (includeOt && sample.otName) {
    const targetOt = otSidecarName(finalName)
    try {
      await moveFileBetweenDirs(srcDir, sample.otName, dstDir, targetOt, false)
      nextOtName = targetOt
      nextOtPath = joinCardPath(dstFolder, targetOt)
    } catch {
      nextOtName = undefined
      nextOtPath = undefined
    }
  }
  return {
    ...sample,
    path: joinCardPath(dstFolder, finalName),
    folder: dstFolder,
    name: finalName,
    handle: newHandle,
    otName: nextOtName,
    otPath: nextOtPath,
    references: [],
  }
}

export async function convertCardSampleInPlace(
  root: CardDirectoryHandle,
  sample: CardSample,
  bitDepth: TargetBitDepth,
): Promise<CardSample> {
  const dir = await resolveDirectory(root, sample.folder)
  const raw = await readFullBytes(await getCardSampleFile(root, sample))
  const prepared = await prepareSampleForOctatrack(sample.name, raw, { bitDepth, forceConvert: true })
  const sameFile = prepared.fileName.toLowerCase() === sample.name.toLowerCase()
  const targetName = sameFile ? sample.name : await uniqueFileNameInDir(dir, prepared.fileName)
  const newHandle = await writeBytesToDir(dir, targetName, prepared.bytes)
  let nextOtName = sample.otName
  let nextOtPath = sample.otPath
  if (!sameFile) {
    await dir.removeEntry(sample.name)
    if (sample.otName) {
      const targetOt = otSidecarName(targetName)
      if (targetOt.toLowerCase() !== sample.otName.toLowerCase()) {
        try {
          await moveFileBetweenDirs(dir, sample.otName, dir, targetOt, true)
          nextOtName = targetOt
          nextOtPath = joinCardPath(sample.folder, targetOt)
        } catch {
          // Ignore sidecar errors.
        }
      }
    }
  }
  const nextPath = joinCardPath(sample.folder, targetName)
  return {
    ...sample,
    path: nextPath,
    name: targetName,
    size: prepared.bytes.byteLength,
    lastModified: Date.now(),
    handle: newHandle,
    otName: nextOtName,
    otPath: nextOtPath,
    info: prepared.info,
    references: sameFile ? sample.references : [],
  }
}

export async function convertCardSamplesBulk(
  root: CardDirectoryHandle,
  samples: CardSample[],
  options: {
    bitDepth: TargetBitDepth
    onProgress?: (progress: UploadProgress) => void
    onConverted?: (oldPath: string, updated: CardSample) => void
    shouldCancel?: () => boolean
  },
): Promise<BulkConvertSummary> {
  const summary: BulkConvertSummary = {
    converted: 0,
    failed: 0,
    cancelled: false,
    errors: [],
    updatedSamples: [],
  }
  for (let i = 0; i < samples.length; i++) {
    if (options.shouldCancel?.()) {
      summary.cancelled = true
      break
    }
    const sample = samples[i]
    options.onProgress?.({ completed: i, total: samples.length, currentName: sample.name })
    try {
      const updated = await convertCardSampleInPlace(root, sample, options.bitDepth)
      summary.converted++
      summary.lastConvertedPath = updated.path
      summary.updatedSamples.push({ oldPath: sample.path, sample: updated })
      options.onConverted?.(sample.path, updated)
    } catch (error) {
      summary.failed++
      const reason = error instanceof Error ? error.message : 'Could not convert file.'
      summary.errors.push(`${sample.name}: ${reason}`)
    }
  }
  options.onProgress?.({ completed: summary.converted + summary.failed, total: samples.length, currentName: '' })
  return summary
}

export async function uploadFilesToCard(
  root: CardDirectoryHandle,
  targetFolder: string,
  inputs: DroppedInputFile[],
  options: {
    bitDepth: TargetBitDepth
    onProgress?: (progress: UploadProgress) => void
  },
): Promise<UploadSummary> {
  const summary: UploadSummary = {
    uploaded: 0,
    converted: 0,
    passedThrough: 0,
    skipped: 0,
    errors: [],
    addedSamples: [],
    addedFolders: [],
  }
  const audioInputs = inputs.filter(item => item.file.type.startsWith('audio/') || isAudioFileName(item.file.name))
  summary.skipped = inputs.length - audioInputs.length

  const baseTarget = normalizeCardPath(targetFolder)
  const seenFolders = new Set<string>()
  for (let i = 0; i < audioInputs.length; i++) {
    const { file, relativeFolder } = audioInputs[i]
    options.onProgress?.({ completed: i, total: audioInputs.length, currentName: file.name })
    try {
      const bytes = await readFullBytes(file)
      const prepared = await prepareSampleForOctatrack(file.name, bytes, { bitDepth: options.bitDepth })
      const destFolder = normalizeCardPath(joinCardPath(baseTarget, relativeFolder))
      const dir = await resolveDirectory(root, destFolder, true)
      const finalName = await uniqueFileNameInDir(dir, prepared.fileName)
      const handle = await writeBytesToDir(dir, finalName, prepared.bytes)
      const fullPath = joinCardPath(destFolder, finalName)
      if (destFolder) {
        let cur = destFolder
        while (cur && !seenFolders.has(cur)) {
          seenFolders.add(cur)
          summary.addedFolders.push(cur)
          cur = parentFolderOf(cur)
        }
      }
      summary.addedSamples.push({
        path: fullPath,
        folder: destFolder,
        name: finalName,
        size: prepared.bytes.byteLength,
        lastModified: Date.now(),
        handle,
        info: prepared.info,
        references: [],
      })
      summary.uploaded++
      if (prepared.converted) summary.converted++
      else summary.passedThrough++
      summary.lastUploadedPath = fullPath
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not write file.'
      summary.errors.push(`${file.name}: ${reason}`)
    }
  }
  options.onProgress?.({ completed: audioInputs.length, total: audioInputs.length, currentName: '' })
  return summary
}

type WebkitEntry = {
  isFile: boolean
  isDirectory: boolean
  name: string
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void
  createReader?: () => {
    readEntries: (success: (entries: WebkitEntry[]) => void, error?: (err: unknown) => void) => void
  }
}

async function readEntryFiles(entry: WebkitEntry, folderPath: string): Promise<DroppedInputFile[]> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject))
    return [{ file, relativeFolder: folderPath }]
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader()
    const children: WebkitEntry[] = []
    while (true) {
      const batch = await new Promise<WebkitEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
      if (batch.length === 0) break
      children.push(...batch)
    }
    const nextFolder = joinCardPath(folderPath, sanitizeFatName(entry.name))
    const nested: DroppedInputFile[] = []
    for (const child of children) {
      nested.push(...await readEntryFiles(child, nextFolder))
    }
    return nested
  }
  return []
}

/**
 * Extract files (including recursively dropped folders via webkitGetAsEntry) from a browser DragEvent DataTransfer.
 */
export async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<DroppedInputFile[]> {
  const items = dataTransfer.items ? [...dataTransfer.items] : []
  const entries: WebkitEntry[] = []
  for (const item of items) {
    const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null }).webkitGetAsEntry
    if (typeof getter === 'function') {
      const entry = getter.call(item)
      if (entry) entries.push(entry)
    }
  }
  if (entries.length > 0) {
    const out: DroppedInputFile[] = []
    for (const entry of entries) {
      out.push(...await readEntryFiles(entry, ''))
    }
    return out
  }
  return [...dataTransfer.files].map(file => {
    const rel = file.webkitRelativePath ? parentFolderOf(normalizeCardPath(file.webkitRelativePath)) : ''
    return { file, relativeFolder: rel }
  })
}

export function inputsFromFileList(files: Iterable<File>): DroppedInputFile[] {
  return [...files].map(file => {
    const rel = file.webkitRelativePath ? parentFolderOf(normalizeCardPath(file.webkitRelativePath)) : ''
    return { file, relativeFolder: rel }
  })
}
