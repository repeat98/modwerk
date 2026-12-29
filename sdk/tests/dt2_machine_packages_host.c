/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define MODWERK_FX_PACKAGES
#define MODWERK_MACHINE_PACKAGES
#include "../machines/digitakt-ii/elekloader/base/fx-packages.c"
#include "../machines/digitakt-ii/elekloader/base/machine-packages.c"
#include "../machines/digitakt-ii/elekloader/modwerk/machine-frame.c"
const struct dt2_fx *const core_fx[DT2_FX_COUNT] = {0};
const uint32_t dt2_fx_ids[DT2_FX_SLOTS] = {0};
const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT] = {0};
uint8_t core_fx_insert[16], core_fx_send[3];
unsigned int core_voice_lead(unsigned int track) { return track; }
void core_machine_forget_knobs(uint32_t type) { assert(type >= 7 && type <= 10); }
uint32_t modwerk_machine_mask(void) { return 0; }
void modwerk_machine_unmask(uint32_t s) { (void)s; }

void *modwerk_machine_uncached(void *p) { return p; }
int modwerk_machine_patchable(uint32_t a, uint32_t n) { (void)a; (void)n; return 0; }
uint8_t *modwerk_machine_code(uint32_t a) { (void)a; assert(0); return 0; }
int modwerk_machine_stopped(void) { return 1; }
void modwerk_machine_invalidate_code(void) {}
void modwerk_machine_flush_data(uint32_t a, uint32_t n) { (void)a; (void)n; }
uint32_t modwerk_machine_lock(void) { return 0; }
void modwerk_machine_unlock(uint32_t s) { (void)s; }
unsigned modwerk_machine_paused(struct runtime_span *p, unsigned n, const struct runtime_context *c)
{ (void)p; (void)n; (void)c; return 0; }

static void ack(uint16_t *h, uint32_t *p)
{
    uint32_t a[] = {0x46584131u, p[1], p[2], p[12]};
    for (unsigned j = 0; j < 4; ++j) h[2*j] = (uint16_t)a[j], h[2*j+1] = (uint16_t)(a[j] >> 16);
}

static uint8_t bytes[150000];
static const struct mu_backend *loader = &modwerk_runtime_backend;

