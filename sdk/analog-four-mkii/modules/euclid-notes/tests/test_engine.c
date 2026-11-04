/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
#include "ui.h"
#include <assert.h>
#include <limits.h>
#include <stdio.h>
#include <string.h>

static void rhythms(void) {
    for (unsigned steps=1;steps<=64;++steps) for(unsigned hits=0;hits<=steps;++hits)
        for(unsigned rotation=0;rotation<steps;++rotation) {
            en_settings s=en_defaults();s.steps=steps;s.pulses=hits;s.rotation=rotation;
            unsigned count=0,last=0,first=64,min=64,max=0;
            for(unsigned i=0;i<64;++i) if(en_hit(&s,i)) {
                ++count;if(first==64)first=i;else {unsigned gap=i-last;if(gap<min)min=gap;if(gap>max)max=gap;}last=i;
            }
            assert(count==hits);
            if(hits) {unsigned gap=steps+first-last;if(gap<min)min=gap;if(gap>max)max=gap;assert(max-min<=1);}
        }
    puts("PASS all 91,520 rhythm/rotation combinations: counts and gap balance");
}
static void pitch_ranges(void) {
    const unsigned masks[]={0xfff,0xab5,0x5ad,0x6ad,0x5ab,0xad5,0x6b5,0x295,0x4a9,0x9ad};
    en_pattern p;en_init(&p,42);
    for(int low=-5;low<=5;++low) for(int high=low;high<=5;++high)
        for(unsigned root=0;root<12;++root) for(unsigned scale=0;scale<EN_SCALES;++scale) {
            en_settings s=en_defaults();s.steps=64;s.pulses=64;s.octave_low=low;s.octave_high=high;s.root=root;s.scale=scale;
            en_configure(&p,s);en_reroll(&p,1,0);
            for(unsigned i=0;i<64;++i) {
                unsigned n=p.notes[i];assert(n<=127);assert((int)n>=60+12*low);assert((int)n<=71+12*high);
                assert(masks[scale]&(1u<<((n+12-root)%12)));
            }
        }
    puts("PASS every scale/root and octave bound pair, including MIDI limits");
}
static void variations(void) {
    en_pattern a,b;en_init(&a,123);en_settings s=a.settings;
    s.steps=64;s.pulses=20;s.velocity_random=1;s.velocity_min=20;s.velocity_max=120;
    en_configure(&a,s);
    for(unsigned amount=0;amount<=100;++amount) {
        a.settings.pitch_amount=a.settings.velocity_amount=amount;b=a;
        en_reroll(&a,1,0);unsigned changed=0;
        for(unsigned i=0;i<64;++i) {
            assert(a.velocities[i]==b.velocities[i]);
            if(a.notes[i]!=b.notes[i]) {++changed;assert(en_hit(&s,i));}
        }
        unsigned expected=(20*amount+50)/100;if(amount&&!expected)expected=1;
        assert(changed==expected);
        b=a;en_reroll(&a,0,1);changed=0;
        for(unsigned i=0;i<64;++i) {
            assert(a.notes[i]==b.notes[i]);
            if(a.velocities[i]!=b.velocities[i]) {++changed;assert(en_hit(&s,i));}
        }
        assert(changed==expected);
    }
    b=a;en_pattern c=a;en_reroll(&a,1,1);en_reroll(&b,1,0);en_reroll(&b,0,1);
    assert(!memcmp(a.notes,b.notes,64));assert(!memcmp(a.velocities,b.velocities,64));
    c.settings.velocity_min=c.settings.velocity_max=77;en_configure(&c,c.settings);en_reroll(&c,0,1);
    for(unsigned i=0;i<64;++i)assert(c.velocities[i]==77);
    puts("PASS exact change percentages, independent streams, fixed velocity bounds");
}
static void timing(void) {
    en_pattern p;en_init(&p,21);p.settings.enabled=1;p.settings.pitch_auto=1;
    en_cursor c;en_reset_cursor(&c);en_note out;uint8_t notes[64];
    memcpy(notes,p.notes,64);
    assert(en_observe(&p,&c,(en_position){0,0,1,1},&out));assert(out.on);
    assert(!en_observe(&p,&c,(en_position){0,0,1,0},&out));
    assert(!memcmp(notes,p.notes,64));
    for(unsigned i=1;i<16;++i)en_observe(&p,&c,(en_position){0,i,1,0},&out);
    assert(!memcmp(notes,p.notes,64));
    en_observe(&p,&c,(en_position){1,0,1,0},&out);assert(memcmp(notes,p.notes,64));
    memcpy(notes,p.notes,64);en_observe(&p,&c,(en_position){1,0,1,0},&out);assert(!memcmp(notes,p.notes,64));
    en_observe(&p,&c,(en_position){1,0,0,0},&out);assert(!out.on&&!c.valid);
    en_observe(&p,&c,(en_position){0,0,1,1},&out);assert(!memcmp(notes,p.notes,64));
    p.settings.pitch_auto=0;en_observe(&p,&c,(en_position){20,0,1,0},&out);assert(!memcmp(notes,p.notes,64));
    p.settings.enabled=0;assert(!en_observe(&p,&c,(en_position){21,0,1,0},&out));
    puts("PASS loop boundary, duplicate events, restart, stop, bypass, HOLD");
}
static void persistence(void) {
    en_pattern a,b;en_init(&a,99);en_init(&b,48);uint8_t data[EN_SNAPSHOT_BYTES],copy[EN_SNAPSHOT_BYTES];
    a.settings.velocity_random=1;en_reroll(&a,1,1);en_save(&a,data);
    assert(en_load(&b,data,sizeof data));en_save(&b,copy);assert(!memcmp(data,copy,sizeof data));
    en_reroll(&a,1,1);en_reroll(&b,1,1);assert(!memcmp(a.notes,b.notes,64));assert(!memcmp(a.velocities,b.velocities,64));
    en_save(&b,copy);
    for(unsigned i=0;i<sizeof data;++i) {
        data[i]^=0x40;assert(!en_load(&b,data,sizeof data));data[i]^=0x40;
        uint8_t after[EN_SNAPSHOT_BYTES];en_save(&b,after);assert(!memcmp(copy,after,sizeof after));
    }
    for(unsigned n=0;n<sizeof data;++n) assert(!en_load(&b,data,n));
    puts("PASS endian-stable save/load, continued random stream, truncated/corrupt record rejection");
}
static void interface(void) {
    en_pattern p;en_init(&p,11);char text[EN_TEXT];
    for(unsigned page=0;page<2;++page) for(unsigned knob=0;knob<10;++knob) {
        assert(strlen(en_knob_label(page,knob))<=6);
        en_knob_text(&p,page,knob,text);assert(strlen(text)<EN_TEXT);
    }
    assert(!en_turn(&p,1,8,1)); /* velocity random off */
    en_turn(&p,1,2,1);assert(p.settings.velocity_random);
    assert(!en_knob_active(&p,0,9));assert(en_knob_active(&p,1,8));
    en_turn(&p,0,7,INT_MAX);assert(p.settings.octave_low<=p.settings.octave_high);
    en_turn(&p,0,8,INT_MIN);assert(p.settings.octave_high>=p.settings.octave_low);
    en_turn(&p,1,5,INT_MAX);assert(p.settings.velocity_min<=p.settings.velocity_max);
    en_turn(&p,1,6,INT_MIN);assert(p.settings.velocity_max>=p.settings.velocity_min);
    en_turn(&p,0,1,INT_MIN);assert(p.settings.steps==2&&p.settings.pulses<=2);
    uint8_t before[64];memcpy(before,p.notes,64);en_turn(&p,1,7,-1);assert(!memcmp(before,p.notes,64));
    assert(!en_turn(&p,2,0,1));assert(!en_turn(&p,0,10,1));
    puts("PASS all control labels, disabled controls, crossed bounds, large turns, action direction");
}
static void lengths(void) {
    en_pattern p; en_init(&p,123);
    en_turn(&p,0,4,INT_MIN);
    for(unsigned i=0;i<63;++i) {
        unsigned v=en_length_value(i);
        assert(p.settings.length==v);
        assert(en_length_index(v)==i && en_length_code(v)==i);
        /* Stock duration arithmetic, in 1/16-step units. */
        unsigned native = i<=30 ? i+2 : i<=46 ? 32+2*(i-30) : 64+4*(i-46);
        assert(v==native);
        en_turn(&p,0,4,1);
    }
    assert(p.settings.length==128);
    for(unsigned i=0;i<256;++i) {
        en_settings s=en_defaults();s.length=(uint8_t)i;en_normalize(&s);
        assert(s.length==en_length_value(en_length_index(i)));
    }
    puts("PASS all 63 exact native durations, control traversal and normalization");
}
int main(void) {
    lengths();
    rhythms();pitch_ranges();variations();timing();persistence();interface();
    printf("State: %zu bytes/pattern; cursor: %zu bytes/track; snapshot: %d bytes\n",sizeof(en_pattern),sizeof(en_cursor),EN_SNAPSHOT_BYTES);
}
