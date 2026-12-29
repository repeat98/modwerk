/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "voice-adapter.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

static const struct granello_sample stereo = {0x85000000, 0x85004000, 1001, 1000, 1};
static const struct granello_sample mono = {0x85008000, 0, 1001, 1000, 2};
static const struct granello_controls base = {.position = 0.35, .size_ms = 80, .level = 0.8};

static struct granello_track new_track(uint32_t seed)
{
    struct granello_track track;
    assert(granello_track_init(&track, &base, 1000, seed));
    assert(granello_track_sample(&track, &stereo));
    return track;
}

static void near(double actual, double expected)
{
    assert(fabs(actual - expected) < 1e-8);
}

static void test_locks_and_unlocked_fallback(void)
{
    struct granello_track track = new_track(71);
    struct granello_track_block block;
    struct granello_controls locked = base;
    const double positions[] = {0.08, 0.25, 0.57, 0.92};
    for (unsigned step = 0; step < 4; ++step) {
        locked.position = positions[step];
        locked.size_ms = 20;
        locked.tune = 5;
        locked.scan = -0.5;
        locked.density = 0;
        locked.level = 0.2;
        assert(granello_track_trig(&track, step + 1, 7, GRANELLO_LOCK_POS | GRANELLO_LOCK_SIZE |
                                   GRANELLO_LOCK_TUNE | GRANELLO_LOCK_SCAN | GRANELLO_LOCK_DENS |
                                   GRANELLO_LOCK_LEV, &locked));
        granello_track_plan(&track, 16, &block);
        assert(block.count == 1 && block.grains[0].frames == 16);
        near(block.grains[0].cursor, positions[step] * 1000);
        near(block.grains[0].stride, 2);
        near(block.grains[0].advance, 1.0 / 19);
        near(block.level, 0.2);
        near(track.voice.scan_head, positions[step] * 1000 - 8);
    }
    assert(granello_track_trig(&track, 5, 0, 0, NULL));
    granello_track_plan(&track, 16, &block);
    assert(block.count == 1);
    near(block.grains[0].cursor, 350);
    near(block.grains[0].stride, 1);
    near(block.grains[0].advance, 1.0 / 79);
    near(block.level, base.level);
}

static void test_live_position_and_lfo(void)
{
    struct granello_track track = new_track(71);
    struct granello_track_block block;
    struct granello_controls controls = base;
    controls.density = 1;
    granello_track_controls(&track, &controls);
    assert(granello_track_trig(&track, 1, 0, 0, NULL));
    granello_track_plan(&track, 20, &block);
    assert(block.count == 1);

    controls.position = 0.75;
    controls.position_mod = -0.13;
    granello_track_controls(&track, &controls);
    granello_track_plan(&track, 1, &block);
    assert(block.count == 2);
    near(block.grains[0].cursor, 370);
    near(block.grains[1].cursor, 620);
    near(track.voice.scan_head, 750);

    granello_track_release(&track, 1);
    granello_track_plan(&track, 32, &block);
    assert(block.count == 2);
    for (unsigned i = 0; i < 3; ++i) granello_track_plan(&track, 32, &block);
    assert(block.count == 0);
}

static void test_stop_retrigger_and_track_isolation(void)
{
    struct granello_track first = new_track(1);
    struct granello_track second = new_track(123456);
    struct granello_track_block a, b;
    struct granello_controls controls = base;
    controls.spray = 0.6;
    granello_track_controls(&first, &controls);
    granello_track_controls(&second, &controls);
    assert(granello_track_trig(&first, 1, 0, 0, NULL));
    assert(granello_track_trig(&second, 1, 0, 0, NULL));
    granello_track_plan(&first, 16, &a);
    granello_track_plan(&second, 16, &b);
    assert(a.count == 1 && b.count == 1);
    assert(fabs(a.grains[0].cursor - b.grains[0].cursor) > 1);

    assert(granello_track_trig(&first, 2, 0, 0, NULL));
    granello_track_release(&first, 1);
    granello_track_plan(&first, 16, &a);
    assert(a.count == 1 && first.voice.held);
    granello_track_stop(&first);
    granello_track_plan(&first, 16, &a);
    granello_track_plan(&second, 16, &b);
    assert(a.count == 0 && b.count == 1);
    near(b.grains[0].window, 16.0 / 79);
    assert(granello_track_trig(&first, 3, 0, 0, NULL));
    granello_track_plan(&first, 16, &a);
    assert(a.count == 1 && a.grains[0].window == 0);
}

static void test_sample_assignment_and_invalid_samples(void)
{
    struct granello_track track = new_track(71);
    struct granello_track_block block;
    assert(granello_track_trig(&track, 1, 0, 0, NULL));
    granello_track_plan(&track, 16, &block);
    assert(granello_track_sample(&track, &stereo));
    granello_track_plan(&track, 16, &block);
    assert(block.count == 1 && block.grains[0].window > 0);

    assert(granello_track_sample(&track, &mono));
    granello_track_plan(&track, 16, &block);
    assert(block.count == 0 && block.sample.left == block.sample.right);
    assert(granello_track_trig(&track, 2, 0, 0, NULL));
    granello_track_plan(&track, 16, &block);
    assert(block.count == 1 && block.sample.left == mono.left && block.sample.right == mono.left);

    struct granello_sample reused = mono;
    ++reused.generation;
    assert(granello_track_sample(&track, &reused));
    granello_track_plan(&track, 16, &block);
    assert(block.count == 0 && block.sample.generation == reused.generation);

    const struct granello_sample invalid[] = {
        {0, 0, 1001, 1000, 1}, {0x85000001, 0, 1001, 1000, 1}, {UINT32_MAX - 3, 0, 1001, 1000, 1},
        {0x85000000, 0, 0, 1000, 1}, {0x85000000, 0, 1001, 0, 1},
    };
    for (size_t i = 0; i < sizeof(invalid) / sizeof(invalid[0]); ++i) {
        assert(!granello_track_sample(&track, &invalid[i]));
        assert(!granello_track_trig(&track, 3, 0, 0, NULL));
        granello_track_plan(&track, 16, &block);
        assert(block.count == 0 && block.sample.frames == 0);
    }
    assert(granello_track_sample(&track, &stereo));
    assert(!granello_track_sample(&track, NULL));
}

int main(void)
{
    test_locks_and_unlocked_fallback();
    test_live_position_and_lfo();
    test_stop_retrigger_and_track_isolation();
    test_sample_assignment_and_invalid_samples();
    puts("Granello: 4 voice adapter tests passed");
}
