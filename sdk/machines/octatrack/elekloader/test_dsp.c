/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of the DSP effect glue (cc -DMODWERK_HOST -DMODWERK_DSP_ALLOWANCE0=3120 -DMODWERK_DSP_ALLOWANCE1=3565
 * -DMODWERK_DSP_RESERVE=342):
 * admission against the arena, the instance block, cycles, free ids and
 * effects in use, and the catalog the DSP manager reads. */
#define MODWERK_RUNTIME_SETS
#include "sha256.c"
volatile uint32_t modwerk_flash_refusal, modwerk_flash_quiesced; /* flash.c, not linked here */
static int usb_disk; int modwerk_machine_usb_disk(void) { return usb_disk; } /* runtime.c, not linked here */
/* The DSP host port for port_words: the core selected, the time, and what a core's status reads (dead: it never moves). */
static volatile uint8_t port_core;
static uint32_t port_time, port_step = 40, port_read_at[4];
static unsigned port_reads, port_dead = 2;
static uint32_t port_timer(void) { return port_time += port_step; }
static uint16_t port_status(void)
{
    port_read_at[port_reads++ & 3u] = port_time;
    return (uint16_t)(port_core << 8 | (port_core != port_dead && port_time > 6000u ? 6u : 9u));
}
#define DSP_SELECT port_core
#define HOST_ISR port_status()
#define FRAME_TIMER port_timer()
#include "dsp.c"
#include "fxmap.c"
#include <stdio.h>
#include <string.h>
const struct fx_legacy modwerk_fx_legacy[] = {{0x873d83ccu, 27, "E-Verb"}};
int modwerk_fxpage_build(unsigned id, uint8_t *recipe, uint32_t bytes, unsigned slots) { (void)id; (void)recipe; (void)bytes; (void)slots; return 1; }
static int restoring; /* loader.c's: 1 while a restore switches */
int modwerk_runtime_restoring(void) { return restoring; }
static int switching = 1; /* loader.c's: 0 while a set is only prepared */
int modwerk_runtime_switching(void) { return switching; }
void modwerk_fxpage_drop(unsigned id) { (void)id; }
/* Legacy tests have no production owner/journal authority. */
int modwerk_runtime_owner_snapshot(const uint8_t *p,struct runtime_owner *o) { (void)p;(void)o;return 0; }
int modwerk_runtime_owner_valid(const struct runtime_owner *o) { (void)o;return 0; }
int modwerk_runtime_owner_canonical(const struct runtime_owner *o,uintptr_t *a) { (void)o;(void)a;return 0; }
const struct runtime_module *modwerk_runtime_module(unsigned p) { (void)p;return 0; }
void modwerk_runtime_journal_snapshot(struct runtime_journal_progress *p) { *p=(struct runtime_journal_progress){0}; }
int modwerk_fxpage_validate(unsigned i,const uint8_t *p,uint32_t n,unsigned s) { (void)i;(void)p;(void)n;(void)s;return 0; }
int modwerk_fxpage_current(unsigned i,const uint8_t *p,uint32_t n,unsigned s) { (void)i;(void)p;(void)n;(void)s;return 0; }
int modwerk_fxpage_commit_checked(unsigned i,uint8_t *p,uint32_t n,unsigned s) { (void)i;(void)p;(void)n;(void)s;return 0; }
const uint32_t modwerk_fx_legacy_count = 1;
static char written[256];
/* loader.c reserves handles for all other rows from prepare through publish and Undo. */
static uint32_t moved_module, moved_generation;
static unsigned moved_from, moved_to;
void modwerk_runtime_effect_moved(uint32_t module, uint32_t generation, unsigned from, unsigned to)
{
    moved_module = module; moved_generation = generation; moved_from = from; moved_to = to;
}
static uint32_t reserved[MODWERK_FX_IDS];
int modwerk_runtime_handle_reserved(uint32_t module, unsigned handle)
{
    return reserved[handle] && reserved[handle] != module;
}
static int capture(uint32_t file, const void *data, unsigned length)
{
    (void)file;
    strncat(written, (const char *)data, length);
    return 1;
}

