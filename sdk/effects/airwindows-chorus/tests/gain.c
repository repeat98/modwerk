/* Level bound (review problem 3): full-scale DC, Nyquist squares and a DC step into Nyquist, 600 blocks each, at
 * nine settings, seven of them at DEP 127. The output is the wet part alone, limited to 1.02 x full scale
 * (fx_airwindows_chorus.h), so every peak must be <= 1.0205. Exit 1 otherwise. */
#include <stdio.h>
#include <math.h>
#include <string.h>
#include "fx_airwindows_chorus.h"
static struct fx_airwindows_chorus s;
static float bus[64];
static int bad;
int main(void){
  int vals[][3]={{127,127,127},{127,1,127},{0,127,127},{64,64,127},{127,64,127},{0,0,127},{0,1,127},{64,64,0},{127,127,64}};
  for(unsigned v=0;v<sizeof vals/sizeof vals[0];++v){
    const char*sig[]={"dc+1","dc-1","nyq","dc+1 then nyq(step)", "nyq 0.25"};
    for(int g=0;g<5;++g){
      memset(&s,0,sizeof s); fx_airwindows_chorus_init(&s);
      fx_airwindows_chorus_set(&s,0,vals[v][0]);fx_airwindows_chorus_set(&s,1,vals[v][1]);fx_airwindows_chorus_set(&s,5,vals[v][2]);
      float mx=0; int at=-1;
      for(int b=0;b<600;++b){
        for(int i=0;i<64;++i){ int n=b*32+(i&31);
          float x = g==0?1.f: g==1?-1.f: g==2?((n&1)?-1.f:1.f): g==3?(b<300?1.f:((n&1)?-1.f:1.f)) : ((n&1)?-.25f:.25f);
          bus[i]=x;}
        fx_airwindows_chorus(bus,&s);
        for(int i=0;i<64;++i) if(fabsf(bus[i])>mx){mx=fabsf(bus[i]);at=b;}
      }
      printf("SPD %3d RNG %3d DEP %3d %-20s max|out| %8.4f at block %d\n",vals[v][0],vals[v][1],vals[v][2],sig[g],mx,at); if(mx>1.0205f) bad++;
    }
  }
  printf("%s: %d over 1.0205\n", bad ? "FAIL" : "PASS", bad);
  return bad ? 1 : 0;
}
