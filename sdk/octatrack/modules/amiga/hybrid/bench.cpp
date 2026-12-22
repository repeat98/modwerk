// Bench only. No OS image, hardware access, or stock machine code.
// Calls actual target binaries. Only the two FLEX call sites are modeled.
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <memory>
#include <vector>
#include <stdexcept>
#include <string>
#include <cmath>
#include "machine.h"
#include "mc68k/Musashi/m68k.h"
#include "mc68k/cpuState.h"
#include "dsp56kEmu/dsp.h"
#include "dsp56kEmu/memory.h"
#include "dsp56kEmu/peripherals.h"

using u32=uint32_t;
using i32=int32_t;
static void check(bool ok, const char* msg) { if (!ok) throw std::runtime_error(msg); }
static std::vector<uint8_t> readfile(const char* p) {
    std::ifstream f(p,std::ios::binary);
    check(f.good(),"missing binary");
    return {std::istreambuf_iterator<char>(f),{}};
}
static u32 random32(u32& x) { x^=x<<13; x^=x>>17; x^=x<<5; return x; }
struct Case {
    const char* name;
    int pitch=0, bpm=126, spd=64, grn=64, bits=4, srr=0, led=0;
    int bytes=2, channels=2, back=0, sweep=0, mode=3, music=0, extra=0, alt=0;
};

