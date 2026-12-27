/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_MC_VOICE_H
#define MODWERK_MC_VOICE_H

#include <stdint.h>
#include "sound.h"

/* Modwerk's Model:Cycles base: what a module may do to every track's voice, whatever its machine (OS 1.13).
 *
 * mw_voice_hooks (events.json, index 8): every block, for each track, the base calls each record's `before` ahead of
 * the machine's update and its `updated` after it, in the table's order, with the track (0 .. 5), its voice and the
 * smoothed parameters the update reads (k at params + 2 k, 8.8, p-locks, LFO and velocity in them). Render follows:
 * the stock amp chain (envelope, VCA, PUNCH) reads the voice after this. `before` sees the trig flags as the voice
 * loop set them (+0x34 a trig this block, +0x38 a trig the block before) and may hide or hold back a trig. Runs in the audio interrupt, once a block (32 frames) a track:
 * short, no firmware call, no allocation. Without a record the voice loop calls the machines' updates as stock does.
 *
 * mw_sound_word (index 9, room 1): one module owns the sound's word k 31 (MW_K_WORD) and names it. While its record is
 * in the row, the word is a real parameter of every track: MACHINES held + DECAY turns it (also with FUNC, TRACK, a
 * trig held, LFO), MIDI CC 73 sets it, the LFO and the velocity reach it (record slot 4's low byte, MW_DEST_WORD).
 * Without the record MACHINES + DECAY turns DECAY and CC 73 sets nothing. The base saves the word in record slot 31
 * and loads it back whether a module owns it or not, so that a project saved without its module keeps the value. 0 is
 * "as stock": a module reads 0 as "do nothing". */

#define MW_VOICE_HOOK_ABI 1u
#define MW_SOUND_WORD_ABI 2u

struct mw_voice_hook {
    uint16_t abi;                   /* MW_VOICE_HOOK_ABI */
    uint8_t pad[2];
    void (*before)(uint32_t track, char *voice, const char *params);    /* 0: none */
    void (*updated)(uint32_t track, char *voice, const char *params);   /* 0: none */
};

/* A picture the OS draws (its 28-byte Bitmap): 1 bit a pixel, column by column, each column `words` 32-bit words,
 * the bottom row in bit 31 of the first word; the draw writes dest ^= (dest ^ pixels) & mask, so mask holds a 1 for
 * each of the picture's own rows (a 22-row picture: 0xfffffc00 a column). */
struct mw_bitmap {
    const void *vtable;             /* 0: the draw does not read it */
    uint32_t width, height, words;
    const uint32_t *pixels, *mask;  /* width * words words each */
    uint32_t flags;                 /* 0 */
};

struct mw_sound_word {
    uint16_t abi;                   /* MW_SOUND_WORD_ABI */
    uint8_t def;                    /* a new sound's value is 0; def is where the knob starts on a sound that has none */
    uint8_t max;                    /* 1 .. 127: the word runs 0 .. max */
    const char *name;               /* the popup's long name, a word of 7 letters at most a line ("Amp Attack", as stock's
                                       "Amp Decay") */
    const char *label;              /* four letters at most ("ATK"), the LFO's list */
    void (*format)(int32_t value, char *buf);   /* value 0 .. max; buf holds 4 characters and the end; 0: the number */
    const struct mw_bitmap *pictures;   /* 0, or `frames` pictures of 50 x 22, as Amp Decay's: the knob's picture shows
                                           pictures[(frames - 1) * value / max] */
    uint8_t frames;                 /* 0, or 2 .. 64 */
    uint8_t pad[3];
};

#if UINTPTR_MAX == 0xffffffffu
_Static_assert(sizeof(struct mw_voice_hook) == 12, "mw_voice_hook: ABI 1 layout");
_Static_assert(sizeof(struct mw_bitmap) == 28, "mw_bitmap: the OS's Bitmap");
_Static_assert(sizeof(struct mw_sound_word) == 24, "mw_sound_word: ABI 2 layout");
#endif

/* The word as 0 .. 127 in update's params, or in a hook's: p-locks, LFO and velocity in it. */
static inline int32_t mw_sound_word_of(const char *params)
{
    return *(const int16_t *)(params + 2u * MW_K_WORD) >> 8;
}

#endif
