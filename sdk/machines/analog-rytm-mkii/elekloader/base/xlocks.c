/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Modwerk's Rytm base: extra step locks on the sound tracks (modwerk/xlocks.h), OS 1.74.
 *
 * A step's extra locks are a set {mask, 8 bytes}; the step's lock word 0 holds the set's handle and stock moves
 * that word as it moves any lock (xlocks.h says why word 0). This file keeps the sets and their saved form.
 *
 * The sets: MW_XLOCK_SETS records, each different set once, found through a hash of its nine bytes. A handle is
 * gen << 11 | place: gen 1..15 goes up each time a place is taken again (15 is followed by 1), so a handle from
 * before reads as no set until its place has been taken 15 times more, when it names whatever set is there, and a
 * place whose low byte is 0 is never given out, so a word 0 that a stock knob wrote (value << 8) is no handle
 * either. A reader checks the gen first; a writer clears it, fills the record and sets it last, so the audio
 * interrupt never sees half a set. Tasks keep each other out with interrupts masked for a search of one hash
 * chain (the sets with one hash of 1024) or a link.
 *
 * Collection, when no place is free: every handle in stock's 129 patterns in memory (CORE_LP_AT + 24 on, 85760
 * bytes each, the lock table at + 11921: first the copy pattern SAVE and RELOAD use, then the project's 128, which
 * stock keeps there all at once and plays and edits in place), in the 12 target words the audio interrupt plays,
 * in what stock holds to paste and to undo (its Clipboard object, the pointer the getter 0x40180280 keeps at
 * 0x419f28b8, 0 before the first copy: + 4 what was copied, + 12 the snapshot a paste or a clear can undo, each 0
 * or one object; mark_copy has the kinds) and the last few handed out is marked as held. A set made while it runs
 * is born held. It reads some 100,000 words, so it runs in the caller's task, unmasked; stock copies, pastes and
 * undoes in that task too.
 *
 * A set is freed only at the second collection in a row that finds it held by nothing, in case some copy of a
 * step that this file does not know brings its handle back; until then it reads as before, and being found held
 * or handed out again ends its count of idle collections. When that frees no place (no set left idle by the
 * collection before is still held by nothing), every other set found held by nothing this time is freed at once,
 * so with nearly every place held a set let go and copied nowhere is gone within a few locks
 * made. A handle whose set did go brings a word 0 lock that names no set and plays as no extra lock. A project's
 * load replaces the 128 patterns one by one: the project before keeps its sets until they are collected, so two
 * projects that together hold more sets than there are places lose extra locks at the load.
 *
 * Saved (the pattern's 72 lanes of {slot, track, 64 bytes}, stored pattern + 8337; locks.c has stock's rules):
 * per track with extra locks a lane {0x48, track} of the steps' masks, 0 for none, and for each slot used on the
 * track a lane {0x50 + slot, track} of its values. Stock's loader skips both (slots above 41). Stock itself would
 * save word 0 as lane {41, track}, seven bits of the handle: it finds no lock there while it saves (locks.c), a
 * lane {41, track} from a pattern saved without that is dropped at the next save, and the word 0 locks stock
 * loads from one are cleared, so a handle in a pattern is always one this file wrote.
 */
#include <stdint.h>
#include "modwerk/xlocks.h"

#define SETS 2048
#define HEADS 1024
#define TRACKS 12
#define STEPS 64
#define STEP_BYTES 88
#define COUNT_AT 84             /* a step's u32 count of its locks */
#define TRACK_BYTES 5674
#define LOCKS_AT 11921          /* the lock table in a pattern */
#define PATTERN_BYTES 85760
#define PATTERNS 129            /* the SAVE/RELOAD copy, then the 128 */
#define LANES 72
#define LANE_BYTES 66
#define NONE 0xff
#define TAG_MASK 0x48
#define TAG_VALUE 0x50
#define SLOT_WORD0 41           /* stock's stored slot of a sound track's word 0 (0x401c5c7c) */
#define TAG_FINE 0x80           /* the lane after a word's: its low bits, {0x80, 0x80} */
#define FREE 0x80
#define RECENT 8

