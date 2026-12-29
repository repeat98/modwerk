// SPDX-License-Identifier: MIT
// Slide and sample fixtures adapted from Sam Banks' octabam e56480b6,
// tools/harness/slide_rest_probe.cpp and tools/verify/verify_sample_advance.py.
// See sdk/machines/octatrack/elekloader/stock-fixes/LICENSE.octabam.
// Run via verify-timing.py. Step the actual linked routines including their detours.
#include "machine.h"
#include "mc68k/Musashi/m68k.h"
#include "mc68k/cpuState.h"
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include <random>
#include <string>
#include <vector>

using Bytes = std::vector<uint8_t>;
using Words = std::vector<uint32_t>;
static constexpr uint32_t stack = 0x47001000, ram = 0x80000000;
static Bytes load(const char* path) {
    std::ifstream file(path, std::ios::binary);
    if (!file) { std::perror(path); std::exit(1); }
    return Bytes(std::istreambuf_iterator<char>(file), {});
}

struct Result {
    unsigned instructions = 0;
    Words state;
};

struct Probe {
    ot::Machine m;
    uint32_t row;
    explicit Probe(char** args) : m(load(args[0])) {
        auto run = load(args[1]);
        auto base = std::strtoul(args[2], nullptr, 16);
        for (size_t i = 0; i < run.size(); ++i) m.write8(base + i, run[i]);
        row = m.read32(std::strtoul(args[3], nullptr, 16));
        if (!row || m.read32(row)) { std::fprintf(stderr, "Expected empty depth row\n"); std::exit(1); }
    }

