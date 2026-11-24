/* SPDX-License-Identifier: GPL-3.0-or-later
 * The base scale's value and staged project reader. No stock addresses or I/O.
 * Legacy Quantizer IDs and catalogue IDs deliberately have different entry points.
 */
#ifndef MODWERK_SCALE_STATE_H
#define MODWERK_SCALE_STATE_H
#include <stdint.h>

/* One word permits a caller to publish or read all four settings atomically.
 * Bits 0..7 catalogue ID, 8..15 root, 16..23 audio OFF, 24..31 MIDI OFF.
 * Zero is SCALE OFF, C, every track following.
 */
uint32_t modwerk_scale_state_legacy(unsigned scale, unsigned root,
                                    unsigned audio_off, unsigned midi_off);
int modwerk_scale_state_valid(uint32_t value);
/* The saved FOLLOW choice, including when SCALE is OFF. */
int modwerk_scale_state_follows(uint32_t value, unsigned track);
/* track0..7: semitone-raw pitch0..127, 64=C/untransposed; track8..15:
 * MIDI note0..127, 0=C. Sample PTCH's five units per semitone are NOT this ABI.
 * Invalid input, SCALE OFF or FOLLOW OFF returns pitch unchanged.
 */
int modwerk_scale_state_snap(uint32_t value, unsigned track, int pitch);

struct modwerk_scale_read {
    uint32_t legacy, canonical;
    unsigned canonical_seen, error;
};
enum { MODWERK_SCALE_READ_OK, MODWERK_SCALE_READ_BAD, MODWERK_SCALE_READ_FUTURE };
void modwerk_scale_read_begin(struct modwerk_scale_read *read);
/* Returns 1 for an owned line, including a malformed one. parse_only never mutates read.
 * Canonical lines are versioned; old #SEQUENCER_SCALE values always remain 24-ID values.
 */
int modwerk_scale_read_line(struct modwerk_scale_read *read, const char *line, int parse_only);
/* On an unknown/malformed canonical record, leave *value unchanged and return the error.
 * The I/O owner must handle that error; it must not save a guessed replacement.
 */
unsigned modwerk_scale_read_finish(const struct modwerk_scale_read *read, uint32_t *value);
/* Produces one canonical v1 CRLF line, NUL terminated. Returns its length, or 0 for
 * invalid state/insufficient room. No partial output is written on failure.
 */
unsigned modwerk_scale_state_line(uint32_t value, char *out, unsigned capacity);
#endif
