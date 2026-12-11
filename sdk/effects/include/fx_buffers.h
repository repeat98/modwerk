/* SPDX-License-Identifier: MIT */
/* An effect's large buffers (sdk/effects/README.md, "Large buffers").
 *
 * An effect declares its buffers in effect.json (sound.buffers: name, bytes, per, memory), and the base build lays them
 * out in the sound chip's DDR or L1 arena (src/engine/elekloader/fx-buffers.ts). The build compiles every source of
 * the effect with
 *   FX_BUFFERS        how many buffers it declared
 *   FX_BUF_<NAME>     each buffer's index, in declaration order (the name in capitals)
 * and the glue checks that FX_<NAME>_BYTES, if the effect's header defines it, matches effect.json.
 *
 * The dispatcher writes the addresses of the buffers of the track (or send) an effect runs on just below its state,
 * before every init: buffer k's address is the word 4 * (k + 1) bytes below the state. fx_buffer reads it, one load,
 * so an effect reads its buffers' addresses once a block (or keeps them in its state at init) and pays nothing per
 * sample. An address of 0 means the buffer is not there: the effect passes its input through.
 *
 * Nothing clears a buffer for the effect, and a buffer of megabytes cannot be cleared in one block. Two ways:
 *   - write before read: a delay line remembers how far it has written since init (fx_fill_mark) and reads silence
 *     beyond that (fx_fill_ready);
 *   - clear in slices: fx_fill_clear clears at most `slice` bytes a call (a few kilobytes a block) and says when the
 *     whole buffer is clear; until then the effect passes its input through or reads only what is clear.
 * Both keep their place in a struct fx_fill in the effect's state, which its init sets to zero. */
#ifndef FX_BUFFERS_H
#define FX_BUFFERS_H

#include <stdint.h>

/* Buffer k of the effect whose state is at `state` (the pointer the dispatcher passes): 0 when there is none. */
static inline void *fx_buffer(const void *state, int k)
{
    return ((void *const *)state)[-1 - k];
}

/* How much of a buffer is known to hold what the effect wrote or zeros: bytes 0..done-1. */
struct fx_fill {
    uint32_t done;
};

/* Clear the next slice of `bytes` bytes at `buffer`, at most `slice` bytes (a multiple of 4). Returns 1 when the whole
 * buffer is clear (then it costs nothing more), 0 while some is left. */
static inline int fx_fill_clear(struct fx_fill *fill, void *buffer, uint32_t bytes, uint32_t slice)
{
    uint32_t end;
    int32_t *word;
    if (fill->done >= bytes)
        return 1;
    end = bytes - fill->done > slice ? fill->done + slice : bytes;
    word = (int32_t *)((char *)buffer + fill->done);
    for (uint32_t at = fill->done; at < end; at += 4)
        *word++ = 0;
    fill->done = end;
    return fill->done >= bytes;
}

/* Write before read: the effect has written bytes 0..offset-1 (a line written from its start, wrapping later). */
static inline void fx_fill_mark(struct fx_fill *fill, uint32_t offset)
{
    if (offset > fill->done)
        fill->done = offset;
}

/* Whether bytes offset..offset+bytes-1 hold what the effect wrote (or zeros): read them only then. */
static inline int fx_fill_ready(const struct fx_fill *fill, uint32_t offset, uint32_t bytes)
{
    return offset + bytes <= fill->done;
}

#endif
