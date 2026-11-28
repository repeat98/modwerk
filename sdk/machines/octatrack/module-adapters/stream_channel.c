/* SPDX-License-Identifier: GPL-3.0-or-later
 * The stream channel, its frame side (build_core.py --stream-channel, in the beta base beside USB AUDIO IN).
 * Probes A and B carry the blocks of the slots that stream (events.json ot_dsp_effects stream_in, stream_out) instead
 * of a pattern: every frame, state 7 sends the in-region X:$x1be0.. of the next bank to core 0 (probe A's path) and
 * state 0 reads the out-region X:$x1840.. that core 0 wrote in the bank before (probe B's path); after state 7's unmask
 * each lane's take() learns that the blocks just read have arrived and its fill() names the next ones. Beside USB AUDIO
 * IN, state 7 sends its block first and this one at its completion (stream_probe.py scheduler). dsp_programs.c opens and
 * closes the lanes on the UI tick and names their blocks in the slot records only once they are filled.
 * Core 1 the same way at the times stock talks to it (dsp_core1.s): its in-region goes at state 3, right after the
 * loader's packet to core 1, and its out-region is read at state 1's entry, right after stock's own pull from core 1.
 * Core 1's lanes are built and host-tested only: no unit has run them yet (26 November 2026).
 *
 * Zero-copy (ABI 2, 28 November 2026): no stream word passes through the ColdFire. fill() names pieces, runs of
 * halfwords where the module keeps them (its rings, its zeros, its knob words), and where the out-block goes; each
 * frame the check turns every core's pieces into two chains of eDMA descriptors in SDRAM (scatter-gather: a
 * descriptor's completion loads the next, the last interrupts as stock's transfers do), and the frame path starts a
 * chain where the copy path started its one transfer: core 0's send on channel 0 at state 7, core 1's at state 3, each
 * core's read on channel 1. The ColdFire writes only what moved since the frame before: in steady state one address a
 * piece. Gaps between lanes go from or to a zero and a sink of the base's own. Every chain ends with a park
 * descriptor of stock's own fields (attributes, offsets, the port, SLAST, DLAST) that moves 16 more halfwords from the
 * zero or into the sink, so the channel is left as stock's own transfers leave it and only the four stock rewrites
 * need putting back, as the copy path did (account(), the read's completion; stock's state 3 for core 1).
 *
 * Development bisects (build_core.py --stream-variant, a twin only): MW_STREAM_COPY_IN sends the in-blocks the copy
 * way (the ColdFire gathers the pieces into a buffer, one transfer as the copy path's: stock's attributes, 64-byte minor
 * loops); MW_STREAM_COPY_OUT reads the out-blocks so (32-byte minor loops into a buffer the ColdFire scatters into the
 * pieces before take()); MW_STREAM_STEP keeps the descriptors but no scatter-gather: each interrupts, and its
 * completion starts the next (complete() and the reads answer that they did, and the scheduler stays in its phase).
 *
 * Frames: the chain's count `frame` k. At chain k state 0 reads what the DSP wrote in frame k - 1; state 7 sends what
 * the DSP reads in frame k + 1, named at chain k - 1's end. So at chain k's end take(k - 1) runs, then fill(k + 2),
 * which names the in-block of frame k + 2 and where out-block k goes: fill(f) has every out-block up to f - 3
 * (MODWERK_DSP_STREAM_LAG). */
#include <stddef.h>
#include <stdint.h>
#include "stream_channel.h"
#include "modwerk_events.h"
#ifndef MW_STREAM_TEST
#include "loader.h"
#endif

/* An eDMA descriptor (TCD), the chip's layout: the channel's own at 0xfc045000 + 32 * n, the chains' in SDRAM. */
#ifdef MW_STREAM_TEST
typedef uintptr_t mw_addr; /* host addresses: the test's layout is not the chip's */
#else
typedef uint32_t mw_addr;
#endif
struct tcd {
    mw_addr saddr;
    uint16_t attr; /* SSIZE in bits 10-8, DSIZE in 2-0: 1 halfwords, 2 longwords, 4 16-byte bursts */
    int16_t soff;
    uint32_t nbytes;
    int32_t slast;
    mw_addr daddr;
    uint16_t citer;
    int16_t doff;
    mw_addr dlast; /* with E_SG: the next descriptor, 32-byte aligned */
    uint16_t biter, csr;
}
#ifdef MW_STREAM_TEST
__attribute__((aligned(32))) /* each one 32-byte aligned, as E_SG needs, with the host's wider addresses */
#endif
;
#define START 0x0001u
#define ESG 0x0010u
#define DONE 0x0080u
#define ACTIVE 0x0040u
#define BWC 0xc000u
#define INTMAJ 0x0002u /* stock state 0's TCD1 CSR, written before every read */
#define PARK 16u       /* the park descriptor's halfwords: 32 bytes, whole transfers of any size stock uses */
#define COLD __attribute__((cold, noinline)) /* kept small: off the steady path, or run once a frame */
#define OWN 0x80000000u /* a shadow's NBYTES mark: the base's own descriptor (a gap, the park), never a piece's */
#define TCDS_IN 112u   /* descriptors a chain may take: a lane's pieces, split, its gap, a full chain's spill */
#define TCDS_OUT 32u

#ifdef MW_STREAM_TEST
static volatile struct tcd channel[2];
static volatile uint8_t cint, cdne;
#define CHANNEL(n) (&channel[n])
#define CINT cint
#define CDNE cdne
#define UNCACHED(p) ((mw_addr)(uintptr_t)(p))
#define RAM(a, bytes) 1
#else
_Static_assert(sizeof(struct tcd) == 32, "the chip's descriptor");
#define CHANNEL(n) ((volatile struct tcd *)(0xfc045000u + 32u * (n)))
#define CINT (*(volatile uint8_t *)0xfc04401cu)
#define CDNE (*(volatile uint8_t *)0xfc04401fu) /* DONE clear: a set DONE makes the eDMA ignore E_SG */
extern volatile uint32_t mw_frame_t0; /* machine_registry.c: DTCN3 at the frame interrupt's entry */
#define UNCACHED(p) ((mw_addr)(uintptr_t)(p) | 0x08000000u)
#define RAM(a, bytes) ((a) - 0x40000000u < 0x10000000u && (bytes) <= 0x50000000u - (a)) /* SDRAM, either alias */
#endif

volatile uint32_t mw_stream_started, mw_stream_read_started; /* dsp_hooks.s: DTCN3 as each transfer starts */
volatile uint8_t mw_stream_pin_start;                        /* dsp_hooks.s: the EPORT pins as A starts */
volatile uint16_t mw_stream_read_count, mw_stream_read_count1;
/* Diagnostics, never an ABI, in initialized data so a development base's MEM reaches them: chains, blocks sent, read,
 * transfers refused (one still open), reads lost to a frame that began again, fills and takes skipped because the
 * slot's record was gone. */
