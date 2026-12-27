/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of the project's handle map at 128 effect ids (cc -DMODWERK_HOST -DMODWERK_FX_IDS=128u): a handle past 99
 * goes into project.work as three digits and comes back as the same handle (docs/OCTATRACK_MORE_EFFECT_IDS.md). Its own
 * file: test_dsp.c's admission checks count on its module handles being 26, 27 and 40 only. */
#include "fxmap.c"
#include <stdio.h>
#include <string.h>
typedef char ids_128[MODWERK_FX_IDS == 128u ? 1 : -1];
const fx_set modwerk_fx_modules = {{1u << 9, 0, 0, 1u << (99 - 96) | 1u << (100 - 96) | 1u << (127 - 96)}};
const struct fx_legacy modwerk_fx_legacy[] = {{0x873d83ccu, 27, "E-Verb"}};
const uint32_t modwerk_fx_legacy_count = 1;
uint8_t modwerk_test_live_fx[16];
uint32_t modwerk_dsp_owner(unsigned id) { (void)id; return 0; } /* dsp.c's: nothing installed */
/* machine_registry.c's map as fxmap.c meets it: map entry 2 is POLY8, the one machine the project uses; a load stages. */
static unsigned mc_staged, mc_loaded = 99, mc_lo, mc_hi;
static uint8_t mc_sig[2];
static uint32_t mc_module;
static char mc_name[16];
void modwerk_machine_map_begin(void) { mc_staged = 0; }
void modwerk_machine_map_stage(const uint8_t *sig, unsigned lo, unsigned hi, uint32_t module, const char *name)
{ ++mc_staged, mc_sig[0] = sig[0], mc_sig[1] = sig[1], mc_lo = lo, mc_hi = hi, mc_module = module, strncpy(mc_name, name, 15); }
void modwerk_machine_map_loaded(int ok) { mc_loaded = (unsigned)ok; }
int modwerk_machine_map_line(unsigned k, uint8_t *sig, unsigned *lo, unsigned *hi, uint32_t *module, char *name)
{
    if (k != 2u) return 0;
    sig[0] = 'P', sig[1] = 'L', *lo = 1, *hi = 1, *module = 0x9fa85eefu;
    memset(name, 0, 16), strcpy(name, "POLY8");
    return 1;
}
static char written[512];
static int capture(uint32_t file, const void *data, unsigned length)
{
    (void)file;
    strncat(written, (const char *)data, length);
    return 1;
}
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
/* What runs in the middle of a writer or a check: the UI tick's question, or an install at handle 100, once, before the
 * `at`-th access to the map. The tick asks as after a second, so it always makes the whole check. */
static unsigned at, seen, installs;
static int inside;
static void preempt(void)
{
    if (inside || ++seen != at) return;
    inside = 1;
    if (installs) modwerk_fxmap_assign(100, 0x100u, 2, "Hundred");
    else modwerk_test_now += CHECK_EVERY, (void)modwerk_fxmap_generation();
    inside = 0;
}
static void load(void) /* a project whose lines name handles 9 and 99 */
{
    char a[] = "#MODWERK_FX=9:00000009:1:Nine", b[] = "#MODWERK_FX=99:00000099:1:Ninety-nine";
    modwerk_fxmap_begin(1), modwerk_fxmap_line(a, 0), modwerk_fxmap_line(b, 0), modwerk_fxmap_loaded(0);
}
static int kept(void) /* after a second: the project's handles, none of the catalogue's, and a sum that holds */
{
    modwerk_test_now += CHECK_EVERY;
    return modwerk_fxmap_module(9) == 0x09u && modwerk_fxmap_module(99) == 0x99u && !modwerk_fxmap_module(27) &&
           modwerk_fxmap_checked_generation() != 0;
}
static unsigned lost(void (*work)(void), unsigned *moments) /* at how many moments `work` loses the project's map */
{
    unsigned n = 0;
    for (at = 1;; ++at) {
        load();
        modwerk_test_now += CHECK_EVERY;
        seen = 0, modwerk_test_preempt = preempt;
        work();
        modwerk_test_preempt = 0;
        if (seen < at) break; /* past the work's last access */
        n += !kept() || (installs && work != load && modwerk_fxmap_module(100) != 0x100u);
    }
    *moments = at - 1u;
    return n;
}
static void check(void) { (void)modwerk_fxmap_generation(); }
/* A tick, a project load, an install or a save at every moment of a repair. What must stand after it: the load's own
 * handles, the installed entry, or the lines the save wrote (the effects' too where the damaged map still holds them: a
 * 32-id base's). */
