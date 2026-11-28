// SPDX-License-Identifier: GPL-3.0-or-later
// QPER and performance locks for the Analog Rytm MKII (QPER Live Rec before 0.5.0).
//
// Stock lets QPER link several performances, which add up. With QPER held, a pad
// or trig links its performance or, when linked, unlinks it (0.5.0 and 0.6.0 kept
// one link; from 0.7.0 any number again, as on stock).
// Since 0.6.0 the PERF hold (main.c) does the rest, on every linked performance
// at once (in performance edit, on the one it shows), through qperf_locker and
// qperf_action:
//
//   turn a knob   Stock's own lock edit, drawn as when a performance pad is held;
//                 the lock goes into every linked performance. The kit has 48
//                 lock slots for all performances.
//   PLAY          one linked: stock's clear, then its undo. Several: all of them
//                 cleared, PLAY again puts their locks back.
//   REC, STOP     stock's copy (of the lowest linked), then paste (into every
//                 linked one) and its undo.
//   YES           what the locks add at the QPER knob's position goes into the
//                 kit and those locks go, so the sound holds at any position.
//
// FUNC + QPER (stock's mute) is untouched.
//
// The quick perf rec: stock records no performance moves, and no lock can
// hold an amount. So while LIVE RECORDING plays, every performance someone
// moves (its pad, the QPER knob on the linked one, MIDI) is kept here, 8 points
// a step, and played back through the amounts while the pattern plays and
// nobody moves it. RECORD + YES applies it to the pattern as trigless locks, a
// step at a time, and empties it; RECORD + NO empties it, NO again brings it
// back. It lives in RAM only, so a pattern change drops it.
//
// The gestures work on the pages and the pad screens over them. A menu or dialog
// keeps its keys, though some let stock's QPER view open above them. There a pad
// still links and unlinks.
//
// Stock's amount is only written to performances linked when the knob moves, so
// the knob's position comes from one site of our own, where stock reads it, and
// a moved link hands the amount over.
//
// Firmware routines are reached at fixed addresses given for each OS release
// by ar2-1.74.h. Stock returns pointers in d0, while m68k-linux GCC
// expects them in a0, so those routines are declared as returning a word.

#include "qperf-1.74.h"

// The functions marked QPERF_UI run only from the UI task (keys, tick, project; the quick
// perf rec bake and clear), never from the audio block. cold puts them out of the hot code
// and builds them for size, about 1.9 KB less RAM; the rest of the module stays at -O2.
// No behaviour changes.
#define QPERF_UI __attribute__((cold))

typedef unsigned long word_t;
typedef word_t (*project_singleton_t)(void);
typedef word_t (*kit_param_set_t)(void *kit, int track);
typedef word_t (*kit_perf_t)(void *kit);
typedef int (*kit_word_t)(void *kit);
typedef int (*perf_set_t)(void *perf, int index, int track, int param, int value);
typedef int (*perf_op_t)(void *perf, int index, int flag);
typedef int (*perf_copy_t)(void *perf, int index);
typedef void (*kit_set_mask_t)(void *kit, int mask);
typedef void (*amount_set_t)(word_t project, int index, int amount, int a, int b);
typedef int (*fx_id_t)(int index);
typedef void (*perf_clear_t)(void *perf, int index);
typedef void (*perf_clear_one_t)(void *perf, int index, int track, int param);
typedef int (*id_for_index_t)(int index, int machine);
typedef int (*set_read_t)(void *set, int id);
typedef void (*set_value_t)(void *set, int id, int value, int track, int a, int b);
typedef void (*string_from_cstr_t)(void *string, const char *text, void *allocator);
typedef void (*string_dtor_t)(void *string);
typedef word_t (*mem_new_t)(unsigned size);
typedef void (*popup_ctor_t)(void *popup, void *string);
typedef void (*shared_ptr_ctor_t)(void *shared, void *object);
typedef void (*shared_ptr_release_t)(void *counts);
typedef void (*show_popup_t)(void *views, void *shared, int flag);
typedef word_t (*param_ui_t)(void);
typedef void (*set_locker_t)(void *ui, void *locker);
typedef word_t (*get_locker_t)(void *ui);
typedef void (*lock_edit_t)(void *ui, int on);
typedef void (*end_lock_edit_t)(void *ui);

#define PROJECT_SINGLETON ((project_singleton_t)PROJECT_SINGLETON_AT)
#define KIT_PARAM_SET ((kit_param_set_t)KIT_PARAM_SET_AT)
#define KIT_PERF ((kit_perf_t)KIT_PERF_AT)
#define KIT_QPER_MASK ((kit_word_t)KIT_QPER_MASK_AT)
#define PERF_SET ((perf_set_t)PERF_SET_AT)
#define PERF_CLEAR ((perf_clear_t)PERF_CLEAR_AT)
#define PERF_UNDO ((perf_op_t)PERF_UNDO_AT)
#define PERF_CLEAR_KEEP ((perf_op_t)PERF_CLEAR_KEEP_AT)
#define PERF_PASTE ((perf_op_t)PERF_PASTE_AT)
#define PERF_COPY ((perf_copy_t)PERF_COPY_AT)
#define KIT_SET_MASK ((kit_set_mask_t)KIT_SET_MASK_AT)
#define AMOUNT_SET ((amount_set_t)AMOUNT_SET_AT)
#define FX_ID ((fx_id_t)FX_ID_AT)
#define PERF_CLEAR_ONE ((perf_clear_one_t)PERF_CLEAR_ONE_AT)
#define ID_FOR_INDEX ((id_for_index_t)ID_FOR_INDEX_AT)
#define SET_VALUE ((set_value_t)SET_VALUE_AT)
#define STRING_FROM_CSTR ((string_from_cstr_t)STRING_FROM_CSTR_AT)
#define STRING_DTOR ((string_dtor_t)STRING_DTOR_AT)
#define MEM_NEW ((mem_new_t)MEM_NEW_AT)
#define POPUP_CTOR ((popup_ctor_t)POPUP_CTOR_AT)
#define SHARED_PTR_CTOR ((shared_ptr_ctor_t)SHARED_PTR_CTOR_AT)
#define SHARED_PTR_RELEASE ((shared_ptr_release_t)SHARED_PTR_RELEASE_AT)
#define SHOW_POPUP ((show_popup_t)SHOW_POPUP_AT)
#define PARAM_UI ((param_ui_t)PARAM_UI_AT)
#define SET_LOCKER ((set_locker_t)SET_LOCKER_AT)
#define GET_LOCKER ((get_locker_t)GET_LOCKER_AT)
#define LOCK_EDIT ((lock_edit_t)LOCK_EDIT_AT)
#define END_LOCK_EDIT ((end_lock_edit_t)END_LOCK_EDIT_AT)
// The performances' amounts: a lock adds value * amount / 0x8000.
#define PERF_AMOUNT(p) (((volatile unsigned short *)PERF_AMOUNTS_AT)[p])
#define AMOUNT_SCALE 15

#define PROJECT_KIT 352             // project + 352: the active kit
#define PERF_TABLE 16               // performance object + 16: the lock table
#define VT_READ 0x28                // parameter set: read(set, id)
#define SET_SOUND 0x18              // sound set: its live sound's source
#define VT_LIVE 0x28                // source: the live sound
#define SOUND_MACHINE 0x68          // live sound: machine byte

#define KEY_QPER 0xb1
#define KEY_YES 0x44
#define KEY_PLAY 0x51
#define KEY_REC 0x50
#define KEY_STOP 0x52
#define KEY_FUNC 0x80
#define KEY_NO 0x45
#define KEY_SCENE 0x13              // held: the scene lane keeps the scene still
#define EV_KEY 12                   // event + 12: the key
#define EV_FLAGS 16                 // event + 16: bit 0 down (clear on release), 8 repeat
#define PRESSED 1
#define REPEAT 8
#define UNDO_CLEAR 1                // what stock's undo reverses
#define UNDO_PASTE 2
#define BRAIN_VIEWS 32              // brain + 32: the view manager
#define MANAGER_LIST 20             // view manager + 20: its list of views
#define MANAGER_LAST 24             // view manager + 24: the top view's list node
#define NODE_PREV 4
#define NODE_VIEW 8
#define POPUP_BYTES 0xa0

#define PERFS 12
#define SLOTS 48
#define SLOT_BYTES 5
#define TRACK_NONE 12               // a slot's track byte above this is empty
#define FX_TRACK 12

typedef unsigned (*is_key_held_t)(int key);
typedef unsigned char (*event_test_t)(void *event);
typedef void (*view_close_t)(void *view);
#define IS_KEY_HELD ((is_key_held_t)IS_KEY_HELD_AT)
#define PRESSED_ONCE ((event_test_t)PRESSED_ONCE_AT)
#define VIEW_CLOSE ((view_close_t)VIEW_CLOSE_AT)

static int held;                    // QPER is down, on a screen of ours, without FUNC
static unsigned swallowed;          // YES, PLAY, REC and STOP: their release is ours too
static unsigned known;              // the link as we last set or saw it
static int kit_changed;             // stock changed the whole kit
int qperf_pot;                      // the QPER knob + 1, 0 until it first moves

// ---- The quick perf rec --------------------------------------------------

// The quick perf rec's longest loop. A choice, not a stock limit: 64 is the
// longest a track can be, so an applied quick perf rec always fits one track;
// it also bounds the RAM (12 x 64 x 8 points). A master length above 64 (up to
// 1024) loops it every 64 steps inside it. To revisit, raise this and the
// track lengthening in apply_perf_rec.
#define STEPS 64
#define POINTS 8                        // a step's points
#define REC_POINTS (STEPS * POINTS)
#define PULSE_UNITS 900000              // the music clock's units a pulse
#define TOUCH_BLOCKS 150                // 0.1 s of audio blocks: a move holds this long
#define LIVE_REC 361                    // record state + 361: LIVE RECORDING on
#define GRID_REC 360                    // record state + 360: GRID RECORDING on
#define PATTERN_BYTES 85760
#define PATTERN_LENGTH 0x14eb3          // s16, the pattern's steps
#define PATTERN_PER_TRACK 0x14eb9       // 1: each track has its own length and speed
#define PATTERN_SPEED 0x14eba
#define TRACK_BYTES 917
#define TRACK_LENGTH 709
#define TRACK_SPEED 711
#define PATTERN_LOCKS 44                // pattern track + 44: the pattern's locks
#define LOCKS_DATA 0x28                 // locks: their live matrix
#define MATRIX_TRACK 5674               // bytes a track, 88 a step, 2 a word
#define MATRIX_STEP 88
#define MATRIX_FINE 5632                // + word: the row has fine bits
#define WORDS 42
#define ROWS 71                         // stock stores 72 rows and uses 71
#define ID_MIN 8                        // id table row: range, in the words' units
#define ID_MAX 12
#define ID_ROW 52
#define TRACK_INDEX 64                  // pattern track + 64: its index
#define VT_NOTICE 16                    // a track's or the locks' change notice
#define STEP_FIELDS 9                   // the byte rows a step keeps, as stock's page copy
#define COND_ROW 576                    // a step's condition, -1 for none: then stock rolls the
                                        // track's probability (the byte at + 713, 0 to 100)
#define TRIG_ON 1                       // a step's flag: it has a trig
#define COND_NONE (-1)
#define COND_NEVER (-3)                 // ours: the copy never plays, so it has no trig
#define COND_FIRST 28                   // 1ST, !1ST: the track's first loop or not
#define COND_NOT_FIRST 29
#define COND_RATIO_LO 30                // N:M is 28 + M(M-1)/2 + N, 1:2 to 8:8
#define COND_RATIO_HI 64

#define U8(a) (*(volatile signed char *)(a))
#define U16(a) (*(volatile unsigned short *)(a))
#define U32(a) (*(volatile unsigned long *)(a))

typedef word_t (*pattern_of_t)(word_t project);
typedef word_t (*pattern_track_t)(word_t pattern, int track);
typedef int (*step_lock_set_t)(void *track, int step, int word, int value, int fine);
typedef int (*step_lock_get_t)(void *track, int step, int word, int unused);
typedef unsigned char (*step_test_t)(void *track, int step);   // stock sets the low byte only
typedef void (*step_make_t)(void *track, int step, int on);
typedef int (*id_word_t)(int id);
typedef void (*track_length_set_t)(void *track, int steps);
typedef void (*euclid_refresh_t)(void *track, int on);
typedef int (*track_test_t)(void *track);
typedef void (*step_clear_t)(void *track, int step);
typedef void (*memcpy_t)(void *to, const void *from, unsigned bytes);
typedef void (*step_cond_set_t)(void *track, int step, int condition);
typedef void (*step_flag_set_t)(void *track, int step, int mask, int on);
typedef int (*pad_track_t)(int index);
typedef void (*notice_t)(void *self, void *info);
#define TRACK_LENGTH_SET ((track_length_set_t)TRACK_LENGTH_SET_AT)
#define EUCLID_REFRESH ((euclid_refresh_t)EUCLID_REFRESH_AT)
#define EUCLID_MODE ((track_test_t)EUCLID_MODE_AT)
#define STEP_LOCKS_CLEAR ((step_clear_t)STEP_LOCKS_CLEAR_AT)
#define MEMCPY ((memcpy_t)MEMCPY_AT)
#define STEP_COND_SET ((step_cond_set_t)STEP_COND_SET_AT)
#define STEP_FLAG_SET ((step_flag_set_t)STEP_FLAG_SET_AT)
#define PAD_TRACK ((pad_track_t)PAD_TRACK_AT)
#define PATTERN_OF ((pattern_of_t)PATTERN_OF_AT)
#define PATTERN_TRACK ((pattern_track_t)PATTERN_TRACK_AT)
#define STEP_LOCK_SET ((step_lock_set_t)STEP_LOCK_SET_AT)
#define STEP_LOCK_GET ((step_lock_get_t)STEP_LOCK_GET_AT)
#define STEP_AUDIBLE ((step_test_t)STEP_AUDIBLE_AT)
#define STEP_LOCK_TRIG ((step_test_t)STEP_LOCK_TRIG_AT)
#define STEP_MAKE_LOCK_TRIG ((step_make_t)STEP_MAKE_LOCK_TRIG_AT)
#define ID_FINE ((id_word_t)ID_FINE_AT)

typedef unsigned long __attribute__((may_alias)) amount_pair_t;   // two bytes' worth, or four
static unsigned char perf_rec[PERFS][REC_POINTS] __attribute__((aligned(4))); // amount >> 7 at each point
static unsigned char perf_rec_has[PERFS][STEPS];  // a bit for each recorded point
static int perf_rec_loop;               // the loop's steps the take last played or recorded at
static int perf_rec_period;             // the take repeats every this many steps: the loop it was
                                        // last recorded at, or a shorter one it was cut to since
static int pass_steps, passes;          // the loop's comings round at one length, up to 2

// The scene lane (0.6.0): the scene engaged at each point, + 1 (0 for none), recorded in
// LIVE RECORDING from a scene change to the loop's end, played back by engaging the
// scene where it changes, and written by RECORD + YES as the scene's locks. UI side only.
static unsigned char scene_rec[REC_POINTS];
static unsigned char scene_rec_has[STEPS];
static int scene_used;                  // any point recorded
static int scene_armed;                 // recording from a change to the loop's end
static int scene_q_until = -1;          // quantized: the take starts at this point, -1 for at once
static int scene_last_pos = -1;         // the position at the last tick, -1 stopped
static int scene_last_seen = -2;        // the active scene at the last tick
static int scene_engaged_by_us = -2;    // the scene the lane engaged, for the tick after
static int scene_engaged_ticks;         // ticks that guard lasts
static int scene_loop, scene_period;    // the lane's loop and its repeat period, as the
                                        // performance lanes' (it extends in the UI tick)
