# Testing

## On a unit

| Version | Build | Result (bgeorge77, Analog Rytm MKII, OS 1.74) |
| --- | --- | --- |
| 0.1.0 as Shift All Tracks | a combined build of 25 December 2026, not named | "Shift all tracks works well"; on 26 December "it works perfect on my mega-build", played a lot |
| **0.1.0** | RAT01, 26 December 2026 | About 10 minutes: "Works fine". UP or DOWN held for about a second kept rotating and made the loading icon show beside the kit name; no effect on the CPU load noticed. Swing trigs stay in place, as described |

The module was called Shift All Tracks until 26 December 2026. Since the combined build its name, its id and the text of the message have changed, and comments and symbol names with them. The code that moves the trigs is the same. The combined build was compiled with m68k-linux-gnu-gcc 13.3.0, this package with m68k-elf-gcc 16.2.0.

Not reported from a unit: Euclidean tracks, FX track retrigs, a power cycle, SONG mode, external clock, rotating while a pad is held in recording. The first three were checked in rytm-emu, the others nowhere.

The unit ran the package below. After that run one comment in `src/main.c` was corrected (a held key repeats); the package compiled from it is the same byte for byte. `evidence.sourceSha256` in the manifest is the SHA-256 of `src/main.c`.

## 0.1.0-experimental alone on Modwerk's base, 26 December 2026

rytm-emu `2ac0f1f0`, build RAT01: the plain Rytm base `8c2aecf9` and this module's package, linked with `scripts/link-image.mjs`. Image sha256 `842cbabb8c02a606e5db12f17de276aaaaa3325d22e2ae5f6f396d5272e31c22`. It starts from the author's own lockfile, so that projects of the author's other builds keep their mod data; with a fresh lockfile the same set links to `d9fc3a54fc855e606d9ae60cc381aa7b2561a1989b48fe20ebec20bcdbaa545b`.

```sh
node scripts/link-image.mjs --stock Analog-Rytm_MKII_OS1.74.syx --version RAT1 --out RAT01.syx \
    --elemod vendor/elekloader/catalog/modwerk-base-analog-rytm-mkii-8c2aecf9.elemod \
    --elemod sdk/imports/packages/rotate-all-tracks/rotate-all-tracks-0.1.0-experimental-os1.74.elemod
```

| Check | Result |
| --- | --- |
| FUNC + UP against stock's FUNC + RIGHT pressed on all 13 tracks in turn; tracks of 16, 18 and 64 steps, with locks, trig mutes, accents and slides | The pattern is the same byte for byte |
| The opposite key after 1 and 16 steps, and with retrigs on the FX track after 1 and 3 | Every byte back |
| A Euclidean track | Pulses 1 5 9 13 move to 2 6 10 14 and back |
| FUNC + UP and DOWN with recording off, playing, in LIVE RECORDING and in STEP RECORDING | Nothing changes |
| A TRIG held, CHROMATIC mode, and the ACCENT, SWING, SCALE, KIT, SOUND, machine list, SOUND SETTINGS and TRIG SETUP windows | Same bytes as the base without the module |
| MUTE, SCENE and PERFORMANCE mode, FX, CHAIN, and the TRIG MUTE and SLIDE windows, in GRID RECORDING | Rotates |
| UP kept down | Repeats as stock's FUNC + RIGHT does: 1 step at 150 ms, 2 at 200 ms, 3 at 300 ms, 8 at 600 ms, 13 at 940 ms, 17 at 1.2 s. An earlier version of this table said one step for 1.2 s: 17 steps look like one on a 16-step track |
| The loading icon during a hold | Each repeat has stock save the pattern in the background (`Pattern::updateMirror`), and stock shows the icon at the kit name while its background worker is behind. During a hold in rytm-emu the worker fell behind with FUNC + UP and not with FUNC + RIGHT; it caught up within 0.1 s of the release. The icon itself was seen on the unit only |
| UP held 1 s and 1.3 s, DOWN 1.3 s, power off 0.2 s after the release | Reads back the same, byte for byte |
| While playing, two phases each way | All tracks move together; later repeats a step, earlier skips one |
| Power off and on | Reads back the same, also in the base without the module |
| Random keys with RECORD and these keys, 8 runs of 12 s | No crash, all play afterwards |
| Memory | 3,695,068 bytes of the mod area free with the base alone, 3,693,740 with the module: 1,328 |

