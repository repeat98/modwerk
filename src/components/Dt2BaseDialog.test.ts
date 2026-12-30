// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encode8in7 } from '../engine/elektron/codec/transport'
import { HEADER, unpack7 } from '../engine/elektron/os-upgrade'
import type { MidiAccessLike, MidiIn, MidiOut } from '../engine/elektron/os-upgrade-midi'
import { usbUpgradePort } from '../engine/elektron/usb-upgrade'
import { DT2_BASE_VERSION, dt2BaseHasFx } from '../engine/elektron/dt2-base'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { DT2_FX_SCREENS } from './dt2-fx-screens'

// The OS file and the build are the hooks' (useDigiFirmware.test, useDigiBuild's); here they are ready and built.
const built = vi.hoisted(() => ({ phase: 'built' as string, check: () => {}, build: async () => {} }))
// Whether the installed base has the insert and send effects: the real answer (dt2BaseHasFx) unless a test sets `fx`.
const base = vi.hoisted(() => ({ fx: undefined as boolean | undefined }))
vi.mock('../engine/elektron/dt2-base', async importOriginal => {
  const actual = await importOriginal<typeof import('../engine/elektron/dt2-base')>()
  return { ...actual, dt2BaseHasFx: (version?: string) => base.fx ?? actual.dt2BaseHasFx(version) }
})
vi.mock('../hooks/useDigiFirmware', () => ({ useDigiFirmware: () => ({
  state: 'ready', file: new File([new Uint8Array(4)], 'Digitakt_II_OS1.17.syx'), firmware: { release: '1.17', name: 'Digitakt_II_OS1.17.syx', bytes: 4096 },
  hostedReleases: [], hostedLoading: false, hostedError: undefined, hosted: undefined, inspect: async () => {}, chooseHosted: () => {},
}) }))
vi.mock('../hooks/useDigiBuild', () => ({ useDigiBuild: () => ({
  state: built.phase === 'built' ? { phase: 'built', key: 'k', enabled: [], moduleIds: [], device: {}, result: { ok: true, files: [{ name: 'base.syx', data: new Uint8Array(5000).buffer }] } }
    : built.phase === 'preflight' ? { phase: 'failed', key: 'k', enabled: [], device: {}, error: 'The build did not pass the preflight check, so it is not offered.', problems: ['Unexpected section size', 'Unexpected section offset'] }
    : { phase: 'failed', key: 'k', enabled: [], device: {}, error: 'The OS file is not 1.17.' },
  check: built.check, build: built.build,
}) }))
const { Dt2BaseDialog, Dt2FxGuide, RESTART_MS } = await import('./Dt2BaseDialog')

let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  HTMLElement.prototype.scrollTo = () => {}
  built.phase = 'built'
  base.fx = undefined
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers() })
const click = (element: Element) => act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.includes(text))!
const text = () => container.textContent ?? ''
const until = (check: () => boolean) => vi.waitFor(() => { if (!check()) throw new Error('not yet') }, { timeout: 4000, interval: 20 })

/** The page's link as the dialog uses it: state, holds and the reads it asks for. */
function fakeLink(initial: LinkState) {
  let state = initial
  const listeners = new Set<() => void>()
  const link = {
    holds: 0, released: 0,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    getState: () => state, start: () => () => {},
    hold: async () => { link.holds++; return () => { link.released++ } },
    retry: vi.fn(async () => {}), connect: vi.fn(async () => {}),
    set: (next: LinkState) => act(() => { state = next; for (const listener of listeners) listener() }),
  }
  return link
}
/** A Digitakt II on stock's USB OS upgrade: it takes every block, the last one done. */
function unit(blocks: number): MidiAccessLike {
  const name = 'Elektron ' + usbUpgradePort('digitakt-ii')
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  let sent = 0
  const output: MidiOut = { id: 'o', name, send(data) {
    const d = unpack7(Uint8Array.from(data).subarray(HEADER.length, -1)), i = sent++
    const body = i === 0 ? [d[0], d[1], d[0], d[1], 0xd0, 0, 0] : [d[0], d[1], d[0], d[1], 0xd1, 0, 0, 0, 0, i === blocks ? 1 : 0, 0]
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([...HEADER, ...encode8in7(Uint8Array.from(body)), 0xf7]) }))
  } }
  return { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }
}
const expected = 'digitakt-ii@' + DT2_BASE_VERSION
const ready = (base: string): LinkState => ({ status: 'ready', identity: { canSubmit: true, base, model: 'Digitakt II' } })

async function toConfirm(link: ReturnType<typeof fakeLink>, steps: string[], step = '') {
  await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: false, diagnosticsStep: createElement('p', null, 'The diagnostics ask'), onStep: s => steps.push(s), onClose: () => {}, request: async () => unit(3) })))
  await click(button('Show me how'))
  await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
  await click(button('Continue'))
  await click(button('Continue'))
  await click(button('Send to your Digitakt II'))
  await until(() => /press YES to install it/.test(text()))
  if (step) await click(button(step))
}

