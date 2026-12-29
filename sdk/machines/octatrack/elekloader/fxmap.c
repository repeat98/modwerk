/* SPDX-License-Identifier: GPL-3.0-or-later
 * Module effect handles, per project (build_core.py --dsp-loader; owner, 11 October 2026; the design is
 * docs/OCTATRACK_ELEKLOADER_MIGRATION.md, "Projects across module changes"). A module effect's id is a
 * handle its project gives it, not the module's for good. The map names the module behind each handle:
 * its module id, parameter-layout number and display name. It lives in battery RAM, which survives a
 * power cycle as the project itself does, and in project.work as one '#MODWERK_FX=' line per handle the
 * project uses, which stock's loader skips like any '#' line (fxmap.s). A project without such lines
 * reads today's catalogue assignments (identity.c's modwerk_fx_legacy), as guesses (GUESS below). */
#include <stdint.h>
#include "fxids.h"
#include "fxmap.h"

struct fx_entry { uint32_t module; uint16_t layout, spare; char name[16]; };
struct fx_map { uint32_t magic, generation; struct fx_entry e[MODWERK_FX_IDS]; uint32_t sum; };
struct fx_legacy { uint32_t module; uint32_t id; char name[16]; };
/* 'MWFX' at 32 ids, as before; another width another magic ('MWF' and the count), so a map of another size is
 * dropped on purpose, not by a checksum that happens to fail. */
#define MAGIC (MODWERK_FX_IDS == 32u ? 0x4d574658u : 0x4d574600u | MODWERK_FX_IDS)
#define LINE "#MODWERK_FX="
/* The machines the project uses (machine_registry.c's map; owner, 16 November 2026): "#MODWERK_MC=504c:1:1:9fa85eef:POLY8",
 * the signature's two bytes in hex, its version range, the module and the name. Stock skips them as it skips ours. */
#define MC_LINE "#MODWERK_MC="
void modwerk_machine_map_begin(void);
void modwerk_machine_map_stage(const uint8_t *sig, unsigned lo, unsigned hi, uint32_t module, const char *name);
void modwerk_machine_map_loaded(int ok);
int modwerk_machine_map_line(unsigned k, uint8_t *sig, unsigned *lo, unsigned *hi, uint32_t *module, char *name);
#ifndef MODWERK_HOST /* a base without the machine registry has no machine map */
__attribute__((weak)) void modwerk_machine_map_begin(void) {}
__attribute__((weak)) void modwerk_machine_map_stage(const uint8_t *sig, unsigned lo, unsigned hi, uint32_t module, const char *name)
{ (void)sig, (void)lo, (void)hi, (void)module, (void)name; }
__attribute__((weak)) void modwerk_machine_map_loaded(int ok) { (void)ok; }
__attribute__((weak)) int modwerk_machine_map_line(unsigned k, uint8_t *sig, unsigned *lo, unsigned *hi, uint32_t *module, char *name)
{ (void)k, (void)sig, (void)lo, (void)hi, (void)module, (void)name; return 0; }
#endif
#ifndef MODWERK_MACHINE_MAP
#define MODWERK_MACHINE_MAP 16u /* status.h's */
#endif

uint32_t modwerk_dsp_owner(unsigned id); /* dsp.c: the module installed at handle `id`, 0 none */
extern const struct fx_legacy modwerk_fx_legacy[];     /* identity.c: today's catalogue assignments */
extern const uint32_t modwerk_fx_legacy_count;

#ifdef MODWERK_HOST
struct fx_map modwerk_test_map;
extern uint8_t modwerk_test_live_fx[16]; /* dsp.c's */
uint8_t modwerk_test_banks[16][8][16];
int (*modwerk_test_write)(uint32_t file, const void *data, unsigned length);
/* Before each access to the map the host test may run what preempts it there; not while the lock is held. */
void (*modwerk_test_preempt)(void);
static int test_locked;
static struct fx_map *test_map(void) { if (modwerk_test_preempt && !test_locked) modwerk_test_preempt(); return &modwerk_test_map; }
#define MAP test_map()
#define LOCK() (test_locked = 1, 0u)
#define UNLOCK(sr) (test_locked = 0, (void)(sr))
#define RUNNING(i) modwerk_test_live_fx[i]
#define PART_FX(bank, part, i) modwerk_test_banks[bank][part][i]
unsigned modwerk_test_bank_now;
#define BANK_NOW() modwerk_test_bank_now
#define WRITE modwerk_test_write
uint32_t modwerk_test_now; /* DTIM3's count, as the host test moves it */
#define NOW() modwerk_test_now
#else
/* Battery RAM nothing else uses: stock references nothing in 0x100f859c-0x100fff00 (Octabam's
 * STEP_LOCKS.md), PLAY MODES and PLOCKS P2 hold 0x100f8600-0x100f8f06. */
