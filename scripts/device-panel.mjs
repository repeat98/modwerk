// SPDX-License-Identifier: GPL-3.0-or-later
// dev.c requests 5/8 acknowledge 1 only after remote_put accepted the event.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function panelInput(send, request, value, { now = () => performance.now(), wait = sleep, timeoutMs = 1000 } = {}) {
  const started = now()
  for (;;) {
    const reply = await send(request, value, 1)
    if (reply?.[0] === 1) return
    if (reply?.[0] !== 0) throw new Error('Invalid panel event acknowledgement')
    if (now() - started >= timeoutMs) throw new Error('Panel event queue stayed full for ' + timeoutMs + ' ms')
    await wait(10)
  }
}

export async function panelKeys(send, codes, { wait = sleep, input = {} } = {}) {
  const held = [], errors = []
  let failure
  try {
    for (const [index, code] of codes.entries()) {
      held.push(code) // release even when the transfer's outcome is unknown
      await panelInput(send, 5, code | 0x100, input)
      await wait(index === codes.length - 1 ? 80 : 30)
    }
  } catch (error) { failure = error }
  for (const code of held.reverse()) {
    try { await panelInput(send, 5, code, input); await wait(30) }
    catch (error) { errors.push(error) }
  }
  if (failure && !errors.length) throw failure
  if (failure || errors.length) throw new AggregateError([...(failure ? [failure] : []), ...errors], 'Panel key sequence did not finish cleanly')
}

/** The Part Edit popup's state on OS 1.40C (part_menu.c): its object (0 while none is open), callbacks and cursor row. */
export const PART_MENU = { open: 0x460e5e30, callbacks: 0x460e5e28, row: 0x460e5e40, stockCallbacks: 0x400b9b04 }
const PART_ROWS = ['RENAME', 'RELOAD', 'SAVE', 'SAVE ALL']

/** With the Part menu just opened, press YES on `row` (1 RELOAD, 2 SAVE), reading back first: the popup must be stock's
 * Part Edit, its cursor on RENAME after spare UPs, then on `row`. A module that leaves PART out of the menu (Kits) never
 * moves that cursor, and a lost press leaves it short: NO then backs out, and nothing is chosen. */
export async function choosePartRow(row, { run, read32, until }) {
  const check = async (keys, test, problem) => {
    if (keys) await run(keys)
    if (!await until(test, 1000)) { await run('NO w200'); throw new Error(`The Part menu ${problem}: backed out with NO, nothing chosen`) }
  }
  await check('', async () => await read32(PART_MENU.open) !== 0 && await read32(PART_MENU.callbacks) === PART_MENU.stockCallbacks,
    "is not stock's Part Edit popup")
  for (const [keys, at] of [['UP w150 '.repeat(5), 0], ['DOWN w150 '.repeat(row), row]])
    await check(keys, async () => await read32(PART_MENU.row) === at,
      `cursor is not on ${PART_ROWS[at]} (a module may have left PART out of the menu, or a press was lost)`)
  await run('YES w1000')
}
