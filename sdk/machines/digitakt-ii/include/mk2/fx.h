/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The Digitakt II base's effect slot (OS 1.17): docs/verification/2026-11-25-digitakt-ii-fx-slot.md. */
#ifndef MODWERK_DT2_FX_H
#define MODWERK_DT2_FX_H

#include <stdint.h>

enum {
    DT2_FX_MAGIC = 0x46584631u,    /* "FXF1": a struct dt2_fx */
    DT2_FX_COUNT = 8,              /* core_fx's room; the builder refuses a ninth */
    DT2_FX_VALUES = 8,             /* values on knobs A-H of the FX page */
    DT2_FX_WORDS = 15,             /* settings words 0-14 an effect may set through core_fx_set */
    DT2_FX_TRACKS = 15,            /* core_fx_set's index for the track mask (bit t: track t + 1) */
    DT2_FX_LISTEN = 1u << 0,       /* the package's sound-chip part has a listen routine */
    DT2_FX_PROCESS = 1u << 1,      /* ... and a process routine */
    DT2_FX_OWN_PAGE = 1u << 2,     /* the effect draws its own Mixer pages and is not on the FX page */
};

struct dt2_fx_value {
    char name[5];                  /* four letters and a NUL, drawn above the knob */
    uint8_t max;                   /* values 0..max, max <= 127 */
    uint8_t initial;               /* the value in a new project */
    uint8_t reserved;
};

/* One record per effect, contributed to core_fx with the effect's order band (10-39 tone and drive, 40-69 time,
 * 70-99 dynamics): the table's position is the effect's slot, on the ColdFire and on the sound chip. */
struct dt2_fx {
    uint32_t magic;                /* DT2_FX_MAGIC */
    char tag[4];                   /* the module's own tag, for the saved settings */
    uint16_t order;                /* the contribution's order, repeated */
    uint16_t flags;                /* DT2_FX_LISTEN, DT2_FX_PROCESS, DT2_FX_OWN_PAGE */
    char name[12];                 /* the FX page's row, NUL-terminated */
    uint8_t values;                /* 0-8 values on knobs A-H */
    uint8_t reserved[3];
    struct dt2_fx_value value[DT2_FX_VALUES];
};

/* The slot of `fx` in core_fx, or -1 when it is not there. */
int core_fx_slot(const struct dt2_fx *fx);
/* Set settings word `index` (0-14, or DT2_FX_TRACKS for the track mask) of `slot` on the sound chip; from the UI task.
 * The base sends changes first, then every word in turn, a few each transfer. */
void core_fx_set(unsigned int slot, unsigned int index, uint32_t value);
/* The value core_fx_set last set (0 before any). */
uint32_t core_fx_get(unsigned int slot, unsigned int index);

#endif
