/* SPDX-License-Identifier: MIT
 * Host check of ot_lfo_pmtr_dest (lfo_pmtr_dest.c): count poke, PMTR beq nop,
 * label resolve, destination halfword pick, first-index-wins. No stock bytes. */
#define MW_HOST
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)

static uint8_t count_word[4] = {0, 0, 0, 30}; /* stock PMTR count 30 */
static uint8_t beq_word[2] = {0x67, 0x34}; /* stock beq.s at 0x4003923c */
static uint8_t *host_at(uint32_t a)
{
    if (a == 0x400d38a8u) return count_word;
    if (a == 0x4003923cu) return beq_word;
    fprintf(stderr, "unmapped %#x\n", a); exit(2);
}

#include "loader.h"
#include "modwerk_events.h"
static uintptr_t volatile lfo_row[17];
static int masked;
uint32_t modwerk_machine_mask(void) { CHECK(!masked); masked = 1; return 3; }
void modwerk_machine_unmask(uint32_t s) { CHECK(masked && s == 3); masked = 0; }
void modwerk_machine_flush_data(uint32_t a, uint32_t n) { CHECK(masked); (void)a; (void)n; }
uint8_t *modwerk_machine_code(uint32_t a) { return host_at(a); }
void modwerk_machine_invalidate_code(void) {}
#define modwerk_runtime_event_row host_rows
static uintptr_t volatile *const host_rows[RUNTIME_SITE_EVENTS] = {
    [MODWERK_OT_LFO_PMTR_DEST - RUNTIME_EVENTS] = lfo_row};
#include "lfo_pmtr_dest.c"
#undef modwerk_runtime_event_row

static uint16_t words_a[8], words_b[8];
static const char lbl_prob[] = "PROB";
static const char lbl_rst[] = "RST";
static struct modwerk_lfo_pmtr_dest a = {30, MODWERK_LFO_PMTR_AUDIO, lbl_prob, words_a, 0};
static struct modwerk_lfo_pmtr_dest b = {31, MODWERK_LFO_PMTR_AUDIO, lbl_rst, words_b, 0};
static const char lbl_dup[] = "XX";
static struct modwerk_lfo_pmtr_dest dup = {30, MODWERK_LFO_PMTR_AUDIO, lbl_dup, words_b, 0};

static void set_rows(const struct modwerk_lfo_pmtr_dest *const *rows, unsigned n)
{
    unsigned i;
    for (i = 0; i < n; ++i) lfo_row[i] = (uintptr_t)rows[i];
    lfo_row[n] = 0;
    (void)rows;
}