#ifdef MODWERK_HOST
extern uint8_t host_patterns[];
extern uint16_t host_targets[];
extern uint32_t host_clipboard;
extern const uint8_t *host_at(uint32_t address);
#define PATTERNS_AT (host_patterns)
#define TARGET(t) (host_targets[42 * (t)])
#define CLIPBOARD (host_clipboard)
#define AT(address) (host_at(address))
static inline unsigned short irq_off(void) { return 0; }
static inline void irq_on(unsigned short sr) { (void)sr; }
#else
#define PATTERNS_AT ((const uint8_t *)(CORE_LP_AT + 24u))
#define TARGET(t) (*(volatile const uint16_t *)(0x8000e5b0u + 84u * (unsigned)(t)))
#define CLIPBOARD (*(volatile const uint32_t *)0x419f28b8u)
/* Stock's DDR repeats through 0x40000000-0x7fffffff: any address there reads, none outside it is a pointer of its. */
#define AT(address) ((uint32_t)(address) - 0x40000000u < 0x3ff00000u ? (const uint8_t *)(address) : (const uint8_t *)0)
static inline unsigned short irq_off(void)
{
    unsigned short sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) : : "memory", "cc");
    return sr;
}
static inline void irq_on(unsigned short sr)
{
    __asm__ volatile("move.w %0,%%sr" : : "d"(sr) : "memory", "cc");
}
#endif

struct set {
    volatile uint8_t gen;       /* 1..15 in use; FREE | the last one once freed; 0 never used or being filled */
    uint8_t mask, v[MW_XLOCK_SLOTS];
    uint16_t next;              /* place + 1 of the next in its hash chain or in the free list, 0 the end */
};

static struct set sets[SETS];
static uint16_t heads[HEADS];
static uint8_t marks[SETS];             /* HELD, or IDLE from the collection before */
#define HELD 1                          /* a pattern, a playing track or a late put holds it, this collection */
#define IDLE 2                          /* nothing held it at the last collection */
static uint16_t free_head, fresh;       /* fresh: the places below it have been used */
static uint16_t recent[RECENT];
static uint8_t recent_at;
static volatile uint8_t collecting;

static unsigned hash(const struct mw_xlock *x)
{
    unsigned h = 2166136261u * (x->mask + 1u), i;
    for (i = 0; i < MW_XLOCK_SLOTS; i++)
        h = (h ^ x->v[i]) * 16777619u;
    return (h ^ h >> 13) & (HEADS - 1);
}

static int same(const struct set *s, const struct mw_xlock *x)
{
    unsigned i;
    if (s->mask != x->mask)
        return 0;
    for (i = 0; i < MW_XLOCK_SLOTS; i++)
        if (s->v[i] != x->v[i])
            return 0;
    return 1;
}

/* the place a handle names, -1 for none */
static int place_of(unsigned h)
{
    unsigned i = h & (SETS - 1), g = h >> 11;
    return g && g < 16 && (i & 0xff) && sets[i].gen == g ? (int)i : -1;
}

int mw_xlock_get(unsigned handle, struct mw_xlock *x)
{
    int i = place_of(handle), k;
    struct mw_xlock r;
    if (i < 0)
        return 0;
    r.mask = sets[i].mask;
    for (k = 0; k < MW_XLOCK_SLOTS; k++)
        r.v[k] = sets[i].v[k];
    if (sets[i].gen != handle >> 11)    /* taken again under a task's read */
        return 0;
    *x = r;
    return 1;
}

unsigned mw_xlock_playing(int track)
{
    return (unsigned)track < TRACKS ? TARGET(track) : 0;
}

static void mark(unsigned h)
{
    int i = place_of(h);
    if (i >= 0)
        marks[i] = HELD;
}

static unsigned rd16(const uint8_t *p)
{
    uint16_t v;
    __builtin_memcpy(&v, p, 2);
    return v;
}

static uint32_t rd32(const uint8_t *p)
{
    uint32_t v;
    __builtin_memcpy(&v, p, 4);
    return v;
}

/* Marks the handles in one of stock's copies of steps (the object in a slot of its Clipboard, told by its first
 * word): a page's or a track's 64 steps, a pattern, or COPY TRIGS' step records, each with its locks as records of
 * {value, word}. Any other copy holds no step locks. A track copy does not say which track it is of, so the FX
 * track's word 0 is marked too where it happens to name a set; that only keeps the set. */
#define COPY_PAGE 0x401e0af8u
#define COPY_TRACK 0x401e0ae8u
#define COPY_PATTERN 0x401dd338u
#define COPY_TRIGS 0x401e0b18u
#define COPY_TRACK_LOCKS 921            /* a page's or a track's lock block in its copy */
#define TRIG_BYTES 64                   /* COPY TRIGS: a step's record, its lock records from + 52 to + 56 */
#define TRIG_LOCK_BYTES 12              /* a lock record: u32 value, u32 word */
#define WORDS 42

