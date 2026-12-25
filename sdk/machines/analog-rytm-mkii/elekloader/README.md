# Analog Rytm MKII base

This base started with irpina and Iced-Cream’s Elekloader core-ar2 0.7.
[Original files, contributors and Modwerk changes](../../../imports/ELEKLOADER.md#cores)

Modwerk's own base for the Analog Rytm MKII on OS 1.74 ([recipe](../../../../docs/MACHINE_RECIPE.md)). Its core is
Modwerk's own (GPL-2.0-or-later, 28 November 2026): `core-ar2/` (`mod.json`, `store.c` and `store.s` for mod
storage, `route.s` for the velocity routes' field bytes, `pages.s` for pages and page-key lists, `machines.c`, `load.s`
and `finish.s`) and the headers in [`../include/analog-rytm-mk2/`](../include/analog-rytm-mk2/). It keeps the folder
name and the interface of elekloader's core-ar2 0.7, which the build checks it against (`reference.keeps`): id `core`
0.7, every site, export, import and table, and the saved-data format, so modules and saved projects move between the
two. The core's stock addresses are `mod.json`'s defsyms (assembly) and `base.json`'s `common.cflags` (C), so the MKI
builds the same sources with its own. `core-ar2/test_store.c` pins the saved-data format on the host
(`sdk/tests/test_machine_base.py`). `core/` (`core.s`, `settings.s`, `render.s`) is Modwerk's own hook bus
(GPL-2.0-or-later), the same `core.s` and `settings.s` as the Digitakt II's. The bus does not save EMAC around
`ev_render_in` and `ev_render_out` handlers: a handler that uses it saves its own.

