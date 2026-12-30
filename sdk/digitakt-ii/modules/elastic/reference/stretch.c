// SPDX-License-Identifier: GPL-3.0-or-later
// Stereo reference for the 48 kHz player. The caller supplies the length of one
// traversal in output frames. Only the analysis pass scans the whole source.
#include <math.h>
#include <stdint.h>
#include <stdlib.h>

enum { BEAT, FLOW, GRAIN };
enum { BLOCK = 32, BIN = 48, GUARD = 960, SEARCH = 240 };
enum { SUSTAIN = 1024, OVERLAP = 256, LEAD_IN = 144 };

typedef struct { float left, right; } Frame;

static Frame mix(Frame a, Frame b, float t)
{
    return (Frame){a.left + t * (b.left - a.left), a.right + t * (b.right - a.right)};
}

static float smooth(float t)
{
    return t*t*(3 - 2*t);
}

static double wrap(double x, int length)
{
    double pos = x - floor(x / length) * length;
    // A very small negative offset can round back up to length.
    return pos >= 0 && pos < length ? pos : 0;
}

static Frame read_sample(const Frame *s, int length, double x)
{
    x = wrap(x, length);
    int i = (int)x;
    return mix(s[i], s[i + 1 == length ? 0 : i + 1], (float)(x - i));
}

// Optional desktop playback filter. The search still uses the cheap linear
// reader so filter quality cannot change the chosen offsets. One shared table
// keeps the stereo pair in phase and limits aliases when tuning upward.
enum { TAPS = 32, PHASES = 512 };
typedef struct { float weights[PHASES + 1][TAPS]; } Sinc;

static void prepare(Sinc *table, double pitch)
{
    const double pi = acos(-1.0), cutoff = fmin(1.0, 1.0 / pitch);
    for (int p = 0; p <= PHASES; ++p) {
        double gain = 0;
        for (int j = 0; j < TAPS; ++j) {
            double x = j - (TAPS / 2 - 1) - (double)p / PHASES;
            double z = pi * x * cutoff;
            double w = 2 * pi * x / TAPS;
            double blackman = .42 + .5 * cos(w) + .08 * cos(2 * w);
            double c = (z == 0 ? 1 : sin(z) / z) * blackman;
            table->weights[p][j] = (float)c;
            gain += c;
        }
        for (int j = 0; j < TAPS; ++j) table->weights[p][j] /= (float)gain;
    }
}

typedef struct {
    const Frame *s;
    const Sinc *table;
    int n, start, end;
} Reader;

static Frame playback(const Reader *r, double pos)
{
    if (!r->table) return read_sample(r->s, r->n, pos);
    int loop = r->start < 0;
    if (loop) pos = wrap(pos, r->n);
    int i = (int)pos;
    int phase = (int)((pos - i) * PHASES + .5);
    const float *weights = r->table->weights[phase];
    double left = 0, right = 0;
    for (int j = 0; j < TAPS; ++j) {
        int k = i + j - (TAPS / 2 - 1);
        // Keep the next hit out of a protected tail. Unsegmented modes
        // read around the loop, including regions shorter than the filter.
        if (loop) {
            if (k < 0 || k >= r->n) k = (k % r->n + r->n) % r->n;
        } else {
            if (k < r->start) k = r->start;
            if (k >= r->end) k = r->end - 1;
        }
        left += r->s[k].left * (double)weights[j];
        right += r->s[k].right * (double)weights[j];
    }
    return (Frame){(float)left, (float)right};
}

// One map for both channels. A rise in broad-band energy or first differences
// can be an attack. Keep the start of the rising bin, even for an off-grid hit.
static int attacks(const Frame *s, int n, int *out, float threshold)
{
    float slow = 0, high = 0;
    int count = 0;
    for (int i = 0; i < n; i += BIN) {
        float e = 0, h = 0;
        for (int j = i; j < i + BIN && j < n; ++j) {
            Frame a = s[j], b = s[j ? j - 1 : n - 1];
            float l = a.left - b.left, r = a.right - b.right;
            e += a.left*a.left + a.right*a.right;
            h += l*l + r*r;
        }
        if (i && i - out[count - 1] >= GUARD &&
            (e > threshold * slow + 0.0001f || h > threshold * high + 0.0001f))
            out[count++] = i;
        if (!i) out[count++] = 0;
        slow += (e > slow ? .55f : .07f) * (e - slow);
        high += (h > high ? .55f : .07f) * (h - high);
    }
    out[count] = n;
    return count;
}

// Keep a grain that overruns its beat inside the quiet end of the segment.
// Crossfade the last few milliseconds into a second read one cycle earlier.
// At the wrap both reads meet at the same sample. Neither can reach the hit.
static Frame sample(const Reader *r, double pos, int guard)
{
    int end = r->end;
    if (!guard) return playback(r, pos);
    int span = (end - guard) / 2;
    if (span > SUSTAIN) span = SUSTAIN;
    int fade = span < OVERLAP ? span : OVERLAP;
    if (!span) return playback(r, fmin(pos, end - 1));
    if (pos < end - fade) return playback(r, pos);
    if (pos >= end) pos = end - span + wrap(pos - end, span);
    Frame a = playback(r, fmin(pos, end - 1));
    if (pos <= end - fade) return a;
    Frame b = playback(r, pos - span);
    return mix(a, b, smooth((float)(pos - (end - fade)) / fade));
}

