/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "settings_codec.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
static void round_trip(en_settings s)
{
    uint32_t words[2];en_settings got=s;
    en_settings_pack(&s,words);
    assert(words[0]<65536 && words[1]<(1u<<30));
    got.enabled^=1;got.root=11;got.scale=9;got.octave_low=-5;got.octave_high=5;
    got.pitch_auto^=1;got.velocity_auto^=1;got.velocity_random^=1;
    got.pitch_amount=0;got.velocity_amount=0;got.velocity_min=1;got.velocity_max=127;
    assert(en_settings_unpack(&got,words));
    assert(!memcmp(&s,&got,sizeof(s)));
    /* Native data already loaded by the caller remains authoritative. */
    got.steps=31;got.pulses=7;got.rotation=4;got.length=19;got.velocity=63;
    assert(en_settings_unpack(&got,words));
    assert(got.steps==31 && got.pulses==7 && got.rotation==4 && got.length==19 && got.velocity==63);
}
int main(void)
{
    en_settings s=en_defaults();s.enabled=1;
    for(unsigned scale=0;scale<10;++scale)for(unsigned root=0;root<12;++root){
        s.scale=(uint8_t)scale;s.root=(uint8_t)root;round_trip(s);
    }
    for(int lo=-5;lo<=5;++lo)for(int hi=lo;hi<=5;++hi){
        s.octave_low=(int8_t)lo;s.octave_high=(int8_t)hi;round_trip(s);
    }
    for(unsigned lo=1;lo<=127;++lo)for(unsigned hi=lo;hi<=127;++hi){
        s.velocity_min=(uint8_t)lo;s.velocity_max=(uint8_t)hi;round_trip(s);
    }
    for(unsigned a=0;a<2;++a)for(unsigned amount=0;amount<=100;++amount){
        s.pitch_auto=(uint8_t)a;s.pitch_amount=(uint8_t)amount;round_trip(s);
    }
    for(unsigned r=0;r<2;++r)for(unsigned a=0;a<2;++a)for(unsigned amount=0;amount<=100;++amount){
        s.velocity_random=(uint8_t)r;s.velocity_auto=(uint8_t)a;
        s.velocity_amount=(uint8_t)amount;round_trip(s);
    }
    uint32_t words[2];en_settings_pack(&s,words);
    const uint32_t invalid[][2]={{0,0},{65536u|1u,0},{(120u<<9)|1u,0},
        {(66u<<2)|1u,0},{1u,202u<<22},{1u,404u<<13},{1u,8128u},{1u,1u<<30}};
    for(unsigned i=0;i<sizeof(invalid)/sizeof(invalid[0]);++i){
        en_settings got=s;
        assert(!en_settings_unpack(&got,invalid[i]));assert(!memcmp(&s,&got,sizeof(s)));
    }
    s.enabled=0;round_trip(s);
    puts("PASS lossless 46-bit settings: all roots/scales, octave/velocity bounds, modes and percentages; invalid records atomic");
}
