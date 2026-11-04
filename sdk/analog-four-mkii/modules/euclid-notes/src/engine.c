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
void en_normalize(en_settings *s) {
    s->enabled = !!s->enabled;
    s->steps = (uint8_t)bound(s->steps, 2, 64);
    s->pulses = (uint8_t)bound(s->pulses, 0, s->steps);
    s->rotation = (uint8_t)(s->rotation % s->steps);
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
static void roll(en_pattern *p, int pitch, unsigned amount) {
    uint8_t indices[64], notes[128]; unsigned count = 0, n = 0;
    if (!amount) return;
    for (unsigned i = 0; i < p->settings.steps; ++i)
        if (en_hit(&p->settings, i)) indices[count++] = (uint8_t)i;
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
void en_reroll(en_pattern *p, int pitch, int velocity) {
    if (pitch) roll(p, 1, p->settings.pitch_amount);
    if (velocity && p->settings.velocity_random) roll(p, 0, p->settings.velocity_amount);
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
    p->pitch_rng = seed ? seed : 0x41a4c001u;
    p->velocity_rng = p->pitch_rng ^ 0x9e3779b9u;
    if (!p->velocity_rng) p->velocity_rng = 0x1234567u;
    for (unsigned i = 0; i < 64; ++i) p->notes[i] = p->velocities[i] = 255;
    en_configure(p, en_defaults());
}
void en_reset_cursor(en_cursor *c) { c->loop = 0; c->step = 0; c->valid = 0; }
int en_observe(en_pattern *p, en_cursor *c, en_position pos, en_note *out) {
    *out = (en_note){0, 0, 0, 0};
    if (!pos.playing || !p->settings.enabled) { en_reset_cursor(c); return 0; }
    if (pos.step >= p->settings.steps) return 0;
    if (pos.restart) en_reset_cursor(c);
    if (c->valid && c->loop == pos.loop && c->step == pos.step) return 0;
    if (c->valid && c->loop != pos.loop)
        en_reroll(p, p->settings.pitch_auto, p->settings.velocity_auto);
    c->loop = pos.loop; c->step = pos.step; c->valid = 1;
    if (!en_hit(&p->settings, pos.step)) return 0;
    *out = (en_note){1, p->notes[pos.step], p->settings.velocity_random ?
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
    out[0]='E'; out[1]='N'; out[2]=1; out[3]=0;
    settings_write(&p->settings, out+4);
    out[21]=out[22]=out[23]=0;
    put32(out+24,p->pitch_rng); put32(out+28,p->velocity_rng);
    for (unsigned i=0;i<64;++i) {out[32+i]=p->notes[i];out[96+i]=p->velocities[i];}
    put32(out+160,checksum(out,160));
}
int en_load(en_pattern *p, const uint8_t *b, unsigned size) {
    if (size != EN_SNAPSHOT_BYTES || b[0]!='E' || b[1]!='N' || b[2]!=1 || b[3] ||
        b[21] || b[22] || b[23] || get32(b+160)!=checksum(b,160)) return 0;
    if (b[11]>100 || b[14]>100 || b[7]>10 || b[8]>10) return 0;
    en_pattern t; t.settings=settings_read(b+4);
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
