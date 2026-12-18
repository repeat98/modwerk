/* SPDX-License-Identifier: GPL-3.0-or-later
 * A machine module for the Model:Cycles base's table mw_machines (include/mc/machine.h): SINE on slot 6, a sine with
 * an envelope of its own, to try the table. COLOR is its level; SHAPE, SWEEP and CONTOUR only show their names and
 * defaults; DECAY sets how fast it fades; PITCH, FINE and the trig's note set the pitch as on every machine. Its
 * switch on PUNCH (the table mw_machine_switches: MACHINES held + PUNCH) plays it an octave lower. Its params (MACHINES
 * held + a knob, CC 20 .. 22): P1 Tune on COLOR, -12 .. +12 semitones; P2 Fold on SHAPE, a wavefolder; P3 Sub on SWEEP,
 * a sine an octave below at half level. CONTOUR has no param and shows "---".
 *
 *   python3 -B sdk/machines/model-cycles/tools/build_sites.py sdk/machines/model-cycles/elekloader/examples/sine.c \
 *       --contribute mw_machines=sine_machine:50 --contribute mw_machine_switches=sine_switch:50 -o sine.mwrm
 *   python3 sdk/machines/model-cycles/tools/mc_link.py test sine.mwrm --seconds 60
 *
 * update and render run in the audio interrupt, once a block of 32 frames each per track on the slot: update reads the
 * note's parameters (8.8 words), render writes 32 frames, Q31. A real machine ends render with the stock amp chain;
 * this one keeps its own envelope, so it needs nothing of the OS's but the voice's trig flag (+0x38, set in the block
 * after a trig). */
#include <stdint.h>
#include "../../include/mc/machine.h"

#define VOICE0 0x42308828u          /* track t's voice: VOICE0 + VSTRIDE * t */
#define VSTRIDE 0x31cu
#define V32(v, o) (*(volatile int32_t *)((v) + (o)))
#define P16(p, o) (*(const int16_t *)((p) + (o)))
#define A4_INC 38447u               /* 440 Hz at 48 kHz, 2^32 a cycle, >> 10 */

static struct { uint32_t phase, sub, inc; int32_t env, fall, level, fold, with_sub; } trk[6];

/* 2^(k / 12), Q14, k = 0 .. 12 */
static const uint16_t SEMI[13] = { 16384, 17358, 18390, 19484, 20643, 21870, 23170, 24548, 26008, 27554, 29193,
                                   30929, 32768 };

/* The phase increment of a note in semitones << 16 (0 .. 127). */
static uint32_t increment(int32_t note)
{
    int32_t d = (note >> 16) - 69, k = d % 12, oct = d / 12;
    uint32_t frac = (uint32_t)note & 0xffffu, r, inc;
    if (k < 0) {
        k += 12;
        oct--;
    }
    r = SEMI[k] + (((uint32_t)(SEMI[k + 1] - SEMI[k]) * (frac >> 4)) >> 12);
    inc = A4_INC * r >> 4;
    return oct >= 0 ? inc << oct : inc >> -oct;
}

const struct mw_machine sine_machine;

/* A fold: a sample of gain 1 + fold / 32 folded back at full scale, Q15. */
static int32_t folded(int32_t s, int32_t fold)
{
    s = s * (32 + fold) >> 5;
    for (int n = 0; n < 6 && (s > 32767 || s < -32767); n++)
        s = s > 32767 ? 65534 - s : -65534 - s;
    return s;
}

static int32_t sine(uint32_t phase)
{
    uint32_t x = phase >> 16;
    int32_t half = (int32_t)(x & 0x7fffu), s = (half * (32768 - half)) >> 13;
    if (s > 32767)
        s = 32767;
    return x & 0x8000u ? -s : s;
}

static void sine_update(int32_t pmod, char *v, const char *p)
{
    uint32_t t = ((uint32_t)(uintptr_t)v - VOICE0) / VSTRIDE;
    int32_t note, dec;
    if (t > 5)
        return;
    if (V32(v, 0x38)) {                     /* the block after a trig: a new note from the zero crossing */
        trk[t].phase = trk[t].sub = 0;
        trk[t].env = 32767;
    }
    note = pmod + ((int32_t)P16(p, 0x14) << 8) - (64 << 16) + (((int32_t)P16(p, 0x22) - 0x4000) << 3);
    if (mw_machine_switches(v) & MW_SWITCH_PUNCH)       /* the switch, read in the note's sound every block */
        note -= 12 << 16;
    note += (mw_machine_param(&sine_machine, p, 0) - 64) << 16;     /* P1 Tune: -12 .. +12 semitones */
    trk[t].fold = mw_machine_param(&sine_machine, p, 1);            /* P2 Fold */
    trk[t].with_sub = mw_machine_param(&sine_machine, p, 2);        /* P3 Sub */
    note = note < 0 ? 0 : note > 127 << 16 ? 127 << 16 : note;
    trk[t].inc = increment(note);
    trk[t].level = P16(p, 0x16) >> 8;
    dec = P16(p, 0x24) >> 8;
    dec = dec < 0 ? 0 : dec > 127 ? 127 : dec;
    trk[t].fall = 32767 - (((127 - dec) * (127 - dec)) >> 3);
}

static void sine_render(int32_t *out, char *v)
{
    uint32_t t = ((uint32_t)(uintptr_t)v - VOICE0) / VSTRIDE;
    int32_t i;
    if (t > 5 || trk[t].env < 16) {         /* idle: silence, and nothing more to do */
        for (i = 0; i < 32; i++)
            out[i] = 0;
        return;
    }
    for (i = 0; i < 32; i++) {
        int32_t s = sine(trk[t].phase);
        if (trk[t].fold)
            s = folded(s, trk[t].fold);
        if (trk[t].with_sub)
            s = (s + (sine(trk[t].sub) >> 1)) * 2 / 3;
        out[i] = (((s * trk[t].env) >> 15) * trk[t].level >> 7) << 14;   /* -12 dB of full scale at most */
        trk[t].phase += trk[t].inc;
        trk[t].sub += trk[t].inc >> 1;
    }
    trk[t].env = trk[t].env * trk[t].fall >> 15;
}

const struct mw_machine sine_machine = {
    MW_MACHINE_ABI, 6, 4, "SINE", 0,
    { { "Level", "LEV", 100, {0} }, { "Shape", "SHP", 10, {0} }, { "Sweep", "SWP", 20, {0} },
      { "Contour", "CTR", 30, {0} } },
    60, {0}, sine_update, sine_render,
    { { "Tune", "TUNE", 64, 52, 76, MW_PARAM_BIPOLAR }, { "Fold", "FOLD", 0, 0, 127, MW_PARAM_NUMBER },
      { "Sub", "SUB", 0, 0, 1, MW_PARAM_SWITCH }, { 0 } },
};

const struct mw_machine_switch sine_switch = { MW_MACHINE_SWITCH_ABI, MW_SWITCH_PUNCH, 0, &sine_machine };
