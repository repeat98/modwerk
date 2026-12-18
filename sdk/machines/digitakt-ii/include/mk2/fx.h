/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_DT2_FX_H
#define MODWERK_DT2_FX_H

#include <stdint.h>

/* Insert effects (development bases until the proofs in docs/verification/2026-12-10-digitakt-ii-insert-fx.md pass).
 *
 * An effect module adds one record to core_fx (digitakt-ii/tables/6): its tag, its name in the effect list and what
 * its twelve values are called. The base draws everything a musician sees: the list and six setup values on the
 * setup page (a double tap on FX), the six main values on the FX page in the Octatrack's knob places (the delay
 * send on A and the reverb send on E, the main values on B, C, D and F, G, H). The main values are the track's stock
 * FX parameters under the effect's names, so trig locks, LFOs, MIDI and saved kits treat them as stock's. On stock's
 * send pages (FUNC+FX) the delay, reverb and chorus sends each run an effect in stock's place, fully wet, its main and
 * setup values on the knobs and saved with the kit; the slot selector there names it by its tag, its title by its
 * name (FLANGER (1/3)), and wherever stock names the send (its knobs, readouts, mixers, LFO destinations) the base
 * names it after the effect: the tag as a label (FLNG; its first three letters where stock has room for three, the
 * mixer's L and R labels LFLN and AUDIO ROUTING's SEND FX button FLN), the name in stock's readout style (Flanger
 * Send).
 *
 * A track's choice is the effect's place in core_fx plus one (0 is the track's own effects, listed as BR OD SRR:
 * stock's FX page labels BR, OVER and SRR, with OD for OVER so the entry fits the list's column), so the table holds
 * at most DT2_FX_COUNT records; kits save the tag, so a set in another order still finds its effect. The record's
 * sound-chip code comes with the module's package (build.dt2_sharc, an insert): the builder links the effects in
 * core_fx's order, so a choice reaches the same effect on both chips.
 *
 * The values reach the effect as numbers 0-127, at the Octatrack's slot numbers: main[i] is index i, setup[i] is
 * index 6 + i. */
enum {
#ifdef MODWERK_FX_SLOT16
    DT2_FX_COUNT = 16,  /* track code 12 is free because Air Chorus is send-only */
#else
    DT2_FX_COUNT = 15,
#endif
    DT2_FX_VALUES = 6,  /* main values, and setup values */
};

/* How a value is shown. PLAIN: an amount, a knob and its number (as stock's Resonance). BIPOLAR: centred on 64,
 * shown -64 to +63 (as stock's Env. Depth). STEPPED: a choice among the words (2 to 128, each at most five
 * characters); its 0-127 range is cut into as many equal zones (value * count / 128). */
enum {
    DT2_FX_PLAIN = 0,
    DT2_FX_BIPOLAR = 1,
    DT2_FX_STEPPED = 2,
};

/* A value: its name in the header (as "Feedback"), its label under the knob (up to four capitals, the Octatrack's
 * short name, as "FB"), its kind and its value when the effect is chosen. A null name leaves the knob unused (the
 * page shows stock's empty slot). words: STEPPED's null-terminated list. */
struct dt2_fx_value {
    const char *name;
    const char *label;
    uint8_t kind;
    uint8_t initial;
    uint8_t reserved[2];
    const char *const *words;
};

#define DT2_FX_MAGIC UINT32_C(0x46584931) /* "FXI1" */

/* magic: DT2_FX_MAGIC (a record without it is skipped). tag: four characters of the module's own, saved in kits; keep
 * it once released. name: the effect list's row, at most ten capitals. */
struct dt2_fx {
    uint32_t magic;
    char tag[4];
    const char *name;
    struct dt2_fx_value main[DT2_FX_VALUES];
    struct dt2_fx_value setup[DT2_FX_VALUES];
    /* The price, in sound chip cycles a block (666,667 a block), measured on a unit at the effect's dearest settings:
     * what the first track on it adds, and every further one. The setup page refuses a pick past the line with it. */
    uint32_t first, each;
    uint32_t flags;                                    /* DT2_FX_SEND_ONLY */
};
/* An effect only a send may run, and one send at a time: its state is one block (Air Chorus's delay line, 131 KB). */
#define DT2_FX_SEND_ONLY 1u
/* Needs the timing and audio of an individual track. */
#define DT2_FX_TRACK_ONLY 2u

#endif
