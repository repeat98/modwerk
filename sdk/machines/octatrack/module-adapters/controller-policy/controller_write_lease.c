/* SPDX-License-Identifier: GPL-3.0-or-later
 * Actual scoped control writes: one independent lease, no DSP submissions,
 * uploaded readiness, saved-file writes, retry or caller-owned IRQ authority.
 */
#include "controller_write_lease.h"
#ifdef __mcoldfire__
#pragma GCC optimize ("Os") /* fewer cold cache lines a frame; the kit's own -f flags stay */
#endif
/* This record and the lines below are laid out by what a steady frame touches, in the CPU's 16-byte cache lines: a line
 * that music has pushed out costs about as much as thirty instructions. */
#define CACHE_LINE __attribute__((aligned(16)))
enum { WORD_TICKET=1, WORD_STORAGE=6, WORDS=8 };
struct write_record {
    const struct decided *line;  /* what Begin decided: no Begin touches a line while a record is active */
    uint32_t original_irq;
    unsigned hint;
    uint8_t active;
    uint32_t word[WORDS]; /* what Begin put in the lease; its ticket stays as the last one used */
} CACHE_LINE;
static struct write_record writing;
/* Features whose trusted controller asked to write, granted or not: the board takes and clears them each tick, as a
 * sign that a track uses the feature (controller_board.c use_tick). Analog BD's renderer asks every frame for each of
 * its tracks, so a refusal while its engine is parked brings the engine back. */
volatile uint8_t modwerk_controller_lease_seen;
/* Begin's resolution of one call site, (entry, return PC, feature): the intact owner, its bound slot and trusted
 * row, or that there is none. It runs on every frame a leased hook fires, so it is kept while nothing it read can
 * have changed: the loader's owner epoch (every install, discard, reclaim, publish, restore and journal switch; never
 * kept from an odd epoch, a change under way) and the registry's last bound generation (every bind). A reserve that
 * reuses the slot zeroes its generation; the policy rows are constant. Every Begin still checks the stack, the
 * slot's state and jobs, the backend's per-call facts and the owner's own header (modwerk_runtime_owner_held); every
 * End the stack, the owner's header and the slot's state (still_allowed). */
#define DECIDED 8u
enum { DECIDED_EMPTY, DECIDED_REFUSED, DECIDED_RESOLVED };
struct decided {
    uintptr_t entry,pc;
    uint32_t feature,epoch,bound;
    uintptr_t end,canonical; /* End's return PC in this image; the entry in the image's canonical alias */
    unsigned hint;
    struct runtime_owner owner;
    uint8_t kind,slot,owned; /* owned: the backend's owns_image held for this binding and ledger */
} CACHE_LINE; /* 128 bytes on the machine */
static struct decided decided[DECIDED];
static struct decided nested; /* a nested Begin's own, or one from an odd epoch: at most one record is active */
static unsigned decided_next;
/* Set while a Begin reads or writes the lines. The frame interrupt can run a whole Begin and End inside a task's
 * Begin (the lock is level 4): that nested one keeps its decision to itself, so neither sees a line half written. */
static volatile uint8_t deciding;
static int equal(const uint8_t *a,const uint8_t *b,unsigned n) {
    while(n--) if(*a++!=*b++) return 0;
    return 1;
}
static int trusted(const struct mw_controller_write_policy *p,const struct mw_controller_binding *b) {
    const struct mw_controller_identity *a=&p->identity,*v=&b->identity;
    return p->version && p->image_bytes && p->image_bytes==b->image_bytes &&
        p->entry<p->image_bytes && p->begin_return<p->image_bytes && p->end_return<p->image_bytes &&
        !((p->entry|p->begin_return|p->end_return)&1u) && p->begin_return!=p->end_return &&
        a->module==v->module && a->feature==v->feature && a->required_cores==v->required_cores &&
        a->policy_revision==v->policy_revision && a->state_revision==v->state_revision && a->parameter_revision==v->parameter_revision &&
        equal(a->package_sha256,v->package_sha256,32) && equal(a->source_policy_sha256,v->source_policy_sha256,32);
}
static int owner_binding(const struct runtime_owner *o,uintptr_t image,const struct mw_controller_binding *b) {
    return o->generation==b->generation && o->module==b->identity.module && image>=o->image_offset &&
        image-o->image_offset==b->canonical_extent && o->extent_bytes==b->extent_bytes &&
        o->image_offset==b->image_offset && o->image_bytes==b->image_bytes &&
        equal(o->controller_sha256,b->identity.package_sha256,32);
}
/* entry: an address inside an intact owned image, in the alias its code runs
 * from. The canonical extent comes from the loader's pool geometry only. */
int modwerk_controller_write_resolve(uintptr_t entry,struct runtime_owner *owner,uintptr_t *cached_image) {
    uintptr_t canonical;
    if(!owner || !cached_image || modwerk_runtime_owner_at(entry,owner)!=1 ||
        modwerk_runtime_owner_canonical(owner,&canonical)!=1) return 0;
    *cached_image=canonical+owner->image_offset;return 1;
}
/* The lease lies wholly in the running task's own stack, at or above the
 * caller's arguments [sp, sp+frame): the caller's storage, not ours. */
