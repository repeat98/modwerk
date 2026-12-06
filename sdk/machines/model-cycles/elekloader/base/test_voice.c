// SPDX-License-Identifier: GPL-3.0-or-later
// voice.c with machines.c, switches.c and params.c on the host (sdk/tests/test_machine_base.py): k 31's descriptor at
// boot, MACHINES + DECAY and LFO + MACHINES + DECAY with and without an owner, the formatter, the knob's pictures,
// MACHINES as a modifier, k 31 and its destinations in the record, and the voice hooks switching the voice loop's
// updates.
// cc -std=c11 -DMODWERK_HOST -DMODWERK_RUNTIME_EVENTS -I . -I <loader> -I <upload> -I <include>
//     machines.c switches.c params.c voice.c test_voice.c
#include <stdio.h>
#include <string.h>
#include "loader.h"
#include "mc/machine.h"
#include "mc/voice.h"

uint8_t mw_test_stock_desc[76 * 56];
extern uint8_t mw_desc[];
extern uint32_t mw_update[];
static uintptr_t volatile words[RUNTIME_SITE_EVENT_WORDS];
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = RUNTIME_SITE_EVENT_ROWS(words);
#define HOOK_ROW (modwerk_runtime_event_row[MODWERK_MW_VOICE_HOOKS - RUNTIME_EVENTS])
#define WORD_ROW (modwerk_runtime_event_row[MODWERK_MW_SOUND_WORD - RUNTIME_EVENTS])

void mw_machines_boot(void);
void mw_params_boot(void);
void mw_voice_boot(void);
void mw_voice_tick(void *ctrl);
void mw_voice_update(int32_t pmod, char *voice, const char *params);
uint32_t mw_param_knob(void *view, uint32_t knob, uint32_t func, int32_t track);
uint32_t mw_param_lfo(uint32_t knob, uint32_t stock);
int mw_params_take(unsigned slot);
void mw_params_saved(uint8_t *rec, const uint8_t *sound);
void mw_params_loaded(uint8_t *sound, const uint8_t *rec);
void mw_test_fmt_word(int32_t v, char *buf);
const char *mw_test_word_name(int label);
int mw_test_hooked(void);
int mw_test_word_pictures(void);
void mw_test_draw_word(void *bitmap, int32_t x, int32_t y, int32_t v);
int32_t mw_test_keep_word(void *dest, const void *src, int32_t op);
static const void *drawn;
static int32_t drawn_x, drawn_y;
extern const uintptr_t *mw_test_linked[4];
extern void (*mw_test_draw)(void *bitmap, const void *picture, int32_t x, int32_t y);
static void draw(void *bitmap, const void *picture, int32_t x, int32_t y) { (void)bitmap; drawn = picture, drawn_x = x, drawn_y = y; }
void mw_test_mark(void *bmp, int x0, int y0, int x1, int y1, int f) { (void)bmp; (void)x0; (void)y0; (void)x1; (void)y1; (void)f; }

static int failed;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

// the OS, played by the test
static int held_machines;
static uint8_t sounds[6][100], ui[80][100], targets[6][66];
static uint8_t *playing[6];
int mw_test_held(int key) { return key == 5 ? held_machines : 0; }
int mw_test_selected(void) { return 0; }
uint8_t *mw_test_sound(int track) { return track >= 0 && track < 6 ? sounds[track] : 0; }
uint8_t *mw_test_track_sound(void *track) { return (uint8_t *)track; }
int mw_test_list_open(void *view) { (void)view; return 0; }
int mw_test_released(void *event) { (void)event; return 0; }
void mw_test_view_leds(void *view) { (void)view; }
uint8_t *mw_test_ui(unsigned d) { return ui[d]; }
uint32_t mw_test_lookup(void *view, uint32_t knob, uint32_t func, int32_t track) { (void)view; (void)func; (void)track; return 100 + knob; }
uint8_t *mw_test_playing(unsigned t) { return playing[t]; }
uint8_t *mw_test_targets(unsigned t) { return targets[t]; }

static int32_t field(unsigned d, unsigned off) { int32_t v; memcpy(&v, mw_desc + 56 * d + off, 4); return v; }
static unsigned be16(const uint8_t *a) { return (unsigned)a[0] << 8 | a[1]; }
static void put16(uint8_t *a, unsigned v) { a[0] = (uint8_t)(v >> 8), a[1] = (uint8_t)v; }

static void ms(int32_t v, char *buf) { sprintf(buf, "%dm", (int)v); }
static const struct mw_sound_word attack = { MW_SOUND_WORD_ABI, 0, 127, "Amp Attack", "ATK", ms, 0, 0, { 0 } };
static const struct mw_bitmap frames[3];
static const struct mw_sound_word pictured = { MW_SOUND_WORD_ABI, 0, 127, "Amp Attack", "ATK", 0, frames, 3, { 0 } };

