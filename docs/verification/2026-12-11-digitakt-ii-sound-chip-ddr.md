# Digitakt II sound chip memory for effect buffers: DDR above the sample pool and L1 block 2 (11 December 2026)

Status: read statically from OS 1.17's sound chip section; the buffer layout, the dispatcher's guards and the unit
memory test are built and checked by host and simulator tests. Not yet run on a unit. It follows
[the effects build record](2026-12-11-digitakt-ii-effects-build.md) and [the insert effects record](2026-12-10-digitakt-ii-insert-fx.md).

## Method

OS 1.17's sound chip section (section 7) was unpacked with the repository's `unpackDt2SharcSection` (104 loader
blocks, 321,016 bytes depacked, sha256 `0f514a12a2255f5c081e292c47f1f29462003177658da4bbae0a22fd737fffa2`) and read
with a local SHARC+ disassembler; the main section with the local `m68k-elf-objdump`. References were searched as
every immediate of every code block (signed forms normalised: DDR addresses print as negative numbers), every data
word of every data block, and word and short-word forms (address / 4 and / 2). Addresses below are byte addresses as
the sound chip's C code sees them; code locations are short-word program counters. Nothing from the firmware is in
the repository beyond addresses, lengths and hashes.

## Memory map

The DDR controller is set from a table at `0x242c4c` (code `0x120353`): `DMC_CFG` low half `0x0622`, a 4 Gb 16-bit
device, so DDR is 512 MiB at `0x80000000`-`0xa0000000`. Stock's own pool bound below (468 MiB above the base)
confirms the device is larger than that.

| Range | Bytes | Stock's use |
|---|---|---|
| `0x80000000`-`0x80000018` | 24 | data (loader blocks 94-97) |
| `0x80000018`-`0x8045a6c8` | 4,564,656 | the three send effects, cleared by their constructors (block 98): reverb `0x59114` bytes, delay `0x40025c` (a 4 MiB ring), chorus `0x1340` |
| `0x8045a6c8`-`0x8055e890` | 1,065,416 | data and a cleared block (blocks 99-101) |
| `0x8055e890`-`0x80a00000` | 4,855,664 | no reference; kept in reserve |
| `0x80a00000`-`0x82a001c4` | 33,554,884 | a 32 MiB bump arena (block 102; allocator `0x1c4547`, capped at `0x800000` words) |
| `0x82a001c4`-`0x8422b9c8` | 25,344,004 | no loader block, but used: two channels of `0x305700` floats (`0x1c3622`, `0x1c3a11`), 66 s at 48 kHz, the sampling buffer |
| `0x8422b9c8`-`0x9d42b9c8` | 419,430,400 | the sample pool: 4 KiB pages written at `0x8422b9c8 + page * 4096`, page below `0x19200` (`0x1c403c`, `0x1c4045`) |
| `0x9d42b9c8`-`0xa0000000` | 45,958,712 | **no reference**: no immediate, no stored pointer, nothing computed above the pool bound |

The main processor fills the pool only to `0x9d22b9c8` (a `0x19000000`-byte budget); the 2 MiB to the sound chip's
bound is left alone. The main processor does not address the sound chip's DDR: its own `0x8000xxxx` is on-chip
SRAM, and samples reach the sound chip as 4 KiB pages through the link into L1 staging (`0x268240`-`0x269244`).