#define MAP ((volatile struct fx_map *)0x100fe000u)
/* It ends below crash.c's record at 0x100ff800 (128 ids: 3,084 bytes). */
typedef char map_fits[sizeof(struct fx_map) <= 0x1800u ? 1 : -1];
#define RUNNING(i) (((const volatile uint8_t *)0x80000ec4u)[i]) /* what each track runs: FX1 T1-T8, then FX2 */
uint32_t modwerk_machine_lock(void); /* runtime.c */
void modwerk_machine_unlock(uint32_t sr);
#define LOCK() modwerk_machine_lock()
#define UNLOCK(sr) modwerk_machine_unlock(sr)
#define NOW() (*(const volatile uint32_t *)0xfc07c00cu) /* DTIM3's free-running count, 132 MHz */
/* All 16 banks stay in RAM; each holds four working Parts and four saved ones (dsp.c's PART). */
#define PART_FX(bank, part, i) (((const volatile uint8_t *)(0x400e21e0u + (bank) * 0x9b340u + \
    ((part) < 4 ? 0x8ed80u : 0x9504au - 4u * 6322u) + (part) * 6322u))[i])
#define WRITE ((int (*)(uint32_t, const void *, unsigned))0x400166b8u) /* write(file, data, n), the writer's own */
/* The current bank (selection.c): its base, 0 before a project. */
#define BANK_NOW() ((*(volatile const uint32_t *)0x46c82456u - 0x400e21e0u) / 0x9b340u)
#endif

static int handles_kept; /* modwerk_fxmap_handle's cache stands (below); every write to an entry ends it */
/* The sum of the map's first `words` words, as if its first two were these. */
static uint32_t checksum_as(uint32_t magic, uint32_t generation, unsigned words)
{
    uint32_t sum = (0x5a17u * 31u + magic) * 31u + generation;
    for (unsigned i = 2; i < words; ++i) sum = sum * 31u + ((const volatile uint32_t *)MAP)[i];
    return sum;
}
#define WORDS ((sizeof(struct fx_map) - 4u) / 4u)
/* Several tasks use the map: the engine writes it at a project load, the UI tick checks it and an install writes one
 * entry. Any of them can run in the middle of another, and a check that met a half-written map took it for damage and
 * put the catalogue's guesses over the project's handles (UNKNOWN FX; the next save then lost their lines). So a writer
 * opens the map before its first entry and seals it after its last: the magic, the generation and the sum change
 * together, under the lock. The sum itself (420 us on the unit) is made before, outside it, and again if another
 * writer sealed meanwhile. Both words are ordinary RAM: a power cycle in the middle leaves a bad sum, as damage. */
static volatile uint32_t writing, version; /* writers between open and seal; seals so far */
static void hold(uint32_t by) /* 1 opens; the seal closes */
{
    uint32_t sr = LOCK();
    writing = writing + by;
    UNLOCK(sr);
}
static void open_map(void) { hold(1u); }
/* A repair under way: SEEDED puts the catalogue's entries, WIDENED clears those past a 32-id map (0 none). */
enum { SEEDED = 1, WIDENED };
static volatile uint32_t repairing;
static void sealed(uint32_t generation, uint32_t sum) /* under the lock */
{
    MAP->magic = MAGIC, MAP->generation = generation, MAP->sum = sum, version = version + 1u, repairing = 0;
}
static uint32_t seal(void) /* the generation it gave the map */
{
    for (;;) {
        uint32_t v = version, generation = MAP->generation + 1u, sum = checksum_as(MAGIC, generation, WORDS), sr = LOCK();
        int alone = v == version;
        if (alone) sealed(generation, sum), writing = writing - 1u;
        UNLOCK(sr);
        if (alone) return generation;
    }
}
static uint32_t checksum(void) { return checksum_as(MAGIC, MAP->generation, WORDS); }
static int sound(void) { return MAP->magic == MAGIC && MAP->sum == checksum(); }
/* A map a 32-id base left (magic 'MWFX', 32 entries, its sum after them): the first 32 entries sit where they sat,
 * so a wider base keeps them, clears the rest and seals it as its own. Dropping it would forget, until the next
 * project load from the card, which handle the project gave each module (a RAM boot restores the project from
 * battery RAM, not the card): installs would then take other handles, and the project's would run dry. */
