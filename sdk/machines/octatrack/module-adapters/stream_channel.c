/* SPDX-License-Identifier: GPL-3.0-or-later
 * The stream channel, its frame side (build_core.py --stream-channel, in the beta base beside USB AUDIO IN).
 * Probes A and B carry the blocks of the slots that stream (events.json ot_dsp_effects stream_in, stream_out) instead
 * of a pattern: every frame, state 7 sends the in-region X:$x1be0.. of the next bank to core 0 (probe A's path) and
 * state 0 reads the out-region X:$x1840.. that core 0 wrote in the bank before (probe B's path); after state 7's unmask
 * each lane's take() gets the blocks just read and its fill() writes the next ones. Beside USB AUDIO IN, state 7 sends its
 * block first and this one at its completion (stream_probe.py scheduler). dsp_programs.c opens and closes
 * the lanes on the UI tick and names their blocks in the slot records only once they are filled.
 * Core 1 the same way at the times stock talks to it (dsp_core1.s): its in-region goes at state 3, right after the
 * loader's packet to core 1, and its out-region is read at state 1's entry, right after stock's own pull from core 1.
 * Core 1's lanes are built and host-tested only: no unit has run them yet (26 November 2026).
 *
 * Frames: the chain's count `frame` k. At chain k state 0 reads what the DSP wrote in frame k - 1; state 7 sends what
 * the DSP reads in frame k + 1, filled at chain k - 1's end. So at chain k's end take(k - 1) runs, then fill(k + 2):
 * fill(f) has every out-block up to f - 3 (MODWERK_DSP_STREAM_LAG).
 *
 * Every block is two, by the chain's parity: chain k reads into rx[k & 1] and sends tx[k & 1] (dsp_hooks.s, dsp_core1.s
 * add mw_stream_*_off to the first). A deferred record's lane (MODWERK_DSP_EFFECT_ABI_DEFERRED) does no work in the
 * chain: its fill and take ran there at IPL 6, inside the frame interrupt's time whenever state 7 came while it
 * rendered (the longest frame the guard judges). Chain k's check only posts job k; mw_stream_work runs it at the frame
 * interrupt's exit (machine_registry.s, after the guard's clock stops and stock cleared its busy word) with the mask
 * lowered to IPL 4, so the next frame interrupt and its transfers come between: take(k - 1) from rx[k & 1], fill(k + 3)
 * into tx[k & 1], which chain k + 2 sends. fill(f) has every out-block up to f - 4 (MODWERK_DSP_STREAM_LAG_DEFERRED),
 * and the job has until chain k + 2 (state 0 reuses rx[k & 1], state 7 sends tx[k & 1]); a send whose job had not
 * finished is counted (mw_stream_late), and jobs a frame interrupt held off for two chains are dropped, oldest first
 * (mw_stream_behind). */
#include <stdint.h>
#include "stream_channel.h"
#include "modwerk_events.h"
#ifndef MW_STREAM_TEST
#include "loader.h"
#endif

#ifdef MW_STREAM_TEST
/* The host test's eDMA: TCD0 and TCD1 as plain words, so the saves and restores run as on the unit. */
static volatile uint32_t tcd32[3];
static volatile uint16_t tcd16[4];
static volatile uint8_t cint;
#define TCD0_SADDR tcd32[0]
#define TCD0_NBYTES tcd32[1]
#define TCD1_NBYTES tcd32[1]
#define TCD1_DADDR tcd32[2]
#define TCD0_CITER tcd16[0]
#define TCD0_BITER tcd16[1]
#define TCD1_CITER tcd16[2]
#define TCD1_BITER tcd16[3]
#define CINT cint
#else
#define DTCN3 (*(volatile uint32_t *)0xfc07c00cu)
#define TCD0_SADDR (*(volatile uint32_t *)0xfc045000u)
#define TCD0_NBYTES (*(volatile uint32_t *)0xfc045008u)
#define TCD0_CITER (*(volatile uint16_t *)0xfc045014u)
#define TCD0_BITER (*(volatile uint16_t *)0xfc04501cu)
#define TCD1_NBYTES (*(volatile uint32_t *)0xfc045028u)
#define TCD1_DADDR (*(volatile uint32_t *)0xfc045030u)
#define TCD1_CITER (*(volatile uint16_t *)0xfc045034u)
#define TCD1_BITER (*(volatile uint16_t *)0xfc04503cu)
#define CINT (*(volatile uint8_t *)0xfc04401cu)
extern volatile uint32_t mw_frame_t0; /* machine_registry.c: DTCN3 at the frame interrupt's entry */
#define UNCACHED(p) ((uintptr_t)(p) + 0x08000000u)
#endif

