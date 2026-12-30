// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DigiMachine } from '../engine/elektron/firmware'
import { useDigiFirmware } from '../hooks/useDigiFirmware'
import { DigiFirmwarePanel } from './DigiFirmwarePanel'

const io = vi.hoisted(() => ({
  hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  machines: ['digitakt-ii', 'digitone'],
  download: vi.fn(), saveFirmware: vi.fn(), forgetFirmware: vi.fn(), readFirmware: vi.fn(),
  inspect: vi.fn(async (machine: string, file: File) => ({
    machine, name: file.name, release: '1.17', bytes: file.size, sha256: 'a'.repeat(64),
  })),
}))
vi.mock('../hooks/firmware-client', () => ({ createObservedDigiFirmwareClient: () => ({ inspect: io.inspect, dispose() {} }) }))
vi.mock('../storage/device', () => ({ openDeviceDatabase: async () => ({ close() {} }), deviceStore: () => io }))
vi.mock('../engine/elektron/elemod', () => ({
  LINK_DEVICES: io.machines.map(machine => ({ machine, releases: [{ version: '1.17', syxSha256: io.hash }] })),
}))
vi.mock('../community/api', () => ({
  api: async () => ({ images: io.machines.map(machine => ({
    machine, file: machine + '.syx', stock: true, identity: io.hash, sha256: io.hash, size: 3,
  })) }),
  apiFetch: io.download,
}))

function Panel({ machine, enabled }: { machine: DigiMachine; enabled: boolean }) {
  const firmware = useDigiFirmware(machine, enabled)
  return createElement(DigiFirmwarePanel, { name: machine, releases: ['1.17'], firmware })
}
const container = document.createElement('div')
let root: ReturnType<typeof createRoot>
function pending() {
  let resolve!: (file: Response) => void, reject!: (error: Error) => void
  const result = new Promise<Response>((yes, no) => { resolve = yes; reject = no })
  io.download.mockReturnValueOnce(result)
  return { resolve, reject }
}
function file(name: string) { return new File(['fixture'], name + '.syx') }
async function draw(machine: DigiMachine = 'digitakt-ii', enabled = true) {
  const before = io.download.mock.calls.length
  await act(async () => root.render(createElement(StrictMode, null, createElement(Panel, { machine, enabled }))))
  if (enabled) await vi.waitFor(async () => {
    await act(async () => { await vi.dynamicImportSettled() })
    expect(io.download.mock.calls.length).toBeGreaterThan(before)
  })
}
const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent?.includes(label))
beforeEach(() => {
  vi.stubGlobal('crypto', { subtle: { digest: async (_: string, data: ArrayBuffer) =>
    Uint8Array.from(createHash('sha256').update(new Uint8Array(data)).digest()).buffer } })
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('Unexpected request') }))
  vi.clearAllMocks()
  io.download.mockReset()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount())
  vi.unstubAllGlobals()
})

it.each(['success', 'failure'])('keeps the user’s file after a late hosted %s', async mode => {
  const remote = pending(), own = file('personal')
  await draw()
  expect(io.download).toHaveBeenCalledOnce()
  const input = container.querySelector<HTMLInputElement>('input[type=file]')!
  expect(input.disabled).toBe(false)
  expect(button('Choose file')?.disabled).toBe(false)
  expect(button('Use Modwerk’s copy')).toBeUndefined()
  Object.defineProperty(input, 'files', { value: [own] })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(io.download.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => { if (mode === 'success') remote.resolve(new Response('abc')); else remote.reject(new Error('Offline')) })
  expect(io.inspect).toHaveBeenCalledOnce()
  expect(io.inspect).toHaveBeenCalledWith('digitakt-ii', own)
  expect(io.saveFirmware).toHaveBeenCalledWith(own, 'digitakt-ii')
  expect(io.forgetFirmware).not.toHaveBeenCalled()
  expect(container.textContent).toContain('personal.syx')
  expect(container.textContent).not.toContain('Offline')
})

it.each(['switch', 'reopen'])('discards the previous download after a machine %s', async mode => {
  const first = pending(), second = pending()
  await draw()
  if (mode === 'reopen') await draw('digitakt-ii', false)
  const target = mode === 'switch' ? 'digitone' : 'digitakt-ii'
  await draw(target)
  expect(io.download).toHaveBeenCalledTimes(2)
  await act(async () => first.resolve(new Response('abc')))
  expect(io.inspect).not.toHaveBeenCalled()
  expect(container.textContent).toContain('Getting Modwerk’s copy')
  const latest = new Response('abc')
  await act(async () => second.resolve(latest))
  expect(io.inspect).toHaveBeenCalledOnce()
  expect(io.inspect).toHaveBeenCalledWith(target, expect.objectContaining({ name: target + '.syx' }))
  expect(io.saveFirmware).not.toHaveBeenCalled()
})

it('offers a single explicit retry after a failed OS download and never saves the hosted file', async () => {
  const first = pending(), second = pending()
  await draw()
  await act(async () => first.reject(new Error('Connection interrupted')))
  expect(container.textContent).toContain('Connection interrupted')
  expect(io.download).toHaveBeenCalledOnce()
  const retry = button('Retry OS download')
  expect(retry).toBeDefined()
  await act(async () => { retry!.click() })
  await act(async () => { await vi.dynamicImportSettled() })
  expect(io.download).toHaveBeenCalledTimes(2)
  expect(container.textContent).not.toContain('Connection interrupted')
  await act(async () => second.resolve(new Response('abc')))
  expect(container.textContent).toContain('Provided by Modwerk')
  expect(io.saveFirmware).not.toHaveBeenCalled()
  expect(io.forgetFirmware).not.toHaveBeenCalled()
})