#define OLD_WORDS ((8u + 24u * 32u) / 4u)
static int narrow(void)
{
    return MODWERK_FX_IDS != 32u && MAP->magic == 0x4d574658u &&
           ((const volatile uint32_t *)MAP)[OLD_WORDS] == checksum_as(0x4d574658u, MAP->generation, OLD_WORDS);
}
static void put(volatile struct fx_entry *e, uint32_t module, unsigned layout, const char *name);
/* An entry's `spare` word: GUESS when the project never recorded the module and the map took the catalogue's (owner,
 * 19 December 2026: a tester was told of SIDECHAIN RINGM and LOFI2, the catalogue's modules at the handles the project
 * used for other effects, after its file lost their lines). MISSING names such a handle UNKNOWN FX, and a save writes no
 * line for it unless that module is installed there. */
#define GUESS 1u
static void guess(unsigned k) /* the catalogue's entry at `k`, or an empty one */
{
    put(&MAP->e[k], 0, 0, 0);
    for (unsigned i = 0; i < modwerk_fx_legacy_count; ++i)
        if (modwerk_fx_legacy[i].id == k) put(&MAP->e[k], modwerk_fx_legacy[i].module, 0, modwerk_fx_legacy[i].name), MAP->e[k].spare = GUESS;
}
/* No map this base can read (a fresh battery, another layout): today's catalogue assignments, as a project without
 * '#MODWERK_FX=' lines gets at its load. An empty map instead would let installs take the handles a project names
 * for its modules, and those would then run dry.
 * Another task may come in the middle. One that asks the map makes the same repair itself, whole, and goes on with a
 * good map (a save then keeps its lines); a project load writes its own entries. So each entry goes in under the lock,
 * and only while nobody wrote or sealed the map since `v`: else the map is theirs. 1: this call sealed it. */
static int repair(uint32_t v)
{
    unsigned wide = repairing == WIDENED, k = wide ? 32u : 0;
    uint32_t generation = 0, sum = 0;
    for (;; ++k) {
        if (k == MODWERK_FX_IDS) generation = wide ? MAP->generation + 1u : 1u, sum = checksum_as(MAGIC, generation, WORDS);
        uint32_t sr = LOCK();
        int ours = !writing && v == version;
        if (ours) {
            if (k == MODWERK_FX_IDS) sealed(generation, sum);
            else if (wide) put(&MAP->e[k], 0, 0, 0);
            else guess(k);
        }
        UNLOCK(sr);
        if (!ours || k == MODWERK_FX_IDS) return ours;
    }
}
/* The whole check (the map's 3 KB in battery RAM, uncached: about 420 µs on the unit, 2.5 % of the CPU when it ran on
 * every tick, 20 October 2026) once a second; between, the magic and the generation word, which every writer here
 * changes when it seals the map, so a change by this base is seen at once and damage within a second. Once in 60
 * calls, as it was, ran it more often the more effects were installed: each UI tick asks the map for every installed
 * effect module (machine_registry.c's rest judge), so a big set paid 420 µs every few ticks at rest (an emulated 0.8.1
 * twin, 25 November 2026: one effect installed added 1,900 instructions a tick, peaks 7,300). 3,600 calls stay a
 * backstop, should the timer stand still. */
