/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "granello.h"

#include <math.h>
#include <string.h>

static double clamp_control(double value, double minimum, double maximum, double fallback)
{
    return isfinite(value) ? fmin(maximum, fmax(minimum, value)) : fallback;
}

static double reflect(double position, double last)
{
    if (last == 0.0) return 0.0;
    if (position >= 0.0 && position <= last) return position;
    double period = 2.0 * last;
    double offset = fmod(position, period);
    if (offset < 0.0) offset += period;
    return offset > last ? period - offset : offset;
}

/* A reproducible per-voice PRNG for audio modulation. */
static double bipolar_noise(struct granello_voice *voice)
{
    uint32_t value = voice->random_state;
    value ^= value << 13;
    value ^= value >> 17;
    value ^= value << 5;
    voice->random_state = value;
    return (double)value / UINT32_MAX * 2.0 - 1.0;
}

bool granello_init(struct granello_voice *voice, const float *source, size_t frames,
                   double source_rate, double output_rate)
{
    if (!source || !granello_init_plan(voice, frames, source_rate, output_rate)) return false;
    voice->source = source;
    return true;
}

bool granello_init_plan(struct granello_voice *voice, size_t frames, double source_rate, double output_rate)
{
    if (frames == 0 || frames > SIZE_MAX / 2 ||
        !isfinite(source_rate) || source_rate < 1000.0 || source_rate > 384000.0 ||
        !isfinite(output_rate) || output_rate < 1000.0 || output_rate > 384000.0) {
        return false;
    }
    *voice = (struct granello_voice){
        .source_frames = frames, .source_rate = source_rate, .output_rate = output_rate,
    };
    return true;
}

size_t granello_voice_bytes(void)
{
    return sizeof(struct granello_voice);
}

void granello_note_on(struct granello_voice *voice, double position, uint32_t seed)
{
    voice->position = clamp_control(position, 0.0, 1.0, 0.0);
    voice->scan_head = voice->position * (double)(voice->source_frames - 1);
    voice->launch_phase = 1.0;
    voice->random_state = seed ? seed : 1;
    voice->held = true;
    memset(voice->grains, 0, sizeof(voice->grains));
}

void granello_note_off(struct granello_voice *voice)
{
    voice->held = false;
}

static void launch_grain(struct granello_voice *voice, unsigned length,
                         double mod_frames, double spray_frames, double last)
{
    for (size_t i = 0; i < GRANELLO_GRAINS; ++i) {
        struct granello_grain *grain = &voice->grains[i];
        if (grain->length) continue;

        double center = fmin(last, fmax(0.0, voice->scan_head + mod_frames));
        double offset = spray_frames == 0.0 ? 0.0 : spray_frames * bipolar_noise(voice);
        *grain = (struct granello_grain){.cursor = reflect(center + offset, last), .length = length};
        return;
    }
}

struct block_controls {
    double last, read_period, grain_step, scan_step, mod_frames, spray_frames, level, launch_rate;
    unsigned length;
};

static struct block_controls prepare_block(struct granello_voice *voice, const struct granello_controls *controls)
{
    double last = (double)(voice->source_frames - 1);
    double read_period = 2.0 * last;
    double position = clamp_control(controls->position, 0.0, 1.0, 0.0);
    if (position != voice->position) {
        voice->position = position;
        voice->scan_head = position * last;
    }

    double source_per_frame = voice->source_rate / voice->output_rate;
    double pitch = clamp_control(controls->tune, -48.0, 48.0, 0.0);
    double grain_step = source_per_frame * exp2(pitch / 12.0);
    if (read_period == 0.0) grain_step = 0.0;
    else if (grain_step >= read_period) grain_step = fmod(grain_step, read_period);
    double scan_step = source_per_frame * clamp_control(controls->scan, -1.0, 1.0, 0.0);
    double mod_frames = last * clamp_control(controls->position_mod, -1.0, 1.0, 0.0);
    double spray_frames = last * 0.1 * clamp_control(controls->spray, 0.0, 1.0, 0.0);
    double level = clamp_control(controls->level, 0.0, 1.0, 0.0);
    double density = clamp_control(controls->density, 0.0, 1.0, 0.0);
    double size_ms = clamp_control(controls->size_ms, GRANELLO_MIN_SIZE_MS, GRANELLO_MAX_SIZE_MS, 80.0);
    unsigned length = (unsigned)lround(size_ms * 0.001 * voice->output_rate);
    double sparse_period = 0.5 * voice->output_rate;
    double dense_period = (double)length / GRANELLO_GRAINS;
    double launch_rate = 1.0 / (sparse_period * pow(dense_period / sparse_period, density));

