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
static Frame sample(const Frame *s, int n, double pos, int guard, int end)
{
    if (!guard) return read_sample(s, n, pos);
    int span = (end - guard) / 2;
    if (span > SUSTAIN) span = SUSTAIN;
    int fade = span < OVERLAP ? span : OVERLAP;
    if (!span) return read_sample(s, n, fmin(pos, end - 1));
    if (pos < end - fade) return read_sample(s, n, pos);
    if (pos >= end) pos = end - span + wrap(pos - end, span);
    Frame a = read_sample(s, n, fmin(pos, end - 1));
    if (pos <= end - fade) return a;
    Frame b = read_sample(s, n, pos - span);
    return mix(a, b, smooth((float)(pos - (end - fade)) / fade));
}

// Coarse search followed by a fine search. Score both channels together
// (including stereo material that disappears when folded to mono).
static double align(const Frame *s, int n, double tail, double target,
                    double pitch, int guard, int end)
{
    Frame a[32];
    for (int i = 0; i < 32; ++i)
        a[i] = sample(s, n, tail + i * 6 * pitch, guard, end);
    double best = target;
    float score = -2;
    for (int pass = 0; pass < 2; ++pass) {
        int radius = pass ? 7 : SEARCH;
        double centre = best;
        for (int d = -radius; d <= radius; d += pass ? 1 : 8) {
            double pos = centre + d;
            if (guard && (pos < guard || pos >= end)) continue;
            float dot = 0, energy = 1e-10f;
            for (int i = 0; i < 32; ++i) {
                Frame b = sample(s, n, pos + i * 6 * pitch, guard, end);
                dot += a[i].left*b.left + a[i].right*b.right;
                energy += b.left*b.left + b.right*b.right;
            }
            float similarity = dot / sqrtf(energy) - .000001f * (float)fabs(pos - target);
            if (similarity > score) { score = similarity; best = pos; }
        }
    }
    return best;
}

// Source and destination are disjoint interleaved stereo buffers. Reverse is
// handled by presenting the selected region in the desired order. No timer
// advances between calls. At a trig the first frame starts at the source edge.
int elastic_render(const Frame *s, int n, Frame *out, int frames, double period,
                   double pitch, int mode, float sensitivity)
{
    if (!s || !out || n < 1 || n > 100000000 || frames < 1 || frames > 100000000 ||
        !(period >= 1 && (period <= 1e12 || period == INFINITY)) || !(pitch >= .03125 && pitch <= 32) ||
        mode < BEAT || mode > GRAIN || !(sensitivity >= 0 && sensitivity <= 1)) return -1;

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
    const int hop = mode == FLOW ? 1024 : mode == BEAT ? 512 : 256;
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
                    end = markers[index + 1];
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
                head = mode == GRAIN ? phase : align(s, n, tail, phase, pitch, guard, end);
                age = 0;
            }
            float t = (float)age / hop;
            t = t < 1 ? smooth(t) : 1;
            Frame value = mix(sample(s, n, tail, guard, end), sample(s, n, head, guard, end), t);
            if (lead && next - i <= lead) {
                double left = fmax(1, next - i);
                double pos = fmin(end - 1, end - left * pitch);
                float blend = smooth(1 - (float)(left - 1) / lead);
                value = mix(value, read_sample(s, n, pos), blend);
            }
            out[i] = value;
            tail += pitch;
            head += pitch;
            ++age;
        }
    }
    free(markers);
    return count;
}
