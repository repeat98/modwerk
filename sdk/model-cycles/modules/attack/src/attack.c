/* SPDX-License-Identifier: GPL-3.0-or-later
 * Attack for the Model:Cycles base (include/mc/voice.h): a rise time for every track's sound, whatever its machine.
 * MACHINES held + DECAY turns it (also p-locks, LFO, velocity, Control All, CC 73); the popup reads "Amp Attack" and
 * shows a picture for the value, as Amp Decay's (gen_pictures.py). 0 leaves the machine's own rise and every trig as
 * stock plays it. Up to 3 s; the knob's curve has the shape of the stock DECAY's, each value its own
 * time (gen_table.py).
 *
 *   python3 -B <modwerk>/sdk/machines/model-cycles/tools/build_sites.py attack.c \
 *       --contribute mw_voice_hooks=attack_hook:50 --contribute mw_sound_word=attack_word:50 -o attack.mwrm
 *
 * The voice (OS 1.13): +0x34 a trig this block, +0x38 a trig the block before (the voice loop copies +0x34 there after
 * the render; the machine starts its note and the envelope its attack on +0x38), +0x230 the envelope's level (0 silent,
 * 0x80000000 full: it runs negative), +0x234 the level the VCA ramps from, +0x23c its stage (0 attack, 1 decay, 2 hold),
 * +0x244 the note's end seen, +0x248 the attack's step a block (each machine sets it as it likes: TONE never, KICK at
 * once, PERC and SNARE their own), +0x24c GATE on (the envelope holds at the top while the note lasts).
 *
 * The rise: after the machine's update the step at +0x248 is ours while the word is above 0, and the machine's again
 * when it returns to 0.
 * GATE: stock's envelope notes the note's end in every stage but reads it only once the attack is at the top, so with
 * GATE on a short note still plays the whole rise and then the decay. While the word is above 0 and GATE is on, a note
 * that ends during the rise turns the envelope to its decay at once, from the level it reached. GATE off stays stock's:
 * the rise and the decay always play out.
 * A trig on a track that still sounds: stock's VCA pulls the old note to 0 in the trig's block (0.67 ms) and the next
 * block starts at 0, a click that a slow attack lays bare. While the word is above 0 the trig is held back FADE blocks:
 * `before` hides it from the machine and the VCA, the old note plays on and the envelope, held, falls to 0 on an S
 * curve; then the trig is given back and plays as stock's, from silence. The note starts FADE blocks later. */
#include <stdint.h>
#include "../../../../machines/model-cycles/include/mc/voice.h"
#include "attack_table.h"
#include "attack_pictures.h"

#define FADE 3                       /* blocks of 32 frames: 2.0 ms */
#define AUDIBLE 0x0020c49bu          /* |level| above -60 dB (2^31 / 1000): the old note sounds */
#define TRIG 0x34
#define LEVEL 0x230
#define STAGE 0x23c
#define END_SEEN 0x244
#define STEP_AT 0x248
#define GATE_ON 0x24c
#define V32(v, o) (*(volatile int32_t *)((v) + (o)))

/* 1 - (3x^2 - 2x^3) at x = 1/3, 2/3, 1: the share of the old level at the end of each fade block, Q15 */
static const int16_t FALL[FADE] = { 24272, 8496, 0 };

static struct { uint32_t machine, ours; int32_t from; uint8_t set, fading, held; } trk[6];

static void attack_before(uint32_t t, char *voice, const char *params)
{
    int32_t level;
    if (t >= 6)
        return;
    if (trk[t].held) {                       /* the fade is over: the trig plays now, as stock's */
        trk[t].held = 0;
        V32(voice, TRIG) = 1;
        return;
    }
    if (trk[t].fading) {                     /* a trig during the fade joins the one held back */
        V32(voice, TRIG) = 0;
        return;
    }
    if (!V32(voice, TRIG) || mw_sound_word_of(params) <= 0)
        return;
    level = V32(voice, LEVEL);
    if ((uint32_t)(level < 0 ? -level : level) <= AUDIBLE)
        return;                              /* silent: no click to hide, no delay */
    V32(voice, TRIG) = 0;
    trk[t].from = level;
    trk[t].fading = FADE;
}

static void attack_updated(uint32_t t, char *voice, const char *params)
{
    volatile uint32_t *step = (volatile uint32_t *)(voice + STEP_AT);
    int32_t v = mw_sound_word_of(params);
    if (t >= 6)
        return;
    if (v > 0) {
        uint32_t ours = ATTACK_STEP[v > 127 ? 127 : v];
        if (!trk[t].set || *step != trk[t].ours)
            trk[t].machine = *step;          /* the machine's own, or its newest */
        *step = ours;
        trk[t].ours = ours;
        trk[t].set = 1;
        if (!trk[t].fading && V32(voice, GATE_ON) && V32(voice, STAGE) == 0 && V32(voice, END_SEEN)) {
            V32(voice, STAGE) = 1;               /* the note ended during the rise: decay from here */
            V32(voice, END_SEEN) = 0;
        }
    } else if (trk[t].set) {
        if (*step == trk[t].ours)
            *step = trk[t].machine;
        trk[t].set = 0;
    }
    if (trk[t].fading) {                     /* held: the VCA ramps to this block's share of the old level */
        unsigned i = FADE - trk[t].fading;
        V32(voice, STAGE) = 2;
        V32(voice, END_SEEN) = 0;
        V32(voice, LEVEL) = (trk[t].from >> 15) * FALL[i];   /* no 64-bit product: |from >> 15| <= 65536 */
        if (--trk[t].fading == 0)
            trk[t].held = 1;
    }
}

const struct mw_voice_hook attack_hook = { MW_VOICE_HOOK_ABI, { 0 }, attack_before, attack_updated };
/* "Amp Attack" on two lines, as stock's "Amp Decay"; the base shows the value 0 .. 127 and the picture for it
 * (gen_pictures.py). */
const struct mw_sound_word attack_word = { MW_SOUND_WORD_ABI, 0, 127, "Amp Attack", "ATK", 0, ATTACK_PICTURES,
                                           ATTACK_FRAMES, { 0 } };
