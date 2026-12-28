# SPDX-License-Identifier: GPL-3.0-or-later
"""An effect starts only where the loader lets it (host, ASan/UBSan): build_core.py's START_CHECK_EDITS.

A Part, bank or pattern change stopped the DSP: stock publishes a track's new effects at its first trig, up to a UI tick
before the loader's manager sees them, so an effect ran in another effect's block, on the loader's own code or stock's
mailbox, or got its code bound without its init. Before the edit the "parts" run below counts all of these.

This builds the manager, allocator and buffer planner as the base build generates them (every edit table and resident
transform, in build_core.py's order) and runs them against a model of the DSP's side: its dispatch and buffer tables
change some frames after a command starts, an effect inits on the block its slot's entry names in the frame its id
arrives, and keeps it. Frame interrupts come between ticks and at every point inside one that the model marks (AT), and
some frames are late. What each frame runs is judged by the block claims themselves, not by the manager's plan. No transfer
or timing is modelled.
"""
import hashlib
import importlib.util
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ADAPTER = ROOT / 'sdk/machines/octatrack/module-adapters'
ELEK = ROOT / 'sdk/machines/octatrack/elekloader'
sys.path.insert(0, str(ADAPTER))
sys.path.insert(0, str(ELEK))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import resident_driver  # noqa: E402
import resident_engines  # noqa: E402
import resident_journal  # noqa: E402
import resident_placement  # noqa: E402
import zero_state  # noqa: E402
from host_flags import SANITIZE  # noqa: E402

