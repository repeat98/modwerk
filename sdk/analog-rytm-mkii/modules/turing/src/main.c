// SPDX-License-Identifier: GPL-3.0-or-later
// TURING for the Analog Rytm MKII (OS 1.74, Modwerk base): a looping shift register on each voice track that moves
// one sound parameter, a step at a time, around the knob's own value.
//
// Every step of a track (trig or not, read from the sequencer's own per-track step counter, never a clock of this
// module's own) its 16-bit register moves on one place (src/turing_core.h). LCK decides whether the bit coming back
// into the loop stays, is drawn again or is inverted; LEN is the loop's length. The low eight bits are the value, which
// DEP scales around the destination's own value: on TUN in whole semitones that keep to the pattern's PAD SCALE.
//
// The page is TURING, behind LFO on a voice track (the LFO key, pressed again: core_view_pages). Knobs A DST (a list
// of destinations), B DEP, C LCK, D LEN. Plain trig keys stay stock's; FUNC + trig keys 1..LEN flip the loop's bits,
// and while FUNC is held the trig LEDs show them. BAKE (YES) writes the loop into the pattern as stock p-locks on every
// step of the track and turns DST off; NO right after puts everything back.
//
// Settings live with the sound (they travel with kits and sounds); each track's loop lives with the project, as it
// stands at the loop's first step, so PLAY always starts the loop from there.
//
// Not done yet: applying the offset to the sound while it plays needs the audio interrupt between stock's modulation
// passes and the LFO, a site LFO RND patches today. turing_param_words() is written for a shared base hook there
// (proposed, not in any base yet); until one exists it is not subscribed and the module plays nothing live.
#include <stdint.h>

#include "analog-rytm-mk2/pages.h"
#include "analog-rytm-mk2/store.h"
#include "turing_core.h"

// ---------------------------------------------------------------- OS 1.74 (addresses as the machine guide gives them)
#define PROJECT_AT 0x4017fa0a           // () -> the project
#define TRACK_INDEX_OF_AT 0x400b693e    // (project + 48) -> the selected track, 12 the FX track
#define KIT_TRACK_SOUND_AT 0x400a67ca   // (project + 352, track) -> the track's sound accessor
#define KIT_PARAM_SET_AT 0x400a648e     // (project + 352, track) -> the sound's parameter set
#define IS_KEY_HELD_AT 0x40081c28
#define PAGE_INFO_AT 0x400ff5e0         // (page) -> its entry: name, then the ids on A..H
#define ID_TABLE_AT 0x401bfbc8          // the parameter id table, 52 bytes a row
#define ID_FINE_AT 0x400071a6           // (id): the row keeps fine bits
#define MACHINE_PAGES_AT 0x40288028     // a machine's SRC page, 36 bytes each (machines 0..52): name, ids on A..H
#define PATTERN_OF_AT 0x400af0ac        // (project) -> the pattern
#define PATTERN_TRACK_AT 0x400ab29e     // (pattern, track) -> the pattern track
#define STEP_LOCK_SET_AT 0x400c058c     // (track, step, word, value, fine), with its notice
#define STEP_AUDIBLE_AT 0x400bff7e      // (track, step): a trig that plays (low byte)
#define STEP_LOCK_TRIG_AT 0x400c000e    // (track, step): a lock trig (low byte)
#define STEP_MAKE_LOCK_TRIG_AT 0x400c2698   // (track, step, on): makes one; with on 0 it does nothing
#define STEP_FLAG_GET_AT 0x400bfa78     // (track, step, mask): a trig flag of the step
#define STEP_FLAG_SET_AT 0x400c2482     // (track, step, mask, on), with its notice
#define PLAYING_A_AT 0x405c8cf8         // both nonzero while the sequencer plays
#define PLAYING_B_AT 0x405c8c90
#define TRACK_STEP_AT 0x405c8cd0        // + track: the step the sequencer builds next; back to 0 at its length
#define LIVE_PATTERN_AT 0x405c8d04      // s8, the pattern playing
#define PATTERNS_AT 0x407dd8e3          // the live patterns, 85,760 bytes each
#define TEXT_DRAW_AT 0x4007154c
#define TEXT_FONT_AT 0x40071be8
#define TEXT_CTX_AT 0x417e389c
#define FILLRECT_AT 0x40070726
#define LED_MANAGER_AT 0x401822f6       // () -> the LED manager
#define LED_SET_AT 0x400a05aa           // (manager, led, mode, colour, level)
#define BRAIN_AT 0x419f28f8             // stock's UI brain: +32 its view manager
#define MUSIC_CLOCK_AT 0x8000fe54       // a seed for the generator

#define PROJ_TRACKSEL 48
#define PROJ_KIT 352
#define VT_LIVE_SOUND 0x28              // accessor: the live sound
#define VT_CONFIG_CHANGED 16            // accessor: the change notice
#define SOUND_CONFIG_CHANGED 0x401cb88c // SoundConfigChangedInfo's vtable
#define SOUND_MACHINE 0x68              // live sound: machine byte
#define MACHINE_PAGE 36
#define MACHINES_LAST 52
#define VT_READ 0x28                    // parameter set: read(set, id), 8.8
#define ID_ROW 52
#define ID_WORD 4
#define ID_MIN 8
#define ID_MAX 12
#define ID_SHORT 48
#define PATTERN_BYTES 85760
#define PATTERN_LENGTH 0x14eb3          // s16, the pattern's steps; 1 is INF
#define PATTERN_PER_TRACK 0x14eb9       // 1: each track has its own length
#define TRACK_BYTES 917
#define TRACK_LENGTH 709
#define TRACK_SCALE 849                 // PAD SCALE: 0xff CHROMATIC, then IONIAN.. in the menu's order
#define TRACK_KEY 850                   // its key, 0 C .. 11 B
#define PATTERN_LOCKS 44                // pattern track + 44: the pattern's locks
#define LOCKS_DATA 0x28                 // locks: their live matrix
#define MATRIX_TRACK 5674               // bytes a track, 88 a step, 2 a word
#define MATRIX_STEP 88
#define MATRIX_FINE 5632
#define LOCK_ROWS 71                    // stock stores 71 lock rows a pattern
#define WORDS 42
#define STEPS 64
#define TRACKS 12
#define PARAM_MAX 0x7fff

