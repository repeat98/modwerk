/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "stock_ui.h"
#include "stock_a4.h"
#include "display.h"
#include "analog-four-mk2/pages.h"

#define PAGE_FIRST 50
#define INVALIDATE ((void (*)(void *))0x40061a58u)
#define FILL ((void (*)(void *,int,int,int,int,int))0x40059f1au)
/* Only our two core-created objects receive this vtable. The stock table is
 * copied from the developer's running OS at runtime, never shipped as data.
 * Two RTTI words precede 52 ParameterPageView virtual methods on OS 1.56. */
static uintptr_t view_methods[54];
static uintptr_t encoder_methods[5];
static en_pattern *patterns;
static void (*on_change)(unsigned);
static int8_t fractions[4][EN_PAGES][EN_KNOBS];

void en_a4_ui_bind(en_pattern states[4], void (*changed)(unsigned))
{
    patterns = states;
    on_change = changed;
}

static unsigned page_of(void *view)
{
    return *(const uint32_t *)((const uint8_t *)view + 0x80) - PAGE_FIRST;
}
static void rectangle(void *bmp,int x,int y,int w,int h,int colour)
{
    /* Stock's bitmap primitive counts Y upward; the portable renderer uses
     * top-left coordinates. Keep this conversion at the native boundary. */
    FILL(bmp,x,64-y-h,x+w-1,63-y,colour);
}
static void draw(void *view,void *bmp)
{
    en_a4_selection s;
    unsigned page=page_of(view);
    if (patterns && page < EN_PAGES && en_a4_selected(&s)) {
        int length = en_a4_track_length(&s);
        if (length < 2 || length > EN_STEPS) length = patterns[s.index].settings.steps;
        en_draw(&patterns[s.index], page, s.index, (unsigned)length,
                page == 1 ? en_a4_feedback(&s) : 0, rectangle, bmp);
    }
}
static int encoder(void *view,const int32_t *event)
{
    en_a4_selection s;
    unsigned page=page_of(view),knob=(unsigned)event[3];
    if(!patterns || page>=EN_PAGES || knob>=EN_KNOBS || !en_a4_selected(&s))return 0;
    /* A4 MKII panel encoder counts: four counts per ordinary value detent.
     * Keep partial counts; do not derive control values from event frequency. */
    int count=event[4];
    if(count>127)count=127;
    if(count< -127)count=-127;
    int total=fractions[s.index][page][knob]+count;
    int detents=total/4;
    fractions[s.index][page][knob]=(int8_t)(total-detents*4);
    if(detents && en_a4_turn(&s,page,knob,detents)) {
        if(on_change && page==1 && knob==9 && detents>0)on_change(s.index);
        INVALIDATE(view);
    }
    return 1;
}
static int encoder_interface(void *interface,const int32_t *event)
{
    return encoder((uint8_t *)interface-4,event);
}
static int32_t shown(void *view)
{
    en_a4_selection s;
    if(!patterns || !en_a4_selected(&s))return 0;
    uintptr_t **table=(uintptr_t **)view;
    if(*table==&view_methods[2])return 1;
    if((uintptr_t)*table!=0x4018d650u)return 0;
    if(!view_methods[2]) {
        for(unsigned i=0;i<54;++i)view_methods[i]=(*table)[(int)i-2];
        view_methods[2+4]=(uintptr_t)draw;
        view_methods[2+18]=(uintptr_t)encoder;
        const uintptr_t *original=*(const uintptr_t **)((uint8_t *)view+4);
        for(unsigned i=0;i<5;++i)encoder_methods[i]=original[(int)i-2];
        encoder_methods[4]=(uintptr_t)encoder_interface;
    }
    *table=&view_methods[2];
    *(uintptr_t **)((uint8_t *)view+4)=&encoder_methods[2];
    return 1;
}
const struct core_page en_euclid_page={PAGE_FIRST,EN_RHYTHM_PAGE_TITLE,{0}};
const struct core_page en_vary_page={PAGE_FIRST+1,"VARY",{0}};
/* NOTE belongs to the shared list; shown limits these entries to synth tracks. */
const struct core_view_page en_euclid_view={CORE_TRACK_ALL,CORE_KEY_NOTE,PAGE_FIRST,shown};
const struct core_view_page en_vary_view={CORE_TRACK_ALL,CORE_KEY_NOTE,PAGE_FIRST+1,shown};
