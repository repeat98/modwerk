// Transfer a complete ColdFire record, high half then low half.
// X:$3700..$375f hold four voices in this isolated interpreter.
using namespace dsp56k;
struct Receiver {
    DefaultMemoryValidator validator;
    Memory mem{validator,0x080000,0x800000,0x200000};
    Peripherals56362 px;
    Peripherals56367 py;
    DSP core{mem,&px,&py};
    void set(u32 at,u32 v) {mem.set(MemArea_X,at,v&0xffffff);}
    u32 get(u32 at){return mem.get(MemArea_X,at);}
    // The host port sends 16 bits a word. Bits 16-23 are its stale latch: $03 after stock's boot upload.
    int top=0; // -1: random for every word
    u32 seed=0x2545f491;
    u32 latched(){return (top<0?random32(seed)&255:u32(top))<<16;}
    void pair(u32 at,u32 v){set(at,latched()|v>>16);set(at+1,latched()|(v&65535));}
    explicit Receiver(const char* code) {
        auto bin=readfile(code);
        for(unsigned i=0;i<bin.size();i+=3)core.memWriteP(0x2000+i/3,bin[i]|bin[i+1]<<8|bin[i+2]<<16);
        for(unsigned k=0;k<128;k++)set(0x3780+k,1048576/(16+k));
        for(unsigned k=0;k<13;k++) {
            set(0x3800+k,k==12?65535:(65535<<(12-k))&65535);
            set(0x3810+k,k==12?0:(1<<(11-k))-1);
        }
        for(unsigned k=2;k<=16;k++)set(0x3820+k,8388608/k);
    }
    static constexpr u32 record=0x4000;
    void reset() {
        for(u32 at=0x3700;at<0x3760;at++)set(at,0);
        for(unsigned t=0;t<4;t++)set(0x3700+24*t,65536);
    }
    u32 run(Packet& first, Packet& last, u32 track) {
        const auto& block=last.record;
        set(0x209,record); set(0x418,(track&3)*32);
        set(record-1,0xbadeaf); set(record+168,0xc0ffee);
        for(unsigned i=0;i<block.size();++i) pair(record+i*2,block[i]);
        std::array<u32,96> state;
        for(unsigned i=0;i<state.size();++i) state[i]=get(0x3700+i);
        auto& r=core.regs();
        for(int i=0;i<8;i++){
            r.m[i].var=0xffffff;
            r.r[i].var=0x1234+i;
            r.n[i].var=0x4321+i;
        }
        // The interpreter stores the 56-bit accumulator left-aligned.
        r.a.var=0x00123456abcdef00ULL;
        r.x.var=0x123456765432;
        r.y.var=0x234567654321;
        core.setPC(0x3f000);core.jsr(0x2000);
        auto t=core.getInstructionCounter();
        for(unsigned i=0;core.getPC().toWord()!=0x3f000;i++) {
            check(i<100000,"DSP runaway");
            core.execInterpreter();
        }
        check(r.a.var==0x00123456abcdef00ULL && (r.x.var>>24)==0x123456 && r.y.var==0x234567654321,"source register clobber");
        for(unsigned i=0;i<8;i++){
            check(r.m[i].var==0xffffff && r.n[i].var==0x4321+i,"address mode clobber");
            if(i!=4)check(r.r[i].var==0x1234+i,"address register clobber");
        }
        check(get(record-1)==0xbadeaf && get(record+168)==0xc0ffee,"DSP overran record");
        bool tagged=(block[1]>>24)==0x4d || (block[1]>>24)==0x4e;
        for(unsigned i=0;i<state.size();++i)
            if(!tagged || i/24!=(track&3))check(state[i]==get(0x3700+i),"other voice changed");
        auto word=[&](u32 i){return (get(record+2*i)<<16)|(get(record+2*i+1)&65535);};
        std::array<bool,84> pcm{};
        for(Packet* p:{&first,&last})for(unsigned j=0;j<2*p->count;++j) {
            unsigned i=p->offset+4+j;
            check(i<76,"outside source payload");
            p->audio[j]=word(i);
            pcm[i]=true;
        }
        for(unsigned i=0;i<84;i++) {
            u32 expected=(i==1 && tagged)?block[i]&65535:block[i];
            if(!pcm[i] || !tagged)check(word(i)==expected,"non-audio word changed");
        }
        return core.getInstructionCounter()-t;
    }
    // Equal held samples and equal input: the right channel takes the left one's filter, whatever it held.
    void mono_after_stereo() {
        Packet mono,blank;
        mono.record.fill(0);
        mono.count=8;mono.offset=0;
        mono.record[0]=8;mono.record[1]=0x4d000000;
        for(unsigned i=0;i<16;i++)mono.record[4+i]=(0x1000u*(1+i/2))<<16;
        mono.record[76]=12u<<16|1;
        for(unsigned i=6;i<10;i++)set(0x3700+48+i,latched()|(i%2?0x0055:0x1234));
        set(0x3700+48+10,3000);set(0x3700+48+12,-3000);
        blank.record=mono.record;
        run(mono,blank,2);
        for(unsigned i=0;i<8;i++)check(mono.audio[2*i]==mono.audio[2*i+1],"mono input kept two filters");
    }
    // The payload's 36 stereo frames, all blended, with LED on, at every SRR. hook_engines.py declares 768 a sample.
    void fullest() {
        u32 most=0;
        for(unsigned srr=0;srr<128;srr++) {
            reset();
            for(unsigned b=0;b<4;b++) {
                Packet p,blank;
                p.record.fill(0);p.count=36;
                p.record[0]=36;p.record[1]=0x4d000000;
                for(unsigned i=0;i<72;i++)p.record[4+i]=(0x9000u+97*(i/2))<<16|i/2*31;
                p.record[76]=4u<<16|1;p.record[77]=srr<<16|36;p.record[78]=0x1234;p.record[79]=0x0321;
                blank.record=p.record;
                most=std::max(most,run(p,blank,2));
            }
        }
        fprintf(stderr,"fullest record: %u DSP instructions, %.0f a sample\n",most,std::ceil(most/16.));
        check(most<=768*16,"a full record costs more than the package declares");
    }
    void foreign_records() {
        Packet blank,other;
        for(u32 ring:{0u,0x909u,0x1234u,0x4effu,0x4e01u,0x4d00u}){
            other.record.fill(0x87abf101);
            other.record[1]=(ring<<16)|17;
            if(ring==0x4d00u) {other.record[0]=255;other.record[77]=0;}
            run(blank,other,2);
        }
        // $4e: only packet two is ours. Packet one keeps its PCM even with a valid command behind it.
        other.record.fill(0x07abf101);
        other.record[0]=4;other.record[1]=0x4e000000;
        other.record[76]=4u<<16|1;other.record[77]=5u<<16;
        run(blank,other,2);
    }
};
static std::vector<Packet> simulate(char** args,Case c,int frames) {
    auto cpu=std::make_unique<Cpu>(args,c);
    return cpu->run(frames);
}
int main(int argc,char** argv){
    check(argc==11,"two images with symbols, DSP blob and block count");
    int frames=std::atoi(argv[10]);
    auto dsp=std::make_unique<Receiver>(argv[9]);
    const int tops[]={0,3,0x80,-1};
    for(int top:tops){dsp->top=top;dsp->reset();dsp->foreign_records();dsp->reset();dsp->mono_after_stereo();}
    dsp->fullest();
    std::make_unique<Cpu>(argv+5,Case{"refusal"})->refusals();
    std::vector<Case> tests={
        {"neutral",0,126,64,64,12},{"default"},{"sync",0,115},
        {"octave",12},{"slow",0,126,32},{"srr",0,126,64,64,4,16},
        {"led",0,126,64,64,4,0,1},{"octaveBoth",12,126,64,64,4,16,1},
        {"dense",12,126,32,0,4,6,1},{"reverse",12,115,32,8,7,0,0,3,2,1},
        {"mono",0,115,32,0,3,127,1,2,1},{"full24",0,126,64,64,12,17,0,3,2},
        {"moves16",0,126,64,64,4,0,0,2,2,0,1},{"moves24",0,126,64,64,4,0,0,3,2,0,1},
        {"movesMono",0,126,64,64,4,0,0,3,1,0,1},
        {"drums",0,126,64,64,4,0,0,3,2,0,0,3,1},
        {"stretchBeat",0,126,39,35,4,6,1,3,2,0,0,3,1},
        {"crushBeat",0,126,64,30,7,30,1,3,2,0,0,3,1},
        {"cleanBeat",0,126,64,64,12,16,0,3,2,0,0,3,1},
        {"minSRR",12,126,32,0,4,1,1},
        {"off",0,126,64,64,4,0,0,2,2,0,0,0},
        {"threeSegments",12,126,32,8,7,0,0,2,2,0,0,3,0,8},
        {"twoSegments",0,126,64,64,4,0,0,2,2,0,0,3,0,4,1},
        {"track8",0,126,64,64,4,0,0,2,2,0,0,3,0,0,1},
        {"modeSweep",0,126,64,64,4,0,0,3,2,0,2,3,0,0,1},
        {"monoLed",0,126,64,64,4,0,1,2,1},
        {"pch",7,126,50,12,5,0,1,3,2,0,0,2}};
    puts("[");bool comma=false;
    for(Case c:tests){
        auto old=simulate(argv+1,c,frames);
        auto trial=simulate(argv+5,c,frames);
        for(int top:tops) {
        dsp->top=top;
        dsp->reset();
        unsigned long long dspCost=0;
        u32 peakDsp=0;
        for(unsigned i=0;i<trial.size();i+=2) {
            u32 cost=dsp->run(trial[i],trial[i+1],c.alt?7:0);
            dspCost+=cost; peakDsp=std::max(peakDsp,cost);
        }
        double squared=0,maxerr=0;
        unsigned long long o=0,n=0,lo=0,ln=0;
        u32 peakO=0,peakN=0,mis=0,samples=0;
        for(unsigned i=0;i<old.size();i++) {
            Packet& a=old[i];Packet& b=trial[i];
            check(a.count==b.count && a.reader==b.reader,"reader divergence");
            check(a.first==b.first && a.starts==b.starts,"start divergence");
            samples+=b.count;
            for(u32 k=0;k<2*b.count;k++) {
                double diff=(double(i32(a.audio[k]))-double(i32(b.audio[k])))/2147483648.;
                squared+=diff*diff; maxerr=std::max(maxerr,std::abs(diff));
                mis+=a.audio[k]!=b.audio[k];
            }
            if(i%2){peakO=std::max(peakO,a.cost+old[i-1].cost);peakN=std::max(peakN,b.cost+trial[i-1].cost);}
            o+=a.cost;n+=b.cost;lo+=a.lineCount;ln+=b.lineCount;
        }
        auto mean=[frames](auto v){return (v+frames/2)/frames;};
        printf("%s{\"case\":\"%s\",\"top\":%d,\"current\":%llu,\"candidate\":%llu,\"peak_current\":%u,\"peak_candidate\":%u,\"lines_current\":%llu,\"lines_candidate\":%llu,\"source_frames\":%u,\"mismatch\":%u,\"starts\":%u,\"dsp\":%llu,\"peak_dsp\":%u,\"rms_error\":%.10g,\"peak_error\":%.10g}\n",comma?",":"",c.name,top,mean(o),mean(n),peakO,peakN,mean(lo),mean(ln),samples,mis,old.back().starts,mean(dspCost),peakDsp,std::sqrt(squared/std::max(1u,2*samples)),maxerr);
        fflush(stdout);comma=true;
        }
    }
    puts("]");
}
