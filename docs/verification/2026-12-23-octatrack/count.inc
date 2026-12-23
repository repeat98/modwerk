#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <map>
struct IRQCost {
    std::map<unsigned,unsigned long long> hist;
    ~IRQCost(){
        if(const char *p=std::getenv("HIST_OUT")){
            FILE *f=std::fopen(p,"w");
            if(f){
                for(auto const& r:hist)std::fprintf(f,"%u,%llu\n",r.first,r.second);
                std::fclose(f);
            }
        }
    }
};
static IRQCost irqCost;
#include "rtos.h"
static inline void bench_pc(ot::Machine& m, uint32_t pc){
    static bool leaving=false;
    static unsigned n, extra, flex, src, pass, seq;
    static const char *path = std::getenv("FRAME_OUT");
    static FILE *out = path ? std::fopen(path,"w") : nullptr;
    if(!out) return;
    if(pc==0x4000aad0){
        if(n)std::fprintf(stderr,"Double entry %u\n",n);
        ++irqCost.hist[pc]; n=1;extra=flex=src=pass=0;
        return;
    }
    if(!n)return;
    ++irqCost.hist[pc]; n++;
    extra+=pc>=0x40a00000 && pc<0x42000000;
    flex+=pc==0x40004008;
    src+=pc==0x4000d514;
    pass+=pc==0x4000d440;
    if(pc==0x4000d9a6) leaving=true;
    if(leaving && m.read16(pc)==0x4e73){
        leaving=false;
        if(!seq)std::fprintf(stderr,"Frame return at %x\n",pc);
        std::fprintf(out,"%u,%u,%u,%u,%u,%u\n",++seq,n,extra,flex,src,pass);
        n=0;
    }
}
#include "idle-range.h"
