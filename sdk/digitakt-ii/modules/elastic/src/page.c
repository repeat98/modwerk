// SPDX-License-Identifier: GPL-3.0-or-later
#include <mk2/core.h>
#include <mk2/machines.h>
#include "timing.h"

// OS 1.17. Read the selected kit sound and fixed, bounded sample pool
// arrays only. No file opens, sample scans or writes to project data.
#define SLOT_NAME(s) ((const volatile uint8_t *)(uintptr_t)(0x405b6368u + 16u * (s)))
#define WORD(a) (*(const volatile uint32_t *)(uintptr_t)(a))
#define HALF(a) (*(const volatile uint16_t *)(uintptr_t)(a))
enum {
    TRACKS = 16, LOOP = 9, NO_TRACK = 16,
    PLAY = 26, SLOT = 28, BARS = 33,
    AMP_HOLD = 51, AMP_DEC = 52, AMP_MODE = 60,
};

// A pattern change can swap kits. Use one snapshot per callback, as
// the base does when choosing the player for each track.
enum { KIT_HEADER = 0x34, SOUND_STRIDE = 0x450 };
typedef const volatile uint8_t *Sounds;

static Sounds kit_sounds(uintptr_t kit)
{
    if ((kit & 1u) || kit < 0x40000000u || kit > 0x48000000u - KIT_HEADER - TRACKS * SOUND_STRIDE)
        return 0;
    return (Sounds)(kit + KIT_HEADER);
}

static Sounds active_sounds(void)
{
    return kit_sounds(WORD(0x80004704u));
}

static int is_loop(Sounds kit, unsigned t)
{
    return kit && t < TRACKS && kit[SOUND_STRIDE * t + 0xa2] == LOOP;
}

static int sustain(unsigned play, unsigned mode, unsigned hold, unsigned decay)
{
    // AHD's untouched envelope is NOTE / 64. Use NOTE / INF in the
    // audio frame only. Custom envelopes, ADSR and one-shots pass through.
    return (play == 0x100 || play == 0x200) && !mode && hold == 0x7f00 && decay == 0x4000;
}

struct sample {
    unsigned slot, frames, key, automatic;
};
static volatile struct sample cache[TRACKS]; // owned by the frame interrupt
static volatile unsigned correction[TRACKS]; // slot, G and tempo in one word
static Sounds volatile frame_kit;
static Sounds page_kit;
static unsigned page_track = NO_TRACK, last_view, dirty;

static unsigned project_tempo(void)
{
    uintptr_t p = WORD(0x4316501cu);
    if (p < 0x40000000u || p > 0x47fe0000u || (p & 1)) return 0;
    return WORD(p + 0x1db70u) / 12;
}

static unsigned frame_count(unsigned slot)
{
    if (slot >= 1024 || !(slot & 127)) return 0;
    unsigned bytes = WORD(0x405ba768u + slot * 4);
    unsigned stereo = ((const volatile uint8_t *)0x405ba368u)[slot];
    if (stereo > 1 || WORD(0x405bb768u + slot * 4) != 48000 || bytes > 0x20000000u)
        return 0;
    return bytes >> (1 + stereo);
}

static unsigned span_for(unsigned t, unsigned slot, unsigned g, unsigned automatic, unsigned frames)
{
    unsigned v = correction[t];
    unsigned tempo = v & 4095;
    if (tempo && (v >> 12) == (slot << 8 | g)) {
        unsigned span = span_at(frames, tempo);
        if (span >= MIN_SPAN && span <= MAX_SPAN) return span;
    }
    return choose_span(g, automatic);
}