Modwerk's base sources sit beside them in `base/`, and `base.json`'s `common` and `add` merge them into the core's
recipe when the build stages it. `common` goes into every variant: the machine list's
sections (`sections.c`; [machine list sections](../README.md#machine-list-sections)), the amp envelope's record
(`amp.s`; [amp envelope record](../README.md#amp-envelope-record)), the delay and reverb sends' hook (`fxsends.s`; [FX sends](../README.md#fx-sends)), the FX track's edit save (`fxguard.s`) and lock words (`locks.c`, `locks.s`), the
[lean engine](#lean-engine) (`perf-*`), [pad pressure](#pad-pressure) (`pad-pressure.s`) and the [edit screens' redraw](#edit-screens-redraw) (`edit-redraw.s`). `add` holds the send bus (`sendbus.c`, `sendbus.s`, `fx-tables.h`;
[send effects](../README.md#send-effects)). A site names the stock bytes it replaces by length and SHA-256 only; the
build fills them from your OS. `common` holds the USB link's part every base carries (`link.c`, `link.s`, `load.c`, `diag.c`: identity, set
identity, load and the diagnostics log) and the runtime loader (`runtime.c`, `modules.c`, `sdk/runtime`; [LINK.md](../LINK.md)). `dev` goes only into development bases (`npm run
machine:base -- analog-rytm-mkii --dev`, never recorded or released): the rest of the link (`link.c` with `MODWERK_DEV`,
`link-dev.s`: keys, pads, turns, screen, memory and the RAM boot).

The base comes in three variants (`base.json`'s `variants`): **send-bus**, the default, with `common` and everything `add`
names; **voices**, `common` and `add` without what the variant's `leave` names (the send bus's sources `clock.c`, `sendbus.c`, `sendbus.s`, its sites,
subscriptions, pages and storage, all `mw_send_*`, and the FX list `mw_fx`), so it keeps the digital voices alone;
and **plain**, the core's recipe with `common` alone. The site builds a set
with a send effect on send-bus, one with a digital voice machine and no send effect on voices, and any other set on
plain, so each pays only for what it uses (below). A `leave` entry is a shell pattern over a source or cflag itself, a
site's `addr` or `target`, a subscription's `fn`, a contribution's symbols, a storage field's `sym`, or a `defsym` or
collection name; one that matches nothing in `add` fails the build. Put a hook in `common` when a module that is no
send effect needs it, or that module would not link on plain; a voice machine uses none of the send bus's code
(`npm run modules:check` refuses `mw_send_*`, `mw_fx_clock` and its helpers there), or it would not link on voices. The lock words are in every variant (since 1 December 2026): a step's locks on the FX track's words 38-41, which hold the kit's mod storage, are saved and loaded by `locks.c` on plain and voices too, so a module that keeps a kit value in one of those words (a whole word of its own) gets parameter locks that survive a save. Scene and performance locks on those words are kept too: stock's kit lock lists name a lock's word by a stored slot through a map that knows only words 0-37 and gives 0 (the delay's TIME) for 38-41, both ways; `fxguard.s` gives the four routines that use it (`0x4000801a`, `0x400080dc` on each scene or performance edit and at a save, `0x40007fb4`, `0x4000807a` at a load or a SysEx kit) a map with slots 38-41 for words 38-41. Before, only send-bus kept them; a pattern saved with such locks on an older plain or voices base lost them at stock's next save of all its locks. The full OS file sent with Transfer stays the fallback.

## Lean engine

Every variant carries the lean engine (`common`; Nathaniel Pavel, from the Improved Performance module, which left the
library when the owner asked for its work in the base, 21 November 2026). Stock's audio interrupt computes nearly
everything in every 32-sample block, used or not. The lean engine tests, block by block, whether a piece of that work can
change anything, and jumps it when it cannot. Each source's header says what its part assumes and why the result is the
same. Its assembler constants and switches (`defsym`s and `.ifndef` defaults) and its C defines are named `LE_*`,
and its global symbols `le_*`, so nothing it names meets another part of the base or a module.

| Part | Left out when | Source |
| --- | --- | --- |
| Sample voices | a voice plays nothing and its filters hold zero: no interpolation, decimation or transfer of silence | `perf-sample-voices.s` |
| Send mixer, delay, reverb | a voice's send gains are zero and still; the delay's or reverb's input, state and memory windows are zero | `perf-effects.s` |
| Slide pass, velocity and pressure lists, performance matrix | they would be the identity | `perf-modulation.s` |
| Parameter smoothing, compressor control words, USB audio input | a track's 42 parameters are at rest; the compressor's inputs are unchanged; nothing streams | `perf-engine.s` |

Where a part runs its own loop in place of stock's, it does stock's arithmetic in stock's order. The output is stock's
bit for bit with one exception: once the delay or the reverb has had no input for the whole length of its memory and
lies below -114 dBFS, it rests and outputs exact zero where stock keeps computing a residue of a few hundred in 2^31; the
first input ends the rest. Two parts reach the screen: `CPU` or `OVR` in the bottom status bar's lower right corner
while the core's `core_audio_load` is near or over its limit (`perf-cpu-mark.c`, stock's font, columns 96-127 cleared
under it; CPU blinks on and off, OVR blinks between lit text in a dark box and dark text, about twice a second), and every other frame step left out while more than 8 messages wait for the UI task (`perf-screen-rate.c`).

A module that writes one of stock's audio buffers in place relies on stock writing it again each block. The lean
engine keeps that for each voice's sample stream (`0x800067f8 + 128 x voice`, zeroed every block for an idle voice
since 1 December 2026: before, Sample Layer's delay tail looped there), but not for the delay's return while the
delay rests, nor for the USB input streams while nothing streams: those it zeroes once and then leaves. Read them;
shape them in place only with that part changed first.

There is no wake-up latency: each test runs at the start of its part in the same block, so the first block with input
runs stock's work. The worst-case block is stock's plus the tests; their cost alone has not been measured. Measured as the module on the author's MKII, one 12-track pattern beside
17 modules: 85.4 % of the block on stock, 72.1 % with it; longest block 99.4 % and 89.8 %
([repeat98/modwerk#1937](https://github.com/repeat98/modwerk/pull/1937)).

## Pad pressure

Every variant carries three pad pressure fixes (`common`; Nathaniel Pavel, from the Pad Pressure Fix module 0.2.0, which
leaves the library once a base with them ships, 22 November 2026). They are always on, with no setting. Behaviour is the
module's 0.2.0 exactly: the same four sites, bytes and code (`pad-pressure.s`, 44 B of `.run`).

| Held pad | Stock OS 1.74 | With the base |
| --- | --- | --- |
| Retrig roll, VEL.CUR OFF (RTRG held or ALWAYS ON) | pressure sets the roll's velocity only | it also reaches the sound's AFTERTOUCH and MIDI poly pressure |
| Retrig roll, VEL.CUR set, ALWAYS ON | the curve sets the velocity, pressure reaches aftertouch and MIDI | the same |
| Retrig roll, VEL.CUR set, RTRG held | the RETRIG menu takes the pressure and drops it | it reaches aftertouch and MIDI |
| CHROMATIC mode | poly pressure goes out 24 semitones above the played note, and follows UP and DOWN | on the played note, until its note off |

- `0x400c755a` (KeyboardView) and `0x400c6228` (ChromPadsView): the branch past the aftertouch and MIDI path after the
  roll velocity write is replaced by no-ops.
- `0x400e2924` (the RETRIG menu's pressure method, `0x400e27cc`): returns 0, so the pad view below also gets the event.
- `0x400c628e` (ChromPadsView): the poly pressure call goes through `mw_pad_pressure_out`, which sends the held note less
  24, the note off's note, and nothing once the pad is released or the note lies outside 0..127.

**VEL.CUR OFF goes past stock.** Stock chose velocity alone there; the base lets one squeeze move both the roll's velocity
and the aftertouch targets. Set VEL.CUR (1 is almost flat) for aftertouch alone. A setting to get stock's choice back may
come later; none is wanted now. With RTRG held, pressure also reaches what is under the RETRIG menu, as without RTRG: in
PERF mode the performance pads, whose pressure now moves the performance while RTRG is held (stock froze it), and a timed
popup under the menu closes on pad pressure, as it does without RTRG. A receiver that relied on stock's CHROMATIC poly
pressure 24 semitones up sees it move to the played note. Note on, note off, channels, pressure values, MIDI in and the
retrig timing are stock's.

No module patches these sites. Silent Pad+Trig gates the two MIDI pressure sends after them (`0x400c75f2`,
`0x400c626e`), so a pad it mutes sends no pressure, in rolls too; Live Rec Retrig Fix patches other RETRIG menu sites and
records the roll's velocity, which is written as on stock. The module's evidence (rytm-emu, and the author's unit with
PP01 and CA02) is kept in [its verification records](../../../../docs/verification/2026-11-06-rytm-pad-pressure-fix-0-2-0.md),
the fold-in's emulator run in [its own](../../../../docs/verification/2026-11-22-rytm-base-pad-pressure.md).

## Edit screens' redraw

Every variant redraws performance edit and scene edit after LEFT and RIGHT (`common`, `edit-redraw.s`; Nathaniel Pavel). Stock's
two key handlers (`0x400cf676`, `0x400d1378`) move the menu strip's cursor and return without asking for a redraw, so the new
cursor showed only when something else redrew the screen, up to a second later; the GLOBAL menu asks right after its move
(`0x40077b9c`). Two 8-byte jump sites at the end of that path (`0x400cf78e`, `0x400d1484`; key 68's path reaches them too) pop as
stock does, call `0x40078580` on the handler's own view (read from its frame), and take stock's exit. On the author's unit
(28 November 2026, ER02: this base with Improved Modulation, RAM-booted) the arrows answered at once; on stock 1.74 and on
the base without the sites they lagged. Scene Mutes jumps into the scene edit handler and goes through the sites unchanged.

## Parameters a module keeps

Every variant owns stock's parameter setter (`0x400a906c`) and reader (`0x400a8e66`), and the LFO destination list's
owner tests (`base/params.c`, `base/params.s`, 12 December 2026). A module whose hidden parameter ids keep their
values in its own storage adds a `struct mw_param_store` to `mw_param_stores` ([params.h](../include/modwerk/params.h)):
stock's reads and writes of those ids reach it first, and a knob whose ROM record has the list flag opens stock's
LFO destination list, filtered by the entry's `list`. The list knows its knob only by container index, which every
such hidden record shares (0), so the base remembers which id created the list: another id of the table never moves
or confirms it. LFO RND 1.2.1 patched these six sites itself; MOD ENV is the second list knob. In rytm-emu (dev base
plain `63e1e9b1`, MOD ENV ME06): MOD ENV's DST opened the list, a turn moved it, YES stored TUN and the envelope
moved word 10, NO put the value back, and stock LFO DST's list behaved as before. On a MKII with OS 1.74, dev bases, the tester's
report: ML03 (13 December 2026, plain `63e1e9b1`, `.syx` `60e9c692a72ff29cbedcf8e70c51cd99132445d1c29ce6c9ab853a22077666e8`)
played LFO RND 1.2.2 and MOD ENV together; PV01 (21 December, voices `9356ccd4`, `72a32453feab61bd38af910ea28453540639a5cfceff0fe350e95cdcdbf860cd`)
kept LFO RND's settings beside ANALOG BD through a kit save, power cycle and reload, and loaded a kit saved with
LFO RND 1.2.1 on the base without the table (PO21, voices `d90eb8a9`, `d749efc3402151d90311aec7504c016a602b795b6a18099b61470628cc4c0771`);
PS01 (21 December, send-bus `c65fa0b9`, `0c62b8963fe700ce25a4ab64102d7ef14a1e60abf1be799c4ce7efd00ea55bed`) played LFO RND beside CHORUS.
Those builds came before the runtime loader joined the release bases; the merged packages (plain `76c9071c`, voices
`92f8bae9`, send-bus `fbe48e6c`) give the same five LFO RND screens in rytm-emu. On the unit, PR04 (23 December, send-bus
`fbe48e6c`, `2c3d352f4e50b88f029d5ab6b15551378ffe92d2c2c066e70ec04d5509c5b400`) held LFO RND, CHORUS and
ANALOG BD; a kit saved before a power cycle sounded the same on it, by ear. Plain and voices have no unit result.

## Page reload of a digital voice

Voices and send-bus bring back a digital voice's type with RELOAD PAGE ([SRC]+NO on a SYNTH page; `add`, `voice.c`,
`voice.s`; sn1c, 25 December 2026). Stock's page reload (`0x400380ce` to `0x400b0686` to `0x400af32c`) copies the page's
words from the saved kit, which do not reach `mw_voice_type`, and applies the sound through `0x4011f5c4`, not the
routine `ev_sound_applied` follows. So BD ANALOG's knobs came back and its 808/909 did not, until the next kit or sound
load. An 8-byte call site where the copy applies a drum track's sound (`0x400af45c`) sets the type from the saved kit
when the machine is the saved one, and to 0 (the default) otherwise, as stock does for the page's knobs, then calls
`mw_voice_applied`, so the voice and every `ev_sound_applied` subscriber follow. Other pages' reloads pass. It began as
Page Reload Fix 0.1.0-local, a module, and moved here because fixes of the stock OS are base work. In rytm-emu
(voices `8287c478` with ANALOG BD against voices `92f8bae9`): saved on 808, B tapped to 909 and TUN turned, [SRC]+NO:
the next hit is the saved hit sample for sample and the page reads TON; on `92f8bae9` it stays 909 (SWT). [FLTR]+NO
keeps 909. No unit result.

## A loaded project's name

Every variant keeps a loaded project's own name (`common`, `project-name.s`; sn1c, 25 December 2026). The project load
(`0x4000cd2e`, at power-on and LOAD PROJECT) copies the loaded name with `set_name` (`0x4002b794`) at `0x4000cda2`
without clearing the field first, as its five other callers do, and `set_name` writes no terminator. So a name
shorter than the current one kept its tail: PRESETS loaded over NEW PROJECT read PRESETSJECT, and SAVE PROJECT AS
offered that. The 6-byte call site clears the field's bytes before the copy and puts them back when `set_name` turns
the name down. In rytm-emu (voices `8287c478` against `92f8bae9`, the card's project saved as 003, CREATE NEW, 003
loaded, SAVE PROJECT AS): `8287c478` offers PRESETS, `92f8bae9` PRESETSJECT. No unit result.

## Beside elekloader's core-ar2

This base is Modwerk's, not elekloader's core-ar2, and its core work happens here
([contributing](../../../../CONTRIBUTING.md#contributions-stay-here)). It keeps core-ar2 0.7's interface:

- **Version 0.7.1** (`base.json`'s `version`, in place of the imported recipe's 0.7; 18 November 2026). The builder
  picks a base's mod area by its version (the kit's `coreDdr`), so the version moves when the layout does: 0.7.1 on
  links in the 3.7 MiB area `0x47B50000–0x47F00000` ([shared mod memory](../README.md#memory-and-budgets)), where
  `sendbus.c`'s `MODS_END` ends the send effects' work area. It is not 0.8: a mod that asks for core-ar2 0.8
  (`resources.core`) must stay refused here. Modules still ask for the 0.7 interface (`machine.json`'s
  `sdk.core.version`), so they link on core-ar2 0.7 and older development bases too. `coreDdr` goes by version alone
  (`src/engine/elektron/devices.ts`), so a core from elsewhere numbered 0.7.1 or later would get the same area.
- **No core-ar2 0.8 or later.** core-ar2 0.8 (elekloader v0.9.0) jumps from the same two lock sites the lock words
  use, `0x40008f98` (row load) and `0x40009216` (lock rebuild). This base cannot take it, an elekloader mod that needs
  0.8 or later does not run on it, and a mod that uses the send bus does not run on core-ar2.
- **Projects moved between the two.** The lock words are saved as FX-track lanes 64-71 (`0x40`-`0x47`, `locks.c`).
  core-ar2 0.8 and later read lanes 42-127 on tracks below 13 as its own mod locks, so a project saved on one
  firmware and opened on the other can lose or misread those locks. Not tested.

## Build it

`base.json` names the core folder, the SDK headers (`../include`, the same API as elekloader's), the OS and the
reviewed toolchain. The SDK is the kit-pinned Elekloader checkout. The build needs your own original
`Analog-Rytm_MKII_OS1.74.syx`, which stays outside the repository:

```sh
npm run upstream:tools
npm run machine:base -- analog-rytm-mkii --stock /private/Analog-Rytm_MKII_OS1.74.syx
```

It builds in a temporary folder outside Git, so neither this checkout nor the upstream one changes. It then checks two
things:

- **Against the release it started from:** every site, export, import and table it has (`reference.keeps`, recorded with its section sizes in [core-ar2-0.7-contract.json](core-ar2-0.7-contract.json), which the MKI's base reads too), with Modwerk's additions on top.
- **Against [base-binding.json](../base-binding.json):** the SHA-256 of the package.

It builds every variant and records each identity in the binding's `variants`, the default's as `identity`. `--out
NEW-DIR` (outside Git) keeps each `.elemod` under the name the site's catalogue serves it by,
`modwerk-base-analog-rytm-mkii-<first 8 of its identity>.elemod`. `--write` records new identities: use it only for a
deliberate change, and say why in the pull request. A new identity is published as the Filter Hz package is: the
files in `sdk/imports/packages/modwerk-base-analog-rytm-mkii/` and `vendor/elekloader/catalog/`, and their record
`sdk/imports/elekloader-modwerk-base-analog-rytm-mkii-<date>.json`.

It needs m68k-elf GCC 16.2.0 and binutils 2.47, as in `sdk/build/Dockerfile`. Homebrew's `m68k-elf-gcc` and the
toolchain image give the same bytes. Build the image once, as the
[Octatrack base guide](../../octatrack/elekloader/README.md#the-base-in-the-browser) says. Then mount the folder with the stock file.

```sh
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:$PWD" -w "$PWD" \
  -v /private/rytm-os:/stock:ro modwerk-toolchain:local \
  python3 -B scripts/machine-base.py analog-rytm-mkii --stock /stock/Analog-Rytm_MKII_OS1.74.syx
```

## What the build shows

| Variant | Identity | `.run` | `.bss` | Relocations |
|---|---|---|---|---|
| irpina's release `core-ar2-0.7.elemod` (the reference) | — | 10,692 | 1,368 | 103 |
| plain | `e4f0dffd` | 54,506 | 117,780 | 1,048 |
| voices | `8287c478` | 59,086 | 119,244 | 1,133 |
| send-bus | `b7ec2f72` | 75,992 | 120,076 | 1,544 |

Every variant has a 110-byte `.boot`. Most of each variant's `.run` and `.bss` above the reference is the USB link
and the runtime loader every base carries (`common`): the loader alone about 33,000 and 108,800 bytes on plain, 96 KB of
its `.bss` the pool and staging. It fits because base 0.7.1 links every set in the 3.7 MiB mod area (`coreDdr`). The send-bus
variant uses 62 of the kit's 64 storage bits and 10 bits of each sound (the send, and a voice machine's type). The loader's first release builds, before a voice's empty-knob box (#2402) and the sends' hook (#2583): plain `a7456fa8`,
send-bus `064c4cbb`, voices `859c0626` (the same loader), ran on Nathaniel Pavel's MKII on 2 December 2026, RAM-booted from the development base in flash with a
small set (RL11-RL13): the loader took a module with a stock-code site on trial,
undid it, kept it and removed it again, the pool back to 65,536 bytes free each time.
