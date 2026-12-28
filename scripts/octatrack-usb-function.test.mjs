// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { reportInventory, reportUsbRecovery } from './octatrack-usb-function.mjs'
import { confirmUsbRollback } from './usb-rollback-confirmation.mjs'

const expected = { base: 'a', previous: 'b', baseline: 'c', generation: 8, received: 123, capacity: 999, transaction: 4 }
function fresh(set, events) {
  return {
    session: { status: { base: 'a', active: 'b', activeKnown: true, phase: 'normal', result: 'ok',
      currentTransaction: 4, lastTransaction: 4, generation: 8, received: 123, capacity: 999 } },
    setIdentity: async () => { events.push('checked'); return set() },
    confirmed: async () => events.push('read inventory'),
    close: async () => events.push('closed'),
  }
}

it('reads from the fresh peer between the final digest check and close, never after a mismatch', async () => {
  const events = []
  await confirmUsbRollback(expected, async () => fresh(() => 'c', events))
  expect(events).toEqual(['checked', 'checked', 'read inventory', 'closed'])
  events.length = 0
  const changed = vi.fn().mockReturnValueOnce('c').mockReturnValueOnce('d')
  await expect(confirmUsbRollback(expected, async () => fresh(changed, events))).rejects.toThrow('changed')
  expect(events).toEqual(['checked', 'checked', 'closed'])
})

it('reads USB FUNCTION on the new interface and shows both counters and the RAM boot precaution', async () => {
  const log = vi.fn()
  const data = new DataView(Uint8Array.from([99, 3, 0, 1, 7, 2, 0, 0, 0, 99]).buffer, 1, 8)
  const controlTransferIn = vi.fn(async () => ({ status: 'ok', data }))
  await reportUsbRecovery({ controlTransferIn }, 5, true, log)
  expect(controlTransferIn).toHaveBeenCalledWith({ requestType: 'vendor', recipient: 'interface', request: 41, value: 0, index: 5 }, 8)
  expect(log.mock.calls[0][0]).toMatch(/waiting for the host.*a module contributes one.*7 reconnects, 2 of them without an idle control endpoint/)
  expect(log.mock.calls[1][0]).toMatch(/Power-cycle.*RAM boot/)
})

it.each([async () => ({ status: 'stall' }), async () => ({ status: 'ok', data: new DataView(new ArrayBuffer(7)) }),
  async () => { throw new Error('device lost') }])('treats a missing USB reading as unknown without claiming recovery on a no-op', async controlTransferIn => {
  const log = vi.fn()
  await reportUsbRecovery({ controlTransferIn }, 2, false, log)
  expect(log.mock.calls).toEqual([['USB function: not answered']])
})

it('distinguishes a confirmed empty inventory from a missing reply', async () => {
  const log = vi.fn()
  for (const inventory of [async () => [{ name: 'Echo' }], async () => [], async () => undefined, async () => { throw new Error('away') }])
    await reportInventory({ inventory }, log)
  expect(log.mock.calls.flat()).toEqual(['installed: Echo', 'installed: none', 'installed: inventory not answered', 'installed: inventory not answered'])
})
