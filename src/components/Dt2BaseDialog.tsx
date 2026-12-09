import { useEffect, useRef } from 'react'
import { DEVICES_BY_ID } from '../devices/registry'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { usbUpgradePort } from '../engine/elektron/usb-upgrade'
import { useDigiBuild } from '../hooks/useDigiBuild'
import { useDigiFirmware } from '../hooks/useDigiFirmware'
import { BaseDialogFrame } from './BaseDialogFrame'
import { DigiFirmwarePanel } from './DigiFirmwarePanel'
import { ElektronSendDialog } from './ElektronSendDialog'

const NO_MODULES: readonly string[] = []

/**
 * Installs or updates the Digitakt II's base from its page, as the Octatrack's BaseInstallDialog does: the base alone,
 * built in this browser from the musician's OS file (or Modwerk's copy), then sent over USB as an OS update that YES on
 * the unit installs. Modules come after, by sync. The page's link stops reading meanwhile, so the send has the line.
 */
export function Dt2BaseDialog({ link, update, onClose }: { link: Dt2Link; update: boolean; onClose: () => void }) {
  const device = DEVICES_BY_ID['digitakt-ii'], firmware = useDigiFirmware('digitakt-ii')
  const ready = firmware.state === 'ready' && !!firmware.file, release = ready ? firmware.firmware?.release : undefined
  const { state, check, build } = useDigiBuild('digitakt-ii', ready ? firmware.file : undefined, release, NO_MODULES, undefined, true)
  useEffect(() => { let release: (() => void) | undefined, gone = false; void link.hold().then(free => { if (gone) free(); else release = free }); return () => { gone = true; release?.() } }, [link])
  // One check, then one build, as soon as there is a file: the base alone needs no choice.
  const started = useRef('')
  useEffect(() => {
    if (!release) return
    if (state.phase === 'idle' && started.current !== release) { started.current = release; check() }
    else if (state.phase === 'ready') void build(state.device.default_version)
  }, [release, state.phase]) // eslint-disable-line react-hooks/exhaustive-deps
  const finished = useRef(false)
  const result = state.phase === 'built' ? state.result : undefined
  if (result) return <ElektronSendDialog name={device.name} model={usbUpgradePort('digitakt-ii')!} file={{ name: 'Modwerk-digitakt-ii-' + result.files[0].name, data: result.files[0].data }} recovery={result.recovery || device.firmware?.recovery} onClose={onClose} />
  const busy = state.phase === 'loading' || state.phase === 'checking' || state.phase === 'building'
  const message = !ready ? 'Add your Digitakt II OS file. The base is built from it in this browser; nothing is uploaded.'
    : state.phase === 'blocked' || state.phase === 'failed' ? state.error
    : state.phase === 'building' ? state.log : 'Building the base in this browser…'
  return <BaseDialogFrame canClose={state.phase !== 'building'} busy={busy} focus={state.phase} finishedRef={finished} onClose={onClose}
    footer={<button type="button" className="button button-quiet" onClick={onClose}>Close</button>}>
    <header className="base-install-header"><h2 id="base-install-title" tabIndex={-1}>{update ? 'Update the base' : 'Install the base'} <span className="module-beta-badge">Beta</span></h2></header>
    <p id="base-install-intro" className="base-install-intro">Modwerk base {DT2_BASE_VERSION} for your Digitakt II: it adds the USB link, so the page can sync module sets, and keeps them on the +Drive. {update ? 'The modules it keeps stay.' : 'Your projects and samples stay.'}</p>
    <section className="base-install-stage" aria-labelledby="base-stage-title">
      <h3 id="base-stage-title" data-stage-title tabIndex={-1}>{ready ? 'Build' : 'Your OS file'}</h3>
      <DigiFirmwarePanel name={device.name} releases={device.firmware?.releases ?? []} firmware={firmware} />
      <p role={state.phase === 'blocked' || state.phase === 'failed' ? 'alert' : 'status'}>{message}</p>
    </section>
  </BaseDialogFrame>
}
