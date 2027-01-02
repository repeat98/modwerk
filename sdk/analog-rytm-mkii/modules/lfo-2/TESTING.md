# LFO 2: tests

rytm-emu (dtboot, 2ac0f1f) against stock OS 1.74 only. Not tested on hardware.

The local builds before 0.1.0 (0.0.1-local and 0.0.2-local, the LF and TM sets below) ran their own copy of stock's
LFO routine, transcribed instruction for instruction. 0.1.0 calls stock's routine in the firmware instead
(`src/engine.s`) and carries no stock code; its pages, storage and gates (`src/ui.c`, `src/gates.s`) are the same as
0.0.2-local's, so the earlier results below still describe them.

## 0.1.0: stock's routine called on LFO 2's data (LF10, LF11, BB10)

Checked in the OS 1.74 disassembly: `lfo_block` (0x4009e7fc) is called from one place, the audio interrupt
(0x4012101a). It reads its settings only from the live parameter words 1..8 of each track (0x8000f7aa + 84 x track),
which the same interrupt rebuilds every block just before the call (0x40120e56); its state (0x41942554 + 40 x track)
and its random generator (0x40288004, 0x40288008) are used only by it and its reset; it reads the three per-track flag
words and never writes them. So LFO 2 saves LFO 1's settings words, puts its own there, exchanges its state and
generator with stock's, calls the routine, and restores all of it, inside the interrupt, before stock's own call.

Three images linked on the voices base 10094e43: LF10 (0.1.0's pages with 0.0.2-local's copied engine), LF11 (0.1.0)
and BB10 (the base alone). Each case from the same formatted card: LFO settings turned, then eight BD pad hits
recorded from USB, each hit aligned on its own onset (the images run different instruction counts, so hits land up
to a block apart). RMS of the difference over the hit's RMS:

| Case | LF11 against LF10 | BB10 against LF10 |
| --- | --- | --- |
| No LFO turned (the images' noise) | 2.3e-4 | 0.9e-2 to 1.7e-2 |
| LFO 2 on BD LEV, TRIG, DEP up | 2.0e-4 to 2.4e-4 | |
| LFO 1 on BD LEV, the same turns | 2.0e-4 to 2.4e-4 | 0.9e-2 to 1.7e-2 |
| LFO 1 and LFO 2 both on | 2.1e-4 to 2.4e-4 | |
| LFO 2 on BD LEV, FREE | 4e-4 to 1.3e-3; peaks 0.047 to 0.12, equal to 3 digits | |

(The first hit of every pair reads about 7e-3, from the recording's start.) With LFO 2 on the random wave, LF11's hits
vary from 0.048 to 0.12 (it has its own generator seed, so not LF10's values), and stock's generator ends at the same
value (`7b72541d c8d26319`) as with no LFO turned: LFO 1's random sequence is stock's.

Not re-measured on 0.1.0: the FX track's LFO 2 (this rig's knob turns did not register on the FX track's LFO page),
and whether any destination in stock's list is one of the live words 1..8 (if one were, the restore would drop LFO 2's
modulation of it; the FX list's values measured on 0.0.2-local start at 9).

## Pages, storage, locks (LF02 to LF06: core base voices 93c5cf27 + lfo-2 alone)

- The LFO key steps LFO 1 and LFO 2 on a voice track (SoundPageView, pages 3 and 12) and on the FX track
  (ParameterPageView, pages 3 and 12); the header shows "LFO 1" and "LFO 2".
- The same turns on either page (SPD down four detents, DEP up three) read the same (+44, +0.06); LFO 2's turns
  change only LFO 2's settings, LFO 1's only LFO 1's.
- DST on LFO 2 opens stock's list; YES sets LFO 2's destination (BD LEV on BD, DEL TIME on FX) and leaves LFO 1's at
  none; the list reopens on LFO 2's destination, and on LFO 1's for LFO 1.
- LFO 2 modulates: BD LEV with depth 0 gives eight pad hits of equal peak (5890..5892); with depth 0x4ee8 they
  spread from 3570 to 7973 (--analog-wav).
- A held trig (grid recording): on LFO 1 a turn makes a lock as stock; on LFO 2 it makes none and changes nothing,
  and LFO 1's locks are not drawn on LFO 2's page.
- Power off and a cold boot on the written card: BD's LFO 2 speed and the FX track's speed and destination come back,
  and the pages show them.

## Kits and sounds (TM21: the set with lfo-2 0.0.1)

- Kit reload (NO+PLAYMODE): every voice track's and the FX track's LFO 2 settings come back at once.
- LOAD KIT from the menu: the FX track follows at once; voice tracks switch at their next trig, as stock applies a
  menu kit load's sounds.
- Sound load: a sound saved to +Drive with its own LFO 2 settings brings them back at the next trig.
- A trig's sound lock switches LFO 2 to the locked sound's settings, and the next plain step back, every bar.

## 0.0.2-local (TM23: TM22 with lfo-2 0.0.2-local)

- [LFO]+NO on LFO 2's page (the page reload, ids 64..71): stock copied LFO 1's saved settings over LFO 1 and left
  LFO 2 as it was. Now LFO 2's row comes back to the saved kit's (BD and the FX track: saved, changed, [LFO]+NO on
  LFO 2's page, then on LFO 1's page), and LFO 1 is untouched; [LFO]+NO on LFO 1's page still reloads LFO 1 only.
- DST's list on LFO 2's page didn't move when DST was turned: the page's turn went to LFO 2's delta and stopped
  there, and on the FX track the list read and stepped LFO 1's destination (the kit's parameter set reads through
  0x400a8efc, not param_set_read). Now the list opens on LFO 2's destination and moves on both, YES sets it (FX:
  TIM; BD: LEV), NO keeps it, and LFO 1's stays at none. The list moves by stock's accumulated turn, as on LFO 1's
  page (the same turns move it the same on both pages).
- FX destinations: the FX track's LFO 2 and, as the reference, LFO 1 with the same turns (SPD 120, DEP +32.12, FREE)
  stepped through every item of the list, 26 each, the same values (DEL 9..17, REV 19..25, DIST 27..28, COMP
  30..37) and names. Per item three BD hits with DEL and REV sends up, main out against DST none's: LFO 2 and LFO 1
  move each item the same amount. Clear on DEL TIM and HPF, REV PRE and HPF, DIST AMT, COMP THR, ATK, REL, SEQ, MUP
  and VOL (0.6% to 110% of none's RMS); the rest near the floor (none against none 0.15% to 0.22%) for both LFOs
  with this signal.
- Pad hits on every custom machine (BD, SD, RS, BT, CH, LT, MT) against TM22: five identical, RS and MT within
  3.4e-4 and 1.2e-4 after alignment (each hit starts one 32-sample block earlier on TM23). [SRC]+NO on BD ANALOG
  (Page Reload Fix) unchanged.

## Screens (LF11)

`media/capture.json`: LF11 on a card formatted once, LFO 2's page, DST's list, LFO 1 and LFO 2 after LFO 2 was set.
The same plans on LF10 give byte-identical frames.

## Not yet tested

- The FX track's LFO 2 on 0.1.0's engine.
- The module machines' own destinations.
- Hardware.
