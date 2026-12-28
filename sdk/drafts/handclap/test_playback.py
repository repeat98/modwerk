"""Run the production frame player on host, optionally writing a listening file."""
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from build import generate

HARNESS = r'''
#include <assert.h>
#include <stdio.h>
#include <string.h>
static unsigned track;
static unsigned selected(void) {return track;}
#include <stdint.h>
static unsigned ui_part(void) {return 0;}
static uintptr_t bank_base(void) {return 1;}
static volatile uint8_t *working(uintptr_t,unsigned);
static volatile uint8_t *shadow_part(unsigned);
static const volatile uint8_t *playing_part(void);
static unsigned dirty;
static void mark_dirty(uintptr_t b,unsigned p) {assert(b==1 && !p); ++dirty;}
#define HC_HOST 1
#include "voice.c"
static uint8_t src[6];
static uint8_t part[HC_PART_SIZE], mirror[HC_PART_SIZE];
static volatile uint8_t *working(uintptr_t b,unsigned p) {assert(b==1 && !p);return part;}
static volatile uint8_t *shadow_part(unsigned p) {assert(!p);return mirror;}
static const uint8_t *playing;
static const volatile uint8_t *playing_part(void) {return playing;}
static void prepare(unsigned t)
{
    playing=part;
    unsigned sig=0x3c+HC_STRIDE*t;
    part[0x22+t]=1;
    part[sig]='H'; part[sig+1]='C'; part[sig+2]=1;
    part[HC_TAG+HC_STRIDE*t]=0;
    memcpy(mirror,part,sizeof part);
    read_setup(part,t,setup[t]);
}
static void persistence(void)
{
    uint8_t saved[HC_PART_SIZE], before[HC_PART_SIZE], values[6];
    for(track=0;track<8;++track) {
        memset(part,0x44,sizeof part);
        prepare(track);
        memcpy(before,part,sizeof part);
        unsigned row=track*HC_STRIDE;
        assert(!memcmp((const void*)setup[track],hc_default+6,6));
        dirty=0; assert(!edit(6,5) && edit(1,0) && !dirty);
        for(unsigned i=0;i<6;++i) assert(edit(i,i==5 ? 1 : 1+(int)track));
        assert(dirty==6 && !memcmp(part,mirror,sizeof part));
        for(unsigned i=0;i<sizeof part;++i) {
            if (i==HC_TAG+row || (i>=HC_SETUP+row && i<HC_SETUP+row+6))
                assert(part[i]<128);
            else assert(part[i]==before[i]);
        }
        memcpy(saved,part,sizeof part);
        assert(edit(0,-99));
        read_setup(saved,track,values);
        for(unsigned i=0;i<5;++i) assert(values[i]==hc_default[6+i]+track+1);
        assert(values[5]==1 && setup[track][0]==0);
        memcpy(part,saved,sizeof part);
        read_setup(part,track,setup[track]);
        assert(!memcmp(values,(const void*)setup[track],6));
        part[HC_SETUP+row]=255;
        part[HC_SETUP+row+5]=2;
        read_setup(part,track,values);
        assert(values[0]==56 && values[5]==0);
        part[0x3c+row]='X';
        dirty=0; assert(edit(0,10) && !dirty);
        read_setup(part,track,values);
        assert(!memcmp(values,hc_default+6,6));
        assert(!store_setup(NULL,mirror,track,0,1,values));
        assert(!store_setup(part,mirror,8,0,1,values));
    }
}
// Simulate returning to an earlier Part with a different setup, then
// compare the fast path with reading every parameter on every callback.
static void frame_path(void)
{
    uint8_t saved[HC_PART_SIZE], old[6];
    volatile uint16_t fp[6];
    uint32_t got[32], expected[32];
    track=1;
    prepare(track);
    assert(edit(5,1) && edit(0,25));
    memcpy(saved,part,sizeof saved);
    read_setup(saved,track,old);
    playing=saved;
    assert(edit(0,-32));
    assert(setup[track][0]==old[0]);
    memset((void*)setup[track],0,6);
    Voice baseline={.pending=1};
    trigger(track,0,0);
    for (unsigned k=0;k<2048;++k) {
        unsigned n=k%16+1;
        for (unsigned i=0;i<6;++i) {
            src[i]=(k*13+i*17)&127;
            fp[i]=(src[i]<<8)|0x7f;
        }
        render_samples(track,fp,got,n);
        play(&baseline,src,old,expected,n);
        assert(!memcmp(got,expected,n*2*sizeof(uint32_t)));
    }
    leave(track);
    render_samples(track,NULL,got,16);
    for (unsigned i=0;i<32;++i) assert(got[i]==0);
    playing=part;
}
static int16_t sound[96000], initial[96000];
static unsigned run(unsigned split)
{
    assert(!trigger(track,0,0));
    unsigned n=0;
    do {
        uint32_t packet[34];
        unsigned count=split ? (n%16 ? 16-split : split) : 16;
        packet[2*count]=123;
        play(voices+track,src,setup[track],packet,count);
        assert(packet[2*count]==123);
        for(unsigned i=0;i<count;++i) {
            assert(packet[i*2]==packet[i*2+1]);
            assert(n<96000);
            sound[n++]=(int16_t)(packet[i*2]>>16);
        }
    } while(voices[track].active);
    return n;
}
// Compare against the original signed division for every legal gain
// and every possible texture byte, including negative exact multiples.
static void sample_path(void)
{
    int8_t pcm[256];
    for (int i=0;i<256;++i) pcm[i]=(int8_t)(i-128);
    volatile uint32_t pair[2];
    for (unsigned amp=0;amp<=31000;++amp) {
        for (unsigned i=0;i<256;++i) {
            copy_one(pair,pcm,i<<22,amp);
            uint32_t want=(uint32_t)((int)pcm[i]*(int)amp/128)<<16;
            assert(pair[0]==want && pair[1]==want);
        }
    }
    for (unsigned n=0;n<=16;++n) {
        uint32_t buf[34];
        memset(buf,0xff,sizeof buf);
        unsigned phase=0xfff00000u, rate=382u<<14;
        unsigned next=copy_span(buf+1,bank[7],phase,rate,31000,n);
        for (unsigned i=0;i<n;++i) {
            uint32_t want=(uint32_t)(bank[7][phase>>22]*31000/128)<<16;
            assert(buf[1+2*i]==want && buf[2+2*i]==want);
            phase+=rate;
        }
        assert(phase==next && buf[0]==UINT32_MAX && buf[1+2*n]==UINT32_MAX);
        silence(buf+1,n);
        for (unsigned i=0;i<2*n;++i) assert(buf[1+i]==0);
        assert(buf[0]==UINT32_MAX && buf[1+2*n]==UINT32_MAX);
    }
}
int main(void)
{
    sample_path();
    frame_path();
    persistence();
    uint32_t increment=42;
    assert(!hc_increment(&increment,8) && increment==42);
    char label[2];
    strikes(label,3); assert(!strcmp(label,"4"));
    for(track=0;track<8;++track) {
        prepare(track);
        owned[track]=1;
        assert(hc_increment(&increment,track) && increment==0x04000000u);
        assert(edit(5,1));
        memcpy(src,hc_default,6);
        unsigned n=run(0);
        assert(n>10000);
        memcpy(initial,sound,2*n);
        for (unsigned split=1;split<16;++split) {
            assert(n==run(split));
            assert(!memcmp(initial,sound,n*2));
        }
        for(unsigned i=0;i<6;++i) {
            unsigned before=setup[track][i];
            assert(edit(i,300) && setup[track][i]==hc_count[6+i]-1);
            assert(edit(i,-300) && !setup[track][i]);
            edit(i,(int)before); assert(setup[track][i]==before);
        }
        leave(track);
        assert(!hc_increment(&increment,track));
    }
    track=0;
    prepare(track);
    for(unsigned i=0;i<12;++i) {
        uint8_t *p=i<6 ? &src[i] : (uint8_t *)&setup[0][i-6];
        uint8_t saved=*p;
        setup[0][5]=1;
        *p=0;
        unsigned n=run(0);
        memcpy(initial,sound,n*2);
        *p=hc_count[i]-1;
        unsigned m=run(0);
        assert(n!=m || memcmp(initial,sound,n*2));
        *p=saved;
    }
    assert(!trigger(0,0,0));
    uint32_t frame[32];
    play(voices,src,setup[0],frame,16);
    assert(!trigger(0,0,0));
    uint32_t repeat[32];
    play(voices,src,setup[0],repeat,16);
    assert(!memcmp(frame,repeat,sizeof frame));
    for(int k=0;k<2;++k){
        for(unsigned j=0;j<6;++j){
            src[j]=k*(hc_count[j]-1);
            setup[0][j]=k*(hc_count[j+6]-1);
        }
        run(1);
    }
    for(unsigned i=0;i<4;++i) {
        leave(0); prepare(0);
        memcpy(src,hc_default,6);
        if(i==1){src[1]=0; src[5]=12; setup[0][4]=20;}
        if(i==2){src[1]=3; src[2]=99; setup[0][2]=95; src[5]=86;}
        if(i==3){setup[0][0]=90; src[4]=120; setup[0][1]=110; setup[0][3]=90;}
        unsigned n=run(0);
        fwrite(sound,2,n,stdout);
        memset(sound,0,22050); fwrite(sound,2,11025,stdout);
    }
}
'''

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    generate(folder / 'voice.c')
    (folder / 'test.c').write_text(HARNESS)
    subprocess.run([os.environ.get('CC', 'cc'), '-std=c99', '-O2', '-Wall', '-Wextra',
                    '-Werror', 'test.c', '-o', 'test'], cwd=folder, check=True)
    pcm = subprocess.check_output([folder / 'test'])
    import hashlib
    # The four 0.1.0 reference patches must retain their exact PCM.
    assert hashlib.sha256(pcm).hexdigest() == "b28ee534ecbf8b8ab10f92235e1e8bb215ef5fdfdc0b0599c2c4aec83ab5351e"
    if len(sys.argv) == 2 and sys.argv[1].endswith(".wav"):
        with wave.open(sys.argv[1], 'wb') as out:
            out.setparams((1, 2, 44100, 0, 'NONE', ''))
            out.writeframes(pcm)
print('Playback checks passed on eight track indices, including retriggers and split frames.')
