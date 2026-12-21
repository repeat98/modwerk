// SPDX-License-Identifier: MIT
// ColdFire control path, once per 16-frame block. No audio samples here: the DSP renders.
#include "native.h"
#include "tables.h"

enum { GATE = 1654 };           // blocks at 44100/16 Hz: a sequenced or MIDI note lasts 600 ms
enum { FULL = 1 << 28, OVERSHOOT = FULL/10*13, SILENT = FULL >> 10 };
enum { LEAP = FULL/6 };         // the most an envelope moves in a block: 2 to 3 ms from end to end, so it does not click

static uint32_t next(struct float_player *p) { return p->random = p->random*1664525u + 1013904223u; }
static int32_t spread(struct float_player *p) { return (int32_t)(next(p) >> 16) - 32768; }

void float_release(struct float_note *n) {
    if (!n->age || n->release) return;
    n->release = 1;
}
// One note at a time: the newest one held. When it ends, the one before it comes back, without a new attack.
static void line_drop(struct float_player *p, unsigned owner) {
    unsigned n = 0;
    for (unsigned i = 0; i < p->waiting; i++) if (p->line[i].owner != owner) p->line[n++] = p->line[i];
    p->waiting = (uint8_t)n;
}
void float_note_off(struct float_player *p, unsigned owner) {
    line_drop(p, owner);
    for (unsigned i = 0; i < FLOAT_VOICES; i++) {
        struct float_note *n = p->voice + i;
        if (!n->age || n->release || n->owner != owner) continue;
        if (p->waiting) {
            n->target = p->line[p->waiting - 1].target;
            n->owner = p->line[p->waiting - 1].owner;
            n->gate = 0;
            p->voice_dirty |= (uint8_t)(1u << i);
        } else float_release(n);
    }
}
void float_keys(struct float_player *p, uint32_t down, unsigned minimum) {
    for (unsigned i = p->waiting; i--;) {
        unsigned owner = p->line[i].owner;
        if (owner < 16 && !(down >> owner & 1) && owner != p->voice[0].owner) line_drop(p, owner);
    }
    for (unsigned i = 0; i < FLOAT_VOICES; i++) {
        struct float_note *n = p->voice + i;
        if (n->age && !n->release && n->owner < 16 && n->time >= minimum && !(down >> n->owner & 1))
            float_note_off(p, n->owner);
    }
}
void float_stop_all(struct float_player *p) {
    p->waiting = 0;
    for (unsigned i = 0; i < FLOAT_VOICES; i++) p->voice[i].age = 0, p->voice[i].amp = p->voice[i].sweep = 0;
}
unsigned float_sounding(const struct float_player *p) {
    unsigned n = 0;
    for (unsigned i = 0; i < FLOAT_VOICES; i++) n += p->voice[i].age != 0;
    return n;
}

static void voicing(struct float_player *p, const uint8_t *k) { // another way of playing ends the notes of the last
    if (p->voicing == k[P_VOIC]) return;
    p->voicing = k[P_VOIC];
    p->waiting = 0;
    for (unsigned i = 0; i < FLOAT_VOICES; i++) float_release(p->voice + i);
}

static void line_on(struct float_player *p, int32_t target, unsigned owner, const uint8_t *knob) {
    line_drop(p, owner);
    line_drop(p, FLOAT_TIMED); // its gate runs only while it sounds
    if (p->waiting == FLOAT_LINE) line_drop(p, p->line[0].owner);
    p->line[p->waiting].target = target;
    p->line[p->waiting++].owner = (uint8_t)owner;
    for (unsigned i = 0; i < (knob[P_VOIC] == UNISON ? FLOAT_VOICES : 1u); i++) {
        struct float_note *v = p->voice + i;
        if (!v->age) {
            v->offset = spread(p);
            v->drift = 0;
            v->aim = spread(p);
        }
        if (!v->age || !knob[P_GLID]) v->key = target;
        v->age = ++p->serial;
        v->target = target;
        v->owner = owner;
        v->gate = owner == FLOAT_TIMED ? GATE : 0;
        v->time = v->release = v->amp_falls = v->sweep_falls = 0;
    }
}