static volatile int scene_wipe;         // a wipe asks the UI to empty the lane: 1, or 2 for a
                                        // new pattern or project (no scene change to record yet)
static int scene_pass_steps, scene_passes;  // the lane's own pass count, as pass_steps and passes
QPERF_UI static void scene_lane_sync(void);

// What the audio block reads when nothing happens, together on four cache lines: stock's
// audio work evicts module data every block, and each cold line costs about 20 ticks.
static struct qperf_hot {
    unsigned short seen[PERFS];         // each amount as we last wrote or saw it
    int ready;                          // a project is loaded
    volatile int perf_rec_busy;         // the UI is reading or emptying it
    int perf_rec_pattern;               // the pattern it was recorded in
    unsigned perf_rec_used;             // performances with any point
    int perf_rec_hidden;                // emptied by RECORD + NO, NO again brings it back
    int last_pos;                       // the position last block
    int stirring;                       // after the last whole block: a knob, pad, take, drive,
                                        // touch or recording point was still in play
    int pot_still;                      // where the knob rests (pot_last once pot_rest is set),
                                        // 0 while it has no rest: then only 0 changes nothing
    volatile int hand;                  // a RECORD + YES: 1 writing (no point is recorded), 2 written
                                        // (the take plays on), 3 its moves have stopped (its scene
                                        // is let go in the step its first written trig fired in);
                                        // 4 undone (the take's moves wait for the first trig without)
    unsigned short hand_seen;           // the step that played when the block last looked
    short hand_left;                    // steps still to start: the fallback's count, and from the
                                        // hand-over on, 0 in its step
} hot __attribute__((aligned(16))) = { .perf_rec_pattern = -1, .last_pos = -1, .stirring = 1 };
static unsigned short rest[PERFS];      // each driven amount before we drove it
static unsigned short touched[PERFS];   // audio blocks left of the last move
static unsigned hand_done;              // performances handed over in this write or undo
static unsigned hand_hold_mask;         // the performances it holds
static int hand_hold = -1;              // after an undo's hand-over: the step whose trig took the
                                        // take's next value; the moves wait until the step is past
static unsigned driven;                 // performances the quick perf rec plays now
static int rec_pos[PERFS];              // each one's last recorded point, -1 none
static unsigned pads_held;              // performances a pad or MIDI holds above zero
static int pot_rest;                    // the QPER knob where it last came to rest
static int pot_last, pot_before;        // its last two values, a wobble's pair
static unsigned short knob_touched;     // audio blocks left of the knob's turn
static int knob_armed;                  // points left of the knob's take, to the loop's end, 0 none
static int knob_armed_pos;              // where the take had got to last block
static int knob_was;                    // the knob was turning last block
#define KNOB_BLOCKS 75                  // 0.05 s of audio blocks: a knob turn holds this long
#define POT_DEAD 2                      // steps a turn must pass to start: a resting pot wobbles

// Stock's message for one pot: this replaces the 6-byte lea at its start.
#define TEXT(x) #x
#define ADDRESS(x) TEXT(x)
__asm__(
    ".globl qperf_pot_gate\n"
    "qperf_pot_gate:\n"
    "    move.l %a2@(8),%d0\n"
    "    addq.l #1,%d0\n"
    "    move.l %d0,qperf_pot\n"
    "    lea " ADDRESS(PROJECT_SINGLETON_AT) ",%a4\n"
    "    rts\n");

// Stock runs this routine after every change of the whole kit: load, reload,
// SysEx and its restores. This replaces its first two instructions.
__asm__(
    ".globl qperf_kit_gate\n"
    "qperf_kit_gate:\n"
    "    jsr qperf_kit_changed\n"
    "    lea %sp@(-16),%sp\n"
    "    move.l %a2,%sp@-\n"
    "    jmp " ADDRESS(KIT_CHANGED_RESUME_AT) "\n");

// Replaces the 6-byte press test of a pad or trig in stock's QPER view, reached
// wherever stock would link. d2 is its performance. The 0 skips stock's link.
__asm__(
    ".globl qperf_pad_gate\n"
    "qperf_pad_gate:\n"
    "    move.l %d2,%sp@-\n"
    "    move.l %sp@(8),%sp@-\n"
    "    jsr qperf_pad\n"
    "    addq.l #8,%sp\n"
    "    moveq #0,%d0\n"
    "    rts\n");

// Stock's popup, opened from ev_tick so repeats open one, not dozens.
static void *views;
static const char *show_text;
static char message[24];

static void show(const char *text)
{
    show_text = text;
}

// What is on screen: the top view's class, past the popups, which pass keys on.
QPERF_UI static word_t top_view(void)
{
    char *sentinel = (char *)views + MANAGER_LIST;
    char *node = *(char **)((char *)views + MANAGER_LAST);
    while (node && node != sentinel) {
        word_t vtable = **(word_t **)(node + NODE_VIEW);
        if (vtable != POPUP_VTABLE)
            return vtable;
        node = *(char **)(node + NODE_PREV);
    }
    return 0;                           // only popups: no page of ours
}

// A screen can take QPER's release, which leaves stock's QPER view open behind
// it, taking pads with QPER up. Closing it twice is harmless: it only sets a flag.
QPERF_UI static void close_qper_view(void)
{
    char *list = (char *)views + MANAGER_LIST;
    char *node = *(char **)((char *)views + MANAGER_LAST);
    for (; node != list; node = *(char **)(node + NODE_PREV)) {
        void *view = *(void **)(node + NODE_VIEW);
        if (*(word_t *)view == QPER_VTABLE) {
            VIEW_CLOSE(view);
            return;
        }
    }
}

QPERF_UI static int on_pages(void)
{
    word_t top = top_view();
    return top == PAGES_TOP_VTABLE || top == PERF_VTABLE || top == SCENE_VTABLE
        || top == MUTE_VTABLE || top == CHROMATIC_VTABLE;
}

static void *active_kit(void)
{
    return (char *)PROJECT_SINGLETON() + PROJECT_KIT;
}

static unsigned linked(void *kit)
{
    return (unsigned)KIT_QPER_MASK(kit) & 0xfff;
}

// The performance the PERF hold edits and acts on: the one performance edit shows, or
// QPER's link (from 0.6.0 PERF holds the gestures QPER held before; QPER keeps its link).
static int forced = -1;
static unsigned target(void *kit)
{
    return forced >= 0 ? 1u << forced : linked(kit);
}

// What the last PERF + YES applied, so a second YES puts it back:
// the kit's values as they were and the locks it removed. Any other QPER action, a lock
// edit or another kit forgets it, as stock's undo for clear and paste does.
static struct {
    void *kit;
    unsigned mask;
    int count, valid;
    struct { unsigned char track, param, index; short lock; int old, now, expect; } e[SLOTS];
} applied;

// With several linked, PLAY and STOP act on all of them and stock's undo holds one: the
// locks they had before, so the same key again puts them back. Any other action, a lock
// edit, a moved link or another kit forgets it.
static struct {
    unsigned mask, after;               // after: linked_sum once the action was done
    int key, count, valid;
    struct { unsigned char track, param, index; short lock; } e[SLOTS];
} before;

static void forget_undos(void)
{
    applied.valid = 0;
    before.valid = 0;
}

static const unsigned char *lock_table(void *perf)
{
    return *(const unsigned char **)((char *)perf + PERF_TABLE);
}

static int lowest_linked(unsigned mask)
{
    int i = 0;
    while (!(mask >> i & 1))
        i++;
    return i;
}

static int several(unsigned mask)
{
    return (mask & (mask - 1)) != 0;
}

static int slots_free(const unsigned char *t)
{
    int i, free_slots = 0;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES)
        if (t[2] > TRACK_NONE)
            free_slots++;
    return free_slots;
}

// A sound parameter's id on this track: machine parameters have one per machine.
QPERF_UI static int track_id(void *set, int param)
{
    word_t source = *(word_t *)((char *)set + SET_SOUND), sound;
    typedef word_t (*live_t)(word_t self);
    live_t live;
    if (!source)
        return 0;
    live = *(live_t *)(*(word_t *)source + VT_LIVE);
    sound = live(source);
    if (!sound)
        return 0;
    return ID_FOR_INDEX(param, *(unsigned char *)(sound + SOUND_MACHINE));
}

QPERF_UI static int param_id(void *set, int track, int param)
{
    return track == FX_TRACK ? FX_ID(param) : track_id(set, param);
}

QPERF_UI static int param_read(void *set, int id)
{
    return (*(set_read_t *)(*(word_t *)set + VT_READ))(set, id);
}

// A value as stock's setter keeps it: within the parameter row's range (as RECORD + YES
// clamps its locks), so an undo can tell its own write from a change made since, even if
// the setter lands a moment after it is called.
QPERF_UI static int clamp_id(int id, int value)
{
    const unsigned char *row = (const unsigned char *)ID_TABLE_AT + ID_ROW * id;
    int lo = *(const int *)(row + ID_MIN), hi = *(const int *)(row + ID_MAX);
    lo = lo < 0 ? 0 : lo;
    hi = hi > 0x7fff ? 0x7fff : hi;
    return value < lo ? lo : value > hi ? hi : value;
}

// A linked performance's lock on (track, param), the table's first, 0 for none.
static const unsigned char *find_lock(void *kit, int track, int param)
{
    const unsigned char *t = lock_table((void *)KIT_PERF(kit));
    unsigned mask = target(kit);
    int i;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES)
        if (t[2] == track && t[3] == param && t[4] < PERFS && (mask >> t[4] & 1))
            return t;
    return 0;
}

// The locker stock edits through while PERF is held (main.c). Stock calls these slots.
static int locker_has_any(void *self)
{
    void *kit = active_kit();
    const unsigned char *t = lock_table((void *)KIT_PERF(kit));
    unsigned mask = target(kit);
    int i;
    (void)self;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES)
        if (t[2] <= TRACK_NONE && t[4] < PERFS && (mask >> t[4] & 1))
            return 1;
    return 0;
}

static void locker_clear(void *self, int track, int param)
{
    void *kit = active_kit();
    unsigned mask = target(kit);
    int i;
    (void)self;
    for (i = 0; i < PERFS; i++)
        if (mask >> i & 1)
            PERF_CLEAR_ONE((void *)KIT_PERF(kit), i, track, param);
}

static void locker_clear_all(void *self)
{
    void *kit = active_kit();
    unsigned mask = target(kit);
    int i;
    (void)self;
    for (i = 0; i < PERFS; i++)
        if (mask >> i & 1)
            PERF_CLEAR((void *)KIT_PERF(kit), i);
}

static int has_lock(const unsigned char *t, int track, int param, int index)
{
    int i;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES)
        if (t[2] == track && t[3] == param && t[4] == index)
            return 1;
    return 0;
}

static void locker_set(void *self, int track, int param, int value)
{
    void *kit = active_kit();
    void *perf = (void *)KIT_PERF(kit);
    unsigned mask = target(kit);
    int i, need;
    (void)self;
    if (!mask) {
        show("NO PERFORMANCE LINKED");
        return;
    }
    // Every linked performance takes the lock: all of them, or none when the table has
    // no room for those that lack it.
    for (i = 0, need = 0; i < PERFS; i++)
        need += (mask >> i & 1) && !has_lock(lock_table(perf), track, param, i);
    if (need > slots_free(lock_table(perf))) {
        show("LOCK MEM FULL!");
        return;
    }
    forget_undos();
    for (i = 0; i < PERFS; i++)
        if (mask >> i & 1)
            PERF_SET(perf, i, track, param, value);
}

static int locker_get(void *self, int track, int param)
{
    const unsigned char *t = find_lock(active_kit(), track, param);
    (void)self;
    return t ? (short)(t[0] << 8 | t[1]) : 0;
}

static int locker_has(void *self, int track, int param)
{
    (void)self;
    return find_lock(active_kit(), track, param) != 0;
}

static void locker_never(void *self)
{
    (void)self;                         // the object is static: never destroyed
}

// PerformanceParamLocker's slots, its last two kept: relative, and lockable(id).
static const void *const locker_vtable[] = {
    locker_never, locker_never, locker_has_any, locker_clear, locker_clear_all,
    locker_set, locker_get, locker_has,
    (const void *)LOCKER_RELATIVE_AT, (const void *)LOCKER_LOCKABLE_AT,
};
static struct { const void *const *vtable; } locker = { locker_vtable };

// A message with the linked performance's number in it.
QPERF_UI static void show_numbered(const char *before, unsigned mask, const char *after)
{
    char *out = message;
    int number = lowest_linked(mask) + 1;
    while (*before)
        *out++ = *before++;
    if (number > 9)
        *out++ = '1';
    *out++ = (char)('0' + number % 10);
    while (*after)
        *out++ = *after++;
    *out = 0;
    show(message);
}

static void seen_now(void)
{
    int i;
    for (i = 0; i < PERFS; i++)
        hot.seen[i] = PERF_AMOUNT(i);
}

// An unlinked performance stops adding, and a new one takes over at the knob's
// position.
static void link_moved(unsigned mask)
{
    word_t project = PROJECT_SINGLETON();
    unsigned old = known;
    int i, amount = qperf_pot ? (qperf_pot - 1) << 7 : old ? (int)PERF_AMOUNT(lowest_linked(old)) : 0;
    int busy = hot.perf_rec_busy;       // a RECORD + YES may be writing its rows
    hot.perf_rec_busy = 1;
    for (i = 0; i < PERFS; i++) {
        if ((old & ~mask) >> i & 1)
            AMOUNT_SET(project, i, 0, 1, 1);
        else if ((mask & ~old) >> i & 1)
            AMOUNT_SET(project, i, amount, 1, 1);
    }
    known = mask;
    seen_now();                         // our own writes are no move for the quick perf rec
    hot.perf_rec_busy = busy;
}

QPERF_UI static int undo_apply(void *kit, unsigned mask)
{
    void *perf = (void *)KIT_PERF(kit);
    int i, j_free;
    const unsigned char *t = lock_table(perf);
    if (!applied.valid || applied.kit != kit || mask != applied.mask)
        return 0;
    applied.valid = 0;
    // A lock made since on one of these (stock's performance edit, say) is the newer wish:
    // then this YES applies afresh. So is a table with no room to put them back.
    for (i = 0; i < SLOTS; i++) {
        int j;
        for (j = 0; j < applied.count; j++)
            if (t[SLOT_BYTES * i + 2] == applied.e[j].track && t[SLOT_BYTES * i + 3] == applied.e[j].param
                && t[SLOT_BYTES * i + 4] == applied.e[j].index)
                return 0;
    }
    for (i = 0, j_free = 0; i < SLOTS; i++)
        j_free += t[SLOT_BYTES * i + 2] > TRACK_NONE;
    if (j_free < applied.count)
        return 0;
    // Backwards: two linked performances can have added to one parameter, the second on
    // top of the first.
    for (i = applied.count - 1; i >= 0; i--) {
        int track = applied.e[i].track, param = applied.e[i].param, id;
        void *set = (void *)KIT_PARAM_SET(kit, track);
        id = param_id(set, track, param);
        if (id && (param_read(set, id) == applied.e[i].now || param_read(set, id) == applied.e[i].expect))
            SET_VALUE(set, id, applied.e[i].old, track, 1, 1);     // unless MIDI changed it since
        PERF_SET(perf, applied.e[i].index, track, param, applied.e[i].lock);
    }
    show("UNDO APPLY");
    return 1;
}

