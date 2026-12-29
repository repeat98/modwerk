/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Exercise the base's real runtime loader with four modules in one session.
 * The shared host fixture supplies the controller bindings and DSP echoes. */
#define main shared_base_single_slot_case
#include "dt2_machine_packages_host.c"
#undef main

static uint32_t submit(const char *path)
{
    FILE *f = fopen(path, "rb");
    assert(f);
    size_t size = fread(bytes, 1, sizeof(bytes), f);
    fclose(f);
    assert(size > 96 && size < sizeof(bytes));
    const uint32_t id = word(bytes + 28);
    assert(loader->enter(0) && loader->prepare(0, bytes, size));
    assert(loader->publish(0) == MU_APPLIED);
    return id;
}

static void transfer(unsigned index)
{
    uint16_t echo[8] = {0};
    uint32_t packet[16];
    const uint32_t bit = 1u << (DT2_FX_SLOTS + index);
    assert(pending == bit && !(dt2_fx_ready & bit));
    assert(dt2_fx_packet(echo, packet) && packet[3] == 0 && packet[2] == dt2_player_start(index));
    ack(echo, packet);
    unsigned packets = 0;
    while (dt2_fx_packet(echo, packet)) {
        assert(!(dt2_fx_ready & bit) && ++packets <= 1152u);
        ack(echo, packet);
    }
    assert(!(pending & bit) && !(failed & bit));
}

int main(int argc, char **argv)
{
    assert(argc == 5);
    const unsigned types[] = {8, 9, 10, 7};
    uint32_t ids[4], other_ready = 0;
    for (unsigned i = 0; i < 4; ++i) {
        ids[i] = submit(argv[i + 1]);
        assert(dt2_player_slot(ids[i]) == i + 1u);
        assert(dt2_player_wire_type(types[i]) == 0);
        assert(dt2_fx_ready == other_ready);
        transfer(i);
        other_ready |= 1u << (DT2_FX_SLOTS + i);
        assert(dt2_fx_ready == other_ready && dt2_player_wire_type(types[i]) == types[i]);
        if (i != 3) assert(loader->retire(0) && loader->leave(0));
    }
    assert(modwerk_runtime_active() == 4);
    assert(!strcmp(dt2_player_record(7)->strings[0], "Granello"));

    /* Undo only the Granello trial. Drive the reset through acknowledgement
     * and check that the other three players keep their original records. */
    const struct dt2_machine *others[3];
    for (unsigned i = 0; i < 3; ++i) others[i] = dt2_player_record(types[i]);
    assert(loader->restore(0) && loader->discard(0) && loader->leave(0));
    assert(modwerk_runtime_active() == 3 && !dt2_player_enabled(ids[3]));
    transfer(3);
    assert(!strcmp(dt2_player_record(7)->strings[0], "USB 7 EMPTY"));
    for (unsigned i = 0; i < 3; ++i) {
        assert(dt2_player_record(types[i]) == others[i]);
        assert(dt2_player_wire_type(types[i]) == types[i] && dt2_player_enabled(ids[i]));
    }
    puts("Four real USB packages coexisted. Undo removed Granello and kept the other three ready.");
}
