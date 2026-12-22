#include "stock_hook_write_lease.h"

static unsigned reset_pending[8];
static volatile unsigned rejected;
typedef uint16_t __attribute__((may_alias)) UHalf;
static inline void old_frame(UHalf *dest, const uint8_t *src, unsigned stride) {
    dest[0] = (uint16_t)((src[0]<<8) | src[1]);
    dest[1] = (uint16_t)((src[stride]<<8) | src[stride+1]);
}

/* The previous reader's page is contiguous in either direction. Resolve
   a boundary once, then fill only the low halfwords of the new frames. */
static void pack_old(AmigaVoice *v, const AmigaSample *s, UHalf *dst, unsigned n) {
    unsigned frame = v->tail;
    while (n) {
        if (frame >= s->frames || frame-v->pfirst >= v->pcount) {
            int32_t pair[2];
            sample_frame(v,s,frame,pair);
            dst[0]=(uint16_t)pair[0]; dst[1]=(uint16_t)pair[1];
            dst+=2; frame += v->down ? -1 : 1; --n;
            continue;
        }
        unsigned ix=frame-v->pfirst;
        unsigned span=v->down ? ix+1 : v->pcount-ix;
        if (span>s->frames-frame && !v->down) span=s->frames-frame;
        if (span>n) span=n;
        unsigned stride=s->bytes*s->channels;
        uintptr_t p=v->page+ix*stride;
        intptr_t step=v->down ? -(intptr_t)stride : (intptr_t)stride;
        frame+=v->down ? -span : span;
        n-=span;
        if (stride==4) {
            do {
                dst[0]=*(const UHalf *)p;
                dst[1]=*(const UHalf *)(p+2);
                p+=step; dst+=2;
            } while (--span);
        } else {
            unsigned other=s->channels==1 ? 0 : s->bytes;
            do {
                old_frame(dst,(const uint8_t *)p,other);
                p+=step; dst+=2;
            } while (--span);
        }
    }
    v->tail=frame;
}

/* The declick fallback needs the last mixed pair. Retain the original
   behavior on an interrupted fade. No approximation in either direction. */
static inline int32_t mixed_last(uint32_t word, unsigned q) {
    int32_t old=(int16_t)word, fresh=(int16_t)(word>>16);
    return (old+(((fresh-old)*(int32_t)q)>>15))*65536;
}

/* A ping is 336 bytes. FLEX can emit two segments. Stage their commands
   and previous samples off-record, then acquire ONE lease for the complete
   frame. A refusal leaves no tag, packed samples or command in FLEX. */
typedef struct {
    uintptr_t next;
    unsigned valid;
    unsigned offset;
    uint32_t cmd[2][4];
    UHalf old[72]; /* max 36 stereo frames in the 304-byte payload */
} AmigaFrame;
static AmigaFrame frames[8];

static inline uint32_t *stage(unsigned t,uintptr_t base,uintptr_t before,unsigned bits,unsigned led,unsigned srr) {
    AmigaFrame *f=frames+t;
    unsigned i=before!=base;
    if (i) f->offset=before-base;
    f->valid|=1u<<i;
    uint32_t *cmd=f->cmd[i];
    cmd[0]=((bits>12?12:bits)<<16)|!!led;
    cmd[1]=((srr>127?127:srr)<<16)|(reset_pending[t]<<24);
    reset_pending[t]=0;
    cmd[2]=cmd[3]=0;
    return cmd;
}

static __attribute__((noinline)) void publish(AmigaFrame *f, uintptr_t base, unsigned mask) {
    for (unsigned i=0;i<2;i++) if (mask & (1u<<i)) {
        const uint32_t *cmd=f->cmd[i];
        unsigned count=2u*(cmd[1]&65535u);
        unsigned offset=i?f->offset:0;
        const UHalf *src=f->old+offset/4;
        volatile UHalf *pcm=(volatile UHalf *)(base+offset+16);
        for (unsigned k=0;k<count;k++) pcm[2*k+1]=src[k];
        volatile uint32_t *to=(volatile uint32_t *)(base+304+16*i);
        to[0]=cmd[0]; to[1]=cmd[1]; to[2]=cmd[2]; to[3]=cmd[3];
    }
    U16(base+4u)=(mask&1?0x4d00u:0x4e00u) | (mask&2?f->offset>>1:0);
}

static __attribute__((noinline,noclone)) int amiga_lease_end(struct mw_controller_write_lease *lease) {
    return modwerk_controller_write_end(lease)==1 ? 0 : -1;
}