static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
/* The compaction planner: the moves it plans, applied, until it has none; every copy clear of live code. */
static unsigned seed = 2026;
static unsigned rnd(void) { seed = seed * 1103515245u + 12345u; return seed >> 16; }
static void by_address(unsigned *at, unsigned *n, unsigned *align, unsigned k)
{
    for (unsigned i = 1; i < k; ++i)
        for (unsigned j = i; j && at[j - 1] > at[j]; --j) {
            unsigned t = at[j]; at[j] = at[j - 1], at[j - 1] = t;
            t = n[j], n[j] = n[j - 1], n[j - 1] = t;
            t = align[j], align[j] = align[j - 1], align[j - 1] = t;
        }
}
static unsigned pack(unsigned *at, unsigned *n, unsigned *align, unsigned k, unsigned cap) /* the moves it took */
{
    unsigned moves = 0, which, to;
    for (; moves < 64u && modwerk_compact_plan(at, n, align, k, cap, &which, &to); ++moves) {
        CHECK(to + n[which] <= cap && !(to & (align[which] - 1u)));
        for (unsigned q = 0; q < k; ++q) CHECK(to >= at[q] + n[q] || to + n[which] <= at[q]); /* never over live code */
        at[which] = to, by_address(at, n, align, k);
    }
    return moves;
}
static int fits(const unsigned *at, const unsigned *n, unsigned k, unsigned to, unsigned size)
{
    for (unsigned q = 0; q < k; ++q) if (to < at[q] + n[q] && to + size > at[q]) return 0;
    return 1;
}
static void planner(void)
{
    /* Random layouts, blocks anywhere. */
    unsigned roomy = 0, roomy_packed = 0, tight = 0, tight_packed = 0, most = 0;
    for (unsigned trial = 0; trial < 20000u; ++trial) {
        unsigned at[32], n[32], align[32], k = 0, cap = 5075u, pos = 0, used = 0, largest = 0, want = 2u + rnd() % 9u;
        while (k < want) {
            unsigned size = 100u + rnd() % 1600u, gap = rnd() % 3u ? 0 : rnd() % 900u;
            if (pos + gap + size > cap) break;
            at[k] = pos + gap, n[k] = size, align[k] = rnd() % 4u ? 1u : 4u, at[k] &= ~(align[k] - 1u);
            if (k && at[k] < at[k - 1] + n[k - 1]) at[k] = (at[k - 1] + n[k - 1] + align[k] - 1u) & ~(align[k] - 1u);
            if (at[k] + size > cap) break;
            pos = at[k] + size, used += size, largest = size > largest ? size : largest, ++k;
        }
        unsigned moves = pack(at, n, align, k, cap), packed = !modwerk_compact_left(at, n, align, k, cap);
        most = moves > most ? moves : most;
        if (cap - used >= 2u * largest) ++roomy, roomy_packed += packed; else ++tight, tight_packed += packed;
    }
    printf("compaction planner: %u/%u roomy random layouts packed, %u/%u tight ones, at most %u moves\n", roomy_packed, roomy, tight_packed, tight, most);
    CHECK(roomy_packed * 100u >= roomy * 99u && most <= 32u);
    /* Churn as on the unit: blocks come and go, placed as the allocator does (build_core.py: a quarter of the arena or
     * more as high as it fits, the rest as low), and the planner packs after each step. A placement refused although
     * the free words would hold it is what a hole costs. */
    unsigned at[32], n[32], align[32], k = 0, cap = 5075u, steps = 0, adds = 0, refused = 0, split = 0, left_over = 0;
    most = 0;
    for (unsigned step = 0; step < 200000u; ++step) {
        if (k && (k == 8u || rnd() % 2u)) { /* one comes off */
            unsigned r = rnd() % k;
            for (unsigned i = r; i + 1u < k; ++i) at[i] = at[i + 1], n[i] = n[i + 1], align[i] = align[i + 1];
            --k;
        } else { /* one goes on: most 200-800 words, some up to 1,200, a few big */
            unsigned size = rnd() % 10u < 7u ? 200u + rnd() % 600u : rnd() % 3u ? 800u + rnd() % 400u : 1269u + rnd() % 450u;
            unsigned a = rnd() % 4u ? 1u : 4u, free = cap, to = 0, found = 0;
            for (unsigned q = 0; q < k; ++q) free -= n[q];
            if (size * 4u >= cap) {
                for (unsigned t = (cap - size) & ~(a - 1u);; t -= a) { if (fits(at, n, k, t, size)) { to = t, found = 1; break; } if (t < a) break; }
            } else {
                for (unsigned t = 0; t + size <= cap; t += a) if (fits(at, n, k, t, size)) { to = t, found = 1; break; }
            }
            ++adds;
            if (!found) { refused += free >= size + 3u; continue; } /* 3: alignment */
            at[k] = to, n[k] = size, align[k] = a, ++k, by_address(at, n, align, k);
        }
        unsigned moves = pack(at, n, align, k, cap), left = modwerk_compact_left(at, n, align, k, cap);
        most = moves > most ? moves : most, ++steps;
        if (left) ++split, left_over = left > left_over ? left : left_over;
    }
    printf("compaction churn: %u steps, %u placements, %u refused with the words free; %u steps left free words split "
           "(at most %u outside the largest run), at most %u moves\n", steps, adds, refused, split, left_over, most);
    CHECK(most <= 32u);
}
#if MODWERK_FX_IDS > 32
/* a handle past 32 too, and 29, which Euclid's pinned package names: a newcomer takes 40 before it (#3058) */
const fx_set modwerk_fx_modules = {{1u << 26 | 1u << 27 | 1u << 29, 1u << (40 - 32)}};
#else
const fx_set modwerk_fx_modules = {{1u << 26 | 1u << 27}};
#endif
/* identity.c's catalog: SPRING REV (21) a stock package loaded on demand, every other id what stock runs. */
#define STOCK4 STOCK, STOCK, STOCK, STOCK
struct dl_package dl_catalog[MODWERK_FX_IDS] = {STOCK4, STOCK4, STOCK4, STOCK4, STOCK4, STOCK, {1063, 1, 299, 2, 0, 1, 1}, STOCK, STOCK, STOCK4, STOCK4};
struct code dl_codes[2][MODWERK_FX_IDS];
const uint16_t modwerk_dsp_arena[2] = {2320, 2300};
static int idle = 1;
int dl_publication_idle(void) { return idle; }
static uint32_t slot_cycles[16]; /* manager.c: no slot holds anything dearer than the stock reserve */
volatile uint32_t dl_residency_words[2]; /* manager.c: each core's resident code words */
uint32_t dl_slot_cycles(unsigned i) { return slot_cycles[i]; }
/* The source stage: per-voice and per-engine prices before the FX slots, any module, fail closed. */
static void sources(void)
{
    const uint32_t a = 0xab, b = 0xbb; /* two machine modules' runtime ids */
    uint8_t live[16], *had_bank = modwerk_test_bank;
    const uint32_t dj = dl_catalog[13].cycles;
    memcpy(live, modwerk_test_live_fx, 16);
    modwerk_test_bank = 0, dl_catalog[13].cycles = MODWERK_DSP_RESERVE; /* no project: what the tracks run counts */
    for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = 13; /* DJ EQ, the dearest stock effect, everywhere */
    /* Core 0 (tracks 5-8) keeps 3120 - 8 x 342 = 384 cycles; core 1 (tracks 1-4) 3565 - 2736 = 829. */
    CHECK(modwerk_dsp_source_claim(4, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_CYCLES); /* 720 + 6 > 384 */
    { unsigned rc; uint32_t ra; modwerk_dsp_source_refusal(&rc, &ra); CHECK(rc == 0 && ra == 726); } /* what the box shows */
    CHECK(modwerk_dsp_source_charge(0) == 0 && modwerk_dsp_source_charge(1) == 0);
    CHECK(modwerk_dsp_source_claim(0, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_OK);     /* 726 <= 829 */
    CHECK(modwerk_dsp_source_charge(1) == 726 && modwerk_dsp_source_charge(0) == 0);
    CHECK(modwerk_dsp_source_claim(1, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_CYCLES); /* a second voice: 1446 */
    CHECK(modwerk_dsp_source_claim(0, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_OK && modwerk_dsp_source_charge(1) == 726); /* same voice again */
    CHECK(modwerk_dsp_source_claim(1, b, 50, 10, RUNTIME_HARDWARE) == RUNTIME_OK);   /* another module's own engine */
    CHECK(modwerk_dsp_source_charge(1) == 726 + 60);
    CHECK(modwerk_dsp_source_claim(1, a, 50, 0, RUNTIME_HARDWARE) == RUNTIME_OK);    /* a takes track 2 from b; b's engine stays */
    CHECK(modwerk_dsp_source_charge(1) == 726 + 50 + 10);
    slot_cycles[0] = MODWERK_DSP_RESERVE + 20u; /* a module FX on track 1 (core 1) committed meanwhile */
    CHECK(modwerk_dsp_source_claim(2, b, 0, 10, RUNTIME_HARDWARE) == RUNTIME_OK);     /* 2756 + 786 */
    CHECK(modwerk_dsp_source_claim(3, b, 30, 10, RUNTIME_HARDWARE) == RUNTIME_CYCLES); /* 2756 + 786 + 30 > 3565 */
    CHECK(modwerk_dsp_source_charge(1) == 786);                                      /* nothing changed on refusal */
    slot_cycles[0] = 0;
    modwerk_dsp_source_release(0);
    CHECK(modwerk_dsp_source_charge(1) == 786 - 720);                                 /* its engine stays while on */
    modwerk_dsp_source_engine_off(a);
    CHECK(modwerk_dsp_source_charge(1) == 10);                                         /* a's track 2 voice and engine gone */
    modwerk_dsp_source_engine_off(b);
    CHECK(modwerk_dsp_source_charge(1) == 0);
    for (uint32_t m = 1; m <= SOURCE_ENGINES; ++m) CHECK(modwerk_dsp_source_claim(m & 1u ? 5 : 6, m, 0, 0, RUNTIME_HARDWARE) == RUNTIME_OK);
    CHECK(modwerk_dsp_source_claim(7, 99, 0, 0, RUNTIME_HARDWARE) == RUNTIME_FULL);    /* every engine entry on core 0 held */
    for (uint32_t m = 1; m <= SOURCE_ENGINES; ++m) modwerk_dsp_source_engine_off(m);
    CHECK(modwerk_dsp_source_claim(8, a, 1, 1, RUNTIME_HARDWARE) == RUNTIME_MALFORMED);
    CHECK(modwerk_dsp_source_claim(0, 0, 1, 1, RUNTIME_HARDWARE) == RUNTIME_MALFORMED);
    CHECK(modwerk_dsp_source_claim(0, a, 0x10000u, 1, RUNTIME_HARDWARE) == RUNTIME_MALFORMED);
    CHECK(modwerk_dsp_source_claim(0, a, 1, 1, 0) == RUNTIME_MALFORMED);
    CHECK(modwerk_dsp_source_claim(0, a, 1, 1, RUNTIME_HARDWARE + 1) == RUNTIME_MALFORMED);
    CHECK(modwerk_dsp_source_charge(0) == 0 && modwerk_dsp_source_charge(1) == 0 && modwerk_dsp_source_charge(2) == 0);
    /* Voices book the slots as the bank uses them (#1542), not at the stock reserve: with nothing on core 0's slots,
     * four voices at 720 and one engine at 6 fit its 3120. */
    for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = (i & 7u) < 4u ? 13 : 0;
    for (unsigned t = 4; t < 8u; ++t) CHECK(modwerk_dsp_source_claim(t, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_OK);
    CHECK(modwerk_dsp_source_charge(0) == 4u * 720u + 6u);
    CHECK(modwerk_dsp_source_claim(0, b, 400, 0, RUNTIME_HARDWARE) == RUNTIME_OK);     /* core 1: 2736 + 400 */
    /* A bank load whose Part 1 names DJ EQ on both of T5's slots: 684 + 2886 > 3120. Before the allocator plans it,
     * core 0 drops voices from T8 down until the bank fits (2166 + 684); core 1, which fits, keeps its voice. */
    static uint8_t loaded[0x9504a + 4 * 6322];
    modwerk_test_bank = loaded, loaded[0x8ed80 + 4] = loaded[0x8ed80 + 12] = 13;
    uint8_t ids[16]; uint32_t least[16];
    memcpy(ids, loaded + 0x8ed80, 16);
    for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = ids[i];
    CHECK(!modwerk_dsp_slot_floors(ids, least) && least[4] == 342 && least[12] == 342); /* the bank is never refused */
    CHECK(modwerk_dsp_source_charge(0) == 3u * 720u + 6u && !source_owner[7] && source_owner[6] == a);
    CHECK(modwerk_dsp_source_charge(1) == 400);
    CHECK(modwerk_dsp_source_claim(7, a, 411, 3, RUNTIME_EXECUTED) == RUNTIME_CYCLES); /* T8 asks again: no room */
    /* A pick the bank does not name never takes a voice's room: DJ EQ on T6 FX1 is refused, the voices stay. */
    ids[5] = 13;
    CHECK(modwerk_dsp_slot_floors(ids, least) == 1u && modwerk_dsp_source_charge(0) == 3u * 720u + 6u);
    modwerk_dsp_source_engine_off(a), modwerk_dsp_source_engine_off(b);
    loaded[0x8ed80 + 4] = loaded[0x8ed80 + 12] = 0;
    modwerk_test_bank = had_bank, dl_catalog[13].cycles = dj, memcpy(modwerk_test_live_fx, live, 16);
}

/* All handles held: FULL; past 32 ids the fixture's third handle, 40, is still free and goes to the newcomer. */
static int full_or_40(const struct runtime_dsp *none, struct runtime_dsp t) /* a copy: admission writes the id it gives */
{
    int r = modwerk_machine_dsp_admit(none, &t);
    return MODWERK_FX_IDS > 32u ? r == RUNTIME_OK && t.id == 40 : r == RUNTIME_FULL;
}
#define FULL_OR_40(t) full_or_40(&none, (t))
/* machine_registry.c's map: `absent_machine` (0 none) at map entry 3, named Poly8; the current Part's T3 is its track. */
static uint32_t absent_machine;
int modwerk_machine_absent(unsigned k, uint32_t *module, char *name)
{
    if (k != 3u || !absent_machine) return 0;
    *module = absent_machine, memset(name, 0, 16), strcpy(name, "Poly8");
    return 1;
}
int modwerk_machine_track_absent(unsigned t, uint32_t *module, char *name) { return t == 2u && modwerk_machine_absent(3, module, name); }
void modwerk_machine_map_begin(void) {}
void modwerk_machine_map_stage(const uint8_t *sig, unsigned lo, unsigned hi, uint32_t module, const char *name)
{ (void)sig, (void)lo, (void)hi, (void)module, (void)name; }
void modwerk_machine_map_loaded(int ok) { (void)ok; }
int modwerk_machine_map_line(unsigned k, uint8_t *sig, unsigned *lo, unsigned *hi, uint32_t *module, char *name)
{ (void)k, (void)sig, (void)lo, (void)hi, (void)module, (void)name; return 0; }
/* modset.c's shelf: `dsp_off_module` is switched off on PROJ > MODWERK > MODULES. */
static uint32_t dsp_off_module;
int modwerk_modset_is_off(uint32_t module) { return module && module == dsp_off_module; }
/* One tick of the MISSING popup, as modwerk_dsp_tick makes it: the rebind's step, then the popup. */
static int popup(unsigned track, char *text) { return modwerk_dsp_missing_tick(rebind_tick(), track, text); }
/* One visit before the `follow_at`-th access to the map: a load in the follower, or the follower in a load. */
#define FOLLOW_TO (MODWERK_FX_IDS > 40u ? 40 : 27) /* far from 26: most of the load lies between */
static unsigned follow_at, follow_seen;
static int follow_load, follow_inside;
static void follow_project(void)
{
    char line[] = "#MODWERK_FX=27:0000004b:1:Ring SC";
    if (FOLLOW_TO == 40) line[12] = '4', line[13] = '0';
    modwerk_fxmap_begin(1); modwerk_fxmap_line(line, 0); modwerk_fxmap_loaded(0);
}
static void follow_visit(void)
{
    if (follow_inside || ++follow_seen != follow_at) return;
    follow_inside = 1;
    if (follow_load) follow_project(); else rebind_tick();
    follow_inside = 0;
}
int main(void)
{
    for (unsigned k = 32; k < MODWERK_FX_IDS; ++k) dl_catalog[k] = (struct dl_package)STOCK; /* identity.c's stubs */
    static const uint32_t words[3] = {1, 2, 3};
    static const uint16_t relocations[1] = {0};
    struct runtime_dsp none = {0};
    struct runtime_dsp fx = {.words=words,.relocations=relocations,.count=3,.relocation_count=1,.init=1,.proc=2,.cycles=244,.id=26,.slots=1,.kind=RUNTIME_MODELED,.state=70,.module=70,.layout=1,.name="Test FX"};
    { /* #2990: the first effect prefers an unused handle the project maps to the second.
       * Neither is live until both have been admitted. Publishing rechecks each choice. */
        struct runtime_dsp first = fx, second = fx;
        first.id = second.id = 27;
        second.module = 0x873d83ccu; /* E-Verb in the initial map */
        CHECK(modwerk_fxmap_handle(second.module) == 27);
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 27);
        reserved[27] = first.module;
        second.pinned = 1;
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_FULL);
        second.pinned = 0;
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 26);
        reserved[26] = second.module;
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 27);
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 26);
        reserved[26] = reserved[27] = 0;
        /* A Part actually using the mapped handle keeps it for the mapped effect. */
        modwerk_test_banks[0][0][0] = 27;
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 26);
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 27);
        modwerk_test_banks[0][0][0] = 0;

        /* A solo VCA160 trial followed by Undo leaves no live owner, but the project
         * remembers VCA160 at 27. Even E-Verb first can then hit the same collision. */
        first.id = second.id = 27;
        first.module = 0x9d09a861u;
        strcpy(first.name, "VCA160");
        strcpy(second.name, "E-Verb");
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 27);
        modwerk_machine_dsp_switch(&none, &first);
        modwerk_machine_dsp_switch(&first, &none);
        CHECK(!owner[27] && modwerk_fxmap_handle(first.module) == 27);
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 27);
        reserved[27] = second.module;
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 26);
        reserved[26] = first.module;
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 27);
        modwerk_machine_dsp_switch(&none, &second);
        CHECK(modwerk_machine_dsp_admit(&none, &first) == RUNTIME_OK && first.id == 26);
        modwerk_machine_dsp_switch(&second, &none);
        reserved[26] = reserved[27] = 0;
    }
    CHECK(modwerk_machine_dsp_admit(&none, &none) == RUNTIME_OK && modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK);
    /* The effect id is a handle: the preferred one when it is a free module id, else the lowest free module id. */
    fx.id = 27; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK && fx.id == 27);
    fx.id = 21; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK && fx.id == 26); /* a stock effect's id */
    fx.id = MODWERK_FX_IDS + 8; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK && fx.id == 26); /* past the ids */
    fx.id = 26;
    /* The smaller core's arena, the instance block, a known cycle figure within the allowance. */
    fx.count = 2301; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_MEMORY);
    fx.count = 2300; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK);
    fx.count = 3; fx.state = 133; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_MEMORY);
    fx.state = 70; fx.buffer = 3073; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_MEMORY); /* FX1's 3K block */
    fx.slots = 2; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK);                          /* FX2's 16K block */
    fx.buffer = 16385; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_MEMORY);
    fx.slots = 1; fx.buffer = 0; fx.kind = 0; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_CYCLES);
    /* Chip cycles, against the smaller core (core 0 here): an instance fits beside seven dearest stock slots. */
    fx.kind = RUNTIME_HARDWARE; fx.cycles = MODWERK_DSP_ALLOWANCE0 - 7 * MODWERK_DSP_RESERVE + 1; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_CYCLES);
    fx.cycles = MODWERK_DSP_ALLOWANCE0 - 7 * MODWERK_DSP_RESERVE; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK);
    /* An emulator figure is charged at 7/4: the largest that still fits, and one more. */
    fx.kind = RUNTIME_MODELED; fx.cycles = (4 * (MODWERK_DSP_ALLOWANCE0 - 7 * MODWERK_DSP_RESERVE) - 3) / 7; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_OK);
    fx.cycles += 1; CHECK(modwerk_machine_dsp_admit(&none, &fx) == RUNTIME_CYCLES);
    fx.kind = RUNTIME_MODELED; fx.cycles = 244;
    /* Published: the manager's catalog names the code for both cores. */
    modwerk_machine_dsp_switch(&none, &fx);
    CHECK(dl_catalog[26].words == 3 && !dl_catalog[26].resident && dl_catalog[26].qualified && dl_catalog[26].slots == 1 &&
          dl_catalog[26].cycles == (244 * 7 + 3) / 4 && dl_catalog[26].alignment == 1 && !dl_catalog[26].buffer); /* 7/4 of its claim */
    CHECK(!dl_catalog[0].cycles && dl_catalog[0].resident && dl_catalog[21].cycles == 299 &&
          !dl_catalog[21].resident); /* NONE, free; a stock package at its own cost */
    CHECK(dl_codes[0][26].words == words && dl_codes[1][26].words == words && dl_codes[1][26].count == 3 && dl_codes[1][26].init == 1 &&
          dl_codes[1][26].proc == 2 && dl_codes[0][26].relocations == relocations && dl_codes[0][26].relocation_count == 1);
    /* Another module preferring 26 gets 27; with both held there is none left; a replacement keeps its own. */
    struct runtime_dsp other = fx;
    other.module = 71; CHECK(modwerk_machine_dsp_admit(&none, &other) == RUNTIME_OK && other.id == 27);
    modwerk_machine_dsp_switch(&none, &other);
    struct runtime_dsp third = fx;
    third.module = 72; CHECK(FULL_OR_40(third));
    third = other; third.id = 26; CHECK(modwerk_machine_dsp_admit(&other, &third) == RUNTIME_OK && third.id == 27);
    modwerk_machine_dsp_switch(&other, &none);
    /* IN USE (ep0.c) before anything is sent: nothing runs it, so no slot, and the admission agrees. */
    CHECK(!modwerk_dsp_in_use(&fx) && !modwerk_dsp_in_use(&none) && modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_OK);
    /* A track running it keeps it from being removed (an update parks it instead: below). */
    modwerk_test_live_fx[13] = 26;
    CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_IN_USE);
    CHECK(in_use_slot == 14u); /* T6's FX2 runs it: the record names that slot (selftest.h; test_selftest.c reads it) */
    /* IN USE names every slot the admission refuses for: T6 FX2, then also T3 FX1 and T8 FX2; the record's slot stays
     * the lowest. Another module's slots are not its. */
    CHECK(modwerk_dsp_in_use(&fx) == 1u << 13);
    modwerk_test_live_fx[2] = 26, modwerk_test_live_fx[15] = 26, modwerk_test_live_fx[7] = 27;
    CHECK(modwerk_dsp_in_use(&fx) == (1u << 2 | 1u << 13 | 1u << 15));
    CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_IN_USE && in_use_slot == 3u);
    other.id = 27;
    CHECK(!modwerk_dsp_in_use(&other)); /* 71 let go of 27 above: no handle, nothing it runs */
    /* While a restore switches it is parked, not refused: IN USE says nothing either. */
    restoring = 1; CHECK(!modwerk_dsp_in_use(&fx)); restoring = 0;
    modwerk_test_live_fx[2] = modwerk_test_live_fx[15] = modwerk_test_live_fx[7] = 0;
    /* An Undo puts it back as it was (beta finding 66): the track goes dry (NONE) and the removal is admitted. */
    modwerk_test_live_fx[5] = 26, restoring = 1;
    CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_OK && !modwerk_test_live_fx[13] && !modwerk_test_live_fx[5]);
    restoring = 0, modwerk_test_live_fx[5] = 4, modwerk_test_live_fx[13] = 26;
    CHECK(!returning && !owed); /* removed: nothing owed back */
    /* An update of the module T6 FX2 runs (a sync, owner 11 December 2026): admitted under the same handle, T6 FX2 dry
     * until the manager has been idle four ticks after the switch, then its effect again; the self-test waits four more
     * idle ticks. Another slot is left alone. */
    struct runtime_dsp newer = fx;
    newer.id = 0;
    CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && newer.id == 26 && !modwerk_test_live_fx[13] &&
          modwerk_test_live_fx[5] == 4 && returning == 1 && owed == 1u << 13);
    CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && owed == 1u << 13); /* the switch's second look */
    modwerk_machine_dsp_switch(&fx, &newer);
    return_tick(); CHECK(returning == 1 && !modwerk_test_live_fx[13]); /* the switch's nudge is still due */
    nudge = 0, idle = 0;
    return_tick(); return_tick(); CHECK(returning == 1); /* the manager takes the new code in */
    idle = 1;
    return_tick(); return_tick(); CHECK(!modwerk_test_live_fx[13]);
    return_tick(); CHECK(modwerk_test_live_fx[13] == 26 && returning == 1 && !owed);
    idle = 0; return_tick(); idle = 1; /* the manager parks and binds it */
    return_tick(); return_tick(); CHECK(returning);
    return_tick(); CHECK(!returning);
    /* A slot stock published over meanwhile keeps what it got. */
    CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && !modwerk_test_live_fx[13]);
    modwerk_test_live_fx[13] = 4;
    for (unsigned i = 0; i < 4u; ++i) return_tick();
    CHECK(modwerk_test_live_fx[13] == 4 && !owed);
    for (unsigned i = 0; i < 4u; ++i) return_tick();
    CHECK(!returning);
    /* A set that updates two effects prepares both before it switches either (#3106): preparing takes nothing off its track,
     * so the manager stays idle for the second. The switch of the second waits for the first's code. */
    {
        struct runtime_dsp second = fx, second_new;
        second.module = 71, second.id = 0;
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK);
        modwerk_machine_dsp_switch(&none, &second), nudge = 0;
        second_new = second, modwerk_test_live_fx[13] = 26, switching = 0;
        CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && modwerk_test_live_fx[13] == 26 && !owed);
        idle = 0; CHECK(modwerk_machine_dsp_admit(&second, &second_new) == RUNTIME_OK); idle = 1; /* another transaction */
        switching = 1;
        CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && !modwerk_test_live_fx[13]);
        idle = 0; CHECK(modwerk_machine_dsp_admit(&second, &second_new) == RUNTIME_BUSY); idle = 1;
        CHECK(modwerk_machine_dsp_admit(&second, &second_new) == RUNTIME_OK);
        modwerk_machine_dsp_switch(&second, &none), nudge = 0;
        for (unsigned i = 0; i < 8u; ++i) return_tick();
        CHECK(modwerk_test_live_fx[13] == 26 && !returning);
    }
    /* A Part that names more effects than a core holds: its FX2 slots run two, its FX1 slots stay dry for want of room. A set
     * that updates both takes only the slots that ran, and gives each its own effect back, once. If the manager then
     * leaves them out they stay dry, and neither the self-test nor the next sync waits for them. */
    {
        struct runtime_dsp second = fx, second_new;
        uint8_t live[16], part[16];
        memcpy(live, modwerk_test_live_fx, 16);
        second.module = 71, second.id = 0;
        CHECK(modwerk_machine_dsp_admit(&none, &second) == RUNTIME_OK && second.id == 27);
        modwerk_machine_dsp_switch(&none, &second), nudge = 0, second_new = second;
        for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = part[i] = i < 8u ? 0 : i & 1u ? 27 : 26;
        switching = 0;
        CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && modwerk_machine_dsp_admit(&second, &second_new) == RUNTIME_OK);
        CHECK(!memcmp(modwerk_test_live_fx, part, 16) && !owed);
        switching = 1;
        CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_OK && owed == 0x5500u);
        modwerk_machine_dsp_switch(&fx, &newer), nudge = 0;
        CHECK(modwerk_machine_dsp_admit(&second, &second_new) == RUNTIME_OK && owed == 0xff00u);
        modwerk_machine_dsp_switch(&second, &second_new), nudge = 0;
        for (unsigned i = 0; i < 16u; ++i) CHECK(!modwerk_test_live_fx[i]);
        for (unsigned i = 0; i < 4u; ++i) return_tick();
        CHECK(!memcmp(modwerk_test_live_fx, part, 16) && !owed);
        for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = 0; /* the manager leaves them out */
        for (unsigned i = 0; i < 8u; ++i) return_tick();
        CHECK(!returning && !owed);
        for (unsigned i = 0; i < 16u; ++i) CHECK(!modwerk_test_live_fx[i]);
        CHECK(modwerk_machine_dsp_admit(&second_new, &second) == RUNTIME_OK && !returning);
        modwerk_machine_dsp_switch(&second_new, &none), nudge = 0;
        memcpy(modwerk_test_live_fx, live, 16);
    }
    /* An update refused after the park (its buffer past the FX2 block) gives the old code back, which never left. */
    modwerk_test_live_fx[13] = 26;
    newer.buffer = FX2_BUFFER + 1u;
    CHECK(modwerk_machine_dsp_admit(&fx, &newer) == RUNTIME_MEMORY && !modwerk_test_live_fx[13]);
    for (unsigned i = 0; i < 4u; ++i) return_tick();
    CHECK(modwerk_test_live_fx[13] == 26);
    for (unsigned i = 0; i < 4u; ++i) return_tick();
    CHECK(!returning);
    /* What a stall's record says of each core: its port's status, core 0 then core 1, and both again 50 us (6,600 counts)
     * later, so the core that stopped is the one that stays as it was. A timer that stands never holds the unit here. */
    {
        uint32_t words[5] = {0, 0, 0, 0, 0xffffffffu};
        port_dead = 1, port_words(words, 6600u);
        CHECK(words[0] == 0x009u && words[1] == 0x109u && words[2] == 0x006u && words[3] == 0x109u && words[4] == 0xffffffffu);
        CHECK(port_reads == 4 && port_read_at[2] - port_read_at[1] >= 6600u && port_read_at[2] - port_read_at[1] < 6800u);
        port_step = 0, port_words(words, 6600u); CHECK(port_reads == 8);
    }
    /* MODULE COST (status.c): the one module, unfloored 7/4 of its claim, an estimate, on T6 FX2 (core 0). */
    struct modwerk_module_load loads[MODWERK_FX_IDS];
    CHECK(modwerk_dsp_module_loads(loads) == 1 && loads[0].id == 26 && loads[0].cycles == (244 * 7 + 3) / 4 &&
          !loads[0].measured && loads[0].slots[0] == 1 && !loads[0].slots[1]);
    /* The box after a pick (status.c): T6 FX2 is core 0's; its other seven slots each at least its floor, SPRING REV on T5. */
    struct modwerk_dsp_budget budget;
    slot_cycles[13] = 427; dl_residency_words[0] = 1200; modwerk_test_live_fx[4] = 21;
    CHECK(modwerk_dsp_budget(13, &budget) && budget.core == 0 && budget.allowance == 3120 && budget.effect_cycles == 427 &&
          budget.charge == 299u + 427u + modwerk_dsp_source_charge(0) && budget.words == 1200 &&
          budget.arena == 2320 && !memcmp(budget.name, loads[0].name, 16));
    CHECK(!modwerk_dsp_budget(5, &budget) && !modwerk_dsp_budget(16, &budget)); /* a slot with no module; past the slots */
    CHECK(modwerk_dsp_booked(0) == budget.charge * 1000u / budget.allowance); /* the STATUS page: the same sum */
    slot_cycles[13] = 0; dl_residency_words[0] = 0; modwerk_test_live_fx[4] = 0;
    modwerk_test_live_fx[13] = 4; idle = 0;
    CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_BUSY && modwerk_machine_dsp_admit(&fx, &fx) == RUNTIME_BUSY);
    third = fx; third.module = 73;
    CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_OK && third.id == 27); /* a new effect may register mid-transaction */
    idle = 1;
    CHECK(modwerk_machine_dsp_admit(&fx, &none) == RUNTIME_OK);
    modwerk_machine_dsp_switch(&fx, &none);
    CHECK(dl_catalog[26].resident && !dl_catalog[26].words && dl_catalog[26].qualified && !dl_catalog[26].cycles &&
          !dl_codes[0][26].words && !dl_codes[1][26].count);
    /* What the current bank names: the live effects and every Part, working and saved; module ids only. */
    static uint8_t bank[0x9504a + 4 * 6322];
    for (unsigned i = 0; i < 16; ++i) modwerk_test_live_fx[i] = i < 8 ? 4 : 8;
    modwerk_test_live_fx[2] = 26;
    CHECK(modwerk_dsp_used().w[0] == 1u << 26);         /* no project yet: the live effects only */
    modwerk_test_bank = bank;
    bank[0x8ed80 + 3 * 6322 + 9] = 27;                  /* Part 4's FX2 on T2 */
    bank[0x9504a + 1 * 6322 + 0] = 27;                  /* Part 2's saved copy, FX1 on T1 */
    bank[0x8ed80 + 5] = 21;                             /* SPRING REV: stock, not a module */
    CHECK(modwerk_dsp_used().w[0] == (1u << 26 | 1u << 27));
    /* Each slot's least charge (beta finding 34): the dearest stock effect this bank's Parts name there, working or saved,
     * the live one and the one asked for; a module id counts nothing (Part 2's saved T1 FX1 names 27). */
    {
        uint32_t least[16];
        uint8_t ids[16];
        for (unsigned i = 0; i < 16u; ++i) ids[i] = 255u;
        dl_catalog[13].cycles = 342;                    /* DJ EQ, as identity.c charges it */
        bank[0x9504a + 3 * 6322 + 12] = 13;             /* Part 4's saved copy, FX2 on T5 */
        modwerk_dsp_slot_floors(ids, least);
        CHECK(least[5] == 299 && least[12] == 342 && !least[0] && !least[9] && !least[1]);
        ids[0] = 13;                                    /* DJ EQ asked for on T1 FX1 */
        modwerk_test_live_fx[1] = 21;                   /* SPRING REV running on T2 FX1 */
        modwerk_dsp_slot_floors(ids, least);
        CHECK(least[0] == 342 && least[1] == 299);
        bank[0x9504a + 3 * 6322 + 12] = 0, modwerk_test_live_fx[1] = 4, dl_catalog[13].cycles = 0;
        /* A stock pick dearer than the bank uses there, while another Part's modules fill that core, is refused: the
         * switch back to that Part then needs no room it was not given. A target naming only what the bank and the
         * tracks do (a Part switch) raises nothing and is never refused here. Core 1: Part 1 books 3,318 of 3,565. */
        static const uint8_t one[16] = {4, 4, 4, 4, 0, 0, 0, 0, 26, 26, 26, 8, 0, 0, 0, 0}, two[16] = {4, 4, 4, 4, 0, 0, 0, 0, 8, 8, 8, 8, 0, 0, 0, 0};
        uint8_t live[16], part1[16], part2[16];
        const uint32_t own26 = owner[26];
        const struct dl_package cat26 = dl_catalog[26], cat4 = dl_catalog[4], cat5 = dl_catalog[5];
        memcpy(live, modwerk_test_live_fx, 16), memcpy(part1, bank + 0x8ed80, 16), memcpy(part2, bank + 0x8ed80 + 6322, 16);
        owner[26] = 0x70, dl_catalog[26].cycles = 726, dl_catalog[4].cycles = 285, dl_catalog[5].cycles = 80;
        memcpy(bank + 0x8ed80, one, 16), memcpy(bank + 0x8ed80 + 6322, two, 16), memcpy(modwerk_test_live_fx, two, 16);
        memcpy(ids, two, 16);
        CHECK(!modwerk_dsp_slot_floors(ids, least));                  /* what runs */
        memcpy(ids, one, 16);
        CHECK(!modwerk_dsp_slot_floors(ids, least));                  /* the switch to Part 1 */
        memcpy(ids, two, 16), ids[11] = 21;                           /* SPRING REV on T4 FX2: 3,318 + 299 */
        CHECK(modwerk_dsp_slot_floors(ids, least) == 2u && least[11] == 299);
        ids[11] = 5;                                                  /* SPATIALIZER, 80: fits */
        CHECK(!modwerk_dsp_slot_floors(ids, least));
        memcpy(ids, two, 16), ids[15] = 21;                           /* on core 0, which has room */
        CHECK(!modwerk_dsp_slot_floors(ids, least));
        CHECK(modwerk_dsp_booked(1) == 3318u * 1000u / 3565u);       /* the STATUS row: the bank's dearest set */
        memcpy(modwerk_test_live_fx, live, 16), memcpy(bank + 0x8ed80, part1, 16), memcpy(bank + 0x8ed80 + 6322, part2, 16);
        owner[26] = own26, dl_catalog[26] = cat26, dl_catalog[4] = cat4, dl_catalog[5] = cat5;
    }
    /* One id, stock or module: what an engine's use reads (stock COMPRESSOR, 24, for Sidechain). */
    CHECK(modwerk_dsp_bank_names(21) && modwerk_dsp_bank_names(26) && modwerk_dsp_bank_names(27) && !modwerk_dsp_bank_names(24));
    bank[0x9504a + 2 * 6322 + 15] = 24;                 /* Part 3's saved copy, FX2 on T8 */
    CHECK(modwerk_dsp_bank_names(24));
    bank[0x9504a + 2 * 6322 + 15] = 0;
    modwerk_test_live_fx[2] = 4; bank[0x8ed80 + 3 * 6322 + 9] = 0;
    CHECK(modwerk_dsp_used().w[0] == 1u << 27);
    CHECK(!modwerk_dsp_bank_names(26) && !modwerk_dsp_bank_names(24));
    /* What runs dry: an uninstalled module's effect only; a stock effect loads its package. */
    modwerk_test_live_fx[3] = 27; modwerk_test_live_fx[9] = 21;
    CHECK(modwerk_dsp_dry().w[0] == 1u << 27);
