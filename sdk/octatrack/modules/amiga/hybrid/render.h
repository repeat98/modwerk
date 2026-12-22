/* Fast path, ColdFire. Keep the two calls and let FLEX own the reader.
   Include after the original START callback and the extracted restart. */
typedef struct __attribute__((aligned(4))) {
    uint32_t ps,tail;
    uint16_t rate;
    uint8_t led,srr,str,bits;
} Controls;
static __attribute__((noinline)) void shift_control(uintptr_t fp, const Controls *w) {
    unsigned spd=w->tail>>24;
    int pitch=(w->ps>>16)+amiga_shift(spd?6400u/spd:0u);
    U16(fp)=(uint16_t)(pitch<0x400?0x400:pitch>0x7c00?0x7c00:pitch);
}
static __attribute__((noinline)) void overlap(unsigned t,AmigaVoice *v,unsigned rest,
        int32_t *pcm,unsigned n,uint32_t *cmd,UHalf *old) {
    if (v->jump || v->fade) {
        if (v->xlen) amiga_cross(v,pcm,n,&samples[t]);
        if (!rest) amiga_declick(v,pcm,n);
        return;
    }
    unsigned step=v->xstep,phase=v->xk*step, count=v->xlen-v->xk;
    if (n<count) count=n;
    pack_old(v,&samples[t],old,count);
    v->xk+=count;
    if (v->xk>=v->xlen) v->xlen=0;
    cmd[1]|=count;
    cmd[2]=phase; cmd[3]=step;
    if (!rest && n) {
        if (count==n) {
            unsigned q=(phase+(n-1)*step)>>16;
            v->last[0]=mixed_last((pcm[2*n-2]&0xffff0000u)|old[2*n-2],q);
            v->last[1]=mixed_last((pcm[2*n-1]&0xffff0000u)|old[2*n-1],q);
        } else {
            v->last[0]=pcm[2*n-2]; v->last[1]=pcm[2*n-1];
        }
    }
}

static __attribute__((noinline)) void process(unsigned t,uintptr_t fp,uintptr_t before,unsigned out,const Controls *w) {
    uintptr_t base=0x80001c90u+t*336u+(fp==0x80000510u+t*48u?0:0xa80u);
    uintptr_t after=U32(CURSOR),voice=VOICE+t*168u;
    AmigaVoice *v=voices+t;
    unsigned src=0;
    uint32_t *cmd=0;
    int32_t *pcm=0;
    if (before-base<=288u && after>=before+16u && after<=base+304u) {
        uint32_t h=U32(before);
        unsigned n=h&255u;
        h>>=8;
        unsigned ext=h<=255u ? 0u : (h<=65535u ? 4u : 8u);
        if ((h&255u) && (ext!=8u || (h&0xff00u)) && after-before==16u+ext+8u*n) {
            pcm=(int32_t *)(before+16);
            src=n;
            cmd=stage(t,base,before,w->bits,w->led,w->srr);
        }
    }
    unsigned tempo=0,bpm=0;
    if (w->str==3u) {
        uint32_t rec=U32(voice+8u);
        tempo=U32(TEMPO24);
        if ((rec>>20)==0x100u) bpm=U32(rec+0x114u);
    }
    int sync=bpm!=tempo && bpm-720u<=6480u && tempo-720u<=6480u;
    unsigned spd=w->str==2u?64u:w->tail>>24,grn=w->tail>>8&255u;
    int full=w->rate>=0x7f00u && !sync;
    if (v->rest==1 && full && w->str && spd==64 && src==out && out<v->left && !v->back) {
        v->left-=out; v->played+=out; v->pos+=out<<6;
        unsigned since=v->since+out;
        if (grn>127u) grn=127u;
        v->since=v->got=since>=96u+(grn*grn>>2)?0:since;
        return;
    }
    // Inside a cycle with an active stretch there is no seek, direction
    // change or end-of-note decision. Preserve the integer SYNC remainder.
    unsigned elapsed=v->since+out;
    if (pcm && w->str && w->rate==0x7f00u && !v->back && v->window &&
        spd<=127u && grn<=127u && elapsed<96u+(grn*grn>>2) &&
        (sync || spd!=64u || v->got+src!=elapsed) && v->rest!=2u) {
        if (v->xlen || v->jump || v->fade) overlap(t,v,0,pcm,src,cmd,frames[t].old+(before-base)/4);
        else if (src) {
            v->last[0]=pcm[2*src-2]; v->last[1]=pcm[2*src-1];
        }
        uint32_t advance=spd*out;
        if (sync) {
            uint32_t sum=v->rem+advance*252u*tempo, whole=252u*bpm;
            advance=sum/whole;
            v->rem=sum-advance*whole;
        }
        v->rest=0; v->since=elapsed; v->played+=src;
        v->got+=src; v->pos+=advance;
        return;
    }
    unsigned loop=U8(voice+23u)==1, rate=w->rate;
    int back=rate<0x4000u;
    if (w->str && back!=(v->back!=0) && amiga_face(v,back,loop) && back)
        U32(voice+40u)=U32(voice+48u)=v->origin;
    int rest=!w->str ? 0 : full?amiga_rest(v,out,src,spd):v->rest==2u?2:0;
    if (pcm) {
        if (v->xlen || v->jump || v->fade) overlap(t,v,rest,pcm,src,cmd,frames[t].old+(before-base)/4);
        else if (!rest && src) {
            v->last[0]=pcm[2*src-2]; v->last[1]=pcm[2*src-1];
        }
    }
    if (rest==1) {amiga_pass(v,out,grn);return;}
    if (!w->str || rest) return;
    uint32_t whole=back?0x4000u:0x3f00u,part=back?0x4000u-rate:rate-0x4000u;
    if (part>whole) part=whole;
    if (sync) part=(part>>6)*tempo,whole=(whole>>6)*bpm;
    int32_t at=full ? amiga_stretch(v,out,src,spd,grn,loop) :
        amiga_stretch_rate(v,out,src,spd,grn,loop,part,whole,!sync && spd==64u && U16(fp)==0x4000u);
    if (at==OVER) U8(voice)=0;
    else if (at>=0) restart(t,fp,v,voice,at,back);
}

