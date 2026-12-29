import { useRef, useState } from 'react'
import { Icon } from './Icon'
import type { useDigiFirmware } from '../hooks/useDigiFirmware'

export function DigiFirmwarePanel({ name, releases, firmware }: { name: string; releases: string[]; firmware: ReturnType<typeof useDigiFirmware> }) {
  const input = useRef<HTMLInputElement>(null), [dragging, setDragging] = useState(false), [selectionError, setSelectionError] = useState<string>()
  const checking = firmware.state === 'reading' || firmware.state === 'restoring'
  const busy = checking || firmware.hostedLoading, inspection = firmware.firmware
  // Modwerk's copy (docs/HOSTED_BASES.md): the musician needs no file, and may still bring their own.
  const hosted = !!firmware.hosted && !!inspection, offered = firmware.hostedReleases.length > 0
  function choose(files: FileList | null) {
    if (checking || !files?.length) return
    if (files.length !== 1) { setSelectionError('Choose one original OS file at a time.'); return }
    setSelectionError(undefined)
    void firmware.inspect(files[0])
  }
  const title = busy ? firmware.state === 'restoring' ? 'Checking saved firmware…' : firmware.hostedLoading ? 'Getting Modwerk’s copy…' : 'Checking your firmware…'
    : hosted ? name + ' OS ' + inspection.release : inspection?.name ?? 'Original ' + name + ' OS ' + releases.join(' or ')
  const detail = hosted ? 'Provided by Modwerk · SHA-256 verified · ' + (inspection.bytes / 1024).toFixed(0) + ' KB'
    : inspection ? 'OS ' + inspection.release + ' · SHA-256 verified · ' + (inspection.bytes / 1024).toFixed(0) + ' KB' : 'Drop your extracted .syx here, or choose it from your device.'
  return <>
    <input ref={input} type="file" accept=".syx" aria-label={'Choose original ' + name + ' firmware'} hidden disabled={checking} onChange={event => { choose(event.target.files); event.target.value = '' }} />
    <div className={'firmware-drop ' + (dragging ? 'is-dragging ' : '') + (inspection ? 'is-verified' : '')} aria-busy={busy}
      onDragOver={event => event.preventDefault()} onDragEnter={() => setDragging(true)} onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files) }}>
      <span className="file-symbol"><Icon name={inspection ? 'check' : 'file'} size={26} /></span>
      <div className="file-copy" aria-live="polite"><strong>{title}</strong><span>{detail}</span></div>
      {hosted && firmware.hostedReleases.length > 1 && <label className="firmware-release"><span className="sr-only">OS version</span>
        <select value={inspection.release} disabled={busy} onChange={event => firmware.chooseHosted(event.target.value)}>{firmware.hostedReleases.map(os => <option key={os} value={os}>OS {os}</option>)}</select></label>}
      <button className="button button-quiet" disabled={checking} onClick={() => input.current?.click()}>{hosted ? 'Use my own file' : inspection ? 'Change file' : 'Choose file'}</button>
    </div>
    {(selectionError || firmware.error) && <p className="file-error" role="alert">{selectionError || firmware.error}</p>}
    {!inspection && firmware.hostedError && <p className="file-error" role="status">{firmware.hostedError}</p>}
    {firmware.retryVerification && !busy && <button type="button" className="text-button" onClick={firmware.retryVerification}>Retry saved OS verification</button>}
    {!inspection && !busy && offered && !firmware.retryVerification && (firmware.hostedError || firmware.error) &&
      <button type="button" className="text-button" onClick={() => firmware.chooseHosted(firmware.hostedReleases[0])}>Retry OS download</button>}
    {firmware.storageError && !hosted && <p className="file-error" role="status">{firmware.storageError}</p>}
    <div className="file-footnote"><span>{hosted ? 'No file needed. The newest supported OS is selected; your unit takes it with the build.' : inspection ? firmware.saved ? 'Saved on this device and verified again each time you return.' : 'Verified for this session.' : 'Saved in this browser after verification. Never uploaded.'}</span>
      {!hosted && !busy && (inspection || firmware.storageError || firmware.retryVerification) && <button className="text-button" onClick={() => void firmware.remove()}>{offered ? 'Use Modwerk’s copy' : 'Remove from device'}</button>}</div>
    {!hosted && <p className="firmware-help"><a href="#faq/base-firmware">Where do I get the .syx? Read the FAQ <Icon name="arrow" size={14}/></a></p>}
  </>
}