L1 (the sound chip's own multiprocessor addresses `0x2824xxxx` are the same memory as `0x24xxxx`):

| Range | Stock's use |
|---|---|
| `0x240000`-`0x270000` | block 0: code, data, stack `0x26f000`-`0x26f7f0` |
| `0x2c0000`-`0x2ec000` | block 1; stock loads to `0x2d7564`, the effects' small state and stack use the tail from `0x2d7800` |
| `0x2ec000`-`0x2f0000` | the DM data cache (inferred: where block 1's usable part ends) |
| `0x300000`-`0x31c000` | **no loader block and no reference** in any byte, alias, word or short-word form |
| `0x31c000`-`0x320000` | the PM data cache (inferred, by symmetry with block 1) |
| `0x380000`-`0x3a0000` | block 3: code and the instruction cache |

## Caches

- The cache set-up (`0xb89426`, called from `0x1c0fac`) writes `0x414141` to `SHL1C_CFG` (`0x3e000`): the
  instruction cache and both data caches on.
- Only two ranges are set (setter `0x1c00da`, range pairs 2 and 3, setting 1, which the code's capability check ties
  to non-cacheable): `0x200fa000`-`0x200fe000` and L1 `0x28240000`-`0x283a0000`. No write-through range. So all of DDR,
  the buffer arena included, is cached.
- Lines are 64 bytes: the range setter rounds to `~0x3f` (`0x1c015d`-`0x1c0168`).
- Stock's line maintenance routine `0x1c0892(start, end, invalidate)` writes back (and with `invalidate` not 0 also
  invalidates) every line from `start` to `end` in both data caches, through range pair 0 only while it runs. It is
  called with `CCALL`; it leaves `M4` changed, so the caller sets `M4 = 1` again. Stock never invalidates without
  writing back.
- Not shown statically: the write policy (write-back with write-allocate assumed), the caches' geometry, whether a
  line written over the DM bus is seen by a later read over the PM bus, and whether addresses at or above
  `0xa0000000` alias the bottom of DDR. The unit memory test below covers the coherence question; the rest is left
  alone (buffer code uses the DM bus; nothing goes at or above `0xa0000000`).

## What the base uses

`DT2_FX_MEMORY` in `src/engine/elekloader/dt2-effects.ts` (layout and checks: `src/engine/elekloader/fx-buffers.ts`):

- **ddr: `0x9d500000`-`0x9f000000` (27 MiB)**, above the pool bound rounded up to 1 MiB. The top 16 MiB,
  `0x9f000000`-`0xa0000000`, are listed as stock's (unused) until the unit memory test has covered them.
- **l1: `0x300000`-`0x31c000` (112 KiB)**, not cached, fast.

Each kind is filled from its bottom: a guard line, 16 track slots, 3 send slots, then each effect's single buffers
with a guard line after each. A slot is as large as the largest effect's need plus a guard line, an odd number of
lines in all, so the slots start in different cache sets. The build refuses a layout that leaves its arena, touches a
stock range or overlaps itself; `checkFxBufferLayout` repeats the check on every part a base package carries.

The dispatcher (`dt2-sharc.ts`, only when some effect has buffers):

- **Addresses.** Before an effect's init it writes the addresses of the track's or send's buffers in front of the
  state block (buffer k at `state - 4 * (k + 1)`); the effect reads them with `fx_buffer` (`sdk/effects/include/fx_buffers.h`).
- **Guards.** Each block it fills one guard line (16 words, the address XOR `0x6b3c95d2`) and writes it back, until
  all are filled; after that it checks one line a block in turn, written back and invalidated first, so the words come
  from memory. A wrong word marks the fault for good: effects with buffers stop (their tracks pass unchanged, their
  sends give silence), the echo's word after its four names the line, and the main processor shows
  `FX MEMORY FAULT` for four seconds (`insert-fx.c` takes the line only if it lies in an arena on a line boundary).
- **Fresh start.** The main processor sends its project generation (`core_project_generation`, 4 bits) in mailbox
  word 1, bits 19-22. When it changes, the dispatcher marks every track running an effect with buffers init-due and
  sets each send's last number to -1, so their inits run again. The first mailbox after boot is the baseline.

No effect of the base declares buffers yet, and without buffers the dispatcher's code is byte for byte what it was.

## The unit memory test

A development base built with `MODWERK_DT2_MEMORY_TEST=1` (the build refuses it while any effect has buffers) adds
`DT2_MEMORY_TEST` to the dispatcher:

- Each block it fills, then on every later pass checks, 4 KiB of `0x9d501000`-`0x9f000000`, `0x9f000000`-`0xa0000000`
  and `0x300000`-`0x31c000` (the address XOR `0x3ca5c35a`), each page written back and invalidated before it is read.
- The control: after the ranges, 4 KiB a block of stock's sampling buffer (`0x82a01000`-`0x8422b000`) is written
  back and invalidated, then read into the pass's sum, never written. The sum must change while sampling, so the test
  sees writes stock makes. A pass is 11,035 pages of the ranges and 6,186 of the control, one a block.
- After the first pass one word at `0x9d501040` is spoilt; the next pass must find exactly that one.
- Cross-bus: each block one line of `0x9d500000` is written over DM and read over PM, and the other way round.
- Timing: 16 line reads, first from memory and then from the cache, at L2 `0x20024000`, DDR `0x9d600000`, and DDR
  `0x9e0fa000` and `0x9e240000` (low 24 bits equal to stock's non-cacheable ranges), in turn, in core clocks.
- It reports 18 words from echo word 640 (magic `DDRC`); `link.c` answers `CMD_DDR` (`0x36`, development bases only)
  with them and the guard fault.

Procedure:

1. Build: `MODWERK_DT2_MEMORY_TEST=1 npm run machine:base -- digitakt-ii --stock <OS 1.17 .syx> --dev`, then link
   an image with it.
2. Boot it from RAM: `python sdk/machines/digitakt-ii/tools/dt2_link.py ramboot <image.syx>` (nothing is written
   to the flash).
3. `python sdk/machines/digitakt-ii/tools/dt2_link.py ddr --session ddr.json`. It waits for two passes and the self-test, then asks for each of:
   the sample pool loaded until full; sampling at the full length; module effects on all three sends with every
   track's sends up for a minute; another project loaded and this one again, and a new project. After each it
   waits for a whole pass. `ddr --watch 5` prints the report every 5 s instead.
4. Pass: no bad word, the self-test found its word, the cross-bus case never differed, no guard fault, and the
   control's sum changed while sampling. `ddr.json` holds every report, the four timings and the verdict.
5. Power-cycle to leave the test base.

Until it has passed on a unit, no released base places a buffer, and the top 16 MiB stay unused.
