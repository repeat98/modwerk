/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "granello.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

enum { SOURCE_FRAMES = 1001, RATE = 1000 };
static float stereo[SOURCE_FRAMES * 2];

static struct granello_voice new_voice(void)
{
    struct granello_voice voice;
    assert(granello_init(&voice, stereo, SOURCE_FRAMES, RATE, RATE));
    return voice;
}

static struct granello_controls defaults(void)
{
    return (struct granello_controls){.size_ms = 80, .position = 0.25, .level = 1};
}

static void near(double actual, double expected)
{
    assert(fabs(actual - expected) < 1e-6);
}

static void test_stereo_and_level(void)
{
    struct granello_voice voice = new_voice();
    struct granello_controls controls = defaults();
    float output[80 * 2];

    granello_note_on(&voice, controls.position, 0);
    granello_render(&voice, &controls, output, 80);
    near(output[0], 0);
    near(output[79 * 2], 0);
    assert(output[40 * 2] > 0);
    near(output[40 * 2 + 1], -0.5 * output[40 * 2]);

    float full_level = output[40 * 2];
    controls.level = 0.25;
    granello_note_on(&voice, controls.position, 0);
    granello_render(&voice, &controls, output, 80);
    near(output[40 * 2], full_level * 0.25);
}

static void test_scan_freeze_and_pitch(void)
{
    struct granello_voice low = new_voice();
    struct granello_voice high = new_voice();
    struct granello_controls controls = defaults();
    float a[100 * 2], b[100 * 2];

    granello_note_on(&low, controls.position, 1);
    granello_note_on(&high, controls.position, 1);
    controls.scan = 0.5;
    granello_render(&low, &controls, a, 80);
    controls.tune = 12;
    granello_render(&high, &controls, b, 80);
    near(low.scan_head, 290.0);
    near(high.scan_head, low.scan_head);
    assert(b[40 * 2] > a[40 * 2]);

    controls.scan = -0.5;
    granello_render(&low, &controls, a, 20);
    near(low.scan_head, 280.0);
    controls.scan = 0;
    controls.density = 1;
    for (unsigned block = 0; block < 10; ++block) {
        granello_render(&low, &controls, a, 100);
        near(low.scan_head, 280.0);
        assert(a[50 * 2] > 0.2);
    }
    granello_note_on(&low, controls.position, 1);
    near(low.scan_head, 250.0);
    granello_render(&low, &controls, a, 1);
    near(low.grains[0].cursor - 2.0, 250.0);
}

static void test_position_moves_only_new_grains(void)
{
    struct granello_voice voice = new_voice();
    struct granello_controls controls = defaults();
    float output[20 * 2];

    controls.density = 1;
    granello_note_on(&voice, controls.position, 1);
    granello_render(&voice, &controls, output, 20);
    near(voice.grains[0].cursor, 270.0);

    controls.position = 0.75;
    granello_render(&voice, &controls, output, 1);
    near(voice.grains[0].cursor, 271.0);
    near(voice.grains[1].cursor, 751.0);

    controls.position_mod = -0.25;
    granello_render(&voice, &controls, output, 20);
    near(voice.grains[0].cursor, 291.0);
    near(voice.grains[1].cursor, 771.0);
    near(voice.grains[2].cursor, 501.0);
    near(voice.scan_head, 750.0);
}

static void test_locked_steps_and_unlocked_fallback(void)
{
    struct granello_voice voice = new_voice();
    struct granello_controls controls = defaults();
    const double pattern[] = {0.0, 0.22, 0.58, 0.83, controls.position};
    float output[2];

    for (size_t step = 0; step < sizeof(pattern) / sizeof(pattern[0]); ++step) {
        controls.position = pattern[step];
        granello_note_on(&voice, controls.position, 1);
        granello_render(&voice, &controls, output, 1);
        near(voice.grains[0].cursor - 1.0, pattern[step] * (SOURCE_FRAMES - 1));
    }
}

