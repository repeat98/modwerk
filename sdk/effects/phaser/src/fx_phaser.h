/* SPDX-License-Identifier: MIT
 * Phaser 4-12 for the Digitakt II's sound chip (ADSP-21569 SHARC+, 48 kHz), in C.
 *
 * A port of the Octatrack module sdk/octatrack/modules/phaser (engine.asm, specified by its reference.py): a chain of
 * 4, 6, 8 or 12 first-order all-pass filters on one swept coefficient, with feedback around the chain, mixed with the
 * dry track so 2, 3, 4 or 6 notches sweep with a triangle LFO on an octave scale (80 Hz .. 10.24 kHz).
 *
 * Original design and code by Jannik Assfalg (repeat98), MIT licence (see LICENSE beside this file). The all-pass
 * phaser is a textbook technique; no product's code, tables or names.
 *
 * The twelve values (0..127 each, as a Digitakt II knob):
 *
 *   index  knob           name  default  meaning
 *   0      main B         SPD   40       FREE: 0.042 Hz (0) .. 7.8 Hz (127), (16 + 3000 (v/128)^2) * 44100 / 2^24 Hz;
 *                                        BEAT: v / 16 picks one sweep in 8 bars, 4, 2, 1, 1/2, 1/4, 1/8, 1/16
 *   1      main C         DEP   80       sweep depth either side of CENT, up to 3.5 octaves at 127
 *   2      main D         FB    64       feedback (v - 64) / 64 * 0.8: -0.8 (0) .. 0 (64) .. +0.7875 (127)
 *   3      main F         CENT  64       sweep centre, 80 Hz * 2^(7 v / 128): 80 Hz (0), 905 Hz (64), 9.7 kHz (127)
 *   4      main G         MIX   127      0 the dry track exactly; 127 dry and swept in equal parts (deepest notches)
 *   5      main H         -              unused
 *   6      setup B        STGS  0        0-31: 4 stages, 32-63: 6, 64-95: 8, 96-127: 12; a change clears the chain
 *   7      setup C        -              unused
 *   8      setup D        SYNC  0        0-63: FREE, 64-127: BEAT (the track's tempo from fx_phaser_tempo, 120 until set)
 *   9-11   setup F, G, H  -              unused
 * The knobs are a track's FX page and its effect list (sdk/effects/README.md).
 *
 * The indices are the Octatrack module's own slot numbers (page 1 slots 0-5, page 2 slots 6-11), so the values keep
 * the Octatrack's order: STGS on its setup knob A, SYNC on C. STGS and SYNC are stepped values in the record, as on
 * the Octatrack (4 and 2 words); the base hands over the middle of the chosen word's zone of 0..127.
 *
 * Memory: struct fx_phaser is the whole instance, plain data with no pointers: 296 bytes (sizeof, the same on the
 * SHARC with selcc -char-size-8 and on x86-64). fx_phaser()'s frame is 576 bytes of stack (three 32-float arrays
 * and saved registers). No other data: the coefficient table is written into the struct by fx_phaser_init's code,
 * and nothing calls a library (no divide, no conversion helper), so the code links alone into the base's insert range.
 *
 * Where it differs from the Octatrack's engine.asm on purpose:
 *  - 48 kHz: the table is computed for fs = 48000 (the notches and the sweep rates sit at the same Hz as at 44.1 kHz)
 *    and the glide step is 1 - (63/64)^(44100/48000), the same 1.45 ms.
 *  - Float, no saturation: engine.asm limits every 24-bit word at full scale, which acts only when FB is near either
 *    end and the track is loud (its README's limitation). On the float bus the chain is left unclipped: with FB at
 *    +-0.8 the ringing peaks reach about 2.5x a full-scale input, and stay bounded (the loop gain is below 1).
 *  - The sweep's phase is 32 bits, not 48: rates differ from engine.asm's by up to about 1e-6.
 *  - SYNC BEAT follows the tempo given to fx_phaser_tempo: the tempo the track's steps run at, the project's tempo times
 *    the track's speed (the base's glue passes it from the timing record, sdk/effects/include/fx_time.h). The
 *    Octatrack version reads the project's tempo alone.
 *  - Denormals: the SHARC flushes them to zero; a silent input decays to exact zeros (engine.asm's fixed point can
 *    hold a few LSB of limit cycle at low CENT and strong FB instead).
 */
#ifndef FX_PHASER_H
#define FX_PHASER_H

#include <stdint.h>

#ifndef FX_PHASER_FS
#define FX_PHASER_FS 48000   /* 44100 only for the comparison build against the Octatrack reference model */
#endif

#define FX_PHASER_FRAMES 32
#define FX_PHASER_MAX_STAGES 12
#define FX_PHASER_VALUES 12

struct fx_phaser {
    /* what fx_phaser_set computes */
    float target[4];                 /* CENT, DEP, FB, MIX: where the glides go */
    uint32_t inc;                    /* the sweep's phase step a sample, 2^32 a cycle */
    int32_t stages;                  /* 4, 6, 8 or 12 */
    float bpm;                       /* BEAT's tempo, above 0 to 600 (120 when not above 0) */
    uint8_t value[FX_PHASER_VALUES]; /* the twelve values as last set */
    float tab[16][2];                /* segment k: the all-pass coefficient at x = k / 16, the step to k + 1 */
    /* state */
    float run[4];                    /* CENT, DEP, FB, MIX as they glide */
    uint32_t phase;                  /* the sweep: a triangle on |phase| */
    int32_t fresh;                   /* 1 until the first block: the glides start at their targets */
    float z[2][FX_PHASER_MAX_STAGES];/* each all-pass stage's state, left then right */
    float fbz[2];                    /* the chain's last output, fed back, left and right */
};

void fx_phaser_init(struct fx_phaser *s);
void fx_phaser_set(struct fx_phaser *s, int index, int value);
void fx_phaser(float *bus, struct fx_phaser *s);

/* Not one of the twelve values: the tempo in BPM for SYNC BEAT, the one the track's steps run at (the project's tempo
 * times the track's speed, 3.75 to 600 on the Digitakt II). The base's glue (FX_INSERT_TEMPO) calls it at init and
 * whenever the timing record's tempo or step changes. Not above 0 reads 120, over 600 600. */
void fx_phaser_tempo(struct fx_phaser *s, float bpm);

#endif
