/* SPDX-License-Identifier: GPL-3.0-or-later */
/* How far a knob turns for one choice, on the packages' real records: every short list, the end stops, reversals,
 * fast turns, saved values, and that long lists, two-way switches, BANK and amounts keep their response. */
#include <stdio.h>
#include <string.h>
#define MODWERK_FX_PACKAGES
#define PARAM_PAGES_AT 0u
#define TRACK_VIEW_VT 0u
#include "../machines/digitakt-ii/elekloader/base/insert-fx-setup.c"
#include "dt2-usb-records.c"
#ifndef SHORT_LIST_DETENTS
#define SHORT_LIST_DETENTS 3
#endif

const struct dt2_fx *const core_fx[DT2_FX_COUNT] = {
    &dt2_fx_fuzzbox, &dt2_fx_mackity, &dt2_fx_phaser, &dt2_fx_flanger, &dt2_fx_transient,
    &dt2_fx_vca160, &dt2_fx_fet76, &dt2_fx_resonator, &dt2_fx_tuned_comb, &dt2_fx_vibrato,
    &dt2_fx_lofi2, &dt2_fx_airwindows_chorus, &dt2_fx_midiverb, &dt2_fx_scat_johnson
};
enum { LOFI2 = 11, KNOB_D = 4, MODE_SLOT = 2, RING = 0, DOWN = 1, UP = 2 };
uint8_t core_fx_insert[16];
uint32_t mw_dsp_wmax, mw_load_windows;
static int kit;
int core_kit_on(void) { return kit; }
int core_kit_performing(void) { return 0; }
volatile uint32_t core_perform_changes;
int core_perform_load(const core_kitdata_t *data, uint8_t *block) { (void)data; (void)block; return 0; }
void core_perform_save(const core_kitdata_t *data, const uint8_t *block) { (void)data; (void)block; }
void core_fx_startup_save(int n, unsigned track) { (void)n; (void)track; }
int modwerk_machine_stopped(void) { return 0; }
void fw_enc_init(void *block) { (void)block; }
void core_fx_load_main(unsigned track, unsigned number) { (void)track; (void)number; }
const char fw_enc_param[1], fw_vt_main[1], fw_vt_func[1];
static uint8_t pattern_ui[0x40], brain[0x100];
const void *volatile fw_pattern_ui = pattern_ui;
unsigned int fw_track_at(const void *view) { (void)view; return 0; }
uintptr_t fw_brain(void) { return (uintptr_t)brain; }
int fw_enc_list(void *block, void *event, const void *cfg)
{
    (void)block; (void)cfg;
    return ((int32_t *)event)[4] * 256;
}

static int failed;
static const char *at = "";
#define CHECK(c) do { if (!(c)) { printf("%s, line %d: %s\n", at, __LINE__, #c); failed = 1; return; } } while (0)

static int option(unsigned value, int steps) { return (int)(value * (unsigned)steps >> 7); }   /* as the effects cut it */
static uint8_t turned_to(const struct dt2_fx_value *v, uint8_t value, int detents)
{
    int32_t event[5] = { 0, 0, 0, 1, detents };
    turn_value(&value, 0, v, event);
    return value;
}

/* The label and the effect must read one option, whatever is stored. */
static void check_label(const struct dt2_fx_value *v, int steps, uint8_t value)
{
    char text[8];
    shown_value(text, v, value);
    CHECK(!strncmp(text, v->words[option(value, steps)], 5));
}

static void check_short(const struct dt2_fx_value *v, int steps)
{
    const int travel = SHORT_LIST_DETENTS, leave = travel - travel / 2;
    /* Slow turns, up then down: every option in order, each inner one held for the whole travel. */
    uint8_t value = turned_to(v, 0, -1);
    CHECK(option(value, steps) == 0);
    for (int way = 1; way >= -1; way -= 2) {
        const int from = way > 0 ? 0 : steps - 1;
        for (int n = 1; n <= leave + travel * steps; ++n) {
            int want = n < leave ? 0 : 1 + (n - leave) / travel;
            if (want > steps - 1) want = steps - 1;
            value = turned_to(v, value, way);
            check_label(v, steps, value);
            CHECK(option(value, steps) == from + way * want);
        }
    }
    /* Whatever a kit holds plays the same option until the knob moves; then one detent never jumps an option or goes
     * the wrong way, and a turn back answers within one option's travel. */
    for (int stored = 0; stored < 128; ++stored) {
        const int was = option((unsigned)stored, steps);
        check_label(v, steps, (uint8_t)stored);
        for (int way = -1; way <= 1; way += 2) {
            const uint8_t next = turned_to(v, (uint8_t)stored, way);
            const int moved = (option(next, steps) - was) * way;
            CHECK(moved == 0 || moved == 1);
            const int now = option(next, steps), end = way > 0 ? 0 : steps - 1;
            if (now != end) CHECK(option(turned_to(v, next, -way * travel), steps) == now - way);
            /* Against a stop the turn is not counted up: coming back takes as few detents as ever. */
            const uint8_t stop = turned_to(v, turned_to(v, (uint8_t)stored, way * 500), way * 500);
            CHECK(option(stop, steps) == (way > 0 ? steps - 1 : 0));
            CHECK(option(turned_to(v, stop, -way * leave), steps) == (way > 0 ? steps - 2 : 1));
            /* One fast event goes as far as its detents one by one, and crosses the list. */
            uint8_t slow = (uint8_t)stored;
            for (int n = 0; n < travel * steps; ++n) slow = turned_to(v, slow, way);
            CHECK(slow == turned_to(v, (uint8_t)stored, way * travel * steps) && slow == stop);
        }
    }
    /* Between the stops a turn and the same turn back end on the same option. */
    for (int start = travel; start < travel * (steps - 1); ++start) {
        const uint8_t here = turned_to(v, turned_to(v, 0, -500), start - travel / 2);
        CHECK(option(turned_to(v, turned_to(v, here, 1), -1), steps) == option(here, steps));
        CHECK(option(turned_to(v, turned_to(v, here, -1), 1), steps) == option(here, steps));
    }
}

