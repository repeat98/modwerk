/* SPDX-License-Identifier: MIT
 * Air Chorus for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): a send effect.
 * A port of Chris Johnson's Airwindows Chorus (MIT), after the Octatrack module sdk/octatrack/modules/airwindows-chorus
 * (its upstream/ holds the pinned original, Airwindows commit e718c9bcfcdd736deeddb08bffe6bce2aa8e0eea).
 * Copyright (c) 2018 Chris Johnson. Digitakt II port copyright (c) 2026 Jannik Aßfalg, under the same MIT terms;
 * the full notice is in the LICENSE file at the root of this effect's folder.
 *
 * The values (fx_airwindows_chorus_set index = the params slot; value 0..127 like a DT2 knob, out-of-range values are
 * clamped; a knob k is k/128, and 127 is exactly 1, as on the Octatrack). The knobs are a send page's: A, B, C over
 * E, F, G, the sixth value on D on the chorus send (sdk/effects/README.md).
 *   slot   send knob  name  default  what the number means
 *   0      A          SPD   64       LFO rate k^4 x 7.0187 Hz (0 stops the LFO; 64 is 0.4387 Hz)
 *   1      B          RNG   64       centre delay k^4 x 92.513 ms (64 is 5.782 ms); at DEP 127 the sweep runs from
 *                                    0 to twice the centre
 *   2-4    -          -              unused
 *   5      G (D)      DEP   127      the sweep's depth and the air's amount: the original's wet, which there also
 *                                    sets dry/wet. 0 holds the read at the centre (a plain delay), 127 is the
 *                                    original at full wet.
 *   6-11   setup      -              unused (no setup values, no STEPPED values)
 * The output is the wet part alone: a send effect, whose dry/wet balance is the send's level. On the Octatrack the
 * same knob is MIX, dry/wet as well; the base pins a value labelled MIX fully wet on a send and hides it, which made
 * this one a fixed full depth, so here it is the depth alone.
 * fx_airwindows_chorus_init sets those defaults; the first block after init starts every glide on its target. The
 * output is silent for the first 16 blocks after init (10.7 ms) while the rings are cleared a slice a block.
 *
 * Two ways in:
 *   - the dispatcher's ("api": "params"; effect.json names the two entries): fx_airwindows_chorus_start(s, params)
 *     when the effect is chosen, fx_airwindows_chorus_run(bus, s, params) once a block. They read slots 0, 1 and 5 of
 *     the row (value << 8; the fraction bits are dropped) and hand a changed value to fx_airwindows_chorus_set.
 *     Nothing else runs at a choice: no glue clears the state, init writes only the 84 bytes before the rings.
 *   - the port's own (its tests): fx_airwindows_chorus_init(s), fx_airwindows_chorus_set(s, slot, 0..127),
 *     fx_airwindows_chorus(bus, s).
 *
 * Level: what goes into the delay rings is limited to +-FX_AIRWINDOWS_CHORUS_FULL_SCALE (default 1.0, the bus value
 * that is 0 dBFS), as the Octatrack's store into its ring saturates at full scale. Without the limit the air stage's
 * resonance at Nyquist builds up to 49x (+34 dB) on a steady full-scale Nyquist tone. With it the wet part is at most
 * 1.02 x full scale (the three-point read's /50 correction), and so is the output.
 *
 * A send-only effect (DT2_FX_SEND_ONLY): one instance. Memory: the state holds both delay rings,
 * 2 x (FX_AIRWINDOWS_CHORUS_LINE + 2) floats; sizeof(struct fx_airwindows_chorus) is 71,524 bytes (plain data, no
 * pointers), plus 512 bytes of scratch in the .c shared by all calls (one instance, not reentrant). */
#ifndef FX_AIRWINDOWS_CHORUS_H
#define FX_AIRWINDOWS_CHORUS_H

#include <stdint.h>

#define FX_AIRWINDOWS_CHORUS_FRAMES 32   /* one block: bus[0..31] left, bus[32..63] right; must be even */
/* A channel's ring. A read reaches 8,883 samples back (2 x 4,440.62 + 2) and the block's 32 writes come before its
 * reads, so 8,883 + 32 = 8,915 is the least ring in which no write clobbers a sample before its read (tested: 8,914
 * changes the output, 8,915 gives the bits of 16,384). 8,928 is the next multiple of 32, so the write position stays
 * a multiple of 32: under selsim (cache off, state in L2) a gliding block cost 16,846 cycles with 8,928, 8,944, 8,960
 * or 16,384 and 18,635-18,694 with 8,916, 8,918 or 9,214 (cause not found). Not a power of two: the read position
 * wraps with compares. */
#ifndef FX_AIRWINDOWS_CHORUS_LINE
#define FX_AIRWINDOWS_CHORUS_LINE 8928
#endif
#ifndef FX_AIRWINDOWS_CHORUS_FULL_SCALE
#define FX_AIRWINDOWS_CHORUS_FULL_SCALE 1.0f
#endif

struct fx_airwindows_chorus {
    float spd_t, rng_t, dep_t;          /* targets, from fx_airwindows_chorus_set: phase counts a sample,
                                           samples, depth 0..1 */
    /* The glides, each as its distance from the target (value = target + e), which decays geometrically to 0 and
     * so never stalls short of the target as a float one-pole near a large value does: */
    float e_spd;                        /* SPD: one pole */
    float e_rng1, e_rng2;               /* RNG: two cascaded poles */
    float e_dep1, e_dep2;               /* DEP: two cascaded poles */
    float air[2][3];                    /* the air stage per channel: previous input, even, odd */
    uint32_t phase;                     /* the LFO: a full cycle is 2^32; starts at a quarter (pi/2) */
    int32_t wp;                         /* the write position, 0..LINE-1 */
    int32_t seeded;                     /* 0 after init: the first block starts the glides on their targets */
    int32_t cold;                       /* blocks left of the cold start (16 after init, then 0) */
    int32_t seen[3];                    /* fx_airwindows_chorus_run: slots 0, 1 and 5 as last applied */
    float line[2][FX_AIRWINDOWS_CHORUS_LINE + 2]; /* + positions 0 and 1 again; not cleared by init (see the .c) */
};

void fx_airwindows_chorus_init(struct fx_airwindows_chorus *s);
void fx_airwindows_chorus_set(struct fx_airwindows_chorus *s, int index, int value);
void fx_airwindows_chorus(float *bus, struct fx_airwindows_chorus *s);
void fx_airwindows_chorus_start(struct fx_airwindows_chorus *s, const int32_t *params);
void fx_airwindows_chorus_run(float *bus, struct fx_airwindows_chorus *s, const int32_t *params);

#endif
