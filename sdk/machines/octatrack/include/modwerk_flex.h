/* SPDX-License-Identifier: MIT */
/* Stock's FLEX reader, for a machine that plays its sample through it (a NATIVE_FLEX machine: MASHUP, AMIGA):
 * restart the reader at a chosen frame, read the sample's frames, and wrap a native render to find the packet it
 * wrote. Header only: nothing here is in the base image, and a module pays only for what it calls.
 *
 * Use it from the machine's own START and render (ot_machines): after stock's START, or after a native render, call
 * modwerk_flex_restart(); stock's next render reads from there. Never between a render's begin and end.
 *
 * Facts, all OS 1.40C, measured in ot_emu on a development twin (11 December 2026, MASHUP's glue/stretch.c); the
 * unit has not confirmed them yet. Addresses and offsets only, no stock bytes:
 *   - the voice of track t is at 0x800049d8 + 168 t. +0x00 a byte, nonzero while it plays. +0x04 the slot record.
 *     +0x10 the slot's load count when the voice took it. +0x14 a byte, nonzero on a FLEX voice. +0x24 a halfword,
 *     negative while it plays backwards. +0x28 the note's first frame, +0x2c one past its last (after STRT, LEN and
 *     slices). +0x44 the next frame the reader reads, +0x48 a copy of it.
 *   - the slot record: +0x08 nonzero while it loads, +0x10 its length in frames, +0x14 its load count.
 *   - Flex RAM is paged, so a frame's address comes from stock's lookup at 0x40095bdc: voice and frame in, the
 *     address in d0 and the frames that follow in the same page run in d1 (negative backwards).
 *   - each native render appends one packet for the track at the packer cursor (0x80001c80): four header longs, then
 *     the SOURCE frames stock read, a left and a right long each, the sample in the high half. Header +0 is
 *     (output samples << 8) | frames, +8 the reader's speed in Q26 (0x04000000 the sample's own speed). */
#ifndef MODWERK_FLEX_H
#define MODWERK_FLEX_H
#include <stdint.h>

/* A host test maps these addresses into its own memory and replaces the lookup; a module leaves them alone. */
#ifndef MODWERK_FLEX_ADDR
#define MODWERK_FLEX_ADDR(a) ((uintptr_t)(a))
#endif
#ifndef MODWERK_FLEX_FRAME_AT
#define MODWERK_FLEX_FRAME_AT(voice, frame) ((uint64_t (*)(uintptr_t, int32_t))(uintptr_t)0x40095bdcu)(voice, frame)
#endif
#define MODWERK_FLEX_U8(a) (*(volatile uint8_t *)MODWERK_FLEX_ADDR(a))
#define MODWERK_FLEX_U16(a) (*(volatile uint16_t *)MODWERK_FLEX_ADDR(a))
#define MODWERK_FLEX_U32(a) (*(volatile uint32_t *)MODWERK_FLEX_ADDR(a))

#define MODWERK_FLEX_VOICES 0x800049d8u
#define MODWERK_FLEX_VOICE_BYTES 168u
#define MODWERK_FLEX_CURSOR 0x80001c80u
#define MODWERK_FLEX_PLAYING 0x00u
#define MODWERK_FLEX_SLOT 0x04u
#define MODWERK_FLEX_LOADS 0x10u
#define MODWERK_FLEX_IS_FLEX 0x14u
#define MODWERK_FLEX_DIR 0x24u
#define MODWERK_FLEX_FIRST 0x28u
#define MODWERK_FLEX_END 0x2cu
#define MODWERK_FLEX_READ 0x44u
#define MODWERK_FLEX_READ2 0x48u
#define MODWERK_FLEX_SLOT_LOADING 0x08u
#define MODWERK_FLEX_SLOT_LENGTH 0x10u
#define MODWERK_FLEX_SLOT_LOADS 0x14u
#define MODWERK_FLEX_RAM_LOW 0x41000000u   /* where a frame may sit */
#define MODWERK_FLEX_RAM_HIGH 0x48000000u
#define MODWERK_FLEX_SLOT_LOW 0x40000000u  /* where a slot record may sit */

