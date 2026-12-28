# BBD Delay 0.1.3-experimental release resource bounds

Native source: the released folder (`bbd.asm`, `stopkill.s`, `manifest.py`,
`runtime.json`, `bbd_ref.py`). MAIN OS SHA-256 of the private native card build
of BBD beside the stock effects, as `perf.py` builds it:
`1716024f47b579a1859a398fdc89d0e05494a5d4c0fee771e09d37e0c1528ff6`.
The browser's match (`sdk/native-comparisons/bbd.json`) is still 0.1.2's; 0.1.3's
USB package is built and ran on the unit on 28 December 2026 (TESTING.md).

## Software cycle upper bound

Basis: 44.1 kHz, 16 frames/block, eight FX2 instances, four per core.

**Sample work.** `tools/build/cycle_count.py` prices the per-sample loop at
228 modeled cycles, every word of it: the bucket tick, HPF's section and the
skip past it. A block holds at most 16 samples, split or not:
`16 * 228 = 3,648`.

**Per-call work**, a union bound over the assembled program (1,065 words):

| part | modeled cycles |
| --- | ---: |
| every word outside the sample loop and the helpers, once: init (112, with the constant table), the per-call prologue with both the clear path and the run path (612), the tail (15) | 739 |
| extra iterations of the fixed loops: init zeroing (121), the clear's five loops (255 + 50 + 25 + 5 + 5), the three per-call 24-step divides (3 x 23) | 530 |
| the coefficient rotation, up to nine passes in the clear call before a reset: 8 extra x 45 words | 360 |
| helper bodies: ten `bbsect` calls, nine for the rotation and one for HPF's section (47 words + 23 extra divide steps each; `bbpole` is smaller), and two `bbexp2` (23 each: LIM and HPF) | 746 |
| control overheads beyond the word count: 20 `do` x 4, 13 `bsr`/`rts` pairs x 6, 39 branches x 4 (each rotation pass's two counted) | 314 |
| **total** | **2,689** |

Rounded up to **2,750 modeled cycles/call**. Charging the clear path and the
run path together, and the reset's nine-section rotation on every call, keeps
it a ceiling for any call.

Two calls per block cover a trigger split. The per-instance block bound is
`3,648 + 2 * 2,750 = 9,148`; four instances cost **36,592/core/block**. The SDK
module allowance is `3,120 * 16 = 49,920`, leaving 13,328 modeled cycles. The
original stock/scheduling reserve is kept outside this allowance. This is a
conservative code-word model, not a whole-instrument contention or wall-clock
guarantee; companion custom effects must fit the remaining budget separately.

## The dearest block the code can run

Counted along the assembled code, for calls that play audio:

| part | executed instructions |
| --- | ---: |
| a sample on which the clock ticks, HPF on | 222 |
| a sample without a tick, HPF on | 192 |
| a call's own work, LIM dividing (24 steps), TONE at 64 or above: a STGS fade's first or last call | 611 |
| the same inside the fade | 609 |
| the same with no fade, MIX 127 | 607 |

A tick comes at most every 2.15 samples (TIME 0), so 16 samples hold at most 8.
A split block holds two calls, and only one can start or end a fade:
`8 * 222 + 8 * 192 + 611 + 609 = 4,532`, 283.25 a sample; unsplit
`3,312 + 611 = 3,923`, 245.19. The call after a reset adds a few instructions
to snap to TIME, but its envelope is 0, so LIM does not divide in it. A clear
runs no sample loop: at most 1,224 instructions a call. `dsp_host -meter`
reaches exactly 4,532 and 3,923 (320 renders of loud loops, trig splits 0-15,
STGS fades and moving knobs) and never more. **284 is the figure to declare**;
the `cost` gate in `verify.py` fails above it. 0.1.2 reaches 404.50 in the same
renders.

The cycle model with pipeline stalls (`sdk/cycle-scan`'s `analyze`), over every
path of such a call, prices the dearest split block at 5,662 cycles, 353.9 a
sample, and the dearest unsplit one at 4,618, 288.6 (0.1.2, from traces: 594 and
532).

For comparison, the matched emulator benchmark (TESTING.md), which subtracts
what the empty effect runs, measures at most 278.69 executed instructions per
sample with a trig split at every position (0.1.2: 399.31, 0.1.0: 439.44). On the
owner's MKII (15 October 2026, `evidence/usb-hardware.md`) one instance of 0.1.1
cost 453-469 chip cycles a sample at the default settings and 527 at the
dearest, 1.44-1.46 cycles an executed instruction. No unit has timed 0.1.3.

Commands: `python3 modules/bbd/verify.py` (including the no-op loop marker
proof), `dsp_asm -sym` for the label addresses and `dsp56kDisassemble` for the
control-flow census: no `rep`, no recursion, no helper calls a helper, and no
backward loop outside the priced sample loop other than those counted above.

## Exact reserved memory

Per instance: the stock FX2 allocation, `256 * 3 + 16,384 * 3 = 49,920` bytes.
BBD uses X state `r7+$00..$79` (122 words) of the 256-word X block, and of the
16,384-word Y buffer `base+$1000..$204b` (4,172 words, the `extent` gates): the
ring (at most 4,095 words; 4,096 cleared) and 76 words of coefficients and
constants from `base+$2000`; the rest is reserved, unused padding.

Shared: two 1,065-word P programs (6,390 bytes; `P:0x01000..0x01429` and
`P:0x00dc0..0x011e9`, in the space of SPRING REV and PLATE REV), the system
stack on both cores (72 bytes, below), the cloned 416-byte FX2 descriptor at
`0x400D6B20`, the 54-byte STGS label formatter at `0x400D6CC0` and the stop
kill's ColdFire code (32 bytes in the runtime arena on card builds; 22 bytes in
the base's module pool over USB, counted at 32): **6,964 bytes**. Eight
instances total **406,324 bytes**.

Stack: the deepest nesting is the dispatcher's call, the rotation's `do`, a
`bsr bbsect` and its divide's `do`: six system-stack entries (two 24-bit words
each) per core. The sample loop nests less (call, `do`).

DSP numbers are logical 24-bit words; descriptor and formatter counts use byte
accounting. BBD reuses the stock instance buffers and dispatcher stack. There
is no authored heap or SDRAM allocation. The ColdFire stop kill is a
straight-line hook (card builds: a detour at `0x40004d0c`, no stack) or an
event handler the base calls with two arguments (no stack of its own); neither
calls anything. Its
constants are inline program immediates. `init` leaves r1/n1/m1 unchanged. The
eight-instance guard and dirty-start gates cover software isolation; they do
not claim hardware canaries.