void float_note_on(struct float_player *p, int rel, unsigned owner, const uint8_t *knob) {
    struct float_note *v = 0, *last = 0, *same = 0;
    int32_t target = 60*65536 + rel*13107;
    voicing(p, knob);
    if (knob[P_VOIC] != POLY) { line_on(p, target, owner, knob); return; }
    for (unsigned i = 0; i < FLOAT_VOICES; i++) {
        struct float_note *n = p->voice + i;
        if (n->age && !n->release && (!last || n->age > last->age)) last = n;
        if (n->age && n->target == target && (!same || n->age > same->age)) same = n;
        // A free voice, else the oldest released one, else the oldest held one.
        if (!v || (v->age && (!n->age || (!!n->release != !!v->release ? n->release : n->age < v->age)))) v = n;
    }
    // A note played again takes the voice still fading from it: two copies would partly cancel each other.
    if (same) v = same;
    int32_t from = last && knob[P_GLID] ? last->key : target;
    v->age = ++p->serial;
    v->key = from;
    v->target = target;
    v->owner = owner;
    v->gate = owner == FLOAT_TIMED ? GATE : 0;
    v->time = v->release = 0;
    v->amp_falls = v->sweep_falls = 0; // a taken voice rises from where it is, without a click
    if (same) return;
    v->offset = spread(p);
    v->drift = 0;
    v->aim = spread(p);
}

static inline void toward(int32_t *e, int32_t target, unsigned knob, int32_t leap) {
    int32_t diff = target - *e;
    if (!diff) return;
    int32_t move = (diff >> 14)*(int32_t)float_rate[knob] >> 2;
    *e += move > leap ? leap : move < -leap ? -leap : move;
}
// One block of an ADSR. An attack eases in over its first blocks, as a repeated note rises from wherever its wave is.
static inline void envelope(int32_t *e, uint8_t *falls, const struct float_note *n,
                            unsigned atk, unsigned dec, unsigned sus, unsigned rel) {
    if (n->release) toward(e, 0, rel, LEAP);
    else if (*falls) toward(e, (int32_t)sus*(FULL/127), dec, LEAP);
    else {
        toward(e, OVERSHOOT, atk, n->time < 3 ? LEAP/4*(n->time + 1) : LEAP);
        if (*e >= FULL) *e = FULL, *falls = 1;
    }
}

static inline unsigned advance(struct float_player *p, struct float_note *n, const uint8_t *k) {
    if (n->gate && !--n->gate) float_note_off(p, n->owner);
    // Amp sustain is always full (127), so once amp_falls is set while held, amp stays at FULL.
    if (n->release || !n->amp_falls) envelope(&n->amp, &n->amp_falls, n, k[P_ATK], 0, 127, k[P_REL]);
    int32_t old_sweep = n->sweep;
    envelope(&n->sweep, &n->sweep_falls, n, k[P_FATK], k[P_FDEC], k[P_FSUS], k[P_FREL]);
    if (n->release && n->amp < SILENT) { n->age = 0; n->amp = n->sweep = 0; return 0; }
    if (n->time < 65535u) n->time++;
    unsigned dirty = n->sweep != old_sweep;
    if (n->key != n->target) {
        int32_t way = n->target - n->key;
        if (!p->glide) n->key = n->target;
        else n->key += ((way >> 8)*(int32_t)p->glide >> 8) + (way > 0);
        dirty = 1;
    }
    if (p->drift) {
        uint32_t r = next(p);
        if (!(r & 0x3fe00000u)) n->aim = (int32_t)(r & 0xffffu) - 32768; // about five times a second
        int32_t old_drift = n->drift;
        n->drift += (n->aim - n->drift) >> 7;
        if (n->drift != old_drift) dirty = 1;
    }
    return dirty;
}

static inline uint32_t step(int32_t pitch) { // 1/256 semitone
    if (pitch < 0) pitch = 0;
    if (pitch > 120*256) pitch = 120*256;
    const uint32_t *t = float_step + (pitch >> 8);
    return t[0] + ((t[1] - t[0])*(uint32_t)(pitch & 255) >> 8);
}

