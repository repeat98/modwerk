/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Exercise the staged ColdFire code without a unit. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "records.c"
const struct dt2_fx *const core_fx[DT2_FX_COUNT] = {
#include "rows.h"
};

#ifdef TEST_TRANSFER
#include "base/fx-packages.c"
uint32_t modwerk_machine_mask(void) { return 0; }
void modwerk_machine_unmask(uint32_t s) { (void)s; }

int main(int argc, char **argv)
{
    assert(argc == 2);
    FILE *f = fopen(argv[1], "rb");
    static uint8_t bytes[96 + 6 * SLOT_BYTES];
    assert(f);
    unsigned length = fread(bytes, 1, sizeof bytes, f);
    assert(length > 96 && fgetc(f) == EOF && word(bytes + 8) == length - 80);
    fclose(f);
    struct runtime_dsp none = {0}, d = {
        .present = 1, .image = bytes + 80, .image_bytes = length - 80,
        .module = word(bytes + 28), .requires = word(bytes + 76) >> 16
    };
    memset(d.hook_offset, 0xff, sizeof d.hook_offset);
    assert(!modwerk_machine_dsp_admit(&none, &d));
    d.image_bytes = 16 + 6 * SLOT_BYTES + BLOCK;
    assert(modwerk_machine_dsp_admit(&none, &d));
    d.image_bytes = length - 80;
    modwerk_machine_dsp_switch(&none, &d);
    assert(dt2_fx_status() == 0xc0008000u);
    uint16_t echo[8] = {0};
    uint32_t packet[16];
    for (unsigned pos = 0; pos <= length - 96; pos += BLOCK) {
        assert(dt2_fx_packet(echo, packet) && !dt2_fx_ready);
        assert(packet[2] == 0xa3000u + (pos ? pos - BLOCK : 0));
        assert(packet[3] == (pos ? length - 96 : 0));
        const uint32_t ack[] = {0x46584131u, packet[1], packet[2], packet[12]};
        for (unsigned j = 0; j < 4; ++j) {
            echo[2*j] = (uint16_t)ack[j];
            echo[2*j+1] = (uint16_t)(ack[j] >> 16);
        }
    }
    assert(!dt2_fx_packet(echo, packet) && dt2_fx_ready == 0x8000u);
    assert(!(dt2_fx_status() & DT2_FX_STATE_MASK));
    modwerk_machine_dsp_switch(&d, &none);
    for (unsigned i = 0; i <= RETRIES; ++i) dt2_fx_packet(NULL, packet);
    assert(!dt2_fx_ready && dt2_fx_status() == 0xc0100000u);
}
#else
#define PARAM_PAGES_AT 0u
#define TRACK_VIEW_VT 0u
#include "base/insert-fx-setup.c"
uint32_t mw_dsp_wmax, mw_load_windows;
uint8_t core_fx_insert[16];
void fw_enc_init(void *block) { (void)block; }
void core_fx_startup_save(int kit, unsigned t) { (void)kit; (void)t; }
void core_fx_load_main(unsigned track, unsigned id) { (void)track; (void)id; }
int modwerk_machine_stopped(void) { return 0; }
int main(void)
{
    available = 0x8000u;
    live_kit = 0;
    assert(effect_count() == 17 && !effect(15));
    assert(list_count() == 2 && list_slot(1) == 16);
    choose(15, 16);
    assert(core_fx_insert[15] == 16 && core_fx_choice[15] == 16);
    assert(price(core_fx_choice, core_fx_send, 0) == dt2_fx_qverb.first);
    choose(0, 16);
    assert(!core_fx_choice[0] && refusal == 1 && refused_need);
    sends = 1;
    assert(list_count() == 2 && list_slot(1) == 16);
    assert(!choose_send(2, 16) && refusal == 1 && !core_fx_send[2]);
    available = 0;
    unpack(0);
    assert(core_fx_absent[15] == 16 && !core_fx_insert[15]);
    available = 0x8000u;
    unpack(0);
    assert(core_fx_insert[15] == 16);
    choose(15, 0);
    mw_dsp_wmax = 300000;
    while (mw_load_windows < 10) { ++mw_load_windows; watch(); }
    assert(choose_send(2, 16) && core_fx_send[2] == 16);
    assert(core_fx_send_values[2][5] == 127 && !send_value(16, 5));
    unpack(0);
    assert(core_fx_send[2] == 16 && core_fx_send_values[2][5] == 127);
    mw_dsp_wmax = CEILING + 1;
    ++mw_load_windows; watch();
    assert(!core_fx_send_braked);
    ++mw_load_windows; watch();
    assert(core_fx_send_braked == 4 && !core_fx_braked);
}
#endif