HARNESS = r'''
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static uintptr_t M(uint32_t);
static void at(void);
#include "manager.c"
#include "dsp_ledger.h"

static uint8_t low[0x10000], ram[0x400000];
static uint32_t bankp;
static uintptr_t M(uint32_t a)
{
    if (a >= 0x80000000u && a < 0x80010000u) return (uintptr_t)&low[a - 0x80000000u];
    if (a == 0x46c82456u) return (uintptr_t)&bankp;
    if (a >= 0x40000000u && a < 0x40400000u) return (uintptr_t)&ram[a - 0x40000000u];
    printf("unmapped %08x\n", (unsigned)a), exit(2);
}
#define LIVE ((volatile uint8_t *)M(0x80000ec4u))
#define PART(n) ((volatile uint8_t *)M(bankp + 0x8ed80u + (n) * 6322u))
#define PLAYING (*(volatile uint32_t *)M(0x800065b8u))
static uint32_t random_state = 1;
static unsigned rnd(unsigned n) { random_state = random_state * 1664525u + 1013904223u; return (random_state >> 8) % n; }

/* The catalogue: stock's effects on demand (17, 20 and 21 read a buffer), modules from 32 on. WIDE reaches past the
 * loader's packet code in FX2 block 3, REVIEWED has a reviewed row that keeps clear of it and of Sidechain's key. */
enum { NONE, FILTER = 4, DELAY = 8, EQ = 12, FLANGER = 17, PLATE = 20, SPRING = 21, ECHO = 32, VERB, PHASE, LOFI, WIDE, REVIEWED };
#define BIT(n) (1u << (n))
struct dl_package dl_catalog[DL_PACKAGES];
struct code dl_codes[2][DL_PACKAGES];
const uint32_t dl_pmap16 = 0;
const fx_set dl_stub_at_boot = {{BIT(FILTER) | BIT(EQ) | BIT(FLANGER) | BIT(PLATE) | BIT(SPRING), 63u}}, modwerk_fx_modules = {{0, 63u}};
static void package(unsigned id, unsigned words, unsigned buffer)
{
    dl_catalog[id] = (struct dl_package){.words = (uint16_t)words, .alignment = 1, .cycles = 100, .slots = 3, .qualified = 1, .buffer = (uint8_t)buffer};
    dl_codes[0][id].count = dl_codes[1][id].count = (uint16_t)words;
}

/* What the block claims hang on: held controllers, installed packages' own claims, reviewed rows, the owners' epoch. */
static unsigned held, claims, set_busy, epoch = 2, walks, inside, masked;
static struct mw_hook_span claim[4];
static uint32_t reviewed[DL_PACKAGES];
static struct { const char *what; unsigned slot, id, count; } faults[12];
static void fault(const char *what, unsigned slot, unsigned id) /* the first of each kind, and how many */
{
    unsigned n = 0;
    while (faults[n].count && strcmp(faults[n].what, what)) ++n;
    if (!faults[n].count++) faults[n].what = what, faults[n].slot = slot, faults[n].id = id;
}
uint32_t modwerk_runtime_owner_epoch(void) { return epoch; }
unsigned modwerk_controller_held(void) { return held; }
int modwerk_stock_hook_export_idle(void) { return 1; }
int modwerk_saved_set_busy(void) { return (int)set_busy; }
int modwerk_stock_hook_buffer_policy(unsigned core, unsigned id, struct mw_hook_buffer_claim *out)
{
    (void)core;
    if (!reviewed[id]) return 0;
    *out = (struct mw_hook_buffer_claim){reviewed[id], 1};
    return 1;
}
int modwerk_dsp_buffer_permitted(unsigned core, unsigned kind, unsigned block, unsigned id) /* dsp.c's rules */
{
    struct mw_hook_buffer_claim words = mw_hook_default_claim(kind, id < 32u && !fx_in(modwerk_fx_modules, id));
    ++walks;
    if (inside) fault("the interrupt walks the installed modules", block, id);
    else at();
    if (set_busy) return 0;
    modwerk_stock_hook_buffer_policy(core, id, &words);
    return mw_hook_buffer_clear_of(core, kind, block, &words, claim, claims) && mw_hook_buffer_permitted_held(held, core, kind, block, &words);
}

/* The DSP's side: a command takes effect some frames after it starts. A slot's effect inits in the frame its id
 * arrives, on the block the slot's entry names then; unbound code is the dry stub, which inits nothing. */
volatile uint32_t dl_pool_base[2], dl_pool_words[2], dl_modal_pending, dl_frames;
static struct { unsigned busy, op, id, value, due; } job[2];
static uint8_t dsp_bound[2][DL_PACKAGES], open_now[2][2][4][DL_PACKAGES];
static uint32_t dsp_table[2][8];
static struct { uint8_t id, ready; uint32_t base; } dsp[16];
static int start(unsigned c, unsigned op, unsigned id, unsigned value, unsigned frames)
{
    at();
    if (job[c].busy) return 0;
    job[c].busy = 1, job[c].op = op, job[c].id = id, job[c].value = value, job[c].due = frames;
    return 1;
}
int dl_command_start(unsigned c, unsigned op, unsigned id, unsigned i, unsigned p) { return start(c, op, id, i | p << 16, 1 + rnd(3)); }
int dl_upload_start(unsigned c, const struct dl_upload *u) { (void)u; return start(c, 0xffu, 0, 0, 1 + rnd(20)); }
int dl_job_status(unsigned c) { at(); return !job[c].busy ? -2 : !job[c].due; }
void dl_job_release(unsigned c) { job[c].busy = 0; }
static unsigned block_of(unsigned c, unsigned k, uint32_t base)
{
    for (unsigned n = 0; n < 4; ++n) if (dl_buffers_base(c, k, n) == base) return n;
    return 4;
}
static unsigned lost; /* the frame before was late, so this one brings its starts too */
static void frame(const uint8_t *ids)
{
    for (unsigned c = 0; c < 2; ++c) if (job[c].busy && job[c].due && !--job[c].due) {
        unsigned op = job[c].op;
        if (op == DL_PROBE) dl_pool_base[c] = 0x1000, dl_pool_words[c] = 5200;
        else if (op == DL_BASE) dsp_table[c][job[c].id] = job[c].value;
        else if (op != 0xffu) dsp_bound[c][job[c].id] = op == DL_BIND;
    }
    unsigned began[2] = {0};
    for (unsigned i = 0; i < 16; ++i) {
        unsigned p = ids[i], c = dl_buffers_core(i), k = i >> 3, runs = p && (dl_catalog[p].resident || dsp_bound[c][p]);
        if (p != dsp[i].id && runs && p >= ECHO && began[c]++ > lost) fault("two module effects of a core start in one frame", i, p);
        if (p != dsp[i].id) dsp[i].id = (uint8_t)p, dsp[i].ready = 1, dsp[i].base = dsp_table[c][dl_buffers_entry(i)];
        else if (runs && !dsp[i].ready) fault("its code runs without its init", i, p);
        if (!runs) { dsp[i].ready = 0; continue; }
        if (!dl_catalog[p].buffer) continue;
        unsigned n = block_of(c, k, dsp[i].base);
        if (last[i] == p && buffers.runs[i] && buffers.runs[i] != n + 1u) fault("the loader takes it to be on another block", i, p);
        if (n > 3u || !open_now[c][k][n][p] || (k && n == 3u && dl_catalog[p].buffer > 1u)) fault("runs in a block closed to it", i, p);
        for (unsigned j = i & ~3u; j < i; ++j)
            if (dsp[j].base == dsp[i].base && dsp[j].ready && dl_catalog[dsp[j].id].buffer) fault("runs in another effect's block", i, p);
    }
}
static void judge_by(void) /* the claims, once a set */
{
    unsigned was = walks;
    for (unsigned n = 0; n < 16; ++n) for (unsigned p = 0; p < DL_PACKAGES; ++p)
        open_now[n >> 3][n >> 2 & 1u][n & 3u][p] = (uint8_t)modwerk_dsp_buffer_permitted(n >> 3, n >> 2 & 1u, n & 3u, p);
    walks = was;
}

/* The frame interrupt: tracks whose first trig in the new pattern is due get their Part's effects from stock, then comes the
 * check, then the frame goes to the DSP. The loader counts it before or after. With `paged` it goes as on the unit: the ids
 * packed one interrupt ago, counted after the check. AT marks where the interrupt may come inside a tick: at the `fire`th
 * one, or at random. */
static unsigned lossy; /* one frame in so many is late: its packets never go out, and nobody counts it */
static unsigned paged;
static uint8_t page[16];
static uint8_t due[8], other; /* other: a task of stock's gives T1's FX2 this effect, in the Part and in the slot, instead */
static unsigned reached, fire, often, pick, picks;
static void interrupt(void)
{
    unsigned late = lossy && !rnd(lossy), early = !paged && !late && rnd(2);
    uint8_t sent[16];
    if (other) { LIVE[8] = PART(low[3])[8] = other, other = 0; return; }
    inside = 1;
    dl_frames += early;
    for (unsigned t = 0; t < 8; ++t) if (due[t] && !--due[t]) LIVE[t] = PART(low[3])[t], LIVE[8 + t] = PART(low[3])[8 + t];
    dl_start_gate();
    memcpy(sent, page, 16);
    for (unsigned i = 0; i < 16; ++i) page[i] = LIVE[i];
    if (!late) frame(paged ? sent : page), dl_frames += !early;
    lost = late;
    inside = 0;
}
static void at(void) { if (!masked && !inside && (++reached == fire || (often && !rnd(often)))) interrupt(); }
uint32_t modwerk_machine_mask(void) { at(); ++masked; return 0; }
void modwerk_machine_unmask(uint32_t sr) { (void)sr; --masked; at(); }

void dl_publication_finish(void) {}
void dl_publication_tick(void) {}
int modwerk_fxmap_loading(void) { return 0; }
uint32_t modwerk_dsp_source_charge(unsigned c) { (void)c; return 0; }
uint32_t modwerk_controller_keybus_pending(unsigned c, const uint8_t *ids) { (void)c, (void)ids; return 0; }
int mw_project_fx_wait(const uint8_t ids[16]) { (void)ids; return 0; }
int mw_project_fx_move(struct dl_allocator *a, const uint8_t *ids, uint32_t t) { (void)a, (void)ids, (void)t; return 0; }
int dl_owned_cancel(const struct dl_owned_job *j) { (void)j; return 0; }
int dl_owned_command_reserve(unsigned c, uint32_t g, unsigned o, unsigned i, unsigned n, unsigned p, struct dl_owned_job *j) { (void)c, (void)g, (void)o, (void)i, (void)n, (void)p, (void)j; return 0; }
int dl_owned_upload_reserve(unsigned c, uint32_t g, const struct dl_upload *u, struct dl_owned_job *j) { (void)c, (void)g, (void)u, (void)j; return 0; }
uint32_t dl_owned_holder(unsigned c) { (void)c; return 0; }
int dl_owned_job_poll(const struct dl_owned_job *j, struct dl_owned_progress *p) { (void)j, (void)p; return -2; }
int dl_owned_job_release(const struct dl_owned_job *j) { (void)j; return 0; }
int dl_owned_lease_acquire(uint32_t g) { (void)g; return 0; }
int dl_owned_lease_release(uint32_t g) { (void)g; return 0; }
int dl_owned_submit(const struct dl_owned_job *j) { (void)j; return 0; }
int modwerk_dsp_catalogue_handle(uint32_t m) { (void)m; return 0; }
uint32_t modwerk_machine_lock(void) { return 0; }
void modwerk_machine_unlock(uint32_t s) { (void)s; }
void modwerk_runtime_journal_snapshot(struct runtime_journal_progress *p) { (void)p; }
const struct runtime_module *modwerk_runtime_module(unsigned i) { (void)i; return 0; }
int modwerk_runtime_owner_snapshot(const uint8_t *a, struct runtime_owner *o) { (void)a, (void)o; return 0; }

/* A power-on with `held` controllers, playing Part 1 of a bank whose Parts have FILTER on every FX1 and nothing else. */
static void boot(unsigned controllers)
{
    memset(low, 0, sizeof low), memset(ram, 0, sizeof ram), memset(job, 0, sizeof job), memset(dsp, 0, sizeof dsp);
    memset(dsp_bound, 0, sizeof dsp_bound), memset(page, 0, sizeof page), memset(due, 0, sizeof due), memset((void *)gated, 0, sizeof gated), queued = 0;
    for (unsigned i = 0; i < 2; ++i) dl_pool_base[i] = dl_pool_words[i] = 0;
    dl_allocator_init(&allocator, dl_catalog, 0, 0, MODWERK_DSP_ALLOWANCE0, MODWERK_DSP_ALLOWANCE1);
    dl_buffers_init(&buffers, 0);
    memcpy(dsp_table, buffers.table, sizeof dsp_table);
    initialized = phase = waiting = cancelling = queued_token = parked = seen_bank = shed = dl_modal_pending = 0, seen_part = 255;
    stubbed[0] = stubbed[1] = (fx_set){{0}};
    memset(last, 255, sizeof last), memset(settled_at, 0, sizeof settled_at);
    fire = often = picks = pick = 0, bankp = 0x400e21e0u, held = controllers, epoch += 2;
    PLAYING = 1;
    for (unsigned n = 0; n < 4; ++n) for (unsigned i = 0; i < 8; ++i) PART(n)[i] = FILTER;
    dl_residency_nudge();
    judge_by();
}
/* The loader's answer to a waiting pick, as selection.c asks for it: a refusal says what there is too little of, also when the
 * tick refused it and planned the running set again before this. Its box names the pick's slot (unless that runs the pick by
 * now), not one that waits for its trig. */
static unsigned refusals, elsewhere;
static int answer(uint32_t token, unsigned slot, unsigned id)
{
    int ready = dl_selection_poll(token);
    if (ready == DL_SELECT_UNAVAILABLE) fault("refused without a reason", slot, id);
    if (ready < 0 && slot < 16 && id != LIVE[slot]) ++refusals, elsewhere += dl_refusal[1] != slot;
    return ready;
}
/* An effect picked on the panel while it plays, as selection.c and stock's setter do it: the whole set is prepared, then
 * the Part and the slot get the new id outside the hook. A Part change drops a pick that waits. */
static void pick_tick(void)
{
    static unsigned picked, wanted, pick_part;
    static uint32_t done;
    int ready;
    if (!pick && dl_frames - done < 3) return; /* no key comes that fast */
    if (pick) ready = pick_part == low[3] ? answer(pick, picked, wanted) : DL_SELECT_UNAVAILABLE;
    else if (picks && !rnd(picks)) {
        static const uint8_t two[] = {NONE, DELAY, ECHO, VERB, PHASE, PLATE, SPRING, WIDE, REVIEWED};
        struct dl_selection s = {0};
        static unsigned token;
        picked = 8 + rnd(8), wanted = two[rnd(sizeof two)], pick_part = low[3], pick = ++token;
        for (unsigned i = 0; i < 16; ++i) s.target[i] = PART(low[3])[i];
        s.target[picked] = (uint8_t)wanted, s.slot = picked >> 3, s.track = picked & 7u;
        ready = dl_selection_prepare(&s, pick);
    } else return;
    if (ready == DL_SELECT_WAIT) return;
    if (ready == DL_SELECT_READY) { PART(low[3])[picked] = LIVE[picked] = (uint8_t)wanted; at(); dl_selection_commit(pick); }
    else dl_selection_cancel(pick);
    pick = 0, done = dl_frames;
}
static unsigned apart = 7; /* frames between two ticks, at most */
static void ticks(unsigned n) { while (n--) { pick_tick(); dl_residency_tick(); for (unsigned f = rnd(apart); f; --f) interrupt(); } }
static void lone_tick(void) { dl_frames += 2; dl_residency_tick(); } /* frames without a trig since the last one */
/* The next pattern plays `part`: its tracks take over at their first trig within `span` frames, `trigless` ones never. */
static void change(unsigned part, unsigned span, unsigned trigless)
{
    low[3] = (uint8_t)part;
    for (unsigned t = 0; t < 8; ++t) due[t] = trigless >> t & 1u ? 0 : (uint8_t)(1 + rnd(span));
}
/* ... and in the end every slot plays what its Part names, unless the planner has no place for them even with nothing
 * running (what ran before a change never keeps the new Part's effects dry). Else the slots it left out are dry, and now and
 * then one more than need be: the planner puts each reader where its entry points and never moves one it placed. */
static unsigned left_out;
static unsigned settle_down(void)
{
    struct dl_buffers empty;
    uint8_t none[16] = {0}, ids[16], reads[DL_PACKAGES];
    ticks(200);
    for (unsigned p = 0; p < DL_PACKAGES; ++p) reads[p] = dl_catalog[p].buffer;
    for (unsigned i = 0; i < 16; ++i) ids[i] = PART(low[3])[i];
    empty = buffers, empty.open = 0;
    unsigned fits = dl_buffers_prepare(&empty, none, ids, reads) == DL_BUF_OK;
    for (unsigned i = 0; i < 16; ++i) if (LIVE[i] != ids[i]) { if (LIVE[i] || !(shed >> i & 1u)) fault("stays dry", i, ids[i]); left_out += fits; }
    return fits;
}

/* Tracks 1 and 2 run a reader each on blocks 0 and 1 and let them go; track 4's wide one takes block 0, which track 1's
 * entry still names. Then tracks 1, 2 and 4 all get readers again at once: one start of its own, two on taken blocks. */
static void blocks(void)
{
    static const uint8_t fx2[4][4] = {{VERB, VERB, NONE, NONE}, {NONE, NONE, NONE, WIDE}, {VERB, NONE, PLATE, WIDE}, {WIDE, WIDE, SPRING, VERB}};
    static const uint8_t next[4] = {1, 2, 3, 0};
    for (unsigned trigless = 0; trigless < 16; ++trigless) {
        boot(0);
        for (unsigned n = 0; n < 4; ++n) for (unsigned t = 0; t < 4; ++t) PART(n)[8 + t] = PART(n)[12 + t] = fx2[n][t];
        change(0, 1, 0), settle_down();
        for (unsigned n = 0; n < 12; ++n) { change(next[n & 3], 1 + n, trigless * 17u); if (!settle_down()) fault("this Part fits", 8, n & 3); }
    }
}
/* A reader a Part change brings to each FX2 slot, its code loaded with the bank: on T3 and T7 the slot's own block holds
 * stock's mailbox and staging, on T4 and T8 the loader's packet code, on T1 and T5 Sidechain's key once it is installed. */
static void home_blocks(void)
{
    static const uint8_t ids[4] = {VERB, WIDE, REVIEWED, SPRING};
    for (unsigned n = 0; n < 256; ++n) {
        unsigned slot = 8 + (n & 7), id = ids[n >> 3 & 3];
        boot(n >> 5 & 1 ? MW_DSP_SIDECHAIN : 0);
        PART(1)[slot] = (uint8_t)id;
        change(0, 1, 0), ticks(100);
        if (!dl_bound(dl_buffers_core(slot), id)) fault("the bank's effect is not loaded", slot, id);
        change(1, 1 + (n >> 6) * 4, 0);
        if (!settle_down()) fault("this Part fits", slot, id);
    }
}
/* A pick made at once, 0 when it is refused. */
static unsigned panel(unsigned slot, unsigned id)
{
    static unsigned token = 1u << 20;
    struct dl_selection s = {0};
    for (unsigned i = 0; i < 16; ++i) s.target[i] = PART(low[3])[i];
    s.target[slot] = (uint8_t)id, s.slot = slot >> 3, s.track = slot & 7u;
    int ready = dl_selection_prepare(&s, ++token);
    for (unsigned n = 0; n < 500 && ready == DL_SELECT_WAIT; ++n) ticks(1), ready = answer(token, slot, id);
    if (ready != DL_SELECT_READY) { dl_selection_cancel(token); return 0; }
    PART(low[3])[slot] = LIVE[slot] = (uint8_t)id, dl_selection_commit(token), interrupt();
    if (LIVE[slot] != id) fault("the pick does not start at once", slot, id);
    ticks(200);
    return 1;
}
/* A Part whose fourth WIDE has no block says so once: planned again after a pick there, it raises no second box. */
static void one_box(void)
{
    boot(0);
    for (unsigned t = 0; t < 4; ++t) PART(1)[8 + t] = WIDE;
    change(0, 1, 0), ticks(100), change(1, 1, 0), ticks(200);
    if (dl_modal_pending != 2 || dl_refusal[0] != 3) fault("the Part's box is missing", dl_refusal[1], dl_refusal[2]);
    dl_modal_pending = 0;
    panel(12, ECHO), ticks(200);
    if (dl_modal_pending) fault("a second box", dl_refusal[1], dl_refusal[2]);
}
/* A pick in a Part no tick has seen yet unloads the code of the Part before it. That Part is back before the pick is ready:
 * its effects are loaded again. */
static void back_again(void)
{
    struct dl_selection s = {0};
    boot(0), package(LOFI, 2400, 0), package(PHASE, 2400, 0), package(ECHO, 2400, 1);
    for (unsigned i = 0; i < 16; ++i) s.target[i] = i == 8 ? ECHO : PART(0)[i];
    PART(1)[8] = LOFI, PART(1)[9] = PHASE;
    change(0, 1, 0), ticks(100), change(1, 1, 0), settle_down();
    change(0, 1, 0), interrupt(), dl_selection_prepare(&s, 1), ticks(60);
    if (dl_bound(1, LOFI) && dl_bound(1, PHASE)) fault("the pick unloaded nothing", 8, ECHO);
    change(1, 1, 0), dl_selection_cancel(1), settle_down();
}
/* No tick comes while the pattern goes to a Part with nothing in a slot and back, as when the UI is busy: an effect whose code
 * and block are in place starts again at its trig. */
static void no_tick(void)
{
    static const uint8_t slot[4] = {0, 8, 8, 8}, id[4] = {FILTER, DELAY, PLATE, VERB};
    for (unsigned n = 0; n < 4; ++n) {
        boot(0);
        PART(0)[slot[n]] = id[n], PART(1)[slot[n]] = NONE;
        change(0, 1, 0), settle_down();
        for (unsigned part = 1; part < 5; ++part) {
            change(part & 1u, 1, 0);
            for (unsigned f = 0; f < 4; ++f) interrupt();
            if (LIVE[slot[n]] != PART(part & 1u)[slot[n]]) fault("waits for a tick", slot[n], id[n]);
        }
        settle_down();
    }
}
/* A Part whose 16 slots all get a module effect in place of a stock one, code and delay memory in place: they start one a frame on
 * each core, in the order the DSP runs them, the last 8 frames (2.9 ms) after the first. No tick is needed. A stock effect never
 * waits. */
static void one_by_one(void)
{
    static const uint8_t order[8] = {0, 8, 1, 9, 2, 10, 3, 11};
    boot(0), paged = 1;
    for (unsigned i = 0; i < 16; ++i) PART(0)[i] = FILTER, PART(1)[i] = i & 1u ? ECHO : VERB, PART(2)[i] = (i & 11u) == 11u ? PLATE : ECHO;
    change(1, 1, 0), settle_down(), change(0, 1, 0), settle_down(), change(1, 1, 0);
    for (unsigned f = 0; f < 9; ++f) {
        interrupt();
        for (unsigned n = 1; n < 8; ++n) for (unsigned c = 0; c < 8; c += 4) if (LIVE[order[n] + c] && !LIVE[order[n - 1] + c]) fault("out of the DSP's order", order[n] + c, f);
    }
    for (unsigned i = 0; i < 16; ++i) if (LIVE[i] != PART(1)[i]) fault("still waits after 9 frames", i, LIVE[i]);
    settle_down(), change(0, 1, 0), settle_down(), change(1, 1, 0), interrupt(), interrupt();
    PART(1)[15] = LIVE[15] = NONE, settle_down(); /* NONE picked while the slot still waits */
    if (LIVE[15]) fault("a waiting effect starts in a slot set to NONE", 15, LIVE[15]);
    change(0, 1, 0), settle_down(), change(2, 1, 0), interrupt();
    if (LIVE[11] != PLATE || LIVE[15] != PLATE) fault("a stock effect waits", 11, LIVE[11]);
    settle_down();
}
/* A write the DSP never gets to see, another one came first: T1's VERB plays on in its block though its entry names the next
 * one by now. A pick of DELAY, then in the same frame the VERB of another Part, at its first trig (0) or without one (1), or
 * of NONE (2). Or the tick takes VERB off to start it there, and stock puts it back in the same frame (3). Or a Part with
 * NONE (4) or DELAY (5, 6) there comes and goes in a late frame, and a tick sees VERB before the next one (6). */
static void unseen(void)
{
    for (unsigned n = 0; n < 7; ++n) {
        boot(0);
        PART(0)[8] = PART(1)[8] = VERB;
        change(0, 1, 0), settle_down();
        buffers.table[1][1] = buffers.want[1][1] = dsp_table[1][1] = dl_buffers_base(1, 1, 1), dl_frames += 2;
        if (n < 3) PART(0)[8] = LIVE[8] = n < 2 ? DELAY : NONE, low[3] = 1;
        if (n > 3) PART(1)[8] = n == 4 ? NONE : DELAY, low[3] = 1, due[0] = lossy = 1, interrupt(), lossy = 0, low[3] = 0;
        if (n == 6) LIVE[8] = VERB;
        if (n == 0 || n == 4 || n == 5) due[0] = 1;
        else dl_residency_tick();
        if (n == 3 && LIVE[8]) fault("its block is not the one its entry names", 8, VERB);
        if (n == 3) LIVE[8] = VERB;
        for (unsigned f = 0; f < 4; ++f) interrupt();
        settle_down();
    }
    if (!panel(9, ECHO)) fault("this pick fits", 9, ECHO);
}
/* One effect too many: for a core's DSP time (1), its code memory (2) or its delay memory (3), in the first Part or in one that
 * brings effects whose code runs already. All but one play, on the other core too. The box names that one, once. NONE can be
 * picked, there and elsewhere, and once a pick made room the slot plays again. */
static unsigned dry(void) /* the slots that do not play what the Part names */
{
    unsigned n = 0;
    for (unsigned i = 0; i < 16; ++i) n |= (LIVE[i] != PART(low[3])[i]) << i;
    return n;
}
static unsigned named(unsigned why, unsigned slot, unsigned id) /* what the box says, once, and the self-test counts it */
{
    static unsigned counted;
    unsigned right = dl_modal_pending == (why == 1 ? 3u : 2u) && dl_refusal[0] == why && dl_refusal[1] == slot && dl_refusal[2] == id && !dl_refusal[3];
    right &= counted != dl_residency_failures, counted = dl_residency_failures;
    dl_modal_pending = 0;
    return right;
}
/* A whole Part chosen on the panel, through selection.c: stock's setter behind its guard writes all its ids, a dry slot's too. */
int modwerk_status_effect_busy(unsigned slot, unsigned id, unsigned old) { (void)slot, (void)id, (void)old; return 0; }
unsigned dl_selection_capture(unsigned slot, unsigned part, uintptr_t source, struct dl_selection *s)
{
    *s = (struct dl_selection){.bank = bankp, .part = low[3], .slot = slot, .row = part, .source = source};
    for (unsigned i = 0; i < 16; ++i) s->before[i] = PART(low[3])[i], s->target[i] = PART(part)[i];
    return 1;
}
static unsigned chosen; /* 1 + the Part the setter took: stock writes its number after that tick */
void dl_selection_apply(unsigned slot, unsigned part, uintptr_t source)
{
    (void)slot, (void)source;
    if (!dl_selection_part_guard(part)) return;
    if (dl_modal_pending) fault("a box of its own for a Part that goes in", 0, part);
    for (unsigned i = 0; i < 16; ++i) LIVE[i] = PART(part)[i];
    dl_selection_applied();
    chosen = part + 1;
}
static unsigned panel_part(unsigned part)
{
    dl_selection_apply(2, part, 0);
    for (unsigned n = 0; n < 500 && low[3] != part; ++n) {
        dl_selection_tick(), ticks(1);
        if (chosen) low[3] = (uint8_t)(chosen - 1), chosen = 0;
    }
    ticks(200);
    return low[3] == part;
}
static const uint8_t four[4][4] = {{0}, {LOFI, LOFI, LOFI, LOFI}, {ECHO, VERB, LOFI, PHASE}, {VERB, VERB, VERB, VERB}};
static void four_sizes(unsigned why) /* three of the four fit */
{
    unsigned words = why == 2 ? 1600 : 600, reads = why == 3 ? 2 : 1; /* delay memory: a wide one never takes FX2 block 3 */
    package(LOFI, words, 0), package(ECHO, words, reads), package(VERB, words, reads), package(PHASE, words, 0);
    if (why == 1) dl_catalog[LOFI].cycles = 900;
}
static void one_too_many(void)
{
    for (unsigned n = 0; n < 24; ++n) {
        unsigned why = 1 + n % 3, first = 8 + n / 3 % 2 * 4, last_slot = first + 3, there = last_slot ^ 4u, later = n / 6 % 2, away = first + n / 12;
        four_sizes(why);
        boot(0), often = 20;
        for (unsigned t = 0; t < 4; ++t) PART(1)[first + t] = four[why][t];
        PART(1)[there] = WIDE;
        if (later) PART(0)[first] = four[why][0];
        change(!later, 1, 0), ticks(300);
        if (later) {
            change(1, 8, 0), ticks(300);
            while (last_slot > first + 1 && dry() != 1u << last_slot) --last_slot; /* the new one whose trig came last: the others play by then */
        }
        if (dry() != 1u << last_slot) fault("not one slot dry", last_slot, dry());
        if (!named(why, last_slot, four[why][last_slot - first])) fault("the box names something else", dl_refusal[1], dl_refusal[2]);
        if (why == 3) { /* another effect too many there in the next Part, and back */
            for (unsigned i = 0; i < 16; ++i) PART(2)[i] = i == last_slot ? ECHO : PART(1)[i];
            for (unsigned part = 2; part; --part) {
                change(part, 1, 0), ticks(300);
                if (dry() != 1u << last_slot || !named(why, last_slot, PART(part)[last_slot])) fault("the next Part's is not named", last_slot, part);
            }
        }
        if (panel(last_slot, PART(low[3])[last_slot])) fault("taken though it has no place", last_slot, PART(low[3])[last_slot]);
        if (!panel(there, NONE)) fault("NONE refused on the other core", there, NONE);
        if (dry() != 1u << last_slot || dl_modal_pending) fault("named again, or no longer dry", last_slot, dl_modal_pending);
        if (n & 1u) { if (!panel(last_slot, NONE)) fault("NONE refused on the dry slot", last_slot, NONE); }
        else if (!panel(away, NONE)) fault("NONE refused beside the dry slot", away, NONE);
        if (dry() || dl_modal_pending) fault("dry though there is room", last_slot, dry());
    }
    /* Such a Part goes in from the panel too, playing or stopped: chosen first, and again after another one. */
    for (unsigned n = 0; n < 24; ++n) { /* the loader idle, or still at work: then the choice waits before it is refused */
        unsigned why = 1 + n % 3, first = 8 + n / 3 % 2 * 4;
        four_sizes(why), boot(0), PLAYING = n / 6 % 2;
        for (unsigned t = 0; t < 4; ++t) PART(1)[first + t] = four[why][t];
        change(0, 1, 0), ticks(n < 12 ? 300 : 2);
        for (unsigned k = 0; k < 2; ++k) {
            if (!panel_part(1)) fault("a whole Part is refused", first + 3, why);
            if (dry() != 1u << (first + 3) || !named(why, first + 3, four[why][3])) fault("not one slot dry and named", dl_refusal[1], dry());
            if (!panel_part(0) || dry() || dl_modal_pending) fault("the Part before is not back", first, dry());
        }
    }
    /* T4's costs little time and no delay memory, and its code runs on T1 anyway: the set fits without T3's, not without T4's.
     * When T4's comes later, by a pick that fits, it plays on, T3's stays the dry one and there is no second box. Nor is there
     * when another Part with the same effects is chosen on the panel. */
    for (unsigned n = 0; n < 6; ++n) {
        unsigned why = 1 + n / 2, later = n & 1u;
        package(ECHO, why == 2 ? 2400 : 600, 1), package(VERB, why == 2 ? 2600 : 600, 1), package(PHASE, 1400, 0);
        if (why == 1) dl_catalog[ECHO].cycles = dl_catalog[VERB].cycles = 1800;
        boot(why == 3 ? MW_DSP_SIDECHAIN : 0);
        PART(1)[0] = PHASE, PART(1)[8] = why == 3 ? ECHO : NONE, PART(1)[9] = ECHO, PART(1)[10] = VERB, PART(1)[11] = later ? NONE : PHASE;
        change(1, 1, 0), ticks(300);
        if (dry() != 1u << 10 || !named(why, 10, VERB)) fault("the wrong one is dry", dl_refusal[1], dl_refusal[2]);
        if (later && !panel(11, PHASE)) fault("this pick fits", 11, PHASE);
        ticks(300);
        for (unsigned i = 0; i < 16; ++i) PART(2)[i] = i == 1 ? DELAY : PART(1)[i];
        uint32_t refused = refused_token;
        if (!panel_part(2) || refused_token != refused) fault("this Part fits as well", 1, DELAY);
        if (dry() != 1u << 10 || dl_modal_pending) fault("no longer the same one", dl_refusal[1], dl_refusal[2]);
    }
    /* Only without T2's big one do the others fit. After NONE on T4 they would without T3's too, but that plays on. */
    package(VERB, 4400, 1), package(ECHO, 600, 1), package(LOFI, 600, 0), package(PHASE, 400, 0);
    boot(0);
    PART(1)[8] = PHASE, PART(1)[9] = VERB, PART(1)[10] = ECHO, PART(1)[11] = LOFI;
    change(1, 1, 0), ticks(300);
    if (dry() != 1u << 9 || !named(2, 9, VERB) || !panel(11, NONE)) fault("not T2's", dl_refusal[1], dl_refusal[2]);
    if (dry() != 1u << 9 || dl_modal_pending) fault("another one than before", dl_refusal[1], dl_refusal[2]);
    /* Two too many: both dry, one box. */
    for (unsigned why = 1; why < 3; ++why) {
        package(LOFI, why == 1 ? 600 : 2400, 0), package(ECHO, 2400, 1), package(VERB, 2400, 1), package(PHASE, 2400, 0);
        if (why == 1) dl_catalog[LOFI].cycles = 1200;
        boot(0);
        for (unsigned t = 0; t < 4; ++t) PART(1)[8 + t] = four[why][t];
        change(1, 1, 0), ticks(300);
        if (dry() != 3u << 10 || !named(why, 11, four[why][3])) fault("not two dry and one named", dl_refusal[1], dl_refusal[2]);
    }
}
/* Which one goes. Both Parts name the same effects on T2 to T4 (or T6 to T8), the second one more on T1 (or T5), which is too many:
 * that one stays dry, and the others play on at every tick. Its own code may run already (DSP time, delay memory): then it
 * starts before the plan, and is new all the same. */
static void who_gives_way(void)
{
    for (unsigned n = 0; n < 12; ++n) {
        unsigned why = 1 + n % 3, first = 8 + n / 3 % 2 * 4;
        four_sizes(why);
        boot(0), often = 20;
        for (unsigned t = 0; t < 4; ++t) PART(1)[first + t] = four[why][t], PART(0)[first + t] = t ? four[why][t] : NONE;
        change(0, 1, 0), ticks(300);
        for (unsigned part = 1; part < 5; ++part) {
            change(part & 1u, 1 + n / 6 * 7, 0);
            for (unsigned k = 0; k < 300; ++k) {
                ticks(1);
                for (unsigned t = 1; t < 4; ++t) if (LIVE[first + t] != four[why][t]) fault("cut though both Parts name it", first + t, four[why][t]);
            }
            if (part & 1u ? dry() != 1u << first || !named(why, first, four[why][0]) : dry() || dl_modal_pending) fault("not the new one", first, dry());
        }
    }
    /* No new one is big enough here: T4's, which plays, goes. One slot dry, not two. */
    package(ECHO, 2400, 1), package(VERB, 2400, 1), package(PHASE, 300, 0), package(LOFI, 300, 0);
    boot(0);
    PART(0)[10] = PART(1)[10] = VERB, PART(0)[11] = PART(1)[11] = ECHO, PART(1)[8] = PHASE, PART(1)[9] = LOFI;
    change(0, 1, 0), ticks(300), change(1, 1, 0), ticks(300);
    if (dry() != 1u << 11 || !named(2, 11, ECHO)) fault("not one big one for two small ones", dl_refusal[1], dl_refusal[2]);
    /* T3's goes, and stays the dry one beside a new one on T4, without a second box. Then only T1's leaving is enough: T3's plays. */
    package(VERB, 2600, 1), package(LOFI, 4700, 0), package(PHASE, 400, 0);
    boot(0);
    PART(1)[9] = ECHO, PART(1)[10] = PART(2)[10] = PART(3)[10] = VERB, PART(2)[11] = PART(3)[8] = LOFI, PART(3)[9] = PHASE;
    change(1, 1, 0), ticks(300);
    if (dry() != 1u << 10 || !named(2, 10, VERB)) fault("not the last one", dl_refusal[1], dl_refusal[2]);
    change(2, 1, 0), ticks(300);
    if (dry() != 1u << 10 || dl_modal_pending) fault("another one instead of the dry one", dl_refusal[1], dl_refusal[2]);
    change(3, 1, 0), ticks(300);
    if (dry() != 1u << 8 || !named(2, 8, LOFI)) fault("the dry one goes though that is not enough", dl_refusal[1], dl_refusal[2]);
    /* Stock's effects never go, though the set would fit without T4's too. */
    package(VERB, 2300, 1);
    boot(0);
    PART(1)[8] = ECHO, PART(1)[9] = VERB, PART(1)[11] = PLATE;
    change(1, 1, 0), ticks(300);
    if (dry() != 1u << 9 || !named(2, 9, VERB)) fault("a stock effect goes", dl_refusal[1], dl_refusal[2]);
    /* Both cores are short of DSP time: each goes on without its own one that is big enough, and the box names the first. */
    package(ECHO, 600, 1), package(VERB, 600, 1), dl_catalog[ECHO].cycles = dl_catalog[VERB].cycles = 1800;
    for (unsigned n = 0; n < 2; ++n) {
        boot(0);
        for (unsigned i = 8; i < 16; i += 4) PART(1)[i + 1] = ECHO, PART(1)[i + 2 + n] = VERB, PART(1)[i + 3 - n] = PHASE;
        change(1, 1, 0), ticks(300);
        if (dry() != 0x4400u << n || !named(1, 10 + n, VERB)) fault("not one on each core", dl_refusal[1], dl_refusal[2]);
    }
}
/* Two Parts that fit, not both at once: chosen in turn on the panel, each plays whole and without a box. */
static void in_turn(void)
{
    package(ECHO, 1500, 1), package(VERB, 1500, 1), package(LOFI, 1500, 0), package(PHASE, 1900, 0);
    for (unsigned n = 0; n < 40; ++n) {
        boot(0), often = 20, PLAYING = n & 1u;
        PART(0)[8] = ECHO, PART(0)[9] = LOFI, PART(0)[10] = PLATE, PART(0)[12] = VERB, PART(0)[13] = PHASE;
        PART(1)[9] = VERB, PART(1)[11] = PHASE, PART(1)[14] = LOFI, PART(1)[15] = ECHO;
        change(0, 1, 0), ticks(n % 5 * 60);
        for (unsigned part = 1; part < 7; ++part)
            if (!panel_part(part & 1u) || dry() || dl_modal_pending) fault("a Part that fits is cut or raises a box", dl_refusal[1], dl_refusal[2]), dl_modal_pending = 0;
    }
}
/* A core's code fits by size, but no hole takes T2's new one beside what plays, and packing cannot run. That one stays dry, not
 * T5's too, whose code has to be loaded as well, and NONE can be picked. */
static void no_hole(void)
{
    package(ECHO, 1500, 1), package(VERB, 1500, 1), package(LOFI, 1500, 0), package(PHASE, 1900, 0);
    boot(0);
    PART(0)[8] = PART(1)[8] = ECHO, PART(0)[9] = VERB, PART(1)[9] = PHASE, PART(0)[10] = PART(1)[10] = LOFI;
    PART(0)[12] = ECHO, PART(0)[13] = VERB, PART(0)[14] = LOFI, PART(1)[12] = WIDE;
    change(0, 1, 0), ticks(300);
    if (dl_bound(0, WIDE)) fault("its code is loaded already", 12, WIDE);
    change(1, 1, 0), ticks(300);
    if (dry() != 1u << 9 || !named(2, 9, PHASE)) fault("not only the one without a hole", dl_refusal[1], dl_refusal[2]);
    if (!panel(12, NONE)) fault("NONE refused", 12, NONE);
    if (!panel(10, NONE) || dry()) fault("no room though its neighbour left", 9, PHASE);
}
/* Random banks and Part changes while playing, interrupts at random points of the tick, some tracks without a trig. */
static void random_bank(unsigned r)
{
    static const uint8_t one[] = {FILTER, FILTER, EQ, NONE, FLANGER, FLANGER, WIDE}, two[] = {DELAY, NONE, NONE, ECHO, VERB, PHASE, LOFI, PLATE, SPRING, WIDE, WIDE, REVIEWED};
    boot(r & 1u ? MW_DSP_SIDECHAIN : 0);
    for (unsigned n = 0; n < 4; ++n) for (unsigned i = 0; i < 8; ++i) PART(n)[i] = one[rnd(sizeof one)], PART(n)[8 + i] = two[rnd(sizeof two)];
    change(0, 1, 0), often = 1 + rnd(40);
    settle_down();
}
static void parts_of_a_bank(unsigned rounds)
{
    unsigned fit = 0, changes = 0;
    for (unsigned r = 0; r < rounds; ++r) {
        random_bank(r);
        for (unsigned q = 0; q < 8; ++q, ++changes) {
            picks = r % 3u ? 0 : 1 + rnd(20);
            change(rnd(4), 1 + rnd(60), rnd(4) ? 0 : rnd(256));
            if (!rnd(3)) { /* and another one soon after, once a tick saw the first */
                do ticks(1 + rnd(5)); while (seen_part != low[3]);
                change(rnd(4), 1 + rnd(20), rnd(256));
            }
            if (picks) ticks(60), picks = 0;
            if (!rnd(4)) set_busy = 1, ticks(rnd(12)), set_busy = 0, dl_residency_nudge(); /* a sync */
            fit += settle_down();
            /* A Part reload writes all 16 ids again, a dry slot's too, and nothing announces it. */
            for (unsigned i = 0; i < 16; ++i) LIVE[i] = PART(low[3])[i], at();
            ticks(rnd(20));
        }
    }
    printf("%u Part changes, %u of them to a Part that fits, %u slots left out there\n", changes, fit, left_out);
    if (left_out > changes / 500) fault("too many slots left out", 0, 0);
}
/* The same with picks in between, each planned while the last one, a Part change or its first trigs are in the works. Two
 * rounds of three with nothing but readers, whose blocks move all the time, and everything a few frames apart. */
static void storm(unsigned rounds)
{
    static const uint8_t readers[] = {NONE, DELAY, ECHO, VERB, PLATE, SPRING, WIDE, REVIEWED};
    for (unsigned r = 0; r < rounds; ++r) {
        unsigned dense = r % 3u;
        paged = r / 6u & 1u;
        random_bank(r);
        if (dense) {
            boot(0);
            for (unsigned n = 0; n < 4; ++n) for (unsigned t = 0; t < 8; ++t) PART(n)[8 + t] = t % 4u < 3u ? readers[rnd(sizeof readers)] : NONE;
            change(0, 1, 0), settle_down(), often = 1 + rnd(12), apart = 2 + rnd(4);
        }
        lossy = rnd(2) ? 0 : 2 + rnd(20);
        for (unsigned q = 0; q < 60; ++q) {
            if (seen_part == low[3] && !rnd(dense ? 2 : 4)) change(rnd(4), 1 + rnd(dense ? 3 : 12), rnd(4) ? 0 : rnd(256));
            picks = rnd(3), ticks(dense ? 1 : 1 + rnd(5));
        }
        apart = 7, picks = lossy = 0, settle_down();
    }
    paged = 0;
}
/* One interrupt at each point of the ticks after a Part change in turn, with track 2's trig in it: between what the tick
 * read, judged and wrote. Track 1 has no trig, so the tick starts its effect, on the block track 2's entry names too (odd
 * kinds) or on its own. The later kinds have another task's effect for track 1 there instead: the tick must not undo it. */
static void races(void)
{
    static const uint8_t before[6][2] = {{VERB, NONE}, {WIDE, ECHO}, {SPRING, PLATE}, {VERB, VERB}, {NONE, NONE}, {PLATE, WIDE}};
    unsigned points = 0;
    for (unsigned kind = 0; kind < 12; ++kind) for (unsigned point = 1, more = 1; more; ++point) {
        random_state = kind + 1;
        boot(0);
        for (unsigned t = 0; t < 2; ++t) PART(0)[8 + t] = before[kind % 6][t], PART(2)[8 + t] = t ? VERB : WIDE;
        for (unsigned n = 0; n < 3; ++n) PART(n)[10] = SPRING;
        change(0, 1, 0), ticks(120), change(1, 1, 0), ticks(120);
        unsigned n = 0;
        while (dl_buffers_in_use() >> (12u + n) & 1u) ++n;      /* core 1's FX2 blocks */
        if (kind & 1u) for (unsigned e = 1; e < 4; e += 2) buffers.table[1][e] = buffers.want[1][e] = dsp_table[1][e] = dl_buffers_base(1, 1, n);
        low[3] = 2, due[1] = 1, other = kind < 6 ? 0 : PHASE;
        reached = 0, fire = point;
        for (unsigned k = 0; k < 3; ++k) lone_tick();
        more = reached >= fire, points += more, fire = other = 0;
        settle_down();
    }
    printf("%u points\n", points);
    if (points < 400) fault("the ticks have too few points", 0, 0);
}
/* The table the interrupt reads says what the walk says, for random sets, and is taken again only when one changed. */
static void table(void)
{
    boot(0);
    unsigned taken = 0;
    for (unsigned r = 0; r < 3000; ++r) {
        unsigned what = rnd(6);
        if (what == 0) { claims = rnd(5), epoch += 2; for (unsigned n = 0; n < claims; ++n) claim[n] = (struct mw_hook_span){rnd(3) ? rnd(0xc000u) : 0x30000u + rnd(0xf000u), 1 + rnd(4096), (uint8_t)rnd(2), rnd(4) ? MW_HOOK_Y : MW_HOOK_X}; }
        if (what == 1) held = rnd(16) & MW_DSP_FEATURES;
        if (what == 2) { reviewed[REVIEWED + 0] = rnd(2) ? 15870u : 1u + rnd(3072); dl_catalog[VERB + rnd(2)].buffer = (uint8_t)rnd(3); dl_residency_nudge(); } /* handles moved */
        if (what == 3) { set_busy = 1, held = rnd(2), epoch += 2; lone_tick(); set_busy = 0; }     /* a sync: the last table stands */
        if (what == 4) { ++epoch; lone_tick(); ++epoch; }
        unsigned was = walks;
        lone_tick();
        taken += walks != was;
        if (what == 5 && walks != was) fault("taken again though nothing changed", 0, 0);
        was = walks;
        judge_by();
        for (unsigned p = 0; p < DL_PACKAGES; ++p) for (unsigned i = 0; i < 16; i += 4) for (unsigned n = 0; n < 4; ++n)
            if (dl_catalog[p].buffer && (dl_catalog[p].slots >> (i >> 3) & 1u) && (OPEN(i, p) >> n & 1u) != open_now[dl_buffers_core(i)][i >> 3][n][p]) fault("the table differs from the walk", i, p);
    }
    printf("taken %u times\n", taken);
}
int main(int argc, char **argv)
{
    const char *mode = argc > 1 ? argv[1] : "";
    dl_catalog[NONE] = dl_catalog[DELAY] = (struct dl_package){.alignment = 1, .slots = 3, .resident = 1, .qualified = 1};
    package(FILTER, 200, 0), package(EQ, 200, 0), package(FLANGER, 150, 1), package(PLATE, 500, 1), package(SPRING, 600, 1);
    package(ECHO, 700, 1), package(VERB, 700, 1), package(PHASE, 300, 0), package(LOFI, 600, 0), package(WIDE, 600, 2), package(REVIEWED, 500, 1);
    reviewed[REVIEWED] = 15870u;
    if (!strcmp(mode, "blocks")) blocks();
    else if (!strcmp(mode, "home")) home_blocks();
    else if (!strcmp(mode, "box")) one_box();
    else if (!strcmp(mode, "full")) one_too_many();
    else if (!strcmp(mode, "order")) who_gives_way();
    else if (!strcmp(mode, "hole")) no_hole();
    else if (!strcmp(mode, "turn")) in_turn();
    else if (!strcmp(mode, "back")) back_again();
    else if (!strcmp(mode, "unseen")) unseen();
    else if (!strcmp(mode, "no_tick")) no_tick();
    else if (!strcmp(mode, "one")) one_by_one();
    else if (!strcmp(mode, "parts")) parts_of_a_bank(argc > 2 ? (unsigned)atoi(argv[2]) : 400);
    else if (!strcmp(mode, "storm")) storm(argc > 2 ? (unsigned)atoi(argv[2]) : 4000);
    else if (!strcmp(mode, "races")) races();
    else if (!strcmp(mode, "table")) table();
    else return 2;
    if (elsewhere > refusals / 200) fault("the box names another slot than the pick's", 0, 0); /* a few were written since */
    for (unsigned n = 0; faults[n].count; ++n) printf("%s: %u, first T%u FX%u, effect %u\n", faults[n].what, faults[n].count, (faults[n].slot & 7u) + 1, faults[n].slot / 8u + 1, faults[n].id);
    return faults[0].count != 0;
}
'''


