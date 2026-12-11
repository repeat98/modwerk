/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_MC_SAMPLE_H
#define MODWERK_MC_SAMPLE_H

#include <stdint.h>
#include "machine.h"

/* Modwerk's Model:Cycles base: samples from the +Drive for machines that play them (OS 1.13).
 *
 * A machine whose record sets MW_MACHINE_SAMPLES in its flags plays samples. A sound names its sample by the file's id,
 * the content hash the +Drive's file system keeps for each file (bit 0 set; 0 is "no sample"). The 100-byte sound has
 * no room for 32 bits, so the sound holds a number in k 27 (+74; +54 in the note's params), 1 .. MW_SAMPLE_NUMBERS, that
 * the base's table maps to the id, and the saved record holds the id itself at +96 .. +99, where stock writes an end
 * mark it never reads back (0xbacef00c, bit 0 clear: no id). A load gives the record's id a number, a save writes the
 * number's id; a sound without a sample keeps stock's mark, byte for byte. Stock leaves that word unset when it converts
 * an older record (older presets and projects) and when it reads a preset file shorter than a record; the base writes
 * stock's mark there first, and a load takes the word as an id only on an added machine's record or when the id has a
 * number already or is in the +Drive's index. Numbers are never given to another id until
 * the next power cycle, so a sound keeps its sample through a copy, the clipboard, a save and a reload, and the id finds
 * the file even after it moved (the file system's index of ids). Once every number is given, a new id gets none: a load
 * leaves the sound without a sample, a choice leaves the sound as it was, and the screen shows "Too many samples!".
 * P1 .. P4 stay the machine's own. Only the base writes k 27; a track that changes machines keeps it, so a sample
 * machine after another one plays the same sample.
 *
 * The base owns the sample pool, 0x43000000 to 0x46000000 (48 MB); no module addresses it. About 30 times a second its
 * UI tick looks at the sounds that can play (the 96 kits with their pools, the working kit the audio side plays, the
 * six tracks' sounds): all of them in the tick after a sample is chosen or a record loaded, otherwise one kit a tick,
 * so a full pass takes about 3.3 s. It loads into the pool the samples the sounds on sample machines name, 64 KB a
 * tick, and gives back the memory of samples no sound names any more once no voice plays from them. Samples are held as mono 16-bit
 * frames: a stereo file is mixed down as it loads (channels says what the file was). A file needs the +Drive's sample
 * format (the Model:Samples' and Elektron Transfer's): a 64-byte header, big-endian 16-bit frames, 4 to 192 kHz.
 *
 * In update, at the block a trig starts (voice + 0x38), a machine asks mw_sample_take(voice) for the sample of the
 * sound the note plays; while a voice plays from it, it calls mw_sample_keep(sample) every block, so the base never
 * gives that memory back under it. A sample not loaded yet, missing or not a sample file gives 0: stay silent. */

#define MW_SAMPLE_ABI 1
#define MW_K_SAMPLE 27u                 /* k 27: the sample's number in the base's table, 0 for none */
#define MW_SAMPLE_RECORD 96u            /* the id's place in a saved record, big-endian */
#define MW_SAMPLE_NUMBERS 1023u         /* numbers 1 .. 1023: different samples named until the next power cycle */
_Static_assert(MW_SOUND_K(MW_K_SAMPLE) == 74, "k 27 at +74");

struct mw_sample {
    const int16_t *pcm;             /* mono frames, native byte order */
    int32_t frames;
    uint32_t rate_q16;              /* the file's rate / 48 kHz, Q16.16: 0x10000 plays it at its own pitch */
    uint8_t channels;               /* the file's: 1 mono, 2 stereo (mixed down to pcm) */
    uint8_t pad[3];
    uint32_t id;                    /* the file's id */
};

/* What mw_sample_state says of an id. */
enum { MW_SAMPLE_NONE, MW_SAMPLE_LOADING, MW_SAMPLE_READY, MW_SAMPLE_MISSING };

/* Audio side, in update: the loaded sample of the sound the voice's note plays, marked in use for this block, or 0. */
const struct mw_sample *mw_sample_take(const char *voice);
/* Audio side, every block a voice plays from s (0 does nothing). */
void mw_sample_keep(const struct mw_sample *s);
/* UI side: where the sample with this id stands (MW_SAMPLE_NONE for 0 or an id no sound on a sample machine names). */
int32_t mw_sample_state(uint32_t id);

/* UI side: the sound names this id from now on (0: no sample), as a browser or a resampler chooses it. */
void mw_sample_choose(uint8_t *sound, uint32_t id);
/* UI side: the id a sound names, 0 for none, whatever its machine. */
uint32_t mw_sample_of(const uint8_t *sound);

#endif