describe('the Digitakt II’s first base install guide', () => {
  it('keeps USB progress separate from installation and waits for the restart on a reinstall', async () => {
    let ticks = 950
    const link = Object.assign(fakeLink(ready(expected)), { reading: () => ({ identity: { counts: { ticks } } }) })
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true,
      onClose: () => {}, request: async () => unit(3) })))
    expect(text()).toContain('What’s new in ' + DT2_BASE_VERSION)
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    for (const action of ['Continue', 'Continue', 'Send to your Digitakt II']) await click(button(action))
    await until(() => /press YES to install it/.test(text()))
    expect(container.querySelector('[aria-label="USB transfer"]')?.getAttribute('aria-valuenow')).toBe('100')
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('Send')
    expect(text()).not.toContain('The Modwerk base is installed')
    await click(button('Pressed YES'))
    ticks += 60
    await link.set(ready(expected))
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('Confirm')
    expect(container.querySelector('[aria-label="Checking the base"]')?.hasAttribute('aria-valuenow')).toBe(false)
    expect(text()).not.toContain('The Modwerk base is installed')
    ticks = 50
    await link.set(ready(expected))
    expect(text()).toContain('The Modwerk base is installed')
    expect(container.querySelectorAll('.base-update-plan .is-complete')).toHaveLength(3)
  })
  it('remembers a restart while kept modules take longer to load than the last uptime', async () => {
    let ticks = 950
    const next = ready(expected)
    const link = Object.assign(fakeLink(next), { reading: () => ({ identity: { counts: { ticks } } }) })
    const steps: string[] = []
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true,
      onStep: step => steps.push(step), onClose: () => {}, request: async () => unit(3) })))
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    for (const action of ['Continue', 'Continue', 'Send to your Digitakt II']) await click(button(action))
    await until(() => /press YES to install it/.test(text()))
    await click(button('Pressed YES'))
    ticks = 50
    await link.set({ ...next, identity: { ...next.identity!, dt2Restore: 'waiting' } })
    expect(text()).toContain('finish loading')
    expect(steps).not.toContain('confirmed')
    ticks = 1140
    await link.set({ ...next, identity: { ...next.identity!, dt2Restore: 'incomplete' } })
    expect(text()).toContain('did not restore every module')
    expect(steps).not.toContain('confirmed')
    await link.set(next)
    expect(steps).toContain('confirmed')
  })
  it('marks a failed send and offers a retry without reporting a completed transfer', async () => {
    const link = fakeLink(ready('digitakt-ii@0.2.0'))
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true,
      onClose: () => {}, request: async () => { throw new Error('MIDI unavailable') } })))
    expect(text()).toContain('Base 0.2.0 → ' + DT2_BASE_VERSION)
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    for (const action of ['Continue', 'Continue', 'Send to your Digitakt II']) await click(button(action))
    await until(() => text().includes('MIDI unavailable'))
    expect(container.querySelector('.base-update-plan .is-failed')?.textContent).toContain('Send')
    expect(button('Try again')).toBeTruthy()
    expect(button('Pressed YES')).toBeUndefined()
    expect(text()).not.toContain('Transfer complete')
  })
  it('checks the saved digests and switches after updating an existing base', async () => {
    const installed = { id: 'abc12345', sha: 'aa'.repeat(16), on: false, live: false }
    let modules = [installed]
    const link = Object.assign(fakeLink(ready('digitakt-ii@0.2.0')), { kept: () => modules })
    const steps: string[] = []
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true,
      onStep: s => steps.push(s), onClose: () => {}, request: async () => unit(3) })))
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    for (const action of ['Continue', 'Continue', 'Send to your Digitakt II']) await click(button(action))
    await until(() => /press YES to install it/.test(text()))
    await click(button('Pressed YES'))
    for (const other of [{ ...installed, on: true, live: true }, { ...installed, sha: 'ff'.repeat(16) }]) {
      modules = [other]
      await link.set(ready(expected))
      expect(steps).not.toContain('confirmed')
      expect(text()).toContain('differ from the saved list')
    }
    modules = [installed]
    await link.set(ready(expected))
    expect(steps).toContain('confirmed')
    expect(text()).toContain('on/off settings are back')
  })
  it('does not confirm an update during restore or after a partial restore', async () => {
    const link = fakeLink(ready('digitakt-ii@0.2.0')), steps: string[] = []
    await toConfirm(link, steps, 'Pressed YES')
    const next = ready(expected)
    for (const dt2Restore of ['waiting', 'incomplete'] as const) {
      await link.set({ ...next, identity: { ...next.identity!, dt2Restore } })
      expect(steps).not.toContain('confirmed')
      expect(text()).toContain(dt2Restore === 'waiting' ? 'finish loading' : 'did not restore every module')
    }
    await link.set(next)
    expect(steps).toContain('confirmed')
  })
  it('opens with what the base brings and a true way back, never "stock one step away"', async () => {
    const link = fakeLink({ status: 'stock' })
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: false, onClose: () => {} })))
    expect(container.querySelector('h2')?.textContent).toMatch(/^Install the Modwerk base/)
    expect(text()).toContain('Start without modules: hold SETTINGS while switching on')
    expect(text()).not.toMatch(/Stock one step away/)
    expect(text()).toContain('a MIDI interface with DIN ports')
    expect(button('Show me how')).toBeTruthy()
  })
  it('asks for the backup, OS 1.17, closed Transfer and DIN recovery, and the risks ticked before it goes on', async () => {
    const link = fakeLink({ status: 'stock' }), steps: string[] = []
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: false, onStep: s => steps.push(s), onClose: () => {} })))
    await click(button('Show me how'))
    const list = container.querySelector('.base-update-checklist')?.textContent ?? ''
    for (const line of ['Back up your projects and samples', 'must run OS 1.17', 'Close Elektron Transfer and Overbridge', 'connect one Digitakt II', 'Keep Elektron’s OS 1.17 .syx']) expect(list).toContain(line)
    expect(text()).toContain('Recovery needs a MIDI interface with DIN ports')
    expect(text()).toContain('hold FUNC while switching it on, choose OS UPGRADE (TRIG 4)')
    expect(text()).toContain('The startup menu doesn’t use USB')
    expect(container.querySelector('a[href="#faq/digi-recovery"]')).toBeTruthy()
    expect(button('Continue').disabled).toBe(true)
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    expect(button('Continue').disabled).toBe(false)
    expect(steps).toEqual(['opened', 'built', 'risk-accepted']) // the base builds while the list is read
    expect(link.holds).toBe(1) // the line is the install's from the start
  })
  it('builds, sends, and confirms by the unit’s identity, then ends on the diagnostics ask', async () => {
    const link = fakeLink({ status: 'stock' }), steps: string[] = []
    await toConfirm(link, steps, 'Pressed YES')
    expect(container.querySelector('[data-stage-title]')?.textContent).toBe('Confirm the base')
    expect(link.released).toBe(1) // the link reads again to confirm
    expect(text()).toContain('Waiting for your Digitakt II to restart on the new base')
    await link.set(ready(expected))
    expect(container.querySelector('h2')?.textContent).toBe('The Modwerk base is installed')
    expect(text()).toContain('The diagnostics ask')
    expect(steps).toEqual(['opened', 'built', 'risk-accepted', 'sent', 'confirmed'])
  })
  it('leaves the effects out on base 0.2.1, which has neither the insert nor the send effects', async () => {
    const link = fakeLink({ status: 'stock' })
    await toConfirm(link, [], 'Pressed YES')
    await link.set(ready(expected))
    expect(container.querySelector('h2')?.textContent).toBe('The Modwerk base is installed')
    if (DT2_BASE_VERSION === '0.2.1') expect(container.querySelector('.dt2-fx-guide')).toBeNull()
    expect(!!container.querySelector('#dt2-fx-guide-title')).toBe(dt2BaseHasFx())
  })
  it('explains the effects before the diagnostics ask on a base that has them', async () => {
    base.fx = true
    const link = fakeLink({ status: 'stock' })
    await toConfirm(link, [], 'Pressed YES')
    await link.set(ready(expected))
    // One region for the effects, its two parts under h4s, the headings in order under the dialog's h2.
    expect([...container.querySelectorAll('h2, h3, h4')].map(h => h.tagName + ' ' + h.textContent)).toEqual(['H2 The Modwerk base is installed', 'H3 Effects', 'H4 Insert effects', 'H4 Send effects'])
    expect(container.querySelectorAll('.dt2-fx-guide section, .dt2-fx-guide [aria-labelledby]')).toHaveLength(0)
    expect(text()).toContain('Double-tap FX on a track, pick an effect, YES.')
    expect(text()).toContain('FUNC + FX, pick a send with UP or DOWN, YES.')
    expect(text().indexOf('Send effects')).toBeLessThan(text().indexOf('The diagnostics ask'))
  })
  it('says when the unit still runs Elektron’s OS after the restart time, and only then', async () => {
    const link = fakeLink({ status: 'stock' }), steps: string[] = []
    await toConfirm(link, steps)
    vi.useFakeTimers()
    await click(button('Pressed YES'))
    expect(text()).not.toContain('still runs Elektron’s OS')
    await act(async () => { vi.advanceTimersByTime(RESTART_MS) })
    expect(text()).toContain('Your Digitakt II still runs Elektron’s OS. If you pressed NO')
    expect(steps.at(-1)).toBe('still-previous')
    vi.useRealTimers()
    await click(button('Back'))
    expect(button('Send again')).toBeTruthy()
  })
  it('names another base version than the one it sent', async () => {
    const link = fakeLink({ status: 'stock' }), steps: string[] = []
    await toConfirm(link, steps, 'Pressed YES')
    await link.set(ready('digitakt-ii@9.9.9'))
    expect(text()).toContain('runs Modwerk base 9.9.9, not the ' + DT2_BASE_VERSION + ' this page sent')
    expect(steps.at(-1)).toBe('other-base')
  })
  it('shows all preflight findings in the local build step and keeps the rejected image out of Send', async () => {
    built.phase = 'preflight'
    const link = fakeLink({ status: 'stock' })
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true, onClose: () => {} })))
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    await click(button('Continue'))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('did not pass the preflight')
    const report = container.querySelector('details[open].build-report')
    expect(report?.querySelector('summary')?.textContent).toBe('What the preflight found')
    expect([...report!.querySelectorAll('li')].map(item => item.textContent)).toEqual(['Unexpected section size', 'Unexpected section offset'])
    expect(button('Try again')).toBeTruthy()
    expect(button('Continue')).toBeUndefined()
  })
  it('says why a build failed, and offers it again', async () => {
    built.phase = 'failed'
    const link = fakeLink({ status: 'stock' }), steps: string[] = []
    await act(() => root.render(createElement(Dt2BaseDialog, { link: link as unknown as Dt2Link, update: true, onStep: s => steps.push(s), onClose: () => {} })))
    expect(text()).not.toContain('must run OS 1.17') // an update: the unit runs a base on 1.17 already
    await click(container.querySelector<HTMLInputElement>('.risk-accept input')!)
    await click(button('Continue'))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('The OS file is not 1.17.')
    expect(button('Try again')).toBeTruthy()
    expect(container.querySelector('.build-report')).toBeNull()
    expect(steps).toContain('build-failed')
  })
})

