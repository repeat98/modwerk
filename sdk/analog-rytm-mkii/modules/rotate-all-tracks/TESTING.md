# Testing

## On a unit

| Version | Build | Result (bgeorge77, Analog Rytm MKII, OS 1.74) |
| --- | --- | --- |
| 0.1.0 as Shift All Tracks | a combined build of 25 December 2026, not named | "Shift all tracks works well"; on 26 December "it works perfect on my mega-build" |
| **0.1.0** | RAT01 | **Not reported yet** |

The module was called Shift All Tracks until 26 December 2026. Since the combined build its name, its id and the text of the message have changed, and comments and symbol names with them. The code that moves the trigs is the same. The combined build was compiled with m68k-linux-gnu-gcc 13.3.0, this package with m68k-elf-gcc 16.2.0.

Not tested on a unit: SONG mode, external clock, rotating while a pad is held in recording.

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
| UP kept down for 1.2 s | One step |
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
