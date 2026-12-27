// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { deviceStore, openDeviceDatabase } from '../storage/device'
import { useWorkspace } from '../hooks/useWorkspace'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { PAUSE_MESSAGE } from '../config/hiatus'
import { newConfiguration } from '../config/workspace'
import { startRouting } from '../routing'
import { ConfigurationHandoff } from './ConfigurationHandoff'
import { CREDIT_SECTIONS, DSP56300_CREDIT } from './credits'
import { Dt2Hub } from './Dt2Hub'
import { HiatusNotice, Site, SiteHiatus } from './Hiatus'
import { OctatrackHub } from './OctatrackHub'

let container: HTMLDivElement, root: ReturnType<typeof createRoot>
beforeAll(() => {
  const base = document.createElement('base')
  base.href = '/'
  document.head.append(base)
  startRouting([])
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  window.history.replaceState(null, '', '/')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const follow = (href: string) => act(() => container.querySelector<HTMLAnchorElement>('a[href="' + href + '"]')!.click())

it('opens the note as a page, keeps the four tabs in order and lets readers come back from the old interface', async () => {
  window.history.replaceState(null, '', '/#hiatus')
  const backup = vi.fn()
  await act(() => root.render(createElement(SiteHiatus, null,
    createElement(HiatusNotice),
    createElement('a', { href: '#restore/digitakt-ii' }),
    createElement(ConfigurationHandoff, { onExport: backup, exported: false }))))
  expect(container.querySelector('h1')?.textContent).toBe("We've completely lost the plot")
  expect(container.querySelector('dialog, [role=dialog], button')).toBeNull()
  expect([...container.querySelectorAll('nav a')].map(link => link.getAttribute('href')))
    .toEqual(['#hiatus', '#restore', '#modding-guidelines', '#octabam'])
  await follow('#restore')
  expect(container.querySelector('a[href$="octatrack-mkii"]')).toBeTruthy()
  const select = container.querySelector('select')!
  await act(() => { select.value = 'zoom-ms-70cdr'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(container.querySelector('a[href^="https://zoomcorp.com/"]')).toBeTruthy()
  expect(container.querySelector('a[download]')).toBeNull()
  await follow('#modding-guidelines')
  expect(container.querySelector('.guidelines-rules h2')).toBeTruthy()
  expect(container.querySelector('.guidelines-index a')?.textContent).toBe('Respect the instrument')
  expect(container.querySelector('.guidelines-rules h2')?.textContent).toBe('Respect the instrument')
  await follow('#octabam')
  expect(container.querySelector('main')?.textContent).toContain('only one original flasher this platform was built on and that is Octabam.')
  expect(container.querySelector('main a')?.getAttribute('href')).toBe('https://github.com/sambanks/octabam')
  await follow('#overview')
  expect(container.textContent).toContain(PAUSE_MESSAGE)
  expect(container.querySelector('button')?.textContent).toMatch(/Export .* JSON/)
  await act(() => container.querySelector('button')!.click())
  expect(backup).toHaveBeenCalledOnce()
  await follow('#restore/digitakt-ii')
  expect(container.querySelector('select')?.value).toBe('digitakt-ii')
  await follow('#hiatus')
  expect(container.querySelector('.hiatus-letter a[href="#octabam"]')).toBeTruthy()
})

it('keeps setups and sets browsable without offering a base install, USB sync or card package', async () => {
  window.history.replaceState(null, '', '/#octatrack/setup')
  const set = newConfiguration('Live', ['miniverb'])
  const noop = () => {}
  const props = { link: null, header: null, grid: null, onSelect: noop, onNew: noop, onSetAction: noop, onInstall: noop, onSync: noop }
  for (const view of ['setup', 'set'] as const) {
    await act(() => root.render(createElement(SiteHiatus, null,
      createElement(OctatrackHub, { ...props, view, sets: [set], selectedId: set.id, card: null, onImport: noop, onFill: noop, onSaveUnit: noop, onReport: noop }),
      createElement(Dt2Hub, { ...props, view, sets: [{ ...set, device: 'digitakt-ii', moduleIds: ['track-names'] }], selectedId: set.id }))))
    const open = [...container.querySelectorAll('.hub-view:not([hidden])')]
    expect(open).toHaveLength(2)
    for (const pane of open) expect(pane.textContent).toContain(view === 'setup' ? PAUSE_MESSAGE : 'USB sync')
    const buttons = [...container.querySelectorAll('button')].map(item => item.textContent)
    expect(buttons.some(text => /^(Install|Update the base|Sync|Save to card|Download)/i.test(text ?? ''))).toBe(false)
  }
})

it('opens saved sets without starting a worker or forgetting a saved OS during the pause', async () => {
  const db = await openDeviceDatabase()
  const store = deviceStore(db)
  const worker = vi.fn()
  vi.stubGlobal('Worker', worker)
  function SavedSet() {
    const { ready, active } = useWorkspace({ restoreFirmware: false })
    return ready ? active?.name : null
  }
  try {
    await store.saveConfiguration(newConfiguration('Saved set'), { makeActive: true })
    await store.saveFirmware(new File(['fixture'], 'saved.bin'))
    await act(async () => root.render(createElement(SavedSet)))
    await vi.waitFor(() => expect(container.textContent).toBe('Saved set'))
    expect(worker).not.toHaveBeenCalled()
    expect((await store.readFirmware())?.name).toBe('saved.bin')
  } finally { db.close() }
})

it('shows the remaining credits below the project link with one page title', async () => {
  window.history.replaceState(null, '', '/#octabam')
  await act(() => root.render(createElement(SiteHiatus)))
  expect(container.querySelectorAll('h1')).toHaveLength(1)
  const credits = container.querySelector('.hiatus-letter + .credits-page')!
  expect(credits.querySelector('.credits-origin h2')?.textContent).toBe(DSP56300_CREDIT.name)
  const projects = CREDIT_SECTIONS.flatMap(section => section.projects.map(project => project.name))
  expect([...credits.querySelectorAll('.credit-project h3')].map(h => h.textContent)).toEqual(projects)
  expect(credits.querySelector('a[href$="THIRD_PARTY_NOTICES.html"]')).toBeTruthy()
})

it('opens the interface on the home page, with installs, USB sync and a link to the note', async () => {
  const set = newConfiguration('Live', ['track-names'], undefined, undefined, 'digitakt-ii')
  const onInstall = vi.fn(), noop = () => {}
  const render = (view: 'setup' | 'set') => act(() => root.render(createElement(Site, { children: [
    createElement(HiatusNotice, { key: 'note' }),
    createElement('a', { key: 'restore', href: '#restore/digitakt-ii' }),
    createElement(Dt2Hub, { key: 'hub', view, link: null, header: null, grid: null, sets: [set], selectedId: set.id,
      onSelect: noop, onNew: noop, onSetAction: noop, onInstall, onSync: noop }),
  ] })))
  await render('setup')
  expect(container.querySelector('.hiatus-page')).toBeNull()
  expect(container.textContent).toContain('Modwerk is on hiatus')
  await follow('#hiatus')
  expect(container.querySelector('h1')?.textContent).toBe("We've completely lost the plot")
  expect(container.querySelector('.hiatus-letter')?.textContent).toContain('indefinite hiatus')
  expect(container.querySelector('.hiatus-badge strong')?.textContent).toBe('Downloads enabled again')
  expect(container.querySelector('.hiatus-badge')?.textContent).toContain('Minimal support until after the holidays.')
  expect(container.textContent).not.toContain(PAUSE_MESSAGE)
  await follow('#overview')
  expect(container.textContent).toContain('Modwerk is on hiatus')
  const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('.hub-view:not([hidden]) button')]
  await act(() => buttons().find(button => button.textContent === 'Install the base')!.click())
  expect(onInstall).toHaveBeenCalledOnce()
  await render('set')
  expect(buttons().find(button => button.textContent === 'Sync to Digitakt II')?.disabled).toBe(true) // No unit connected.
  expect(container.textContent).not.toContain('USB sync is paused')
  await follow('#restore/digitakt-ii')
  expect(container.querySelector('select')?.value).toBe('digitakt-ii')
  expect(container.textContent).not.toContain('you won’t be able to reinstall')
  await follow('#hiatus')
  expect(container.querySelector('.hiatus-badge')).toBeTruthy()
})
