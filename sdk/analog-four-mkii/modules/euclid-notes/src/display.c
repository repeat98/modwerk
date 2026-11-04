/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "display.h"
/* Original 3x5 pixel lettering, five three-bit rows per glyph. */
#define G(a,b,c,d,e) ((a)<<12|(b)<<9|(c)<<6|(d)<<3|(e))
static const uint16_t glyphs[] = {
 G(7,5,5,5,7),G(2,6,2,2,7),G(7,1,7,4,7),G(7,1,7,1,7),G(5,5,7,1,1),
 G(7,4,7,1,7),G(7,4,7,5,7),G(7,1,2,2,2),G(7,5,7,5,7),G(7,5,7,1,7),
 G(2,5,7,5,5),G(6,5,6,5,6),G(3,4,4,4,3),G(6,5,5,5,6),G(7,4,6,4,7),
 G(7,4,6,4,4),G(3,4,5,5,3),G(5,5,7,5,5),G(7,2,2,2,7),G(1,1,1,5,2),
 G(5,5,6,5,5),G(4,4,4,4,7),G(5,7,7,5,5),G(5,7,7,7,5),G(2,5,5,5,2),
 G(6,5,6,4,4),G(2,5,5,7,3),G(6,5,6,5,5),G(3,4,2,1,6),G(7,2,2,2,2),
 G(5,5,5,5,7),G(5,5,5,5,2),G(5,5,7,7,5),G(5,5,2,5,5),G(5,5,2,2,2),G(7,1,2,4,7)
};
static uint16_t glyph(char c) {
 if(c>='0'&&c<='9')return glyphs[c-'0'];
 if(c>='A'&&c<='Z')return glyphs[10+c-'A'];
 switch(c) {
 case '-':return G(0,0,7,0,0);case '+':return G(0,2,7,2,0);
 case '/':return G(1,1,2,4,4);case '%':return G(5,1,2,4,5);
 case '#':return G(5,7,5,7,5);case ':':return G(0,2,0,2,0);
 case '<':return G(1,2,4,2,1);case '>':return G(4,2,1,2,4);
 default:return 0;
 }
}
static unsigned width(const char *s) {unsigned n=0;while(s[n])++n;return n?4*n-1:0;}
static void label(en_rect rect,void *ctx,int x,int y,const char *s,int white) {
 for(;*s;++s,x+=4) {
  uint16_t bits=glyph(*s);
  for(int row=0;row<5;++row)for(int col=0;col<3;++col)
   if(bits&(1u<<(14-row*3-col)))rect(ctx,x+col,y+row,1,1,white);
 }
}
void en_draw(const en_pattern *p,unsigned page,unsigned track,en_rect rect,void *ctx) {
 if(page>=2||track>=4||!rect)return;
 rect(ctx,0,0,128,64,0);rect(ctx,0,0,128,9,1);
 label(rect,ctx,3,2,en_page_title(page),0);
 char title[]="T1 1/2";title[1]=(char)('1'+track);title[3]=(char)('1'+page);
 label(rect,ctx,102-(int)width(title)+23,2,title,0);
 for(unsigned k=0;k<10;++k) {
  int x=(int)(k%5)*25+2,y=k<5?13:31;char value[EN_TEXT];
  const char *name=en_knob_label(page,k);en_knob_text(p,page,k,value);
  label(rect,ctx,x+(23-(int)width(name))/2,y,name,1);
  label(rect,ctx,x+(23-(int)width(value))/2,y+8,value,1);
 }
 /* Leave rows 54..63 for the native main view's pattern/status footer. */
 rect(ctx,0,46,128,1,1);
 label(rect,ctx,2,48,p->settings.enabled?"ON":"OFF",1);
 /* Rhythm overview: 64 columns, active cycle centered, pulses bright; no
  * fabricated playhead. The adapter can add one only from observed stock time. */
 for(unsigned i=0;i<p->settings.steps;++i)
  rect(ctx,28+(int)i,48+(en_hit(&p->settings,i)?0:3),1,en_hit(&p->settings,i)?4:1,1);
 label(rect,ctx,100,48,page==0?"NOTE >":"< NOTE",1);
}
