#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#define DUCK_HOST
static uint32_t NOW, BANK, PART;
static unsigned page=4;
static uint8_t values[]={80,20,60,1,0};
static const volatile uint8_t *controls(unsigned t, unsigned p) {
    return t==1 && p==page ? values : NULL;
}
#include "panel.c"

static unsigned lit(unsigned x, unsigned y) {
    return panel.pixels[8*x+7-(y>>3)] & (1u<<(y&7));
}

int main(int argc, char **argv) {
    (void)argv;
    u8 frame[1024]={0};
    NOW=UINT32_MAX-10;
    duck_turn(0xff01,25,20);
    duck_draw(frame);
    assert(!lit(4,15) && lit(4,50) && lit(5,50) && lit(18,50) && lit(28,50) && lit(64,33) && lit(100,15));
    assert(lit(43,1) && !lit(0,1));
    if (argc>1)
        for (unsigned y=0;y<64;y++)
            for (unsigned x=0;x<128;x++) putchar(lit(x,y)?255:0);
    NOW+=HOLD-1;
    duck_draw(frame);
    assert(panel.page==4);
    memset(frame,0,sizeof frame);
    NOW++;
    duck_draw(frame);
    assert(!panel.page && !frame[43*8+7]);
    page=3;
    duck_turn(1,20,60);
    duck_draw(frame);
    assert(panel.page==3 && lit(86,1));
    page=4;
    duck_draw(frame);
    assert(!panel.page);
    duck_turn(1,24,80);
    duck_turn(1,27,1);
    assert(!panel.page);
    duck_turn(1,24,80);
    PART++;
    duck_draw(frame);
    assert(!panel.page);
    plot(100,0,0,0);
    assert(lit(4,15) && !lit(4,30));
    plot(100,0,100,0);
    assert(lit(4,59) && lit(124,59));
    plot(100,50,0,0);
    assert(lit(64,59) && lit(65,15));
    plot(100,50,100,0);
    assert(lit(4,59) && lit(5,59) && lit(124,59));
    plot(100,25,60,0);
    assert(lit(118,15) && lit(120,31) && lit(124,59));
    plot(100,25,60,1);
    assert(lit(124,15) && !lit(124,59));
    plot(100,100,0,0);
    assert(lit(4,59) && lit(124,59) && !lit(4,15));
    for(unsigned a=0;a<=100;a++)
        for(unsigned r=0;r<=100;r++) plot(100,a,r,0);
    return 0;
}
