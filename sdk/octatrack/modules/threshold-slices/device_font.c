/* SPDX-License-Identifier: MIT */
/* Popup lettering adapted from Beat Slicer's device font (MIT, twwwy). */
#include "device_font.h"
static const unsigned char letters[26][7]={
 {14,17,17,31,17,17,17},{30,17,17,30,17,17,30},{14,17,16,16,16,17,14},
 {30,17,17,17,17,17,30},{31,16,16,30,16,16,31},{31,16,16,30,16,16,16},
 {14,17,16,23,17,17,14},{17,17,17,31,17,17,17},{31,4,4,4,4,4,31},
 {1,1,1,1,17,17,14},{17,18,20,24,20,18,17},{16,16,16,16,16,16,31},
 {17,27,21,21,17,17,17},{17,25,21,19,17,17,17},{14,17,17,17,17,17,14},
 {30,17,17,30,16,16,16},{14,17,17,17,21,18,13},{30,17,17,30,20,18,17},
 {15,16,16,14,1,1,30},{31,4,4,4,4,4,4},{17,17,17,17,17,17,14},
 {17,17,17,17,17,10,4},{17,17,17,21,21,21,10},{17,17,10,4,10,17,17},
 {17,17,10,4,4,4,4},{31,1,2,4,8,16,31}
};
static const unsigned char digits[10][7]={
 {14,17,19,21,25,17,14},{4,12,4,4,4,4,14},{14,17,1,2,4,8,31},
 {30,1,1,14,1,1,30},{2,6,10,18,31,2,2},{31,16,16,30,1,1,30},
 {14,16,16,30,17,17,14},{31,1,2,4,8,8,8},{14,17,17,14,17,17,14},
 {14,17,17,15,1,1,14}
};
void ts_device_text_at(unsigned char *frame,uint32_t x,uint32_t y,const char *s){
 if(!frame || !s || y>57)return;
 for(;*s && x+5<=124;x+=6,++s){
  const unsigned char *glyph=0;
  if(*s>='A' && *s<='Z')glyph=letters[(unsigned)*s-'A'];
  if(*s>='0' && *s<='9')glyph=digits[(unsigned)*s-'0'];
  for(uint32_t row=0;row<7;++row){
   uint32_t bits=glyph?glyph[row]:0;
   if(*s==':' && (row==2 || row==5))bits=4;
   if(*s=='.' && row==6)bits=4;
   if(*s=='-' && row==3)bits=14;
   if(*s=='/')bits=1u<<(row*4u/6u);
   for(uint32_t column=0;column<5;++column)if(bits&(16u>>column))
    frame[(x+column)*8u+7u-(y+row)/8u]|=(unsigned char)(1u<<((y+row)%8u));
  }
 }
}

static void pixel(unsigned char *frame,uint32_t x,uint32_t y,unsigned invert)
{
 if(x>=128 || y>=64)return;
 unsigned char *p=&frame[x*8u+7u-y/8u],bit=(unsigned char)(1u<<(y%8u));
 if(invert)*p^=bit;else *p|=bit;
}
void ts_device_clear(unsigned char *frame,uint32_t x,uint32_t y,uint32_t w,uint32_t h)
{
 if(!frame || !w || !h || x>=128 || y>=64 || w>128-x || h>64-y)return;
 /* Clear packed column bytes, rather than revisiting a byte for each pixel. */
 uint32_t last=y+h-1u;
 for(uint32_t band=y/8u;band<=last/8u;++band) {
  uint32_t low=band==y/8u?y%8u:0u,high=band==last/8u?last%8u:7u;
  unsigned char keep=(unsigned char)~((255u<<low)&(255u>>(7u-high)));
  for(uint32_t column=x;column<x+w;++column)frame[column*8u+7u-band]&=keep;
 }
}
void ts_device_column(unsigned char *frame,uint32_t x,uint32_t y,uint32_t last)
{
 if(!frame || x>=128u || last>=64u || y>last)return;
 for(uint32_t band=y/8u;band<=last/8u;++band) { /* a byte is eight rows */
  uint32_t low=band==y/8u?y%8u:0u,high=band==last/8u?last%8u:7u;
  unsigned char rows=(unsigned char)((255u<<low)&(255u>>(7u-high)));
  frame[x*8u+7u-band]|=rows;
 }
}
void ts_device_dot(unsigned char *frame,uint32_t x,uint32_t y)
{
 if(frame)pixel(frame,x,y,1);
}
void ts_device_blank(union ts_device_popup *popup)
{
 for(uint32_t i=0;i<256u;++i)popup->words[i]=0;
}
/* Replaces columns 3-124, rows 1-62 of the screen with the popup, a word at a
 * time. Rows 0 and 63 of those columns, the end bits of a column, stay. */