static void mark_copy(uint32_t at)
{
    const uint8_t *p = AT(at), *q;
    uint32_t kind, a, end, l, lend;
    unsigned t, s, n, m;
    if (!p)
        return;
    kind = rd32(p);
    if (kind == COPY_PAGE || kind == COPY_TRACK)
        for (s = 0; s < STEPS; s++)
            mark(rd16(p + COPY_TRACK_LOCKS + STEP_BYTES * s));
    else if (kind == COPY_PATTERN)
        for (t = 0; t < TRACKS; t++)
            for (s = 0; s < STEPS; s++)
                mark(rd16(p + 4 + LOCKS_AT + TRACK_BYTES * t + STEP_BYTES * s));
    else if (kind == COPY_TRIGS) {
        a = rd32(p + 4);
        end = rd32(p + 8);
        if ((end - a) % TRIG_BYTES)
            return;
        for (n = 0; a < end && n < STEPS && (q = AT(a)) != 0; n++, a += TRIG_BYTES) {
            l = rd32(q + 52);
            lend = rd32(q + 56);
            if ((lend - l) % TRIG_LOCK_BYTES)
                continue;
            for (m = 0; l < lend && m < WORDS && (q = AT(l)) != 0; m++, l += TRIG_LOCK_BYTES)
                if (!rd32(q + 4))
                    mark(rd32(q) & 0xffff);
        }
    }
}

/* takes place i out of its hash chain; interrupts masked */
static void unlink(unsigned i)
{
    struct mw_xlock x;
    uint16_t *p;
    unsigned k;
    x.mask = sets[i].mask;
    for (k = 0; k < MW_XLOCK_SLOTS; k++)
        x.v[k] = sets[i].v[k];
    for (p = &heads[hash(&x)]; *p; p = &sets[*p - 1].next)
        if (*p == i + 1) {
            *p = sets[i].next;
            return;
        }
}

/* One pass over the places below top after the marking. A set held by nothing is freed when it was so at the
 * collection before too, and is IDLE from now on otherwise; pressed, every other set held by nothing is freed
 * whatever it was before. The number freed. */
static unsigned sweep(unsigned top, int pressed)
{
    unsigned i, n = 0, odd = 0;
    unsigned short sr;
    for (i = 0; i < top; i++) {
        sr = irq_off();
        if (marks[i] & HELD)
            marks[i] = HELD;
        else if (sets[i].gen && !(sets[i].gen & FREE)) {
            if (pressed ? (odd ^= 1) : marks[i] & IDLE) {
                unlink(i);
                sets[i].gen |= FREE;
                sets[i].next = free_head;
                free_head = (uint16_t)(i + 1);
                marks[i] = 0;
                n++;
            } else
                marks[i] = IDLE;
        }
        irq_on(sr);
    }
    return n;
}

/* frees sets no pattern holds; the number freed */
static unsigned collect(void)
{
    unsigned short sr = irq_off();
    unsigned i, n, t, s, top;
    const uint8_t *p, *q;
    uint32_t board;
    if (collecting) {
        irq_on(sr);
        return 0;
    }
    for (i = 0; i < SETS; i++)
        marks[i] &= IDLE;
    collecting = 1;
    top = fresh;
    irq_on(sr);
    for (i = 0; i < PATTERNS; i++) {
        p = PATTERNS_AT + PATTERN_BYTES * i + LOCKS_AT;
        for (t = 0; t < TRACKS; t++, p += TRACK_BYTES)
            for (s = 0; s < STEPS; s++)
                mark(*(const volatile uint16_t *)(p + STEP_BYTES * s));
    }
    for (t = 0; t < TRACKS; t++)
        mark(TARGET(t));
    for (i = 0; i < RECENT; i++)
        mark(recent[i]);
    board = CLIPBOARD;                  /* read once: AT() names its argument twice */
    q = AT(board);
    if (q) {
        mark_copy(rd32(q + 4));
        mark_copy(rd32(q + 12));
    }
    n = sweep(top, 0);
    if (!n)
        n = sweep(top, 1);
    collecting = 0;
    return n;
}