int main(void)
{
    const struct modwerk_lfo_pmtr_dest *one[] = {&a};
    const struct modwerk_lfo_pmtr_dest *two[] = {&a, &b};
    const struct modwerk_lfo_pmtr_dest *clash[] = {&a, &dup, &b};

    CHECK(mw_lfo_pmtr_label(29) == 0);
    CHECK(mw_lfo_pmtr_resolve(30, 0) == mw_lfo_pmtr_sink); /* no module: the sink, never the next track's block */

    masked = 1; set_rows(one, 1); modwerk_lfo_pmtr_tables_changed(); masked = 0;
    CHECK(count_word[0] == 0 && count_word[1] == 0 && count_word[2] == 0 && count_word[3] == 31);
    CHECK(beq_word[0] == 0x4e && beq_word[1] == 0x71); /* nop; fall-through 0x4003923e */
    CHECK(strcmp(mw_lfo_pmtr_label(30), "PROB") == 0);
    CHECK(mw_lfo_pmtr_resolve(30, 3) == words_a + 3);
    CHECK(mw_lfo_pmtr_resolve(31, 0) == mw_lfo_pmtr_sink); /* nobody contributes 31: the sink, never stock */

    masked = 1; set_rows(two, 2); modwerk_lfo_pmtr_tables_changed(); masked = 0;
    CHECK(count_word[3] == 32);
    CHECK(beq_word[0] == 0x4e && beq_word[1] == 0x71);
    CHECK(strcmp(mw_lfo_pmtr_label(31), "RST") == 0);

    masked = 1; set_rows(clash, 3); modwerk_lfo_pmtr_tables_changed(); masked = 0;
    CHECK(count_word[3] == 32); /* duplicate 30 ignored: highest is still 31 */
    CHECK(strcmp(mw_lfo_pmtr_label(30), "PROB") == 0); /* first wins */

    masked = 1; lfo_row[0] = 0; modwerk_lfo_pmtr_tables_changed(); masked = 0;
    CHECK(count_word[3] == 30);
    CHECK(beq_word[0] == 0x4e && beq_word[1] == 0x71); /* base keeps the owned nop */

    /* #2268: one module alone at 39 (Tempo LFO). The dial reaches 39; 30-38 and a
     * saved 45 show the neutral label and store into the sink, track by track. */
    {
        static uint16_t words_t[8];
        static const char lbl_tempo[] = "TEMPO";
        static struct modwerk_lfo_pmtr_dest tempo = {39, MODWERK_LFO_PMTR_AUDIO, lbl_tempo, words_t, 0};
        static struct modwerk_lfo_pmtr_dest high = {64, MODWERK_LFO_PMTR_AUDIO, lbl_dup, words_b, 0};
        const struct modwerk_lfo_pmtr_dest *alone[] = {&tempo};
        const struct modwerk_lfo_pmtr_dest *beyond[] = {&tempo, &high};
        const struct modwerk_lfo_pmtr_dest *both[] = {&a, &tempo};
        unsigned t;
        masked = 1; set_rows(alone, 1); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[0] == 0 && count_word[1] == 0 && count_word[2] == 0 && count_word[3] == 40);
        CHECK(strcmp(mw_lfo_pmtr_label(39), "TEMPO") == 0);
        CHECK(mw_lfo_pmtr_resolve(39, 5) == words_t + 5);
        for (t = 30; t < 39; ++t) CHECK(strcmp(mw_lfo_pmtr_label(t), "--") == 0);
        CHECK(strcmp(mw_lfo_pmtr_label(45), "--") == 0); /* past the dial: a saved Part can still hold it */
        for (t = 0; t < 8; ++t) {
            CHECK(mw_lfo_pmtr_resolve(30, t) == mw_lfo_pmtr_sink + t);
            CHECK(mw_lfo_pmtr_after == 0);
            CHECK(mw_lfo_pmtr_resolve(45, t) == mw_lfo_pmtr_sink + t);
        }
        CHECK(mw_lfo_pmtr_label(29) == 0 && mw_lfo_pmtr_resolve(29, 0) == 0); /* stock 0-29 untouched */
        CHECK(mw_lfo_pmtr_resolve(39, 8) == 0); /* no such track */
        masked = 1; set_rows(beyond, 2); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 40); /* 64 is past MAX_INDEX: ignored, not counted */
        CHECK(mw_lfo_pmtr_resolve(64, 0) == mw_lfo_pmtr_sink);
        masked = 1; set_rows(both, 2); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 40 && strcmp(mw_lfo_pmtr_label(30), "PROB") == 0);
        CHECK(mw_lfo_pmtr_resolve(30, 1) == words_a + 1 && mw_lfo_pmtr_resolve(35, 1) == mw_lfo_pmtr_sink + 1);
        masked = 1; lfo_row[0] = 0; modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 30); /* none left: stock's 30 */
        CHECK(strcmp(mw_lfo_pmtr_label(39), "--") == 0 && mw_lfo_pmtr_resolve(39, 0) == mw_lfo_pmtr_sink);
    }
    /* Both SETUP lines: stock's formatter keeps the name at buf and the group at buf+5.
     * A short label must clear the group a previous entry left (seen on a unit,
     * 6 December 2026: `--` under a stale group); a long one keeps four characters. */
    {
        char buf[16];
        memset(buf, 'X', sizeof buf); memcpy(buf + 5, "LFO", 4);
        mw_lfo_pmtr_fill(buf, "--");
        CHECK(strcmp(buf, "--") == 0 && buf[5] == 0 && buf[6] == 'F');
        memset(buf, 'X', sizeof buf);
        mw_lfo_pmtr_fill(buf, "TEMPO");
        CHECK(strcmp(buf, "TEMP") == 0 && buf[5] == 0 && buf[6] == 'X');
        memset(buf, 'X', sizeof buf);
        mw_lfo_pmtr_fill(buf, "5%s");
        CHECK(strcmp(buf, "5%s") == 0 && buf[5] == 0); /* a label is text, never a format */
    }
    /* One contribution, several records (MODWERK_LFO_PMTR_MORE): Tempo LFO's TSND 39 and
     * TMPO 40 from one package. A record without MORE ends the run; four at most. */
    {
        static uint16_t w39[8], w40[8], w41[8], w42[8], w43[8];
        static const char l39[] = "TSND", l40[] = "TMPO";
        static struct modwerk_lfo_pmtr_dest pair[2] = {
            {39, MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE, l39, w39, 0},
            {40, MODWERK_LFO_PMTR_AUDIO, l40, w40, 0}};
        static struct modwerk_lfo_pmtr_dest five[5] = {
            {39, MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE, l39, w39, 0},
            {40, MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE, l40, w40, 0},
            {41, MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE, l40, w41, 0},
            {42, MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE, l40, w42, 0},
            {43, MODWERK_LFO_PMTR_AUDIO, l40, w43, 0}};
        const struct modwerk_lfo_pmtr_dest *one_pkg[] = {&pair[0]};
        const struct modwerk_lfo_pmtr_dest *with_a[] = {&a, &pair[0]};
        const struct modwerk_lfo_pmtr_dest *runaway[] = {&five[0]};
        masked = 1; set_rows(one_pkg, 1); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 41);
        CHECK(strcmp(mw_lfo_pmtr_label(39), "TSND") == 0 && strcmp(mw_lfo_pmtr_label(40), "TMPO") == 0);
        CHECK(mw_lfo_pmtr_resolve(39, 2) == w39 + 2 && mw_lfo_pmtr_resolve(40, 2) == w40 + 2);
        masked = 1; set_rows(with_a, 2); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 41 && strcmp(mw_lfo_pmtr_label(30), "PROB") == 0 && mw_lfo_pmtr_resolve(40, 0) == w40);
        masked = 1; set_rows(runaway, 1); modwerk_lfo_pmtr_tables_changed(); masked = 0;
        CHECK(count_word[3] == 43); /* four records read; the fifth (43) is past the run */
        CHECK(strcmp(mw_lfo_pmtr_label(43), "--") == 0 && mw_lfo_pmtr_resolve(42, 0) == w42);
        masked = 1; lfo_row[0] = 0; modwerk_lfo_pmtr_tables_changed(); masked = 0;
    }
    if (failures) { fprintf(stderr, "%u failure(s)\n", failures); return 1; }
    puts("ok");
    return 0;
}
