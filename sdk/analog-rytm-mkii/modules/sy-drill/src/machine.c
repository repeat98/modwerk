/* SPDX-License-Identifier: GPL-3.0-or-later */
// SY DRILL for the Analog Rytm MKII (OS 1.74): a digital "braaam" voice. A train of jittered
// impacts at 12 to 90 Hz, with friction noise on each, excites a comb resonator tuned to the
// note: a hammer drill biting into a wall, without its motor's whine. A soft clip and a fixed
// 2.5 kHz low-pass end it; the track's own analog filter, AMP and OVR come after it, as the
// Modwerk base sends the voice's stream there (modwerk/voice.h).
//
// JITT is the machine's type: a tap of the RATE encoder steps it (MID, HI, OFF, LO), the
// page's bottom bar names it and it saves with the sound.

#include <stdint.h>
#include "analog-rytm-mk2/machines.h"
#include "modwerk/voice.h"
#include "dr_dsp.h"
#include "dr_gate.h"

#define SLOT 35

// The knobs, by sound index (play.knob[i] is index 9 + i). Indices 9 (LEV), 10 (TUN) and
// 11 (DEC) keep stock's meaning and MIDI CCs. Slot 35 draws them A10 B13 C14 D11 /
// E15 F12 G16 H9 (read on a unit): A TUN, B RATE, C LOAD, D DEC / E WALL, F GRIT, G BEND, H LEV.
enum { K_LEV, K_TUN, K_DEC, K_GRIT, K_RATE, K_LOAD, K_WALL, K_BEND };
#define TAP_ENCODER 1               // B, which shows RATE (index 13) on slot 35
#define TAP_INDEX 13

static struct dr_voice voices[8];

// Each voice's amp, as dr_amp_follow (amp_follow.s) saw it this block: the state (negative
// when idle), the rate and level words sent. The marker lets a memory read find it.
struct dr_amp { uint32_t marker; int32_t state[8]; uint32_t rate[8], level[8]; };
volatile struct dr_amp dr_amp = { 0x6472616du };
static struct dr_gate gates[8];

static void knobs(const struct mw_voice_play *p, struct dr_knobs *k)
{
    k->tun = p->knob[K_TUN];
    k->rate = p->knob[K_RATE];
    k->load = p->knob[K_LOAD];
    k->dec = p->knob[K_DEC];
    k->wall = p->knob[K_WALL];
    k->grit = p->knob[K_GRIT];
    k->bend = p->knob[K_BEND];
    k->jitt = p->type < DR_JITTERS ? p->type : 0;
    k->velocity = p->velocity;
    k->ratio = p->ratio;
}

static void dr_on_hit(int v, const struct mw_voice_play *p)
{
    struct dr_knobs k;
    knobs(p, &k);
    dr_gate_hit(&gates[v]);
    dr_hit(&voices[v], &k);
}

static void dr_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    // Once the voice's AMP has surely closed the voice goes quiet, so the base ends the hit
    // (its quiet blocks) and the voice costs nothing until its next trig.
    if (!dr_gate_block(&gates[v], dr_amp.state[v], dr_amp.rate[v], dr_amp.level[v])) {
        for (int i = 0; i < DR_FRAMES; i++)
            out[i] = 0;
        return;
    }
    struct dr_knobs k;
    knobs(p, &k);
    dr_render(&voices[v], &k, out);
}

static const char *const labels[2 * DR_JITTERS] = {
    "RAT", "Rate, jitter mid", "RAT", "Rate, jitter high", "RAT", "Rate, steady", "RAT", "Rate, jitter low",
};
static const char *const names[DR_JITTERS] = { "JITT MID", "JITT HI", "JITT OFF", "JITT LO" };

const struct mw_voice sy_drill_voice = {
    MW_VOICE_ABI, SLOT, DR_JITTERS, TAP_ENCODER, TAP_INDEX, 0, labels, names, dr_on_hit, dr_block,
};

static void dr_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch)
{
    mw_voice_run(&sy_drill_voice, v, frame, blk, pitch);
}

const struct core_machine sy_drill_machine = {
    SLOT, dr_engine, 0, CORE_VOICE_BD | CORE_VOICE_SD | CORE_VOICE_RS | CORE_VOICE_BT | CORE_VOICE_LT | CORE_VOICE_MT, 0, "SY DRILL", "SYDR",
    {   // the defaults are the author's sound (DR01, 11 December 2026), JITT MID
        { "Level", "LEV", 0, 127, 100, 0 },          // sound index 9
        { "Tune", "TUN", 0, 127, 64, 1 },            // 10: semitones; 64 is C2 at note 60
        { "Decay", "DEC", 0, 127, 127, 0 },           // 11: the impact train's fall, 40 ms to 6 s, held at 127
        { "Grit", "GRT", 0, 127, 127, 0 },            // 12: friction noise on each impact
        { "Rate", "RAT", 0, 127, 127, 0 },            // 13: 12 to 90 Hz (tap: JITT)
        { "Load", "LOD", 0, 127, 127, 0 },            // 14: pressure: slower, harder, driven, more sub
        { "Wall", "WAL", 0, 127, 0, 0 },            // 15: hollow metal (0) to dense, dark concrete (127)
        { "Bend", "BND", 0, 127, 127, 0 },            // 16: the pitch starts up to two octaves above and falls
    },
};