/* Track 0-7's voice, or 0. */
static inline uintptr_t modwerk_flex_voice(unsigned track)
{
    return track < 8u ? MODWERK_FLEX_VOICES + MODWERK_FLEX_VOICE_BYTES * track : 0;
}

/* The voice's sample length in frames when it is a FLEX voice whose slot is loaded and is the one it took, else 0.
 * Read nothing from a voice that answers 0: its pages may be half loaded or another sample's. */
static inline int32_t modwerk_flex_length(uintptr_t voice)
{
    if (!voice || !MODWERK_FLEX_U8(voice + MODWERK_FLEX_IS_FLEX)) return 0;
    uint32_t slot = MODWERK_FLEX_U32(voice + MODWERK_FLEX_SLOT);
    if (slot < MODWERK_FLEX_SLOT_LOW || slot >= MODWERK_FLEX_RAM_HIGH) return 0;
    if (MODWERK_FLEX_U32(slot + MODWERK_FLEX_SLOT_LOADING)) return 0;
    if (MODWERK_FLEX_U32(slot + MODWERK_FLEX_SLOT_LOADS) != MODWERK_FLEX_U32(voice + MODWERK_FLEX_LOADS)) return 0;
    int32_t n = (int32_t)MODWERK_FLEX_U32(slot + MODWERK_FLEX_SLOT_LENGTH);
    return n > 0 ? n : 0;
}

static inline int modwerk_flex_playing(uintptr_t voice) { return MODWERK_FLEX_U8(voice + MODWERK_FLEX_PLAYING) != 0; }
/* Stop the voice as stock's own end of note does. */
static inline void modwerk_flex_stop(uintptr_t voice) { MODWERK_FLEX_U8(voice + MODWERK_FLEX_PLAYING) = 0; }
static inline int modwerk_flex_backwards(uintptr_t voice) { return (int16_t)MODWERK_FLEX_U16(voice + MODWERK_FLEX_DIR) < 0; }
/* The note's frames, first to end - 1, after STRT, LEN and slices. */
static inline int32_t modwerk_flex_first(uintptr_t voice) { return (int32_t)MODWERK_FLEX_U32(voice + MODWERK_FLEX_FIRST); }
static inline int32_t modwerk_flex_end(uintptr_t voice) { return (int32_t)MODWERK_FLEX_U32(voice + MODWERK_FLEX_END); }
/* The next frame the reader reads. */
static inline int32_t modwerk_flex_reader(uintptr_t voice) { return (int32_t)MODWERK_FLEX_U32(voice + MODWERK_FLEX_READ); }

/* Move the reader to `frame`, held inside the note (a slice's frames when it plays a slice), forwards or backwards
 * alike: the direction stays the voice's. Returns the frame it moved to, or -1 when the note holds no frame and
 * nothing changed. Stock's next render reads from there; START is not called again. */
static inline int32_t modwerk_flex_restart(uintptr_t voice, int32_t frame)
{
    int32_t first = modwerk_flex_first(voice), end = modwerk_flex_end(voice);
    if (end <= first) return -1;
    if (frame < first) frame = first;
    if (frame > end - 1) frame = end - 1;
    MODWERK_FLEX_U32(voice + MODWERK_FLEX_READ) = (uint32_t)frame;
    MODWERK_FLEX_U32(voice + MODWERK_FLEX_READ2) = (uint32_t)frame;
    return frame;
}

/* Reading the sample: a page run is kept until a frame leaves it, so the lookup runs once a page (1536 frames at
 * 6 KB pages), not once a frame. Open one a render: the length is asked once.
 *
 * Nothing holds the slot still during a render: a card job can start loading another sample into it, or the track
 * can take another slot, between two reads. So every read checks that the voice still names the slot it opened, that
 * the slot is not loading and that its load count is the one it opened with (three loads). When any of them changed,
 * the source closes for the rest of the render: the cached run is dropped and every later read gives 0. The next
 * render's open asks the length again. */
struct modwerk_flex_source {
    uintptr_t voice, addr, slot;
    int32_t from, run, length;
    uint32_t loads;
};

