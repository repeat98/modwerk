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
#define HC_HOST 1
#include "voice.c"
static uint8_t src[6];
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
int main(void)
{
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
        assert(n==run(7));
        assert(!memcmp(initial,sound,n*2));
        for(unsigned i=0;i<6;++i) {
            unsigned before=setup[track][i];
            assert(edit(i,300) && setup[track][i]==hc_count[6+i]-1);
            assert(edit(i,-300) && !setup[track][i]);
            setup[track][i]=before;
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
    if len(sys.argv) == 2 and sys.argv[1].endswith(".wav"):
        with wave.open(sys.argv[1], 'wb') as out:
            out.setparams((1, 2, 44100, 0, 'NONE', ''))
            out.writeframes(pcm)
print('Playback checks passed on eight track indices, including retriggers and split frames.')
