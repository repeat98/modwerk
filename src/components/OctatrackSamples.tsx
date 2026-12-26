import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  formatAudioSpec,
  inspectOctatrackAudio,
  type OctatrackAudioInfo,
  type TargetBitDepth,
} from '../config/octatrack-audio'
import {
  baseNameOf,
  clearSavedCardSession,
  collectDroppedFiles,
  convertCardSampleInPlace,
  convertCardSamplesBulk,
  createFolderOnCard,
  deleteFolderOnCard,
  deleteSampleOnCard,
  folderDeleteProtectionReason,
  getCardSampleFile,
  inputsFromFileList,
  loadSavedCardSession,
  moveSampleOnCard,
  parentFolderOf,
  pickCardDirectory,
  queryCardPermission,
  renameSampleOnCard,
  requestCardPermission,
  saveCardSession,
  scanOctatrackCard,
  serializeCardScan,
  supportsCardAccess,
  uploadFilesToCard,
  type CardDirectoryHandle,
  type CardSample,
  type CardScanResult,
  type DroppedInputFile,
  type SavedCardSession,
  type UploadProgress,
} from '../config/octatrack-card'
import { localSamples, sampleSize, sampleTree, type LocalSample, type SampleFolder } from '../config/sample-preview'
import { Icon } from './Icon'
import './octatrack-samples.css'

type FilterMode = 'all' | 'incompatible' | 'referenced'
type PendingConfirm =
  | { kind: 'delete-sample'; sample: CardSample }
  | { kind: 'rename-sample'; sample: CardSample; newName: string }
  | { kind: 'move-sample'; sample: CardSample; targetFolder: string }
  | { kind: 'delete-folder'; folder: string; sampleCount: number; referencedCount: number }
  | { kind: 'bulk-convert'; samples: CardSample[]; scopeLabel: string; referencedCount: number }

type FolderNode = {
  path: string
  name: string
  children: FolderNode[]
  samples: CardSample[]
}

const DRAG_SAMPLE_MIME = 'application/x-modwerk-ot-sample'

function buildCardTree(folders: string[], samples: CardSample[], filtering: boolean): FolderNode {
  const root: FolderNode = { path: '', name: '', children: [], samples: [] }
  const map = new Map<string, FolderNode>([['', root]])

  function ensureFolder(folderPath: string): FolderNode {
    if (!folderPath) return root
    const existing = map.get(folderPath)
    if (existing) return existing
    const parent = ensureFolder(parentFolderOf(folderPath))
    const node: FolderNode = { path: folderPath, name: baseNameOf(folderPath), children: [], samples: [] }
    parent.children.push(node)
    map.set(folderPath, node)
    return node
  }

  if (!filtering) {
    for (const folder of folders) ensureFolder(folder)
  }
  for (const sample of samples) {
    ensureFolder(sample.folder).samples.push(sample)
  }

  function sortNode(node: FolderNode) {
    node.children.sort((a, b) => a.name.localeCompare(b.name))
    node.samples.sort((a, b) => a.name.localeCompare(b.name))
    for (const child of node.children) sortNode(child)
  }
  sortNode(root)
  return root
}

function defaultUploadFolder(scan: CardScanResult): string {
  const audio = scan.folders.find(folder => folder.toUpperCase() === 'AUDIO')
  if (audio) return audio
  const nestedAudio = scan.folders.find(folder => baseNameOf(folder).toUpperCase() === 'AUDIO')
  return nestedAudio ?? ''
}

function patchCardScan(
  scan: CardScanResult,
  updater: { samples?: CardSample[]; folders?: string[] },
): CardScanResult {
  const samples = updater.samples
    ? [...updater.samples].sort((a, b) => a.path.localeCompare(b.path))
    : scan.samples
  const folders = updater.folders
    ? [...new Set(updater.folders)].sort((a, b) => a.localeCompare(b))
    : scan.folders
  let totalBytes = 0
  let incompatibleCount = 0
  for (const item of samples) {
    totalBytes += item.size
    if (!item.info.compatible) incompatibleCount++
  }
  return { ...scan, samples, folders, totalBytes, incompatibleCount }
}

function LocalFolder({
  folder,
  selected,
  playingId,
  onSelect,
  onTogglePlay,
}: {
  folder: SampleFolder
  selected?: string
  playingId: string | null
  onSelect: (sample: LocalSample) => void
  onTogglePlay: (sample: LocalSample) => void
}) {
  return <ul className="samples-tree">
    {folder.folders.map(child => (
      <li key={child.name}>
        <details open>
          <summary>{child.name}</summary>
          <LocalFolder folder={child} selected={selected} playingId={playingId} onSelect={onSelect} onTogglePlay={onTogglePlay} />
        </details>
      </li>
    ))}
    {folder.samples.map(sample => {
      const playing = playingId === sample.id
      return (
        <li key={sample.id} className="samples-file-item">
          <button
            type="button"
            className="samples-file-row"
            aria-pressed={sample.id === selected}
            onClick={() => onSelect(sample)}
            onDoubleClick={() => onTogglePlay(sample)}
          >
            <span className="samples-file-name">{sample.file.name}</span>
            <small>{sampleSize(sample.file.size)}</small>
          </button>
          <button
            type="button"
            className={`samples-play-btn${playing ? ' is-playing' : ''}`}
            aria-label={playing ? `Stop ${sample.file.name}` : `Play ${sample.file.name}`}
            aria-pressed={playing}
            onClick={() => onTogglePlay(sample)}
          >
            <Icon name={playing ? 'pause' : 'play'} size={14} />
          </button>
        </li>
      )
    })}
  </ul>
}