static inline void modwerk_flex_source_open(struct modwerk_flex_source *s, uintptr_t voice)
{
    s->voice = voice, s->addr = 0, s->from = 0, s->run = 0, s->slot = 0, s->loads = 0;
    s->length = modwerk_flex_length(voice);
    if (s->length) s->slot = MODWERK_FLEX_U32(voice + MODWERK_FLEX_SLOT), s->loads = MODWERK_FLEX_U32(s->slot + MODWERK_FLEX_SLOT_LOADS);
}

/* Whether the source still reads the sample it opened; closes it when not. */
static inline int modwerk_flex_source_intact(struct modwerk_flex_source *s)
{
    if (!s->length) return 0;
    if (MODWERK_FLEX_U32(s->voice + MODWERK_FLEX_SLOT) == s->slot && !MODWERK_FLEX_U32(s->slot + MODWERK_FLEX_SLOT_LOADING)
        && MODWERK_FLEX_U32(s->slot + MODWERK_FLEX_SLOT_LOADS) == s->loads) return 1;
    s->length = 0, s->run = 0, s->addr = 0;
    return 0;
}

/* Channel 0 (left) or 1 (right) of `frame`; 0 outside the sample, or when the voice's sample is not readable. */
static inline int16_t modwerk_flex_read(struct modwerk_flex_source *s, int32_t frame, unsigned ch)
{
    if (frame < 0 || frame >= s->length || !modwerk_flex_source_intact(s)) return 0;
    int32_t d = frame - s->from;
    if (d < 0 || d >= s->run) {
        uint64_t r = MODWERK_FLEX_FRAME_AT(s->voice, frame);
        uint32_t addr = (uint32_t)(r >> 32);
        int32_t run = (int32_t)(uint32_t)r;
        if (run < 0) run = 1;                 /* backwards: only the frame asked for is known to be there */
        if (!run || addr < MODWERK_FLEX_RAM_LOW || addr >= MODWERK_FLEX_RAM_HIGH) { s->run = 0; return 0; }
        s->from = frame, s->run = run, s->addr = addr, d = 0;
    }
    return (int16_t)MODWERK_FLEX_U16(s->addr + 4u * (uint32_t)d + 2u * (ch & 1u));
}

/* Wrapping a native render: begin before stock's render, end after it. */
struct modwerk_flex_render {
    uint32_t packet;   /* where stock appends this track's packet */
    int32_t was;       /* the reader before the call */
    uint32_t frames;   /* after end: the source frames in the packet */
    int32_t speed;     /* after end: the reader's speed in Q16, negative backwards */
};

static inline void modwerk_flex_render_begin(uintptr_t voice, struct modwerk_flex_render *r)
{
    r->packet = MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR);
    r->was = modwerk_flex_reader(voice);
    r->frames = 0, r->speed = 0;
}

/* After a render of `samples` output samples: the packet's frames (left, right, sample in the high half), or 0 when
 * stock wrote no packet of that shape (it skipped the track, wrote no source frame, or another shape). Change no frame
 * but by mixing into these: the DSP resamples them to the call's output samples. The cursor is checked first, so a
 * skipped render reads nothing at the packet address: what is there is the last render's, or nobody's. */
static inline int32_t *modwerk_flex_render_end(uintptr_t voice, struct modwerk_flex_render *r, unsigned samples)
{
    uint32_t wrote = MODWERK_FLEX_U32(MODWERK_FLEX_CURSOR) - r->packet;
    if (wrote < 16u + 8u || wrote > 16u + 8u * 255u) return 0;   /* no packet, or not one with a source frame */
    uint32_t head = MODWERK_FLEX_U32(r->packet), frames = head & 0xffu;
    if (!frames || (head >> 8 & 0xffu) != samples || wrote != 16u + 8u * frames) return 0;
    int32_t speed = (int32_t)(MODWERK_FLEX_U32(r->packet + 8u) >> 10);
    r->frames = frames;
    r->speed = modwerk_flex_backwards(voice) ? -speed : speed;
    return (int32_t *)MODWERK_FLEX_ADDR(r->packet + 16u);
}

#endif
