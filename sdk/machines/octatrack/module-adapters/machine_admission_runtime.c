/* SPDX-License-Identifier: MIT */
/* Octatrack board boundary. Include only with the reviewed helper/collector
 * sources and fixed declarations storage. An empty storage refuses groups. */
#include "machine_admission.h"
#include "table_admission.h"
#include "machine_contributors.h"
#include "sample_editor_actions.h"
#if RUNTIME_SITE_EVENTS
#include "modwerk_events.h"
#endif
/* A module's USB function (ot_usb_functions): the base that puts it into its configuration checks the record
 * (elekloader/usb_function.c); any other base refuses the package, whose own USB sites would have no owner. */
static int usb_function_admission(const struct runtime_dsp *d,unsigned operation)
{
#if RUNTIME_SITE_EVENTS && defined(MODWERK_USB_FUNCTIONS)
    int modwerk_usb_function_admit(const struct runtime_dsp *,unsigned);
    return modwerk_usb_function_admit(d,operation);
#elif RUNTIME_SITE_EVENTS && defined(MODWERK_OT_USB_FUNCTIONS)
    (void)operation;
    return d && d->present && d->hook_offset[MODWERK_OT_USB_FUNCTIONS]!=RUNTIME_NONE?RUNTIME_CONFLICT:RUNTIME_OK;
#else
    (void)d;(void)operation;return RUNTIME_OK;
#endif
}
#ifndef MW_MACHINE_BANK /* a host test supplies its own bank */
#define MW_MACHINE_BANK() (*(volatile uint32_t *)(uintptr_t)0x46c82456u)
#endif
int modwerk_machine_image_validate(const struct runtime_dsp *d)
{
    /* Pure format/address validation. Do not run SWITCH admission here: it can retire saved Part signatures. */
    int why=machine_contributor_validate(d,RUNTIME_METADATA_SWITCH);
    if(!why) why=usb_function_admission(d,RUNTIME_METADATA_SWITCH);
    return why;
}
static int board_read(void *context,uint32_t address,void *out,uint32_t length)
{
    (void)context;
    uint32_t physical=address>=0x48000400u && address<0x4ff00000u?address-0x08000000u:address;
    if(!((physical>=0x40000400u && physical<0x47f00000u && length<=0x47f00000u-physical) ||
         (address>=0x10000000u && address<0x10100000u && length<=0x10100000u-address))) return 0;
    const volatile uint8_t *from=(const volatile uint8_t *)(uintptr_t)address;uint8_t *to=out;
    for(uint32_t i=0;i<length;i++) to[i]=from[i];
    return 1;
}
#ifdef MODWERK_RUNTIME_UI_ROOTS
/* A host test supplies its own reader and image addresses; the unit reads its own memory. */
#ifndef MODWERK_UI_ROOTS_READ
#define MODWERK_UI_ROOTS_READ board_read
#endif
#ifndef MW_IMAGE_ADDRESS
#define MW_IMAGE_ADDRESS(p) ((uint32_t)(uintptr_t)(p))
#endif
/* The roots as the switch will leave them: the leaving module's own sites read as stock (loader.c
 * modwerk_runtime_site_view). A stock definition the module itself patched to call its code is put back by that
 * switch, so it does not hold the module: Micro Timing points TRACK TRIG EDIT's LEVEL entry (0x400d01f2) at its own
 * handler, and once the page had been opened its layer stayed reachable, refusing every Undo and recover until a
 * power cycle (#1386, an MKII, 19 November 2026). */
static int ui_read_after(void *image,uint32_t address,void *out,uint32_t length)
{
    if(!MODWERK_UI_ROOTS_READ(0,address,out,length)) return 0;
    uint32_t physical=address>=0x48000400u && address<0x4ff00000u?address-0x08000000u:address;
    modwerk_runtime_site_view(image,physical,out,length);
    return 1;
}
/* A window, page or key layer of `from`'s image is still open: the stock UI roots, as its switch out will leave them,
 * name its allocation (code, data or BSS). The admission below refuses an ordinary module's retirement on it
 * (RUNTIME_UI_OPEN), and IN USE asks it for the same module. */