function AudioPreview({ file, label, active, onPlay }: { file?: File; label: string; active: boolean; onPlay?: () => void }) {
  const [error, setError] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const attach = useCallback((element: HTMLAudioElement | null) => {
    if (!element || !file) return
    audio.current = element
    const url = URL.createObjectURL(file)
    element.src = url
    return () => {
      audio.current = null
      element.pause()
      element.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [file])
  useEffect(() => { if (!active) audio.current?.pause() }, [active])
  if (!file) return <p className="samples-muted">Loading preview…</p>
  return <div className="samples-audio-wrap">
    <audio ref={attach} controls preload="metadata" aria-label={`Preview ${label}`} onPlay={onPlay} onError={() => setError(true)} />
    {error && <p role="status" className="samples-muted">This browser can’t preview this format directly. Your file is unchanged.</p>}
  </div>
}

function LocalPreview({ sample, active, onPlay }: { sample: LocalSample; active: boolean; onPlay: () => void }) {
  const [info, setInfo] = useState<OctatrackAudioInfo>()
  useEffect(() => {
    let cancelled = false
    const slice = sample.file.slice(0, 65536)
    const read = typeof slice.arrayBuffer === 'function' ? slice.arrayBuffer() : Promise.resolve(new ArrayBuffer(0))
    void read.then(buf => {
      if (!cancelled) setInfo(inspectOctatrackAudio(sample.file.name, new Uint8Array(buf)))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [sample.file])

  return <section className="samples-preview" aria-label="Selected sample preview">
    <strong>{sample.file.name}</strong>
    <p>{sample.path} · {sampleSize(sample.file.size)}</p>
    {info && <p className={info.compatible ? 'samples-compat-ok' : 'samples-compat-warn'}>
      {info.compatible
        ? `Ready for Octatrack · ${formatAudioSpec(info)}`
        : `Will convert on upload · ${info.reasons.join('; ')}`}
    </p>}
    <AudioPreview file={sample.file} label={sample.file.name} active={active} onPlay={onPlay} />
  </section>
}

function countTreeSamples(node: FolderNode): number {
  let total = node.samples.length
  for (const child of node.children) total += countTreeSamples(child)
  return total
}

function initialExpandedFolders(scan: CardScanResult): Set<string> {
  // Small cards expand everything immediately; large cards expand top-level folders so we don't mount 5,000+ rows at once.
  if (scan.samples.length <= 200) return new Set(scan.folders)
  const expanded = new Set<string>()
  for (const folder of scan.folders) {
    const depth = folder.split('/').length - 1
    if (depth <= 1) expanded.add(folder)
  }
  return expanded
}

function NewFolderDialog({
  initialParent,
  folders,
  busy,
  onCreate,
  onCancel,
}: {
  initialParent: string
  folders: string[]
  busy: boolean
  onCreate: (name: string, parent: string) => void
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [parent, setParent] = useState(initialParent)

  useEffect(() => {
    const element = dialog.current
    const previousFocus = document.activeElement
    if (element && !element.open) element.showModal()
    return () => { if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true }) }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="app-dialog samples-new-folder-dialog"
      aria-labelledby="new-folder-title"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          const trimmed = name.trim()
          if (!trimmed || busy) return
          onCreate(trimmed, parent)
        }}
      >
        <div className="section-title">
          <h2 id="new-folder-title">New folder</h2>
          <button type="button" className="icon-button" aria-label="Close" disabled={busy} onClick={onCancel}><Icon name="close" size={18}/></button>
        </div>
        <label htmlFor="new-folder-parent">Inside</label>
        <select
          id="new-folder-parent"
          value={parent}
          disabled={busy}
          onChange={event => setParent(event.target.value)}
        >
          <option value="">/ (card root)</option>
          {folders.map(folder => (
            <option key={folder} value={folder}>{folder}</option>
          ))}
        </select>
        <label htmlFor="new-folder-input">Folder name</label>
        <input
          id="new-folder-input"
          type="text"
          placeholder="e.g. Drums"
          value={name}
          disabled={busy}
          autoFocus
          onChange={event => setName(event.target.value)}
        />
        <p className="samples-new-folder-preview">Creates <code>{parent ? `${parent}/` : '/'}{name.trim() || '…'}</code></p>
        <div className="samples-actions">
          <button type="submit" className="button button-primary" disabled={busy || !name.trim()}>Create</button>
          <button type="button" className="button button-quiet" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </dialog>
  )
}

function DeleteFolderDialog({
  folder,
  sampleCount,
  referencedCount,
  busy,
  onDelete,
  onCancel,
}: {
  folder: string
  sampleCount: number
  referencedCount: number
  busy: boolean
  onDelete: () => void
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  const [copied, setCopied] = useState(false)
  const matches = typed === folder

  useEffect(() => {
    const element = dialog.current
    const previousFocus = document.activeElement
    if (element && !element.open) element.showModal()
    return () => { if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true }) }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="app-dialog samples-delete-folder-dialog"
      aria-labelledby="delete-folder-title"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
    >
    <form
      className="samples-delete-guard"
      onSubmit={event => {
        event.preventDefault()
        if (matches && !busy) onDelete()
      }}
    >
      <div className="section-title">
        <h2 id="delete-folder-title">Delete folder?</h2>
        <button type="button" className="icon-button" aria-label="Close" disabled={busy} onClick={onCancel}><Icon name="close" size={18}/></button>
      </div>
      <p className="samples-delete-summary">
        <code>{folder}</code>
        {sampleCount > 0
          ? <> and the {sampleCount} sample{sampleCount === 1 ? '' : 's'} inside will be removed from the card.</>
          : <> will be removed from the card.</>}
      </p>
      {referencedCount > 0 && (
        <p className="samples-warn-inline">
          Warning: {referencedCount} sample{referencedCount === 1 ? '' : 's'} inside {referencedCount === 1 ? 'is' : 'are'} used by projects on this card.
        </p>
      )}
      <label htmlFor="delete-folder-confirm">
        This can’t be undone. To confirm, type or paste the folder name:{' '}
        <code>{folder}</code>{' '}
        <button
          type="button"
          className="button button-quiet samples-copy-name"
          onClick={() => {
            void navigator.clipboard?.writeText(folder).then(() => setCopied(true), () => setCopied(false))
          }}
        >{copied ? 'Copied' : 'Copy name'}</button>
      </label>
      <div className="samples-inline-row">
        <input
          id="delete-folder-confirm"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={folder}
          value={typed}
          disabled={busy}
          autoFocus
          onChange={event => setTyped(event.target.value)}
        />
      </div>
      <div className="samples-actions">
        <button type="submit" className="button button-primary samples-danger-confirm" disabled={busy || !matches}>
          Delete folder
        </button>
        <button type="button" className="button button-quiet" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
    </dialog>
  )
}

const CardTreeBranch = memo(function CardTreeBranch({
  node,
  selectedSamplePath,
  playingId,
  activeFolder,
  dropFolder,
  expandedFolders,
  expandAll,
  busy,
  onToggleFolder,
  onAddSubfolder,
  onSelectSample,
  onTogglePlay,
  onSampleDragStart,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
}: {
  node: FolderNode
  selectedSamplePath?: string
  playingId: string | null
  activeFolder: string
  dropFolder: string | null
  expandedFolders: Set<string>
  expandAll: boolean
  busy: boolean
  onToggleFolder: (folder: string) => void
  onAddSubfolder: (folder: string) => void
  onSelectSample: (sample: CardSample) => void
  onTogglePlay: (sample: CardSample) => void
  onSampleDragStart: (event: DragEvent, sample: CardSample) => void
  onFolderDragOver: (event: DragEvent, folder: string) => void
  onFolderDragLeave: (folder: string) => void
  onFolderDrop: (event: DragEvent, folder: string) => void
}) {
  return <ul className="samples-tree">
    {node.children.map(child => {
      const isOpen = expandAll || expandedFolders.has(child.path)
      const total = countTreeSamples(child)
      return (
        <li key={child.path}>
          <div className="samples-folder-group">
            <div className="samples-folder-line">
            <button
              type="button"
              className={`samples-folder-row${activeFolder === child.path ? ' is-active' : ''}${dropFolder === child.path ? ' is-drop-target' : ''}`}
              aria-expanded={isOpen}
              onClick={() => onToggleFolder(child.path)}
              onDragOver={event => onFolderDragOver(event, child.path)}
              onDragLeave={() => onFolderDragLeave(child.path)}
              onDrop={event => onFolderDrop(event, child.path)}
            >
              <span className="samples-folder-left">
                <span className="samples-folder-caret" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                <span className="samples-folder-name">{child.name}</span>
              </span>
              <small>{total > 0 ? `${total}` : ''}</small>
            </button>
            <button
              type="button"
              className="samples-folder-add"
              title={`New folder inside ${child.name}`}
              aria-label={`New folder inside ${child.name}`}
              disabled={busy}
              onClick={() => onAddSubfolder(child.path)}
            >+</button>
            </div>
            {isOpen && (
              <CardTreeBranch
                node={child}
                selectedSamplePath={selectedSamplePath}
                playingId={playingId}
                activeFolder={activeFolder}
                dropFolder={dropFolder}
                expandedFolders={expandedFolders}
                expandAll={expandAll}
                busy={busy}
                onToggleFolder={onToggleFolder}
                onAddSubfolder={onAddSubfolder}
                onSelectSample={onSelectSample}
                onTogglePlay={onTogglePlay}
                onSampleDragStart={onSampleDragStart}
                onFolderDragOver={onFolderDragOver}
                onFolderDragLeave={onFolderDragLeave}
                onFolderDrop={onFolderDrop}
              />
            )}
          </div>
        </li>
      )
    })}
    {node.samples.map(sample => {
      const playing = playingId === sample.path
      return (
        <li key={sample.path} className="samples-file-item">
          <button
            type="button"
            className="samples-file-row"
            aria-pressed={sample.path === selectedSamplePath}
            draggable={!busy}
            onDragStart={event => onSampleDragStart(event, sample)}
            onClick={() => onSelectSample(sample)}
            onDoubleClick={() => { if (!busy) onTogglePlay(sample) }}
          >
            <span className="samples-file-label">
              <span className="samples-file-name">{sample.name}</span>
              <span className="samples-file-tags">
                {!sample.info.compatible && <span className="samples-tag is-warn">Convert</span>}
                {sample.otPath && <span className="samples-tag">.ot</span>}
                {sample.references.length > 0 && <span className="samples-tag is-ref">In use</span>}
              </span>
            </span>
            <small>{sampleSize(sample.size)}</small>
          </button>
          <button
            type="button"
            className={`samples-play-btn${playing ? ' is-playing' : ''}`}
            aria-label={playing ? `Stop ${sample.name}` : `Play ${sample.name}`}
            aria-pressed={playing}
            disabled={busy}
            onClick={() => onTogglePlay(sample)}
          >
            <Icon name={playing ? 'pause' : 'play'} size={14} />
          </button>
        </li>
      )
    })}
  </ul>
})

function CardSampleInspector({
  cardRoot,
  sample,
  folders,
  targetBitDepth,
  active,
  busy,
  confirm,
  onPlay,
  onRename,
  onMove,
  onDelete,
  onConvert,
  onConfirmAction,
  onCancelConfirm,
}: {
  cardRoot: CardDirectoryHandle
  sample: CardSample
  folders: string[]
  targetBitDepth: TargetBitDepth
  active: boolean
  busy: boolean
  confirm: PendingConfirm | null
  onPlay: () => void
  onRename: (sample: CardSample, newName: string) => void
  onMove: (sample: CardSample, targetFolder: string) => void
  onDelete: (sample: CardSample) => void
  onConvert: (sample: CardSample) => void
  onConfirmAction: (pending: PendingConfirm) => void
  onCancelConfirm: () => void
}) {
  const [previewFile, setPreviewFile] = useState<File>()
  const [renameValue, setRenameValue] = useState(sample.name)
  const [moveTarget, setMoveTarget] = useState(sample.folder)

  useEffect(() => {
    let cancelled = false
    void getCardSampleFile(cardRoot, sample).then(file => {
      if (!cancelled) setPreviewFile(file)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [cardRoot, sample])

  const folderChoices = useMemo(() => ['', ...folders], [folders])
  const spec = formatAudioSpec(sample.info)

  return <section className="samples-preview samples-inspector" aria-label="Selected card sample">
    <div className="samples-inspector-head">
      <strong>{sample.name}</strong>
      <p className="samples-inspector-path">{sample.path} · {sampleSize(sample.size)}</p>
    </div>

    <div className="samples-inspector-format">
      {sample.info.compatible ? (
        <p className="samples-compat-ok">
          <Icon name="check" size={14} /> Ready for Octatrack{spec ? ` · ${spec}` : ''}
        </p>
      ) : (
        <div className="samples-compat-block">
          <p className="samples-compat-warn">
            <Icon name="warn" size={14} /> Needs conversion{spec ? ` · ${spec}` : ''}
          </p>
          <p className="samples-muted">{sample.info.reasons.join(' · ')}</p>
          {sample.otPath && sample.info.sampleRate && sample.info.sampleRate !== 44100 && (
            <p className="samples-muted">
              Note: paired <code>{sample.otName}</code> trim and slice points are stored in sample frames, so converting from {sample.info.sampleRate} Hz will shift them.
            </p>
          )}
          <button
            type="button"
            className="button button-primary"
            disabled={busy}
            onClick={() => onConvert(sample)}
          >
            Convert to 44.1 kHz {targetBitDepth}-bit WAV
          </button>
        </div>
      )}
    </div>

    <AudioPreview key={`${sample.path}:${sample.lastModified}`} file={previewFile} label={sample.name} active={active} onPlay={onPlay} />

    {sample.otPath && (
      <p className="samples-sidecar-note">
        Paired with <code>{sample.otName}</code> — slice and attribute metadata will move, rename, or delete with this sample.
      </p>
    )}

    {sample.references.length > 0 && (
      <div className="samples-refs-warn" role="note">
        <p className="samples-compat-warn">
          <Icon name="warn" size={14} /> Used in {sample.references.length} project slot{sample.references.length === 1 ? '' : 's'}
        </p>
        <ul>
          {sample.references.map(ref => (
            <li key={`${ref.project}:${ref.slotType}:${ref.slot}`}>
              <span>{ref.project}</span> · <code>{ref.slotType} {String(ref.slot).padStart(3, '0')}</code>
            </li>
          ))}
        </ul>
      </div>
    )}

    <div className="samples-manage-grid">
      <form
        className="samples-inline-form"
        onSubmit={event => {
          event.preventDefault()
          if (renameValue.trim() && renameValue.trim() !== sample.name) onRename(sample, renameValue.trim())
        }}
      >
        <label htmlFor="sample-rename-input">Rename</label>
        <div className="samples-inline-row">
          <input
            id="sample-rename-input"
            type="text"
            value={renameValue}
            disabled={busy}
            onChange={event => setRenameValue(event.target.value)}
          />
          <button
            type="submit"
            className="button button-quiet"
            disabled={busy || !renameValue.trim() || renameValue.trim() === sample.name}
          >
            Rename
          </button>
        </div>
      </form>

      <form
        className="samples-inline-form"
        onSubmit={event => {
          event.preventDefault()
          if (moveTarget !== sample.folder) onMove(sample, moveTarget)
        }}
      >
        <label htmlFor="sample-move-select">Move to folder</label>
        <div className="samples-inline-row">
          <select
            id="sample-move-select"
            value={moveTarget}
            disabled={busy}
            onChange={event => setMoveTarget(event.target.value)}
          >
            {folderChoices.map(folder => (
              <option key={folder || '__root__'} value={folder}>
                {folder || '/ (Card root)'}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="button button-quiet"
            disabled={busy || moveTarget === sample.folder}
          >
            Move
          </button>
        </div>
      </form>
    </div>

    <div className="samples-inspector-footer">
      {confirm && confirm.kind === 'delete-sample' && confirm.sample.path === sample.path ? (
        <div className="samples-inline-confirm" role="alertdialog" aria-label="Confirm delete">
          <p>
            <strong>Delete {sample.name}?</strong>
            {sample.otName && <> Paired <code>{sample.otName}</code> will also be deleted.</>}
            {sample.references.length > 0 && (
              <span className="samples-warn-inline">
                {' '}Warning: referenced in {sample.references.length} project slot{sample.references.length === 1 ? '' : 's'}.
              </span>
            )}
          </p>
          <div className="samples-actions">
            <button type="button" className="button button-primary samples-danger-confirm" disabled={busy} onClick={() => onConfirmAction(confirm)}>
              Confirm delete
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={onCancelConfirm}>
              Cancel
            </button>
          </div>
        </div>
      ) : confirm && confirm.kind === 'rename-sample' && confirm.sample.path === sample.path ? (
        <div className="samples-inline-confirm" role="alertdialog" aria-label="Confirm rename">
          <p>
            <strong>Rename to {confirm.newName}?</strong>{' '}
            <span className="samples-warn-inline">
              Used in {sample.references.length} project slot{sample.references.length === 1 ? '' : 's'} — slots will keep pointing to the old filename.
            </span>
          </p>
          <div className="samples-actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => onConfirmAction(confirm)}>
              Rename anyway
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={onCancelConfirm}>
              Cancel
            </button>
          </div>
        </div>
      ) : confirm && confirm.kind === 'move-sample' && confirm.sample.path === sample.path ? (
        <div className="samples-inline-confirm" role="alertdialog" aria-label="Confirm move">
          <p>
            <strong>Move to {confirm.targetFolder || 'card root'}?</strong>{' '}
            <span className="samples-warn-inline">
              Used in {sample.references.length} project slot{sample.references.length === 1 ? '' : 's'} — slots will keep pointing to the old path.
            </span>
          </p>
          <div className="samples-actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => onConfirmAction(confirm)}>
              Move anyway
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={onCancelConfirm}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="button button-quiet samples-danger-btn"
          disabled={busy}
          onClick={() => onDelete(sample)}
        >
          Delete from card
        </button>
      )}
    </div>
  </section>
}

/** Octatrack CF card sample manager (via USB Disk Mode / File System Access API) with local preview fallback. */
export function OctatrackSamples({ active = true }: { active?: boolean }) {
  const [cardRoot, setCardRoot] = useState<CardDirectoryHandle | null>(null)
  const [savedSession, setSavedSession] = useState<SavedCardSession | null>(null)
  const [scan, setScan] = useState<CardScanResult | null>(null)
  const [activeFolder, setActiveFolder] = useState('')
  const [selectedCardPath, setSelectedCardPath] = useState<string>()
  const [bitDepth, setBitDepth] = useState<TargetBitDepth>(16)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterMode>('all')
  const [busy, setBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [progressLabel, setProgressLabel] = useState('Processing')
  const [canCancelProgress, setCanCancelProgress] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set())
  const [dropFolder, setDropFolder] = useState<string | null>(null)
  const [dropZoneActive, setDropZoneActive] = useState(false)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const deferredQuery = useDeferredValue(query)

  // Local-only selection (works without a CF card or File System Access API).
  const [localList, setLocalList] = useState<LocalSample[]>([])
  const [selectedLocal, setSelectedLocal] = useState<LocalSample>()

  const cardFilesInput = useRef<HTMLInputElement>(null)
  const cardFolderInput = useRef<HTMLInputElement>(null)
  const localFilesInput = useRef<HTMLInputElement>(null)
  const localFolderInput = useRef<HTMLInputElement>(null)
  const cancelBulkRef = useRef(false)
  const rowAudioRef = useRef<HTMLAudioElement | null>(null)
  const rowAudioUrlRef = useRef<string | null>(null)
  const playRequestRef = useRef(0)
  const mutationEpochRef = useRef(0)

  const canAccessCard = supportsCardAccess()

  const stopRowPreview = useCallback(() => {
    playRequestRef.current++
    const el = rowAudioRef.current
    rowAudioRef.current = null
    if (el) {
      el.onended = null
      el.onerror = null
      el.pause()
      el.removeAttribute('src')
    }
    if (rowAudioUrlRef.current) {
      URL.revokeObjectURL(rowAudioUrlRef.current)
      rowAudioUrlRef.current = null
    }
    setPlayingId(null)
  }, [])

  const toggleRowPreview = useCallback(async (id: string, name: string, loadFile: () => Promise<File>) => {
    if (playingId === id) {
      stopRowPreview()
      return
    }
    stopRowPreview()
    const token = ++playRequestRef.current
    setError('')
    try {
      const file = await loadFile()
      if (playRequestRef.current !== token) return
      const el = new Audio()
      const url = URL.createObjectURL(file)
      rowAudioRef.current = el
      rowAudioUrlRef.current = url
      el.onended = () => { if (playRequestRef.current === token) stopRowPreview() }
      el.onerror = () => { if (playRequestRef.current === token) stopRowPreview() }
      el.src = url
      setPlayingId(id)
      const playPromise = el.play?.()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (playRequestRef.current === token) {
            stopRowPreview()
            setError(`This browser can’t preview “${name}” directly.`)
          }
        })
      }
    } catch {
      if (playRequestRef.current === token) {
        stopRowPreview()
        setError(`Couldn’t load “${name}” for preview.`)
      }
    }
  }, [playingId, stopRowPreview])

  useEffect(() => {
    if (active) return
    const el = rowAudioRef.current
    if (!el) return
    rowAudioRef.current = null
    playRequestRef.current++
    el.onended = null
    el.onerror = null
    el.pause()
    el.removeAttribute('src')
    if (rowAudioUrlRef.current) {
      URL.revokeObjectURL(rowAudioUrlRef.current)
      rowAudioUrlRef.current = null
    }
    void Promise.resolve().then(() => setPlayingId(prev => (rowAudioRef.current ? prev : null)))
  }, [active])

  useEffect(() => () => {
    const el = rowAudioRef.current
    rowAudioRef.current = null
    if (el) {
      el.onended = null
      el.onerror = null
      el.pause()
      el.removeAttribute('src')
    }
    if (rowAudioUrlRef.current) {
      URL.revokeObjectURL(rowAudioUrlRef.current)
      rowAudioUrlRef.current = null
    }
  }, [])

  const activePlayingId = active ? playingId : null

  const refreshCard = useCallback(async (
    root: CardDirectoryHandle,
    preferredSelection?: string,
    preferredFolder?: string,
    previousScan?: CardScanResult | null,
    background = false,
  ) => {
    const epoch = mutationEpochRef.current
    if (background) setSyncing(true)
    else setBusy(true)
    if (!background) setError('')
    try {
      const next = await scanOctatrackCard(root, previousScan)
      // If a user edit happened while a background sync was running, don't clobber it.
      if (background && mutationEpochRef.current !== epoch) return null
      setScan(next)
      if (!background) {
        setExpandedFolders(prev => (prev.size > 0 ? prev : initialExpandedFolders(next)))
      }
      setActiveFolder(prev => {
        if (preferredFolder !== undefined && (preferredFolder === '' || next.folders.includes(preferredFolder))) {
          return preferredFolder
        }
        if (prev && next.folders.includes(prev)) return prev
        return defaultUploadFolder(next)
      })
      setSelectedCardPath(prev => {
        const candidate = preferredSelection !== undefined ? preferredSelection : prev
        if (candidate && next.samples.some(item => item.path === candidate)) return candidate
        return undefined
      })
      return next
    } catch (err) {
      if (!background) {
        setError(err instanceof Error ? err.message : 'Couldn’t read the CF card folder.')
      }
      return null
    } finally {
      if (background) setSyncing(false)
      else setBusy(false)
    }
  }, [])

  const hydrateFromSaved = useCallback(async (saved: SavedCardSession, isCancelled: () => boolean) => {
    if (saved.cachedScan) {
      const cached = saved.cachedScan
      const initialFolder = saved.activeFolder !== undefined && (saved.activeFolder === '' || cached.folders.includes(saved.activeFolder))
        ? saved.activeFolder
        : defaultUploadFolder(cached)
      setCardRoot(saved.handle)
      setSavedSession(null)
      setScan(cached)
      setExpandedFolders(initialExpandedFolders(cached))
      setActiveFolder(initialFolder)
      setNotice(
        `Restored “${cached.rootName}”: ${cached.samples.length} sample${cached.samples.length === 1 ? '' : 's'}` +
        (cached.incompatibleCount > 0 ? `, ${cached.incompatibleCount} needing conversion.` : '.'),
      )
      // Silently verify & pick up any external edits without blocking the UI.
      const fresh = await refreshCard(saved.handle, undefined, initialFolder, cached, true)
      if (isCancelled() || fresh) return
      return
    }
    const result = await refreshCard(saved.handle, undefined, saved.activeFolder)
    if (isCancelled()) return
    if (result) {
      setCardRoot(saved.handle)
      setSavedSession(null)
      setNotice(
        `Reconnected “${result.rootName}”: ${result.samples.length} sample${result.samples.length === 1 ? '' : 's'}` +
        (result.incompatibleCount > 0 ? `, ${result.incompatibleCount} needing conversion.` : '.'),
      )
    } else {
      setSavedSession(saved)
    }
  }, [refreshCard])

  // Restore last opened CF card handle on reload (instant from cache if permission is granted,
  // or offers a one-click Reconnect without re-navigating the OS folder picker).
  useEffect(() => {
    if (!canAccessCard) return
    let cancelled = false
    void loadSavedCardSession().then(async saved => {
      if (cancelled || !saved) return
      if (saved.bitDepth === 16 || saved.bitDepth === 24) setBitDepth(saved.bitDepth)
      const perm = await queryCardPermission(saved.handle)
      if (cancelled) return
      if (perm === 'granted') {
        await hydrateFromSaved(saved, () => cancelled)
      } else {
        setSavedSession(saved)
      }
    })
    return () => { cancelled = true }
  }, [canAccessCard, hydrateFromSaved])

  // Persist the open CF card handle, active folder, bit-depth, and cached scan across refreshes.
  useEffect(() => {
    if (!cardRoot || !scan || busy) return
    const timer = setTimeout(() => {
      void saveCardSession({
        handle: cardRoot,
        activeFolder,
        bitDepth,
        cachedScan: serializeCardScan(scan),
      })
    }, 150)
    return () => clearTimeout(timer)
  }, [cardRoot, scan, activeFolder, bitDepth, busy])

  async function reconnectSavedCard() {
    if (!savedSession) return
    setError('')
    stopRowPreview()
    const perm = await requestCardPermission(savedSession.handle)
    if (perm !== 'granted') {
      setError(`Permission was not granted for “${savedSession.handle.name}”. Try again or choose the folder.`)
      return
    }
    await hydrateFromSaved(savedSession, () => false)
  }

  async function openCard() {
    setError('')
    stopRowPreview()
    try {
      const handle = await pickCardDirectory()
      setCardRoot(handle)
      setSavedSession(null)
      setConfirm(null)
      const result = await refreshCard(handle)
      if (result) {
        setNotice(
          `Opened “${result.rootName}”: ${result.samples.length} sample${result.samples.length === 1 ? '' : 's'}` +
          (result.incompatibleCount > 0 ? `, ${result.incompatibleCount} needing conversion.` : '.'),
        )
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'Couldn’t open the CF card folder.')
    }
  }

  function disconnectCard() {
    stopRowPreview()
    setCardRoot(null)
    setSavedSession(null)
    void clearSavedCardSession()
    setScan(null)
    setExpandedFolders(new Set())
    setSelectedCardPath(undefined)
    setActiveFolder('')
    setConfirm(null)
    setNewFolderParent(null)
    setError('')
    setNotice('CF card closed in Modwerk. Eject the Octatrack drive in your OS before pressing NO on the unit.')
  }

  async function handleCardUpload(inputs: DroppedInputFile[], destination: string) {
    if (!cardRoot || inputs.length === 0) return
    mutationEpochRef.current++
    stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    setProgressLabel('Uploading')
    setCanCancelProgress(false)
    setCancelling(false)
    setProgress({ completed: 0, total: inputs.length, currentName: inputs[0]?.file.name ?? '' })
    try {
      const summary = await uploadFilesToCard(cardRoot, destination, inputs, {
        bitDepth,
        onProgress: next => setProgress(next),
      })
      const parts: string[] = []
      if (summary.uploaded > 0) {
        parts.push(`Copied ${summary.uploaded} sample${summary.uploaded === 1 ? '' : 's'} to ${destination || 'card root'}`)
        if (summary.converted > 0) parts.push(`${summary.converted} converted to 44.1 kHz ${bitDepth}-bit WAV`)
        if (summary.passedThrough > 0) parts.push(`${summary.passedThrough} kept as-is`)
      } else {
        parts.push('No audio files were copied')
      }
      if (summary.skipped > 0) parts.push(`${summary.skipped} non-audio file${summary.skipped === 1 ? '' : 's'} skipped`)
      setNotice(`${parts.join(' · ')}.`)
      if (summary.errors.length > 0) {
        setError(`Some files failed: ${summary.errors.join(' | ')}`)
      }
      if (summary.addedSamples.length > 0 || summary.addedFolders.length > 0) {
        setScan(prev => prev ? patchCardScan(prev, {
          samples: [...prev.samples, ...summary.addedSamples],
          folders: [...prev.folders, ...summary.addedFolders],
        }) : prev)
        if (summary.lastUploadedPath) setSelectedCardPath(summary.lastUploadedPath)
        setActiveFolder(destination)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setProgress(null)
      setBusy(false)
    }
  }

  async function executeBulkConvert(samples: CardSample[]) {
    if (!cardRoot || samples.length === 0) return
    mutationEpochRef.current++
    stopRowPreview()
    cancelBulkRef.current = false
    setBusy(true)
    setError('')
    setConfirm(null)
    setProgressLabel('Converting')
    setCanCancelProgress(true)
    setCancelling(false)
    setProgress({ completed: 0, total: samples.length, currentName: samples[0]?.name ?? '' })
    try {
      const summary = await convertCardSamplesBulk(cardRoot, samples, {
        bitDepth,
        onProgress: next => setProgress(next),
        onConverted: (oldPath, updated) => {
          setScan(prev => prev ? patchCardScan(prev, {
            samples: prev.samples.map(item => item.path === oldPath ? updated : item),
          }) : prev)
          setSelectedCardPath(prev => prev === oldPath ? updated.path : prev)
        },
        shouldCancel: () => cancelBulkRef.current,
      })
      const parts: string[] = []
      parts.push(`Converted ${summary.converted} sample${summary.converted === 1 ? '' : 's'} to 44.1 kHz ${bitDepth}-bit WAV`)
      if (summary.cancelled) {
        const remaining = samples.length - summary.converted - summary.failed
        parts.push(`stopped early (${remaining} remaining)`)
      }
      if (summary.failed > 0) {
        parts.push(`${summary.failed} failed`)
      }
      setNotice(`${parts.join(' · ')}.`)
      if (summary.errors.length > 0) {
        setError(`Conversion errors: ${summary.errors.slice(0, 5).join(' | ')}${summary.errors.length > 5 ? ` (+${summary.errors.length - 5} more)` : ''}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk conversion failed.')
    } finally {
      setProgress(null)
      setCanCancelProgress(false)
      setCancelling(false)
      setBusy(false)
    }
  }

  async function executeDeleteSample(sample: CardSample) {
    if (!cardRoot) return
    mutationEpochRef.current++
    if (playingId === sample.path) stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      await deleteSampleOnCard(cardRoot, sample, true)
      setScan(prev => prev ? patchCardScan(prev, {
        samples: prev.samples.filter(item => item.path !== sample.path),
      }) : prev)
      setSelectedCardPath(prev => prev === sample.path ? undefined : prev)
      setNotice(`Deleted ${sample.name}${sample.otName ? ` and ${sample.otName}` : ''} from the card.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Couldn’t delete ${sample.name}.`)
    } finally {
      setBusy(false)
    }
  }

  async function executeRenameSample(sample: CardSample, newName: string) {
    if (!cardRoot) return
    mutationEpochRef.current++
    if (playingId === sample.path) stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      const updated = await renameSampleOnCard(cardRoot, sample, newName, true)
      setScan(prev => prev ? patchCardScan(prev, {
        samples: prev.samples.map(item => item.path === sample.path ? updated : item),
      }) : prev)
      setSelectedCardPath(updated.path)
      setNotice(`Renamed ${sample.name} to ${updated.name}${sample.otName ? ' (with paired .ot)' : ''}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Couldn’t rename ${sample.name}.`)
    } finally {
      setBusy(false)
    }
  }

  async function executeMoveSample(sample: CardSample, targetFolder: string) {
    if (!cardRoot) return
    mutationEpochRef.current++
    if (playingId === sample.path) stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      const updated = await moveSampleOnCard(cardRoot, sample, targetFolder, true)
      setScan(prev => prev ? patchCardScan(prev, {
        samples: prev.samples.map(item => item.path === sample.path ? updated : item),
      }) : prev)
      setSelectedCardPath(updated.path)
      setActiveFolder(targetFolder)
      setNotice(`Moved ${sample.name} to ${targetFolder || 'card root'}${sample.otName ? ' (with paired .ot)' : ''}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Couldn’t move ${sample.name}.`)
    } finally {
      setBusy(false)
    }
  }

  async function executeConvertSample(sample: CardSample) {
    if (!cardRoot) return
    mutationEpochRef.current++
    if (playingId === sample.path) stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      const updated = await convertCardSampleInPlace(cardRoot, sample, bitDepth)
      setScan(prev => prev ? patchCardScan(prev, {
        samples: prev.samples.map(item => item.path === sample.path ? updated : item),
      }) : prev)
      setSelectedCardPath(updated.path)
      setNotice(`Converted ${sample.name} to 44.1 kHz ${bitDepth}-bit WAV (${updated.name}).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Couldn’t convert ${sample.name}.`)
    } finally {
      setBusy(false)
    }
  }

  async function executeCreateFolder(folderName: string, parentFolder: string) {
    if (!cardRoot || !folderName.trim()) return
    mutationEpochRef.current++
    setBusy(true)
    setError('')
    try {
      const created = await createFolderOnCard(cardRoot, parentFolder, folderName.trim())
      setScan(prev => prev ? patchCardScan(prev, { folders: [...prev.folders, created] }) : prev)
      setExpandedFolders(prev => {
        const next = new Set(prev)
        let cur = created
        while (cur) {
          next.add(cur)
          cur = parentFolderOf(cur)
        }
        return next
      })
      setActiveFolder(created)
      setNewFolderParent(null)
      setNotice(`Created folder ${created}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t create folder.')
    } finally {
      setBusy(false)
    }
  }

  async function executeDeleteFolder(folder: string) {
    if (!cardRoot) return
    if (scan) {
      const blocked = folderDeleteProtectionReason(folder, scan)
      if (blocked) {
        setConfirm(null)
        setError(blocked)
        return
      }
    }
    mutationEpochRef.current++
    stopRowPreview()
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      await deleteFolderOnCard(cardRoot, folder, scan ?? undefined)
      const prefix = `${folder}/`
      setScan(prev => prev ? patchCardScan(prev, {
        samples: prev.samples.filter(item => item.folder !== folder && !item.path.startsWith(prefix)),
        folders: prev.folders.filter(item => item !== folder && !item.startsWith(prefix)),
      }) : prev)
      setSelectedCardPath(prev => (prev && (parentFolderOf(prev) === folder || prev.startsWith(prefix)) ? undefined : prev))
      setActiveFolder(parentFolderOf(folder))
      setNotice(`Deleted folder ${folder}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Couldn’t delete ${folder}.`)
    } finally {
      setBusy(false)
    }
  }

  function requestRename(sample: CardSample, newName: string) {
    if (sample.references.length > 0) {
      setConfirm({ kind: 'rename-sample', sample, newName })
    } else {
      void executeRenameSample(sample, newName)
    }
  }

  function requestMove(sample: CardSample, targetFolder: string) {
    if (targetFolder === sample.folder) return
    if (sample.references.length > 0) {
      setConfirm({ kind: 'move-sample', sample, targetFolder })
    } else {
      void executeMoveSample(sample, targetFolder)
    }
  }

  function requestDeleteFolder(folder: string) {
    if (!scan || !folder) return
    const blocked = folderDeleteProtectionReason(folder, scan)
    if (blocked) {
      setError(blocked)
      return
    }
    const prefix = `${folder}/`
    const affected = scan.samples.filter(sample => sample.folder === folder || sample.path.startsWith(prefix))
    const referencedCount = affected.filter(sample => sample.references.length > 0).length
    setConfirm({ kind: 'delete-folder', folder, sampleCount: affected.length, referencedCount })
  }

  function requestBulkConvert(samples: CardSample[], scopeLabel: string) {
    if (samples.length === 0) return
    const referencedCount = samples.filter(sample => sample.references.length > 0).length
    setConfirm({ kind: 'bulk-convert', samples, scopeLabel, referencedCount })
  }

  const handleAddSubfolder = useCallback((folder: string) => {
    setNewFolderParent(folder)
  }, [])

  const handleToggleFolder = useCallback((folder: string) => {
    setActiveFolder(folder)
    setExpandedFolders(prev => {
      const next = new Set(prev)
      if (next.has(folder)) next.delete(folder)
      else next.add(folder)
      return next
    })
  }, [])

  const handleSelectCardSample = useCallback((sample: CardSample) => {
    setSelectedCardPath(sample.path)
    setActiveFolder(sample.folder)
    setConfirm(null)
  }, [])

  const handleToggleCardPlay = useCallback((sample: CardSample) => {
    if (!cardRoot) return
    void toggleRowPreview(sample.path, sample.name, () => getCardSampleFile(cardRoot, sample))
  }, [cardRoot, toggleRowPreview])

  const handleSampleDragStart = useCallback((event: DragEvent, sample: CardSample) => {
    event.dataTransfer.setData(DRAG_SAMPLE_MIME, sample.path)
    event.dataTransfer.effectAllowed = 'move'
  }, [])

  const handleFolderDragOver = useCallback((event: DragEvent, folder: string) => {
    event.preventDefault()
    event.stopPropagation()
    setDropFolder(prev => (prev === folder ? prev : folder))
  }, [])

  const handleFolderDragLeave = useCallback((folder: string) => {
    setDropFolder(prev => (prev === folder ? null : prev))
  }, [])

  async function handleFolderDrop(event: DragEvent, folder: string) {
    event.preventDefault()
    event.stopPropagation()
    setDropFolder(null)
    setDropZoneActive(false)
    if (!scan || busy) return
    const draggedPath = event.dataTransfer.getData(DRAG_SAMPLE_MIME)
    if (draggedPath) {
      const sample = scan.samples.find(item => item.path === draggedPath)
      if (sample) requestMove(sample, folder)
      return
    }
    const dropped = await collectDroppedFiles(event.dataTransfer)
    if (dropped.length > 0) void handleCardUpload(dropped, folder)
  }

  // Local-only helpers (when no card is open).
  function addLocal(input: Iterable<File>) {
    const received = [...input]
    const next = localSamples(received)
    setLocalList(previous => [...new Map([...previous, ...next].map(sample => [sample.id, sample])).values()])
    setNotice(`${next.length} audio file${next.length === 1 ? '' : 's'} added locally.${received.length > next.length ? ' Other files or duplicate selections were skipped.' : ''}`)
  }

  function chooseLocal(event: ChangeEvent<HTMLInputElement>) {
    addLocal(event.target.files ?? [])
    event.target.value = ''
  }

  function dropLocal(event: DragEvent) {
    event.preventDefault()
    addLocal(event.dataTransfer.files)
  }

  const allIncompatible = useMemo(
    () => (scan ? scan.samples.filter(sample => !sample.info.compatible) : []),
    [scan],
  )

  const folderIncompatible = useMemo(() => {
    if (!activeFolder || allIncompatible.length === 0) return []
    const prefix = `${activeFolder}/`
    return allIncompatible.filter(sample => sample.folder === activeFolder || sample.path.startsWith(prefix))
  }, [activeFolder, allIncompatible])

  const filteredSamples = useMemo(() => {
    if (!scan) return []
    const needle = deferredQuery.trim().toLowerCase()
    return scan.samples.filter(sample => {
      if (filter === 'incompatible' && sample.info.compatible) return false
      if (filter === 'referenced' && sample.references.length === 0) return false
      if (needle && !sample.path.toLowerCase().includes(needle)) return false
      return true
    })
  }, [scan, deferredQuery, filter])

  const isFiltering = filter !== 'all' || deferredQuery.trim().length > 0

  const cardTree = useMemo(() => {
    if (!scan) return null
    return buildCardTree(scan.folders, filteredSamples, isFiltering)
  }, [scan, filteredSamples, isFiltering])

  const selectedCardSample = useMemo(
    () => scan?.samples.find(sample => sample.path === selectedCardPath),
    [scan, selectedCardPath],
  )

  return <section className="octatrack-samples" aria-labelledby="samples-title">
    <header className="samples-head">
      <div>
        <h2 id="samples-title" className="hub-view-title">Samples</h2>
        <p>Browse, reorganize, and upload samples on your Octatrack CF card. Incompatible audio is converted to 44.1 kHz WAV automatically.</p>
      </div>
      <div className="samples-format-toggle" role="group" aria-label="Target WAV bit depth">
        <span>Convert to</span>
        <button
          type="button"
          className="button button-quiet"
          aria-pressed={bitDepth === 16}
          onClick={() => setBitDepth(16)}
        >
          16-bit
        </button>
        <button
          type="button"
          className="button button-quiet"
          aria-pressed={bitDepth === 24}
          onClick={() => setBitDepth(24)}
        >
          24-bit
        </button>
      </div>
    </header>

    {!cardRoot || !scan ? (
      <>
        <section className="samples-card-connect" aria-label="Connect CF card">
          <div className="samples-connect-head">
            <div>
              <h3>Octatrack CF card</h3>
              <p>Connect your Octatrack over USB in <strong>USB DISK MODE</strong> (or insert its CF card in a reader) to manage samples directly from this browser.</p>
            </div>
            {canAccessCard ? (
              <div className="samples-actions">
                {savedSession && (
                  <button type="button" className="button button-primary" disabled={busy} onClick={() => void reconnectSavedCard()}>
                    <Icon name="restore" size={16} />{busy ? 'Reconnecting…' : `Reconnect “${savedSession.handle.name}”`}
                  </button>
                )}
                <button
                  type="button"
                  className={savedSession ? 'button button-quiet' : 'button button-primary'}
                  disabled={busy}
                  onClick={() => void openCard()}
                >
                  <Icon name="file" size={16} />{busy && !savedSession ? 'Scanning card…' : savedSession ? 'Choose different folder' : 'Open CF card'}
                </button>
              </div>
            ) : (
              <p className="samples-compat-warn">Direct CF card access requires Chrome or Edge.</p>
            )}
          </div>
          <ol className="samples-steps">
            <li>On your Octatrack, press <strong>PROJECT → SYSTEM → USB DISK MODE</strong> and press <strong>YES</strong>.</li>
            <li>Click <strong>Open CF card</strong> and pick the mounted Octatrack drive (or a Set / <code>AUDIO</code> folder).</li>
            <li>When you’re done, eject the drive in your OS and press <strong>NO</strong> on the Octatrack.</li>
          </ol>
        </section>

        <div className="samples-drop" onDragOver={event => event.preventDefault()} onDrop={dropLocal}>
          <p>Or drop audio files here to preview them locally and check Octatrack compatibility first.</p>
          <div className="samples-actions">
            <button type="button" className="button button-quiet" onClick={() => localFilesInput.current?.click()}>Choose files</button>
            <button type="button" className="button button-quiet" onClick={() => localFolderInput.current?.click()}>Choose folder</button>
          </div>
          <input ref={localFilesInput} type="file" multiple accept="audio/*,.wav,.aif,.aiff,.flac" onChange={chooseLocal} hidden aria-label="Choose sample files" />
          <input ref={element => { localFolderInput.current = element; element?.setAttribute('webkitdirectory', '') }} type="file" multiple onChange={chooseLocal} hidden aria-label="Choose sample folder" />
        </div>
        <p className="samples-local-note">Local previews stay in this browser tab. Nothing is written until you open your CF card. No USB connection is needed.</p>
        {error && <p role="alert" className="file-error">{error}</p>}
        <p role="status" className="samples-notice">{notice}</p>
        {localList.length > 0 && (
          <div className="samples-workspace">
            <div>
              <div className="samples-list-head">
                <strong>{localList.length} sample{localList.length === 1 ? '' : 's'}</strong>
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => {
                    stopRowPreview()
                    setLocalList([])
                    setSelectedLocal(undefined)
                    setNotice('Local selection cleared. Your files are unchanged.')
                  }}
                >
                  Clear selection
                </button>
              </div>
              <LocalFolder
                folder={sampleTree(localList)}
                selected={selectedLocal?.id}
                playingId={activePlayingId}
                onSelect={setSelectedLocal}
                onTogglePlay={sample => void toggleRowPreview(sample.id, sample.file.name, async () => sample.file)}
              />
            </div>
            {selectedLocal
              ? <LocalPreview key={selectedLocal.id} sample={selectedLocal} active={active} onPlay={stopRowPreview} />
              : <p className="samples-preview">Select a sample to preview it.</p>}
          </div>
        )}
      </>
    ) : (
      <>
        <div className="samples-card-bar">
          <div className="samples-card-meta">
            <strong>{scan.rootName}</strong>
            <span>
              {scan.samples.length} sample{scan.samples.length === 1 ? '' : 's'} · {sampleSize(scan.totalBytes)}
              {scan.projectCount > 0 && ` · ${scan.projectCount} project${scan.projectCount === 1 ? '' : 's'}`}
              {scan.incompatibleCount > 0 && <> · <em className="samples-warn-inline">{scan.incompatibleCount} need conversion</em></>}
            </span>
          </div>
          <div className="samples-actions">
            <button type="button" className="button button-quiet" disabled={busy || syncing} onClick={() => void refreshCard(cardRoot, undefined, undefined, scan)}>
              <Icon name="restore" size={15} />{syncing ? 'Syncing…' : 'Refresh'}
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={() => setNewFolderParent(activeFolder)}>
              <Icon name="plus" size={15} />New folder
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={disconnectCard}>
              Close card
            </button>
          </div>
        </div>

        {!scan.looksLikeOctatrackCard && (
          <p className="samples-compat-warn samples-card-hint">
            <Icon name="warn" size={14} /> No <code>AUDIO</code> folder or <code>project.work</code> found here — double-check that you opened your Octatrack CF card.
          </p>
        )}

        {allIncompatible.length > 0 && (
          <div className="samples-bulk-bar">
            <div className="samples-bulk-copy">
              <span className="samples-compat-warn">
                <Icon name="warn" size={14} /> {allIncompatible.length} unsupported sample{allIncompatible.length === 1 ? '' : 's'} on this card
              </span>
              {folderIncompatible.length > 0 && folderIncompatible.length < allIncompatible.length && (
                <span className="samples-muted">
                  {folderIncompatible.length} inside <code>{activeFolder}</code>
                </span>
              )}
            </div>
            <div className="samples-actions">
              {folderIncompatible.length > 0 && folderIncompatible.length < allIncompatible.length && (
                <button
                  type="button"
                  className="button button-quiet"
                  disabled={busy}
                  onClick={() => requestBulkConvert(folderIncompatible, `in “${baseNameOf(activeFolder)}”`)}
                >
                  Convert {folderIncompatible.length} in “{baseNameOf(activeFolder)}”
                </button>
              )}
              <button
                type="button"
                className="button button-primary"
                disabled={busy}
                onClick={() => requestBulkConvert(allIncompatible, 'on this card')}
              >
                Convert all {allIncompatible.length} to {bitDepth}-bit WAV
              </button>
            </div>
          </div>
        )}

        {localList.length > 0 && (
          <div className="samples-staged-bar">
            <span>{localList.length} local file{localList.length === 1 ? '' : 's'} staged in this tab.</span>
            <div className="samples-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={busy}
                onClick={async () => {
                  const staged = localList.map(item => ({
                    file: item.file,
                    relativeFolder: parentFolderOf(item.path),
                  }))
                  setLocalList([])
                  setSelectedLocal(undefined)
                  await handleCardUpload(staged, activeFolder)
                }}
              >
                Upload staged to {activeFolder || 'card root'}
              </button>
              <button type="button" className="button button-quiet" disabled={busy} onClick={() => { setLocalList([]); setSelectedLocal(undefined) }}>
                Discard staged
              </button>
            </div>
          </div>
        )}

        {newFolderParent !== null && (
          <NewFolderDialog
            initialParent={newFolderParent}
            folders={scan?.folders ?? []}
            busy={busy}
            onCreate={(name, parent) => void executeCreateFolder(name, parent)}
            onCancel={() => setNewFolderParent(null)}
          />
        )}

        <div
          className={`samples-drop samples-card-drop${dropZoneActive ? ' is-drop-target' : ''}`}
          onDragOver={event => { event.preventDefault(); setDropZoneActive(true) }}
          onDragLeave={() => setDropZoneActive(false)}
          onDrop={event => void handleFolderDrop(event, activeFolder)}
        >
          <p>
            Drop audio files or folders to upload into <code>{activeFolder || '/'}</code>.
            Compatible 44.1 kHz 16/24-bit WAV &amp; AIFF pass through untouched; everything else converts to 44.1 kHz {bitDepth}-bit WAV.
          </p>
          <div className="samples-actions">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => cardFilesInput.current?.click()}>
              Upload files
            </button>
            <button type="button" className="button button-quiet" disabled={busy} onClick={() => cardFolderInput.current?.click()}>
              Upload folder
            </button>
          </div>
          <input
            ref={cardFilesInput}
            type="file"
            multiple
            accept="audio/*,.wav,.aif,.aiff,.flac,.mp3,.ogg,.m4a,.aac,.opus"
            onChange={event => {
              const list = inputsFromFileList(event.target.files ?? [])
              event.target.value = ''
              if (list.length > 0) void handleCardUpload(list, activeFolder)
            }}
            hidden
            aria-label="Upload sample files to card"
          />
          <input
            ref={element => { cardFolderInput.current = element; element?.setAttribute('webkitdirectory', '') }}
            type="file"
            multiple
            onChange={event => {
              const list = inputsFromFileList(event.target.files ?? [])
              event.target.value = ''
              if (list.length > 0) void handleCardUpload(list, activeFolder)
            }}
            hidden
            aria-label="Upload sample folder to card"
          />
        </div>

        {progress && (
          <div className="samples-progress" role="status">
            <div className="samples-progress-head">
              <span>
                {progressLabel} {Math.min(progress.completed + 1, progress.total)} of {progress.total}
                {progress.currentName ? `: ${progress.currentName}` : ''}…
              </span>
              {canCancelProgress && (
                <button
                  type="button"
                  className="button button-quiet"
                  disabled={cancelling}
                  onClick={() => { cancelBulkRef.current = true; setCancelling(true) }}
                >
                  {cancelling ? 'Stopping…' : 'Stop after current file'}
                </button>
              )}
            </div>
            <progress value={progress.completed} max={Math.max(1, progress.total)} />
          </div>
        )}

        {confirm?.kind === 'delete-folder' && (
          <DeleteFolderDialog
            key={confirm.folder}
            folder={confirm.folder}
            sampleCount={confirm.sampleCount}
            referencedCount={confirm.referencedCount}
            busy={busy}
            onDelete={() => void executeDeleteFolder(confirm.folder)}
            onCancel={() => setConfirm(null)}
          />
        )}

        {confirm && (confirm.kind === 'bulk-convert' || (confirm.kind !== 'delete-folder' && confirm.sample.path !== selectedCardPath)) && (
          <div className="samples-confirm" role="alertdialog" aria-label="Confirm card change">
            {confirm.kind === 'bulk-convert' && (
              <>
                <p>
                  <strong>
                    Convert {confirm.samples.length} unsupported sample{confirm.samples.length === 1 ? '' : 's'} {confirm.scopeLabel} to 44.1 kHz {bitDepth}-bit WAV?
                  </strong>{' '}
                  Each file will be replaced in place on the CF card. Non-WAV files (like MP3 or AIFF) will become <code>.wav</code> with paired <code>.ot</code> files renamed to match. Paired <code>.ot</code> trim and slice points are stored in sample frames, so converting from another sample rate will shift them.
                  {confirm.referencedCount > 0 && (
                    <span className="samples-warn-inline">
                      {' '}Warning: {confirm.referencedCount} of these {confirm.referencedCount === 1 ? 'is' : 'are'} referenced in a project on this card.
                    </span>
                  )}
                </p>
                <div className="samples-actions">
                  <button type="button" className="button button-primary" disabled={busy} onClick={() => void executeBulkConvert(confirm.samples)}>
                    Convert {confirm.samples.length} sample{confirm.samples.length === 1 ? '' : 's'}
                  </button>
                  <button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
                </div>
              </>
            )}
            {confirm.kind === 'delete-sample' && (
              <>
                <p>
                  <strong>Delete {confirm.sample.name}?</strong>
                  {confirm.sample.otName && <> Its paired <code>{confirm.sample.otName}</code> file will also be deleted.</>}
                  {confirm.sample.references.length > 0 && (
                    <span className="samples-warn-inline">
                      {' '}Warning: referenced in {confirm.sample.references.length} project slot{confirm.sample.references.length === 1 ? '' : 's'} ({confirm.sample.references.map(r => r.project).join(', ')}).
                    </span>
                  )}
                </p>
                <div className="samples-actions">
                  <button type="button" className="button button-primary samples-danger-confirm" disabled={busy} onClick={() => void executeDeleteSample(confirm.sample)}>
                    Confirm delete
                  </button>
                  <button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
                </div>
              </>
            )}
            {confirm.kind === 'rename-sample' && (
              <>
                <p>
                  <strong>Rename {confirm.sample.name} to {confirm.newName}?</strong>{' '}
                  <span className="samples-warn-inline">
                    Used in {confirm.sample.references.length} project slot{confirm.sample.references.length === 1 ? '' : 's'} — renaming will leave those slots pointing to the old filename.
                  </span>
                </p>
                <div className="samples-actions">
                  <button type="button" className="button button-primary" disabled={busy} onClick={() => void executeRenameSample(confirm.sample, confirm.newName)}>
                    Rename anyway
                  </button>
                  <button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
                </div>
              </>
            )}
            {confirm.kind === 'move-sample' && (
              <>
                <p>
                  <strong>Move {confirm.sample.name} to {confirm.targetFolder || 'card root'}?</strong>{' '}
                  <span className="samples-warn-inline">
                    Used in {confirm.sample.references.length} project slot{confirm.sample.references.length === 1 ? '' : 's'} — moving it will leave those slots pointing to the old path.
                  </span>
                </p>
                <div className="samples-actions">
                  <button type="button" className="button button-primary" disabled={busy} onClick={() => void executeMoveSample(confirm.sample, confirm.targetFolder)}>
                    Move anyway
                  </button>
                  <button type="button" className="button button-quiet" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
                </div>
              </>
            )}
          </div>
        )}

        {error && <p role="alert" className="file-error">{error}</p>}
        <p role="status" className="samples-notice">{notice}</p>

        <div className="samples-workspace">
          <div className="samples-browser">
            <div className="samples-filter-bar">
              <input
                type="search"
                placeholder="Filter samples…"
                aria-label="Filter samples"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
              <div className="samples-filter-chips" role="group" aria-label="Filter by status">
                <button type="button" className="button button-quiet" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
                <button type="button" className="button button-quiet" aria-pressed={filter === 'incompatible'} onClick={() => setFilter('incompatible')}>Needs conversion</button>
                <button type="button" className="button button-quiet" aria-pressed={filter === 'referenced'} onClick={() => setFilter('referenced')}>In use</button>
              </div>
            </div>

            <div className="samples-list-head">
              <button
                type="button"
                className={`samples-root-btn${activeFolder === '' ? ' is-active' : ''}${dropFolder === '' ? ' is-drop-target' : ''}`}
                onClick={() => setActiveFolder('')}
                onDragOver={event => handleFolderDragOver(event, '')}
                onDragLeave={() => handleFolderDragLeave('')}
                onDrop={event => void handleFolderDrop(event, '')}
              >
                / {scan.rootName}
              </button>
              {activeFolder && (() => {
                const deleteBlockReason = folderDeleteProtectionReason(activeFolder, scan)
                return (
                  <button
                    type="button"
                    className="text-button samples-danger-link"
                    disabled={busy || Boolean(deleteBlockReason)}
                    title={deleteBlockReason}
                    onClick={() => requestDeleteFolder(activeFolder)}
                  >
                    Delete “{baseNameOf(activeFolder)}”
                  </button>
                )
              })()}
            </div>

            {cardTree && (cardTree.children.length > 0 || cardTree.samples.length > 0) ? (
              <CardTreeBranch
                node={cardTree}
                selectedSamplePath={selectedCardPath}
                playingId={activePlayingId}
                activeFolder={activeFolder}
                dropFolder={dropFolder}
                expandedFolders={expandedFolders}
                expandAll={isFiltering}
                busy={busy}
                onToggleFolder={handleToggleFolder}
                onAddSubfolder={handleAddSubfolder}
                onSelectSample={handleSelectCardSample}
                onTogglePlay={handleToggleCardPlay}
                onSampleDragStart={handleSampleDragStart}
                onFolderDragOver={handleFolderDragOver}
                onFolderDragLeave={handleFolderDragLeave}
                onFolderDrop={(event, folder) => void handleFolderDrop(event, folder)}
              />
            ) : (
              <p className="samples-empty">
                {scan.samples.length === 0
                  ? 'No audio samples on this folder yet. Drop files above to upload.'
                  : 'No samples match this filter.'}
              </p>
            )}
          </div>

          {selectedCardSample ? (
            <CardSampleInspector
              key={selectedCardSample.path}
              cardRoot={cardRoot}
              sample={selectedCardSample}
              folders={scan.folders}
              targetBitDepth={bitDepth}
              active={active}
              busy={busy}
              confirm={confirm}
              onPlay={stopRowPreview}
              onRename={requestRename}
              onMove={requestMove}
              onDelete={sample => setConfirm({ kind: 'delete-sample', sample })}
              onConvert={sample => void executeConvertSample(sample)}
              onConfirmAction={pending => {
                if (pending.kind === 'delete-sample') void executeDeleteSample(pending.sample)
                else if (pending.kind === 'rename-sample') void executeRenameSample(pending.sample, pending.newName)
                else if (pending.kind === 'move-sample') void executeMoveSample(pending.sample, pending.targetFolder)
              }}
              onCancelConfirm={() => setConfirm(null)}
            />
          ) : (
            <div className="samples-preview samples-preview-empty">
              <p>Select a sample to inspect format compatibility, rename, move, or delete — or click the play button on any row to audition it directly.</p>
              <p className="samples-muted">Tip: drag any sample onto a folder on the left to reorganize it.</p>
            </div>
          )}
        </div>
      </>
    )}
  </section>
}