int modwerk_controller_write_stack(uintptr_t sp,uintptr_t lease,unsigned frame) {
    uintptr_t lo,hi;
    return modwerk_machine_stack(&lo,&hi)==1 && sp>=lo && sp<=hi && hi-sp>=frame+sizeof(struct mw_controller_write_lease) &&
        !(lease&3u) && lease>=sp+frame && lease<=hi-sizeof(struct mw_controller_write_lease);
}
/* Nothing kept answers: decide again. Out of line, so that the usual Begin does not fetch it. shared: this Begin may
 * use the lines; otherwise, as from an odd epoch, it decides into `nested` alone. d: the site's own stale line. */
static __attribute__((noinline)) struct decided *decide(uintptr_t entry,uint32_t feature,uintptr_t pc,struct decided *d,int shared,
        uint32_t epoch,uint32_t bound) {
    const struct mw_controller_registry *r=&modwerk_controller_registry;
    if(!shared || (epoch&1u)) d=&nested;
    else if(!d) {
        for(unsigned k=0;!d && k<DECIDED;++k) if(decided[k].kind==DECIDED_EMPTY) d=&decided[k];
        if(!d) d=&decided[decided_next++%DECIDED];
    }
    *d=(struct decided){.entry=entry,.pc=pc,.feature=feature,.epoch=epoch,.bound=bound,.kind=DECIDED_REFUSED,.hint=0};
    struct runtime_owner owner;uintptr_t image;
    if(modwerk_controller_write_resolve(entry,&owner,&image)!=1 || modwerk_runtime_owner_held(&owner,&d->hint)!=1) return d;
    uintptr_t exec=owner.owned_extent+owner.image_offset;
    for(unsigned at=0;at<MW_CONTROLLER_SLOTS;++at) {
        const struct mw_controller_binding *b=&r->slots[at].binding;
        if(!owner_binding(&owner,image,b)) continue;
        for(unsigned n=0;n<modwerk_controller_write_policy_count;++n) {
            const struct mw_controller_write_policy *p=&modwerk_controller_write_policies[n];
            if(feature!=p->identity.feature || !trusted(p,b) || entry!=exec+p->entry || pc!=exec+p->begin_return) continue;
            d->owner=owner;d->canonical=image+p->entry;d->end=exec+p->end_return;d->slot=(uint8_t)at;d->kind=DECIDED_RESOLVED;
            return d; /* generations are unique: no other slot binds this owner */
        }
    }
    return d;
}
/* The assembly entry captures the real return PC/SP. These internal functions
 * are not module imports; native fixtures substitute captured facts only. */
static int begin_impl(uintptr_t entry,uint32_t feature,struct mw_controller_write_lease *lease,uintptr_t pc,uintptr_t sp)
    __attribute__((used,noinline));
static int begin_impl(uintptr_t entry,uint32_t feature,struct mw_controller_write_lease *lease,uintptr_t pc,uintptr_t sp) {
    uint32_t irq=modwerk_machine_lock();
    int ok=0;
    if(writing.active || !lease || writing.word[WORD_TICKET]==UINT32_MAX || !modwerk_controller_write_policy_count ||
        modwerk_controller_write_policy_count>MW_CONTROLLER_WRITE_POLICY_CAPACITY ||
        modwerk_controller_write_stack(sp,(uintptr_t)lease,16u)!=1) goto out;
    struct mw_controller_registry *r=&modwerk_controller_registry;
    int shared=!deciding;
    deciding=1;__asm__ __volatile__("" ::: "memory");
    uint32_t epoch=modwerk_runtime_owner_epoch(),bound=r->last_generation;
    struct decided *d=0;
    for(struct decided *c=decided;shared && c<decided+DECIDED;++c)
        if(c->entry==entry && c->pc==pc && c->feature==feature && c->kind!=DECIDED_EMPTY) { d=c; break; }
    struct mw_controller_slot *s=d ? &r->slots[d->slot] : 0;
    if(!d || d->epoch!=epoch || d->bound!=bound || (d->kind!=DECIDED_REFUSED &&
        (s->state==MW_CTL_EMPTY || s->binding.generation!=d->owner.generation))) {
        d=decide(entry,feature,pc,d,shared,epoch,bound);
        s=&r->slots[d->slot];
    }
    if(d->kind==DECIDED_RESOLVED) {
        modwerk_controller_lease_seen|=(uint8_t)feature;
        /* The slot's state first: a controller not yet (or no longer) writing costs no owner check. */
        ok=mw_controller_slot_write_allowed(r,d->slot)==1 && modwerk_runtime_owner_held(&d->owner,&d->hint)==1 &&
            (d->owned || r->backend->owns_image(r->context,&s->binding)==1);
    }
    if(ok) {
        d->owned=1;
        writing.active=1;__asm__ __volatile__("" ::: "memory"); /* first: from here a Begin in the frame interrupt refuses */
        writing.line=d;writing.original_irq=irq;writing.hint=d->hint;
        uint32_t *w=writing.word,ticket=w[WORD_TICKET]+1u;
        /* Fill the private record and the caller's copy together, without rereading the record. */
        uint32_t *to=lease->opaque;
        to[0]=w[0]=0x4d574c53u;to[WORD_TICKET]=w[WORD_TICKET]=ticket;
        to[2]=w[2]=d->owner.generation;to[3]=w[3]=d->owner.module;
        to[4]=w[4]=(uint32_t)d->canonical;to[5]=w[5]=feature;
        to[WORD_STORAGE]=w[WORD_STORAGE]=(uint32_t)(uintptr_t)lease;to[7]=w[7]=~ticket;
    }
    __asm__ __volatile__("" ::: "memory");
    if(shared) deciding=0;
    if(ok) return 1; /* actual stable lock remains held across controller writes */
out:
    modwerk_machine_unlock(irq);return ok;
}
/* Begin's decision still stands for the held record: unchanged ledger, registry and slot binding (Begin proved
 * owns_image under them), the owner intact, and the slot still writing. Otherwise the full query. */
