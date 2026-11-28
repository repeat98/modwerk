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
#define CHUNK 160u     /* halfwords a descriptor moves at most: stock's longest minor loop is 336 bytes */
#define PARK 16u       /* the park descriptor's halfwords: 32 bytes, whole transfers of any size stock uses */
#define COLD __attribute__((cold, noinline)) /* off the frame's steady path: kept small */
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

static volatile struct mw_stream_lane lanes[MW_STREAM_LANES];
static volatile uint32_t frame, failed;
/* Each core's lanes in the order of their in-blocks and of their out-blocks (extents, masked). */
static volatile uint8_t by_in[2][MW_STREAM_LANES], by_out[2][MW_STREAM_LANES], held_n[2];
/* Each core's transfers (0, 1): a send or read open, B's phase and its frame. */
static volatile uint32_t flight[2], rphase[2], rflight[2], rframe[2];
static volatile uint32_t saved_saddr, saved_nbytes, rsaved_daddr[2], rsaved_nbytes[2];
static volatile uint16_t saved_citer, saved_biter, rsaved_citer[2], rsaved_biter[2];

/* The chains: [0 the send, 1 the read][core]. Descriptor 0 of each is written into the channel at the start (first[]);
 * 1 on lie in SDRAM, reached through the uncached alias only. shadow[] is what each holds, kept cached, so a frame
 * writes only what moved; inited counts the descriptors whose fixed fields are written. */
struct link { mw_addr at; uint32_t nbytes; uint16_t attr; int16_t off; };
struct chain { struct link d[TCDS_IN]; uint16_t used, inited, words, last; }; /* last: the one inited that interrupts */
static struct chain chains[2][2];
volatile struct tcd mw_stream_sent_tcds[2][TCDS_IN] __attribute__((aligned(32))); /* stream_probe.py check_link */
volatile struct tcd mw_stream_read_tcds[2][TCDS_OUT] __attribute__((aligned(32)));
static struct tcd first[2][2];
static struct tcd stock[2]; /* channel 0's and 1's own fields as stock leaves them, once seen[] */
static uint8_t seen[2];
static uint32_t edge[2][PARK / 2u] __attribute__((aligned(32))); /* [0] the zero gaps send, [1] the sink: lines of their own */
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
        for (unsigned i = 1; i < n; ++i) /* insertion sorts: eight lanes at most */
            for (unsigned j = i; j > 0; --j) {
                uint8_t a = by_in[c][j - 1], b = by_in[c][j], x = by_out[c][j - 1], y = by_out[c][j];
                if (lanes[a].in_at > lanes[b].in_at) by_in[c][j - 1] = b, by_in[c][j] = a;
                if (lanes[x].out_at > lanes[y].out_at) by_out[c][j - 1] = y, by_out[c][j] = x;
            }
        held_n[c] = (uint8_t)n;
    }
}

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