void ts_device_copy(unsigned char *frame,const union ts_device_popup *popup)
{
 typedef uint32_t __attribute__((may_alias,aligned(1))) screen_word;
 static const union { unsigned char bytes[8]; uint32_t words[2]; } keep={{0x80,0,0,0,0,0,0,0x01}};
 screen_word *to=(screen_word *)(frame+TS_POPUP_X*8u);
 const uint32_t *from=popup->words+TS_POPUP_X*2u;
 const uint32_t upper=keep.words[0],lower=keep.words[1];
 for(uint32_t left=TS_POPUP_W;left;--left) {
  to[0]=(to[0]&upper)|from[0];
  to[1]=(to[1]&lower)|from[1];
  to+=2;from+=2;
 }
}
/* Original compact lettering for the instrument-sized popup fields. */
void ts_device_small_text(unsigned char *frame,uint32_t x,uint32_t y,const char *s)
{
 static const unsigned char alpha[26][5]={
  {2,5,7,5,5},{6,5,6,5,6},{3,4,4,4,3},{6,5,5,5,6},
  {7,4,6,4,7},{7,4,6,4,4},{3,4,5,5,3},{5,5,7,5,5},
  {7,2,2,2,7},{1,1,1,5,2},{5,5,6,5,5},{4,4,4,4,7},
  {5,7,7,5,5},{5,7,7,7,5},{2,5,5,5,2},{6,5,6,4,4},
  {2,5,5,3,1},{6,5,6,5,5},{3,4,2,1,6},{7,2,2,2,2},
  {5,5,5,5,7},{5,5,5,5,2},{5,5,7,7,5},{5,5,2,5,5},
  {5,5,2,2,2},{7,1,2,4,7}
 };
 static const unsigned char digit[10][5]={
  {7,5,5,5,7},{2,6,2,2,7},{6,1,7,4,7},{6,1,2,1,6},
  {5,5,7,1,1},{7,4,6,1,6},{3,4,7,5,7},{7,1,2,2,2},
  {7,5,7,5,7},{7,5,7,1,6}
 };
 if(!frame || !s || y>59)return;
 for(;*s && x+3<=124;x+=4,++s) {
  const unsigned char *glyph=0;
  if(*s>='A' && *s<='Z')glyph=alpha[(unsigned)*s-'A'];
  if(*s>='0' && *s<='9')glyph=digit[(unsigned)*s-'0'];
  for(uint32_t row=0;row<5;++row) {
   uint32_t bits=glyph?glyph[row]:0;
   if(*s==':' && (row==1 || row==3))bits=2;
   if(*s=='.' && row==4)bits=2;
   if(*s=='-' && row==2)bits=7;
   if(*s=='/')bits=1u<<(row/2u);
   if(*s=='+')bits=row==2u?7u:row==1u || row==3u?2u:0u;
   if(*s=='%')bits=row==0u || row==4u?5u:row==1u?1u:row==2u?2u:4u;
   for(uint32_t column=0;column<3;++column)
    if(bits&(4u>>column))pixel(frame,x+column,y+row,0);
  }
 }
}
void ts_device_box(unsigned char *frame,uint32_t x,uint32_t y,uint32_t w,uint32_t h)
{
 if(!frame || !w || !h || x>=128 || y>=64 || w>128-x || h>64-y)return;
 for(uint32_t i=x;i<x+w;++i){pixel(frame,i,y,0);pixel(frame,i,y+h-1,0);}
 for(uint32_t i=y;i<y+h;++i){pixel(frame,x,i,0);pixel(frame,x+w-1,i,0);}
}
void ts_device_dashed_box(unsigned char *frame,uint32_t x,uint32_t y,uint32_t w,uint32_t h)
{
 if(!frame || !w || !h || x>=128 || y>=64 || w>128-x || h>64-y)return;
 for(uint32_t i=0;i<w;++i)if(i%4u<2u){pixel(frame,x+i,y,0);pixel(frame,x+i,y+h-1u,0);}
 for(uint32_t i=0;i<h;++i)if(i%4u<2u){pixel(frame,x,y+i,0);pixel(frame,x+w-1u,y+i,0);}
}
void ts_device_invert(unsigned char *frame,uint32_t x,uint32_t y,uint32_t w,uint32_t h)
{
 if(!frame || x>=128 || y>=64 || w>128-x || h>64-y)return;
 for(uint32_t i=x;i<x+w;++i)for(uint32_t j=y;j<y+h;++j)pixel(frame,i,j,1);
}
