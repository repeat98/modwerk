/* SPDX-License-Identifier: GPL-3.0-or-later
 * Included at the end of machine_registry.c. The sys task owns this scratch
 * Part. Neither the live Part nor the clipboard is passed to a module. */
#include "part_voice.h"
const char *mw_part_dsp(const volatile uint8_t *ids, const struct mw_candidate_voice *voices);

int mw_part_frame_busy(const Part *part, uint32_t add, uint32_t gone, unsigned further);

/* The picker calls admit_track BEFORE applying a signature. It may seed FM
 * state or rewrite defaults. Its reselection exception also hides a paste
 * that creates too many voices. Count these FLEX signatures in the complete
 * Part instead. test_part_admission checks both limits against the pickers. */
static unsigned track_limit(const Machine *who)
{
    if (who->sig[0] == 'W' && who->sig[1] == 'V') return 3; /* SYNTIZ */
    if (who->sig[0] == 'U' && who->sig[1] == 'G') return 1; /* UNGEMACH */
    return 8;
}

static unsigned first_instance(const Machine *const *owners, unsigned t)
{
    for (unsigned i = 0; i < t; ++i) if (owners[i] == owners[t]) return 0;
    return 1;
}

/* A caller with queued changes stages them in candidate before asking. Check
 * the complete result, including the other seven tracks. No claim or release. */
const char *mw_admit_part(const Part *was, const Part *candidate)
{
    const Machine *m[ROWS - 5u], *owners[8], *previous[8];
    unsigned n = machines(m);
    uint8_t over;
    struct mw_candidate_voice voices[8] = {{0}};
    uint32_t add = 0, gone = 0;
    cpu_bill(m, n, candidate, 8, &over, owners);
    for (unsigned t = 0; t < 8; ++t) {
        const Machine *who = owners[t];
        owner(m, n, was, t, &previous[t]);
        if (!who && orphan(candidate, t)) return "MISSING MACHINE";
        if (!who) continue;
        if (candidate[0x22 + t] == 1) {
            unsigned count = 1, limit = track_limit(who);
            if (limit < 8) {
                for (unsigned k = 0; k < t; ++k)
                    count += owners[k] == who && candidate[0x22 + k] == 1;
                if (count > limit) return "MACHINE LIMIT";
            }
        }
        if (who->source_kind) {
            if (!price(who, &voices[t].voice, &voices[t].kind)) return "NO DSP PRICE";
            voices[t].module = key(who);
            voices[t].engine = who->source_engine;
        }
    }
    if (over) return "CPU FULL";
    const char *reason = mw_part_dsp(candidate, voices);
    if (reason) return reason;
    if (was == current_part()) {
        unsigned further = 0;
        for (unsigned t = 0; t < 8; ++t) {
            const Machine *who = owners[t], *old = previous[t];
            if (who) {
                unsigned first = first_instance(owners, t);
                add += frame_cost(who, first, first && asleep(who));
                if (!first && who != old) further |= 1u << t;
            }
            if (old) gone += frame_cost(old, first_instance(previous, t), 0);
        }
        if (mw_part_frame_busy(candidate, add, gone, further)) return "PART IS BUSY";
    }
    return 0;
}

const char *mw_paste(const Part *clip, unsigned part, unsigned track, unsigned page)
{
    static uint8_t staged[PART_STRIDE] __attribute__((aligned(4)));
    if (!valid_bank() || modwerk_fxmap_loading()) return "PROJECT BUSY";
    if (track < 8 && !page) {
        if (part >= 16) return "BAD PATTERN";
        part = U8(U32(BANK) + part * 36568u + 36439u);
    }
    if (part >= 4 || track > 8 || (page && track >= 8)) return "BAD PART";
    const Part *was = AT(U32(BANK) + PART_OFF + part * PART_STRIDE);
    const Part *source = track == 8 ? clip : was;
    for (unsigned i = 0; i < PART_STRIDE; ++i) staged[i] = source[i];
    if (track < 8) {
        staged[0x22 + track] = clip[page ? 19 : 2334];
        if (!page) {
            staged[18 + 2 * track] = clip[2332];
            staged[19 + 2 * track] = clip[2333];
            staged[track] = clip[2330];
            staged[track + 8] = clip[2331];
            for (unsigned i = 0; i < 30; ++i) staged[42 + track * 30 + i] = clip[2335 + i];
        }
    }
    return mw_admit_part(was, staged);
}
