# Private Elekloader base source recipe

The firmware builder runs locally in TypeScript in a browser Web Worker.
[`machine-build.ts`](../../../../src/engine/elekloader/machine-build.ts) delegates
stock identification, linking, patching, resource checks, packing and output
verification to the unchanged Elekloader kit. Every machine extends that kit
with its profile, core and linkable packages. Browser users need no Python,
native compiler, local helper server or remote firmware build service.

`build_core.py` is developer-side package preparation and an independent
reference. It compiles original source into a format-2 `.elemod` with the
kit-pinned upstream SDK. It uses Elekloader's native linker to produce a
private comparison image; it never invokes the Octabam composer. The resulting
package must also pass the shared TypeScript kit's private verifier.

The prototype extends upstream core 0.3 with Modwerk's existing logger and
authored startup artwork. It preserves the logger's 8 KiB retained region
through the bootstrap's BSS clear, keeps its 512-byte I/O buffer on the
uncached alias and records a core-only configuration identity. Stock function
replays use guarded format-2 stock references recovered locally from the
owner's original firmware. Generated stock-bearing recipes, packages, maps,
images and proofs stay outside Git; the one committed package carries no
stock bytes ([the base in the browser](#the-base-in-the-browser)).

The beta base connects the bounded upload controller to the runtime loader,
DSP/controller admission and saved-set lifecycle. A newly rebuilt candidate
still needs exact-build qualification: native linking and Python/TypeScript
byte parity do not establish safe boot, logger retention, cache handling,
audio or physical reboot persistence. Keep private candidates out of release
until those results and owner review are recorded.

Use Node 24, the reviewed GNU `m68k-elf` toolchain and your original OT OS 1.40C.
The scripts run Modwerk's own firmware builder (`sdk/firmware_builder`) and codec, which they load only through
`firmware_codec.use_elekloader()` ([`sdk/firmware_codec`](../../../firmware_codec/__init__.py));
`sdk/tests/test_firmware_codec.py` checks every script.
The output directory below must be new and outside every Git checkout:

```sh
python3 -B sdk/machines/octatrack/elekloader/test_recipe.py
python3 -B sdk/machines/octatrack/elekloader/build_core.py \
  --stock /private/OCTATRACK_OS1.40C.bin \
  --upstream /private/pinned-elekloader \
  --output /private/NEW-core-output
```

### The base in the browser

The base install dialog's **Download base .bin** builds the `--dsp-loader` base (no `--dev`) in the firmware
worker from the user's own OS 1.40C file. Format-2 copies stock bytes into sections only, as they are, so
`build_core.py` also writes `base.elemod`: its package with every stock DSP word left out (the ColdFire's
big-endian copies of the stock effects, the shared routines in the payload sites), and `base-fills.json`, each
gap as a recipe of `src/engine/assets/stock-dsp-metadata.json`. The kit refuses the package until
[`octatrack-base.ts`](../../../../src/engine/elekloader/octatrack-base.ts) has put the words back, recovered
from the user's file and checked against each recipe's hashes; then it links, packs and verifies as
`patch.build` does.

The committed pair is `src/engine/assets/octatrack-base.elemod` and `octatrack-base-fills.json`. Any change
to what the base's source hash covers (this folder, the logger, upload, loader, DSP transport and startup
sources; their `.c`, `.h`, `.s`, `.asm`, `.py` and `.json` files) changes the base, even a file only `--dev` twins
compile (`dev.c`) or a test there (`test_recipe.py`). `octatrack-base-sources.json` lists those inputs and their hashes, and a test
(`octatrack-base.test.ts`, no firmware) fails when one changed or a file joined those folders. Rebuild and
commit it with the beta base's options (the committed base is the beta base). `--beta` names every one of them
(`BETA` in `scripts/octatrack-base.mjs`: USB MIDI, the twenty-channel USB Audio default and its variants, site
hooks, table owners, the resident engines on demand, the controllers, module sets and cached module code), and
`--write` takes no other:

```sh
npm run octatrack:base -- --stock /private/OCTATRACK_OS1.40C.bin --beta --write
```

`octatrack:base` always compares what it builds with the committed beta base, so a smaller development base (the
minimal one CPU baselines compare against: site hooks and table owners) is built with `build_core.py` itself, into a
folder outside the repository. `test_machine_events.py` keeps that flag set linking:

```sh
python3 -B sdk/machines/octatrack/elekloader/build_core.py --stock /private/OCTATRACK_OS1.40C.bin \
  --upstream ~/.cache/modwerk-upstream/elekloader --output /private/minimal-base --dsp-loader --site-events \
  --table-owners sdk/machines/octatrack/module-adapters/table-owners.json --dev
```

Without the reviewed GCC on the host (Linux, 24 October 2026), build the toolchain image once with
`docker build -f sdk/build/Dockerfile -t modwerk-toolchain:local .` (it compiles binutils and GCC, about half an
hour) and run the same script in it. The image has `node` but no `npm`, and its home is not yours, so call the
scripts directly and name the upstream checkout:

```sh
C=~/.cache/modwerk-upstream
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:$PWD" -v "$C:$C:ro" -w "$PWD" \
  -e ELEKLOADER_DSP_ASM=/opt/toolchain/vendor/dsp56300/build/source/dsp_host/dsp_asm modwerk-toolchain:local \
  node scripts/octatrack-base.mjs --stock /private/OCTATRACK_OS1.40C.bin --upstream "$C/elekloader" --beta --write
```

Mount the stock file's folder and any `--out` folder too. The base-bound relink runs the same way
(`python3 -B scripts/octatrack-module-packages.py --base-only --upstream "$C/elekloader"`). Run the command without
`--write` on a clean `main` first: it passes only when this toolchain reproduces the committed base. A fresh worktree
needs `npm ci`'s generated files first (`npm run prepare`). To boot a built base in the emulator, use the adapted
`ot_emu` from [scripts/octatrack-emulator](../../../../scripts/octatrack-emulator/README.md) with the `--out` folder's
`MAIN.raw`: the plain octabam `ot_emu` boots it but never creates the base's status task, so the sequencer sends no
MIDI. On Linux use `flock` where that README says `lockf -k`.

Analog BD's trust row hashes its reviewed inputs, including its own entry in `machine-ports.json`. A change to
that entry needs this regeneration. Edits to another machine's entry leave Analog BD's trust row alone.

USB Audio is part of the base: its output layout sets the USB descriptors, so each layout is its own base, sent over
USB like any base update when a module set asks for another layout (`src/engine/elekloader/base-variants.ts`). The
command above builds the twenty-channel default and, with `--usb-audio-variants`, the five other layouts and USB MIDI
alone (`off`). The committed package stays the twenty-channel layout, which every other layout is a patch against, but the
site installs `off` when no module set asks for a layout (`MEMBER_LAYOUT`, owner, 11 November 2026): `off` patches four
stock audio sites fewer, so as the package it would fail the rule below. `build_core.py` links the USB sources last and pads them to a fixed reserve (`USB_RESERVE`: 8 KiB of
code, 2.5 KiB of data, 96 KiB of bss), so every layout links everything else at the same addresses and one set of
base-bound packages fits each. For every variant the script proves it: the controller packages encode byte for byte
as on the default, `base_bound.py bind` gives the same binding but for the identity, the variant patches no stock site
the default leaves alone (stock copies are checked against the default's sites), and the browser builds its `.bin`
from the default package plus the variant's line patch exactly as `build_core.py` does. It writes the patches and
fills to `src/engine/assets/octatrack-base-variants.json` and each layout's identity to `base-binding.json`
(`variants`). A USB source that outgrows the reserve fails the build: raise `USB_RESERVE`, which moves the base.
Build with the reviewed GCC 16.2 (`sdk/build/Dockerfile`): another compiler links a different base, and Analog BD's
reviewed recipe then refuses its image.
Regenerate every published variant with the same shared feature flags (`--module-sets`, resident engines and
controllers), rather than retaining patches from an earlier base. Native/browser equality and identical controller
links are checked for each layout; key-bus reader admission recognizes every identity from that generated set.

When the change moves the base's write-lease entries, recapture Analog BD's reviewed recipe
(`module-adapters/machine-recipes.json` imageSha256) against the new base's symbols first, then rebuild the
module packages (`npm run octatrack:module-packages -- --base-only`) so every base-bound package's `requiredBase` follows
([beta test plan](../../../../docs/OCTATRACK_BETA_TEST_PLAN.md), finding 17).

`--base-only` source-builds the five packages linked to the new base and
checks the remaining published files against their manifest hashes without
rebuilding or deleting them. Use the full generator for a separately qualified
module update; existing standalone recipes may name earlier source/tool inputs.
The cave/table declarations also pin the generator source, and they and the standalone recipes pin the builder's and
the codec's files the build runs (`firmware_codec.inputs()`), so a builder or codec edit needs the same refresh in its
own pull request:
CI has no firmware and cannot see it, and until then the builds refuse with "does not name the exact source inputs"
(kit 0.7.0, 22 October 2026). Refresh a generator-only pin only after rebuilding
the affected packages and proving every published byte unchanged; never replace a pin merely to make a check pass.

`--module-sets` enables the candidate whole-set lifecycle (MWCP feature 512,
[`MWMS/MWSD`](../../../runtime/loader/README.md#several-modules-at-once)). It
uses the production module admission and DSP/controller lifecycle, retaining
every baseline image until one Keep or complete Undo. The separate private
volatile journal stays closed. Qualify the exact generated base and packages
before release: mixed add/replace/remove, real self-test, Keep/Undo, unplug
at each publication boundary, both DSP cores and Part/project/power-cycle
persistence. Source tests and browser/native byte parity do not provide those
hardware results.

Without `--write` it checks the committed files are what this source builds. Both runs check the package is
stock-free, that the browser's path builds a `.bin` identical to `build_core.py`'s `NOT_FLASH_CANDIDATE.bin`,
and `check_flash_safety.py`; `--out NEW-DIR` (outside Git) saves that `.bin` and its `MAIN.raw` for a RAM
boot. It uses `~/.cache/modwerk-upstream` (`--upstream`, `ELEKLOADER_DSP_ASM`) as the build above does.

### Take hooks

A take hook in `../events.json` has no C prototype: beside its `events` entry it needs a `sites` entry with the
site's guard and the tail that replays stock when nobody takes the call. `{"stock": n}` copies the site's bytes as
they are, so a site holding a PC-relative branch needs its tail written as instructions with the branch made absolute
(`ev_midi_note_key`'s `ble`). `ev_midi_note_key` runs where each sequencer, chord and arp note of a MIDI track is
about to be corrected to KEY and sent; a taker rewrites or drops the note, and stock keeps every note-off.

### DSP effects on demand

`--dsp-loader` loads every DSP effect on demand, stock and module alike.
Module FX appear in the stock choosers beside every stock row. An effect's
code goes into a core when a track picks it and is freed when nothing uses
it, admitted against each core's arena and cycle allowance first
([design and evidence](../../../../docs/OCTATRACK_ELEKLOADER_MIGRATION.md#milestone-2-dsp-effects-on-demand-e-verb-as-the-pilot-10-october-2026)).
The base takes each core's whole stock effect block
([`dsp_loader.py`](dsp_loader.py)): the three stock routines other effects
call stay resident at its start, then the receiver's frame path, then about
5,450 words of arena (4,741 / 4,867 on the beta base, whose engines' stubs
sit above it). The receiver's packet operations run from the top 512 words
of each core's FX2 block 3 in the shared window, copied there from the
arena's top at the first frame ([record](../../../../docs/OCTATRACK_DSP_WINDOW.md)).
Each stock effect is a package recovered at build time from your
firmware with Modwerk's relocation recipes and checked against their
hashes; Octabam's DSP DYNLOAD STOCK is the reference for the layout. It
needs Octabam's patched `dsp_asm` (`ELEKLOADER_DSP_ASM`), with
`dsp56kDisassemble` built beside it in the same tree (`make setup` in
`~/.cache/modwerk-upstream/octabam`, or `cmake --build` of its
`vendor/dsp56300` with the `dsp_asm` and `dsp56kDisassemble` targets). The
base builds its choosers on the unit; building a module FX package
(`sdk/runtime/loader/build.py --dsp`) needs Node 24 for its FX page recipe
([`octatrack-module-page.mjs`](../../../../scripts/octatrack-module-page.mjs)).
The module FX with a chooser row (`MODULES` in `dsp_loader.py`) as packages. The
figures are each module's own: cycles per sample and instance with their kind
(executed worst cases for E-Verb and AIR CHORUS, static bounds, modeled, for the rest),
the extent of its r7 block and the Y words it reads:

```sh
ELEKLOADER_DSP_ASM=/path/to/dsp_asm python3 -B sdk/machines/octatrack/elekloader/build_core.py \
  --stock /private/OCTATRACK_OS1.40C.bin --upstream /private/pinned-elekloader \
  --output /private/NEW-dsp-base --dsp-loader
# The site publishes these from source (npm run octatrack:module-packages: public/octatrack-modules, the figures in
# src/engine/assets/octatrack-module-packages.json); the same commands by hand:
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:everb \
  --slots fx2 --cycles 382 --cycles-kind executed --state 132 --buffer 16384 -o /private/everb.mwrm
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:miniverb \
  --slots fx2 --cycles 411 --cycles-kind modeled --state 64 --buffer 15870 -o /private/miniverb.mwrm
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:tapehead \
  --slots both --cycles 295 --cycles-kind modeled --state 54 -o /private/tapehead.mwrm
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:airwindows-chorus \
  --slots fx2 --cycles 395 --cycles-kind executed --state 132 --buffer 16384 -o /private/airwindows-chorus.mwrm
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:spectrum \
  --slots fx1 --cycles 262 --cycles-kind modeled --state 120 -o /private/spectrum.mwrm
python3 -B sdk/runtime/loader/build.py --dsp src/engine/assets/dsp-packages.json:modulation \
  --slots fx1 --cycles 354 --cycles-kind modeled --state 112 --buffer 2048 -o /private/modulation.mwrm
# TAPE ECHO runs on the ColdFire: its own units and two detours from its Octabam manifest, beside a
# five-word DSP stub, pinned to effect 15 (its C names it). Holds stock bytes: private.
python3 -B sdk/runtime/loader/build.py --octabam tapeecho --stock /private/OCTATRACK_OS1.40C.bin \
  --upstream /private/pinned-elekloader --dsp src/engine/assets/dsp-packages.json:tapeecho \
  --slots fx2 --cycles 4 --cycles-kind modeled --state 1 --pinned -o /private/tapeecho.mwrm
# EUCLID: its sequencer on the ColdFire (three detours), its filter on the DSP, pinned to 29; its page uses
# the base's shared wide dial (fxpage.s) for STEPS, PULSE and ROT.
python3 -B sdk/runtime/loader/build.py --octabam euclid --stock /private/OCTATRACK_OS1.40C.bin \
  --upstream /private/pinned-elekloader --dsp src/engine/assets/dsp-packages.json:euclid \
  --slots both --cycles 143 --cycles-kind executed --state 64 --pinned -o /private/euclid.mwrm
# Published (owner decision, 14 Oct 2026): TAPE ECHO, EUCLID and Play Modes with --standalone instead of --stock,
# from their reviewed module-adapters/standalone-recipes.json; their stock-coinciding runs become copies the base
# takes from its own running stock. npm run octatrack:module-packages builds them so.
python3 -B sdk/runtime/loader/build.py --octabam tapeecho --standalone \
  --upstream ~/.cache/modwerk-upstream/elekloader --dsp src/engine/assets/dsp-packages.json:tapeecho \
  --slots fx2 --cycles 4 --cycles-kind modeled --state 1 --pinned -o tapeecho.mwrm
```

### Runtime compatibility and the card builder

USB module sets use the on-demand arena above; the loader-free card builder
uses unlisted stock effects as code donors. Keep their compatibility decisions
separate. The card builder's Analog BD companion list and harvested P runs do
not describe the runtime arena. USB eligibility starts with the published
runtime-package manifest, then the base's actual site, state, buffer, code and
cycle admission. Installing a set does not promise that every effect can run on
every slot at once: package words stay in ColdFire memory and take DSP P space
only while a core needs the effect, but the allocator charges every active
instance, stock slots included, against its core's allowance, so a set whose
code fits can still be refused at activation. A baked card placement refusal
is not a USB on-demand incompatibility. Capacity changes with the receiver and
saved-id table: quote any figure with its build identity and see
[the migration record](../../../../docs/OCTATRACK_ELEKLOADER_MIGRATION.md) for
the measured arena and allowances. Host placement and admission tests do not
establish chip timing or hardware qualification for a new source or base.

Some native combinations rely on shared implementations that separate runtime
packages cannot inherit:

- **Analog BD's DSP source engine is a separate integration.** Its manifest
  declares the ColdFire machine/control units, while native `ab_image.py`
  supplies both DSP engines, their X tables, the source seam and the preserved
  stock helper. A `--octabam analog-bassdrum` package compiling the manifest
  units alone is not a complete port. A card-layout refusal for a large effect
  beside Analog BD (no contiguous opening on either core) is no evidence about a
  future USB pair, which first needs a reviewed runtime DSP-source, tenant,
  relocation and cycle contract.
- **Shared ColdFire sites need one runtime owner.** Analog BD, VECTOR and POLY8
  overlap at machine chooser/validator sites, and POLY8 and Repitch share a
  module-owned site. Native composition's shared-owner handling does not make two
  independently installed packages compatible: port and verify the ownership
  before offering the combination, and keep the collision checks. Paused stacks
  and registers are not the only lifetime roots: live UI layers, derived
  key/encoder callbacks and page/widget state may retain package pointers.
  Prove they retire, including cached/uncached aliases, before unpublishing or
  reclaiming an image; an unresolved root keeps admission off.
- **Hooked DSP effects need their full resource contract.** Sidechain Compressor
  needs resident cross-core taps, stock COMPRESSOR hooks and the tail of one
  FX2 buffer per core (see the measured inventory and planned restricted-buffer
  admission in the migration record). Output Matrix's stock DSP hooks likewise
  need loader support. A free effect id or a successful ColdFire link proves
  neither layout.

### The envelopes' tempo

Stock's AMP envelope (with SYNC on) and the FILTER's envelope take their rate from halfword 31 of the track record, the
tempo times 24. Every tempo-synced effect on the track reads the same halfword, so a module could not give the
envelopes other times without moving those effects off the tempo. On this base the envelopes read halfword 1:

- **The DSP** (`ENVELOPE_READS` in `dsp_loader.py`): five words on each core read halfword 1 instead of 31, at stock's
  cost. The FILTER's is changed in the unpacked RAM copy, so its package's proofs stay stock's.
- **The ColdFire** (`envelope_tempo.s`): halfword 1 is HOLD, which no stock DSP code reads; Master Thru's engine does, on
  the master (AMP slot 1, the A/B pair's VOL), and gives T8 its own halfword 1 back through `ot_envelope_tempo` every
  frame. Stock, FM Synth and CX-OSC use it
  while the record is built, before it is sent, so the base puts the tempo there only for the transfer: from `dl_state3`,
  right before stock sends the eight records, until the start of state 6, right after. LFO View reads the sent record from
  the UI task: a live HOLD value drawn during a transfer can show the tempo for one draw.

A module changes one track's envelope times through the table `ot_envelope_tempo` ([HOOKS.md](../HOOKS.md)). Without a
word there a track's envelopes run at its halfword 31, as in stock.

### Diagnostics log

`diag.c` keeps what the unit did in battery RAM (0x100fc000, below `fxmap.c`'s map), so the power cycle a freeze
needs keeps it: every five minutes the CPU's and each core's mean and peak and how long it played, and incidents
(each start; the CPU at 90 % or more for a second, not in the first minute; the UI tick standing still five seconds
while frames run, seen from `dl_frame` in the frame interrupt, with its length once it moves again; a crash or DSP
stall since the last start) with each track's machine bytes, the effect each slot runs, transport, tempo, stock's top
input layer and the last 16 keys. Layout in `diag.h`; a new layout needs a new `DIAG_VERSION`. LOG (0xC1, bRequest 37,
wValue the page, 244 bytes) reads it; the site uploads it only with diagnostics consent
(`src/engine/elekloader/device-log.ts`). On development bases `npm run device -- diaglog` prints it and
`freezetest:N` holds the UI tick N seconds (1-10) to try a freeze. Vendor requests 31-36 are taken (saved-set
export 31-33, volatile journal 34-36, which refuses anything else there), up to 44 too: check `ep0.c` first.

### Boot guard

`modset.c` keeps a small record in battery RAM (0x100ffb00, after the stall record) from the power-on restore's first
install until it has run ten seconds with frames moving and no crash or stall recorded. A crash (`crash.c` restarts at
once) or a DSP stall in that time leaves the record armed, and the next start leaves out the package it was installing,
at every start until the card's set changes (result 10 in the self-test record's `saved`, popup `<NAME> LEFT OUT`,
refusal 0x100 in the log's set record). With no package to blame, or on the second start in a row that never settled
with nothing recorded, that start installs nothing (result 11, MODULES HELD, 0x101) and the next tries the whole set.
Another base ignores the record. On development bases `npm run device -- guardtest` (or `guardtest:0`) arms it as a
crash in the restore would, blaming the set's first module (or none), so a RAM boot shows what a tester's next start would.

A saved-set file the restore cannot open, or any of whose reads fails, is unreadable, not absent (stock's open gives -12
for a missing file and -10 for an empty one; any other failure counts as unreadable). The start reports DAMAGED (5), and
the next save writes every such file before it counts as saved, so what it held never comes back over a newer Keep. A
header that is not whole is never trusted for its generation: a write cut short inside it mixes new bytes with old.
`test_modset_card.c` cuts the power before every stock file call of a save and fails reads.

### The base's version

A base has a version for people, `major.minor` or `major.minor.patch`, in [`base-version.json`](base-version.json)
(0.7 is the first). A patch of 0 is left out, so 0.7 is not 0.7.0. `build_core.py` builds it into the base, whose status page says it in its title (`MODWERK BASE 0.7`).
`npm run octatrack:base -- --write` records the version's identities, one per USB Audio layout, in
[`base-versions.json`](../base-versions.json), from which the site names the base a unit reports; a base from before
versions, or a development build, keeps the start of its identity. Raise the number for every base that is published:
the patch one for an update (0.7 to 0.7.1), the minor or major one only when the owner says so. The build refuses a
version that `origin/main` already has with other contents. The identity stays what packages, saved sets and USB check.

### Modules on and off

PROJ > MODWERK > MODULES (`status.c`) lists every installed module by name with ON or OFF, and YES switches the one
under the cursor at once. The page only asks; the engine task switches at its next service (`modset.c`), with the unit
stopped and no host session open:

- **Off** unloads the module through the loader with the same empty package a host's removal sends, so a module a track
  runs is refused (`IN USE ON A TRACK`) and nothing changes. Its package moves from the set to the shelf.
- **On** installs the shelved package as the power-on restore installs one, and it joins the set again.

The set therefore still names exactly what runs, and every identity a host checks (the live set's digest, a sync's
baseline) holds without a rule for modules that are off. The shelf is saved in the same file, after the set's sectors:
a set with a shelf is version 2 and is whole only with a whole shelf of its own generation behind it, so a write cut
short falls back to the other file's older set and shelf (`sdk/tests/runtime_card_shelf.c` cuts the power before every
sector). The shelf takes its room from the set's. After a base update the set the last base saved restores but for the modules linked to that base (`base_bound[]`, modset.c: the unit says `SYNC FOR ALL MODULES`, and a sync installs the ones built for this base); its shelf is dropped, since it may hold one of them. A host
that installs a module that is off switches it on; one that removes it takes it off the shelf. PROJ held at power-on
skips the set and keeps the shelf. A start that did not load the card's whole set refuses a switch (saving its smaller
set would lose the rest): `RESTART FIRST` after a skipped or held start, or one the boot guard left a module out of;
`SYNC ON THE SITE FIRST` after a base update that left a module out, a damaged file or a module that failed to load. A module that is off
is not missing: MISSING marks it (OFF) and YES switches every one on; it opens for one only after a project load, not
right after the player switched it off, and its track says `<NAME> IS OFF`. Switching off a module another Part names
says where (`USED IN C SAVED PART 2 T5`).

A host reads the shelf with OFF (0xC1, bRequest 40, wValue the first entry, wLength 288): `MWO`, the entries in the
reply, the count of all, then 56 bytes a module, an INVENTORY entry and its package's SHA-256, 5 a page. The site lists
those modules as switched off. A sync leaves the ones its set has as they are and removes the others with the
removal package any module gets (`sdk/tests/runtime_card_guard.c`: the loader takes one for a module that is not running).

Before a sync sends anything the site asks IN USE (0xC1, bRequest 44, feature bit 14, [`in_use.h`](in_use.h)) where
each module it removes or replaces is in use: current-Part effect slots, a removed machine's Part copies, an open page.
The engine answers with the refusal's own checks, so it names what refusal 7 (or 11) would; BUSY during a transaction.

### Status page

`status.s` also gates stock's time-stretch helper task (`mw_ts_gate`): it skips a track whose TSTR is OFF, since only
time-stretch reads its splice search and only BEAT reads its transient markers.

`status.s` also shortens stock's delay routine (`mw_delay_read0`, `mw_delay_read`, `mw_delay_idle`). Stock reads,
filters, mixes and writes back all eight tracks' delay rings every frame, whatever their FX2 and however silent the
ring; nearly all of its time is the ring transfers. Once a track's taps and filter state have stayed within 2,048
counts of zero (-120 dBFS) with its send gain at zero for 16,384 frames in a row (no DELAY on the track, or a DELAY
whose echoes have died), its read and write are left out and only the dry gain is applied, as stock ramps it. Stock's
filter never comes back to exact zero after a send, so this drops a residue below -120 dBFS rather than being
bit-identical. A send that opens starts from silent taps. A module that takes the routine's seam before it (Tape Echo,
`0x4000361a`) restarts the count. A pick holds no room for quiet delays that a scene may open later (owner, 25 December 2026); the predicted brake adds 8 % for them (`RESERVE_MARGIN` in `status.c`), since such a scene takes the whole saving back from the next frame. The A/B harness and the unit figures are in `delay-harness/`.

`status.s` also replaces stock's recorder control-record update (`mw_rec_update`, `0x4000432c`), which a recording
track runs about 1.5 times a frame: it writes the two CS1 fields it reads (`[r+300]`, `[r+308]`) only when their value
changes, and reads them under stock's own interrupt mask, so CS1, the 44-byte records and the registers end as stock
leaves them (Bryan T's idea). The A/B harness is in `rec-harness/`.

`machine_registry.c` rests the module of a machine no track of the project uses (the loader asks it through
`modwerk_machine_in_use`, events.json's judged `ot_machines`): its handlers leave the hooks that rest and its detours
marked `rests` hold stock's bytes, so an installed machine nobody plays costs the frame interrupt nothing of its own.
The machine map's scan (every two seconds, at once after a change) reads every Part of the project, working and saved,
so pattern, Part and bank changes never need a wake; a module rests after two scans in a row find none of its tracks,
never on a scan taken while a project loads, and every machine stays awake for two scans after the set changes. A pick
of a resting machine wakes it before the pick commits and is judged with its wake on top (the frame cost table's, else
`mw_wake_mille`, 3 % of a frame), for its hooks coming back into the frame; a track that names one without a pick renders stock's silent source
and starts no voice until the next UI tick wakes it. A RENDER_FLEX machine never rests. The module of a DSP effect rests the same way while no slot of the project names its effect id (fxmap.c's
map of every bank's Parts) and no live slot runs it;  judges a pick of it with the same
margin and wakes it before stock writes the pick.

`status.c` also keeps the longest frame interrupt of each half second (`mw_frame_window`), over the last four seconds (the larger of that and the last full playing window across STOP and PLAY), and every module pick is judged by it against `mw_frame_line`, where the guard starts to drop renders, with the pick's measured cost from the set's frame cost table (MWMS v2) on top: its first on the Part, a further one by its each. Stopped or light, the figure is at least `mw_stock_reserve` with the Part's modules booked on top, so modules never take the room a full stock Part needs. The box after a pick shows it in its CPU row.

`status.c` measures, all the time, the ColdFire's load (main's idle spin, timed on DTIM3, `status.s`), each
DSP core's mean and peak load (core 0's own idle count, core 1's counted wait for core 0, `dsp_receiver.asm`),
each core's code arena, the delay-buffer blocks and the module pool. CUE + PROJ shows it as a dialog (NO closes it),
and so does PROJ > MODWERK > STATUS: MODWERK BASE and its version over five rows, each with its bar: CPU, DSP T1-4 and
DSP T5-8 (each DSP chip's time by its tracks, measured, with the recent peak; tracks 1-4 run on core 1, tracks 5-8 on
core 0), then MEM T1-4 and MEM T5-8 (DSP memory per chip, the fuller of what admission books and its code memory: what says
DSP MEMORY FULL first); `npm run device -- stats` prints it from the loader report on development
bases. PROJ > MODWERK is a fifth root category (Octabam's MAINMENU.md: the root window is five rows tall, stock fills
four; `build_core.py` copies the four stock rows and appends it, with its icon and list): MODULES last ("Modules on
and off" above), and before it STATUS, MODULE COST (each
installed module's share of each core's frame from its own cycle figure, `~` when that is 7/4 of an emulator claim:
the meters see only each core's sum), MISSING (each module a project names but no installed module serves, with where
it is named first: the current bank, then the others, a working Part before a saved copy, `BANK A SAVED PART 2 T5`;
its slots show NONE's page renamed MISSING, `MISS` in the footer; since 0.7.3 also each machine the project uses that
no installed machine serves, from `machine_registry.c`'s machine map: a Part names a machine only by its signature, so
the map keeps each one's module and name, in battery RAM at `0x100ffd40` and in project.work as `#MODWERK_MC=` lines
beside the effects' `#MODWERK_FX=`; its track then says `MISSING POLY8` or `POLY8 IS OFF`) and SELF TEST. SYSTEM stays stock.
Each page is a level of the menu, as stock's are (base 0.8.2; before, a row closed the menu and NO left it): the menu
stays open under the page, so NO, and LEFT or RIGHT (on STATUS, which has no list, any arrow), close the page back to
the MODWERK list with the cursor on the row that opened it. YES on a page that closes closes the menu with it, as before.
Any other key or knob closes the page and goes on to the menu as to stock's, so PROJ closes the menu. SELF TEST still
closes the menu as it starts (it plays the pattern), and its NO stops the test. A DSP core's load is its idle passes times their calibrated cycles (20.0 on core 0, 14.5 on core 1)
of a 72,520-cycle frame; recalibrate with `build_core.py --dsp-burn 1000` (core 0) or `-1000` (core 1).


**Optimising a DSP effect.** `dspbench/` compares two builds of an effect on the dsp56300 emulator core,
called with stock's convention: bit-identical output under knob automation and every split position, and the
instructions each executes. No stock image or Octabam tooling; build line in `dspbench.cpp`. Chip cycles come
from the unit's status meters, since a displacement or two-word operand costs the chip more than the emulator
counts.

Before changing anything here, read the [hardware traps](../../../../docs/OCTATRACK_HARDWARE_TRAPS.md)
found on the owner's MKII (EP0 sizes, RAM boot, key injection, eDMA alignment).

## USB vendor interface

The base owns the USB configuration responder, the unknown-request tail and
the USB ISR's transfer, bus-reset and session-end paths: Elekloader cannot
share a stock site between packages, and a descriptor change needs a base
install anyway. [`usb_base.py`](usb_base.py) generates 41-byte configurations
(stock mass storage, byte for byte USB MIDI's, plus an endpoint-free vendor
interface, class `ff/4d/01`), the two length clamps and the shims. Every
replaced or skipped stock span is hash-guarded against your firmware. USB
MIDI and USB Audio are base-owned features in the beta composite configuration
(`base_usb_functions.py`); modules cannot patch those sites separately. The
shared MIDI receiver lives in [`usbmidi_rx.s`](usbmidi_rx.s), beside its upstream MIT licence.
Both reset/session-end paths retire its old session before continuing to the
audio/stock handler, and SET_CONFIGURATION flushes EP2 before rewriting its
queue heads. The file stays as imported: `receiver_source` in
`base_usb_functions.py` adds, at guarded seams, the base's four changes to it:

- **DIN clock wins.** While DIN clock runs (the UART's last `0xF8` stamp is under the
  clock handler's 167 ms resync gap old), USB clock, transport and song position
  are dropped, so the two clocks never add up to double the tempo.
- **USB ticks that wait share their time** (`CLOCK_SHARE`). Stock's clock handler reads
  the time between two ticks from one word, once the MIDI task gets to it. On a busy unit
  two ticks in one packet each read 0, and the tempo jumped. Its read at `0x40005a5e` now
  gets the waiting USB ticks' share. DIN's ticks are read as on stock.
- **A USB message keeps DIN's running status** (`DIN_STATE`). Both inputs feed one
  stock FIFO and framer, which keeps one running status, one "second data byte
  pending" flag and a half-received message at its buffer's write index. A USB
  channel or system common event is framed on its own, DIN's state saved before
  and put back after, so a DAW's USB program change between a DIN sender's
  running-status notes no longer turns DIN's later data bytes into program
  changes (pattern changes). A DIN SysEx the event cuts is dropped whole.
  `sdk/tests/test_usb_midi_shared_framer.py` runs the built receiver against a
  model of the framer's state.
- **USB MIDI rests in DISK MODE** (`DISK_HOLD`, called from `ep0.c`'s tick). Stock's
  dormant USB MIDI buffers (the encoder's packet at `0x4ecc8000`, the receive dTD
  at `0x4ecc9000`) lie inside DISK MODE's read buffer at `0x4ecb8000`. While DISK MODE
  is open the sender stays busy, EP2 is flushed and the receiver is not primed, and
  what queued meanwhile is dropped at the end. `usbmidi_up` is left alone: the
  attach watchdog reads it as "configured". `mw_usb_midi_disk_holds` counts holds.

Not yet on a unit: whether Modwerk's base shows the torn blocks (a computer reading one large file
several times in 1 MB uncached requests, playing with CLOCK SEND on, and comparing each 64 KB block
across the reads), the running-status case with a DAW on USB and a sender on DIN, and USB clock into a busy unit.
The legacy card module retains its own earlier source until its
separate, versioned update; a base fix does not update that card download.

The private builder also accepts `--usb-audio 'USB AUDIO OUT TRACKS POST'`.
Only that layout uses the already imported selected-layout audio/descriptor
source; the other five retain their original source. `usb_post.py` reads
core 0's X:0x6c00 quarter-sine table from verified local 1.40C. The package
omits it through a named `usb-post-xlv` fill: unlike 24-bit DSP code, these
256 words become 32-bit big-endian ColdFire data. The browser uses the same
bounded recipe, shared with the card composer's gain-table validation.
Never ship literal reconstructed table words or rely on a raw-byte scan to
recognize an expanded encoding. This does not add runtime settings or
admit the USB Audio catalogue module to USB sync. POST still needs its own
signal/ramp/scene, EMAC preservation, timing and physical qualification.

For offline development, raw `build_core.py --usb-audio-profiles` source-links
all six outputs plus audio-off in one base. It requires `--dsp-loader`,
`--usb-midi` and an explicit `--usb-audio` initial layout, and refuses development
mode or controller admission. The generated package uses the same named POST
fill even when another layout starts active. All inputs are fingerprinted;
generated sources, packages and images stay private. This flag is deliberately
absent from the public base/export CLI.

The [profile adapter](../module-adapters/usb-audio-profiles/profiles.py) gives
the six producers one shared ring/sum and one set of hooks, while preserving
POST history across other layouts/off. Immutable 512-byte descriptor slots
stay within pages. Its internal detached-only function changes the incoming
bounded host state and selected profile under the IRQ mask. It has no host
settings command, transition authorization/recovery lease, EP0 retirement,
profile inventory or Keep/Undo/persistence transaction. Do not admit a USB Audio
catalogue module on the strength of this staging seam.

The detached commit also refuses pending EP0 prime/flush/status/completion,
SETUP, stock non-idle/awaited-OUT state and the old POST clock SET latch.
Stopping USB does not itself retire those: an emulated clock SET with no data
still held EP0 OUT after unplug, and the earlier stager accepted it. The guard
leaves it intact until normal control handling cancels it. This is only a
refusal fence. Cached vendor results, ownership, a deliberate drain/acknowledgement
and MSC/disk-mode admission still need the engine-owned transition policy.
See [EP0 staging evidence](../evidence/usb-profile-ep0-fence-20261021.json).

The six USB handler dispatchers preserve their entry registers and CCR (an earlier
lookup changed flags: see the evidence below). The maintained profile probe
checks the actual PEA continuation, all 1,344 selected handler-entry contexts,
and a skipped-SR-restoration control. These captures replace dormant continuations
only after USB checks finish; they do not establish real ISR timing or host recovery.
See [dispatcher context evidence](../evidence/usb-profile-dispatch-context-20261021.json).

In the shared base adapter, the high-speed twenty-channel packet watermark trails
the raw track counter by one block, because MAIN/CUE land later. Its startup
clear also covers the earlier reader cursor and future master-CUE gap. The
unchanged raw counter still drives producers. The same reader error also
reproduces in the earlier ordinary base with synthetic counters, so ordinary
base builds now use the guard too. The bounded first-frame cost, real DSP
pairing and audio remain hardware qualification gaps. The card module retains
its earlier source; a base fix does not change that approved download.

Run `scripts/verify-octatrack-usb-profiles.py --build <private-initial-POST-build>
--emulator <isolated-ot_emu> --reference-builds <seven-separate-native-builds>
--output <new-private-directory>` for exact-identity offline descriptor,
detached-stage, MIDI/storage, packet-readiness/counter-wrap, bounded startup
clear and poisoned-stream checks at both speeds. It checks native image hashes
and reference layouts before launch, and IDENTIFY before fixture writes.
Only the frame-free phase substitutes a dormant ISR epilogue with a C return;
the streaming phase uses automatic synthetic frames without code patches.
See [scoped results](../evidence/usb-profile-source-staging-20261021.json).
For only the compiled ordinary twenty-channel reader/startup regression, use
`--ordinary` without reference builds. [Readiness evidence](../evidence/usb-base-readiness-20261021.json)
keeps the earlier counterexample and physical qualification gaps explicit.

`scripts/verify-octatrack-usb-reconnect.py` runs four unplug/replug cycles and a
bus reset against a private source-linked base in `ot_emu`. Its negative
control must show stale clocks and an EP2 IN prime before reconfiguration;
the candidate must show neither. It is endpoint-lifecycle evidence, not an
audio-quality or host-driver test. On the twenty-channel base, add
`--audio-interface 5` to check that audio resets to alternate setting zero
and reopens EP3 with whole sample frames alongside MIDI. Complete an IDENTIFY transfer after the
SET_CONFIGURATION status before calling a sender in the bench: stock primes
that status before its MIDI initialization body finishes.

[`ep0.c`](ep0.c) runs the [EP0 transport](../../../runtime/upload/README.md#ep0-vendor-transport-version-1)
in the USB ISR and its controller on the engine task:

- IDENTIFY and RESULT are answered from 256-byte-aligned uncached replies.
- A SUBMIT data stage is received into a descriptor of the base's own, with
  interrupt-on-complete, and only from stock's idle EP0 state (11, no awaited
  OUT descriptor); otherwise it is refused and the host retries. Stock's
  completion loop may take the completion bit, harmlessly in that state, but
  the completion raises the interrupt again and the poll at the start of the
  transfer path finishes it from the descriptor. Nothing spins on the host.
- A complete frame sends the status stage and posts a wake-up to the engine
  queue with the kernel's `post`, which stock's own USB ISR calls. Its first
  byte is `0xFF`; the engine ignores opcodes above 45 and returns to its
  receive, where the base's idle hook services the transport before the
  logger's.
- The controller's backend is the machine-neutral
  [runtime loader](../../../runtime/loader/README.md) (package ABI 3: code,
  data, bss, relocations, tick, draw, key and encoder hooks, and patches to
  stock code, with its safety rules). This
  folder's [`runtime.c`](runtime.c) is the Octatrack's glue: trampolines
  from the core's `ev_tick`, `ev_draw`, `ev_key` and `ev_enc`; ENTER and
  activation only while nothing plays or records (the logger's own check);
  module code and data on the uncached alias; instruction and branch cache
  invalidation with the OS's own CACR value (guarded); the patchable range
  (the stock image's RAM copy minus the bootloader copy); and the paused-task
  scan over the kernel's eleven measured tasks. A bus reset, session end
  or 10 s without any request from the host during an upload or trial
  (`modwerk_ep0_tick` on `ev_tick`) becomes the controller's disconnect.
  [`examples/hello.c`](examples/hello.c) is Elekloader's hello-marker as a
  runtime module: a square in the screen's top-right corner, with key presses
  and encoder turns counted in DIAG's value.

`verify_vendor_usb.py` checks a build in the emulator with Octabam's USB
bench, at both speeds: configurations, IDENTIFY's exact bytes and refusals,
a HELLO through the data stage, engine and RESULT, a refused ENTER,
duplicate and short submissions, the session surviving a bus reset, and mass
storage. [`verify-octatrack-vendor-client.mjs`](../../../../scripts/verify-octatrack-vendor-client.mjs) runs the browser's `UsbVendorTransport`
and `UploadSession` against the same build: it loads, trials and accepts a
test module, replaces and rolls it back, removes it, and resets the bus
mid-staging, reading the module's effect through the bench's `call`. Decode the built MAIN with
Elekloader's `formats.parse(..., device)` and run, for example in the Docker
toolchain image that builds `ot_emu` (it has Node 24):

```sh
ot_emu --image /private/MAIN.raw --usb-host /tmp/ot-usb.sock --ms 300000 &
python3 -B sdk/machines/octatrack/elekloader/verify_vendor_usb.py /tmp/ot-usb.sock \
  --proofs /private/NEW-core-output/proofs.json
```

Restart the emulator before `node scripts/verify-octatrack-vendor-client.mjs SOCKET PROOFS_JSON`.
This is emulator protocol evidence only: no host OS driver, WebUSB claim,
cache behaviour, timing or hardware. Stock firmware fails the first check.

### Hardware run

The emulator cannot show cache behaviour, real USB timing or WebUSB claiming;
only the unit can. Whether to flash this unqualified base is the owner's call.
Keep your normal build and the stock `.syx` at hand; a base that does not boot
is recovered from the Startup Menu over DIN MIDI.

1. Build with `build_core.py` (above) and install `NOT_FLASH_CANDIDATE.syx`
   or `.bin` the way you install any test OS.
2. Leave USB disk mode, stop playback and recording, and connect USB.
3. Run `npm run dev` and open `http://localhost:5173/src/dev/octatrack-usb.html`
   in Chrome. **Run lifecycle** claims only the vendor interface, loads a
   test module, replaces and rolls it back, removes it, and reads each
   effect back through the base's read-only DIAG request. The slot is empty
   afterwards; **Read DIAG** shows the counters at any time. From the
   terminal instead, start `usb_bridge.py` (see its header) and run
   `npm run device -- lifecycle`; `status`, `try MODULE.mwrm [--accept]` and
   `remove` work the same way ([`scripts/device.mjs`](../../../../scripts/device.mjs)).
4. Record the page log, then play a project briefly and confirm audio,
   sequencing and the card still behave. Reinstall your normal build.

### RAM boot (development bases)

A base built with RAM boot (`usbtest7` on) runs another base without
writing flash: `npm run device -- boot BUILD_DIR` sends `BUILD_DIR/MAIN.raw`
(written by `build_core.py`), the unit restarts into it from RAM, and the
command waits until IDENTIFY reports that build's `configurationHash`. A
power cycle boots the flashed base again. Stop playback and recording first;
the restart is a reboot.

The base accepts only an OS image (entry word, at most 1.5 MiB; 1.25 MiB on
bases before 13 November 2026, which a released base must still fit) carrying
NOR's own bootstrap version, because an image with another version would
reprogram the bootstrap at its entry. It stages the image in its own
reserve, arms a one-shot mailbox, and half a second later quiesces as OS
UPGRADE does, parks both DSP cores and soft-resets. The gate at the OS entry
(`boot.s`) spends the mailbox, rechecks size, entry word, bootstrap version
and hash, and copies the image over `0x40000400`; anything else boots the
flashed base. Ported from Octabam's REMIX SWITCH (PR #655 at `879cecb`,
MIT); the DSP park is its source unchanged. Any host on the vendor interface
can trigger it without a confirmation on the unit: development only.

Before the soft reset the base stops the USB controller (USBCMD.RS = 0, about
50 ms for the host to see an unplug), then resets it (USBCMD.RST, a bounded
wait for it to clear). A soft reset leaves the controller configured from the
old session; with RS alone about 5 of 16 RAM boots still came back with no USB
(22 November 2026). The reset is not yet measured on a unit: compare
`scripts/octatrack-bootsoak.mjs` runs on a twin with and without it, and count
"no USB, unit running" apart from boots that hang.

### Updating the base over USB (flash.c)

The card is for the first install only. A base writes its own container to
NOR when a host asks, with stock's OS UPGRADE routines (the sector erase and
256-byte page program at `0x40020628` / `0x400206f4` and the sector table at
`0x400a95c0` in 1.40C), so a later base reaches the unit without the card:

1. The host RAM-boots the new base (`boot DIR`): the trial. The unit must come
   back on it over USB; a power cycle returns to the flashed base when it does not.
2. The host stages the new base's plain ELEK container (the `.bin` deciphered,
   `NOT_FLASH_CANDIDATE.bin` → `formats.parse(...).container`) with that running
   base: `npm run device -- flash DIR`, or the site's **Update over USB** in the
   base dialog (`OctatrackLink.updateBase`). Verify checks the container's format
   and section sum. Commit copies it aside, depacks it into the RAM boot stage
   with a bounded decoder (the kit's codec in C) and refuses unless the result is
   an OS entry carrying NOR's bootstrap version, stock's bootloader copy byte for
   byte and the running base's own packed `.run` stream: **a base writes only
   itself**, so nothing reaches NOR that did not boot and answer on this unit.
   Both are compared by SHA-256, never with the running RAM, which stock rewrites
   once started: the copy with stock 1.40C's digest, the stream with the digest
   `.boot` takes right after unpacking it (`modwerk_flash_snapshot`).
   Then the write, into one of **two slots** (below), and the reply. **At most
   one restart per update:** this base writes itself while it runs on (no
   quiesce: stock's routines mask only their command writes and the OS runs
   from RAM), with its own screen on the unit (BASE UPDATE, a bar, the panel held
   until it is saved: `status.c`'s transfer screens) and BASE SAVED after; the next start is from the new slot.
3. A unit already on two slots gets the same trial, then the new base writes
   itself into the spare slot. The running base can still write the new base's
   container there, but the site no longer asks for it (two-slot document below):
   it makes only the checks that keep the bootloader safe (entry, bootstrap
   version, stock's bootloader copy), writes under OS UPGRADE's quiesce and
   stock's upgrade screen, and accept restarts the
   unit half a second on, as a RAM boot does but with no mailbox: Elektron's
   bootloader starts our boot stub, which starts the new slot. The host checks
   IDENTIFY. A base never takes another base's container on a unit with one copy.

**Two slots** ([docs/OCTATRACK_TWO_SLOT_BASE.md](../../../../docs/OCTATRACK_TWO_SLOT_BASE.md),
`slots.h`): a boot stub at `0x4000` (`stub.s`, `stub.c`, built by `build_stub.py`
into `stub_body.c`) starts the newest whole slot of A (`0x10000`) and B
(`0x100000`), or the other one after an unconfirmed slot failed to start twice
(UPDATE UNDONE on the unit; SLOTS, vendor request 39, tells the site). A base
confirms its slot 15 s after starting from it (BASE UPDATED); a slot another base
wrote also waits for a computer's USB contact. A write goes only into the slot
the unit can lose, its record page last, so a power cut or USB dropout at any
point leaves a base that starts. A unit with one copy (the card's install) is
converted on its first update: its base copied to B and confirmed, the stub's
sector, then the new base into A. That sector is the one moment, once per unit
and under a second, when a cut still needs the startup menu. Flash with neither
layout is refused (refusal 108).

A verify that still fails after the second write answers `uncertain` and leaves
the unit running from RAM for another try (the self-test record's `refusal`
reads 100 + flash.h's reason). The site (`OctatrackLink.writeBase`) writes
again after a failed verify or a lost reply, reopening the unit first so its
connect rolls the lost session back, until the unit comes back on the new base
from NOR: a repeat writes nothing when the slot the stub starts next already
holds it. Two rules keep any update from bricking a unit: nothing writes below
`0x4000`, where Elektron's bootloader and its FUNC startup menu (MIDI UPGRADE,
the recovery) live, and once a write may have started, the site never shows an
error that invites switching the unit off. A base without the capability
(feature bit 8 of CAPABILITIES) still needs the card once. Host check:
`test_flash.c` (NOR modelled as clearing bits only, a power cut after every
operation); `check_stub.py` runs the stub with the bootloader's own code from
your OS file in Unicorn. Stock's routines, its screen, the quiesce and the
restart are hardware-only.

`build_ports.py` prepares independent source ports with the same pinned SDK
and its native source checker. It registers the internal USB MIDI dependency
from `platform/usb-midi` without copying it into `modules/` or changing the
imported SDK. USB Audio carries that implementation through its existing
override. The converter's guarded device-descriptor clone preserves the
protected bootloader bytes. These are static source ports; the upload
controller cannot yet execute them as runtime modules.

```sh
python3 -B sdk/machines/octatrack/elekloader/build_ports.py \
  --stock /private/OCTATRACK_OS1.40C.bin \
  --upstream /private/pinned-elekloader \
  --core /private/NEW-core-output/package/core-1.0.0-modwerk-dev.1.elemod \
  --module usb-midi --module usb-audio-out-tracks-main-cue --module cc-map \
  --output /private/NEW-source-ports
```

The private `source-proofs.json` pins the core, stock, recipe and source
inputs, and records each actual source comparison/refusal. A partially emitted
package is a failed port. The helper also refuses table insertions that the
pinned converter and its checker both handle incorrectly as appends, including
Mute Modes' PERSONALIZE row. A matching build from two implementations must
not conceal that unsupported contract.

Pass the source-checked packages and core to the TypeScript verifier above,
optionally with `--pairs` or `--combined` to compare combinations. It checks
saved full-file hashes against the independent native builder. No source
comparison or byte parity establishes boot, audio, live sampling, host or
hardware safety. Keep all generated source, packages, images and reports
outside Git and retain failures alongside later results.

The source recipe is GPL-3.0-or-later. The pinned upstream core assembly is
GPL-2.0-or-later; it is copied only into the private generated source, with
its existing notices preserved. See the repository licence inventory for
the imported source and tooling.