#ifdef __m68k__
#define SEEN __attribute__((section(".data")))
#else
#define SEEN
#endif
volatile uint32_t mw_stream_chains SEEN, mw_stream_sent SEEN, mw_stream_reads SEEN, mw_stream_refused SEEN,
    mw_stream_lost SEEN, mw_stream_skipped SEEN;

static struct mw_stream_lane lanes[MW_STREAM_LANES]; /* written masked; each interrupt reads them afresh */
static volatile uint32_t frame, failed;
/* Each core's lanes in the order of their in-blocks and of their out-blocks (extents, masked). */
static uint8_t by_in[2][MW_STREAM_LANES], by_out[2][MW_STREAM_LANES], held_n[2];
/* Each core's transfers (0, 1): a send or read open, B's phase and its frame. */
static volatile uint32_t flight[2], rphase[2], rflight[2], rframe[2];
static volatile uint32_t saved_saddr, saved_nbytes, rsaved_daddr[2], rsaved_nbytes[2];
static volatile uint16_t saved_citer, saved_biter, rsaved_citer[2], rsaved_biter[2];

/* The chains: [0 the send, 1 the read][core]. Descriptor 0 of each is written into the channel at the start (first[]);
 * 1 on lie in SDRAM, reached through the uncached alias only. d[] is what each moves (its SDRAM side, NBYTES), kept
 * cached, so a frame writes only addresses that moved; inited counts the descriptors written whole once. */
struct link { mw_addr at; uint32_t nbytes; };
struct chain { struct link d[TCDS_IN]; uint16_t used, inited, words, last; }; /* last: the park's */
static struct chain chains[2][2];
volatile struct tcd mw_stream_sent_tcds[2][TCDS_IN] __attribute__((aligned(32))); /* stream_probe.py check_link */
volatile struct tcd mw_stream_read_tcds[2][TCDS_OUT] __attribute__((aligned(32)));
static struct tcd first[2][2];
static struct tcd stock[2]; /* channel 0's and 1's own fields as stock leaves them, once seen */
static uint8_t seen;
static uint32_t edge[2][PARK / 2u] __attribute__((aligned(32))); /* [0] the zero gaps send, [1] the sink: lines of their own */
#ifdef MW_STREAM_COPY_IN
static volatile uint16_t copy_tx[2][MW_STREAM_IN_WORDS] __attribute__((aligned(16)));
#define TX(c) ((volatile uint16_t *)UNCACHED(copy_tx[c])) /* the CPU's side too: the eDMA reads SDRAM, not the cache */
#endif
#ifdef MW_STREAM_COPY_OUT
static volatile uint16_t copy_rx[2][MW_STREAM_OUT_WORDS] __attribute__((aligned(16)));
#define RX(c) ((volatile uint16_t *)UNCACHED(copy_rx[c]))
#endif
#ifdef MW_STREAM_STEP
static unsigned step[2][2]; /* [send, read][core]: the descriptor running */
#endif
/* What fill names: one lane's in-pieces at a time, each lane's out-pieces until the core's read chain is built. */
static struct modwerk_stream_piece pieces_in[MODWERK_DSP_STREAM_PIECES_IN];
static struct modwerk_stream_piece pieces_out[MW_STREAM_LANES][MODWERK_DSP_STREAM_PIECES_OUT];

uint32_t mw_stream_frame(void) { return frame; }

static unsigned core_of(unsigned slot) { return (slot & 7u) < 4u ? 1u : 0u; } /* T1-T4 core 1, T5-T8 core 0 */

/* UI task, masked: each core's open lanes by where their blocks lie. */
COLD static void extents(void)
{
    for (unsigned c = 0; c < 2u; ++c) {
        unsigned n = 0;
        for (unsigned k = 0; k < MW_STREAM_LANES; ++k)
            if (lanes[k].open && core_of(lanes[k].slot) == c) by_in[c][n] = by_out[c][n] = (uint8_t)k, ++n;
        held_n[c] = (uint8_t)n;
        for (unsigned i = 0; i + 1u < n; ++i) /* selection sorts: eight lanes at most */
            for (unsigned j = i + 1u; j < n; ++j) {
                uint8_t *a = &by_in[c][i], *b = &by_in[c][j], *x = &by_out[c][i], *y = &by_out[c][j], s;
                if (lanes[*a].in_at > lanes[*b].in_at) s = *a, *a = *b, *b = s;
                if (lanes[*x].out_at > lanes[*y].out_at) s = *x, *x = *y, *y = s;
            }
    }
}

COLD static void see(unsigned ch);
#if defined(MW_STREAM_PORTCHECK) && !defined(MW_STREAM_TEST)
static void mark(unsigned kind, unsigned arg); /* the port check's trace (below) */
#define MARK(kind, arg) mark(kind, arg)
#else
#define MARK(kind, arg) ((void)0)
#endif
#ifdef MW_STREAM_STEP
static __attribute__((noinline)) void load(unsigned ch, const struct tcd *d);
#endif

/* The first fit of n words in [0, room) past every open lane's span on core c in that region (in: 0, out: 1). */
COLD static int fit(unsigned c, unsigned which, unsigned n, unsigned room)
{
    for (unsigned at = 0;;) {
        unsigned moved = 0;
        if (at + n > room) return -1;
        for (unsigned k = 0; k < MW_STREAM_LANES; ++k) {
            unsigned a = which ? lanes[k].out_at : lanes[k].in_at, m = which ? lanes[k].out_n : lanes[k].in_n;
            if (!lanes[k].open || core_of(lanes[k].slot) != c || !m || at >= a + m || at + n <= a) continue;
            at = a + m, moved = 1;
        }
        if (!moved) return (int)at;
    }
}

