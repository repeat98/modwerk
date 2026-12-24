import { moduleCaution } from '../catalog/module-cautions'
import { MODULES } from '../catalog/modules'
import { firstMachinesThatFit } from '../catalog/octatrack-resource-measurements'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { Icon } from './Icon'

/** CPU load is independent of the library's maturity badge. USB Audio has a separate streaming warning. */
export function CpuLabel({ id }: { id: string }) {
  const caution = moduleCaution(id)
  return caution && <span className="module-cpu" data-tier={caution.tier}>{caution.tier === 'heavy' ? 'Heavy CPU' : 'High CPU'}</span>
}

const nameOf = (id: string) => MODULES.find(module => module.id === id)?.name ?? id

/** What fits, before the sync. Every track in use trigs on the same step here: the case with the least room. */
function SynthAdvice({ synths, running }: { synths: readonly string[]; running: readonly string[] }) {
  const fit = (tracks: number) => new Intl.ListFormat('en', { type: 'disjunction' }).format(firstMachinesThatFit(synths, running, tracks).map(nameOf))
  const four = fit(4), eight = fit(8)
  return <p>{synths.length > 1 && 'Plan on one of these synths per Part. '}
    With four tracks in use, {four ? `${four} fits; with eight, ${eight ? eight + ' fits' : 'often none'}` : 'often none fits'}.
    {' '}Let the pattern play for five seconds before you pick one, so the Octatrack can measure it.</p>
}

type Props = { ids: readonly string[]; off: readonly string[]; onEdit?: () => void; synced?: boolean }

/** The whole target set matters, including modules already installed. An installed module may be switched off. */
export function SetCpuNotice({ ids, off, onEdit, synced }: Props) {
  if (!ids.length) return null
  const usb = ids.includes(USB_AUDIO_MODULE)
  const mixed = usb && ids.length > 1
  // Only the flagged modules reach this notice; no other one costs anything at rest in the shipped table.
  const running = ids.filter(id => !off.includes(id)), synths = running.filter(id => MODULES.find(module => module.id === id)?.category === 'machines')
  const heavy = ids.some(id => moduleCaution(id)?.tier === 'heavy')
  const heading = mixed ? 'These modules may not run together'
    : usb ? 'USB Audio uses CPU while streaming'
    : heavy ? 'Heavy CPU load' : 'High CPU load'
  const advice = usb
    ? 'While USB Audio is streaming, the Octatrack may block a machine or effect, or silence one that’s playing. MAIN or MAIN + CUE with INPUTS OFF costs least; 16 channels cost about three times as much.'
    : 'On a busy pattern, the Octatrack may block a machine or effect, or silence one that’s playing.'
  return <div className="module-caution set-cpu" role="note" data-tier={heavy ? 'heavy' : 'high'}>
    <div className="set-cpu-heading">
      <Icon name="warn" size={20} />
      <strong>{synced ? 'Studio only, not for live' : heading}</strong>
      {onEdit && <button className="button" type="button" onClick={onEdit}>Edit set</button>}
    </div>
    <div className="set-cpu-body">
      <ul>{ids.map(id => <li key={id}>{nameOf(id)}<CpuLabel id={id}/>{off.includes(id) && <span>Off</span>}</li>)}</ul>
      {!synced && !usb && synths.length > 0 ? <SynthAdvice synths={synths} running={running} />
        : (!synced || usb) && <p>{!synced && synths.length > 1 && 'Plan on one of these synths per Part. '}{advice}</p>}
      {synced && <p>
        {!usb && <>{ids.length === 1 ? 'It puts' : 'They put'} a heavy load on the Octatrack and can drop out or crackle when a pattern gets busy. </>}
        <span className="set-cpu-live"><b>Before you play live</b>, switch {ids.length === 1 ? 'it' : 'them'} off on the Octatrack in <code className="menu-path">PROJECT › MODWERK › MODULES</code>, or sync a set without {ids.length === 1 ? 'it' : 'them'}.</span>
      </p>}
      {usb && (synced || onEdit) && <p className="set-cpu-help"><b>CPU FULL with USB Audio?</b> Close the audio stream in your DAW, then try again. Stopping playback can leave the stream open.</p>}
      {synced && !usb && <p className="set-cpu-help"><b>CPU FULL on a pattern you haven’t played yet?</b> Let it play for five seconds and pick again. Otherwise resample the sound and play the sample.</p>}
    </div>
  </div>
}
