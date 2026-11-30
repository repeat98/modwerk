/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_MC_SOUND_H
#define MODWERK_MC_SOUND_H

#include <stdint.h>

/* Modwerk's Model:Cycles base: the words of a sound the base adds (OS 1.13).
 *
 * A sound's parameters are 16-bit words k 0 .. 32 from +20. Stock uses k 0 .. 22 and saves record slots 0 .. 23; the
 * base owns k 23 .. 32. 0 is stock's value in every one of them, so a sound from the stock OS, or a new one, reads
 * "as stock" everywhere.
 *
 * k 32 (+84) holds the base's choices for the sound, saved in record slot 18 (+64) and loaded back from it:
 *
 *   bits 0-7    the Track FX the sound chose: 0 none
 *   bit 8       the machine's PUNCH switch: 0 off
 *   bit 9       the machine's GATE switch: 0 off
 *   bits 10-15  the LFO's and velocity's destinations on the Track FX's values: 0 none
 *
 * Every bit is taken. What comes later gets another place. */
#define MW_SOUND_K(k) (20u + 2u * (k))     /* a word's offset in the sound */
#define MW_SOUND_K32 MW_SOUND_K(32)         /* +84 */
#define MW_RECORD_SLOT18 64u                /* where a saved record keeps k 32 */

#define MW_K32_TRACK_FX 0x00ffu
#define MW_K32_PUNCH 0x0100u
#define MW_K32_GATE 0x0200u
#define MW_K32_SWITCH_SHIFT 8u              /* PUNCH and GATE as bits 0 and 1 */
#define MW_K32_FX_DESTINATIONS 0xfc00u

_Static_assert(MW_SOUND_K32 == 84, "k 32 is the sound's word at +84");
_Static_assert((MW_K32_TRACK_FX & MW_K32_PUNCH) == 0 && (MW_K32_TRACK_FX & MW_K32_GATE) == 0
               && (MW_K32_PUNCH & MW_K32_GATE) == 0
               && ((MW_K32_TRACK_FX | MW_K32_PUNCH | MW_K32_GATE) & MW_K32_FX_DESTINATIONS) == 0,
               "k 32: the fields never overlap");
_Static_assert((MW_K32_TRACK_FX | MW_K32_PUNCH | MW_K32_GATE | MW_K32_FX_DESTINATIONS) == 0xffffu,
               "k 32: every bit has its owner");
_Static_assert(MW_K32_PUNCH == 1u << MW_K32_SWITCH_SHIFT && MW_K32_GATE == 2u << MW_K32_SWITCH_SHIFT,
               "k 32: the switches in the order of MW_SWITCH_PUNCH and MW_SWITCH_GATE");

#endif