typedef unsigned long word_t;
typedef word_t (*word0_t)(void);
typedef word_t (*word1_t)(word_t);
typedef word_t (*word2_t)(word_t, word_t);
typedef unsigned (*is_key_held_t)(int key);
typedef int (*set_read_t)(void *set, int id);
typedef int (*step_lock_set_t)(void *track, int step, int word, int value, int fine);
typedef unsigned char (*step_test_t)(void *track, int step);
typedef void (*step_make_t)(void *track, int step, int on);
typedef unsigned char (*step_flag_get_t)(void *track, int step, int mask);
typedef void (*step_flag_set_t)(void *track, int step, int mask, int on);
typedef int (*id_fine_t)(int id);
typedef const int *(*page_info_t)(int page);
typedef void (*vfn2_t)(void *, void *);
typedef void (*fillrect_t)(void *bmp, int x0, int y0, int x1, int y1, int colour);
typedef void (*text_draw_t)(void *bmp, void *font, int x, int y, int centred, int a5, const char *width, const char *fmt, ...);
typedef void (*led_set_t)(void *manager, int led, int mode, int colour, int level);

#define U8(a) (*(volatile unsigned char *)(a))
#define U16(a) (*(volatile unsigned short *)(a))
#define U32(a) (*(volatile unsigned long *)(a))
#define UI __attribute__((cold))

// ---------------------------------------------------------------- destinations
// What DST offers, as the sound's parameter words (the index a lock and a performance lock use): the machine's eight
// parameters, then sample FIN and STA, filter FRQ and RES, amp DEC and PAN, the delay and reverb sends. Each shows the
// name its knob has for the track's machine.
#define DESTS 17                        // OFF, then 16
static const unsigned char dest_word[DESTS] = { 0, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 30, 31, 35, 38, 40, 41 };
#define DEST_PAGES 3
static const unsigned char dest_pages[DEST_PAGES] = { 4, 6, 7 };    // SMPL, FLTR, AMP

// ---------------------------------------------------------------- settings
// The sound's field turing_cfg, 23 bits, every field 0 the default: DST 5 (0 OFF), DEP 7 (two's complement, kept xor 32
// so a new sound has +32), LCK 7 (kept xor 64: frozen), LEN 4 (kept as 16 - LEN).
STORE_FIELD(turing_cfg);
STORE_FIELD(turing_r0); STORE_FIELD(turing_r1); STORE_FIELD(turing_r2); STORE_FIELD(turing_r3);
STORE_FIELD(turing_r4); STORE_FIELD(turing_r5); STORE_FIELD(turing_r6); STORE_FIELD(turing_r7);
STORE_FIELD(turing_r8); STORE_FIELD(turing_r9); STORE_FIELD(turing_r10); STORE_FIELD(turing_r11);
static const char *const reg_field[TRACKS] = {
    turing_r0, turing_r1, turing_r2, turing_r3, turing_r4, turing_r5,
    turing_r6, turing_r7, turing_r8, turing_r9, turing_r10, turing_r11,
};

struct cfg { signed char dst, dep, lck, len; };

static struct cfg cfg_decode(unsigned v)
{
    struct cfg c;
    int dep = (int)((v >> 5) & 127) ^ 32;
    c.dst = (signed char)(v & 31);
    if (c.dst >= DESTS) c.dst = 0;
    c.dep = (signed char)(dep > 63 ? dep - 128 : dep);
    c.lck = (signed char)(((v >> 12) & 127) ^ TURING_LCK_FROZEN);
    c.len = (signed char)(16 - (int)((v >> 19) & 15));
    if (c.len < TURING_LEN_MIN) c.len = TURING_LEN_MIN;
    return c;
}

static unsigned cfg_encode(struct cfg c)
{
    return (unsigned)c.dst | ((unsigned)(c.dep ^ 32) & 127) << 5 | ((unsigned)(c.lck ^ TURING_LCK_FROZEN) & 127) << 12
        | (unsigned)(16 - c.len) << 19;
}

// ---------------------------------------------------------------- the register, per track
// The audio interrupt moves the registers; the UI task reads settings into cfgs[] and stores each loop's start.
static struct cfg cfgs[TRACKS];         // the tracks' sounds' settings, refreshed every tick
static volatile uint16_t reg[TRACKS];   // the registers now
static uint16_t start_reg[TRACKS];      // each loop as at its first step (the project's fields)
static volatile unsigned char pos[TRACKS];      // steps into the loop
static volatile unsigned char last_step[TRACKS];
static volatile unsigned save_due;      // tracks whose loop came round to its first step: store it
static volatile int was_playing;
static volatile int restart_due = 1;    // the next PLAY starts every loop from its stored start
static uint32_t rng = 0x6d2b79f5;
static unsigned char scale_of[TRACKS], key_of[TRACKS];   // the live pattern's PAD SCALE and key, a track each
static unsigned char tun_word = 10;     // the TUN word of the tracks' machines (stock puts TUN at word 10)
static unsigned tun_tracks;             // tracks whose destination is a TUN

static int playing(void) { return U32(PLAYING_A_AT) && U32(PLAYING_B_AT); }

