/* SPDX-License-Identifier: MIT
 * Exercise the actual board entry, before its MMIO/Part reads. Malformed START-only/truncated packages used to
 * disappear into the ordinary-module fast path. All other admission helpers below are the actual host sources. */
#define MODWERK_HOST
#include "machine_contributors.h"
#include "modwerk_events.h"
#include <stdio.h>
#include <string.h>

unsigned modwerk_machine_paused(struct runtime_span *s, unsigned n, const struct runtime_context *c)
{ (void)s; (void)n; (void)c; return RUNTIME_PAUSED + 1u; }
#include "machine_admission_runtime.c"
static void word(uint8_t *p, uint32_t v)
{ for (unsigned i = 0; i < 4; ++i) p[i] = (uint8_t)(v >> (24u - 8u * i)); }
#define CHECK_NATIVE(x) do { if (!(x)) { fprintf(stderr, "native FLEX admission line %d: %s\n", __LINE__, #x); return 1; } } while (0)
static int check_native_flex(void)
{
    uint8_t image[256] = {0};
    struct runtime_dsp d = {0};
    d.present = 1; d.image = image; d.image_bytes = sizeof image;
    for (unsigned i = 0; i < RUNTIME_HOOKS; ++i) d.hook_offset[i] = RUNTIME_NONE;
    d.hook_offset[MODWERK_OT_MACHINES] = 64;
    word(image + 64, MODWERK_MACHINE_ABI); image[70] = image[71] = 1;
    word(image + 76, MODWERK_MACHINE_NATIVE_FLEX);
    CHECK_NATIVE(machine_contributor_validate(&d, RUNTIME_METADATA_PREPARE) == RUNTIME_MALFORMED);
    word(image + 76, MODWERK_MACHINE_NATIVE_FLEX | MODWERK_MACHINE_START);
    CHECK_NATIVE(machine_contributor_validate(&d, RUNTIME_METADATA_PREPARE) == RUNTIME_MALFORMED);
    d.hook_offset[MODWERK_OT_MACHINE_STARTS] = 160;
    word(image + 160, MODWERK_MACHINE_START_ABI); word(image + 164, 16);
    word(image + 168, 64); word(image + 172, 16);
    word(image + 128, 192); /* machine.render at descriptor +64 */
    CHECK_NATIVE(machine_contributor_validate(&d, RUNTIME_METADATA_PREPARE) == RUNTIME_OK);
    const uint32_t bad[] = {1, 255, 256, 300, 0x40004008u}; /* odd, image end, BSS and foreign stock */
    for (unsigned i = 0; i < sizeof bad / sizeof *bad; ++i) {
        word(image + 128, bad[i]);
        CHECK_NATIVE(machine_contributor_validate(&d, RUNTIME_METADATA_PREPARE) == RUNTIME_MALFORMED);
    }
    word(image + 128, 0); /* a legal encoded code entry at offset zero */
    CHECK_NATIVE(machine_contributor_validate(&d, RUNTIME_METADATA_PREPARE) == RUNTIME_OK);
    uint32_t base = (uint32_t)(uintptr_t)image;
    word(image + 168, base + 64u); word(image + 172, base + 16u);
    CHECK_NATIVE(modwerk_machine_image_validate(&d) == RUNTIME_MALFORMED); /* null, not relocated */
    word(image + 128, base);
    CHECK_NATIVE(modwerk_machine_image_validate(&d) == RUNTIME_OK);
    word(image + 128, base + 192u);
    CHECK_NATIVE(modwerk_machine_image_validate(&d) == RUNTIME_OK);
    const uint32_t relocated_bad[] = {base - 2u, base + 1u, base + 256u, base + 300u, 0x40004008u};
    for (unsigned i = 0; i < sizeof relocated_bad / sizeof *relocated_bad; ++i) {
        word(image + 128, relocated_bad[i]);
        CHECK_NATIVE(modwerk_machine_image_validate(&d) == RUNTIME_MALFORMED);
    }
    return 0;
}
/* The base owns the project's scale (elekloader/scale.c): published Scale Quantizer and FM Synth, which keep their own,
 * are refused at PREPARE and SWITCH until they read the base's; removing one, and every other module, stays as it was. */