#define CHECK_EVERY 132000000u /* DTIM3 counts: a second */
static uint32_t checked_generation, checked_at, checked_calls, checks;
static int checked;
static int valid(void)
{
    uint32_t now = NOW(), v = version;
    ++checks;
    if (checked && now - checked_at < CHECK_EVERY && checks - checked_calls < 3600u && MAP->magic == MAGIC &&
        MAP->generation == checked_generation) return 1;
    if (writing) return MAP->magic == MAGIC; /* its writer goes on after us and seals it: nothing to judge yet */
    uint32_t generation = MAP->generation;
    if (repairing || !sound()) {
        uint32_t kind = narrow() ? WIDENED : SEEDED, sr = LOCK();
        int ours = !writing && v == version; /* else a writer came while we summed: the next call looks again */
        if (ours && !repairing) repairing = kind; /* one under way knows better: its entries hide the old map's sum */
        UNLOCK(sr);
        if (!ours || !repair(v)) return MAP->magic == MAGIC;
        generation = MAP->generation;
    }
    checked = 1, checked_at = now, checked_calls = checks, checked_generation = generation;
    return 1;
}
static void put(volatile struct fx_entry *e, uint32_t module, unsigned layout, const char *name)
{
    handles_kept = 0;
    e->module = module, e->layout = (uint16_t)layout, e->spare = 0;
    unsigned i = 0;
    for (; name && i < 15u && name[i]; ++i) e->name[i] = name[i];
    for (; i < 16u; ++i) e->name[i] = 0;
}

/* Where the project names `id` first, for status.c's MISSING page: the current bank first, its working Parts before
 * the saved copies, then the other banks in order. 0 when nowhere, 1 a working Part, 2 only a saved copy; with the
 * bank (0-15), Part (0-3), slot (0-15: FX1 T1-T8, then FX2) and how many slots name it in all banks, working and
 * saved (a tester fixed one place after another, each time told only of the next, November 2026). */
int modwerk_fxmap_where(unsigned id, unsigned *bank, unsigned *part, unsigned *slot, unsigned *places)
{
    unsigned now = BANK_NOW(), n = 0;
    int kind = 0;
    if (now > 15u) now = 0; /* before a project the base reads as 0, below the first bank */
    for (unsigned b = 0; b < 16u; ++b) {
        unsigned at = !b ? now : b - 1u < now ? b - 1u : b;
        for (unsigned p = 0; p < 8u; ++p)
            for (unsigned i = 0; i < 16u; ++i)
                if (PART_FX(at, p, i) == id && !n++) *bank = at, *part = p & 3u, *slot = i, kind = p < 4u ? 1 : 2;
    }
    *places = n;
    return kind;
}
/* The module effect ids the project names anywhere: what runs, and every bank's Parts, working and saved. */
fx_set modwerk_fxmap_used(void)
{
    fx_set used = {{0}};
    for (unsigned i = 0; i < 16u; ++i) used = fx_with(used, RUNNING(i));
    for (unsigned bank = 0; bank < 16u; ++bank)
        for (unsigned part = 0; part < 8u; ++part)
            for (unsigned i = 0; i < 16u; ++i) used = fx_with(used, PART_FX(bank, part, i));
    return fx_and(used, modwerk_fx_modules);
}
#ifdef MODWERK_DEV
extern volatile uint32_t modwerk_cost[28]; /* diag.h: [18] this function's time, [19] its calls */
uint32_t modwerk_fxmap_generation(void)
{
    uint32_t t0 = *(volatile uint32_t *)0xfc07c00cu, g = valid() ? MAP->generation : 0;
    modwerk_cost[18] += *(volatile uint32_t *)0xfc07c00cu - t0; ++modwerk_cost[19];
    return g;
}
#else
uint32_t modwerk_fxmap_generation(void) { return valid() ? MAP->generation : 0; }
#endif
/* The module the map names at handle `id`, 0 none. */
uint32_t modwerk_fxmap_module(unsigned id) { return id < MODWERK_FX_IDS && valid() ? MAP->e[id].module : 0; }
/* The handle the map gives `module`, -1 none. Each UI tick asks it for every installed effect module, and each entry is
 * a slow read of battery RAM, so the answers are kept for the map's generation (the one valid() checked) until an entry
 * is written (put, widened: a project load rewrites entries before it seals the map). */
static struct { uint32_t module; int handle; } handle_kept[MODWERK_FX_IDS];
static unsigned handles_n;
static uint32_t handles_generation;
int modwerk_fxmap_handle(uint32_t module)
{
    if (!module || !valid()) return -1;
    if (!handles_kept || handles_generation != checked_generation) handles_kept = 1, handles_n = 0, handles_generation = checked_generation;
    for (unsigned i = 0; i < handles_n; ++i) if (handle_kept[i].module == module) return handle_kept[i].handle;
    int handle = -1;
    for (unsigned k = 0; k < MODWERK_FX_IDS && handle < 0; ++k) if (fx_in(modwerk_fx_modules, k) && MAP->e[k].module == module) handle = (int)k;
    if (handles_n < MODWERK_FX_IDS) handle_kept[handles_n].module = module, handle_kept[handles_n++].handle = handle;
    return handle;
}
/* The name the map records at `id`, else today's catalogue name for it (no project loaded under this
 * base yet), NUL-ended in `out` (16 bytes); "" none. */