// Width, saw, offset saw, triangle and sine weights of one oscillator, the weight 8192 = full. SHAP bends every
// wave the way a pulse's width does.
static void shape(uint16_t *w, unsigned kind, unsigned blend, int level) {
    static const uint8_t at[2] = {4, 3}; // sine, triangle
    for (unsigned i = 1; i < 5; i++) w[i] = 0;
    w[0] = (uint16_t)(32768u - blend*224u);
    if (kind > 2) { // pulse: two saws apart, 50 % down to 7 %
        w[1] = (uint16_t)(level*3/8);
        w[2] = (uint16_t)-(level*3/8);
        return;
    }
    static const uint8_t loud[3] = {16, 14, 9}; // sixteenths: near equal loudness
    level = level*loud[kind]/16;
    if (kind == 2) { // a second saw comes in and moves from half a wave behind to just behind
        w[1] = (uint16_t)(level*(int)(363 - blend)/363);
        w[2] = (uint16_t)(level*(int)blend/254);
    } else w[at[kind]] = (uint16_t)(level + level*(int)blend/508); // its upper half gets narrower, 50 % to 7 %
}
// A narrowed sine or triangle spends longer below zero: what brings its middle back there.
static uint16_t centre(const uint16_t *w) {
    int away = 32768 - w[0]; // 65536 = the whole wave
    return (uint16_t)((w[3]*away + w[4]*(away*163/128)) >> 16);
}

static void cache_voice_knobs(struct float_player *p, const uint8_t *k) {
    int dr = k[P_DRFT];
    int pt = (int)k[P_PTCH] - 64;
    int ptch = pt < 0 ? -((-pt * 52429) >> 10) : (pt * 52429) >> 10; // exact (pt*256)/5 without division
    int mod = (int)k[P_PMOD] - 64;
    p->drift = dr*dr*2 + dr*4;
    p->ptch = ptch;
    p->q = (uint16_t)(16384 - k[P_RES]*117);
    p->mod_scale = mod*(mod < 0 ? -mod : mod)*3;
    p->first = (k[P_OCT1] - 3)*12*256 + ptch;
    p->second = ((k[P_OCT2] - 3)*12 + k[P_TUNE] - 24)*256 + (k[P_DET] - 64)*2 + ptch;
    p->freq_base = (int32_t)k[P_FREQ]*256;
    p->env_scale = ((int32_t)k[P_ENV] - 64)*384;
}

static void controls(struct float_player *p, const uint8_t *k) {
    voicing(p, k);
    for (unsigned i = 0; i < P_INPUTS; i++) p->knob[i] = k[i];
    p->known = 1;
    cache_voice_knobs(p, k);
    shape(p->wave, k[P_WAV1], k[P_SHAP], 21*k[P_LEV1]);
    shape(p->wave + 5, k[P_WAV2], 0, 21*k[P_LEV2]);
    p->wave[5] = float_hp[k[P_HPF]]; // oscillator 2 has no SHAP: its width's place carries the high-pass
    p->wave[10] = k[P_NOIS]*16;
    p->wave[11] = centre(p->wave);
    p->glide = 0;
    if (k[P_GLID]) { // 2 ms to 5 s, as a share of the way per block
        uint32_t us = 2000u + (uint32_t)k[P_GLID]*k[P_GLID]*k[P_GLID]*5u/2u;
        p->glide = 23789568u/us;
    }
}

static inline void voice(const struct float_player *p, struct float_note *n, const uint8_t *k, int apart) {
    int own = 0, walk = 0;
    if (p->drift) {
        own = (int)(n->offset*p->drift >> 15);
        walk = (int)(n->drift*p->drift >> 15);
    }
    int sweep = n->sweep >> 13;
    int key_s = n->key >> 8;
    int pitch = key_s + apart + (p->mod_scale ? (p->mod_scale*(sweep >> 3) >> 12) : 0);
    uint32_t a = step(pitch + p->first + (p->drift ? ((own*90 + walk*180) >> 15) : 0));
    uint32_t b = step(pitch + p->second + (p->drift ? ((own*55 - walk*140) >> 15) : 0));
    // ENV moves the cutoff up to six octaves either way. KEY: higher notes (above C2, PTCH included) open the filter envelope more (+1 oct/oct at 127).
    int key_env = 0;
    if (k[P_KEY] && sweep) {
        int above = key_s + p->ptch - 36*256;
        if (above > 0) {
            if (above > 96*256) above = 96*256;
            key_env = (((above*k[P_KEY] >> 7)*168 >> 7)*sweep) >> 15;
        }
    }
    int f = p->freq_base + (p->env_scale ? (p->env_scale*sweep >> 15) : 0)
        + key_env
        + (p->drift ? ((own*16 + walk*12) >> 7) : 0);
    if (f < 0) f = 0;
    if (f > 127*256) f = 127*256;
    unsigned at = (unsigned)f >> 8, part = f & 255;
    uint32_t g = float_g[at] + ((float_g[at + 1] - float_g[at])*part >> 8);
    uint32_t h = (g >> 2) + (uint32_t)p->q;                // g + k, Q13
    uint32_t u = g*h >> 13;                                // 0..86220
    unsigned idx = u >> 9;
    if (idx > 170u) idx = 170u;
    uint32_t d0 = float_inv[idx], d1 = float_inv[idx + 1];
    uint32_t d = d0 - ((d0 - d1)*(u & 511u) >> 9);         // 1/(1 + g(g + k)), Q15, division-free
    uint16_t *o = n->word;
    o[0] = a >> 16; o[1] = (uint16_t)a;
    o[2] = b >> 16; o[3] = (uint16_t)b;
    o[4] = (uint16_t)g;
    o[5] = (uint16_t)(d > 32767u ? 32767u : d);
    o[6] = (uint16_t)h;
}