static double first_origin(double spray, uint32_t seed)
{
    struct granello_voice voice = new_voice();
    struct granello_controls controls = defaults();
    float output[2];
    controls.spray = spray;
    granello_note_on(&voice, controls.position, seed);
    granello_render(&voice, &controls, output, 1);
    return voice.grains[0].cursor - 1.0;
}

static void test_spray(void)
{
    near(first_origin(0.0, 100), 250.0);
    near(first_origin(0.0, 123456), 250.0);
    double origin = first_origin(0.5, 100);
    near(origin, first_origin(0.5, 100));
    assert(fabs(origin - 250.0) <= 50.0);
    assert(fabs(origin - first_origin(0.5, 123456)) > 1.0);
}

static void test_size_and_density(void)
{
    struct granello_voice sparse = new_voice();
    struct granello_voice dense = new_voice();
    struct granello_controls controls = defaults();
    float output[100 * 2];

    controls.size_ms = 12;
    granello_note_on(&sparse, controls.position, 1);
    granello_render(&sparse, &controls, output, 100);
    assert(output[6 * 2] > 0.1);
    for (size_t frame = 12; frame < 100; ++frame) near(output[frame * 2], 0);

    controls.size_ms = 240;
    controls.density = 1;
    granello_note_on(&dense, controls.position, 1);
    granello_render(&dense, &controls, output, 100);
    assert(dense.grains[0].length == 240 && dense.grains[1].length == 240);
    controls.size_ms = 80;
    granello_render(&dense, &controls, output, 40);
    assert(dense.grains[0].length == 240 && dense.grains[2].length == 80);
    for (size_t frame = 0; frame < 40; ++frame) assert(output[frame * 2] > 0.1);
}

static void test_source_rate_edges_and_release(void)
{
    const float single[] = {0.25f, -0.75f};
    struct granello_voice voice;
    struct granello_controls controls = defaults();
    float output[300 * 2];
    assert(!granello_init(&voice, single, 0, RATE, RATE));
    assert(!granello_init(&voice, single, 1, NAN, RATE));
    assert(granello_init(&voice, single, 1, RATE * 2, RATE));
    controls.scan = -1;
    controls.tune = 48;
    controls.density = 1;
    controls.spray = 1;
    granello_note_on(&voice, controls.position, 1);
    granello_render(&voice, &controls, output, 300);
    for (size_t frame = 0; frame < 300; ++frame) {
        assert(output[frame * 2] >= 0.0 && output[frame * 2] <= 0.25);
        near(output[frame * 2 + 1], output[frame * 2] * -3.0);
    }
    assert(output[299 * 2] > 0.1);
    near(voice.scan_head, 0);

    granello_note_off(&voice);
    granello_render(&voice, &controls, output, 300);
    assert(output[0] > 0.1);
    for (size_t frame = 80; frame < 300; ++frame) near(output[frame * 2], 0);

    const float pair[] = {0.25f, -0.75f, -0.5f, 0.1f};
    assert(granello_init(&voice, pair, 2, RATE * 2, RATE));
    controls.position = 1.0;
    controls.scan = 1.0;
    granello_note_on(&voice, controls.position, 1);
    granello_render(&voice, &controls, output, 300);
    near(voice.scan_head, 1.0);
    for (size_t i = 0; i < 300 * 2; ++i) assert(isfinite(output[i]));

    assert(granello_init(&voice, stereo, SOURCE_FRAMES, RATE * 2, RATE));
    controls = defaults();
    controls.scan = -1;
    granello_note_on(&voice, controls.position, 1);
    granello_render(&voice, &controls, output, 10);
    near(voice.scan_head, 230.0);
    near(voice.grains[0].cursor, 270.0);
}

