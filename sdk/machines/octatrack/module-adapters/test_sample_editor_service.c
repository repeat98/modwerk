/* SPDX-License-Identifier: MIT */
#include "sample_editor_service.h"
#define CHECK(x) do {if(!(x))return __LINE__;}while(0)
static struct mw_sample_editor editor;
static struct mw_sample_capture source;
static struct runtime_owner owner;
static uint32_t held,ready,owner_live,publishes,publish_reply,bad;
static int equal(const void *,const void *,uint32_t);
static uint32_t lock(void *context)
{if(context!=&editor || held)bad=1;held=1;return 123;}
static void unlock(void *context,uint32_t saved)
{if(context!=&editor || !held || saved!=123)bad=1;held=0;}
static int available(void *context)
{if(context!=&editor || !held)bad=1;return (int)ready;}
static int published(void *context,const struct runtime_owner *value)
{
    if(context!=&editor || !held)bad=1;
    return owner_live && value->generation==owner.generation && value->module==owner.module &&
        value->owned_extent==owner.owned_extent && value->extent_bytes==owner.extent_bytes &&
        value->image_offset==owner.image_offset && value->image_bytes==owner.image_bytes &&
        equal(value->package_sha256,owner.package_sha256,MU_DIGEST_BYTES) &&
        equal(value->controller_sha256,owner.controller_sha256,MU_DIGEST_BYTES);
}
static void bytes(void *out,const void *in,uint32_t n)
{uint8_t *a=out;const uint8_t *b=in;for(uint32_t i=0;i<n;++i)a[i]=b[i];}
static int equal(const void *left,const void *right,uint32_t n)
{const uint8_t *a=left,*b=right;for(uint32_t i=0;i<n;++i)if(a[i]!=b[i])return 0;return 1;}
static unsigned capture(void *context,struct mw_sample_capture *out)
{if(context!=&editor || !held)bad=1;bytes(out,&source,sizeof source);return MODWERK_SAMPLE_OK;}
static unsigned publish(void *context,const struct mw_sample_capture *before,const struct mw_sample_edit *edit)
{
    /* A tempo-free opening keeps the tempo it saw; the rest must match. */
    static struct mw_sample_capture seen;
    bytes(&seen,before,sizeof seen);
    if(seen.tempo_free){seen.tempo_free=source.tempo_free;seen.view.project_bpm24=source.view.project_bpm24;}
    if(context!=&editor || !held || editor.state!=MW_SAMPLE_CLOSED ||
       !equal(&seen,&source,sizeof source))bad=1;
    ++publishes;
    if(publish_reply==MODWERK_SAMPLE_APPLIED) {
        source.view.count=edit->count;bytes(source.view.records,edit->records,sizeof edit->records);
    }
    return publish_reply;
}
#define PCM 200u
static int32_t pcm_l[PCM],pcm_r[PCM];
static unsigned pair_calls,pair_fail,pair_flip;
static int read_pair(void *context,const struct mw_sample_capture *before,uint32_t position,int32_t *left,int32_t *right)
{
    (void)before;
    if(context!=&editor || !held){bad=1;return 0;}
    if(pair_fail || position+1u>=PCM)return 0;
    ++pair_calls;left[0]=pcm_l[position];left[1]=pcm_l[position+1u];
    right[0]=pcm_r[position];right[1]=pcm_r[position+1u];
    if(pair_flip && pair_calls==1u)source.controls[0]^=1u;
    return 1;
}
static const struct mw_sample_backend backend={&editor,lock,unlock,available,published,capture,publish,read_pair};
static void reset(uint32_t kind,uint32_t slot,uint32_t count)
{
    uint8_t *p=(uint8_t *)&editor;
    for(uint32_t i=0;i<sizeof editor;++i)p[i]=0;
    p=(uint8_t *)&source;for(uint32_t i=0;i<sizeof source;++i)p[i]=0;
    p=(uint8_t *)&owner;for(uint32_t i=0;i<sizeof owner;++i)p[i]=0;
    source.view.kind=kind;source.view.slot=slot;source.view.frames=88200;source.view.frame_rate=44100;
    source.view.trim_end=88200;source.view.sample_bpm24=2880;source.view.project_bpm24=2160;
    source.view.count=count;
    for(uint32_t i=0;i<64;++i) {
        source.view.records[i].start=i<count?22050*i:0xf0000000u+i;
        source.view.records[i].end=i<count?22050*(i+1):0xe0000000u+i;
        source.view.records[i].loop=i<count?UINT32_MAX:0xd0000000u+i;
    }
    for(uint32_t i=0;i<11;++i)source.controls[i]=i+123;
    owner.generation=7;owner.module=17;owner.owned_extent=0x48010000u;
    owner.extent_bytes=2048;owner.image_offset=128;owner.image_bytes=1024;
    owner.package_sha256[0]=33;owner.controller_sha256[0]=44;
    held=publishes=bad=0;ready=owner_live=1;publish_reply=MODWERK_SAMPLE_APPLIED;
    (void)mw_sample_editor_init(&editor,&backend);
}
uint32_t mw_sample_editor_service_test(void)
{
    static struct mw_sample_capture before;
    static struct modwerk_sample_view out,sentinel;
    static struct modwerk_sample_grid grid;
    uint32_t token,old,kind,slot;
    grid.count=4;for(uint32_t i=0;i<64;++i)grid.starts[i]=i<4?22050*i:0;
    for(kind=0;kind<2;++kind)for(slot=0;slot<128;slot+=127) {
        reset(kind,slot,0);CHECK(!mw_sample_editor_init(&editor,&backend));
        bytes(&before,&source,sizeof before);
        CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_OK);
        CHECK(equal(&out,&source.view,sizeof out));
        CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        /* Confirmation itself never writes the source, and copies the plan. */
        CHECK(!publishes && equal(&source,&before,sizeof source));
        grid.starts[1]=123;
        CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_APPLIED);
        grid.starts[1]=22050;
        CHECK(publishes==1 && source.view.count==4 && source.view.records[1].start==22050);
        for(uint32_t i=4;i<64;++i)CHECK(equal(&source.view.records[i],&before.view.records[i],12));
        CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_STALE && publishes==1);
        CHECK(!held && !bad);
    }
    for(uint32_t mutation=0;mutation<11;++mutation) {
        reset(1,0,0);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        if(mutation==0)++source.controls[5];
        if(mutation==1)++source.view.trim_start;
        if(mutation==2)++source.view.project_bpm24;
        if(mutation==3)++source.view.records[63].loop;
        if(mutation==4)owner_live=0;
        if(mutation==5)ready=0;
        if(mutation==6)mw_sample_editor_changed_locked(&editor);
        if(mutation==7)mw_sample_editor_retire_locked(&editor,&owner);
        if(mutation==8)++owner.generation;
        if(mutation==9)++owner.package_sha256[MU_DIGEST_BYTES-1];
        if(mutation==10)++owner.controller_sha256[MU_DIGEST_BYTES-1];
        bytes(&before,&source,sizeof before);
        CHECK(mw_sample_editor_answer(&editor,token,1)!=MODWERK_SAMPLE_APPLIED);
        CHECK(!publishes && equal(&before,&source,sizeof source) && !bad && !held);
    }
    /* A tempo-free action (TEMPO_FREE in its record) stays open while the
     * project tempo moves, as under an LFO or external clock, reads, and
     * publishes. A plain action is ended by the same move, and any other
     * change still ends a tempo-free one. */
    for(uint32_t tempo_free=0;tempo_free<2u;++tempo_free)for(uint32_t trim=0;trim<2u;++trim) {
        static struct modwerk_sample_grid moved;
        static int32_t tf_peaks[4];
        static uint32_t tf_got;
        reset(1,0,0);source.view.trim_end=130;
        CHECK(mw_sample_editor_begin_flags(&editor,&owner,&token,tempo_free?MODWERK_SAMPLE_ACTION_TEMPO_FREE:0u)==MODWERK_SAMPLE_OK);
        CHECK(editor.before.tempo_free==tempo_free);
        source.view.project_bpm24+=37;
        if(trim)++source.view.trim_start;
        uint32_t open=tempo_free && !trim;
        CHECK(mw_sample_editor_copy(&editor,token,&out)==(open?MODWERK_SAMPLE_OK:MODWERK_SAMPLE_STALE));
        if(!open){CHECK(editor.state==MW_SAMPLE_CLOSED && !publishes);continue;}
        CHECK(out.project_bpm24==2160); /* the view keeps the opening's tempo */
        CHECK(mw_sample_editor_read(&editor,token,0,2,50,0,tf_peaks,4,&tf_got)==MODWERK_SAMPLE_BUSY);
        source.view.project_bpm24+=11;
        CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_ANALYZING || editor.peak.ready);
        while(!editor.peak.ready)CHECK(mw_sample_editor_peak_step(&editor)!=MODWERK_SAMPLE_STALE);
        CHECK(mw_sample_editor_read(&editor,token,0,2,50,0,tf_peaks,4,&tf_got)==MODWERK_SAMPLE_OK && tf_got==2);
        moved.count=2;moved.starts[0]=0;moved.starts[1]=64;
        CHECK(mw_sample_editor_replace(&editor,token,&moved)==MODWERK_SAMPLE_CONFIRMING);
        source.view.project_bpm24+=5;
        CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_APPLIED && publishes==1);
        CHECK(!bad && !held);
    }
    /* The next opening without the flag compares the tempo again. */
    reset(1,0,0);
    CHECK(mw_sample_editor_begin_flags(&editor,&owner,&token,MODWERK_SAMPLE_ACTION_TEMPO_FREE)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK && !editor.before.tempo_free);
    ++source.view.project_bpm24;
    CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_STALE);
    reset(0,127,0);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    bytes(&sentinel,&source.view,sizeof sentinel);
    CHECK(mw_sample_editor_copy(&editor,token+1,&out)==MODWERK_SAMPLE_STALE);
    mw_sample_editor_cancel(&editor,token+1);CHECK(editor.state==MW_SAMPLE_OPEN);
    CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
    CHECK(mw_sample_editor_answer(&editor,token,0)==MODWERK_SAMPLE_NO_CHANGE && !publishes);
    CHECK(equal(&sentinel,&source.view,sizeof sentinel));
    old=token;CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK && old!=token);
    bytes(&out,&sentinel,sizeof out);
    CHECK(mw_sample_editor_copy(&editor,old,&out)==MODWERK_SAMPLE_STALE);
    CHECK(equal(&out,&sentinel,sizeof out));
    /* Temporary work must leave both the caller buffer and token intact.
     * Completion can resume; a changed source can never resume that token. */
    ready=0;
    CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_BUSY);
    CHECK(equal(&out,&sentinel,sizeof out) && editor.state==MW_SAMPLE_OPEN);
    CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_BUSY);
    ready=1;CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_OK);
    ++source.controls[10];bytes(&sentinel,&out,sizeof out);
    CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_STALE);
    CHECK(equal(&out,&sentinel,sizeof out) && editor.state==MW_SAMPLE_CLOSED);
    --source.controls[10];
    CHECK(mw_sample_editor_copy(&editor,token,&out)==MODWERK_SAMPLE_STALE);
    /* Retirement compares the complete identity, and ignores companions. */
    for(uint32_t digest=0;digest<2;++digest)for(uint32_t i=0;i<MU_DIGEST_BYTES;++i) {
        struct runtime_owner other;
        reset(1,0,0);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        bytes(&other,&owner,sizeof other);
        if(digest)++other.controller_sha256[i];else ++other.package_sha256[i];
        mw_sample_editor_retire_locked(&editor,&other);
        CHECK(editor.state==MW_SAMPLE_OPEN);
        mw_sample_editor_retire_locked(&editor,&owner);
        CHECK(editor.state==MW_SAMPLE_CLOSED);
    }
    /* Exact pre-existing records and ordinals survive or the edit refuses. */
    reset(1,0,1);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
    CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_APPLIED);
    CHECK(source.view.records[0].end==22050 && source.view.records[0].loop==UINT32_MAX);
    reset(1,0,1);source.view.records[0].start=1000;
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_PRESERVATION && !publishes);
    /* An accepted YES waits for transient work without consuming the prompt.
     * Every later attempt revalidates, including mutations while busy. */
    for(unsigned change=0;change<4;++change) {
        reset(1,0,0);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        ready=0;CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_BUSY);
        CHECK(editor.state==MW_SAMPLE_PROMPT && !publishes);
        if(change==1)++source.view.records[63].loop;
        if(change==2)mw_sample_editor_changed_locked(&editor);
        if(change==3)owner_live=0;
        ready=1;
        CHECK(mw_sample_editor_answer(&editor,token,1)==(change?MODWERK_SAMPLE_STALE:MODWERK_SAMPLE_APPLIED));
        CHECK(publishes==(change?0u:1u));
    }
    for(unsigned kind=0;kind<2;++kind) {
        reset(kind,127,4);bytes(&before,&source,sizeof before);
        grid.count=2;grid.starts[0]=0;grid.starts[1]=44100;
        CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_PRESERVATION);
        CHECK(mw_sample_editor_replace(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING && editor.replacing);
        CHECK(!publishes && equal(&before,&source,sizeof source));
        CHECK(mw_sample_editor_answer(&editor,token,0)==MODWERK_SAMPLE_NO_CHANGE);
        CHECK(equal(&before,&source,sizeof source));
        CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_replace(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_APPLIED && publishes==1);
        CHECK(source.view.count==2 && source.view.records[0].end==44100 && source.view.records[1].start==44100);
        CHECK(source.view.records[1].end==88200 && source.view.records[1].loop==UINT32_MAX);
        for(unsigned i=2;i<64;++i)CHECK(equal(&source.view.records[i],&before.view.records[i],12));
    }
    grid.count=4;for(unsigned i=0;i<4;++i)grid.starts[i]=22050*i;
    /* A late source change is a consumed, verified rollback, not a fault. */
    reset(1,128,0);bytes(&before,&source,sizeof before);publish_reply=MODWERK_SAMPLE_STALE;
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
    CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_STALE);
    CHECK(equal(&before,&source,sizeof source) && publishes==1 && !editor.poisoned);
    CHECK(mw_sample_editor_answer(&editor,token,1)==MODWERK_SAMPLE_STALE && publishes==1);
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    /* Other failed publishers must verify no-change; unknown replies poison. */
    for(uint32_t fault=0;fault<2;++fault) {
        reset(1,0,0);bytes(&before,&source,sizeof before);
        publish_reply=fault?MODWERK_SAMPLE_INVALID:MODWERK_SAMPLE_NO_CHANGE;
        CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_confirm(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        CHECK(mw_sample_editor_answer(&editor,token,1)==(fault?MODWERK_SAMPLE_FAULT:MODWERK_SAMPLE_NO_CHANGE));
        CHECK(equal(&before,&source,sizeof source) && publishes==1 && !bad && !held);
        if(fault)CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_UNSUPPORTED);
    }
    reset(1,0,0);editor.serial=UINT32_MAX;token=123;
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_UNSUPPORTED && token==123);
    reset(1,0,0);editor.revision=UINT32_MAX;mw_sample_editor_changed_locked(&editor);
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_UNSUPPORTED);
    reset(1,0,0);
    pcm_l[0]=0;pcm_l[1]=-100;pcm_l[2]=40;pcm_l[3]=0;
    pcm_r[0]=0;pcm_r[1]=20;pcm_r[2]=-80;pcm_r[3]=0;
    pair_calls=pair_fail=pair_flip=0;
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    static int32_t peaks[4];
    static uint32_t got;
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY && !pair_calls);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_OK && pair_calls==2);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_OK && got==4);
    CHECK(peaks[0]==0 && peaks[1]==100 && peaks[2]==80 && peaks[3]==0 && !publishes);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,1,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,1,peaks,4,&got)==MODWERK_SAMPLE_OK && peaks[1]==100 && peaks[2]==40);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,2,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,2,peaks,4,&got)==MODWERK_SAMPLE_OK && peaks[1]==20 && peaks[2]==80);
    CHECK(mw_sample_editor_read(&editor,token,0,33,1,0,peaks,33,&got)==MODWERK_SAMPLE_INVALID && !editor.peak.armed);
    ready=0;CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY && !editor.peak.armed);
    ready=1;pair_fail=1;
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_READ_FAILED);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_READ_FAILED && !got);
    pair_fail=0;pair_flip=1;pair_calls=0;
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_STALE && !editor.peak.ready && !publishes);
    CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_STALE);
    /* Windows: 3 peaks of 50 frames, the last cut at the trim end (130).
     * The step reads 32 pairs, then reports ANALYZING until the end. */
    reset(1,0,0);source.view.trim_end=130;
    for(uint32_t i=0;i<PCM;++i)pcm_l[i]=pcm_r[i]=0;
    pcm_l[7]=-300;pcm_r[49]=200;pcm_l[50]=90;pcm_r[99]=-120;pcm_l[129]=60;pcm_l[130]=9999;
    pair_calls=pair_fail=pair_flip=0;
    CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
    CHECK(mw_sample_editor_read(&editor,token,0,4,50,0,peaks,4,&got)==MODWERK_SAMPLE_INVALID);
    CHECK(mw_sample_editor_read(&editor,token,0,3,50,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY && !pair_calls);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_ANALYZING && pair_calls==32);
    CHECK(mw_sample_editor_read(&editor,token,0,3,50,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_ANALYZING && pair_calls==64);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_OK && pair_calls==65);
    CHECK(mw_sample_editor_read(&editor,token,0,3,50,0,peaks,4,&got)==MODWERK_SAMPLE_OK && got==3);
    CHECK(peaks[0]==300 && peaks[1]==120 && peaks[2]==60 && !publishes);
    /* A read that fails before it finishes a window copies nothing. */
    pair_calls=0;
    CHECK(mw_sample_editor_read(&editor,token,0,4,10,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    pair_fail=1;
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_READ_FAILED);
    CHECK(mw_sample_editor_read(&editor,token,0,4,10,0,peaks,4,&got)==MODWERK_SAMPLE_READ_FAILED && !got);
    pair_fail=0;
    /* A new request while one is half read starts again from its own frame. */
    CHECK(mw_sample_editor_read(&editor,token,0,3,50,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY);
    CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_ANALYZING);
    CHECK(mw_sample_editor_read(&editor,token,0,3,50,1,peaks,4,&got)==MODWERK_SAMPLE_BUSY && editor.peak.next==0);
    mw_sample_editor_cancel(&editor,token);
    CHECK(!editor.peak.armed && mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_STALE);
    /* Every closing path drops an armed request, half read or not: closing
     * the editor, removing the module, a new action, a changed source and
     * opening the stock question. The engine then reads nothing for it. */
    for(uint32_t path=0;path<5u;++path) {
        reset(1,0,0);source.view.trim_end=130;
        CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        CHECK(mw_sample_editor_read(&editor,token,0,3,50,0,peaks,4,&got)==MODWERK_SAMPLE_BUSY && editor.peak.armed);
        if(path&1u)CHECK(mw_sample_editor_peak_step(&editor)==MODWERK_SAMPLE_ANALYZING && editor.peak.next);
        uint32_t old=token;
        if(path==0u)mw_sample_editor_cancel(&editor,token);
        else if(path==1u)mw_sample_editor_retire_locked(&editor,&owner);
        else if(path==2u)CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK && token!=old);
        else if(path==3u)mw_sample_editor_changed_locked(&editor);
        else {
            static struct modwerk_sample_grid grid;
            grid.count=2;grid.starts[0]=0;grid.starts[1]=64;
            CHECK(mw_sample_editor_replace(&editor,token,&grid)==MODWERK_SAMPLE_CONFIRMING);
        }
        CHECK(!editor.peak.armed && !editor.peak.ready);
        pair_calls=0;
        CHECK(mw_sample_editor_peak_step(&editor)!=MODWERK_SAMPLE_OK && !pair_calls && !editor.peak.armed);
        CHECK(mw_sample_editor_read(&editor,old,0,3,50,0,peaks,4,&got)!=MODWERK_SAMPLE_OK);
        CHECK(!held && !bad);
    }
    {
        struct mw_sample_backend quiet=backend;quiet.read_pair=0;
        reset(1,0,0);CHECK(mw_sample_editor_begin(&editor,&owner,&token)==MODWERK_SAMPLE_OK);
        editor.backend=&quiet;
        CHECK(mw_sample_editor_read(&editor,token,0,4,1,0,peaks,4,&got)==MODWERK_SAMPLE_UNSUPPORTED);
        editor.backend=&backend;
    }
    CHECK(!held && !bad);
    return 0;
}
#ifdef MW_SAMPLE_EDITOR_HOST_MAIN
#include <stdio.h>
int main(void){uint32_t line=mw_sample_editor_service_test();if(line){printf("FAIL line %u\n",line);return 1;}puts("PASS: shared sample editor capture/confirmation/publication and retirement");return 0;}
#endif
