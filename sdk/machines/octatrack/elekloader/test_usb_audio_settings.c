/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <string.h>
#include "../module-adapters/usb_audio_settings.c"

volatile uint8_t mwua_requested, mwua_active;
static uint32_t input[3*20], output[3*20];
static uint32_t select_option(uint32_t saved, const char *field, const char *option)
{
    struct modwerk_choice_page group = {0}, page = {0};
    audio_page(saved, MODWERK_SETTING_FIELDS, &group);
    for (unsigned i=0; i<group.count; ++i) if (!strcmp(group.names[i],field)) {
        audio_page(saved, i, &page);
        for (unsigned j=0; j<page.count; ++j) if (!strcmp(page.names[j],option))
            return audio_choose(saved,i,j);
    }
    assert(0);
    return 0;
}
static void verify_pairs(const unsigned *pairs, unsigned n, unsigned fs)
{
    memset(output, 0xff, sizeof output);
    mwua_copy(output, input, 3, fs);
    for (unsigned f=0; f<3; ++f) for (unsigned i=0; i<n; ++i) for (unsigned side=0; side<2; ++side)
        assert(output[(f*n+i)*2+side] == (pairs[i] == SILENCE ? 0 : input[f*20+pairs[i]*2+side]));
    if (n < 10) assert(output[3*n*2] == UINT32_MAX);
}
static void apply(uint32_t w)
{
    audio_apply(w);
    mwua_active = mwua_requested;
    mwua_begin_frame();
}
/* One lap of the ring: a track the producer started storing again is routed only after it. */
static void settle(void)
{
    for (unsigned i = 0; i < RING_BLOCKS; ++i) mwua_begin_frame();
}
int main(void)
{
    for (unsigned i=0; i<60; ++i) input[i]=0x100+i*19;
    apply(1); assert(mwua_off && mwua_active==USB20);
    apply(2); assert(!mwua_off && !mwua_direct);
    verify_pairs((unsigned[]){10,10,10,10,10,10,10,10,8,9},10,0);
    assert(select_option(0,"OUTPUT MODE","OFF") == 1);
    assert(select_option(1,"OUTPUT MODE","MAIN + CUE ONLY") == 2);
    assert(select_option(2,"OUTPUT MODE","ALL CHANNELS") == 0);
    uint32_t w=0;
    apply(w); assert(mwua_direct && mwua_fs_sum && !mwua_post);
    for (unsigned i=0; i<LAYOUTS; ++i) {
        w=select_option(w,"LAYOUT",layouts[i]);
        apply(w); settle(); assert(mwua_active==profiles[i] && mwua_pairs==counts[i]);
        assert(mwua_no_tracks == (i == MAIN_CUE || i == MAIN));
        assert(mwua_run_words == (i == MAIN_CUE ? 4u : i == MAIN || i == MASTER ? 2u : i == TRACKS ? 16u : 0u));
        assert(mwua_run_off == (i == MAIN_CUE || i == MAIN ? 64u : i == MASTER ? 56u : 0u));
        unsigned expected[10];
        for (unsigned j=0; j<counts[i]; ++j) expected[j]=first[i]+j;
        verify_pairs(expected,counts[i],0);
        if (i<=TRACKS) {
            w=select_option(w,"TRACK TAP","POST LEVEL");
            apply(w); assert(mwua_post && mwua_fs_sum);
            w=select_option(w,"TRACK TAP","PRE LEVEL");
            apply(w); assert(!mwua_post && mwua_fs_sum);
        } else verify_pairs(expected,1,1);
    }
    /* MAIN to TRACK 8 shares a profile (no reconnect): the producer stores track words again, and the ring holds
     * older ones for a lap, so track 8 is silent for RING_BLOCKS frames, then routed. */
    w=select_option(w,"LAYOUT","MAIN"); apply(w); settle();
    assert(mwua_no_tracks && mwua_run_words == 2u && mwua_run_off == 64u && mwua_sent_words == 0x30000u);
    w=select_option(w,"LAYOUT","TRACK 8/MASTER"); apply(w);
    assert(!mwua_no_tracks && !mwua_run_words && !mwua_sent_words && mwua_fs_pair == SILENCE);
    verify_pairs((unsigned[]){SILENCE},1,0);
    for (unsigned i = 1; i < RING_BLOCKS; ++i) mwua_begin_frame();
    verify_pairs((unsigned[]){SILENCE},1,0);
    mwua_begin_frame();
    verify_pairs((unsigned[]){7},1,0); verify_pairs((unsigned[]){7},1,1);
    assert(!mwua_no_tracks && mwua_sent_words == 0xc000u && mwua_run_words == 2u && mwua_run_off == 56u);
    /* MAIN + CUE ONLY keeps storing the tracks (the full-speed sum reads them), so ALL CHANNELS copies at once. */
    w=select_option(w,"LAYOUT",layouts[0]); apply(w); settle();
    w=select_option(w,"OUTPUT MODE","MAIN + CUE ONLY"); apply(w); settle();
    assert(!mwua_direct && !mwua_no_tracks); /* the full-speed sum still reads the tracks */
    w=select_option(w,"OUTPUT MODE","ALL CHANNELS"); apply(w);
    assert(mwua_direct);
    w=select_option(w,"LAYOUT",layouts[0]); apply(w);
    w=select_option(w,"SEND TO","OUTBOX 8");
    audio_apply(w); mwua_begin_frame();
    assert(mwua_requested==OUTBOX8 && mwua_active==USB20 && mwua_pairs==10);
    mwua_active=mwua_requested; mwua_begin_frame();
    w=select_option(w,"ASSIGN IN ORDER","ASSIGN"); apply(w); settle();
    verify_pairs((unsigned[]){0,1,2,3},4,0);
    w=select_option(w,"OUT 1/2","CUE");
    w=select_option(w,"OUT 3/4","TRACK 8");
    w=select_option(w,"OUT 5/6","OFF");
    w=select_option(w,"OUT 7/8","CUE"); apply(w); settle();
    verify_pairs((unsigned[]){9,7,10,9},4,0);
    verify_pairs((unsigned[]){9},1,1);
    w=select_option(w,"OUTPUT MODE","MAIN + CUE ONLY"); apply(w);
    verify_pairs((unsigned[]){9,10,10,9},4,0);
    w=select_option(w,"LAYOUT","MAIN"); apply(w);
    verify_pairs((unsigned[]){10,10,10,10},4,0);
    w=select_option(w,"ASSIGN IN ORDER","ASSIGN"); apply(w); settle();
    verify_pairs((unsigned[]){8,10,10,10},4,0);
    return 0;
}