int main(int argc, char **argv)
{
    assert(argc == 6);
    FILE *f = fopen(argv[1], "rb");
    assert(f);
    size_t size = fread(bytes, 1, sizeof(bytes), f);
    fclose(f);
    assert(size > 96 && size < sizeof(bytes));
    uint32_t length = word(bytes + 8);
    assert(length > 4008 && length < size - 96u);
    const uint8_t *image = bytes + 96;
    const unsigned type = word(image + length - 20);
    const unsigned slot = (unsigned)strtoul(argv[2], 0, 0), index = DT2_FX_SLOTS + slot;
    const unsigned n = (unsigned)strtoul(argv[3], 0, 0);
    const unsigned start = (unsigned)strtoul(argv[4], 0, 0) - 0x20025000u;
    if (argv[5][0] == '0') {
        assert(type == 7 || type == 10);
        assert(!dt2_player_slot(word(bytes + 28)) && !dt2_player_record(type));
        assert(loader->enter(0) && !loader->prepare(0, bytes, size));
        assert(loader->discard(0) && loader->leave(0) && !modwerk_runtime_active());
        puts("refused");
        return 0;
    }
    assert(dt2_player_slot(word(bytes + 28)) == slot + 1u);
    const uint8_t *engine = image + length - n - 24;
    uint16_t h[8] = {0};
    uint32_t p[16], retry[16];
    /* Release bases have no linked test machine. Only an assigned effect
     * or a player acknowledged by the sound chip should start the wire. */
    assert(!machine_wire_needed());
    dt2_fx_ready = 1u << (DT2_FX_SLOTS - 1);
    assert(!machine_wire_needed());
    core_fx_insert[15] = 1;
    assert(machine_wire_needed());
    core_fx_insert[15] = 0;
    core_fx_send[2] = 1;
    assert(machine_wire_needed());
    core_fx_send[2] = 0;
    dt2_fx_ready = 0;
    /* Older loaders check the feature before installing a controller. */
    assert(bytes[76] == 0x40 && !bytes[77]);
    assert(loader->enter(0));
    for (unsigned i = 0; i < 9; ++i) {
        const unsigned off[] = {28, 76, 80, 96+length-24, 96+length-17, 96+length-12,
                                96+length-5, 96+length-1, 96+length-n-25};
        bytes[off[i]] ^= 0x41;
        assert(!loader->prepare(0, bytes, size));
        bytes[off[i]] ^= 0x41;
        assert(loader->discard(0));
        assert(!modwerk_runtime_active() && !pending);
    }
    assert(loader->prepare(0, bytes, size));
    assert(loader->publish(0) == MU_APPLIED && loader->retire(0) && loader->leave(0));
    assert(modwerk_runtime_active() == 1 && images[index] && images[index] != engine);
    assert(!dt2_player_enabled(word(bytes + 28)));
    assert(!machine_wire_needed());
    assert(dt2_player_wire_type(type) == 0);
#ifndef MODWERK_DT2_SHARED_MACHINE_SLOTS
    assert(dt2_player_wire_type(7) == 7);
#endif
    assert(dt2_fx_status() == (0xd0000000u | (1u << slot)));
    assert(dt2_fx_packet(h, p) && !p[3] && p[2] == start);
    ack(h, p);
    for (unsigned at = 0; at < n; at += 32) {
        assert(dt2_fx_packet(h, p) && p[2] == start + at && p[3] == n);
        assert(!(dt2_fx_ready & (1u << index)));
        assert(dt2_fx_packet(h, retry) && !memcmp(retry, p, sizeof p));
        for (unsigned j = 0; j < 32; ++j)
            assert(((p[4+j/4] >> (8*(j%4))) & 255) == engine[at+j]);
        ack(h, p);
        h[6] ^= 1;
        assert(dt2_fx_packet(h, retry) && !memcmp(retry, p, sizeof p));
        ack(h, p);
    }
    assert(!dt2_fx_packet(h, p) && dt2_player_enabled(word(bytes + 28)));
    assert(machine_wire_needed());
    assert(dt2_player_wire_type(type) == type);
    assert(dt2_player_wire_type(type == 8 ? 9 : 8) == 0);
    const struct dt2_machine *record = dt2_player_record(type);
    const char *name = record->strings[0];
    assert(record->type == type && !strcmp(name, (const char *)engine - sizeof(struct labels)));
    const dt2_player_value *values = dt2_player_values(record, 0);
    assert(values && !strcmp(values[0], "ONE") && !strcmp(values[1], "TWO") && !values[2][0]);
    assert(!dt2_player_values(record, 1));
    assert(!images[index] && !pending && !failed);
    /* Undo during transfer invalidates the token, player and engine pointer. */
    assert(loader->enter(0) && loader->prepare(0, bytes, size));
    assert(loader->publish(0) == MU_APPLIED && dt2_fx_packet(h, p));
    assert(!machine_wire_needed());
    ack(h, p);
    uint32_t old = p[1];
    assert(loader->restore(0) && loader->discard(0) && loader->leave(0));
    assert(dt2_fx_packet(h, p) && p[1] != old && !p[3]);
    for (unsigned i = 1; i < RETRIES; ++i) assert(dt2_fx_packet(h, p));
    assert(!dt2_fx_packet(h, p) && failed && !images[index] && !dt2_fx_ready);
    assert(!machine_wire_needed());
    assert(dt2_fx_status() == (0xd0000000u | (1u << (16u + slot))));
    struct runtime_dsp none = {0};
    const struct runtime_module *m = modwerk_runtime_module(0);
    assert(m);
    modwerk_machine_dsp_switch(&m->dsp, &none);
    assert(dt2_fx_packet(h, p) && !p[3]);
    ack(h, p);
    assert(!dt2_fx_packet(h, p) && !pending && !failed && !dt2_fx_ready);
    assert(!strcmp(name, (const char *)engine - sizeof(struct labels)));
    assert(!resident[slot].frame && !resident[slot].views);
    assert(dt2_player_wire_type(type) == 0 && dt2_player_record(type) != record);
    assert(!dt2_player_values(dt2_player_record(type), 0));
    assert(!machine_wire_needed());
    puts("ok");
}
