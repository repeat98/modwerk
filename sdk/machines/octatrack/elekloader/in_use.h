/* SPDX-License-Identifier: GPL-3.0-or-later
 * IN USE (0xC1, bRequest 44, wValue entry | how << 8, wLength 24; capability feature bit 14): before a host sends a
 * change, where the unit would refuse it as in use. `entry` numbers the live modules as INVENTORY lists them (0 its
 * first); `how` is 1 when the change removes that module, 2 when it replaces it with a package of the same module (same
 * machine, same table). The base answers from the predicates its own refusal runs (dsp.c modwerk_dsp_in_use,
 * machine_admission_runtime.c modwerk_machine_holds), so a module it names is one the change would be refused for, and
 * one it clears is one these checks admit (RUNTIME_IN_USE, RUNTIME_UI_OPEN; never the loader's other refusals).
 *
 * Read-only, two steps, as SELFTEST: the ISR only notes the question and wakes the engine, which reads the module's
 * state under the stable lock (no ISR stack for the UI-root scan, the paused tasks seen as at a prepare), and the same
 * request asked again returns its answer once. A host asks until the status is no longer PENDING (the engine answers
 * within a tick or two), and treats BUSY, a stall or no answer as "not known": it sends the change as before.
 *
 * The reply, 24 bytes (never a whole multiple of 64), big-endian:
 *   0-3  "MWIU"        4  version 1          5  status (IN_USE_*)        6  how      7  entry, as asked
 *   8-11 the module id at that entry (ANSWERED only)
 *   12   the refusal the change would get from these checks: 0 none, 7 RUNTIME_IN_USE, 11 RUNTIME_UI_OPEN
 *   13   what holds it (IN_USE_HELD_*)
 *   14-15 its effect's slots in the current Part: bit i FX1 of track i + 1, bit 8 + i FX2 of track i + 1
 *   16-23 a machine's Part copies (removal only): byte copy * 4 + part (copy 0 working, 1 saved), bit t track t + 1 */
#ifndef MODWERK_IN_USE_H
#define MODWERK_IN_USE_H
#include <stdint.h>
#define IN_USE_REQUEST 44u
#define IN_USE_BYTES 24u
#define IN_USE_REMOVED 1u
#define IN_USE_REPLACED 2u
/* status */
#define IN_USE_PENDING 0u  /* asked: ask again */
#define IN_USE_ANSWERED 1u
#define IN_USE_NO_MODULE 2u /* no live module at that entry */
#define IN_USE_BUSY 3u     /* a transaction, trial, journal, export or the start's restore holds the loader: not known */
/* byte 13 */
#define IN_USE_HELD_EFFECT 1u /* a track of the current Part runs its effect: bytes 14-15; a removal only (from base
                               * 0.8.7 an update parks the slot and gives it back, dsp.c) */
#define IN_USE_HELD_PARTS 2u  /* a Part copy keeps a track of its machine: bytes 16-23 */
#define IN_USE_HELD_PAGE 4u   /* a window, page or key layer of its code is open */
#define IN_USE_HELD_ELSEWHERE 8u /* held where the base names no place (a controller, a table reader, a retirement or
                                  * a Part copy it could not read) */

/* The ISR's question and the engine's answer. `asked` is entry | how << 8 (how is never 0: 0 none); `seq` counts
 * questions and `done` is the one the answer is for. The ISR writes asked and seq, the engine done and answer, each
 * under the stable lock (which holds the USB interrupt off), so neither sees the other half way. */
struct in_use_box { uint16_t asked; uint32_t seq, done; uint8_t answer[IN_USE_BYTES]; };

static inline void in_use_head(uint8_t *out, unsigned status, unsigned key)
{
    out[0] = 'M', out[1] = 'W', out[2] = 'I', out[3] = 'U', out[4] = 1u, out[5] = (uint8_t)status;
    out[6] = (uint8_t)(key >> 8), out[7] = (uint8_t)key;
    for (unsigned i = 8; i < IN_USE_BYTES; ++i) out[i] = 0;
}
/* The ISR: the request's key (entry | how << 8), 0 when the SETUP is not a well-formed IN USE for `interface` with
 * `modules` positions (the caller stalls it). */
static inline unsigned in_use_key(const uint8_t *setup, unsigned interface, unsigned modules)
{
    if (setup[0] != 0xc1u || setup[1] != IN_USE_REQUEST || setup[2] >= modules ||
        (setup[3] != IN_USE_REMOVED && setup[3] != IN_USE_REPLACED) || setup[4] != interface || setup[5] ||
        setup[6] != IN_USE_BYTES || setup[7]) return 0;
    return setup[2] | (unsigned)setup[3] << 8;
}
/* The ISR, for a well-formed key: the answer to this question if the engine has given it (once: the next ask is a new
 * question), else a PENDING reply, and *wake when the engine has a new question to answer. Always IN_USE_BYTES. */
static inline unsigned in_use_ask(struct in_use_box *b, unsigned key, uint8_t *out, int *wake)
{
    *wake = 0;
    if (b->asked == key && b->done == b->seq) {
        for (unsigned i = 0; i < IN_USE_BYTES; ++i) out[i] = b->answer[i];
        b->asked = 0;
        return IN_USE_BYTES;
    }
    if (b->asked != key) b->asked = (uint16_t)key, b->seq = b->seq + 1u;
    *wake = b->done != b->seq;
    in_use_head(out, IN_USE_PENDING, key);
    return IN_USE_BYTES;
}
/* The engine: the question to answer now (1, its key and seq), else 0. */
static inline int in_use_due(const struct in_use_box *b, unsigned *key, uint32_t *seq)
{
    if (!b->asked || b->done == b->seq) return 0;
    *key = b->asked, *seq = b->seq;
    return 1;
}
/* The engine: keep `answer` only if the ISR has not asked something else meanwhile. */
static inline void in_use_store(struct in_use_box *b, unsigned key, uint32_t seq, const uint8_t *answer)
{
    if (b->asked != key || b->seq != seq) return;
    for (unsigned i = 0; i < IN_USE_BYTES; ++i) b->answer[i] = answer[i];
    b->done = seq;
}
/* An ANSWERED reply. */
static inline void in_use_encode(uint8_t *out, unsigned key, uint32_t module, unsigned refusal, unsigned held,
                                 uint32_t slots, const uint8_t parts[8])
{
    in_use_head(out, IN_USE_ANSWERED, key);
    out[8] = (uint8_t)(module >> 24), out[9] = (uint8_t)(module >> 16), out[10] = (uint8_t)(module >> 8), out[11] = (uint8_t)module;
    out[12] = (uint8_t)refusal, out[13] = (uint8_t)held, out[14] = (uint8_t)(slots >> 8), out[15] = (uint8_t)slots;
    for (unsigned i = 0; i < 8u; ++i) out[16 + i] = parts[i];
}
#endif
