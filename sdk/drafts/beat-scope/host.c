#define HOST
#include "beat.c"
#include <assert.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

static u8 pattern[36568];
static Stereo audio[16];

static void test_peaks(void) {
    Stereo block[16] = {0};
    for (int i=0; i<16; ++i) {
        block[i] = (Stereo){INT16_MIN, 1, INT16_MIN, -1};
        block[(i+7)%16] = (Stereo){INT16_MAX, -1, INT16_MAX, 1};
        capture(i, block);
        assert(trace[i].low==INT16_MIN && trace[i].high==INT16_MAX);
        memset(block, 0, sizeof(block));
    }
    block[0].left = -3;
    block[15].right = 5;
    capture(16, block);
    assert(trace[16].low==-2 && trace[16].high==2);
    memset(block, 0, sizeof(block));
    capture(16, block);
    assert(trace[16].low==-2 && trace[16].high==2);
    clear_trace();
    capture(16, block);
    assert(trace[16].low==0 && trace[16].high==0);
    clear_trace();
}

static void test_mid_step_switch(void) {
    u8 local[36568]={0};
    local[0x8e55]=1;
    local[0x8e51]=4;
    local[0x8e52]=2;
    local[0x50]=16;
    local[0x51]=2;
    local[0x47]=8;
    local[0x52]=25;

    sample(0,0,1,1,1,local,audio);
    assert(captured(0));
    beat_enc(3,1);
    sample(0,1,1,0,5,local,audio);
    assert(grid.step==3 && grid.delay==7938000 && grid.age==10584000);
    assert(grid.column>=96 && captured(grid.column) && !captured(0));

    local[0x51]=3;
    beat_enc(3,-1);
    sample(0,2,1,0,1,local,audio);
    assert(grid.step==2 && !grid.delay && captured(64));
    local[0x8e50]=local[0x8e51]=255;
    sample(0,3,0,0,0,local,audio);
    sample(0,4,1,0,1,local,audio);
    assert(grid.step==15 && captured(96) && !captured(64));
}

