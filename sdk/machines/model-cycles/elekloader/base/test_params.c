// SPDX-License-Identifier: GPL-3.0-or-later
// params.c with machines.c and switches.c on the host (sdk/tests/test_machine_base.py): P1 .. P4's descriptors at
// boot, MACHINES + a knob, LFO + MACHINES + a knob, the formatters, a machine change, the record and MACHINES' release,
// against a made-up project of six sounds and the loader's rows.
// cc -std=c11 -DMODWERK_HOST -DMODWERK_RUNTIME_EVENTS -I . -I <loader> -I <upload> -I <include>
//     machines.c switches.c params.c voice.c test_params.c
#include <stdio.h>
#include <string.h>
#include "loader.h"
#include "mc/machine.h"

uint8_t mw_test_stock_desc[76 * 56];
extern uint8_t mw_desc[];
extern uint32_t mw_ccrows[];
static uintptr_t volatile words[RUNTIME_SITE_EVENT_WORDS];
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = RUNTIME_SITE_EVENT_ROWS(words);
#define MACHINES_ROW (modwerk_runtime_event_row[MODWERK_MW_MACHINES - RUNTIME_EVENTS])

void mw_machines_boot(void);
void mw_machines_tick(void *ctrl);
void mw_params_boot(void);
void mw_params_tick(void *ctrl);
uint32_t mw_param_knob(void *view, uint32_t knob, uint32_t func, int32_t track);
uint32_t mw_param_lfo(uint32_t knob, uint32_t stock);
void mw_params_machine_set(void *track);
void mw_params_saved(uint8_t *rec, const uint8_t *sound);
void mw_params_loaded(uint8_t *sound, const uint8_t *rec);
int mw_switch_mach(int fresh, void *event, void *view);
void mw_test_fmt(unsigned i, int32_t v, char *buf);
const char *mw_test_param_name(unsigned i, int label);
const char *mw_test_na_title(void);
extern uint8_t mw_param_lfo_keep;
void mw_test_own(uint32_t entry, int32_t pmod, char *voice, const char *params) { (void)entry; (void)pmod; (void)voice; (void)params; }   // voice.c
void mw_test_mark(void *bmp, int x0, int y0, int x1, int y1, int f) { (void)bmp; (void)x0; (void)y0; (void)x1; (void)y1; (void)f; }

static int failed;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

// the OS, played by the test
static int held_machines, held_track, selected, list_open, released;
static uint8_t sounds[6][100], ui[80][100], targets[6][66];
static uint8_t *playing[6];
int mw_test_held(int key) { return key == 5 ? held_machines : key == 2 ? held_track : 0; }
int mw_test_selected(void) { return selected; }
uint8_t *mw_test_sound(int track) { return track >= 0 && track < 6 ? sounds[track] : 0; }
uint8_t *mw_test_track_sound(void *track) { return (uint8_t *)track; }   // the test's "track" is its sound
int mw_test_list_open(void *view) { (void)view; return list_open; }
int mw_test_released(void *event) { (void)event; return released; }
void mw_test_view_leds(void *view) { (void)view; }
uint8_t *mw_test_ui(unsigned d) { return ui[d]; }
uint32_t mw_test_lookup(void *view, uint32_t knob, uint32_t func, int32_t track) { (void)view; (void)func; (void)track; return 100 + knob; }
uint8_t *mw_test_playing(unsigned t) { return playing[t]; }
uint8_t *mw_test_targets(unsigned t) { return targets[t]; }

static int32_t field(unsigned d, unsigned off) { int32_t v; memcpy(&v, mw_desc + 56 * d + off, 4); return v; }
static unsigned be16(const uint8_t *a) { return (unsigned)a[0] << 8 | a[1]; }
static void put16(uint8_t *a, unsigned v) { a[0] = (uint8_t)(v >> 8), a[1] = (uint8_t)v; }
static const char *shown(unsigned i, int32_t v) { static char buf[8]; mw_test_fmt(i, v, buf); return buf; }