void modwerk_fxmap_name(unsigned id, char *out)
{
    out[0] = 0;
    if (id >= MODWERK_FX_IDS) return;
    if (valid() && MAP->e[id].module) for (unsigned i = 0; i < 16u; ++i) out[i] = MAP->e[id].name[i];
    else for (unsigned i = 0; i < modwerk_fx_legacy_count; ++i)
        if (modwerk_fx_legacy[i].id == id) for (unsigned c = 0; c < 16u; ++c) out[c] = modwerk_fx_legacy[i].name[c];
    out[15] = 0;
}
/* The module behind handle `id`: the map's entry, else today's catalogue assignment; 0 when neither names one. */
int modwerk_fxmap_describe(unsigned id, uint32_t *module, uint16_t *layout, char *name)
{
    *module = 0, *layout = 0;
    modwerk_fxmap_name(id, name);
    if (id >= MODWERK_FX_IDS) return 0;
    if (valid() && MAP->e[id].module) *module = MAP->e[id].module, *layout = MAP->e[id].layout;
    else for (unsigned i = 0; i < modwerk_fx_legacy_count; ++i) if (modwerk_fx_legacy[i].id == id) *module = modwerk_fx_legacy[i].module;
    return *module != 0;
}
/* Whether the module at `id` is only the catalogue's guess: the project recorded none there (see GUESS). */
int modwerk_fxmap_guessed(unsigned id)
{
    return id < MODWERK_FX_IDS && valid() && (!MAP->e[id].module || MAP->e[id].spare == GUESS);
}
/* "UNKNOWN FX 6": MISSING's name for a guessed handle (16 bytes). */
void modwerk_fxmap_unknown(unsigned id, char *out)
{
    unsigned n = 0;
    for (const char *t = "UNKNOWN FX "; *t; ) out[n++] = *t++;
    if (id >= 100u) out[n++] = (char)('0' + id / 100u);
    if (id >= 10u) out[n++] = (char)('0' + id / 10u % 10u);
    out[n++] = (char)('0' + id % 10u);
    while (n < 16u) out[n++] = 0;
}
/* Who may take a handle the project uses (dsp.c): the module MISSING names there, so a line a save lost (#1720) still
 * finds the catalogue's module. */
uint32_t modwerk_fxmap_named(unsigned id)
{
    uint32_t module; uint16_t layout; char name[16];
    return modwerk_fxmap_describe(id, &module, &layout, name) ? module : 0;
}
/* A module took handle `id` (dsp.c, at its switch): the map names it there. */
void modwerk_fxmap_assign(unsigned id, uint32_t module, unsigned layout, const char *name)
{
    if (!fx_in(modwerk_fx_modules, id)) return;
    (void)valid(); /* a damaged map is repaired before it takes the entry */
    open_map();
    put(&MAP->e[id], module, layout, name);
    seal();
}

/* Whether a task writes the map now: what it names is no answer yet. Always ends, unlike `loading` (below), which waits
 * for the engine's own end of a load. */
int modwerk_fxmap_writing(void) { return writing != 0; }
/* As modwerk_fxmap_assign, only into the map of `generation`, on which the caller decided: the generation after it, or 0
 * when another task wrote the map meanwhile (a project load between would get the last project's handle). */
uint32_t modwerk_fxmap_assign_at(uint32_t generation, unsigned id, uint32_t module, unsigned layout, const char *name)
{
    uint32_t sr = LOCK();
    int ours = generation && !writing && MAP->magic == MAGIC && MAP->generation == generation;
    if (ours) writing = writing + 1u, put(&MAP->e[id], module, layout, name);
    UNLOCK(sr);
    return ours && seal() == generation + 1u ? generation + 1u : 0;
}

