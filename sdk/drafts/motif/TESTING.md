# Motif 0.1.0-experimental

## Build and software checks

Private Modwerk USB package, module 7d0c43be. One contribution to ot_midi_generators, no stock patches and no DSP code. Guarded GCC 16.2.0 build reproduced by verify.py. The experimental module doctor and compatibility checks passed.

test_motif.py runs the actual C callbacks with synthetic memory. It checks every length 1–64, 16 rhythm types, 17 density values, nine paths, 128 seeds across the scales, variation, reversal and rotation. It checks assignment on eight tracks, a populated track, hidden steps, keeping unrelated locks and swing, per-track lock bits, mirrors, control limits, probability, timing and refused lengths.

## On the unit

Standalone build pending. Historical results for the combined module in #1339 do not qualify Motif.

## Stock flows

Check double SRC and TRACK, channel confirmation, the stock pages and held trigs. Return to ARP and check that the phrase stays. Compare the starting and ending Part and module set.

## Performance

Only the assignment, encoder and YES callbacks generate notes. The page callback draws values. No tick, playback interrupt, audio processing or per-instance DSP allocation. The longest ranking pass has at most 2,016 shifts, and the writer visits at most 64 steps.
