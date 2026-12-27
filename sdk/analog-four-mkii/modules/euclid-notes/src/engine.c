/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
#include <stddef.h>

/* Original scale masks: bit n is semitone n above the chosen root. */
static const uint16_t scales[EN_SCALES] = {
    0xfff, 0xab5, 0x5ad, 0x6ad, 0x5ab, 0xad5, 0x6b5, 0x295, 0x4a9, 0x9ad
};
static const char *const names[EN_SCALES] = {
    "CHROM", "MAJOR", "MINOR", "DORIAN", "PHRYG", "LYDIAN",
    "MIXOL", "MAJ P", "MIN P", "HARM M"
};
static unsigned bound(unsigned x, unsigned lo, unsigned hi) {
    return x < lo ? lo : x > hi ? hi : x;
}
static int oct(int n) { return n < -5 ? -5 : n > 5 ? 5 : n; }
static uint32_t next(uint32_t *state) {
    uint32_t x = *state ? *state : 0x6d2b79f5u;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return *state = x;
}
/* Multiply-high mapping is bounded: no rejection loops in a sequencer call. */
static unsigned pick(uint32_t *rng, unsigned n) {
    /* 16-bit split avoids a 64-bit runtime helper on ColdFire. */
    uint32_t x = next(rng);
    return (unsigned)(((x >> 16) * n + (((x & 65535u) * n) >> 16)) >> 16);
}
const char *en_scale_name(unsigned s) { return names[s < EN_SCALES ? s : 0]; }
en_settings en_defaults(void) {
    en_settings s = {0, 16, 4, 0, 8, 0, 1, 0, 0, 100, 0, 100, 0, 0, 100, 80, 120};
    return s;
}
unsigned en_length_value(unsigned index) {
    index = bound(index, 0, 62);
    return index <= 30 ? index + 2 : index <= 46 ? 32 + (index-30)*2 : 64 + (index-46)*4;
}
unsigned en_length_index(unsigned value) {
    value = bound(value, 2, 128);
    return value <= 32 ? value-2 : value <= 64 ? 30+(value-32)/2 : 46+(value-64)/4;
}
unsigned en_length_code(unsigned value) {
    return en_length_index(value);
}
void en_fit_rhythm(en_settings *s, unsigned steps) {
    s->steps = (uint8_t)bound(steps, 2, EN_STEPS);
    s->pulses = (uint8_t)bound(s->pulses, 0, s->steps);
    s->rotation = (uint8_t)(s->rotation % s->steps);
}
void en_normalize(en_settings *s) {
    s->enabled = !!s->enabled;
    en_fit_rhythm(s, s->steps);
    s->length = (uint8_t)en_length_value(en_length_index(s->length)); /* sixteenths of a step */
    s->root = (uint8_t)bound(s->root, 0, 11);
    s->scale = (uint8_t)bound(s->scale, 0, EN_SCALES - 1);
    s->octave_low = (int8_t)oct(s->octave_low);
    s->octave_high = (int8_t)oct(s->octave_high);
    if (s->octave_low > s->octave_high) {
        int8_t n = s->octave_low; s->octave_low = s->octave_high; s->octave_high = n;
    }
    s->velocity = (uint8_t)bound(s->velocity, 1, 127);
    s->pitch_auto = !!s->pitch_auto; s->velocity_auto = !!s->velocity_auto;
    s->velocity_random = !!s->velocity_random;
    s->pitch_amount = (uint8_t)bound(s->pitch_amount, 0, 100);
    s->velocity_amount = (uint8_t)bound(s->velocity_amount, 0, 100);
    s->velocity_min = (uint8_t)bound(s->velocity_min, 1, 127);
    s->velocity_max = (uint8_t)bound(s->velocity_max, 1, 127);
    if (s->velocity_min > s->velocity_max) {
        uint8_t n = s->velocity_min; s->velocity_min = s->velocity_max; s->velocity_max = n;
    }
}
int en_hit(const en_settings *s, unsigned step) {
    if (!s->steps || step >= s->steps) return 0;
    unsigned n = (step + s->steps - s->rotation) % s->steps;
    return (n * s->pulses) % s->steps < s->pulses;
}
int en_note_allowed(const en_settings *s, unsigned note) {
    int lo = 60 + 12 * s->octave_low, hi = 71 + 12 * s->octave_high;
    if (note > 127 || (int)note < lo || (int)note > hi) return 0;
    unsigned degree = (note + 12 - s->root) % 12;
    return !!(scales[s->scale] & (1u << degree));
}
static unsigned pool(const en_settings *s, uint8_t notes[128]) {
    unsigned n = 0;
    for (unsigned i = 0; i < 128; ++i) if (en_note_allowed(s, i)) notes[n++] = (uint8_t)i;
    return n;
}
/* Choose a different value whenever the range admits one; 100% really changes
 * every active note. Singleton ranges necessarily retain their sole value. */
