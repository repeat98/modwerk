/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define MODWERK_FX_PACKAGES
#include "../machines/digitakt-ii/elekloader/base/fx-packages.c"
#include "dt2-usb-records.c"
const struct dt2_fx *const core_fx[DT2_FX_COUNT] = {
    &dt2_fx_fuzzbox, &dt2_fx_mackity, &dt2_fx_phaser, &dt2_fx_flanger, &dt2_fx_transient,
    &dt2_fx_vca160, &dt2_fx_fet76, &dt2_fx_resonator, &dt2_fx_tuned_comb, &dt2_fx_vibrato,
    &dt2_fx_lofi2, &dt2_fx_airwindows_chorus, &dt2_fx_midiverb, &dt2_fx_scat_johnson
};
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

int main(int argc, char **argv)
{
    uint8_t buffers[DT2_FX_SLOTS][4 * SLOT_BYTES + 96];
    struct runtime_dsp none = {0}, d[DT2_FX_SLOTS] = {0};
    uint16_t h[8] = {0};
    uint32_t p[16], retry[16];
    assert(argc == DT2_FX_SLOTS + 1);
    for (unsigned i = 0; i < DT2_FX_SLOTS; ++i) {
        uint8_t *b = buffers[i];
        FILE *f = fopen(argv[i + 1], "rb");
        assert(f);
        unsigned size = (unsigned)fread(b, 1, sizeof buffers[i], f);
        assert(fgetc(f) == EOF && size == 80 + word(b + 8));
        fclose(f);
        d[i].image = b + 80; d[i].image_bytes = size - 80; d[i].module = word(b + 28);
        d[i].present = 1; d[i].requires = (uint16_t)(word(b + 76) >> 16);
        memset(d[i].hook_offset, 0xff, sizeof d[i].hook_offset);
        assert(!modwerk_machine_dsp_admit(&none, d+i));
        struct runtime_dsp bad = d[i];
        bad.image_bytes--; assert(modwerk_machine_dsp_admit(&none, &bad));
        bad = d[i]; bad.hook_offset[0] = 0; assert(modwerk_machine_dsp_admit(&none, &bad));
        bad = d[i]; bad.module++; assert(modwerk_machine_dsp_admit(&none, &bad));
        b[91] ^= 1; assert(modwerk_machine_dsp_admit(&none, d+i)); b[91] ^= 1;
        /* Parse the real MWRM header and deliver from a relocated live module. */
        const struct mu_backend *loader = &modwerk_runtime_backend;
        assert(loader->enter(0) && loader->prepare(0, b, size));
        assert(loader->publish(0) == MU_APPLIED && loader->retire(0) && loader->leave(0));
        assert(modwerk_runtime_active() == i + 1);
        assert(images[i] != b + 96);
    }
    for (unsigned i = 0; i < DT2_FX_SLOTS; ++i) {
        unsigned start = i == 13 ? 65536u + 12u * SLOT_BYTES : SLOT_BYTES*i;
        assert(dt2_fx_packet(h, p) && !p[3] && p[2] == start);
        ack(h, p);
        for (unsigned at = 0; at < d[i].image_bytes - 16; at += BLOCK) {
            assert(dt2_fx_packet(h, p) && p[3] == d[i].image_bytes - 16 && p[2] == start + at);
            assert(!(dt2_fx_ready & (1u << i)));
            assert(dt2_fx_packet(h, retry) && !memcmp(retry, p, sizeof p));
            for (unsigned j = 0; j < BLOCK; ++j)
                assert(((p[4+j/4] >> (8*(j%4))) & 255) == d[i].image[16 + at + j]);
            assert(fwrite(p, sizeof p, 1, stdout) == 1);
            ack(h, p);
        }
        assert(!dt2_fx_packet(h, p) && dt2_fx_ready == (2u << i) - 1u);
    }
    assert(dt2_fx_status() == 0xe0000000u);
    /* Undo a changed engine while the frame interrupt is reading it. The next
     * request must start the old image afresh, ignoring the abandoned reply. */
    const struct mu_backend *loader = &modwerk_runtime_backend;
    unsigned mv = DT2_FX_MVRB - 1;
    uint8_t *update = buffers[mv];
    update[96 + 16] ^= 0x40;
    assert(loader->enter(0) && loader->prepare(0, update, d[mv].image_bytes + 80));
    assert(loader->publish(0) == MU_APPLIED && dt2_fx_ready == (0xfff | 0x2000)); /* Scat keeps running while Midiverb changes */
    assert(dt2_fx_packet(h, p) && !p[3]); ack(h, p);
    assert(dt2_fx_packet(h, p) && (p[8] & 255) == update[112]); ack(h, p);
    uint32_t abandoned = p[1];
    assert(loader->restore(0) && loader->leave(0));
    assert(dt2_fx_packet(h, p) && !p[3] && p[1] != abandoned);
    ack(h, p);
    for (unsigned at = 0; at < d[mv].image_bytes - 16; at += BLOCK) {
        assert(dt2_fx_packet(h, p) && p[2] == SLOT_BYTES * mv + at);
        if (!at) assert((p[8] & 255) == (update[112] ^ 0x40));
        ack(h, p);
    }
    assert(!dt2_fx_packet(h, p) && dt2_fx_ready == 0x3fff && modwerk_runtime_active() == 14);
    modwerk_machine_dsp_switch(d, d);
    assert(dt2_fx_ready == 0x3ffe && dt2_fx_packet(h, p)); ack(h, p);
    assert(dt2_fx_packet(h, p)); ack(h, p);
    modwerk_machine_dsp_switch(d, &none);
    assert(dt2_fx_packet(h, p) && !p[3]); ack(h, p);
    assert(!dt2_fx_packet(h, p) && dt2_fx_ready == 0x3ffe);
    modwerk_machine_dsp_switch(&none, d);
    for (unsigned i = 0; i < RETRIES; ++i) assert(dt2_fx_packet(h, p));
    assert(!dt2_fx_packet(h, p) && dt2_fx_status() == 0xe0004000u && dt2_fx_ready == 0x3ffe);
    return 0;
}
