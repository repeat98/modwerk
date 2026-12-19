/* SPDX-License-Identifier: GPL-3.0-or-later */
/* A tag stays in the kit when its engine goes away. Its six sound words
 * must never reach stock, including while another package transfers. */
#define main original_frame_driver
#define MODWERK_FX_PACKAGES
#include "dt2_insert_fx_host.c"
#undef main
volatile uint32_t dt2_fx_ready;
uint8_t core_fx_absent[19];
static int sending;
int dt2_fx_packet(const volatile uint16_t *echo, uint32_t packet[16])
{
    (void)echo;
    memset(packet, 0, 16 * sizeof(*packet));
    return sending;
}
int main(void)
{
    core_fx_absent[15] = DT2_FX_MVRB;
    for (sending = 0; sending < 2; ++sending) {
        set_main(15, 0x4000);
        set_main(14, 0x1000);
        frame();
        CHECK(main_cleared(15) && !main_cleared(14));
        if (!sending) CHECK(cleared_mask() == 0x8000 && !word(2) && !word(3));
    }
    core_fx_absent[15] = sending = 0;
    set_main(15, 0x2000);
    frame();
    CHECK(!main_cleared(15) && !cleared_mask());
    if (failed) return 1;
    puts("ok");
    return 0;
}
