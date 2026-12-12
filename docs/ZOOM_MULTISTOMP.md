# Zoom MultiStomp pedals (ZDL effects)

Status: **the MS-70CDR is in preview, with Loop, Scope, Spectrum, Scorch,
Stasis and Mangle in the library.** The four pedals have profiles in `sdk/machines/zoom-*/`
(family `zoom`; the MS-50G, MS-60B and G1on series still in research) and
machine pages on the site. What is left is in the [Plan](#plan); the other
pedals come up by [Another ZDL pedal](#another-zdl-pedal).

Telling Zoom, as the [modding guidelines](../MODDING_GUIDELINES.md#talking-with-makers)
ask before a new maker's first public download: the owner emailed Zoom on 9
November 2026 about the effects built with no Zoom code, the MIDISTOMP base
and the plan for Zoom's stock effects (a set's stock entries are read from
the pedal and reinstalled from the user's own Zoom updater, never from library
pages or hosted files, and only after the first release). The email named no
effect authors, and no reply from Zoom is on record.

Source project: [themanro/ZoomMultistompZDL](https://github.com/themanro/ZoomMultistompZDL)
(MIT), a fork of [repeat98/ZoomMultistompZDL](https://github.com/repeat98/ZoomMultistompZDL),
the toolchain this builds on.

## What it is

The original Zoom MultiStomp pedals (MS-70CDR, MS-50G, MS-60B) and the
G1on/B1on family load effects as `.ZDL` files: a Zoom header around a
TI C674x ELF. The stock firmware loads them like its own effects, so no OS
image is modified. The project provides:

- a static linker that turns TI C6000 `.obj` files into ZDLs, with its own
  ABI notes and DSP safety rules (relocations, size cap, no RTS helpers);
- about 30 effects of its own (a 22-effect pack, a looper, live screens) and
  Luca Matturro's MIT Matujuice pack (12), as prebuilt, checked ZDLs;
- browser tools: a NAM capture loader and a cab IR loader that write ZDLs from
  prebuilt templates (no compiler), and a Web MIDI patch editor;
- tests against the Ziddle C674x emulator (TI build vs a host build of the
  same C), which is not hardware evidence.

[Ziddle](https://berbasoft.com/ziddle/) is Berbasoft's emulator and CLI
toolkit for Zoom pedals, in Rust; its author lets anyone use its code without
asking or crediting (Discord, 1 November 2026). Use it to iterate on effects
without a pedal. It is a developer tool: never hardware evidence, and the site
never bundles it or offers it to musicians, so it cannot stand in for a pedal
(owner, 31 October 2026).

`npm run upstream:tools -- --for zoom` gets the source archive pinned in
`sdk/upstream-tools.json`; build it there with
`cargo build --release --locked -p ziddle-cli` (Rust 1.88 or newer). Modwerk
uses only the emulator, on your own effect files: `ziddle effect check
FILE.ZDL` reads the loader contract and `ziddle effect render FILE.ZDL in.wav
out.wav` plays a 44.1 kHz WAV through it, both without Zoom firmware. Leave
`library import` and `NAME@FIRMWARE` alone: they read a Zoom updater. An effect
whose coefficient knobs (depth, rate, mix) read the firmware refuses to render
without one; test it on the pedal.

## MS-70CDR stack progress

| Piece | Verified capability and next check |
| --- | --- |
| Modwerk base | The browser builds pinned MIDISTOMP from the owner's 2.10 updater. Define the common loader sites and admission limits before publishing the first runtime module. |
| USB link | The pedal page and the shared developer MCP read identity and installed effects over USB MIDI. |
| Setup and updates | The pedal page guides backup, a bootloader flash and reconnection. Zoom's updater is the stock recovery route. |
| Loading without a reflash | The development probe counted ELF-header reads on the original pedal. Qualify read, seek and close, then run one effect from RAM and verify Undo and reboot. Keep needs a separate persistence check. |
| Status page | Status shows firmware, installed effects and any load snapshot the connected base supplies. |
| Diagnostics | USB load support and the development loader counter are in place. Device self-test and a consent-gated diagnostic log remain to be wired. |
| Device tools | Shared status and load calls reach the pedal. Review, Trial, Keep and Undo depend on the qualified RAM loader. |

The [Editor tab](https://modwerk.app/#zoom-ms-70cdr/pedal/editor) reads
the active patch over the same USB link. Stock and Modwerk effects in the
patch appear in slot order. Names and parameter ranges come from the pedal's
registered effect files, read locally. Opening a file costs six round trips
(about 0.7 s on an MS-70CDR), so the Editor searches each group in the effect
list's order, which follows the effect ID (all 137 effects on an MS-70CDR, 30
November 2026). Effects added later go at the end of their group, out of that
order, so the search also reads the group's added effects there: a second file
with the same ID stays ambiguous. The MS-50G on Zoom's 3.10 lists each group
alphabetically instead, so its first lookup reads every header in the patch's
groups, about 0.75 s each (a minute for three groups), and the page counts them
as it goes. The Editor keeps every header and knob table
it read in the browser, per pedal model, by file name and size, for the effect
list it read them with: a patch's six effects took 79 s to find, then 21 s, then
under a second on the next connection. A changed effect list (another pedal of
the model, or another tool adding or removing an effect) drops the kept copy.
**Read effects again** forgets it after another tool replaced a file with one
of the same name and size. Installs, updates and removals never use the kept
copy: they read each header from the pedal once per connection, since a file
can keep its name and size and change its ID. Modwerk modules also use named choices
from their catalog and [Roman Rusinov's editor](https://github.com/themanro/ZoomMultistompZDL/blob/aee98c53d7b568cbb55bb927aefbdc9b4e739f3e/tools/patch_editor.html).
Turn a knob by dragging up or down or using the arrow keys. In slots 1-3 (all
six from MIDISTOMP 2.0.4) a knob moves on the pedal as it turns (`31`). Every
other change is staged: the other slots' knobs, bypass, the name, and a slot's
effect, chosen from the pedal's effect list with its knobs at their defaults.
**Apply to pedal** checks that the patch still matches, changes only those
fields, then reads them back. The pedal's Auto Save setting controls whether
applied changes outlast choosing another patch; **Save** stores the patch into a
program (`32`, read back from it) and asks first when that overwrites another
patch. **Read all 50** sends a program change to each patch, so the pedal plays
each one for a moment (Zoom's firmware loads patch 1 on program change 0;
MIDISTOMP, with PROG CH START NO. at its default 1, loads patch 1 on program
change 1 and drops 0, so the link adds one there; a pedal set to 0 isn't
detected), then goes back and writes the edit buffer back, so changes
not saved are kept; any listed patch then opens with one click. The pedal never
says which patch it is on: an MS-70CDR on MIDISTOMP 2.0.4 sent nothing over USB
when a patch was chosen on it, and nothing when editor mode was switched on (30
November 2026), and an MS-50G on Zoom's 3.10 sends nothing either, though in
editor mode it reports a knob turned on it (`31`) and an auto-save (`32`) (8
December 2026). So the page knows the number only for a patch it opened, saved
or found by Read all, and drops it when a refresh shows another patch's name;
until then it says "Patch number unknown" and Save asks where. Save also checks
that the pedal still plays the patch shown, so a patch chosen on the pedal is
never saved over the number the page knew. The Editor's first write on a connection asks for
the model printed on the pedal, as installs do: another pedal running MIDISTOMP
answers as an MS-70CDR. D004 supports set sync using the same file
commands as the released base.

On the MS-50G with Zoom's 3.10 (8 December 2026, on a unit) the Editor works the
same way, with these differences. The pedal answers the patch request (`29`)
only in editor mode (`50`), so the page sends that first; nothing ends it.
A guitar amp's file has a cabinet chunk before its code, and its eighth knob
holds a whole cabinet ID (the amp group's bits over the index): putting an amp
in a slot writes the amp's own cabinet ID, byte for byte what the pedal writes,
and the cabinet shows read-only. A patch over the DSP budget makes the pedal
pass a slot through and keep that in the patch (byte 108, a bit a slot), so any
effect change clears those bits for the pedal to check again; emptying the last
slots lowers the slot count, as the pedal's Delete Effect Unit does. Effects
from the MS-60B's family on the MS-50G (the bass drives) keep one group in their
header and another in patches, so the Editor can't match them yet. The MS-70CDR
keeps its fields and effect changes as they were until these are run on one.


## Devices

| Device | Firmware | Status (from the project's reports) |
| --- | --- | --- |
| MS-70CDR | 2.10 | Main target: effects, NAM/cab loader and patch editor tested by the owner |
| MS-50G | 3.10 | NAM and cab effects confirmed by a user ([#1](https://github.com/themanro/ZoomMultistompZDL/issues/1), [#5](https://github.com/themanro/ZoomMultistompZDL/issues/5)); its patches read and written by the pedal page's Editor on 3.10 (8 December 2026). Read over USB (23 November 2026): its pedal page in Chrome and `npm run zoom` name it, list 162 files and back them up, the two backups byte-identical and matching another tool's; in update mode the bootloader answers as `0x58`, 1.10. Installs and removes effects over USB on 3.10 (7 December 2026). Its base (`G204`) flashed from the pedal page and checked on a unit: MIDI CC, clock, program changes, effect writes and the Editor ([record](verification/2026-12-09-zoom-ms50g-base.md), 9 December 2026) |
| MS-60B | — | Same family; unconfirmed |
| G1on / G1Xon / B1on / B1Xon | G1Xon 1.21 | NAM loader effects reported working on a G1Xon ([#6](https://github.com/themanro/ZoomMultistompZDL/issues/6)); others unconfirmed |
| MS-100BT | — | No USB MIDI; effects installed with third-party Bluetooth tools ([#4](https://github.com/themanro/ZoomMultistompZDL/issues/4)) |

Related: [MIDISTOMP](https://github.com/matujuice/zoom-ms-midistomp) (Luca
Matturro, MIT) is custom firmware for these pedals, installed with a modified
Zoom updater: the one place Modwerk's OS-image steps could apply. Its v2.0
(2 November 2026) raises the patch DSP limit from 225 to 300 and adds parallel
routing, a perform mode, a tempo-synced looper and MIDI clock sync; every pedal
it runs on reports as an MS-70CDR over USB, since it is built from the
MS-70CDR's OS (on the other two, see [the base](#another-zdl-pedal); the
MS-50G's own base answers as `0x58`, `G204`). The G1on
series is not covered.
Luca's [ZDL effects pack](https://github.com/matujuice/zoom-ms-zdl-effects-pack)
(MIT, 17 effects) came with it.

Not covered here: the ZD2 pedals (MS-50G+, MS-60B+, MS-70CDR+ and the Four
series), whose pedal page, base and contract this plan does not apply to.
The G1 FOUR is in research in [ZOOM_ZD2.md](ZOOM_ZD2.md); for the MS Plus
pedals, see Stomphacks and nam2zoom, which already have their own pipelines.

## How it maps onto Modwerk

| Modwerk concept | Zoom ZDL equivalent | Gap |
| --- | --- | --- |
| Machine profile, five OS steps | Effect files on a stock OS: "format" (ZDL container and ELF documented) and "load" (a custom effect runs on stock firmware) are done for the MS-70CDR; "rebuild" and "core" have no counterpart | Step set per platform |
| Platform (`octabam`, `elemod`) | A new `zdl` platform | Contract section in `module-contract-v3.ts` |
| Module | One ZDL effect, or a NAM/cab slot built from a template | Module manifest for a prebuilt binary plus source |
| Build | Effects: prebuilt (the TI compiler cannot run in CI or the browser and is not redistributed). NAM/cab: in the browser from MIT templates (`nam_loader.js`, `cab_loader.js`, `slot_identity.js`, `cover_art.js`) | No native build in Modwerk |
| Install | The pedal page installs and removes one effect file at a time over USB (Web MIDI SysEx), each write read back, and syncs a module set; Zoom Effect Manager 2.3.3+ stays the fallback | No runtime loader, trial or Keep/Undo: an effect loads when the pedal is power-cycled; Effect Manager reflashes the whole effect file system |
| Patches | The pedal page's Editor (`ZoomPatchEditor.tsx`; `parseCurrentPatch`/`editCurrentPatch` in `zoom-protocol.ts`): MS-70CDR and MS-50G (Zoom's 3.10) mapped, other pedals not yet | Reorder, import/export and the DSP meter still to port |
| Combination budget | Summed DSP cost per patch: refused between 224.4 and 228.4 on the MS-70CDR 2.10 (measured); 6 slots | A `percent`-style budget in the profile |
| Resource rules | Effect ID unique per pedal (the project reserves 403-499, 500-699 NAM, 700-899 cab, 900-957), file name 8 characters unique, file size cap (~32 KB proven) | A per-family ID ledger, like Stomphacks' author ranges for ZD2 |
| Evidence | Owner hardware tests per release, user reports, emulator/host parity | Same evidence rules apply |

## The pedal page

`#zoom-ms-70cdr/pedal` (and the MS-50G's and MS-60B's) is the Octatrack page for a Zoom pedal. The MS-70CDR's is open to
everyone (owner, 9 November 2026), as is every pedal's whose effects the library lists (`isZoomSetDevice`),
and so is installing the base from it (owner, 10 November 2026); the other pedals' pages stay beta (`hasBetaUi`): [`ZoomHub.tsx`](../src/components/ZoomHub.tsx), copied from `OctatrackHub.tsx` as the owner
asked, over its own Web MIDI link ([`zoom-link.ts`](../src/engine/zoom/zoom-link.ts),
[`zoom-protocol.ts`](../src/engine/zoom/zoom-protocol.ts)). It identifies the pedal (model, firmware), lists
its files and backs every file up into a zip, and installs or removes one added effect file (group 8, IDs
403-1023) the way the project's editor does it safely: the file before the effect list on install and after it
on removal, every write read back, the list from before offered for saving and written back if the new one
fails. The link itself refuses to install or remove anything but an added effect, and an effect ID known
to clash across collections; an effect whose ID another effect on the pedal has gets a local ID
([Effect IDs](ZDL_MODULE_CONTRACT.md#effect-ids)); after removing, it lists the files again to check the file went. Status, Editor, Backups and Setup are its unit
pages. Status is the Octatrack's console (`ZoomLoad.tsx` shares its meters and chart): CPU, the effect chain and
the patch's DSP out of 300 now, the last five minutes, each slot's share, the firmware, and the effects on the
pedal, read by itself; NAM / Cab (in the Samples slot) and module sets follow. The Editor is described
[above](#ms-70cdr-stack-progress): it reads the edit buffer (`29`, answered by a 146-byte `28`), writes it in editor mode
(`50`), and its knobs, names and defaults come from the pedal's own effect files; Modwerk carries no tables of
Zoom's effects. Never send `33`: on an MS-70CDR an unknown command erased all fifty patches (the project's
docs/PROBING-A-NEW-PEDAL.md). Tests run against
a fake pedal (`src/dev/zoom-pedal-fake.ts`) in the pedal's reply formats. On an MS-70CDR 2.10 (27 October
2026) it identified the pedal, listed its 162 files and backed them up: every file byte-identical to the
project's Patch Editor backup, the effect list apart (changed on the pedal in between). Installing and
removing the project's RingT test effect worked on the same pedal (27 October): it appeared in its category
after a power cycle and was gone after removal, with everything else unchanged.

An agent drives the same link from Node: `npm run zoom -- status | list | backup | install | remove` and the
developer MCP's `zoom_*` tools ([A Zoom pedal over MIDI](FRONTEND_MCP.md#a-zoom-pedal-over-midi)).

## Contract changes

Done (22 October 2026):

1. A `family` field (`elektron` by default, or `zoom`); the machine menu shows
   the Zoom pedals as one group.
2. Steps per family: Zoom pedals have `format`, `load` and `mods` only.
3. A Zoom firmware release lists no stock file (Zoom ships firmware as an
   updater app, not `.syx`/`.bin`).
4. `art.body` gains `pedal` (the MultiStomp stompbox) and `floor` (the G1on
   series): original line drawings of each layout, never a product photo.

`MACHINE_PLATFORMS` has `zdl`, with its module contract ([ZDL_MODULE_CONTRACT.md](ZDL_MODULE_CONTRACT.md)).

## Owner's answers (Janik, 2026-10-20)

1. **Non-Elektron devices:** yes. The "Elektron instruments" wording is stale.
2. **A family:** if modules work on more than one Zoom pedal, show them as a
   family. They do: a ZDL is the same file on every pedal of the ZDL family
   (MS-70CDR, MS-50G, MS-60B, G1on/B1on), so one module can serve the whole
   family, with compatibility evidence recorded per pedal. Known limits stay
   per pedal: DSP budget, slot count, firmware version, and which effects have
   been confirmed where.
3. **Licensing:** the project is MIT; the upstream toolchain
   (repeat98/ZoomMultistompZDL) is MIT since October 2026; Matujuice effects
   are MIT by their author.
4. **Install:** keep Zoom Effect Manager as the **fallback**. The primary path
   should be a direct install from the browser; that needs the effect-transfer
   protocol, which is being researched on the project side (read-only first:
   list installed effects) and is not available yet.
   *Update, 23 October 2026:* the protocol is known now: Effect Manager reflashes
   the whole effect file system, while the pedal also accepts per-effect USB writes; see the next section. Until that path is
   qualified, Effect Manager is the install path.

## Installing on stock firmware

Findings from recording Zoom Effect Manager 2 on an MS-70CDR 2.10 (two full
install cycles), written up in the project's
[EFFECT-INSTALL-PROTOCOL.md](https://github.com/themanro/ZoomMultistompZDL/blob/main/docs/EFFECT-INSTALL-PROTOCOL.md):

- Effect Manager has no per-effect transfer. The owner starts the pedal in
  update mode, and Effect Manager erases and rewrites the whole effect file
  system (2.7 MB) over USB MIDI, then the pedal reboots. Adding one effect
  rewrites them all.
- So its image must hold every effect that stays on the pedal, Zoom's
  included, and Effect Manager does not read them back from the pedal.
- The pedal itself can do more (probes on the owner's MS-70CDR 2.10, normal
  mode, 23 October 2026): it answers the file commands that zoom-zt2 uses on
  the ZD2 pedals. It reports its disk usage, lists all 162 files with their
  sizes, and reads a file back: its effect list read this way matches
  Effect Manager's copy byte for byte. So a full backup over USB is
  possible, and stock effects can come from the user's own pedal. It also
  writes and deletes single files: a test file was written, read back
  identical, kept over a power cycle (the pedal booted and played normally)
  and deleted. Replacing an installed effect works as well: Loop was swapped
  0.03 -> 0.02 -> 0.03 over USB, and each build ran after a power cycle. So a
  per-effect install without update mode or stock updaters is possible.
  Adding a new effect (its file, then one record in the effect list) and
  removing it again work too: the pedal listed and loaded the added effect
  after a power cycle, and after removal everything else was unchanged.
- In normal mode, Effect Manager learns which effects are installed by
  writing a temporary patch with several effect ids into the edit buffer and
  reading it back. That works without update mode.

The owner's plan (Janik, 23 October 2026), the same as for the Octatrack OS:
the user opens their own copy of Zoom's updater in the browser, which never
uploads it. The updaters are free downloads on each pedal's support page, and
their `FS.bin` holds that pedal's stock effects. The browser takes the stock
effects from it, adds the chosen Modwerk effects, builds the image and flashes
it.

Checked offline, nothing written to a pedal:

- The project's `tools/zoom_fs.py` rebuilds both captured Effect Manager
  images byte for byte, and builds the second one from independent sources
  (the MS-70CDR updater, the owner's own stock copies and the project's
  effects) except for four stock effects no local updater held.
- Effect Manager installs stock effects with their debug sections removed;
  TI's `strip6x` reproduces that exactly (99 of 104 checked; the other five
  are newer builds that Effect Manager takes from another pedal's updater).
  Some effects and `CMN_DRV.ZDL` (needed by the amp effects) are only in the
  MS-50G, G1Xon or B1Xon updaters, so a user may need more than one updater.
- Effect Manager's own effect library offers many more effects than a pedal
  has installed, drawn from every pedal it supports. Its order (which the
  pedal's effect list follows) and the full set of sources are still to be
  mapped; until then a browser install covers the effects the user's updaters
  hold.

Before any browser write, in this order:

1. A browser builder (no `strip6x` in the browser: a port, checked against
   it on every stock effect) that reproduces Effect Manager's image from the
   same selection.
2. The read-only "what is installed" check over USB.
3. A first write on the maintainer's own pedal with the stock updater ready
   for recovery, then a documented recovery path for users.

What this means for the Octatrack interface ([ADD_A_MACHINE.md](ADD_A_MACHINE.md#aim-for-the-octatracks-interface)):
stock Zoom firmware has no way to load an effect into RAM, so there is no
trial, Keep or Undo; installs write persistent storage. Zoom's firmware with
effect files stays the route without a base, like the Octatrack's card build,
with that resource reason for the exception, for owner review.

## The base: MIDISTOMP

Owner, 27 October 2026: the pedals get the Octatrack beta's setup, with Luca
Matturro's [MIDISTOMP](https://github.com/matujuice/zoom-ms-midistomp) (MIT)
as the base: Zoom's own 2.10 patched in the browser from the user's own
updater, flashed once in update mode, then modules over USB. Luca agreed to
mod selection and to his transport block as the shared tempo contract.

- `vendor/midistomp/` holds MIDISTOMP at a pinned revision
  (`sdk/imports/midistomp-*.json`): `LICENSE`, `models/` and `asm/` unchanged,
  and its patches in `midistomp.json`, converted by
  [`scripts/midistomp-import.ts`](../scripts/midistomp-import.ts) without Zoom's
  bytes. Each `expect` becomes a sha256 (as the Octatrack's `stock_guard`), a
  text `replace` becomes writes at the addresses it hits in the stock 2.10 OS,
  and a run of 16 or more bytes a patch repeats from Zoom's files (part of the
  boot picture, a register-restore sequence) becomes a copy from the user's
  own file.
- [`zoom-base.ts`](../src/engine/zoom/zoom-base.ts), with `ais.ts` (a port of
  zoomms' `ais.py`), applies them in the browser. From the stock MS-70CDR 2.10
  Mac updater (27 October 2026) it builds `hello` and MIDISTOMP V2.0.1 byte for
  byte as zoomms does: `ZOOM_MS70CDR_APP='…/ZOOM MS-70CDR v2.10 Updater.app'
  npx vitest run src/engine/zoom`. Firmware never enters CI.
- A new MIDISTOMP revision: run the import on a clean checkout with
  `--app '<stock Mac updater>.app'`, then refresh the zoomms hashes in
  `zoom-base.test.ts` (`zoomms build-mac` at that revision).
- The MS-50G's base is a second import, `--build ms50g-3.10`, into
  `vendor/midistomp-ms50g/` (`sdk/imports/midistomp-ms50g-*.json`): MIDISTOMP's
  MIDI patches on the MS-50G's own 3.10 from
  [nilsjesper/zoom-ms-midistomp](https://github.com/nilsjesper/zoom-ms-midistomp/tree/ms50g-3.10)
  (Luca's repository builds only from the MS-70CDR's OS), imported once at
  7ebf94c and changed here from then on. The import writes the identity tag
  (`G204`) as that builder does, and `zoom-base.test.ts` checks the browser's
  build against the builder's: `ZOOM_MS50G_APP='…/ZOOM MS-50G v3.10 Updater.app'`
  (and `ZOOM_MS50G_ZIP` for Zoom's `.zip`).

### Flashing from the browser

On an MS-70CDR or MS-50G not running its base, the pedal page offers Install base
(the hero and Setup), which opens `ZoomBaseDialog.tsx` in the Octatrack's
dialog frame: Zoom's updater (the `.zip` as Zoom ships it, read and checked in
the browser and kept like the Octatrack's OS file), update mode (hold Up and
Down while plugging in USB; the link finds the pedal by itself), the flash
(Erase, Write, Finish) and the restart, done when the pedal answers the
identity request with the release's tag (`M201`, `G204` on the MS-50G). It
installs that pedal's release (`ZOOM_BASES`); `hello` stays a test. `flashSteps`
in `zoom-protocol.ts` builds the messages and `ZoomLink.flashBase` sends them,
only to the pedal the base was built for (`canFlashBase`). Recovery: update mode
and Zoom's own updater for the pedal.

- **The messages**, recorded on 9 November 2026 with MIDI Monitor's spy
  driver while zoomms' `hello` updater flashed an MS-70CDR (357 messages each
  way, 13.4 s; the recording carries Zoom's OS, so only its hash is in
  `zoom-flash.test.ts`). In update mode the identity's version reads `1.10`
  (the bootloader). Messages are `F0 52 00 61 <command> … F7`, numbers in
  7-bit groups, least significant first: start `01`; erase `0A` + address (5)
  + length (5); write `02` + address (5) + length (2) + 2,048 bytes packed
  8-into-7, high bits first, + CRC32 of the block XOR `0xFFFFFFFF` (5);
  finish `04`. Each answers `F0 52 00 61 00 00 F7` when done (the OS erase
  after about 3 s); a write with a bad CRC answers `00 08`, and sending that
  block again fixes it. The updater sends each message about 22 ms after the
  last answer. The pedal does not reboot after `04`: unplug it.
- **The steps**, the stock updater's script with MIDISTOMP's skips
  (`zoomms/macapp.py`): erase `0x0EF000` +`0x1000` (the OS trailer first, so
  an interrupted flash shows); if the boot logo changed, erase `0x3FD000`
  +`0x3000` and write `Preset.bin`; erase `0x040000` +`0xB0000`; write
  `Main.bin` (720,896 bytes, 352 blocks). Never `0x000000` (the bootloader)
  or `0x0F0000` (the effects). Zoom's own updater rewrites both.
- **Tests:** the fake pedal (`src/dev/zoom-pedal-fake.ts`) keeps a flash in
  which a write only clears bits, so a write without its erase shows. With
  `ZOOM_MS70CDR_APP` set, the browser's `hello` flash must send the recorded
  messages byte for byte. On 9 November 2026 the page flashed `hello` onto
  the owner's MS-70CDR, which booted with MOD 0.1. The boot picture step (a release's `Preset.bin`) is
  not in the recording. On 10 November 2026 the owner flashed MIDISTOMP V2.0.1
  from the page's dialog in update mode: the pedal booted, answers `M201`, and
  kept its effects. On the same pedal the link removed Loop (free space
  89,980 to 118,610 bytes), the pedal booted without it, the page installed
  Loop again at its ID 8/467, and it loaded and played after a power cycle
  (reported by the owner; the file list was read back each time). A backup of
  all 166 files took 2 min 55 s. Not tried on a pedal: a failed write's
  rollback and write-back, and two tabs.

## Another ZDL pedal

The MS-50G, MS-60B and G1on series get what the MS-70CDR has, by the road it
took. Other developers bring them up (owner, 10 November 2026), one pedal and
one step per pull request, each with evidence from that pedal and firmware:
Ziddle and another pedal's runs are not. Make the MS-70CDR's pieces take the
pedal rather than copying them; `git grep -n "zoom-ms-70cdr\|0x61" src scripts`
finds where they are tied to it.

1. **Read.** The pedal's identity in `ZOOM_MODELS` and `ZOOM_DEVICE_IDS`
   (`zoom-protocol.ts`; the G1on series has none yet) and the fake pedal
   answering as it. On the unit, its beta pedal page names the pedal and
   firmware, lists the files and backs them all up, byte-identical to another
   tool's backup.
   MS-50G: done on 3.10 (23 November 2026). Its bootloader counts as update mode (`isUpdateMode`), and
   `canFlashBase` takes it for its own base only.
2. **Write.** Installs and removals stay refused on a pedal and firmware they
   have not run on. Record Effect Manager or the project's editor installing an
   effect there (MIDI Monitor, as for the flash) and compare it with the link's
   messages; then install and remove one effect from the page, power-cycle, and
   check it appeared in its category, went again and left the rest unchanged.
   Only then add the pedal and firmware to `canWriteFiles`.
   MS-50G 3.10 (23 November 2026): Effect Manager 2.3.3 erases the whole effect file system and rewrites it; wait
   until the pedal's replies stop before unplugging. A pedal unplugged mid-write showed a file system error until a
   second write finished. The link writes one file at a time instead, with the MS-70CDR's messages, and 3.10
   takes them (7 December 2026): installs and removals read back, survive a power cycle and change only that
   file and `FLST_SEQ.ZDT`, so `canWriteFiles` takes it. An MS-50G running MIDISTOMP (`M204`, the MS-70CDR's
   OS) stays read-only: proof on that OS is the MS-70CDR's, and flipping firmware breaks the
   [modding guidelines](../MODDING_GUIDELINES.md).
3. **Listing.** The profile gets an `sdk` section like the MS-70CDR's, with its
   own guide (`sdk/machines/<id>/README.md`, from the MS-70CDR's) and budgets
   measured on that pedal (the MS-60B chains four effects, not six); then
   `npm run machines:generate`. That opens its pedal page to everyone with
   module sets and sync (`isZoomSetDevice`). The library and the pedal page
   list an effect only on its `machine` (`resolveZoomSelection`, `ZoomHub`'s
   `listed`), so the first pedal after the MS-70CDR makes them list the effects
   confirmed on it.
4. **Effects.** A listed effect comes to the pedal through its
   `platform.pedals` entry, `confirmed` with a report of a run there (install,
   every knob, on/off, a patch saved and recalled through a power cycle), in
   that effect's own pull request with its author's OK. An effect that reads
   fixed MS-70CDR addresses (the transport block, the screen) stays that
   pedal's. The first confirmed effect sets `mods` to done and the pedal to
   `preview`, as Loop did for the MS-70CDR (#1396).
5. **Base.** MIDISTOMP is the base here too (owner, 10 November 2026). Its
   releases are built from the MS-70CDR's 2.10 for all three pedals and answer
   as an MS-70CDR; on an MS-50G or MS-60B that runs one model's firmware on
   another, which the [modding guidelines](../MODDING_GUIDELINES.md) refuse, so
   the page never offers that build for another pedal. It can't tell over USB:
   a pedal running that build answers as an MS-70CDR whatever it is (the model
   byte is in its flash, #2076), so the page asks for the model printed on the
   pedal before the base flash and the first effect write. Their base is
   MIDISTOMP's patches on the pedal's own OS from its own updater (MIDISTOMP's
   `models/ms50g.yaml` and `ms60b.yaml` name them): one build per pedal,
   imported once at a pinned revision like `ms70cdr-2.10` (`BUILDS` in
   `scripts/midistomp-import.ts`) and maintained here, with its own tag
   (`ZOOM_BASES`), its updater (`ZOOM_BUILDS` in `zoom-base.ts`), its flash
   checked against that pedal's updater script (the addresses may differ), and
   `canFlashBase`, `ZoomHub` and `ZoomBaseDialog` taking the pedal.
   MS-50G: imported from a fork that builds on its 3.10 (see
   [the base](#the-base-midistomp)): MIDI CC, clock, settings and tempo hold,
   tagged `G204`. Its 3.10 updater's script uses the MS-70CDR's trailer, OS
   and Preset.bin addresses (zoomms `flash.py`), so `flashSteps` serves both.
   MS-60B: open. The G1on series has no MIDISTOMP; its effects run on the
   stock OS.
6. **Text.** The profile's `flash` and `recovery` name the pedal page, as the
   MS-70CDR's do, and [Devices](#devices) says what ran on which firmware.

## Plan

In order, with who (27 October 2026). Effect Manager stays the fallback
install throughout.

1. The read-only pedal page and its link: #956 (Manro).
2. ~~The base built in the browser~~: done (#991).
3. ~~The recording and the browser flasher~~: done (above).
4. A hello base: MIDISTOMP's own SysEx (`F0 7D 'MST' <command> <nonce> … F7`,
   MIDISTOMP PR #64, Luca). Hello `01` answers `41` (version) and `42`
   (feature bits); the link sends it after connecting (stock firmware drops
   `7D`) and the page names the version and features. The load on Status
   needs a command the base doesn't have yet: `06` keeps the SYSTEM screen's
   timing on for 5 s and answers `47` with the SYSTEM screen's raw window
   (cycles, which the page turns into percent), each slot's DSP and name
   (`parseLoad` in `zoom-protocol.ts` has the bytes; its test holds the reply
   MIDISTOMP's own C sends), built by Modwerk on top of PR #64 for Luca. Until a
   release has it, Status says where MIDISTOMP shows its load on the pedal.
5. Which MIDISTOMP features depend on each other, so they can be picked as
   mods (Luca). Shared parts, such as the transport block, go into the base.
6. `OctatrackHub` taking a machine instead of `ZoomHub` copying it, then the
   base install and update on the pedal page, effect sync (file plus
   effect-list record, then a power cycle, as proven) and module sets.
7. Effects without stock code: the project's linker builds with Leemuzhko's
   runtime (`own_runtime`, [settled](ZDL_MODULE_CONTRACT.md#settled-first));
   Loop built so ran on the owner's MS-70CDR (9 November 2026). The `zdl`
   module contract is in force on the MS-70CDR, and Loop is its first module,
   which puts the pedal in preview; Scope, Spectrum, Scorch, Stasis
   and Mangle followed (10 November 2026). Next: `divf` from TI's RTS source, the
   effect-ID ledger and the DSP limit of 300 under MIDISTOMP 2.
8. The other pedals: [Another ZDL pedal](#another-zdl-pedal).
9. Prove loading without a reboot on the original MS-70CDR. On a development
   base, try one ZDL from RAM without changing saved patches or effect files.
   Check the playing chain after Undo, then check an unkept trial after a
   power cycle. After that, put review, trial, Keep and Undo behind the
   shared loader and device tools. See the [MS-70CDR SDK guide](../sdk/machines/zoom-ms-70cdr/README.md#modwerk-stack).
10. Later: the Windows `.exe` as input (a port of `zoomms/parts.py`),
    in-browser NAM and cab builds, and the rest of the patch editor on the Editor (reorder, import and
    export, the DSP meter, the effects' animations).
