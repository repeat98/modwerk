// SPDX-License-Identifier: GPL-3.0-or-later
// Bring the unit back to normal operation from whatever transaction a run left behind (device.mjs recover, trial).

/** On a session just connected: roll back a published candidate, cancel a staged one, then leave upload mode, as the
 * site's cleanUp does. `stopping` retries a step the base refuses while the unit plays. Returns the phase found. */
export async function recover(session, stopping = step => step()) {
  const phase = session.status.phase
  if (phase === 'receiving' || phase === 'verified') { session.adopt(); await session.cancel() }
  else if (['pending', 'trial', 'recovery', 'publishing'].includes(phase)) {
    session.adopt()
    if (phase === 'trial') await stopping(() => session.holdTrial())
    await stopping(() => session.rollback())
  }
  if (session.status.phase !== 'normal') await session.leaveUploadMode()
  return phase
}

/** After a command the unit did not confirm, the session that sent it sends nothing more (upload-session.ts), so a trial
 * left the unit in upload mode (`ready`) until `device.mjs recover` (7 December 2026). Recover on a fresh session
 * instead and say where the unit ended up. `connect` opens that session; returns its status, or undefined. */
export async function recoverUnconfirmed(connect, stopping, log = console.log) {
  try {
    const session = await connect(), found = await recover(session, stopping)
    log(`the unit did not confirm a command: found ${found} on a fresh connection, now ${session.status.phase}`)
    return session.status
  } catch (error) {
    log(`the unit did not confirm a command, and recovery failed too (${error.message}): run device.mjs recover, or unplug USB`)
  }
}
