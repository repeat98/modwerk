import { Dt2Link } from '../engine/elektron/dt2-unit-link'

// Stand-ins for the Digitakt II's link (App makes the real one for beta testers on a computer only): the sidebar card
// and the page render from them exactly as from a link with nothing connected, and neither ever asks for MIDI.
let dormant: Dt2Link | undefined, noMidi: Dt2Link | undefined

/** Not connected, and never connecting: no MIDI request, and no auto-connect (it is never granted). The card's step and
 * the gated page lead elsewhere instead of calling connect(), which would only fail. */
export function dormantDt2Link() {
  return dormant ??= new Dt2Link(() => Promise.reject(new Error('Join the beta to connect your Digitakt II.')), async () => false)
}

/** A browser that can't reach the unit (phones, tablets): the page says so, as it does without Web MIDI. */
export function noMidiDt2Link() {
  return noMidi ??= new Dt2Link(null)
}
