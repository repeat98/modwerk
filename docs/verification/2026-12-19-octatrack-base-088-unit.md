# Octatrack base 0.8.8 on the owner's MKII, 19 December 2026

Release build `577e1747` (`.bin` SHA-256 `8262df3644157247240d4e376501189413efaf756d79280fc5bf89dac21e6e08`, MAIN `3980da50`), source `d92d479f8` on `base/octatrack-next`. Compared with 0.8.7 (`34f819c1`), which the unit had flashed at the start. OS 1.40C. Supersedes the hold in [the 18 December record](2026-12-18-octatrack-usb-and-retrial.md).

## The Undo stall

Same private MKII emulator, card fixture and 77-package trial, Undo through the upload API with 150 s waits:

| Build | Undo |
|---|---|
| `5a1e5ee5` (previous candidate, rebuilt byte for byte from `32d3b0b52`) | stalled at 43 live for 150 s |
| `e0ef2ed9` (lane at the #3006 merge, before #3028 and #3058) | restored in 30.5 s |
| `577e1747` (this release) | restored in 30.6 s; inventory, set digest and card counts back |

#3006's loader change (the previous module named under the switch's lock) is what fixed it.

## Procedure on the unit

`test:procedure --base --no-emulator --soak-seconds 60`, on RAM-booted development twin `0710d272` (the release flags plus `--dev`, with the committed controller rows; the twin `7d4db179` without them refused SC Ringmod, which reads the key bus, with loader refusal 3). Bank B pattern 1, Part 1 saved once by the procedure; bank A Part 1 had unsaved edits and was left alone.

| Step | Result |
|---|---|
| 1–4 software, compatibility, build, cost model | passed |
| 5 emulator rehearsal | not run: `device status` times out on HELLO on every twin since 0.8.7 (#3040); the trial above stands in |
| 6 read the unit | passed |
| 7 large set and recovery | passed: 77 packages in one trial, rolled back, nothing installed |
| 8 soak | passed: 1,200 operations in 62 s, nothing logged; health median 12 ms, p95 16 ms |
| 9 cost on the unit | stopped by the owner after 17 packages, none changed; a base no longer reprices packages (owner, this day) |
| 10 put back | done by hand: trial recovered, Part 1 on B01 working = saved, nothing installed |

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Pinned effects after many others (#3058, the 42-module report) | Other effects could take ids 14, 15 and 29 | One trial on the unit: 27 effects, then Tape Echo, BBD Delay, Euclid | Pass: all 30 loaded, rolled back; 0.8.7 refuses the same set "no room" (emulator) |
| A sync that swaps modules (#3028) | A removed module counted against the next row | Loader host test | Pass on the host; not run on the unit: needs a Keep |
| 77-module trial and Undo | The previous candidate stalled | Step 7 on the unit, emulator table above | Pass |
| Effect retried after Undo (#2550) | The slot could stay NONE | Emulator, 18 December | Pass in the emulator; not run on the unit |

## The owner's own stage

The owner flashed `577e1747` from the `.bin`, power-cycled and listened: "works well". The unit then read `577e1747` active, normal.
