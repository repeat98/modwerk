# Octatrack base 0.8.11, 25 December 2026

A Part change can no longer stop the sound for good, one effect too many silences only itself, a synth can be picked on a pattern that has never played, and the base needs less CPU. The final code ran on one MKII from RAM, and the owner flashed the final image onto it.

## Comparison with 0.8.10

OS 1.40C, layout off.

| Build | Base identity | SHA-256 of the entire .bin |
| --- | --- | --- |
| 0.8.10 | `0541c8f4461502acedbe176a92a829a436faf1fed78438400ea1d61892ae4e6d` | `770b3beda0dbf42e9fcf3ced1938aeb6a1c14d9fc64e7eaf3f6b07597b470192` |
| 0.8.11 | `6c6d1700b69096dc79df56ad1f33d2aef368b248d4a677c59070f218fc1243a1` | `b238e6530df9757f5aec7945af906eaf90d1647459496f1545b1a9126c7783ca` |

`Octatrack base 0.8.11: 833,304 of 851,712 container bytes, 18,408 free; -18,168 since 0.8.10 (largest layout off; MAIN 1,367,900 of 1,572,864)`

What changed is in the change notes of 22 to 25 December and in [#3121](https://github.com/repeat98/modwerk/pull/3121). The last change is [#3210](https://github.com/repeat98/modwerk/pull/3210) by Andrey-Sidorkin: a project opened in spite of a load error keeps its own effects and machines. It touches only `fxmap.c` and `dsp.c`. The unit runs below used the build before it (`50f62380…`) unless they say otherwise. The container is packed by a new encoder. The bootloader's own depacker reads it in the emulator, and the owner's MKII starts from it in flash.

## CPU on the owner's MKII

24 December, development builds from RAM, all tracks muted. Share of an audio frame, average / longest. "0.8.10" is a development build of its code, because the flashed one has no meter commands.

| State | 0.8.10 | 0.8.11 |
| --- | --- | --- |
| Stopped | 24.8 / 33.5 % | 19.0 / 28.2 % |
| One of the owner's patterns | 31.0 / 64.4 % | 25.1 / 54.0 % |
| The same with 26 modules installed | 31.9 / 67.1 % | 26.3 / 56.8 % |
| A sample starting on all eight tracks at once | 55.5 / 96.9 % | 43.9 / 87.1 % |

The pick rule changed after these readings; the frame loops they measure did not.

## The final code on the owner's MKII

25 December, development build `37731ff09cf0b862` of the sources before #3210, from RAM after a power cycle. All eight tracks muted. Bank D, empty, eight tracks trigging on steps 1, 5, 9 and 13, samples on the tracks without a synth, the shipped `frame-costs.json`. Bank D was compared byte for byte afterwards and was as before.

| Pick | Never played | After playing | Longest frame, three readings | Silenced |
| --- | --- | --- | --- | --- |
| samples only | | | 84.0 / 84.5 / 82.9 % | |
| Grain | in | in | 87.1 / 89.5 / 88.3 % | no |
| Amiga | in | in | 87.3 / 89.1 / 88.9 % | no |
| SYNTIZ | in | in | 89.5 / 90.9 / 90.8 % | no |
| Cx Osc | in | in | 95.0 / 95.6 / 95.8 % | no |
| Ungemach | in | in | 99.3 / 98.4 / 100.4 % | no |
| FM Synth | in | in | 103.4 / 104.9 / 106.0 % | no |
| FM Synth and Amiga | in | in | 108.7 % (one reading) | no |
| Cx Osc over FM Synth, PLAY at once | in | | 98.0 % | no, read every 0.4 s |
| Ungemach over FM Synth, PLAY at once | in | | 117.2 % | no, read every 0.4 s |
| Cx Osc or Ungemach with FM Synth on another Part | refused | | | box: FM SYNTH IN USE |

No crash or stall record was written. The runs of the single synths skipped no render. The run that played FM Synth, took it off and played again skipped one render in five minutes.

## The release image

Started from RAM, not flashed, transport stopped. The unit had 27 modules saved with 0.8.10.

1. RAM booted `50f62380…`: 26 modules loaded by themselves with the same ids and handles, nothing missing. Sidechain Compressor stayed out with refusal 0x102: it is linked to the base it was built for, and the next sync brings the matching package.
2. Tried the new Sidechain Compressor 0.2.2 package for this base, unsaved: 27 modules, then back to 26.
3. Tried USB Audio, unsaved: macOS showed the device with 4 inputs and 2 outputs, USB settled in 2.5 s, then back to 26 modules.
4. RAM booted the final image `6c6d1700…`, with #3210: the same 26 modules loaded by themselves, nothing missing, Sidechain Compressor out for the same reason. No pattern was played on it.
5. RAM booted the flashed 0.8.10 again: all 27 modules, ids and handles as before, nothing missing. No flash, Keep, project edit or save.

## Flashed

The owner flashed the final image (`6c6d1700…`, .bin `b238e653…`) from the card with OS UPGRADE on 25 December, was asked to switch the unit off and on afterwards, and reported that it worked. Read over USB afterwards, before anything else was sent: active base `6c6d1700…`, 26 modules loaded by themselves with the same ids and handles as on 0.8.10, nothing missing, Sidechain Compressor out with refusal 0x102. No new crash or stall record.

## Not tested on a unit

- Leaving USB DISK MODE while the computer still has the card open (emulator only).
- A damaged project picked in CHANGE PROJECT, and a project opened in spite of a damaged or missing bank file (host tests and emulator only).
- Heavy synths near the limit by ear, and an external MIDI clock on a busy unit.
- Chrome and Edge on Windows.
