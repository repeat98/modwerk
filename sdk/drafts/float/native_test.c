// Writes DSP records for verify_native.py: every wave, filter extreme and note path.
#include "native.h"
#include "tables.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static const uint8_t preset[P_INPUTS] = {
    64,3,3,60,40,84, 2,18,100,0,70,60, 4,60,40,50,0,20, 0,64,POLY,64,0,24, 4,50};

static unsigned held(const struct float_player *p) {
    unsigned n = 0;
    for (unsigned i = 0; i < FLOAT_VOICES; i++) n += p->voice[i].age && !p->voice[i].release;
    return n;
}
static void emit(const uint32_t *r) {
    for (unsigned i = 4; i < FLOAT_LONGS; i++) printf("%u %u ", r[i] >> 16, r[i] & 65535);
    puts("-1");
}
static uint32_t first_step(struct float_player *p, const uint8_t *k) {
    uint32_t r[FLOAT_LONGS];
    float_record(p, k, r);
    return r[10];
}

int main(void) {
    struct float_player p = {0};
    uint32_t r[FLOAT_LONGS + 1];
    uint8_t k[P_INPUTS];
    memcpy(k, preset, sizeof k);
    r[FLOAT_LONGS] = 0x12345678;

    // PTCH transposes a sounding note: five steps are one semitone.
    k[P_DRFT] = 0;
    float_note_on(&p, 0, 1, k);
    assert(first_step(&p, k) == float_step[60]);
    k[P_PTCH] = 69;
    assert(first_step(&p, k) == float_step[61]);
    k[P_PTCH] = 4;
    assert(first_step(&p, k) == float_step[48]);
    k[P_PTCH] = 64;
    // The octaves and TUNE, with DET at zero.
    k[P_DET] = 64; k[P_OCT1] = 4; k[P_OCT2] = 1; k[P_TUNE] = 31;
    float_record(&p, k, r);
    assert(r[10] == float_step[72] && r[11] == float_step[43]);
    k[P_OCT1] = k[P_OCT2] = 3; k[P_TUNE] = 24;
    float_stop_all(&p);

    // Volume envelope: up within the AMP page's attack, full while held, gone after its release.
    float_note_on(&p, 0, 1, k);
    int32_t top = 0;
    for (int i = 0; i < 4000; i++) {
        float_record(&p, k, r);
        if (p.voice[0].amp > top) { top = p.voice[0].amp; assert(i < 10); }
    }
    assert(top == 1 << 28);
    assert(p.voice[0].amp/2113665 >= 126);
    assert(p.voice[0].sweep/2113665 >= 39 && p.voice[0].sweep/2113665 <= 41);
    // ENV opens the filter, and closes it when negative.
    unsigned open = r[12] >> 16;
    k[P_ENV] = 64; float_record(&p, k, r);
    unsigned still = r[12] >> 16;
    k[P_ENV] = 44; float_record(&p, k, r);
    assert(open > still && still > r[12] >> 16);
    k[P_ENV] = 84;
    float_note_off(&p, 1);
    for (int i = 0; i < 1000; i++) float_record(&p, k, r);
    assert(!float_sounding(&p));
    // A fifth note takes a voice without dropping its level first.
    for (unsigned i = 0; i < 4; i++) float_note_on(&p, 5*i, i, k);
    for (int i = 0; i < 50; i++) float_record(&p, k, r);
    int32_t before = p.voice[0].amp;
    float_note_on(&p, 40, 4, k);
    assert(p.voice[0].owner == 4 && p.voice[0].amp == before);
    float_record(&p, k, r);
    assert(p.voice[0].amp >= before);
    // The same note again keeps its voice, so it never beats against its own tail.
    float_stop_all(&p);
    for (int n = 0; n < 6; n++) {
        float_note_on(&p, 7, FLOAT_TIMED, k);
        for (int i = 0; i < 200; i++) float_record(&p, k, r);
        float_note_off(&p, FLOAT_TIMED);
        assert(float_sounding(&p) == 1);
    }
    float_note_on(&p, 8, FLOAT_TIMED, k);
    assert(float_sounding(&p) == 2);
    float_stop_all(&p);
    for (unsigned i = 0; i < 5; i++) float_note_on(&p, 5*i, i, k);
    // The longest release still ends.
    k[P_REL] = 127;
    for (unsigned i = 0; i < 5; i++) float_note_off(&p, i);
    for (int i = 0; i < 66000; i++) float_record(&p, k, r);
    assert(!float_sounding(&p));
    k[P_REL] = 50;

    // Four held keys stay; a fifth takes the oldest; a released voice goes first.
    for (unsigned i = 0; i < 4; i++) float_note_on(&p, 5*i, i, k);
    assert(held(&p) == 4);
    float_note_on(&p, 40, 4, k);
    float_note_off(&p, 0);
    assert(held(&p) == 4);
    float_note_off(&p, 2);
    float_note_on(&p, 45, 5, k);
    float_note_off(&p, 1); float_note_off(&p, 3); float_note_off(&p, 4);
    assert(held(&p) == 1);
    float_stop_all(&p);

    // Glide starts at the last held note and arrives.
    k[P_GLID] = 60;
    float_note_on(&p, 0, 1, k);
    float_note_on(&p, 60, 2, k);
    assert(p.voice[1].key == p.voice[0].target);
    for (int i = 0; i < 12000; i++) float_record(&p, k, r);
    assert(p.voice[1].target - p.voice[1].key < 2048);
    float_stop_all(&p);

    // A timed note ends by itself.
    memcpy(k, preset, sizeof k);
    float_note_on(&p, 0, FLOAT_TIMED, k);
    for (int i = 0; i < 2600; i++) float_record(&p, k, r);
    assert(!float_sounding(&p));

    // A chord starts one note a block, in order; a taken voice sounds on at its level and pitch until its turn.
    memcpy(k, preset, sizeof k);
    float_stop_all(&p);
    for (int i = 0; i < 4000; i++) float_record(&p, k, r);
    assert(!float_sounding(&p));
    for (unsigned round = 0; round < 2; round++) {
        uint16_t was[4], level[4];
        for (unsigned v = 0; v < 4; v++) float_note_on(&p, (int)(v*20 + round*5), v + 4*round, k);
        for (unsigned v = 0; v < 4; v++) was[v] = p.voice[v].word[1], level[v] = (uint16_t)(p.voice[v].amp >> 13);
        for (unsigned block = 0; block < 4; block++) {
            float_record(&p, k, r);
            for (unsigned v = 0; v < 4; v++) {
                assert((p.voice[v].time != 0) == (v <= block));
                if (v > block) assert(p.voice[v].word[1] == was[v] && (uint16_t)r[13 + 4*v] == (level[v] > 32767 ? 32767 : level[v]));
            }
        }
        for (int i = 0; i < 200; i++) float_record(&p, k, r);
        assert(float_sounding(&p) == 4);
    }
    float_stop_all(&p);
    for (int i = 0; i < 4000; i++) float_record(&p, k, r);

    // KEY: at 0 the cutoff is the same for every note; at 127 higher notes open the filter envelope more without shifting static FREQ.
    memcpy(k, preset, sizeof k);
    k[P_DRFT] = 0; k[P_ENV] = 64; k[P_KEY] = 0; k[P_DET] = 64;
    float_note_on(&p, 0, 0, k); float_note_on(&p, 60, 1, k);
    for (int i = 0; i < 400; i++) float_record(&p, k, r); // the second note starts a block later: past both attacks
    float_record(&p, k, r);
    assert(r[12] >> 16 == r[16] >> 16);
    k[P_KEY] = 127; float_record(&p, k, r);
    assert(r[12] >> 16 < r[16] >> 16 && r[10] == float_step[60]);
    // With filter envelope decayed to 0 (FSUS 0), static FREQ stays equal regardless of note pitch.
    k[P_FSUS] = 0; k[P_FATK] = 0; k[P_FDEC] = 0;
    for (int i = 0; i < 400; i++) float_record(&p, k, r);
    assert((r[12] >> 16) == (r[16] >> 16));
    k[P_PMOD] = 127; k[P_FSUS] = 127;
    float_stop_all(&p);
    float_note_on(&p, 0, 0, k);
    for (int i = 0; i < 2000; i++) float_record(&p, k, r);
    assert(r[10] > float_step[105] && r[10] < float_step[108]);
    k[P_PMOD] = 0; float_record(&p, k, r);
    assert(r[10] < float_step[13]);
    float_stop_all(&p);

    // 4-voice chord with DRFT 0, FSUS 127, fast FATK: every voice must reach the settled filter cutoff (no dropped final step).
    for (unsigned atk = 0; atk <= 50; atk += 10) {
        memcpy(k, preset, sizeof k);
        k[P_VOIC] = POLY; k[P_DRFT] = 0; k[P_KEY] = 0; k[P_FSUS] = 127; k[P_FATK] = (uint8_t)atk; k[P_ENV] = 110;
        for (unsigned i = 0; i < 4; i++) float_note_on(&p, 5*i, i, k);
        for (int b = 0; b < 400; b++) float_record(&p, k, r);
        unsigned g0 = r[12] >> 16;
        for (unsigned i = 1; i < 4; i++) assert((r[12 + 4*i] >> 16) == g0);
        float_stop_all(&p);
    }
    // MONO: one voice, the newest key; letting go brings back the key before it, without a new attack.
    memcpy(k, preset, sizeof k);
    k[P_VOIC] = MONO; k[P_DRFT] = 0;
    for (unsigned i = 0; i < 3; i++) float_note_on(&p, 15*i, i, k);
    for (int i = 0; i < 300; i++) float_record(&p, k, r);
    assert(float_sounding(&p) == 1 && p.voice[0].target == 60*65536 + 30*13107);
    float_keys(&p, 1 | 4, 276);                       // the middle key, not heard now
    float_keys(&p, 1, 276);
    unsigned time = p.voice[0].time;
    float_record(&p, k, r); float_record(&p, k, r);
    assert(held(&p) == 1 && r[10] == float_step[60] && p.voice[0].time == time + 2);
    float_note_on(&p, 25, FLOAT_TIMED, k);            // a step over a held key, then the key again
    for (int i = 0; i < 1700; i++) float_record(&p, k, r);
    assert(held(&p) == 1 && r[10] == float_step[60]);
    float_note_on(&p, 25, FLOAT_TIMED, k); float_note_on(&p, 30, 5, k);
    float_keys(&p, 0, 0);                             // nothing is left to come back
    assert(!held(&p));
    for (int i = 0; i < 3000; i++) float_record(&p, k, r);
    assert(!float_sounding(&p) && !p.waiting);
    for (unsigned i = 0; i < 16; i++) float_note_on(&p, 5*i, i, k); // more keys than the line holds
    for (unsigned i = 0; i < 16; i++) float_note_off(&p, i);
    assert(!held(&p) && !p.waiting);
    float_stop_all(&p);
    // UNISON: four voices on one note, apart from each other and half as loud. Another way of playing ends them.
    k[P_VOIC] = UNISON; k[P_DET] = 64;
    float_note_on(&p, 0, 1, k);
    for (int i = 0; i < 200; i++) float_record(&p, k, r);
    assert(held(&p) == 4 && r[10] < r[18] && r[18] < r[22] && r[22] < r[14] && (r[13] & 65535) == 16383);
    k[P_VOIC] = POLY; float_record(&p, k, r);
    assert(!held(&p));
    float_stop_all(&p);

    // Every control at every value keeps the coefficients in range.
    for (unsigned c = 0; c < P_INPUTS; c++) for (unsigned v = 0; v < 128; v++) {
        memcpy(k, preset, sizeof k);
        static const uint8_t count[P_INPUTS] = {[P_OCT1] = 7, [P_OCT2] = 7, [P_WAV1] = 4, [P_WAV2] = 4, [P_TUNE] = 49, [P_VOIC] = 3};
        k[c] = count[c] ? v % count[c] : v;
        float_note_on(&p, (int)v*5 - 320, v & 3, k);
        for (int b = 0; b < 8; b++) {
            float_record(&p, k, r);
            for (unsigned i = 0; i < FLOAT_VOICES; i++) {
                const uint32_t *o = r + 10 + 4*i;
                assert(o[0] < 0x800000 && o[1] < 0x800000 && !(o[2] & 0x80008000u) && !(o[3] & 0x80008000u));
            }
        }
    }
    float_stop_all(&p);

    const int chord[] = {0, 15, 35, 50};
    for (int scene = 0; scene < 24; scene++) {
        memcpy(k, preset, sizeof k);
        k[P_WAV1] = scene & 3;
        k[P_WAV2] = scene >> 2 & 3;
        k[P_SHAP] = scene*37 & 127;
        k[P_FREQ] = scene % 3 == 0 ? 30 : scene % 3 == 1 ? 70 : 127;
        k[P_RES] = scene*53 & 127;
        k[P_NOIS] = scene & 4 ? 60 : 0;
        k[P_DRFT] = scene*5;
        k[P_ENV] = scene*29 & 127;
        k[P_LEV1] = 127 - scene*3; k[P_LEV2] = scene*41 & 127;
        k[P_GLID] = scene & 8 ? 40 : 0;
        k[P_HPF] = scene & 1 ? scene*5 : 0;
        k[P_PMOD] = scene & 2 ? 64 + scene : 64;
        k[P_VOIC] = scene > 18 ? 1 + (scene & 1) : POLY;
        k[P_KEY] = scene*11 & 127;
        for (int b = 0; b < 260; b++) {
            for (int i = 0; i < 4; i++) {
                if (b == 2 + i*20) float_note_on(&p, chord[i] + (scene % 5 - 2)*60, i, k);
                if (b == 180 + i*10) float_note_off(&p, i);
            }
            float_record(&p, k, r);
            assert(r[0] == 0x464c0000 && r[1] == 0x4f540000 && r[FLOAT_LONGS] == 0x12345678);
            emit(r);
        }
    }
    for (int b = 0; b < 900; b++) { float_record(&p, k, r); emit(r); }
    assert(!float_sounding(&p));
}
