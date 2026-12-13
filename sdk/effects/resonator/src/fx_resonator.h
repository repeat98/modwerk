/* SPDX-License-Identifier: MIT
 * Resonator for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): a per-track insert.
 * Copyright (c) 2026 Jannik Aßfalg, MIT (the Octatrack module's LICENSE). A port of
 * sdk/octatrack/modules/resonator (0.1.0-experimental); its resonator.asm and tables.py are the specification,
 * tests/model48.py the definition at 48 kHz. The Colundi sequence is Aleksi Perälä's (colundi.net), carried as the
 * Octatrack module carries it (used with the owner's permission recorded on 23 November 2026).
 *
 * Called as the insert dispatcher calls a C effect (src/engine/elektron/dt2-sharc.ts):
 *   fx_resonator_init(state, params)   when the track's effect changes, before its first block
 *   fx_resonator(bus, state, params)   once a 32-sample block: bus[0..31] left, bus[32..63] right, in place
 * params: the track's row of 16 words, a value as stock's (the knob's value << 8, fraction bits under an LFO);
 * slots 0-5 main, 6-11 setup, as dt2_fx_resonator in fx-fixture.c:
 *   0 PTCH  0..127   the root: a MIDI note (69 = 440 Hz), with COLN a Colundi degree (78 = 440 Hz)   default 57
 *   1 CHRD  STEPPED  14 zones: OCT 5TH SUS2 SUS4 MAJ MIN MAJ7 MIN7 DOM7 DIM AUG ADD9 5THS 4THS      default 37 (MAJ)
 *   2 DCAY  0..127   ring to -60 dB: 25 ms x 400^(DCAY/127), 0.5 s at 64, 10 s at 127               default 64
 *   3 TONE  BIPOLAR  the exciter: below 64 a low-pass 150 Hz..20 kHz, 64 flat, above a high-pass 20 Hz..3 kHz
 *   4 GAIN  0..127   the ring's level, GAIN/32 (32 is 0 dB, 127 +12 dB); an LFO's fraction counts     default 32
 *   5 MIX   0..127   constant power: dry (1 - MIX/128)^2, ring sqrt(1 - dry^2); 0 passes the dry      default 64
 *   6 COLN  STEPPED  2 zones: NOTE, COLUN                                                            default 0
 *   7 TYPE  STEPPED  7 zones: PURE STRNG TUBE BAR PLATE DRUM BELL                                    default 19 (STRNG)
 *   8 VOIC  STEPPED  4 zones: 1 2 3 4 voices                                                         default 64 (3)
 *   9 SCAL  STEPPED  121 zones: OFF, then C..B x MAJ MIN DOR PHR LYD MIX HMI MMI PMA PMI             default 0
 *   10, 11  unused
 * A STEPPED value's zone is value * count / 128, as the setup page cuts it (mk2/fx.h).
 *
 * The state is plain data (no pointers): sizeof(struct fx_resonator) is 168 bytes a track; init clears it. Nothing
 * is kept in file statics; the block's scratch (384 bytes) is on the stack. */
#ifndef FX_RESONATOR_H
#define FX_RESONATOR_H

#include <stdint.h>

#define FX_RESONATOR_FRAMES 32          /* one block: bus[0..31] left, bus[32..63] right */
#define FX_RESONATOR_MODES 8            /* the partials, shared by one to four voices */

struct fx_resonator_mode {
    float c, s;                         /* r cos w, r sin w */
    float u, v;                         /* the rotation's state, the ring at 1/16 */
    float g;                            /* input gain x the partial's level; 0 leaves it out (it rings down) */
};

struct fx_resonator {
    struct fx_resonator_mode m[FX_RESONATOR_MODES];
    float lp;                           /* TONE's one-pole */
    int32_t key;                        /* the tuning's inputs at the last retune, packed; -1 none yet */
};

void fx_resonator_init(struct fx_resonator *s, const int32_t *params);
void fx_resonator(float *bus, struct fx_resonator *s, const int32_t *params);

#endif