QPERF_UI static void apply_linked(void *kit)
{
    void *perf = (void *)KIT_PERF(kit);
    const unsigned char *t = lock_table(perf);
    unsigned mask = target(kit);
    int i, changed = 0;
    if (undo_apply(kit, mask))
        return;
    applied.count = 0;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES) {
        int track = t[2], param = t[3], index = t[4], lock, id, value;
        void *set;
        if (track > TRACK_NONE || index >= PERFS || !(mask >> index & 1))
            continue;
        lock = (short)(t[0] << 8 | t[1]);
        if (!lock)
            continue;
        set = (void *)KIT_PARAM_SET(kit, track);
        id = param_id(set, track, param);
        if (!id)
            continue;
        value = lock * (int)PERF_AMOUNT(index) >> AMOUNT_SCALE;     // as the engine adds it
        if (!value)
            continue;
        applied.e[applied.count].track = track;
        applied.e[applied.count].param = param;
        applied.e[applied.count].lock = lock;
        applied.e[applied.count].index = index;
        applied.e[applied.count].now = value;       // for the sums below
        applied.count++;
    }
    // Several linked performances can lock one parameter: what they add goes in as one
    // sum, written once, so the range clamps it once.
    for (i = 0; i < applied.count; i++) {
        int track = applied.e[i].track, param = applied.e[i].param, j, total = 0, base, after, expect, id;
        void *set = (void *)KIT_PARAM_SET(kit, track);
        for (j = 0; j < i; j++)
            if (applied.e[j].track == track && applied.e[j].param == param)
                break;
        if (j < i)
            continue;                   // summed with the first of its parameter
        for (j = i; j < applied.count; j++)
            if (applied.e[j].track == track && applied.e[j].param == param)
                total += applied.e[j].now;
        id = param_id(set, track, param);
        if (!id)
            continue;                   // not since the first pass; the undo skips it too
        base = param_read(set, id);
        expect = clamp_id(id, base + total);
        SET_VALUE(set, id, base + total, track, 1, 1);
        after = param_read(set, id);
        for (j = i; j < applied.count; j++)
            if (applied.e[j].track == track && applied.e[j].param == param) {
                applied.e[j].old = base;
                applied.e[j].now = after;
                applied.e[j].expect = expect;
            }
    }
    for (i = 0; i < applied.count; i++)
        PERF_CLEAR_ONE(perf, applied.e[i].index, applied.e[i].track, applied.e[i].param);
    changed = applied.count > 0;
    applied.kit = kit;
    applied.mask = mask;
    applied.valid = changed;
    if (changed && several(mask))
        show("PERFORMANCES APPLIED");
    else if (changed)
        show_numbered("PERFORMANCE ", mask, " APPLIED");
    else
        show("NOTHING TO APPLY");
}

// As stock's own menu rows do: undo if there is one, then the action.
QPERF_UI static void clear_linked(void *perf, int index)
{
    if (PERF_UNDO(perf, index, UNDO_CLEAR))
        show("UNDO CLEAR");
    else if (PERF_CLEAR_KEEP(perf, index, 1))
        show("CLEAR PERFORMANCE");
    else
        show("NOTHING TO CLEAR");
}

QPERF_UI static void paste_linked(void *perf, int index)
{
    if (PERF_UNDO(perf, index, UNDO_PASTE))
        show("UNDO PASTE");
    else if (PERF_PASTE(perf, index, 1))
        show("PASTE PERFORMANCE");
    else
        show("NOTHING TO PASTE");
}

static int live_rec(void);
QPERF_UI static void perf_rec_action(int key);

// A fingerprint of the linked performances' locks: an undo only runs while it still is
// what the action left (stock's own lock edits, a pad's or MIDI's, tell nobody).
QPERF_UI static unsigned linked_sum(const unsigned char *t, unsigned mask)
{
    unsigned sum = 0;
    int i;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES)
        if (t[2] <= TRACK_NONE && t[4] < PERFS && (mask >> t[4] & 1)) {
            // Each lock mixed on its own before the sum, so two edits cannot cancel.
            unsigned h = (unsigned)(t[0] << 8 | t[1]) * 0x9e3779b1u
                ^ (unsigned)(t[2] << 16 | t[3] << 8 | t[4]) * 0x85ebca6bu;
            h ^= h >> 15;
            h *= 0x2c1b3c6du;
            h ^= h >> 12;
            sum += h + 1u;
        }
    return sum;
}

QPERF_UI static void restore_before(void *perf, unsigned mask)
{
    int i;
    for (i = 0; i < PERFS; i++)
        if (mask >> i & 1)
            PERF_CLEAR(perf, i);
    for (i = 0; i < before.count; i++)
        PERF_SET(perf, before.e[i].index, before.e[i].track, before.e[i].param, before.e[i].lock);
}

// PLAY or STOP with several linked: all of them cleared, or pasted into, and the same key
// again puts back the locks they had (stock's undo holds one performance, so the paste
// leaves stock's alone).
QPERF_UI static void several_action(void *perf, unsigned mask, int key)
{
    const unsigned char *t = lock_table(perf);
    int i, room = 0, each = 0, first, others;
    for (i = 0; i < SLOTS; i++)         // free slots, and those the linked ones would free
        room += t[SLOT_BYTES * i + 2] > TRACK_NONE
            || (t[SLOT_BYTES * i + 4] < PERFS && (mask >> t[SLOT_BYTES * i + 4] & 1));
    if (before.valid && before.mask == mask && before.key == key && room >= before.count
        && linked_sum(t, mask) == before.after) {
        before.valid = 0;
        restore_before(perf, mask);
        show(key == KEY_PLAY ? "UNDO CLEAR" : "UNDO PASTE");
        return;
    }
    before.valid = 0;
    before.count = 0;
    for (i = 0; i < SLOTS; i++, t += SLOT_BYTES) {
        if (t[2] > TRACK_NONE || t[4] >= PERFS || !(mask >> t[4] & 1))
            continue;
        before.e[before.count].track = t[2];
        before.e[before.count].param = t[3];
        before.e[before.count].index = t[4];
        before.e[before.count].lock = (short)(t[0] << 8 | t[1]);
        before.count++;
    }
    t = lock_table(perf);
    before.mask = mask;
    before.key = key;
    if (key == KEY_PLAY) {
        if (!before.count) {
            show("NOTHING TO CLEAR");
            return;
        }
        for (i = 0; i < PERFS; i++)
            if (mask >> i & 1)
                PERF_CLEAR(perf, i);
        before.after = linked_sum(t, mask);
        before.valid = 1;
        show("CLEAR PERFORMANCES");
        return;
    }
    // The lowest linked one first: stock's paste gives no count and stops quietly when the
    // table is full. With a slot still free after it, it holds the whole clipboard, and the
    // others need as many each. Without room for all of them everything goes back as it was.
    first = lowest_linked(mask);
    if (!(unsigned char)PERF_PASTE(perf, first, 0)) {
        show("NOTHING TO PASTE");       // no clipboard: stock leaves the table alone
        return;
    }
    for (i = 0, room = 0, each = 0; i < SLOTS; i++) {
        int track = t[SLOT_BYTES * i + 2], index = t[SLOT_BYTES * i + 4];
        if (track > TRACK_NONE)
            room++;
        else if (index == first)
            each++;
        else if (index < PERFS && (mask >> index & 1))
            room++;                     // a linked one's own locks go when it is pasted into
    }
    for (i = first + 1, others = 0; i < PERFS; i++)
        others += mask >> i & 1;
    if (!slots_free(t) || others * each > room) {
        restore_before(perf, mask);
        show("LOCK MEM FULL!");
        return;
    }
    for (i = first + 1; i < PERFS; i++)
        if (mask >> i & 1)
            PERF_PASTE(perf, i, 0);
    before.after = linked_sum(t, mask);
    before.valid = 1;
    show("PASTE PERFORMANCES");
}

QPERF_UI static void perf_action(int key)
{
    void *kit = active_kit();
    void *perf = (void *)KIT_PERF(kit);
    unsigned mask = target(kit);
    int index;
    if (key == KEY_YES) {
        before.valid = 0;
        apply_linked(kit);
        return;
    }
    applied.valid = 0;
    if (!mask) {
        show("NO PERFORMANCE LINKED");
        return;
    }
    if (several(mask) && key != KEY_REC) {
        several_action(perf, mask, key);
        return;
    }
    before.valid = 0;
    index = lowest_linked(mask);
    if (key == KEY_PLAY)
        clear_linked(perf, index);
    else if (key == KEY_STOP)
        paste_linked(perf, index);
    else if (PERF_COPY(perf, index))
        show_numbered("COPY PERFORMANCE ", mask, "");
    else
        show("NOTHING TO COPY");
}

static int playing(void)
{
    return U32(PLAYING_A_AT) && U32(PLAYING_B_AT);
}

static int live_rec(void)
{
    word_t rec = U32(REC_UI_AT);
    return rec && *(volatile unsigned char *)(rec + LIVE_REC);
}

static word_t live_pattern_data(void)
{
    int index = U8(LIVE_PATTERN_AT);
    return index < 0 ? 0 : PATTERNS_AT + (word_t)PATTERN_BYTES * index;
}

QPERF_UI static int per_track(word_t pattern)
{
    return *(volatile unsigned char *)(pattern + PATTERN_PER_TRACK) == 1;
}

QPERF_UI static int track_length(word_t pattern, int track)
{
    int steps = *(volatile unsigned char *)(pattern + (word_t)TRACK_BYTES * track + TRACK_LENGTH);
    return steps < 1 || steps > STEPS ? STEPS : steps;
}

QPERF_UI static int track_speed(word_t pattern, int track)
{
    return *(volatile unsigned char *)(pattern + (word_t)TRACK_BYTES * track + TRACK_SPEED);
}

// The quick perf rec's loop: the pattern's length, which with a length per track is the
// master length. INF (shown as 1) and anything above 64 loop every 64 steps.
static int perf_rec_steps(word_t pattern)
{
    int steps = pattern ? (short)U16(pattern + PATTERN_LENGTH) : 0;
    return steps <= 1 || steps > STEPS ? STEPS : steps;
}

// The pulses a step takes at the pattern's speed: stock's table, a long a speed.
static int step_pulses(void)
{
    unsigned speed = (unsigned char)U8(SEQ_SPEED_AT);
    return speed > 6 ? 6 : (int)U32(PULSES_TABLE_AT + 4 * speed);
}

// The pattern's place in points: its step and how far the sequencer's pulses
// have gone into it, timed between pulses on the music clock.
static int position(void)
{
    int pps = step_pulses();
    int pulse = U8(SEQ_PULSE_AT), step = U16(SEQ_STEP_AT) % perf_rec_steps(live_pattern_data()), pos;
    long elapsed = PULSE_UNITS - (long)(U32(NEXT_PULSE_AT) - U32(MUSIC_CLOCK_AT));
    if (pps <= 0)
        pps = 6;
    if (pulse < 0 || pulse >= pps)
        pulse = 0;
    if (elapsed < 0)
        elapsed = 0;
    else if (elapsed >= PULSE_UNITS)
        elapsed = PULSE_UNITS - 1;
    pos = step * POINTS
        + (int)(((long)pulse * PULSE_UNITS + elapsed) * POINTS / ((long)pps * PULSE_UNITS));
    // The pulse handler can be cut between its pulse reset and its step count,
    // which reads as a step back: hold the last place then.
    if (hot.last_pos >= 0 && pos < hot.last_pos && hot.last_pos - pos < POINTS)
        pos = hot.last_pos;
    return pos;
}

static int has_point(int p, int pos)
{
    return perf_rec_has[p][pos / POINTS] >> (pos % POINTS) & 1;
}

static void record(int p, int pos, unsigned amount)
{
    int from = rec_pos[p], i;
    // Fill the points passed since the last block, so a fast tempo leaves no gap.
    if (from < 0 || pos <= from || pos - from > POINTS)
        from = pos - 1;
    for (i = from + 1; i <= pos; i++) {
        perf_rec[p][i] = (unsigned char)(amount >> 7);
        perf_rec_has[p][i / POINTS] |= (unsigned char)(1 << (i % POINTS));
    }
    rec_pos[p] = pos;
    hot.perf_rec_used |= 1u << p;
}

// What a RECORD + YES overwrote, so a second RECORD + YES puts it back (UNDO APPLY), in a
// pool of records: a track's length (if the write lengthens it), step flags and conditions
// as they were before the write touched it, the steps whose trig the lengthening switched
// off and the row bytes its empty steps held (a TRACK record, 210 bytes, once for each
// track written), and for each parameter row the steps it wrote, which of them held a
// lock and those values, and the row's fine flag (a ROW record, 20 bytes and 2 a lock
// that was there). A take whose records do not fit has no undo. The take itself stays,
// hidden as after RECORD + NO, until a new take, a pattern, project or kit change, or an
// undo that finds the tracks edited since.
#define UNDO_POOL 4096
#define UNDO_TRACK_BYTES 210            // marker, length before (0: not lengthened), 64 flag words,
#define UNDO_OFF 194                    // 64 conditions, the steps switched off (a bit a step),
#define UNDO_REST 202                   // the row bytes of an empty step
#define UNDO_ROW_BYTES 20
static struct {
    int valid, overflow, used;
    int scene;                          // the scene the write disengaged, -1 for none
    word_t pattern, steps_pattern;      // where it was written
    unsigned sum, tracks;               // what the write left, as a fingerprint; tracks with a record
    unsigned char pool[UNDO_POOL];
} take_undo = { .scene = -1 };
static unsigned char *undo_off;         // the TRACK record's off mask while its track is lengthened
static const short undo_rows[8] = { 128, 192, 256, 320, 384, 448, 512, 640 };  // a step's byte rows but its condition

static void wipe(void)
{
    int p, s;
    take_undo.valid = 0;                // the take an undo would bring back is gone
    for (p = 0; p < PERFS; p++) {
        for (s = 0; s < STEPS; s++)
            perf_rec_has[p][s] = 0;
        rec_pos[p] = -1;
    }
    hot.perf_rec_used = 0;
    hot.perf_rec_hidden = 0;
    scene_wipe = 1;                     // the UI tick empties the scene lane
    perf_rec_loop = perf_rec_period = perf_rec_steps(live_pattern_data());
}

// The loop got longer: the take repeats over the new steps at its own period, so 16 to 32
// plays it twice and 16 to 24 plays steps 1-8 again, whether the length jumps or SCALE's
// menu steps it one at a time. Steps below the period are the take's own, never cut, so
// they stay. Points and their bits both, so a gap copies as a gap. Each step copies one
// already in place, so a loop several periods long tiles too.
static void extend_take(int from, int to)
{
    int p, s;
    if (from < perf_rec_period)
        from = perf_rec_period;
    for (p = 0; p < PERFS; p++) {
        amount_pair_t *points = (amount_pair_t *)perf_rec[p];
        if (!(hot.perf_rec_used >> p & 1))
            continue;
        for (s = from; s < to; s++) {
            int t = s - perf_rec_period;
            points[2 * s] = points[2 * t];                  // POINTS bytes: two words a step
            points[2 * s + 1] = points[2 * t + 1];
            perf_rec_has[p][s] = perf_rec_has[p][t];
        }
    }
}

// Hand each driven performance back to what it was before the quick perf rec took it.
static void release_driven(void)
{
    int p;
    for (p = 0; p < PERFS; p++)
        if (driven >> p & 1) {
            PERF_AMOUNT(p) = rest[p];
            hot.seen[p] = rest[p];
        }
    driven = 0;
}

