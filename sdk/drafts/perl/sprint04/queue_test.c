/* Private host fixture for the two-record native VOL producer and transport. */
#include <assert.h>
#include <string.h>
#define PERL_FIXED_BINDING
#include "command_transport.c"

volatile struct perl_release_mailbox perl_releases[8];
volatile uint32_t dl_pool_words[2]={1024,1024},dl_pool_base[2]={0x400,0x500};
static int status[2]={-2,-2};
static unsigned count[2],history[2][8];
uint32_t modwerk_machine_lock(void) { return 0; }
void modwerk_machine_unlock(uint32_t s) { (void)s; }
int perl_fixed_area(unsigned c,unsigned words,unsigned *at) {
    assert(c<2 && words==WORDS);
    *at=1024-DL_CODE_START-WORDS;
    return 1;
}
int dl_publication_idle(void) { return 1; }
int dl_job_status(unsigned c) { return status[c]; }
void dl_job_release(unsigned c) { assert(status[c]==1); status[c]=-2; }
int dl_upload_start(unsigned c,const struct dl_upload *u) {
    if(status[c]!=-2) return 0;
    assert(u->count==RECORD && u->offset==1024-WORDS+RECORD*(u->words[0]%4));
    assert(c==(u->words[0]<4));
    for (unsigned k=0;k<u->count;k++) assert(u->words[k]<=0xffffffu);
    history[c][count[c]++]=u->words[RECORD-1];status[c]=0;return 1;
}
static int publish(unsigned t) {
    if(!perl_release_space(t)) return 0;
    volatile struct perl_release_mailbox *b=&perl_releases[t];
    unsigned s=perl_next_sequence(b->sequence);
    b->payload[s&1]=(struct perl_release_record){.sample=1234,.frames=44100,.track=t,.mode=1,.resonance=2};
    b->sequence=s;
    perl_transfer_tick();
    return 1;
}
int main(void) {
    assert(publish(2) && publish(2) && !publish(2));
    assert(publish(4) && publish(4) && !publish(4));
    for(unsigned c=0;c<2;++c) assert(count[c]==1 && history[c][0]==1);
    status[0]=status[1]=1;perl_transfer_tick();
    for(unsigned c=0;c<2;++c) assert(count[c]==2 && history[c][1]==2);
    status[0]=status[1]=1;perl_transfer_tick();perl_transfer_tick();
    assert(count[0]==2 && count[1]==2);
    lanes[1].ack[2]=perl_releases[2].sequence=0xfffffe;
    assert(publish(2) && publish(2) && !publish(2));
    assert(history[1][2]==0xffffff);
    status[1]=1;perl_transfer_tick();assert(history[1][3]==2);
    return 0;
}
