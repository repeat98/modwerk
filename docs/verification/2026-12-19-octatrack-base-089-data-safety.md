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

## USB DISK MODE on the unit, 20 December 2026

Same MKII. Play Modes 0.2.1 in a rolled-back trial; pattern C02 set to REVERSED with TRACK 1 + DOWN; PROJECT > SYSTEM > USB DISK MODE, the card mounted on the Mac, ejected after 10 s; stock left DISK MODE by itself and showed the base's missing-modules notice (one module used by the project not in the trial). TRACK 1 + DOWN then read the mode back. C02 was put back to NORMAL afterwards.

| Base | Mode after DISK MODE | Fault, stall |
|---|---|---|
| 0.8.8 development twin `0710d272` (control) | REVERSED kept | none |
| 0.8.9 development twin `c958a697` | REVERSED kept | none |

The control did not lose the mode either, so on this MKII stock's exit from DISK MODE did not reach Play Modes' reset; the wipe was measured on an MKI (Songbook, 6 December). This run shows 0.8.9 changes nothing for the worse on an MKII; it does not show the fix at work.

## Release

The release image `d1255bc3` (`.bin` SHA-256 `17bf9c93…`, rebuilt from the committed package and identical to it) was RAM-booted on the same MKII: card set 6, 20 kept modules, all live. It was then written over USB into a slot (the site's update path; this unit was converted to two slots, 0.8.8 kept as the confirmed fallback). SLOTS afterwards: layout two, running slot B, slot A whole with 0.8.9 and unconfirmed until its first start. The same image was published as the hosted base.

## Not tested

- A real power cycle on the unit, so the first start from the new slot and its confirmation. The release image's restore writes the set word (host test), so that start should run with it; a release base answers no memory read, so it was not read back.
- The fix itself on leaving USB DISK MODE: the fault did not reproduce on the MKII (above); an MKI run is still owed.
- The release image itself in the emulator; the development twin carries the same fix code.
