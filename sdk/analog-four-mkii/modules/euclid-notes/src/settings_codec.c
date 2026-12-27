/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "settings_codec.h"

/* Rank an inclusive ordered pair 0 <= lo <= hi < n in a triangular grid. */
static unsigned pair_rank(unsigned lo,unsigned hi,unsigned n)
{
    return lo*(2*n+1-lo)/2+hi-lo;
}
static void pair_unrank(unsigned rank,unsigned n,unsigned *lo,unsigned *hi)
{
    unsigned row=0;
    while(rank>=n-row){rank-=n-row;++row;}
    *lo=row;*hi=row+rank;
}
void en_settings_pack(const en_settings *settings,uint32_t words[2])
{
    en_settings s=*settings;
    en_normalize(&s);
    unsigned root=s.scale*12+s.root;
    unsigned octaves=pair_rank((unsigned)(s.octave_low+5),(unsigned)(s.octave_high+5),11);
    unsigned pitch=s.pitch_amount+101*s.pitch_auto;
    unsigned velocity=s.velocity_amount+101*(s.velocity_random+2*s.velocity_auto);
    unsigned bounds=pair_rank(s.velocity_min-1,s.velocity_max-1,127);
    words[0]=(root<<9)|(octaves<<2)|(s.enabled<<1)|1u;
    words[1]=(pitch<<22)|(velocity<<13)|bounds;
}
int en_settings_unpack(en_settings *settings,const uint32_t words[2])
{
    unsigned root=words[0]>>9,octaves=(words[0]>>2)&127;
    unsigned pitch=words[1]>>22,velocity=(words[1]>>13)&511,bounds=words[1]&8191;
    if(!(words[0]&1) || root>=120 || octaves>=66 || pitch>=202 || velocity>=404 || bounds>=8128)
        return 0;
    en_settings s=*settings;
    unsigned lo,hi;
    s.enabled=(uint8_t)((words[0]>>1)&1);
    s.root=(uint8_t)(root%12);s.scale=(uint8_t)(root/12);
    pair_unrank(octaves,11,&lo,&hi);
    s.octave_low=(int8_t)((int)lo-5);s.octave_high=(int8_t)((int)hi-5);
    s.pitch_auto=(uint8_t)(pitch/101);s.pitch_amount=(uint8_t)(pitch%101);
    s.velocity_amount=(uint8_t)(velocity%101);
    s.velocity_random=(uint8_t)((velocity/101)&1);
    s.velocity_auto=(uint8_t)((velocity/101)>>1);
    pair_unrank(bounds,127,&lo,&hi);
    s.velocity_min=(uint8_t)(lo+1);s.velocity_max=(uint8_t)(hi+1);
    *settings=s;
    return 1;
}