static int ui_open(const struct runtime_dsp *from)
{
    if(!from->present || !from->image_bytes) return 0;
    uint32_t lo=MW_IMAGE_ADDRESS(from->image),hi=lo+from->image_bytes;
    struct runtime_owner owner;
    if(modwerk_runtime_owner_at((uintptr_t)from->image,&owner) && owner.extent_bytes)
        lo=(uint32_t)owner.owned_extent,hi=lo+owner.extent_bytes;
    return machine_ui_lifetime(ui_read_after,(void *)(uintptr_t)from->image,lo,hi)!=MACHINE_CLEAR;
}
#endif
int modwerk_machine_metadata_admit(const struct runtime_dsp *from,struct runtime_dsp *to,
    const struct runtime_context *context,enum runtime_metadata_operation operation)
{
#ifndef MODWERK_HOST
    uint32_t sr;
    __asm__ __volatile__("move.w %%sr,%0" : "=d"(sr) :: "memory");
    if((sr&0x0700u)<0x0400u) return RUNTIME_BUSY;
#endif
#if RUNTIME_SITE_EVENTS && defined(MODWERK_EV_SCALE_SNAP)
    /* The base owns the project's scale (elekloader/scale.c, #1145). Scale Quantizer (SHA256("quantizer")[:4]) and FM
     * Synth (SHA256("synth")[:4]) as published still keep their own 24-scale SCALE, ROOT and FOLLOW and write the
     * project's '#SEQUENCER_SCALE' lines, so beside the base's rows they would play one scale while the rows show
     * another. Until their updates read the base's state (owner, #1145, 24 November 2026: refusing them is fine in
     * the draft), neither is installed, at PREPARE or SWITCH; removing one stays allowed. The base reads the
     * projects they saved: their scale comes back on the base's rows. */
    if(to && to->present && (to->module==0x7e9d5687u || to->module==0xe8c3e4fau)) return RUNTIME_CONFLICT;
#endif
#ifdef MODWERK_RESIDENT_STOCK_HOOKS
    /* Trusted resident controllers (controller_board.c): disabled before unpublishing. */
    {
        int modwerk_controller_admit(const struct runtime_dsp *,const struct runtime_dsp *,enum runtime_metadata_operation);
        int why=modwerk_controller_admit(from,to,operation);
        if(why) return why;
    }
#endif
    {
        int why=mw_sample_action_admission(from,to,operation);
        if(why) return why;
    }
    {
        int why=usb_function_admission(to,operation);
        if(why) return why;
    }
    /* Also examines START-only and truncated declarations: they must not bypass admission just because they have
     * no complete ot_machines record. No stock roots/MMIO are read for this format and same-package check. */
    {
        int why=machine_contributor_validate(to,operation);
        if(why) return why;
    }
    unsigned family=table_metadata_family(modwerk_table_declarations,from)|table_metadata_family(modwerk_table_declarations,to);
    /* A machine contributed to the base's ot_machines table: an independent package, never a group. */
    int contributor=machine_contribution(from) || machine_contribution(to);
    if(!((from->flags|to->flags)&RUNTIME_GROUP_METADATA) && !family && !contributor) {
#ifdef MODWERK_RUNTIME_UI_ROOTS
        /* Any module may open a window or push a key layer whose callbacks run its code (the Tuner's UP + TEMPO
         * window). Before its image is retired (removed, replaced or undone), the stock UI roots must not name any
         * of its allocation, code, data or BSS: refused while they do. Contributed machines run their UI and Part checks below. */
        if(from->image!=to->image && ui_open(from)) return RUNTIME_UI_OPEN;
        /* And a task paused inside its code (between opening a window and pushing its layer, say) keeps the old
         * image: the loader's paused-task and reclaim checks cover the whole image (loader.c retiring()). */
        to->foreign_roots=to->present;
#else
        to->foreign_roots=0;
#endif
        return RUNTIME_OK;
    }
    uint32_t bank=MW_MACHINE_BANK();
    if(contributor) {
        to->foreign_roots=0;
        /* VECTOR owns a stock key definition. Its original handler is restored by
         * the switch, while cached callbacks and all Part copies remain live roots. */
#ifdef MODWERK_RUNTIME_UI_ROOTS
        machine_memory_read read_ui=ui_read_after;
#else
        machine_memory_read read_ui=board_read;
#endif
        int why=machine_contributor_admission(from,to,read_ui,board_read,(void *)from->image,bank,operation);
        if(why) return why;
        if(!((from->flags|to->flags)&RUNTIME_GROUP_METADATA) && !family) return RUNTIME_OK;
    }
    int why=machine_metadata_admission(modwerk_machine_declarations,from,to,board_read,0,bank);
    if(why) return why;
    why=table_machine_association(modwerk_machine_declarations,modwerk_table_declarations,from);
    if(why) return why;
    why=table_machine_association(modwerk_machine_declarations,modwerk_table_declarations,to);
    if(why) return why;
    if(family) {
        struct runtime_span span[RUNTIME_PAUSED];
        unsigned count=modwerk_machine_paused(span,RUNTIME_PAUSED,context);
        why=table_metadata_admission(modwerk_table_declarations,from,to,operation,board_read,0,span,count);
        if(why) return why;
    }
    to->foreign_roots=to->present && ((to->flags&RUNTIME_GROUP_METADATA) || table_metadata_family(modwerk_table_declarations,to) ||
                                      machine_contribution(to));
    return RUNTIME_OK;
}
/* IN USE (ep0.c, in_use.h), under the stable lock: what of this board's admission above would refuse a change of the
 * live module `from` as in use, its removal (`removed`) or its replacement by a package of the same module (the same
 * machine, table family and group). Each check is the one the admission runs, in its order and with its arguments at
 * PREPARE: the first that holds gives *refusal (RUNTIME_IN_USE or, for an ordinary module's open window,
 * RUNTIME_UI_OPEN), and every one that holds adds its MACHINE_HELD_* bit. A leaving contributed machine's Part copies go
 * into where[] (machine_contributor_held). Reads only: nothing is quiesced, retired or planned for the switch. */
