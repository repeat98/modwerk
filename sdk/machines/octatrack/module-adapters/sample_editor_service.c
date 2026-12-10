/* SPDX-License-Identifier: MIT */
#include "sample_editor_service.h"

/* Owner, #2699 (9 Dec 2026): the UI-task entry points and their helpers are
 * built for size to keep the beta base inside its flash slot. They hold the
 * machine lock only for metadata compares and copies, never a pair read. What
 * the engine task runs (current, capture_equal, publish_edit, the SNAP and
 * peak steps), and what stock/loader sites call (changed_locked,
 * retire_locked), stays at the kit's -O2. */
#define MW_UI_SIZE __attribute__((optimize("Os")))

/* Byte copies avoid implicit aggregate memcpy and work for host/native owner
 * layouts. No copied object contains a pointer to sample memory. */
static void copy(void *out,const void *in,uint32_t n)
{
    uint8_t *d=out;const uint8_t *s=in;
    for(uint32_t i=0;i<n;++i)d[i]=s[i];
}
static int equal(const void *left,const void *right,uint32_t n)
{
    const uint8_t *a=left,*b=right;
    for(uint32_t i=0;i<n;++i)if(a[i]!=b[i])return 0;
    return 1;
}
MW_UI_SIZE static void records_copy(struct modwerk_slice_record *to,const struct modwerk_slice_record *from)
{
    for(uint32_t i=0;i<MODWERK_SAMPLE_EDITOR_SLICES;++i) {
        to[i].start=from[i].start;to[i].end=from[i].end;to[i].loop=from[i].loop;
    }
}
MW_UI_SIZE static void view_copy(struct modwerk_sample_view *to,const struct modwerk_sample_view *from)
{
#define FIELD(f) to->f=from->f
    FIELD(kind);FIELD(slot);FIELD(frames);FIELD(frame_rate);FIELD(trim_start);
    FIELD(trim_end);FIELD(loop);FIELD(sample_bpm24);FIELD(project_bpm24);FIELD(count);
#undef FIELD
    records_copy(to->records,from->records);
}
static int capture_equal(const struct mw_sample_capture *a,const struct mw_sample_capture *b)
{
    const struct modwerk_sample_view *x=&a->view,*y=&b->view;
    if(x->kind!=y->kind || x->slot!=y->slot || x->frames!=y->frames || x->frame_rate!=y->frame_rate ||
       x->trim_start!=y->trim_start || x->trim_end!=y->trim_end || x->loop!=y->loop ||
       x->sample_bpm24!=y->sample_bpm24 || x->count!=y->count ||
       (!a->tempo_free && x->project_bpm24!=y->project_bpm24))return 0;
    for(uint32_t i=0;i<MODWERK_SAMPLE_EDITOR_SLICES;++i)
        if(x->records[i].start!=y->records[i].start || x->records[i].end!=y->records[i].end ||
           x->records[i].loop!=y->records[i].loop)return 0;
    for(unsigned i=0;i<11u;++i)if(a->controls[i]!=b->controls[i])return 0;
    return 1;
}
static int binding(const struct mw_sample_editor *e)
{
    return e && e->initialized && e->backend && !e->poisoned;
}
static void peak_clear(struct mw_sample_editor *e)
{e->peak.armed=e->peak.ready=0;}
MW_UI_SIZE static void owner_copy(struct runtime_owner *to,const struct runtime_owner *from)
{
    to->generation=from->generation;to->module=from->module;
    to->owned_extent=from->owned_extent;to->extent_bytes=from->extent_bytes;
    to->image_offset=from->image_offset;to->image_bytes=from->image_bytes;
    copy(to->package_sha256,from->package_sha256,MU_DIGEST_BYTES);
    copy(to->controller_sha256,from->controller_sha256,MU_DIGEST_BYTES);
}
static int owner_equal(const struct runtime_owner *a,const struct runtime_owner *b)
{
    return a->generation==b->generation && a->module==b->module &&
        a->owned_extent==b->owned_extent && a->extent_bytes==b->extent_bytes &&
        a->image_offset==b->image_offset && a->image_bytes==b->image_bytes &&
        equal(a->package_sha256,b->package_sha256,MU_DIGEST_BYTES) &&
        equal(a->controller_sha256,b->controller_sha256,MU_DIGEST_BYTES);
}
MW_UI_SIZE static int view_valid(const struct modwerk_sample_view *v)
{
    unsigned recorder=v->kind==MODWERK_SAMPLE_FLEX && v->slot>=MW_SAMPLE_FILE_SLOTS;
    uint32_t slots=MW_SAMPLE_FILE_SLOTS+(v->kind==MODWERK_SAMPLE_FLEX?MW_SAMPLE_RECORDER_COUNT:0u);
    if(v->kind>MODWERK_SAMPLE_FLEX || v->slot>=slots ||
       v->frames>0x7fffffffu || v->frame_rate<8000u || v->frame_rate>192000u ||
       v->count>MODWERK_SAMPLE_EDITOR_SLICES)return 0;
    /* An actually empty recorder may be opened without inventing a length
     * from reserved capacity. Its explicit grid result stays empty. */
    if(!v->frames) {
        if(!recorder || v->trim_start || v->trim_end)return 0;
        for(uint32_t i=0;i<v->count;++i)
            if(v->records[i].start || v->records[i].end)return 0;
        return 1;
    }
    if(v->trim_start>=v->trim_end || v->trim_end>v->frames)return 0;
    for(uint32_t i=0;i<v->count;++i)
        if(v->records[i].start<v->trim_start || v->records[i].start>=v->trim_end ||
           (i && (v->records[i-1].start>v->records[i].start ||
                  (!recorder && v->records[i-1].start==v->records[i].start))))return 0;
    /* Stock's shorter-recording cleanup can clamp several old starts onto
     * the same final boundary. Capture those rows unchanged for NO/replacement;
     * proposals still require strictly increasing starts. */
    return 1;
}
MW_UI_SIZE int mw_sample_editor_init(struct mw_sample_editor *e,const struct mw_sample_backend *b)
{
    if(!e || e->initialized || !b || !b->lock || !b->unlock || !b->ready ||
       !b->owner || !b->capture || !b->publish)return 0;
    e->backend=b;e->revision=1;e->serial=0;e->state=MW_SAMPLE_CLOSED;
    e->poisoned=0;e->initialized=1;return 1;
}
void mw_sample_editor_changed_locked(struct mw_sample_editor *e)
{
    if(!e || !e->initialized)return;
    e->state=MW_SAMPLE_CLOSED;peak_clear(e);
    e->completion=MODWERK_SAMPLE_STALE;
    if(e->revision==UINT32_MAX)e->poisoned=1;
    else ++e->revision;
}
void mw_sample_editor_retire_locked(struct mw_sample_editor *e,const struct runtime_owner *owner)
{
    if(binding(e) && owner && e->state!=MW_SAMPLE_CLOSED &&
       owner_equal(&e->owner,owner)){e->state=MW_SAMPLE_CLOSED;peak_clear(e);e->completion=MODWERK_SAMPLE_STALE;}
}
static __attribute__((noinline)) unsigned current(struct mw_sample_editor *e,uint32_t token)
{
    const struct mw_sample_backend *b=e->backend;
    if(e->poisoned || !token || token!=e->serial || e->state==MW_SAMPLE_CLOSED ||
       e->opened_revision!=e->revision)return MODWERK_SAMPLE_STALE;
    if(!b->owner(b->context,&e->owner))return MODWERK_SAMPLE_STALE;
    if(!b->ready(b->context))return MODWERK_SAMPLE_BUSY;
    unsigned why=b->capture(b->context,&e->observed);
    if(why!=MODWERK_SAMPLE_OK)return why;
    return capture_equal(&e->before,&e->observed) &&
        (!(e->options&MODWERK_SAMPLE_SNAP_ZERO) || e->before.channels==e->observed.channels)?
        MODWERK_SAMPLE_OK:MODWERK_SAMPLE_STALE;
}
MW_UI_SIZE unsigned mw_sample_editor_begin(struct mw_sample_editor *e,const struct runtime_owner *owner,uint32_t *token)
{return mw_sample_editor_begin_flags(e,owner,token,0);}
MW_UI_SIZE unsigned mw_sample_editor_begin_flags(struct mw_sample_editor *e,const struct runtime_owner *owner,uint32_t *token,uint32_t flags)
{
    if(!binding(e) || !owner || !token)return MODWERK_SAMPLE_UNSUPPORTED;
    const struct mw_sample_backend *b=e->backend;
    uint32_t saved=b->lock(b->context);
    /* Beginning another action retires every older token, even if admission
     * then refuses. No observed/retired activation can revive on USB Undo. */
    e->state=MW_SAMPLE_CLOSED;peak_clear(e);
    unsigned why=MODWERK_SAMPLE_BUSY;
    if(e->poisoned || e->serial==UINT32_MAX){e->poisoned=1;why=MODWERK_SAMPLE_UNSUPPORTED;}
    else if(!b->owner(b->context,owner))why=MODWERK_SAMPLE_STALE;
    else if(b->ready(b->context)) {
        why=b->capture(b->context,&e->observed);
        if(why==MODWERK_SAMPLE_OK && !view_valid(&e->observed.view))why=MODWERK_SAMPLE_UNSUPPORTED;
        if(why==MODWERK_SAMPLE_OK) {
            owner_copy(&e->owner,owner);view_copy(&e->before.view,&e->observed.view);
            for(unsigned i=0;i<11u;++i)e->before.controls[i]=e->observed.controls[i];
            e->before.channels=e->observed.channels;e->before.tempo_free=(flags&MODWERK_SAMPLE_ACTION_TEMPO_FREE)!=0;e->options=0;e->completion=MODWERK_SAMPLE_NO_CHANGE;
            e->opened_revision=e->revision;++e->serial;e->state=MW_SAMPLE_OPEN;*token=e->serial;
        }
    }
    b->unlock(b->context,saved);return why;
}
MW_UI_SIZE unsigned mw_sample_editor_copy(struct mw_sample_editor *e,uint32_t token,struct modwerk_sample_view *out)
{
    if(!binding(e) || !out)return MODWERK_SAMPLE_INVALID;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=current(e,token);
    if(why==MODWERK_SAMPLE_OK)view_copy(out,&e->before.view);
    else if(token==e->serial && why!=MODWERK_SAMPLE_BUSY){e->state=MW_SAMPLE_CLOSED;peak_clear(e);}
    b->unlock(b->context,saved);return why;
}
MW_UI_SIZE static unsigned prepare(struct mw_sample_editor *e,const struct modwerk_sample_grid *g,unsigned replacing)
{
    const struct modwerk_sample_view *v=&e->before.view;
    uint32_t minimum=v->frames<64u?v->frames:64u;
    if(!g || g->count>MODWERK_SAMPLE_EDITOR_SLICES)return MODWERK_SAMPLE_INVALID;
    if(!v->frames) {
        if(g->count)return MODWERK_SAMPLE_INVALID;
        if(v->count && !replacing)return MODWERK_SAMPLE_PRESERVATION;
        e->edit.count=0;records_copy(e->edit.records,v->records);
        return MODWERK_SAMPLE_OK;
    }
    if(!g->count)return MODWERK_SAMPLE_INVALID;
    uint32_t retained=replacing?0:v->count;
    if(g->count<retained)return MODWERK_SAMPLE_PRESERVATION;
    for(uint32_t i=0;i<g->count;++i)
        if(g->starts[i]<v->trim_start || g->starts[i]>=v->trim_end ||
           (i && g->starts[i-1]>=g->starts[i]))return MODWERK_SAMPLE_INVALID;
    for(uint32_t i=0;i<retained;++i) {
        const struct modwerk_slice_record *r=&v->records[i];
        if(g->starts[i]!=r->start || r->end<=r->start || r->end>v->trim_end ||
           r->end-r->start<minimum || (i && v->records[i-1].end>r->start) ||
           (r->loop!=UINT32_MAX && (r->loop<r->start || r->loop>r->end-minimum)))
            return MODWERK_SAMPLE_PRESERVATION;
    }
    for(uint32_t i=retained;i<g->count;++i) {
        uint32_t end=i+1u<g->count?g->starts[i+1u]:v->trim_end;
        if(end-g->starts[i]<minimum || (i==retained && i && v->records[i-1].end>g->starts[i]))
            return MODWERK_SAMPLE_PRESERVATION;
    }
    /* Preserve every inactive row too, except the exact newly occupied rows.
     * Every refusal above precedes any write to the pending edit. */
    e->edit.count=g->count;records_copy(e->edit.records,v->records);
    for(uint32_t i=retained;i<g->count;++i) {
        e->edit.records[i].start=g->starts[i];
        e->edit.records[i].end=i+1u<g->count?g->starts[i+1u]:v->trim_end;
        e->edit.records[i].loop=UINT32_MAX;
    }
    return MODWERK_SAMPLE_OK;
}
MW_UI_SIZE static unsigned confirm(struct mw_sample_editor *e,uint32_t token,const struct modwerk_sample_grid *g,unsigned replacing,uint32_t options)
{
    if(!binding(e) || !g || (options&~MODWERK_SAMPLE_SNAP_ZERO))return MODWERK_SAMPLE_INVALID;
    if(options && !e->backend->read_pair)return MODWERK_SAMPLE_UNSUPPORTED;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=current(e,token);
    if(why==MODWERK_SAMPLE_OK && e->state!=MW_SAMPLE_OPEN)why=MODWERK_SAMPLE_BUSY;
    if(why==MODWERK_SAMPLE_OK) {
        why=prepare(e,g,replacing);
        if(why==MODWERK_SAMPLE_OK && options && g->count &&
           mw_snap_init(&e->snap,g->starts,g->count,e->before.view.trim_end,e->before.view.frames,
                        e->before.channels,e->before.controls[0]&1u)!=MW_SNAP_WORKING)
            why=MODWERK_SAMPLE_INVALID;
        if(why==MODWERK_SAMPLE_OK){e->options=options;e->replacing=replacing;peak_clear(e);e->state=MW_SAMPLE_PROMPT;why=MODWERK_SAMPLE_CONFIRMING;}
    } else if(token==e->serial && why!=MODWERK_SAMPLE_BUSY){e->state=MW_SAMPLE_CLOSED;peak_clear(e);}
    b->unlock(b->context,saved);return why;
}
MW_UI_SIZE unsigned mw_sample_editor_confirm(struct mw_sample_editor *e,uint32_t token,const struct modwerk_sample_grid *g)
{return confirm(e,token,g,0,0);}
MW_UI_SIZE unsigned mw_sample_editor_replace(struct mw_sample_editor *e,uint32_t token,const struct modwerk_sample_grid *g)
{return confirm(e,token,g,1,0);}
MW_UI_SIZE unsigned mw_sample_editor_replace_options(struct mw_sample_editor *e,uint32_t token,
                                          const struct modwerk_sample_grid *g,uint32_t options)
{return confirm(e,token,g,1,options);}
static unsigned publish_edit(struct mw_sample_editor *e)
{
    const struct mw_sample_backend *b=e->backend;
    e->state=MW_SAMPLE_CLOSED; /* consume before even a reentrant publisher */
    unsigned why=b->publish(b->context,&e->before,&e->edit);
    if(why!=MODWERK_SAMPLE_APPLIED && why!=MODWERK_SAMPLE_NO_CHANGE && why!=MODWERK_SAMPLE_STALE) {
        why=MODWERK_SAMPLE_FAULT;e->poisoned=1;
    }
    if(e->revision==UINT32_MAX)e->poisoned=1;else ++e->revision;
    e->completion=why;return why;
}
MW_UI_SIZE unsigned mw_sample_editor_answer(struct mw_sample_editor *e,uint32_t token,unsigned yes)
{
    if(!binding(e))return MODWERK_SAMPLE_UNSUPPORTED;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=MODWERK_SAMPLE_STALE;
    if(token && token==e->serial && e->state==MW_SAMPLE_PROMPT) {
        why=yes?current(e,token):MODWERK_SAMPLE_NO_CHANGE;
        /* No write has begun. A transient reader/job must not consume YES or
         * masquerade as source mutation. Recheck the entire capture later. */
        if(why==MODWERK_SAMPLE_BUSY){b->unlock(b->context,saved);return why;}
        /* Consume before calling the publisher. No duplicate YES/reentrant
         * prompt, uncertain retry or later owner restoration can apply twice. */
        e->state=MW_SAMPLE_CLOSED;e->completion=why;
        if(why==MODWERK_SAMPLE_OK) {
            if((e->options&MODWERK_SAMPLE_SNAP_ZERO) && e->edit.count) {
                e->state=MW_SAMPLE_ANALYZE;why=MODWERK_SAMPLE_ANALYZING;e->completion=why;
            } else why=publish_edit(e);
        }
    }
    b->unlock(b->context,saved);return why;
}
MW_UI_SIZE void mw_sample_editor_cancel(struct mw_sample_editor *e,uint32_t token)
{
    if(!binding(e))return;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    if(token && token==e->serial && e->state!=MW_SAMPLE_CLOSED){e->state=MW_SAMPLE_CLOSED;peak_clear(e);e->completion=MODWERK_SAMPLE_NO_CHANGE;}
    b->unlock(b->context,saved);
}
static int read_pair(void *context,uint32_t position,int32_t *left,int32_t *right)
{
    struct mw_sample_editor *e=context;
    return e->backend->read_pair(e->backend->context,&e->before,position,left,right);
}
unsigned mw_sample_editor_analyze_step(struct mw_sample_editor *e)
{
    if(!binding(e))return MODWERK_SAMPLE_UNSUPPORTED;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=MODWERK_SAMPLE_STALE;
    if(e->state==MW_SAMPLE_ANALYZE) {
        why=current(e,e->serial);
        if(why==MODWERK_SAMPLE_OK) {
            unsigned status=mw_snap_step(&e->snap,read_pair,e,MW_SNAP_STEP_PAIRS);
            why=current(e,e->serial); /* a recorder can preempt the pair reads */
            if(why==MODWERK_SAMPLE_OK && status==MW_SNAP_DONE) {
                for(uint32_t i=0;i<e->edit.count;++i) {
                    e->edit.records[i].start=e->snap.points[i];
                    e->edit.records[i].end=e->snap.points[i+1u];
                    e->edit.records[i].loop=UINT32_MAX;
                }
                why=publish_edit(e);
            } else if(why==MODWERK_SAMPLE_OK) {
                why=status==MW_SNAP_WORKING?MODWERK_SAMPLE_ANALYZING:
                    status==MW_SNAP_LIMIT?MODWERK_SAMPLE_ANALYSIS_LIMIT:MODWERK_SAMPLE_ANALYSIS_FAILED;
            }
        }
        if(why!=MODWERK_SAMPLE_BUSY && why!=MODWERK_SAMPLE_ANALYZING) {
            e->state=MW_SAMPLE_CLOSED;peak_clear(e);e->completion=why;
        }
    }
    b->unlock(b->context,saved);return why;
}
static int32_t absolute_peak(int32_t value)
{
    if(value>=0)return value;
    return value==INT32_MIN?INT32_MAX:(int32_t)-value;
}
MW_UI_SIZE unsigned mw_sample_editor_read(struct mw_sample_editor *e,uint32_t token,uint32_t frame,
    uint32_t count,uint32_t span,uint32_t channel,int32_t *peaks,uint32_t cap,uint32_t *got)
{
    if(!binding(e) || !peaks || !got || channel>2u || !count || count>MODWERK_SAMPLE_READ_FRAMES ||
       count>cap || !span || span>MODWERK_SAMPLE_READ_SPAN)return MODWERK_SAMPLE_INVALID;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=current(e,token);
    if(why==MODWERK_SAMPLE_OK && e->state!=MW_SAMPLE_OPEN)why=MODWERK_SAMPLE_BUSY;
    if(why==MODWERK_SAMPLE_OK && !b->read_pair)why=MODWERK_SAMPLE_UNSUPPORTED;
    if(why==MODWERK_SAMPLE_OK) {
        const struct modwerk_sample_view *v=&e->before.view;
        /* count<=32 and span<=4096: (count-1)*span cannot wrap. */
        struct mw_sample_peak *p=&e->peak;
        int same=p->token==token && p->frame==frame && p->count==count && p->span==span && p->channel==channel;
        if(frame<v->trim_start || frame>=v->trim_end || (count-1u)*span>=v->trim_end-frame)why=MODWERK_SAMPLE_INVALID;
        else if(p->ready && same) {
            for(uint32_t i=0;i<p->got;++i)peaks[i]=p->values[i];
            *got=p->got;why=p->status;p->ready=0;
        } else if(p->armed && same)why=MODWERK_SAMPLE_BUSY;
        else {
            uint32_t end=v->trim_end-frame>count*span?frame+count*span:v->trim_end;
            p->token=token;p->frame=frame;p->count=count;p->span=span;p->channel=channel;
            p->next=frame;p->end=end;p->got=0;
            for(uint32_t i=0;i<MODWERK_SAMPLE_READ_FRAMES;++i)p->values[i]=0;
            p->ready=0;p->armed=1;why=MODWERK_SAMPLE_BUSY;
        }
    } else if(token==e->serial && why!=MODWERK_SAMPLE_BUSY){e->state=MW_SAMPLE_CLOSED;peak_clear(e);}
    b->unlock(b->context,saved);return why;
}
/* One frame into its window: the loudest of the channel asked for (0 the louder of the pair, 1 left, 2 right). */
static __attribute__((noinline)) void peak_take(struct mw_sample_peak *p,uint32_t frame,int32_t left,int32_t right)
{
    if(frame>=p->end)return;
    uint32_t window=(frame-p->frame)/p->span;
    int32_t l=absolute_peak(left),r=absolute_peak(right);
    int32_t value=p->channel==1u?l:p->channel==2u||r>l?r:l;
    if(value>p->values[window])p->values[window]=value;
    p->got=window+1u;
}
unsigned mw_sample_editor_peak_step(struct mw_sample_editor *e)
{
    if(!binding(e))return MODWERK_SAMPLE_UNSUPPORTED;
    const struct mw_sample_backend *b=e->backend;uint32_t saved=b->lock(b->context);
    unsigned why=MODWERK_SAMPLE_STALE;
    struct mw_sample_peak *p=&e->peak;
    if(p->armed && e->state==MW_SAMPLE_OPEN && b->read_pair) {
        why=current(e,p->token);
        if(why==MODWERK_SAMPLE_OK) {
            const struct modwerk_sample_view *v=&e->before.view;
            uint32_t pairs=0,failed=0;
            while(p->next<p->end && pairs<MW_SAMPLE_PEAK_STEP_PAIRS) {
                uint32_t pos=p->next;int32_t left[2],right[2];
                /* The file's last frame has no partner: the read ends short. */
                if(pos+1u>=v->frames){p->next=p->end;break;}
                if(!read_pair(e,pos,left,right)){failed=1;break;}
                peak_take(p,pos,left[0],right[0]);
                peak_take(p,pos+1u,left[1],right[1]);
                p->next=pos+2u;++pairs;
            }
            why=current(e,p->token); /* a recorder can preempt the pair reads */
            if(why==MODWERK_SAMPLE_OK && !failed && p->next<p->end)why=MODWERK_SAMPLE_ANALYZING;
            else if(why==MODWERK_SAMPLE_OK) {
                /* A failed read keeps only the windows it finished. */
                if(failed)p->got=(p->next-p->frame)/p->span;
                p->status=p->got?MODWERK_SAMPLE_OK:MODWERK_SAMPLE_READ_FAILED;
                p->ready=1;p->armed=0;why=p->status;
            }
        }
        if(why!=MODWERK_SAMPLE_OK && why!=MODWERK_SAMPLE_BUSY && why!=MODWERK_SAMPLE_ANALYZING &&
           why!=MODWERK_SAMPLE_READ_FAILED)peak_clear(e);
    } else if(p->armed){peak_clear(e);why=MODWERK_SAMPLE_STALE;}
    b->unlock(b->context,saved);return why;
}