unsigned mw_xlock_put(const struct mw_xlock *x)
{
    struct mw_xlock n;
    unsigned h, i, k, pass, g;
    unsigned short sr;
    n.mask = x->mask;
    for (k = 0; k < MW_XLOCK_SLOTS; k++)
        n.v[k] = n.mask >> k & 1 ? x->v[k] : 0;
    if (!n.mask)
        return 0;
    h = hash(&n);
    for (pass = 0; pass < 2; pass++) {
        sr = irq_off();
        for (i = heads[h]; i; i = sets[i - 1].next)
            if (same(&sets[i - 1], &n))
                break;
        if (!i) {
            if (free_head) {
                i = free_head;
                free_head = sets[i - 1].next;
            } else {
                while (fresh < SETS && !(fresh & 0xff))
                    fresh++;                            /* a place with a zero low byte stays unused */
                if (fresh < SETS)
                    i = ++fresh;
            }
            if (i) {
                struct set *s = &sets[i - 1];
                g = (s->gen & 15) % 15 + 1;
                s->gen = 0;
                s->mask = n.mask;
                for (k = 0; k < MW_XLOCK_SLOTS; k++)
                    s->v[k] = n.v[k];
                s->next = heads[h];
                heads[h] = (uint16_t)i;
                s->gen = (uint8_t)g;
            }
        }
        if (i) {
            h = (unsigned)sets[i - 1].gen << 11 | (i - 1);
            marks[i - 1] = collecting ? HELD : 0;       /* handed out: not idle, whatever it was */
            recent[recent_at++ & (RECENT - 1)] = (uint16_t)h;
            irq_on(sr);
            return h;
        }
        irq_on(sr);
        if (pass || !collect())
            break;
    }
    return 0;
}

/* ---- the saved form ---- */

static volatile uint16_t *word0(uint8_t *live, int t, int s)
{
    return (volatile uint16_t *)(live + TRACK_BYTES * t + STEP_BYTES * s);
}

static volatile uint32_t *count_of(uint8_t *live, int t, int s)
{
    return (volatile uint32_t *)(live + TRACK_BYTES * t + STEP_BYTES * s + COUNT_AT);
}

/* stock counts a lane used when neither its slot nor its track is 0xFF */
static int used(const uint8_t *l)
{
    return l[0] != NONE && l[1] != NONE;
}

static int lane_of(const uint8_t *lanes, int tag, int t)
{
    int i;
    for (i = 0; i < LANES; i++)
        if (lanes[LANE_BYTES * i] == tag && lanes[LANE_BYTES * i + 1] == t)
            return i;
    return -1;
}

/* frees a lane and moves the ones after it down, so the used lanes stay first */
static void drop(uint8_t *lanes, int i)
{
    int k;
    for (; i < LANES - 1; i++)
        for (k = 0; k < LANE_BYTES; k++)
            lanes[LANE_BYTES * i + k] = lanes[LANE_BYTES * (i + 1) + k];
    lanes[LANE_BYTES * i] = NONE;
    lanes[LANE_BYTES * i + 1] = NONE;
}

static void drop_tag(uint8_t *lanes, int tag, int t)
{
    int i = lane_of(lanes, tag, t);
    if (i >= 0)
        drop(lanes, i);
}

/* the lane for {tag, t}, or a new one after the used lanes; -1 when none is free */
static int lane_for(uint8_t *lanes, int tag, int t)
{
    int i = lane_of(lanes, tag, t);
    if (i >= 0)
        return i;
    for (i = 0; i < LANES; i++)
        if (!used(lanes + LANE_BYTES * i)) {
            lanes[LANE_BYTES * i] = (uint8_t)tag;
            lanes[LANE_BYTES * i + 1] = (uint8_t)t;
            return i;
        }
    return -1;
}

/* Track t's lanes written from its steps. 1 when every extra lock has its lane. */
int mw_xl_save_track(uint8_t *lanes, uint8_t *live, int t)
{
    struct mw_xlock x;
    int s, k, m, at[MW_XLOCK_SLOTS], all = 1;
    unsigned any = 0;
    for (s = 0; s < STEPS; s++)
        if (mw_xlock_get(*word0(live, t, s), &x))
            any |= x.mask;
    for (k = 0; k < MW_XLOCK_SLOTS; k++)
        if (!(any >> k & 1))
            drop_tag(lanes, TAG_VALUE + k, t);
    if (!any) {
        drop_tag(lanes, TAG_MASK, t);
        return 1;
    }
    if ((m = lane_for(lanes, TAG_MASK, t)) < 0) {
        for (k = 0; k < MW_XLOCK_SLOTS; k++)    /* no lane for the masks: the track's value lanes make room */
            drop_tag(lanes, TAG_VALUE + k, t);
        if ((m = lane_for(lanes, TAG_MASK, t)) < 0)
            return 0;
    }
    for (k = 0; k < MW_XLOCK_SLOTS; k++) {
        at[k] = any >> k & 1 ? lane_for(lanes, TAG_VALUE + k, t) : -1;
        if (at[k] < 0 && (any >> k & 1)) {      /* no room: the slot's locks are dropped, as stock drops one past 72 */
            any &= ~(1u << k);
            all = 0;
        }
    }
    if (!any) {
        drop(lanes, m);
        return 0;
    }
    for (s = 0; s < STEPS; s++) {
        if (!mw_xlock_get(*word0(live, t, s), &x))
            x.mask = 0;
        x.mask &= (uint8_t)any;
        lanes[LANE_BYTES * m + 2 + s] = x.mask;
        for (k = 0; k < MW_XLOCK_SLOTS; k++)
            if (at[k] >= 0)
                lanes[LANE_BYTES * at[k] + 2 + s] = x.mask >> k & 1 ? x.v[k] : 0;
    }
    return all;
}

