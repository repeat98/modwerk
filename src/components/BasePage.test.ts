// @vitest-environment jsdom
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CURRENT_BASE_VERSION } from '../engine/elekloader/base-variants'
import { BasePage } from './BasePage'
import { DT2_BASE_VERSION } from './base-releases'
import { DT2_FX_SCREENS } from './dt2-fx-screens'

let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const render = (machine?: string) => act(() => root.render(createElement(BasePage, { machine })))
const shown = () => [...container.querySelectorAll('.base-section-heading h2')].map(heading => heading.id)
const pressed = () => container.querySelector('.faq-machines [aria-pressed="true"]')?.textContent
const choose = (label: string) => act(() => [...container.querySelectorAll<HTMLButtonElement>('.faq-machines button')].find(button => button.textContent === label)!.click())

it('shows one machine at a time, the visitor’s own first, as the FAQ does', async () => {
  await render()
  expect(container.querySelector('h1')?.textContent).toBe('Base firmware')
  expect([pressed(), shown()]).toEqual(['Octatrack', ['base-octatrack']])
  await choose('MS-70CDR')
  expect([pressed(), shown()]).toEqual(['MS-70CDR', ['base-zoom']])
  await act(() => root.unmount()); root = createRoot(container)
  await render('analog-rytm-mkii')
  expect(shown()).toEqual(['base-rytm'])
  await act(() => root.unmount()); root = createRoot(container)
  await render('digitakt')
  expect([pressed(), shown()]).toEqual(['Others', ['base-others']])
})