static const struct mw_machine sine = { MW_MACHINE_ABI, 6, 4, "SINE", 0, { { 0 } }, 0, {0}, 0, 0,
    { { "Tune", "TUNE", 64, 52, 76, MW_PARAM_BIPOLAR }, { "Fold", "FOLD", 0, 0, 127, MW_PARAM_NUMBER },
      { "Sub", "SUB", 0, 0, 1, MW_PARAM_SWITCH }, { 0 } } };
static const struct mw_machine keyed = { MW_MACHINE_ABI, 7, 0, "KEYED", 0, { { 0 } }, 0, {0}, 0, 0,
    { { "Key", "KEY", 0, 0, 127, MW_PARAM_HIDDEN }, { "Odd", "ODD", 200, 90, 30, MW_PARAM_NUMBER }, { 0 }, { 0 } } };

int main(void)
{
    for (unsigned d = 0; d < 76; d++) {         // stock's rows: field -1 for 1 .. 13, SNARE COLOR's group name
        int32_t f = d >= 1 && d <= 13 ? -1 : 1, g = 0x4012996f;
        memcpy(mw_test_stock_desc + 56 * d, &f, 4);
        memcpy(mw_test_stock_desc + 56 * d + 0x30, &g, 4);
    }
    mw_machines_boot();
    mw_params_boot();

    // descriptors 10 .. 13: P1 .. P4 of every machine, k 23 .. 26, CC 20 .. 23, LFO and velocity destinations
    for (unsigned i = 0; i < 4; i++) {
        CHECK(field(10 + i, 0x00) == 7 && field(10 + i, 0x04) == (int32_t)(23 + i));
        CHECK(field(10 + i, 0x08) == 0 && field(10 + i, 0x0c) == 0x7f00 && field(10 + i, 0x10) == 0);
        CHECK(field(10 + i, 0x18) == (int32_t)((20u + i) << 16 | 0xffffu) && field(10 + i, 0x1c) == -1);
        CHECK(field(10 + i, 0x24) == 0x600 && field(10 + i, 0x28) == (int32_t)(71 + i));
        CHECK(field(10 + i, 0x30) == 0x4012996f && !strcmp(mw_test_param_name(i, 0), "----"));
    }
    CHECK(field(5, 0x00) == -1 && field(5, 0x04) == 0 && field(5, 0x18) == -1 && field(5, 0x1c) == -1);
    for (unsigned m = 0; m < 14; m++)            // CC 20 .. 23 on every machine's row; 16 .. 19 the builder's
        for (unsigned i = 0; i < 8; i++)
            CHECK(mw_ccrows[8 * m + i] == (i < 4 ? 0u : 6u + i));
    mw_ccrows[8 * 3 + 5] = 0;                    // the first tick fills them again
    mw_params_tick(0);
    CHECK(mw_ccrows[8 * 3 + 5] == 11);
    CHECK(field(9, 0x00) == -1 && field(14, 0x00) == 1);    // the neighbours untouched

    sounds[0][38] = 6;                          // track 1 SINE, track 2 CHORD, track 3 KEYED
    sounds[1][38] = 5;
    sounds[2][38] = 7;

    // without a record, or without MACHINES: stock's knobs
    held_machines = 1;
    CHECK(mw_param_knob(0, 4, 0, -1) == 5 && !strcmp(mw_test_na_title(), "----"));
    held_machines = 0;
    MACHINES_ROW[0] = (uintptr_t)&sine, MACHINES_ROW[1] = (uintptr_t)&keyed, MACHINES_ROW[2] = 0;
    mw_machines_tick(0);                        // the OS's names follow the row
    for (uint32_t k = 0; k < 16; k++)
        CHECK(mw_param_knob(0, k, 0, -1) == 100 + k);

    // MACHINES + COLOR, SHAPE, SWEEP on SINE: P1 .. P3, named as SINE names them; CONTOUR: "---"; PITCH, DECAY stock
    held_machines = 1;
    CHECK(mw_param_knob(0, 4, 0, -1) == 10 && mw_param_knob(0, 5, 0, -1) == 11 && mw_param_knob(0, 6, 0, -1) == 12);
    CHECK(!strcmp(mw_test_param_name(0, 0), "Tune") && !strcmp(mw_test_param_name(1, 1), "FOLD"));
    CHECK(field(10, 0x08) == 52 << 8 && field(10, 0x0c) == 76 << 8 && field(12, 0x0c) == 1 << 8);
    CHECK(mw_param_knob(0, 7, 0, -1) == 5 && !strcmp(mw_test_na_title(), "SINE"));
    CHECK(!strcmp(mw_test_param_name(3, 0), "----"));
    CHECK(mw_param_knob(0, 2, 0, -1) == 102 && mw_param_knob(0, 3, 0, -1) == 103);

    // the formatters: bipolar around 64, a number, a switch, held to the range; none "---"
    CHECK(!strcmp(shown(0, 64 << 8), "0") && !strcmp(shown(0, 52 << 8), "-12") && !strcmp(shown(0, 127 << 8), "12"));
    CHECK(!strcmp(shown(1, 0), "0") && !strcmp(shown(1, 127 << 8), "127") && !strcmp(shown(1, 9 << 8 | 0xff), "9"));
    CHECK(!strcmp(shown(2, 0), "OFF") && !strcmp(shown(2, 1 << 8), "ON") && !strcmp(shown(2, 90 << 8), "ON"));
    CHECK(!strcmp(shown(3, 5 << 8), "---") && !strcmp(shown(4, 0), "---"));

    // a stock machine: every knob "---" under the machine's name; Control All on it still sets the param
    selected = 1;
    CHECK(mw_param_knob(0, 4, 0, -1) == 5 && !strcmp(mw_test_param_name(0, 0), "----"));
    CHECK(mw_param_knob(0, 4, 0, 1) == 10 && mw_param_knob(0, 7, 0, 0) == 13);

    // KEYED: a hidden P1 shows "---" under its name and Control All leaves it; a broken range is held sane
    selected = 2;
    CHECK(mw_param_knob(0, 4, 0, -1) == 5 && !strcmp(mw_test_na_title(), "Key"));
    CHECK(mw_param_knob(0, 4, 0, 2) == 5 && mw_param_knob(0, 4, 0, 0) == 10);
    CHECK(mw_param_knob(0, 5, 0, -1) == 11 && field(11, 0x08) == 30 << 8 && field(11, 0x0c) == 30 << 8);

    // LFO + MACHINES + a knob: P1 .. P4 where the machine has them; else the destination stays
    selected = 0;
    CHECK(mw_param_lfo(2, 46) == 10 && !mw_param_lfo_keep && mw_param_lfo(4, 48) == 12);
    CHECK(mw_param_lfo(5, 49) == 49 && mw_param_lfo_keep);
    CHECK(mw_param_lfo(0, 42) == 42 && !mw_param_lfo_keep && mw_param_lfo(6, 7) == 7);
    held_machines = 0;
    CHECK(mw_param_lfo(2, 46) == 46 && !mw_param_lfo_keep);

    // ev_tick: the descriptors follow the selected track's machine
    selected = 1;
    mw_params_tick(0);
    CHECK(!strcmp(mw_test_param_name(0, 0), "----"));
    selected = 0;
    mw_params_tick(0);
    CHECK(!strcmp(mw_test_param_name(0, 0), "Tune") && !strcmp(mw_test_param_name(2, 1), "SUB"));

    // MACHINES on SINE's track (params, no switch): the press waits; the release opens the list unless a knob acted
    held_machines = 1;
    CHECK(mw_switch_mach(1, 0, 0) == 2);
    released = 1;
    CHECK(mw_switch_mach(0, 0, 0) == 1);
    released = 0;
    CHECK(mw_switch_mach(1, 0, 0) == 2);
    CHECK(mw_param_knob(0, 4, 0, -1) == 10);
    released = 1;
    CHECK(mw_switch_mach(0, 0, 0) == 0);
    released = 0;
    selected = 1;                               // CHORD: the list at once, as stock
    CHECK(mw_switch_mach(1, 0, 0) == 1);
    selected = 0;
    list_open = 1;                              // the list open: a press closes it
    CHECK(mw_switch_mach(1, 0, 0) == 1);
    list_open = 0;
    held_machines = 0;

    // a change to SINE: its params at their defs, in the sound and where its note plays; P4 untouched
    put16(sounds[0] + 66, 0x1234), put16(sounds[0] + 72, 0x0777);
    playing[3] = sounds[0];
    mw_params_machine_set(sounds[0]);
    CHECK(be16(sounds[0] + 66) == 64 << 8 && be16(sounds[0] + 68) == 0 && be16(sounds[0] + 70) == 0);
    CHECK(be16(sounds[0] + 72) == 0x0777);
    CHECK(be16(targets[3] + 46) == 64 << 8 && be16(targets[0] + 46) == 0);
    put16(sounds[1] + 66, 0x1234);              // a change to a stock machine leaves them
    mw_params_machine_set(sounds[1]);
    CHECK(be16(sounds[1] + 66) == 0x1234);
    sounds[2][66] = 0x55;                       // KEYED: its hidden key takes its def, 0
    mw_params_machine_set(sounds[2]);
    CHECK(be16(sounds[2] + 66) == 0 && be16(sounds[2] + 68) == 30 << 8);

    // the record: P1 .. P4 as they are; the destinations on them in slot 4's low byte, "none" where stock saved them
    uint8_t rec[100], back[100];
    memset(rec, 0, sizeof rec);
    put16(sounds[0] + 66, 70 << 8 | 0x80), put16(sounds[0] + 68, 3 << 8), put16(sounds[0] + 70, 1 << 8);
    sounds[0][28] = 23, sounds[0][29] = 0;      // LFO on P1
    put16(sounds[0] + 88, 0), put16(sounds[0] + 90, 25);   // velocity on P3
    rec[36] = 0x4c, rec[94] = 0x5d;             // what stock saved past its table
    mw_params_saved(rec, sounds[0]);
    CHECK(be16(rec + 76) == (70 << 8 | 0x80) && be16(rec + 78) == 3 << 8 && be16(rec + 80) == 1 << 8);
    CHECK(be16(rec + 82) == 0x0777);
    CHECK(rec[36] == 0 && rec[37] == (1 | 3 << 3) && rec[94] == 0);
    memset(back, 0, sizeof back);
    mw_params_loaded(back, rec);
    CHECK(be16(back + 66) == (70 << 8 | 0x80) && be16(back + 72) == 0x0777);
    CHECK(back[28] == 23 && back[29] == 0 && be16(back + 88) == 0 && be16(back + 90) == 25);

    // stock's destinations stay stock's; slot 4's low byte stays 0
    memset(rec, 0, sizeof rec);
    sounds[0][28] = 11;
    put16(sounds[0] + 90, 12);
    rec[36] = 7, rec[94] = 8;
    mw_params_saved(rec, sounds[0]);
    CHECK(rec[36] == 7 && rec[37] == 0 && rec[94] == 8);
    memset(back, 0, sizeof back);
    back[28] = 11, back[91] = 12;               // as stock's load left them
    mw_params_loaded(back, rec);
    CHECK(back[28] == 11 && back[91] == 12);

    // a stock record: no params, no destinations of ours; a broken byte moves nothing
    memset(rec, 0, sizeof rec);
    rec[37] = 7 | 6 << 3;
    memset(back, 0, sizeof back);
    back[28] = 4;
    mw_params_loaded(back, rec);
    CHECK(back[28] == 4 && be16(back + 90) == 0 && be16(back + 66) == 0);

    if (!failed)
        printf("params: ok\n");
    return failed;
}
