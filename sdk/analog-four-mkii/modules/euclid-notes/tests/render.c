/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "display.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
static unsigned char pixels[64][128];
static void rect(void *ctx,int x,int y,int w,int h,int white) {
 (void)ctx;assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=128&&y+h<=64);
 for(int j=y;j<y+h;++j)for(int i=x;i<x+w;++i)pixels[j][i]=!!white;
}
int main(int argc,char **argv) {
 en_pattern p;en_init(&p,123);p.settings.enabled=1;p.settings.steps=64;p.settings.pulses=20;
 p.settings.octave_low=-3;p.settings.octave_high=2;p.settings.pitch_auto=1;
 p.settings.velocity_random=1;p.settings.velocity_auto=1;p.settings.pitch_amount=25;p.settings.velocity_amount=50;
 unsigned page=argc>1?(unsigned)atoi(argv[1]):0;
 en_draw(&p,page,0,p.settings.steps,"READY",rect,0);
 if (page == 0) {
  for (unsigned step=0;step<64;++step) {
   assert(pixels[52][2+step] == (step%16==0));
   assert(pixels[53][2+step] == (step%16==0));
  }
 }
 puts("P1\n128 64");
 for(int y=0;y<64;++y){for(int x=0;x<128;++x)printf("%u ",!pixels[y][x]);puts("");}
 return 0;
}
