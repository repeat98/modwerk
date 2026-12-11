/* SPDX-License-Identifier: MIT
 * TZ Flanger for the Digitakt II sound chip (ADSP-21569, float, one 32-sample stereo block a call).
 * Copyright (c) 2026 repeat98, MIT (LICENSE beside src/, the Octatrack module's). A port of
 * sdk/octatrack/modules/flanger: reference.py there is the specification; this is its arithmetic in
 * floats. Idea: the FLNG and PHSR modes of Sam Banks' MODULATION in octabam; the design and code are
 * Modwerk's own. The through-zero design is the textbook one (Dattorro, "Effect Design, Part 2", JAES 1997).
 *
 * Parameter slots (value 0..127 like a DT2 knob; out-of-range values are clamped):
 *   0  B  SPD   sweep rate, SYNC FREE: 0.03 Hz at 0 to 9.8 Hz at 127, a cube        default 40
 *   1  C  DEP   sweep depth either side of MAN's centre, 0 to 2.8 ms, a square law  default 64
 *   2  D  FB    feedback of the swept tap, signed: 64 none, 0 -0.9, 127 +0.886       default 64
 *   3  F  MAN   the sweep's centre: 0 through zero, 127 is 8.6 ms past it           default 0
 *   4  G  MIX   0 the reference alone (the track 2.9 ms late), 127 half and half    default 127
 *   5  H  -     unused
 *   6  setup B  SYNC  nine zones of the 0..127 range (value * 9 / 128):              default 0 (FREE)
 *                     FREE, 8BAR, 4BAR, 2BAR, 1BAR, 1/2, 1/4, 1/8, 1/16
 *   7  setup C  POL   0..63 POS, 64..127 NEG                                         default 0 (POS)
 *   8..11       -     unused
 * (The knobs of a track's FX page and its effect list, sdk/effects/README.md. SYNC and POL are stepped in the record,
 * with the Octatrack's words; the base hands over the middle of the chosen word's zone.)
 * The tempo SYNC follows is not one of the twelve slots: fx_flanger_tempo() sets it, the tempo the track's steps run
 * at (the project's tempo times the track's speed, 3.75 to 600 BPM; the base's glue passes it from the timing record,
 * sdk/effects/include/fx_time.h). 120 BPM after init; a value not above 0 reads as 120, over 600 as 600. The
 * Octatrack module reads the project's tempo alone, clamped to 30-300.
 *
 * Memory: the state holds both delay lines, 2 x 1,024 floats; sizeof(struct fx_flanger) is 8,276 bytes
 * on the SHARC (no pointers, plain data: it may be copied or cleared as a whole). */
#ifndef FX_FLANGER_H
#define FX_FLANGER_H

#include <stdint.h>

#ifndef FX_FLANGER_FS
#define FX_FLANGER_FS 48000             /* the sample rate; 44100 builds the Octatrack's timing for the tests */
#endif
#define FX_FLANGER_FRAMES 32            /* one block: bus[0..31] left, bus[32..63] right */
#define FX_FLANGER_LINE 1024            /* a channel's line, a power of two (the longest tap is 691 at 48 kHz) */

struct fx_flanger {
    /* glide targets, from fx_flanger_set */
    float dep_t, man_t, fb_t, h_t, hm_t;
    /* the glides' running values, moved 1/64 of the way a sample at 44.1 kHz (1.45 ms) */
    float dep, man, fb, h, hm;
    float glide;                        /* the glide's coefficient at FX_FLANGER_FS */
    float lp[2];                        /* the 5 Hz DC block's low-pass, per channel */
    uint32_t phase, inc;                /* the sweep: a full cycle is 2^32 */
    int32_t wp;                         /* the write position, 0..FX_FLANGER_LINE-1 */
    int32_t spd, sync, mix, pol;        /* the knob values the rate and hm are made from */
    float bpm;
    float line[2][FX_FLANGER_LINE];
};

void fx_flanger_init(struct fx_flanger *s);
void fx_flanger_set(struct fx_flanger *s, int index, int value);
void fx_flanger_tempo(struct fx_flanger *s, float bpm);
void fx_flanger(float *bus, struct fx_flanger *s);

#endif
