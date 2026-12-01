# Attack — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base 9192a8ce and 50a44d75 (voice hooks and the sound
word, ABI 2 with the knob's pictures; 50a44d75 also reads the tables from the build).

## Build

- Package built from this folder's `src/attack.c` with m68k-elf GCC 16.2.0 and binutils 2.47:
  `python3 -B sdk/machines/model-cycles/tools/build_sites.py sdk/model-cycles/modules/attack/src/attack.c
  --contribute mw_voice_hooks=attack_hook:50 --contribute mw_sound_word=attack_word:50 -o attack.mwrm`.
  4,604 bytes, 2 records, no stock-code site, SHA-256 `140442ee8d558b8e6d5493b7d1626a6486fdac9a47cba7bb9105acf83978d00d`
  (`attack.mwrm`; the package carries its file's stem as the module's name). Code 376 bytes, tables and pictures 3,961
  bytes, state 96 bytes. Earlier packages named in the tables below: `fc785e1f…` (before the GATE handling) and older.
- `src/attack_table.h` and `src/attack_pictures.h` are `src/gen_table.py`'s and `src/gen_pictures.py`'s output,
  unchanged.
- Test image: stock `model-cycles_OS1.13.syx` (`44fe5862…`) with the base 9192a8ce, patched with the kit-pinned
  Elekloader patcher (`--version AT04`): `8673fc0d…`, 1,019,808 bytes.

## Hardware

The submitter's Model:Cycles, OS 1.13 with the base flashed, the module loaded on trial over USB
(`mc_link.py try`, then kept for the session), 1 December 2026. The module's code changed between the runs below
only in what the popup shows; the rise, the fade and the records are the same.

| Test | Base | Result |
| --- | --- | --- |
| Without the module: MACHINES held + DECAY | 49e751ef | pass: turns DECAY, as stock |
| With the module: MACHINES held + DECAY, popup, a sustained sound from 0 to 127 | 49e751ef | pass: popup ATK, sound swells up to 3 s; 0 plays as stock |
| Retrigger a sounding track with ATK at about 0.55 s, then with ATK 0 | 49e751ef | pass: no click; at 0 as stock |
| ATK locked on one step, LFO on ATK, project saved and loaded | 49e751ef | pass: lock, LFO destination and value come back |
| CC 73 with the module; after a restart without it, CC 73 and MACHINES + DECAY | 49e751ef | pass: CC 73 sets ATK; without the module CC 73 does nothing and MACHINES + DECAY turns DECAY |
| LFO destination list with and without the module | 6723c268 | pass: ATK listed with the module, no extra entry without it |
| Popup shows 0 to 127 (an earlier package without pictures, `d09ea04b…`) | 6723c268 | pass |
| This package (`fc785e1f…`) on image AT04: MACHINES + DECAY from 0 to 127 | 9192a8ce | pass: the popup reads Amp Attack on two lines; the envelope picture follows the value, its release the same in every picture; the number stays beside it |
| Screenshots of the popup at 0, 64 and 127 over USB (`media/`, `capture.json`) | 9192a8ce | the unit's own screenshot replies, unmodified pixels at 6x |
| Image AT09 (`de717f3e…`, the base alone): MACHINES + DECAY, then this package loaded over USB and kept | 50a44d75 | pass: DECAY as stock before; the Amp Attack popup after |
| Image AT08 (`19becb79…`, the module before the GATE handling linked in from its `.elemod`), nothing over USB: MACHINES + DECAY; attack about 90 on a long sound, project saved, power off and on | 50a44d75 | pass: the popup without USB; after the power cycle the sound still swells in and the popup is there |
| Image AT10 (`46ce0fa2…`, this source linked in): GATE on, attack about 100, medium decay; a short key press, then a long one | 50a44d75 | pass: the short press plays part of the rise and decays from there; the long one rises, holds while the key is down, decays on release |
| Image AT10: GATE off, the same sound, a short key press | 50a44d75 | pass: the rise and the decay play out, as before |
| GATE on, trigs on back-to-back steps (12 to 15), on AT10, on AT08 and on stock 1.13 | 50a44d75 | clicks on some sounds on all three, also on stock: stock's behaviour, not the module's |

## Load and memory

4,433 bytes in the shared DDR area. Per track and 32-frame block: before the machine's update a few compares (and, on a
held trig, two writes); after it one table read and at most four writes to the voice. Not measured on the unit.

## Not tested

- A sound with ATK above 0 loaded under stock 1.13 (it should play the machine's own start).
- Beside another Model:Cycles module: none is listed yet.
- The module linked in and loaded over USB at once (both would run).

## Source fingerprint, 0.1.0-experimental

`evidence.sourceSha256` is the sha256 of `sha256sum build.json src/attack.c src/attack_table.h src/attack_pictures.h src/gen_table.py src/gen_pictures.py` (in that order): `0ae6d05215edcc4c2ec1aff7d9d233675339f39ba6710b4d26042708dae7345c`.