/* Journal checks never repair/seed a map or adopt a new generation. */
uint32_t modwerk_fxmap_checked_generation(void)
{
    uint32_t v = version, generation = MAP->generation;
    return !writing && generation && sound() && v == version ? generation : 0; /* 0 also while another task writes it */
}
int modwerk_fxmap_allows_checked(unsigned id,uint32_t module)
{ return id<MODWERK_FX_IDS && modwerk_fxmap_checked_generation() && (!MAP->e[id].module || MAP->e[id].module==module); }
int modwerk_fxmap_current(unsigned id,uint32_t module,unsigned layout,const char *name)
{
    if(id>=MODWERK_FX_IDS || !modwerk_fxmap_checked_generation() || MAP->e[id].module!=module || MAP->e[id].layout!=layout) return 0;
    for(unsigned i=0;i<16u;++i) if(MAP->e[id].name[i]!=(name?name[i]:0)) return 0;
    return 1;
}
int modwerk_fxmap_assign_checked(unsigned id,uint32_t module,unsigned layout,const char *name)
{
    if(!fx_in(modwerk_fx_modules,id) || !module || !name || name[15] || !modwerk_fxmap_checked_generation() || MAP->generation==UINT32_MAX) return 0;
    open_map(); put(&MAP->e[id],module,layout,name); seal();
    return modwerk_fxmap_current(id,module,layout,name);
}

/* The project file (fxmap.s). The loader parses project.work twice; the storing pass fills `staged`,
 * and the map takes it at the load's end. */
static struct fx_entry staged[MODWERK_FX_IDS];
static int staging;
static unsigned lines, machine_lines; /* machine lines apart: a project without effect lines still reads the catalogue's */
volatile uint32_t modwerk_fxmap_read, modwerk_fxmap_written; /* lines the last load took, the last save wrote */
volatile uint32_t modwerk_fxmap_machines_read, modwerk_fxmap_machines_written; /* the same for '#MODWERK_MC=' lines */
/* Nonzero from the loader's first pass until the load's end has sealed its map: the tracks may already run the loading
 * project's handles under the last project's map (dsp.c's MISSING popup waits). Another task reads it. */