int amiga_render(unsigned track,unsigned ping,unsigned start,unsigned end) {
    uintptr_t fp=lane(track);
    if (!fp || start>end || end>16) return 0;
    Controls w;
    uintptr_t before=U32(CURSOR);
    __asm__ volatile("move.l (%1),(%0)\n\tmove.l 8(%1),4(%0)\n\tmove.w 6(%1),8(%0)\n\t"
                     "move.w 26(%1),10(%0)\n\tmove.w 28(%1),12(%0)"
                     : : "a"(&w),"a"(fp) : "memory");
    if (w.str==2u) shift_control(fp,&w);
    uint32_t defaults=U32(0x400d3214u);
    U32(fp+8)=STOCK_RTRG;
    U16(fp+26)=(defaults>>16)&0xff00;
    U16(fp+28)=defaults&255;
    int result=FLEX_RENDER(track,ping,start,end);
    __asm__ volatile("" : "+a"(fp) : : "memory");
    uintptr_t voice=VOICE+track*168u;
    uintptr_t base=0x80001c90u+track*336u+(fp==0x80000510u+track*48u?0:0xa80u);
    AmigaFrame *f=frames+track;
    uintptr_t after=U32(CURSOR);
    if (before==base || before!=f->next) f->valid=0;
    f->next=after;
    /* A second zero-length call can follow an already completed block. */
    if (after<before || after-base>304u || before-base>304u || ((before|after)&3u) ||
        (f->valid&2u) || (before!=base && before<base+16u)) {
        f->valid=0;
        reset_pending[track]=1;
        ++rejected;
    } else if (U8(voice) && (start!=16 || before==base)) {
        AmigaVoice *v=voices+track;
        unsigned out=end-start;
        if (v->rest==1 && out && out<v->left && w.str && w.rate>=0x7f00u &&
            !v->back && (w.tail>>24)==64u) {
            if (before-base>288u || after!=before+16u+8u*out || after>base+304u ||
                U32(before)!=(out|(out<<8))) goto general;
            if (w.str==3u) {
                uint32_t rec=U32(voice+8u);
                if (rec>>20!=0x100u || U32(rec+0x114u)!=U32(TEMPO24)) goto general;
            }
            stage(track,base,before,w.bits,w.led,w.srr);
            v->pos+=out<<6; v->played+=out; v->left-=out;
            unsigned grn=(w.tail>>8)&255u,since=v->since+out;
            if (grn>127u) grn=127u;
            v->since=v->got=since>=96u+(grn*grn>>2)?0:since;
        } else {
general:
            process(track,fp,before,out,&w);
        }
    }
    __asm__ volatile("move.l (%0),(%1)\n\tmove.l 4(%0),8(%1)\n\t"
                     "move.w 10(%0),26(%1)\n\tmove.w 12(%0),28(%1)"
                     : : "a"(&w),"a"(fp) : "memory");
    if (end==16 && f->valid) {
        struct mw_controller_write_lease lease;
        unsigned mask=f->valid;
        f->valid=0;
        if (U16(base+4u) || modwerk_controller_write_begin((uintptr_t)amiga_render,16u,&lease)!=1) {
            reset_pending[track]=1;
            ++rejected;
        } else {
            publish(f,base,mask);
            if (amiga_lease_end(&lease)<0) return -1;
        }
    }
    return result;
}