#if MODWERK_FX_IDS > 32
    /* Past 32 ids: handle 40 counts as 40, never as 8 (an `& 31` would run it as stock's id 8). */
    modwerk_test_live_fx[4] = 40;
    CHECK(fx_in(modwerk_dsp_used(), 40) && !fx_in(modwerk_dsp_used(), 8) && fx_in(modwerk_dsp_dry(), 40) && !fx_in(modwerk_dsp_dry(), 8));
    modwerk_test_live_fx[4] = 4;
#endif
    modwerk_machine_dsp_switch(&none, &fx); fx.id = 27; modwerk_machine_dsp_switch(&none, &fx);
    CHECK(!fx_any(modwerk_dsp_dry()));
    /* The watchdog: frames still for 30 ticks while a transfer is in flight, reported once; frames moving or no transfer, never. */
    unsigned fired = 0;
    for (unsigned t = 0; t < 100; ++t) fired += modwerk_dsp_stalled(500u + t, 1);   /* frames advance */
    for (unsigned t = 0; t < 100; ++t) fired += modwerk_dsp_stalled(42857u, 0);     /* nothing in flight */
    CHECK(!fired);
    for (unsigned t = 1; t <= 29; ++t) CHECK(!modwerk_dsp_stalled(42857u, 1));
    CHECK(modwerk_dsp_stalled(42857u, 1));                                            /* the 30th still tick */
    for (unsigned t = 0; t < 100; ++t) CHECK(!modwerk_dsp_stalled(42857u, 1));       /* once */
    CHECK(!modwerk_dsp_stalled(42858u, 1));
    /* A base write under OS UPGRADE's quiesce stops the frames on purpose (flash.c): never a stall, its recovery stays out. */
    modwerk_flash_quiesced = 1;
    for (unsigned t = 0; t < 100; ++t) CHECK(!modwerk_dsp_stalled(42900u, 1));
    modwerk_flash_quiesced = 0;
    /* So does stock's USB DISK MODE: no stall while it is open, however long (finding 72); after it the count starts afresh. */
    usb_disk = 1;
    for (unsigned t = 0; t < 100; ++t) CHECK(!modwerk_dsp_stalled(42900u, 1));
    usb_disk = 0;
    for (unsigned t = 1; t <= 29; ++t) CHECK(!modwerk_dsp_stalled(42900u, 1));
    CHECK(modwerk_dsp_stalled(42900u, 1));
    CHECK(!modwerk_dsp_stalled(42901u, 1));
    /* The project's map (fxmap.c): '#MODWERK_FX=' lines in, only module handles; a load that failed its check changes nothing. */
    for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
    for (unsigned i = 0; i < 16u; ++i) modwerk_test_live_fx[i] = 0;
    modwerk_fxmap_begin(0); modwerk_fxmap_line("#MODWERK_FX=26:00000099:1:Parse only", 1); /* the parse-only pass */
    modwerk_fxmap_begin(1);
    modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0);
    modwerk_fxmap_line("#MODWERK_FX=27:00000046:1:Mod F", 0);
    modwerk_fxmap_line("#MODWERK_FX=21:00000048:1:Stock", 0);   /* a stock effect's id: not a module handle */
    modwerk_fxmap_line("#PLAY_MODES=01", 0);
    modwerk_fxmap_loaded(0);
    char name[16];
    modwerk_fxmap_name(26, name);
    CHECK(modwerk_fxmap_handle(0x46) == 27 && modwerk_fxmap_handle(0x47) == 26 && !modwerk_fxmap_module(21) &&
          modwerk_fxmap_handle(0x99) < 0 && !strcmp(name, "Mod G") && modwerk_test_map.e[26].layout == 2);
    uint32_t generation = modwerk_fxmap_generation();
    uint32_t reads = modwerk_project_loaded;
    modwerk_fxmap_begin(0); modwerk_fxmap_line("#MODWERK_FX=26:00000050:1:Other", 1); modwerk_fxmap_loaded(-1);
    CHECK(modwerk_fxmap_handle(0x47) == 26 && modwerk_fxmap_generation() == generation && modwerk_project_loaded == reads);
    /* Read, then an error elsewhere (a bank file missing): stock can still open the project, so its map is taken. */
    modwerk_fxmap_begin(0); modwerk_fxmap_begin(1);
    modwerk_fxmap_line("#MODWERK_FX=26:00000046:1:Mod F", 0); modwerk_fxmap_line("#MODWERK_FX=27:00000047:2:Mod G", 0);
    modwerk_fxmap_loaded(-1);
    CHECK(modwerk_fxmap_handle(0x46) == 26 && modwerk_fxmap_handle(0x47) == 27 && !modwerk_fxmap_loading() && modwerk_project_loaded == reads + 1u);
    modwerk_fxmap_begin(0); modwerk_fxmap_begin(1); /* back to the first project */
    modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0); modwerk_fxmap_line("#MODWERK_FX=27:00000046:1:Mod F", 0);
    modwerk_fxmap_loaded(0);
    /* Handles follow the map: 0x46 goes to 27 whatever it prefers; with 26 and 27 named and used, a third finds none. */
    modwerk_test_live_fx[0] = 26; modwerk_test_live_fx[8] = 27;
    third = fx; third.module = 0x46; third.id = 26;
    CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_OK && third.id == 27);
    third.module = 0x48; third.id = 27;
    CHECK(FULL_OR_40(third));
    /* A module holding the handle the map gives another lets go, then takes its own once the manager is idle. */
    third.module = 0x46; third.id = 26; modwerk_machine_dsp_switch(&none, &third); /* installed under the last project */
    modwerk_fxmap_begin(1);                                                      /* then this project loads */
    modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0); modwerk_fxmap_line("#MODWERK_FX=27:00000046:1:Mod F", 0);
    modwerk_fxmap_loaded(0);
    catalogue_generation[26] = 73; /* the loader generation follows the effect across the move */
    rebind_tick();
    CHECK(!moved_module);
    CHECK(!owner[26] && !owner[27] && rebinding && dl_catalog[26].resident);   /* let go: those slots run dry */
    for (unsigned i = 0; i < 4u; ++i) rebind_tick();
    CHECK(moved_module == 0x46 && moved_generation == 73 && moved_from == 26 && moved_to == 27);
    CHECK(owner[27] == 0x46 && !owner[26] && !rebinding && dl_catalog[27].words == 3 && dl_codes[1][27].words == words &&
          modwerk_fxmap_handle(0x46) == 27);
    /* Saving: one line per handle the project uses. */
    modwerk_test_write = capture;
    modwerk_fxmap_write(7);
    CHECK(!strcmp(written, "#MODWERK_FX=26:00000047:2:Mod G\r\n#MODWERK_FX=27:00000046:1:Mod F\r\n"));
    /* MISSING: what the project names that no installed module answers for (0x47 at 26 is not installed). */
    uint8_t list[316];
    CHECK(modwerk_dsp_missing_list(list, 0, MODWERK_MISSING_PAGE) == 28 && !memcmp(list, "MWM\1", 4) && list[4] == 26 &&
          list[7] == 2 && list[11] == 0x47 && !strcmp((const char *)list + 12, "Mod G"));
    CHECK(modwerk_dsp_missing_list(list, 1, MODWERK_MISSING_PAGE) == 4 && !memcmp(list, "MWM\0", 4)); /* the next page: empty */
    /* An absent machine follows the effects: handle 0xff (no DSP code), 0x80 and its map entry, its module and name. */
    absent_machine = 0x9fa85eefu;
    CHECK(modwerk_dsp_missing_list(list, 0, MODWERK_MISSING_PAGE) == 52 && list[3] == 2 && list[4] == 26 && list[28] == 0xff &&
          list[29] == 0x83 && list[32] == 0x9f && list[35] == 0xef && !strcmp((const char *)list + 36, "Poly8"));
    CHECK(modwerk_dsp_missing_list(list, 1, MODWERK_MISSING_PAGE) == 28 && list[4] == 0xff); /* the next page holds it */
    absent_machine = 0;