// Original one-second closed loop. A pitched kick, offbeat noise bursts
// and a decaying chord. Keep rendering and scoring in source time.
static u32 drum(u32 i,int k,u32 noise) {
    constexpr double tau=6.283185307179586;
    double t=i/44100., beat=std::fmod(t,.5), hat=std::fmod(t,.125);
    double white=i32(noise)/2147483648.;
    double kick=.64*exp(-beat*13)*sin(tau*(52*beat+2.25*(1-exp(-beat*56))));
    double snap=beat<.25?0:(.26*white+.15*sin(tau*173*beat))*exp(-24*(beat-.25));
    double cym=.14*white*exp(-90*hat);
    double tone=.12*(sin(tau*110*t)+.64*sin(tau*(165+k)*t)+.38*sin(tau*262*t))
                 *exp(-5*beat)*(1-exp(-300*beat));
    return u32(i32(std::clamp(kick+snap+cym+tone,-.99,.99)*2147483647.));
}
constexpr u32 cur=0x80001c80;
constexpr u32 rec=0x100bf000, slot=0x46c922c4+44, slotid=0x46c920a8, data=0x40a955e0;
constexpr u32 len=44100, stk=0x47100000, ret=0x47200000, load=0x47031000;
struct Packet {
    std::array<u32,72> audio{};
    std::array<u32,84> record{};
    u32 offset=0;
    u32 count=0, reader=0, first=0, starts=0, cost=0, lineCount=0;
};
struct Cpu {
    ot::Machine m{std::vector<uint8_t>(4)};
    u32 start,render,rejected,seed=1,frac=0,starts=0;
    Case c;
    u32 stride,track,lane,voice,pack;
    explicit Cpu(char** argv,Case config):c(config) {
        auto image=readfile(argv[0]);
        for(unsigned i=0;i<image.size();++i)m.write8(load+i,image[i]);
        start=strtoul(argv[1],nullptr,16);render=strtoul(argv[2],nullptr,16);
        rejected=strtoul(argv[3],nullptr,16);
        m68k_set_reg(m.getCpuState(),M68K_REG_SR,0x2700);
        track=c.alt?7:0;
        lane=0x80000510+48*track+(c.alt?384:0);
        pack=0x80001c90+336*track+(c.alt?0xa80:0);
        voice=0x800049d8+168*track;
        stride=c.bytes*c.channels;
        m.write32(0x4000045e,data);
        m.write32(0x40096f82,14000);
        m.write32(0x80006918,0x47070000);m.write32(0x80006914,0x47071000);
        m.write32(0x47070004,0);
        for(u32 i=0;i<60;i++)m.write16(0x47071000+2*i,1+i);
        m.write32(slot,(c.bytes==2?2:0)+c.channels-1);m.write32(slot+16,len);
        m.write32(slot+20,0x1234);m.write32(slotid,0x1234);
        m.write32(voice+4,slot);m.write32(voice+8,rec);
        m.write32(rec+300,0);m.write32(rec+304,len);
        m.write32(0x800062a8,lane);m.write32(0x8000181c,126*24);
        u32 rnd=342;
        for(u32 i=0;i<len;i++)for(int k=0;k<c.channels;k++) {
            u32 v=random32(rnd);
            if(i%257<3)v=(i&1)?0x80000000:0x7fffffff;
            if(i%2048>=1990)v=0;
            if(c.music)v=drum(i,k,v);
            for(int j=0;j<c.bytes;j++)m.write8(data+6144+stride*i+c.bytes*k+j,v>>(24-8*j));
        }
    }
    void controls() {
        m.write16(lane,0x4000+c.pitch*1280);
        m.write16(lane+2,0);
        m.write16(lane+6,c.back?0:0x7f00);
        m.write32(lane+8,(c.spd<<24)|(c.grn<<8));
        m.write8(lane+26,c.led); m.write8(lane+27,c.srr);
        m.write8(lane+28,c.mode); m.write8(lane+29,c.bits);
        m.write32(rec+0x114,c.bpm*24);
    }
    void model(u32 pc) {
        auto cpu=m.getCpuState();
        u32 sp=m68k_get_reg(cpu,M68K_REG_SP);
        if (pc==0x4000f450) {
            starts++;
            u32 s=m.read16(lane+2);
            u32 at=c.back?m.read32(rec+304)-1:(len*s)>>15;
            m.write8(voice,1);m.write8(voice+23,1);
            m.write32(voice+40,c.back?0:at);m.write32(voice+44,len);
            m.write32(voice+48,c.back?0:at);m.write32(voice+68,at);
        } else {
            u32 nout=m.read32(sp+16)-m.read32(sp+12);
            u32 total=frac+nout*u32(std::round(65536.*std::exp2(c.pitch/12.)));
            u32 n=total>>16;frac=total&65535;
            u32 a=m.read32(cur),pos=m.read32(voice+68);
            m.write32(a,n|((nout-c.extra/4)<<8)|(c.extra==8?0x01010000:c.extra?0x00010000:0));m.write32(a+4,pos&63);m.write32(a+8,0x4000000);m.write32(a+12,0);
            for (u32 j=0;j<n;j++) {
                for(u32 k=0;k<2;k++) {
                    u32 src=data+6144+stride*pos+(k%c.channels)*c.bytes;
                    u32 v=u32(m.read16(src))<<16;
                    if(c.bytes==3)v|=m.read8(src+2)<<8;
                    m.write32(a+16+8*j+4*k,v);
                }
                pos=c.back?(pos?pos-1:len-1):(pos+1)%len;
            }
            m.write32(voice+68,pos);m.write32(cur,a+16+n*8+c.extra);
            if(occupied)m.write16(pack+4,0x3311);
            if(oversized && m.read32(sp+16)==16)m.write32(cur,pack+308);
            if(deny || occupied || oversized)for(u32 k=0;k<84;k++)raw[k]=m.read32(pack+4*k);
        }
        m68k_set_reg(cpu,M68K_REG_D0,1);
        m68k_set_reg(cpu,M68K_REG_PC,m.read32(sp));m68k_set_reg(cpu,M68K_REG_SP,sp+4);
    }
    u32 ticket=0, grants=0, releases=0;
    bool deny=false, oversized=false, occupied=false, badEnd=false;
    u32 attempts=0;
    std::array<u32,84> raw{};
    void call(u32 pc, u32 b, u32 d, u32 e,Packet& p) {
        auto cpu=m.getCpuState();
        m68k_set_reg(cpu,M68K_REG_SP,stk);m.write32(stk,ret);
        m.write32(stk+4,track);m.write32(stk+8,b);m.write32(stk+12,d);m.write32(stk+16,e);
        m68k_set_reg(cpu,M68K_REG_PC,pc);
        bool seen[2048]{};
        while(m.pc()!=ret) {
            if(m.pc()==0x4702f000 || m.pc()==0x4702f100) {
                u32 sp=m68k_get_reg(cpu,M68K_REG_SP);
                if (m.pc()==0x4702f000) {
                    ++attempts;
                    check(!ticket && m.read32(sp+4)==render && m.read32(sp+8)==16,"wrong lease");
                    if(!deny){ticket=m.read32(sp+12);++grants;}
                } else {
                    check(ticket && m.read32(sp+4)==ticket,"unmatched release");
                    ++releases;ticket=0;
                }
                m68k_set_reg(cpu,M68K_REG_D0,!deny && !(badEnd && m.pc()==0x4702f100));
                m68k_set_reg(cpu,M68K_REG_PC,m.read32(sp));m68k_set_reg(cpu,M68K_REG_SP,sp+4);
                continue;
            }
            if(m.pc()==0x40004008 || m.pc()==0x4000f450){model(m.pc());continue;}
            if(m.pc()<load || m.pc()>=load+sizeof(seen)*16 || ++p.cost>50000) {
                fprintf(stderr,"unexpected PC %08x at %u\n",m.pc(),p.cost);
                throw std::runtime_error("ColdFire runaway");
            }
            auto ix=(m.pc()-load)/16;
            if(!seen[ix]) {++p.lineCount;seen[ix]=true;}
            check(m.step(),"ColdFire instruction failed");
        }
    }
    void refusals() {
        check(rejected!=0,"candidate missing refusal counter");
        controls();
        Packet p;
        call(start,1,0,0,p);
        for(unsigned mode=0;mode<5;mode++) {
            attempts=grants=releases=0;
            deny=mode==0; oversized=mode==1; occupied=mode==2; badEnd=mode==4;
            m.write32(cur,pack);
            for(unsigned k=0;k<84;k++)m.write32(pack+4*k,0xc0ffee);
            call(render,c.alt,0,9,p);
            check(!attempts,"early lease");
            call(render,c.alt,9,16,p);
            check(!ticket && grants==releases,"unbalanced refusal");
            if(mode<3){
                check(!grants && attempts==unsigned(deny),"unexpected lease");
                check(m.read32(rejected)==mode+1,"missing refusal");
                for(unsigned k=0;k<84;k++)check(raw[k]==m.read32(pack+4*k),"partial publication");
            } else {
                check(attempts==1 && releases==1 && (m.read16(pack+4)>>8)==0x4d,"retry failed");
                if(!badEnd)check(m.read32(pack+308)>>24,"stale DSP state after refusal");
                else check(m68k_get_reg(m.getCpuState(),M68K_REG_D0)==0xffffffff,"failed End not returned");
            }
        }
    }
    std::vector<Packet> run(int frames) {
        std::vector<Packet> result;
        for(int frame=0;frame<frames;++frame) {
            if(c.sweep && frame%17==0) {
                c.pitch=static_cast<int>(random32(seed)%25)-12;
                c.spd=random32(seed)%128; c.grn=random32(seed)%128;
                c.srr=(frame%3)?random32(seed)%128:0;
                c.led=random32(seed)%2; c.bits=random32(seed)%13;
                if(c.sweep==2)c.mode=random32(seed)%4;
                c.bpm=80+random32(seed)%80; c.back=random32(seed)%2;
                m.write32(slotid,(frame%5==1)?0x9876:0x1234);
            }
            controls();
            if(frame==0 || (c.sweep && frame%83==0)) {
                Packet s;frac=0;call(start,1,0,0,s);
            }
            grants=releases=0;
            m.write32(cur,pack);
            for(u32 z=0;z<336;z+=4)m.write32(pack+z,0xabababab);
            u32 split=c.sweep?random32(seed)%17:9;
            for(u32 h=0;h<2;h++) {
                Packet p;
                u32 before=m.read32(cur);
                call(render,c.alt,h?split:0,h?16:split,p);
                p.count=m.read32(before)&255;
                check(p.count<=32 && m.read32(cur)==before+16+p.count*8+c.extra && m.read32(cur)<=pack+304,"packet shape");
                for(u32 j=0;j<2*p.count;j++)p.audio[j]=m.read32(before+16+4*j);
                check(!rejected || !m.read32(rejected),"controller rejected a record");
                p.offset=(before-pack)/4;
                if(h)check(!ticket && grants==releases && grants<=1,"unbalanced frame");
                if(h)for(u32 k=0;k<84;k++)p.record[k]=m.read32(pack+4*k);
                for(u32 z=m.read32(cur)-c.extra;z<pack+304;z+=4)check(m.read32(z)==0xabababab,"write past PCM");
                check(m.read16(lane)==0x4000+c.pitch*1280 && !m.read16(lane+2),"pitch or start changed");
                p.reader=m.read32(voice+68);p.first=m.read32(voice+40);p.starts=starts;
                check(m.read32(lane+8)==u32((c.spd<<24)|(c.grn<<8)) && m.read8(lane+26)==c.led
                    && m.read8(lane+27)==c.srr && m.read8(lane+28)==c.mode && m.read8(lane+29)==c.bits,"controls");
                result.push_back(p);
            }
        }
        return result;
    }
};
#include "observer.h"
