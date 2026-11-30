/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_MC_MACHINE_H
#define MODWERK_MC_MACHINE_H

#include <stdint.h>
#include "sound.h"

/* Modwerk's Model:Cycles base: machines modules add (the table mw_machines, events.json; OS 1.13).
 *
 * The base gives the OS eight more machine slots, 6 to 13, after the six stock machines (KICK 0 ... CHORD 5). A machine
 * module contributes one struct mw_machine to mw_machines from its runtime package (tools/build_sites.py
 * --contribute mw_machines=SYMBOL:ORDER) and claims its slot as machine:<slot>: the Model:Cycles stores a track's
 * machine as a number in its sound, so a machine keeps its slot for good. The base does the rest:
 *
 *   - the voice loop calls the record's update and render for every track on its slot, as it calls the stock
 *     machines' (the base's tables point at them; no work of the base's per block but finding the record);
 *   - the MACHINES list shows its name and picture, the wheel and the machine setter reach it, and the list skips
 *     slots no module fills;
 *   - its four knobs get their own descriptors (SNARE's, with the record's long and short names and defaults) and its
 *     Amp Decay its own default, so a track that changes to it takes them as on a stock machine; p-locks, LFO and
 *     MIDI CC 16-19 work on them as on SNARE's;
 *   - a slot no module fills reads "----" and stays silent: a sound saved with a machine that is not installed keeps
 *     its bytes and plays again once the module is back.
 *
 * update and render are the stock voice loop's contract (once per block of 32 frames at 48 kHz, in the audio
 * interrupt): update(pmod, voice, params), then render(out, voice). pmod is the trig's note in semitones << 16, voice
 * the track's voice (0x31c bytes at 0x42308828 + 0x31c * track), params its parameters as 8.8 words (+0x14 PITCH,
 * +0x16 COLOR, +0x18 SHAPE, +0x1a SWEEP, +0x1c CONTOUR, +0x1e PUNCH, +0x20 GATE, +0x22 FINE, +0x24 DECAY); out takes
 * 32 frames, Q31. A machine ends render with the stock amp chain (amp envelope 0x400a9252, VCA 0x400a9430, PUNCH
 * 0x400a967a) and does nothing while its voice is idle. Keep both short: they run in the audio interrupt.
 *
 * The record's strings and pictures are copied or read while the module is installed; the base drops them as soon
 * as the loader takes the module out. */
#define MW_MACHINE_ABI 1
#define MW_MACHINE_FIRST 6          /* the first added slot */
#define MW_MACHINE_SLOTS 8          /* slots 6 .. 13 */

struct mw_machine_knob {
    const char *name;               /* the long name the knob's popup shows: one word of 7 letters a line ("Detune") */
    const char *label;              /* four letters at most ("DET") */
    uint8_t def;                    /* its default, 0 .. 127 */
    uint8_t pad[3];
};

/* A machine's own parameters beyond COLOR .. CONTOUR, at most four, held by MACHINES and turned on the four knobs.
 * Reserved in ABI 1 so there is one record format: the base does not read them yet, and a record leaves them zero.
 * The base that reads them gives them k 23 .. 26 of the track's sound, with p-locks, LFO destinations, saving and
 * loading, and shows each with its name and range; a param whose name is 0 does not exist. 0 is stock's value for
 * those words, so a sound from the stock OS starts every param at its def. */
#define MW_MACHINE_PARAMS 4
#define MW_PARAM_NUMBER 0u          /* shown as min .. max */
#define MW_PARAM_BIPOLAR 1u         /* shown as -64 .. 63 around (min + max + 1) / 2 */
#define MW_PARAM_SWITCH 2u          /* shown as OFF / ON: min off, max on */

struct mw_machine_param {
    const char *name;               /* 0: no such param; else the popup's long name, as a knob's */
    const char *label;              /* four letters at most */
    uint8_t def, min, max;          /* 0 .. 127, min <= def <= max */
    uint8_t display;                /* MW_PARAM_NUMBER, MW_PARAM_BIPOLAR or MW_PARAM_SWITCH */
};

