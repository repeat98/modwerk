/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Real package records and the controller's admission and kit paths. No UI or device. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define MODWERK_FX_PACKAGES
#define PARAM_PAGES_AT 0u
#define TRACK_VIEW_VT 0u
#include "../machines/digitakt-ii/elekloader/base/insert-fx-setup.c"
#include "dt2-usb-records.c"

const struct dt2_fx *const core_fx[DT2_FX_COUNT] = {
    &dt2_fx_fuzzbox, &dt2_fx_mackity, &dt2_fx_phaser, &dt2_fx_flanger, &dt2_fx_transient,
    &dt2_fx_vca160, &dt2_fx_fet76, &dt2_fx_resonator, &dt2_fx_tuned_comb, &dt2_fx_vibrato,
    &dt2_fx_lofi2, &dt2_fx_airwindows_chorus, &dt2_fx_midiverb, &dt2_fx_scat_johnson
};
uint8_t core_fx_insert[16];
uint32_t mw_dsp_wmax, mw_load_windows;
static int stopped, kit;
int core_kit_on(void) { return kit; }
int core_kit_performing(void) { return 0; }
volatile uint32_t core_perform_changes;
int core_perform_load(const core_kitdata_t *data, uint8_t *block) { (void)data; (void)block; return 0; }
void core_perform_save(const core_kitdata_t *data, const uint8_t *block) { (void)data; (void)block; }
void core_fx_startup_save(int n, unsigned track) { (void)n; (void)track; }
int modwerk_machine_stopped(void) { return stopped; }
void fw_enc_init(void *block) { (void)block; }
void core_fx_load_main(unsigned track, unsigned number) { (void)track; (void)number; }
const char fw_enc_param[] = "";
int fw_enc_list(void *block, void *event, const void *cfg)
{
    (void)block; (void)cfg;
    return ((int32_t *)event)[4] * 256;
}
static void check_controls(void)
{
    for (unsigned count = 1; count <= 128; ++count)
        for (unsigned k = 0; k < count; ++k)
            assert(fx_step_word(k, count) * count / 128u == k);
    const struct dt2_fx_value *program = &dt2_fx_midiverb.main[0], *bank = &dt2_fx_midiverb.main[3];
    assert(words_in(program) == 102 && words_in(bank) == 3);
    int32_t event[5] = {0, 0, 0, 1, 1};
    uint8_t values[6] = { initial_of(program), 0, 0, initial_of(bank) };
    for (unsigned step = 1; step < 102; ++step) {
        turn_value(values, 0, program, event);
        assert(values[0] * 102 / 128u == step);
    }
    event[4] = -1;
    for (int step = 100; step >= 0; --step) {
        turn_value(values, 0, program, event);
        assert(values[0] * 102 / 128 == step);
    }
    event[4] = 8;
    turn_value(values, 0, program, event);
    assert(values[0] * 102 / 128 == 8);
    for (int direction = 1; direction >= -1; direction -= 2) {
        event[4] = direction;
        int middle = 0;
        for (unsigned n = 0; n < 24; ++n) {
            turn_value(values, 3, bank, event);
            middle += values[3] * 3 / 128 == 1;
        }
        assert(middle >= 10 && values[3] * 3 / 128 == direction + 1);
    }
    core_fx_send[0] = core_fx_send[1] = DT2_FX_MVRB;
    assert(repeated_send(0) && repeated_send(1));
    make_names(0, &dt2_fx_midiverb);
    make_names(1, &dt2_fx_midiverb);
    assert(same_tag(send_label(0), "MVR1") && same_tag(send_label(1), "MVR2"));
    assert(send_names[1][NAME_SEND][9] == '2');
    core_fx_send[1] = 0;
    make_names(0, &dt2_fx_midiverb);
    assert(same_tag(send_label(0), "MVRB"));
    core_fx_send[0] = 0;
}
static void windows(unsigned n, unsigned peak)
{
    while (n--) { ++mw_load_windows; mw_dsp_wmax = peak; watch(); }
}
/* The same kit while the package is being replaced, another kit while it
 * is missing, and an older project with a different copy of the first kit. */
