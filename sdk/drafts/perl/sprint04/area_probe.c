/* Private emulator fixture. Only touches claims it acquired under the base lock. */
#include <stdint.h>
extern uint32_t modwerk_machine_lock(void);
extern void modwerk_machine_unlock(uint32_t);
extern int mw_engines_area_claim(unsigned, unsigned, unsigned *);
extern void mw_engines_area_free(unsigned, unsigned);
extern volatile uint32_t dl_pool_words[2];
extern unsigned dl_engine_reserved(unsigned);
enum { WORDS = 113, EMPTY, HELD, RELEASED, REFUSED };
struct area_result {
    uint32_t calls, phase, pool[2], offset[2], before[2], during[2], after[2];
    int32_t result[2];
};
static volatile struct area_result receipt;
int perl_area_probe(void) {
    if (receipt.phase == RELEASED || receipt.phase == REFUSED) return 0;
    uint32_t lock = modwerk_machine_lock();
    ++receipt.calls;
    for (unsigned c=0; c<2; ++c) receipt.pool[c]=dl_pool_words[c];
    if (receipt.phase == HELD) {
        for (unsigned c=0; c<2; ++c) {
            mw_engines_area_free(c,receipt.offset[c]);
            receipt.after[c]=dl_engine_reserved(c);
        }
        receipt.phase=RELEASED;
    } else if (receipt.pool[0] && receipt.pool[1]) {
        unsigned offset[2]={0};
        unsigned count=0;
        for (; count<2; ++count) {
            receipt.before[count]=dl_engine_reserved(count);
            int r=mw_engines_area_claim(count,WORDS,&offset[count]);
            receipt.result[count]=r;
            if (r!=1) break;
            receipt.offset[count]=offset[count];
            receipt.during[count]=dl_engine_reserved(count);
        }
        if (count==2) receipt.phase=HELD;
        else {
            if (receipt.result[count]<0) receipt.phase=REFUSED;
            while (count) { --count; mw_engines_area_free(count,offset[count]); }
        }
    }
    modwerk_machine_unlock(lock);
    return 0;
}
