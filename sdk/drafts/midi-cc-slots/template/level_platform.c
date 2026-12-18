/* SPDX-License-Identifier: MIT
 * Bounded 1.40C UI/MIDI adapters. No file I/O, no private patch sites.
 */
#include "template.h"
#ifndef U8
#define U8(a) (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))
#endif
int mm_level_modified(void){
    for(unsigned row=0;row<8;row++){
        unsigned allowed=row==7?1u<<6:0; /* LEVEL's own push, no modifier */
        if(U8(0x46100b18u+row)&~allowed)return 1;
    }
    return 0;
}
int mm_level_context(unsigned *track,unsigned *channel){
    uint32_t layer=U32(0x400bcd14u);
    /* Native MIDI page objects keep their optional SETUP window at +8. */
    if(!U32(0x80000012u)||(layer!=0x400bb7c8u&&layer!=0x400bc6b8u&&layer!=0x400cfeb6u&&
       layer!=0x400bc030u&&layer!=0x400bc9b2u&&layer!=0x400bcce0u)||
       U32(0x460e7612u)||U32(0x460e5e30u)||(U32(0x460d1e34u)&32u))return 0;
    *track=U8(0x100b14ccu)&7u;
    unsigned bank=U8(0x100b14ceu),part=U8(0x100b14cfu);
    if(bank>15||part>3||U32(0x46c82456u)!=0x400e21e0u+bank*0x9b340u)return 0;
    *channel=U8(0x400e21e0u+bank*0x9b340u+0x8f262u+part*6322u+*track*36u);
    unsigned window=layer==0x400bb7c8u?0:U32(layer+8u);
    int kind=window?(layer==0x400bc6b8u?2:0):1;
    /* Native prompts retain the page's layer. Inspect composed windows too:
     * only the full-height SRC SETUP window belongs to our selector context.
     * Other native windows keep all encoder input, including notifications. */
    for(unsigned i=0;i<5;i++){
        unsigned w=0x46c7d34cu+56u*i;
        if((U32(w+32u)&32u)&&(kind!=2||w!=window||U32(w+40u)!=64u))return 0;
    }
    return kind;
}
void mm_level_redraw(void){((void(*)(int))0x4004d948u)(-1);}
void mm_level_send(unsigned channel,unsigned cc,unsigned value){
    uint8_t message[3]={(uint8_t)(0xb0u+channel-1u),(uint8_t)cc,(uint8_t)value};
    ((void(*)(unsigned,const void*))0x40010bc8u)(3,message);
    /* Keep stock's sent-CC cache aligned with what went on the wire. */
    U8(0x46c76100u+(channel-1u)*128u+cc)=(uint8_t)value;
}
void mm_level_text(unsigned char *frame,int x,int top,const char *text){
    uint32_t surface[7];for(unsigned i=0;i<7;i++)surface[i]=U32(0x400bf10au+i*4u);
    surface[3]=(uint32_t)(uintptr_t)frame;
    ((void(*)(uint32_t,void*,int,int,int,const char*))0x40012bd8u)(0x400ba876u,surface,x,59-top,-1,text);
}
