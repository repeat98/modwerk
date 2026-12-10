/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: the sample pool for machines that play samples (include/mc/sample.h), OS 1.13.
 *
 * The UI tick (ev_tick, about 30 times a second, never two at once) is the only writer of the slot table. It keeps a
 * slot for each id a sound on a sample machine names, loads the file into the pool and gives a slot back once no sound
 * names it and no voice has played from it for two blocks. It looks at the sounds in passes: after a choice
 * (mw_sample_choose), a loaded record (mw_sample_loaded), a file opened or previewed in the PRESET browser
 * (mw_sample_browse, or the sound it marks changing) or a change of the machine table, the next tick looks at every
 * sound at once; otherwise each tick looks at one part (a kit, the working kit, the tracks' live sounds), so a pass
 * takes 98 ticks (about 3.3 s) and catches what changed without passing the base (a copy, a paste, an undo). A slot
 * goes back after a whole pass in one tick that saw no sound naming it, or after two passes in parts. The audio side only
 * reads READY slots: a slot becomes READY once its frames are complete, and leaves READY (RETIRING) before its memory
 * is looked at for reuse, so neither side sees the other's half-done work. The audio side stamps a slot with the
 * audio block counter (mw_load_blocks, load.c) when a voice takes it and every block it plays from it.
 *
 * A sound names its sample by a number in k 27, which the number table maps to the file's id; the saved record holds
 * the id at +96 (mw_sample_saved and mw_sample_loaded, from the record functions' hook in switches.s). The table only
 * grows until the next power cycle, so a number in a copy or the clipboard never comes to mean another file. The
 * record functions run from more than one task, so a new number is added with interrupts masked, as stock guards its
 * own short sections; every reader reads only numbers already published. A file only previewed in the PRESET browser
 * takes no number: its sound holds PREVIEW, which stands for the file under the cursor, so browsing never fills the
 * table. Once every number is given, a new id gets none: a load leaves the sound without a sample, a choice or a file
 * opened leaves the sound as it was, and the screen shows "Too many samples!" for about 3 s (mw_sample_draw). Stock
 * leaves +96 unset when it converts an older record (0x4005cbec) and when it reads a preset file shorter than a record
 * (0x400a2a28); the base puts stock's end mark there in both (mw_sample_converted, mw_sample_read). A loaded record's
 * +96 then names a file only on an added machine's record or by an id that has a number or is in the +Drive's index.
 *
 * Where it rests (OS 1.13, Cycles One-Shot's pool.c, on a unit there since October 2026; model27 notes/63):
 * - The pool, 0x43000000 to 0x46000000: RAM the stock OS leaves unused; the base's own memory is 0x47e00000 up, and a
 *   development base's RAM boot uses 0x46000000 (link.c). Nothing else of the base or its modules may address it
 *   (sdk/tests/test_model_cycles_sample_pool.py).
 * - Sounds: the 96 kits (fw_kits, six track sounds and a pool of 64 each), the working kit the audio side plays
 *   (fw_play_kit), the tracks' live sounds (fw_track_sound). A sound's machine is its byte +38.
 * - The file system (the core's fw_fs_*): an entry {inode, id, size, -}; reads that follow the file's chunks; the index
 *   of {id, inode} pairs, so a file that moved is found by its id. Its lock lets its holder in again without counting,
 *   and the screen's redraw that runs ev_tick can itself run from inside the file system's work: the tick leaves the
 *   drive alone while the running task holds the lock. The redraw also runs from another task, so the tick takes a
 *   lock of its own.
 * - Sample files: a 64-byte header (big-endian; +1 1 = stereo, interleaved; +4 audio bytes; +8 rate), then the frames
 *   as big-endian 16-bit (the Model:Samples' and Elektron Transfer's format).
 * - A sound (100 bytes): +4 its name, +20 .. +85 k 0 .. 32, then stock's velocity longs at +88, +92, +96; no room for
 *   32 bits of our own, so k 27 holds the number. Its saved record (stock's 0x4005afa0 and 0x4005b054 write it,
 *   0x4005aecc reads it): +96 .. +99 hold the end mark 0xbacef00c, which no load reads (stock's other uses of the mark
 *   are whole files at fixed offsets).
 * - The PRESET browser (Cycles One-Shot's hooks.S, on a unit since its 0.16): it reads a file through 0x400a3052, from
 *   0x400a6602 to open it into a track and from 0x400a6426 to preview it under the cursor (sample.s). A result
 *   {sound, 0} makes the OS copy those 100 bytes as it copies a preset's; after the preview it marks that copy for the
 *   live notes of the active track at 0x40fb5a04 (0 when nothing is marked). A preset file is 48 to 160 bytes.
 * - The voice: 0x31c bytes at 0x42308828 + 0x31c t. The sound a track's note plays is at 0x800017ec[t]; 0 there means a
 *   preview note, whose copy of k 0 .. 32 is at 0x800015ae + 66 t. */
#include <stdint.h>
#include "mc/sample.h"
#include "model-cycles/core.h"

#define SLOTS 128
#define SOUND_SIZE 100
#define KITS 96
#define POOL_SOUNDS 64
#define HEADER 64
#define READ_BUDGET (64u * 1024u)        /* bytes read a tick */
#define PARTS (KITS + 2)                 /* a pass in parts: the kits, the working kit, the live sounds */
#define RATE_MIN 4000u
#define RATE_MAX 192000u
#define REST_BLOCKS 2u                   /* blocks no voice played from a slot before its memory goes back */
#define MACHINES (MW_MACHINE_FIRST + MW_MACHINE_SLOTS)
#define PREVIEW (MW_SAMPLE_NUMBERS + 1u)         /* the number of the file under the browser's cursor */
#define FULL_TICKS 90u                           /* about 3 s of "Too many samples!" */
#define END_MARK 0xbacef00cu                     /* what stock writes at a record's +96 */
#define PRESET_HEADER 48u                        /* a preset file: this header, then the record */

#define BARRIER() __asm__ volatile("" : : : "memory")

const struct mw_machine *mw_machine_at(unsigned slot);   /* machines.c */
extern uint32_t mw_load_blocks;                          /* load.c: audio blocks since boot */
#define BLOCKS (*(volatile uint32_t *)&mw_load_blocks)

#ifdef MODWERK_HOST                              /* test_sample.c plays the OS */
extern char mw_test_pool[];
extern uint32_t mw_test_pool_bytes;
extern char mw_test_voices[];
extern uint8_t *mw_test_playing_sound[6];
extern uint8_t mw_test_note_copy[6][66];
uint8_t *mw_test_track_sound(int32_t t);
extern uint8_t *mw_test_marked;
#define POOL_BEGIN mw_test_pool
#define POOL_END (mw_test_pool + mw_test_pool_bytes)
#define VOICES ((uintptr_t)mw_test_voices)
#define PLAYING(t) (mw_test_playing_sound[t])
#define NOTE_COPY(t) (mw_test_note_copy[t])
#define TRACK_SOUND(t) mw_test_track_sound(t)
#define MARKED (mw_test_marked)
#else
#define POOL_BEGIN ((char *)0x43000000u)
#define POOL_END ((char *)0x46000000u)
#define VOICES 0x42308828u
#define PLAYING(t) (((uint8_t *const volatile *)0x800017ecu)[t])
#define NOTE_COPY(t) ((const uint8_t *)0x800015aeu + 66u * (t))
#define TRACK_SOUND(t) fw_track_sound(t)
#define MARKED (*(uint8_t *const volatile *)0x40fb5a04u)
#endif
#define VOICE_BYTES 0x31cu
#define NUMBER_AT MW_SOUND_K(MW_K_SAMPLE)        /* +74 in a sound */
#define COPY_NUMBER_AT (2u * MW_K_SAMPLE)        /* +54 in the note's copy of k 0 .. 32 */

#ifdef MODWERK_HOST
#define MASK(old) ((void)(old = 0))
#define UNMASK(old) ((void)(old))
#else                                            /* stock's guard: move.w %sr; move.w #0x2700,%sr .. move.w %sr */
#define MASK(old) __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(old) : : "memory", "cc")
#define UNMASK(old) __asm__ volatile("move.w %0,%%sr" : : "d"(old) : "memory", "cc")
#endif

enum { FREE, WANT, NOMEM, LOADING, READY, FAILED, RETIRING };

struct slot {
    struct mw_sample pub;                        /* first: mw_sample_keep finds the slot from it */
    volatile uint32_t state;
    volatile uint32_t used;                      /* mw_load_blocks when a voice last played from it */
    uint32_t ino;                                /* the inode the file was last found at */
    uint32_t seen;                               /* the last scan a sound named it */
    char *mem;                                   /* its memory in the pool, or 0 */
    uint32_t size;                               /* bytes of memory it holds */
    uint32_t bytes;                              /* audio bytes in the file (both channels if stereo) */
    uint32_t done;                               /* audio bytes read so far */
    uint32_t rate;
};

static struct slot slots[SLOTS];
static uint32_t generation;                      /* the pass the sounds are looked at in */
static uint32_t part;                            /* the next part of a pass in parts */
static uint32_t tick_count;
static volatile uint8_t whole = 1;               /* set by a choice or a loaded record: the next tick looks at all */
static uint8_t takes[MACHINES];                  /* this tick: the slots whose machine plays samples */
static uint8_t took[MACHINES];                   /* the last tick's */
static const uint8_t *last_marked;               /* the sound the PRESET browser marked, and its id, last tick */
static uint32_t last_marked_id;
static volatile uint8_t full_hit;                /* a new id found every number given: show it */
static uint32_t full_ticks;                      /* ticks "Too many samples!" stays on screen */
#ifdef MODWERK_HOST
uint32_t mw_test_notes;                          /* sounds looked at, for the host test */
#endif
static volatile uint8_t busy;

static uint32_t be32(const uint8_t *p)
{
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

static unsigned be16(const uint8_t *p) { return (unsigned)p[0] << 8 | p[1]; }

/* ---------------------------------------------------------------- the numbers */

static uint32_t ids[MW_SAMPLE_NUMBERS + 1];      /* ids[n]: the id number n stands for; ids[0] unused */
static volatile uint32_t numbers;                /* numbers given: 1 .. numbers */
static volatile uint32_t preview_id;             /* the id PREVIEW stands for: the file the cursor last rested on */

static uint32_t id_of(unsigned n)
{
    if (n == PREVIEW)
        return preview_id;
    return n && n <= numbers ? ids[n] : 0;
}

/* The number of an id (bit 0 set), given now if it has none; 0 once every number is given, which the screen shows. */
static unsigned number_of(uint32_t id)
{
    unsigned n, have = numbers, old;
    for (n = 1; n <= have; n++)
        if (ids[n] == id)
            return n;
    MASK(old);
    for (; n <= numbers; n++)                    /* given meanwhile by another task */
        if (ids[n] == id)
            break;
    if (n > numbers) {
        if (numbers < MW_SAMPLE_NUMBERS) {
            ids[n] = id;
            BARRIER();
            numbers = n;
        } else
            n = 0;
    }
    UNMASK(old);
    if (!n)
        full_hit = 1;
    return n;
}

uint32_t mw_sample_of(const uint8_t *sound)
{
    return sound ? id_of(be16(sound + NUMBER_AT)) : 0;
}

/* UI side: the sound names this id from now on (0, or an id without bit 0: no sample); its number is given now if the
 * id has none. Once every number is given, a new id leaves the sound as it was. */
void mw_sample_choose(uint8_t *sound, uint32_t id)
{
    unsigned n = (id & 1) ? number_of(id) : 0;
    if ((id & 1) && !n)
        return;
    if (sound) {
        sound[NUMBER_AT] = (uint8_t)(n >> 8), sound[NUMBER_AT + 1] = (uint8_t)n;
        BARRIER();
        whole = 1;
    }
}

static void put_record_word(uint8_t *rec, uint32_t w)
{
    rec[MW_SAMPLE_RECORD] = (uint8_t)(w >> 24), rec[MW_SAMPLE_RECORD + 1] = (uint8_t)(w >> 16);
    rec[MW_SAMPLE_RECORD + 2] = (uint8_t)(w >> 8), rec[MW_SAMPLE_RECORD + 3] = (uint8_t)w;
}

/* After a save that did its work (switches.s): the sound's id at +96, over stock's end mark; none, the mark stays. */
void mw_sample_saved(uint8_t *rec, const uint8_t *sound);
void mw_sample_saved(uint8_t *rec, const uint8_t *sound)
{
    uint32_t id = mw_sample_of(sound);
    if (id & 1)
        put_record_word(rec, id);
}

/* After stock converted a record from version 1 (0x4005cbec, switches.s): it built the new record in memory it did not
 * clear and wrote +4 .. +95, so +96 gets the end mark a save writes. Only the base writes an id, and only into a
 * record of version 2, which is never converted. */
void mw_sample_converted(uint8_t *rec);
void mw_sample_converted(uint8_t *rec)
{
    put_record_word(rec, END_MARK);
}

/* After stock read a preset file into a record's buffer (0x400a2a28, switches.s; entry {inode, id, size, -}): it copies
 * 112 bytes whatever the file holds, so a file shorter than its 48-byte header and a whole record leaves +96 with what
 * the reader's stack held before, often the last preset read. Such a file gets the end mark there. A preset the base
 * saved holds a whole record. */
void mw_sample_read(uint8_t *rec, const uint32_t *entry);
void mw_sample_read(uint8_t *rec, const uint32_t *entry)
{
    if (entry[2] < PRESET_HEADER + SOUND_SIZE)
        put_record_word(rec, END_MARK);
}

/* An id that has its number already. */
static int known(uint32_t id)
{
    unsigned n, have = numbers;
    for (n = 1; n <= have; n++)
        if (ids[n] == id)
            return 1;
    return 0;
}

/* An id in the +Drive's index. Inside the file system's work the lock is this task's already, and an inner unlock
 * would free it, so the index is read as it is. */
static int on_drive(uint32_t id)
{
    int32_t i;
    if (!fw_fs_mounted)
        return 0;
    if (fw_fs_lock_word[0] == (uint32_t)(uintptr_t)fw_running_task)
        return fw_fs_find_id(id) >= 0;
    fw_fs_lock(fw_fs_lock_word);
    i = fw_fs_find_id(id);
    fw_fs_unlock(fw_fs_lock_word);
    return i >= 0;
}

/* After a load that did its work: k 27 the number of the record's id, 0 where it holds stock's mark. A converted record
 * and a short preset get the mark first (mw_sample_converted, mw_sample_read). As a second guard, a word there names a
 * file only on an added machine's record, which only the base writes, or when the id has a number already or is in
 * the +Drive's index. */
void mw_sample_loaded(uint8_t *sound, const uint8_t *rec);
void mw_sample_loaded(uint8_t *sound, const uint8_t *rec)
{
    uint32_t id = be32(rec + MW_SAMPLE_RECORD);
    unsigned n = 0;
    if ((id & 1) && (sound[FW_SOUND_MACHINE] >= MW_MACHINE_FIRST || known(id) || on_drive(id)))
        n = number_of(id);
    sound[NUMBER_AT] = (uint8_t)(n >> 8), sound[NUMBER_AT + 1] = (uint8_t)n;
    BARRIER();
    whole = 1;
}

/* ---------------------------------------------------------------- the audio side */

static const struct slot *ready(uint32_t id)
{
    for (unsigned i = 0; i < SLOTS; i++)
        if (slots[i].state == READY && slots[i].pub.id == id)
            return &slots[i];
    return 0;
}

const struct mw_sample *mw_sample_take(const char *voice)
{
    uint32_t t = (uint32_t)((uintptr_t)voice - VOICES) / VOICE_BYTES, id;
    const uint8_t *sound;
    struct slot *s;
    if (t >= 6)
        return 0;
    sound = PLAYING(t);
    id = id_of(be16(sound ? sound + NUMBER_AT : NOTE_COPY(t) + COPY_NUMBER_AT));
    if (!(id & 1))
        return 0;
    s = (struct slot *)ready(id);
    if (!s)
        return 0;
    s->used = BLOCKS;
    return &s->pub;
}

void mw_sample_keep(const struct mw_sample *sample)
{
    if (sample)
        ((struct slot *)(uintptr_t)sample)->used = BLOCKS;
}

/* ---------------------------------------------------------------- the UI side */

static struct slot *slot_of(uint32_t id)
{
    for (unsigned i = 0; i < SLOTS; i++)
        if (slots[i].state != FREE && slots[i].pub.id == id)
            return &slots[i];
    return 0;
}

int32_t mw_sample_state(uint32_t id)
{
    const struct slot *s = (id & 1) ? slot_of(id) : 0;
    if (!s)
        return MW_SAMPLE_NONE;
    switch (s->state) {
    case READY:
    case RETIRING:
        return MW_SAMPLE_READY;
    case FAILED:
        return MW_SAMPLE_MISSING;
    default:
        return MW_SAMPLE_LOADING;
    }
}

/* A sample file's header, for a file of `size` bytes: 1 when it can be played. */
static int header(const uint8_t *h, uint32_t size, uint32_t *bytes, uint32_t *rate, uint8_t *channels)
{
    uint32_t len = be32(h + 4), r = be32(h + 8), stereo = h[1] == 1;
    if (len == 0 || len & (stereo ? 3u : 1u))
        return 0;
    if (size < HEADER || len > size - HEADER || len > (uint32_t)(POOL_END - POOL_BEGIN))
        return 0;
    if (r < RATE_MIN || r > RATE_MAX)
        return 0;
    *bytes = len;
    *rate = r;
    *channels = stereo ? 2 : 1;
    return 1;
}

/* The drive may be used: mounted, and this task is not inside the file system's work already. */
static int drive_ok(void)
{
    return fw_fs_mounted && fw_fs_lock_word[0] != (uint32_t)(uintptr_t)fw_running_task;
}

static int read_at(uint32_t ino, uint32_t pos, void *buf, uint32_t n)
{
    uint32_t fh[4] = { ino, pos, 0, 1 };         /* {inode, position, -, open} */
    return fw_fs_read(buf, n, fh) == (int32_t)n;
}

/* --------------------------------------------------------------- the browser */

/* The sound is on a machine that plays samples (its record sets MW_MACHINE_SAMPLES). */
static int plays_samples(const uint8_t *sound)
{
    unsigned m = sound[FW_SOUND_MACHINE];
    const struct mw_machine *r = m >= MW_MACHINE_FIRST && m < MACHINES ? mw_machine_at(m) : 0;
    return r && (r->flags & MW_MACHINE_SAMPLES);
}

static uint8_t browsed[SOUND_SIZE];

/* The PRESET browser reads a file (sample.s): opening it (preview 0), or resting its cursor on it (preview 1). h is its
 * entry {inode, id, size, -}. A sample file on a track whose machine plays samples gives the track's own sound naming
 * that file in k 27, in place of a preset: the OS then loads that sound into the track, or marks it for the pads and the
 * TRIG keys, as it does with a preset. A preview names it by PREVIEW and takes no number; an opened file takes its
 * number now, and once every number is given the track's sound comes back as it was. Anything else, 0: the OS reads
 * the file as a preset, as before. */
int mw_sample_browse(void **result, const uint32_t *h, int32_t track, int32_t preview);
int mw_sample_browse(void **result, const uint32_t *h, int32_t track, int32_t preview)
{
    uint8_t head[HEADER];
    uint32_t bytes, rate;
    uint8_t channels;
    const uint8_t *sound;
    unsigned n;
    if (track < 0 || track > 5 || !drive_ok())
        return 0;
    sound = TRACK_SOUND(track);
    if (!sound || !plays_samples(sound))
        return 0;
    if (h[2] - 48u <= 112u || !(h[1] & 1))      /* a preset (48 .. 160 bytes), or no file id: as before */
        return 0;
    if (!read_at(h[0], 0, head, HEADER) || !header(head, h[2], &bytes, &rate, &channels))
        return 0;
    if (preview) {
        preview_id = h[1];
        n = PREVIEW;
    } else
        n = number_of(h[1]);                     /* 0: every number given, the track keeps its sound */
    for (unsigned i = 0; i < SOUND_SIZE; i++)
        browsed[i] = sound[i];
    if (n)
        browsed[NUMBER_AT] = (uint8_t)(n >> 8), browsed[NUMBER_AT + 1] = (uint8_t)n;
    result[0] = browsed;                         /* no control block: the OS copies the 100 bytes */
    result[1] = 0;
    BARRIER();
    whole = 1;                                   /* the next tick looks at all: the sample loads at once */
    return 1;
}

/* The inode that holds the file with this id now, from the file system's index; 0 if none. */
static uint32_t find_id(uint32_t id)
{
    uint32_t ino = 0;
    int32_t i;
    fw_fs_lock(fw_fs_lock_word);
    i = fw_fs_find_id(id);
    if (i >= 0)
        ino = fw_fs_ids[2 * i + 1];
    fw_fs_unlock(fw_fs_lock_word);
    return ino;
}

static void release(struct slot *s)
{
    s->mem = 0;
    s->size = 0;
    BARRIER();
    s->state = FREE;
}

/* A sound: on a sample machine with an id, its sample is wanted. */
static void note(const uint8_t *sound)
{
    unsigned m = sound[FW_SOUND_MACHINE], i;
    uint32_t id;
    struct slot *s;
#ifdef MODWERK_HOST
    mw_test_notes++;
#endif
    if (m >= MACHINES || !takes[m])
        return;
    id = mw_sample_of(sound);
    if (!(id & 1))
        return;
    s = slot_of(id);
    if (!s) {
        for (i = 0; i < SLOTS && slots[i].state != FREE; i++)
            ;
        if (i == SLOTS)
            return;                              /* every slot in use: a later tick */
        s = &slots[i];
        s->pub.id = id;
        s->ino = 0;
        s->mem = 0;
        s->size = 0;
        s->state = WANT;
    } else if (s->state == RETIRING)
        s->state = READY;                        /* named again before it went */
    s->seen = generation;
}

static void scan_kit(const uint8_t *kit)
{
    for (unsigned i = 0; i < 6; i++)
        note(FW_KIT_SOUND(kit, i));
    for (unsigned i = 0; i < POOL_SOUNDS; i++)
        note(FW_KIT_POOL(kit, i));
}

/* One part of the sounds that can play: kit n of the 96, the working kit (KITS), or the tracks' live sounds with the
 * sound the PRESET browser marks for the pads and the TRIG keys (KITS + 1; a sample under its cursor, mw_sample_browse). */
static void scan_part(unsigned n)
{
    const uint8_t *kit = fw_play_kit, *marked = MARKED;
    if (n < KITS)
        scan_kit(FW_KIT(n));
    else if (n == KITS) {
        if (kit)
            scan_kit(kit);
    } else {
        for (int32_t t = 0; t < 6; t++) {
            const uint8_t *s = TRACK_SOUND(t);
            if (s)
                note(s);
        }
        if (marked)
            note(marked);
    }
}

/* Every sound that can play, in one tick. */
static void scan(void)
{
    for (unsigned n = 0; n < PARTS; n++)
        scan_part(n);
}

/* At the end of a pass: slots no sound named stop taking new notes (RETIRING) or go back at once if the audio side
 * never saw them. A pass in parts can miss a sound that moved from a part not yet looked at to one already looked at,
 * so after one a slot must have been missed by the pass before as well. */
static void retire(int in_parts)
{
    for (unsigned i = 0; i < SLOTS; i++) {
        struct slot *s = &slots[i];
        if (s->state == FREE || s->seen == generation || (in_parts && s->seen == generation - 1))
            continue;
        if (s->state == READY || s->state == RETIRING) {
            s->state = RETIRING;                 /* first: no voice takes it any more */
            BARRIER();
        } else
            release(s);                          /* never READY: the audio side never saw it */
    }
}

/* Every tick: a RETIRING slot gives its memory back once no voice played from it for REST_BLOCKS blocks. */
static void rest(void)
{
    for (unsigned i = 0; i < SLOTS; i++) {
        struct slot *s = &slots[i];
        if (s->state == RETIRING && BLOCKS - s->used >= REST_BLOCKS)
            release(s);
    }
}

/* First fit: the lowest place for size bytes past every slot that holds memory. */
static char *alloc(uint32_t size)
{
    char *at = POOL_BEGIN;
    int moved;
    size = (size + 3) & ~3u;
    do {
        moved = 0;
        for (unsigned i = 0; i < SLOTS; i++) {
            const struct slot *s = &slots[i];
            if (s->size && s->mem < at + size && s->mem + s->size > at) {
                at = (char *)(((uintptr_t)(s->mem + s->size) + 3) & ~(uintptr_t)3);
                moved = 1;
            }
        }
        if (at > POOL_END || (uint32_t)(POOL_END - at) < size)
            return 0;
    } while (moved);
    return at;
}

static uint32_t rate_q16(uint32_t rate)
{
    return (rate / 48000u) << 16 | ((rate % 48000u) << 16) / 48000u;
}

/* Frames as they arrive (n bytes at byte `from` of the audio, both even, or multiples of 4 for stereo): big-endian to
 * the CPU's order, and stereo mixed to mono in place (frame f, bytes 4f .. 4f + 3, goes to bytes 2f .. 2f + 1, which
 * only frames before it held). */
static void convert(struct slot *s, uint32_t from, uint32_t n)
{
    uint8_t *b = (uint8_t *)s->mem;
    int16_t *pcm = (int16_t *)s->mem;
    if (s->pub.channels == 2)
        for (uint32_t f = from / 4; f < (from + n) / 4; f++) {
            int32_t l = (int16_t)(b[4 * f] << 8 | b[4 * f + 1]), r = (int16_t)(b[4 * f + 2] << 8 | b[4 * f + 3]);
            pcm[f] = (int16_t)((l + r) >> 1);
        }
#if !defined(__BYTE_ORDER__) || __BYTE_ORDER__ != __ORDER_BIG_ENDIAN__
    else                                         /* the ColdFire reads big-endian frames as they are */
        for (uint32_t f = from / 2; f < (from + n) / 2; f++)
            pcm[f] = (int16_t)(b[2 * f] << 8 | b[2 * f + 1]);
#endif
}

/* The whole file is in: a stereo one gives back the half it no longer needs; then the audio side may play it. */
static void finish(struct slot *s)
{
    uint32_t frames = s->pub.channels == 2 ? s->bytes / 4 : s->bytes / 2;
    s->pub.pcm = (const int16_t *)s->mem;
    s->pub.frames = (int32_t)frames;
    s->pub.rate_q16 = rate_q16(s->rate);
    s->size = (frames * 2 + 3) & ~3u;
    s->used = BLOCKS - REST_BLOCKS;
    BARRIER();
    s->state = READY;
}

/* Moves one slot on: the first that needs work, within the tick's budget. */
static void load_step(void)
{
    uint32_t h[4];
    uint8_t head[HEADER];
    for (unsigned i = 0; i < SLOTS; i++) {
        struct slot *s = &slots[i];
        uint32_t n, ino;
        switch (s->state) {
        case WANT:
            if (!s->ino || fw_fs_entry(s->ino, h) != 0 || h[1] != s->pub.id) {
                ino = find_id(s->pub.id);        /* not where it was: where the index has it */
                if (!ino || fw_fs_entry(ino, h) != 0 || h[1] != s->pub.id) {
                    s->state = FAILED;
                    return;
                }
                s->ino = ino;
            }
            if (!read_at(s->ino, 0, head, HEADER) || !header(head, h[2], &s->bytes, &s->rate, &s->pub.channels)) {
                s->state = FAILED;
                return;
            }
            s->done = 0;
            s->state = NOMEM;
            return;
        case NOMEM:
            s->mem = alloc(s->bytes);
            if (!s->mem)
                continue;                        /* no room yet: let the others go on */
            s->size = (s->bytes + 3) & ~3u;
            s->state = LOADING;
            /* fall through */
        case LOADING:
            if (fw_fs_entry(s->ino, h) != 0 || h[1] != s->pub.id) {
                release(s);                      /* the file went away under us: look for it again */
                s->state = WANT;
                return;
            }
            n = s->bytes - s->done;
            if (n > READ_BUDGET)
                n = READ_BUDGET;
            if (!read_at(s->ino, HEADER + s->done, s->mem + s->done, n)) {
                release(s);
                s->state = FAILED;
                return;
            }
            convert(s, s->done, n);
            s->done += n;
            if (s->done == s->bytes)
                finish(s);
            return;
        default:
            break;
        }
    }
}

static int lock(void)
{
#ifdef MODWERK_HOST
    if (busy)
        return 0;
    busy = 1;
    return 1;
#else
    uint8_t was;
    __asm__ volatile("tas %1\n\tsne %0" : "=d"(was), "+m"(busy) : : "cc");
    return !was;
#endif
}

/* ev_tick (order 245): which slots play samples, all sounds or one part of them looked at, unnamed slots retired at the
 * end of a pass, one load step. Without a sample machine in the table nothing is scanned and every slot goes back. */
void mw_sample_tick(void *ctrl);
void mw_sample_tick(void *ctrl)
{
    unsigned any = 0, changed = 0;
    int end = 0, in_parts = 0;
    if (!lock())
        return;
    for (unsigned m = 0; m < MACHINES; m++) {
        const struct mw_machine *r = m >= MW_MACHINE_FIRST ? mw_machine_at(m) : 0;
        takes[m] = r && (r->flags & MW_MACHINE_SAMPLES);
        any |= takes[m];
        changed |= takes[m] != took[m];
        took[m] = takes[m];
    }
    {                                            /* the cursor moved on or the browser closed: the old one goes at once */
        const uint8_t *marked = MARKED;
        uint32_t id = marked ? id_of(be16(marked + NUMBER_AT)) : 0;
        if (marked != last_marked || id != last_marked_id) {
            changed = 1;
            last_marked = marked;
            last_marked_id = id;
        }
    }
    if (full_hit) {
        full_hit = 0;
        full_ticks = FULL_TICKS;
    }
    if (full_ticks) {                            /* on screen, and one redraw more once it is over */
        full_ticks--;
        if (ctrl)
            ((uint8_t *)ctrl)[0x20] = 1;
    }
    if (!(++tick_count & 63))                    /* about every 2 s: a missing file may have arrived since */
        for (unsigned i = 0; i < SLOTS; i++)
            if (slots[i].state == FAILED)
                slots[i].state = WANT;
    if (!any || whole || changed) {
        generation++;                            /* a pass of its own: marks from parts already looked at are old */
        part = 0;
        end = 1;
        if (any) {                               /* without, nothing plays samples: no sound names a slot */
            whole = 0;                           /* first: a choice made while we look is looked at next tick */
            BARRIER();
            scan();
        }
    } else {
        scan_part(part++);
        end = in_parts = part == PARTS;
    }
    if (end) {
        retire(in_parts);
        generation++;
        part = 0;
    }
    rest();
    if (any && drive_ok())
        load_step();
    busy = 0;
}

/* ev_draw (order 251, over the modules' screens): "Too many samples!" while full_ticks runs. */
void mw_sample_draw(void *bmp, void *ctrl);
void mw_sample_draw(void *bmp, void *ctrl)
{
    uint32_t font[2];
    (void)ctrl;
    if (!full_ticks)
        return;
    fw_fill(bmp, 10, 24, 117, 40, 0, 1);         /* a box over the middle of the screen */
    fw_fill(bmp, 10, 24, 117, 24, 1, 1);
    fw_fill(bmp, 10, 40, 117, 40, 1, 1);
    fw_fill(bmp, 10, 24, 10, 40, 1, 1);
    fw_fill(bmp, 117, 24, 117, 40, 1, 1);
    fw_font_make(font, fw_font_small);
    fw_text(bmp, font, 64, 28, 2, "%s", "Too many samples!");
    fw_font_drop(font);
}
