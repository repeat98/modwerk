// Run the linked hooks in ot_emu with synthetic sequencer records, no OS.
// Arguments: binary, frame hook, PLAY, resume, clock, states, slots, mode.
// Mode 4 is the moving-control test. The first column is the cost of the
// complete frame hook, including its adapter. Remaining columns are compared.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include <vector>
#include "machine.h"
#include "mc68k/Musashi/m68k.h"
#include "mc68k/cpuState.h"

int main(int argc, char **argv) {
    if (argc != 9) return 2;
    std::ifstream input(argv[1], std::ios::binary);
    std::vector<uint8_t> code{std::istreambuf_iterator<char>(input), {}};
    if (code.empty()) return 2;
    auto arg = [&](int i) { return uint32_t(std::strtoul(argv[i], nullptr, 0)); };
    unsigned slots = arg(7), mode = arg(8);
    bool edits = mode == 4;
    ot::Machine m(std::vector<uint8_t>{});
    auto *cpu = m.getCpuState();
    for (unsigned i = 0; i < code.size(); ++i) m.write8(0x47000000 + i, code[i]);
    auto run = [&](uint32_t entry, uint32_t end) {
        m68k_set_reg(cpu, M68K_REG_PC, entry);
        m68k_set_reg(cpu, M68K_REG_SR, 0x271f);
        m68k_set_reg(cpu, M68K_REG_SP, 0x47100000);
        for (int i = 0; i < 15; ++i)
            m68k_set_reg(cpu, m68k_register_t(M68K_REG_D0+i), i ? 0x12340000+i : 1);
        unsigned count = 0;
        while (m.pc() != end) {
            if (++count > 100000 || !m.step()) {
                std::fprintf(stderr, "Stopped at %08x after %u instructions\n", m.pc(), count);
                std::exit(1);
            }
        }
        if (m68k_get_reg(cpu, M68K_REG_SP) != 0x47100000) std::exit(3);
        for (int i = 0; i < 15; ++i) {
            uint32_t want = i ? 0x12340000+i : 1;
            if (i == 9 && entry == arg(2)) want = 0x800000f0; // displaced LEA
            if (m68k_get_reg(cpu, m68k_register_t(M68K_REG_D0+i)) != want) std::exit(4);
        }
        if (entry != arg(2) && m68k_get_reg(cpu, M68K_REG_SR) != 0x2710) std::exit(5);
        return count;
    };
    uint32_t now = 0xffff0000;
    m.write8(0x800065bd, 0);
    for (unsigned f = 0; f < 11025; ++f) {
        if (!f || (edits && f == 6000)) {
            m.write32(0x4610757c, now);
            if (!f) run(arg(3), 0x4009c3da);
            else run(arg(4), 0x4009c4da);
        }
        if (edits && f == 5580) m.write32(0x800065b8, 0);
        unsigned tempo = edits && f > 3600 ? 2160 : 2880;
        unsigned pattern = edits && f >= 2200;
        uint32_t pat = 0x400e21e0 + pattern * 36568;
        m.write8(0x800065be, pattern);
        m.write8(pat+0x8e55, !pattern || f > 4200);
        m.write8(pat+0x8e53, 47);
        m.write8(pat+0x8e54, 3);
        m.write32(0x8000181c, tempo);
        m.write32(0x46104cf0, now);
        m.write32(0x800000e0, f & 1);
        uint32_t rec = 0x80000110 + (f & 1)*512;
        for (unsigned t = 0; t < 8; ++t) {
            uint32_t tr = pat + t*2330;
            m.write8(tr+0x50, edits ? 1 + (t*9 + f/151)%64 : 16);
            m.write8(tr+0x51, edits ? (t + f/511)%7 : 2);
            m.write8(tr+0x52, edits ? (f/7 + t)%31 : 16);
            m.write32(tr+0x40, 0x9555aa55);
            m.write32(tr+0x44, edits ? 0xaaaaaaaa ^ (f/29) : 0xaaaaaaaa);
            for (unsigned fx = 0; fx < 2; ++fx) {
                unsigned i = 2*t+fx, k = f+17*i;
                uint32_t r = rec+64*t, a = r+12+fx*12;
                bool selected = i < slots && !(edits && (k/337)%11 == 3);
                m.write16(r+54+2*fx, selected ? 29 : 4);
                m.write16(a, edits ? (k*137)%32513 : 20*256);
                m.write16(a+4, edits ? (k*37)%32513 : 117*256);
                m.write16(a+6, (edits ? (k*31)%128 : 72) << 8);
                m.write16(a+8, (edits ? (k*7)%64 : 12) << 8);
                m.write16(a+10, (edits ? (k*11)%65 : 5) << 8);
                m.write8(a+24, edits ? (k*13)%64 : 0);
                m.write8(a+25, edits ? (k/77)%5 : 1);
                m.write8(a+27, edits ? (k*19)%128 : 17);
                m.write8(a+28, edits ? (k/137)%4 : mode);
            }
        }
        unsigned n = run(arg(2), 0x4000d568);
        std::printf("%u", n);
        for (unsigned i = 0; i < 16; ++i)
            std::printf(" %u", m.read16(rec+64*(i/2)+12+12*(i%2)));
        // Sample all internal state, including the 64 captured random values,
        // at intervals and on the last block. Never include these reads in n.
        if (f % 127 == 0 || f == 11024) {
            for (unsigned j = 0; j < 20; j += 4) std::printf(" %u", m.read32(arg(5)+j));
            for (unsigned i = 0; i < slots; ++i) {
                uint32_t s = arg(6) + 164*i;
                for (unsigned j = 0; j < 160; j += 4) std::printf(" %u", m.read32(s+j));
                std::printf(" %u", m.read8(s+160)); // active, excluding padding and seed flag
            }
        }
        std::puts("");
        if (!edits || f < 5580 || f >= 6000) now += tempo*16;
        if (edits && f == 9300) now -= tempo*20;
    }
}
