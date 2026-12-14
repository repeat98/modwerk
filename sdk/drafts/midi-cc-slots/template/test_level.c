/* SPDX-License-Identifier: MIT
 * Real profile, controller and files; only panel context and MIDI are modeled.
 */
#define main original_fixture_main
#include "test_profile.c"
#undef main
#include "profile.c"
#include "bank_load.c"
#include "level.c"
static unsigned ui=1,track,channel=6,modified,redraws,sends;
static unsigned sent_channel,sent_cc,sent_value;
static char drawn_text[32],drawn_labels[16][32];
static unsigned text_calls;
int mm_level_context(unsigned *t,unsigned *ch){*t=track;*ch=channel;return (int)ui;}
int mm_level_modified(void){return (int)modified;}
void mm_level_redraw(void){++redraws;}
void mm_level_send(unsigned ch,unsigned cc,unsigned value){++sends;sent_channel=ch;sent_cc=cc;sent_value=value;}
void mm_level_text(unsigned char *frame,int x,int y,const char *text){(void)frame;(void)x;(void)y;snprintf(drawn_text,sizeof drawn_text,"%s",text);if(text_calls<16)snprintf(drawn_labels[text_calls],32,"%s",text);++text_calls;}
static int select_cc(unsigned choice,int accept){
    unsigned cc,value,epoch;
    ui=2;CHECK(mm_level_state(track,&cc,&value,&epoch));
    CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));CHECK(shown);
    CHECK(mt_runtime_enc(6,4*((int)choice-(int)cc)));
    CHECK(chosen_cc==choice);CHECK(mt_runtime_key(accept?0x31:0x32,1));
    CHECK(mt_runtime_key(accept?0x31:0x32,0));CHECK(!shown);ui=1;return 0;
}
static int state_is(unsigned t,unsigned cc,unsigned value){
    unsigned a,b,e;CHECK(mm_level_state(t,&a,&b,&e));CHECK(a==cc&&b==value);return 0;
}
int main(int argc,char **argv){
    if(argc!=3)return 2;
    snprintf(root,sizeof root,"%s",argv[1]);native_file(0,1024);
    mm_profile_service();CHECK(mm_profile_ready());
    if(!strcmp(argv[2],"setup-hint")){
        unsigned char image[1024]={0};ui=2;text_calls=0;mm_level_draw(image);
        CHECK(text_calls==3&&!strcmp(drawn_labels[0],"LEVEL CC")&&!strcmp(drawn_labels[1],"OFF")&&!strcmp(drawn_labels[2],"PUSH"));
        CHECK(!sends&&!dirty);CHECK(!select_cc(75,1));ui=2;text_calls=0;mm_level_draw(image);
        CHECK(text_calls==3&&!strcmp(drawn_labels[1],"CC074")&&!strcmp(drawn_labels[2],"PUSH"));
        CHECK(!select_cc(128,0));ui=2;text_calls=0;mm_level_draw(image);CHECK(!strcmp(drawn_labels[1],"CC074"));
        track=1;text_calls=0;mm_level_draw(image);CHECK(!strcmp(drawn_labels[1],"OFF"));
        track=0;CHECK(!select_cc(1,1));ui=2;text_calls=0;mm_level_draw(image);CHECK(!strcmp(drawn_labels[1],"CC000"));
        CHECK(!select_cc(128,1));ui=2;text_calls=0;mm_level_draw(image);CHECK(!strcmp(drawn_labels[1],"CC127"));
        CHECK(!select_cc(0,1));ui=2;text_calls=0;mm_level_draw(image);CHECK(!strcmp(drawn_labels[1],"OFF"));
        ui=0;text_calls=0;mm_level_draw(image);CHECK(!text_calls&&!sends);
    }else if(!strcmp(argv[2],"key-routing")){
        /* Key zero is TRIG1, never the no-pending-key sentinel. */
        for(unsigned context=0;context<=2;context++){
            ui=context;
            for(int key=0;key<64;key++)if(key!=0x3e){
                CHECK(!mt_runtime_key(key,1));CHECK(!mt_runtime_key(key,0));
            }
        }
        CHECK(!select_cc(75,1));
        CHECK(!mt_runtime_key(0,1));CHECK(!mt_runtime_key(0,0));
        ui=2;CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));
        CHECK(mt_runtime_key(0x31,1));CHECK(finish_key==0x31);
        CHECK(!mt_runtime_key(0,1));CHECK(!mt_runtime_key(0,0));
        CHECK(mt_runtime_key(0x31,0));CHECK(!finish_key);
        CHECK(!mt_runtime_key(0,1));CHECK(!mt_runtime_key(0,0));
        for(int key=0;key<16;key++){
            CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));CHECK(shown);
            CHECK(!mt_runtime_key(key,1));CHECK(!shown);CHECK(!mt_runtime_key(key,0));
        }
        CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));
        CHECK(!mt_runtime_key(0x2e,1));CHECK(!shown);
        CHECK(!mt_runtime_key(0,1));CHECK(!mt_runtime_key(0,0));CHECK(!mt_runtime_key(0x2e,0));
        CHECK(!state_is(0,75,0));CHECK(!sends);
    }else if(!strcmp(argv[2],"routing")){
        CHECK(!state_is(0,0,0));CHECK(!mt_runtime_enc(6,4));CHECK(!sends);
        CHECK(!select_cc(75,1));CHECK(!sends);CHECK(!state_is(0,75,0));
        CHECK(mt_runtime_enc(6,4));CHECK(sends==1&&sent_channel==6&&sent_cc==74&&sent_value==4);
        CHECK(mt_runtime_enc(6,1));CHECK(sent_value==5);CHECK(mt_runtime_enc(6,-1));CHECK(sent_value==4);
        CHECK(mt_runtime_enc(6,512));CHECK(sent_value==127);unsigned n=sends;
        CHECK(mt_runtime_enc(6,512));CHECK(sends==n);CHECK(mt_runtime_enc(6,-512));CHECK(sent_value==0);
        modified=1;n=sends;CHECK(!mt_runtime_enc(6,4)&&sends==n);modified=0;
        ui=0;CHECK(!mt_runtime_enc(6,4)&&sends==n);ui=2;CHECK(!mt_runtime_enc(6,4)&&sends==n);ui=1;
        channel=0;CHECK(mt_runtime_enc(6,4)&&sends==n);CHECK(!state_is(0,75,0));
        channel=16;CHECK(mt_runtime_enc(6,4));CHECK(sent_channel==16&&sent_cc==74&&sent_value==4);
        track=7;CHECK(!mt_runtime_enc(6,4));CHECK(!select_cc(1,1));
        CHECK(mt_runtime_enc(6,4));CHECK(sent_cc==0&&sent_value==4);CHECK(!state_is(0,75,4));
    }else if(!strcmp(argv[2],"selector")){
        CHECK(!select_cc(75,1));CHECK(!select_cc(128,0));CHECK(!state_is(0,75,0));CHECK(!sends);
        ui=2;CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));
        CHECK(mt_runtime_key(0x33,1));CHECK(chosen_cc==76);CHECK(mt_runtime_key(0x33,0));
        CHECK(!mt_runtime_enc(0,4)&&!shown);CHECK(!state_is(0,75,0));
        CHECK(mt_runtime_key(0x3e,1));CHECK(!mt_runtime_enc(6,4));CHECK(!mt_runtime_key(0x3e,0)&&!shown);
        CHECK(mt_runtime_key(0x3e,1));CHECK(mt_runtime_key(0x3e,0));track=1;mm_level_tick();CHECK(!shown);
        track=0;CHECK(!select_cc(0,1));ui=1;CHECK(!mt_runtime_enc(6,4)&&!sends);
    }else if(!strcmp(argv[2],"persist-copy")){
        CHECK(!select_cc(75,1));mm_profile_service();status=0;CHECK(mt_runtime_enc(6,55));CHECK(!state_is(0,75,55));
        playing=1;unsigned n=writes;CHECK(mt_runtime_enc(6,4));mm_profile_service();CHECK(writes==n);playing=0;
        mm_profile_service();CHECK(writes>n);CHECK(status==0);loaded=0;mm_profile_service();CHECK(!state_is(0,75,59));
        bank=15;CHECK(!state_is(0,75,59));bank=0;
        protected=1;track=7;CHECK(!select_cc(128,1));mt_clone_begin();CHECK(clone_ready);
        strcpy(project,"COPY");protected=0;mt_clone_finish();CHECK(mm_profile_status()==2);
        loaded=0;mm_profile_service();CHECK(!state_is(0,75,59));CHECK(!state_is(7,128,0));
        strcpy(project,"A");mm_profile_service();CHECK(!state_is(7,0,0));CHECK(!state_is(0,75,59));
        strcpy(project,"B");n=sends;CHECK(!mt_runtime_enc(6,4)&&sends==n);mm_profile_service();CHECK(!state_is(0,0,0));
    }else if(!strcmp(argv[2],"legacy-crc")){
        rename_track("BASS");mm_profile_service();pack(mt_work,generation);
        CHECK(!get32(mt_work+2600));uint32_t before=get32(mt_work+4092);
        unsigned cc,value,epoch;CHECK(mm_level_state(0,&cc,&value,&epoch));
        CHECK(!cc&&!value);CHECK(mm_level_assign(0,0));pack(mt_work,generation);CHECK(get32(mt_work+4092)==before);
        CHECK(!mm_level_assign(8,1));CHECK(!mm_level_assign(0,129));CHECK(!mm_level_value(0,128));
    }else if(!strcmp(argv[2],"extension-validation")){
        CHECK(!select_cc(128,1));pack(mt_work,1);CHECK(valid_profile(mt_work));
        mt_work[2604]=129;seal(mt_work);CHECK(!valid_profile(mt_work));
        mt_work[2604]=128;mt_work[2612]=128;seal(mt_work);CHECK(!valid_profile(mt_work));
        mt_work[2612]=127;seal(mt_work);CHECK(valid_profile(mt_work));
        put32(mt_work+2600,0x4c434332);seal(mt_work);CHECK(!valid_profile(mt_work));
        put32(mt_work+2600,0);seal(mt_work);CHECK(valid_profile(mt_work));
        unpack(mt_work);CHECK(!state_is(0,0,0));
    }else if(!strcmp(argv[2],"level-display")){
        unsigned char image[1024],original[1024];memset(original,0xa5,sizeof original);
        memcpy(image,original,sizeof image);mm_level_draw(image);CHECK(!memcmp(image,original,sizeof image));
        CHECK(!select_cc(75,1));
        for(unsigned v=0;v<=127;v++){
            CHECK(mm_level_value(0,v));memcpy(image,original,sizeof image);mm_level_draw(image);
            char want[4];snprintf(want,sizeof want,"%u",v);CHECK(!strcmp(drawn_text,want));
            for(unsigned x=0;x<128;x++)for(unsigned y=0;y<64;y++){
                unsigned at=x*8+7-y/8,bit=1u<<(y&7);
                if(x<44||x>=59||y<1||y>=32)CHECK((image[at]&bit)==(original[at]&bit));
            }
            unsigned bottom=(image[51*8+7-29/8]>>(29&7))&1;
            unsigned top=(image[51*8+7-11/8]>>(11&7))&1;
            CHECK(bottom);if(v==127)CHECK(top);
        }
        CHECK(!sends);modified=1;memcpy(image,original,sizeof image);mm_level_draw(image);CHECK(!memcmp(image,original,sizeof image));modified=0;
        track=1;memcpy(image,original,sizeof image);mm_level_draw(image);CHECK(!memcmp(image,original,sizeof image));
        track=0;ui=0;mm_level_draw(image);CHECK(!memcmp(image,original,sizeof image));
    }else return 2;
    CHECK(!persist_calls&&!apply_calls&&!reloads);return 0;
}
