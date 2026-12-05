// MIT, Endrew. Emulator-side measurement only. Included in the interpreter loop.
{
    const unsigned site = i ? 0x29e : 0x4a9;
    const unsigned firstCall = i ? 0x2b3 : 0x4be;
    const unsigned secondCall = i ? 0x2cc : 0x4d7;
    const unsigned afterFx = i ? 0x2cd : 0x4d8;
    if (pc == site || pc == firstCall || pc == secondCall || pc == afterFx) {
        struct Trace {
            struct Row { unsigned serial, core, track, stage, offset, frames, fx, source; int pcm[32]; };
            static constexpr unsigned capacity() { return 65536; }
            Row rows[65536]{};
            unsigned serial = 0;
            unsigned mask = std::getenv("PERL_HALF_MASK") ? std::strtoul(std::getenv("PERL_HALF_MASK"), nullptr, 0) : 0;
            ~Trace() {
                const char *path = std::getenv("PERL_TRACE");
                if (auto *file = path ? std::fopen(path, "wb") : nullptr) {
                    for (unsigned j = serial > capacity() ? serial-capacity() : 0; j < serial; ++j)
                        std::fwrite(&rows[j % capacity()], sizeof(Row), 1, file);
                    std::fclose(file);
                }
            }
        };
        static Trace t;
        // The simulator loads the private diagnostic into P only. Its branch,
        // arithmetic and continuation subsequently run on the emulated DSP.
        static const char *native = std::getenv("PERL_NATIVE");
        if (native && pc == site) {
            const auto body = 0x10000u;
            const auto entry = site + 1;
            const char tag = i ? 'B' : 'A';
            static bool loaded[2]{};
            if (!loaded[i]) {
                auto load = [&](const char *suffix, unsigned address, unsigned count) {
                    char path[2048];
                    std::snprintf(path, sizeof(path), "%s/%c%s.bin", native, tag, suffix);
                    auto *f = std::fopen(path,"rb");
                    if (!f) std::abort();
                    for (unsigned j=0; j<count; ++j) {
                        unsigned char b[3];
                        if (std::fread(b,1,3,f)!=3) std::abort();
                        if (address == body && c.mem->get(dsp56k::MemArea_P,address+j)) std::abort();
                        c.mem->set(dsp56k::MemArea_P,address+j,b[0]|(b[1]<<8)|(b[2]<<16));
                    }
                    if (std::fgetc(f)!=EOF) std::abort();
                    std::fclose(f);
                };
                load("",body,105);
                load("-entry",entry,2);
                loaded[i]=true;
            }
        }
        const auto *x = c.mem->getMemAreaPtr(dsp56k::MemArea_X);
        unsigned track = x[0x420];
        auto &r = t.rows[t.serial % t.capacity()];
        r.serial = t.serial++;
        r.core = i; r.track = track;
        r.stage = pc == site ? 0 : pc == firstCall ? 1 : pc == secondCall ? 2 : 3;
        r.offset = c.dsp->regs().r[0].var & 0xffffff;
        r.frames = c.dsp->regs().n[7].var & 0xffffff;
        r.fx = x[(x[0x419] + 0x1b) & 0xffff] >> 8;
        r.source = x[0x209];
        for (unsigned j=0; j<32; ++j) {
            unsigned word = x[j] & 0xffffff;
            r.pcm[j] = word & 0x800000 ? int(word)-0x1000000 : int(word);
            if (!r.stage && track < 8 && ((t.mask >> track) & 1))
                c.mem->set(dsp56k::MemArea_X, j, unsigned(r.pcm[j] >> 1) & 0xffffff);
        }
    }
}
