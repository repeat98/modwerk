import { useState } from 'react'
import { deviceHref } from '../devices/registry'
import { readSyntaktIdentity } from '../engine/elektron/syntakt-link'
import type { MidiAccessLike } from '../engine/elektron/os-upgrade-midi'

type Identity = Awaited<ReturnType<typeof readSyntaktIdentity>>

export function SyntaktStatus() {
  const supported = typeof navigator.requestMIDIAccess === 'function'
  const [reading, setReading] = useState(false)
  const [identity, setIdentity] = useState<Identity>()
  const [error, setError] = useState<string>()

  async function read() {
    setReading(true)
    setIdentity(undefined)
    setError(undefined)
    try {
      const access = await navigator.requestMIDIAccess({ sysex: true })
      setIdentity(await readSyntaktIdentity(access as unknown as MidiAccessLike))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The Syntakt could not be read.')
    } finally {
      setReading(false)
    }
  }

  return <div className="configuration-page">
    <header className="configuration-header">
      <a className="text-button" href={deviceHref('syntakt')}>Back to Syntakt</a>
      <h1>Syntakt Status</h1>
    </header>
    <section className="configuration-section" aria-label="USB identity" aria-busy={reading}>
      <p>Set the Syntakt’s USB mode to USB MIDI, then connect it to read the Modwerk development base identity.</p>
      {supported
        ? <button className="button" type="button" disabled={reading} onClick={read}>
          {reading ? 'Reading…' : identity ? 'Read again' : 'Connect'}
        </button>
        : <p>This browser does not support Web MIDI. Use the developer CLI to read the identity.</p>}
      {error && <p role="alert">{error}</p>}
      {identity && <dl aria-live="polite">
        <dt>Base</dt><dd>{identity.base}</dd>
        <dt>Build</dt><dd>{identity.build}</dd>
        <dt>Stock OS</dt><dd>{identity.stock}</dd>
      </dl>}
    </section>
  </div>
}
