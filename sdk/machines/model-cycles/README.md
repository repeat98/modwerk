# Model:Cycles SDK

The Model:Cycles is in preview for stock OS 1.13 (3 December 2026). Its Modwerk base `6ecdd4b9` is released: the site builds it with the chosen modules from the musician's own OS file, to download or send over USB. Its first module, Attack, is live. Its Status page (`#model-cycles/unit`, beta) reads the base, the live modules and the load over the link, and shares the unit's log with a member's diagnostics ([record](../../../docs/verification/2026-12-03-model-cycles-status-diagnostics.md)).

## Modwerk stack

The Model:Cycles follows the Octatrack's stack ([recipe](../../../docs/MACHINE_RECIPE.md)). Its [Modwerk base](elekloader/README.md) is Modwerk's own source: the hook bus (`core/core.s`), shared with the Digitakt II and Rytm MKII bases, and the core (`core-mc/`: the OS's routines by name and `ev_boot`), which replaced drumkilla's core-mc 0.3 from Elekloader v0.11.0 on 28 November 2026 with the same symbols, values, sites and tables; it is not yet tested on a unit. Modwerk adds one hook, `ev_key_leds`, as the Digitakt II has it. The base owns the six sites below; a module subscribes to them and never patches them. What several modules will share (pages behind a stock key, menu rows, per-kit state) goes into the base before the first module that needs it ([choose how a module hooks in](../../../docs/module-guides/README.md#choose-how-a-module-hooks-in)). A site only one module needs stays that module's own declared site (`platform.claims`).

The Model:Cycles gets the whole stack before its base is released (owner, 23 November 2026). The USB link is started, after the Rytm's: every base answers its identity over USB MIDI SysEx, measures the audio's share of the CPU (`load`), keeps a diagnostics log in the Octatrack's layout that `log` reads, and carries the Octatrack's runtime loader, so `mc_link.py try` loads a module to RAM on trial, keeps it or undoes it without a reflash ([LINK.md](LINK.md)). Development bases add memory reads, panel keys and encoder turns, and a RAM boot of an uploaded image. The MCP's `device_status` reads the link's identity and names the build the unit runs, `device_load` reads the audio load, `device_log` the diagnostics log through `log`, and `device_review`, `device_trial`, `device_keep` and `device_undo` load a module through the runtime loader (`--elektron-midi`, [FRONTEND_MCP.md](../../../docs/FRONTEND_MCP.md#a-modelcycles-over-its-link)). Flashing from the site is started: the machine page builds the pinned base from the owner's own OS file in the browser (a local build preview, `CORE_BUILD_PREVIEWS`), byte for byte the image `machine:base` and Elekloader's patcher build; beta testers can download it (`DIGI_BETA_DOWNLOADS`, owner, 26 November 2026), everyone else once the base is reviewed. The page can also send a build over USB as a stock OS update (`usb-upgrade.ts`, the unit asks UPGRADE OS NOW?); that button follows the downloads. The sender ran on a unit (24 November 2026). The Status page is started: Your Model:Cycles (`#model-cycles/unit`, beta, [ModelCyclesUnit.tsx](../../../src/components/ModelCyclesUnit.tsx)) reads the base, the live modules and the audio load over the link every two seconds. The first module, Control All Config, waits for the base.

## Core hooks

The registry is [events.json](events.json), in the Octatrack's format; the [core contract](../../model-cycles/core-profile/interface.json) lists the same hooks and the exports, and `modules:check` refuses a module that uses anything else.

| Hook | Handler | When |
| --- | --- | --- |
| `ev_tick` | `void f(void *ctrl)` | UI compose check, about 30 Hz. Set `ctrl + 0x20` to 1 to request a redraw. Not a clock. |
| `ev_draw` | `void f(void *bmp, void *ctrl)` | After the OS composes its 128x64 frame; y = 0 is the bottom row. |
| `ev_key` | `int f(void *brain, void *ev)` | Each key event, before stock. Nonzero takes it. `ev+12` key id, `ev+16` flags. |
| `ev_enc` | `int f(void *brain, void *ev)` | Each knob turn, before stock. Nonzero takes it. `ev+12` knob, `ev+16` delta. |
| `ev_boot` | `void f(void)` | Once at boot, before the OS starts: supervisor mode, interrupts and data cache off, no firmware call, only the mods' own RAM. |
| `ev_key_leds` | `void f(void *mgr)` | Each key-LED frame, after the LEDs are cleared and before the stock views set theirs. `fw_led_set(mgr, led, state)`: 2 on, 1 off; TRIG n is LED n; the first setter wins. Modwerk's, in `include/mc/core.h`. |

Handlers are C functions: arguments on the stack, d0-d1/a0-a1 free, everything else kept. Lower `order` runs first; a hook takes every subscriber (the 4 in `mod.json`'s collections is an entry's size in bytes, not a count). DMA timer 0 stays as the stock OS has it (`NO_DTIM0`), so a mod cannot use it as a time base.

The core also exports 25 firmware locations (`fw_project`, `fw_key_held`, `fw_fill`, `fw_text`, the kits, the +Drive's file system), declared in [`include/model-cycles/core.h`](include/model-cycles/core.h) for C and `core.inc` for assembly. A module that uses them names no address of its own. A module whose LEDs change asks for a key-LED frame by setting `ctrl + 0x21` to 1 in its `ev_tick` handler. There is no SETTINGS or project-storage hook yet.

## Machines

A machine module adds a machine to the MACHINES list: it contributes one `struct mw_machine` ([`include/mc/machine.h`](include/mc/machine.h)) to the base's table `mw_machines` ([events.json](events.json), index 6), and claims its slot as `machine:<slot>`. The base has eight slots, 6 to 13, after the six stock machines; a sound stores its machine as that number, so a machine keeps its slot for good. The record names the machine, borrows a stock picture (or brings its own three sprites), names its four knobs (COLOR, SHAPE, SWEEP, CONTOUR) with their defaults, gives Amp Decay's default, and points at its `update` and `render`, which the voice loop calls each block for every track on the slot, as it calls the stock machines'.

```sh
python3 -B sdk/machines/model-cycles/tools/build_sites.py MACHINE.c --contribute mw_machines=RECORD:50 -o MACHINE.mwrm
python3 sdk/machines/model-cycles/tools/mc_link.py try MACHINE.mwrm --seconds 60
```

[`elekloader/examples/sine.c`](elekloader/examples/sine.c) is the smallest one. While a module fills its slot, the wheel on the MACHINES page reaches it, its knobs show its names and take its defaults when a track changes to it. Its knobs are SNARE's descriptors with the record's names, so p-locks, LFOs and MIDI CC 16-19 address them as SNARE's; that is not yet tried on a unit with this base. A slot no module fills reads "----", draws no picture and stays silent; a track saved on it keeps its machine and plays again once the module is back. The wheel skips empty slots; without a machine module every stock flow is as it was.

**Switches.** A machine can take PUNCH, GATE or both as switches of its own: its package also contributes a `struct mw_machine_switch` to `mw_machine_switches` (index 7) naming its record. On a track that plays it, hold MACHINES and press PUNCH or GATE: the base flips the machine's switch instead of the stock parameter, and PUNCH's and GATE's LEDs show the switches while MACHINES is held; the MACHINES list then opens when MACHINES is let go, if no switch was flipped. Every other track, TRACK + PUNCH or GATE (Control All) and a held trig's p-locks stay stock's. The machine reads its switches with `mw_machine_switches(voice)` each block.

**What the base adds to a sound** ([`include/mc/sound.h`](include/mc/sound.h)): stock uses k 0 to 22 and the base owns k 23 to 32, all 0 for "as stock". k 32 holds the Track FX (bits 0-7), the switches (bits 8 PUNCH and 9 GATE) and the Track FX values' LFO and velocity destinations (bits 10-15), saved in record slot 18 and loaded back; every bit is taken, and `_Static_assert`s keep the fields apart. P1 to P4 live in k 23 to 26, saved in record slots 24 to 27; k 28 to 30 are the Track FX's values (slots 28 to 30); k 31 is the sound word a module owns (slot 31); an LFO's or velocity's destination on P1 to P4 or k 31 goes to the low byte of slot 4. k 27 has no slot.

**Params.** A machine can name up to four parameters of its own in the record's `params` (name, label, default, range, display: a number, bipolar around the middle, OFF/ON, or hidden for a word of the machine's own). On a track that plays it, hold MACHINES and turn COLOR, SHAPE, SWEEP or CONTOUR for P1 to P4; FUNC, Control All, p-locks and the LFO work on them as on any parameter, and MIDI CC 20 to 23 set them. The popup shows the name, label and range of the selected track's machine; a param without a name reads "---" and changes nothing, as on a stock machine. When a track changes to the machine, its params take their defaults. The machine reads each with `mw_machine_param(record, params, i)` in `update`. Incoming NRPN does nothing on stock 1.13, so the params have none. P1 to P4 are LFO and velocity destinations only on a machine that has them: the base sets the descriptors' flags for the selected track's machine, and the OS builds the DEST list from them when the page opens.

**Two ways into a table.** The base reads each of its tables (`mw_machines`, `mw_machine_switches`, `mw_voice_hooks`, `mw_sound_word`) from two places, in this order ([`elekloader/base/tables.h`](elekloader/base/tables.h)): the records linked into the build, through the collection the base declares (a module's `build.json` `contribute`, a 4-byte entry with an `abs32` relocation to its record), and the records a runtime package added over USB, through the loader's row. A module built into the image stays through a power cycle; one loaded over USB lives until the next one. A linked record comes first, so it wins where the first record counts (a slot, the sound word).

**Voice hooks and the sound word** ([`include/mc/voice.h`](include/mc/voice.h)), for modules that change how every track plays, whatever its machine. `mw_voice_hooks` (index 8): every block, for each track, the base calls a record's `before` ahead of the machine's update (it may hold back the block's trig, +0x34) and its `updated` after it (it may write the voice, such as the amp envelope's step at +0x248), with the smoothed parameters. No stock site: the voice loop's update table, which the base owns, points at the base's dispatcher only while a record is in the row. `mw_sound_word` (index 9, room 1): one module owns k 31 of every sound and names it; while it does, MACHINES held + DECAY turns it on every track (FUNC, Control All, p-locks, LFO, velocity) and MIDI CC 73 sets it, read with `mw_sound_word_of(params)`. The popup shows the record's name on two lines, as stock's "Amp Decay", and, if the record brings them, one of its pictures (50 x 22, `struct mw_bitmap`) chosen by the value, as Amp Decay's; otherwise the number. Without a record MACHINES + DECAY turns DECAY, CC 73 writes nothing (its descriptor's range is 0 to 0) and the DEST list does not show it; the base saves the word in slot 31 either way, so a project saved without the module keeps it.

**The stock OS.** Stock 1.13 knows machines 0 to 5 only: an added machine where it reads one makes it read a record from before its table, and a pattern with one track on SINE froze it when MACHINES opened. So the base saves an added machine as CHORD where stock reads it, in the sound (slot 9; the real one marked in slot 0) and in a p-lock of the machine (the real one in a row of index 33, which stock's load drops), and puts it back on a load. A pattern whose file has no room left for that row saves the lock as CHORD on the base too: the added machine is lost there, never a frozen stock OS. Under stock such a track plays CHORD; what stock saves, and the working state it writes back on its own, stays CHORD.

## Memory

- Shared DDR: `0x47E00000–0x47E40000` (262,144 bytes for core and linked mods).
- Modwerk base footprint: 53,701 bytes `.run` plus 125,356 bytes `.bss`, and 94 bytes `.boot` ([base-binding.json](base-binding.json)): the link, the loader's 64 KiB module pool and 32 KiB staging, and the machine table's moved descriptors and rows. The linker remains authoritative for combined sizes and overlap.
- No `.fast` copy table and no large-buffer area (`bulk`) yet: the pinned kit's Model:Cycles profile does not carry `bulk`.

## Build and recovery

Use the exact owner-supplied `model-cycles_OS1.13.syx`. Build the base with the reviewed toolchain (m68k-elf GCC 16.2.0, binutils 2.47) and the kit-pinned Elekloader checkout from `npm run upstream:tools`:

```sh
npm run machine:base -- model-cycles --stock /private/model-cycles_OS1.13.syx --out /private/mc-base
```

A normal OS update uses Elektron Transfer. For recovery, hold FUNC while powering on for the STARTUP MENU, press TRIG 4 (OS UPGRADE), then send the owner's stock `.syx` to MIDI IN, the 3.5 mm TRS jack (a DIN interface through a TRS-to-DIN adapter); this recovery mode does not use USB.

## Status

- The base builds from Modwerk's own source and keeps everything of the core-mc 0.3 release it replaced; Modwerk adds `ev_key_leds`.
- With a test module on `ev_key_leds`, it runs on a unit and in [Digiemu, a fork of Em D’s Digikit](../../imports/DIGIKIT.md), as expected ([record](../../../docs/verification/2026-11-23-model-cycles-base.md)). Recovery with the stock `.syx` after it is not tested.
- The site builds the base alone from OS 1.13 as a local preview, pinned by identity in `sdk/imports/elekloader-modwerk-base-model-cycles-2026-11-24.json`; downloads are open to beta testers only.
- The machine table runs on a unit: a test machine on trial plays in its slot, and leaves it silent and "----" when it is taken out ([record](../../../docs/verification/2026-11-23-model-cycles-base.md#the-machine-table-base-375717e1)).
- No module. The first planned are MAXSAW, a machine on `mw_machines`, and Control All Config.