// The whole block: what qperf_render did up to 0.2.1, after its first test. Its early
// return for a block where nothing happens is qperf_render's quick exit now.
static void render_all(void)
{
    int p, pos, rec, steps, pattern = U8(LIVE_PATTERN_AT);
    if (pattern != hot.perf_rec_pattern) {
        release_driven();
        wipe();
        scene_wipe = 2;
        hot.perf_rec_pattern = pattern;
    }
    // A longer loop fills its new steps with the take, once, here; a shorter one plays the
    // start of it, and once a whole pass has played at it (below) that start is what a
    // later lengthening repeats, over what the hidden steps held. A cleared take stays as
    // it was until NO brings it back, and then takes the loop it comes back to.
    steps = perf_rec_steps(live_pattern_data());
    if (steps != perf_rec_loop && !hot.perf_rec_hidden) {
        if (steps > perf_rec_loop && hot.perf_rec_used && perf_rec_period)
            extend_take(perf_rec_loop, steps);
        perf_rec_loop = steps;
    }
    // The QPER knob: a resting pot wobbles a step, and stock writes each wobble
    // to the linked performance. So a turn starts only once the knob has left
    // its rest by more than POT_DEAD; from then every new value counts, until
    // it stops. Going back and forth between the same two values is a wobble.
    {
        int pot = qperf_pot;
        if (pot && pot != pot_last) {
            int travel = pot != pot_before;
            if (knob_touched ? travel : pot - pot_rest > POT_DEAD || pot_rest - pot > POT_DEAD)
                knob_touched = KNOB_BLOCKS;
            pot_before = pot_last;
            pot_last = pot;
        } else if (knob_touched && !--knob_touched) {
            pot_rest = pot;             // stopped: this is where it rests
        }
        if (!knob_touched && !pot_rest)
            pot_rest = pot;
    }
    // A move anyone else makes: the pads, the QPER knob, MIDI. A pad sends its
    // pressure only when it changes and a 0 when let go, so a performance a pad
    // left above zero is still held, the linked one too: only the panel's knob
    // message moves the knob's value. A knob touch in LIVE
    // RECORDING takes the rest of the loop: the linked performances record what
    // the knob plays, moving or not, from where the turn started to the loop's
    // end, then play it back, so an earlier take before the turn is kept.
    // Turning on doesn't stretch it; a new turn after the knob rested starts
    // another. Otherwise the knob takes one over only while it turns, and lets
    // go as soon as it stops.
    rec = playing() && live_rec();
    pos = playing() ? position() : -1;
    if (!rec || pos < 0) {
        knob_armed = 0;
    } else if (knob_touched && !knob_was && !knob_armed) {
        knob_armed = steps * POINTS - pos;
        knob_armed_pos = pos;
    } else if (knob_armed) {
        // It runs to the loop's end: done once the place comes round to the start, or
        // jumps back there because the loop was cut short of it, so the moves before the
        // turn are kept. A loop made longer, or shorter ahead of it, moves that end with it.
        knob_armed = pos < knob_armed_pos ? 0 : steps * POINTS - pos;
        knob_armed_pos = pos;
    }
    knob_was = knob_touched != 0;
    for (p = 0; p < PERFS; p++) {
        unsigned short now = PERF_AMOUNT(p);
        int knob = known >> p & 1, wobble = knob && qperf_pot && now == (unsigned short)((qperf_pot - 1) << 7);
        int moved = now != hot.seen[p] && !wobble, held_now;
        if (now != hot.seen[p] && (!wobble || !now)) {
            if (now)
                pads_held |= 1u << p;
            else
                pads_held &= ~(1u << p);   // let go, whoever wrote the 0
        }
        held_now = pads_held >> p & 1;
        if (moved || held_now || (knob && (knob_armed || knob_touched))) {
            hot.seen[p] = now;
            touched[p] = moved || held_now ? TOUCH_BLOCKS : 1;   // the knob lets go at once
            driven &= ~(1u << p);       // it is theirs now
        } else {
            if (now != hot.seen[p]) {
                hot.seen[p] = now;      // the knob resting: its amount, but no move
                driven &= ~(1u << p);
            }
            if (touched[p])
                touched[p]--;
        }
    }
    if (pos < 0) {
        release_driven();
        hand_hold = -1;
        hand_hold_mask = 0;
        if (hot.hand == 2 || hot.hand == 3) {   // stopped: a start builds every step afresh,
            hot.perf_rec_hidden = 1;    // so the hand-over is now, all of it
            hot.hand_left = -1;
            hot.hand = 3;
        } else if (hot.hand == 4)
            hot.hand = 0;
        hot.last_pos = -1;
        passes = 0;
        for (p = 0; p < PERFS; p++)
            rec_pos[p] = -1;
        return;
    }
    // A shorter loop cuts the take to its start only once a whole pass has played at it:
    // from one coming round (or PLAY from the start) to the next, the length unchanged.
    // A menu scrolled through short lengths, or a length set while stopped, cuts nothing.
    if (steps != pass_steps || hot.perf_rec_hidden) {
        pass_steps = steps;
        passes = 0;
    }
    if (hot.last_pos < 0 ? pos < POINTS : pos < hot.last_pos && hot.last_pos < steps * POINTS) {
        if (passes < 2)
            passes++;
        if (passes == 2 && steps < perf_rec_period)
            perf_rec_period = steps;
    }
    hot.last_pos = pos;
    if (hot.hand)
        knob_armed = 0;                 // a knob take still running ends with the write
    if (hot.hand >= 2) {                // a write or an undo: the steps built before it
        unsigned short plays = U16(SEQ_PLAYS_AT);   // sound first, as they were
        if (plays != hot.hand_seen) {
            hot.hand_seen = plays;
            hot.hand_left--;
        }
        // The hand-over is made at the first changed trig, in qperf_render_in. Should none
        // fire (a written step whose trig condition drops it), it is made here, a step after
        // the last trig that could have been the first.
        if (hot.hand != 3 && hot.hand_left < 0) {
            if (hot.hand == 2) {
                release_driven();
                hot.perf_rec_hidden = 1;    // the UI's tick ends the write from here
                hot.hand = 3;
            } else
                hot.hand = 0;
        }
    }
    if (hand_hold >= 0 && pos / POINTS != hand_hold) {
        hand_hold = -1;                 // the step the undo's hand-over set the value for is past
        hand_hold_mask = 0;
    }
    for (p = 0; p < PERFS; p++) {
        unsigned bit = 1u << p;
        if (touched[p]) {
            if (rec && !hot.hand) {
                if (hot.perf_rec_hidden) {
                    wipe();             // a new take replaces the cleared one
                }
                // What it holds now repeats with this loop; a first move starts a new take.
                if (!hot.perf_rec_used || perf_rec_period < perf_rec_loop)
                    perf_rec_period = perf_rec_loop;
                record(p, pos, PERF_AMOUNT(p));
            }
            continue;
        }
        rec_pos[p] = -1;
        if ((hand_hold_mask & bit) || (hot.hand == 2 && (hand_done & bit)))
            continue;                   // set for the step's trig, or handed over: left alone
        if (!hot.perf_rec_hidden && (hot.hand != 4 || (hand_done & bit))
            && (hot.perf_rec_used & bit) && has_point(p, pos)) {
            unsigned short amount = (unsigned short)(perf_rec[p][pos] << 7);
            if (!(driven & bit)) {
                rest[p] = PERF_AMOUNT(p);
                driven |= bit;
            }
            PERF_AMOUNT(p) = amount;
            hot.seen[p] = amount;
        } else if (driven & bit) {
            PERF_AMOUNT(p) = rest[p];
            hot.seen[p] = rest[p];
            driven &= ~bit;
        }
    }
}

// Anything left in play after a whole block that a later block must look at. Only the
// whole block raises these; the UI only lowers them (release_driven, wipe), so a 0 here
// stays true until the next whole block.
static int stirring(void)
{
    int p;
    if (knob_touched || knob_armed || knob_was || pads_held || driven)
        return 1;
    for (p = 0; p < PERFS; p++)
        if (touched[p] || rec_pos[p] >= 0)
            return 1;
    return 0;
}

// Every performance's amount where we last saw it: two at a time.
static int amounts_seen(const amount_pair_t *was)
{
    const volatile amount_pair_t *now = (const volatile amount_pair_t *)PERF_AMOUNTS_AT;
    return now[0] == was[0] && now[1] == was[1] && now[2] == was[2]
        && now[3] == was[3] && now[4] == was[4] && now[5] == was[5];
}

// A whole block, then what the quick exit needs to know about it.
static void __attribute__((noinline)) render_whole(void)
{
    render_all();
    hot.stirring = stirring();
    hot.pot_still = pot_rest ? pot_last : 0;
}

// The audio interrupt runs this every block, sequencer stopped or not. A block where
// nothing happens takes the quick exit: the same pattern, nothing still in play from the
// last whole block (stirring), no quick perf rec to play back, the knob at rest and every
// amount where it was. That is 0.2.1's early return, and as there, the whole block would
// change nothing but last_pos, so set only that. It reads the hot lines only.
void qperf_render(void)
{
    struct qperf_hot *h = &hot;
    int pot;
    __asm__("" : "+a"(h));              // one address register for the hot lines: shorter code
    if (!h->ready || h->perf_rec_busy)
        return;
    if (!h->stirring && !h->hand && U8(LIVE_PATTERN_AT) == h->perf_rec_pattern
        && (!h->perf_rec_used || h->perf_rec_hidden)
        && (!(pot = qperf_pot) || pot == h->pot_still)
        && amounts_seen((const amount_pair_t *)h->seen)) {
        h->last_pos = playing() ? position() : -1;
        return;
    }
    render_whole();
}

// A step's value in one performance's quick perf rec: its first recorded point, so a
// move shorter than a step still lands. -1 for none.
static int step_amount(int p, int step)  // (the audio block's hand-over calls it too)
{
    unsigned bits = perf_rec_has[p][step];
    int q = 0;
    if (!bits)
        return -1;
    while (!(bits >> q & 1))
        q++;
    return perf_rec[p][step * POINTS + q] << 7;
}

QPERF_UI static int row_used(const char *data, int track, int word)
{
    int step;
    for (step = 0; step < STEPS; step++)
        if (*(const short *)(data + MATRIX_TRACK * track + MATRIX_STEP * step + 2 * word) >= 0)
            return 1;
    return 0;
}

QPERF_UI static int matrix_rows(const char *data)
{
    int track, word, rows = 0;
    for (track = 0; track <= FX_TRACK; track++)
        for (word = 0; word < WORDS; word++)
            if (row_used(data, track, word))
                rows += 1 + (data[MATRIX_TRACK * track + MATRIX_FINE + word] != 0);
    return rows;
}

// How many steps a track takes the quick perf rec on: its own length with a length per
// track, as long as it runs at the pattern's speed (0: none).
QPERF_UI static int track_steps(word_t pattern, int track, int steps)
{
    if (!per_track(pattern))
        return steps;
    if (track_speed(pattern, track) != *(volatile unsigned char *)(pattern + PATTERN_SPEED))
        return 0;
    return track_length(pattern, track);
}

QPERF_UI static int perf_rec_target(const unsigned char *table, int i);

// Each (track, word) a scene in the scene lane locks that no performance target already
// covers, once.
QPERF_UI static int scene_rec_target(const unsigned char *table, const unsigned char *st, unsigned scenes, int i)
{
    const unsigned char *t = st + SLOT_BYTES * i, *u = st;
    int j, sc = (signed char)t[4];
    if (t[2] > TRACK_NONE || sc < 0 || sc >= 12 || !(scenes >> sc & 1) || t[3] >= WORDS)
        return 0;
    for (j = 0; j < i; j++, u += SLOT_BYTES)
        if (u[2] == t[2] && u[3] == t[3] && (signed char)u[4] >= 0 && (signed char)u[4] < 12
            && (scenes >> (signed char)u[4] & 1))
            return 0;
    for (j = 0; j < SLOTS; j++)
        if (perf_rec_target(table, j) && table[SLOT_BYTES * j + 2] == t[2] && table[SLOT_BYTES * j + 3] == t[3])
            return 0;
    return 1;
}

// Each (track, word) a performance in the quick perf rec locks, once.
// The performances and scenes a RECORD + YES writes: the take's. A track that cannot take
// locks (another speed, and the like) is left as it is and the tracks that fit are written;
// the take then stops as a whole, and a second RECORD + YES brings all of it back.
static unsigned apply_perfs, apply_scenes;

QPERF_UI static int perf_rec_target(const unsigned char *table, int i)
{
    const unsigned char *t = table + SLOT_BYTES * i, *u = table;
    int j;
    if (t[2] > TRACK_NONE || t[4] >= PERFS || !(apply_perfs >> t[4] & 1) || t[3] >= WORDS)
        return 0;
    for (j = 0; j < i; j++, u += SLOT_BYTES)
        if (u[2] == t[2] && u[3] == t[3] && u[4] < PERFS && (apply_perfs >> u[4] & 1))
            return 0;
    return 1;
}

// One (track, word): each step a quick perf rec move reaches gets the step's own lock or
// the kit's value plus the moves, and the step after a move gets that value
// back. Returns how many steps it writes, and writes only with write set.
// The scene the lane plays at a step's first recorded point, -1 for none or no point.
QPERF_UI static int step_scene(int step)
{
    unsigned bits = scene_used ? scene_rec_has[step] : 0;
    int q = 0;
    if (!bits)
        return -1;
    while (!(bits >> q & 1))
        q++;
    return scene_rec[step * POINTS + q] - 1;
}

// The kit's scene lock table.
QPERF_UI static const unsigned char *scene_table(void *kit)
{
    word_t scenes = ((word_t (*)(void *))KIT_SCENES_AT)(kit);
    return ((const unsigned char *(*)(word_t))(*(word_t **)scenes)[SCENES_TABLE / 4])(scenes);
}

// The scenes the lane plays, a bit each.
QPERF_UI static unsigned lane_scenes(void)
{
    unsigned mask = 0;
    int step, sc;
    for (step = 0; step < STEPS; step++)
        if ((sc = step_scene(step)) >= 0)
            mask |= 1u << sc;
    return mask;
}

// Stock's notices, counted over one go at the write: RECORD + YES stops for the tick at
// APPLY_BUDGET. A looped scene take written through stock's writers in one key event
// (about 1,200 lock writes and 230 new lock trigs, some 3,300 notices: each lock trig is
// nine flag writes, 0x400c2698) left the UI task waiting in rytm-emu; some 2,500 went
// through. So the values go straight into the lock matrix, stock's writer is called once
// a row for its notice, and lock trigs and lengthened tracks count against the budget.
QPERF_UI static void undo_track(void *trk, int index, int len_before);
QPERF_UI static unsigned char *undo_room(int bytes);
QPERF_UI static void *track_data(void *trk);
#define APPLY_BUDGET 1000
#define SETTLE_TICKS 3                  // ticks the values wait after the last stock call of a write
#define LOCK_TRIG_COST 9                // STEP_MAKE_LOCK_TRIG: nine STEP_FLAG_SET calls
#define LENGTHEN_COST 258               // lengthen's worst for a track: clears, flags, conditions
#define LOCKS_RECOUNT ((void (*)(void *, int, int))LOCKS_RECOUNT_AT)
static int apply_cost;

// A step that will hold a lock and has no trig gets its lock trig.
QPERF_UI static void lock_trig(void *trk, int at)
{
    // Stock's new trig takes default values in the step's byte rows. A step without
    // a trig holds those already, as stock leaves it; if this one did not, the undo
    // could not put them back, and the write has none.
    const unsigned char *rows = (const unsigned char *)track_data(trk);
    unsigned char held[8];
    int i;
    if (STEP_AUDIBLE(trk, at) || STEP_LOCK_TRIG(trk, at))
        return;
    for (i = 0; rows && i < 8; i++)
        held[i] = rows[undo_rows[i] + at];
    STEP_MAKE_LOCK_TRIG(trk, at, 1);
    rows = (const unsigned char *)track_data(trk);
    for (i = 0; i < 8; i++)
        if (!rows || rows[undo_rows[i] + at] != held[i])
            take_undo.overflow = 1;
    apply_cost += LOCK_TRIG_COST;
}

