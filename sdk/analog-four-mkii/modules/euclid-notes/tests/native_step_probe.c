/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Emulator-only observer; delegates to a locally derived trampoline. */
#include <stdint.h>
__attribute__((section(".probe_entry")))
int step_probe(int track, int pattern, int step, int voice)
{
    volatile uint32_t *p=(volatile uint32_t *)0x47bf0000;
    unsigned n=p[0];
    if(n<2048){p[1+n*4]=track;p[2+n*4]=pattern;p[3+n*4]=step;p[4+n*4]=voice;p[0]=n+1;}
    return ((int (*)(int,int,int,int))0x47be8000)(track,pattern,step,voice);
}
