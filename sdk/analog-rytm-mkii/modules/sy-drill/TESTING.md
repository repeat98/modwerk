# SY DRILL: testing

## Host

`tools/run_host_test.sh` (UBSan): 2^x within 3e-5, the wall's pitch (C2 at TUN 64 and note 60, TUN and the note in semitones, held at the line's length and at 2 kHz), its period in Q16, RATE 12 to 90 Hz and LOAD's brake, the soft clip (monotone, unity-ish for small values), and 324 renders over the corners of RATE, LOAD, WALL, GRIT and JITT: never silent, |DC| under 0.02, nothing bright past about 3 kHz.

## On a unit

chevyone's Analog Rytm MKII, OS 1.74, RAM-booted over the development link on the development voices base d90eb8a9, slot 35 (for testing only).

- DR01 (11 December 2026): the author played it and liked the sound; the page reads TUN RAT LOD DEC / WAL GRT BND LEV and the bottom bar JITT MID. The author's settings (TUN 64, RATE 127, LOAD 127, DEC 127, WALL 0, GRIT 127, BEND 127, LEV 100, JITT MID) became the defaults in DR02.
- CPU, `mw_voice_meter` for slot 35 after DR01's playing session: 1,372,002 voice blocks, mean 893 DTIM0 ticks a block (1.0 % of a block per ringing voice), dearest block 8,746 ticks (9.9 %, most likely a cold first block). Nothing while no voice rings. The whole audio load read 47.8 % (dearest half second 53.9 %) with nothing playing.

Not tested yet: several voices at once, kit save and reload, power cycle, locks, the JITT tap on every type, rytm-emu.
