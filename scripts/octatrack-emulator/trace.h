// SPDX-License-Identifier: GPL-3.0-or-later
// Private ot_emu adapter. Capture only the explicitly bracketed RTOS interval.
// No boot hits, file names, memory contents or process-exit writers in this protocol.
#pragma once
#include <sstream>
#include <vector>

class ModwerkTrace {
    ot::Machine& cpu;
    ot::Rtos& os;
    std::vector<uint8_t> bits;
    bool active = false;
    size_t first = 0;
    uint64_t worst = 0;
    std::unordered_map<uint64_t, uint64_t> samples;

    void frame(uint64_t number) {
        if (cpu.frameProfile()) {
            cpu.frameMark(number, os.sample());
            const auto& row = cpu.frameRows().back();
            const auto count = row.byMask[5] + row.byMask[6];
            if (count > worst) {
                worst = count;
                samples = cpu.profileLevel();
            }
        } else cpu.setFrameProfile(true, number, os.sample());
        cpu.clearProfile();
    }

public:
    ModwerkTrace(ot::Machine& m, ot::Rtos& r) : cpu(m), os(r) {}
    ~ModwerkTrace() {
        os.setFrameHook({});
        cpu.setCoverageMap(nullptr);
    }

    std::string start(bool frames) {
        if (active) return "err trace already active";
        active = true;
        bits.assign(ot::Machine::g_covSpan / 16, 0);
        cpu.setCoverageMap(bits.data());
        first = cpu.frameRows().size();
        worst = 0;
        samples.clear();
        if (frames) {
            cpu.clearProfile();
            cpu.setProfileLevels(true);
            cpu.setProfile(64);
            os.setFrameHook([this](uint64_t n) { frame(n); });
        }
        return "ok";
    }

    std::string finish() {
        if (!active) return "err no active trace";
        active = false;
        os.setFrameHook({});
        cpu.setFrameProfile(false);
        cpu.setProfile(0);
        cpu.setProfileLevels(false);
        cpu.setCoverageMap(nullptr);

        // A single, flushed JSON reply. A missing newline or a partial reply fails the run.
        std::ostringstream s;
        s << "mwtrace {\"pcs\":[";
        size_t hits = 0;
        for (size_t i = 0; i < bits.size(); ++i) {
            if (!bits[i]) continue;
            for (unsigned j = 0; j < 8; ++j)
                if (bits[i] & (1u << j))
                    s << (hits++ ? "," : "") << ot::Machine::g_covBase + i * 16 + j * 2;
        }
        s << "],\"hits\":" << hits << ",\"frames\":[";
        const auto& rows = cpu.frameRows();
        for (size_t i = first; i < rows.size(); ++i) {
            const auto& r = rows[i];
            s << (i == first ? "[" : ",[") << r.frame << "," << static_cast<uint64_t>(r.sample);
            for (const auto count : r.byMask) s << "," << count;
            s << "]";
        }
        s << "],\"samples\":[";
        bool comma = false;
        for (const auto& pair : samples) {
            s << (comma ? ",[" : "[") << (pair.first >> 32) << ","
              << static_cast<uint32_t>(pair.first) << "," << pair.second << "]";
            comma = true;
        }
        s << "]}";
        return s.str();
    }
};
