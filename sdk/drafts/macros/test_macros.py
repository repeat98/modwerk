"""Host test: macros.c against a model of the memory it reads (no firmware, unit or emulator)."""
import os, shutil, subprocess, tempfile, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
CC = shutil.which('cc') or shutil.which('gcc') or shutil.which('clang')
HARNESS = r'''
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "macros.c"
static struct { uint32_t a; uint8_t v; } cells[8192]; static int used;
volatile uint8_t *mc_mem(uint32_t a){ for(int i=0;i<used;i++) if(cells[i].a==a) return &cells[i].v;
  assert(used<8192); cells[used].a=a; cells[used].v=0; return &cells[used++].v; }
#define BANK 0x41000000u
#define DESC 0x42000000u
static int writes, redraws, texts, notrk;
static void w32(uint32_t a,uint32_t v){ for(int i=0;i<4;i++) *mc_mem(a+i)=(uint8_t)(v>>(24-8*i)); }
uint32_t mc_fw_desc(int32_t t,int32_t p){ return DESC+(uint32_t)(t*5+p)*0x200u; }
static uint32_t at(int t,int f){ uint32_t p=BANK; return f<6 ? p+0x8edaau+t*30+*mc_mem(p+0x8eda2u+t)*6+f : p+0x8ee9au+t*24+f-6; }
void mc_fw_write(int32_t t,int32_t f,int32_t v){ assert(t>=0&&t<8&&f>=0&&f<30&&v>=0&&v<=127); writes++; *mc_mem(at(t,f))=(uint8_t)v; }
void mc_fw_text(int x,int y,const char*s){ assert(x>=0&&x<128&&y>=0&&y<60); texts++; if(!strcmp(s,"EMPTY")) notrk++; }
void mc_fw_format(uint32_t fn,char*o,int v){  (void)fn; number(o,v); }
void mc_fw_redraw(void){ redraws++; }
static void down(int c,int on){ volatile uint8_t *k=mc_mem(0x46100b18u+((uint32_t)c>>3)); uint8_t b=(uint8_t)(1u<<(c&7)); *k=(uint8_t)(on?*k|b:*k&~b); }
static void tap(int c){ mc_key(c,1); mc_key(c,0); }
static void toggle(void){ assert(mc_key(0x3e,1)==0); assert(mc_key(0x3e,0)==0); }
int main(void){
  static uint8_t frame[1026];
  w32(0x46c82456u,BANK);
  for(int t=0;t<8;t++) for(int p=0;p<5;p++){ uint32_t d=mc_fw_desc(t,p); w32(d+398,0x111111);
    for(int s=0;s<6;s++){ w32(d+0x6a+4*s,0); w32(d+0x9a+4*s,128); } }
  w32(mc_fw_desc(2,3)+398,0);                       /* T3 has no effect on FX1 */
  *mc_mem(at(0,18))=20; *mc_mem(at(1,18))=120; *mc_mem(at(2,18))=50; *mc_mem(at(3,18))=60;
  loaded=0; mc_tick(0); int idle=redraws; mc_tick(0); assert(redraws==idle&&idle==0);
  /* closed: everything is stock's */
  assert(!mc_enc(0,1)); assert(!mc_key(0x38,1)); assert(!mc_key(0x38,0)); assert(!mc_key(0x32,1)); assert(!mc_key(0x32,0));
  frame[1]=0xaa; mc_draw(frame); assert(frame[1]==0xaa&&!texts);
  /* the first opening: the help, which changes nothing */
  /* the hint: 3 s after the start, not while playing, gone at a key, which stock gets; not again this start */
  w32(0x800065b8u,1); for(int i=0;i<400;i++) mc_tick(0); assert(hint_==0); w32(0x800065b8u,0); mc_tick(0); assert(hint_==1);
  mc_draw(frame); assert(texts==3&&!open_); texts=0; assert(!mc_key(0x10,1)&&!mc_key(0x10,0)&&hint_==2); mc_draw(frame); assert(!texts);
  hint_=0; hint_ticks=0; for(int i=0;i<900;i++) mc_tick(0); assert(hint_==2);
  /* LEVEL: a click, even with a slip, opens; a turn, a key or a held trig does not */
  mc_key(0x3e,1); assert(mc_enc(6,1)==1); assert(mc_enc(6,1)==0); mc_key(0x3e,0); assert(!open_);
  mc_key(0x3e,1); assert(mc_enc(6,3)==0); mc_key(0x3e,0); assert(!open_); mc_key(0x3e,1); tap(0x10); mc_key(0x3e,0); assert(!open_);
  mc_key(3,1); toggle(); mc_key(3,0); assert(!open_); assert(!mc_enc(6,1));
  mc_key(0x3e,1); assert(mc_enc(6,-1)==1); mc_key(0x3e,0); assert(open_); toggle(); assert(!open_);
  toggle(); assert(help_==1); mc_draw(frame); assert(texts==3); assert(mc_enc(0,5)&&!writes); assert(mc_key(0x38,1)&&mc_key(0x38,0)&&!sel); tap(0x21); assert(!page_&&help_==2); tap(0x34); tap(0x34); assert(help_==1);
  { int r=redraws; for(int i=0;i<60;i++) mc_tick(0); assert(redraws-r>=3&&redraws-r<=5); }
  assert(!mc_key(0x22,1)&&!open_); toggle(); assert(help_==1);              /* left early: shown again */
  assert(mc_key(0x31,1)&&mc_key(0x31,1)&&mc_key(0x31,0)&&help_==2&&open_);
  for(int h=1;h<=HELPS;h++) for(int i=0;i<48;i++){ help_=(uint8_t)h; frame_=(uint8_t)i; frame[1024]=0x77; mc_draw(frame); assert(frame[1024]==0x77); }
  assert(mc_key(0x31,1)&&mc_key(0x31,0)&&!help_&&open_);
  assert(mc_key(0x31,1)&&mc_key(0x31,0)&&help_==1); assert(mc_key(0x32,1)&&mc_key(0x32,0)&&!help_&&open_); tap(0x32); assert(!open_);
  mc_tick(0); redraws=notrk=0; memset(frame,0,sizeof frame);
  toggle(); assert(!help_); mc_tick(0); assert(redraws==1);
  frame[1024]=frame[1025]=0x77; mc_draw(frame); assert(notrk==6); assert(frame[1024]==0x77&&frame[1025]==0x77);
  assert(mc_enc(0,5)&&!writes);                     /* no track chosen */
  /* click knob A, choose T1 T2 T3, click again */
  assert(mc_key(0x38,1)); assert(mc_enc(0,1)&&mac[0].param==18); assert(mc_key(0x38,0)); assert(sel==1); for(int t=0;t<3;t++){ assert(mc_key(0x10+t,1)); assert(mc_key(0x10+t,1)); assert(mc_key(0x10+t,0)); }
  tap(0x38); assert(!sel); assert(!mc_key(0x13,1)&&!mc_key(0x13,0)&&mac[0].tracks==7);
  assert(mc_enc(0,10)); assert(*mc_mem(at(0,18))==30); assert(*mc_mem(at(1,18))==127); assert(*mc_mem(at(2,18))==50); assert(*mc_mem(at(3,18))==60);
  assert(writes==2); assert(mc_enc(0,-128)); assert(*mc_mem(at(0,18))==0);
  assert(!mc_enc(6,1));                             /* LEVEL is stock's */
  int n=writes; mc_key(0x19,1); assert(mc_enc(0,1)&&writes==n); mc_key(0x19,0);   /* a scene held */
  mc_key(3,1); assert(mc_enc(0,1)&&writes==n); w32(0x460d16f0u,1); assert(mc_enc(0,1)&&writes>n); mc_key(3,0); w32(0x460d16f0u,0);
  /* click + turn: the parameter, within 0-29; another click moves the selection */
  tap(0x3c); tap(0x3d); assert(sel==6); n=writes; mc_enc(0,1); assert(writes>n&&mac[0].param==18); mc_enc(0,-1); for(int i=0;i<40;i++) mc_enc(5,3); assert(mac[5].param==29); for(int i=0;i<40;i++) mc_enc(5,-1); assert(mac[5].param==0); mc_draw(frame);
  assert(mc_key(0x31,1)&&mc_key(0x31,0)&&!sel&&open_); tap(0x3d); assert(mc_key(0x32,1)&&mc_key(0x32,0)&&!sel&&open_);
  /* power cycle, then a damaged record */
  memset(mac,0,sizeof mac); loaded=0; mc_tick(0); assert(mac[0].tracks==7&&mac[0].param==18&&mac[5].param==0);
  *mc_mem(NV(0)+3)^=1; loaded=0; mc_tick(0); assert(mac[0].tracks==0&&mac[5].param==23);
  /* a second tap inverts, a third takes the track out; an old record has none */
  *mc_mem(at(0,18))=60; *mc_mem(at(1,18))=60; tap(0x38); tap(0x10); tap(0x11); tap(0x11); assert(mac[0].tracks==3&&mac[0].inverted==2); mc_draw(frame); tap(0x38);
  mc_enc(0,10); assert(*mc_mem(at(0,18))==70&&*mc_mem(at(1,18))==50); mc_enc(0,-10); assert(*mc_mem(at(0,18))==60&&*mc_mem(at(1,18))==60); mc_enc(0,-128); assert(*mc_mem(at(0,18))==0&&*mc_mem(at(1,18))==127);
  loaded=0; mc_tick(0); assert(mac[0].tracks==3&&mac[0].inverted==2);
  *mc_mem(NI(0)+1)^=4; loaded=0; mc_tick(0); assert(mac[0].tracks==3&&!mac[0].inverted);
  tap(0x38); tap(0x11); assert(mac[0].inverted==2); tap(0x11); assert(mac[0].tracks==1&&!mac[0].inverted); tap(0x38);
  /* page 2: its own six, kept apart; a held trig leaves the arrows to stock; positions with nothing are passed over */
  assert(open_&&!sel); tap(0x38); assert(mc_key(0x21,1)&&mc_key(0x21,0)&&page_==1&&!sel); assert(mc_key(0x21,1)&&mc_key(0x21,0)&&page_==1);
  mc_draw(frame); tap(0x38); tap(0x14); assert(mac[6].tracks==16&&mac[0].tracks==1);
  w32(mc_fw_desc(4,3)+398,0x101001); mc_enc(0,1); assert(mac[6].param==21); w32(mc_fw_desc(4,3)+398,0x111111); tap(0x38);
  *mc_mem(at(4,21))=10; mc_enc(0,4); assert(*mc_mem(at(4,21))==14);
  loaded=0; mc_tick(0); assert(mac[6].tracks==16&&mac[6].param==21&&mac[0].tracks==1);
  mc_key(3,1); assert(!mc_key(0x34,1)&&!mc_key(0x34,0)&&page_==1); mc_key(3,0);
  assert(mc_key(0x34,1)&&mc_key(0x34,0)&&page_==0); tap(0x38); tap(0x32); assert(open_&&!arrows_taken);
  /* ways out */
  assert(open_); assert(mc_key(0x32,1)&&mc_key(0x32,0)&&!open_);
  assert(!mc_key(0x21,1)&&!mc_key(0x21,0)&&!page_);
  toggle(); assert(open_); toggle(); assert(!open_);
  toggle(); assert(!mc_key(0x22,1)&&!open_); mc_key(0x22,0);
  toggle(); w32(0x460d175cu,5); mc_tick(0); assert(!open_); int r=redraws; mc_tick(0); assert(redraws==r); w32(0x460d175cu,0); mc_tick(0); assert(redraws==r+1);
  w32(0x80000012u,1); toggle(); assert(!open_); w32(0x80000012u,0);
  /* UP or DOWN taken by another module (LFO View) closes it all the same */
  for(int i=0;i<2;i++){ uint32_t k=0x46100b18u+(i?6u:4u); int bit=i?8:1; w32(0x460e762cu,1); toggle(); mc_tick(0); assert(open_); *mc_mem(k)=(uint8_t)~bit; mc_tick(0); assert(open_); *mc_mem(k)=(uint8_t)bit; mc_tick(0); assert(!open_); *mc_mem(k)=0; }
  /* latched before: the first LFO change behind the page closes it; a change over MIDI or by a macro does not */
  toggle(); mc_tick(0); *mc_mem(at(0,6))+=1; mc_tick(0); assert(open_);
  w32(0x460e762cu,0); mc_tick(0); assert(open_); mac[0].param=6; mac[0].tracks=1; mc_enc(0,3); mc_tick(0); assert(open_);
  *mc_mem(at(0,9))+=1; mc_tick(0); assert(!open_); w32(0x460e762cu,1);
  /* a knob released after the page closed is still taken; nothing sticks */
  toggle(); assert(mc_key(0x39,1)); tap(0x32); tap(0x32); assert(!open_); mc_tick(0); assert(mc_key(0x39,0)==1); assert(!sel&&!knobs_taken&&!level&&!tracks_taken&&!end_taken);
  /* Track Solo takes the release of a track key held for half a second: the next tap counts all the same */
  toggle(); assert(open_); mac[0].tracks=0; mac[0].inverted=0; tap(0x38); assert(sel==1);
  *mc_mem(0x46100b1au)=4; assert(mc_key(0x12,1)==1&&mac[0].tracks==4); for(int i=0;i<60;i++) mc_tick(0); assert(mc_key(0x12,1)==1&&!mac[0].inverted);
  *mc_mem(0x46100b1au)=0; mc_tick(0); assert(tracks_taken==4); for(int i=0;i<10;i++) mc_tick(0); assert(!tracks_taken);
  *mc_mem(0x46100b1au)=4; assert(mc_key(0x12,1)==1&&mac[0].inverted==4); *mc_mem(0x46100b1au)=0; mc_tick(0); assert(mc_key(0x12,0)==1&&!tracks_taken);
  /* any other release taken by another module: nothing stays held */
  tap(0x38); tap(0x32); assert(!open_&&!sel); down(2,1); down(0x19,1); down(0x3e,1); mc_key(2,1); mc_key(0x19,1); mc_key(0x3e,1); for(int i=0;i<60;i++) mc_tick(0); assert(trigs==4&&scenes==1&&level);
  down(2,0); down(0x19,0); down(0x3e,0); mc_tick(0); assert(trigs==4&&scenes==1); for(int i=0;i<10;i++) mc_tick(0); assert(!trigs&&!scenes&&!level); toggle(); assert(open_);
  for(int i=0;i<4;i++){ static const int c[4]={0x39,0x21,0x31,0x32}; down(c[i],1); if(!open_) toggle(); assert(mc_key(c[i],1)==1); down(c[i],0); for(int j=0;j<10;j++) mc_tick(0); assert(!knobs_taken&&!arrows_taken&&!end_taken); }
  /* FUNC or CUE held: the tracks (mute, cue), YES, NO, the arrows and LEVEL are not this page's */
  if(open_) toggle(); toggle(); if(help_) tap(0x32); if(page_) tap(0x34); tap(0x38); assert(open_&&sel==1);
  for(int i=0;i<2;i++){ static const int m[2]={KEY_FUNC,KEY_CUE}, c[5]={0x10,0x31,0x32,0x21,0x34}; uint8_t was=mac[0].tracks; down(m[i],1); mc_key(m[i],1);
    for(int j=0;j<5;j++) assert(!mc_key(c[j],1)&&!mc_key(c[j],0)); assert(open_&&sel==1&&!help_&&!page_&&mac[0].tracks==was);
    toggle(); assert(open_); mc_key(0x3e,1); assert(!mc_enc(6,1)); mc_key(0x3e,0); assert(open_); down(m[i],0); mc_key(m[i],0); }
  puts("ok"); return 0; }
'''
@unittest.skipUnless(CC, 'no C compiler')
class Macros(unittest.TestCase):
    def test_host(self):
        with tempfile.TemporaryDirectory() as d:
            src, exe = os.path.join(d, 't.c'), os.path.join(d, 't')
            with open(src, 'w') as f: f.write(HARNESS)
            subprocess.run([CC, '-std=gnu11', '-Wall', '-Wextra', '-Werror', '-fsanitize=address,undefined', '-DMC_HOST', '-I', HERE, src, '-o', exe], check=True)
            self.assertEqual(subprocess.run([exe], capture_output=True, text=True, check=True).stdout, 'ok\n')
if __name__ == '__main__':
    unittest.main()