The package `sdk/imports/packages/rotate-all-tracks/rotate-all-tracks-0.1.0-experimental-os1.74.elemod` (sha256 `8ade358acfc1ed1502a9f8945c923702e90ef9c2b828a602c9004aced138ede3`) is this source compiled with m68k-elf-gcc 16.2.0 and binutils 2.42, outside the pinned container (binutils 2.47). The same tools rebuild the committed packages of TURING 0.1.0, MIDI Engine 0.1.0 and Quick Trig Conditions 0.2.0 byte for byte.

## Beside other modules

No other Rytm package or `build.json` in the library changes `0x401cc934`. On the same base, with Improved Machine Browser 0.2.0, Improved SMPL 0.7.1, Loop Sync 0.2.0, Quick Trig Conditions 0.2.0, Euclid Accents 1.2.0, Track Swing 0.4.3, Live Rec Retrig Fix 0.2.2, Temp Save 0.1.0 and Slice Loop 1.0.0, it links and in rytm-emu:

- FUNC + UP again matches stock's keys on all 13 tracks, byte for byte, and FUNC + DOWN takes it back.
- In Improved Machine Browser's machine list and Improved SMPL's sample list, FUNC + DOWN moves through the list and no trig moves.
- With a TRIG held, DOWN sets Quick Trig Conditions' ratio.

## Test procedure, 0.1.0-experimental, package 8ade358a (image 842cbabb, RAT01), 26 December 2026

`npm run test:procedure -- rotate-all-tracks --package RAT01.syx --no-unit --no-emulator`. Emulator results are not hardware evidence; only what the author ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks (`module:doctor`) | host | passed |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet; linked and checked by hand beside nine modules (above) |
| 3 | Name the build | host | passed: 842cbabb |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal | emulator | no case files; the author's agent ran the checks above in rytm-emu with its own scripts |
| 6, 7, 10 | Read the unit, scripted unit pass, put back | unit | not run: no development link was used |
| 8 | Soak | unit | not run: no soak for the Rytm yet |
| 9 | Cost on the unit | unit | not measured; the module adds nothing to the audio path |
| 11 | Agent by hand | unit | not run on a unit; the README's steps were run in rytm-emu |
| 12 | Submitter's own stage | unit | bgeorge77, RAT01, about 10 minutes: "Works fine" |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Tracks of 16, 18 and 64 steps with locks, trig mutes, accents and slides | each track must wrap in its own length, as stock's key does | rytm-emu, against stock's FUNC + RIGHT on all 13 tracks | pass, same bytes |
| The opposite key, after 1 and 16 steps | it is the only undo | rytm-emu, pattern bytes | pass |
| A Euclidean track | stock's shift leaves the pulses behind | rytm-emu | pass |
| Retrigs on the FX track | its settings are kept apart from the trigs | rytm-emu | pass |
| UP or DOWN kept down | the key repeats, and each repeat makes stock save 13 tracks in the background | RAT01 on the unit, by the author; rytm-emu, power off 0.2 s after a hold of 1.3 s | pass: the loading icon shows for a moment, nothing is lost |
| Rotating while the pattern plays | the sequencer reads the trigs that move | rytm-emu, two phases each way | pass: all tracks move together |
| A TRIG held, CHROMATIC mode, STEP and LIVE RECORDING, menus and lists | stock uses these keys there | rytm-emu, against the base without the module | pass, same bytes |
| Power cycle after rotating | the pattern must be saved as rotated | rytm-emu | pass |
| Swing on | swing trigs stay on their steps | the unit, by the author | as described: they stay |
| SONG mode, external clock, a pad held while recording | the pattern can change or be written meanwhile | - | not run: no time on the unit for them yet |

Tested on a unit: package 8ade358acfc1 (image 842cbabb8c02), Analog Rytm MKII OS 1.74, about 10 minutes, as reported by bgeorge77.
Edge cases: the table above.