static int own_calls, hook_calls;
static uint32_t hook_track;
static const char *hook_params;
static int before_calls, own_saw_before;
static void own_update(int32_t pmod, char *voice, const char *params) { (void)pmod; (void)voice; (void)params; own_calls++; own_saw_before = before_calls; }
static void updated(uint32_t track, char *voice, const char *params) { (void)voice; hook_track = track; hook_params = params; hook_calls++; }
static void before(uint32_t track, char *voice, const char *params) { (void)track; (void)voice; (void)params; before_calls++; }
static const struct mw_voice_hook hook = { MW_VOICE_HOOK_ABI, { 0 }, before, updated };
void mw_test_own(uint32_t entry, int32_t pmod, char *voice, const char *params)
{
    if (entry == 0x1234u)                       // the test's stand-in for a machine's own update
        own_update(pmod, voice, params);
}

int main(void)
{
    for (unsigned d = 0; d < 76; d++) {         // stock's rows: field -1 for 1 .. 13, SNARE COLOR's group name
        int32_t f = d >= 1 && d <= 13 ? -1 : 1, g = 0x4012996f;
        memcpy(mw_test_stock_desc + 56 * d, &f, 4);
        memcpy(mw_test_stock_desc + 56 * d + 0x30, &g, 4);
    }
    mw_test_draw = draw;
    mw_machines_boot();
    mw_params_boot();
    mw_voice_boot();

    // k 31's descriptor at boot: every machine, CC 73, an LFO and velocity destination, range 0 .. 0
    CHECK(field(4, 0x00) == 7 && field(4, 0x04) == 31);
    CHECK(field(4, 0x0c) == 0);
    CHECK(field(4, 0x18) == (int32_t)(73u << 16 | 0xffffu) && field(4, 0x1c) == -1);
    CHECK(field(4, 0x24) == 0x600 && field(4, 0x28) == 75);

    // no owner: MACHINES + DECAY is stock's, MACHINES no modifier on a stock track
    mw_voice_tick(0);
    held_machines = 1;
    CHECK(mw_param_knob(0, 3, 0, -1) == 103);
    CHECK(mw_param_lfo(1, 55) == 55);
    CHECK(mw_params_take(0) == 0);
    CHECK(strcmp(mw_test_word_name(0), "----") == 0);

    // an owner: descriptor 4 on MACHINES + DECAY, also Control All and the LFO; MACHINES a modifier everywhere
    WORD_ROW[0] = (uintptr_t)&attack, WORD_ROW[1] = 0;
    mw_voice_tick(0);
    CHECK(field(4, 0x0c) == 127 << 8);
    CHECK(strcmp(mw_test_word_name(0), "Amp Attack") == 0 && strcmp(mw_test_word_name(1), "ATK") == 0);
    CHECK(mw_param_knob(0, 3, 0, -1) == 4);
    CHECK(mw_param_knob(0, 3, 0, 2) == 4);
    CHECK(mw_param_lfo(1, 55) == 4);
    CHECK(mw_params_take(0) == 1);
    held_machines = 0;
    CHECK(mw_param_knob(0, 3, 0, -1) == 103);   // DECAY alone stays DECAY
    held_machines = 1;
    char buf[8];
    mw_test_fmt_word(64 << 8, buf);
    CHECK(strcmp(buf, "64m") == 0);
    mw_test_fmt_word(127 << 8, buf);            // the top of the range
    CHECK(strcmp(buf, "127m") == 0);
    CHECK(mw_test_word_pictures() == 0);        // no pictures: the number, as before

    // an owner with pictures: the frame for the value, (frames - 1) * value / max, held to the range
    WORD_ROW[0] = (uintptr_t)&pictured;
    mw_voice_tick(0);
    CHECK(mw_test_word_pictures() == 1);
    mw_test_draw_word(0, 32, 19, 0);
    CHECK(drawn == &frames[0] && drawn_x == 32 && drawn_y == 19);
    mw_test_draw_word(0, 32, 19, 64 << 8);
    CHECK(drawn == &frames[1]);
    mw_test_draw_word(0, 32, 19, 127 << 8);
    CHECK(drawn == &frames[2]);
    mw_test_draw_word(0, 32, 19, 200 << 8);
    CHECK(drawn == &frames[2]);
    mw_test_draw_word(0, 32, 19, -(5 << 8));
    CHECK(drawn == &frames[0]);
    uint32_t store[2] = { 1, 2 }, copy[2] = { 0, 0 };
    const void *at = 0;
    CHECK(mw_test_keep_word(&at, store, 1) == 0 && at == store);   // its manager: no state to keep
    CHECK(mw_test_keep_word(copy, store, 2) == 0 && copy[0] == 1 && copy[1] == 2);
    CHECK(mw_test_keep_word(copy, store, 3) == 0);
    WORD_ROW[0] = (uintptr_t)&attack;           // back to the number
    mw_voice_tick(0);
    CHECK(mw_test_word_pictures() == 0);

    // the owner gone: back to stock at once
    WORD_ROW[0] = 0;
    CHECK(mw_param_knob(0, 3, 0, -1) == 103);
    mw_voice_tick(0);
    CHECK(field(4, 0x0c) == 0);

    // the record: k 31 in slot 31 and back, its LFO and velocity destinations as 5 in slot 4's low byte
    uint8_t rec[100] = { 0 }, back[100] = { 0 };
    put16(sounds[0] + MW_SOUND_K(MW_K_WORD), 0x5000);
    sounds[0][MW_SOUND_LFO_DEST] = MW_K_WORD;
    put16(sounds[0] + MW_SOUND_VEL_DEST, 0), put16(sounds[0] + MW_SOUND_VEL_DEST + 2, MW_K_WORD);
    mw_params_saved(rec, sounds[0]);
    CHECK(be16(rec + MW_RECORD_SLOT(MW_SLOT_WORD)) == 0x5000);
    CHECK(rec[MW_RECORD_DESTS] == (MW_DEST_WORD | MW_DEST_WORD << MW_DEST_VEL_SHIFT));
    mw_params_loaded(back, rec);
    CHECK(be16(back + MW_SOUND_K(MW_K_WORD)) == 0x5000);
    CHECK(back[MW_SOUND_LFO_DEST] == MW_K_WORD);
    CHECK(be16(back + MW_SOUND_VEL_DEST + 2) == MW_K_WORD);

    // the voice hooks: the updates switch to mw_voice_update while a hook is in the row, and back
    mw_update[0] = 0x1234u;
    HOOK_ROW[0] = (uintptr_t)&hook, HOOK_ROW[1] = 0;
    mw_voice_tick(0);
    CHECK(mw_test_hooked() == 1);
    CHECK(mw_update[0] == (uint32_t)(uintptr_t)mw_voice_update && mw_update[13] == (uint32_t)(uintptr_t)mw_voice_update);
    char voice[0x31c] = { 0 };
    uint32_t machine = 0;
    memcpy(voice, &machine, 4);
    voice[4] = 3;                                // the host's voice carries its track at +4
    const char params[66] = { 0 };
    mw_voice_update(0, voice, params);
    CHECK(before_calls == 1 && own_saw_before == 1);   // before runs ahead of the machine's update
    CHECK(own_calls == 1 && hook_calls == 1 && hook_track == 3 && hook_params == params);
    HOOK_ROW[0] = 0;
    mw_voice_tick(0);
    CHECK(mw_test_hooked() == 0 && mw_update[0] == 0x1234u);

    // linked into the build (tables.h): the same records reach the base without the loader's row, and come first
    static const uintptr_t linked_hooks[] = { (uintptr_t)&hook, 0 }, linked_word[] = { (uintptr_t)&pictured, 0 };
    mw_test_linked[2] = linked_hooks;
    mw_voice_tick(0);
    CHECK(mw_test_hooked() == 1);
    before_calls = own_calls = hook_calls = 0;
    mw_voice_update(0, voice, params);
    CHECK(before_calls == 1 && own_calls == 1 && hook_calls == 1);
    HOOK_ROW[0] = (uintptr_t)&hook, HOOK_ROW[1] = 0;     // linked and loaded: both run, the linked first
    mw_voice_update(0, voice, params);
    CHECK(before_calls == 3 && own_calls == 2 && hook_calls == 3);
    HOOK_ROW[0] = 0, mw_test_linked[2] = 0;
    mw_voice_tick(0);
    CHECK(mw_test_hooked() == 0 && mw_update[0] == 0x1234u);
    WORD_ROW[0] = (uintptr_t)&attack, WORD_ROW[1] = 0;
    mw_test_linked[3] = linked_word;                     // the build's word wins over the loader's
    mw_voice_tick(0);
    CHECK(strcmp(mw_test_word_name(0), "Amp Attack") == 0 && mw_test_word_pictures() == 1);
    mw_test_linked[3] = 0;
    mw_voice_tick(0);
    CHECK(mw_test_word_pictures() == 0);                 // the loader's, which has no pictures
    WORD_ROW[0] = 0;

    return failed;
}