// write: 0 counts the steps a row would take, 2 makes their lock trigs (stock's calls, the
// slow part, which a big take spreads over some ticks while it still plays), 1 writes
// the values, all rows in one go, so that a step is seldom built with half of them.
QPERF_UI static int apply_target(void *kit, const unsigned char *table, word_t pattern, int track, int word,
                       int length, int steps, int write)
{
    void *set = (void *)KIT_PARAM_SET(kit, track);
    int id = param_id(set, track, word), kit_value = 0, lo = 0, hi = 0, at, was = 0, n = 0, i;
    int locks[PERFS], perfs[PERFS], count = 0, scene_lock[12];
    const unsigned char *st = scene_table(kit);
    void *trk = 0, *lk = 0;
    char *mx = 0;
    int index = 0, last_at = -1, last_value = 0, u_n = 0;
    unsigned char u_mask[8] = { 0 }, u_had[8] = { 0 };
    unsigned short u_old[STEPS];
    if (!id)
        return 0;
    for (i = 0; i < 12; i++)
        scene_lock[i] = -1;
    for (i = 0; i < SCENE_SLOTS; i++, st += SLOT_BYTES)
        if (st[2] == track && st[3] == word && (signed char)st[4] >= 0 && (signed char)st[4] < 12)
            scene_lock[(signed char)st[4]] = (short)(st[0] << 8 | st[1]);
    for (i = 0; i < SLOTS && count < PERFS; i++) {
        const unsigned char *t = table + SLOT_BYTES * i;
        if (t[2] == track && t[3] == word && t[4] < PERFS && (apply_perfs >> t[4] & 1)) {
            locks[count] = (short)(t[0] << 8 | t[1]);
            perfs[count++] = t[4];
        }
    }
    if (write) {
        const unsigned char *row = (const unsigned char *)ID_TABLE_AT + ID_ROW * id;
        kit_value = param_read(set, id);
        lo = *(const int *)(row + ID_MIN);
        hi = *(const int *)(row + ID_MAX);  // stock shows ERR for a lock past it
        lo = lo < 0 ? 0 : lo;
        hi = hi > 0x7fff ? 0x7fff : hi;
        trk = (void *)PATTERN_TRACK(pattern, track);
        lk = *(void **)((char *)trk + PATTERN_LOCKS);
        index = *(int *)((char *)trk + TRACK_INDEX);
        if (!lk || index < 0 || index > FX_TRACK)
            return 0;
        mx = (char *)(*(word_t (**)(void *))(*(word_t *)lk + LOCKS_DATA))(lk);
        if (!mx)
            return 0;
    }
    // Each of the track's steps takes the quick perf rec where it plays: a shorter track
    // wraps it, a longer one repeats it. The counters run a step ahead of what
    // plays, so step at's lock comes from the quick perf rec one step on.
    for (at = 0; at < length; at++) {
        int step = (at + 1) % steps, offset = 0, lock, value, sc = step_scene(step), base;
        int scened = sc >= 0 && (apply_scenes >> sc & 1) && scene_lock[sc] >= 0, active;
        for (i = 0; i < count; i++) {
            int amount = step_amount(perfs[i], step);
            if (amount >= 0)
                offset += locks[i] * amount >> AMOUNT_SCALE;
        }
        active = offset || scened;
        if (!active && !was) {
            was = 0;
            continue;                   // nothing to add, and nothing to return from
        }
        was = active;
        n++;
        if (!write)
            continue;
        lock = STEP_LOCK_GET(trk, at, word, 0);
        if (!active && lock >= 0)
            continue;                   // its own lock is the sound to return to
        if (write == 2) {
            undo_track(trk, index, 0);  // once: the track's flags before its first lock trig
            lock_trig(trk, at);
            continue;
        }
        base = scened ? scene_lock[sc] : lock >= 0 ? lock : kit_value;   // a scene replaces the base
        value = base + offset;
        if (!ID_FINE(id))
            value = (value + 0x80) & ~0xff;     // a whole step: it has no fine part
        value = value < lo ? lo : value > hi ? hi : value;
        undo_track(trk, index, 0);      // once: the track's flags before its first lock trig
        {                               // for the undo: the step, and the lock it held
            int old = *(short *)(mx + MATRIX_TRACK * index + MATRIX_STEP * at + 2 * word);
            u_mask[at >> 3] |= (unsigned char)(1 << (at & 7));
            if (old >= 0) {
                u_had[at >> 3] |= (unsigned char)(1 << (at & 7));
                u_old[u_n++] = (unsigned short)old;
            }
        }
        lock_trig(trk, at);             // (the first pass made it)
        if (last_at >= 0) {             // the step before: its word, and stock's recount of it
            *(unsigned short *)(mx + MATRIX_TRACK * index + MATRIX_STEP * last_at + 2 * word)
                = (unsigned short)last_value;
            LOCKS_RECOUNT(lk, index, last_at);
        }
        last_at = at;
        last_value = value;
    }
    if (write == 1 && last_at >= 0) {   // the row's last step through stock: fine flag, notice
        unsigned char *r = undo_room(UNDO_ROW_BYTES + 2 * u_n);
        if (r) {
            r[0] = (unsigned char)index;
            r[1] = (unsigned char)word;
            r[2] = (unsigned char)mx[MATRIX_TRACK * index + MATRIX_FINE + word];
            r[3] = (unsigned char)u_n;
            for (i = 0; i < 8; i++)
                r[4 + i] = u_mask[i], r[12 + i] = u_had[i];
            for (i = 0; i < u_n; i++)
                r[UNDO_ROW_BYTES + 2 * i] = (unsigned char)(u_old[i] >> 8), r[UNDO_ROW_BYTES + 1 + 2 * i] = (unsigned char)u_old[i];
        }
        STEP_LOCK_SET(trk, last_at, word, last_value, ID_FINE(id) != 0);
        apply_cost++;
    }
    return n;
}

QPERF_UI static void *track_data(void *trk)
{
    return (void *)(*(word_t (**)(void *))(*(word_t *)trk + LOCKS_DATA))(trk);
}

QPERF_UI static void notice(void *object)
{
    (*(notice_t *)(*(word_t *)object + VT_NOTICE))(object, 0);
}

// One step's contents onto another, as stock's page copy moves a page's.
QPERF_UI static void copy_step(void *trk, char *locks, int from, int to, int whole)
{
    static const short rows[STEP_FIELDS] = { 128, 192, 256, 320, 576, 384, 448, 512, 640 };
    unsigned char *d = (unsigned char *)track_data(trk);
    int i, index = *(int *)((char *)trk + TRACK_INDEX);
    if (whole)                          // (without: its rows and locks, not its trig or condition)
        ((unsigned short *)d)[to] = ((unsigned short *)d)[from];
    for (i = 0; i < STEP_FIELDS - 1; i++)
        if (whole || rows[i] != COND_ROW)
            d[rows[i] + to] = d[rows[i] + from];
    d[640 + to] = PAD_TRACK(index) == 1 ? d[640 + from] : 0xff;
    STEP_LOCKS_CLEAR(trk, to);
    locks += MATRIX_TRACK * index;
    MEMCPY(locks + MATRIX_STEP * to, locks + MATRIX_STEP * from, MATRIX_STEP);
}

QPERF_UI static int gcd(int a, int b)
{
    while (b) {
        int r = a % b;
        a = b;
        b = r;
    }
    return a;
}

// A step's condition for its copy c, when the track went from loops counted k
// times a cycle to one loop a cycle: stock counts a loop each time a track
// ends, so copy c of cycle m ran in loop k * m + c. The copy keeps the passes
// it played on: a new N:M, none, or COND_NEVER.
QPERF_UI static int copy_condition(int condition, int k, int c)
{
    int n, m, r, g, mm, kk, inv, m0;
    if (condition == COND_FIRST)
        return c ? COND_NEVER : condition;
    if (condition == COND_NOT_FIRST)
        return c ? COND_NONE : condition;
    if (condition < COND_RATIO_LO || condition > COND_RATIO_HI)
        return condition;
    for (m = 2; condition > 28 + m * (m + 1) / 2; m++)
        ;
    n = condition - 28 - m * (m - 1) / 2;
    r = ((n - 1 - c) % m + m) % m;
    g = gcd(k % m ? k % m : m, m);
    if (r % g)
        return COND_NEVER;
    mm = m / g;
    if (mm == 1)
        return COND_NONE;
    kk = (k / g) % mm;
    for (inv = 0; inv < mm && kk * inv % mm != 1; inv++)
        ;
    m0 = r / g * inv % mm;
    return 28 + mm * (mm - 1) / 2 + m0 + 1;
}

// The length a shorter track takes for the write. With a master length up to 64 every
// track restarts with it, so repeating a track's steps out to the take's length plays the
// same. Under INF the track runs on its own: it takes whole loops of itself, as many as
// 64 steps hold (12 becomes 60), and the take as far as that goes. A master past 64
// restarts it too, so there it only takes a length whose loops fill the master's: any
// other would shift the passes its conditions count. A track that stays as long as it
// was is written at its own length.
QPERF_UI static int lengthen_to(word_t pattern, int length, int steps)
{
    int master = (short)U16(pattern + PATTERN_LENGTH), to;
    if (master > 1 && master <= STEPS)
        return steps;
    to = STEPS / length * length;
    return master > STEPS && master % to ? length : to;
}

// A track lengthened while it plays is on a step of its old length. Put it where it would
// be had it always been this long: on the pattern's step within the new length, with the
// loops it has played counted in new ones, so its copies and their conditions play on
// from here with no wait for the loop to come round. The step already built for it is
// the copy of the one it leaves. Stock's pulse interrupt moves all of this, so it is held
// off for the writes, as in stock's own writers on the task side. Left alone: a track
// that is stopped or paused (a start places every track itself), one of a pattern that
// is not the one playing, and one that plays a list of pages (its counter is not a step).
// (Under INF the pattern's step runs to 65536 before it wraps: a track of a length that
// does not divide that is a step of its old length off for one pass in two and a half hours.)
#define TRACK_PAGES 852                 // a track's page list: how many, 0 for none
#define IRQ_OFF(sr) __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) : : "memory", "cc")
#define IRQ_ON(sr) __asm__ volatile("move.w %0,%%sr" : : "d"(sr) : "memory", "cc")
QPERF_UI static void track_follow(void *trk, int was, int length, const unsigned char *r)
{
    int index = *(int *)((char *)trk + TRACK_INDEX), step, at, j;
    unsigned char *d = (unsigned char *)track_data(trk);
    unsigned short sr;
    unsigned long loops;
    int live;
    if (index < 0 || index > FX_TRACK || !d)
        return;
    IRQ_OFF(sr);
    live = (signed char)d[TRACK_PAGES] <= 0 && (word_t)d == live_pattern_data() + (word_t)TRACK_BYTES * index;
    if (r) {                            // the undo's way back: the length and the steps it leaves
        d[TRACK_LENGTH] = (unsigned char)length;    // as they were, in one piece for the sequencer
        for (j = 0; j < length; j++) {
            ((unsigned short *)d)[j] = (unsigned short)(r[2 + 2 * j] << 8 | r[3 + 2 * j]);
            d[COND_ROW + j] = r[2 + 2 * STEPS + j];
        }
    }
    if (live && U32(TRACK_RUN_AT + 4 * index) == 1) {
        int now = U16(SEQ_STEP_AT);
        step = now % length;
        at = *(volatile unsigned char *)(TRACK_STEP_AT + index);
        loops = U32(TRACK_LOOPS_AT + 4 * index);
        if (length > was) {
            // (a step boundary since the length was set took the track past its old length
            // with no loop counted: at / was is that loop)
            loops += (unsigned)(at / was);
            loops = loops > (unsigned long)(step / was) ? (loops - step / was) / (length / was) : 0;
        } else                          // each loop was this many of the old
            loops = loops * (was / length) + (now % was) / length;
        *(volatile unsigned char *)(TRACK_STEP_AT + index) = (unsigned char)step;
        *(volatile unsigned char *)(TRACK_PASS_AT + index) = (unsigned char)step;
        *(volatile unsigned char *)(TRACK_PLAYS_AT + index) = (unsigned char)(U16(SEQ_PLAYS_AT) % length);
        U32(TRACK_LOOPS_AT + 4 * index) = loops;
    }
    IRQ_ON(sr);
}

// Repeat a track's steps out to the quick perf rec's length and rewrite its conditions
// so every copy plays on the passes the original did.
QPERF_UI static void lengthen(void *trk, char *locks, int length, int steps)
{
    unsigned char *d;
    int k = steps / length, j;          // its whole loops in the new one: stock counts no loop
    TRACK_LENGTH_SET(trk, steps);       // for the part the master length cuts off
    EUCLID_REFRESH(trk, 1);
    for (j = length; j < steps; j++)
        copy_step(trk, locks, j % length, j, 1);
    d = (unsigned char *)track_data(trk);
    for (j = 0; j < steps; j++) {
        signed char own = (signed char)d[COND_ROW + j];
        int was = own;                  // (without one the step rolls the track's probability)
        int now = copy_condition(was, k, j / length);
        if (!(((unsigned short *)d)[j] & TRIG_ON))
            continue;
        if (now == COND_NEVER) {
            if (undo_off)               // stock resets the step with its trig: the undo takes it
                undo_off[j >> 3] |= (unsigned char)(1 << (j & 7));  // back from a copy that kept it
            STEP_FLAG_SET(trk, j, TRIG_ON, 0);
            STEP_COND_SET(trk, j, COND_NONE);   // a lock trig placed here later plays every pass
        }
        else if (now != was)
            STEP_COND_SET(trk, j, now);
    }
    for (j = 0; undo_off && j < length; j++) {
        int c, kept = 0;
        if (!(undo_off[j >> 3] >> (j & 7) & 1))
            continue;
        for (c = 1; !kept && j + c * length < steps; c++)
            kept = !(undo_off[(j + c * length) >> 3] >> ((j + c * length) & 7) & 1);
        if (!kept) {                    // no copy holds what the step had: the record becomes
            unsigned char *r = undo_off - UNDO_OFF;     // the track as it is now, and an undo
            r[1] = 0;                   // leaves it long
            for (c = 0; c < 2 * STEPS; c++)
                r[2 + c] = d[c];
            for (c = 0; c < STEPS; c++)
                r[2 + 2 * STEPS + c] = d[COND_ROW + c];
            break;
        }
    }
    undo_off = 0;
    track_follow(trk, length, steps, 0);
    notice(*(void **)((char *)trk + PATTERN_LOCKS));
    notice(trk);
}

// QPER + YES with LIVE RECORDING on.
// RECORD + YES writes its rows at once, in the key event, and only goes on in the next UI
// ticks when a go has made APPLY_BUDGET stock calls (a take that needs hundreds of new
// lock trigs). The take stays as it is until the last row: perf_rec_busy holds the audio
// block off it and the scene lane's tick waits.
static struct {
    int active, i, wrote, steps;
    int values;                         // the lock trigs are made: the values go in next
    int heavy, settle;                  // stock calls were made; ticks since the last of them
    int handing;                        // written: waiting for the first written step to sound
    int play;                           // the sequencer ran when the queued trigs were noted
    unsigned undo_sum;                  // the tracks as the write left them
    int said;                           // its message is up
    int aborted, kit_was;               // ended early; a kit change already pending at the start
    int kit_abort;                      // ended early by another kit: its scenes are not ours to touch
    unsigned sum;                       // the lock tables as the write began
    unsigned tracks, scenes, longer;
    int length[FX_TRACK + 1], from[FX_TRACK + 1];   // each track's steps for the write, and before it
    char *data;                         // the pattern's lock matrix
    word_t pattern, steps_pattern;
} apply_job;

