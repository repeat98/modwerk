/* SPDX-License-Identifier: GPL-3.0-or-later */
// HH Alloy for the Analog Rytm MKII (OS 1.74): HH ALLOY, a digital hi-hat. One original
// hit by chevyone plays from a 6-bit table at 32 kHz through an envelope, with a strike
// and a colour tilt (ha_rom.c), computed on the ColdFire. The track's own analog filter,
// AMP and OVR come after it: the Modwerk base sends the voice's stream there
// (modwerk/voice.h). The synth engine of HA06..HA20 (ha_dsp.c) builds with -DHA_SYNTH.

#include <stdint.h>
#include "analog-rytm-mk2/machines.h"
#include "modwerk/voice.h"

#define SLOT 41

// The knobs, by sound index (play.knob[i] is index 9 + i). Slot 41's SYNTH page shows
// A 10, B 13, C 15, D 11 / E 16, F 14, G 12, H 9 (sdk/machines/analog-rytm-mkii/README.md).

#ifndef HA_SYNTH
// The page reads TUN DEC STK COL / - - - LEV.
#include "ha_rom.h"

enum { K_LEV, K_TUN, K_COL, K_DEC = 4, K_STK = 6 };

static struct ha_rom_voice voices[8];

static void knobs(const struct mw_voice_play *p, struct ha_rom_knobs *k)
{
    k->tun = p->knob[K_TUN];
    k->dec = p->knob[K_DEC];
    k->stk = p->knob[K_STK];
    k->col = p->knob[K_COL];
    k->velocity = p->velocity;
}

static void ha_on_hit(int v, const struct mw_voice_play *p)
{
    struct ha_rom_knobs k;
    knobs(p, &k);
    ha_rom_hit(&voices[v], &k);
}

static void ha_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    struct ha_rom_knobs k;
    knobs(p, &k);
    ha_rom_render(&voices[v], &k, out);
}

// One sound: no type to step, so a tap of C does nothing.
const struct mw_voice hh_alloy_voice = {
    MW_VOICE_ABI, SLOT, 1, 0, 0, 0, 0, 0, ha_on_hit, ha_block,
};

#define KNOBS                                                                        \
    {                                                                                \
        { "Level", "LEV", 0, 127, 100, 0 },          /* sound index 9: H */          \
        { "Tune", "TUN", 0, 127, 64, 1 },            /* 10: A */                     \
        { "Color", "COL", 0, 127, 64, 0 },           /* 11: D */                     \
        { "", "", 0, 0, 0, 0 },                      /* 12: G, unused */             \
        { "Decay", "DEC", 0, 127, 127, 0 },          /* 13: B, 127: the hit as recorded */ \
        { "", "", 0, 0, 0, 0 },                      /* 14: F, unused */             \
        { "Strike", "STK", 0, 127, 64, 0 },          /* 15: C */                     \
        { "", "", 0, 0, 0, 0 },                      /* 16: E, unused */             \
    }

#else
// The synth engine: TUN DEC STK COL / STN DST MTL LEV, the movement (MOV1, MOV3, STAT) on a
// tap of C.
#include "ha_dsp.h"

enum { K_LEV, K_TUN, K_COL, K_MTL, K_DEC, K_DST, K_STK, K_STN };
#define TAP_ENCODER 2               // C
#define TAP_INDEX 15                // the sound index C shows

static struct ha_voice voices[8];

static void knobs(const struct mw_voice_play *p, struct ha_knobs *k)
{
    k->tun = p->knob[K_TUN];
    k->dec = p->knob[K_DEC];
    k->stk = p->knob[K_STK];
    k->col = p->knob[K_COL];
    k->stn = p->knob[K_STN];
    k->dst = p->knob[K_DST];
    k->mtl = p->knob[K_MTL];
    k->type = p->type;
    k->velocity = p->velocity;
    k->ratio = p->ratio;
}

static void ha_on_hit(int v, const struct mw_voice_play *p)
{
    struct ha_knobs k;
    knobs(p, &k);
    ha_hit(&voices[v], &k);
}

static void ha_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    struct ha_knobs k;
    knobs(p, &k);
    ha_render(&voices[v], &k, out);
}

static const char *const labels[2 * HA_TYPES] = {
    "STK", "Strike (MOV1)", "STK", "Strike (MOV3)", "STK", "Strike (STAT)",
};
static const char *const names[HA_TYPES] = { "MOV1", "MOV3", "STAT" };

const struct mw_voice hh_alloy_voice = {
    MW_VOICE_ABI, SLOT, HA_TYPES, TAP_ENCODER, TAP_INDEX, 0, labels, names, ha_on_hit, ha_block,
};

#define KNOBS                                                                        \
    {                                                                                \
        { "Level", "LEV", 0, 127, 100, 0 },          /* sound index 9: H */          \
        { "Tune", "TUN", 0, 127, 64, 1 },            /* 10: A */                     \
        { "Color", "COL", 0, 127, 64, 0 },           /* 11: D */                     \
        { "Metal", "MTL", 0, 127, 0, 0 },            /* 12: G */                     \
        { "Decay", "DEC", 0, 127, 30, 0 },           /* 13: B */                     \
        { "Distress", "DST", 0, 127, 0, 0 },         /* 14: F */                     \
        { "Strike", "STK", 0, 127, 64, 0 },          /* 15: C (tap: the movement) */ \
        { "Strike Tone", "STN", 0, 127, 0, 0 },      /* 16: E */                     \
    }
#endif

static void ha_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch)
{
    mw_voice_run(&hh_alloy_voice, v, frame, blk, pitch);
}

const struct core_machine hh_alloy_machine = {
    SLOT, ha_engine, 8, CORE_VOICE_HH, 0, "HH ALLOY", "HHAL",   // CH/OH only, filed under CH
    KNOBS,
};
