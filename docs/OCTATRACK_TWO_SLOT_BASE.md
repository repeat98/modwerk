# Octatrack: two-slot base (power-cut-safe updates)

**Status: built and host-tested, not yet run on a unit (owner, 25 October 2026).** Code: `slots.c`/`slots.h` (records
and choices), `stub.s`/`stub.c` (the stub), `build_stub.py`, `flash.c` (writer, confirm, screens), `check_stub.py`.

The owner's rule: updating the base must never brick a unit, whatever USB or the power does, and the unit shows
the update on its own screen. Today's base (`flash.c`) keeps one copy of the OS in flash and rewrites it in place.
A power cut during that write (about 10 s) leaves no bootable OS. The unit can still be recovered from the startup
menu, but only with a DIN MIDI interface. With two slots, an update writes only the copy that is not running, so
a power cut or USB dropout at any moment leaves the running copy whole.

## What the unit gives us (MKII, OS 1.40C, read from the user's own file)

- **Elektron's bootloader**, flash `0x0000`-`0x3fff`, is never written. At reset it sets the caches, unpacks the
  section at flash `0x4012` into RAM at `0x40000400` with its own unpacker (`0x207e(src, dst)`, the kit's
  codec), turns the caches off again and calls `0x40000400` with one boot word on the stack. It checks nothing.
- **FUNC at power-on** opens the startup menu in that bootloader: TESTMODE, EMPTY RESET, MIDI UPGRADE, SEND
  UPGRADE. MIDI UPGRADE takes an OS `.syx` over DIN only, checks the received file (checksum, its version
  against the MK1 and downgrade rules), never what flash holds, erases `0x4000`-`0xfffff` and writes it. So
  whatever we write above `0x4000`, recovery stays possible; it removes the two-slot layout and leaves stock.
- **Flash is at least 8 MB.** The OS window is `0x4000`-`0x1fffff` (8 KB sectors to `0x10000`, then 64 KB). A
  second stock routine writes "bulk data" at `0x200000`-`0x7fffff`; nothing of ours goes there.
- **The OS reads its version from flash** at `0x4004`-`0x4012`, the container header (the SYSTEM page shows it).
- **Stock's upgrade screen**, `0x4007f9cc(step, current, total)`: PREPARING FLASH (0), WRITING OS DATA (1),
  VERIFYING OS DATA (3) with a progress bar, drawn and sent to the LCD at once. Stock calls it after the same
  quiesce `flash.c` uses.

## Layout

| Flash | Holds |
| --- | --- |
| `0x000000`-`0x003fff` | Elektron's bootloader and startup menu. Never written. |
| `0x004000`-`0x005fff` | The stub's sector: the container header (the version the OS shows), a trampoline section, the mark `MWSTUB` + version + code check at `0x40`, the code at `0x100`. Written once per unit. |
| `0x006000`-`0x00ffff` | Unused. |
| `0x010000`-`0x0fffff` | Slot A, 960 KB. |
| `0x100000`-`0x1effff` | Slot B, 960 KB. |
| `0x1f0000`-`0x1fffff` | Unused. |
| `0x200000`-`0x7fffff` | Stock's bulk data. Never written. |

A slot is one 256-byte record page, then a plain base container (the kit's `.bin` deciphered, as `flash.c` takes
it today). The record holds a magic, the slot's generation, the container's length and a check over those, all
programmed last; then two words left erased at write time: *tries* (the stub clears one bit for each start of a
slot not yet confirmed) and *confirmed* (the base clears it once it has run healthy).

## The stub

