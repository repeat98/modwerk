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
 * Every bit is taken. What comes later gets another place.
 *
 * k 23 .. 26 (+66 .. +73) hold P1 .. P4, the parameters of the track's machine (mc/machine.h, struct mw_machine_param),
 * saved in record slots 24 .. 27 (+76 .. +83) as they are. k 27 has no record slot left; k 28 .. 31 are the Track FX's
 * values (slots 28 .. 31).
 *
 * The LFO's destination (k 4's high byte, +28) and the velocity's (the long at +88), each a k, are saved through stock's
 * k -> slot table, which ends at k 22 (slot 4's high byte and the record's +94). On P1 .. P4 the base saves "none"
 * there and keeps them in the low byte of record slot 4 (+37), which stock writes 0 and never reads:
 *
 *   bits 0-2    the LFO's destination: 0 none, 1 .. 4 P1 .. P4
 *   bits 3-5    the velocity's destination: 0 none, 1 .. 4 P1 .. P4
 *   bits 6-7    0 */
#define MW_SOUND_K(k) (20u + 2u * (k))     /* a word's offset in the sound */
#define MW_SOUND_K32 MW_SOUND_K(32)         /* +84 */
#define MW_RECORD_SLOT18 64u                /* where a saved record keeps k 32 */
#define MW_RECORD_SLOT(s) (28u + 2u * (s))  /* a record slot's offset in a saved record */

#define MW_K_P1 23u                         /* P1 .. P4: k 23 .. 26 */
#define MW_SLOT_P1 24u                      /* saved in record slots 24 .. 27 */
#define MW_SOUND_LFO_DEST 28u               /* k 4's high byte: the LFO's destination, a k */
#define MW_SOUND_VEL_DEST 88u               /* a long: the velocity's destination, a k */
#define MW_RECORD_DESTS 37u                 /* slot 4's low byte: the destinations on P1 .. P4 */
#define MW_DEST_LFO 0x07u
#define MW_DEST_VEL_SHIFT 3u
#define MW_DEST_VEL 0x38u

_Static_assert(MW_SOUND_K(MW_K_P1) == 66 && MW_RECORD_SLOT(MW_SLOT_P1) == 76, "P1: k 23 at +66, slot 24 at +76");
_Static_assert(MW_RECORD_DESTS == MW_RECORD_SLOT(4) + 1u, "the destinations: slot 4's low byte");
_Static_assert((MW_DEST_LFO & MW_DEST_VEL) == 0 && MW_DEST_VEL == 7u << MW_DEST_VEL_SHIFT,
               "slot 4's low byte: the fields never overlap");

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
