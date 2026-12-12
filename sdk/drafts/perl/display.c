/* SPDX-License-Identifier: MIT */
#include "panel.h"
#include "cutoff_hz.h"
/* Stock 1.40C small-font primitive, called only on a caller-owned image. */
typedef void (*stock_text)(uint32_t, uint32_t *, int, int, int, const char *);
static void text(uint32_t *surface, int x, int y, const char *value) {
    ((stock_text)0x40012bd8u)(0x400ba876u, surface, x, 59 - y, -1, value);
}
static void number(char buf[6], int value, bool signed_value, bool seconds) {
    unsigned i = 0;
    if (value < 0) {
        buf[i++] = '-';
        value = -value;
    } else if (signed_value && value)
        buf[i++] = '+';
    if (value >= 10000)
        buf[i++] = '0' + value / 10000;
    if (value >= 1000)
        buf[i++] = '0' + value / 1000 % 10;
    if (value >= 100)
        buf[i++] = '0' + value / 100 % 10;
    if (value >= 10)
        buf[i++] = '0' + value / 10 % 10;
    buf[i++] = '0' + value % 10;
    if (seconds)
        buf[i++] = 's';
    buf[i] = 0;
}
/* Stock knob formatter receives the normalized pointer position. Keep the
 * actual signed duration for the synchronous text callback. */
static int shown_seconds;
static void seconds_label(char *buf, int position) {
    (void)position;
    number(buf, shown_seconds, true, false);
}
typedef void (*stock_dial)(int, int, int, int, int, void (*)(char *, int), uint32_t *);
typedef void (*stock_rect)(uint32_t *, int, int, int, int, int);
/* Top-left LCD coordinates. The stock blitter uses bottom-left coordinates. */
static void pixel(unsigned char *lcd, int x, int y, bool ink) {
    unsigned char *dst = lcd + x*8 + 7-y/8;
    unsigned bit = 1u << (y%8);
    *dst = (*dst & ~bit) | (ink ? bit : 0);
}
static void centered(uint32_t *surface, int center, int top, const char *label) {
    unsigned chars = 0;
    while (label[chars]) ++chars;
    /* Stock 3px glyph on a 4px advance; exclude the trailing spacer. */
    text(surface, center - (int)(chars*4-1)/2, top, label);
}
static void selector(unsigned char *lcd, int center, int top, unsigned step, unsigned last) {
    int stop = 4 + 10*(int)step/(int)last;
    for (int y=0; y<7; ++y)
        for (int x=0; x<17; ++x)
            pixel(lcd, center-8+x, top+y,
                  !x || x==16 || !y || y==6 || x==stop || (x>stop && (x+y)%2));
}
static void dial(uint32_t *surface, int center, int top, unsigned position) {
    typedef void (*bitmap)(const void *, uint32_t *, int, int);
    bitmap blit = (bitmap)0x400128a8u;
    const void *const *pointers = (const void *const *)0x400bdb6eu;
    blit((const void *)0x400bd15au, surface, center-5, 53-top);
    blit(pointers[position], surface, center-3, 55-top);
    /* Only the popup uses this helper. The isolated stock scale dot sits two
     * rows above the rim, touching the last row of the dense setup labels. */
    pixel((unsigned char *)(uintptr_t)surface[3],center,top-2,false);
}
/* Half the available width belongs to each time control. The scale gives
 * the first ten seconds one pixel each and compresses the longer settings. */
