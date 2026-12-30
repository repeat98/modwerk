/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Use the stock page and kit fixtures, with a sparse set of ready slots. */
#define main original_page_driver
#define MODWERK_FX_PACKAGES
#include "dt2_insert_fx_setup_host.c"
#undef main
volatile uint32_t dt2_fx_ready;
static unsigned edits, edited_track;
void core_fx_startup_save(int n, unsigned track)
{
    CHECK(n == 0);
    edited_track = track;
    ++edits;
}
const char *core_fx_step_label(unsigned track, unsigned i)
{
    (void)track; (void)i;
    return 0;
}
int main(void)
{
    live_kit = 0;
    available = 7;
    sends = 0;
    CHECK(list_count() == 3 && list_slot(2) == E_BETA);
    sends = 1;
    CHECK(list_count() == 4 && list_slot(3) == E_CHORUS);
    choose(0, E_ALPHA);
    CHECK(edits == 1 && edited_track == 0);
    choose(0, E_ALPHA);
    CHECK(edits == 1);
    core_fx_setup[0][1] = 77;
    CHECK(choose_send(0, E_CHORUS));
    CHECK(edits == 2 && edited_track == TRACKS);
    core_fx_send_values[0][0] = 39;
    save();
    uint8_t saved[KIT_BYTES];
    memcpy(saved, kit_blocks[0], KIT_BYTES);
    unpack(1);
    CHECK(!core_fx_insert[0] && !core_fx_send[0]);
    available = 2;
    unpack(0);
    CHECK(!core_fx_insert[0] && !core_fx_send[0] && list_count() == 2 && list_slot(1) == E_BETA);
    CHECK(core_fx_absent[0] == E_ALPHA);
    param_pages = &pages_stub;
    on_top(main_view);
    on_fx = 1;
    int32_t event[5] = {0, 0, 0, 2, 1};
    CHECK(core_fx_setup_enc(brain, event) == 1);
    event[3] = 1;
    CHECK(core_fx_setup_enc(brain, event) == 0);
    event[3] = 2;
    on_fx = 0;
    CHECK(core_fx_setup_enc(brain, event) == 0);
    choose(2, E_BETA);
    CHECK(core_fx_insert[2] == E_BETA);
    available = 7;
    unpack(0);
    CHECK(!core_fx_absent[0]);
    CHECK(core_fx_insert[0] == E_ALPHA && core_fx_setup[0][1] == 77);
    CHECK(core_fx_send[0] == E_CHORUS && core_fx_send_values[0][0] == 39);
    CHECK(core_fx_insert[2] == E_BETA);
    available = 2;
    unpack(0);
    unsigned before = edits;
    choose(0, 0);
    CHECK(edits == before + 1 && edited_track == 0 && loaded_track == 0 && loaded_number == 0);
    CHECK(choose_send(0, 0));
    available = 7;
    unpack(0);
    CHECK(!core_fx_insert[0] && !core_fx_send[0] && core_fx_insert[2] == E_BETA);
    /* A project bringing the original kit back restores its choices by tag. */
    memcpy(kit_blocks[0], saved, KIT_BYTES);
    unpack(0);
    CHECK(core_fx_setup[0][1] == 77 && core_fx_send_values[0][0] == 39 && !core_fx_insert[2]);
    if (failed) return 1;
    puts("ok");
    return 0;
}
