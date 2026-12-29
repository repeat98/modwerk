/* SPDX-License-Identifier: GPL-2.0-or-later */
#define main stored_set_fixture
#include "dt2_setstore_host.c"
#undef main
#include "intro.c"

static unsigned launches, resumes, skipped;
void MW_START_INTRO(uint32_t skip) { ++launches; skipped = skip; }
void MW_AFTER_MOUNT(void) { ++resumes; }

static unsigned start(void)
{
    mw_set_host_reboot();
    calls = launches = resumes = 0;
    cut_at = 1 << 30;
    mw_intro_request(0);
    assert(!calls && !launches && !resumes);
    mw_intro_resume();
    assert(launches == 1 && !skipped && resumes == 1);
    cut_at = -1;
    return mw_spiral_selected;
}

int main(void)
{
    wipe();
    assert(!start() && !dir_made);
    assert(mw_boot_select(1) == MW_SET_WAITING);
    boot();
    assert(mw_boot_select(0) == MW_SET_SAVED && !dir_made);
    assert(mw_boot_select(2) == MW_SET_REFUSED);
    assert(mw_boot_select(1) == MW_SET_SAVED && mw_boot_choice());
    assert(find(DIR "S0.MWS") < 0 && start());
    int i = find(DIR "BOOT.MWB");
    assert(i >= 0);
    for (unsigned n = 0; n <= 9; ++n) {
        file[i].size = n;
        assert(start() == (n == 8));
    }
    file[i].size = 8;
    fail_read_of = i;
    assert(!start());
    fail_read_of = -1;
    file[i].data[7] ^= 1;
    assert(!start());
    file[i].data[7] ^= 1;
    func = 1;
    assert(!start() && !calls);
    func = 0;
    assert(mw_boot_select(1) == MW_SET_SKIPPED);
    assert(start());
    launches = resumes = calls = 0;
    cut_at = 1 << 30;
    mw_intro_request(7);
    assert(launches == 1 && skipped == 7 && !calls);
    mw_intro_resume();
    assert(launches == 1 && resumes == 1 && !calls);

    boot();
    assert(mw_boot_choice());
    free_bytes = RESERVE;
    assert(mw_boot_select(0) == MW_SET_FULL && mw_boot_choice());
    file[i].data[0] = 0;
    assert(!start());
    boot();
    assert(mw_boot_select(1) == MW_SET_FOREIGN && !file[i].data[0]);
    wipe();
    dir_foreign = 1;
    boot();
    assert(mw_boot_select(1) == MW_SET_FOREIGN && !dir_made);

    /* A cut anywhere while switching either way leaves the kept set whole.
     * Only the complete opt-in record can select the spiral. */
    make(0);
    for (unsigned on = 0; on <= 1; ++on) {
        int completed = 0;
        for (int at = 0; at < 64; ++at) {
            wipe(); boot(); keep(0);
            if (!on) assert(mw_boot_select(1) == MW_SET_SAVED);
            uint32_t generation = mw_set_state() >> 16;
            calls = 0;
            cut_at = at;
            int saved = mw_boot_select(on) == MW_SET_SAVED;
            unsigned spiral = start();
            i = find(DIR "BOOT.MWB");
            assert(spiral == (i >= 0 && file[i].size == 8 && !memcmp(file[i].data, "MWB1MWON", 8)));
            boot();
            assert(installs == 1 && live_has(0x100) && mw_set_state() >> 16 == generation);
            if (saved) {
                assert(spiral == on);
                completed = 1;
                break;
            }
        }
        assert(completed);
    }
    return 0;
}
