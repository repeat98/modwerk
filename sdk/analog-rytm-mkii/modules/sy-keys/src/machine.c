/* SPDX-License-Identifier: GPL-3.0-or-later */
// SY KEYS for the Analog Rytm MKII (OS 1.74): three independently tuned
// digital oscillators into one analogue filter and AMP. MODE sets the
// voicing (paraphony, unison, octave, fifth, or experimental digital ring).
// OCT is footage, DET spreads the three, PORT glides, RATE and PINT are an
// internal triangle pitch LFO (tap RATE for FREE/SYNC), G is a sine sub an
// octave below, H is LEV. The track's own analog filter, AMP and OVR come
// after it (modwerk/voice.h). Native Rytm LFO stays.

#include <stdint.h>
#include "analog-rytm-mk2/machines.h"
#include "analog-rytm-mk2/pages.h"
#include "modwerk/voice.h"
#include "sk_dsp.h"
#include "sk_gate.h"

#define SLOT 37

// The knobs, by sound index (play.knob[i] is index 9 + i). On a unit slot 37's
// page reads A10 B16 C12 D11 / E13 F14 G15 H9: MOD SUB PIN POR / OCT DET RAT LEV
// (SK03, 8 December 2026). The tap follows RATE (index 15), encoder G.
enum { K_LEV, K_MODE, K_PORT, K_PINT, K_OCT, K_DET, K_RATE, K_SUB };
#define TAP_ENCODER 6               // G: the letter that shows RATE (index 15) on slot 37
#define TAP_INDEX 15

static struct sk_voice voices[8];
static int32_t hit_pitch[8];

struct sk_amp { uint32_t marker; int32_t state[8]; uint32_t rate[8], level[8]; };
volatile struct sk_amp sk_amp = { 0x736b616du };
static struct sk_gate gates[8];

static void knobs(const struct mw_voice_play *p, struct sk_knobs *k)
{
    k->mode = p->knob[K_MODE];
    k->oct = p->knob[K_OCT];
    k->det = p->knob[K_DET];
    k->port = p->knob[K_PORT];
    k->rate = p->knob[K_RATE];
    k->pint = p->knob[K_PINT];
    k->sub = p->knob[K_SUB];
    k->type = sk_type_of(p->type);
    k->track = p->track;
    k->ratio = p->ratio;
    k->midi = 60;
}

static void fill(int v, const struct mw_voice_play *p, struct sk_knobs *k)
{
    int midi = (hit_pitch[v] + 0x8000) >> 16;
    knobs(p, k);
    if (midi < 0)
        midi = 0;
    if (midi > 127)
        midi = 127;
    k->midi = midi;
}

static void sk_on_hit(int v, const struct mw_voice_play *p)
{
    struct sk_knobs k;
    sk_gate_hit(&gates[v]);
    fill(v, p, &k);
    if (!voices[v].ready)
        sk_init(&voices[v]);
    sk_hit(&voices[v], &k);
}

static void sk_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    struct sk_knobs k;
    if (!sk_gate_block(&gates[v], sk_amp.state[v], sk_amp.rate[v], sk_amp.level[v])) {
        int i;
        sk_release(&voices[v]);
        for (i = 0; i < SK_FRAMES; i++)
            out[i] = 0;
        return;
    }
    fill(v, p, &k);
    sk_render(&voices[v], &k, out);
}

static void sk_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch);

static const char *const labels[2 * SK_TYPES] = {
    "RAT", "Triangle LFO, free",
    "RAT", "Triangle LFO, sync",
};

static const char *const names[SK_TYPES] = {
    "FREE", "SYNC",
};

const struct mw_voice sy_keys_voice = {
    MW_VOICE_ABI, SLOT, SK_TYPES, TAP_ENCODER, TAP_INDEX, 0, labels, names, sk_on_hit, sk_block,
};

static void sk_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch)
{
    if ((unsigned)v < 8)
        hit_pitch[v] = pitch;
    mw_voice_run(&sy_keys_voice, v, frame, blk, pitch);
}

const struct core_machine sy_keys_machine = {
    SLOT, sk_engine, 0, CORE_VOICE_BD | CORE_VOICE_SD | CORE_VOICE_RS | CORE_VOICE_BT | CORE_VOICE_LT | CORE_VOICE_MT, 0, "SY KEYS", "SYKY",
    {
        { "Level", "LEV", 0, 127, 100, 0 },          // 9: H
        { "Mode", "MOD", 0, 127, 0, 0 },             // 10: A  default POLY (zone 0)
        { "Portamento", "POR", 0, 127, 0, 0 },       // 11: D
        { "LFO Depth", "DEP", 0, 127, 0, 0 },        // 12: C
        { "Octave", "OCT", 0, 127, 48, 0 },          // 13: E  8'
        { "Detune", "DET", 0, 127, 0, 0 },           // 14: F
        { "LFO Rate", "RAT", 0, 127, 64, 0 },        // 15: G  (the base relabels it by TYPE)
        { "Sub", "SUB", 0, 127, 0, 0 },              // 16: B
    },
};

#define RECORD(id) ((const int32_t *)(PARAM_RECORDS_AT + 52 * (id)))
#define RECORD_FIRST 334
#define RECORD_LAST 407

static const char mode_names[SK_MODES][5] = {
    "POLY", "UNI", "OCT", "5TH", "URNG", "PRNG",
};
static const char oct_names[SK_OCTS][5] = {
    "32'", "16'", "8'", "4'", "2'", "1'",
};

// MOD and OCT show their zone's name as the knob's label (POLY, 32'), as the base
// relabels the tapped knob: stock draws the label from the record's short name.
static void set_short_label(const int32_t *r, const char *name)
{
    *(const char **)((char *)r + 48) = name;
}

static int sk_text(struct core_text *t)
{
    const int32_t *r = RECORD(t->id);
    int v = t->value >> 8;
    const char *name;
    if (r[0] != SLOT || v < 0 || v > 127)
        return CORE_TEXT_PASS;
    if (r[1] == 9 + K_MODE)
        name = mode_names[sk_zone((uint8_t)v, SK_MODES)];
    else if (r[1] == 9 + K_OCT)
        name = oct_names[sk_zone((uint8_t)v, SK_OCTS)];
    else
        return CORE_TEXT_PASS;
    set_short_label(r, name);
    char *b = t->buf;
    while (*name)
        *b++ = *name++;
    *b = 0;
    return CORE_TEXT_DONE;
}

const struct core_param sy_keys_params = { RECORD_FIRST, RECORD_LAST, 0, 0, sk_text };