/* One option a detent, as before: switches (nothing to overshoot) and long lists. */
static void check_single(const struct dt2_fx_value *v, int steps)
{
    for (int k = 0; k < steps; ++k)
        for (int d = -9; d <= 9; ++d) {
            const int to = k + d < 0 ? 0 : k + d >= steps ? steps - 1 : k + d;
            CHECK(turned_to(v, (uint8_t)fx_step_word((unsigned)k, (unsigned)steps), d) == fx_step_word((unsigned)to, (unsigned)steps));
        }
}
static void check_bank(const struct dt2_fx_value *v)
{
    for (int stored = 0; stored < 128; ++stored)
        for (int d = -30; d <= 30; ++d) {
            const int to = stored + 4 * d;
            CHECK(turned_to(v, (uint8_t)stored, d) == (to < 21 ? 21 : to > 106 ? 106 : to));
        }
}
static void check_amount(const struct dt2_fx_value *v)
{
    for (int stored = 0; stored < 128; ++stored)
        for (int d = -130; d <= 130; ++d) {
            const int by = d, to = stored + by;
            CHECK(turned_to(v, (uint8_t)stored, d) == (to < 0 ? 0 : to > 127 ? 127 : to));
        }
}

static int knob_d(int detents)
{
    int32_t event[5] = { 0, 0, 0, KNOB_D, detents };
    (void)core_fx_setup_enc(brain, event);
    return option(core_fx_setup[0][MODE_SLOT], 3);
}
/* LOFI2's MODE on FX Setup's knob D, the issue's case: DOWN from RING and from UP, and what the kit then holds. */
static void check_lofi2(void)
{
    at = "LOFI2 MODE on knob D";
    available = (1u << (effect_count() - 1u)) - 1u;
    follow_kit();
    choose(0, LOFI2);
    CHECK(core_fx_insert[0] == LOFI2);
    open = 1, sends = 0;
    for (int way = 1; way >= -1; way -= 2) {
        const int far = way > 0 ? UP : RING;
        int down = 0, n = 0;
        CHECK(knob_d(-way * 50) == (way > 0 ? RING : UP));
        while (n++ < 50 && knob_d(way) != far) down += option(core_fx_setup[0][MODE_SLOT], 3) == DOWN;
        CHECK(down == SHORT_LIST_DETENTS);
    }
    (void)knob_d(-50);
    CHECK(knob_d(SHORT_LIST_DETENTS) == DOWN);
    const uint8_t held = core_fx_setup[0][MODE_SLOT];
    kit = 1, follow_kit();
    kit = 0, follow_kit();
    CHECK(core_fx_insert[0] == LOFI2 && core_fx_setup[0][MODE_SLOT] == held);
}

/* An effect just picked starts mid-option too: its first detent, either way, keeps every short list's option. */
static void check_picked(void)
{
    unsigned seen = 0;
    available = (1u << (effect_count() - 1u)) - 1u;
    for (unsigned id = 1; id < effect_count(); ++id) {
        choose(0, 0);
        choose(0, id);
        if (core_fx_insert[0] != id) continue;
        for (unsigned i = 0; i < SETUP_VALUES; ++i) {
            const struct dt2_fx_value *v = setup_value(id, i);
            const int steps = v && v->name ? (int)words_in(v) : 0;
            if (steps < 3 || steps > 9 || !strcmp(v->label, "BANK")) continue;
            at = v->label, ++seen;
            const int was = option(core_fx_setup[0][i], steps);
            CHECK(was == option(v->initial & 127u, steps));
            for (int way = -1; way <= 1; way += 2)
                CHECK(option(turned_to(v, core_fx_setup[0][i], way), steps) == was);
        }
    }
    at = "effects just picked";
    CHECK(seen > 3);
}

int main(void)
{
    unsigned lists = 0;
    for (unsigned id = 0; id < DT2_FX_COUNT && core_fx[id]; ++id)
        for (unsigned i = 0; i < 2 * SETUP_VALUES; ++i) {
            const struct dt2_fx_value *v = i < SETUP_VALUES ? &core_fx[id]->main[i] : &core_fx[id]->setup[i - SETUP_VALUES];
            const int steps = v->name ? (int)words_in(v) : 0;
            static char name[40];
            snprintf(name, sizeof name, "%s %s", core_fx[id]->name, v->name ? v->label : "");
            at = name;
            if (!v->name) continue;
            if (!steps) check_amount(v);
            else if (!strcmp(v->label, "BANK")) check_bank(v);
            else if (steps < 3 || steps > 9) check_single(v, steps);
            else ++lists, check_short(v, steps);
        }
    at = "the records";
    if (lists != 11) printf("%u short lists, not 11\n", lists), failed = 1;
    check_lofi2();
    check_picked();
    if (!failed) puts("ok");
    return failed;
}