COLD int mw_stream_open(unsigned slot, const void *row, unsigned in_n, unsigned out_n)
{
    if (slot >= 16u || in_n > MW_STREAM_IN_MOST || out_n > MW_STREAM_OUT_MOST || !(in_n | out_n) || failed) return -1;
    unsigned k = 0, c = core_of(slot), in_total = in_n, out_total = out_n;
    for (unsigned j = 0; j < MW_STREAM_LANES; ++j) /* both cores' blocks share the one frame interrupt */
        if (lanes[j].open) in_total += lanes[j].in_n, out_total += lanes[j].out_n;
    if (in_total > MW_STREAM_IN_MOST || out_total > MW_STREAM_OUT_MOST) return -1;
    out_n = (out_n + 1u) & ~1u; /* every out-block starts on a longword of the read */
    while (k < MW_STREAM_LANES && lanes[k].open) ++k;
    int in = in_n ? fit(c, 0, in_n, c ? MW_STREAM_IN1_WORDS : MW_STREAM_IN_WORDS) : 0;
    int out = out_n ? fit(c, 1, out_n, MW_STREAM_OUT_WORDS) : 0;
    if (k == MW_STREAM_LANES || in < 0 || out < 0) return -1;
    uint32_t sr = modwerk_machine_mask();
    if (!seen) see(0), see(1), seen = 1; /* before any chain ran: both channels hold stock's own fields */
    lanes[k].row = row, lanes[k].slot = (uint8_t)slot, lanes[k].in_at = (uint16_t)in, lanes[k].in_n = (uint16_t)in_n;
    lanes[k].out_at = (uint16_t)out, lanes[k].out_n = (uint16_t)out_n, lanes[k].since = frame, lanes[k].open = 1;
    pieces_out[k][0].n = 0;
    mw_stream_live((int)k, 0);
    extents();
    modwerk_machine_unmask(sr);
    return (int)k;
}

/* The slot's record names lane k's blocks now (its op 12 answered): out-blocks from the next frame on are its DSP's;
 * or (on 0) it is about to name them no more: take() stops at once, fill() runs on until the lane closes. */
COLD void mw_stream_live(int k, int on)
{
    if (k >= 0 && k < (int)MW_STREAM_LANES) lanes[k].live_from = frame + (on ? 1u : 0x40000000u);
}

COLD unsigned mw_stream_room(unsigned *in, unsigned *out)
{
    *in = MW_STREAM_IN_MOST, *out = MW_STREAM_OUT_MOST;
    return failed ? 0u : MW_STREAM_LANES;
}

COLD void mw_stream_close(int k)
{
    if (k < 0 || k >= (int)MW_STREAM_LANES) return;
    uint32_t sr = modwerk_machine_mask();
    lanes[k].open = 0, lanes[k].row = 0;
    extents();
    modwerk_machine_unmask(sr);
}

/* Lane k's blocks' offsets in a host bank (0 for a direction it does not use), once its first fill has been sent: the
 * frame after the next chain's state 7. */
COLD int mw_stream_ready(int k, uint32_t *in_offset, uint32_t *out_offset)
{
    if (k < 0 || k >= (int)MW_STREAM_LANES || !lanes[k].open || frame - lanes[k].since < 3u) return 0;
    *in_offset = lanes[k].in_n ? MW_STREAM_IN_REGION + lanes[k].in_at : 0u;
    *out_offset = lanes[k].out_n ? MW_STREAM_OUT_REGION + lanes[k].out_at : 0u;
    return 1;
}

/* The row a lane serves, if its module still contributes it: read masked as every frame-interrupt reader of a table
 * does, so a removal is never seen half-way (machine_registry.c's rule). A lane whose module went gets the zero and the
 * sink at the next check. shortcut: the chains the check before built still name the module's memory for one more
 * send and read (one frame, 363 us); the loader frees a module's memory only at a later install's reclaim, after it
 * scans every task's stack (ms on). Check the rows at each start too if that ever comes sooner. */
static int contributed(const void *row)
{
#ifdef MW_STREAM_TEST
    return mw_stream_test_contributed(row);
#else
    for (uintptr_t volatile *r = modwerk_runtime_event_row[MODWERK_OT_DSP_EFFECTS - RUNTIME_EVENTS]; *r; ++r)
        if ((const void *)*r == row) return 1;
    return 0;
#endif
}
/* ---- the chains ---- */

struct build { struct chain *ch; volatile struct tcd *mem; unsigned dir, c, most; uint32_t words, over; unsigned j; };

/* A descriptor written whole, CSR last: 8 longwords on the chip. */
static void store(volatile struct tcd *t, const struct tcd *d)
{
#ifdef MW_STREAM_TEST
    t->saddr = d->saddr, t->attr = d->attr, t->soff = d->soff, t->nbytes = d->nbytes, t->slast = d->slast;
    t->daddr = d->daddr, t->citer = d->citer, t->doff = d->doff, t->dlast = d->dlast, t->biter = d->biter, t->csr = d->csr;
#else
    volatile uint32_t *to = (volatile uint32_t *)t;
    const uint32_t *from = (const uint32_t *)d;
    for (unsigned i = 0; i < 8u; ++i) to[i] = from[i];
#endif
}

static volatile struct tcd *slot_of(const struct build *b, unsigned j)
{
    return (volatile struct tcd *)UNCACHED(&b->mem[j]);
}
#ifndef MW_STREAM_STEP
#ifdef MW_STREAM_PORTCHECK /* also its own major link (MAJORELINK, MAJORLINKCH = the channel): what follows the
                              * scatter-gather load starts whether or not the chip honours a loaded TCD's START (twin13b) */
static uint16_t link_csr(unsigned dir) { return (uint16_t)((stock[dir].csr & BWC) | ESG | 0x0020u | dir << 8); }
#else
static uint16_t link_csr(unsigned dir) { return (uint16_t)((stock[dir].csr & BWC) | ESG); }
#endif
#endif
static uint16_t final_csr(unsigned dir) { return dir ? INTMAJ : (uint16_t)(stock[0].csr & ~(DONE | ACTIVE | START | ESG)); }

/* The next descriptor, written whole: nbytes (| OWN for the base's own) at SDRAM address at, with attr and its
 * SDRAM-side offset; a link on to the next, or (park) the chain's end in stock's own fields. Descriptor 0 is the
 * channel's (first[], cached): its CSR waits for the start (SSRT). */
static COLD void put(struct build *b, mw_addr at, uint32_t nbytes, uint16_t attr, int16_t off, int park)
{
    struct chain *ch = b->ch;
    const struct tcd *s = &stock[b->dir];
    unsigned j = b->j++;
    struct tcd d = *s;
    *(b->dir ? &d.daddr : &d.saddr) = at, *(b->dir ? &d.doff : &d.soff) = off;
    if (!park) d.slast = 0, d.dlast = UNCACHED(&b->mem[j + 1u]);
    d.attr = attr, d.nbytes = nbytes & ~OWN, d.citer = d.biter = 1;
#ifdef MW_STREAM_STEP
    d.csr = final_csr(b->dir); /* each its own transfer: it interrupts, the next is started from there */
    (void)park;
#else
    d.csr = (uint16_t)(park ? final_csr(b->dir) | START : link_csr(b->dir) | START);
#endif
    ch->d[j].at = at, ch->d[j].nbytes = nbytes;
    if (!j) d.csr = (uint16_t)(d.csr & ~START), first[b->dir][b->c] = d;
    else store(slot_of(b, j), &d);
    if (j >= ch->inited) ch->inited = (uint16_t)(j + 1u);
}

