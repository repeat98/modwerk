/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The base's voices.c on synthetic kits and patterns at OS 1.17's addresses. PERFORM KIT as stock does it: the
 * pattern's kit is copied to the spare kit and that one is on; off, the pattern's kit is on again. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include "../machines/digitakt-ii/elekloader/modwerk/voices.c"

#define KITS 0x426532b8u
#define KIT 0x5574u
const uint32_t core_store_layout[5] = {KITS, KIT};
static int kit_on;
int core_kit_on(void) { return kit_on; }
const char fw_font_menu[1];
void core_addrow(void *a, const void *const b[4], void *c) {}
void core_voice_row_label(void) {}
uintptr_t fw_op_new(uint32_t n) { return 0; }
int fw_textbox(void *a, const void *b, int c, int d, int e, int f, const char *g, const char *h, ...) { return 0; }
void *fw_memcpy(void *to, const void *from, uint32_t n) { return memcpy(to, from, n); }
void fw_fillrect(void *a, int b, int c, int d, int e, int f) {}
void fw_invalidate(void *a) {}
const void *volatile fw_pattern_ui;
unsigned int fw_track_at(const void *a) { return 0; }

static int failed;

static void reserve(uint32_t from, uint32_t to)
{
    from &= ~0xffffu;
    void *const at = (void *)(uintptr_t)from;
    assert(mmap(at, to - from, PROT_READ | PROT_WRITE, MAP_ANONYMOUS | MAP_PRIVATE | MAP_FIXED_NOREPLACE, -1, 0) == at);
}

static uint8_t *sound(unsigned kit, unsigned track) { return (uint8_t *)(uintptr_t)(KITS + KIT * kit + 0x34 + 0x450 * track); }
static uint8_t *settings(unsigned pattern, unsigned track)
{
    return (uint8_t *)(uintptr_t)(PATTERN_BASE + PATTERN_STRIDE * pattern + TRACK_STRIDE * track + TRACK_SETTINGS);
}
static int all(const uint8_t *p, unsigned n, uint8_t v) { while (n--) if (*p++ != v) return 0; return 1; }
static int sounds(unsigned kit, unsigned track, uint8_t v) { return all(sound(kit, track), SOUND_STRIDE, v); }
static void select_kit(unsigned kit)
{
    *(uint32_t *)0x80004704u = KITS + KIT * kit;
    kit_on = kit < CORE_KITS ? (int)kit : -1;
}
static void perform(int on, unsigned pattern)
{
    if (on) memcpy((void *)(uintptr_t)(KITS + KIT * CORE_KITS), (void *)(uintptr_t)(KITS + KIT * pattern), KIT);
    select_kit(on ? CORE_KITS : pattern);
}
static void play(void) { for (unsigned n = 0; n < 64; ++n) core_voice_frame(); }
static void set(unsigned count) { voices[0] = count; regroup(); play(); }

/* Pattern p's track t sounds 0x10 * (p + 1) + t + 1. */
static uint8_t own(unsigned p, unsigned t) { return 0x10 * (p + 1) + t + 1; }
static void start(unsigned pattern)
{
    for (unsigned p = 0; p < 2; ++p)
        for (unsigned t = 0; t < TRACKS; ++t) {
            memset(sound(p, t), own(p, t), SOUND_STRIDE);
            memset(settings(p, t), own(p, t), TRACK_SETTINGS_BYTES);
        }
    *(uint32_t *)0x4316501cu = PATTERN_BASE + PATTERN_STRIDE * pattern;
    select_kit(pattern);
    load_voices(0);
}
static void check(const char *name, unsigned pattern)
{
    if (sounds(pattern, 1, own(pattern, 1)) && all(settings(pattern, 1), TRACK_SETTINGS_BYTES, own(pattern, 1)) &&
        sounds(pattern, 0, own(pattern, 0)) && sounds(!pattern, 1, own(!pattern, 1))) return;
    fprintf(stderr, "%s, pattern %u: track 2 has sound %02x, settings %02x\n", name, pattern, *sound(pattern, 1),
            *settings(pattern, 1));
    ++failed;
}

int main(void)
{
    reserve(PATTERN_BASE, PATTERN_BASE + 2 * PATTERN_STRIDE);
    reserve(KITS, KITS + KIT * (CORE_KITS + 1));
    reserve(0x43160000u, 0x43170000u);
    reserve(0x47db0000u, 0x47dc0000u);
    reserve(0x80000000u, 0x80010000u);
    for (unsigned p = 0; p < 2; ++p) {
        /* The five rows of #3135. */
        start(p); set(2); assert(sounds(p, 1, own(p, 0))); set(1);
        check("2, then 1, off", p);
        start(p); set(2); perform(1, p); play(); perform(0, p); play(); set(1);
        check("2 before, on and off, 1", p);
        start(p); set(2); perform(1, p); play(); set(1);
        if (!sounds(CORE_KITS, 1, own(p, 1))) { fprintf(stderr, "the performance keeps the lead's sound\n"); ++failed; }
        perform(0, p); play();
        check("2 before, 1 during", p);
        start(p); perform(1, p); set(2); assert(sounds(CORE_KITS, 1, own(p, 0))); set(1); perform(0, p); play();
        check("2 and 1 during", p);
        start(p); perform(1, p); set(2); perform(0, p); play(); assert(sounds(p, 1, own(p, 0))); set(1);
        check("2 during, 1 after", p);
        /* Edited while performing, then linked: the edit goes with the performance. */
        start(p); perform(1, p); memset(sound(CORE_KITS, 1), 0x77, SOUND_STRIDE); set(2); perform(0, p); play(); set(1);
        check("edited, linked during, 1 after", p);
        /* The pattern changed while performing: the kit the track came from gets it back. */
        start(p); set(2); perform(1, p); *(uint32_t *)0x4316501cu = PATTERN_BASE + PATTERN_STRIDE * !p; voices[0] = 1;
        regroup();
        if (!sounds(p, 1, own(p, 1))) { fprintf(stderr, "another pattern: the first kit keeps the copy\n"); ++failed; }
    }
    if (!failed) puts("ok");
    return failed;
}