static void test_fractional_read_reflects_at_each_edge(void)
{
    const float three[] = {0.0f, 0.0f, 0.5f, -0.5f, 1.0f, -1.0f};
    struct granello_voice voice;
    struct granello_controls controls = defaults();
    float output[12 * 2];
    assert(granello_init(&voice, three, 3, 1500, RATE));
    controls.position = 0.75;
    controls.size_ms = 12;
    granello_note_on(&voice, controls.position, 1);
    granello_render(&voice, &controls, output, 12);

    for (size_t frame = 0; frame < 12; ++frame) {
        double phase = (double)frame / 11.0;
        double window = 4.0 * phase * (1.0 - phase);
        double cursor = fmod(1.5 + (double)frame * 1.5, 4.0);
        double position = cursor <= 2.0 ? cursor : 4.0 - cursor;
        near(output[frame * 2], window * window * position / 2.0);
        near(output[frame * 2 + 1], -output[frame * 2]);
    }
}

static void test_render_is_independent_of_block_size(void)
{
    struct granello_voice whole = new_voice();
    struct granello_voice split = new_voice();
    struct granello_controls controls = defaults();
    float reference[512 * 2], blocks[512 * 2];
    controls.scan = 0.8;
    controls.spray = 1;
    controls.density = 0.9;
    granello_note_on(&whole, controls.position, 42);
    granello_note_on(&split, controls.position, 42);

    granello_render(&whole, &controls, reference, 512);
    granello_render(&split, &controls, blocks, 17);
    granello_render(&split, &controls, blocks + 17 * 2, 128);
    granello_render(&split, &controls, blocks + 145 * 2, 367);
    assert(memcmp(reference, blocks, sizeof(reference)) == 0);
}

static void test_block_plan_keeps_up_with_grain_reuse(void)
{
    struct granello_voice reference = new_voice();
    struct granello_voice planner = new_voice();
    struct granello_controls controls = defaults();
    struct granello_span spans[GRANELLO_SPANS];
    float output[GRANELLO_BLOCK * 2];
    controls.size_ms = 12;
    controls.density = 1;
    controls.scan = 0.7;
    controls.spray = 0.25;
    granello_note_on(&reference, controls.position, 42);
    granello_note_on(&planner, controls.position, 42);

    for (unsigned block = 0; block < 20; ++block) {
        if (block == 8) controls.scan = 0;
        if (block == 12) controls.position = 0.725;
        if (block == 17) {
            granello_note_off(&reference);
            granello_note_off(&planner);
        }
        size_t count = granello_plan_block(&planner, &controls, spans, GRANELLO_BLOCK);
        granello_render(&reference, &controls, output, GRANELLO_BLOCK);
        assert(count <= GRANELLO_SPANS);
        if (block < 17) assert(count > GRANELLO_GRAINS);
        if (block > 17) assert(count == 0);
        for (size_t i = 0; i < count; ++i) {
            assert(spans[i].frames > 0);
            assert(spans[i].offset + spans[i].frames <= GRANELLO_BLOCK);
        }
        near(planner.scan_head, reference.scan_head);
        near(planner.launch_phase, reference.launch_phase);
        assert(planner.random_state == reference.random_state);
        for (size_t i = 0; i < GRANELLO_GRAINS; ++i) {
            near(planner.grains[i].cursor, reference.grains[i].cursor);
            assert(planner.grains[i].age == reference.grains[i].age);
            assert(planner.grains[i].length == reference.grains[i].length);
        }
    }
}

int main(void)
{
    for (size_t frame = 0; frame < SOURCE_FRAMES; ++frame) {
        stereo[frame * 2] = (float)frame / (SOURCE_FRAMES - 1);
        stereo[frame * 2 + 1] = -0.5f * stereo[frame * 2];
    }
    test_stereo_and_level();
    test_scan_freeze_and_pitch();
    test_position_moves_only_new_grains();
    test_locked_steps_and_unlocked_fallback();
    test_spray();
    test_size_and_density();
    test_source_rate_edges_and_release();
    test_fractional_read_reflects_at_each_edge();
    test_render_is_independent_of_block_size();
    test_block_plan_keeps_up_with_grain_reuse();
    puts("Granello: 10 tests passed");
}