void loop_frame(int16_t *values, int stride)
{
    if (stride != 71) return;
    Sounds kit = active_sounds();
    int changed = kit != frame_kit;
    for (unsigned t = 0; t < TRACKS; ++t, values += stride) {
        if (!is_loop(kit, t)) {
            if (cache[t].frames) { cache[t].frames = 0; correction[t] = 0; }
            continue;
        }
        if (sustain(values[PLAY], values[AMP_MODE], values[AMP_HOLD], values[AMP_DEC]))
            values[AMP_DEC] = 0x7f00;
        unsigned slot = (uint16_t)values[SLOT];
        unsigned frames = frame_count(slot);
        if (!frames) {
            cache[t].frames = 0;
            correction[t] = 0;
            values[BARS] = 0;
            continue;
        }
        unsigned key = WORD(0x405b1368u + 16 * slot);
        volatile struct sample *s = &cache[t];
        if (changed || s->slot != slot || s->frames != frames || s->key != key) {
            s->slot = slot;
            s->key = key;
            s->automatic = detect(frames, name_tempo(SLOT_NAME(slot)), project_tempo());
            s->frames = frames;
            correction[t] = 0;
        }
        // Only a change to the kit knob clears the temporary edit.
        // Parameter locks take precedence for the duration of their note.
        unsigned v = correction[t];
        if (v && ((v >> 12) & 255) != kit[SOUND_STRIDE * t + 0x56]) correction[t] = 0;
        unsigned g = (uint16_t)values[BARS] >> 8;
        values[BARS] = pack_span(span_for(t, slot, g, s->automatic, frames));
    }
    frame_kit = kit;
}

static unsigned selected(Sounds kit)
{
    const uint8_t *ui = fw_pattern_ui;
    unsigned t = ui ? fw_track_at(ui + 0x30) : NO_TRACK;
    return is_loop(kit, t) ? t : NO_TRACK;
}

static int on_main(const uint8_t *controller)
{
    const uint8_t *top = *(const uint8_t *const *)(controller + 0x18);
    if (!top || top == controller + 0x14) return 0;
    const uintptr_t *view = *(const uintptr_t *const *)(top + 8);
    return view && *view == (uintptr_t)fw_vt_main;
}

static unsigned read_span(Sounds kit, unsigned t, unsigned *frames, unsigned *g, unsigned *slot)
{
    Sounds sound = kit + SOUND_STRIDE * t;
    *slot = HALF(sound + 0x4c);
    *g = sound[0x56];
    *frames = frame_count(*slot);
    if (!*frames) return 0;
    if (frame_kit != kit)
        return choose_span(*g, detect(*frames, name_tempo(SLOT_NAME(*slot)), project_tempo()));
    struct sample s = cache[t];
    unsigned automatic = s.slot == *slot && s.frames == *frames && s.automatic
        ? s.automatic : detect(*frames, name_tempo(SLOT_NAME(*slot)), project_tempo());
    return span_for(t, *slot, *g, automatic, *frames);
}

void loop_tick(uint8_t *controller)
{
    if (dirty) { controller[0x20] = 1; dirty = 0; }
}

int loop_encoder(const uint8_t *brain, const int32_t *event)
{
    unsigned t = page_track;
    if (t >= TRACKS || !event[4] || !on_main(brain + 0x40)) return 0;
    Sounds kit = active_sounds();
    if (kit != page_kit || selected(kit) != t) return 0;
    if (event[3] == 7) {
        correction[t] = 0;
        dirty = 1;
        return 0; // let the stock encoder edit the actual BARS knob
    }
    if (event[3] != 1) return 0;
    unsigned frames, g, slot;
    unsigned span = read_span(kit, t, &frames, &g, &slot);
    if (!span) return 1;
    int bpm = (int)tempo_of(frames, span);
    int delta = event[4];
    if (delta > 80) delta = 80;
    if (delta < -80) delta = -80;
    bpm += fw_key_down(41) ? 10 * delta : delta;
    if (bpm < 300) bpm = 300;
    if (bpm > 3000) bpm = 3000;
    span = span_at(frames, bpm);
    if (span >= MIN_SPAN && span <= MAX_SPAN) {
        correction[t] = ((slot << 8 | g) << 12) | (unsigned)bpm;
        dirty = 1;
    }
    return 1;
}

// The stock first page has no page event. Verify its composed caption
// with the device's own font, including temporary value labels. Other
// pages on this track must keep their own controls.
static int caption(void *bmp, unsigned x, unsigned y, const char *text)
{
    static uint32_t obj[16];
    static uint8_t expected[1024];
    const uint32_t *head = bmp;
    if (head[1] != 128 || head[2] != 64 || !head[4]) return 0;
    const uint8_t *pixels = (const uint8_t *)(uintptr_t)head[4];
    for (unsigned i = 0; i < 16; ++i) obj[i] = head[i];
    obj[4] = (uint32_t)(uintptr_t)expected;
    for (unsigned i = x - 11; i <= x + 11; ++i) expected[8*i + y/8] = 0;
    fw_textf(obj, fw_font, x, y, 2, "%s", text);
    unsigned mask = 0xf8 >> (y % 8);
    for (unsigned i = x - 11; i <= x + 11; ++i) {
        unsigned offset = 8*i + y/8;
        if ((pixels[offset] ^ expected[offset]) & mask) return 0;
    }
    return 1;
}

