// SPDX-License-Identifier: MIT
#ifndef FLOAT_NATIVE_H
#define FLOAT_NATIVE_H
#include <stdint.h>

enum { FLOAT_VOICES = 4, FLOAT_WORDS = 44, FLOAT_LONGS = 4 + FLOAT_WORDS/2 };
// SRC, then the three SRC SETUP pages: oscillators, filter envelope, character. Last, two knobs of the track's AMP page.
enum { P_PTCH, P_OCT1, P_OCT2, P_FREQ, P_RES, P_ENV,
       P_WAV1, P_SHAP, P_LEV1, P_WAV2, P_DET, P_LEV2,
       P_FATK, P_FDEC, P_FSUS, P_FREL, P_NOIS, P_DRFT,
       P_HPF, P_PMOD, P_VOIC, P_KEY, P_GLID, P_TUNE, P_COUNT,
       P_ATK = P_COUNT, P_REL, P_INPUTS };
enum { POLY, MONO, UNISON };
enum { FLOAT_LINE = 8 };
enum { FLOAT_TIMED = 255 };     // a note with no panel key behind it: it ends by its own gate

struct float_note {
    uint32_t age;
    int32_t key, target;        // pitch without the knobs, 1/65536 semitone
    int32_t drift, aim;         // the slow walk and where it is going, Q15
    int16_t offset;             // this note's own place in the spread, Q15
    int32_t amp, sweep;         // the two envelopes, 2^28 = full
    uint16_t time, gate;
    uint8_t release, amp_falls, sweep_falls, owner;
    uint16_t word[7];           // its last phase steps and filter values
};
struct float_player {
    struct float_note voice[FLOAT_VOICES];
    uint32_t serial, random, frame, glide;
    int32_t drift, ptch, first, second, freq_base, env_scale, mod_scale;
    uint16_t q;
    uint16_t wave[12];          // oscillator weights and noise, kept while no control moves
    uint8_t knob[P_INPUTS], known;
    struct { int32_t target; uint8_t owner; } line[FLOAT_LINE]; // MONO and UNISON: the held notes, the newest last
    uint8_t waiting, voicing, voice_dirty;
};
// rel: fifths of a semitone from note 60. owner: the panel key holding it, or FLOAT_TIMED.
void float_note_on(struct float_player *, int rel, unsigned owner, const uint8_t *p);
void float_release(struct float_note *);
void float_note_off(struct float_player *, unsigned owner);
// Releases the panel keys' notes whose bit in down is clear, once they have lasted `minimum` blocks.
void float_keys(struct float_player *, uint32_t down, unsigned minimum);
void float_stop_all(struct float_player *);
unsigned float_sounding(const struct float_player *);
// One 16-frame block: advances the notes and writes the DSP's record.
void float_record(struct float_player *, const uint8_t *p, volatile uint32_t *record);
#endif