    void reg(m68k_register_t r, uint32_t value) { m68k_set_reg(m.getCpuState(), r, value); }
    uint32_t get(m68k_register_t r) { return m68k_get_reg(m.getCpuState(), r); }
    void reset(std::mt19937& rng) {
        reg(M68K_REG_SR, 0x2700);
        for (unsigned i = 0; i < 15; ++i) reg(static_cast<m68k_register_t>(M68K_REG_D0 + i), rng());
        reg(M68K_REG_A7, stack);
    }
    // visits: calls of the depth site, and those for track 1's LFO 3
    void run(Result& r, uint32_t start, uint32_t stop, unsigned* visits = nullptr) {
        reg(M68K_REG_PC, start);
        unsigned begin = r.instructions;
        while (m.pc() != stop) {
            if (visits && m.pc() == 0x4000d03e) {
                ++visits[0];
                visits[1] += get(M68K_REG_A4) == ram + 0x4858 && get(M68K_REG_D2) == 2;
            }
            if (++r.instructions - begin > 20000 || !m.step()) {
                std::fprintf(stderr, "%08x stopped at %08x\n", start, m.pc());
                std::exit(1);
            }
        }
    }
    void save(Result& r, uint32_t address, unsigned bytes) {
        for (unsigned i = 0; i < bytes; i += 4) r.state.push_back(m.read32(address + i));
    }
    void registers(Result& r) {
        for (unsigned i = 0; i < 16; ++i) r.state.push_back(get(static_cast<m68k_register_t>(M68K_REG_D0 + i)));
        r.state.push_back(get(M68K_REG_SR));
    }
    Result slide(unsigned test) {
        std::mt19937 rng(test);
        for (unsigned i = 0; i < 0x2000; i += 4) m.write32(ram + i, rng());
        reset(rng);
        m.write32(stack + 140, ((test / 4) & 1) * 384);
        m.write32(stack + 106, ((test / 4) & 1) * 512);
        for (unsigned t = 0; t < 8; ++t) {
            uint32_t record = ram + 0x1658 + t * 32;
            if (test % 4 == 1 || (test % 4 == 2 && t % 2)) continue;
            for (unsigned j = 0; j < 32; j += 4) m.write32(record + j, 0);
            if (test % 4 == 3) m.write8(record + (test / 8 + t) % 32, 0x80);
        }
        Result r;
        run(r, 0x4000cb9a, 0x4000cc62);
        save(r, ram, 0x2000);
        registers(r);
        return r;
    }
    Result sample(bool reverse, uint64_t period, uint64_t step, uint64_t remain, int count) {
        constexpr uint32_t voice = ram + 0x3000;
        std::mt19937 rng(period ^ step ^ remain ^ count);
        reset(rng);
        for (unsigned i = 0; i < 168; i += 4) m.write32(voice + i, rng());
        m.write32(voice + 68, reverse ? 0 : 0xffffffffu);
        unsigned at = voice + 120;
        for (auto v : {remain, step, period}) {
            m.write32(at, v >> 32);
            m.write32(at + 4, v);
            at += 8;
        }
        reg(M68K_REG_A2, voice);
        reg(M68K_REG_A6, stack);
        reg(M68K_REG_D0, remain >> 32);
        reg(M68K_REG_D1, remain);
        reg(M68K_REG_D2, step >> 32);
        reg(M68K_REG_D3, period >> 32);
        m.write32(stack + 20, count);
        Result r;
        run(r, reverse ? 0x40008e60 : 0x4000888a, reverse ? 0x40008e86 : 0x400088b0);
        save(r, voice, 168);
        registers(r);
        return r;
    }
    // A trig's restore and apply. The code after them reads a4 and the stack pointer; the rest may differ.
    Result locks(unsigned track, uint32_t mask, uint32_t locked, unsigned flags) {
        std::mt19937 rng(track ^ mask ^ locked * 3);
        reset(rng);
        for (unsigned i = 0x800; i < 0x1700; i += 4) m.write32(ram + i, rng());
        const uint32_t bank = rng() % 16, part = rng() % 4, source = 0x40170f70 + bank * 635712 + part * 6322;
        for (unsigned i = 0; i < 6322; i += 2) m.write16(source + i, rng());
        for (unsigned t = 0; t < 8; ++t) m.write8(source + 18 + t, rng() % 5);   // the machines
        const uint32_t record = ram + 0x1558 + 32 * track, bits = ram + 0x1538 + 4 * track;
        m.write32(stack + 114, track);
        m.write32(stack + 184, bits);
        m.write32(stack + 208, ram + 0x82f + 72 * track);
        m.write32(bits, mask);
        for (unsigned i = 0; i < 32; ++i) m.write8(record + i, locked >> i & 1 ? rng() % 128 : 0xff);
        reg(M68K_REG_A4, flags);
        reg(M68K_REG_D6, bank);
        reg(M68K_REG_D7, part);
        Result r;
        run(r, 0x4000c42c, 0x4000c614);
        save(r, ram + 0x800, 0xf00);
        r.state.push_back(get(M68K_REG_A4));
        r.state.push_back(get(M68K_REG_A7));
        return r;
    }
    Result scenes(unsigned kind, unsigned seed) {
        enum { none, one, half, sparse, dense, muted_a, muted_b, both };
        std::mt19937 rng(seed * 8 + kind);
        for (unsigned i = 0; i < 0x2000; i += 4) m.write32(ram + i, rng());
        reset(rng);
        const uint32_t ping = seed & 1, page = ram + 0x510 + ping * 384, record = ram + 0x110 + ping * 512;
        m.write32(stack + 60, page);
        m.write32(stack + 136, record);
        // Knob values, any positive word, then any word at all.
        for (unsigned i = 0; i < 896; i += 2)
            m.write16(i < 512 ? record + i : page + i - 512,
                      seed % 3 == 0 ? (rng() % 128) << 8 : seed % 3 == 1 ? rng() & 0x7fff : rng());
        for (unsigned t = 0; t < 8; ++t)
            for (unsigned i = 0; i < 64; ++i) {
                const bool on = kind == one ? t == seed % 8 && i == seed * 7 % 60 : kind == half ? t % 2 && rng() % 6 == 0
                              : kind == dense ? rng() % 4 != 0 : kind != none && rng() % 12 == 0;
                // Stock reads neither of the four bytes after the 30 pairs.
                m.write8(ram + 0xed4 + 64 * t + i, on || i >= 60 ? rng() % 128 : 0xff);
            }
        // The crossfader's two weights per track add up to -1.
        for (unsigned i = 0; i < 20; ++i) {
            const uint16_t x = rng() % 0x8001;
            m.write32(ram + 0x3c60 + 4 * i, uint32_t(uint16_t(-x)) << 16 | uint16_t(x - 0x8000));
        }
        m.write8(ram + 6, kind == muted_a || kind == both);
        m.write8(ram + 7, kind == muted_b || kind == both);
        reg(M68K_REG_A7, stack - 12);
        Result r;
        run(r, 0x4000cc62, 0x4000cf40);
        save(r, ram, 0x2000);
        save(r, stack - 0x40, 0x100);
        return r;
    }
    Result lfo(unsigned mode, unsigned seed) {
        enum { idle, active, half, random, hold, exponential, module, taker, contributed, designer };
        constexpr unsigned rest = 12, frames = 24;
        std::mt19937 rng(seed);
        reset(rng);
        const uint32_t ping = seed & 1, page = ram + 0x510 + ping * 384, record = ram + 0x110 + ping * 512;
        m.write32(stack + 128, ping * 384);
        m.write32(stack + 94, ping * 512);
        for (unsigned i = 0; i < 0x2000; i += 4) m.write32(ram + i, 0);
        m.write32(ram + 0x181c, 2880);
        // The OS image's own TRIG modes (FREE, TRIG, HOLD, ONE, HALF) and their flags.
        for (unsigned i = 0; i < 256; i += 4) m.write32(ram + 0x6184 + i, m.read32(0x400d6310 + i));
        for (unsigned i = 0; i < 32; i += 4) m.write32(ram + 0x6284 + i, m.read32(0x400d6410 + i));
        // A module's wave that counts its own calls: addq.l #8,4(a0), rts.
        m.write32(stack + 0x1000, 0x50a80004);
        m.write16(stack + 0x1004, 0x4e75);
        m.write32(0x400d6210 + 4 * 19, stack + 0x1000);
        // A registered taker with no entry runs stock via the real dispatcher.
        // Count its calls, so the test catches a skipped FM clock at DEP 0.
        m.write32(row, mode == taker ? stack + 400 : 0);
        m.write32(stack + 400, 0);
        m.write32(stack + 404, 0);
        const uint8_t steady[] = {0, 1, 2, 3, 4, 5, 8, 9}, trigs[] = {0, 1, 3, 4};
        uint8_t wave[24], trig[24];
        uint16_t speed[24], values[8][30];
        for (auto& track : values)
            for (auto& value : track) value = (rng() % 128) << 8;
        for (unsigned i = 0; i < 24; ++i) {
            const uint32_t state = ram + 0x10e8 + 28 * i;
            wave[i] = mode == random ? 10 : mode == exponential ? 6 + i % 2 : mode == module ? 19
                    : mode == designer ? 11 + i % 8 : mode == active || mode == half ? (seed + i) % 10 : steady[(seed + i) % 8];
            trig[i] = mode == hold ? 2 : trigs[(seed + i / 2) % 4];
            speed[i] = rng() & 0x7fff;
            m.write32(state, rng() & 0x7fffff);
            m.write32(state + 4, rng() & 0x7fffff);      // the last output, which EXP and iEXP decay
            m.write32(state + 8, rng() & 0x7fffff);
            m.write32(state + 24, rng() % 496125);
        }
        Result r, later;
        for (unsigned f = 0; f < frames; ++f) {
            // Each frame starts from the Part's values, as the frame builder copies them.
            for (unsigned t = 0; t < 8; ++t) {
                for (unsigned i = 0; i < 12; ++i) m.write16(page + 48 * t + 2 * i, values[t][i]);
                for (unsigned i = 0; i < 18; ++i) m.write16(record + 64 * t + 2 * i, values[t][12 + i]);
                m.write8(ram + 0x4858 + 8 * t, (f == 3 || f == frames - 3) && (t + seed) % 2 ? 8 : 0);
            }
            for (unsigned i = 0; i < 24; ++i) {
                const unsigned l = i % 3, t = i / 3;
                const uint32_t at = page + 48 * t;
                const bool on = f >= rest || mode == active || (mode == half && i % 2);
                m.write16(at + 12 + 2 * l, speed[i]);
                m.write16(at + 18 + 2 * l, on ? 0x3000 : 0);
                m.write8(at + 30 + l, mode == contributed ? 30 : (t % 2 ? 12 : 0) + l);
                m.write8(at + 33 + l, wave[i]);
                m.write8(at + 36 + l, 2);
                m.write8(at + 39 + l, trig[i]);
            }
            reg(M68K_REG_A7, stack);
            unsigned visits[2] = {0, 0};
            run(f ? later : r, 0x4000cf40, 0x4000d09a, visits);
            const bool all = f >= rest || (mode >= random && mode <= module) || mode == contributed;
            if ((all && visits[0] != 24) || (mode == taker && visits[1] != 1)) {
                std::fprintf(stderr, "mode %u frame %u: %u depth calls, %u for track 1's LFO 3\n", mode, f, visits[0], visits[1]);
                std::exit(1);
            }
            // Destinations, phases and fractions in every frame. A resting LFO's output scratch
            // may be old until it runs again, so compare that once the depth is up.
            save(r, page, 384);
            save(r, record, 512);
            for (unsigned i = 0; i < 24; ++i) {
                const uint32_t state = ram + 0x10e8 + i * 28;
                save(r, state, f < rest ? 4 : 28);
                save(r, state + 12, 16);
            }
        }
        save(r, ram, 0x2000);
        m.write32(row, 0);
        return r;
    }
};

