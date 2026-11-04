/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
#include "stock_a4.h"
#include "stock_ui.h"
#include "apply_a4.h"
#include "ui.h"
static en_pattern patterns[4];
static int initialized;
static void generate(unsigned track)
{
    en_a4_selection s;
    if(!en_a4_selected(&s) || s.index!=track)return;
    if(*(volatile const uint32_t *)0x80006a88u) {en_status("STOP FIRST");return;}
    const uint8_t *raw=*(const uint8_t **)((uint8_t *)s.track+0x10);
    for(unsigned i=0;i<64;++i)if(raw[i*2+1]&3) {en_status("TRACK USED");return;}
    patterns[track].settings.enabled=1;
    en_status(en_a4_apply(&s,&patterns[track]) ? "GENERATED" : "TRY AGAIN");
}
void en_tick(void *ctrl)
{
    (void)ctrl;
    if(!initialized) {
        for(unsigned i=0;i<4;++i)en_init(&patterns[i],1234+i);
        en_a4_ui_bind(patterns,generate);initialized=1;
    }
    en_a4_selection s;
    if(en_a4_selected(&s)) {
        int n=((int (*)(void *))0x400b518eu)(s.track);
        if(n>=2 && n<=64) {
            patterns[s.index].settings.steps=(uint8_t)n;
            en_normalize(&patterns[s.index].settings);
        }
    }
}
void *memcpy(void *dst,const void *src,unsigned n)
{
    unsigned char *d=dst;const unsigned char *s=src;
    while(n--)*d++=*s++;
    return dst;
}