// ev_render_in, once an audio block: the registers move on with each track's own step counter. Swing and micro timing
// act on the trigs, not on this counter, so a swung step's value changes on the straight grid.
void turing_render(void)
{
    int t;
    if (!playing()) {
        was_playing = 0;
        return;
    }
    if (!was_playing || restart_due) {
        for (t = 0; t < TRACKS; t++) {
            reg[t] = start_reg[t];
            pos[t] = 0;
            last_step[t] = U8(TRACK_STEP_AT + t);
        }
        was_playing = 1;
        restart_due = 0;
        return;
    }
    for (t = 0; t < TRACKS; t++) {
        unsigned char s = U8(TRACK_STEP_AT + t);
        struct cfg c;
        if (s == last_step[t])
            continue;
        last_step[t] = s;
        c = cfgs[t];
        reg[t] = turing_step(reg[t], c.len, c.lck, &rng);
        if (++pos[t] >= (unsigned char)c.len) {
            pos[t] = 0;
            save_due |= 1u << t;
        }
    }
}

// A destination's value moved by the register, in 8.8. v is the value stock made this block (locks, scenes and
// performance included), so the loop rides on the knob and on every lock.
static int moved(int t, int v)
{
    struct cfg c = cfgs[t];
    uint16_t r = reg[t];
    if (tun_tracks >> t & 1) {
        int semis = turing_semitones(r, c.dep), note = (v - 0x4000) >> 8;
        v += turing_snap(semis, note, scale_of[t] == 0xff ? -1 : scale_of[t], key_of[t]) << 8;
    } else
        v += turing_offset(r, c.dep) << 8;
    return v < 0 ? 0 : v > PARAM_MAX ? PARAM_MAX : v;
}

// For the proposed base hook ev_param_words: words is the 13 x 42 parameter words (8.8) stock has made this block,
// after its locks, scenes and performance passes and before its LFOs. Called once a block; adds each track's offset.
void turing_param_words(volatile int16_t *words)
{
    int t;
    if (!was_playing)
        return;
    for (t = 0; t < TRACKS; t++) {
        struct cfg c = cfgs[t];
        volatile int16_t *w;
        if (!c.dst || !c.dep)
            continue;
        w = words + WORDS * t + dest_word[(int)c.dst];
        *w = (int16_t)moved(t, *w);
    }
}

// ---------------------------------------------------------------- stock, on the UI task
UI static word_t project(void) { return ((word0_t)PROJECT_AT)(); }

UI static int selected_track(void)
{
    return (int)((word1_t)TRACK_INDEX_OF_AT)(project() + PROJ_TRACKSEL);
}

UI static void *accessor(int t)
{
    return (void *)((word2_t)KIT_TRACK_SOUND_AT)(project() + PROJ_KIT, (word_t)t);
}

UI static void *live_sound(int t)
{
    void *acc = accessor(t);
    return acc ? (void *)((word1_t)(*(word_t **)acc)[VT_LIVE_SOUND / 4])((word_t)acc) : 0;
}

UI static void notify(int t)
{
    void *acc = accessor(t);
    struct { uint32_t vt; uint8_t kind; } info = { SOUND_CONFIG_CHANGED, 1 };
    if (acc)
        ((vfn2_t)(*(void ***)acc)[VT_CONFIG_CHANGED / 4])(acc, &info);
}

UI static const char *id_row(int id) { return (const char *)ID_TABLE_AT + ID_ROW * id; }
UI static int id_word(int id) { return id > 0 ? *(const int *)(id_row(id) + ID_WORD) : -1; }

UI static word_t live_pattern(void)
{
    int index = (signed char)U8(LIVE_PATTERN_AT);
    return index < 0 || index > 127 ? 0 : PATTERNS_AT + (word_t)PATTERN_BYTES * index;
}

static int asking;                      // our own page info calls: not a compose of our page

// The parameter id behind a destination word on track t: the machine's SRC page for its eight, else the SMPL, FLTR
// and AMP pages. 0 when none has it.
UI static int dest_id(int t, int w)
{
    char *sound = (char *)live_sound(t);
    int k, p;
    if (sound) {
        int machine = *(signed char *)(sound + SOUND_MACHINE);
        if (machine >= 0 && machine <= MACHINES_LAST)
            for (k = 0; k < 8; k++) {
                int id = ((const int *)(MACHINE_PAGES_AT + MACHINE_PAGE * machine))[1 + k];
                if (id_word(id) == w)
                    return id;
            }
    }
    for (p = 0; p < DEST_PAGES; p++) {
        const int *info;
        asking = 1;
        info = ((page_info_t)PAGE_INFO_AT)(dest_pages[p]);
        asking = 0;
        if (info)
            for (k = 0; k < 8; k++)
                if (id_word(info[1 + k]) == w)
                    return info[1 + k];
    }
    return 0;
}

UI static const char *dest_name(int t, int d)
{
    int id;
    const char *n;
    if (d <= 0 || d >= DESTS)
        return "OFF";
    id = dest_id(t, dest_word[d]);
    n = id > 0 ? *(const char *const *)(id_row(id) + ID_SHORT) : 0;
    return n && *n ? n : "--";
}

UI static int is_tun(int t, int d)
{
    const char *n = dest_name(t, d);
    return n[0] == 'T' && n[1] == 'U' && n[2] == 'N' && !n[3];
}

UI static struct cfg sound_cfg(int t)
{
    void *s = live_sound(t);
    return cfg_decode(s ? core_store_get(STORE(turing_cfg), s, 0) : 0);
}

UI static void sound_cfg_set(int t, struct cfg c)
{
    void *s = live_sound(t);
    if (!s)
        return;
    core_store_set(STORE(turing_cfg), s, 0, cfg_encode(c));
    notify(t);                          // without it the write is lost at a reboot unless the kit is saved
    cfgs[t] = c;
}

// ---------------------------------------------------------------- bake
UI static int track_steps(word_t pattern, int t)
{
    int steps;
    if (!pattern)
        return 0;
    if (U8(pattern + PATTERN_PER_TRACK) == 1)
        steps = U8(pattern + (word_t)TRACK_BYTES * t + TRACK_LENGTH);
    else
        steps = (short)U16(pattern + PATTERN_LENGTH);
    return steps <= 1 || steps > STEPS ? STEPS : steps;
}