static int still_allowed(void) {
    struct mw_controller_registry *r=&modwerk_controller_registry;
    const struct decided *d=writing.line;
    const struct mw_controller_slot *s=&r->slots[d->slot];
    if(modwerk_runtime_owner_held(&d->owner,&writing.hint)!=1 || s->state==MW_CTL_EMPTY ||
        s->binding.generation!=d->owner.generation) return 0; /* generations are unique: another binding is not ours */
    /* Begin found the slot writing (its state, enable ACKs and jobs, the backend's resources_idle, writes_blocked and
     * owns_image) under this same even epoch, registry generation and slot binding, and has held the stable lock
     * since. What it read changes only in the board's tick (modwerk_controller_tick, under that lock) or in the
     * engine task, neither of which runs before this End: only the slot's state is read again. The owner and its
     * header are checked above on every End, as on every Begin; a moved epoch or registry takes the full query. */
    if(!(d->epoch&1u) && d->epoch==modwerk_runtime_owner_epoch() && d->bound==r->last_generation)
        return s->state==MW_CTL_PUBLISHING || s->state==MW_CTL_ACTIVE;
    return mw_controller_control_write_allowed(r,&s->binding)==1;
}
/* quarantines predecessor too */
static __attribute__((noinline)) void refuse_end(void) {
    struct mw_controller_slot *s=&modwerk_controller_registry.slots[writing.line->slot];
    if(s->binding.generation==writing.line->owner.generation) (void)mw_controller_cancel(&modwerk_controller_registry,&s->binding);
}
static int end_impl(struct mw_controller_write_lease *lease,uintptr_t pc,uintptr_t sp)
    __attribute__((used,noinline));
static int end_impl(struct mw_controller_write_lease *lease,uintptr_t pc,uintptr_t sp) {
    if(!writing.active) return 0;
    /* Recover this record's original IRQ state even if caller storage, PC,
     * generation or opaque words are corrupt. Never dereference unproved RAM. */
    uint32_t irq=writing.original_irq;
    int ok=lease && (uint32_t)(uintptr_t)lease==writing.word[WORD_STORAGE] &&
        modwerk_controller_write_stack(sp,(uintptr_t)lease,8u)==1 &&
        pc==writing.line->end && still_allowed();
    const uint32_t *held=ok ? lease->opaque : writing.word,*word=writing.word;
    /* Compare all eight words, with a single decision after the last one. */
    uint32_t difference=0;
    for(unsigned k=WORDS;k;--k) difference |= *held++ ^ *word++;
    if(difference) ok=0;
    if(!ok) refuse_end();
    writing.active=0;
    modwerk_machine_unlock(irq);return ok;
}
#ifndef MODWERK_HOST
/* ColdFire C ABI, D0=result. Caller cannot pass its return PC, SP or saved SR.
 * Scratch A0 is caller-saved. No full SR restore occurs inside module code. */
__asm__(".globl modwerk_controller_write_begin\n"
"modwerk_controller_write_begin:\n"
"move.l %sp,%a0\nmove.l %a0,-(%sp)\nmove.l (%a0),-(%sp)\n"
"move.l 12(%a0),-(%sp)\nmove.l 8(%a0),-(%sp)\nmove.l 4(%a0),-(%sp)\n"
"jsr begin_impl\nlea 20(%sp),%sp\nrts\n"
".globl modwerk_controller_write_end\n"
"modwerk_controller_write_end:\n"
"move.l %sp,%a0\nmove.l %a0,-(%sp)\nmove.l (%a0),-(%sp)\nmove.l 4(%a0),-(%sp)\n"
"jsr end_impl\nlea 12(%sp),%sp\nrts\n");
#endif
