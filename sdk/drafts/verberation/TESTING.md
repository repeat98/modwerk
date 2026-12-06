# Verberation testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Host gates (dsp_host)

6 December 2026, macOS, this draft: `python3 -B verify.py` passes all 50 gates. These are upstream's `verify_verberation.py` gates on the shared harness (`sdk/octatrack/tools/dsp_gate.py`): the clear, dry and MIX laws, the float model of Clouds' reverb (left and right about 57 dB), the tail and runaway at TIME 120 and 127, the gate and its release, page 2 against the model, PRE's onset (within one sample of 24 × PRE), the stop kill's mark (TYPE 127: the output is the input exactly, and the tank and state are clear after it), each TYPE against the model, `-guard 14366` (no write outside the ring), and the state filled from two seeds.

What it cannot see: the real allocator, the chip's non-power-of-2 modulo with (Rn+Nn) addressing, the ColdFire subscriber on the base, the panel and the sound on a unit.

The ColdFire subscriber `stopkill.s` assembles with `m68k-elf-as -mcpu=5475`; it has not run.

## On the unit

Not tested on a Modwerk unit. Upstream (reported, not observed here): VERBERATION itself was not run on a unit; its predecessor GATE VERB had cursory testing on the author's MKII (16 Oct 2026) and a measured slot cost of 7.76 % (27 Oct 2026, octabam `bd6fde8e`).

## Stock flows

Not tested.

## Sound quality

Not tested (npm run fx:audit: aliasing, DC, clipping, idle).

## Performance

Not measured: no cycles, memory, CPU price or frame cost in Modwerk yet.
