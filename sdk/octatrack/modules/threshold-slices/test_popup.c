/* SPDX-License-Identifier: MIT
 * Host check: the copied popup is the one drawn straight onto the screen, in
 * every state, and leaves the rest of the screen alone. No firmware.
 */
#include <stdio.h>
#include <string.h>
#include "device_module.c"

static uint32_t seed=1;
static uint32_t any(uint32_t below){seed=seed*1664525u+1013904223u;return (seed>>8)%below;}
static int same(const char *what,unsigned long turn)
{
    static unsigned char want[1024],have[1024];
    for(uint32_t i=0;i<1024;++i)want[i]=have[i]=(unsigned char)any(256);
    ts_device_clear(want,3,1,122,62);compose(want);
    module_draw(have);
    if(!memcmp(want,have,1024))return 1;
    printf("FAIL: %s, turn %lu\n",what,turn);return 0;
}
int main(void)
{
    static unsigned char before[1024],after[1024];
    unsigned long turn;uint32_t kept;
    memset(before,0xa5,1024);memcpy(after,before,1024);
    module_draw(after);
    if(memcmp(before,after,1024)){puts("FAIL: a closed popup drew");return 1;}
    for(kept=0;kept<TS_MAX;++kept)scan.starts[kept]=kept*689u;
    active=1;view.trim_start=0;view.trim_end=44100;view.frames=44100;view.frame_rate=44100;
    if(!same("first draw",0))return 1;
    for(turn=1;turn<200000ul;++turn) {
        switch(any(10)) { /* one field at a time, so a field shown() forgets leaves a stale popup */
        case 0:level=any(10);scan.level=levels[level]*scan.peak/100u;break;
        case 1:gap=any(6);break;
        case 2:channel=any(3);break;
        case 3:scan.phase=any(3);break;
        case 4:scan.status=any(5);break;
        case 5:scan.count=any(TS_MAX+1u);break;
        case 6:scan.cursor=any(50000);break;
        case 7:reply=any(MODWERK_SAMPLE_CONFIRMING+1u);break;
        case 8: { /* another sound, which can end in the same numbers */
            int32_t peaks[32];uint32_t at,ph=scan.phase,cu=scan.cursor;
            wave_reset();scan.phase=0;scan.peak=any(2)?1000u:8000000u;scan.level=levels[level]*scan.peak/100u;
            for(at=0;at<view.trim_end;at+=32u*44u) {
                for(kept=0;kept<32u;++kept)peaks[kept]=(int32_t)(any(1001)*(scan.peak/1000u));
                scan.cursor=at;wave_add(at,peaks,32u,44u);
            }
            scan.phase=ph;scan.cursor=cu;break;
        }
        default:unsupported=!any(8);view.count=any(2);view.frames=any(8)?44100:0;break;
        }
        if(!same("a change",turn) || !same("no change",turn))return 1;
    }
    /* A scan's hidden reply must not cause a redraw. */
    unsupported=0;view.frames=44100;scan.phase=0;scan.cursor=100;reply=MODWERK_SAMPLE_OK;
    kept=shown();reply=MODWERK_SAMPLE_BUSY;
    if(shown()!=kept){puts("FAIL: a busy read redraws the popup");return 1;}
    puts("PASS: the copied popup matches the drawn one");return 0;
}
