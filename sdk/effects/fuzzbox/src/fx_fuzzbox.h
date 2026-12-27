/* SPDX-License-Identifier: MIT
 * Fuzzbox for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): a per-track insert.
 * The design and the Octatrack engine are by jrs1717 (sdk/octatrack/modules/fuzzbox, MIT); this C port follows
 * that module's reference.py and is under the same licence.
 *
 * Parameter slots (fx_fuzzbox_set index, value 0..127):
 *   0 DIST (main B)   1 TONE (main C)   2 VOL (main D)   3 MIX (main F)   4, 5 unused (main G, H)
 *   6 MODE (setup B): 0-31 SUST, 32-63 VINT, 64-95 CLIP, 96-127 OCTV
 *   7 unused (setup C)   8 SPUT (setup D)   9-11 unused (setup F, G, H)
 *   (the knobs of a track's FX page and its effect list, sdk/effects/README.md)
 * Defaults: DIST 64, TONE 64, VOL 64, MIX 127, MODE SUST, SPUT 0.
 */
#ifndef FX_FUZZBOX_H
#define FX_FUZZBOX_H

#ifndef FX_FUZZBOX_FRAMES
#define FX_FUZZBOX_FRAMES 32        /* samples a block and channel: bus[0..31] left, bus[32..63] right */
#endif
#ifndef FX_FUZZBOX_FS
#define FX_FUZZBOX_FS 48000         /* 44100 only for the conformance test against the Octatrack model */
#endif

struct fx_fuzzbox_ch {              /* one channel's filter states */
    float hp;                       /* input high-pass */
    float bl;                       /* band-limit low-pass */
    float tl;                       /* tone low-pass */
    float th;                       /* tone high-pass (SUST) */
    float dc;                       /* DC blocker */
    float oct;                      /* OCTV's rectifier high-pass */
};

struct fx_fuzzbox {
    /* From fx_fuzzbox_set: the knobs as factors. */
    float d;                        /* DIST / 128 */
    float t, t2;                    /* TONE / 128 and its square */
    float vol4;                     /* 0.89 (VOL / 128)^4 */
    float mix;                      /* MIX / 128; 127 is exactly 1 */
    float sput;                     /* 0.15 (SPUT / 128)^2 */
    int want;                       /* the requested mode, 0 SUST .. 3 OCTV */
    /* The active mode and its constants (copied, no pointer). */
    int mode;
    float hpk, w, bias, sb, lk, c0, c1, b0, b1, p0, p1, p2;
    /* Six glides, targets and runs: G, KB, KT, M, VOL, MIX. */
    float tgt[6], run[6];
    float env;                      /* level follower */
    float peak;                     /* largest |input| of the block */
    int seeded, fading;
    struct fx_fuzzbox_ch ch[2];
};

void fx_fuzzbox_init(struct fx_fuzzbox *s);
void fx_fuzzbox_set(struct fx_fuzzbox *s, int index, int value);
void fx_fuzzbox(float *bus, struct fx_fuzzbox *s);

#endif