UI static int lock_rows(const char *data)
{
    int t, w, s, rows = 0;
    for (t = 0; t <= TRACKS; t++)
        for (w = 0; w < WORDS; w++)
            for (s = 0; s < STEPS; s++)
                if (*(const short *)(data + MATRIX_TRACK * t + MATRIX_STEP * s + 2 * w) >= 0) {
                    rows += 1 + (data[MATRIX_TRACK * t + MATRIX_FINE + w] != 0);
                    break;
                }
    return rows;
}

UI static int row_used(const char *data, int t, int w)
{
    int s;
    for (s = 0; s < STEPS; s++)
        if (*(const short *)(data + MATRIX_TRACK * t + MATRIX_STEP * s + 2 * w) >= 0)
            return 1;
    return 0;
}

static const char *notice;              // a message over the page for a moment
static int notice_ticks;

// What the last bake replaced, for NO right after it: each step's lock on that word (-1 none), the row's fine byte, the
// lock trigs the bake made and the settings before it. Any other key or knob, another page, track or pattern ends it.
#define STEP_COUNT 84                   // step + 84: a long, how many words the step locks
#define VT_NOTICE 16                    // the locks' change notice
static struct {
    int valid, track, pattern, word, fine, steps;
    short old[STEPS];
    unsigned short flags[STEPS];        // a made lock trig's step: its trig flags before (bit i = TRIG_FLAGS[i])
    unsigned char old_fine, made[STEPS / 8];
    struct cfg cfg;
} undo;

// The trig flags stock's lock trig maker sets or clears. It has no way back (on 0 does nothing), so undo puts each
// of them back as it was.
static const unsigned short TRIG_FLAGS[] = {0x0001, 0x0080, 0x0800, 0x0100, 0x1000, 0x0200, 0x2000, 0x0400, 0x0040};
#define TRIG_FLAG_COUNT (int)(sizeof TRIG_FLAGS / sizeof TRIG_FLAGS[0])

UI static unsigned short flags_of(void *trk, int s)
{
    unsigned short f = 0;
    int i;
    for (i = 0; i < TRIG_FLAG_COUNT; i++)
        if (((step_flag_get_t)STEP_FLAG_GET_AT)(trk, s, TRIG_FLAGS[i]))
            f |= (unsigned short)(1u << i);
    return f;
}

UI static void flags_back(void *trk, int s, unsigned short f)
{
    int i;
    for (i = TRIG_FLAG_COUNT - 1; i >= 0; i--) {    // the trig itself (0x0001) last
        int want = f >> i & 1;
        if (!((step_flag_get_t)STEP_FLAG_GET_AT)(trk, s, TRIG_FLAGS[i]) != !want)
            ((step_flag_set_t)STEP_FLAG_SET_AT)(trk, s, TRIG_FLAGS[i], want);
    }
}

UI static char *pattern_locks(void *trk)
{
    void *locks = trk ? *(void **)((char *)trk + PATTERN_LOCKS) : 0;
    return locks ? (char *)(*(word_t (**)(void *))(*(word_t *)locks + LOCKS_DATA))(locks) : 0;
}

UI static void locks_notice(void *trk)
{
    void *locks = *(void **)((char *)trk + PATTERN_LOCKS);
    if (locks)
        ((vfn2_t)(*(void ***)locks)[VT_NOTICE / 4])(locks, 0);
}

// NO after a bake: every step's lock on that word as it was, the bake's lock trigs gone, DST back.
UI static void unbake(void)
{
    int t = undo.track, w = undo.word, s;
    void *trk;
    char *data;
    undo.valid = 0;
    if (t != selected_track() || undo.pattern != (signed char)U8(LIVE_PATTERN_AT))
        return;
    trk = (void *)((word2_t)PATTERN_TRACK_AT)(((word1_t)PATTERN_OF_AT)(project()), (word_t)t);
    if (!trk || !(data = pattern_locks(trk)))
        return;
    for (s = 0; s < undo.steps; s++) {
        char *step = data + MATRIX_TRACK * t + MATRIX_STEP * s;
        if (undo.made[s >> 3] >> (s & 7) & 1)
            flags_back(trk, s, undo.flags[s]);      // the lock trig the bake made, gone
        if (undo.old[s] >= 0)
            ((step_lock_set_t)STEP_LOCK_SET_AT)(trk, s, w, undo.old[s], undo.fine);
        else if (*(short *)(step + 2 * w) >= 0) {      // off as stock's clear does: the word, and the step's count
            unsigned *count = (unsigned *)(step + STEP_COUNT);
            *(short *)(step + 2 * w) = -1;
            if (*count)
                --*count;
        }
    }
    data[MATRIX_TRACK * t + MATRIX_FINE + w] = undo.old_fine;
    locks_notice(trk);
    sound_cfg_set(t, undo.cfg);
    notice = "UNDONE";
}

