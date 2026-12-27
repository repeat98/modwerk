// SPDX-License-Identifier: GPL-3.0-or-later
// USB FUNCTION (usb_function.h). Both counters are cumulative bytes, not a verdict on this Undo.
export async function readUsbFunction(unit, index) {
  const reply = await unit.controlTransferIn({ requestType: 'vendor', recipient: 'interface', request: 41, value: 0, index }, 8)
  if (reply.status !== 'ok' || reply.data?.byteLength !== 8) return
  const [state, live, table, reconnects, forced] = new Uint8Array(reply.data.buffer, reply.data.byteOffset, 8)
  return { state, live, table, reconnects, forced }
}

export function usbFunctionNote({ state, live, table, reconnects, forced }) {
  return `${['settled', 'a reconnect is due', 'off the bus', 'back on the bus, waiting for the host'][state] ?? 'state ' + state}; ` +
    `the configuration the host read ${live ? "holds a module's function" : "is the base's own"}; ${table ? 'a module contributes one' : 'no module contributes one'}; ` +
    `${reconnects} reconnects, ${forced} of them without an idle control endpoint (counts wrap at 256)`
}

// A diagnostic failure cannot reverse a confirmed rollback. Never infer an empty set from no reply.
export async function reportUsbRecovery(unit, index, recovered, log = console.log) {
  const status = await readUsbFunction(unit, index).catch(() => undefined)
  log('USB function: ' + (status ? usbFunctionNote(status) : 'not answered'))
  if (recovered) log('Power-cycle the Octatrack before the next RAM boot. USB can disappear after recovery (#2290).')
}

export async function reportInventory(transport, log = console.log) {
  const modules = await transport.inventory().catch(() => undefined)
  log('installed: ' + (modules ? modules.map(m => m.name).join(', ') || 'none' : 'inventory not answered'))
}