static unsigned wave_changed(const struct float_player *p, const uint8_t *k) {
    return !p->known
        || p->knob[P_WAV1] != k[P_WAV1] || p->knob[P_SHAP] != k[P_SHAP] || p->knob[P_LEV1] != k[P_LEV1]
        || p->knob[P_WAV2] != k[P_WAV2] || p->knob[P_LEV2] != k[P_LEV2]
        || p->knob[P_HPF]  != k[P_HPF]  || p->knob[P_NOIS] != k[P_NOIS]
        || p->knob[P_GLID] != k[P_GLID] || p->knob[P_VOIC] != k[P_VOIC];
}

static unsigned voice_changed(const struct float_player *p, const uint8_t *k) {
    if (!p->known) return 1;
    for (unsigned i = 0; i < P_INPUTS; i++) if (p->knob[i] != k[i]) return 1;
    return 0;
}

void float_record(struct float_player *p, const uint8_t *k, volatile uint32_t *record) {
    static const int8_t apart[FLOAT_VOICES] = {-26, 26, -10, 10}; // UNISON, 1/256 semitone: 10 and 4 cents
    unsigned unison = k[P_VOIC] == UNISON, moved = voice_changed(p, k);
    if (moved) {
        p->voice_dirty = 0x0fu;
        if (wave_changed(p, k)) controls(p, k);
        else {
            for (unsigned i = 0; i < P_INPUTS; i++) p->knob[i] = k[i];
            cache_voice_knobs(p, k);
        }
    }
    unsigned turn = p->frame++, active = float_sounding(p), started = 0;
    record[0] = 0x464c0000u;
    record[1] = 0x4f540000u;
    record[2] = record[3] = 0;
    for (unsigned i = 0; i < 12; i += 2) record[4 + i/2] = (uint32_t)p->wave[i] << 16 | p->wave[i + 1];
    volatile uint32_t *o = record + 10;
    for (unsigned i = 0; i < FLOAT_VOICES; i++, o += 4) {
        struct float_note *n = p->voice + i;
        unsigned level = 0;
        if (n->age) {
            // One note starts a block: a chord's others wait 0.36 ms each, a taken voice sounding on as it was. Four
            // starts at once made the block a chord falls in the dearest of all.
            unsigned fresh = n->time == 0, waits = fresh && started;
            started |= fresh;
            unsigned dirty = waits ? 0 : advance(p, n, k);
            if (n->age) {
                level = (unsigned)n->amp >> 13;
                if (level > 32767u) level = 32767u;
                if (unison) level >>= 1;
                p->voice_dirty |= (uint8_t)(dirty << i);
                unsigned need = p->voice_dirty >> i & 1u;
                // New notes initialize immediately; steady voices skip voice(); active 3-4 voice updates round-robin 1/block (1.45 ms).
                if (!waits && (fresh || (moved && active <= 2u) || (need && (active <= 2u ? !((turn ^ i) & 1u) : ((turn & 3u) == i))))) {
                    voice(p, n, k, unison ? apart[i] : 0);
                    p->voice_dirty &= (uint8_t)~(1u << i);
                }
            }
        }
        o[0] = (uint32_t)n->word[0] << 16 | n->word[1];
        o[1] = (uint32_t)n->word[2] << 16 | n->word[3];
        o[2] = (uint32_t)n->word[4] << 16 | n->word[5];
        o[3] = (uint32_t)n->word[6] << 16 | level;
    }
}