volatile uint16_t mw_stream_tx[2][MW_STREAM_IN_WORDS] __attribute__((aligned(16)));  /* TCD0's 16-byte bursts */
volatile uint16_t mw_stream_rx[2][MW_STREAM_OUT_WORDS] __attribute__((aligned(16))); /* TCD1's */
volatile uint32_t mw_stream_tx_off, mw_stream_rx_off, mw_stream_tx1_off, mw_stream_rx1_off; /* the asm's: this chain's
                                                                                               * block of the two, bytes */
volatile uint32_t mw_stream_started, mw_stream_read_started; /* dsp_hooks.s: DTCN3 as each transfer starts */
volatile uint8_t mw_stream_pin_start;                        /* dsp_hooks.s: the EPORT pins as A starts */
volatile uint16_t mw_stream_read_count, mw_stream_read_iter; /* dsp_hooks.s: B's count - 1 and its CITER/BITER */
volatile uint16_t mw_stream_tx1[2][MW_STREAM_IN1_WORDS] __attribute__((aligned(16))); /* core 1's, dsp_core1.s */
volatile uint16_t mw_stream_rx1[2][MW_STREAM_OUT_WORDS] __attribute__((aligned(16)));
volatile uint16_t mw_stream_read_count1, mw_stream_read_iter1;
/* Diagnostics, never an ABI, in initialized data so a development base's MEM reaches them: chains, blocks sent, read,
 * transfers refused (one still open), reads lost to a frame that began again, fills and takes skipped because the
 * slot's record was gone. */
#ifdef __m68k__
#define SEEN __attribute__((section(".data")))
#else
#define SEEN
#endif
volatile uint32_t mw_stream_chains SEEN, mw_stream_sent SEEN, mw_stream_reads SEEN, mw_stream_refused SEEN,
    mw_stream_lost SEEN, mw_stream_skipped SEEN, mw_stream_jobs SEEN, mw_stream_late SEEN, mw_stream_behind SEEN;

static volatile struct mw_stream_lane lanes[MW_STREAM_LANES];
static volatile uint32_t frame, failed;
/* The deferred lanes' jobs: chains below job_due are posted, below job_done done; job_read: each core's read completed
 * in chain k (bit core of [k & 1]); deferred: deferred lanes open; working: a job runs (a nested frame's exit starts
 * none). */
static volatile uint32_t job_due, job_done, deferred, working;
static volatile uint8_t job_read[2];
/* Each core's transfers (0, 1): A's minor loops and B's words, a send or read open, B's phase and its frame. */
static volatile uint32_t in_loops[2], out_words[2], flight[2], rphase[2], rflight[2], rframe[2];
static volatile uint32_t saved_saddr, saved_nbytes, rsaved_daddr[2], rsaved_nbytes[2];
static volatile uint16_t saved_citer, saved_biter, rsaved_citer[2], rsaved_biter[2];

uint32_t mw_stream_frame(void) { return frame; }

static unsigned core_of(unsigned slot) { return (slot & 7u) < 4u ? 1u : 0u; } /* T1-T4 core 1, T5-T8 core 0 */

/* UI task, masked: a lane's place and extent; each core's transfers cover its open lanes. */
static void extents(void)
{
    unsigned in[2] = {0, 0}, out[2] = {0, 0};
    for (unsigned k = 0; k < MW_STREAM_LANES; ++k) {
        unsigned c = core_of(lanes[k].slot);
        if (!lanes[k].open) continue;
        unsigned i = lanes[k].use & 0xffffu, o = lanes[k].use >> 16;
        if (i > lanes[k].in_n) i = lanes[k].in_n;
        if (o > lanes[k].out_n) o = lanes[k].out_n;
        if (i && lanes[k].in_at + i > in[c]) in[c] = lanes[k].in_at + i;
        if (o && lanes[k].out_at + o > out[c]) out[c] = lanes[k].out_at + o;
    }
    for (unsigned c = 0; c < 2u; ++c) {
        in_loops[c] = (in[c] + 31u) / 32u;        /* A: 64-byte minor loops */
        out_words[c] = (out[c] + 15u) & ~15u;     /* B: 32-byte ones */
    }
    mw_stream_read_count = (uint16_t)(out_words[0] ? out_words[0] - 1u : 0u);
    mw_stream_read_iter = (uint16_t)(0x8200u + out_words[0] / 16u); /* each minor loop links to the next, as stock's */
    mw_stream_read_count1 = (uint16_t)(out_words[1] ? out_words[1] - 1u : 0u);
    mw_stream_read_iter1 = (uint16_t)(0x8200u + out_words[1] / 16u);
}

