/* SPDX-License-Identifier: MIT
 * The stock editor replaces a C string without clearing its previous suffix.
 * Exercise the actual profile writer, clone handoff and strict reader.
 */
#define main original_fixture_main
#include "test_profile.c"
#undef main
#include "profile.c"
#include "bank_load.c"

static void edit_without_clearing(unsigned track,const char *text){
    char *s=mm_profile_edit(track);if(!s)abort();
    memcpy(s,text,strlen(text)+1);mm_profile_name_changed(s);
}
static int reload_clean(unsigned expected_bank,const char *name){
    unsigned before=writes,applied=apply_calls;
    loaded=0;mm_profile_service();
    CHECK(mm_profile_ready()&&writes==before&&apply_calls==applied);
    bank=expected_bank;CHECK(!strcmp(mm_profile_name(0),name));
    char *s=mm_profile_name(0);
    for(unsigned i=(unsigned)strlen(name);i<16;i++)CHECK(!s[i]);
    return 0;
}
int main(int argc,char **argv){
    if(argc!=3)return 2;
    snprintf(root,sizeof root,"%s",argv[1]);native_file(0,1024);
    mm_profile_service();CHECK(mm_profile_ready());
    rename_track("LONGERNAME");mm_profile_service();CHECK(mm_profile_status()==2);
    if(!strcmp(argv[2],"shorten")){
        edit_without_clearing(0,"SHORT");mm_profile_service();
        CHECK(mm_profile_status()==2);CHECK(!reload_clean(0,"SHORT"));
        bank=1;rename_track("LONGERNAME");mm_profile_service();
        edit_without_clearing(0,"NEW");mm_profile_service();
        CHECK(mm_profile_status()==2);CHECK(!reload_clean(1,"NEW"));
        edit_without_clearing(0,"");mm_profile_service();
        CHECK(mm_profile_status()==2);CHECK(!reload_clean(1,""));
    }else if(!strcmp(argv[2],"clone")){
        protected=1;edit_without_clearing(0,"SHORT");
        mt_clone_begin();CHECK(clone_ready);
        strcpy(project,"COPY");protected=0;mt_clone_finish();
        CHECK(mm_profile_status()==2);CHECK(!reload_clean(0,"SHORT"));
        strcpy(project,"A");mm_profile_service();
        CHECK(mm_profile_ready()&&!strcmp(mm_profile_name(0),"LONGERNAME"));
    }else if(!strcmp(argv[2],"invalid")){
        unsigned count=writes,gen=generation;
        char *s=mm_profile_edit(0);s[0]=31;mm_profile_name_changed(s);
        mm_profile_service();CHECK(writes==count&&generation==gen&&mm_profile_status()==3);
        CHECK(!reload_clean(0,"LONGERNAME"));
        count=writes;s=mm_profile_edit(0);memset(s,'X',16);mm_profile_name_changed(s);
        mm_profile_service();CHECK(writes==count&&generation==gen&&mm_profile_status()==3);
        CHECK(!reload_clean(0,"LONGERNAME"));
    }else return 2;
    CHECK(apply_calls==0&&persist_calls==0&&reloads==0);
    return 0;
}
