# FM Drone DSP voice study

An offline study for [FM Drone](https://github.com/repeat98/modwerk/pull/3150): the whole audio engine in DSP56300
assembly, with the ColdFire only computing the controls. There is no installable package and nothing has run on a
unit. The module is unchanged.

- `voice.asm`: eight operators, feedback, ramps, stereo, DIST (FOLD, ASYM, CRSH, HARD), DC blocker, gain and the
  22.05 to 44.1 kHz step.
- `bridge.c`: the engine's own control laws (`fd_frame`) and a packet of 32 halfwords per 16-sample block.
- `engine/`: a copy of the module's engine, the reference.

## Result

The DSP output matches `fd_render_out` sample for sample in every case `verify.py` runs: each DIST mode, sweeps with
VOIC changes, random controls, skipped control frames, a long run, a dirty state and eight tracks at once.

One limit: with control frames skipped entirely (`fresh = 0`) the ramps would outgrow the packet fields. The machine
does not do that for a whole block.

### ColdFire instructions per 16-sample block

| Case (four pairs except the last) | Before mean / peak | After mean / peak | Fewer |
| --- | ---: | ---: | ---: |
| Default, controls still | 3034 / 3534 | 595 / 1100 | 80% |
| FDBK and DIST, still | 3401 / 3902 | 589 / 1095 | 83% |
| LFO on FDBK, DEPT and RTIO, MOVE 127 | 4063 / 4098 | 1082 / 1098 | 73% |
| CRSH, controls moving | 4182 / 4200 | 1060 / 1076 | 75% |
| One pair (VOIC 1) | 1706 / 2014 | 527 / 835 | 69% |

Machine work that is the same in both (header, copy, first-trigger fade) is not counted.

### DSP instructions per sample

| Case | Mean | Peak |
| --- | ---: | ---: |
| 1 / 2 / 3 / 4 pairs, default | 100 / 135 / 172 / 209 | 109 / 145 / 184 / 223 |
| 4 pairs, random controls (worst seen) | 264 | 310 |
| Four tracks per core, default | 837 | 892 |
| Four tracks per core, random controls | 1082 | 1137 |
| Track at rest | 3 | 3 |

These are emulator instruction counts, not cycles or CPU points. The voice is not optimised.

### Memory

1197 words of code and 5137 words of tables in P; per track a 192-word X block and 8 Y words paired with part of it.

## What a unit needs

- The hook that lets a track's source be DSP code: upload, `init` and `proc`, per-track state and the packet path.
- Real P, X and Y placement on both cores; the addresses here are synthetic. The 4096-point sine can shrink.
- Confirming the input and output word format assumed by the harness.
- The first-trigger fade, frames split by a trigger and mute.

## Run it

Needs `dsp_asm`, `dsp_host` and `dsp56kDisassemble`, gcc, numpy, and Unicorn with `m68k-linux-gnu-gcc` for the
ColdFire counts.

```sh
export DSP_ASM=... DSP_HOST=... DSP_DISASM=...
python3 verify.py
python3 coldfire.py
```
