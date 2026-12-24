// SPDX-License-Identifier: GPL-3.0-or-later
// A passing device log cannot confirm a requested effect ran. The track's live slot must agree too.
export function transferDecision({ install, aborted, failed, missed }) {
  if (failed) return { save: false, failed: true, reason: 'the unit logged a fault' }
  if (missed) return { save: false, failed: true, reason: 'the requested effect was not confirmed' }
  return { save: !!install && !aborted, failed: false }
}

// A different live id is a timeout. Only a change in the loader counter means it refused the pick.
export function pickTimeout(wanted, track, slot, running, sameRow) {
  const where = 'T' + (track + 1) + ' FX' + slot
  const message = wanted + ' was not admitted on ' + where + ' within 5 s.'
  if (running !== 0) return message
  const empty = message + ' ' + where + ' still runs NONE.'
  return sameRow ? empty + ' The chooser was already on that row. Try a stock effect first, then select the module again.' : empty
}

// EP0 DIAG counts USB requests and module activity, independent of the selected track or effect.
export function testProgress(second, d) {
  return `  ${second}s: ticks ${d.ticks}, value 0x${d.value.toString(16)}, module active: ${d.active ? 'yes' : 'no'}, USB refusals ${d.refusals}`
}

// A terminal Ctrl-C can reach a trial directly and again via npm. Removing the
// listener on the first signal lets the second kill the process mid-rollback.
// Keep it for this one-shot command. The long-lived server uses its own handler.
export function onTrialInterrupt(target, stop) {
  let stopping = false
  target.on('SIGINT', () => {
    if (stopping) return
    stopping = true
    stop()
  })
}