// The performance and scene lock tables' fingerprint: a job that runs over several ticks
// ends early if a lock is edited meanwhile (its rows and room were worked out at the start).
QPERF_UI static unsigned tables_sum(const unsigned char *table, const unsigned char *st)
{
    unsigned sum = 0;
    int i;
    for (i = 0; i < SLOTS * SLOT_BYTES; i++)
        sum = sum * 31u + table[i];
    for (i = 0; i < SCENE_SLOTS * SLOT_BYTES; i++)
        sum = sum * 31u + st[i];
    return sum;
}

QPERF_UI static unsigned char *undo_room(int bytes)
{
    unsigned char *at;
    if (take_undo.overflow || take_undo.used + bytes > UNDO_POOL) {
        take_undo.overflow = 1;         // too much for the pool: this write has no undo
        return 0;
    }
    at = take_undo.pool + take_undo.used;
    take_undo.used += bytes;
    return at;
}

// A track's record, once, before the write first changes it: before it is lengthened, or
// before its first lock trig. A track to lengthen whose steps past its length are not
// empty (a trig, a lock, or row bytes that differ) gets none here: the copies go over
// those steps and nothing could bring them back, so its record is taken after the
// lengthening, and an undo leaves it long.
QPERF_UI static void undo_track(void *trk, int index, int len_before)
{
    unsigned char *r, *d;
    int j, k;
    undo_off = 0;
    if (index < 0 || index > FX_TRACK)
        return;
    if (take_undo.tracks >> index & 1) {
        if (len_before)
            take_undo.overflow = 1;     // lengthened a second time in one write: the record tells one
        return;
    }
    d = (unsigned char *)track_data(trk);
    if (d && len_before && len_before < STEPS) {
        void *lk = *(void **)((char *)trk + PATTERN_LOCKS);
        const unsigned char *mx = lk ? (const unsigned char *)(*(word_t (**)(void *))(*(word_t *)lk + LOCKS_DATA))(lk) : 0;
        for (j = len_before; j < STEPS; j++) {
            if (!mx || (((unsigned short *)d)[j] & TRIG_ON))
                return;
            for (k = 0; k < WORDS; k++)
                if (*(const unsigned short *)(mx + MATRIX_TRACK * index + MATRIX_STEP * j + 2 * k) != 0xffff)
                    return;
            for (k = 0; k < 8; k++)
                if (d[undo_rows[k] + j] != d[undo_rows[k] + len_before])
                    return;
        }
    }
    take_undo.tracks |= 1u << index;
    r = undo_room(UNDO_TRACK_BYTES);
    if (!r || !d) {
        take_undo.overflow = 1;
        return;
    }
    r[0] = (unsigned char)(0x80 | index);
    r[1] = (unsigned char)(len_before < STEPS ? len_before : 0);
    for (j = 0; j < 2 * STEPS; j++)
        r[2 + j] = d[j];                // the steps' flag words
    for (j = 0; j < STEPS; j++)
        r[2 + 2 * STEPS + j] = d[COND_ROW + j];
    for (j = 0; j < 8; j++)
        r[UNDO_OFF + j] = 0, r[UNDO_REST + j] = len_before ? d[undo_rows[j] + (len_before < STEPS ? len_before : 0)] : 0;
    if (r[1])
        undo_off = r + UNDO_OFF;
}

QPERF_UI static char *undo_matrix(word_t pattern, int index, void **locks)
{
    void *trk = (void *)PATTERN_TRACK(pattern, index);
    void *lk = *(void **)((char *)trk + PATTERN_LOCKS);
    if (locks)
        *locks = lk;
    return lk ? (char *)(*(word_t (**)(void *))(*(word_t *)lk + LOCKS_DATA))(lk) : 0;
}

// What the write left where the records point: the rows' words and fine flags, the
// tracks' flags, conditions and lengths. An undo runs only while this is unchanged.
QPERF_UI static unsigned undo_sum(void)
{
    // The pattern's scale too: stock's writers reach a step only inside the length it gives.
    unsigned sum = (unsigned)per_track(take_undo.steps_pattern) * 31u + U16(take_undo.steps_pattern + PATTERN_LENGTH);
    int p = 0, j;
    while (p < take_undo.used) {
        const unsigned char *r = take_undo.pool + p;
        if (r[0] & 0x80) {
            int index = r[0] & 0x7f;
            const unsigned char *d = (const unsigned char *)track_data((void *)PATTERN_TRACK(take_undo.pattern, index));
            const unsigned char *mx = (const unsigned char *)undo_matrix(take_undo.pattern, index, 0);
            if (!d || !mx)
                return ~take_undo.sum;
            sum = sum * 31u + d[TRACK_LENGTH];
            sum = sum * 31u + (unsigned)EUCLID_MODE((void *)PATTERN_TRACK(take_undo.pattern, index));
            for (j = 0; j < 2 * STEPS; j++)
                sum = sum * 31u + d[j];
            for (j = 0; j < STEPS; j++)
                sum = sum * 31u + d[COND_ROW + j];
            for (j = 0; j < 8 * STEPS; j++)     // the steps' other byte rows: taking a lock trig away
                sum = sum * 31u + d[undo_rows[j / STEPS] + j % STEPS];  // counts on them as written
            mx += MATRIX_TRACK * index; // every lock of the track, and its rows' fine flags
            for (j = 0; j < MATRIX_FINE + WORDS; j++)
                sum = sum * 31u + mx[j];
            p += UNDO_TRACK_BYTES;
        } else
            p += UNDO_ROW_BYTES + 2 * r[3];
    }
    return sum;
}

// What a write or an undo changes in the pattern is not heard at once: stock builds each
// trig a step before it fires, copying the step's locks into the queued event, so the trigs
// queued now fire as they were. The first trig built after the change sets its locks
// at once as it fires (0x401209cc), while an amount the take drives glides to a new value
// over about 22 ms (0x40120cfa): handing over at a step boundary left that one trig with
// the lock and the take's offset both, or neither, which an overdrive lock let be heard
// even on a muted drum (the unit, 27 Nov 2026). So the hand-over is made in the audio
// block that trig fires in, before stock fires it, and the amounts are set the way stock
// sets a lock: target, glide state and word at once. The trigs queued now are noted here;
// qperf_render_in waits for one that was not. hand_left counts steps for the fallback.
#define EVENT_SLOT(t, s) (*(volatile long *)(0x42ac5fb0 + 224 * (t) + 56 * (s)))   // 0 free, 2 let go
#define EVENT_TIME(t, s) (*(volatile unsigned long *)(0x8000fd50 + 12 * (t) + 4 * (s)))
#define AMOUNT_STATE(p) (((volatile unsigned long *)0x8000ee84)[p])  // the glide's state, value << 16
#define AMOUNT_WORD(p) (((volatile unsigned short *)0x8000f774)[p])  // the value the engine reads
static unsigned hand_tracks;            // the tracks the change was made on
static unsigned short hand_perf_tracks[PERFS];      // of those, the ones each performance locks
static unsigned char hand_old[FX_TRACK + 1];        // their slots queued before it
static unsigned long hand_old_time[3 * (FX_TRACK + 1)];

QPERF_UI static void hand_mark(unsigned tracks, int fallback)
{
    const unsigned char *table = lock_table((void *)KIT_PERF(active_kit()));
    unsigned short sr;
    int t, s, p;
    for (p = 0; p < PERFS; p++)
        hand_perf_tracks[p] = 0;
    for (s = 0; table && s < SLOTS; s++) {
        const unsigned char *e = table + SLOT_BYTES * s;
        if (e[4] < PERFS && e[2] <= FX_TRACK)
            hand_perf_tracks[e[4]] |= (unsigned short)(tracks & (1u << e[2]));
    }
    IRQ_OFF(sr);
    hot.hand_seen = U16(SEQ_PLAYS_AT);
    hot.hand_left = (short)(U8(SEQ_PULSE_AT) ? fallback : fallback - 1);
    hand_tracks = tracks;
    hand_done = 0;
    for (t = 0; t <= FX_TRACK; t++) {
        hand_old[t] = 0;
        for (s = 0; s < 3; s++)
            if (EVENT_SLOT(t, s)) {
                hand_old[t] |= (unsigned char)(1 << s);
                hand_old_time[3 * t + s] = EVENT_TIME(t, s);
            }
    }
    IRQ_ON(sr);
}

static void amount_set(int p, unsigned short v)
{
    PERF_AMOUNT(p) = v;
    AMOUNT_STATE(p) = (unsigned long)v << 16;
    AMOUNT_WORD(p) = v;
    hot.seen[p] = v;
}

// Each performance hands over at the first trig built since the change on a track it locks;
// one that locks none of them, at the first trig on any. The take's value for that trig is
// its next step's first point: a trig takes its locks from the step after the one it plays
// on (apply_target), and the block a trig fires in runs before that step's first pulse.
static void __attribute__((noinline)) hand_over(void)
{
    unsigned long horizon;
    unsigned fired = 0;
    int t, s, p, hand = hot.hand, pos, next = -1;
    // Stock's due test (0x4011fe82): a slot fires in this block when its time is before
    // the clock plus a block; a track fires the lowest such slot that is not free.
    horizon = U32(MUSIC_CLOCK_AT) + 2 * U32(CLOCK_RATE_AT);
    for (t = 0; t <= FX_TRACK; t++) {
        if (!(hand_tracks >> t & 1))
            continue;
        for (s = 0; s < 3; s++) {
            long state = EVENT_SLOT(t, s);
            unsigned long when = EVENT_TIME(t, s);
            if (!state || (long)(when - horizon) >= 0)
                continue;
            if (state == 1 && !((hand_old[t] >> s & 1) && hand_old_time[3 * t + s] == when))
                fired |= 1u << t;       // built since the change: it fires now
            break;                      // the track's turn
        }
    }
    if (!fired)
        return;
    pos = playing() ? position() : -1;
    if (pos >= 0)
        next = (pos / POINTS + 1) % perf_rec_steps(live_pattern_data());
    for (p = 0; p < PERFS; p++) {
        unsigned bit = 1u << p;
        if (hand_perf_tracks[p] == 0xffff || (hand_perf_tracks[p] && !(hand_perf_tracks[p] & fired)))
            continue;                   // handed over already, or its tracks' trigs are still to come
        hand_done |= bit;
        if (hand == 2) {                // written: the locks alone from this trig on
            if (driven & bit)
                amount_set(p, rest[p]);
            driven &= ~bit;
            hand_perf_tracks[p] = 0xffff;   // (done)
        } else {                        // undone: the take from this trig on
            int v = next >= 0 && (hot.perf_rec_used & bit) && !touched[p] ? step_amount(p, next) : -1;
            if (v >= 0) {
                if (!(driven & bit)) {
                    rest[p] = PERF_AMOUNT(p);
                    driven |= bit;
                }
                amount_set(p, (unsigned short)v);
                if (hand_hold != pos / POINTS)
                    hand_hold_mask = 0;     // (another step's hold is over)
                hand_hold = pos / POINTS;
                hand_hold_mask |= bit;
            }
            hand_perf_tracks[p] = 0xffff;
        }
    }
    for (p = 0; p < PERFS; p++)
        if (hand_perf_tracks[p] != 0xffff && (hot.perf_rec_used >> p & 1))
            return;                     // a performance still waits for its tracks
    if (hand == 2) {
        for (p = 0; p < PERFS; p++)
            if (driven >> p & 1)
                amount_set(p, rest[p]);
        driven = 0;
        hot.perf_rec_hidden = 1;        // the UI's tick ends the write from here
        hot.hand = 3;
        hot.hand_left = 1;              // its scene is let go in the step that comes next
    } else
        hot.hand = 0;
}

// The audio block's entry, before stock fires its queued trigs (the base's core_render_in,
// 0x4011fb6e). Only a hand-over waits here: one load otherwise.
void qperf_render_in(void)
{
    int hand = hot.hand;
    if ((hand != 2 && hand != 4) || !hot.ready || hot.perf_rec_busy || U32(BLOCK_SKIPS_AT))
        return;                         // (a block that fires no trig: 0x4011fe02)
    hand_over();
}

static int hand_ticks;                  // ticks a hand-over has waited: stopped, or 30 s, ends it
QPERF_UI static int hand_due(void)
{
    return !playing() || ++hand_ticks > 600;
}

