// SPDX-License-Identifier: GPL-3.0-or-later
// PERFORM KIT with module effects (#3098): the effect pages (base/insert-fx-setup.c, on dt2_insert_fx_setup_host.c's
// stubs) linked with the core's real store (core-dt2/store.c). Stock's steps are played as OS 1.17 makes them:
//   on       the pattern's kit is copied to the spare kit 0x80 (memcpy of a whole kit, which the core hooks), then
//            kit 0x80 is selected: the word core_kit_on reads becomes 0x80;
//   off      the pattern's kit is selected again;
//   pattern  while on, a pattern change selects no kit;
//   reload   while on, the pattern's kit is copied to 0x80 again and the word stays.
// Run by test_dt2_perform_kit.py. Exit 0 and "ok" when every check holds; a failed check prints its line.
#define main original_page_driver
#define DT2_REAL_STORE
#include "dt2_insert_fx_setup_host.c"
#undef main

#define KIT 0x5574u
#define PAD 0x573eu
#define RECORD 0x5800u
#define PERFORM 0x80u
void core_kitdata_save(uint8_t *record, const uint8_t *kit);
void core_kitdata_load(uint8_t *kit, const uint8_t *record);
void core_kit_copied(void *dst, const void *src);
void core_project_clear_kitdata(void);

static uint8_t kits[(PERFORM + 1u) * KIT], record[RECORD];
static uint32_t pattern_object[0x140 / 4];
static uint32_t *pattern = pattern_object;
uintptr_t core_store_host[5] = { (uintptr_t)kits, KIT, PAD, 146, (uintptr_t)&pattern };
// Another module's block before the effects': it must travel untouched.
static uint8_t other[CORE_KITS][8];
static const core_kitdata_t neighbour = { { 'T', 'E', 'S', 'T' }, 8, other, 0 };
const core_kitdata_t *const core_kitdata[] = { &neighbour, &core_fx_kitdata, 0 };
const core_projdata_t *const core_projdata[] = { 0 };
const uintptr_t volatile *mw_runtime_row(unsigned index)
{
    static const uintptr_t none[] = { 0 };
    (void)index;
    return none;
}

static uint8_t *at(unsigned kit) { return kits + kit * KIT; }
static void select_kit(unsigned kit) { pattern_object[0x138 / 4] = kit; }
static void copy_kit(unsigned to, unsigned from) { memcpy(at(to), at(from), KIT); core_kit_copied(at(to), at(from)); }
static void perform_on(unsigned kit) { copy_kit(PERFORM, kit); tick(1); select_kit(PERFORM); tick(2); }
static void perform_off(unsigned kit) { select_kit(kit); tick(2); }
static void set_send(unsigned s, unsigned i, uint8_t v) { core_fx_send_values[s][i] = v; save(); }

