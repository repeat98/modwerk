/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#define main original_frame_driver
#include "dt2_insert_fx_host.c"
#undef main
volatile uint32_t dt2_fx_ready;
uint8_t core_fx_absent[19];
int dt2_fx_packet(const volatile uint16_t *h, uint32_t p[16]) { (void)h; (void)p; return 0; }

int main(void)
{
    dt2_fx_ready = 0xffffu;
    for (unsigned i = 0; i < TRACKS; ++i) core_fx_insert[i] = 16;
    frame();
    assert(check_ok() && word(2) == 0xccccccccu && word(3) == 0xccccccccu);
    assert(cleared_mask() == 0xffffu);
    echo(word(2), word(3), seq_sent());
    frame();
    assert(!cleared_mask());
    core_fx_insert[0] = 15;
    core_fx_insert[15] = 13;
    frame();
    assert(word(2) == 0xcccccccfu && word(3) == 0xdcccccccu);
    for (unsigned s = 0; s < 3; ++s) {
        core_fx_send[s] = 16;
        assert(send_number(s) == 16);
        core_fx_send[s] = 12;
        assert(send_number(s) == 12);
    }
    dt2_fx_ready &= ~0x8000u;
    frame();
    assert(word(2) == 15u && word(3) == 0xd0000000u);
}
