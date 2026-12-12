# Model:Cycles: the Modwerk base from core-mc 0.3 — 23 November 2026

The first Modwerk base for Model:Cycles OS 1.13, built by `npm run machine:base -- model-cycles` with the reviewed
toolchain (m68k-elf GCC 16.2.0, binutils 2.47) against the kit at `3b31ef3`, from core-mc 0.3's source at Elekloader
v0.11.0, unchanged. Two builds were run.

## dee352df: the first build (superseded)

Its copy of core-mc's `mod.json` set each hook's collection to 8, read as room for eight handlers. A collection's
number is the entry size in bytes, so the linker refuses every module against it ("an entry for ev_tick is not 8
bytes"), found when the first test module was linked. Nothing subscribed, so the base alone ran as stock.

- **Package:** equal to the release `core-mc-0.3.elemod` (`e214e171…`) except the collections. 76 bytes `.boot`, 180
  `.run`, 16 `.bss`, 5 sites.
- **Image:** linked with the kit-pinned Elekloader patcher (`elekloader.patch`, checkout from `npm run upstream:tools`)
  on the stock `model-cycles_OS1.13.syx` (`44fe5862…`): `101129e0…`, 976,800 bytes, flash ends at `0x0dc260`.
- **Emulator** (digiemu, macOS app; not hardware evidence): boots, a project loads, a pattern on all six tracks plays,
  knobs turn and the PUNCH, GATE, LFO and MACHINES pages open as with stock 1.13; boots again after a restart.
- **On a unit** (the submitter's Model:Cycles, flashed as an OS update, then a power cycle): boots normally and behaves
  as with stock 1.13.

## 646706ff: the base this pull request vendors (25 November 2026)

`4d4d91d2` (below) with the owner's review fixes: a RAM boot keeps an accepted request's numbers, the flush pushes
all four cache ways, a release base sends 0 for the RAM-boot words, and the link writes each reply whole under
stock's USB lock, holds it while another SysEx is open (for up to a second) and drops none
([LINK.md](../../sdk/machines/model-cycles/LINK.md), "Stock's send from two tasks"). 76 bytes `.boot`, 38214 `.run`,
115796 `.bss`, 8 sites. Its image `89edf78e…` (stock 1.13 and the base alone) is byte for byte what the site's kit
builds from the stock file. On the submitter's Model:Cycles, flashed with stock's upgrade: identity `0x7c774e99`
and RAM-boot words 0; the loader's edge cases (try, keep, undo, refused while a pattern plays, the 10 s lapse, two
modules on the draw hook with one removed, `frames.mwrm` on a stock-code site on trial, undone, kept and removed);
Transfer connected beside the link (419 requests, none dropped, no send failures); stock 1.13 flashed over it and
the base back from the site's send dialog. The development base of the same source (`d0a26304`, image `1d6c4052…`):
the site's stock bytes back after each undo and removal, the masked-span counters (longest 7.27 µs), a RAM boot, and
a FREEZE incident from a test module that held the UI tick for 6 s while the audio ran on. Rows in
[LINK.md](../../sdk/machines/model-cycles/LINK.md#evidence).

## 4d4d91d2: the base before the review fixes (24 November 2026)

`2e5243e6` (below) with the link, the audio load, the diagnostics log and the runtime loader in every base, as the
owner asked: 76 bytes `.boot`, 37994 `.run`, 115796 `.bss`, 8 sites. Its image `ec928894…` (stock 1.13 and the base
alone, as the site builds it) ran flashed on the submitter's unit: identity `0x15eddb5a`, the load and the log, the
loader's edge cases, Transfer connected beside the link, and a power cycle (the rows in
[LINK.md](../../sdk/machines/model-cycles/LINK.md#evidence)).

## 2e5243e6: the base before the link

core-mc 0.3's own `mod.json` (collections 4, as released) and Modwerk's `ev_key_leds` (`base/key-leds.s`, site
`0x40006a6e`, collection `ev_key_leds`). The recipe's check passes: it keeps every site, export, import, weak symbol,
contribution, collection, requirement and conflict of the release.

- **Package:** 76 bytes `.boot`, 220 `.run`, 16 `.bss`, 6 sites (`sdk/machines/model-cycles/base-binding.json`).
- **Test image:** the base and a test module (`leds-test`, not in this repository: `ev_tick` flips a flag every 15
  ticks and sets `ctrl + 0x21`; `ev_key_leds` sets TRIG 16 on or off with `fw_led_set`), linked as above:
  `7bdfbcde…`, 976,928 bytes, flash ends at `0x0dc2d0`. The linker placed one entry in each of `ev_tick` and
  `ev_key_leds`.
- **Emulator** (digiemu, macOS app; not hardware evidence): TRIG 16 blinks about once a second with the sequencer
  stopped, while a pattern plays and with TRACK held; the other LEDs behave as with stock 1.13.
- **On a unit** (the submitter's Model:Cycles, the test image flashed as an OS update, then a power cycle): boots
  normally; TRIG 16 blinks about once a second with the sequencer stopped, while a pattern plays, with TRACK held and
  with PATTERN pressed, where it stays over the stock pattern LEDs (the test module sets it in every frame, first
  setter wins). The other LEDs behave as with stock 1.13.
- **Not run on this build:** recovery with the stock `.syx` after it.

## The development link (dev base bf2f8ac4)

The release base above with base.json's `dev`: the read-only USB link (`base/link.c`, `link.s`), dev base `bf2f8ac4`,
1524 bytes `.run`, 484 `.bss`, 7 sites. On the submitter's Model:Cycles over USB from a Mac with
`sdk/machines/model-cycles/tools/mc_link.py`: the first link (`79efd1ec…`, any port) answered `ident` (port USB) and
`mem 0x40000400 16` (the stock OS's first bytes); the link limited to USB (`6054da89…`) answered `ident` after a fresh
flash with port USB and one request. Details in `sdk/machines/model-cycles/LINK.md`.

Keys and encoders over the link (dev base `26dee268`, image `ccb406b4…`): on the same unit, `key 2 1` held TRACK as
a person would and `key 2 0` let it go; `enc 2 10` on the main page turned PITCH.

RAM boot (dev base `984a4508`: 5624 bytes `.run`, 1284 `.bss`, 8 sites; it adds an `ev_boot` handler): on the same
unit, 24 November 2026, `089e13a9…` (the dev base alone) flashed as an OS update. `mc_link.py ramboot` uploaded
`f39676d6…` (the dev base and the TRIG 16 test module, MAIN OS CRC `0x36fc4fa1`) with stock's OS upgrade in 3.2 s,
nobody answered "Upgrade OS now?", and the link answered ok and reset the unit. After a power cycle the attempt was
repeated: the unit reset by itself, TRIG 16 blinked, and `ident` reported the mailbox `booted`, `booted from RAM` and
CRC `0x36fc4fa1`. A power cycle then booted the flashed image: TRIG 16 did not blink. Nothing was flashed for the RAM
boot.

## The page and its send dialog (24 and 25 November 2026)

The catalogue record pins `modwerk-base-model-cycles-646706ff.elemod` (base `646706ff`, #2077). The kit's `build` in
Node (`prepareBuild`, the version name `1.13`, `buildWithLock`, as the page runs them) writes `89edf78e…`
(1,006,880 bytes) from the stock `model-cycles_OS1.13.syx` (`44fe5862…`): byte for byte the image Elekloader's
patcher built, which ran flashed in #2077's record.

In a browser (`npm run dev` with `npm run dev:community`, Chrome on a Mac, `'model-cycles': true` in
`DIGI_DOWNLOADS_ENABLED` locally, not committed), on the submitter's Model:Cycles:

- **25 November, base `646706ff`:** the page built from the stock 1.13 file and its download was `89edf78e…`, byte for
  byte. The send dialog sent it to the unit on stock 1.13; YES at UPGRADE OS NOW? installed it (`ident`: set CRC
  `0x7c774e99`, 38,272 bytes).
- **24 and 25 November, base `4d4d91d2`:** the page built `ec928894…`, byte for byte. Chrome asked for MIDI device
  control once the site's permission was reset; the dialog's Connect, Send and Confirm on the unit ticked. NO at
  UPGRADE OS NOW? kept the running OS without a restart (the dialog stays at "Press YES on the unit", since the page
  cannot see the answer); YES installed it (`0x15eddb5a`, 38,052 bytes), also after stock 1.13 was flashed over it.
  With Transfer open and connected the dialog sent and the unit asked (macOS).
- **Not run:** Windows, where a MIDI port opens only once (no Windows machine here).

Beta only: the preview, `#model-cycles/configuration` and its button follow `hasBetaUi`. Checked by tests that render
a released build (`USB_LINK` off): `core-build-preview-gate.test.ts` (the button for a beta tester, not a visitor)
and `App.model-cycles-preview.test.ts` (the route waits for the session, keeps a beta tester, sends a visitor to the
machine page). Not checked in a deployed build.

## The site's build of 4d4d91d2 (24 November 2026)

The catalogue record now pins `modwerk-base-model-cycles-4d4d91d2.elemod`. The kit's `build` in Node (the same
`prepareBuild` and `buildWithLock` the page runs), given the stock `model-cycles_OS1.13.syx` (`44fe5862…`) and no
module, writes `ec928894…` (1,006,496 bytes): byte for byte the image Elekloader's Python patcher built, which ran
flashed on the unit above.

## The site's build of 2e5243e6 (24 November 2026)

The machine page builds the base through the vendored Elekloader kit 0.7.0, with `modwerk-base-model-cycles-2e5243e6.elemod`
pinned in `sdk/imports/elekloader-modwerk-base-model-cycles-2026-11-24.json`. `planBuild('model-cycles', '1.13', [])`
picks that file, not core-mc 0.3 (`digi-build.test.ts`). The kit's `build` in Node, given the stock
`model-cycles_OS1.13.syx` (`44fe5862…`) and that package with no version name, logs 6 sites, RAM
`0x47e00000–0x47e00104`, sections 2, 4 and 5 byte for byte, flash end `0x0dc280` (1,064,320 bytes spare), and writes
`f8b652a0…` (976,800 bytes): byte for byte the image Elekloader's Python patcher built from the same files on
23 November. Downloads are off, so the page offers no file yet. Not run here: the page itself in a browser (it needs
a signed-in member).

## Sending from the page's sender over USB (24 November 2026)

The site's own sender (`src/engine/elektron/os-upgrade.ts` over `os-upgrade-midi.ts`, as `usb-upgrade.ts` calls it),
bundled with Vite and run from Node through the MCP's `nodeMidiAccess` on a Mac, sent `f8b652a0…` (the base
`2e5243e6` alone, no module) to the unit over USB with Elektron Transfer closed: 478 messages, each answered, in 2.2 s.
The unit asked UPGRADE OS NOW?; after YES it wrote the flash and booted normally, as stock (tester's report). This is
also the first run of the base with no subscriber on `ev_key_leds`. Not run: the page's dialog in a browser (its
button waits for the downloads approval), NO at UPGRADE OS NOW?.

## The machine table and its switches on the own core (base 23a7a53a, 30 November 2026)

The release base `23a7a53a…` (Modwerk's own core from #2394 with `mw_machines` and `mw_machine_switches`: 94 bytes
`.boot`, 46512 `.run`, 125060 `.bss`, 126 sites), built from the stock `model-cycles_OS1.13.syx` (`44fe5862…`) with
`--version PT01` (`3c01d911…`), flashed with Elektron Transfer on the submitter's Model:Cycles, which ran the release
base `dda53ffd` before. `elekloader/examples/sine.c` with its PUNCH switch, built by `build_sites.py` (932 bytes, two
records).

| # | Check | Result |
| --- | --- | --- |
| 1 | flash, `ident` | pass: boots, set CRC `0x7946f5e6`, 46576 bytes, armed 0 |
| 2 | `try sine.mwrm --seconds 10 --keep`; empty pattern, track 1 on SINE after CHORD, PITCH 64, DECAY 60, one trig on step 1 | pass: kept, one live module; SINE after CHORD with TONE's picture; a short tone on C5 |
| 3 | hold MACHINES, press PUNCH, let go; then MACHINES alone | pass: PUNCH's LED lit while MACHINES is held, the tone an octave lower (C4); the list does not open at the first release and opens at the second |
| 4 | the switch on, the project saved, another project loaded, this one again | pass: still C4, PUNCH's LED lit while MACHINES is held |
| 5 | PUNCH alone, track 1 (SINE) and track 2 (KICK) | pass: PUNCH's LED toggles on both as stock; SINE keeps its own envelope, so PUNCH is not heard on it |
| 6 | MACHINES on track 2 (KICK) | pass: the list opens on the press, as stock |
| 7 | a trig held on the main page, track 1 on SINE and on TONE | pass: NOTE, VEL and LEN on both. With the MACHINES list open, a held trig and LEVEL/DATA lock a machine, as stock |
| 8 | `remove sine` while playing | refused: `unsafe (playing?)`, as the loader should |
| 9 | stopped, `remove sine --seconds 5 --keep`, PLAY | pass: track 1 silent, the MACHINES page reads "----" |
| 10 | stopped, `try sine.mwrm --seconds 10 --keep`, PLAY without choosing the machine again | pass: SINE plays again on C4: the sound kept its machine and its switch |

After merging `main` and `base/model-cycles-next` (the held sites: a module never patches over the base's own
sites), the release base is `7b0c96d9…` (47540 bytes `.run`, otherwise as above), built with `--version PT02`
(`b21e259f…`) and flashed with Transfer: `ident` reads set CRC `0xad8b9c8d`, 47604 bytes. `try sine.mwrm --keep` while
a pattern plays is refused at the end of the trial (`unsafe (playing?)`), as the loader should; stopped, it is kept
(generation 3), and the project saved in check 4 plays SINE on C4 with its switch for 30 s and more.

Not run on this build: a power cycle with a kept module; GATE as a switch; a switch on a preview note; two machine
modules; p-locks, LFOs and MIDI CC on an added machine's knobs; recovery with the stock `.syx` over MIDI IN.

## The machines' params and the stock fallback (base 12c3fee4, 1 December 2026)

Release bases built from the stock `model-cycles_OS1.13.syx` and flashed with Elektron Transfer on the submitter's
Model:Cycles: `c3e2c657…` (`--version PP01`), `af9b5c71…` (PP02, the params; `fe08d43c…`) and `841c3411…` (PP03, the
params and the stock fallback; `6a793c2b…`, set CRC `0x9982f855`, 52148 bytes). `elekloader/examples/sine.c` with P1
Tune (bipolar), P2 Fold, P3 Sub (a switch) and no P4, built by `build_sites.py` (1264 bytes), kept with
`try --seconds 10 --keep` while stopped.

| # | Check | Result |
| --- | --- | --- |
| 1-3 | PP01: MACHINES held + COLOR, SHAPE, SWEEP on SINE; CONTOUR | pass: Tune, Fold and Sub heard and shown with their names; CONTOUR reads "---"; the list does not open on the release |
| 4-6 | a p-lock of Fold on step 1, the project saved and loaded; an LFO on Tune, saved and loaded | pass: the lock on step 1 only, the lock, Fold and the LFO's destination survive |
| 7-8 | a track on KICK | pass: as stock: the list opens on the press, "---", no P in the LFO's destinations |
| 9 | MIDI CC 20-23 into SINE's channel | PP01 fail: nothing arrived (0x4005a8ce reads CC 16-23 from the machine's CC row only). PP02 (P1-P4 in places 4-7 of each row): pass, CC 20 Tune, 21 Fold, 22 Sub, 23 nothing |
| 10-12 | a hanging chord, then CC 123, CC 120; CC 121 | pass: 123 and 120 end it; 121 changes nothing |
| 13 | NRPN 1:30 (99/98, 6/38) | no effect: an incoming NRPN goes to 0x4000ecb6, which is empty on stock 1.13 |
| 14-18 | copy and paste, kit reload, a preset saved and loaded, the project out through Transfer and back, SINE to KICK and back with the LFO on Fold | pass: P1-P4 and the destination kept; SINE takes its defaults again, the LFO's destination stays |
| 22 | PP02: a new project, track 3 on SINE, saved; loaded on stock 1.13, MACHINES | fail: the unit froze (power off) |
| 23 | PP03: track 1 on SINE, a p-lock to SINE on track 3 step 9, saved | pass: both play SINE |
| 24 | that project on stock 1.13: MACHINES, a held trig and a knob, PLAY | pass: nothing freezes, both play CHORD |
| 25 | back on PP03, the project loaded | both play CHORD: stock wrote its working state back without a save (the sound has CHORD, no mark and P1-P4 at 0); the pattern's file kept the row of index 33, its lock still came back as CHORD |
| 27 | PP03: a new project, track 1 on SINE, a p-lock to SINE on track 3 step 1, saved, another project loaded, this one again | pass: both play SINE |

The release base `12c3fee4…` (PP04, `977fb45c…`, 52088 bytes `.run`) takes the knob lookup with a jmp at its start
(0x4001e814) instead of its vtable entry, which a base site of 4 bytes could not hold. Flashed with Transfer, SINE kept:
MACHINES held + COLOR, SHAPE, SWEEP give Tune, Fold, Sub with their names, CONTOUR "---"; a p-lock of Fold heard on its
step; on KICK, COLOR as stock and "---" with MACHINES held.

Not run: a power cycle with a kept module; P1-P4 through Control All; a hidden param; two machine modules; recovery
with the stock `.syx` over MIDI IN.

## Voice hooks and the sound word (base 6723c268, 1 December 2026)

Release bases built from the stock `model-cycles_OS1.13.syx` and flashed with Elektron Transfer on the submitter's
Model:Cycles: `b5fd3cb5…` (`--version AT01`), `49e751ef…` (AT02, `before` in the hook record) and `6723c268…` (AT03,
the destinations' flags). An Attack module built against them by `build_sites.py` (`mw_voice_hooks` and
`mw_sound_word`, 1312 bytes, then 1532 with the held trig), kept with `try --seconds 10 --keep` while stopped.

| # | Check | Result |
| --- | --- | --- |
| 30 | AT01 without a module: MACHINES held + DECAY on TONE; the LFO's DEST list | pass: DECAY as stock; the list showed five "----" (P1-P4 and k 31), fixed in 36 |
| 31 | AT01 with the module: MACHINES + DECAY halfway, fully up, back to OFF; the DEST list | pass: "Attack" popup in ms and s, a rise of about 3 s at the top, as before at OFF; ATK in the list. A retrig on a sounding track clicked: stock's VCA pulls the old note to 0 in the trig's block and the next starts at 0 |
| 32 | AT02: the module holds a trig on a sounding track back 3 blocks while the level falls on an S curve; TONE, long DECAY, trigs faster than the sound, Attack 0.55, then OFF | pass: a soft restart at each trig without a click; OFF as stock |
| 33 | p-lock of Attack on one step; an LFO on ATK; the project saved, another loaded, this one again | pass: only that step rises slowly; the rise follows the LFO; both kept |
| 34 | CC 73 from a host, with the module | pass: the rise follows it, MACHINES + DECAY shows the value; 0 is OFF |
| 35 | after a power cycle (no module): CC 73 fully up | pass: nothing changes; MACHINES + DECAY turns DECAY |
| 36 | AT03: the DEST list on TONE without the module, then with it | pass: no "----" and no ATK; with the module ATK |

Not run: a power cycle with a kept module; a sound with the word loaded on stock 1.13 (stock reads slots 0-22 only);
two hook modules; recovery with the stock `.syx` over MIDI IN.

## The machine table (base 375717e1)

The release base with the machine table `mw_machines` (`375717e1…`: 76 bytes `.boot`, 45008 `.run`, 124992 `.bss`,
120 sites), on the submitter's Model:Cycles, 24 November 2026, without a flash of it: the unit ran a development base
flashed as an OS update (dev base `0740bb23`, the image `520f99e7…` relabelled `MT0D`: `3babe481…`, the same main OS),
sent by the site's own OS-upgrade sender; it booted normally. `mc_link.py ramboot` then uploaded `f36dccc3…` (stock
1.13 and `375717e1`, labelled `MT01`, main OS CRC `0x569b5655`) in 4.0 s; the unit reset by itself, and `ident`
reported `booted from RAM`, CRC `0x569b5655`, set CRC `0x42b4af2`, 45072 bytes.

- **Without a machine module:** on track 1's MACHINES page, LEVEL/DATA turned right ends at CHORD and left at KICK,
  with six marks under the card, as stock. A pattern with trigs on several tracks played as before.
- **A machine on trial:** `elekloader/examples/sine.c` (816 bytes, slot 6), `try … --seconds 10 --keep`: SINE comes
  after CHORD on the MACHINES page, with TONE's picture and seven marks. In an empty pattern, track 1 on SINE with PITCH
  64 and DECAY 60, one trig on step 1 (C5): a short pure tone on C5 on each first step, gone after about a third of a
  second. COLOR turned one step: the popup reads "Level" and 101.
- **Taken out and put back:** `remove sine --seconds 5 --keep`, then PLAY: no sound; the MACHINES page reads "----"
  with no picture. `try … --keep` again, then PLAY without choosing the machine again: the tone on C5 is back, and the
  page reads SINE.
- **Not run on this build:** the base flashed rather than RAM-booted, and a power cycle with it; p-locks, LFOs and MIDI
  CC on the slot's knobs; SHAPE, SWEEP and CONTOUR's popups; two machine modules; a module's own pictures; the preset
  dialogs' icons; a project saved with the machine and loaded again; recovery with the stock `.syx`.

## Tables in a build (base 50a44d75, 1 December 2026)

The base reads its four tables from the records linked into the build (each table now a collection of the base) and
from the loader's row, and the sound word carries the knob's pictures (ABI 2). Images built with the kit-pinned
Elekloader patcher from the owner's stock OS 1.13: `de717f3e…` (`--version AT09`, the base alone) and `19becb79…`
(`--version AT08`, the base with the Attack module linked in, its `.elemod` from `scripts/build-elemod-packages.mjs`).
Host tests: `sdk/tests/test_machine_base.py`, 43 pass (test_voice.c adds linked hooks and a linked sound word that wins
over the loader's).

On the submitter's Model:Cycles, as reported:

| Test | Result |
| --- | --- |
| AT09 flashed: MACHINES held + DECAY | pass: turns DECAY, as stock |
| AT09, transport stopped, Attack (`fc785e1f…`) loaded over USB and kept: MACHINES held + DECAY | pass: the Amp Attack popup with its picture |
| AT08 flashed, nothing loaded over USB: MACHINES held + DECAY | pass: the Amp Attack popup with its picture |
| AT08: attack at about 90 on a track with a long sound, project saved, power off and on | pass: the sound still swells in; MACHINES held + DECAY still shows Amp Attack |

Not tested: a module linked in and the same module loaded over USB at once (both would run).

## A full p-lock file (base 6ecdd4b9, 1 December 2026)

A pattern whose file had no record left for the row of index 33 kept the added machine in its row of k 9, which stock
1.13 reads (review on #2497). Now that row reads CHORD on every step that locks an added machine, whether or not row 33
finds room; without room the added machine is lost from the file. `test_fallback.c` fills the file and checks that the
row of k 9 reads CHORD and that no row 33 was made; the old code fails it. Host tests: 43 pass.

On the submitter's Model:Cycles, as reported: image `b9a04ff3…` (`--version AT13`, the base with the Attack module
linked in) boots, MACHINES held + DECAY shows the Amp Attack popup, and an attack saved in a project plays again after
another project and this one are loaded. The full file itself is not run on a unit: it needs locks on all 80 rows of a
pattern.


## The sample pool (base 6417185c, 7 December 2026)

Sample machines (`MW_MACHINE_SAMPLES`, `mc/sample.h`): the base loads the samples their sounds name into its pool at
`0x43000000–0x46000000`. A sound names its sample by a number in k 27, and its saved record keeps the file's id at
+96, where stock writes an end mark it never reads; P1 to P4 stay every machine's own. `test_sample.c` covers loading
mono and stereo files, take and keep, retiring, a moved or missing file, a busy drive, a full pool, the record and the
numbers; `sdk/tests/test_model_cycles_sample_pool.py` refuses any other address in the pool. Host tests pass.

On the submitter's Model:Cycles, as reported (all steps "passt"):
- Image `717a38dd…` (`--version SP03`, the base alone): it boots, and an existing project saved, power-cycled and
  loaded again looks and sounds as before.
- Image `27da2f66…` (`--version SM03`, the base with a test machine that is not in this repository: a sample machine on
  slot 13 whose P1 picks a file of the +Drive's index): a sample plays from its start on each trig, PITCH +12 plays it
  an octave up and half as long, the project plays the same sample after a save, a power cycle and a load without
  choosing it again, a track changed to TONE and back keeps it, and P1 at 0 leaves it silent. Track 1 copied with
  TRACK + REC and pasted onto track 2 (which had a trig) plays the same sample there, and the pattern copied into an
  empty one plays it on both tracks.
- Not run on a unit: a stereo file, a full pool, a file moved on the +Drive, more than one sample machine.

## The sample pool in passes (base ec235d95, 8 December 2026)

The base no longer looks at every sound in every UI tick. It looks at all of them in the tick after a choice
(`mw_sample_choose`), a loaded record (`mw_sample_loaded`) or a change of the machine table. Otherwise it looks at one
part per tick: a kit, the working kit or the live sounds, 98 ticks (about 3.3 s) for a pass, which catches a copy, a
paste or an undo that does not pass the base. A slot goes back after a whole pass, or two passes in parts, that found no
sound naming it. A RETIRING slot still gives its memory back as soon as no voice played from it for two blocks, now
checked every tick. It reads 64 KB per tick instead of 128 KB. `test_sample.c` adds the passes: no more than 70 sounds
looked at per tick without an event and all after one, a copy the base never saw keeps its sample, a cleared copy
keeps it for one pass and loses it within three, a choice of no sample frees it the next tick, and a change of the
machine table looks at everything. Host tests pass.

Measured on the submitter's Model:Cycles, as reported, with DMA timer 0 stamps around the tick's parts. The images
were development bases with those stamps and a test machine that is not in this repository: `TM01` is the pool of
6417185c, `TM02` (`31a7864a…`) this change. Elapsed time, so the audio interrupt's blocks (about 0.5 ms) fall into it;
medians unless stated. Pattern stopped, one 48 MB sample loading:

| | before (TM01) | after (TM02) |
| --- | --- | --- |
| looking at sounds, per tick | 3420 µs | 14 µs (a whole look 3454 µs, once, in the tick of the choice) |
| the pool's tick without loading | 3463 µs | 69 µs |
| the pool's tick while loading, median / max | 25.3 / 26.5 ms | 11.3 / 12.0 ms |
| the 48 MB file | 12.6 s | 25.4 s |
| gap between UI ticks while loading, max | 1.07 s | 33.4 ms |
| audio interrupt's share of the CPU, session mean / busiest block (idle: 66.4 / 72.1–73.1 %) | 71.1 / 75.9 % | 68.9 / 77.0 % |

With the pattern playing: looking at sounds 14 µs per tick (before 3.43–3.94 ms), the tick while loading 11.4 ms
(before 25.3), the longest gap between UI ticks 34.0 ms (before 1.05 s), the audio interrupt 69.2 / 78.4 % (idle
67.3 / 73.6–74.4 %, before 71.8 / 77.0). The two stalls of about 1 s before came from the test machine's file lookup,
not from the pool. The submitter found TM02 much smoother than TM01 (turning the file knob, the screen, the timing
while a sample loads) and noticed nothing wrong.

- Not run on a unit: the package `ec235d95…` itself (only the development image with the same pool code), a stereo
  file, a full pool, a file moved on the +Drive, more than one sample machine, the stock Model:Samples for comparison.

## A full number table (base 5ebaf238, 8 December 2026)

The owner's review of the sample pool found that a full number table lost a choice without a word: after 1,023
different ids `mw_sample_loaded` gave a sound no number, and the next save wrote stock's end mark at +96. The table
still never gives a number back, but a new id that finds it full now raises a message: the pool's tick shows "Too many
samples!" for 90 ticks (about 3 s) through an `ev_draw` handler (order 251, over the modules' screens) and asks for a
redraw until it is gone. A load still leaves the sound without a sample; `mw_sample_choose` leaves the sound as it was.
`test_sample.c` adds it: nothing drawn while numbers are left, the message after the table fills, one redraw more that
clears it, a choice of a new id that leaves the sound's number alone and shows the message again. Removing the message
or the early return in `mw_sample_choose` makes the test fail. Host tests pass.

On the submitter's Model:Cycles, as reported (all steps as expected), image `efb1d228…` (`--version SM5V`): the
browser's base from #2808 with this code and the table cut to three numbers (`MW_SAMPLE_NUMBERS 3`), with the test
machine. Not the bytes of `5ebaf238` or `b8a0e534`.
- With an empty project active at power-on, three different sample files opened on three tracks of the test machine
  play, and a fourth file opened on a fourth track shows "Too many samples!" in a box in the middle of the screen for
  about 3 s. That track stays silent.
- With the table full, holding MACHINES and turning COLOR (the test machine's FILE) on a track with a sample shows the
  message, and the track keeps playing its sample.
- A project loaded at power-on takes numbers for its samples: with the last test project active at power-on, the
  message came at the third file opened.
- Not run on a unit: the package `5ebaf238…`, a table of 1,023 numbers filling up, a record loaded with the table full.

## The record's id on a load (base b97f3fa4, 8 December 2026)

Testing the full table, the submitter saw "Too many samples!" when loading stock sound presets. Stock reads a preset's
record into a 112-byte buffer (0x400a2a28) and converts an older version (0x4005d600); the converter from version 1
(0x4005cbec) builds the new record in fresh memory and writes +4 .. +95, never +96. A preset shorter than a record
leaves the rest of its read buffer there. `mw_sample_loaded` took that word as an id whenever bit 0 was set: on a full
table it showed the message; otherwise it gave a number to no file, and the sound saved that word where stock writes
its mark. The browser loads a preset to preview it, so browsing presets used up numbers. Now the word is an id only on
an added machine's record (only the base writes those, every byte), or when the id has a number already or is in the
+Drive's index: read under the file system's lock, or as it is inside the file system's work (a project load), where
the lock is the loading task's and an inner unlock would free it. `test_sample.c` adds it: an unknown id on a stock
machine's record takes no number, one in the index does, an added machine's record takes its id without the drive, a
known id stays without the drive, no drive gives no number, and inside the file system's work no lock is taken.
Dropping the check, or its machine, known-id or mounted part, or taking the lock inside the file system's work, makes
the test fail. Host tests pass.

On the submitter's Model:Cycles, as reported (all steps as expected):
- Image `64c5246e…` (`--version SM06`, #2808's base `2560ecee` with this code and the test machine): a track on the
  test machine with a sample opened, switched to TONE, the project saved and the unit power cycled, then switched back,
  plays the same sample. The id came back from a stock machine's record through the +Drive's index while the project
  loaded.
- Image `0d38fd05…` (`--version SM6V`, the same code with the table cut to three numbers, from an empty project at
  power-on): two samples opened on two tracks, then about five stock sound presets opened on another track and more
  browsed; a third sample still opens without the message, and a stock preset opened with the table full shows none.
- Not run on a unit: the package `b97f3fa4…` itself.

## The PRESET browser for sample machines (base b8a0e534, 8 December 2026)

The base takes the browser's two reads of a file (0x400a6602 to open it, 0x400a6426 to preview it under the cursor,
`elekloader/base/sample.s`). On a track whose machine sets `MW_MACHINE_SAMPLES`, a sample file gives the track's own
sound naming that file in k 27; anything else goes on to stock's reader unchanged. The marked sound is scanned with the
others, in the part with the tracks' live sounds. A file opened or previewed, and the marked sound changing (the
cursor moving on, the browser closing), make the next tick look at every sound, so the preview loads at once and the old
one goes two audio blocks after its last note instead of a pass or two later. `test_sample.c` covers the browser's cases
(machine, preset size, no id, not a sample file, no track, no drive, the drive busy) and the marked sound, including the
look at every sound after the mark and the old sample going within four ticks. Host tests pass.

A preview takes no number. The marked sound holds `PREVIEW` (1024, past the 1,023 numbers), which stands for the file
the cursor last rested on, so browsing through files never fills the table; only opening a file takes its number. The
tick compares the marked sound's id, not its number, with the last tick's. With every number given, a file opened
gives the track's own sound back unchanged and the screen shows "Too many samples!". `test_sample.c` adds it: the
preview's number is `PREVIEW` and follows the cursor, a pad's note plays it, the next file's sample loads and the old
one goes, opening the file takes a real number, and with the table full an opened file leaves the track's sound as it
was while a preview still works. Making the preview take a number, or writing the number on a full table, makes the
test fail. A preview note already reported, which starts only after the cursor moved on, would play the next file.

First built as `f370f92e` (7 December) on the pool's earlier tick, which looked at every sound every tick; rebuilt as
`062b278a` on the pool in passes, as `b8a0e534` with the preview's own number and the full-table message, and as
`2560ecee` on the pool's check of a loaded record's id (section above). The first unit results below ran on `f370f92e`,
the next on `b8a0e534`; `2560ecee` ran as SM06 and SM6V (section above); `062b278a` has not run on a unit.

On the submitter's Model:Cycles, as reported (all steps as expected), image `f5b8e588…` (`--version SM04`, the base
with the same test machine as SM03). SM04 was built as package `7cea9304…`, before a change to `sample.c` that does
not change its code: the two packages differ only in that file's source hash, so the unit ran the same bytes as
`f370f92e`.
- A fresh track on the test machine is silent. In the PRESET browser on that track, with the cursor on a sample file,
  its pad plays that sample, and on another sample file the other one. Opening a file closes the browser, and the
  track's trig plays that sample.
- On the test machine's track a sound preset opens as on stock: the track takes the preset's sound and machine.
- On a KICK track a sample file opened in the browser leaves the track's sound as it was, with the warning "Error
  loading preset". The base hands that file to stock's reader unchanged; the same OS 1.13 without the base was not
  run for comparison.
- Not run on a unit: holding a pad while the sequencer runs, a stereo file, the cursor on a file that is missing.

On the submitter's Model:Cycles, as reported (all steps as expected), image `a3f059ea…` (`--version SM05`, `b8a0e534`
with the same test machine):
- In the PRESET browser on the test machine's track, the pad plays the file under the cursor, and after the cursor
  moves on, the next one. Opening that file closes the browser, and the track's trig plays it.
- With the browser open again, another file played with the pad and the browser left with NO, the trig still plays the
  file opened before: the opened file holds a real number, not `PREVIEW`.
- With the test build `SM5V` (three numbers, section above): with the table full, the pad still plays the file under the
  cursor, and a file opened leaves the track's sound as it was, with the message.
- Reported in passing: the active track changed while the browser was open, a file opened went into the track the
  browser was opened on. Stock's browser does the same with a preset.

## Stock's mark where stock leaves +96 unset (base 2e62c60f, 10 December 2026)

The review asked whether a stock preset read after one that names a sample could still carry that sample's id at +96,
which `known` (and `on_drive`, since the id is a real file) would accept on a stock machine's track. It could. Stock's
reader (0x400a2a28, called from 0x400a3052 only) reads the record after the file's 48-byte header into a buffer on its
stack that it never clears, then copies all 112 bytes, so a file shorter than 48 + 100 bytes leaves +96 with what that
stack held, often the last preset read. The converter from version 1 (0x4005cbec; from 0x4005d600 and from the two
loops that convert a kit, 100 bytes a record) writes +4 .. +95 of memory it did not clear. Only the base writes an id,
and only into a whole record of version 2, which neither path touches. So the base now hooks both functions at their
start (8 bytes each, their two first instructions replayed): when the converter did its work it puts stock's end mark
0xbacef00c at the new record's +96 (`mw_sample_converted`), and when the reader did its work on a file shorter than a
whole record it puts the mark there too (`mw_sample_read`). The check from b97f3fa4 stays as a second guard.
`test_sample.c` adds it: every file size from 48 to 160 bytes after a buffer that held a known id (the mark below 148,
the file's word from 148), a stock machine's track loading the short record takes no number, and a converted record gets
the mark; taking out either write makes the test fail. Host tests pass.

On the submitter's Model:Cycles, as reported (all steps as expected), image `edd01c84…` (`--version SM07`, #2808's base
`ea108c48` with this code and the test machine):
- A sample opened on a test-machine track and its sound saved as a preset; on a KICK track the browser's cursor rested
  on that preset, then on several factory presets, and one of them opened: it plays as on stock, with no message. The
  track switched to the test machine stays silent.
- The saved preset opened on another test-machine track plays its sample.
- Not run on a unit: the package `2e62c60f…` itself. Whether any preset opened was of version 0 or 1, or shorter than
  a record, was not checked, so neither hook is shown to have run there; the host test covers both.

## The preview's number and copies (base ea108c48, 10 December 2026)

The review asked whether stock can copy the marked sound, the one holding `PREVIEW`, into a track or a kit without the
open read. In OS 1.13 the browser's preview copies its result into a buffer of two 100-byte sounds at 0x40a78c90, whose
address only 0x40058504 hands out; both of its callers (the browser's preview and one other) copy into it and mark it
(0x40081bd6). The marked pointer (0x40fb5a04) is read in one place only, when a pad plays (0x40081860), and goes only
into the event for the voice (0x4005894a); the second event built there (0x40080bf6) does not carry it. No other code
names the buffer or the pointer by address. So, as far as the code shows, a pad recorded while the browser is open
records a trig, not the marked sound. Accesses through a base register were not searched.

Rebuilt as `ea108c48` on the pool's end mark (section above); `sample.c`'s browser part is unchanged.

On the submitter's Model:Cycles, as reported (all steps as expected), image `edd01c84…` (`--version SM07`, `ea108c48`
with the test machine), on an empty pattern with a track on the test machine playing sample X:
- With the browser open on that track and its cursor on sample A, the pads play A; with live recording on and the
  sequencer playing, pads of that track recorded play A.
- The cursor moved to sample B and the browser left with NO: the track plays X, and the recorded trigs play X, never A
  or B.
- With the browser open on a test-machine track and its cursor on another sample, the track's sound copied (TRACK +
  REC), the browser left with NO and the copy pasted onto a KICK track: the pasted track plays the copied track's own
  sample, never the previewed one.
- The copy pasted into a second test-machine track while its browser rested on another sample: pad and trigs play what
  was pasted, and after NO the track never plays the previewed sample.

## Back to the official OS over USB (base ea108c48, 10 December 2026)

The review asked for the way back to the official OS without a MIDI interface. On the submitter's Model:Cycles, as
reported (all steps as expected), from image `edd01c84…` (`--version SM07`, #2808's base `ea108c48`, which contains
`2e62c60f`, with the test machine):
- A new project: a trig on track 1 (a stock machine) on step 1, track 2 on the test machine with a sample opened and a
  trig on step 5, saved.
- The official OS 1.13 file sent with Transfer over USB, as a normal OS update: the unit starts on stock, version 1.13.
- That project loaded on stock without a message: track 1 plays its trig, track 2 plays CHORD on step 5, as the base
  saves an added machine where stock reads one; MACHINES on track 2 shows CHORD and nothing freezes.
- Not run: the stock file over MIDI IN (no MIDI interface here).
