/* SPDX-License-Identifier: MIT
 * FET76 for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): a feedback FET peak limiter,
 * a per-track insert or a send effect. Copyright (c) 2026 Sam Banks (octabam, MIT); the FET76 design is MaMarko's
 * (Marko Brajkovic, braikomarko-hub), written with Claude (Anthropic) in octabam. This C port follows the Octatrack
 * module sdk/octatrack/modules/fet76 (its fet76_ref.py is the definition) and is under the same licence: see that
 * module's LICENSE.
 *
 * Called as the dispatcher calls a C effect (src/engine/elektron/dt2-sharc.ts, Dt2InsertEffect):
 *   fx_fet76_init(state, params)       when the track's effect becomes FET76, before its first block
 *   fx_fet76(bus, state, params)       one 32-frame stereo block in place: bus[0..31] left, bus[32..63] right
 * params is the track's row of 16 words, each the knob's value << 8 (an LFO adds a fraction in the low 8 bits);
 * a null params reads as the record's initial values. The values (the record sdk/effects/fet76/effect.json):
 *   slot  page   label  kind      initial  meaning
 *   0     main   INPT   BIPOLAR   64       input into the fixed threshold, (v - 64) x 30 / 63.5 dB: -30.2 .. +29.8
 *   1     main   OUTP   BIPOLAR   64       output after the limiter, the same law
 *   2     main   ATK    PLAIN     100      attack time constant, 1 = 800 us .. 127 = 20 us (log); 0 = OFF
 *   3     main   REL    PLAIN     64       release after held limiting, 0 = 1.1 s .. 127 = 50 ms (log)
 *   4     main   RATI   STEPPED   77       zones of value x 5 / 128: 4:1, 8:1, 12:1, 20:1, ALL
 *   5     main   MIX    PLAIN     127      wet share MIX / 127: 127 the limiter alone, 0 the dry track exactly
 *   6     setup  REV    STEPPED   0        zones of value x 2 / 128: LN, BLUE
 *   7-15         -                         ignored
 *
 * The state is plain data, 16 bytes a track; no buffer, no pointer, nothing shared between tracks. */
#ifndef FX_FET76_H
#define FX_FET76_H

#include <stdint.h>

#ifndef FX_FET76_FRAMES
#define FX_FET76_FRAMES 32          /* frames a block and channel */
#endif
#ifndef FX_FET76_FS
#define FX_FET76_FS 48000           /* 44100 only for the conformance build against the Octatrack model */
#endif

struct fx_fet76 {
    float ua;                       /* C27's charge, in u units: the gain cell's G = 1 / (1 + ua) */
    float ub;                       /* C22's charge, coupled to C27, released through REL */
    float ml, mr;                   /* the residue's 8 Hz mean a channel (the coupling capacitors) */
};

void fx_fet76_init(struct fx_fet76 *s, const int32_t *params);
void fx_fet76(float *bus, struct fx_fet76 *s, const int32_t *params);

#endif