// The loop into the pattern: on each step of the track, the value the loop plays there (from its first step, as PLAY
// starts it), as a stock p-lock; an empty step gets a lock trig. Then DST goes off, so the sound is not moved twice.
// NO right after puts it all back (unbake).
UI static void bake(int t)
{
    struct cfg c = cfgs[t];
    int w, id, lo, hi, base, fine, steps, s, tun;
    void *set, *trk;
    char *data;
    uint16_t loop[STEPS];
    word_t pattern;

    undo.valid = 0;
    if (!c.dst || !c.dep) {
        notice = "SET DST AND DEP";
        return;
    }
    w = dest_word[(int)c.dst];
    id = dest_id(t, w);
    if (id <= 0) {
        notice = "NO SUCH PARAMETER";
        return;
    }
    tun = is_tun(t, c.dst);
    lo = *(const int *)(id_row(id) + ID_MIN);
    hi = *(const int *)(id_row(id) + ID_MAX);
    lo = lo < 0 ? 0 : lo;
    hi = hi > PARAM_MAX ? PARAM_MAX : hi;
    fine = ((id_fine_t)ID_FINE_AT)(id) != 0;
    set = (void *)((word2_t)KIT_PARAM_SET_AT)(project() + PROJ_KIT, (word_t)t);
    base = (*(set_read_t *)(*(word_t *)set + VT_READ))(set, id);
    pattern = ((word1_t)PATTERN_OF_AT)(project());
    trk = (void *)((word2_t)PATTERN_TRACK_AT)(pattern, (word_t)t);
    steps = track_steps(live_pattern(), t);
    if (!trk || !steps)
        return;
    data = pattern_locks(trk);
    if (!data)
        return;
    if (!row_used(data, t, w) && lock_rows(data) + 1 + fine > LOCK_ROWS) {
        notice = "LOCK MEM FULL!";
        return;
    }
    turing_preview(start_reg[t], c.len, c.lck, steps, loop);
    undo.valid = 1;
    undo.track = t;
    undo.pattern = (signed char)U8(LIVE_PATTERN_AT);
    undo.word = w;
    undo.fine = fine;
    undo.steps = steps;
    undo.old_fine = (unsigned char)data[MATRIX_TRACK * t + MATRIX_FINE + w];
    undo.cfg = c;
    for (s = 0; s < STEPS; s++) {
        undo.old[s] = *(const short *)(data + MATRIX_TRACK * t + MATRIX_STEP * s + 2 * w);
        undo.made[s >> 3] = 0;
    }
    for (s = 0; s < steps; s++) {
        int v;
        if (tun) {
            int semis = turing_semitones(loop[s], c.dep), note = (base - 0x4000) >> 8;
            v = base + (turing_snap(semis, note, scale_of[t] == 0xff ? -1 : scale_of[t], key_of[t]) << 8);
        } else
            v = base + (turing_offset(loop[s], c.dep) << 8);
        v = v < lo ? lo : v > hi ? hi : v;
        if (!((step_test_t)STEP_AUDIBLE_AT)(trk, s) && !((step_test_t)STEP_LOCK_TRIG_AT)(trk, s)) {
            undo.flags[s] = flags_of(trk, s);
            ((step_make_t)STEP_MAKE_LOCK_TRIG_AT)(trk, s, 1);
            undo.made[s >> 3] |= (unsigned char)(1u << (s & 7));
        }
        ((step_lock_set_t)STEP_LOCK_SET_AT)(trk, s, w, v, fine);
    }
    c.dst = 0;
    sound_cfg_set(t, c);
    notice = "BAKED";
}

// ---------------------------------------------------------------- the page
#define PAGE_TURING 19                  // a page id no stock page, the base or another module uses
#define VIEW_PAGES 124                  // a view: its page list (core's copy)
#define VIEW_SEL 140                    // and the selected index in it
#define MANAGER_LIST 20
#define MANAGER_LAST 24
#define VT_SAMPLER_LEDS 0x4023502c      // views stock keeps above the pages, drawing nothing over them
#define VT_QUICK_PERF 0x402310a8
#define VT_HELP_BUBBLE 0x401cbf84
#define VT_PATTERN_SEL 0x401cccb4
#define VT_QUICK_MUTE 0x401e2bbc        // MUTE and CHRO modes and PLAY held: the trig keys are stock's
#define VT_CHROM_PADS 0x401e1394
#define VT_PLAY_MODE 0x40234f80
#define KEY_TRIG_LAST 0x0f
#define KEY_UP 0x42
#define KEY_DOWN 0x43
#define KEY_YES 0x44
#define KEY_NO 0x45
#define KEY_FUNC 0x80
#define KEY_PUSH_A 0x70
#define KEY_PUSH_H 0x77
#define KEY_BAKE KEY_YES                // FUNC + YES is Temp Save's: plain YES bakes on this page
#define KEY_PRESSED 1
#define KEY_REPEAT 8
#define CTRL_REDRAW 0x20
#define ENC_DST 0
#define ENC_DEP 1
#define ENC_LCK 2
#define ENC_LEN 3
#define LED_STEADY 1
#define LED_BLINK 2
#define LED_COLOUR 6
#define LED_DIM 1
#define LED_FULL 15
#define LIST_ROWS 6
#define LIST_DETENTS 2
#define POP_TICKS 20
#define NOTICE_TICKS 30

static char *t_view;                    // the LFO view, as core last asked shown with it
static int asked, page_up, redraw, pad_mode;
static int list_open, list_cursor, list_first, list_turns, len_turns;
static int pop_knob = -1, pop_ticks;

static const struct core_page turing_page = { PAGE_TURING, "TURING", { 0 } };

static const struct core_page *t_info(int32_t page)
{
    (void)page;
    if (!asking)
        asked = 1;
    return &turing_page;
}

static int32_t t_shown(void *view)
{
    t_view = (char *)view;
    return 1;
}

const struct core_page_fn turing_page_fn = { PAGE_TURING, t_info };
const struct core_view_page turing_view = { CORE_VIEW_LFO, PAGE_TURING, t_shown };

// The LFO view is the top of stock's view stack, or under only views that leave the page in sight.
UI static int view_on_top(char *v)
{
    char *brain = *(char *volatile *)BRAIN_AT, *views = brain ? *(char **)(brain + 32) : 0, *node;
    int n;
    pad_mode = 0;
    if (!views)
        return 0;
    for (node = *(char **)(views + MANAGER_LAST), n = 0; node && node != views + MANAGER_LIST && n < 32;
         node = *(char **)(node + 4), n++) {
        char *view = *(char **)(node + 8);
        unsigned vt;
        if (!view)
            continue;
        if (view == v)
            return 1;
        vt = *(unsigned *)view;
        if (vt == VT_QUICK_MUTE || vt == VT_CHROM_PADS || vt == VT_PLAY_MODE) {
            pad_mode = 1;
            continue;
        }
        if (vt != VT_SAMPLER_LEDS && vt != VT_QUICK_PERF && vt != VT_HELP_BUBBLE && vt != VT_PATTERN_SEL)
            return 0;
    }
    return 0;
}