static int span(unsigned seconds) {
    if (seconds <= 10) return 2 + seconds;
    return 12 + (seconds - 10) * 7 / 110;
}
static void envelope(unsigned char *lcd, const struct perl_settings *s) {
    int attack = span(s->in_seconds), release = span(s->out_seconds);
    int start = 10, peak = start+attack, fall = 32, end = fall+release;
    int previous = 43;
    for (int x=start; x<=end; ++x) {
        int y = 22;
        if (x < peak)
            y = 43 - (int)(21 * perl_shape((x-start)*PERL_ONE/attack,s->curve)/PERL_ONE);
        else if (x > fall)
            y += (int)(21 * perl_shape((x-fall)*PERL_ONE/release,s->curve)/PERL_ONE);
        int bottom = previous>y ? previous : y, top = previous<y ? previous : y;
        for (int row=top; row<=bottom; ++row) pixel(lcd,x,row,true);
        previous=y;
    }
    for (int x=start; x<=51; x+=2) pixel(lcd,x,45,true);
    for (int y=24; y<44; y+=2) {
        pixel(lcd,peak,y,true);
        pixel(lcd,end,y,true);
    }
}
void perl_draw(const struct perl_panel *panel, const struct perl_bank *bank,
               unsigned char *pixels) {
    if (!panel->visible)
        return;
    uint32_t surface[7];
    for (unsigned i = 0; i < 7; i++)
        surface[i] = ((const volatile uint32_t *)0x400bf10au)[i];
    surface[3] = surface[4] = (uintptr_t)pixels;
    const struct perl_track *t = &bank->track[panel->track];
    char value[6];
    if (!panel->setup) {
        if (panel->page == AMP_MAIN) {
            /* F shares BAL's row, stock label baseline and native dial origin. */
            shown_seconds = t->armed;
            int position = ((shown_seconds + 120) * 127 + 120) / 240;
            ((stock_dial)0x400479b4u)(100, 8, 5, position, 0, seconds_label, surface);
            centered(surface, 109, 31, perl_label(panel,bank,5));
        } else {
            /* Inside the unused F cell of the modal window, below its divider. */
            ((stock_rect)0x40012254u)(surface, 101, 5, 118, 24, 0);
            centered(surface,109,38,"PERL");
            selector(pixels,109,46,0,1);
            centered(surface,109,56,"EDIT");
        }
        return;
    }
    /* The invoking page can be either MAIN or SETUP. Clear only the modal
     * columns, then draw the native AMP window border and inverse title tab. */
    for (int x=7; x<=120; ++x) {
        for (int byte=0; byte<8; ++byte) pixels[x*8+byte]=0;
        if (x==7) continue;
        if (x<120 && x!=41 && x!=87) pixel(pixels,x,0,true);
        if (x>=41 && x<=87) pixel(pixels,x,1,true);
        pixel(pixels,x,62,true);
        if (x>=10) pixel(pixels,x,63,true);
        if (x==8 || x>=119)
            for (int y=9; y<=61; ++y) pixel(pixels,x,y,true);
    }
    centered(surface,64,2,"PERL SETUP");
    char track[] = {'T', (char)('1'+panel->track), 0};
    centered(surface,109,2,track);
    for (int x=8; x<=120; ++x)
        for (int y=2; y<=8; ++y) pixels[x*8+7-y/8] ^= 1u<<(y%8);
    for (int y=10; y<=61; ++y) {
        pixel(pixels,54,y,true);
        if (y%2) {
            pixel(pixels,76,y,true);
            pixel(pixels,98,y,true);
        }
    }
    for (int x=55; x<=118; x+=2) pixel(pixels,x,35,true);
    const struct perl_settings *s = &t->settings;
    envelope(pixels,s);
    const char *modes[] = {"VOL","LP","HP","V+LP","V+HP"};
    const char *curves[] = {"LIN","EXP","S"};
    for (unsigned k=0; k<6; ++k) {
        int center=65+(k%3)*22, y=k<3 ? 10 : 37;
        const char *v=value;
        unsigned position=0;
        centered(surface,center,y,k==5 ? "CRV" : perl_label(panel,bank,k));
        switch (k) {
        case 0: case 1: {
            unsigned seconds=k ? s->out_seconds : s->in_seconds;
            number(value,seconds,false,true);
            position=(seconds-1)*127/119;
            break;
        }
        case 2: v=modes[s->mode]; break;
        case 3: number(value,perl_cutoff_hz[s->cutoff],false,false);
                if (s->mode==VOL) v="--";
                position=s->cutoff; break;
        case 4: number(value,s->resonance,false,false); if (s->mode==VOL) v="--";
                position=s->resonance*127/5; break;
        default: v=curves[s->curve]; break;
        }
        if (k==2 || k==5) selector(pixels,center,y+8,k==2 ? s->mode : s->curve,
                                     k==2 ? VOL_HP : SMOOTH);
        else dial(surface,center,y+7,position);
        centered(surface,center,y+19,v);
    }
}