int main(int argc, char** argv) {
    if (argc != 7) return 2;
    const bool compare = std::string(argv[1]) == "compare";
    std::fstream ref(argv[2], std::ios::binary | (compare ? std::ios::in : std::ios::out));
    ref.exceptions(std::ios::badbit | std::ios::failbit);
    Probe p(argv + 3);
    unsigned n = 0;
    auto check = [&](Result r, const char* label, bool report, bool faster = false) {
        const auto size = r.state.size() * sizeof(uint32_t);
        if (!compare) {
            ref.write(reinterpret_cast<const char*>(&r.instructions), sizeof(r.instructions));
            ref.write(reinterpret_cast<const char*>(r.state.data()), size);
        } else {
            Result base;
            base.state.resize(r.state.size());
            ref.read(reinterpret_cast<char*>(&base.instructions), sizeof(base.instructions));
            ref.read(reinterpret_cast<char*>(base.state.data()), size);
            if (base.state != r.state) {
                size_t i = 0;
                while (i < r.state.size() && base.state[i] == r.state[i]) ++i;
                std::fprintf(stderr, "case %u %s word %zu differs: %08x vs %08x\n",
                             n, label, i, base.state.at(i), r.state.at(i));
                std::exit(1);
            }
            if (faster && r.instructions >= base.instructions) {
                std::fprintf(stderr, "case %u %s did not save instructions\n", n, label);
                std::exit(1);
            }
            if (report) std::printf("%-26s %5u -> %5u\n", label, base.instructions, r.instructions);
        }
        ++n;
    };
    for (bool rev : {false, true})
        for (uint64_t period : {1ull, 127ull, 0x80000000ull, 0xffffffffull, 1ull << 32, 1ull << 40})
            for (auto step : {period, period - 1, period + 1})
                for (auto rem : {uint64_t(0), period - 1, period, uint64_t(-1)})
                    for (int count : {-1, 0, 1, 7, 16, 32, 64})
                        check(p.sample(rev, period, step, rem, count), rev ? "sample reverse" : "sample forward",
                              count == 16 && !rem && period == 127 && step == period,
                              count >= 7 && rem < period && period < (1ull << 32) && step == period);
    const char* slides[] = {"slides empty", "slides active", "slides half", "slides single byte"};
    for (unsigned i = 0; i < 512; ++i) check(p.slide(i), slides[i % 4], i < 4, i % 2 == 0);
    // Flags: 4 keeps the record, 8 applies nothing, 64 restores nothing.
    for (unsigned t = 0; t < 8; ++t)
        for (unsigned flags : {0u, 4u, 8u, 64u}) {
            check(p.locks(t, 0, 0, flags), "locks none", !t && !flags, !flags);
            check(p.locks(t, 1u << 6 | 1u << 17 | 1u << 25, 1u << 6 | 1u << 17 | 1u << 25, flags), "locks three", !t && !flags, !flags);
            check(p.locks(t, 0xffffffffu, 0xffffffffu, flags), "locks all 32", !t && !flags);
            for (int i = 0; i < 32; ++i) {
                check(p.locks(t, 1u << i, 0, flags), "lock restore", false);
                check(p.locks(t, 0, 1u << i, flags), "lock apply", false);
            }
        }
    const char* locked[] = {"scenes no lock", "scenes one lock", "scenes four tracks", "scenes all tracks",
                            "scenes all dense", "scenes A muted", "scenes B muted", "scenes both muted"};
    for (unsigned seed = 0; seed < 64; ++seed)
        for (unsigned kind = 0; kind < 8; ++kind) check(p.scenes(kind, seed), locked[kind], !seed, kind < 3);
    const char* modes[] = {"LFO idle", "LFO active", "LFO half", "LFO random", "LFO hold",
                           "LFO EXP and iEXP", "LFO module wave", "LFO depth subscriber",
                           "LFO contributed PMTR", "LFO designer"};
    for (unsigned mode = 0; mode < 10; ++mode)
        for (unsigned seed = 0; seed < 16; ++seed) check(p.lfo(mode, seed), modes[mode], !seed,
                                                       mode == 0 || mode == 2 || mode == 7 || mode == 9);
    if (compare) std::printf("PASS %u linked comparisons\n", n);
}