#if MODWERK_FX_IDS > 32
    { /* A map a 32-id base left: kept, widened, sealed as this base's (fxmap.c widened). */
        uint32_t *w = (uint32_t *)&modwerk_test_map, sum = 0x5a17u;
        int before = modwerk_fxmap_handle(0x46);
        w[0] = 0x4d574658u; /* 'MWFX', the 32-id layout: entries 0-31, then its sum */
        for (unsigned i = 0; i < (8u + 24u * 32u) / 4u; ++i) sum = sum * 31u + w[i];
        w[(8u + 24u * 32u) / 4u] = sum;
        CHECK(before >= 0 && modwerk_fxmap_handle(0x46) == before && modwerk_test_map.magic == (0x4d574600u | MODWERK_FX_IDS));
    }
#endif
    /* A project without lines names today's assignments, as a guess: MISSING says UNKNOWN FX 27, not E-Verb, with no
     * module to add, and a save writes no line for it while E-Verb is not installed there (owner, 19 December 2026: a
     * tester whose project lost its lines was told of SIDECHAIN RINGM and LOFI2, never installed). */
    modwerk_fxmap_begin(1); modwerk_fxmap_loaded(0);
    CHECK(modwerk_fxmap_handle(0x873d83ccu) == 27 && !modwerk_fxmap_module(26) && modwerk_fxmap_guessed(27));
    for (unsigned i = 0; i < 8u; ++i) rebind_tick();                     /* Mod F lets go of 27: it runs dry */
    CHECK(!owner[27] && modwerk_dsp_missing_list(list, 0, MODWERK_MISSING_PAGE) == 28 && list[4] == 27 &&
          !list[8] && !list[11] && !strcmp((const char *)list + 12, "UNKNOWN FX 27"));
    {
        char text[24];
        last_track = 0xffu, modwerk_test_live_fx[0] = 0;               /* T1 runs only 27, on FX2 */
        CHECK(popup(0, text) && !strcmp(text, "MISSING UNKNOWN FX 27"));
        modwerk_test_live_fx[0] = 26;
    }
    written[0] = 0; modwerk_fxmap_write(7);
    CHECK(!written[0]);
    /* Once E-Verb is installed at 27 the guess holds, and the save records it. */
    third = fx; third.module = 0x873d83ccu; third.id = 27;
    CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_OK && third.id == 27);
    modwerk_machine_dsp_switch(&none, &third);
    written[0] = 0; modwerk_fxmap_write(7);
    CHECK(!strcmp(written, "#MODWERK_FX=27:873d83cc:0:E-Verb\r\n") || !strcmp(written, "#MODWERK_FX=27:873d83cc:1:Test FX\r\n"));
    for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
    /* A handle an old project uses for a module no map or catalogue names is never handed to another module. */
    modwerk_test_live_fx[0] = 26; third.module = 0x49; third.id = 26;
    CHECK(FULL_OR_40(third));
    modwerk_test_live_fx[0] = 0;
    CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_OK && third.id == 26);
    /* A pinned effect id (its ColdFire code names it): that id or none, never another. */
    third.pinned = 1; third.module = 0x4a; third.id = 26;
    CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_OK && third.id == 26);
    third.id = 27; CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_FULL);   /* 27 is held */
    third.module = 0x873d83ccu; third.id = 26; CHECK(modwerk_machine_dsp_admit(&none, &third) == RUNTIME_FULL); /* the map has it at 27 */
    third.pinned = 0;
    { /* #1720 (MKII, 18 November 2026): Tape Echo, pinned to 15, ran on T1 FX2 and was saved; after a power cycle the restore
       * and every re-add were refused FULL. A project load had left its handle unnamed while it stayed live, so the save
       * wrote no line for it, and the next load made the handle an unknown module's. E-Verb, pinned to its catalogue
       * handle 27, stands in. */
        for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
        memset(modwerk_test_live_fx, 0, sizeof modwerk_test_live_fx);
        struct runtime_dsp echo = fx;
        echo.module = 0x873d83ccu, echo.id = 27, echo.pinned = 1;
        CHECK(modwerk_machine_dsp_admit(&none, &echo) == RUNTIME_OK && echo.id == 27);
        modwerk_machine_dsp_switch(&none, &echo);
        modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0); modwerk_fxmap_loaded(0); /* without it */
        for (unsigned i = 0; i < 8u; ++i) rebind_tick();
        CHECK(owner[27] == 0x873d83ccu && !rebinding && modwerk_fxmap_handle(0x873d83ccu) == 27); /* stays, and is named */
        modwerk_test_live_fx[8] = 27;                                     /* T1 FX2 picks it; the project is saved */
        written[0] = 0; modwerk_fxmap_write(7);
        CHECK(strstr(written, "#MODWERK_FX=27:873d83cc:1:Test FX\r\n") != 0);
        /* A file saved before the fix lacks that line: after the power cycle the catalogue's module takes its handle. */
        for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
        modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0); modwerk_fxmap_loaded(0);
        CHECK(modwerk_machine_dsp_admit(&none, &echo) == RUNTIME_OK && echo.id == 27);
        echo.pinned = 0;                       /* unpinned too: before the fix it went elsewhere, and T1 ran dry */
        CHECK(modwerk_machine_dsp_admit(&none, &echo) == RUNTIME_OK && echo.id == 27);
        echo.module = 0x4cu;                                              /* another module never takes it */
        CHECK(modwerk_machine_dsp_admit(&none, &echo) == RUNTIME_OK && echo.id != 27);
        modwerk_test_live_fx[8] = 0;
    }
    { /* The handles' follower at any moment of a project load, and a load at any moment of the follower, with an older
       * map still to follow: the loaded map names the module once, at its own handle, and the module goes there. */
        for (int inside_load = 0; inside_load < 2; ++inside_load) {
            unsigned lost = 0;
            for (follow_at = 1;; ++follow_at) {
                for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
                memset(modwerk_test_live_fx, 0, sizeof modwerk_test_live_fx);
                rebinding = 0, moving_count = 0, idle = 1;
                modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=26:0000004b:1:Ring SC", 0); modwerk_fxmap_loaded(0);
                struct runtime_dsp ring = fx;
                ring.module = 0x4b, ring.id = 26, ring.pinned = 0, strcpy(ring.name, "Ring SC");
                modwerk_machine_dsp_switch(&none, &ring);
                modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=27:00000046:1:Mod F", 0); modwerk_fxmap_loaded(0); /* not followed yet */
                follow_seen = 0, follow_load = !inside_load, modwerk_test_preempt = follow_visit;
                if (inside_load) follow_project(); else rebind_tick();
                modwerk_test_preempt = 0;
                if (follow_seen < follow_at) break;
                for (unsigned i = 0; i < 12u; ++i) rebind_tick();
                unsigned named = 0;
                for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) named += modwerk_test_map.e[k].module == 0x4bu;
                lost += named != 1u || modwerk_fxmap_handle(0x4b) != FOLLOW_TO || owner[FOLLOW_TO] != 0x4bu || owner[26] || rebinding;
            }
            if (lost) fprintf(stderr, "%s: wrong at %u of %u moments\n", inside_load ? "follower in a load" : "load in the follower", lost, follow_at - 1u);
            CHECK(!lost && follow_at > 8u);
        }
        for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
    }
    { /* The MISSING popup names what the loaded project's map names (MKII, 21 October 2026: "MISSING SPECTRUM" when a
       * project came back whose map gave Spectrum's catalogue handle to RINGMOD SC, which was installed). */
        char text[24];
        for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) release(k);
        memset(modwerk_test_live_fx, 0, sizeof modwerk_test_live_fx);
        struct runtime_dsp ring = fx;
        ring.module = 0x4b, ring.id = 27, ring.pinned = 0;
        strcpy(ring.name, "Ring SC");
        /* Project A: Ring SC at 27, E-Verb's catalogue handle, on T4 FX1 and T5 FX2; Mod G, not installed, at 26. */
        modwerk_fxmap_begin(1);
        modwerk_fxmap_line("#MODWERK_FX=27:0000004b:1:Ring SC", 0); modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0);
        modwerk_fxmap_loaded(0);
        CHECK(modwerk_machine_dsp_admit(&none, &ring) == RUNTIME_OK && ring.id == 27);
        modwerk_machine_dsp_switch(&none, &ring);
        modwerk_test_live_fx[3] = 27, modwerk_test_live_fx[8 + 4] = 27;
        for (unsigned i = 0; i < 8u; ++i) CHECK(!popup(0, text));
        CHECK(owner[27] == 0x4b && !rebinding);
        /* Project B, without lines: the catalogue's map (E-Verb at 27) while RAM still names 27 (bytes the load has not
         * replaced yet), so Ring SC moves to 26. B's own tracks run no module. */
        modwerk_fxmap_begin(1); modwerk_fxmap_loaded(0);
        for (unsigned i = 0; i < 8u; ++i) CHECK(!popup(0, text));
        memset(modwerk_test_live_fx, 0, sizeof modwerk_test_live_fx);
        modwerk_fxmap_name(27, text);
        CHECK(owner[26] == 0x4b && !owner[27] && !rebinding && modwerk_fxmap_handle(0x4b) == 26 && !strcmp(text, "E-Verb"));
        /* A again. Its Parts are applied, and T4 selected, before the load's end applies its map: 27 runs dry for a
         * moment while the map still names E-Verb there. E-Verb is not what is missing. */
        modwerk_fxmap_begin(1);
        modwerk_fxmap_line("#MODWERK_FX=27:0000004b:1:Ring SC", 0); modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0);
        modwerk_test_live_fx[3] = 27, modwerk_test_live_fx[8 + 4] = 27, modwerk_test_live_fx[1] = 26;
        CHECK(!popup(3, text));
        modwerk_fxmap_loaded(0);
        for (unsigned i = 0; i < 8u; ++i) CHECK(!popup(3, text)); /* nor during the rebind */
        CHECK(owner[27] == 0x4b && !owner[26] && !rebinding && !fx_in(modwerk_dsp_dry(), 27) && fx_in(modwerk_dsp_dry(), 26));
        /* What is missing is still said, by the map's name: T2 runs Mod G. */
        CHECK(popup(1, text) && !strcmp(text, "MISSING MOD G"));
        { /* Mod G switched off on MODULES: the track says so, not MISSING (owner, 16 November 2026). */
            unsigned was = last_track;
            dsp_off_module = 0x47u, last_track = 0xffu;
            CHECK(popup(1, text) && !strcmp(text, "MOD G IS OFF"));
            dsp_off_module = 0, last_track = was;
        }
        { /* T3 runs no module effect but is signed for a machine the project's map names and nothing serves: the notice
           * names it, MISSING or IS OFF (owner, 16 November 2026: machines in the project map). */
            unsigned was = last_track;
            absent_machine = 0x9fa85eefu, last_track = 0xffu;
            CHECK(popup(2, text) && !strcmp(text, "MISSING POLY8"));
            dsp_off_module = 0x9fa85eefu, last_track = 0xffu;
            CHECK(popup(2, text) && !strcmp(text, "POLY8 IS OFF"));
            absent_machine = dsp_off_module = 0, last_track = 0xffu;
            CHECK(!popup(2, text));                                    /* nothing absent: nothing said */
            last_track = was;
        }
        CHECK(!popup(1, text)); /* once per selection */
        /* A track selected during a load is said once the load is over. */
        CHECK(!popup(0, text));
        modwerk_fxmap_begin(1);
        modwerk_fxmap_line("#MODWERK_FX=27:0000004b:1:Ring SC", 0); modwerk_fxmap_line("#MODWERK_FX=26:00000047:2:Mod G", 0);
        CHECK(!popup(1, text));
        modwerk_fxmap_loaded(0);
        CHECK(popup(1, text) && !strcmp(text, "MISSING MOD G"));
        /* A map sealed while the manager is busy (an install): the selection waits until the handles follow it. */
        CHECK(!popup(0, text));
        idle = 0; modwerk_fxmap_assign(27, 0x4b, 1, "Ring SC");
        CHECK(!popup(1, text) && !popup(1, text));
        idle = 1;
        CHECK(popup(1, text) && !strcmp(text, "MISSING MOD G"));
        /* A load that never reaches its end holds the popup for LOAD_HOLD ticks only. */
        CHECK(!popup(0, text));
        modwerk_fxmap_begin(0); /* the first pass, and no end */
        for (unsigned i = 0; i < LOAD_HOLD; ++i) CHECK(!popup(1, text));
        CHECK(popup(1, text) && !strcmp(text, "MISSING MOD G"));
        modwerk_fxmap_loaded(-1);
        CHECK(!modwerk_fxmap_loading());
        /* A newer map arriving during a rebind: the rebind's end does not count as following it; the next tick does. */
        modwerk_test_live_fx[1] = 0;
        modwerk_fxmap_begin(1); modwerk_fxmap_loaded(0);                  /* B: Ring SC lets go of 27 */
        CHECK(!rebind_tick() && rebinding && !owner[27]);
        modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=27:0000004b:1:Ring SC", 0); modwerk_fxmap_loaded(0); /* A */
        CHECK(!rebind_tick() && !rebind_tick() && !rebind_tick() && !rebinding && owner[27] == 0x4b); /* placed by A's map */
        CHECK(rebind_tick() && owner[27] == 0x4b);
        memset(modwerk_test_live_fx, 0, sizeof modwerk_test_live_fx);
    }
    planner();
    sources();
    if (failures) { fprintf(stderr, "%u DSP glue checks failed\n", failures); return 1; }
    puts("Octatrack DSP glue: admission (ids, arena, instance block, cycles, effects in use), the catalog, the effects a bank names, the stall watchdog, the project handle map, rebinding and the MISSING popup passed.");
    return 0;
}