enum { TICK, LOAD, INSTALL, SAVE };
static int visitor, wide;
static void visit(void)
{
    if (inside || ++seen != at) return;
    inside = 1;
    if (visitor == LOAD) load();
    else if (visitor == INSTALL) modwerk_fxmap_assign(100, 0x100u, 2, "Hundred");
    else if (visitor == SAVE) written[0] = 0, modwerk_fxmap_write(7);
    else modwerk_test_now += CHECK_EVERY, (void)modwerk_fxmap_generation();
    inside = 0;
}
static unsigned spoiled(unsigned damage, unsigned *moments) /* damage 0 the sum, 1 the magic, 2 a 32-id base's map */
{
    unsigned n = 0;
    for (at = 1;; ++at) {
        load();
        if ((wide = damage == 2u)) {
            uint32_t *w = (uint32_t *)&modwerk_test_map, sum = 0x5a17u;
            w[0] = 0x4d574658u;
            for (unsigned i = 0; i < 2u + 6u * 32u; ++i) sum = sum * 31u + w[i];
            w[2u + 6u * 32u] = sum;
        } else if (damage) modwerk_test_map.magic = 0x12345678u;
        else modwerk_test_map.sum ^= 1u;
        modwerk_test_now += CHECK_EVERY;
        seen = 0, modwerk_test_preempt = visit;
        check();
        modwerk_test_preempt = 0;
        if (seen < at) break;
        modwerk_test_now += CHECK_EVERY;
        int fine = modwerk_fxmap_checked_generation() != 0;
        if (visitor == LOAD) fine = fine && kept();
        else fine = fine && (wide ? modwerk_fxmap_module(9) == 0x09u : modwerk_fxmap_module(27) == 0x873d83ccu); /* the repair's own */
        if (visitor == INSTALL) fine = fine && modwerk_fxmap_module(100) == 0x100u;
        if (visitor == SAVE) fine = fine && strstr(written, "#MODWERK_MC=504c:1:1:9fa85eef:POLY8\r\n") && (!wide || strstr(written, "#MODWERK_FX=9:00000009:1:Nine\r\n"));
        n += !fine;
    }
    *moments = at - 1u;
    return n;
}
static void install(void) { modwerk_fxmap_assign(127, 0x127u, 3, "Last"); }
int main(void)
{
    modwerk_test_write = capture;
    modwerk_test_live_fx[0] = 9, modwerk_test_live_fx[1] = 99, modwerk_test_live_fx[2] = 100, modwerk_test_live_fx[8] = 127;
    modwerk_fxmap_assign(9, 0x09u, 1, "Nine");
    modwerk_fxmap_assign(99, 0x99u, 1, "Ninety-nine");
    modwerk_fxmap_assign(100, 0x100u, 2, "Hundred");
    modwerk_fxmap_assign(127, 0x127u, 3, "Last");
    modwerk_fxmap_write(7);
    CHECK(modwerk_fxmap_written == 4 && modwerk_fxmap_machines_written == 1);
    CHECK(!strcmp(written, "#MODWERK_FX=9:00000009:1:Nine\r\n#MODWERK_FX=99:00000099:1:Ninety-nine\r\n"
                           "#MODWERK_FX=100:00000100:2:Hundred\r\n#MODWERK_FX=127:00000127:3:Last\r\n"
                           "#MODWERK_MC=504c:1:1:9fa85eef:POLY8\r\n")); /* the machines the project uses, after the effects */
    /* The saved lines, loaded into a cleared map: every handle back where it was. */
    modwerk_fxmap_begin(1);
    for (char *line = written, *end; (end = strstr(line, "\r\n")); line = end + 2) *end = 0, modwerk_fxmap_line(line, 0);
    modwerk_fxmap_line("#MODWERK_FX=1270:00000099:1:Too far", 0); /* past the ids: dropped */
    modwerk_fxmap_line("#MODWERK_MC=5753:9:3:00000077:Backwards", 0); /* a range that ends before it starts: dropped */
    modwerk_fxmap_line("#MODWERK_MC=5753:1:15:00000000:No module", 0);
    modwerk_fxmap_loaded(0);
    /* The machine line staged as written, apart from the effects' lines: a project without effect lines still reads
     * the catalogue's handles. */
    CHECK(mc_staged == 1 && mc_loaded == 1 && mc_sig[0] == 'P' && mc_sig[1] == 'L' && mc_lo == 1 && mc_hi == 1);
    CHECK(mc_module == 0x9fa85eefu && !strcmp(mc_name, "POLY8") && modwerk_fxmap_read == 4 && modwerk_fxmap_machines_read == 1);
    /* The same with an error after the storing pass: the machines' lines are taken too. */
    modwerk_fxmap_begin(1); modwerk_fxmap_line("#MODWERK_FX=9:00000009:1:Nine", 0); modwerk_fxmap_line("#MODWERK_FX=99:00000099:1:Ninety-nine", 0);
    modwerk_fxmap_line("#MODWERK_FX=100:00000100:2:Hundred", 0); modwerk_fxmap_line("#MODWERK_FX=127:00000127:3:Last", 0);
    mc_loaded = 0; modwerk_fxmap_loaded(-1);
    CHECK(mc_loaded == 1);
    char name[16];
    modwerk_fxmap_name(100, name);
    CHECK(modwerk_fxmap_read == 4 && !strcmp(name, "Hundred") && modwerk_test_map.e[127].layout == 3);
    CHECK(modwerk_fxmap_handle(0x09u) == 9 && modwerk_fxmap_handle(0x99u) == 99 && modwerk_fxmap_handle(0x100u) == 100 &&
          modwerk_fxmap_handle(0x127u) == 127 && !modwerk_fxmap_module(27));
    /* The handle cache: a reassignment (a write and a seal) is answered at once, and so is an entry written before
     * its seal (a project load), whatever was asked before. */
    CHECK(modwerk_fxmap_handle(0x99u) == 99 && modwerk_fxmap_handle(0x55u) == -1);
    modwerk_fxmap_assign(99, 0x55u, 1, "Moved");
    CHECK(modwerk_fxmap_handle(0x99u) == -1 && modwerk_fxmap_handle(0x55u) == 99);
    put(&modwerk_test_map.e[99], 0x99u, 1, "Back");                        /* unsealed, as a load writes */
    CHECK(modwerk_fxmap_handle(0x99u) == 99 && modwerk_fxmap_handle(0x55u) == -1);
    modwerk_fxmap_assign(99, 0x99u, 1, "Ninety-nine");
    /* Damage that leaves the generation (a bad battery): found by the whole check within a second of DTIM3, however
     * few or many calls came between. */
    CHECK(modwerk_fxmap_module(99) == 0x99u);                                /* the last seal checked */
    unsigned before = checks;
    modwerk_test_map.e[100].module = 0x77u;                                 /* the sum no longer matches */
    modwerk_test_now += CHECK_EVERY / 2u;
    CHECK(modwerk_fxmap_module(100) == 0x77u);                              /* half a second: not checked yet */
    modwerk_test_now += CHECK_EVERY / 2u;
    CHECK(modwerk_fxmap_module(100) != 0x77u && checks == before + 2u);     /* a second: reseeded */
    modwerk_fxmap_assign(9, 0x09u, 1, "Nine");
    modwerk_fxmap_assign(99, 0x99u, 1, "Ninety-nine");
    modwerk_fxmap_assign(100, 0x100u, 2, "Hundred");
    modwerk_fxmap_assign(127, 0x127u, 3, "Last");
    /* Where a handle is named (the MISSING page): the current bank first, a working Part before a saved copy. */
    /* The slot it names (FX1 T1-T8, then FX2) and how many slots name it in all, working and saved, in every bank. */
    unsigned bank, part, slot, places;
    CHECK(!modwerk_fxmap_where(99, &bank, &part, &slot, &places) && !places);
    modwerk_test_banks[2][5][9] = 99;                                         /* bank C, saved Part 2, FX2 T2 */
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 2 && bank == 2 && part == 1 && slot == 9 && places == 1);
    modwerk_test_banks[6][3][4] = 99;                                         /* bank G, working Part 4, FX1 T5 */
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 2 && bank == 2 && places == 2); /* bank order: C before G */
    modwerk_test_bank_now = 6;
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 1 && bank == 6 && part == 3 && slot == 4 && places == 2);
    modwerk_test_banks[6][7][12] = 99;                                        /* and its saved copy, on FX2 T5 */
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 1 && slot == 4 && places == 3); /* working first */
    modwerk_test_banks[6][3][4] = 0, modwerk_test_banks[6][7][12] = 0, modwerk_test_bank_now = 15;
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 2 && bank == 2 && places == 1); /* the current bank last of all: still found */
    modwerk_test_bank_now = 99;                                                    /* no project: from bank A */
    CHECK(modwerk_fxmap_where(99, &bank, &part, &slot, &places) == 2 && bank == 2 && slot == 9);
    /* A tick or an install in the middle of a load, a check or an install, at every access to the map. */
    static void (*const work[3])(void) = {load, check, install};
    static const char *const what[3] = {"load", "check", "install"};
    for (installs = 0; installs < 2u; ++installs)
        for (unsigned i = 0; i < 3u; ++i) {
            unsigned moments, n = lost(work[i], &moments);
            if (n) fprintf(stderr, "%s during a %s: the project's map lost at %u of %u moments\n", installs ? "install" : "tick", what[i], n, moments);
            CHECK(!n && moments > MODWERK_FX_IDS / 8u);
        }
    static const char *const who[4] = {"tick", "load", "install", "save"}, *const map[3] = {"damaged", "unreadable", "32-id"};
    for (visitor = TICK; visitor <= SAVE; ++visitor)
        for (unsigned damage = 0; damage < 3u; ++damage) {
            unsigned moments, n = spoiled(damage, &moments);
            if (n) fprintf(stderr, "%s during the repair of a %s map: lost at %u of %u moments\n", who[visitor], map[damage], n, moments);
            CHECK(!n && moments > MODWERK_FX_IDS);
        }
    if (failures) { fprintf(stderr, "%u handle map checks failed\n", failures); return 1; }
    puts("Octatrack handle map: ids 9, 99, 100 and 127 saved to project.work and loaded back, and kept through a tick or an install at any moment of a write or a check; a load, an install or a save at any moment of a repair, passed.");
    return 0;
}
