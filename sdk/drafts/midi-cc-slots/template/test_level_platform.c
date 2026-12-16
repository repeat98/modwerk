/* SPDX-License-Identifier: MIT
 * Actual UI adapter with modeled memory; no stock function is called.
 */
#include <stdint.h>
#include <stdio.h>
static unsigned layer=0x400bb7c8,midi=1,setup,popup,question,editor;
static unsigned bank,part,track,channel=6,active=0x400e21e0;
static unsigned visible_window,window_height=64;
static unsigned char matrix[8];
static unsigned read32(uintptr_t a){
    if(a==0x46c7d34c+32)return visible_window?32:0;
    if(a==0x46c7d34c+40)return window_height;
    if(a==0x400bcd14)return layer;
    if(a==0x80000012)return midi;
    if(a==0x460e7612)return editor;
    if(a==0x460e5e30)return popup;
    if(a==0x460d1e34)return question;
    if(a==0x46c82456)return active;
    return a==layer+8?setup:0;
}
static unsigned char scratch;
static unsigned char *read8(uintptr_t a){
    if(a>=0x46100b18&&a<0x46100b20)return matrix+a-0x46100b18;
    scratch=a==0x100b14cc?track:a==0x100b14ce?bank:a==0x100b14cf?part:channel;
    return &scratch;
}
#define U8(a) (*read8(a))
#define U32(a) read32(a)
#include "level_platform.c"
#define CHECK(x) do{if(!(x)){fprintf(stderr,"line %d: %s\n",__LINE__,#x);return 1;}}while(0)
int main(void){
    unsigned t,ch;
    CHECK(mm_level_context(&t,&ch)==1&&t==0&&ch==6);
    unsigned pages[]={0x400bc6b8,0x400cfeb6,0x400bc030,0x400bc9b2,0x400bcce0};
    for(unsigned i=0;i<5;i++){
        layer=pages[i];setup=0;CHECK(mm_level_context(&t,&ch)==1);
        setup=0x46c7d34c;CHECK(mm_level_context(&t,&ch)==(i?0:2));
    }
    layer=pages[0];setup=0x46c7d34c;visible_window=1;CHECK(mm_level_context(&t,&ch)==2);
    window_height=48;CHECK(!mm_level_context(&t,&ch));window_height=64;
    setup=0;CHECK(!mm_level_context(&t,&ch));visible_window=0;
    setup=0;question=32;CHECK(!mm_level_context(&t,&ch));question=0;
    popup=1;CHECK(!mm_level_context(&t,&ch));popup=0;
    editor=1;CHECK(!mm_level_context(&t,&ch));editor=0;
    midi=0;CHECK(!mm_level_context(&t,&ch));midi=1;
    layer=0x12345678;CHECK(!mm_level_context(&t,&ch));layer=pages[0];
    active=0;CHECK(!mm_level_context(&t,&ch));active=0x400e21e0;
    CHECK(!mm_level_modified());matrix[7]=64;CHECK(!mm_level_modified());
    matrix[5]=32;CHECK(mm_level_modified());matrix[5]=0;matrix[7]|=1;CHECK(mm_level_modified());
    return 0;
}