// The second RECORD + YES. The rows' words go back as they were (stock's recount of each
// step), then each track's length, step flags and conditions, which takes the write's
// lock trigs away; one notice a track and one for the locks. Then the take plays again.
QPERF_UI static void undo_take(void)
{
    void *kit = active_kit(), *lk = 0;
    int p, j, play = playing();
    // The trigs queued until now still carry the write's locks: noted before the edits. A
    // sparse track's next trig can be a loop away, so the fallback waits a loop.
    if (play)
        hand_mark(take_undo.tracks, perf_rec_steps(live_pattern_data()) + 1);
    for (p = 0; p < take_undo.used; ) {
        const unsigned char *r = take_undo.pool + p;
        if (r[0] & 0x80) {
            p += UNDO_TRACK_BYTES;
            continue;
        }
        {
            int index = r[0], word = r[1], k = 0;
            char *mx = undo_matrix(take_undo.pattern, index, &lk);
            for (j = 0; mx && j < STEPS; j++) {
                unsigned short v = 0xffff;
                if (!(r[4 + (j >> 3)] >> (j & 7) & 1))
                    continue;
                if (r[12 + (j >> 3)] >> (j & 7) & 1) {
                    v = (unsigned short)(r[UNDO_ROW_BYTES + 2 * k] << 8 | r[UNDO_ROW_BYTES + 1 + 2 * k]);
                    k++;
                }
                *(unsigned short *)(mx + MATRIX_TRACK * index + MATRIX_STEP * j + 2 * word) = v;
                LOCKS_RECOUNT(lk, index, j);
            }
            if (mx)
                mx[MATRIX_TRACK * index + MATRIX_FINE + word] = (char)r[2];
            p += UNDO_ROW_BYTES + 2 * r[3];
        }
    }
    for (p = 0; p < take_undo.used; ) {
        const unsigned char *r = take_undo.pool + p;
        if (!(r[0] & 0x80)) {
            p += UNDO_ROW_BYTES + 2 * r[3];
            continue;
        }
        {
            int index = r[0] & 0x7f, len = r[1];
            void *trk = (void *)PATTERN_TRACK(take_undo.pattern, index);
            unsigned char *d = (unsigned char *)track_data(trk);
            char *mx = undo_matrix(take_undo.pattern, index, &lk);
            if (d && len && mx) {
                int now = d[TRACK_LENGTH], c, k;
                // A step whose trig the lengthening switched off takes its rows and locks
                // back from a copy that kept its trig (it has no trig yet, so none of that
                // sounds). Then the length, the steps it leaves and the track's own step in
                // one piece, so it plays on within the steps it had. Then stock's own length
                // call for its notice, and the steps past the old length are emptied as they
                // were, by hand: stock's trig-off is ten notices a step.
                for (j = 0; j < len; j++) {
                    if (!(r[UNDO_OFF + (j >> 3)] >> (j & 7) & 1))
                        continue;
                    for (c = 1; j + c * len < now && j + c * len < STEPS; c++)
                        if (!(r[UNDO_OFF + ((j + c * len) >> 3)] >> ((j + c * len) & 7) & 1)) {
                            copy_step(trk, mx, j + c * len, j, 0);
                            break;
                        }
                }
                track_follow(trk, now, len, r);
                TRACK_LENGTH_SET(trk, len);
                EUCLID_REFRESH(trk, 1);
                d = (unsigned char *)track_data(trk);
                for (j = len; j < STEPS; j++) {
                    char *step = mx + MATRIX_TRACK * index + MATRIX_STEP * j;
                    for (k = 0; k < WORDS; k++)
                        *(unsigned short *)(step + 2 * k) = 0xffff;
                    LOCKS_RECOUNT(lk, index, j);
                    for (k = 0; k < 8; k++)
                        d[undo_rows[k] + j] = r[UNDO_REST + k];
                }
            }
            if (d) {
                for (j = 0; j < STEPS; j++) // a whole flag word at a time: the sequencer reads them
                    ((unsigned short *)d)[j] = (unsigned short)(r[2 + 2 * j] << 8 | r[3 + 2 * j]);
                for (j = 0; j < STEPS; j++)
                    d[COND_ROW + j] = r[2 + 2 * STEPS + j];
                notice(trk);
            }
            p += UNDO_TRACK_BYTES;
        }
    }
    if (lk)
        notice(lk);
    take_undo.valid = 0;
    // The take is back, as after RECORD + NO's undo. Its scene at once: the scene's values
    // are the locks' that still sound. Its moves when those locks have sounded (the block).
    {
        int want = take_undo.scene, here = 0;
        if (play) {
            int pos = position(), t, k;
            unsigned silent = 0;
            // A track the undo left without a trig builds no event to hand over at (an FX
            // track the write gave lock trigs, say): a performance that locks only such
            // tracks is handed over now, gliding as the take does.
            for (t = 0; t <= FX_TRACK; t++) {
                void *trk = (void *)PATTERN_TRACK(take_undo.pattern, t);
                if (!(hand_tracks >> t & 1))
                    continue;
                for (k = 0; k < STEPS && !STEP_AUDIBLE(trk, k) && !STEP_LOCK_TRIG(trk, k); k++)
                    ;
                if (k == STEPS)
                    silent |= 1u << t;  // (a trig or a lock trig: either builds an event)
            }
            for (p = 0; p < PERFS; p++)
                if (hand_perf_tracks[p] != 0xffff && (!(hand_tracks & ~silent)
                    || (hand_perf_tracks[p] && !(hand_perf_tracks[p] & ~silent)))) {
                    hand_perf_tracks[p] = 0xffff;
                    hand_done |= 1u << p;
                }
            for (p = 0; p < PERFS && !((hot.perf_rec_used >> p & 1) && hand_perf_tracks[p] != 0xffff); p++)
                ;
            if (scene_used && (scene_rec_has[pos / POINTS] >> (pos % POINTS) & 1)) {
                want = scene_rec[pos] - 1;      // what the take holds here, none included
                here = 1;
            }
            hand_ticks = 0;
            hot.hand = p < PERFS ? 4 : 0;   // (none left waiting: the take drives at once)
        }
        hot.perf_rec_hidden = 0;
        passes = 0;
        if ((want >= 0 || here) && want != ((int (*)(void *))ACTIVE_SCENE_AT)(kit)) {
            ((void (*)(void *, int, int))SCENE_ENGAGE_AT)(kit, want, 1);
            scene_engaged_by_us = want;
            scene_engaged_ticks = 3;
        }
    }
    show("UNDO APPLY");
}

// RECORD + YES with an undo to make. A pattern edited since, or another pattern, spends
// the take: then there is nothing to apply.
QPERF_UI static void undo_start(void)
{
    if (PATTERN_OF(PROJECT_SINGLETON()) != take_undo.pattern || live_pattern_data() != take_undo.steps_pattern
        || undo_sum() != take_undo.sum) {
        wipe();
        show("NOTHING TO APPLY");
        return;
    }
    undo_take();
}

QPERF_UI static void apply_job_end(void)
{
    void *kit = active_kit();
    unsigned scenes = apply_job.scenes;
    apply_job.active = apply_job.handing = 0;
    hot.hand = 0;
    release_driven();
    if (scenes && apply_job.wrote && !apply_job.kit_abort) {   // the steps now hold the take's scenes: one still engaged
        int active = ((int (*)(void *))ACTIVE_SCENE_AT)(kit);   // would lock every step over them
        if (active >= 0 && (scenes >> active & 1)) {
            ((void (*)(void *, int, int))SCENE_ENGAGE_AT)(kit, -1, 1);
            scene_engaged_by_us = -1;   // the lane's own change, not a hand's
            scene_engaged_ticks = 3;
            take_undo.scene = active;
        }
    }
    if (!apply_job.aborted && !apply_job.wrote && !take_undo.used) {
        // nothing could be written (no track that takes locks): the take stays and plays on
    } else if (!apply_job.aborted && !apply_job.kit_abort && !take_undo.overflow && take_undo.used) {
        take_undo.sum = apply_job.undo_sum; // as the write left them: an edit since spends the undo
        hot.perf_rec_hidden = 1;        // the take stays for the undo, silent
        passes = 0;
        take_undo.valid = 1;
    } else
        wipe();
    hot.perf_rec_busy = 0;
    if (apply_job.aborted)              // another kit or pattern, or a lock edited meanwhile
        show("APPLY CUT SHORT");
    else if (apply_job.said)
        ;
    else if (apply_job.wrote)
        show("APPLY PERF/SCENE REC");
    else
        show("NOTHING TO APPLY");
}

// A go of the write, from the key event and then the UI tick: tracks to lengthen, then the
// lock trigs, a budget of stock calls a go, the take playing on between goes; then every
// value in one go, and the wait for the first written step to sound. Another kit, pattern
// or project ends it where it is.
QPERF_UI static void apply_job_step(void)
{
    void *kit = active_kit();
    const unsigned char *table = lock_table((void *)KIT_PERF(kit));
    const unsigned char *st = scene_table(kit);
    int track, i, changed;
    changed = (kit_changed && !apply_job.kit_was) || PATTERN_OF(PROJECT_SINGLETON()) != apply_job.pattern
        || live_pattern_data() != apply_job.steps_pattern || tables_sum(table, st) != apply_job.sum;
    if (apply_job.handing) {            // written: the take plays until those steps sound.
        if (changed)                    // (another kit or pattern now ends the wait, not the write)
            apply_job.kit_abort = kit_changed && !apply_job.kit_was;
        // The take's moves stop at the first written trig (the block); its scene once that
        // trig's step is well under way (two thirds, which a swung trig has passed too): a
        // scene let go before the trig left it without modulation (the unit).
        if (changed || hand_due() || (hot.hand == 3 && (hot.hand_left < 0
            || (hot.hand_left == 0 && 3 * U8(SEQ_PULSE_AT) >= 2 * step_pulses())))) {
            hot.perf_rec_busy = 1;      // (busy only here: a block the UI holds sees no trig)
            apply_job_end();
        }
        return;
    }
    hot.perf_rec_busy = 1;
    if (changed) {
        apply_job.kit_abort = kit_changed && !apply_job.kit_was;
        apply_job.i = SLOTS + SCENE_SLOTS;
        apply_job.longer = 0;
        apply_job.aborted = 1;
    }
    apply_cost = 0;
    // The tracks to lengthen first, the shortest first, a few a go: a row is written at its
    // track's new length.
    for (;;) {
        int best = -1;
        for (track = 0; track <= FX_TRACK; track++)
            if ((apply_job.longer >> track & 1) && (best < 0 || apply_job.from[track] < apply_job.from[best]))
                best = track;
        if (best < 0 || apply_cost >= APPLY_BUDGET)
            break;
        undo_track((void *)PATTERN_TRACK(apply_job.pattern, best), best, apply_job.from[best]);
        lengthen((void *)PATTERN_TRACK(apply_job.pattern, best), apply_job.data,
                 apply_job.from[best], apply_job.length[best]);
        apply_job.longer &= ~(1u << best);
        apply_cost += LENGTHEN_COST;
    }
    if (apply_job.longer) {
        apply_job.heavy = 1;
        apply_job.settle = 0;
        hot.perf_rec_busy = 0;
        return;
    }
    while (!apply_job.values && apply_job.i < SLOTS + SCENE_SLOTS && apply_cost < APPLY_BUDGET) {
        const unsigned char *t;
        i = apply_job.i++;
        t = i < SLOTS ? table + SLOT_BYTES * i : st + SLOT_BYTES * (i - SLOTS);
        if (!(i < SLOTS ? perf_rec_target(table, i) : scene_rec_target(table, st, apply_job.scenes, i - SLOTS))
            || !(apply_job.tracks >> t[2] & 1))
            continue;
        apply_target(kit, table, apply_job.pattern, t[2], t[3], apply_job.length[t[2]], apply_job.steps, 2);
    }
    if (!apply_job.aborted && !apply_job.values) {
        if (apply_job.i < SLOTS + SCENE_SLOTS) {
            apply_job.heavy = 1;
            hot.perf_rec_busy = 0;
            return;
        }
        apply_job.values = 1;
    }
    // After a lengthened track or new lock trigs the values wait a few ticks and go in in
    // a go of their own, away from those stock calls and their notices.
    if (!apply_job.aborted) {
        if (apply_cost) {
            apply_job.heavy = 1;
            apply_job.settle = 0;
        }
        if (apply_job.heavy && apply_job.settle++ < SETTLE_TICKS) {
            hot.perf_rec_busy = 0;
            return;
        }
    }
    // The trigs queued until now carry none of the values: noted before they go in, so a
    // trig built while they do counts as built after (the fewer of either, the shorter it is).
    apply_job.play = playing();
    if (!apply_job.aborted && apply_job.play)
        hand_mark(take_undo.tracks, 3);
    for (i = 0; !apply_job.aborted && i < SLOTS + SCENE_SLOTS; i++) {
        const unsigned char *t = i < SLOTS ? table + SLOT_BYTES * i : st + SLOT_BYTES * (i - SLOTS);
        if (!(i < SLOTS ? perf_rec_target(table, i) : scene_rec_target(table, st, apply_job.scenes, i - SLOTS))
            || !(apply_job.tracks >> t[2] & 1))
            continue;
        apply_job.wrote += apply_target(kit, table, apply_job.pattern, t[2], t[3],
                                        apply_job.length[t[2]], apply_job.steps, 1);
    }
    take_undo.pattern = apply_job.pattern;
    take_undo.steps_pattern = apply_job.steps_pattern;
    apply_job.undo_sum = undo_sum();
    if (!apply_job.aborted && apply_job.wrote && apply_job.play) {
        show("APPLY PERF/SCENE REC");
        apply_job.said = 1;
        hand_ticks = 0;
        apply_job.handing = 1;
        hot.hand = 2;
        hot.perf_rec_busy = 0;
        return;
    }
    apply_job_end();
}

QPERF_UI static void apply_perf_rec(void)
{
    void *kit = active_kit();
    const unsigned char *table = lock_table((void *)KIT_PERF(kit));
    word_t project = PROJECT_SINGLETON(), pattern = PATTERN_OF(project);
    word_t steps_pattern = live_pattern_data();
    void *any_track = (void *)PATTERN_TRACK(pattern, 0);
    void *locks = *(void **)((char *)any_track + PATTERN_LOCKS);
    char *data;
    const unsigned char *st = scene_table(kit);
    unsigned tracks = 0, longer = 0, skipped = 0, scenes = lane_scenes();
    int i, need = 0, steps, track, length[FX_TRACK + 1], to[FX_TRACK + 1];
    if (take_undo.valid && hot.perf_rec_hidden) {
        undo_start();                   // the second RECORD + YES
        return;
    }
    if ((!hot.perf_rec_used && !scenes) || hot.perf_rec_hidden || !steps_pattern || !locks) {
        show("NOTHING TO APPLY");
        return;
    }
    data = (char *)(*(word_t (**)(void *))(*(word_t *)locks + LOCKS_DATA))(locks);
    steps = perf_rec_steps(steps_pattern);
    // Which tracks the moves reach, and how many steps each takes them on. A track shorter
    // than the quick perf rec takes its length first where the master length restarts it
    // with the take; under an INF or longer master it takes whole loops of its own, as
    // many as 64 steps hold (12 becomes 60), and the moves as far as that goes. One in
    // Euclidean mode, or at another speed than the pattern, is left out.
    apply_perfs = hot.perf_rec_used;
    apply_scenes = scenes;
    for (i = 0; i < SLOTS; i++)
        if (perf_rec_target(table, i))
            tracks |= 1u << table[SLOT_BYTES * i + 2];
    for (i = 0; i < SCENE_SLOTS; i++)
        if (scene_rec_target(table, st, scenes, i))
            tracks |= 1u << st[SLOT_BYTES * i + 2];
    for (track = 0; track <= FX_TRACK; track++) {
        length[track] = to[track] = track_steps(steps_pattern, track, steps);
        if (!(tracks >> track & 1))
            continue;
        if (!length[track])
            skipped |= 1u << track;
        else if (length[track] < steps) {
            to[track] = lengthen_to(steps_pattern, length[track], steps);
            if (EUCLID_MODE((void *)PATTERN_TRACK(pattern, track)) == 1)
                skipped |= 1u << track; // its trigs come from its length
            else if (to[track] > length[track])
                longer |= 1u << track;  // (at the same length it is written as far as it goes)
        }
    }
    tracks &= ~skipped;
    apply_scenes = scenes;
    // A dry run at the length each track will have: only tracks a move
    // reaches are lengthened, and like stock's own lock writes, a new row
    // needs room in the 71 stock keeps, all of them or none.
    {
        unsigned writes = 0;
        for (i = 0; i < SLOTS; i++) {
            const unsigned char *t = table + SLOT_BYTES * i;
            int at = to[t[2]], id;
            if (!perf_rec_target(table, i) || !(tracks >> t[2] & 1)
                || !apply_target(kit, table, pattern, t[2], t[3], at, steps, 0))
                continue;
            writes |= 1u << t[2];
            if (row_used(data, t[2], t[3]))
                continue;
            id = param_id((void *)KIT_PARAM_SET(kit, t[2]), t[2], t[3]);
            need += 1 + (ID_FINE(id) != 0);
        }
        for (i = 0; i < SCENE_SLOTS; i++) {
            const unsigned char *t = st + SLOT_BYTES * i;
            int at = to[t[2]], id;
            if (!scene_rec_target(table, st, scenes, i) || !(tracks >> t[2] & 1)
                || !apply_target(kit, table, pattern, t[2], t[3], at, steps, 0))
                continue;
            writes |= 1u << t[2];
            if (row_used(data, t[2], t[3]))
                continue;
            id = param_id((void *)KIT_PARAM_SET(kit, t[2]), t[2], t[3]);
            need += 1 + (ID_FINE(id) != 0);
        }
        longer &= writes;
    }
    if (matrix_rows(data) + need > ROWS) {
        show("LOCK MEM FULL!");
        return;
    }
    for (track = 0; track <= FX_TRACK; track++) {
        apply_job.from[track] = length[track];
        length[track] = to[track];      // the job lengthens it before its rows
    }
    apply_job.longer = longer;
    apply_job.data = data;
    apply_job.i = 0;
    apply_job.wrote = 0;
    apply_job.steps = steps;
    apply_job.tracks = tracks;
    apply_job.scenes = scenes;
    apply_job.pattern = pattern;
    apply_job.steps_pattern = steps_pattern;
    for (track = 0; track <= FX_TRACK; track++)
        apply_job.length[track] = length[track];
    take_undo.used = take_undo.overflow = 0;
    take_undo.tracks = 0;
    take_undo.valid = 0;
    take_undo.scene = -1;
    apply_job.sum = tables_sum(table, st);
    apply_job.kit_was = kit_changed;
    apply_job.aborted = apply_job.kit_abort = 0;
    apply_job.active = 1;
    apply_job.values = apply_job.handing = apply_job.said = 0;
    apply_job.heavy = apply_job.settle = 0;
    hot.hand = 1;                       // the take plays on until the written steps sound
    scene_armed = 0;                    // (and a scene change still being recorded ends here)
    apply_job_step();                   // all of it now, unless the budget stops it for the tick
}