/* A project read, including a legacy project with no handles and one read with an error (modwerk_fxmap_loaded). */
volatile uint32_t modwerk_project_loaded;
volatile int modwerk_project_loading; /* fxmap.s clears it too: a project that failed its check is not loaded */
int modwerk_fxmap_loading(void) { return modwerk_project_loading; }
void modwerk_fxmap_begin(uint32_t storing)
{
    modwerk_project_loading = 1;
    if (!storing) return;
    for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) put(&staged[k], 0, 0, 0);
    staging = 1, lines = 0, machine_lines = 0;
    modwerk_machine_map_begin();
}
static const char *number(const char *s, unsigned base, uint32_t *out)
{
    uint32_t v = 0;
    unsigned digits = 0;
    for (;; ++s, ++digits) {
        unsigned c = (unsigned char)*s, d = c - '0' < 10u ? c - '0' : (c | 0x20u) - 'a' < 6u && base == 16u ? (c | 0x20u) - 'a' + 10u : 99u;
        if (d >= base) break;
        v = v * base + d;
    }
    *out = v;
    return digits && digits <= 8u && *s == ':' ? s + 1 : 0;
}
/* A machine's line into the machine map's staging: 1 when the line is one, whole or not. */
static int machine_line(const char *line)
{
    for (unsigned i = 0; MC_LINE[i]; ++i) if (line[i] != MC_LINE[i]) return 0;
    uint32_t sig, lo, hi, module;
    const char *s = line + sizeof MC_LINE - 1u;
    if (!(s = number(s, 16, &sig)) || !(s = number(s, 10, &lo)) || !(s = number(s, 10, &hi)) || !(s = number(s, 16, &module)) ||
        sig > 0xffffu || lo > hi || hi > 255u || !module)
        return 1;
    const uint8_t bytes[2] = {(uint8_t)(sig >> 8), (uint8_t)sig};
    modwerk_machine_map_stage(bytes, lo, hi, module, s);
    ++machine_lines;
    return 1;
}
void modwerk_fxmap_line(const char *line, uint32_t parse_only)
{
    if (parse_only || !staging) return;
    if (machine_line(line)) return;
    for (unsigned i = 0; LINE[i]; ++i) if (line[i] != LINE[i]) return;
    uint32_t id, module, layout;
    const char *s = line + sizeof LINE - 1u;
    if (!(s = number(s, 10, &id)) || !(s = number(s, 16, &module)) || !(s = number(s, 10, &layout))) return;
    if (!fx_in(modwerk_fx_modules, id) || !module || layout > 0xffffu) return; /* only module handles */
    put(&staged[id], module, layout, s);
    ++lines;
}
void modwerk_fxmap_loaded(int32_t result)
{
    if (!staging) { modwerk_project_loading = 0; return; } /* project.work failed its check: nothing of it was stored */
    staging = 0;
    /* The storing pass ran, so this project has replaced the last one, whatever `result` says: an error after it (a bank
     * file missing) only makes stock ask whether to abort, and NO opens the project with what was read. */
    (void)result;
    modwerk_machine_map_loaded(1); /* its lines, then the installed machines the project names */
    modwerk_fxmap_read = lines, modwerk_fxmap_machines_read = machine_lines;
    open_map();
    if (lines) for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) put(&MAP->e[k], staged[k].module, staged[k].layout, staged[k].name);
    else for (unsigned k = 0; k < MODWERK_FX_IDS; ++k) guess(k);
    seal();
    ++modwerk_project_loaded;
    modwerk_project_loading = 0; /* after the seal: a tick between would see the old generation and a half-written map */
}
/* One line per handle the project uses: "#MODWERK_FX=27:873d83cc:1:E-Verb\r\n". */
void modwerk_fxmap_write(uint32_t file)
{
    modwerk_fxmap_written = 0;
    fx_set used = modwerk_fxmap_used();
    for (unsigned k = 0; k < MODWERK_FX_IDS && valid(); ++k) { /* the machines below have a map of their own */
        if (!fx_in(used, k) || !MAP->e[k].module) continue;
        if (MAP->e[k].spare == GUESS && modwerk_dsp_owner(k) != MAP->e[k].module) continue; /* a guess no module confirms */
        char line[64];
        unsigned n = 0;
        for (const char *p = LINE; *p; ++p) line[n++] = *p;
        if (k >= 100u) line[n++] = (char)('0' + k / 100u); /* 100-127 at 128 ids */
        if (k >= 10u) line[n++] = (char)('0' + k / 10u % 10u);
        line[n++] = (char)('0' + k % 10u);
        line[n++] = ':';
        for (int shift = 28; shift >= 0; shift -= 4) line[n++] = "0123456789abcdef"[MAP->e[k].module >> shift & 15u];
        line[n++] = ':';
        char digits[5];
        unsigned layout = MAP->e[k].layout, d = 0;
        do { digits[d++] = (char)('0' + layout % 10u); layout /= 10u; } while (layout);
        while (d) line[n++] = digits[--d];
        line[n++] = ':';
        for (unsigned i = 0; i < 15u && MAP->e[k].name[i]; ++i) line[n++] = MAP->e[k].name[i];
        line[n++] = '\r', line[n++] = '\n';
        WRITE(file, line, n);
        modwerk_fxmap_written = modwerk_fxmap_written + 1u;
    }
    /* Then each machine the project uses: "#MODWERK_MC=504c:1:1:9fa85eef:POLY8". */
    modwerk_fxmap_machines_written = 0;
    for (unsigned k = 0; k < MODWERK_MACHINE_MAP; ++k) {
        uint8_t sig[2];
        unsigned lo, hi;
        uint32_t module;
        char name[16], line[64];
        if (!modwerk_machine_map_line(k, sig, &lo, &hi, &module, name)) continue;
        unsigned n = 0;
        for (const char *p = MC_LINE; *p; ++p) line[n++] = *p;
        for (int shift = 12; shift >= 0; shift -= 4) line[n++] = "0123456789abcdef"[(unsigned)(sig[0] << 8 | sig[1]) >> shift & 15u];
        for (unsigned part = 0; part < 2u; ++part) {
            unsigned v = part ? hi : lo, d = 0;
            char digits[4];
            line[n++] = ':';
            do { digits[d++] = (char)('0' + v % 10u); v /= 10u; } while (v);
            while (d) line[n++] = digits[--d];
        }
        line[n++] = ':';
        for (int shift = 28; shift >= 0; shift -= 4) line[n++] = "0123456789abcdef"[module >> shift & 15u];
        line[n++] = ':';
        for (unsigned i = 0; i < 15u && name[i]; ++i) line[n++] = name[i];
        line[n++] = '\r', line[n++] = '\n';
        WRITE(file, line, n);
        modwerk_fxmap_machines_written = modwerk_fxmap_machines_written + 1u;
    }
}
