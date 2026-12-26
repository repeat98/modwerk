/* SPDX-License-Identifier: GPL-3.0-or-later */
// SY SUB for the Analog Rytm MKII (OS 1.74): a digital sub-bass voice machine. One
// oscillator morphs from a sine to a square, PNCH drops its pitch at each trig, GRIT drives
// only the band above 90 Hz, MOD adds a 2:1 phase modulation one way and a REESE layer the
// other, and DRP drops every oscillator one octave after the hit. Every trig restarts the phase at the zero crossing.
// The track's own analog filter, AMP and OVR come after it (modwerk/voice.h).
//
// GRIT's type (TUBE, FUZZ, FOLD) is the machine's type: a tap of the encoder that shows
// GRIT steps it, the label follows and it saves with the sound.

#include <stdint.h>
#include "analog-rytm-mk2/machines.h"
#include "modwerk/voice.h"
#include "ss_dsp.h"
#include "ss_gate.h"

#define SLOT 35                     // testing only: slot 34 draws 4 knobs; the final slot waits on the base (board question 32cfe9bd)

// The knobs, by sound index (play.knob[i] is index 9 + i). Slot 35's page table has slot
// 36's shape (read on the unit), so it shows A 10, B 13, C 14, D 11 / E 15, F 12, G 16, H 9:
// the page reads TUN COR PCH SWP / GRT MOD DRP LEV.
enum { K_LEV, K_TUN, K_SWP, K_MOD, K_CORE, K_PNCH, K_GRIT, K_DRP };
#define TAP_INDEX 15                // GRIT
#define TAP_ENCODER 4               // E

static struct ss_voice voices[8];

// Each voice's amp, as ss_amp_follow (amp_follow.s) saw it this block: the state (negative
// when idle), the rate and level words sent. The marker lets a memory read find it.
struct ss_amp { uint32_t marker; int32_t state[8]; uint32_t rate[8], level[8]; };
volatile struct ss_amp ss_amp = { 0x73737562u };
static struct ss_gate gates[8];

static void knobs(const struct mw_voice_play *p, struct ss_knobs *k)
{
    k->tun = p->knob[K_TUN];
    k->core = p->knob[K_CORE];
    k->pnch = 50 + p->knob[K_PNCH] * 77 / 127;   // the knob spans the engine's 50..127 (the user's choice)
    k->swp = p->knob[K_SWP];
    k->grit = p->knob[K_GRIT];
    k->mod = p->knob[K_MOD];
    k->drp = 40 + p->knob[K_DRP] * 87 / 127;     // and 40..127: always a drop
    k->type = p->type < SS_TYPES ? p->type : 0;
    k->ratio = p->ratio;
}

static void sub_hit(int v, const struct mw_voice_play *p)
{
    struct ss_knobs k;
    knobs(p, &k);
    ss_gate_hit(&gates[v]);
    ss_hit(&voices[v], &k);
}

static void sub_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    // Once the voice's AMP has surely closed the voice goes quiet, so the base ends the hit
    // (64 quiet blocks) and the voice costs nothing until its next trig.
    if (!ss_gate_block(&gates[v], ss_amp.state[v], ss_amp.rate[v], ss_amp.level[v])) {
        for (int i = 0; i < SS_FRAMES; i++)
            out[i] = 0;
        return;
    }
    struct ss_knobs k;
    knobs(p, &k);
    ss_render(&voices[v], &k, out);
}

static const char *const labels[2 * SS_TYPES] = {
    "TUB", "Grit Tube", "FUZ", "Grit Fuzz", "FLD", "Grit Fold",
};
static const char *const names[SS_TYPES] = { "TUBE", "FUZZ", "FOLD" };

const struct mw_voice sy_sub_voice = {
    MW_VOICE_ABI, SLOT, SS_TYPES, TAP_ENCODER, TAP_INDEX, 0, labels, names, sub_hit, sub_block,
};

static void sub_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch)
{
    mw_voice_run(&sy_sub_voice, v, frame, blk, pitch);
}

const struct core_machine sy_sub_machine = {
    SLOT, sub_engine, 0, CORE_VOICE_BD | CORE_VOICE_SD | CORE_VOICE_RS | CORE_VOICE_BT | CORE_VOICE_LT | CORE_VOICE_MT, 0, "SY SUB", "SYSB",
    {
        { "Level", "LEV", 0, 127, 100, 0 },          // sound index 9: H
        { "Tune", "TUN", 0, 127, 64, 1 },            // 10: A, a semitone a step, 64 = C2 on note 60
        { "Sweep Time", "SWP", 0, 127, 100, 0 },      // 11: D
        { "Mod", "MOD", 0, 127, 64, 1 },             // 12: F, left FM 2:1, right REESE
        { "Core Shape", "COR", 0, 127, 0, 0 },       // 13: B
        { "Punch", "PCH", 0, 127, 64, 0 },            // 14: C, 0 = the engine's 50; defaults: the author's sound
        { "Grit", "GRT", 0, 127, 50, 0 },             // 15: E (relabelled by type)
        { "Drop", "DRP", 0, 127, 64, 0 },             // 16: G, the octave fall's time; 0 = the engine's 40
    },
};