/* After stock saved every lock: its word 0 lanes go, the base's are written. */
void mw_xl_save_all(uint8_t *lanes, uint8_t *live)
{
    int t, i;
    for (t = 0; t < TRACKS; t++) {
        while ((i = lane_of(lanes, SLOT_WORD0, t)) >= 0) {
            if (i < LANES - 1 && lanes[LANE_BYTES * (i + 1)] == TAG_FINE && lanes[LANE_BYTES * (i + 1) + 1] == TAG_FINE)
                drop(lanes, i + 1);
            drop(lanes, i);
        }
        mw_xl_save_track(lanes, live, t);
    }
}

/* After stock loaded the locks: the word 0 locks it made go, each step's set comes back from the base's lanes. */
void mw_xl_load(uint8_t *live, const uint8_t *lanes)
{
    struct mw_xlock x;
    int t, s, k, m, at[MW_XLOCK_SLOTS];
    unsigned h;
    for (t = 0; t < TRACKS; t++) {
        for (s = 0; s < STEPS; s++)
            if (!(*word0(live, t, s) & 0x8000)) {
                *word0(live, t, s) = 0xffff;
                if (*count_of(live, t, s))
                    --*count_of(live, t, s);
            }
        if ((m = lane_of(lanes, TAG_MASK, t)) < 0)
            continue;
        for (k = 0; k < MW_XLOCK_SLOTS; k++)
            at[k] = lane_of(lanes, TAG_VALUE + k, t);
        for (s = 0; s < STEPS; s++) {
            x.mask = 0;
            for (k = 0; k < MW_XLOCK_SLOTS; k++)
                if ((lanes[LANE_BYTES * m + 2 + s] >> k & 1) && at[k] >= 0) {
                    x.mask |= (uint8_t)(1u << k);
                    x.v[k] = lanes[LANE_BYTES * at[k] + 2 + s];
                }
            if ((h = mw_xlock_put(&x)) != 0) {
                *word0(live, t, s) = (uint16_t)h;
                ++*count_of(live, t, s);
            }
        }
    }
}

/* ---- a module's parameter ids as lockable knobs (mw_lock_params) ----
 * The sound's parameter container (vtable 0x401dce24, the 12 sound tracks' pages) reads, writes and removes a
 * step's lock by parameter id in its slots +60, +64 and +68 (0x400a98b4, 0x400a9926, 0x400a99c2; its +72, add,
 * goes through +60 and +64), and nothing else calls the three. The page views reach locks only through them
 * (0x40037676, 0x40037e9e, 0x40038004), so the three routines start here; xlocks.s runs stock's for every other
 * id. The FX track's container has three routines of its own, which are left as they are. */
#ifndef MODWERK_HOST
extern const struct mw_lock_param *const mw_lock_params[];
extern int32_t mw_lockp_get_body(void *container, int32_t id, int32_t step);
extern int32_t mw_lockp_set_body(void *container, int32_t id, int32_t value, int32_t step);
extern int32_t mw_lockp_clear_body(void *container, int32_t id, int32_t step);

static const struct mw_lock_param *lock_param(int32_t id)
{
    const struct mw_lock_param *const *p;
    for (p = mw_lock_params; *p; p++)
        if (id >= (*p)->first && id <= (*p)->last)
            return *p;
    return 0;
}

int32_t mw_lockp_get(void *container, int32_t id, int32_t step)
{
    const struct mw_lock_param *p = lock_param(id);
    return p ? p->get(id, step) : mw_lockp_get_body(container, id, step);
}

int32_t mw_lockp_set(void *container, int32_t id, int32_t value, int32_t step)
{
    const struct mw_lock_param *p = lock_param(id);
    return p ? p->set(id, value, step) : mw_lockp_set_body(container, id, value, step);
}

int32_t mw_lockp_clear(void *container, int32_t id, int32_t step)
{
    const struct mw_lock_param *p = lock_param(id);
    return p ? p->clear(id, step) : mw_lockp_clear_body(container, id, step);
}
#endif