static void selector(void *bmp, Sounds sound)
{
    static const char *const labels[] = {"BEAT", "FLOW", "GRAIN"};
    unsigned c = sound[0x4a];
    unsigned mode = c < 43 ? 0 : c < 85 ? 1 : 2;
    if (!caption(bmp, 85, 0, "BARS") && !caption(bmp, 33, 0, "HOLD")) return;
    if (!caption(bmp, 85, 27, "MODE") && !caption(bmp, 85, 27, labels[mode])) return;
    fw_fillrect(bmp, 72, 26, 98, 51, 0);
    for (unsigned i = 0; i < 3; ++i) {
        int y = 45 - 8 * i;
        fw_textf(bmp, fw_font_narrow, 85, y, 2, "%s", labels[i]);
        if (i == mode) fw_fillrect(bmp, 73, y - 1, 97, y + 5, -1);
    }
}

void loop_draw(void *bmp, const uint8_t *controller)
{
    unsigned now = core_machine_sample_views;
    int sample = now != last_view;
    last_view = now;
    page_track = NO_TRACK;
    if (!on_main(controller)) return;
    Sounds kit = active_sounds();
    unsigned t = selected(kit);
    if (t >= TRACKS) return;
    if (!sample) {
        selector(bmp, kit + SOUND_STRIDE * t);
        return;
    }
    page_track = t;
    page_kit = kit;
    unsigned frames, g, slot;
    unsigned span = read_span(kit, t, &frames, &g, &slot);
    // Keep the sample slot, status strip, waveform and level on screen.
    fw_fillrect(bmp, 18, 39, 98, 52, 0);
    fw_fillrect(bmp, 18, 0, 98, 8, 0);
    fw_textf(bmp, fw_font_narrow, 20, 46, 0, "A BPM");
    fw_textf(bmp, fw_font_narrow, 52, 46, 0, "G BARS");
    fw_textf(bmp, fw_font_narrow, 81, 46, 0, "SYNC");
    if (!span) {
        fw_textf(bmp, fw_font_narrow, 20, 39, 0, "CHOOSE SAMPLE");
        return;
    }
    unsigned bpm = tempo_of(frames, span);
    unsigned bars = (span * 100 + BAR / 2) / BAR;
    if (bpm < 10000)
        fw_textf(bmp, fw_font_narrow, 20, 39, 0, "%d.%d", bpm/10, bpm%10);
    else fw_textf(bmp, fw_font_narrow, 20, 39, 0, "---");
    if (span == MIN_SPAN)
        fw_textf(bmp, fw_font_narrow, 52, 39, 0, "1/8");
    else if (bars % 100)
        fw_textf(bmp, fw_font_narrow, 52, 39, 0, "%d.%02d", bars/100, bars%100);
    else fw_textf(bmp, fw_font_narrow, 52, 39, 0, "%d", bars/100);
    const char *mode = frame_kit == kit && correction[t] && (correction[t] >> 12) == (slot << 8 | g) ? "BPM" :
        g < 4 ? "AUTO" : g < 8 ? "/2" : g < 12 ? "X2" : "MAN";
    fw_textf(bmp, fw_font_narrow, 81, 39, 0, "%s", mode);
    Sounds sound = kit + SOUND_STRIDE * t + 0x14;
    if (sustain(HALF(sound + 2*PLAY), HALF(sound + 2*AMP_MODE),
                HALF(sound + 2*AMP_HOLD), HALF(sound + 2*AMP_DEC))) {
        fw_textf(bmp, fw_font_narrow, 59, 1, 2, "AMP NOTE / INF");
        return;
    }
    fw_textf(bmp, fw_font_narrow, 33, 1, 2, "HOLD");
    fw_textf(bmp, fw_font_narrow, 59, 1, 2, "LEN");
    fw_textf(bmp, fw_font_narrow, 85, 1, 2, "BARS");
}