/* n halfwords at SDRAM address at in the next descriptor: longwords (two port words, as stock's) where the address
 * and size allow, else halfwords; the read side is longwords always (its pieces are). at 0: from the zero (send) or
 * into the sink (read), the base's own. A chain past its descriptors (a module naming more pieces than its room) is
 * given up for the frame: nothing is sent or read. */
static COLD void slow(struct build *b, mw_addr at, uint32_t n)
{
    unsigned low = (unsigned)((at | 2u * n) & 15u), size = !low ? 4u : low & 3u ? 1u : 2u; /* 16-byte bursts, longwords, halfwords */
    uint16_t attr = b->dir ? (uint16_t)(0x0200u | size) : (uint16_t)(size << 8 | (n & 1u ? 1u : 2u)); /* the port: longwords */
    b->words += n;
    if (b->j + 2u >= b->most) b->over = 1; /* the park needs the last */
    else if (!at) put(b, UNCACHED(edge[b->dir]), 2u * n | OWN, b->dir ? 0x0202u : 0x0101u, 0, 0);
    else put(b, at, 2u * n, attr, (int16_t)(size == 4u ? 16 : 2 * (int)size), 0);
}

/* Steady state: pieces that land on descriptors of the frame before's shape (a run of their size whose address has the
 * same low four bits, so the same transfers; not a gap's or the park's, whose NBYTES carry OWN) write their addresses
 * alone, if they moved. -> the first piece that does not. */
static const struct modwerk_stream_piece *fast(struct build *b, const struct modwerk_stream_piece *p,
                                                const struct modwerk_stream_piece *end, uint32_t *most)
{
    struct chain *ch = b->ch;
    unsigned j = b->j, limit = ch->inited < b->most - 2u ? ch->inited : b->most - 2u;
    const unsigned field = b->dir ? offsetof(struct tcd, daddr) : offsetof(struct tcd, saddr); /* the SDRAM side's */
    struct link *d = &ch->d[j];
    volatile char *ta = (volatile char *)slot_of(b, j) + field;
    uint32_t words = b->words, left = *most;
    for (; p < end && j < limit; ++p, ++j, ++d, ta += sizeof(struct tcd)) {
        mw_addr a = (mw_addr)p->at;
        uint32_t n = p->n > left ? left : p->n;
        if (d->nbytes != 2u * n || (d->at ^ a) & 15u || !RAM(a, 2u * n)) break;
        if (d->at != a) /* descriptor 0 lives in first[] */
            *(volatile mw_addr *)(j ? ta : (volatile char *)&first[b->dir][b->c] + field) = a, d->at = a;
        words += n, left -= n;
    }
    b->j = j, b->words = words, *most = left;
    return p;
}

/* A lane's pieces at word `at` of its core's region, at most `most` halfwords; a piece the eDMA cannot take ends them. */
static COLD void lane(struct build *b, unsigned at, uint32_t most, const struct modwerk_stream_piece *p, unsigned np)
{
    const struct modwerk_stream_piece *end = p + np;
    if (np && p->n && b->words < at) slow(b, 0, at - b->words); /* a gap only before words */
    while (p < end && p->n && most && !b->over) {
        p = fast(b, p, end, &most);
        if (p == end || !p->n || !most) break;
        mw_addr a = (mw_addr)p->at;
        uint32_t n = p->n > most ? most : p->n, bad = b->dir ? (uint32_t)(a & 3u) | (n & 1u) : (uint32_t)(a & 1u);
        if (bad || !n || !a || !RAM(a, 2u * n)) break;
        slow(b, a, n), most -= n, ++p;
    }
}

/* The chain is whole: the park ends it (where it was the frame before, it is as it was). A park left behind is
 * written whole again before a chain runs through it: its NBYTES carries OWN, so no piece's steady step takes it. */
static COLD void finish(struct build *b)
{
    struct chain *ch = b->ch;
    if (!b->j && !ch->used) return; /* a core with nothing to move, as the frame before */
    if (b->over) b->j = 0, mw_stream_refused = mw_stream_refused + 1u; /* given up for the frame */
    if (b->j) { /* the park */
        const struct tcd *s = &stock[b->dir];
        if (b->j == ch->last) ++b->j;
        else ch->last = (uint16_t)b->j, put(b, UNCACHED(edge[b->dir]), 2u * PARK | OWN, s->attr, b->dir ? s->doff : s->soff, 1);
        b->words += PARK;
    }
    unsigned n = b->j;
    ch->used = (uint16_t)n, ch->words = (uint16_t)b->words;
    if (b->dir) *(b->c ? &mw_stream_read_count1 : &mw_stream_read_count) = (uint16_t)(b->words - 1u);
}

#if defined(MW_STREAM_COPY_IN) || defined(MW_STREAM_COPY_OUT)
/* The copy way: a lane's n halfwords between its pieces and a linear buffer (zeros past the pieces on the way in). */
static COLD void copy(volatile uint16_t *buf, uint32_t n, const struct modwerk_stream_piece *p, unsigned np, int in)
{
    for (unsigned i = 0; i < np && p[i].n && n; ++i) {
        uint32_t m = p[i].n > n ? n : p[i].n;
        volatile uint16_t *at = (volatile uint16_t *)UNCACHED((uintptr_t)p[i].at);
        if ((p[i].at & 1u) || !RAM((mw_addr)p[i].at, 2u * m)) break;
        for (uint32_t j = 0; j < m; ++j)
            if (in) *buf++ = at[j];
            else at[j] = *buf++;
        n -= m;
    }
    while (in && n--) *buf++ = 0;
}
#endif
#ifdef MW_STREAM_STEP
/* The next descriptor of a chain into its channel, from SDRAM, and its start: 1, or 0 when the chain is done. */
static COLD unsigned step_on(unsigned dir, unsigned c)
{
    const struct chain *ch = &chains[dir][c];
    if (++step[dir][c] >= ch->used) return 0;
    struct tcd d;
    const volatile struct tcd *from = (const volatile struct tcd *)UNCACHED(&(dir ? mw_stream_read_tcds[c] : mw_stream_sent_tcds[c])[step[dir][c]]);
    d.saddr = from->saddr, d.attr = from->attr, d.soff = from->soff, d.nbytes = from->nbytes, d.slast = from->slast;
    d.daddr = from->daddr, d.citer = from->citer, d.doff = from->doff, d.dlast = from->dlast, d.biter = from->biter;
    d.csr = from->csr;
    load(dir, &d);
#ifndef MW_STREAM_TEST
    *(volatile uint8_t *)0xfc04401eu = (uint8_t)dir; /* SSRT */
#endif
    return 1;
}
#endif