// RECORD + NO: empty the quick perf rec, and bring it back on the next press.
QPERF_UI static void clear_perf_rec(void)
{
    if (hot.perf_rec_hidden && take_undo.valid) {
        show("NOTHING TO CLEAR");       // the take is in the pattern: RECORD + YES again undoes that
        return;
    }
    passes = 0;                         // hidden or back: its passes count from here
    if (hot.perf_rec_hidden) {
        hot.perf_rec_hidden = 0;
        show("UNDO CLEAR");
    } else if (hot.perf_rec_used || scene_used) {
        release_driven();
        hot.perf_rec_hidden = 1;
        show("CLEAR PERF/SCENE REC");
    } else {
        show("NOTHING TO CLEAR");
    }
}

static void perf_rec_action(int key)
{
    if (apply_job.active || hot.hand)
        return;                         // a RECORD + YES or its undo is still writing, or handing over
    scene_lane_sync();                  // a wipe the tick has not seen yet
    hot.perf_rec_busy = 1;
    if (key == KEY_YES)
        apply_perf_rec();
    else
        clear_perf_rec();
    hot.perf_rec_busy = 0;              // (a write that goes on takes it for each of its goes)
}

void qperf_pad(void *event, int perf)
{
    if (PRESSED_ONCE(event)) {
        void *kit = active_kit();
        unsigned mask = linked(kit) ^ 1u << perf;
        KIT_SET_MASK(kit, (int)mask);
        forget_undos();
        link_moved(mask);
    }
}

// RECORD + YES and RECORD + NO. With no recording mode on, stock toggles grid
// recording at RECORD's press, before a second key; as stock's RECORD + PLAY
// does, the chord puts the record state back as it was at the press. With
// LIVE or STEP RECORDING on stock acts at RECORD's release only if no other
// key came between, so nothing changes there.
typedef void (*rec_set_t)(word_t rec, int on);
#define GRID_REC_SET ((rec_set_t)GRID_REC_SET_AT)
#define LIVE_REC_SET ((rec_set_t)LIVE_REC_SET_AT)
static unsigned char grid_at_press, live_at_press;
static int record_held;                 // RECORD down, from its own events: stock's key table can stick

QPERF_UI static void record_press(void)
{
    word_t rec = U32(REC_UI_AT);
    if (rec) {
        grid_at_press = *(volatile unsigned char *)(rec + GRID_REC);
        live_at_press = *(volatile unsigned char *)(rec + LIVE_REC);
    }
}

QPERF_UI static void record_restore(void)
{
    word_t rec = U32(REC_UI_AT);
    if (!rec)
        return;
    if (*(volatile unsigned char *)(rec + GRID_REC) != grid_at_press)
        GRID_REC_SET(rec, grid_at_press);
    if (*(volatile unsigned char *)(rec + LIVE_REC) != live_at_press)
        LIVE_REC_SET(rec, live_at_press);
}

QPERF_UI int qperf_key(void *brain, void *event)
{
    int key = *(int *)((char *)event + EV_KEY);
    unsigned flags = *(unsigned *)((char *)event + EV_FLAGS), bit;
    views = *(void **)((char *)brain + BRAIN_VIEWS);
    if (key == KEY_QPER) {
        if (!(flags & PRESSED)) {
            held = 0;
            close_qper_view();
        } else if (!(flags & REPEAT) && !IS_KEY_HELD(KEY_FUNC) && on_pages()) {
            held = 1;                   // QPER keeps only its link (QPER + pad or trig)
            swallowed = 0;
        }
        return 0;
    }
    if (key == KEY_YES)
        bit = 1;
    else if (key == KEY_PLAY)
        bit = 2;
    else if (key == KEY_REC)
        bit = 4;
    else if (key == KEY_STOP)
        bit = 8;
    else if (key == KEY_NO)
        bit = 16;
    else
        return 0;
    if (!(flags & PRESSED)) {
        if (key == KEY_REC)
            record_held = 0;
        if (swallowed & bit) {
            swallowed &= ~bit;
            return 1;
        }
        return 0;
    }
    if (swallowed & bit)
        return 1;                       // its repeats
    if (key == KEY_REC && !(flags & REPEAT)) {
        record_held = 1;
        record_press();
    }
    if ((key == KEY_YES || key == KEY_NO) && !held && !(flags & REPEAT)
        && record_held && !IS_KEY_HELD(KEY_FUNC) && on_pages()) {
        swallowed |= bit;
        record_restore();
        perf_rec_action(key);
        return 1;
    }
    return 0;                           // QPER + YES, PLAY, RECORD, STOP: stock's (PERF has them)
}

// For the PERF hold (main.c): the locker on the performance it edits (index, or -1 for
// QPER's link), whether a locker is that one, and YES, PLAY, RECORD or STOP on it.
void *qperf_locker(int index)
{
    forced = index;
    return &locker;
}

// RECORD is down (from its own events): RECORD + YES and NO are the quick perf rec's.
int qperf_record_held(void)
{
    return record_held;
}

int qperf_is_locker(unsigned long object)
{
    return object == (word_t)&locker;
}

void qperf_action(int key, int index)
{
    forced = index;
    perf_action(key);
}


// For SCENE + YES (main.c): a kit parameter by a lock's track and parameter index, read
// and written as QPER + YES does. Returns -1 when the index has no parameter here.
int qperf_kit_clamp(int track, int param, int value)
{
    void *set = (void *)KIT_PARAM_SET(active_kit(), track);
    int id = param_id(set, track, param);
    return id ? clamp_id(id, value) : value;
}

int qperf_kit_read(int track, int param)
{
    void *set = (void *)KIT_PARAM_SET(active_kit(), track);
    int id = param_id(set, track, param);
    return id ? param_read(set, id) : -1;
}

void qperf_kit_write(int track, int param, int value)
{
    void *set = (void *)KIT_PARAM_SET(active_kit(), track);
    int id = param_id(set, track, param);
    if (id)
        SET_VALUE(set, id, value, track, 1, 1);
}

// A kit can bring other links: its own stay, and the amounts follow them. Acting
// directly in stock's kit routine and the project event left the kit blank at
// boot, so they only ask and the tick acts.
extern void improved_modulation_kit_changed(void);
void qperf_kit_changed(void)
{
    kit_changed = 1;
    forget_undos();
    if (take_undo.valid)
        wipe();                         // an applied take's undo belongs to the kit it was played on
    improved_modulation_kit_changed();
    scene_last_seen = -2;               // another kit's scene is no take
}

QPERF_UI void qperf_project(int how, unsigned dropped)
{
    (void)how;
    (void)dropped;
    hot.ready = 1;
    kit_changed = 1;
    forget_undos();                     // an undo is the old project's: flags only here,
    improved_modulation_kit_changed();  // as for kit_changed
    hot.perf_rec_pattern = -2;          // a new project: the next block empties it
}

// The scene lane, once a UI tick (50 ms); only the UI touches it. While the pattern plays:
// in LIVE RECORDING a scene change that was not the lane's own records the engaged scene
// from there to the loop's end; otherwise, where the lane's value changes (or starts after
// a stretch with none), the lane engages its scene, so a scene picked by hand stays until
// the next recorded change. A SCENE hold keeps the scene still. A longer loop repeats the
// lane at its period, as the performance lanes do.
QPERF_UI static void scene_lane_clear(int steps)
{
    int i;
    for (i = 0; i < STEPS; i++)
        scene_rec_has[i] = 0;
    scene_used = scene_armed = 0;
    scene_loop = scene_period = steps;
}

// Empties the lane when a wipe asked for it (the audio block's on a new pattern or a
// replaced take, RECORD + YES's own).
QPERF_UI static void scene_lane_sync(void)
{
    int asked, busy = hot.perf_rec_busy;
    hot.perf_rec_busy = 1;              // the block sets the flag too: not between the read and the clear
    asked = scene_wipe;
    scene_wipe = 0;
    hot.perf_rec_busy = busy;
    if (!asked)
        return;
    scene_lane_clear(perf_rec_steps(live_pattern_data()));
    if (asked == 2)
        scene_last_seen = -2;           // a new pattern or project: no change to record yet
}

QPERF_UI static int live_quantized(void)
{
    word_t globals = ((word_t (*)(word_t))QPERF_GLOBALS_AT)(PROJECT_SINGLETON());
    return globals && ((unsigned char (*)(word_t))LIVE_QUANTIZE_AT)(globals);
}

QPERF_UI static void scene_lane_record(int from, int to, int scene)
{
    int i;
    for (i = from; i <= to; i++) {
        scene_rec[i] = (unsigned char)(scene + 1);
        scene_rec_has[i / POINTS] |= (unsigned char)(1 << (i % POINTS));
    }
    scene_used = 1;
}

QPERF_UI static void scene_lane_tick(void)
{
    void *kit = active_kit();
    int active, pos, from, i, steps, wrapped;
    if (!hot.ready)
        return;
    scene_lane_sync();
    if (scene_engaged_ticks && !--scene_engaged_ticks)
        scene_engaged_by_us = -2;       // the guard covers the lane's own change landing, then a hand may pick it
    if (scene_last_seen == -2)
        scene_armed = 0;                // another kit or pattern: its scene is no take
    steps = perf_rec_steps(live_pattern_data());
    active = ((int (*)(void *))ACTIVE_SCENE_AT)(kit);
    if (steps != scene_loop && !hot.perf_rec_hidden) {
        if (steps > scene_loop && scene_used && scene_period)
            for (i = scene_loop > scene_period ? scene_loop : scene_period; i < steps; i++) {
                int t = i - scene_period, q;
                for (q = 0; q < POINTS; q++)
                    scene_rec[i * POINTS + q] = scene_rec[t * POINTS + q];
                scene_rec_has[i] = scene_rec_has[t];
            }
        scene_loop = steps;
    }
    if (!playing()) {
        scene_last_pos = -1;
        scene_armed = 0;
        scene_last_seen = active;       // a change while stopped is not a take
        return;
    }
    pos = position();
    from = scene_last_pos;
    // The pulse handler can cut the tick's read of the position, which then reads up to a
    // step ahead: a step back from that is standing still, not the loop coming round.
    if (from >= 0 && pos < from && from - pos < POINTS)
        pos = from;
    wrapped = from < 0 ? pos < POINTS : pos < from && from < steps * POINTS;
    // The lane's period follows a shorter loop once a whole pass has played at it, as the
    // performance lanes' does.
    if (steps != scene_pass_steps || hot.perf_rec_hidden) {
        scene_pass_steps = steps;
        scene_passes = 0;
    }
    if (wrapped) {
        if (scene_passes < 2)
            scene_passes++;
        if (scene_passes == 2 && steps < scene_period)
            scene_period = steps;
    }
    if (!live_rec())
        scene_armed = 0;
    else if (!hot.hand && scene_last_seen != -2 && active != scene_last_seen && active != scene_engaged_by_us) {
        if (hot.perf_rec_hidden) {      // a new take replaces the cleared one
            hot.perf_rec_busy = 1;
            release_driven();
            wipe();
            hot.perf_rec_busy = 0;
            scene_wipe = 0;
            scene_lane_clear(steps);
        }
        if (!scene_used || scene_period < scene_loop)
            scene_period = scene_loop = steps;
        if (scene_armed && from >= 0) { // a second change in one take: the stretch since the last
            int lo = from + 1;          // tick played the old scene, from its quantized start
            if (scene_q_until > lo)
                lo = scene_q_until;
            scene_lane_record(lo, (pos >= from ? pos : steps * POINTS) - 1, scene_last_seen);
        }
        scene_armed = 1;                // the musician changed the scene: record from here
        // With LIVE RECORDING quantized the change goes to the nearest step, as stock's
        // notes do: back to the start of the step it fell in, or on to the next one's
        // (the loop's last step only goes back, so the take never starts at the wrap).
        // The tick sees a change up to 50 ms late, so it counts as made half-way since
        // the last tick. Performance moves stay where they were played.
        scene_q_until = -1;
        if (live_quantized()) {
            int at = from >= 0 && pos >= from && pos - from <= POINTS ? (from + pos + 1) / 2 : pos;
            int start = at - at % POINTS;
            if (at % POINTS >= POINTS / 2 && start + POINTS < steps * POINTS)
                start += POINTS;
            if (start > pos)
                scene_q_until = start;
            else if (start < pos)
                scene_lane_record(start, pos - 1, active);
        }
        from = -1;                      // from this tick's place, not the last one's
    }
    if (scene_armed && !hot.hand) {
        if (from >= 0 && pos < from) {  // the loop came round: fill to its end, then the take plays
            int lo = from + 1;
            if (scene_q_until > lo)
                lo = scene_q_until;     // not before the quantized start
            scene_lane_record(lo, steps * POINTS - 1, scene_last_seen);
            scene_armed = 0;
        } else {
            // A tick is 50 ms, several points at a fast tempo: fill what it passed. A jump
            // of more than four steps is a new place, not a stretch played.
            int lo;
            if (from < 0 || pos - from > 4 * POINTS)
                from = pos - 1;
            lo = from + 1;
            if (scene_q_until >= 0) {
                if (pos < scene_q_until)
                    lo = pos + 1;       // not there yet: what the lane held stays
                else {
                    if (lo < scene_q_until)
                        lo = scene_q_until;
                    scene_q_until = -1;
                }
            }
            if (lo <= pos)
                scene_lane_record(lo, pos, active);
        }
    } else if (scene_used && !hot.perf_rec_hidden && from != pos && !IS_KEY_HELD(KEY_SCENE)
               && (scene_rec_has[pos / POINTS] >> (pos % POINTS) & 1)) {
        int was = from >= 0 && !wrapped && (scene_rec_has[from / POINTS] >> (from % POINTS) & 1)
            ? scene_rec[from] : -1;
        if (scene_rec[pos] != was && scene_rec[pos] != active + 1) {
            ((void (*)(void *, int, int))SCENE_ENGAGE_AT)(kit, scene_rec[pos] - 1, 1);
            scene_engaged_by_us = active = scene_rec[pos] - 1;
            scene_engaged_ticks = 3;    // counted down from the next tick's top
        }
    }
    scene_last_pos = pos;
    scene_last_seen = active;
}

QPERF_UI void qperf_tick(void *ctrl)
{
    word_t string;
    char allocator;
    struct { void *object; void *counts; } shared;
    void *popup;
    (void)ctrl;
    if (apply_job.active)
        apply_job_step();
    scene_lane_tick();                  // (during a write it plays the lane and records nothing)
    if (hot.hand == 4 && hand_due())
        hot.hand = 0;                   // stopped: no step is left to wait for
    if (hot.ready && kit_changed) {
        unsigned mask;
        kit_changed = 0;                // first, so a change after this asks again
        apply_job.kit_was = 0;          // a later change is a job's to see
        mask = linked(active_kit());
        if (mask != known)
            link_moved(mask);
    }
    if (!show_text || !views)
        return;
    STRING_FROM_CSTR(&string, show_text, &allocator);
    show_text = 0;
    popup = (void *)MEM_NEW(POPUP_BYTES);
    POPUP_CTOR(popup, &string);
    SHARED_PTR_CTOR(&shared, popup);
    SHOW_POPUP(views, &shared, 0);
    SHARED_PTR_RELEASE(&shared.counts);
    STRING_DTOR(&string);
}