/* The first fit of n words in [0, room) past every open lane's span on core c in that region (in: 0, out: 1). */
static int fit(unsigned c, unsigned which, unsigned n, unsigned room)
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

int mw_stream_open(unsigned slot, const void *row, unsigned in_n, unsigned out_n)
{
    if (slot >= 16u || in_n > MW_STREAM_IN_MOST || out_n > MW_STREAM_OUT_MOST || !(in_n | out_n) || failed) return -1;
    unsigned k = 0, c = core_of(slot), in_total = in_n, out_total = out_n;
    for (unsigned j = 0; j < MW_STREAM_LANES; ++j) /* both cores' blocks share the one frame interrupt */
        if (lanes[j].open) in_total += lanes[j].in_n, out_total += lanes[j].out_n;
    if (in_total > MW_STREAM_IN_MOST || out_total > MW_STREAM_OUT_MOST) return -1;
    while (k < MW_STREAM_LANES && lanes[k].open) ++k;
    int in = in_n ? fit(c, 0, in_n, c ? MW_STREAM_IN1_WORDS : MW_STREAM_IN_WORDS) : 0;
    int out = out_n ? fit(c, 1, out_n, MW_STREAM_OUT_WORDS) : 0;
    if (k == MW_STREAM_LANES || in < 0 || out < 0) return -1;
    uint32_t sr = modwerk_machine_mask();
    lanes[k].row = row, lanes[k].slot = (uint8_t)slot, lanes[k].in_at = (uint16_t)in, lanes[k].in_n = (uint16_t)in_n;
    lanes[k].out_at = (uint16_t)out, lanes[k].out_n = (uint16_t)out_n, lanes[k].since = frame, lanes[k].open = 1;
    lanes[k].use = in_n | out_n << 16;
    lanes[k].deferred = ((const struct modwerk_dsp_effect *)row)->abi == MODWERK_DSP_EFFECT_ABI_DEFERRED;
    if (lanes[k].deferred && !deferred++) job_done = job_due = frame; /* the first: its jobs start at the next chain */
    mw_stream_live((int)k, 0);
    extents();
    modwerk_machine_unmask(sr);
    return (int)k;
}

/* The slot's record names lane k's blocks now (its op 12 answered): out-blocks from the next frame on are its DSP's;
 * or (on 0) it is about to name them no more: take() stops at once, fill() runs on until the lane closes. */
void mw_stream_live(int k, int on)
{
    if (k >= 0 && k < (int)MW_STREAM_LANES) lanes[k].live_from = frame + (on ? 1u : 0x40000000u);
}

int mw_stream_use(int k, uint32_t u)
{
    uint32_t was = lanes[k].use;
    if (u == was) return 0;
    uint32_t sr = modwerk_machine_mask();
    lanes[k].use = u;
    extents();
    modwerk_machine_unmask(sr);
    return (u & 0xffffu) > (was & 0xffffu) || u >> 16 > was >> 16;
}

unsigned mw_stream_room(unsigned *in, unsigned *out)
{
    *in = MW_STREAM_IN_MOST, *out = MW_STREAM_OUT_MOST;
    return failed ? 0u : MW_STREAM_LANES;
}

void mw_stream_close(int k)
{
    if (k < 0 || k >= (int)MW_STREAM_LANES) return;
    uint32_t sr = modwerk_machine_mask();
    if (lanes[k].open && lanes[k].deferred) deferred = deferred - 1u;
    lanes[k].open = 0, lanes[k].row = 0, lanes[k].deferred = 0;
    extents();
    modwerk_machine_unmask(sr);
}

/* Lane k's blocks' offsets in a host bank (0 for a direction it does not use), once its first fill has been sent: the
 * frame after the next chain's state 7 (a deferred lane's, a chain later). */
int mw_stream_ready(int k, uint32_t *in_offset, uint32_t *out_offset)
{
    if (k < 0 || k >= (int)MW_STREAM_LANES || !lanes[k].open || frame - lanes[k].since < 3u + lanes[k].deferred) return 0;
    *in_offset = lanes[k].in_n ? MW_STREAM_IN_REGION + lanes[k].in_at : 0u;
    *out_offset = lanes[k].out_n ? MW_STREAM_OUT_REGION + lanes[k].out_at : 0u;
    return 1;
}

/* A send of chain k's tx[k & 1]: its deferred lanes' words are job k - 2's. */
static void late_check(void)
{
    if (deferred && (int32_t)(job_done - (frame - 1u)) < 0) mw_stream_late = mw_stream_late + 1u;
}

