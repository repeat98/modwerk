/* SPDX-License-Identifier: GPL-3.0-or-later
 * The stream channel (stream_channel.c; build_core.py --stream-channel, the beta base). */
#ifndef MODWERK_STREAM_CHANNEL_H
#define MODWERK_STREAM_CHANNEL_H
#include <stdint.h>
/* The free run in each host bank (stream_probe.py FREE_RUN): the out-region where probe B read, the in-region where
 * wide probe A wrote, 928 words each on core 0; core 1's in-region stops at 896, below payload B's frame-head words at
 * X:$3f7f (stream_probe.py CORE1_FRAME_WORDS). */
#define MW_STREAM_OUT_REGION 0x1840u
#define MW_STREAM_IN_REGION 0x1be0u
#define MW_STREAM_OUT_WORDS 0x3a0u
#define MW_STREAM_IN_WORDS 0x3a0u
#define MW_STREAM_IN1_WORDS 0x380u
/* Halfwords a frame all lanes of both cores together may carry each way: what the frame interrupt has room for (in proven to 160 and
 * out to 256 on an MKII with probes A and B, 26 November 2026; the Quadraverb's plates need 352 in, not yet proven). */
#define MW_STREAM_IN_MOST 352u
#define MW_STREAM_OUT_MOST 256u
#define MW_STREAM_LANES 8u
struct mw_stream_lane {
    const void *row;                        /* the ot_dsp_effects record whose fill and take serve it */
    uint32_t since, live_from;              /* the frame it opened; take() runs for frames from live_from on */
    uint16_t in_at, in_n, out_at, out_n;    /* its blocks in the regions, words (out_n even: the reads move longwords) */
    uint8_t slot, open, pad[2];
};
/* UI task. A lane for slot (FX1 0-7, FX2 8-15; T1-T4 on core 1, T5-T8 on core 0) of in_n and out_n halfwords: its
 * index, -1 no room. */
int mw_stream_open(unsigned slot, const void *row, unsigned in_n, unsigned out_n);
/* 1 once its first fills are sent: the offsets of its blocks in a host bank for the slot's record (0: none that way). */
int mw_stream_ready(int lane, uint32_t *in_offset, uint32_t *out_offset);
void mw_stream_live(int lane, int on); /* the record names its blocks now (1), or is about to name them no more (0) */
void mw_stream_close(int lane);  /* only once the record names them no more */
/* UI task: the lanes and the halfwords a frame each way all lanes of both cores may take (dsp_programs.c's admission); 0
 * lanes once the frame chain is given up. */
unsigned mw_stream_room(unsigned *in, unsigned *out);
uint32_t mw_stream_frame(void);
/* The frame path (dsp_hooks.s): state 7's chain (its halfwords, 0 none), its completion, dl_complete's restore, state
 * 0's read, the check after the unmask; core 1's (dsp_core1.s): state 3's chain and its completion, state 1's read;
 * dsp.c's recovery: the halfwords core's in-chain owes past the descriptor channel 0 holds, and the give-ups. */
unsigned mw_stream_block(void);
unsigned mw_stream_complete(void); /* 1: (step) its next descriptor started */
void mw_stream_account(void);
unsigned mw_stream_read(void);
unsigned mw_stream_block1(void);
unsigned mw_stream_complete1(void);
unsigned mw_stream_read1(void);
void mw_stream_check(void);
uint32_t mw_stream_left(unsigned core);
void mw_stream_dma_failed(void);
void mw_stream_read_failed(void);
uint32_t modwerk_machine_mask(void);
void modwerk_machine_unmask(uint32_t);
#ifdef MW_STREAM_TEST
int mw_stream_test_contributed(const void *row);
/* The host test's eDMA: runs the chain channel ch (0 the send, 1 the read) holds against a host bank's region as the
 * chip would, checking each descriptor: the halfwords moved, or -1 for a descriptor the chip would refuse. */
int mw_stream_test_edma(unsigned ch, uint16_t *region);
void mw_stream_test_stock(void);          /* both channels as stock leaves them, before the first frame */
int mw_stream_test_restored(unsigned ch); /* 1: channel ch holds stock's own fields again */
#endif
extern volatile uint16_t mw_stream_read_count, mw_stream_read_count1; /* dsp_hooks.s, dsp_core1.s: each read's count - 1 */
extern volatile uint32_t mw_stream_chains, mw_stream_sent, mw_stream_reads, mw_stream_refused, mw_stream_lost, mw_stream_skipped;
#endif