#define CHECK_SCALE(x) do { if (!(x)) { fprintf(stderr, "shared-scale admission line %d: %s\n", __LINE__, #x); return 1; } } while (0)
static int check_scale_clients(void)
{
#ifdef MODWERK_EV_SCALE_SNAP
    uint8_t image[64] = {0};
    struct runtime_dsp none = {0}, d = {0}, gone = {0};
    d.present = 1; d.image = image; d.image_bytes = sizeof image;
    d.contributes = 1; /* as the published runtime packages: their rows go to ot_sequencer_rows, no table family */
    for (unsigned i = 0; i < RUNTIME_HOOKS; ++i) d.hook_offset[i] = none.hook_offset[i] = gone.hook_offset[i] = RUNTIME_NONE;
    const uint32_t legacy[] = {0x7e9d5687u, 0xe8c3e4fau}; /* SHA256("quantizer")[:4], SHA256("synth")[:4] */
    for (unsigned i = 0; i < 2; ++i) {
        d.module = gone.module = legacy[i];
        CHECK_SCALE(modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_PREPARE) == RUNTIME_CONFLICT);
        CHECK_SCALE(modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_SWITCH) == RUNTIME_CONFLICT);
        CHECK_SCALE(modwerk_machine_metadata_admit(&d, &d, 0, RUNTIME_METADATA_SWITCH) == RUNTIME_CONFLICT); /* a replace */
        CHECK_SCALE(modwerk_machine_metadata_admit(&d, &gone, 0, RUNTIME_METADATA_PREPARE) == RUNTIME_OK); /* a removal */
        CHECK_SCALE(modwerk_machine_metadata_admit(&d, &gone, 0, RUNTIME_METADATA_SWITCH) == RUNTIME_OK);
    }
    const uint32_t others[] = {0xf92f5daeu /* SHA256("track-solo")[:4] */, 0x7e9d5688u, 0}; /* ordinary modules: the fast path */
    for (unsigned i = 0; i < sizeof others / sizeof *others; ++i) {
        d.module = others[i];
        CHECK_SCALE(modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_PREPARE) == RUNTIME_OK);
        CHECK_SCALE(modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_SWITCH) == RUNTIME_OK);
    }
    return 0;
#else
    fprintf(stderr, "shared-scale admission: this registry has no ev_scale_snap\n");
    return 1;
#endif
}
int main(void)
{
    uint8_t image[256] = {0};
    struct runtime_dsp none = {0}, d = {0};
    d.present = 1; d.image = image; d.image_bytes = sizeof image;
    for (unsigned i = 0; i < RUNTIME_HOOKS; ++i) d.hook_offset[i] = RUNTIME_NONE;
    if (modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_PREPARE) != RUNTIME_OK) return 1;
    d.hook_offset[MODWERK_OT_MACHINE_STARTS] = 160;
    if (modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_PREPARE) != RUNTIME_MALFORMED) return 2;
    d.hook_offset[MODWERK_OT_MACHINES] = 64; d.image_bytes = 100;
    if (modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_PREPARE) != RUNTIME_MALFORMED) return 3;
    d.image_bytes = sizeof image;
    word(image + 64, MODWERK_MACHINE_ABI); image[70] = image[71] = 1;
    word(image + 76, MODWERK_MACHINE_START);
    word(image + 160, MODWERK_MACHINE_START_ABI); word(image + 164, 16);
    word(image + 168, 64); word(image + 172, 16);
    /* PREPARE offsets are no longer pointers at SWITCH: missing relocation refuses before root/MMIO reads. */
    if (modwerk_machine_metadata_admit(&none, &d, 0, RUNTIME_METADATA_SWITCH) != RUNTIME_MALFORMED) return 4;
    if (modwerk_machine_image_validate(&d) != RUNTIME_MALFORMED) return 5;
    word(image + 168, (uint32_t)(uintptr_t)image + 64u);
    word(image + 172, (uint32_t)(uintptr_t)image + 16u);
    /* This pure check must accept without entering the board's actual MMIO/retirement path. */
    if (modwerk_machine_image_validate(&d) != RUNTIME_OK) return 6;
    if (check_native_flex()) return 7;
    if (check_scale_clients()) return 8;
    puts("Board START admission: ordinary fast path, orphan/truncated records and missing relocations checked before MMIO.");
    return 0;
}
