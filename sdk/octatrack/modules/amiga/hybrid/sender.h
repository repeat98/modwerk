/* Experimental ColdFire path included immediately before amiga_render.
   Each 336-byte track record reserves the last 32 bytes for two commands.
   The bench enforces the packet limit. No live hardware writes. */
static unsigned reset_pending[8];
static volatile unsigned rejected;
typedef uint16_t __attribute__((may_alias)) UHalf;
static inline void old_frame(UHalf *dest, const uint8_t *src, unsigned stride) {
    dest[1] = (uint16_t)((src[0]<<8) | src[1]);
    dest[3] = (uint16_t)((src[stride]<<8) | src[stride+1]);
}

/* The previous reader's page is contiguous in either direction. Resolve
   a boundary once, then fill only the low halfwords of the new frames. */
static void pack_old(AmigaVoice *v, const AmigaSample *s, int32_t *pcm, unsigned n) {
    unsigned frame = v->tail;
    UHalf *dst = (UHalf *)pcm;
    while (n) {
        if (frame >= s->frames || frame-v->pfirst >= v->pcount) {
            int32_t pair[2];
            sample_frame(v,s,frame,pair);
            dst[1]=(uint16_t)pair[0]; dst[3]=(uint16_t)pair[1];
            dst+=4; frame += v->down ? -1 : 1; --n;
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
                dst[1]=*(const UHalf *)p;
                dst[3]=*(const UHalf *)(p+2);
                p+=step; dst+=4;
            } while (--span);
        } else {
            unsigned other=s->channels==1 ? 0 : s->bytes;
            do {
                old_frame(dst,(const uint8_t *)p,other);
                p+=step; dst+=4;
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

/* Identify the record in FLEX's zero ring-position high half. Low byte is
 * the second packet offset in 16-bit words. 4e means only packet two ran.
 * The DSP clears the tag before passing the record back to FLEX. */
static inline void mark_record(uintptr_t base, uintptr_t before)
{
    if (base == before) {
        if (U16(base + 4u)) { ++rejected; return; }
        U16(base + 4u) = 0x4d00u;
    } else {
        unsigned tag = U16(base + 4u);
        if (tag && tag != 0x4d00u) { ++rejected; return; }
        U16(base + 4u) = (tag ? 0x4d00u : 0x4e00u) | ((before - base) >> 1);
    }
}