static void read_kit(int n, uint32_t mask)
{
    kit = n;
    available = mask;
    reload = 1;
    follow_kit();
}
static unsigned assignment(unsigned slot)
{
    return slot < TRACKS ? core_fx_insert[slot] : core_fx_send[slot - TRACKS];
}
static void check_update(unsigned slot, unsigned id, unsigned seed)
{
    const uint32_t all = (1u << (effect_count() - 1u)) - 1u, missing = all & ~(1u << (id - 1u));
    const unsigned other = slot == 0 ? 15 : 0, companion = id == 1 ? 2 : 1;
    const unsigned n = records_of(slot) * SETUP_VALUES;
    uint8_t want[2 * SETUP_VALUES], original[KIT_BYTES];
    memset(kit_blocks[0], 0, KIT_BYTES);
    memset(kit_blocks[1], 0, KIT_BYTES);
    read_kit(0, all);
    windows(10, 300000);
    if (slot < TRACKS) choose(slot, id);
    else assert(choose_send(slot - TRACKS, id));
    assert(assignment(slot) == id);
    for (unsigned j = 0; j < n; ++j) {
        const int wet = slot >= TRACKS && j < SETUP_VALUES && is_mix(main_value(id, j));
        want[j] = values_of(slot)[j] = wet ? 127u : (seed + j * 29u) & 127u;
    }
    save();
    memcpy(original, kit_blocks[0], KIT_BYTES);
    read_kit(1, all);
    assert(!assignment(slot) && !assignment(other));
    read_kit(0, missing);
    assert(!assignment(slot) && core_fx_absent[slot] == id);
    choose(other, companion);
    core_fx_setup[other][4] = seed;
    save();
    read_kit(1, 0);
    assert(!assignment(slot) && !assignment(other));
    read_kit(0, 0);
    assert(core_fx_absent[slot] == id && core_fx_absent[other] == companion);
    save();
    read_kit(0, all);
    assert(assignment(slot) == id && !memcmp(want, values_of(slot), n));
    assert(assignment(other) == companion && core_fx_setup[other][4] == seed);
    read_kit(0, missing);
    if (slot < TRACKS) choose(slot, 0);
    else assert(choose_send(slot - TRACKS, 0));
    read_kit(0, all);
    assert(!assignment(slot) && !core_fx_absent[slot] && assignment(other) == companion);
    memcpy(kit_blocks[0], original, KIT_BYTES);
    read_kit(0, all);
    assert(assignment(slot) == id && !assignment(other) && !memcmp(want, values_of(slot), n));
}
static void pick_slot(unsigned slot, unsigned id)
{
    if (slot < TRACKS) choose(slot, id);
    else (void)choose_send(slot - TRACKS, id);
}

/* Both selection orders, including two sends. The lower slot plays first on
 * recall. The other waits for a new measurement, even after a live update. */
static void check_reverb_pair(unsigned a, unsigned b, unsigned seed)
{
    const unsigned id = DT2_FX_MVRB;
    const uint32_t all = (1u << (effect_count() - 1u)) - 1u, missing = all & ~(1u << (id - 1u));
    const uint32_t held = 1u << (a > b ? a : b), limit = LINE - dt2_fx_midiverb.first;
    uint8_t want[TRACKS + SENDS][2 * SETUP_VALUES];
    unsigned other = 0;
    while (other == a || other == b) ++other;
    memset(kit_blocks[0], 0, KIT_BYTES);
    memset(kit_blocks[1], 0, KIT_BYTES);
    stopped = 0;
    read_kit(0, all);
    windows(10, 300000);
    pick_slot(a, id);
    assert(assignment(a) == id);
    stopped = 1;
    windows(10, 300000);
    pick_slot(b, id);
    assert(!assignment(b));
    stopped = 0;
    windows(8, 300000);
    pick_slot(b, id);
    assert(!assignment(b));
    ++mw_load_windows; /* One lost reading breaks the sequence. */
    windows(1, 300000);
    assert(!played_windows);
    windows(8, 300000);
    pick_slot(b, id);
    assert(!assignment(b));
    windows(1, limit + 1u);
    pick_slot(b, id);
    assert(!assignment(b));
    windows(8, limit);
    pick_slot(b, id);
    assert(assignment(b) == id && assignment(a) == id);
    windows(10, 300000);
    assert(!braked_now());
    for (unsigned s = 0; s < TRACKS + SENDS; ++s) {
        if (s == a || s == b) {
            for (unsigned j = 0; j < records_of(s) * SETUP_VALUES; ++j) {
                const int wet = s >= TRACKS && j < SETUP_VALUES && is_mix(main_value(id, j));
                want[s][j] = values_of(s)[j] = wet ? 127u : (seed + s * 37u + j * 9u) & 127u;
            }
        } else if (!seed) {
            pick_slot(s, id);
            assert(!assignment(s) && refusal == 4);
        }
    }
    save();
    read_kit(1, all);
    assert(!assignment(a) && !assignment(b));
    read_kit(0, missing);
    assert(!assignment(a) && !assignment(b) && core_fx_absent[a] == id && core_fx_absent[b] == id);
    windows(10, 300000);
    choose(other, 2);
    assert(assignment(other) == 2);
    core_fx_setup[other][0] = seed;
    save();
    read_kit(1, 0);
    read_kit(0, 0);
    assert(core_fx_absent[a] == id && core_fx_absent[b] == id && core_fx_absent[other] == 2);
    save();
    read_kit(0, all);
    assert(assignment(a) == id && assignment(b) == id && assignment(other) == 2);
    assert(core_fx_setup[other][0] == seed && held_voice == held && braked_now() == held);
    assert(!memcmp(want[a], values_of(a), records_of(a) * SETUP_VALUES));
    assert(!memcmp(want[b], values_of(b), records_of(b) * SETUP_VALUES));
    choose(other, 0);
    assert(!assignment(other) && held_voice == held);
    windows(8, 300000);
    assert(braked_now() == held);
    windows(1, limit + 1u);
    assert(braked_now() == held);
    windows(8, limit);
    assert(!held_voice && !braked_now());
    windows(1, BLOCK);
    assert(!braked_now());
    windows(1, BLOCK);
    assert(braked_now() == held);
    stopped = 1;
    windows(1, 300000);
    assert(held_voice == held && braked_now() == held);
    stopped = 0;
    windows(9, 300000);
    assert(!braked_now());
    read_kit(0, missing);
    pick_slot(a, 0);
    read_kit(0, all);
    assert(!assignment(a) && !core_fx_absent[a] && assignment(b) == id && !braked_now());
    assert(!memcmp(want[b], values_of(b), records_of(b) * SETUP_VALUES));
}

