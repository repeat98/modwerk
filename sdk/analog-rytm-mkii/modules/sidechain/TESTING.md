# Sidechain Shaper — test report

## 0.1.0-experimental

Builds were linked locally against the developer's own OS 1.74 file (never committed) with the Modwerk base `modwerk-base-analog-rytm-mkii-dev-3b04c124` and booted from RAM over USB (`rytm_link.py ramboot`); nothing was written to flash.

### On the unit (developer's reports, December 2026)

All results below are as reported by the developer, chevyone, on their own Analog Rytm MKII.

- SCD6 to SCD9: the tracks pump with KEY at OFF and with a key track; the shapes for SHAPE, SYMMETRY, SMOOTH and PHASE match the agreed drawings (screenshots of the page taken over the link).
- SCDF: trig LEDs show the picked tracks full, the others dim, the key blinking; lists for INV and KEY take a row only with YES or the knob's press.
- SCDF: a muted or silent key leaves every track at its normal level; the key track never pumps.
- SCDH, SCDI: a digital noise heard with trig 13 on was the input added at 16 bits; at 19 bits behind a gate the input is clean (reported).
- SCDM (commit 8e2b459fc): the page no longer draws over SETTINGS or PROJECT; it stays in sight under MUTE, CHRO and a held PLAY, where the trigs are stock's.
- SCDM: settings saved with the project come back the same after reloading it, and after a power cycle and a new RAM boot.

### Load and memory (SCDN, 5 Dec 2026, read over the link)

- The base's audio load, half-second windows, a pattern playing: no track picked 39.6 % mean, 46.4 % peak window; SD and CH picked, KEY at OFF, 44.9 % and 50.7 %. So about 5 % of the block while tracks are picked.
- Memory: the base alone leaves 3,688,332 bytes of the shared mod area, the base with this package 3,677,304: 11,028 bytes.

### On a computer

`tests/host_test.c` checks the shape (default, SHAPE, SYMMETRY, SMOOTH, OFFSET, INV), the rates, MIX, the tempo arithmetic, the sequencer phase and the hit detector. Last run green before SCDF; after it the local host compiler failed to link, so later changes to `dsp.h` (the 1/32 rate) are not host-tested yet.

### Not tested

- The test procedure (`npm run test:procedure`) — not run yet.
- The level of the drums through the DAC against stock's analog bus — heard, not measured.
- Beside other Rytm modules in one set.
