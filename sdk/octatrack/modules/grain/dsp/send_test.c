/* SPDX-License-Identifier: MIT
 * test_dsp.py's ColdFire end: one packet of random grains, by gran_render and by gran_send, from the same engine. */
#define GRAN_SEND
#include "../gran.c"
#include <string.h>

enum { FRAMES = 1024 };
static uint8_t data[6 * FRAMES];
static unsigned stride;
static uint32_t seed = 1;
static uint32_t rnd(uint32_t n) { seed = seed * 1664525u + 1013904223u; return (seed >> 8) % n; }

/* Pages of 97 frames, the fourth of them missing. */
static uintptr_t page(const void *ctx, uint32_t frame, uint32_t *first, uint32_t *count)
{
    (void)ctx;
    *first = frame / 97u * 97u;
    *count = FRAMES - *first < 97u ? FRAMES - *first : 97u;
    return *first == 3u * 97u ? 0 : (uintptr_t)(data + *first * stride);
}

static GranEngine now, plain, refused;
static GranSample sample;
static GranParams params;
static int32_t whole;
static uint32_t frac;

/* A new note: `grains` sounding ones beside those born on the way. loud: full-scale samples, wide open. */
void note(uint32_t s, unsigned bytes, unsigned channels, unsigned shape, unsigned edge, unsigned grains, int loud, int32_t w, uint32_t f)
{
    seed = s;
    for (unsigned i = 0; i < sizeof data; ++i) data[i] = loud ? (rnd(2) ? 0x7f : 0x80) : (uint8_t)rnd(256);
    stride = bytes * channels;
    sample = (GranSample){.bytes = bytes, .channels = channels, .count = loud ? FRAMES : 900 + rnd(FRAMES - 900), .locate = page};
    params = (GranParams){.shape = shape, .dir = rnd(128), .pan = loud ? 0 : rnd(128), .spray = rnd(128)};
    whole = w; frac = f;
    gran_init(&now);
    GranTrack *t = &now.t[2];
    t->edge = edge; t->pos = rnd(sample.count); t->spray = rnd(sample.count); t->count = sample.count;
    t->len = 20 + rnd(900); t->spacing = 1 + rnd(t->len); t->on = 1; t->cd = grains < 6 ? 5 + rnd(200) : rnd(9);
    for (unsigned k = 0; k < grains; ++k)
        t->g[k] = (GranGrain){.idx = rnd(sample.count), .fr = rnd(1u << 24) << 8, .left = rnd(8) ? 1 + rnd(400) : 1 + rnd(20), .ph = rnd(1u << 24),
                              .phs = 0x1000000u / (1 + rnd(900)), .rev = rnd(2), .pan = loud ? 0 : (int32_t)rnd(65536) - 32768};
}

/* n frames into the record's last packet, `at` bytes in: the PCM gran_render plays, what gran_unsend plays, and the
 * record's bytes. Returns the runs sent, + 8 with a residual; -1 when the three engines part. */
int packet(uint8_t *record, unsigned at, unsigned n, int32_t *want, int32_t *without)
{
    StereoSum mix[SEND_FRAMES];
    unsigned room = (336 - at - 16) / 2;
    plain = refused = now;
    gran_render(&plain, 2, &params, &sample, whole, frac, want, n);
    if (!gran_sendable(n, room)) return -2;
    int sends = gran_send(&now, 2, &params, &sample, whole, frac, (Half *)(void *)(record + at + 16), room, n, mix);
    for (unsigned k = 0; k < GRAN_MAX; ++k) if (send_to[k]) return -1;
    plain.t[2].pg = now.t[2].pg;    /* the last page read: the grains are read in another order */
    if (memcmp(&now.t[2], &plain.t[2], sizeof plain.t[2]) || now.seed != plain.seed || now.pseed != plain.pseed) return -1;
    if (!sends) { memset(without, 0, 8 * n); return 0; }
    int control = record[at + 16] << 8 | record[at + 17];
    /* gran_unsend plays into the words it reads: here, into a copy. */
    static int32_t copy[84];
    memcpy(copy, record + at + 16, 320 - at);
    gran_unsend(mix, copy, n);
    memcpy(without, copy, 8 * n);
    return control & 15;
}