UI static int up(void)
{
    char *v = t_view;
    return page_up && v && (*(int **)(v + VIEW_PAGES))[*(int *)(v + VIEW_SEL)] == PAGE_TURING && view_on_top(v)
        && selected_track() < TRACKS;
}

// Give the trig LEDs back to stock: stock's own LED refresh (brain, regions) asks the views, top down, to paint the
// trig region (each view's LED routine, vtable + 0x14, takes what it owns), clears what none took and sends it out.
// Stock repaints the trigs only after a change of its own, so without this the loop would stay lit after FUNC goes up.
#define LEDS_REFRESH_AT 0x400a0cec      // (brain, regions): stock's LED refresh, the view manager's pass under its lock
#define LED_REGION_TRIGS 1
typedef void (*leds_refresh_t)(void *brain, uint32_t regions);
UI static void leds_give_back(void)
{
    char *brain = *(char *volatile *)BRAIN_AT;
    if (brain)
        ((leds_refresh_t)LEDS_REFRESH_AT)(brain, LED_REGION_TRIGS);
}

// -------- drawing: y counts down from the top row (0) here
static void *g_bmp;
static unsigned *g_words;
static int g_w, g_h, g_stride;

UI static void px(int x, int y, int on)
{
    int r = 63 - y;
    unsigned *w, b;
    if (x < 0 || x >= g_w || x >= 128 || r < 0 || r >= g_h || y < 0)
        return;
    w = g_words + x * g_stride + (r >> 5);
    b = 0x80000000u >> (r & 31);
    if (on) *w |= b;
    else *w &= ~b;
}

UI static void px_flip(int x, int y)
{
    int r = 63 - y;
    if (x < 0 || x >= g_w || x >= 128 || r < 0 || r >= g_h || y < 0)
        return;
    g_words[x * g_stride + (r >> 5)] ^= 0x80000000u >> (r & 31);
}

UI static void rect(int x0, int y0, int x1, int y1, int on)
{
    ((fillrect_t)FILLRECT_AT)(g_bmp, x0, 63 - y1, x1, 63 - y0, on);
}

UI static void frame(int x0, int y0, int x1, int y1)
{
    rect(x0, y0, x1, y0, 1); rect(x0, y1, x1, y1, 1);
    rect(x0, y0, x0, y1, 1); rect(x1, y0, x1, y1, 1);
}

UI static void text(int cx, int y, const char *s)
{
    void *font = (void *)((word1_t)TEXT_FONT_AT)(TEXT_CTX_AT);
    ((text_draw_t)TEXT_DRAW_AT)(g_bmp, font, cx, 63 - y, 1, 0, "XXXX", "%s", s);
}

// A knob's name with its value beside it, as "DEP +32".
UI static void labelled(int cx, int y, const char *name, int v, int sign)
{
    void *font = (void *)((word1_t)TEXT_FONT_AT)(TEXT_CTX_AT);
    ((text_draw_t)TEXT_DRAW_AT)(g_bmp, font, cx, 63 - y, 1, 0, "XXXXX", sign && v ? "%s %+d" : "%s %d", name, v);
}

static const char knob_name[4][4] = { "DST", "DEP", "LCK", "LEN" };

// The loop: LEN cells, filled for a 1, the step now framed; under it the value it puts out.
UI static void draw_loop(int t, struct cfg c)
{
    uint16_t r = was_playing ? reg[t] : start_reg[t];
    int i, p = was_playing ? pos[t] : 0, cw = 7, x0 = 64 - (16 * cw) / 2, y0 = 26;
    for (i = 0; i < 16; i++) {
        int x = x0 + i * cw;
        if (i >= c.len) {
            px(x + 3, y0 + 3, 1);       // past LEN: a dot
            continue;
        }
        if (r >> i & 1)
            rect(x + 1, y0 + 1, x + cw - 2, y0 + 6, 1);
        else
            frame(x + 1, y0 + 1, x + cw - 2, y0 + 6);
        if (i == p && was_playing)
            frame(x, y0, x + cw - 1, y0 + 7);
    }
    {
        int v = turing_value(r) * c.dep / 64, mid = 64, y = 38;    // -128..127 scaled by DEP: a bar from the middle
        rect(8, y + 2, 119, y + 2, 1);
        if (v > 0) rect(mid, y, mid + v * 55 / 128, y + 4, 1);
        else if (v < 0) rect(mid + v * 55 / 128, y, mid, y + 4, 1);
        rect(mid, y - 1, mid, y + 5, 1);
    }
}

UI static void draw_list(int t)
{
    int i, y;
    rect(68, 9, 127, 54, 0);
    for (i = 0; i < LIST_ROWS && list_first + i < DESTS; i++) {
        int k = list_first + i, ty = 12 + i * 7;
        {
            void *font = (void *)((word1_t)TEXT_FONT_AT)(TEXT_CTX_AT);
            ((text_draw_t)TEXT_DRAW_AT)(g_bmp, font, 96, 63 - (ty + 6), 1, 0, "XXXXXXXX", "%s", dest_name(t, k));
        }
        if (k == list_cursor) {         // the highlighted row inverted: its text in black on a white bar
            int x;
            for (y = ty + 1; y <= ty + 7; y++)
                for (x = 70; x <= 122; x++)
                    px_flip(x, y);
        }
    }
    for (y = 10; y <= 53; y++)
        px(y & 1 ? 126 : 125, y, 1);
    {
        int th = 44 * LIST_ROWS / DESTS, t0 = 10 + (44 - th) * list_first / (DESTS - LIST_ROWS);
        rect(124, t0, 127, t0 + th - 1, 1);
    }
}