def core():
    spec = importlib.util.spec_from_file_location('effect_start_check_core', ELEK / 'build_core.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def generated(build, name):
    """The loader source `name` as build_core.py writes it for the released base."""
    def apply(tables, text):
        for table in tables:
            for old, new in table.get(name, ()):
                assert text.count(old) == 1, (name, old[:70])
                text = text.replace(old, new)
        return text
    text = reference = (build.DYNLOAD / name).read_text()
    text = apply((build.DSP_EDITS, build.WIDTH_EDITS), text)
    if name == 'buffers.c':
        text = resident_placement.buffers(text)
    elif name == 'manager.c':
        text = resident_engines.manager(resident_journal.manager(resident_placement.manager(text)))
    elif name == 'transfer.h':
        text = resident_driver.transport_header(text)
    text = apply((build.REFUSAL_EDITS, build.PART_FOLLOW_EDITS, build.SHARED_BUFFER_EDITS, build.START_CHECK_EDITS, build.SHED_EDITS), text)
    if name == 'allocator.c':
        text = resident_engines.allocator(text)
    elif name == 'manager.c':
        text = zero_state.unit(name, resident_engines.refusal(text), reference)
    return text


def on_host(text):
    """Fixed addresses into the test's memory (M), the hook's entry out, and interrupts inside the tick (AT)."""
    text = re.sub(r'(\((?:const )?volatile uint(?:8|16|32)_t \*\))(0x[0-9a-f]{8}u)', r'\1M(\2)', text)
    text = re.sub(r'(\((?:const )?volatile uint(?:8|16|32)_t \*\))\(uintptr_t\)\(', r'\1M(', text)
    text, entries = re.subn(r'__asm__\("\.text\\n\.globl dl_start_gate_entry.*?"\);\n', '', text, flags=re.S)
    assert entries == 1
    for point, with_interrupt, count in (('seen=gate_seen();', 'seen=gate_seen(); at();', 2),
                                         ('            running(now);', '            running(now); at();', 1),
                                         ('g=gated[i],p=ids[i]', 'g=gated[i],p=(at(),ids[i])', 2),
                                         ('phase=6;', 'phase=6; at();', 2)):
        assert text.count(point) == count, point
        text = text.replace(point, with_interrupt)
    return text


@unittest.skipIf(shutil.which('cc') is None, 'needs a C compiler')
class EffectStartCheck(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.build = core()
        cls.temp = tempfile.TemporaryDirectory()
        out = Path(cls.temp.name)
        for name in ('allocator.c', 'allocator.h', 'buffers.c', 'buffers.h', 'manager.c', 'selection.h', 'transfer.h', 'publication.h'):
            text = generated(cls.build, name)
            (out / name).write_text(on_host(text) if name == 'manager.c' else text)
        (out / 'main.c').write_text(HARNESS)
        (out / 'selection.c').write_text('#define DL_NATIVE_TEST\n' + generated(cls.build, 'selection.c'))
        loader = ROOT / 'sdk/runtime/loader'
        run = subprocess.run(['cc', '-std=gnu11', '-O1', *SANITIZE, '-DMODWERK_FX_IDS=128u', '-DMODWERK_DSP_ALLOWANCE0=3120',
                              '-DMODWERK_DSP_ALLOWANCE1=3565', '-DMODWERK_RESIDENT_STOCK_HOOKS', '-DMODWERK_RESIDENT_ON_DEMAND', '-I', str(out),
                              '-I', str(ADAPTER / 'resident-runtime'), '-I', str(ADAPTER / 'controller-policy'), '-I', str(ELEK), '-I', str(loader),
                              '-I', str(ROOT / 'sdk/runtime/upload'), str(out / 'main.c'), str(out / 'allocator.c'), str(out / 'buffers.c'), str(out / 'selection.c'),
                              str(ADAPTER / 'resident-runtime/stock_hook_resources.c'), '-o', str(out / 'start_check')], capture_output=True, text=True)
        if run.returncode:
            raise AssertionError(run.stderr)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def run_mode(self, *mode):
        run = subprocess.run([str(Path(self.temp.name) / 'start_check'), *mode], capture_output=True, text=True, timeout=900)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)

    def test_two_new_effects_never_start_in_one_block(self):
        self.run_mode('blocks')

    def test_no_effect_starts_on_mailbox_loader_code_or_key_signal(self):
        self.run_mode('home')

    def test_random_part_changes(self):
        self.run_mode('parts')

    def test_a_part_with_one_effect_too_many_says_so_once(self):
        self.run_mode('box')

    def test_the_part_before_an_abandoned_pick_plays_again(self):
        self.run_mode('back')

    def test_one_effect_too_many_leaves_one_slot_dry_and_names_it(self):
        self.run_mode('full')

    def test_a_new_effect_gives_way_before_one_that_plays_on(self):
        self.run_mode('order')

    def test_an_effect_no_hole_takes_leaves_one_slot_dry(self):
        self.run_mode('hole')

    def test_parts_that_fit_play_whole_when_chosen_on_the_panel(self):
        self.run_mode('turn')

    def test_random_picks_during_part_changes(self):
        self.run_mode('storm')

    def test_a_write_the_dsp_never_sees(self):
        self.run_mode('unseen')

    def test_an_effect_is_back_after_none_without_a_tick(self):
        self.run_mode('no_tick')

    def test_module_effects_start_one_a_frame(self):
        self.run_mode('one')

    def test_a_trig_at_every_point_of_the_tick(self):
        self.run_mode('races')

    def test_the_interrupts_table_is_the_walk(self):
        self.run_mode('table')

    def test_the_check_comes_right_before_the_call_it_displaces(self):
        """The site gets a jmp, so its entry packs the frame itself and jumps on. The guard is the SHA-256 of `jsr 0x40004bd4`."""
        address, length, guard, label = next(row for row in self.build.DYNLOAD_HOOKS if row[3] == 'dl_start_gate_entry')
        entry = generated(self.build, 'manager.c').split('.globl %s' % label)[1].split('");')[0]
        self.assertTrue(entry.endswith(r'\tjsr dl_start_gate\n\tjsr 0x40004bd4\n\tjmp %#x\n' % (address + length)), entry)
        self.assertEqual(hashlib.sha256(b'\x4e\xb9' + (0x40004bd4).to_bytes(4, 'big')).hexdigest(), guard)


def late_transfer(state, done, waiting):
    """status.s's mw_delay_done on these three words: (where it goes, 0x46104d3a afterwards, what it counted)."""
    text = (ELEK / 'status.s').read_text().split('\nmw_delay_done:\n')[1].split('.bss')[0]
    lines, labels = [], {}
    for line in text.splitlines():
        label, code = re.match(r'(?:(\d+):)?\s*([^|]*)', line).groups()
        labels.update({label + 'f': len(lines)} if label else {})
        lines += [code.split()] if code.strip() else []
    memory = {'0x46104d3e': state, '0x46104d3a': 1, '0xfc04501e': 0x80 if done else 0x02, '0xfc044026': int(waiting), 'mw_delay_late': 0}
    d, at, zero, minus = {}, 0, False, False
    while True:
        op, args = lines[at][0], lines[at][1].split(',')
        at += 1
        if op == 'jmp':
            return args[0], memory['0x46104d3a'], memory['mw_delay_late']
        elif op in ('move.l', 'move.w') and args[0] in memory: d[args[1]] = memory[args[0]]
        elif op == 'move.l': memory[args[1]] = d[args[0]]
        elif op == 'moveq': d[args[1]] = int(args[0][1:])
        elif op == 'addq.l': memory[args[1]] += int(args[0][1:])
        elif op == 'cmp.l': zero = d[args[0]] == d[args[1]]
        elif op == 'tst.b': zero, minus = not d[args[0]] & 0xff, bool(d[args[0]] & 0x80)
        elif op == 'btst': zero = not d[args[1]] >> int(args[0][1:]) & 1
        elif op in ('bne.s', 'beq.s', 'bpl.s'):
            if {'bne.s': not zero, 'beq.s': zero, 'bpl.s': not minus}[op]: at = labels[args[0]]
        else: raise AssertionError(op)


class DelayChain(unittest.TestCase):
    """0x40004b1a, right after the delay routine: who starts state 6. For a late transfer nobody did, and the chain stuck."""
    LEAVE, START = '0x40004bc8', '0x40004b44'

    def test_a_transfer_that_is_over_goes_on_as_in_stock(self):
        self.assertEqual(late_transfer(6, done=True, waiting=False), (self.START, 1, 0))
        for state in (0, 5, 7):
            self.assertEqual(late_transfer(state, done=True, waiting=False), (self.LEAVE, 1, 0))

    def test_a_late_one_is_left_to_its_interrupt_and_counted(self):
        for done, waiting in ((False, False), (True, True)):
            self.assertEqual(late_transfer(6, done, waiting), (self.LEAVE, 3, 1))


if __name__ == '__main__':
    unittest.main()