About 900 bytes of ColdFire code, our own, never written over USB once in place. The bootloader unpacks the
section at `0x4012`, ours a 6-byte jump, to `0x40000400` and calls it; the stub then runs from NOR where it lies
(no copy, no RAM of its own but the bootloader's stack). At each start it:

1. reads both records: a slot counts when its record checks and the container's own section sum matches;
2. picks the newest counting slot. If it is not confirmed, it clears one *tries* bit first (a single-word program
   run from SRAM, since NOR answers status while it programs); after two tries without a confirmation it
   starts the other counting slot, clearing one more bit so the base can tell it went back. A RAM boot's soft
   reset is a start too, so `npm run device -- boot` refuses while the newest slot is unconfirmed (an update
   lost to RAM boots, 20 November 2026) and waits when that update is the base running;
3. unpacks that slot with the bootloader's own unpacker and enters it exactly as the bootloader would: its cache
   settings, its stack (return address and boot word), every register as it left them;
4. invalidates the instruction cache before that jump (CACR bit 8, as `runtime.c` does on the unit). The
   trampoline ran at `0x40000400` from the cache and the bootloader's CACR values never invalidate it: without
   this the jump could run the trampoline again instead of the OS, at every start. `build_stub.py` refuses a stub
   whose bytes lack it.

With no counting slot it can only stop; by construction one always counts (below). Bases recognise a stub by its
mark and code check, not its bytes, so a stub built with another compiler is still recognised. Stock's card update
and MIDI recovery write a plain container at `0x4000`, which replaces the stub: the unit is back to one slot.

## The base

**At most one restart per update (owner, 25 October 2026).** The site takes the trial order on every unit (since 30
October 2026); the base still offers the other:

- **The running base writes another base** (two slots only): the new base's container into its spare slot, then
  a restart onto it. It takes another base's container only into a spare slot, and only once the checks that keep
  Elektron's bootloader safe pass (an OS entry, NOR's bootstrap version, stock's bootloader copy byte for byte).
  This write is under stock's quiesce, with stock's upgrade screen (PREPARING FLASH, WRITING OS DATA, VERIFYING
  OS DATA). The slot's record cannot name that base: zeros. The quiesce stops the audio frames, and until base
  `flash.c`'s `modwerk_flash_quiesced` dsp.c's stall watchdog took that for a hang and let the frame interrupt back
  in mid-write: on the owner's MKII the write froze (30 October 2026), on a tester's the restart hung at the logo.
  A running base cannot be fixed by the base it writes, so the site no longer asks for this order.
- **The new base writes itself** (the site's order; a unit with one copy is converted first): the new base starts
  from RAM (the trial, the update's one restart), then writes itself and runs on. A base takes another base's
  container here only on two slots (refusal 106 otherwise). Stock's routines need no quiesce: they mask
  interrupts only around their command writes, the OS runs from RAM, and the upload engine has stopped the
  transport. So the base writes while the OS runs on, with its own screen (BASE UPDATE, SAVING NEW BASE,
  a bar, below) and BASE SAVED; the next start is from the new slot. Conversion comes first:
  the base the unit started from NOR is copied to slot B, confirmed (above any old container, so it stays whole
  meanwhile), then the stub's sector, then this base into slot A. The stub's sector is the only moment a power cut
  can still cost a startup-menu recovery: its erase and the pages up to the end of the stub's code, under a
  second, once per unit. A conversion whose stub write failed its check, the unit still up, goes on from slot B
  next time; flash with neither layout is refused (refusal 108), nothing written.

Either way the slot the base may lose is written, never the newest *confirmed* one (else the newest whole one):
erase, program, verify the body, then the record. A power cut or a lost USB reply anywhere before the record
leaves that slot not counting, and the stub starts the other one. When the slot the stub starts next already holds
the container, nothing is written (the site's repeat after a lost reply).

- **Confirm**: 15 s after a start from the newest slot (a try used, so never a slot only just written), the base
  confirms it, with a single-word program (stock's page program may wait for ever on a page whose bits are already
  programmed). A slot a base wrote itself names it and is kept on that alone: the base talked over USB in its
  trial. Another base's slot also waits for a computer's USB contact since the start, so a base that starts but
  has lost USB is never kept; without it, two starts later the stub goes back to the previous base.
- **Report**: SLOTS (vendor request 39, `flash.h`) gives the layout, the running slot, whether it is confirmed
  and whether the stub went back; the site tells the user when it did. `npm run device -- status` prints it.

## A base too big for the unit's stage

A base stages the next base's image in RAM for the update's trial and takes only what its own stage holds: 1.25 MiB
on every base before 13 November 2026, 1.5 MiB from that one on (`boot.h` `BOOT_IMAGE_BYTES`). A unit reports it as
its upload capacity, and the link refuses a larger image before it sends anything (`BaseTooBigError`). The site then
runs two updates in a row (`BaseInstallDialog.tsx` `updateOverUsb`): the step base, which every base takes, then the
current one. The step base is the 13 November base, kept as three assets that are never regenerated
(`src/engine/elekloader/base-step.ts`, pinned by `base-step.test.ts`). The second update starts while the step base
still runs from RAM, so its first arming restarts the unit on the same base from flash and the link arms once more.
If even the step base does not fit, the dialog sends the user to the card.

From the command line the same route is four steps. `npm run octatrack:base -- --stock OS.bin --step --out STEP` builds
the step base's folder from the pinned assets and checks its identity; then `npm run device -- boot STEP`, `flash STEP`,
`boot NEW` and `flash NEW`. `boot` and `flash` refuse an image larger than the running base's capacity before sending
anything, and name this route. On two slots the new base's flash goes into the slot the unconfirmed step base holds,
so the base that was confirmed before stays the fallback (MKII, 23 November 2026: `1bcbe613` to 0.8.1).

- A base that raises the stage again becomes the next step base: copy its package, fills and variants over the three
  assets and update the pins, in the pull request that first publishes a base too big for the old stage.
- The packed container is the limit that binds first, and it is RAM's, not the flash's: the base that writes a base
  copies the container into its buffer `packed[FLASH_CONTAINER_BYTES]` (`flash.c`), 851,712 bytes once the page it
  keeps back is taken off. A slot holds 982,784 (`slots.h`). On two slots the running base writes the spare slot, so
  the old base's buffer decides: raising it takes a step base, as the stage did. The base build refuses a larger
  container (`build_core.py` `FLASH_SLOT_BYTES`), as it refuses an image over the step base's stage.
- `node scripts/base-size.mjs` prints how full the committed base is, from the sizes in
  `sdk/machines/octatrack/base-sizes.json`; `npm run check` fails a base whose record is missing or over a limit.
  After `octatrack:base --write`, record the new base with `node scripts/base-size.mjs --stock OS.bin --write`.
- On the owner's MKII (14 November 2026, a test base padded past the old stage): the two updates from a card-installed
  base on one slot (the site's dialog) and from two slots (the link from the command line). The second overwrites the
  step base's unconfirmed slot and the old base stays the fallback. With the host gone during the send or the save
  of either update, the unit finished a write it had begun and the next update finished the job. Two power cuts
  during a slot write left that slot unwhole and the confirmed base starting.
- Not tested: a pulled cable (the host was only silenced), Windows keeping its USB driver through the two updates.

## Showing it on the Octatrack

A base update takes the whole screen and the panel (owner, 13 November 2026); a module sync shows a box with a bar
and holds no key. `status.c` works the step out each tick from the upload (`ep0.c`), an armed RAM boot (`boot.c`)
and the write (`flash.c`):

- On the base being replaced: BASE UPDATE, RECEIVING NEW BASE with a bar, then RESTARTING. Only from the first base
  that carries this screen on; older bases show nothing while the new one is sent.
- On the new base, started from RAM: WAITING FOR MODWERK, on two slots only (the slot NOR starts next names another
  base, which one copy cannot tell); then RECEIVING NEW BASE as its container arrives, SAVING NEW BASE with the
  write's progress, and BASE SAVED or NOT SAVED for three seconds or until a key.
- From the first packet of a base until the write is over, every key and knob is held back, PLAY and STOP too: after
  its restart the unit loads the project and looks ready while nothing is saved. A release reaches stock only if its
  press did. WAITING gives up 25 s after the start (a development RAM boot has no write to wait for) and 20 s after
  the last sign of a container; a failed write frees the panel at once, and the page sends it again.
- The missing-modules page and the restore's notice wait until the screen is gone.
- Another base's write, quiesced (two slots): stock's own upgrade screen, as before.
- After a start from the new slot: BASE UPDATED; UPDATE UNDONE when the stub went back to the previous base.
- Not built: saving before the project loads. The container reaches the new base over USB, which is up only once
  stock has started, so the save follows the restart by the time the page needs to reconnect and send it.
- A restart hangs at the logo when a DSP stalled before it in that run (the soft reset cannot park a hung core);
  a power cycle starts the newest whole slot.

## Dual boot: a STOCK OS choice at startup (planned, not built)

**Status (29 November 2026).** The owner chose a chooser drawn by the base. No chooser or stock slot is built yet. Stage 1 ran: the official OS started from RAM and a power cycle brought the base back unchanged ([record](verification/2026-11-29-octatrack-stock-ram-boot.md)),
and `npm run device -- boot --stock OS.bin` drives it. A
read-only host check of the user's 1.40C file passes the RAM-boot gate's rules: first long `OS_FIRST`, a MAIN of
1,112,560 bytes (under every stage), the bootstrap version matching the image's own bootloader copy, and a
container of 469,836 bytes (fits a slot).

**What the musician sees.** The unit is powered on. A screen of plain text reads MODWERK / STOCK OS, with MODWERK
preselected. The arrows move the pick and YES starts it; after 2 s untouched, Modwerk starts. STOCK restarts once,
from RAM, into the official OS written from the musician's own file. The next power cycle returns to the chooser.
No Elektron artwork appears: stock shows its own logo once it runs. The chooser shows only on units where the
musician turned stock on from the site.

### Projects: backwards compatible, but stock needs its own project

- **Never picking STOCK changes nothing.** The chooser times out into today's base. Projects, Parts, the card's set
  files and battery RAM are handled as now. Stock projects open on a base as on stock: emulator only,
  `old_projects.py` and [the migration notes](OCTATRACK_ELEKLOADER_MIGRATION.md).
- **Picking STOCK with a module project is not safe.** Stock reads no project file at start. It restores the bank
  Modwerk last had open from battery RAM and runs its own Part check over it ([traps](OCTATRACK_HARDWARE_TRAPS.md)).
  - One value stock must fix (Analog BD, FM Synth, VECTOR, a keyed Sidechain) makes it refuse the whole restore:
    every Part STATIC and silent (#2201, beta findings 24 and 47, #1533).
  - Stock's next background save then writes that empty bank over the bank's working file on the card, with no SAVE.
  - Effect ids 32 and up clamp to 31, which plays TapeHead back on Modwerk. This was seen with a 32-id base's
    validator on 12 October; for stock itself it is inferred.
  - Every other bank stock opens is checked and fixed the same way, then saved in the background.
  - A stock SAVE very likely drops the `#MODWERK_FX`, `#MODWERK_MC` and module lines (inferred from stock's writer).
  - An effect-only project with ids 27-31 is mostly fine: stock keeps the byte and plays it dry.
- **So stock gets a project of its own.** The base allows STOCK only while the open project carries no module bytes
  in any bank. It checks this on RAM copies with stock's own rules: the validators fix in place, and the base's
  copy is patched for 128 ids. Otherwise the STOCK row reads PROJECT USES MODULES and does nothing. The site and
  the chooser say: save on Modwerk, open a stock-only project (or a copy), then power-cycle. No hook is known that
  makes stock open a different project by itself.

### Build steps, in order

1. **Done: `boot --stock`.** `device.mjs` takes only an official Octatrack OS file, known by its digest. It sends
   that file's MAIN, writes no symbols or last-boot record, and treats a missing Modwerk link as the expected
   result. It is a boot path only: `--stock` is refused for every other command, so stock cannot reach `flash` by
   mistake.
2. **Chooser (`chooser.c`, about 150 lines), behind a `--dual-boot` development flag.**
   - It is called at the top of `modwerk_boot_run`. The startup loop holds the key-repeat task, so the project
     loads after it.
   - It polls the held-key rows at `0x46100b18` as `modset.c` does, and acts on rising edges of the arrows and YES.
     It times out on DTCN3.
   - It swallows each press and its release on `ev_key`, as `status.c` does. FUNC and PROJ are left to the
     module-skip gestures.
   - It fails open: any unexpected state starts Modwerk.
   - MKII only until an MKI is tested.
3. **The STOCK path.**
   - Unpack slot B into the stage with `modwerk_flash_depack`, then run `boot.c`'s gate checks.
   - Arm the mailbox and let the engine task's existing `modwerk_boot_service` quiesce and reset. Quiesce never
     runs from the startup loop.
   - Refused while the base slot is unconfirmed, since each restart spends a try.
4. **Project check (`diag.c`), as above.** Host cases: a clean stock bank allowed, an id of 40, Analog BD and keyed
   Sidechain bytes refused, an id of 27 allowed.
5. **Stock slot.**
   - The record's identity field (inside `REC_CHECK`) tags stock, and the slot is written at generation 0,
     confirmed.
   - `slot_keep` never picks it. `same_base` takes stock only after its existing refusals (OS entry, bootstrap
     version, bootloader digest), and ordinary `flash` refuses stock.
   - Add a SLOTS byte, a refusal 109 and a `test_flash.c` power-cut sweep of the stock write and of a base update
     with stock kept.
   - The stub stays at version 1. `check_stub.py` already shows that it starts a whole confirmed container from a
     slot and falls back to it after two failed starts, so the stub's sector is never rewritten.
6. **Site.**
   - An opt-in "Stock OS at startup", written from the stored OS file only. Hosted-base members must give theirs.
   - The SLOTS parse, and the dialog's states for a unit on stock: no Modwerk link, recovery by card only.
   - Offering the stock write again after a step-base update overwrote it.
   - FAQ: this is not a return to the official OS for support; that is still the card's OS UPGRADE.
7. Everything lands on the cumulative base draft (`base/octatrack-next`).

### Hardware test, in stages

Owner at the unit for each stage, the DIN interface and `OCTATRACK_OS1.40C.syx` at hand, and the scrap project open.
Never SAVE. Stock may blank the open bank's working file, which is acceptable only on the scrap project.

- **Stage 0, host.** `python3 -B sdk/machines/octatrack/elekloader/test_recipe.py -v`, then `check_stub.py` with the
  stock file. Optional: stock in `ot_emu` with a read and write trace of flash.
- **Stage 1, stock from RAM (no flash; needs the owner's go-ahead, since it is not a twin).**
  1. `npm run unit -- hold --note "dual boot stage 1" --for 30m`, then `npm run device -- status`: no unconfirmed
     slot, no open trial.
  2. Record `do inventory`, `do saved` and `do mem:` of the open Part.
  3. Run `npm run device -- boot --stock ~/Downloads/OCTATRACK_OS1.40C_dist/OCTATRACK_OS1.40C.bin`, from the
     flashed base, not a RAM-booted twin.
  4. Watch: one restart, the stock logo, the project, a pattern playing, and what SYSTEM shows with the stub's
     header at `0x4004`.
  5. Owner power-cycles.
  - **Pass:** stock starts and plays, and after the cycle the flashed base is back with the same SLOTS, inventory,
    saved set and Part bytes.
  - **Fail:** "came back on Modwerk base" (the gate did not start stock; `do diaglog`), a hang at the logo or a
    loop. A power cycle recovers; DIN MIDI UPGRADE if not.
  - **1b (owner's call):** a bank with a module machine on stock, then compare its working file in USB disk mode.
    This settles the project rule on the unit.
- **Stage 2, chooser twin RAM-booted (no flash).** The `--dual-boot` twin runs through `npm run device -- boot DIR`.
  - Check: idle starts Modwerk in 2 s, the arrows and YES pick, no key leaks to stock's first screen, USB comes back
    within boot's 60 s, and PROJ held still skips modules.
  - STOCK with slot B still holding a base restarts once into that base; this tests the unpack and arm, not stock.
- **Stage 3, flash.** Write the stock slot, then:
  - power cycles through both picks;
  - a base update that keeps stock;
  - a failing base that falls back to stock after two starts;
  - power pulled during the stock write.

### Open for the owner

- **The fallback.** With stock in slot B, a failed or cut base update starts stock, which has no Modwerk link:
  Modwerk then comes back only from the card. The alternative is to keep the previous base in slot B and offer
  STOCK only as a RAM boot sent by the site (`boot --stock`), with no chooser at power-on.
- PROJECT USES MODULES as a hard refusal, or a warning with a second YES.
- The chooser before the docking animation, or over its last MODWERK hold; on cold starts only, or after RAM boots too.
- Id 31: keep TapeHead (stock-clamped slots come back as TapeHead), or make it dry.
- MKII only until someone runs it on an MKI.

## Tests before any unit

- `test_flash.c` (host, `npm run check`): conversion, update, repeat, one restart at most, confirm (with and
  without a computer), return after two failed starts,
  against a flash model that clears bits only, with a power cut after every single erase and program, after which
  a model of the bootloader and the stub (with `slots.c`, the stub's own code) must start a whole base. Update:
  283 operations, none leaves a unit unable to start. Conversion: 599, of which only those in the stub's sector
  (its erase and the pages up to the end of its code) do.
- `check_stub.py` (local, your OS file, Unicorn): the bootloader's last steps and its unpacker, then the stub,
  for six slot states: the right base unpacked byte for byte, the try marked, the OS entered with the
  bootloader's stack and registers, NOR written only by the SRAM routine. Unicorn models no caches.

## Hardware run (the owner's MKII, a DIN MIDI interface at hand)

1. Read-only: `0x100000`-`0x1fffff` blank or unused before the first conversion erases it.
2. Convert (the trial, then the write while it runs on: UI, audio and the box during it, the screen after; stock
   copies a bulk-data directory from flash `0x200000` at start, and if it reads that data later a read during the
   write would see the chip's status, so watch for glitches; a crash then is a cut write, not a brick), power
   off and on (BASE UPDATED, the confirm), then update A to B and back on two slots (stock's screen, one restart).
3. Pull the power during the slot write, several times at different points; pull the USB cable during the write.
4. Install a base that fails to start: after two power cycles the stub must start the previous one.
5. The update screen (not yet run on a unit): keys and knobs held back from the first packet to BASE SAVED, a key held
   down across the start of the lock releasing cleanly, the 25 s give-up after a development RAM boot, the screen over
   the startup animation and the project load, and a module sync's box while playback is stopped.
