/* SPDX-License-Identifier: GPL-3.0-or-later */
/* UI-context generation probe, never linked into a release. */
#include "stock_a4.h"
#include "engine.h"
__attribute__((section(".probe_entry")))
void en_native_pattern_probe(void *track, int step, int note)
{
    (void)step; (void)note;
    volatile uint32_t *result=(volatile uint32_t *)0x47bff000u;
    volatile uint8_t *notes=(volatile uint8_t *)0x47bff100u;
    volatile uint8_t *velocities=(volatile uint8_t *)0x47bff140u;
    en_a4_selection s;
    en_pattern generated;
    result[0]=0;
    if(!en_a4_selected(&s) || s.track!=track) return;
    if(en_a4_set_steps(&s,1) || en_a4_set_steps(&s,65))return;
    if(!en_a4_set_steps(&s,64))return;
    en_init(&generated,1234+s.index);
    en_settings settings=generated.settings;
    settings.enabled=1;settings.steps=64;settings.pulses=20;
    settings.octave_low=-3;settings.octave_high=2;
    settings.velocity_random=1;settings.velocity_min=80;settings.velocity_max=120;
    en_configure(&generated,settings);
    for(unsigned i=0;i<64;++i) {
        notes[i]=generated.notes[i];velocities[i]=generated.velocities[i];
        if(!en_a4_set_trig(&s,i,(unsigned)en_hit(&generated.settings,i)))return;
        if(!en_hit(&generated.settings,i))continue;
        if(!en_a4_set_note(&s,i,generated.notes[i]) ||
           !en_a4_set_velocity(&s,i,generated.velocities[i]) ||
           !en_a4_set_length_code(&s,i,en_length_code(settings.length)))return;
    }
    if(en_a4_set_trig(&s,64,1) || en_a4_set_trig(&s,0,2) ||
       en_a4_set_length_code(&s,0,127) || en_a4_set_length_code(&s,64,0))return;
    result[1]=s.index;result[2]=(uint32_t)s.track;result[0]=0x45555031u;
}
void *memcpy(void *dst,const void *src,unsigned n)
{
    unsigned char *d=dst;const unsigned char *s=src;
    while(n--)*d++=*s++;
    return dst;
}