UI static void draw_page(void *bmp)
{
    char *b = (char *)bmp;
    int t = selected_track(), i;
    struct cfg c;

    if (t < 0 || t >= TRACKS)
        return;
    c = cfgs[t];
    g_bmp = bmp;
    g_w = *(int *)(b + 4);
    g_h = *(int *)(b + 8);
    g_stride = *(int *)(b + 12);
    g_words = *(unsigned **)(b + 16);
    rect(0, 10, 127, 53, 0);            // stock's header and bottom bar stay
    for (i = 0; i < 4; i++) {
        static const unsigned char knob_cx[4] = { 12, 42, 77, 111 };    // room for "DEP -64" and "LCK 127"
        int cx = knob_cx[i], y = 18;
        if (i == ENC_DST)               // DST's value is the destination's own name, OFF for none
            text(cx, y, dest_name(t, c.dst));
        else                            // the others always show their value beside the name
            labelled(cx, y, knob_name[i], i == ENC_DEP ? c.dep : i == ENC_LCK ? c.lck : c.len, i == ENC_DEP);
    }
    draw_loop(t, c);
    if (notice) {
        rect(20, 44, 107, 52, 0);
        frame(20, 44, 107, 52);
        text(64, 51, notice);
    }
    if (list_open)
        draw_list(t);
}

// ev_draw, after each compose: stock asks the page's info while it draws it.
void turing_draw(void *bmp, void *ctrl)
{
    (void)ctrl;
    if (asked)
        page_up = 1;
    asked = 0;
    if (up())
        draw_page(bmp);
    else
        list_open = 0;
}

// -------- trig LEDs: while FUNC is held, 1..LEN show the loop and the step now blinks; otherwise they are stock's trigs
static unsigned leds_shown = ~0u, leds_age;

UI static void leds_paint(int t)
{
    void *mgr = (void *)((word0_t)LED_MANAGER_AT)();
    struct cfg c = cfgs[t];
    uint16_t r = was_playing ? reg[t] : start_reg[t];
    int i;
    for (i = 0; i < 16; i++) {
        if (i >= c.len)
            ((led_set_t)LED_SET_AT)(mgr, i, 0, 0, 0);
        else
            ((led_set_t)LED_SET_AT)(mgr, i, was_playing && i == pos[t] ? LED_BLINK : LED_STEADY, LED_COLOUR,
                                    r >> i & 1 ? LED_FULL : LED_DIM);
    }
}

// ev_tick, about 20 Hz: settings into the audio side's copy, loops stored at their first step, the page's display.
void turing_tick(char *ctrl)
{
    int t;
    word_t pattern = live_pattern();
    unsigned tun = 0;

    for (t = 0; t < TRACKS; t++) {
        struct cfg c = sound_cfg(t), o = cfgs[t];
        if (c.dst != o.dst || c.dep != o.dep || c.lck != o.lck || c.len != o.len)
            redraw = 1;
        cfgs[t] = c;
        if (c.dst && is_tun(t, c.dst))
            tun |= 1u << t;
        if (pattern) {
            scale_of[t] = U8(pattern + (word_t)TRACK_BYTES * t + TRACK_SCALE);
            key_of[t] = U8(pattern + (word_t)TRACK_BYTES * t + TRACK_KEY);
        }
    }
    tun_tracks = tun;
    (void)tun_word;
    if (save_due) {
        unsigned due = save_due;
        save_due = 0;
        for (t = 0; t < TRACKS; t++)
            if (due >> t & 1) {
                start_reg[t] = reg[t];
                core_store_set(STORE(reg_field[t]), 0, 0, start_reg[t]);
            }
    }
    t = selected_track();
    if (undo.valid && (!up() || t != undo.track || undo.pattern != (signed char)U8(LIVE_PATTERN_AT)))
        undo.valid = 0;                 // another page, track or pattern: the bake stays
    if (up() && !pad_mode && t < TRACKS && ((is_key_held_t)IS_KEY_HELD_AT)(KEY_FUNC)) {   // FUNC held: the loop
        unsigned want = (was_playing ? reg[t] : start_reg[t]) | (unsigned)(was_playing ? pos[t] : 0) << 16
            | (unsigned)cfgs[t].len << 24;
        if (want != leds_shown || !(++leds_age & 15)) {
            leds_paint(t);
            leds_shown = want;
        }
    } else if (leds_shown != ~0u) {     // FUNC up or the page left: the trigs are stock's again
        leds_shown = ~0u;
        if (!pad_mode)
            leds_give_back();
    }
    if (up() && was_playing)
        redraw = 1;                     // the loop moves on the screen
    if (pop_ticks && !--pop_ticks) {
        pop_knob = -1;
        redraw = 1;
    }
    if (notice && ++notice_ticks > NOTICE_TICKS) {
        notice = 0;
        notice_ticks = 0;
        redraw = 1;
    }
    if (redraw) {
        redraw = 0;
        ctrl[CTRL_REDRAW] = 1;
    }
}

// ev_project: a new or loaded project brings its loops; the next PLAY starts each from its first step.
void turing_project(int how, unsigned dropped)
{
    int t;
    (void)how;
    (void)dropped;
    for (t = 0; t < TRACKS; t++) {
        start_reg[t] = (uint16_t)core_store_get(STORE(reg_field[t]), 0, 0);
        reg[t] = start_reg[t];
        pos[t] = 0;
    }
    rng ^= U32(MUSIC_CLOCK_AT);
    restart_due = 1;
    list_open = 0;
    redraw = 1;
}

// -------- the DST list
UI static void list_show(int t)
{
    list_open = 1;
    list_cursor = cfgs[t].dst;
    list_first = list_cursor > DESTS - LIST_ROWS ? DESTS - LIST_ROWS : list_cursor;
    if (list_first < 0) list_first = 0;
    list_turns = 0;
    redraw = 1;
}

