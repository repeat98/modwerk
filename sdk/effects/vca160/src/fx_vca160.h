/* SPDX-License-Identifier: MIT
 * VCA160 for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz, one 32-frame stereo block a
 * call): a VCA compressor with a true-RMS detector, a per-track insert or a send effect.
 *
 * VCA160 is MaMarko's (Marko Brajkovic, braikomarko-hub; first dB666 in his own images), from octabam
 * modules/vca160 at ad1523f2, MIT licence (c) 2026 Sam Banks, kept in full in the Octatrack module's LICENSE
 * (sdk/octatrack/modules/vca160). This C port follows that module's float model (vca160_ref.py, class VCA160) and
 * is under the same licence. Port: Modwerk (Jannik Assfalg).
 *
 * Values: the dispatcher's row of 16 words a track, each a knob's value << 8 (fraction bits under an LFO), at the
 * Octatrack module's slot numbers (main[i] = slot i, setup[i] = slot 6 + i):
 *   0  THRS  main B  threshold, -50 dBFS RMS at 0 to 0 dBFS at 127 (linear in dB)            default 96 (-12.2 dB)
 *   1  RATI  main C  ratio: k = 0.992 v / 100 up to 100 (1:1 .. 120:1), then 1 + (v - 100) / 27
 *                    to k = 2 at 127 (-1:1); ratio = 1 / (1 - k)                            default 50 (2:1)
 *   2  OUT   main D  output gain, (v - 64) x 20 dB / 63.5: -20.2 dB at 0, 0 at 64, +19.8 at 127 default 64
 *   3  -     main F  unused (the Octatrack's KEY: the Digitakt II has no key bus)
 *   4  MIX   main G  dry to compressed, v / 128, 127 is the compressor alone, 0 the track exactly default 127
 *   5  -     main H  unused
 *   6  KNEE  setup B STEPPED, two zones: 0-63 HARD, 64-127 OVER (a 10 dB soft knee)              default 0 (HARD)
 *   7-11     setup   unused
 *   (the knobs of a track's FX page and its effect list, sdk/effects/README.md)
 * A word outside 0..127 << 8 | 255 is taken as its nearest end.
 *
 * Calls, as the base's insert dispatcher makes them (src/engine/elektron/dt2-sharc.ts, Dt2InsertEffect):
 *   fx_vca160_init(state, params)      when the track's effect becomes this one, before its first block
 *   fx_vca160(bus, state, params)      each block: bus[0..31] left, bus[32..63] right, in place
 * params may be 0: the values then come from fx_vca160_set (value 0..127 at a slot, as the other ports take
 * them), defaults after init.
 *
 * State: sizeof(struct fx_vca160) is 60 bytes, plain data (no pointers): it may be cleared or copied as a whole.
 */
#ifndef FX_VCA160_H
#define FX_VCA160_H

#include <stdint.h>

#ifndef FX_VCA160_FS
#define FX_VCA160_FS 48000              /* 44100 only for the comparison with the Octatrack's timing */
#endif
#define FX_VCA160_FRAMES 32             /* a block: bus[0..31] left, bus[32..63] right */
#define FX_VCA160_WORDS 16              /* a track's parameter row */

struct fx_vca160 {
    float s;                            /* the detector: the mean square through one pole (34.7 ms) */
    /* The values the last block ended on (the next block moves from these to its own in a line):
     * threshold in bits of mean square, k / 2, OUT in bits of gain plus 16, MIX and 1 - MIX. */
    float tb, kh, oa, mx, dr;
    int32_t soft;                       /* KNEE OVER */
    int32_t seeded;                     /* the values above are set */
    int32_t word[7];                    /* slots 0-6 as fx_vca160_set wrote them (value << 8), used when params is 0 */
};

void fx_vca160_init(struct fx_vca160 *s, const int32_t *params);
void fx_vca160_set(struct fx_vca160 *s, int index, int value);
void fx_vca160(float *bus, struct fx_vca160 *s, const int32_t *params);

#endif
