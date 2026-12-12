/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Real package records and the controller's admission and kit paths. No UI or device. */
#include <assert.h>
#include <stdio.h>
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
    puts("ok");
    return 0;
}