unsigned modwerk_machine_holds(const struct runtime_dsp *from,int removed,const struct runtime_context *context,
    uint8_t where[8],unsigned *refusal)
{
    unsigned held=0;
    *refusal=RUNTIME_OK;
    if(!from || !from->present) return 0;
#ifdef MODWERK_RESIDENT_STOCK_HOOKS
    int modwerk_controller_in_use(const struct runtime_dsp *); /* controller_board.c */
    if(modwerk_controller_in_use(from)) held|=MACHINE_HELD_UNPLACED,*refusal=RUNTIME_IN_USE;
#endif
    unsigned family=table_metadata_family(modwerk_table_declarations,from);
    const uint8_t *machine=machine_contribution(from);
    if(!(from->flags&RUNTIME_GROUP_METADATA) && !family && !machine) {
#ifdef MODWERK_RUNTIME_UI_ROOTS
        if(ui_open(from)) { held|=MACHINE_HELD_PAGE; if(!*refusal) *refusal=RUNTIME_UI_OPEN; }
#endif
        return held;
    }
    uint32_t bank=MW_MACHINE_BANK();
    if(machine && removed) { /* a replacement contributes the same machine: nothing leaves */
#ifdef MODWERK_RUNTIME_UI_ROOTS
        machine_memory_read read_ui=ui_read_after;
#else
        machine_memory_read read_ui=board_read;
#endif
        unsigned leaving=machine_contributor_held(machine,from,read_ui,board_read,(void *)from->image,bank,RUNTIME_METADATA_PREPARE,where);
        if(leaving && !*refusal) *refusal=RUNTIME_IN_USE;
        held|=leaving;
    }
    if(from->flags&RUNTIME_GROUP_METADATA) {
        struct runtime_dsp to=*from;
        if(removed) { to=(struct runtime_dsp){0}; to.module=from->module; }
        if(machine_metadata_admission(modwerk_machine_declarations,from,&to,board_read,0,bank)==RUNTIME_IN_USE) {
            held|=MACHINE_HELD_UNPLACED;
            if(!*refusal) *refusal=RUNTIME_IN_USE;
        }
    }
    if(family) {
        struct runtime_span span[RUNTIME_PAUSED];
        unsigned count=modwerk_machine_paused(span,RUNTIME_PAUSED,context);
        if(table_metadata_held(modwerk_table_declarations,from,board_read,0,span,count)) {
            held|=MACHINE_HELD_UNPLACED;
            if(!*refusal) *refusal=RUNTIME_IN_USE;
        }
    }
    return held;
}