/* The channel holds stock's own fields: keep the ones stock never rewrites (once). */
COLD static void see(unsigned ch)
{
    volatile struct tcd *t = CHANNEL(ch);
#ifdef MW_STREAM_TEST
    stock[ch].saddr = t->saddr, stock[ch].attr = t->attr, stock[ch].soff = t->soff, stock[ch].slast = t->slast;
    stock[ch].daddr = t->daddr, stock[ch].doff = t->doff, stock[ch].dlast = t->dlast, stock[ch].csr = t->csr;
#else
    for (unsigned i = 0; i < 8u; ++i) ((uint32_t *)&stock[ch])[i] = ((volatile uint32_t *)t)[i];
#endif
}
/* A chain given up part way: the channel's own fields as stock left them (the four stock rewrites are account's and
 * the read's). A chain that ran to its end needs none of this: its park left them. */
COLD static void restore(unsigned ch)
{
    volatile struct tcd *t = CHANNEL(ch);
    const struct tcd *s = &stock[ch];
    t->attr = s->attr, t->soff = s->soff, t->slast = s->slast, t->doff = s->doff, t->dlast = s->dlast;
    if (ch) t->saddr = s->saddr;
    else t->daddr = s->daddr;
}
#ifdef MW_STREAM_STEP
/* A descriptor whole into the channel, CSR last (E_SG once DONE is clear): step's next ones. */
static __attribute__((noinline)) void load(unsigned ch, const struct tcd *d)
{
    CDNE = (uint8_t)ch;
    store(CHANNEL(ch), d);
}
#endif

/* A transfer's start, as stock orders it around the host command: all but the fields stock itself writes after the
 * command go in now, CSR last; those (a read's DADDR, NBYTES, CITER, BITER, a send's CITER and BITER) the scheduler
 * writes after the command, so the core has armed its DMA before the eDMA reads. A read that starts at once ends,
 * auto-acknowledged, before the core's words come; they stay in its host port and it waits at P:$97 for ever (stall
 * record 57, 28 November 2026; OCTATRACK_ELEKLOADER_MIGRATION.md). */
volatile mw_addr mw_stream_go_daddr;    /* dsp_hooks.s, dsp_core1.s: a read's, after the command (long words) */
volatile uint32_t mw_stream_go_nbytes;
volatile uint16_t mw_stream_go_iter, mw_stream_go_citer;   /* ... its CITER and BITER; a send's */
#ifdef MW_STREAM_TEST
static uint8_t go[2]; /* the host test's scheduler: the fields still to write after the command */
#define GO(ch) (go[ch] = 1)
#else
#define GO(ch) ((void)0)
#endif
static __attribute__((noinline)) void kick(unsigned ch, const struct tcd *d)
{
    volatile struct tcd *t = CHANNEL(ch);
    CDNE = (uint8_t)ch;
    t->attr = d->attr, t->soff = d->soff, t->slast = d->slast, t->doff = d->doff, t->dlast = d->dlast;
    if (ch) t->saddr = d->saddr, mw_stream_go_daddr = d->daddr, mw_stream_go_nbytes = d->nbytes, mw_stream_go_iter = d->citer;
    else t->daddr = d->daddr, t->saddr = d->saddr, t->nbytes = d->nbytes, mw_stream_go_citer = d->citer;
    t->csr = d->csr;
    GO(ch);
}

/* State 7's first visit, or USB AUDIO IN's block's completion: core 0's send chain, started but for the SSRT; its
 * halfwords, 0 none. TCD0's four that stock rewrites are kept for account(). */