/* State 7's first visit: core 0's in-region's 64-byte minor loops to send now, TCD0 saved; 0 none. */
unsigned mw_stream_block(void)
{
    unsigned loops = in_loops[0];
    if (!loops || failed) return 0;
    if (flight[0]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    late_check();
    saved_saddr = TCD0_SADDR, saved_nbytes = TCD0_NBYTES, saved_citer = TCD0_CITER, saved_biter = TCD0_BITER;
    flight[0] = 1u;
    mw_stream_sent = mw_stream_sent + 1u;
    return loops;
}

void mw_stream_complete(void) { if (flight[0]) flight[0] = flight[0] | 4u; }

/* dl_complete, every frame, right before the unmask: TCD0 as it was before the block (stock's, or USB AUDIO IN's block's
 * beside it; stock's state 1 rewrites all four before anything reads them). */
void mw_stream_account(void)
{
    if (!flight[0]) return;
    TCD0_SADDR = saved_saddr, TCD0_NBYTES = saved_nbytes, TCD0_CITER = saved_citer, TCD0_BITER = saved_biter;
    flight[0] = 0;
}

/* State 3, once the loader's packet to core 1 is done or there is none: core 1's in-region's minor loops, 0 none. No
 * save: stock's state 3 writes all of TCD0 that the block does before its own transfer. */
unsigned mw_stream_block1(void)
{
    unsigned loops = in_loops[1];
    if (!loops || failed) return 0;
    if (flight[1]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    late_check();
    flight[1] = 1u;
    mw_stream_sent = mw_stream_sent + 1u;
    return loops;
}

void mw_stream_complete1(void) { flight[1] = 0; }

/* B's read on core c, each visit of its state (core 0: stock's state 0; core 1: state 1): 1 read the out-region now
 * (TCD1 saved), 2 the read's completion (TCD1 back), 0 go on. */
static unsigned read_on(unsigned c)
{
#ifdef MW_STREAM_TEST
    uint32_t t0 = frame;
#else
    uint32_t t0 = mw_frame_t0;
#endif
    if (rphase[c]) {
        rphase[c] = 0;
        if (rframe[c] == t0) {
            CINT = 1u;
            TCD1_DADDR = rsaved_daddr[c], TCD1_NBYTES = rsaved_nbytes[c], TCD1_CITER = rsaved_citer[c], TCD1_BITER = rsaved_biter[c];
            rflight[c] = rflight[c] | 4u;
            mw_stream_reads = mw_stream_reads + 1u;
            return 2u;
        }
        mw_stream_lost = mw_stream_lost + 1u, rflight[c] = 0; /* the frame began again with the read open */
    }
    if (!out_words[c] || failed) return 0;
    if (rflight[c]) { mw_stream_refused = mw_stream_refused + 1u; return 0; }
    rsaved_daddr[c] = TCD1_DADDR, rsaved_nbytes[c] = TCD1_NBYTES, rsaved_citer[c] = TCD1_CITER, rsaved_biter[c] = TCD1_BITER;
    rframe[c] = t0, rphase[c] = 1u, rflight[c] = 1u;
    return 1u;
}

unsigned mw_stream_read(void) { return read_on(0); }
unsigned mw_stream_read1(void) { return read_on(1); }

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

/* Core c's block of the two for a chain of parity odd, through the uncached alias. */
static volatile uint16_t *block_at(volatile void *two, uint32_t row, unsigned odd)
{
#ifdef MW_STREAM_TEST
    return (volatile uint16_t *)((uintptr_t)two + odd * row);
#else
    return (volatile uint16_t *)(UNCACHED(two) + odd * row);
#endif
}
#define TX(c, odd) ((c) ? block_at(mw_stream_tx1, sizeof mw_stream_tx1[0], odd) : block_at(mw_stream_tx, sizeof mw_stream_tx[0], odd))
#define RX(c, odd) block_at((c) ? (volatile void *)mw_stream_rx1 : (volatile void *)mw_stream_rx, sizeof mw_stream_rx[0], odd)

/* After state 7's unmask, every frame: each lane's take() on the out-blocks state 0 read, then its fill() of the next
 * in-blocks (a deferred lane's: job k, posted here); the count moves on, and the blocks the next chain uses with it. */
void mw_stream_check(void)
{
    uint32_t k0 = frame, read[2] = {rflight[0] & 4u, rflight[1] & 4u};
    unsigned odd = k0 & 1u;
    rflight[0] = rflight[1] = 0;
    mw_stream_chains = mw_stream_chains + 1u;
    for (unsigned k = 0; k < MW_STREAM_LANES && !failed; ++k) {
        volatile struct mw_stream_lane *l = &lanes[k];
        if (!l->open || l->deferred) continue;
        const struct modwerk_dsp_effect *e = (const struct modwerk_dsp_effect *)l->row;
        if (!contributed(e)) { mw_stream_skipped = mw_stream_skipped + 1u; continue; }
        unsigned c = core_of(l->slot);
        if (read[c] && l->out_n && e->take && (int32_t)(k0 - 1u - l->live_from) >= 0) e->take(l->slot, k0 - 1u, RX(c, odd) + l->out_at);
        if (l->in_n && e->fill) e->fill(l->slot, k0 + 2u, TX(c, odd ^ 1u) + l->in_at); /* chain k0 + 1 sends it */
    }
    job_read[odd] = (uint8_t)((read[0] ? 1u : 0u) | (read[1] ? 2u : 0u));
    job_due = k0 + 1u;
    frame = k0 + 1u;
    mw_stream_tx_off = (odd ^ 1u) * sizeof mw_stream_tx[0], mw_stream_tx1_off = (odd ^ 1u) * sizeof mw_stream_tx1[0];
    mw_stream_rx_off = mw_stream_rx1_off = (odd ^ 1u) * sizeof mw_stream_rx[0];
}

/* Job k's half: the deferred lanes' take(k - 1) from rx[k & 1] (fills 0), or fill(k + 3) into tx[k & 1] (fills 1). */
static void job(uint32_t k, unsigned fills)
{
    unsigned odd = k & 1u;
    for (unsigned j = 0; j < MW_STREAM_LANES && !failed; ++j) {
        volatile struct mw_stream_lane *l = &lanes[j];
        if (!l->open || !l->deferred) continue;
        const struct modwerk_dsp_effect *e = (const struct modwerk_dsp_effect *)l->row;
        if (!contributed(e)) { mw_stream_skipped = mw_stream_skipped + 1u; continue; }
        unsigned c = core_of(l->slot);
        if (!fills && (job_read[odd] >> c & 1u) && l->out_n && e->take && (int32_t)(k - 1u - l->live_from) >= 0)
            e->take(l->slot, k - 1u, RX(c, odd) + l->out_at);
        if (fills && l->in_n && e->fill) e->fill(l->slot, k + 3u, TX(c, odd) + l->in_at);
    }
}

/* The frame interrupt's exit (machine_registry.s mw_frame_leave, IPL 5, after mw_frame_exit): the posted jobs, in
 * order, with the mask at IPL 4 (only the frame interrupt and its transfers come between; USB and the tasks wait as
 * they would for the frame interrupt). A frame interrupt that comes between runs no job at its own exit. */
void mw_stream_work(void)
{
    if (working || job_done == job_due) return;
    if (!deferred || failed) { job_done = job_due; return; }
    working = 1u;
#ifdef MW_STREAM_TEST
    uint32_t sr = 0;
#else
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0" : "=d"(sr));
    if ((sr & 0x0700u) > 0x0400u) __asm__ __volatile__("move.w %0,%%sr" :: "d"((sr & ~0x0700u) | 0x0400u) : "memory");
#endif
    for (uint32_t k = job_done, due; k != (due = job_due); k = job_done) {
        if (due - k > 2u) { /* rx of chains before these two is read over: those jobs go */
            mw_stream_behind = mw_stream_behind + (due - 2u - k);
            k = due - 2u;
        }
        for (uint32_t i = k; i != due; ++i) job(i, 0); /* the takes first: state 0 reads into rx again two chains on */
        for (uint32_t i = k; i != due; ++i) job(i, 1), mw_stream_jobs = mw_stream_jobs + 1u;
        job_done = due;
    }
#ifndef MW_STREAM_TEST
    __asm__ __volatile__("move.w %0,%%sr" :: "d"(sr) : "memory");
#endif
    (void)sr;
    working = 0;
}

/* dsp.c's recovery gave the frame chain up: send and read no more. */
void mw_stream_dma_failed(void) { failed = 1u, flight[0] = flight[1] = 0; }
void mw_stream_read_failed(void)
{
    failed = 1u;
    for (unsigned c = 0; c < 2u; ++c) {
        if (rphase[c]) /* a read still open: TCD1 as stock left it */
            TCD1_DADDR = rsaved_daddr[c], TCD1_NBYTES = rsaved_nbytes[c], TCD1_CITER = rsaved_citer[c], TCD1_BITER = rsaved_biter[c];
        rphase[c] = rflight[c] = 0;
    }
}