// Coarse search followed by a fine search. Score both channels together
// (including stereo material that disappears when folded to mono).
static double align(Reader r, double tail, double target, double pitch, int guard)
{
    r.table = NULL;
    Frame a[32];
    for (int i = 0; i < 32; ++i)
        a[i] = sample(&r, tail + i * 6 * pitch, guard);
    double best = target;
    float score = -2;
    for (int pass = 0; pass < 2; ++pass) {
        int radius = pass ? 7 : SEARCH;
        double centre = best;
        for (int d = -radius; d <= radius; d += pass ? 1 : 8) {
            double pos = centre + d;
            if (guard && (pos < guard || pos >= r.end)) continue;
            float dot = 0, energy = 1e-10f;
            for (int i = 0; i < 32; ++i) {
                Frame b = sample(&r, pos + i * 6 * pitch, guard);
                dot += a[i].left*b.left + a[i].right*b.right;
                energy += b.left*b.left + b.right*b.right;
            }
            float similarity = dot / sqrtf(energy) - .000001f * (float)fabs(pos - target);
            if (similarity > score) { score = similarity; best = pos; }
        }
    }
    return best;
}

// Match the GRN curve in Amiga by duration. Round the 44.1 kHz cycle
// to the nearest output frame at 48 kHz, independent of tune and tempo.
static int cycle_frames(int grn)
{
    if (grn == -1) return 256;  // Original GRAIN interval, between GRN 23 and 24.
    int frames = 96 + grn * grn / 4;
    return (frames * 48000 + 22050) / 44100;
}

// Source and destination are disjoint interleaved stereo buffers. Reverse is
// handled by presenting the selected region in the desired order. No timer
// advances between calls. At a trig the first frame starts at the source edge.
int elastic_render(const Frame *s, int n, Frame *out, int frames, double period,
                   double pitch, int mode, float sensitivity, int sinc, int grn, int half_fade)
{
    if (!s || !out || n < 1 || n > 100000000 || frames < 1 || frames > 100000000 ||
        !(period >= 1 && (period <= 1e12 || period == INFINITY)) || !(pitch >= .03125 && pitch <= 32) ||
        mode < BEAT || mode > GRAIN || grn < -1 || grn > 127 ||
        (mode != GRAIN && (grn != -1 || half_fade)) ||
        !(sensitivity >= 0 && sensitivity <= 1)) return -1;

    // Infinite traversal time is freeze. The read heads still run at pitch.
    const double speed = n / period;
    if (speed == 1 && pitch == 1) {
        for (int i = 0; i < frames; ++i) out[i] = s[i % n];
        return 0;
    }
    int *markers = NULL, count = 0;
    if (mode == BEAT) {
        markers = malloc((size_t)(n / GUARD + 2) * sizeof(*markers));
        if (!markers) return -1;
        count = attacks(s, n, markers, 10 - 7 * sensitivity);
    }
    Sinc *table = NULL;
    if (sinc) {
        table = malloc(sizeof(*table));
        if (!table) { free(markers); return -1; }
        prepare(table, pitch);
    }
    Reader reader = {s, table, n, -1, n};
    const int hop = mode == GRAIN ? cycle_frames(grn) : mode == FLOW ? 1024 : 512;
    const int fade = half_fade ? hop / 2 : hop;
    int last_restart = 0;
    int age = 0, index = 0, guard = 0, end = n, lead = 0;
    double tail = 0, head = 0, previous = -1, next = INFINITY;
    for (int block = 0; block < frames; block += BLOCK) {
        for (int i = block; i < block + BLOCK && i < frames; ++i) {
            // Derive every destination from absolute time. Never feed an
            // alignment offset back into the next ideal source position.
            double phase = wrap(i * speed, n);
            int reset = i == 0;
            if (markers) {
                if (phase < previous) { index = 0; reset = 1; }
                while (index + 1 < count && phase >= markers[index + 1]) {
                    ++index;
                    reset = 1;
                }
            }
            previous = phase;
            if (reset) {
                age = 0;
                if (markers) {
                    reader.start = markers[index];
                    reader.end = end = markers[index + 1];
                    guard = markers[index] + (end - markers[index] < 2 * GUARD ?
                                              (end - markers[index]) / 2 : GUARD);
                    // Approach the next onset at playback pitch. Limit the
                    // overlap to the sustain, even on a very short segment.
                    lead = (int)fmin(LEAD_IN, (end - guard) / fmax(pitch, speed));
                    if (speed > 0) next = i + ceil((end - phase) / speed);
                    head = tail = markers[index];
                } else head = tail = phase;
            } else if (age >= hop && (!markers || (head >= guard && phase >= guard))) {
                tail = head;
                if (mode == GRAIN) {
                    // Short fades leave the second half exposed. Defer tiny
                    // corrections in that case, except when freezing a cycle.
                    double drift = (i - last_restart) * (pitch - speed);
                    if (!half_fade || speed == 0 || fabs(drift) > 16.0 * 48000 / 44100) {
                        head = phase;
                        last_restart = i;
                    }
                } else {
                    head = align(reader, tail, phase, pitch, guard);
                }
                age = 0;
            }
            Frame value;
            if (half_fade && age >= fade) {
                value = playback(&reader, head);
            } else {
                float t = (float)age / fade;
                if (!half_fade) t = t < 1 ? smooth(t) : 1;
                value = mix(sample(&reader, tail, guard), sample(&reader, head, guard), t);
            }
            if (lead && next - i <= lead) {
                double left = fmax(1, next - i);
                double pos = fmin(end - 1, end - left * pitch);
                float blend = smooth(1 - (float)(left - 1) / lead);
                value = mix(value, playback(&reader, pos), blend);
            }
            out[i] = value;
            tail += pitch;
            head += pitch;
            ++age;
        }
    }
    free(table);
    free(markers);
    return count;
}
