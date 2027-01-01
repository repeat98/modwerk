# Digitakt II base source

This base started with irpina’s Elekloader core and toonst’s core-dt2 1.1 additions.
[Original files, contributors and Modwerk changes](../../../imports/ELEKLOADER.md#cores)

Modwerk's base for Digitakt II OS 1.17 runs on Modwerk's own core, written to the interface and saved formats of
core-dt2 1.1 ([Elekloader PR #221](https://github.com/elekloader/elekloader/pull/221) at `0df8409`), so every mod built
for that core links unchanged. `core/` (`core.s`, `settings.s`, `fast.s`, GPL-2.0-or-later) is the hook bus: the boot
copier, `ev_tick`, `ev_draw`, `ev_key`, `ev_enc`, `ev_settings` with `core_additem`, and the `.fast` copy; the same
`core.s` builds the Rytm MKII and Model:Cycles bases, each recipe's defsyms setting its addresses and switches.
`core-dt2/` and `../include/digitakt-mk2/core.h` (GPL-2.0-or-later, 8 December 2026) hold the rest of the core: the
PERSONALIZE, frame and key-LED events, the value rows and the kit and project data store. The package keeps every
site, export, import and table of the base it replaced (`d7ec4d3c`); only internal symbols differ. The
[import record](../../../imports/core-dt2-source-0df8409.json) stays as history.
Modwerk's additional firmware bindings and hooks live under `modwerk/`.

Core 1.1 keeps the six events and every site of core 1.0 and adds, in new code after the old:

- `ev_frame_params`: each frame's per-track parameter values, before the stock modulators;
- `ev_key_leds`: the key-LED frame, before the stock views set theirs;
- `core_projdata` and `core_kitdata`: a mod's block in the project file's header gap and in each kit record, saved
  and loaded with the project, carried through the firmware's kit copies, and written only over zeros or core's own
  data;
- `core_addvalue` for PERSONALIZE and SETTINGS rows, and the LED setter for key-LED handlers.

The entries are proposed in [core-profile/interface.json](../../../digitakt-ii/core-profile/interface.json) (marked
`since` 1.1), with each new site's address, length and SHA-256 guard.

## Local base candidate

[base.json](base.json) stages the core and adds Modwerk's [sequencer and project hooks](modwerk/README.md), the proposed [final LED frame](modwerk/LED_FRAME.md) and the proposed [SLICE tests for added machines](modwerk/SLICES.md).
The recipe checks that the candidate keeps the id, version, target, sites, exports, imports, tables and contributions of
Modwerk 0.2.1 (`af1dd2ab`). This reference also covers the interfaces checked against `d7ec4d3c`.
It pins the same compiler and assembler as `sdk/build/Dockerfile`. To reproduce the local candidate, build with
that toolchain and your own stock OS file. The build uses [Modwerk's SDK](../../../firmware_builder/sdk/) and [codec](../../../firmware_codec/) from this repository:

```sh
npm run machine:base -- digitakt-ii --stock /private/Digitakt_II_OS1.17.syx --out /private/dt2-base
```

The next base starts with the original animation. With playback stopped, open
**SETTINGS > MODWERK > SETTINGS > BOOT ANIMATION**, highlight **MODWERK** for
[Spiral](../art/spiral.gif) or **ORIGINAL** to switch back, and press YES. NO backs out.
The choice applies at the next start across projects, even with no modules installed.

[The init task](base/intro.c) launches the normal intro after the +Drive mount and
preserves the OS's immediate skip signal. Only an exact eight-byte `MWB1MWON` record in
`/MODWERK/BOOT.MWB` in a marked folder selects Spiral. Holding SETTINGS from power-on
bypasses that read and the stored set. The OS schedules each scene and hands
the display back to the project. [Spiral](base/spiral.c) reads the load meter's free-running timer
to catch up if boot work delays a frame. The OLED and [panel](base/spiral-lights.h) use the same
cue. Only changed keys are sent, with no replay of missed flashes. The waves use the TRK highlight
for two ticks per key and leave the page dots alone. Before the normal key view starts, clear a light
with zero. The normal idle value 0x01 lights it red during the intro.
To change the artwork, run `python3 -B sdk/machines/digitakt-ii/tools/spiral.py` with Pillow, check the frame sequence against the new
original and test the boot on the unit. The build itself uses the [packed frames](base/spiral-data.h).

Core's kit data takes `KIT_ROOM` = 146 bytes after each kit record's end mark, so it ends where the [project archive](modwerk/README.md#phrase-continuation-and-project-archives) starts, 48 bytes before the end of each kit record. `sdk/tests/test_machine_base.py` refuses an overlap, and `store.s` refuses another room than the 146 bytes `store.c` is built for. The same test file runs the store on the host with the saved format's byte vectors (`core-dt2/tests/store-test.c`).

## Results

- The pinned base has 22 sites. See [base-binding.json](../base-binding.json) for its package hash and memory footprint.
- Claptom-music verified both persistence checks on E119. Save Project and a cold boot preserved SCF, LO, HI and the RNN melody. Standalone KIT Save and Load restored the saved bounds and melody. Digikit also verified the startup record update and kit recall. Image SHA-256 `d879c8c9769f91d079457e4e0d257d603bdaa8394d1214b9efbad993af816522`.
- Claptom-music verified that Create New reset SCF and octave bounds on B117. Image SHA-256 `5672391278216ee65c312a6eb1183d36acb2ac41f488b18527aab7fa47fdacd3`.
- With E120, the browser built and verified the base alone and the base with Track Names. The combined Perform Direct and Perform Levels build passed the site's builder and preflight under Node. The browser catalogue lists Track Names.
- With base `ea66a96f`, the site's builder and preflight under Node passed for the base alone, Track Names, and both Perform modules together.
- Claptom-music verified both persistence checks on E121 with base `ea66a96f` and Euclidean Scale. Save Project and a cold boot preserved the Scale settings and RNN melody. Standalone KIT Save and Load restored the saved bounds and melody after changes. Image SHA-256 `a31115727d74476e5403e29a5efe29aba1a8e0e8ddc7c18c2c0f8efc8b106db7`.

On QF17 with base `e88273ed`, Claptom-music verified that Chord Arp remained enabled on both test tracks and the checked trig locks survived Save Project and a power cycle. Digikit confirmed the startup archive update. Image SHA-256 `f8406f34dd18bed623db0d076062ac2ae2b1fe774b5525e6e6f48c5942f5f721`.

With base `e88273ed`, the site's builder and preflight under Node passed for the base alone, Track Names, both Perform modules together, and Mute Latch.

On QK17 with the same base and Euclidean Scale, Claptom-music verified that Save Project and a cold boot preserved SCF, LO, HI and the saved RNN melody. Standalone KIT Save and Load restored the saved bounds and melody after changes. Image SHA-256 `4a87420a08ff3be4f526dd80012807661b53908fa2a2e50c4d4e2dd3437f0441`.

On a base `e88273ed` image with Chord Arp, Euclidean Scale and Track Names, Claptom-music reported that Euclidean Scale kept its settings but Chord Arp's ARP came back OFF after Save Project and a power cycle. Core's kit data overlapped the project archive. Base `8650bb8a` differs from `e88273ed` in that one value (`KIT_ROOM`, one byte of the package); two isolated builds reproduced it.

On KR17 with base `8650bb8a`, Chord Arp, Euclidean Scale and Track Names, Claptom-music reported that after Save Project and a power cycle Euclidean Scale kept its settings on a stock Euclidean track where Chord Arp ran with ROOT=TRIG, Chord Arp stayed on with its lock on a track of ordinary trigs, and official OS 1.17 opened the project. Image SHA-256 `3cbe6f35ae3ad4aa76a005837c89cf29f59b238bc8f91ae047c12191ff3f6d19`.

Base `a60c529b` (28 November 2026) is the first on Modwerk's own core. It keeps every site, export, import and table of `371564c4`, and its kit and project data keep the saved format byte for byte (host test). The site's builder and preflight under Node built it alone and with each released module.

On OC1 with base `a60c529b`, Chord Arp, Euclidean Scale and Track Names, Claptom-music reported every case passing (29 November 2026): boot, SETTINGS and PERSONALIZE rows and key LEDs; both modules' settings through Save Project and a power cycle; KIT Save and Load; pattern copy and paste, PASTE KIT and undo; projects saved on `d7ec4d3c` and on `a60c529b` each opened on the other; the official OS 1.17 opened both. Euclidean Scale's melody differs in a pasted pattern on `d7ec4d3c` too: rerolls key on the pattern slot. Image SHA-256 `e9d0f6f6d057371e187f840fb2fb1bd0a730b8832b686164814bd075ec7ae340`. A second unit reported a project saved on `a60c529b` opening on `d7ec4d3c` and on the official OS 1.17 (2 December 2026); its project saved on `d7ec4d3c` was inconclusive and is being repeated on a clean project.

Base 0.2.0 `09b2d185` (9 December 2026) adds the USB link with the runtime loader, the module set kept in `/MODWERK` on the +Drive, SETTINGS > MODWERK and the base's version ([LINK.md](../LINK.md)). On a unit it was installed from the page's image with YES, restored the kept set and synced over the page's link.

Base 0.2.1 `af1dd2ab` (10 December 2026) adds the sound chip's load to `load` ([LINK.md](../LINK.md)): the frame interrupt keeps the first word of the sound chip's last reply, where the stock OS 1.17 sound chip puts its block handler's busy time in cycles, and the base keeps its half-second average, dearest block and dearest since boot. On the owner's unit (10 December 2026, installed from the page with YES, read over the link from a computer): with nothing playing the sound chip averaged 272,000 cycles a block (40.8 % of 666,667) and its busiest block was 293,000 (44 %). With MIDI note-ons on channels 1-16 every sixteenth at 120 BPM (the unit's own kit; which tracks sounded was not recorded) it was 339,000 (50.9 %), busiest 365,000 (54.7 %), and 279,000 once they stopped. Every block gave a measure. The meter adds about 45 ColdFire instructions to each frame interrupt, 12 of them for the sound chip, and nothing on the sound chip. 200 `load` requests at about 25 a second left both averages unchanged (CPU 40.4 %, DSP 40.6 %) and the CPU's busiest frame within 0.4 points. The page polls `ident` and `load` only, and reads the set and the live modules when the identity changes.