int main(void)
{
    param_pages = &pages_stub;
    on_top(main_view);
    select_kit(0);
    tick(1);
    memset(other[0], 0x33, 8);

    // Kit 0: a module effect in the chorus's place, one on track 10. Kit 1: another send. Kit 2: stock's.
    CHECK(choose_send(2, E_ALPHA));
    set_send(2, 0, 81);
    choose(9, E_BETA);
    core_fx_setup[9][1] = 44;
    save();
    select_kit(1);
    tick(1);
    CHECK(choose_send(0, E_ALPHA));
    select_kit(0);
    tick(1);
    uint8_t before[KIT_BYTES];
    memcpy(before, kit_blocks[0], KIT_BYTES);
    CHECK(core_fx_send[2] == E_ALPHA && !strcmp(send_label(2), "AAAA"));

    // On: the sends and inserts stay, with their values and labels, and a braked send stays as it sounded.
    core_fx_send_braked = 4;
    perform_on(0);
    CHECK(core_fx_send[2] == E_ALPHA && core_fx_send_values[2][0] == 81);
    CHECK(core_fx_choice[9] == E_BETA && core_fx_insert[9] == E_BETA && core_fx_setup[9][1] == 44);
    CHECK(core_fx_send_braked == 4);
    core_fx_send_braked = 0;
    tick(1);
    CHECK(!strcmp(send_label(2), "AAAA"));
    // Off with nothing touched: the same.
    perform_off(0);
    CHECK(core_fx_send[2] == E_ALPHA && core_fx_send_values[2][0] == 81 && core_fx_insert[9] == E_BETA);

    // Temporary edits: heard while on, never in the pattern's kit, gone when off.
    perform_on(0);
    set_send(2, 0, 12);
    choose(9, 0);
    CHECK(choose_send(1, E_ALPHA));
    tick(2);
    CHECK(core_fx_send_values[2][0] == 12 && !core_fx_insert[9] && core_fx_send[1] == E_ALPHA);
    CHECK(!memcmp(kit_blocks[0], before, KIT_BYTES));
    // A pattern change while on: stock selects no kit, the performance carries on.
    tick(3);
    CHECK(core_fx_send_values[2][0] == 12);
    // The performance's kit saved, or copied over a pattern's: with its edits.
    memset(record, 0, sizeof record);
    core_kitdata_save(record, at(PERFORM));
    copy_kit(5, PERFORM);
    CHECK(!memcmp(other[5], other[0], 8));
    perform_off(0);
    CHECK(core_fx_send[2] == E_ALPHA && core_fx_send_values[2][0] == 81 && core_fx_insert[9] == E_BETA && !core_fx_send[1]);
    select_kit(5);
    tick(1);
    CHECK(core_fx_send_values[2][0] == 12 && !core_fx_insert[9] && core_fx_send[1] == E_ALPHA);
    core_kitdata_load(at(6), record);
    CHECK(!memcmp(kit_blocks[6], kit_blocks[5], KIT_BYTES));

    // Reload while on: the pattern's kit again, without leaving.
    select_kit(0);
    tick(1);
    perform_on(0);
    set_send(2, 0, 12);
    copy_kit(PERFORM, 0);
    tick(1);
    CHECK(core_fx_send[2] == E_ALPHA && core_fx_send_values[2][0] == 81);
    // Another kit loaded into the performance, then one saved without module effects.
    copy_kit(PERFORM, 1);
    tick(1);
    CHECK(core_fx_send[0] == E_ALPHA && !core_fx_send[2]);
    memset(record, 0, sizeof record);
    core_kitdata_load(at(PERFORM), record);
    tick(1);
    CHECK(!core_fx_send[0] && !core_fx_send[2] && !core_fx_insert[9]);
    // Off on another pattern: that pattern's kit.
    perform_off(1);
    CHECK(core_fx_send[0] == E_ALPHA && !core_fx_send[2]);
    CHECK(!memcmp(kit_blocks[0], before, KIT_BYTES));

    // Already on when a project loads: kit 0x80 has a record of its own in the project.
    memset(record, 0, sizeof record);
    core_kitdata_save(record, at(0));
    select_kit(PERFORM);
    core_kitdata_load(at(PERFORM), record);
    tick(1);
    CHECK(core_fx_send[2] == E_ALPHA && core_fx_send_values[2][0] == 81);

    // A kit without the core's data (stock's, or another layout's) loaded into the performance: no module effects, and
    // the ones picked then travel with it, saved or copied over a pattern's kit.
    for (unsigned foreign = 0; foreign < 2; ++foreign) {
        select_kit(0);
        tick(1);
        perform_on(0);
        memset(record, 0, sizeof record);
        if (foreign) core_kitdata_save(record, at(0)), record[PAD + 1] ^= 0x55;
        core_kitdata_load(at(PERFORM), record);
        tick(1);
        CHECK(!core_fx_send[2] && !core_fx_insert[9]);
        choose(9, E_BETA);
        CHECK(choose_send(0, E_ALPHA));
        tick(2);
        memset(record, 0, sizeof record);
        core_kitdata_save(record, at(PERFORM));
        copy_kit(7, PERFORM);
        perform_off(7);
        CHECK(core_fx_send[0] == E_ALPHA && !core_fx_send[2] && core_fx_insert[9] == E_BETA);
        core_kitdata_load(at(8), record);
        CHECK(!memcmp(kit_blocks[8], kit_blocks[7], KIT_BYTES));
    }
    // The same kit copied untouched over one with module effects: that kit has none either.
    select_kit(0);
    tick(1);
    perform_on(0);
    memset(record, 0, sizeof record);
    core_kitdata_load(at(PERFORM), record);
    tick(1);
    copy_kit(1, PERFORM);
    perform_off(1);
    CHECK(!core_fx_send[0] && !core_fx_send[2] && !core_fx_insert[9]);

    // A project replaced while on: nothing of the old one's performance stays.
    select_kit(0);
    tick(1);
    perform_on(0);
    CHECK(core_fx_send[2] == E_ALPHA);
    core_project_clear_kitdata();
    tick(2);
    CHECK(!core_fx_send[2] && !core_fx_insert[9]);
    copy_kit(7, PERFORM);
    perform_off(7);
    CHECK(!core_fx_send[2] && !core_fx_insert[9]);

    if (failed) return 1;
    puts("ok");
    return 0;
}
