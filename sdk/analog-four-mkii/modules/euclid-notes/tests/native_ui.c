/* SPDX-License-Identifier: GPL-3.0-or-later */
/* UI-only emulator harness: no note generation or hardware qualification. */
#include "stock_ui.h"
#include "stock_a4.h"
#include "store_a4.h"
#include "settings_codec.h"
#include "ui.h"
static en_pattern patterns[4];
static int initialized;
const char *en_a4_feedback(const en_a4_selection *selection)
{
    return en_status_text(&patterns[selection->index]);
}
int en_a4_turn(const en_a4_selection *selection, unsigned page, unsigned knob, int detents)
{
    return en_turn(&patterns[selection->index], page, knob, detents);
}
static void changed(unsigned track)
{
    en_a4_selection selection;
    if(!en_a4_selected(&selection) || track!=selection.index)return;
    void *raw=*(void **)((unsigned char *)selection.pattern+0x10);
    en_a4_preferences_write(raw,track,&patterns[track].settings);
    en_settings got=en_defaults();
    uint32_t expected[2],actual[2];
    volatile uint32_t *status=(volatile uint32_t *)0x47bff100u;
    en_settings_pack(&patterns[track].settings,expected);
    if(en_a4_preferences_read(raw,track,&got)) {
        en_settings_pack(&got,actual);
        if(expected[0]==actual[0] && expected[1]==actual[1]) {
            *status|=1u<<track;
            return;
        }
    }
    *status|=1u<<(track+16);
}
void en_ui_test_tick(void *ctrl)
{
    (void)ctrl;
    if(!initialized) {
        for(unsigned i=0;i<4;++i)en_init(&patterns[i],1234+i);
        en_a4_ui_bind(patterns,changed);
        initialized=1;
    }
    volatile unsigned char *mailbox=(volatile unsigned char *)0x47bff000u;
    for(unsigned i=0;i<4;++i) {
        const unsigned char *settings=(const unsigned char *)&patterns[i].settings;
        for(unsigned j=0;j<sizeof(en_settings);++j)mailbox[i*32+j]=settings[j];
    }
}
void *memcpy(void *dst,const void *src,unsigned n)
{
    unsigned char *d=dst;const unsigned char *s=src;
    while(n--)*d++=*s++;
    return dst;
}
