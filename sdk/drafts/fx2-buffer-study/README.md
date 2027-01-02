# A fourth FX2 delay buffer per core

This offline study uses [E-Verb 0.1.2](../../octatrack/modules/everb/) unchanged.
It asks whether four buffered effects could share a core with stock's communication
areas intact. There is no installable build here. The shipping allocator still
refuses the fourth E-Verb.

## Where the space goes

Each instance already uses a stock FX2 buffer. Its 15,870-word ring leaves 514
words at the end of a 16,384-word block. On block 2 the key bus can use all 514.
The first words also carry stock parameters or audio between the cores. E-Verb
clears them during startup. Merely shifting the pointer would take space from
the key bus and break the DSP's modulo alignment.

Block 3 already reserves its last 512 words for the packet receiver. The
experiment moves the two live areas into the unused ends of those reservations.
The proposed addresses stay inside each core's original boot-clear range.

| Core | Block 2 starts | Stock use | Proposed start | Receiver words before → after | Clearance |
| --- | --- | --- | --- | --- | --- |
| A · tracks 5–8 | 0x30000 | 72 parameter words | 0x37fb8 | 460 → 436 | 4 words |
| B · tracks 1–4 | 0x38000 | 16 mailbox words | 0x3fff0 | 460 → 460 | 36 words |

On A, BASE and the slot-record command keep separate address checks and share
the code that writes a 24-bit value. The private program arena shrinks from
4,681 to 4,668 words. Core B keeps all 4,808. E-Verb still uses 1,602 program
words once per core and the same ring per instance.

## Reproduce

From the repository root after `npm ci`, with a C compiler and the Octabam
`dsp_asm` and `dsp_host` tools available to [dsp_gate](../../octatrack/tools/dsp_gate.py),
run the firmware-free checks with

```sh
python3 -B sdk/drafts/fx2-buffer-study/verify.py
```

- Assemble the resident receiver and exercise the first, last and first invalid
  indices of both commands on A before and after the edit.
- Compile the generated C buffer planner with the real package policy. Only the
  fixture models the relocated stock ranges. The normal map fits three then
  four rings on each core. Reserving block 1 lowers those counts to two and
  three. A changed package digest or declared size still fails the head check.
- Check both shared address maps after startup and playback with two marker
  patterns. The original heads get overwritten. The key bus and block 3 tail
  retain every marker.
- Run eight instances for 40,960 stereo frames through moving controls, reverse,
  split calls and dirty memory. All eight outputs matched their controls
  sample for sample with no stray writes. Seven controls ran alone. For core B
  position 2, the host writes a word of its own, so the control kept the
  same layout and muted the other seven inputs.

## Check the transfers locally

With an original OS 1.40C file, the optional check runs seven isolated transfer
sections against synthetic data at their original and proposed locations.
It validates the MAIN image and the set of direct references first, leaving
the boot clear and allocator entries alone. All temporary code and memory
snapshots stay in a private temporary directory and are removed on exit.

```sh
python3 -B sdk/drafts/fx2-buffer-study/transfers.py /path/to/OCTATRACK_OS1.40C.bin
```

All seven comparisons matched for the shared region and the first 1,024
local Y words. No other shared X word changed. A control with arbitrary
data in B's split counter overran the frame even at the original address.
The test takes the initial count from the verified OS.

## What remains

These are separate experiments. The emulator keeps shared X, Y and P
separate. It cannot prove the two cores can concurrently fetch receiver
code, move parameters and run eight effects on the physical bus. Before
changing the base, check all indirect accesses, reserve both new ranges
in the shared memory ledger and test a combined build on a unit. Include
cold boot, stock FX, key bus and Sidechain, program uploads during playback,
Part changes and recovery after removing an effect.

## Other limits

The board charges 669 cycles per sample for each E-Verb. Four cost 2,676,
leaving 444 on A and 889 on B before other work. Four stock FILTERs add
1,140, exceeding both budgets. Check the other Parts too, since the base
accounts for their stock effects. The allocator test covers buffer capacity
only. Emulator instruction counts cannot certify hardware timing.

The placement question comes from [Midiverb #2470](https://github.com/repeat98/modwerk/pull/2470).
Its [stress test](../../octatrack/modules/midiverb/stress.py) supplied the
eight-instance comparison method. The admission checks use the
[resident placement fixture](../../tests/test_resident_placement.py).
