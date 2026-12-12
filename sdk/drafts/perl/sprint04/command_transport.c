/* Private static Modwerk composition. Use the same slotless P allocator and
 * frame WRITE as dsp_programs.c. These spans contain data only. */
#include <stdint.h>
#include "release_record.h"
#include "transfer.h"
extern uint32_t modwerk_machine_lock(void);
extern void modwerk_machine_unlock(uint32_t);
extern int mw_engines_area_claim(unsigned, unsigned, unsigned *);
extern void mw_engines_area_free(unsigned, unsigned);
extern int dl_publication_idle(void);
#ifdef PERL_SPECTRAL_BINDING
#include "spectral_coeffs.h"
enum { RECORD = 11 };
#else
enum { RECORD = 6 };
#endif
enum { WORDS = 4*RECORD };
enum { UNCLAIMED, CLEAR, CLEARING, READY, SENDING, FAILED };
struct transfer_lane {
    uint32_t phase, address, offset, ack[4], pending, selected;
    uint32_t data[WORDS];
};
static struct transfer_lane lanes[2];
#ifdef PERL_VOL_BINDING
extern void modwerk_perl_meter_yield(unsigned, unsigned);
struct command_trace { uint32_t first_try, submitted, acked, tries, busy, idle_skips, frame; };
static volatile struct command_trace command_trace[8];
#define SAMPLE_NOW (*(volatile uint32_t *)0x46104cf8u)
#endif
#ifdef PERL_FIXED_BINDING
extern int perl_fixed_area(unsigned, unsigned, unsigned *);
int perl_release_space(unsigned track) {
    if (track>=8) return 0;
    uint32_t ack=lanes[track<4].ack[track%4];
    uint32_t latest=perl_releases[track].sequence;
    return latest==ack || latest==perl_next_sequence(ack);
}
#endif
static int acquire(void) {
    unsigned at[2];
    unsigned wanted=0;
    for (unsigned track=0;track<8;++track) wanted |= perl_releases[track].sequence;
    if (!wanted) return 0;
    if (!dl_pool_words[0] || !dl_pool_words[1]) return 0;
    for (unsigned c=0;c<2;++c) {
#ifdef PERL_FIXED_BINDING
        if (perl_fixed_area(c,WORDS,&at[c])!=1) return 0;
#else
        if (mw_engines_area_claim(c,WORDS,&at[c])!=1) {
            if (c) mw_engines_area_free(0,at[0]);
            return 0;
        }
#endif
    }
    for (unsigned c=0;c<2;++c) {
        lanes[c].offset=at[c]+DL_CODE_START;
        lanes[c].address=dl_pool_base[c]+lanes[c].offset;
#ifdef PERL_FIXED_BINDING
        /* The composed DSP boot clears both fixed records after coldops moved. */
        lanes[c].phase=READY;
#else
        lanes[c].phase=CLEAR;
#endif
    }
    return 1;
}
static void drive(unsigned c, int idle) {
    struct transfer_lane *l=&lanes[c];
    if (l->phase==SENDING || l->phase==CLEARING) {
        int status=dl_job_status(c);
        if (!status) return;
        if (status!=-2) dl_job_release(c);
        if (status!=1) {
            l->phase=FAILED;
#ifdef PERL_VOL_BINDING
            modwerk_perl_meter_yield(c,0);
#endif
            return;
        }
        if (l->phase==SENDING) {
            l->ack[l->selected]=l->pending;
#ifdef PERL_VOL_BINDING
            command_trace[l->selected+(c?0:4)].acked=SAMPLE_NOW;
#endif
        }
        l->phase=READY;
    }
    if (!idle) {
#ifdef PERL_VOL_BINDING
        for (unsigned i=0;i<4;i++) {
            unsigned track=i+(c?0:4);
            if (perl_releases[track].sequence!=l->ack[i]) command_trace[track].idle_skips++;
        }
#endif
        return;
    }
    if (l->phase==CLEAR) {
        struct dl_upload u={l->data,0,WORDS,0,(uint16_t)l->offset};
        if (dl_upload_start(c,&u)) l->phase=CLEARING;
        return;
    }
    if (l->phase!=READY || lanes[1-c].phase<READY || lanes[1-c].phase==FAILED) return;
    for (unsigned i=0;i<4;++i) {
        unsigned local=(l->selected+i+1)%4;
        unsigned track=local+(c?0:4);
        const volatile struct perl_release_mailbox *box=&perl_releases[track];
        uint32_t latest=box->sequence;
        if (!latest || l->ack[local]==latest) continue;
#ifdef PERL_FIXED_BINDING
        uint32_t seq=perl_next_sequence(l->ack[local]);
#else
        uint32_t seq=latest;
#endif
        struct perl_release_record r=box->payload[seq&1];
        __asm__ volatile("" ::: "memory");
        if (box->sequence!=latest) continue;
        l->data[0]=r.track;
        l->data[1]=r.opening | ((uint32_t)r.mode<<8) | ((uint32_t)r.curve<<16);
        l->data[2]=r.frames;
#ifdef PERL_VOL_BINDING
        l->data[3]=0x800000u/r.frames;
        l->data[4]=0x800000u%r.frames;
#else
        l->data[3]=r.sample & 0xffffffu;
        l->data[4]=r.sample >> 24;
#endif
#ifdef PERL_SPECTRAL_BINDING
        /* Mailbox contains the settings latched at dry departure. */
        const unsigned hp = r.mode == 2 || r.mode == 4;
        const int valid_filter = r.mode >= 1 && r.mode <= 4 && r.cutoff < 128 && r.resonance < 6;
        for (unsigned k=0;k<5;k++)
            l->data[5+k]=valid_filter ? (uint32_t)perl_coeff[hp][r.cutoff][r.resonance][k] & 0xffffffu : 0;
#endif
        l->data[RECORD-1]=seq;
        struct dl_upload u={l->data,0,RECORD,0,(uint16_t)(l->offset+RECORD*local)};
#ifdef PERL_VOL_BINDING
        modwerk_perl_meter_yield(c,1);
        volatile struct command_trace *tr=&command_trace[track];
        if (!tr->tries) tr->first_try=SAMPLE_NOW;
        tr->tries++;
        tr->busy=(uint32_t)dl_job_status(c);
#endif
        if (dl_upload_start(c,&u)) {
#ifdef PERL_VOL_BINDING
            tr->submitted=SAMPLE_NOW;
            tr->frame=dl_frames;
#endif
            l->selected=local; l->pending=seq; l->phase=SENDING;
        }
        return;
    }
#ifdef PERL_VOL_BINDING
    modwerk_perl_meter_yield(c,0);
#endif
}
int perl_transfer_tick(void) {
    uint32_t lock=modwerk_machine_lock();
    int idle=dl_publication_idle();
    if (lanes[0].phase!=UNCLAIMED || (idle && acquire())) {
        drive(0,idle);drive(1,idle);
    }
    modwerk_machine_unlock(lock);
    return 0;
}