int main(void)
{
    available = 1u << (DT2_FX_MVRB - 1u);
    follow_kit();
    check_controls();
    available |= 1u << 13;
    sends = 1;
    assert(list_count() == 2 && !choose_send(0, 14));
    sends = 0;
    assert(list_count() == 3 && list_slot(2) == 14);
    choose(0, 14);
    assert(core_fx_insert[0] == 14);
    choose(0, 0);
    available &= ~(1u << 13);
    choose(15, DT2_FX_MVRB);
    assert(core_fx_insert[15] == DT2_FX_MVRB);
    stopped = 1;
    windows(10, 300000);
    assert(!choose_send(2, DT2_FX_MVRB));
    stopped = 0;
    windows(10, 520000);
    assert(!choose_send(2, DT2_FX_MVRB));
    windows(9, 370000);
    assert(choose_send(2, DT2_FX_MVRB));
    assert(core_fx_send_values[2][5] == 127);
    core_fx_send_values[2][0] = 81;
    save();
    windows(10, 310000);
    choose(2, DT2_FX_MVRB);
    assert(!core_fx_insert[2] && refusal == 4 && !choose_send(1, DT2_FX_MVRB));
    kit = 1;
    follow_kit();
    assert(!core_fx_insert[15] && !core_fx_send[2]);
    kit = 0;
    follow_kit();
    assert(core_fx_insert[15] && core_fx_send[2] && core_fx_send_values[2][0] == 81);
    /* Updating a live engine withdraws its ready bit until the replacement
     * has landed. Both assignments and their independent controls must survive. */
    available = 0;
    reload = 1;
    follow_kit();
    assert(!core_fx_insert[15] && !core_fx_send[2]);
    assert(core_fx_absent[15] == DT2_FX_MVRB && core_fx_absent[TRACKS + 2] == DT2_FX_MVRB);
    available = 1u << (DT2_FX_MVRB - 1u);
    reload = 1;
    follow_kit();
    assert(core_fx_insert[15] == DT2_FX_MVRB && core_fx_send[2] == DT2_FX_MVRB);
    assert(core_fx_send_values[2][0] == 81 && core_fx_send_values[2][5] == 127);
    assert(core_fx_send_braked == 4);
    windows(8, 320000);
    assert(core_fx_send_braked == 4);
    windows(1, 330000);
    assert(!braked_now());
    windows(2, 666667);
    assert(braked_now());
    /* Every allowed placement and every 7-bit value, including bit fields
     * that cross bytes. Send MIX stays fully wet. */
    for (unsigned id = 1; id < effect_count(); ++id)
        for (unsigned s = 0; s < TRACKS + SENDS; ++s) {
            if (core_fx[id - 1u]->flags & (s < TRACKS ? DT2_FX_SEND_ONLY : DT2_FX_TRACK_ONLY)) continue;
            for (unsigned seed = 0; seed < 128; ++seed) check_update(s, id, seed);
        }
    for (unsigned a = 0; a < TRACKS + SENDS; ++a)
        for (unsigned b = 0; b < TRACKS + SENDS; ++b)
            if (a != b)
                for (unsigned seed = 0; seed < 128; ++seed) check_reverb_pair(a, b, seed);
    puts("ok");
    return 0;
}
