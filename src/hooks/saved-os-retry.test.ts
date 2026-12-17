// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useWorkspace } from './useWorkspace'
import { useDigiFirmware } from './useDigiFirmware'
import { createFirmwareClient } from '../engine/client'
import { BASE_FIRMWARE } from '../engine/base'

const io = vi.hoisted(() => ({
  forgetFirmware: vi.fn(), saveFirmware: vi.fn(), readFirmware: vi.fn(), hostedStockFile: vi.fn(),
}))
vi.mock('../storage/device', () => ({
  openDeviceDatabase: async () => ({ close() {} }),
  deviceStore: () => ({ ...io, listConfigurations: async () => [{ id: 'my-set', moduleIds: [] }], activeConfiguration: async () => 'my-set' }),
}))
vi.mock('../config/hosted-bases', () => ({
  hostedBases: async () => [], hostedStockEntries: () => [{ os: '1.54' }], hostedStockFile: io.hostedStockFile,
}))

// Use both real firmware clients. Only the worker and persistence boundaries are simulated.
class Reader {
  static instances: Reader[] = []
  onerror?: (event: { message: string }) => void
  onmessage?: (event: { data: unknown }) => void
  constructor() { Reader.instances.push(this) }
  terminate() {}
  postMessage({ id }: { id: number }) {
    if (Reader.instances.length === 1) this.onerror?.({ message: 'worker stopped' })
    else this.onmessage?.({ data: { id, type: 'inspection', inspection: { name: 'saved' } } })
  }
}
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.clearAllMocks()
  Reader.instances = []
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Worker', Reader)
  vi.spyOn(File.prototype, 'arrayBuffer').mockResolvedValue(new ArrayBuffer(4))
  root = createRoot(document.createElement('div'))
})
afterEach(async () => { await act(() => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('reports a worker startup failure even when it happens before the first request', async () => {
  const client = createFirmwareClient()
  Reader.instances[0].onerror!({ message: '' })
  const file = new File([new Uint8Array(BASE_FIRMWARE.bytes)], 'test.bin')
  await expect(client.inspect(file)).rejects.toThrow('Reload')
  client.dispose()
})

it('restarts Octatrack verification in place, keeping the copy out of builds until verified', async () => {
  io.readFirmware.mockResolvedValue({ name: 'test.bin', blob: new Blob([new Uint8Array(BASE_FIRMWARE.bytes)]) })
  let workspace!: ReturnType<typeof useWorkspace>
  function Probe() { workspace = useWorkspace(); return null }
  await act(async () => root.render(createElement(Probe)))
  expect(workspace.fileState).toBe('error')
  expect(workspace.firmware).toBeNull()
  expect(workspace.retrySaved).toBeDefined()
  await act(async () => workspace.retrySaved!())
  expect(workspace.firmwareSaved).toBe(true)
  expect(workspace.firmware?.name).toBe('saved')
  expect(workspace.retrySaved).toBeUndefined()
  expect(io.forgetFirmware).not.toHaveBeenCalled()
  expect(io.saveFirmware).not.toHaveBeenCalled()
  expect(Reader.instances).toHaveLength(2)
})

it('rechecks the saved Digi OS before offering a hosted download after a reader failure', async () => {
  io.readFirmware.mockResolvedValue({ name: 'test.syx', blob: new Blob(['fixture']) })
  let firmware!: ReturnType<typeof useDigiFirmware>
  function Probe() { firmware = useDigiFirmware('digitakt'); return null }
  await act(async () => root.render(createElement(Probe)))
  await act(async () => { await vi.dynamicImportSettled() })
  expect(firmware.state).toBe('empty')
  expect(firmware.file).toBeUndefined()
  expect(firmware.retryVerification).toBeDefined()
  await act(async () => firmware.retryVerification!())
  expect(firmware.state).toBe('ready')
  expect(firmware.saved).toBe(true)
  expect(firmware.retryVerification).toBeUndefined()
  expect(io.hostedStockFile).not.toHaveBeenCalled()
  expect(io.forgetFirmware).not.toHaveBeenCalled()
  expect(io.saveFirmware).not.toHaveBeenCalled()
  expect(Reader.instances).toHaveLength(2)
})
