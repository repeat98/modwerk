// SPDX-License-Identifier: GPL-3.0-or-later
// A USB function can disappear after rollback completes but before its reply arrives.
// Never reuse its untrusted session. A new HELLO must identify either the exact
// completed transaction or that transaction's unfinished recovery. Only the
// latter may be adopted through the SDK and continued, then checked against the
// exact original live-set digest. Never stage, save or recover an unknown transaction.
const sameOwner = (status, expected) => status.result === 'ok' && status.base === expected.base &&
  status.capacity === expected.capacity && status.received === expected.received &&
  status.currentTransaction === expected.transaction && status.lastTransaction === expected.transaction
const recoveringOwner = (status, expected) => sameOwner(status, expected) && status.phase === 'recovery' &&
  !status.activeKnown && status.active === null && status.generation === expected.generation - 1
function restoredStatus(status, expected) {
  return status.result === 'ok' && ['ready', 'normal'].includes(status.phase) &&
    status.base === expected.base && status.capacity === expected.capacity &&
    status.activeKnown && status.active === expected.previous &&
    status.generation === expected.generation && status.received === expected.received &&
    status.currentTransaction === expected.transaction && status.lastTransaction === expected.transaction
}
export const restoredUsbRollback = (status, set, expected) => restoredStatus(status, expected) && set === expected.baseline

export async function confirmUsbRollback(expected, open, { timeoutMs = 15000, wait = ms => new Promise(r => setTimeout(r, ms)), now = Date.now } = {}) {
  if (!expected.transaction || !expected.previous || !expected.baseline ||
      !Number.isInteger(expected.generation) || expected.generation < 2 || expected.generation > 0xffffffff)
    throw new Error('Cannot confirm USB recovery without its exact transaction and original set.')
  const deadline = now() + timeoutMs
  let peer
  // Only opening a new transport is retried here. An answering foreign peer
  // is never adopted; the exact owned recovery has a separate guarded path.
  for (;;) {
    try { peer = await open(); break } catch (error) {
      if (error.definitive || now() >= deadline) throw error
      await wait(200)
    }
  }
  try {
    if (recoveringOwner(peer.session.status, expected)) {
      if (!peer.session.adopt()) throw new Error('The SDK refused the confirmed owned USB recovery.')
      for (;;) {
        try { await peer.session.rollback(); break } catch (error) {
          // The SDK validates every intermediate reply. Continue only this
          // exact owned retirement, never a changed publication or new offer.
          const snapshot = { ...peer.session.status, result: 'ok' }
          if (!['needs-recovery', 'unsafe'].includes(error.status?.result) ||
              !recoveringOwner(snapshot, expected) || now() >= deadline) throw error
          await wait(200)
        }
      }
    }
    if (!restoredStatus(peer.session.status, expected))
      throw new Error('Reconnected USB recovery did not confirm the exact restored transaction and module set: ' +
        JSON.stringify({ expected, observed: { ...peer.session.status, session: undefined } }))
    // loader.c's journal_digest requires !held: after a fresh HELLO finds the
    // completed rollback in READY, close that confirmed upload mode before
    // asking its engine task to refresh the cached whole-set digest.
    if (peer.session.status.phase === 'ready') await peer.session.leaveUploadMode()
    if (peer.session.status.phase !== 'normal' || !restoredUsbRollback(peer.session.status, await peer.setIdentity(), expected))
      throw new Error('Reconnected USB recovery did not finish in the confirmed normal state.')
    if (!restoredUsbRollback(peer.session.status, await peer.setIdentity(), expected))
      throw new Error('Reconnected USB recovery changed before its final confirmation.')
    // Only this peer can report inventory after a reconnect. Never go back to the retired socket.
    await peer.confirmed?.()
    return peer.session.status
  } finally { await peer.close() }
}
