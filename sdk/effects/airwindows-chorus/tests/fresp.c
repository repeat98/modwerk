/* Steady full-scale cosines at SPD 0, RNG 0, DEP 127 (review problem 3: the air stage's build-up at Nyquist), 4000
 * blocks, the peak of the last 1000. Before the ring limit: 49.1 at 24 kHz. Every peak must be <= 1.0205; exit 1
 * otherwise. */
#include <stdio.h>
#include <math.h>
#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif
#include <string.h>
#include "fx_airwindows_chorus.h"
static struct fx_airwindows_chorus s;
static float bus[64];
static int bad;
int main(void){
  double fr[]={1000,5000,10000,15000,18000,20000,22000,23000,23500,23900,24000};
  for(unsigned k=0;k<sizeof fr/sizeof fr[0];++k){
    memset(&s,0,sizeof s); fx_airwindows_chorus_init(&s);
    fx_airwindows_chorus_set(&s,0,0);fx_airwindows_chorus_set(&s,1,0);fx_airwindows_chorus_set(&s,5,127);
    float mx=0;
    for(int b=0;b<4000;++b){
      for(int i=0;i<64;++i){ long n=b*32L+(i&31); bus[i]=(float)(fr[k]==24000?((n&1)?-1:1):cos(2*M_PI*fr[k]*n/48000.0)); }
      fx_airwindows_chorus(bus,&s);
      if(b>3000) for(int i=0;i<64;++i) if(fabsf(bus[i])>mx) mx=fabsf(bus[i]);
    }
    printf("SPD0 RNG0 DEP127 full-scale %6.0f Hz: steady peak out %8.4f (%+.2f dB)\n",fr[k],mx,20*log10(mx)); if(mx>1.0205f) bad++;
  }
  printf("%s: %d over 1.0205\n", bad ? "FAIL" : "PASS", bad);
  return bad ? 1 : 0;
}