int main(void) {
    assert(!beat_enc(2,1) && !beat_key(TEMPO,1));
    assert(!beat_key(TEMPO,0));
    assert(!beat_key(0x34,1) && !beat_key(TEMPO,1) && !ui.open);
    assert(!beat_key(TEMPO,0) && !beat_key(0x34,0));
    assert(!beat_key(0x20,1) && !beat_key(0x20,0));
    assert(!beat_key(TEMPO,1) && !beat_key(TEMPO,0) && !ui.open);
    assert(!beat_key(0x20,1) && beat_key(TEMPO,1));
    assert(beat_key(TEMPO,0) && !beat_key(DOWN,0));
    assert(ui.open && ui.rate==3 && !beat_enc(6,1));
    for (int offset=-64; offset<=63; ++offset) {
        beat_enc(1,offset-ui.offset);
        u8 header[1024];
        beat_draw(header);
        for (int x=58;x<63;x++) assert(!header[x*8+7]);
        assert(header[63*8+7]);
        int digit=offset ? 67 : 63;
        assert(header[(digit+1)*8+7]);
    }
    beat_enc(1,-63);
    assert(ui.gain==0);
    for (int i=0;i<37;i++) beat_enc(0,-3);
    for (int db=-36;db<=36;db++) {
        assert(ui.gain==db);
        u8 header[1024];
        beat_draw(header);
        assert(header[6*8+7] && !header[10*8+7]);
        for (int x=20; x<25; x++) assert(!header[x*8+7]);
        assert(header[25*8+7]);
        int unit=25+4*(1+(db!=0)+(abs(db)>=10));
        assert(header[unit*8+7] && header[(unit+4)*8+7]);
        for (int v=-32768;v<=32767;v+=257) {
            int y=clamp(36-(int)round(v*26.0*pow(10.0,db/20.0)/32768.0),10,62);
            assert(abs(height(v)-y)<=1);
            if (v!=INT16_MIN) assert(height(v)+height(-v)==72);
        }
        beat_enc(0,3);
    }
    assert(ui.gain==36 && height(INT16_MIN)==62 && height(INT16_MAX)==10);
    for (int i=0;i<36;i++) beat_enc(0,-3);
    assert(ui.gain==0 && height(0)==36);
    beat_enc(0,2);
    beat_enc(2,2);
    assert(ui.gain==0 && ui.rate==3);
    beat_enc(0,1);
    beat_enc(2,-1);
    assert(ui.gain==1 && ui.rate==3);
    beat_enc(2,-2);
    assert(ui.rate==2);
    beat_enc(0,127);
    beat_enc(2,127);
    assert(ui.gain==2 && ui.rate==3);
    beat_enc(2,2);
    beat_key(NO,1); beat_key(NO,0);
    beat_key(DOWN,1); beat_key(TEMPO,1); beat_key(TEMPO,0); beat_key(DOWN,0);
    beat_enc(2,1);
    assert(ui.rate==3);
    test_mid_step_switch();
    pattern[0x8e53]=7;
    const unsigned speeds[]={3,4,6,8,12,24,48};
    audio[0].left=INT16_MIN; audio[15].right=INT16_MAX;
    for (unsigned speed=0; speed<7; speed++) {
        pattern[0x8e54]=speed;
        u32 span=2646000*speeds[speed];
        for (int rate=1; rate<=7; ++rate) {
            for (int turn=0; turn<7 && ui.rate!=rate; ++turn)
                beat_enc(2,rate>ui.rate ? 3 : -3);
            assert(ui.rate==rate);
            u32 now=UINT32_MAX-400;
            for (unsigned step=0; step<65; ++step) {
                unsigned counter=(step+1)%7;
                for (unsigned i=0; i<128; ++i) {
                    sample(7,now,1,counter,i==0,pattern,audio);
                    now+=span/128;
                    if (!i) assert(grid.column==((step*(128>>(rate-1)))&127));
                    assert(grid.column<128 && captured(grid.column));
                }
            }
            assert(trace[0].low==-16384 && trace[0].high==16383);
            sample(7,now,0,0,0,pattern,audio);
            assert(!grid.running);
            sample(7,0,1,1,1,pattern,audio);
            assert(grid.column==0 && captured(0) && !captured(1));
        }
    }
    pattern[0x8e54]=2; pattern[0x47]=2; pattern[0x52]=25;
    for (int i=0;i<4;i++) beat_enc(2,-3);
    sample(0,0,1,1,1,pattern,audio);
    assert(grid.span==23814000);
    for (int i=1;i<=16;i++) sample(0,i*992250,1,2,i==16,pattern,audio);
    assert(grid.column>=20 && grid.column<=22);
    for (int i=17;i<=24;i++) sample(0,i*992250,1,2,0,pattern,audio);
    assert(grid.column==32);
    for (int i=0;i<3;i++) beat_enc(2,-127);
    for (int i=0;i<256;i++) sample(0,0,0,0,0,pattern,audio);
    assert(grid.column==127);
    for (int i=0;i<128;i++) assert(captured(i));
    for (int i=0;i<36;i++) beat_enc(0,3);
    u8 frame[1026]={0};
    for (int i=0;i<8;i++) {
        beat_enc(0,127); beat_enc(1,i%2 ? -127 : 127);
        beat_draw(frame+1);
        assert(!frame[0] && !frame[1025] && frame[1+8*64+6]);
        beat_enc(2,3);
    }
    assert(audio_block(0,0)==0x80003190u && audio_block(7,1)==0x80003910u);
    assert(beat_enc(3,1) && ui.main_mix);
    assert(audio_block(0,0)==0x80005e60u && audio_block(7,1)==0x80005e60u);
    sample(0,0,0,0,0,pattern,audio);
    for (int i=0;i<128;i++) assert(!captured(i));
    beat_draw(frame+1);
    assert(frame[1+111*8+7] && !frame[0] && !frame[1025]);
    assert(beat_enc(3,-1) && !ui.main_mix);
    beat_draw(frame+1);
    assert(frame[1+107*8+7] && frame[1+125*8+7]);
    assert(beat_enc(3,1));
    beat_draw(frame+1);
    assert(!frame[1+107*8+7] && frame[1+111*8+7]);
    assert(beat_key(NO,1) && beat_key(NO,0) && !ui.open);
    memset(frame,0,sizeof(frame));
    beat_draw(frame);
    for (int i=0;i<1026;i++) assert(!frame[i]);
    for (unsigned top=10; top<=62; ++top) {
        for (unsigned bottom=top; bottom<=62; ++bottom) {
            u8 actual[8], expected[8];
            memset(actual, 0x11, sizeof(actual));
            memset(expected, 0x11, sizeof(expected));
            for (unsigned y=top; y<=bottom; ++y) dot(expected,0,y);
            vertical(actual,0,top,bottom);
            assert(!memcmp(expected,actual,sizeof(actual)));
        }
    }
    test_peaks();
    puts("Grid, capture, controls and display bounds passed");
}