it('links each machine onward and shows its screens from pictures that ship with the site', async () => {
  await render()
  const links: string[] = [], images: HTMLImageElement[] = []
  for (const label of ['Octatrack', 'MS-70CDR', 'Analog Rytm', 'Others']) {
    await choose(label)
    links.push(...[...container.querySelectorAll<HTMLAnchorElement>('.base-actions a')].map(link => link.getAttribute('href')!))
    images.push(...container.querySelectorAll<HTMLImageElement>('.base-lcd img'))
  }
  expect(links).toEqual(expect.arrayContaining(['#octatrack/setup', '#zoom-ms-70cdr/pedal', '#analog-rytm-mkii']))
  expect(images.length).toBeGreaterThanOrEqual(9)
  for (const image of images) {
    expect(image.alt.length).toBeGreaterThan(10)
    const file = image.getAttribute('src')!.replace(/^.*\/base\//, '')
    expect(existsSync(join(process.cwd(), 'public', 'base', file)), file).toBe(true)
  }
})

it('opens the Digitakt II beta guide from its own library and the picker, separately from Digitakt', async () => {
  await render('digitakt-ii')
  expect([pressed(), shown()]).toEqual(['Digitakt II', ['base-digitakt-ii']])
  expect(container.querySelector('.base-status')?.textContent).toBe('Beta')
  expect(container.querySelector('.base-device a.button-primary')?.getAttribute('href')).toBe('#digitakt-ii/setup')
  expect(container.querySelector('.base-stack')?.textContent).toContain('OS 1.17')
  expect(container.querySelector('.base-stack')?.textContent).toContain('+Drive')
  const images = [...container.querySelectorAll<HTMLImageElement>('.base-lcd img')]
  expect(images.map(image => image.alt)).toEqual([DT2_FX_SCREENS.insert.alt, expect.stringContaining('TZ Flanger'), DT2_FX_SCREENS.send.alt])
  for (const [image, capture] of [[images[0], DT2_FX_SCREENS.insert], [images[2], DT2_FX_SCREENS.send]] as const) {
    expect(image.getAttribute('src')).toBe('/base/' + capture.file)
    expect(existsSync(join(process.cwd(), 'public', 'base', capture.file))).toBe(true)
  }
  expect(container.querySelector('.base-screens')?.textContent).toContain('FUNC + FX')
  expect(container.querySelector('.base-screens')?.textContent).toContain('Double-tap FX')
  expect(container.querySelector('.base-latest-release .base-release-version')?.textContent).toBe(DT2_BASE_VERSION)
  await act(() => container.querySelector<HTMLButtonElement>('.base-device .text-button')!.click())
  expect(document.activeElement?.id).toBe('base-changelog-title')
  await choose('Others')
  expect(container.querySelector('.base-machines a[href="#digitakt"]')).toBeTruthy()
  expect(container.querySelector('.base-machines a[href="#digitakt-ii"]')).toBeNull()
  await choose('Digitakt II')
  expect(shown()).toEqual(['base-digitakt-ii'])
})

it('keeps Digitakt II recovery prerequisites visible and distinguishes skipping modules from restoring the OS', async () => {
  await render('digitakt-ii')
  const intro = container.querySelector('.ot-install-intro')!
  expect(intro.closest('details')).toBeNull()
  expect(intro.textContent).toContain('OS 1.17 .syx')
  expect(intro.textContent).toContain('MIDI DIN')
  expect(intro.querySelector('a[href="#faq/digi-recovery"]')).toBeTruthy()
  expect(container.querySelector('a[href="#digitakt-ii/set"]')?.closest('details')?.textContent).toContain('Sync to Digitakt II')
  expect(container.querySelector('a[href="#digitakt-ii/unit"]')).toBeTruthy()
  const topics = [...container.querySelectorAll('.ot-install-topics details')]
  expect(topics.find(topic => topic.textContent.includes('SETTINGS'))?.textContent).toContain('base stays installed')
  expect(topics.find(topic => topic.querySelector('a[href="#faq/digi-recovery"]'))?.textContent).toContain('Elektron Transfer')
  expect(container.textContent).not.toMatch(/CompactFlash|1\.40C|hold PROJ/i)
})

it('lists the other instruments without repeating the machines that have their own view', async () => {
  await render('digitakt')
  const names = [...container.querySelectorAll('.base-machines strong')].map(name => name.textContent)
  expect(names.length).toBeGreaterThan(3)
  expect(names.filter(name => name?.startsWith('Octatrack') || name?.includes('MS-70CDR') || name === 'Analog Rytm MKII')).toEqual([])
  expect(names).toContain('Analog Rytm MKI')
})

it('shows the newest change for the chosen base and links earlier changes to shipped notes', async () => {
  await render()
  expect(container.querySelector('.base-latest-release .base-release-version')?.textContent).toBe(CURRENT_BASE_VERSION)
  for (const [machine, note] of [['Octatrack', 'octatrack'], ['Digitakt II', 'digitakt-ii'], ['MS-70CDR', 'midistomp'], ['Analog Rytm', 'rytm']]) {
    await choose(machine)
    const log = container.querySelector('.base-changelog')!
    const latest = log.querySelector<HTMLAnchorElement>('.base-latest-release .base-release-source')!
    expect(latest.href).toContain(note)
    expect(latest.closest('details')).toBeNull()
    expect(log.querySelectorAll('.base-archived-release').length).toBeGreaterThan(0)
    for (const link of log.querySelectorAll<HTMLAnchorElement>('a')) {
      const file = new URL(link.href).pathname.split('/changelog/')[1]
      expect(existsSync(join(process.cwd(), 'changelog', file)), file).toBe(true)
    }
  }
  await choose('Others')
  expect(container.querySelector('.base-changelog')).toBeNull()
})

it('shows a top-to-bottom stack with the original OS for the selected instrument', async () => {
  await render()
  const stack = () => container.querySelector('.base-stack')!
  expect([...stack().querySelectorAll('dt')].map(layer => layer.textContent)).toEqual(['Modules', 'Modwerk base', 'Original OS'])
  expect(stack().textContent).toContain('OS 1.40C')
  await choose('MS-70CDR')
  expect(stack().textContent).toContain('Zoom 2.10 updater')
  await choose('Analog Rytm')
  expect(stack().textContent).toContain('OS 1.74')
  await choose('Others')
  expect(container.querySelector('.base-stack')).toBeNull()
})

it('leads with on-device controls and keeps installation prerequisites visible above the task instructions', async () => {
  await render()
  expect(container.querySelector('.base-device a')?.getAttribute('href')).toBe('#octatrack/setup')
  const controls = container.querySelector('.ot-controls')!
  const history = container.querySelector('.base-changelog')!
  expect(controls.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(container.querySelector('.ot-intro .base-stack-diagram img')?.getAttribute('src')).toContain('firmware-stack.svg')
  expect(controls.querySelector(':scope > ul img')?.getAttribute('src')).toContain('ot-project-menu.png')
  expect(controls.querySelectorAll(':scope > ul img')).toHaveLength(6)
  await act(() => container.querySelector<HTMLButtonElement>('.ot-intro .text-button')!.click())
  expect(document.activeElement?.id).toBe('base-changelog-title')
  const prerequisites = container.querySelector('.ot-install-intro')!
  expect(prerequisites.textContent).toContain('OS 1.40C')
  expect(prerequisites.textContent).toContain('card reader or MIDI interface')
  expect(prerequisites.closest('details')).toBeNull()
  expect(prerequisites.querySelector('a[href="#octatrack/setup"]')).toBeTruthy()
  const moduleSet = container.querySelector('.ot-install-topics a[href="#faq/card-set"]')!.closest('details')!
  expect(moduleSet.textContent).toContain('Sync to Octatrack')
  const references = [...container.querySelectorAll<HTMLDetailsElement>('.base-reference')]
  expect(references.every(section => !section.open)).toBe(true)
  expect(references.find(section => section.querySelector('a[href="#faq/return-to-stock"]'))?.textContent).toContain('hold PROJ')
  await act(() => moduleSet.querySelector('summary')!.click())
  expect(moduleSet.open).toBe(true)
})
