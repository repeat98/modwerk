# HANDCLAP 0.1.0-experimental

## Loader only, 27 December 2026

Octatrack MKII, OS 1.40C, temporary development base 618011e04bb50ad5b51bc45d7886f5d744b644bdb90c67b426abd29031818aa0 built from upstream 218889cf6. Package SHA-256 `a40fc13f3cd74ee90b9444381fd01603533dccf8d2e8efaa792c157ee5f523c4`. The C loader reported 35,560 bytes of code and data, 540 bytes BSS, 59 relocations, three hooks and no stock-code sites.

The five-second timed USB test reported active each second, zero USB refusals and no crash, stall, freeze or skipped track logged during transfer. It rolled back to the empty development set. No installation, playback or Part edit. Preflight found a changed Part and there was no dedicated test bank.

## Software

The draft doctor, compatibility check, package identification and cycle scan passed. The cycle scan does not measure this machine's CPU use. Run `python3 -B test_playback.py` beside build.py for all eight track indices, repeatable retriggers, split frame equivalence, output bounds, controls and extremes. Run `python3 -B verify.py` for the separate sound design reference.

## Not tested

No emulator rehearsal or on-unit playback. On a dedicated test bank check chooser scrolling beside other machines, both selection paths, all SRC and SETUP dials, rapid and muted trigs, locks returning to defaults, scenes, LFOs, neighbouring FLEX playback and switching both ways. Check the timer guard immediately, then measure CPU load, skipped renders on a busy pattern and the instance curve across both cores. Check USB audio, Part reload, missing machine fallback and recovery before qualification. SETUP persistence is not implemented.

## Restoration

Returned via RAM boot to the same 0.8.12 base (369c74e1b37b6c3e). The before and after inventories matched byte for byte across all 36 modules. Status returned to normal, generation 0.