    return (struct block_controls){
        .last = last, .read_period = read_period, .grain_step = grain_step, .scan_step = scan_step,
        .mod_frames = mod_frames, .spray_frames = spray_frames, .level = level, .launch_rate = launch_rate,
        .length = length,
    };
}

static void advance_scan(struct granello_voice *voice, const struct block_controls *block)
{
    if (!voice->held) return;
    if (voice->launch_phase >= 1.0) {
        voice->launch_phase -= 1.0;
        launch_grain(voice, block->length, block->mod_frames, block->spray_frames, block->last);
    }
    voice->launch_phase += block->launch_rate;
    voice->scan_head = fmin(block->last, fmax(0.0, voice->scan_head + block->scan_step));
}

static void advance_grain(struct granello_grain *grain, const struct block_controls *block)
{
    grain->cursor += block->grain_step;
    if (grain->cursor >= block->read_period) grain->cursor -= block->read_period;
    if (++grain->age == grain->length) grain->length = 0;
}

void granello_render(struct granello_voice *voice, const struct granello_controls *controls,
                     float *output, size_t frames)
{
    if (!voice->source) {
        memset(output, 0, frames * 2 * sizeof(*output));
        return;
    }
    struct block_controls block = prepare_block(voice, controls);

    for (size_t frame = 0; frame < frames; ++frame) {
        advance_scan(voice, &block);

        double left = 0.0;
        double right = 0.0;
        double weight = 0.0;
        for (size_t i = 0; i < GRANELLO_GRAINS; ++i) {
            struct granello_grain *grain = &voice->grains[i];
            if (!grain->length) continue;

            double cursor = grain->cursor <= block.last ? grain->cursor : block.read_period - grain->cursor;
            size_t index = (size_t)cursor;
            size_t next = index + (index < voice->source_frames - 1);
            double fraction = cursor - (double)index;
            const float *first = voice->source + index * 2;
            const float *second = voice->source + next * 2;

            /* A squared parabola has zero slope at both ends. */
            double phase = (double)grain->age / (grain->length - 1);
            double window = 4.0 * phase * (1.0 - phase);
            window *= window;
            left += window * (first[0] + fraction * (second[0] - first[0]));
            right += window * (first[1] + fraction * (second[1] - first[1]));
            weight += window;
            advance_grain(grain, &block);
        }

        double gain = block.level / fmax(1.0, weight);
        output[frame * 2] = (float)(left * gain);
        output[frame * 2 + 1] = (float)(right * gain);
    }
}

size_t granello_plan_block(struct granello_voice *voice, const struct granello_controls *controls,
                           struct granello_span spans[GRANELLO_SPANS], unsigned frames)
{
    if (!frames || frames > GRANELLO_BLOCK) return 0;
    struct block_controls block = prepare_block(voice, controls);
    unsigned span_end[GRANELLO_GRAINS] = {0};
    size_t count = 0;

    for (unsigned frame = 0; frame < frames; ++frame) {
        advance_scan(voice, &block);
        for (size_t i = 0; i < GRANELLO_GRAINS; ++i) {
            struct granello_grain *grain = &voice->grains[i];
            if (!grain->length) continue;
            if (frame >= span_end[i]) {
                unsigned length = grain->length - grain->age;
                if (length > frames - frame) length = frames - frame;
                spans[count++] = (struct granello_span){
                    .cursor = grain->cursor, .stride = block.grain_step,
                    .window = (double)grain->age / (grain->length - 1), .advance = 1.0 / (grain->length - 1),
                    .offset = frame, .frames = length,
                };
                span_end[i] = frame + length;
            }
            advance_grain(grain, &block);
        }
    }
    return count;
}
