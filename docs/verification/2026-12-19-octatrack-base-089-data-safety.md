# Octatrack base 0.8.9: data safety at power-up and after USB DISK MODE, 19 December 2026

Source `087dd36ca` on `base/octatrack-next` (release build `d1255bc3`, base package SHA-256 `d07a6b7a…`). Three changes: Amiga, Grain and CX OSC join the machines whose Part bytes the power-up restore leaves alone; a kept Trig Mute or RLEN PLEN has its widened check in place during that restore; no new-project event while USB DISK MODE is open or for 2 s after.

## Emulator power cycles

`ot_emu` (MKII, OS 1.40C), each case booted once to take battery RAM, edited, then booted again from it (`--cs1-in --no-post`). Development twin of this source against the 0.8.8 twin `577e1747`. Values read back from the battery copy and from the bank stock restored into RAM; both agreed on every boot, so no restore was refused.

| Case | 0.8.8 | 0.8.9 |
|---|---|---|
| CX/1 track, SRC SETUP slots 7 and 8 at 127 and 64 | rewritten to 3 and 1 | kept |
| Same with AM/1 and GR/1 | rewritten | kept |
| Same with FM/1 (already known) | kept | kept |
| Same bytes, no machine signature | rewritten | rewritten (as it should) |
| Muted trig (condition 65), set word with Trig Mute | fixed to 64 | kept |
| Muted trig, set word without Trig Mute | fixed to 64 | fixed to 64 |
| RLEN 65 (PLEN), set word with RLEN PLEN | fixed to 64 | kept |
| RLEN 65, set word without RLEN PLEN | fixed to 64 | fixed to 64 |
| Stock's check bytes after the boot | stock | stock |

The set word was written into battery RAM by hand; that a real kept set writes it is covered by the host test (`test_modset.c`).

## Procedure on the unit

The owner's MKII, RAM-booted development twin `c958a697` (release flags plus `--dev`, committed controller rows), from flashed 0.8.8 `577e1747`. After the boot the set word read `MWB` with no bits, as the twin has no set of its own on the card. `test:procedure --base --no-emulator --soak-seconds 60`:

| Step | Result |
|---|---|
| 1–4 software, compatibility, build, cost model | passed |
| 5 emulator rehearsal | not run (`--no-emulator`; the power cycles above stand in) |
| 6 read the unit | passed |
| 7 large set and recovery | passed: 77 packages in one trial, rolled back |
| 8 soak | passed: 1,200 operations in 62 s; health median 12 ms, p95 14 ms |
| 9 cost on the unit | not run: a base reprices no package |
| 10 put back | passed |

Afterwards the flashed 0.8.8 was RAM-booted back over USB: the same 20 kept modules, all live. No power cycle was used.

## Not tested

- A real power cycle on the unit, and the first power-up after flashing 0.8.9 (it has no set word yet, so stock's checks run that once).
- Leaving USB DISK MODE on a unit: whether stock's disk flag is still set, or cleared less than 2 s before, when it raises the new-project step.
- The release image itself in the emulator; the development twin carries the same fix code.