describe('the guide’s Effects', () => {
  it('shows each part’s screen in the module gallery’s style, with its alt text and its one line as the caption', async () => {
    const screens = { insert: { ...DT2_FX_SCREENS.insert, file: 'dt2-insert-fx.png' }, send: { ...DT2_FX_SCREENS.send, file: 'dt2-send-fx.png' } }
    await act(() => root.render(createElement(Dt2FxGuide, { screens })))
    const figures = [...container.querySelectorAll('.media-gallery figure')]
    expect(container.querySelector('details')).toBeNull() // wider than a phone: the screens show at once
    expect(figures.map(figure => figure.parentElement?.querySelector('h4')?.textContent)).toEqual(['Insert effects', 'Send effects'])
    const images = figures.map(figure => figure.querySelector<HTMLImageElement>('img.ot-ui-capture')!)
    expect(images.map(image => image.getAttribute('src'))).toEqual(['/base/dt2-insert-fx.png', '/base/dt2-send-fx.png'])
    expect(images[0].alt).toBe(DT2_FX_SCREENS.insert.alt)
    expect(images[1].alt).toBe(DT2_FX_SCREENS.send.alt)
    expect(figures.map(figure => figure.querySelector('figcaption')?.textContent)).toEqual([
      'Double-tap FX on a track, pick an effect, YES.',
      'FUNC + FX, pick a send with UP or DOWN, YES.',
    ])
  })
  it('keeps each screen behind Show the screen on a phone, so the ask after it starts near the top', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 600px)' }))
    const screens = { insert: { ...DT2_FX_SCREENS.insert, file: 'dt2-insert-fx.png' }, send: { ...DT2_FX_SCREENS.send, file: 'dt2-send-fx.png' } }
    await act(() => root.render(createElement(Dt2FxGuide, { screens })))
    const details = [...container.querySelectorAll('details')]
    expect(details.map(d => [d.open, d.querySelector('summary')?.textContent, !!d.querySelector('figure img.ot-ui-capture')])).toEqual([[false, 'Show the screen', true], [false, 'Show the screen', true]])
    expect(text()).toContain('Double-tap FX on a track, pick an effect, YES.')
  })
  it('shows only unit captures, and the text alone until there is one', async () => {
    expect(Object.values(DT2_FX_SCREENS).every(screen => screen.captureType === 'hardware')).toBe(true)
    await act(() => root.render(createElement(Dt2FxGuide)))
    expect(container.querySelectorAll('h4')).toHaveLength(2)
    expect(container.querySelectorAll('img')).toHaveLength(Object.values(DT2_FX_SCREENS).filter(screen => screen.file).length)
  })
})
