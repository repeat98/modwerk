import { moduleCaution } from '../catalog/module-cautions'
import { MODULES } from '../catalog/modules'
import { tracksBesideFirst } from '../catalog/octatrack-resource-measurements'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { Icon } from './Icon'

/** CPU load is independent of the library's maturity badge. USB Audio has a separate streaming warning. */
export function CpuLabel({ id }: { id: string }) {
  const caution = moduleCaution(id)
  return caution && <span className="module-cpu" data-tier={caution.tier}>{caution.tier === 'heavy' ? 'Heavy CPU' : 'High CPU'}</span>
}

const nameOf = (id: string) => MODULES.find(module => module.id === id)?.name ?? id

/** What fits, before the sync. Every track in use trigs on the same step here: the case with the least room. */
function SynthAdvice({ synths }: { synths: readonly string[] }) {
  const fits = synths.filter(id => tracksBesideFirst(id) === 8), tight = synths.filter(id => !fits.includes(id))
  return <p>
    {fits.length > 0 && `${new Intl.ListFormat('en', { type: 'disjunction' }).format(fits.map(nameOf))} fits on a Part even with samples on the other seven tracks. `}
    {tight.map(id => `${nameOf(id)} fits only with ${Math.max(0, tracksBesideFirst(id))} tracks in use or fewer. `)}
    {synths.length > 1 ? 'Effects take room too, and the Octatrack may block a second synth.' : 'Effects take room too.'}
  </p>
}

type Props = { ids: readonly string[]; off: readonly string[]; onEdit?: () => void; synced?: boolean }

/** The whole target set matters, including modules already installed. An installed module may be switched off. */
export function SetCpuNotice({ ids, off, onEdit, synced }: Props) {
  if (!ids.length) return null
  const usb = ids.includes(USB_AUDIO_MODULE) && !off.includes(USB_AUDIO_MODULE)
  const mixed = usb && ids.length > 1
  const synths = ids.filter(id => !off.includes(id) && MODULES.find(module => module.id === id)?.category === 'machines')
  const heavy = ids.some(id => moduleCaution(id)?.tier === 'heavy')
  const heading = mixed ? 'These modules may not run together'
    : usb ? 'USB Audio uses CPU while streaming'
    : heavy ? 'Heavy CPU load' : 'High CPU load'
  const advice = usb
    ? 'While USB Audio is streaming, the Octatrack may block a machine or effect, or silence one that’s playing.'
    : 'On a busy pattern, the Octatrack may block a machine or effect, or silence one that’s playing.'
  return <div className="module-caution set-cpu" role="note" data-tier={heavy ? 'heavy' : 'high'}>
    <div className="set-cpu-heading">
      <Icon name="warn" size={20} />
      <strong>{synced ? 'Studio only, not for live' : heading}</strong>
      {onEdit && <button className="button" type="button" onClick={onEdit}>Edit set</button>}
    </div>
    <div className="set-cpu-body">
      <ul>{ids.map(id => <li key={id}>{nameOf(id)}<CpuLabel id={id}/>{off.includes(id) && <span>Off</span>}</li>)}</ul>
      {!synced && !usb && synths.length > 0 ? <SynthAdvice synths={synths} />
        : (!synced || usb) && <p>{!synced && synths.length > 1 && 'Plan on one of these synths per Part. '}{advice}</p>}
      {synced && <p>
        {!usb && <>{ids.length === 1 ? 'It puts' : 'They put'} a heavy load on the Octatrack and can drop out or crackle when a pattern gets busy. </>}
        <span className="set-cpu-live"><b>Before you play live</b>, switch {ids.length === 1 ? 'it' : 'them'} off on the Octatrack in <code className="menu-path">PROJECT › MODWERK › MODULES</code>, or sync a set without {ids.length === 1 ? 'it' : 'them'}.</span>
      </p>}
      {usb && (synced || onEdit) && <p className="set-cpu-help"><b>CPU FULL with USB Audio?</b> Close the audio stream in your DAW, then try again. Stopping playback can leave the stream open.</p>}
      {synced && !usb && <p className="set-cpu-help"><b>CPU FULL?</b> Try one demanding module at a time. For a synth, resample the sound and play the sample instead.</p>}
    </div>
  </div>
}