struct mw_machine {
    uint16_t abi;                  /* MW_MACHINE_ABI */
    uint8_t slot;                   /* 6 .. 13 */
    uint8_t image;                  /* the stock picture it borrows while pictures is 0: 0 KICK .. 5 CHORD */
    const char *name;               /* the MACHINES list's name, 7 letters at most ("MAXSAW") */
    const void *const *pictures;    /* 0, or its own three sprites (28-byte Bitmaps, each 0 for the borrowed one):
                                       the MACHINES card 48 x 33, the icon 34 x 34, the track icon 25 x 22 */
    struct mw_machine_knob knobs[4];/* COLOR, SHAPE, SWEEP, CONTOUR */
    uint8_t decay;                  /* Amp Decay's default, 0 .. 127 */
    uint8_t pad[3];
    void (*update)(int32_t pmod, char *voice, const char *params);
    void (*render)(int32_t *out, char *voice);
    struct mw_machine_param params[MW_MACHINE_PARAMS];   /* reserved: leave zero (see struct mw_machine_param) */
};

#if UINTPTR_MAX == 0xffffffffu
_Static_assert(sizeof(struct mw_machine_param) == 12, "mw_machine_param: ABI 1 layout");
_Static_assert(sizeof(struct mw_machine) == 120, "mw_machine: ABI 1 layout");
#endif

/* Switches (the table mw_machine_switches, events.json): hold MACHINES and press PUNCH or GATE on a track that plays a
 * machine with a switch on that key, and the base flips the switch instead of PUNCH or GATE. A machine module
 * contributes one struct mw_machine_switch next to its struct mw_machine, naming it; the base acts only while that
 * machine is in its slot. While MACHINES is held on such a track, PUNCH's and GATE's LEDs show the switches, and the
 * MACHINES list opens when MACHINES is let go, if no switch was flipped meanwhile. TRACK + PUNCH or GATE (Control
 * All), every other track and every other gesture stay stock's; with a trig held PUNCH and GATE stay stock's p-locks.
 *
 * The switches live in the sound: bit 8 PUNCH and bit 9 GATE of k 32 (+84), saved and loaded with it (record slot
 * 18). Off is 0, so a new sound and a sound from the stock OS start with both off. A machine reads them in the sound
 * its note plays with mw_machine_switches(voice), every block, so a flip acts at once. */
#define MW_MACHINE_SWITCH_ABI 1
#define MW_SWITCH_PUNCH 1u
#define MW_SWITCH_GATE 2u
_Static_assert(MW_SWITCH_PUNCH == MW_K32_PUNCH >> MW_K32_SWITCH_SHIFT
               && MW_SWITCH_GATE == MW_K32_GATE >> MW_K32_SWITCH_SHIFT, "switches: k 32's bits (mc/sound.h)");

struct mw_machine_switch {
    uint16_t abi;                   /* MW_MACHINE_SWITCH_ABI */
    uint8_t presses;                /* the keys it takes: MW_SWITCH_PUNCH, MW_SWITCH_GATE */
    uint8_t pad;
    const struct mw_machine *machine;   /* its machine, contributed to mw_machines by the same package */
};

/* The switches of the sound the track's note plays (OS 1.13): MW_SWITCH_PUNCH and MW_SWITCH_GATE bits. The sound a
 * track played last is at 0x800017ec[t]; 0 there means a preview note, whose copy of k 0..32 is at 0x800015ae + 66 t. */
static inline unsigned mw_machine_switches(const char *voice)
{
    uint32_t t = ((uint32_t)(uintptr_t)voice - 0x42308828u) / 0x31cu;
    const uint8_t *sound = t < 6 ? ((const uint8_t *const *)0x800017ecu)[t] : 0;
    uint16_t word = sound ? *(const uint16_t *)(sound + MW_SOUND_K32)
                  : t < 6 ? *(const uint16_t *)(uintptr_t)(0x800015aeu + 66u * t + 64u) : 0;
    return (unsigned)(word & (MW_K32_PUNCH | MW_K32_GATE)) >> MW_K32_SWITCH_SHIFT;
}

#endif
