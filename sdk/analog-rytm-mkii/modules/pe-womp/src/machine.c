/* SPDX-License-Identifier: GPL-3.0-or-later */
/* PE WOMP for the Analog Rytm MKII (OS 1.74): a bendy tom as a modal voice (pw_dsp.c). A deep, round body whose
 * pitch DEP bends up and down over GLT's time, struck DLY after a tom's attack of noise and a pitched tick (ATK, SNP).
 * The track's own analog filter, AMP and OVR come after it: the Modwerk base sends the voice's stream there
 * (modwerk/voice.h). */

#include <stdint.h>
#include "analog-rytm-mk2/machines.h"
#include "modwerk/voice.h"
#include "pw_dsp.h"

#define SLOT 38

// The knobs, by sound index (play.knob[i] is index 9 + i). Indices 9 (LEV), 10 (TUN) and 11 (DEC) keep stock's
// meaning and MIDI CCs. Slot 38's SYNTH page draws A 10, B 12, C 16, D 11 / E 13, F 14, G 15, H 9 (read in rytm-emu
// with a probe build), so the page reads TUN DEP ATK DEC / DLY GLT SNP LEV.
enum { K_LEV, K_TUN, K_DEC, K_DEP, K_DLY, K_GLT, K_SNP, K_ATK };

static struct pw_voice voices[8];

static void pw_on_hit(int v, const struct mw_voice_play *p)
{
    struct pw_knobs k = {
        p->knob[K_TUN], p->knob[K_DEP], p->knob[K_ATK], p->knob[K_DEC],
        p->knob[K_DLY], p->knob[K_GLT], p->knob[K_SNP], p->velocity, p->ratio,
    };
    pw_hit(&voices[v], &k);
}

// Every knob is taken at the hit and holds for it, so a step's locks play as set and the next step starts afresh.
static void pw_block(int v, const struct mw_voice_play *p, int32_t *out)
{
    (void)p;
    pw_render(&voices[v], out);
}

// One sound: no type to step.
const struct mw_voice pe_womp_voice = {
    MW_VOICE_ABI, SLOT, 1, 0, 0, 0, 0, 0, pw_on_hit, pw_block,
};

static void pw_engine(int32_t v, void *frame, uint16_t *blk, int32_t pitch)
{
    mw_voice_run(&pe_womp_voice, v, frame, blk, pitch);
}

const struct core_machine pe_womp_machine = {
    SLOT, pw_engine, 4, 0xff, 0, "PE WOMP", "PWMP",     // any voice; filed with the toms
    {
        { "Level", "LEV", 0, 127, 100, 0 },         // sound index 9: H
        { "Tune", "TUN", 0, 127, 64, 1 },           // 10: A, +-1 octave; 64 is 71.3 Hz
        { "Decay", "DEC", 0, 127, 70, 0 },          // 11: D, the body, 0.2 s to 6 s
        { "Depth", "DEP", 0, 127, 64, 0 },          // 12: B, the bend: 0 none, 64 up 6 and down 10 semitones, 127 twice
        { "Delay", "DLY", 0, 127, 0, 0 },           // 13: E, the body after the attack, 0 to 200 ms
        { "Glide Time", "GLT", 0, 127, 70, 0 },     // 14: F, the bend's rise 8 ms to 0.32 s, its fall 4x
        { "Snap", "SNP", 0, 127, 64, 0 },           // 15: G, the attack's tone: its noise's top and its tick's pitch
        { "Attack", "ATK", 0, 127, 64, 0 },         // 16: C, the attack's level
    },
};
