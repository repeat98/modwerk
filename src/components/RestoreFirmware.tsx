import { useState } from 'react'
import { Icon } from './Icon'
import { OfficialLink } from './OfficialLink'
import { RELEASE_NOTES, SYSEX_GUIDE, TRANSFER_GUIDE } from './recovery-faq'

const machines: Record<string, string> = {
  octatrack: 'Octatrack MKI / MKII',
  digitakt: 'Digitakt',
  'digitakt-ii': 'Digitakt II',
  digitone: 'Digitone',
  'digitone-keys': 'Digitone Keys',
  'analog-rytm-mkii': 'Analog Rytm MKII',
  'analog-four-mkii': 'Analog Four MKII',
  'model-cycles': 'Model:Cycles',
  'zoom-ms-70cdr': 'Zoom MS-70CDR',
}
const elektron = 'https://www.elektron.se/support-downloads/'
const zoom = 'https://zoomcorp.com/en/us/multi-effects/multistomp-pedals/ms-70cdr/ms-70cdr-support/'

export function RestoreFirmware({ machine, firmwarePaused }: { machine?: string; firmwarePaused: boolean }) {
  const [id, setId] = useState(machine && Object.hasOwn(machines, machine) ? machine : 'octatrack')
  return <div className="hiatus-restore-layout">
    <RestoreNote id={id} firmwarePaused={firmwarePaused} />
    <div className="hiatus-restore">
      <p>Choose your instrument to find the original firmware and instructions from the manufacturer.</p>
      <label htmlFor="restore-model">Your instrument</label>
      <select id="restore-model" value={id} onChange={event => setId(event.target.value)}>
        {Object.entries(machines).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <div key={id}>
        {id === 'octatrack' ? <Octatrack /> : id === 'zoom-ms-70cdr' ? <Zoom /> : <Elektron id={id} />}
      </div>
    </div>
  </div>
}

function RestoreNote({ id, firmwarePaused }: { id: string; firmwarePaused: boolean }) {
  const pedal = id === 'zoom-ms-70cdr'
  const samples = ['octatrack', 'digitakt', 'digitakt-ii', 'analog-rytm-mkii'].includes(id)
  const backup = pedal ? 'effects and patches' : samples ? 'projects, sounds, samples and module sets' : 'projects, sounds and module sets'
  return <aside className="hiatus-restore-note" aria-labelledby="keep-playing">
    <h2 id="keep-playing">You don’t have to do anything.</h2>
    <p>If you’re happy with your setup, keep making music. The hiatus doesn’t change what’s already installed.</p>
    <h3><Icon name="shield" size={18} />Before you restore</h3>
    <div aria-live="polite" aria-atomic="true">
      <p>Back up your {backup} first.</p>
      {firmwarePaused && <p>During the hiatus, you won’t be able to reinstall {pedal ? 'the base or effects' : 'the Modwerk base'} through this site.</p>}
    </div>
  </aside>
}

function Octatrack() {
  return <>
    <h2>Reinstall Elektron’s OS from the card</h2>
    <p>Save your project with <strong>SYNC TO CARD</strong> and back up the entire CompactFlash card to your computer. Projects that use modules may sound different on the original OS.</p>
    <ol>
      <li>Get the original OS from Elektron for your <OfficialLink href={elektron + 'octatrack-mki'}>MKI</OfficialLink> or <OfficialLink href={elektron + 'octatrack-mkii'}>MKII</OfficialLink>. Unzip the download.</li>
      <li>Open <strong>PROJECT → SYSTEM → USB DISK MODE</strong> or use a card reader. Make the original <code>.bin</code> the only OS file at the top level of the card.</li>
      <li>Eject the card safely. Leave USB disk mode or put the card back in the Octatrack with the power off.</li>
      <li>On the Octatrack, choose <strong>PROJECT → SYSTEM → OS UPGRADE</strong> and confirm with <strong>YES</strong>. Keep it powered until it restarts.</li>
    </ol>
    <p><OfficialLink href={RELEASE_NOTES}>Elektron’s Octatrack update guide</OfficialLink></p>
    <details>
      <summary>If the Octatrack won’t start</summary>
      <p>Wait for any update to finish. Connect a MIDI interface’s OUT to the Octatrack’s DIN MIDI IN. Hold <strong>FUNC</strong> (FUNCTION on MKI) while switching on, then press <strong>TRIG 3</strong> for <strong>MIDI UPGRADE</strong>.</p>
      <p>Send Elektron’s original <code>.syx</code> using <OfficialLink href={SYSEX_GUIDE}>Transfer’s startup menu procedure</OfficialLink>. The Octatrack’s USB port can’t do this. Keep power on through startup. If the menu or update fails, contact <OfficialLink href={elektron}>Elektron support</OfficialLink>.</p>
    </details>
  </>
}

function Elektron({ id }: { id: string }) {
  return <>
    <h2>Reinstall the original {machines[id]} OS</h2>
    <p>Check that the OS matches the exact model printed on your instrument.</p>
    <ol>
      <li>Download and unzip <OfficialLink href={elektron + (id === 'model-cycles' ? 'modelcycles' : id)}>Elektron’s {machines[id]} OS</OfficialLink>.</li>
      <li>Close other MIDI apps and tabs using the instrument. Connect it by USB, open <OfficialLink href={elektron + 'transfer'}>Elektron Transfer</OfficialLink> and select it for MIDI input and output.</li>
      <li>Connect in Transfer, drop the original <code>.syx</code> file into the window and confirm on the instrument when prompted. Keep it powered until startup finishes.</li>
    </ol>
    <p><OfficialLink href={TRANSFER_GUIDE}>Elektron’s USB update guide</OfficialLink></p>
    <details>
      <summary>If the {machines[id]} won’t start</summary>
      <p>Wait for any update to finish. Use a MIDI interface connected to the instrument’s {id === 'model-cycles' ? '3.5 mm MIDI IN with the correct TRS adapter' : 'physical MIDI ports'}. The startup menu can’t receive the OS over USB.</p>
      <p>Follow the startup menu instructions in your model’s manual and <OfficialLink href={SYSEX_GUIDE}>Elektron’s SysEx guide</OfficialLink> with the original <code>.syx</code>. If that fails, contact <OfficialLink href={elektron}>Elektron support</OfficialLink>.</p>
    </details>
  </>
}

function Zoom() {
  return <>
    <h2>Reinstall Zoom’s MS-70CDR firmware</h2>
    <p><strong>Zoom’s updater replaces the contents of the effects area.</strong></p>
    <ol>
      <li>Get <OfficialLink href={zoom}>Zoom’s MS-70CDR 2.10 updater</OfficialLink> for your computer and unzip it. Check the exact model on the pedal.</li>
      <li>Close apps and tabs using the pedal. Hold <strong>Up + Down</strong> while connecting it by USB to enter update mode.</li>
      <li>Run Zoom’s updater and follow its instructions. Keep power and USB connected until it finishes.</li>
    </ol>
  </>
}
