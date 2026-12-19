/* SPDX-License-Identifier: GPL-3.0-or-later
 * USB Audio 0.4.3's packet runs, skipped track stores and silent lap (usb_audio_settings.c), on the host.
 * Compiled and run by test_usb_audio_package.py. */
#include <assert.h>
#include <string.h>
#include "../machines/octatrack/module-adapters/usb_audio_settings.c"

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
static void apply(uint32_t w)
{
    audio_apply(w);
    mwua_active = mwua_requested;
    mwua_begin_frame();
}
/* What the packet copy sends while the flag is up: mwua_copy_fresh, else the routes. */
static void sent(const unsigned *pairs, unsigned n, unsigned fs)
{
    memset(output, 0xff, sizeof output);
    (mwua_tracks_stale ? mwua_copy_fresh : mwua_copy)(output, input, 3, fs);
    for (unsigned f=0; f<3; ++f) for (unsigned i=0; i<n; ++i) for (unsigned side=0; side<2; ++side)
        assert(output[(f*n+i)*2+side] == (pairs[i] == SILENCE ? 0 : input[f*20+pairs[i]*2+side]));
}
static void blocks(unsigned n) { while (n--) mwua_begin_frame(); }
int main(void)
{
    for (unsigned i=0; i<60; ++i) input[i]=0x100+i*19;
    uint32_t w=0;
    apply(w);
    /* Each layout: which words the producer may skip, and the run the packet copy moves. */
    static const unsigned no_tracks[LAYOUTS] = {0, 0, 1, 1, 0};
    static const unsigned words[LAYOUTS] = {0, 16, 4, 2, 2}, offset[LAYOUTS] = {0, 0, 64, 64, 56};
    for (unsigned i=0; i<LAYOUTS; ++i) {
        w=select_option(w,"LAYOUT",layouts[i]); apply(w); blocks(RING_BLOCKS);
        assert(mwua_no_tracks == no_tracks[i] && !mwua_tracks_stale);
        assert(mwua_run_words == words[i] && mwua_run_off == (words[i] ? offset[i] : 0u));
    }
    /* ALL CHANNELS copies directly; MAIN + CUE ONLY keeps storing the tracks for the full-speed sum. */
    w=select_option(w,"LAYOUT",layouts[0]); apply(w); blocks(RING_BLOCKS);
    assert(mwua_direct && !mwua_run_words && !mwua_no_tracks);
    w=select_option(w,"OUTPUT MODE","MAIN + CUE ONLY"); apply(w);
    assert(!mwua_direct && !mwua_no_tracks && !mwua_tracks_stale);
    w=select_option(w,"OUTPUT MODE","ALL CHANNELS"); apply(w);
    /* POST LEVEL reads the tracks: never skipped. */
    w=select_option(w,"LAYOUT","TRACKS"); w=select_option(w,"TRACK TAP","POST LEVEL"); apply(w);
    assert(mwua_post && !mwua_no_tracks && mwua_run_words == 16u);
    w=select_option(w,"TRACK TAP","PRE LEVEL"); apply(w);
    /* MAIN to TRACK 8 shares a profile (no reconnect): the routes change at once, but track 8 is sent silent until
     * the producer has stored its words for a whole lap of the ring; Main is never stale. */
    w=select_option(w,"LAYOUT","MAIN"); apply(w); blocks(RING_BLOCKS);
    assert(mwua_no_tracks && !mwua_tracks_stale);
    sent((unsigned[]){8},1,0); sent((unsigned[]){8},1,1);
    w=select_option(w,"LAYOUT","TRACK 8/MASTER"); apply(w);
    assert(!mwua_no_tracks && mwua_tracks_stale && mwua_run_words == 2u && mwua_run_off == 56u);
    mwua_copy(output, input, 3, 0); assert(output[0] == input[14] && output[1] == input[15]); /* the routes as before */
    sent((unsigned[]){SILENCE},1,0); sent((unsigned[]){SILENCE},1,1);
    blocks(RING_BLOCKS - 1);
    assert(mwua_tracks_stale);
    blocks(1);
    assert(!mwua_tracks_stale);
    sent((unsigned[]){7},1,0); sent((unsigned[]){7},1,1);
    /* The 16 tracks after MAIN: the same lap. */
    w=select_option(w,"LAYOUT","MAIN"); apply(w); blocks(4);
    w=select_option(w,"LAYOUT","TRACKS"); apply(w);
    assert(mwua_tracks_stale);
    sent((unsigned[]){SILENCE,SILENCE,SILENCE,SILENCE,SILENCE,SILENCE,SILENCE,SILENCE},8,0);
    blocks(RING_BLOCKS);
    assert(!mwua_tracks_stale);
    sent((unsigned[]){0,1,2,3,4,5,6,7},8,0);
    return 0;
}
