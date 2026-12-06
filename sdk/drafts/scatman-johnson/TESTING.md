# Scatman Johnson testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

6 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host` from `~/.cache/modwerk-upstream`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`); no label is a prefix of another; state inside X:(r7+$00..$5f); proc returns with m4 and m5 linear again. Bit for bit against `reference.py`: every MODE at a dense setting at 120 BPM, the defaults at 90, 120 and 174 BPM, every SIZE at 140 BPM with DENS 127, every LEN at 160 BPM, every knob swept while events play, a tempo change while playing, a 5-frame trig split every block with a trig word every frame, a trig word without a split, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every MODE at the dearest setting; DENS 0 and MIX 0 leave the track bit for bit; every MODE falls silent within 6 s after the input stops (LEN 16 at 60 BPM).
- Cycle meter, executed instructions a sample: EVEN 135.7, RAND 133.6, FILL 134.4 at a dense setting at 120 BPM; 127.6 to 134.4 at the dearest setting of each MODE at 300 BPM; 35.2 while listening. SPRING REV is 314.19 on the same stock image.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## On the unit

Not tested. Aliasing: not tested (pitched repeats read the ring linearly interpolated at 2, 1.5, 0.75 or 0.5 times speed with no anti-alias filter).