static uint8_t note_pick(en_pattern *p, const uint8_t *notes, unsigned n, uint8_t old) {
    unsigned old_index = n;
    for (unsigned j = 0; j < n; ++j) if (notes[j] == old) { old_index = j; break; }
    if (!n) return 60; /* unreachable for normalized supported scales */
    unsigned k = pick(&p->pitch_rng, n - (old_index < n && n > 1));
    if (n > 1 && old_index < n && k >= old_index) ++k;
    return notes[k];
}
static uint8_t vel_pick(en_pattern *p, uint8_t old) {
    unsigned lo = p->settings.velocity_min, hi = p->settings.velocity_max;
    unsigned n = hi - lo + 1, exclude = n > 1 && old >= lo && old <= hi;
    unsigned k = lo + pick(&p->velocity_rng, n - exclude);
    if (exclude && k >= old) ++k;
    return (uint8_t)k;
}
static void roll(en_pattern *p, const en_settings *rhythm, int pitch, unsigned amount) {
    uint8_t indices[64], notes[128]; unsigned count = 0, n = 0;
    if (!amount) return;
    for (unsigned i = 0; i < rhythm->steps; ++i)
        if (en_hit(rhythm, i)) indices[count++] = (uint8_t)i;
    /* Nearest whole hit; minimum one for a nonzero amount and nonempty rhythm. */
    unsigned changes = (count * amount + 50) / 100;
    if (count && !changes) changes = 1;
    if (pitch) n = pool(&p->settings, notes);
    uint32_t *rng = pitch ? &p->pitch_rng : &p->velocity_rng;
    for (unsigned j = 0; j < changes; ++j) {
        unsigned k = j + pick(rng, count - j);
        uint8_t index = indices[k]; indices[k] = indices[j]; indices[j] = index;
        if (pitch) p->notes[index] = note_pick(p, notes, n, p->notes[index]);
        else p->velocities[index] = vel_pick(p, p->velocities[index]);
    }
}
void en_reroll_for(en_pattern *p, const en_settings *rhythm, int pitch, int velocity) {
    if (pitch && !p->pitch_fixed) roll(p, rhythm, 1, p->settings.pitch_amount);
    if (velocity && p->settings.velocity_random) roll(p, rhythm, 0, p->settings.velocity_amount);
}
void en_reroll(en_pattern *p, int pitch, int velocity) {
    en_reroll_for(p, &p->settings, pitch, velocity);
}
void en_configure(en_pattern *p, en_settings s) {
    en_normalize(&s); p->settings = s;
    uint8_t notes[128]; unsigned n = pool(&s, notes);
    for (unsigned i = 0; i < 64; ++i) {
        if (!en_note_allowed(&s, p->notes[i])) p->notes[i] = note_pick(p, notes, n, p->notes[i]);
        /* Keep the random buffer while fixed mode is selected. */
        if (p->velocities[i] < s.velocity_min || p->velocities[i] > s.velocity_max)
            p->velocities[i] = vel_pick(p, p->velocities[i]);
    }
}
void en_init(en_pattern *p, uint32_t seed) {
    p->pitch_fixed = 0;
    p->fixed_note = 60;
    p->accent_every = 0;
    p->pitch_hold = 1;
    p->accent_strength = 24;
    p->pitch_jump = 0;
    p->pitch_rng = seed ? seed : 0x41a4c001u;
    p->velocity_rng = p->pitch_rng ^ 0x9e3779b9u;
    if (!p->velocity_rng) p->velocity_rng = 0x1234567u;
    for (unsigned i = 0; i < 64; ++i) p->notes[i] = p->velocities[i] = 255;
    en_configure(p, en_defaults());
}
void en_copy_settings(en_pattern *destination, const en_pattern *source) {
    en_settings settings = source->settings;
    settings.steps = destination->settings.steps;
    settings.enabled = destination->settings.enabled;
    en_configure(destination, settings);
    destination->pitch_fixed = source->pitch_fixed;
    destination->fixed_note = source->fixed_note;
    destination->accent_every = source->accent_every;
    destination->pitch_hold = source->pitch_hold;
    destination->accent_strength = source->accent_strength;
    destination->pitch_jump = source->pitch_jump;
}
void en_reset_settings(en_pattern *p) {
    en_settings settings = en_defaults();
    settings.steps = p->settings.steps;
    settings.enabled = p->settings.enabled;
    en_configure(p, settings);
    p->pitch_fixed = 0;
    p->fixed_note = 60;
    p->accent_every = 0;
    p->pitch_hold = 1;
    p->accent_strength = 24;
    p->pitch_jump = 0;
}
unsigned en_step_pitch(const en_pattern *p, unsigned step) {
    return p->pitch_fixed ? p->fixed_note : p->notes[step];
}
static unsigned pick_neighbor(en_pattern *p, unsigned previous, unsigned low, unsigned high) {
    uint8_t candidates[2 * EN_MAX_PITCH_JUMP];
    unsigned count = 0;
    for (unsigned note = low; note <= high; ++note) {
        if (note != previous && en_note_allowed(&p->settings, note))
            candidates[count++] = (uint8_t)note;
    }
    return count ? candidates[pick(&p->pitch_rng, count)] : previous;
}
void en_loop_pitches(en_pattern *p, unsigned first, unsigned count, uint8_t pitches[EN_STEPS]) {
    struct { uint8_t low, high; } reachable[EN_STEPS];
    unsigned limit = bound(p->pitch_jump, 0, EN_MAX_PITCH_JUMP);
    reachable[0].low = reachable[0].high = (uint8_t)first;
    /* Inside each interval every scale note can return to first in at most
     * that many jumps. Expand from the lowest and highest reachable notes. */
    for (unsigned i = 1; i < count; ++i) {
        unsigned low = reachable[i - 1].low, high = reachable[i - 1].high;
        unsigned next_low = low > limit ? low - limit : 0;
        unsigned next_high = bound(high + limit, 0, 127);
        while (!en_note_allowed(&p->settings, next_low)) ++next_low;
        while (!en_note_allowed(&p->settings, next_high)) --next_high;
        reachable[i].low = (uint8_t)next_low;
        reachable[i].high = (uint8_t)next_high;
    }
    pitches[0] = (uint8_t)first;
    for (unsigned i = 1; i < count; ++i) {
        unsigned previous = pitches[i - 1];
        unsigned low = reachable[count - i].low, high = reachable[count - i].high;
        if (previous > low + limit) low = previous - limit;
        if (high > previous + limit) high = previous + limit;
        pitches[i] = (uint8_t)pick_neighbor(p, previous, low, high);
    }
}
void en_reroll_melody(en_pattern *p, uint8_t pitches[EN_STEPS], unsigned count) {
    unsigned hold = p->pitch_hold;
    if (!count || count > EN_STEPS || !hold || hold > EN_MAX_PITCH_HOLD || p->pitch_fixed) return;
    unsigned groups = (count + hold - 1) / hold;
    uint8_t candidates[128], melody[EN_STEPS];
    unsigned choices = pool(&p->settings, candidates);
    if (p->pitch_jump) {
        unsigned first = note_pick(p, candidates, choices, pitches[0]);
        en_loop_pitches(p, first, groups, melody);
    } else {
        for (unsigned i = 0; i < groups; ++i)
            melody[i] = note_pick(p, candidates, choices, pitches[i * hold]);
    }
    for (unsigned i = 0; i < count; ++i) pitches[i] = melody[i / hold];
}
void en_reset_cursor(en_cursor *c) { c->loop = 0; c->step = 0; c->valid = 0; }
int en_observe(en_pattern *p, en_cursor *c, en_position pos, en_note *out) {
    *out = (en_note){0, 0, 0, 0};
    if (!pos.playing || !p->settings.enabled) { en_reset_cursor(c); return 0; }
    if (pos.step >= p->settings.steps) return 0;
    if (pos.restart) en_reset_cursor(c);
    if (c->valid && c->loop == pos.loop && c->step == pos.step) return 0;
    c->loop = pos.loop; c->step = pos.step; c->valid = 1;
    if (!en_hit(&p->settings, pos.step)) return 0;
    *out = (en_note){1, en_step_pitch(p, pos.step), p->settings.velocity_random ?
        p->velocities[pos.step] : p->settings.velocity, p->settings.length};
    return 1;
}
static void put32(uint8_t *p, uint32_t n) {
    p[0] = (uint8_t)(n >> 24); p[1] = (uint8_t)(n >> 16); p[2] = (uint8_t)(n >> 8); p[3] = (uint8_t)n;
}
static uint32_t get32(const uint8_t *p) {
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}
static uint32_t checksum(const uint8_t *p, unsigned n) {
    uint32_t x = 2166136261u;
    for (unsigned i = 0; i < n; ++i) x = (x ^ p[i]) * 16777619u;
    return x;
}
static void settings_write(const en_settings *s, uint8_t *b) {
    b[0]=s->enabled; b[1]=s->steps; b[2]=s->pulses; b[3]=s->rotation; b[4]=s->length;
    b[5]=s->root; b[6]=s->scale; b[7]=(uint8_t)(s->octave_low+5); b[8]=(uint8_t)(s->octave_high+5);
    b[9]=s->velocity; b[10]=s->pitch_auto; b[11]=s->pitch_amount; b[12]=s->velocity_random;
    b[13]=s->velocity_auto; b[14]=s->velocity_amount; b[15]=s->velocity_min; b[16]=s->velocity_max;
}
static en_settings settings_read(const uint8_t *b) {
    en_settings s = {b[0],b[1],b[2],b[3],b[4],b[5],b[6],(int8_t)((int)b[7]-5),
        (int8_t)((int)b[8]-5),b[9],b[10],b[11],b[12],b[13],b[14],b[15],b[16]};
    return s;
}
void en_save(const en_pattern *p, uint8_t out[EN_SNAPSHOT_BYTES]) {
    out[0]='E'; out[1]='N'; out[2]=3; out[3]=p->pitch_hold;
    settings_write(&p->settings, out+4);
    out[21]=p->pitch_fixed; out[22]=p->fixed_note; out[23]=p->accent_every;
    put32(out+24,p->pitch_rng); put32(out+28,p->velocity_rng);
    for (unsigned i=0;i<64;++i) {out[32+i]=p->notes[i];out[96+i]=p->velocities[i];}
    put32(out+160,checksum(out,160));
}
int en_load(en_pattern *p, const uint8_t *b, unsigned size) {
    if (size != EN_SNAPSHOT_BYTES || b[0]!='E' || b[1]!='N' || b[2]<1 || b[2]>3 ||
        get32(b+160)!=checksum(b,160)) return 0;
    if (b[2] < 3 ? (b[3] || b[23]) : (!b[3] || b[3]>EN_MAX_PITCH_HOLD || b[23]==1 || b[23]>4)) return 0;
    if (b[2] == 1 ? (b[21] || b[22]) : (b[21] > 1 || b[22] > 127)) return 0;
    if (b[15]>100 || b[18]>100 || b[11]>10 || b[12]>10) return 0;
    en_pattern t; t.settings=settings_read(b+4);
    t.pitch_fixed = b[21];
    t.fixed_note = b[2] == 1 ? 60 : b[22];
    t.accent_every = b[23];
    t.pitch_hold = b[2] < 3 ? 1 : b[3];
    /* The portable snapshot predates accent strength and pitch jumps. Project preferences store these separately. */
    t.accent_strength = 24;
    t.pitch_jump = 0;
    en_settings normalized=t.settings; en_normalize(&normalized);
    uint8_t checked[17]; settings_write(&normalized,checked);
    for (unsigned i=0;i<17;++i) if (checked[i]!=b[i+4]) return 0;
    t.pitch_rng=get32(b+24);t.velocity_rng=get32(b+28);
    if (!t.pitch_rng || !t.velocity_rng) return 0;
    for (unsigned i=0;i<64;++i) {
        t.notes[i]=b[32+i];t.velocities[i]=b[96+i];
        if (!en_note_allowed(&t.settings,t.notes[i]) || t.velocities[i]<t.settings.velocity_min ||
            t.velocities[i]>t.settings.velocity_max) return 0;
    }
    *p=t; return 1;
}
