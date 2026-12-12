/* SPDX-License-Identifier: MIT */
#include "dsp56kEmu/dsp.h"
#include "dsp56kEmu/memory.h"
#include "dsp56kEmu/peripherals.h"
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
#include <cmath>
extern "C" {
#include "control.h"
}
using namespace dsp56k;
struct TestMap : IMemoryValidator {
    bool memValidateAccess(EMemArea, TWord, bool) const override { return true; }
};
static void check(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
struct Processor {
    TestMap map;
    Memory mem{map, 0x80000, 0x800000, 0x200000};
    Peripherals56362 px;
    Peripherals56367 py;
    DSP dsp{mem, &px, &py};
    unsigned load(const char *file, unsigned start) {
        std::ifstream in(file, std::ios::binary);
        check(in.good(), "missing assembled kernel");
        unsigned ptr = start;
        unsigned char word[3];
        while (in.read((char *)word, 3))
            mem.set(MemArea_P, ptr++, word[0] | word[1] << 8 | word[2] << 16);
        check(!in.gcount() && ptr > start, "invalid kernel");
        return ptr - start;
    }
    unsigned run(unsigned start) {
        dsp.setPC(0x400);
        dsp.jsr(start);
        auto before = dsp.getInstructionCounter();
        for (int i = 0; i < 1000; i++) {
            if (dsp.getPC().toWord() == 0x400)
                return dsp.getInstructionCounter() - before;
            dsp.execInterpreter();
        }
        throw std::runtime_error("DSP kernel failed to return");
    }
    void put(unsigned addr, int value) { mem.set(MemArea_X, addr, unsigned(value) & 0xffffff); }
    int get(unsigned addr) {
        int v = mem.get(MemArea_X, addr);
        return (v & 0x800000) ? v - 0x1000000 : v;
    }
};
static void gain(Processor &p, const char *path) {
    auto words = p.load(path, 0x100);
    unsigned ins = 0;
    perl_bank bank;
    perl_init(&bank);
    uint32_t random = 1;
    for (unsigned block = 0; block < 8192; block++) {
        if (block == 1)
            perl_command(&bank, 0, -1);
        if (block == 2900)
            perl_command(&bank, 0, 1);
        if (block == 3100)
            perl_command(&bank, 0, -2);
        int expected[32];
        for (unsigned n = 0; n < 16; n++) {
            auto g = perl_tick(&bank.track[0]) >> 1;
            p.put(0x80 + n, -int(g));
            for (unsigned c = 0; c < 2; c++) {
                random = 1664525u * random + 1013904223u;
                int x = block == 0 ? (c ? 8388607 : -8388608) : int(random >> 8) - 8388608;
                p.put(2 * n + c, x);
                expected[2 * n + c] = int((int64_t(x) * g) >> 23);
            }
        }
        p.put(32, 0x123456);
        p.dsp.regs().r[0].var = 0;
        p.dsp.regs().r[1].var = 0x80;
        ins = p.run(0x100);
        for (unsigned n = 0; n < 32; n++)
            check(p.get(n) == expected[n], "gain differs from signed Q23 oracle");
        check(p.get(32) == 0x123456, "PCM overrun");
    }
    std::cout << "PASS_DSP gain: 262144 signed words; " << words << " P words; " << ins
              << " instructions/16 stereo frames\n";
}
static void spectral(Processor &p, const char *filter, const char *mix) {
    unsigned fw = p.load(filter, 0x200), mw = p.load(mix, 0x300);
    unsigned fi = 0, mi = 0;
    for (unsigned mode = LP; mode <= PERL; mode++)
        for (unsigned hp = 0; hp < 2; hp++) {
            perl_bank b;
            perl_init(&b);
            auto &t = b.track[0];
            t.settings.mode = mode;
            t.settings.highpass = hp;
            t.settings.resonance = 3;
            perl_command(&b, 0, -1);
            for (unsigned n = 0; n < 10; n++)
                p.put(0x180 + n, 0);
            int64_t hist[2][5] = {};
            uint32_t noise = 1;
            for (unsigned block = 0; block < 8500; block++) {
                if (block == 3000)
                    perl_command(&b, 0, 1);
                if (block == 3800)
                    perl_command(&b, 0, -1);
                int expected[32], filtered[32];
                int32_t coef[5];
                perl_coefficients(&t.active, t.level, coef);
                for (unsigned j = 0; j < 5; j++)
                    p.put(0x200 + j, coef[j]);
                for (unsigned n = 0; n < 16; n++) {
                    auto fr = perl_weights(t.active.mode, perl_tick(&t));
                    p.put(0x100 + n * 2, fr.dry);
                    p.put(0x101 + n * 2, fr.wet);
                    for (unsigned c = 0; c < 2; c++) {
                        noise = 1664525u * noise + 1013904223u;
                        int x = block < 6000 ? int(noise >> 11) - 1048576 : 0;
                        if (block == 6000 && n == 0)
                            x = 1048576;
                        auto &h = hist[c];
                        int64_t acc = x * int64_t(coef[0]) + h[4];
                        for (int j = 0; j < 4; j++)
                            acc += h[j] * coef[j + 1];
                        int y = int(acc >> 22);
                        check(std::abs(y) < 2097152, "unexpected filter overshoot");
                        h[4] = acc - (int64_t(y) * 4194304);
                        h[1] = h[0];
                        h[0] = x;
                        h[3] = h[2];
                        h[2] = y;
                        int id = int(2 * n + c);
                        p.put(id, x);
                        p.put(0x40 + id, x);
                        filtered[id] = y;
                        expected[id] = int((-int64_t(fr.dry) * x - int64_t(fr.wet) * y) >> 23);
                        if (block > 8400)
                            check(std::abs(y) <= 1, "filter failed to settle");
                    }
                }
                for (unsigned c = 0; c < 2; c++) {
                    auto &r = p.dsp.regs();
                    r.r[0].var = c;
                    r.n[0].var = 2;
                    r.r[2].var = 0x200;
                    r.r[3].var = 0x180 + c * 5;
                    fi = p.run(0x200);
                }
                for (unsigned i = 0; i < 32; i++)
                    if (p.get(i) != filtered[i]) {
                        std::cerr << "filter " << block << "/" << i << " actual " << p.get(i)
                                  << " expected " << filtered[i] << " dry " << p.get(0x40 + i)
                                  << "\n";
                        throw std::runtime_error("DSP biquad differs from oracle");
                    }
                auto &r = p.dsp.regs();
                r.r[0].var = 0;
                r.r[1].var = 0x100;
                r.r[4].var = 0x40;
                mi = p.run(0x300);
                for (unsigned i = 0; i < 32; i++) {
                    if (p.get(i) != expected[i]) {
                        std::cerr << "block " << block << " word " << i << " actual " << p.get(i)
                                  << " expected " << expected[i] << "\n";
                        throw std::runtime_error("DSP filter/mix differs from integer oracle");
                    }
                }
            }
        }
    std::cout << "PASS_DSP spectral: " << fw << "+" << mw << " P words; " << 2 * fi + mi
              << " instructions/16 stereo frames. Six mode/filter combinations, noise, impulse, "
                 "silence and reversals.\n";
}
static void autonomous(Processor &p, const char *path) {
    auto words = p.load(path, 0x500);
    unsigned peak = 0;
    int start = -8388608;
    p.put(0x600, start);
    for (int seconds : {-120, 2, -1, 1}) {
        int goal = seconds > 0 ? -8388608 : 0, length = std::abs(seconds) * 44100;
        const int distance = std::abs(goal - start), sign = goal >= start ? 1 : -1;
        p.put(0x601, sign * (distance / length));
        p.put(0x602, distance % length);
        p.put(0x603, length);
        p.put(0x604, 0);
        p.put(0x605, length);
        p.put(0x606, sign);
        // Reverse the first ramp well past halfway, guaranteeing a nonzero residue.
        int blocks = (seconds == -120 ? 200003 : (length + 15) / 16);
        for (int b = 0; b < blocks; b++) {
            for (unsigned n = 0; n < 16; n++) {
                p.put(n * 2, -8388608);
                p.put(n * 2 + 1, 4194304);
            }
            p.dsp.regs().r[0].var = 0;
            p.dsp.regs().r[3].var = 0x600;
            auto cost = p.run(0x500);
            if (cost > peak)
                peak = cost;
            for (int n = 0; n < 16; n++) {
                int elapsed = std::min(length, 16 * b + n + 1);
                int gain = start + sign * int(int64_t(elapsed) * distance / length);
                check(p.get(n * 2) == gain && p.get(n * 2 + 1) == ((-gain) >> 1),
                      "native ramp error");
            }
        }
        start = p.get(0x600);
        if (seconds != -120)
            check(start == goal && p.get(0x605) == 0, "native endpoint");
    }
    std::cout << "PASS_DSP autonomous VOL LINEAR: " << words << " P + 7 X words/track; peak "
              << peak
              << " instructions/16 stereo frames; 120 s command reversed at frame 3200048.\n";
}
/* PCM16LE is converted outside the DSP, at the harness boundary. */
static void render(Processor &p, char **argv) {
    p.load(argv[1], 0x100);
    p.load(argv[2], 0x200);
    p.load(argv[3], 0x300);
    std::ifstream input(argv[5], std::ios::binary);
    std::ofstream output(argv[6], std::ios::binary);
    check(input.good() && output.good(), "cannot open raw PCM");
    unsigned mode = std::stoul(argv[7]), hp = std::stoul(argv[8]);
    int seconds = std::stoi(argv[9]);
    unsigned reverse = std::stoul(argv[10]);
    perl_bank bank;
    perl_init(&bank);
    auto &track = bank.track[0];
    auto settings = track.settings;
    settings.mode = mode;
    settings.highpass = hp;
    settings.curve = SMOOTH;
    settings.resonance = 2;
    check(perl_configure(&bank, 0, settings) && seconds > 0 && seconds <= 120, "invalid settings");
    perl_command(&bank, 0, -seconds);
    for (unsigned j = 0; j < 10; j++)
        p.put(0x180 + j, 0);
    uint64_t frame = 0;
    for (;;) {
        int16_t pcm[32] = {};
        input.read((char *)pcm, sizeof(pcm));
        const auto bytes = input.gcount();
        if (!bytes)
            break;
        check(bytes % 4 == 0, "incomplete stereo frame");
        int32_t coef[5];
        perl_coefficients(&track.active, track.level, coef);
        for (unsigned j = 0; j < 5; j++)
            p.put(0x200 + j, coef[j]);
        for (unsigned n = 0; n < 16; n++, frame++) {
            if (frame == reverse)
                perl_command(&bank, 0, seconds);
            uint32_t level = perl_tick(&track);
            const auto weight = perl_weights(mode, level);
            p.put(0x80 + n, -int(level >> 1));
            p.put(0x100 + 2 * n, weight.dry);
            p.put(0x101 + 2 * n, weight.wet);
            for (unsigned c = 0; c < 2; c++) {
                int id = 2 * n + c, x = pcm[id] * 256;
                p.put(id, x);
                p.put(0x40 + id, x);
            }
        }
        auto &r = p.dsp.regs();
        if (mode == VOL) {
            r.r[0].var = 0;
            r.r[1].var = 0x80;
            p.run(0x100);
        } else {
            for (unsigned c = 0; c < 2; c++) {
                r.r[0].var = c;
                r.n[0].var = 2;
                r.r[2].var = 0x200;
                r.r[3].var = 0x180 + 5 * c;
                p.run(0x200);
            }
            r.r[0].var = 0;
            r.r[1].var = 0x100;
            r.r[4].var = 0x40;
            p.run(0x300);
        }
        for (unsigned i = 0; i < 32; i++)
            pcm[i] = int16_t(p.get(i) >> 8);
        output.write((const char *)pcm, bytes);
    }
    check(!output.fail(), "PCM write failed");
}
int main(int argc, char **argv) {
    Processor p;
    if (argc == 11 && std::string(argv[4]) == "--render") {
        render(p, argv);
        return 0;
    }
    if (argc != 5)
        return 2;
    gain(p, argv[1]);
    spectral(p, argv[2], argv[3]);
    autonomous(p, argv[4]);
}