UI static void list_move(int d)
{
    list_cursor += d;
    if (list_cursor < 0) list_cursor = 0;
    if (list_cursor > DESTS - 1) list_cursor = DESTS - 1;
    if (list_cursor < list_first) list_first = list_cursor;
    if (list_cursor >= list_first + LIST_ROWS) list_first = list_cursor - LIST_ROWS + 1;
    redraw = 1;
}

UI static void list_take(int t)
{
    struct cfg c = cfgs[t];
    c.dst = (signed char)list_cursor;
    sound_cfg_set(t, c);
    list_open = 0;
    redraw = 1;
}

// ev_enc on the page: A opens and turns the DST list, B DEP, C LCK (FUNC + turn: 64), D LEN (a step every two
// detents). E-H do nothing.
int turing_enc(void *brain, char *event)
{
    int k = *(int *)(event + 12), d = *(int *)(event + 16), t;
    struct cfg c;

    (void)brain;
    if (k < 0 || k > 7 || !up())
        return 0;
    t = selected_track();
    c = cfgs[t];
    if (k == ENC_DST) {
        undo.valid = 0;
        if (!list_open)
            list_show(t);
        else if (d) {
            if ((d > 0) != (list_turns > 0))
                list_turns = 0;
            list_turns += d > 0 ? 1 : -1;
            if (list_turns >= LIST_DETENTS || list_turns <= -LIST_DETENTS) {
                list_move(list_turns > 0 ? 1 : -1);
                list_turns = 0;
            }
        }
        return 1;
    }
    list_open = 0;
    undo.valid = 0;                     // a knob turned since the bake: it stays
    if (k == ENC_DEP) {
        int v = c.dep + d;
        c.dep = (signed char)(v < -64 ? -64 : v > 63 ? 63 : v);
    } else if (k == ENC_LCK) {
        int v = c.lck + d;
        if (((is_key_held_t)IS_KEY_HELD_AT)(KEY_FUNC))
            v = TURING_LCK_FROZEN;      // FUNC + turn: straight to 64, the loop frozen as it plays now
        c.lck = (signed char)(v < 0 ? 0 : v > TURING_LCK_MAX ? TURING_LCK_MAX : v);
    } else if (k == ENC_LEN) {
        if ((d > 0) != (len_turns > 0))
            len_turns = 0;
        len_turns += d > 0 ? 1 : d < 0 ? -1 : 0;
        if (len_turns >= LIST_DETENTS || len_turns <= -LIST_DETENTS) {
            int v = c.len + (len_turns > 0 ? 1 : -1);
            len_turns = 0;
            c.len = (signed char)turing_clamp_len(v);
        }
    } else
        return 1;
    pop_knob = k;
    pop_ticks = POP_TICKS;
    sound_cfg_set(t, c);
    redraw = 1;
    return 1;
}

// ev_key: with the list open, UP and DOWN move, YES or A's press take, NO closes. Otherwise on the page FUNC + trig keys
// 1..16 flip the loop's bits (plain trig keys are stock's, so trigs go in as on any page), YES bakes and NO right after
// a bake undoes it. Any other key may leave the page.
static int no_taken;                    // NO's press undid a bake: its release is ours

int turing_key(void *brain, char *event)
{
    int key = *(int *)(event + 12), flags = *(int *)(event + 16), press = (flags & KEY_PRESSED) && !(flags & KEY_REPEAT);
    int t;

    (void)brain;
    if (!up()) {
        if (key != KEY_FUNC && key > KEY_TRIG_LAST && (key < KEY_PUSH_A || key > KEY_PUSH_H)) {
            page_up = 0;
            asked = 0;
        }
        return 0;
    }
    t = selected_track();
    if (list_open) {
        if (key == KEY_UP || key == KEY_DOWN) {
            if (flags & KEY_PRESSED)
                list_move(key == KEY_UP ? -1 : 1);
            return 1;
        }
        if (key == KEY_YES || key == KEY_PUSH_A) {
            if (press) list_take(t);
            return 1;
        }
        if (key == KEY_NO) {
            if (press) { list_open = 0; redraw = 1; }
            return 1;
        }
        if ((key <= KEY_TRIG_LAST && !pad_mode) || key == KEY_FUNC || (key >= KEY_PUSH_A && key <= KEY_PUSH_H))
            return 1;
        list_open = 0;
    }
    if (key == KEY_NO && (undo.valid || no_taken)) {   // NO right after a bake puts the locks back
        if (press && undo.valid) {
            unbake();
            no_taken = 1;               // and its release is ours too
            notice_ticks = 0;
            redraw = 1;
        } else if (!(flags & KEY_PRESSED))
            no_taken = 0;
        return 1;
    }
    if (press && key != KEY_FUNC && key != KEY_BAKE)
        undo.valid = 0;                 // anything else done since: the bake stays
    if (key == KEY_PUSH_A) {
        if (press) list_show(t);
        return 1;
    }
    if (key == KEY_BAKE && !((is_key_held_t)IS_KEY_HELD_AT)(KEY_FUNC)) {
        if (press) {
            bake(t);
            notice_ticks = 0;
            redraw = 1;
        }
        return 1;
    }
    if (key != KEY_FUNC && key > KEY_TRIG_LAST && (key < KEY_PUSH_A || key > KEY_PUSH_H)) {
        page_up = 0;                    // it may leave the page: the next compose says whether it did
        asked = 0;
        redraw = 1;
        return 0;
    }
    if (pad_mode || key > KEY_TRIG_LAST || !((is_key_held_t)IS_KEY_HELD_AT)(KEY_FUNC))
        return 0;                       // a plain trig key is stock's: it places trigs as on any page
    if (press && key < cfgs[t].len) {   // FUNC + trig key flips a cell of the loop
        if (was_playing)
            reg[t] = turing_flip(reg[t], key);
        start_reg[t] = turing_flip(start_reg[t], key);
        core_store_set(STORE(reg_field[t]), 0, 0, start_reg[t]);
        redraw = 1;
        leds_shown = ~0u;
    }
    return 1;
}