COLD unsigned mw_stream_block(void)
{
    volatile struct tcd *t = CHANNEL(0);
    if (!chains[0][0].used || failed) return 0;
    if (flight[0]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    saved_saddr = (uint32_t)t->saddr, saved_nbytes = t->nbytes, saved_citer = t->citer, saved_biter = t->biter;
#ifdef MW_STREAM_COPY_IN /* the copy path's transfer: stock's attributes, 64-byte minor loops linked to themselves */
    t->saddr = UNCACHED(copy_tx[0]), t->nbytes = 64u, mw_stream_go_citer = (uint16_t)(0x8000u | chains[0][0].words / 32u);
    GO(0);
#else
    kick(0, &first[0][0]);
#endif
#ifdef MW_STREAM_STEP
    step[0][0] = 0;
#endif
    flight[0] = 1u;
    MARK(16u, chains[0][0].words);
    mw_stream_sent = mw_stream_sent + 1u;
    return chains[0][0].words;
}

/* The chain is done, parked in stock's own fields: the loader's packet or dl_complete find channel 0 as stock left it.
 * 1: (step) its next descriptor started, the scheduler stays in its phase. */
unsigned mw_stream_complete(void)
{
#ifdef MW_STREAM_STEP
    if (flight[0] && step_on(0, 0)) return 1;
#endif
    if (flight[0]) flight[0] = flight[0] | 4u;
    return 0;
}

/* dl_complete, every frame, right before the unmask: TCD0's four as they were before the chain (stock's, or USB AUDIO
 * IN's block's beside it; stock's state 1 rewrites all four before anything reads them). */
COLD void mw_stream_account(void)
{
    if (!flight[0]) return;
    volatile struct tcd *t = CHANNEL(0);
    t->saddr = (mw_addr)saved_saddr, t->nbytes = saved_nbytes, t->citer = saved_citer, t->biter = saved_biter;
    flight[0] = 0;
}

/* State 3, once the loader's packet to core 1 is done or there is none: core 1's send chain, 0 none. No save of the
 * four: stock's state 3 writes them before its own transfer; complete1 puts back the rest. */
COLD unsigned mw_stream_block1(void)
{
    if (!chains[0][1].used || failed) return 0;
    if (flight[1]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
#ifdef MW_STREAM_COPY_IN
    volatile struct tcd *t = CHANNEL(0);
    t->saddr = UNCACHED(copy_tx[1]), t->nbytes = 64u, mw_stream_go_citer = (uint16_t)(0x8000u | chains[0][1].words / 32u);
    GO(0);
#else
    kick(0, &first[0][1]);
#endif
#ifdef MW_STREAM_STEP
    step[0][1] = 0;
#endif
    flight[1] = 1u;
    MARK(17u, chains[0][1].words);
    mw_stream_sent = mw_stream_sent + 1u;
    return chains[0][1].words;
}

unsigned mw_stream_complete1(void)
{
#ifdef MW_STREAM_STEP
    if (flight[1] && step_on(0, 1)) return 1;
#endif
    flight[1] = 0;
    return 0;
}

/* B's read on core c, each visit of its state (core 0: stock's state 0; core 1: state 1): 1 read the out-region now
 * (TCD1's four saved, the chain loaded), 2 the read's completion (TCD1 as stock left it), 0 go on. */
static COLD unsigned read_on(unsigned c)
{
#ifdef MW_STREAM_TEST
    uint32_t t0 = frame;
#else
    uint32_t t0 = mw_frame_t0;
#endif
    volatile struct tcd *t = CHANNEL(1);
    if (rphase[c]) {
        int lost = rframe[c] != t0; /* the frame began again with the read open: maybe not parked */
#ifdef MW_STREAM_STEP
        if (!lost && step_on(1, c)) { CINT = 1u; return 3u; } /* the next descriptor runs: stay in the state */
#endif
        rphase[c] = 0;
        if (lost) t->csr = (uint16_t)(t->csr & ~ESG), restore(1);
        t->daddr = (mw_addr)rsaved_daddr[c], t->nbytes = rsaved_nbytes[c], t->citer = rsaved_citer[c], t->biter = rsaved_biter[c];
        if (!lost) { /* parked: stock's fields but the four, now back */
            CINT = 1u;
            rflight[c] = rflight[c] | 4u;
            mw_stream_reads = mw_stream_reads + 1u;
            return 2u;
        }
        mw_stream_lost = mw_stream_lost + 1u, rflight[c] = 0;
    }
    if (!chains[1][c].used || failed) return 0;
    if (rflight[c]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    rsaved_daddr[c] = (uint32_t)t->daddr, rsaved_nbytes[c] = t->nbytes, rsaved_citer[c] = t->citer, rsaved_biter[c] = t->biter;
#ifdef MW_STREAM_COPY_OUT /* the copy path's read: CSR as stock's state 0 writes it, 32-byte minor loops linked to themselves */
    t->csr = INTMAJ, mw_stream_go_daddr = UNCACHED(copy_rx[c]), mw_stream_go_nbytes = 32u;
    mw_stream_go_iter = (uint16_t)(0x8200u | chains[1][c].words / 16u);
    GO(1);
#else
    kick(1, &first[1][c]);
#endif
#ifdef MW_STREAM_STEP
    step[1][c] = 0;
#endif
    rframe[c] = t0, rphase[c] = 1u, rflight[c] = 1u;
    MARK(18u + c, chains[1][c].words);
    return 1u;
}

unsigned mw_stream_read(void) { return read_on(0); }
unsigned mw_stream_read1(void) { return read_on(1); }

/* After state 7's unmask, every frame: each lane's take() on the out-block state 0 read, then its fill(), which names
 * the next pieces; each core's chains follow them; the count moves on. */
/* Core c's lanes: take(), fill(), then its two chains. */
static COLD void check(unsigned c, uint32_t k0, uint32_t read)
{
    struct build b = {&chains[0][c], mw_stream_sent_tcds[c], 0, c, TCDS_IN, 0, 0, 0};
    for (unsigned j = 0; j < held_n[c]; ++j) {
        unsigned k = by_in[c][j];
        const struct mw_stream_lane *l = &lanes[k];
        const struct modwerk_dsp_effect *e = (const struct modwerk_dsp_effect *)l->row;
#ifdef MW_STREAM_COPY_OUT /* the out-block read into the buffer goes where the fill before named, before take() */
        if (read && l->out_n && contributed(e)) copy(RX(c) + l->out_at, l->out_n, pieces_out[k], MODWERK_DSP_STREAM_PIECES_OUT, 0);
#endif
        pieces_in[0].n = pieces_out[k][0].n = 0;
        if (!contributed(e)) { mw_stream_skipped = mw_stream_skipped + 1u; continue; } /* its words: the zero, the sink */
        if (read && l->out_n && e->take && (int32_t)(k0 - 1u - l->live_from) >= 0) e->take(l->slot, k0 - 1u);
        if (e->fill) e->fill(l->slot, k0 + 2u, pieces_in, pieces_out[k]);
#ifdef MW_STREAM_COPY_IN
        if (l->in_n) {
            if (b.words < l->in_at) for (unsigned i = b.words; i < l->in_at; ++i) TX(c)[i] = 0;
            copy(TX(c) + l->in_at, l->in_n, pieces_in, MODWERK_DSP_STREAM_PIECES_IN, 1), b.words = l->in_at + l->in_n;
        }
#else
        if (l->in_n) lane(&b, l->in_at, l->in_n, pieces_in, MODWERK_DSP_STREAM_PIECES_IN);
#endif
    }
#ifdef MW_STREAM_COPY_IN /* whole minor loops of 32 halfwords, as the copy path sent */
    for (uint32_t end = b.words, i = b.words = (end + 31u) & ~31u; i > end; --i) TX(c)[i - 1u] = 0;
    chains[0][c].used = b.words ? 1u : 0u, chains[0][c].words = (uint16_t)b.words;
#else
    finish(&b);
#endif
    b.ch = &chains[1][c], b.mem = mw_stream_read_tcds[c], b.dir = 1, b.most = TCDS_OUT, b.words = b.over = b.j = 0;
    for (unsigned j = 0; j < held_n[c]; ++j) {
        unsigned k = by_out[c][j];
#ifdef MW_STREAM_COPY_OUT /* the whole out-region the lanes cover, in 16-halfword minor loops */
        if (lanes[k].out_n && contributed(lanes[k].row) && lanes[k].out_at + lanes[k].out_n > b.words) b.words = lanes[k].out_at + lanes[k].out_n;
#else
        if (lanes[k].out_n) lane(&b, lanes[k].out_at, lanes[k].out_n, pieces_out[k], MODWERK_DSP_STREAM_PIECES_OUT);
#endif
    }
#ifdef MW_STREAM_COPY_OUT
    b.words = (b.words + 15u) & ~15u;
    chains[1][c].used = b.words ? 1u : 0u, chains[1][c].words = (uint16_t)b.words;
    *(c ? &mw_stream_read_count1 : &mw_stream_read_count) = (uint16_t)(b.words - 1u);
#else
    finish(&b);
#endif
}
void mw_stream_check(void)
{
    uint32_t k0 = frame;
    mw_stream_chains = mw_stream_chains + 1u;
    for (unsigned c = 0; c < 2u; ++c) {
        uint32_t read = rflight[c] & 4u;
        rflight[c] = 0;
        if (!failed) check(c, k0, read);
    }
    frame = k0 + 1u;
}

/* dsp.c's recovery after an eDMA error on core's send: the halfwords of the descriptors after the first (the first's
 * are the recovery's), which the core's host command promised too. shortcut: right for the error the recovery expects,
 * a configuration error at the chain's start; an error further on hands the core more words than it waits for, which
 * the recovery's drain then takes. */
COLD uint32_t mw_stream_left(unsigned core)
{
    const struct chain *ch = &chains[0][core & 1u];
    return ch->used ? ch->words - (ch->d[0].nbytes & ~OWN) / 2u : 0u;
}

/* dsp.c's recovery gave the frame chain up: send and read no more. */
COLD void mw_stream_dma_failed(void)
{
    failed = 1u, flight[0] = flight[1] = 0;
    if (seen) restore(0);
}
COLD void mw_stream_read_failed(void)
{
    failed = 1u;
    for (unsigned c = 0; c < 2u; ++c) {
        if (rphase[c]) { /* a read still open: no next descriptor, TCD1 as stock left it */
            volatile struct tcd *t = CHANNEL(1);
            t->csr = (uint16_t)(t->csr & ~ESG);
            restore(1);
            t->daddr = (mw_addr)rsaved_daddr[c], t->nbytes = rsaved_nbytes[c], t->citer = rsaved_citer[c], t->biter = rsaved_biter[c];
        }
        rphase[c] = rflight[c] = 0;
    }
}

#if defined(MW_STREAM_PORTCHECK) && !defined(MW_STREAM_TEST)
/* The port check (build_core.py --stream-variant portcheck, a development twin): each state hook's entry (state 0, 1,
 * 3, 7: stream_probe.py port_check), with no host-port transfer running, finds the selected core's host port clean:
 * TRDY (it took every word sent) and no RXDF (no word left for the ColdFire). The first dirty port is kept here, in
 * initialized data inside the development MEM window, with what ran last and the selected core's chains; then no chain
 * starts (failed), so the frames may go on and USB stays up. ~/.cache/modwerk-local/quadraverb/zero-copy/portcheck.py
 * decodes it (these offsets). */
struct portcheck {
    uint32_t magic, checks, dirty;  /* 'PCK1'; boundaries checked; dirty ports seen (the first kept) */
    uint32_t hook, isr, select, state, elapsed, frame; /* the hook, its ISR, the DSP select, stock's state, DTCN3 since the frame */
    uint32_t phase, c1_phase, rphase[2], flight[2], rflight[2]; /* dl_phase, dl_c1_phase and the channel's, per core */
    uint32_t chains, sent, reads, refused, lost;
    uint32_t tcd[2][8];             /* TCD0, TCD1 as found */
    uint32_t used[2], words[2];     /* the selected core's send [0] and read [1] chain */
    struct link d[2][32];           /* their descriptors: the SDRAM side and NBYTES (bit 31: the base's own) */
    uint32_t next;                  /* the trace: every hook's entry and every start of the channel's, the last 64 */
    struct { uint32_t t, what, csr, port; } ring[64]; /* DTCN3; kind << 24 | stock's state << 16 | arg; CSR0 << 16 | CSR1;
                                                         ISR << 24 (0xff: a transfer ran) | select << 16 | eDMA INT */
    /* At the stall (three UI ticks without a hook, mw_stream_port_watch): which descriptor each channel holds and how far it got,
     * and the descriptors the chains would load next, as the eDMA reads them (SDRAM, the uncached alias). */
    uint32_t stalls, int_err, es, sisr;   /* stops seen; eDMA INT << 16 | ERR; ES; ISR << 8 | the DSP select */
    uint32_t tcd_at_stall[2][8];          /* TCD0, TCD1 */
    uint32_t first_read[2][8];            /* each core's read descriptor 0 (the CPU's, kicked into TCD1) */
    uint32_t read_mem[2][3][8];           /* each core's read descriptors 1-3 in SDRAM */
    uint32_t sent_mem[2][2][8];           /* each core's send descriptors 1-2 in SDRAM */
};
volatile struct portcheck mw_stream_portcheck SEEN = {.magic = 0x50434b31u};
extern volatile uint32_t dl_phase, dl_c1_phase;
/* kind: the hook (0, 1, 3, 7; arg dl_phase << 12 | dl_c1_phase << 8 | the reads' phases << 4, << 0) or a start of the
 * channel's (16 core 0's send, 17 core 1's, 18 + core a read; arg its halfwords). The frames stop with it, so its last
 * entries are the stall's last events. */
static void mark(unsigned kind, unsigned arg)
{
    volatile struct portcheck *r = &mw_stream_portcheck;
    unsigned i = r->next & 63u, csr0 = CHANNEL(0)->csr, csr1 = CHANNEL(1)->csr;
    unsigned isr = (csr0 | csr1) & (ACTIVE | START) ? 0xffu : *(volatile uint16_t *)0x20000008u & 0xffu;
    r->ring[i].t = *(volatile uint32_t *)0xfc07c00cu;
    r->ring[i].what = kind << 24 | (*(volatile uint32_t *)0x46104d3eu & 0xffu) << 16 | (arg & 0xffffu);
    r->ring[i].csr = csr0 << 16 | csr1;
    r->ring[i].port = isr << 24 | (unsigned)*(volatile uint8_t *)0xfc0a400cu << 16 | *(volatile uint16_t *)0xfc044026u;
    r->next = r->next + 1u;
}
void mw_stream_port(unsigned hook)
{
    volatile struct portcheck *r = &mw_stream_portcheck;
    mark(hook, (dl_phase & 15u) << 12 | (dl_c1_phase & 15u) << 8 | (rphase[0] & 15u) << 4 | (rphase[1] & 15u));
    if ((CHANNEL(0)->csr | CHANNEL(1)->csr) & (ACTIVE | START)) return; /* a transfer runs: not between two */
    uint32_t isr = 0, elapsed = *(volatile uint32_t *)0xfc07c00cu - mw_frame_t0;
    r->checks = r->checks + 1u;
    for (unsigned i = 0; i < 64u; ++i) /* a few us for the DSP to take a send's last word */
        if (((isr = *(volatile uint16_t *)0x20000008u & 0xffu) & 5u) == 4u) return;
    if (hook == 7u && (isr & 5u) == 5u && elapsed > 300u * 132u) return; /* core 0's next frame word: a late chain */
    r->dirty = r->dirty + 1u;
    if (r->dirty > 1u) return;
    unsigned c = *(volatile uint8_t *)0xfc0a400cu & 1u;
    r->hook = hook, r->isr = isr, r->select = *(volatile uint8_t *)0xfc0a400cu, r->state = *(volatile uint32_t *)0x46104d3eu;
    r->elapsed = elapsed, r->frame = frame, r->phase = dl_phase, r->c1_phase = dl_c1_phase;
    r->chains = mw_stream_chains, r->sent = mw_stream_sent, r->reads = mw_stream_reads, r->refused = mw_stream_refused;
    r->lost = mw_stream_lost;
    for (unsigned k = 0; k < 2u; ++k) {
        const struct chain *ch = &chains[k][c];
        r->rphase[k] = rphase[k], r->flight[k] = flight[k], r->rflight[k] = rflight[k];
        for (unsigned i = 0; i < 8u; ++i) r->tcd[k][i] = ((volatile uint32_t *)CHANNEL(k))[i];
        r->used[k] = ch->used, r->words[k] = ch->words;
        for (unsigned j = 0; j < 32u && j < ch->used; ++j) r->d[k][j].at = ch->d[j].at, r->d[k][j].nbytes = ch->d[j].nbytes;
    }
    failed = 1u; /* no chain starts now; one open ends as it would (complete, account, the read's completion) */
}
static void stall(void)
{
    volatile struct portcheck *r = &mw_stream_portcheck;
    r->stalls = r->stalls + 1u;
    r->int_err = (uint32_t)*(volatile uint16_t *)0xfc044026u << 16 | *(volatile uint16_t *)0xfc04402eu;
    r->es = *(volatile uint32_t *)0xfc044004u;
    r->sisr = (*(volatile uint16_t *)0x20000008u & 0xffu) << 8 | *(volatile uint8_t *)0xfc0a400cu;
    for (unsigned k = 0; k < 2u; ++k)
        for (unsigned i = 0; i < 8u; ++i) {
            r->tcd_at_stall[k][i] = ((volatile uint32_t *)CHANNEL(k))[i];
            r->first_read[k][i] = ((const uint32_t *)&first[1][k])[i];
            for (unsigned j = 0; j < 3u; ++j)
                r->read_mem[k][j][i] = ((volatile uint32_t *)UNCACHED(&mw_stream_read_tcds[k][j + 1u]))[i];
            for (unsigned j = 0; j < 2u; ++j)
                r->sent_mem[k][j][i] = ((volatile uint32_t *)UNCACHED(&mw_stream_sent_tcds[k][j + 1u]))[i];
        }
}
/* dsp_programs.c, every UI tick: no hook for three ticks is no frames; keep the channels once a stop. */
void mw_stream_port_watch(void)
{
    static uint32_t seen, quiet;
    uint32_t n = mw_stream_portcheck.next;
    if (n != seen) seen = n, quiet = 0;
    else if (++quiet == 3u) stall();
}
#endif

#ifdef MW_STREAM_TEST
static const uint16_t final_in = 0x4002u; /* the test's stock CSR: a bandwidth setting and its interrupt */
void mw_stream_test_stock(void)
{
    channel[0].saddr = 0x40100000u, channel[0].attr = 0x0402u, channel[0].soff = 16, channel[0].nbytes = 64u;
    channel[0].daddr = 0x2000001cu, channel[0].doff = 0, channel[0].dlast = 0, channel[0].slast = 0;
    channel[0].citer = channel[0].biter = 0x8002u, channel[0].csr = (uint16_t)(final_in | DONE);
    channel[1].saddr = 0x2000001cu, channel[1].attr = 0x0204u, channel[1].soff = 0, channel[1].nbytes = 32u;
    channel[1].daddr = 0x40200000u, channel[1].doff = 16, channel[1].dlast = 0, channel[1].slast = 0;
    channel[1].citer = channel[1].biter = 0x8210u, channel[1].csr = (uint16_t)(INTMAJ | DONE);
}
int mw_stream_test_restored(unsigned ch)
{
    volatile struct tcd *t = &channel[ch];
    return t->attr == (ch ? 0x0204u : 0x0402u) && t->soff == (ch ? 0 : 16) && t->slast == 0 && t->doff == (ch ? 16 : 0) &&
           t->dlast == 0 && (ch ? t->saddr : t->daddr) == 0x2000001cu;
}
/* The chip's rules, as the MCF5445x reference manual states them: sizes 2, 4 or 16 bytes; addresses and NBYTES whole
 * transfers of both; the port side fixed; one minor loop, or (the copy way) minor loops linked to their own channel;
 * E_SG names a 32-byte aligned descriptor, which starts itself; only the last interrupts, with stock's CSR. CDNE must
 * have cleared DONE before a CSR with E_SG was written. Runs to the first descriptor that interrupts. */
int mw_stream_test_edma(unsigned ch, uint16_t *region)
{
    volatile struct tcd *t = &channel[ch];
    unsigned moved = 0, loaded = 0;
    if (go[ch]) { /* the scheduler's writes after the host command (stream_probe.py) */
        if (ch) t->daddr = mw_stream_go_daddr, t->nbytes = mw_stream_go_nbytes, t->citer = t->biter = mw_stream_go_iter;
        else t->citer = t->biter = mw_stream_go_citer;
        go[ch] = 0;
    }
    if ((t->csr & ESG) && cdne != ch) return -1;
    cdne = 0xff;
    for (;;) {
        unsigned s = 1u << (t->attr >> 8 & 7u), d = 1u << (t->attr & 7u);
        if ((t->attr >> 8 & 7u) == 3u || (t->attr & 7u) == 3u || s > 16u || d > 16u || t->attr & 0xf8f8u) return -1;
        mw_addr mem = ch ? t->daddr : t->saddr, port = ch ? t->saddr : t->daddr;
        int16_t moff = ch ? t->doff : t->soff, poff = ch ? t->soff : t->doff;
        unsigned msize = ch ? d : s;
        unsigned loops = t->citer & 0x8000u ? t->citer & 0x1ffu : t->citer; /* a minor-loop link only to itself */
        if (port != 0x2000001cu || poff || t->citer != t->biter || !loops || ((t->citer & 0x8000u) && (t->citer >> 9 & 15u) != ch) ||
            !t->nbytes || t->nbytes % s || t->nbytes % d || mem % msize || (moff && moff != (int16_t)msize) || (ch && s != 4u) ||
            (loaded && !(t->csr & START)))
            return -1;
        uint16_t *m = (uint16_t *)mem;
        for (unsigned i = 0; i < loops * t->nbytes / 2u; ++i, ++moved) {
            unsigned at = moff ? i : i % (msize / 2u);
            if (ch) m[at] = region[moved];
            else region[moved] = m[at];
        }
        if (!(t->csr & ESG)) {
            if ((t->csr & ~(START | DONE)) != (ch ? INTMAJ : final_in)) return -1; /* a start clears DONE */
            t->csr = (uint16_t)((t->csr & ~START) | DONE);
            return (int)moved;
        }
        if (t->csr & (INTMAJ | DONE) || t->dlast % 32u) return -1;
        const volatile struct tcd *next = (const volatile struct tcd *)t->dlast;
        t->saddr = next->saddr, t->attr = next->attr, t->soff = next->soff, t->nbytes = next->nbytes, t->slast = next->slast;
        t->daddr = next->daddr, t->citer = next->citer, t->doff = next->doff, t->dlast = next->dlast, t->biter = next->biter;
        t->csr = next->csr, loaded = 1;
    }
}
#endif
