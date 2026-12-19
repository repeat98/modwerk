/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"
#include "ui.h"
#include <assert.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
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
    en_observe(&p,&c,(en_position){1,0,1,0},&out);assert(!memcmp(notes,p.notes,64));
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
    en_save(&a,data);
    data[2]=1; data[3]=0; data[21]=0; data[22]=0;
    uint32_t legacy_checksum=2166136261u;
    for(unsigned i=0;i<160;++i) legacy_checksum=(legacy_checksum^data[i])*16777619u;
    for(unsigned i=0;i<4;++i) data[160+i]=(uint8_t)(legacy_checksum>>(24-8*i));
    assert(en_load(&b,data,sizeof data));
    assert(!b.pitch_fixed && b.fixed_note==60);
    assert(!b.accent_every && b.pitch_hold==1);
    puts("PASS endian-stable save/load, continued random stream, truncated/corrupt record rejection");
}
static void interface(void) {
    en_pattern p;en_init(&p,11);char text[EN_TEXT];
    for(unsigned page=0;page<EN_PAGES;++page) for(unsigned knob=0;knob<10;++knob) {
        assert(strlen(en_knob_label(&p,page,knob))<=8);
        en_knob_text(&p,page,knob,text);assert(strlen(text)<EN_TEXT);
    }
    assert(!strcmp(en_knob_label(&p,1,8), "JUMP"));
    en_knob_text(&p,1,8,text); assert(!strcmp(text,"OFF"));
    assert(en_turn(&p,1,8,1) && p.pitch_jump==1 && p.fixed_note==60);
    assert(en_turn(&p,1,4,1) && p.pitch_fixed);
    assert(!strcmp(en_knob_label(&p,1,8), "NOTE"));
    assert(en_turn(&p,1,8,1) && p.fixed_note==61);
    uint32_t previous_rng=p.pitch_rng;
    en_reroll(&p,1,1);
    assert(p.pitch_rng==previous_rng && en_step_pitch(&p,0)==61);
    uint8_t fixed_snapshot[EN_SNAPSHOT_BYTES];
    en_save(&p,fixed_snapshot);
    en_pattern restored;
    assert(en_load(&restored,fixed_snapshot,sizeof fixed_snapshot));
    assert(restored.pitch_fixed && restored.fixed_note==61);
    assert(en_turn(&p,1,4,-1) && !p.pitch_fixed);
    en_knob_text(&p,1,8,text); assert(!strcmp(text,"1"));
    assert(p.fixed_note==61 && p.pitch_jump==1);
    en_turn(&p,1,2,1);assert(p.settings.velocity_random);
    assert(!en_knob_active(&p,0,9));assert(en_knob_active(&p,1,8));
    en_turn(&p,0,7,INT_MAX);assert(p.settings.octave_low<=p.settings.octave_high);
    en_turn(&p,0,8,INT_MIN);assert(p.settings.octave_high>=p.settings.octave_low);
    en_turn(&p,1,5,INT_MAX);assert(p.settings.velocity_min<=p.settings.velocity_max);
    en_turn(&p,1,6,INT_MIN);assert(p.settings.velocity_max>=p.settings.velocity_min);
    en_turn(&p,0,1,INT_MIN);assert(p.settings.steps==16);
    uint32_t pitch_rng = p.pitch_rng, velocity_rng = p.velocity_rng;
    assert(!strcmp(en_knob_label(&p,1,7), "LEN"));
    en_knob_text(&p, 1, 7, text); assert(!strcmp(text, "1/2"));
    assert(en_turn(&p, 1, 7, 4));
    en_knob_text(&p, 1, 7, text); assert(!strcmp(text, "3/4"));
    assert(en_turn(&p, 1, 7, INT_MIN));
    en_knob_text(&p, 1, 7, text); assert(!strcmp(text, "1/8"));
    assert(en_turn(&p, 1, 7, INT_MAX));
    en_knob_text(&p, 1, 7, text); assert(!strcmp(text, "8"));
    assert(p.pitch_rng == pitch_rng && p.velocity_rng == velocity_rng);
    assert(!en_turn(&p,3,0,1));assert(!en_turn(&p,0,10,1));
    uint8_t saved[EN_SNAPSHOT_BYTES], after[EN_SNAPSHOT_BYTES];
    en_save(&p, saved);
    assert(en_turn(&p, 1, 9, INT_MAX));
    assert(en_turn(&p, 1, 9, -1));
    en_save(&p, after);
    assert(!memcmp(saved, after, sizeof saved));
    en_pattern other;
    en_init(&other, 12);
    assert(en_turn(&other, 0, 2, 1) && other.settings.pulses == 5);
    assert(en_turn(&other, 0, 2, 2) && other.settings.pulses == 9);
    assert(en_turn(&other, 0, 2, -2) && other.settings.pulses == 5);
    assert(en_turn(&other, 0, 2, -1) && other.settings.pulses == 4);
    assert(en_turn(&other, 0, 3, 1) && other.settings.rotation == 1);
    assert(en_turn(&other, 0, 3, 2) && other.settings.rotation == 5);
    assert(en_turn(&other, 0, 3, INT_MIN) && other.settings.rotation == 0);
    assert(en_turn(&other, 0, 3, INT_MAX) && other.settings.rotation == 15);
    assert(en_turn(&other, 0, 2, INT_MAX) && other.settings.pulses == 16);
    en_status(&p, "GENERATED");
    assert(!strcmp(en_status_text(&p), "GENERATED"));
    assert(!strcmp(en_page_title(1), "VARY"));
    assert(!en_status_text(&other));
    assert(en_turn(&other, 0, 2, 1));
    assert(en_status_text(&p));
    assert(en_turn(&p, 0, 2, 1));
    assert(!en_status_text(&p));
    other.settings.steps = 8;
    p.settings.steps = 64; p.settings.pulses = 20; p.settings.rotation = 13;
    p.pitch_fixed = 1; p.fixed_note = 61;
    en_copy_settings(&other,&p);
    assert(other.settings.steps==8 && other.settings.pulses==8 && other.settings.rotation==5);
    assert(other.pitch_fixed && other.fixed_note==61 && other.settings.length==p.settings.length);
    assert(p.settings.steps==64 && p.settings.pulses==20 && p.settings.rotation==13);
    assert(other.pitch_rng!=p.pitch_rng && other.velocity_rng!=p.velocity_rng);
    assert(en_turn(&p,0,0,INT_MAX) && p.accent_every==4);
    assert(en_turn(&p,0,0,-1) && p.accent_every==3);
    assert(en_turn(&p,0,4,1)==0); /* HOLD is inactive in FIXED. */
    p.pitch_fixed=0;
    assert(en_turn(&p,0,4,INT_MAX) && p.pitch_hold==8);
    p.pitch_fixed=1;
    en_copy_settings(&other,&p);
    assert(other.accent_every==3 && other.pitch_hold==8);
    en_save(&p,fixed_snapshot);
    assert(en_load(&restored,fixed_snapshot,sizeof fixed_snapshot));
    assert(restored.accent_every==3 && restored.pitch_hold==8);
    assert(!en_turn(&other,1,3,-1) && en_turn(&other,1,3,1));
    assert(other.pitch_fixed);
    en_reset_settings(&other);
    assert(other.settings.steps==8 && other.settings.pulses==4 && other.settings.rotation==0);
    assert(other.settings.root==0 && other.settings.scale==1 && other.settings.length==8);
    assert(!other.pitch_fixed && other.fixed_note==60 && !other.settings.velocity_random);
    assert(!other.accent_every && other.pitch_hold==1);
    assert(p.pitch_fixed && p.settings.rotation==13);
    assert(en_turn(&other,0,1,1) && other.accent_strength==25);
    assert(en_turn(&other,0,1,3) && other.accent_strength==31);
    assert(en_turn(&other,0,1,-1) && other.accent_strength==30);
    assert(en_turn(&other,0,1,-3) && other.accent_strength==24);
    assert(en_turn(&other,0,1,INT_MAX) && other.accent_strength==127);
    assert(en_turn(&other,0,1,INT_MIN) && other.accent_strength==0);
    assert(en_turn(&other,1,8,INT_MAX) && other.pitch_jump==24);
    puts("PASS all control labels, disabled controls, crossed bounds, large turns, action direction");
    puts("PASS Generate leaves random state alone before validation, and feedback stays with its track");
}
static void fitted_rhythm_and_neighbors(void) {
    en_pattern p;
    en_init(&p, 123);
    en_settings configured = p.settings;
    configured.steps = 64;
    configured.pulses = 20;
    configured.rotation = 31;
    en_configure(&p, configured);
    en_settings short_rhythm = p.settings;
    en_fit_rhythm(&short_rhythm, 8);
    assert(short_rhythm.steps == 8 && short_rhythm.pulses == 8 && short_rhythm.rotation == 7);
    en_reroll_for(&p, &short_rhythm, 1, 1);
    assert(p.settings.steps == 64 && p.settings.pulses == 20 && p.settings.rotation == 31);
    char text[EN_TEXT];
    en_rhythm_text(20, 8, text); assert(!strcmp(text, "20>8"));
    en_rhythm_text(8, 8, text); assert(!strcmp(text, "8"));

    p.pitch_jump = 4;
    unsigned choices = 0;
    uint8_t pitches[EN_STEPS];
    for (unsigned i = 0; i < 256; ++i) {
        en_loop_pitches(&p, 64, 2, pitches);
        unsigned note = pitches[1];
        assert(note != 64 && note >= 60 && note <= 68 && en_note_allowed(&p.settings, note));
        choices |= 1u << (note - 60);
    }
    assert(choices == ((1u << 0) | (1u << 2) | (1u << 5) | (1u << 7)));
    p.pitch_jump = 1;
    en_loop_pitches(&p, 64, 4, pitches);
    assert(pitches[0] == 64 && pitches[1] == 65 && pitches[2] == 64 && pitches[3] == 65);
    en_loop_pitches(&p, 60, 5, pitches);
    for (unsigned i = 0; i < 5; ++i) assert(pitches[i] == 60);
    p.settings.octave_low = -5;
    p.settings.octave_high = 5;
    for (unsigned scale = 0; scale < EN_SCALES; ++scale) {
        p.settings.scale = (uint8_t)scale;
        for (unsigned limit = 1; limit <= EN_MAX_PITCH_JUMP; ++limit) {
            p.pitch_jump = (uint8_t)limit;
            for (unsigned count = 1; count <= EN_STEPS; ++count) {
                en_loop_pitches(&p, 60, count, pitches);
                for (unsigned i = 0; i < count; ++i) {
                    assert(en_note_allowed(&p.settings, pitches[i]));
                    assert(abs((int)pitches[i] - pitches[(i + 1) % count]) <= (int)limit);
                }
            }
        }
    }
    puts("PASS fitted rhythm preserves settings and JUMP closes the loop across all scales and limits");
}
static void pitch_reroll(void) {
    en_pattern p;
    en_init(&p, 123);
    p.pitch_hold = 2;
    uint8_t notes[EN_STEPS] = {60, 60, 62, 62, 67};
    uint32_t velocity_rng = p.velocity_rng;
    en_reroll_melody(&p, notes, 5);
    assert(notes[0] == notes[1] && notes[2] == notes[3]);
    assert(notes[0] != 60 && notes[2] != 62 && notes[4] != 67);
    p.pitch_jump = 2;
    unsigned first = notes[0];
    en_reroll_melody(&p, notes, 5);
    assert(notes[0] != first && notes[0] == notes[1] && notes[2] == notes[3]);
    for (unsigned i = 0; i < 5; ++i) {
        assert(en_note_allowed(&p.settings, notes[i]));
        assert(abs((int)notes[i] - notes[(i + 1) % 5]) <= 2);
    }
    assert(p.velocity_rng == velocity_rng);
    p.pitch_fixed = 1;
    uint8_t before[EN_STEPS];
    memcpy(before, notes, sizeof before);
    en_reroll_melody(&p, notes, 5);
    assert(!memcmp(before, notes, sizeof before));
    puts("PASS pitch-only reroll respects HOLD and loop JUMP without consuming velocity randomness");
}
static void lengths(void) {
    for(unsigned i=0;i<63;++i) {
        unsigned v=en_length_value(i);
        assert(en_length_index(v)==i && en_length_code(v)==i);
    }
    for(unsigned i=0;i<256;++i) {
        en_settings s=en_defaults();s.length=(uint8_t)i;en_normalize(&s);
        assert(s.length==en_length_value(en_length_index(i)));
    }
    puts("PASS all 63 exact native durations, control traversal and normalization");
}
int main(void) {
    lengths();
    rhythms();pitch_ranges();variations();timing();persistence();interface();
    fitted_rhythm_and_neighbors();
    pitch_reroll();
    printf("State: %zu bytes/pattern; cursor: %zu bytes/track; snapshot: %d bytes\n",sizeof(en_pattern),sizeof(en_cursor),EN_SNAPSHOT_BYTES);
}