#ifndef MW_STREAM_TEST
void modwerk_machine_flush_data(uint32_t address, uint32_t length); /* runtime.c */
#endif
COLD int mw_stream_open(unsigned slot, const void *row, unsigned in_n, unsigned out_n)
{
#ifndef MW_STREAM_TEST
    static int pushed;
    if (!pushed) { /* no dirty line from the boot's bss clear may land on a descriptor later */
        modwerk_machine_flush_data((uint32_t)(uintptr_t)mw_stream_sent_tcds, sizeof mw_stream_sent_tcds);
        modwerk_machine_flush_data((uint32_t)(uintptr_t)mw_stream_read_tcds, sizeof mw_stream_read_tcds);
        pushed = 1;
    }
#endif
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
 * does, so a removal is never seen half-way (machine_registry.c's rule). */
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
/* Every lane of core c still has its module: else its chain, which names the module's memory, waits for the check to
 * name the zero and the sink instead. shortcut: a transfer already running when a module goes ends within about
 * 50 us, and the loader frees module memory only at a later install's reclaim (ms on); make the loader wait for the
 * channel if a module's memory is ever reused sooner. */
static __attribute__((noinline)) int held(unsigned c)
{
    for (unsigned j = 0; j < held_n[c]; ++j)
        if (!contributed(lanes[by_in[c][j]].row)) return 0;
    return 1;
}

/* ---- the chains ---- */

struct build { struct chain *ch; volatile struct tcd *mem; unsigned dir, c, most; uint32_t words, over; unsigned j; };

static volatile struct tcd *slot_of(const struct build *b, unsigned j)
{
    return (volatile struct tcd *)UNCACHED(&b->mem[j]);
}
static uint16_t link_csr(unsigned dir) { return (uint16_t)((stock[dir].csr & BWC) | ESG); }
static uint16_t final_csr(unsigned dir) { return dir ? INTMAJ : (uint16_t)(stock[0].csr & ~(DONE | ACTIVE | START | ESG)); }

/* The next descriptor moves nbytes (| OWN for the base's own) at SDRAM address at, with attr and its SDRAM-side offset.
 * Descriptor 0 is the channel's (first[], cached): its CSR links on, as every chain ends with the park; the start sets
 * START. */
static COLD void put(struct build *b, mw_addr at, uint32_t nbytes, uint16_t attr, int16_t off)
{
    struct chain *ch = b->ch;
    unsigned j = b->j++;
    struct link *d = &ch->d[j];
    if (!j) {
        struct tcd *f = &first[b->dir][b->c];
        const struct tcd *s = &stock[b->dir];
        if (b->dir) f->saddr = s->saddr, f->soff = 0, f->daddr = at, f->doff = off;
        else f->daddr = s->daddr, f->doff = 0, f->saddr = at, f->soff = off;
        f->nbytes = nbytes & ~OWN, f->attr = attr, f->slast = 0, f->citer = 1, f->biter = 1;
        f->dlast = UNCACHED(&b->mem[1]), f->csr = link_csr(b->dir);
        d->at = at, d->nbytes = nbytes, d->attr = attr, d->off = off;
        return;
    }
    volatile struct tcd *t = slot_of(b, j);
    if (j >= ch->inited) { /* its fixed fields, once: the port, one minor loop, the next descriptor, a link */
        const struct tcd *s = &stock[b->dir];
        if (b->dir) t->saddr = s->saddr, t->soff = 0;
        else t->daddr = s->daddr, t->doff = 0;
        t->slast = 0, t->citer = 1, t->biter = 1, t->dlast = UNCACHED(&b->mem[j + 1u]);
        t->csr = (uint16_t)(link_csr(b->dir) | START);
        d->at = ~(mw_addr)0, d->nbytes = 0, d->attr = 0, d->off = -1;
        ch->inited = (uint16_t)(j + 1u);
    }
    if (d->at != at) {
        if (b->dir) t->daddr = at;
        else t->saddr = at;
        d->at = at;
    }
    if (d->nbytes != nbytes) t->nbytes = nbytes & ~OWN, d->nbytes = nbytes;
    if (d->attr != attr || d->off != off) {
        t->attr = d->attr = attr;
        if (b->dir) t->doff = off;
        else t->soff = off;
        d->off = off;
    }
}

/* n halfwords from the zero (send) or into the sink (read). A chain past its descriptors (a module naming more pieces
 * than its room) is given up for the frame: nothing is sent or read. */
static COLD void gap(struct build *b, uint32_t n)
{
    for (b->words += n; n; ) {
        uint32_t m = n > CHUNK ? CHUNK : n;
        if (b->j + 2u >= b->most) { b->over = 1; return; } /* the park needs the last */
        put(b, UNCACHED(edge[b->dir]), 2u * m | OWN, b->dir ? 0x0202u : 0x0101u, 0), n -= m;
    }
}

/* A run of n halfwords at SDRAM address at, in descriptors of at most CHUNK; each moves 16-byte bursts where its address
 * and size allow, else longwords, else halfwords, and the port side longwords (two words, as stock's) where the size
 * allows. */
static COLD void run(struct build *b, mw_addr at, uint32_t n)
{
    for (b->words += n; n; ) {
        uint32_t m = n > CHUNK ? CHUNK : n, bytes = 2u * m;
        if (b->j + 2u >= b->most) { b->over = 1; return; }
        unsigned low = (unsigned)((at | bytes) & 15u), size = !low ? 4u : low & 3u ? 1u : 2u;
        int16_t step = (int16_t)(size == 4u ? 16 : 2 * (int)size);
        uint16_t attr = b->dir ? (uint16_t)(0x0200u | size) : (uint16_t)(size << 8 | (bytes & 3u ? 1u : 2u));
        put(b, at, bytes, attr, step);
        at += bytes, n -= m;
    }
}

/* A lane's pieces at word `at` of its core's region, at most `most` halfwords; a piece the eDMA cannot take ends them.
 * Steady state, first: a piece that lands on a descriptor of the frame before's shape (a run of its size whose address
 * has the same low four bits, so the same attributes; not a gap's or the park's, which are the base's own) writes its
 * address alone, if it moved. */
static void lane(struct build *b, unsigned at, unsigned most, const struct modwerk_stream_piece *p, unsigned np)
{
    struct chain *ch = b->ch;
    if (b->words < at) gap(b, at - b->words);
    const struct modwerk_stream_piece *end = p + np;
    const unsigned field = b->dir ? offsetof(struct tcd, daddr) : offsetof(struct tcd, saddr); /* the SDRAM side's */
    while (p < end && p->n && most && !b->over) {
        unsigned j = b->j, limit = ch->inited < b->most - 2u ? ch->inited : b->most - 2u; /* the steady run's room */
        struct link *d = &ch->d[j];
        volatile char *ta = (volatile char *)slot_of(b, j) + field;
        uint32_t words = b->words, n = 0;
        mw_addr a = 0;
        for (; p < end && j < limit; ++p, ++j, ++d, ta += sizeof(struct tcd)) {
            a = (mw_addr)p->at, n = p->n > most ? most : p->n;
            if (d->nbytes != 2u * n || (d->at ^ a) & 15u || !RAM(a, 2u * n)) break; /* a run's: 0 < n <= CHUNK */
            if (d->at != a) /* descriptor 0 lives in first[] */
                *(volatile mw_addr *)(j ? ta : (volatile char *)&first[b->dir][b->c] + field) = a, d->at = a;
            words += n, most -= n;
        }
        b->j = j, b->words = words;
        if (p == end || !p->n || !most) break;

        a = (mw_addr)p->at, n = p->n > most ? most : p->n;
        uint32_t bad = b->dir ? (uint32_t)(a & 3u) | (n & 1u) : (uint32_t)(a & 1u);
        if (bad || !n || !RAM(a, 2u * n)) break;
        run(b, a, n), most -= n, ++p;
    }
}

/* The park moves to descriptor j: the one before it links on again, the new one ends as stock's. */
static COLD void park(struct build *b, unsigned j)
{
    struct chain *ch = b->ch;
    const struct tcd *s = &stock[b->dir];
    put(b, UNCACHED(edge[b->dir]), 2u * PARK | OWN, s->attr, b->dir ? s->doff : s->soff);
    if (ch->last) {
        volatile struct tcd *t = slot_of(b, ch->last);
        t->slast = 0, t->dlast = UNCACHED(&b->mem[ch->last + 1u]), t->csr = (uint16_t)(link_csr(b->dir) | START);
    }
    volatile struct tcd *t = slot_of(b, j);
    t->slast = s->slast, t->dlast = s->dlast, t->csr = (uint16_t)(final_csr(b->dir) | START);
    ch->last = (uint16_t)j;
}

/* The chain is whole: the park ends it (where it was the frame before, it is as it was). Every descriptor inited but
 * the park links on, so only the park's moves change a CSR. */
static void finish(struct build *b)
{
    struct chain *ch = b->ch;
    if (!b->j && !ch->used) return; /* a core with nothing to move, as the frame before */
    if (b->over) b->j = 0, mw_stream_refused = mw_stream_refused + 1u; /* given up for the frame */
    if (b->j) {
        if (b->j == ch->last) ++b->j;
        else park(b, b->j);
        b->words += PARK;
    }
    unsigned n = b->j;
    ch->used = (uint16_t)n, ch->words = (uint16_t)b->words;
    if (b->dir) *(b->c ? &mw_stream_read_count1 : &mw_stream_read_count) = (uint16_t)(b->words - 1u);
}

/* The channel holds stock's own fields: keep the ones stock never rewrites (once). */
COLD static void see(unsigned ch)
{
    volatile struct tcd *t = CHANNEL(ch);
    stock[ch].saddr = t->saddr, stock[ch].attr = t->attr, stock[ch].soff = t->soff, stock[ch].slast = t->slast;
    stock[ch].daddr = t->daddr, stock[ch].doff = t->doff, stock[ch].dlast = t->dlast, stock[ch].csr = t->csr;
    seen[ch] = 1;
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
/* Descriptor 0 into the channel, CSR last (E_SG once DONE is clear); the start is the caller's. */
static __attribute__((noinline)) void load(unsigned ch, const struct tcd *d)
{
    volatile struct tcd *t = CHANNEL(ch);
    CDNE = (uint8_t)ch;
#ifdef MW_STREAM_TEST
    t->saddr = d->saddr, t->attr = d->attr, t->soff = d->soff, t->nbytes = d->nbytes, t->slast = d->slast;
    t->daddr = d->daddr, t->citer = d->citer, t->doff = d->doff, t->dlast = d->dlast, t->biter = d->biter, t->csr = d->csr;
#else
    volatile uint32_t *to = (volatile uint32_t *)t;
    const uint32_t *from = (const uint32_t *)d;
    for (unsigned i = 0; i < 8u; ++i) to[i] = from[i];
#endif
}

/* State 7's first visit, or USB AUDIO IN's block's completion: core 0's send chain, started but for the SSRT; its
 * halfwords, 0 none. TCD0's four that stock rewrites are kept for account(). */
unsigned mw_stream_block(void)
{
    volatile struct tcd *t = CHANNEL(0);
    if (!seen[0]) see(0);
    if (!chains[0][0].used || failed || !held(0)) return 0;
    if (flight[0]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    saved_saddr = (uint32_t)t->saddr, saved_nbytes = t->nbytes, saved_citer = t->citer, saved_biter = t->biter;
    load(0, &first[0][0]);
    flight[0] = 1u;
    mw_stream_sent = mw_stream_sent + 1u;
    return chains[0][0].words;
}

/* The chain is done, parked in stock's own fields: the loader's packet or dl_complete find channel 0 as stock left it. */
void mw_stream_complete(void) { if (flight[0]) flight[0] = flight[0] | 4u; }

/* dl_complete, every frame, right before the unmask: TCD0's four as they were before the chain (stock's, or USB AUDIO
 * IN's block's beside it; stock's state 1 rewrites all four before anything reads them). */
void mw_stream_account(void)
{
    if (!flight[0]) return;
    volatile struct tcd *t = CHANNEL(0);
    t->saddr = (mw_addr)saved_saddr, t->nbytes = saved_nbytes, t->citer = saved_citer, t->biter = saved_biter;
    flight[0] = 0;
}

/* State 3, once the loader's packet to core 1 is done or there is none: core 1's send chain, 0 none. No save of the
 * four: stock's state 3 writes them before its own transfer; complete1 puts back the rest. */
unsigned mw_stream_block1(void)
{
    if (!seen[0]) see(0);
    if (!chains[0][1].used || failed || !held(1)) return 0;
    if (flight[1]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    load(0, &first[0][1]);
    flight[1] = 1u;
    mw_stream_sent = mw_stream_sent + 1u;
    return chains[0][1].words;
}

void mw_stream_complete1(void) { flight[1] = 0; }

/* B's read on core c, each visit of its state (core 0: stock's state 0; core 1: state 1): 1 read the out-region now
 * (TCD1's four saved, the chain loaded), 2 the read's completion (TCD1 as stock left it), 0 go on. */
static unsigned read_on(unsigned c)
{
#ifdef MW_STREAM_TEST
    uint32_t t0 = frame;
#else
    uint32_t t0 = mw_frame_t0;
#endif
    volatile struct tcd *t = CHANNEL(1);
    if (rphase[c]) {
        rphase[c] = 0;
        if (rframe[c] == t0) { /* parked: stock's fields but the four */
            CINT = 1u;
            t->daddr = (mw_addr)rsaved_daddr[c], t->nbytes = rsaved_nbytes[c], t->citer = rsaved_citer[c], t->biter = rsaved_biter[c];
            rflight[c] = rflight[c] | 4u;
            mw_stream_reads = mw_stream_reads + 1u;
            return 2u;
        }
        mw_stream_lost = mw_stream_lost + 1u, rflight[c] = 0; /* the frame began again with the read open: maybe not parked */
        t->csr = (uint16_t)(t->csr & ~ESG);
        restore(1);
        t->daddr = (mw_addr)rsaved_daddr[c], t->nbytes = rsaved_nbytes[c], t->citer = rsaved_citer[c], t->biter = rsaved_biter[c];
    }
    if (!seen[1]) see(1);
    if (!chains[1][c].used || failed || !held(c)) return 0;
    if (rflight[c]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    rsaved_daddr[c] = (uint32_t)t->daddr, rsaved_nbytes[c] = t->nbytes, rsaved_citer[c] = t->citer, rsaved_biter[c] = t->biter;
    load(1, &first[1][c]);
    rframe[c] = t0, rphase[c] = 1u, rflight[c] = 1u;
    return 1u;
}

unsigned mw_stream_read(void) { return read_on(0); }
unsigned mw_stream_read1(void) { return read_on(1); }

/* After state 7's unmask, every frame: each lane's take() on the out-block state 0 read, then its fill(), which names
 * the next pieces; each core's chains follow them; the count moves on. */
/* Core c's lanes: take(), fill(), then its two chains. */
static void __attribute__((noinline)) check(unsigned c, uint32_t k0, uint32_t read)
{
    struct build in = {&chains[0][c], mw_stream_sent_tcds[c], 0, c, TCDS_IN, 0, 0, 0};
    struct build out = {&chains[1][c], mw_stream_read_tcds[c], 1, c, TCDS_OUT, 0, 0, 0};
    for (unsigned j = 0; j < held_n[c]; ++j) {
        unsigned k = by_in[c][j];
        volatile struct mw_stream_lane *l = &lanes[k];
        const struct modwerk_dsp_effect *e = (const struct modwerk_dsp_effect *)l->row;
        pieces_in[0].n = pieces_out[k][0].n = 0;
        if (!contributed(e)) { mw_stream_skipped = mw_stream_skipped + 1u; continue; } /* its words: the zero, the sink */
        if (read && l->out_n && e->take && (int32_t)(k0 - 1u - l->live_from) >= 0) e->take(l->slot, k0 - 1u);
        if (e->fill) e->fill(l->slot, k0 + 2u, pieces_in, pieces_out[k]);
        if (l->in_n && seen[0]) lane(&in, l->in_at, l->in_n, pieces_in, MODWERK_DSP_STREAM_PIECES_IN);
    }
    for (unsigned j = 0; j < held_n[c] && seen[1]; ++j) {
        unsigned k = by_out[c][j];
        if (lanes[k].out_n) lane(&out, lanes[k].out_at, lanes[k].out_n, pieces_out[k], MODWERK_DSP_STREAM_PIECES_OUT);
    }
    finish(&in), finish(&out);
}
void mw_stream_check(void)
{
    uint32_t k0 = frame, read0 = rflight[0] & 4u, read1 = rflight[1] & 4u;
    rflight[0] = rflight[1] = 0;
    mw_stream_chains = mw_stream_chains + 1u;
    if (!failed) check(0, k0, read0);
    if (!failed) check(1, k0, read1);
    frame = k0 + 1u;
}

/* dsp.c's recovery after an eDMA error on core's send: the halfwords of the descriptors after the one channel 0 holds
 * (its own are the recovery's), which the core's host command promised too. */
COLD uint32_t mw_stream_left(unsigned core)
{
    const struct chain *ch = &chains[0][core & 1u];
    volatile struct tcd *t = CHANNEL(0);
    unsigned j = ch->used;
    uint32_t n = 0;
    if (t->csr & ESG) j = (unsigned)((t->dlast - UNCACHED(&mw_stream_sent_tcds[core & 1u][0])) / sizeof(struct tcd));
    for (; j < ch->used; ++j) n += (ch->d[j].nbytes & ~OWN) / 2u;
    return n;
}

/* dsp.c's recovery gave the frame chain up: send and read no more. */
COLD void mw_stream_dma_failed(void)
{
    failed = 1u, flight[0] = flight[1] = 0;
    if (seen[0]) restore(0);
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
 * transfers of both; the port side fixed; one minor loop; E_SG names a 32-byte aligned descriptor, which starts itself;
 * only the last interrupts, with stock's CSR. CDNE must have cleared DONE before a CSR with E_SG was written. */
int mw_stream_test_edma(unsigned ch, uint16_t *region)
{
    volatile struct tcd *t = &channel[ch];
    unsigned moved = 0, loaded = 0;
    if (cdne != ch) return -1;
    cdne = 0xff;
    for (;;) {
        unsigned s = 1u << (t->attr >> 8 & 7u), d = 1u << (t->attr & 7u);
        if ((t->attr >> 8 & 7u) == 3u || (t->attr & 7u) == 3u || s > 16u || d > 16u || t->attr & 0xf8f8u) return -1;
        mw_addr mem = ch ? t->daddr : t->saddr, port = ch ? t->saddr : t->daddr;
        int16_t moff = ch ? t->doff : t->soff, poff = ch ? t->soff : t->doff;
        unsigned msize = ch ? d : s;
        if (port != 0x2000001cu || poff || t->citer != 1u || t->biter != 1u || !t->nbytes || t->nbytes % s || t->nbytes % d ||
            mem % msize || (moff && moff != (int16_t)msize) || (ch && s != 4u) || (loaded && !(t->csr & START)))
            return -1;
        uint16_t *m = (uint16_t *)mem;
        for (unsigned i = 0; i < t->nbytes / 2u; ++i, ++moved) {
            unsigned at = moff ? i : i % (msize / 2u);
            if (ch) m[at] = region[moved];
            else region[moved] = m[at];
        }
        if (!(t->csr & ESG)) {
            if ((t->csr & ~START) != (ch ? INTMAJ : final_in)) return -1;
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
