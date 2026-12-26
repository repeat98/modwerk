// SPDX-License-Identifier: GPL-3.0-or-later
// Rec Trigs for the Analog Rytm MKII: a machine whose trigs start the sampler.
//
// A track on the REC machine (slot 48) records. Each trig that would have played starts a
// new recording in stock's own recorder, from the source SRC, LEN sixteenth notes long. An empty project sample
// slot, SLOT, points at the recorder's memory, so any other track plays the recording as it plays a sample, also
// while it is still being made. Each slot recorded to keeps its own take. Nothing is normalized or saved.
//
// Two places run in the audio interrupt: rec_trigs_gate (hooks.s) at the end of each track's part of the block,
// and rec_trigs_block in front of stock's recorder, later in the same block. The slots, and the silence the
// memory starts with, are looked after in the UI's tick.

#include <stdint.h>

#include "analog-rytm-mk2/pages.h"
#include "ar2-1.74.h"

#define MACHINE 48
enum { SRC = 9, LEN = 10, SLOT = 11 };       // sound indices
#define ID_SRC 435
#define ID_LEN 436
#define ID_SLOT 437
#define ID_ARM 438
#define SRC_MAIN 11
#define LIGHT 0x10000000

// REC's picture in the machine list: the five bars on the SAMPLING key. Stock's bitmap format, a word per column,
// the top row in the highest bit.
#define ICON_COLUMNS 9
static const uint32_t icon_bits[ICON_COLUMNS] = {
    0x3e000000, 0, 0xff800000, 0, 0x1c000000, 0, 0xff800000, 0, 0x3e000000,
};
static const uint32_t icon_mask[ICON_COLUMNS] = {
    0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000, 0xff800000,
};
const struct {
    uint32_t vtable;
    int32_t width, height, words;
    const uint32_t *bits, *mask;
    uint32_t owned;
} rec_trigs_picture = { 0x401d6794, ICON_COLUMNS, 9, 1, icon_bits, icon_mask, 0 };

// The machine. The core offers slots 34 to 43, all taken or claimed when this was written, so REC stands in 48, one
// of the test machines (44 to 52) that stock has in every table and offers on no track. build.json writes its
// entries: the names, the voices that may run it (all), stock's DISABLE engine, and the four parameters' ranges,
// start values and names.
const char rec_trigs_name[] = "REC";
const char rec_trigs_long_src[] = "Record Source", rec_trigs_short_src[] = "SRC";
const char rec_trigs_long_len[] = "Record Length", rec_trigs_short_len[] = "LEN";
const char rec_trigs_long_slot[] = "Sample Slot", rec_trigs_short_slot[] = "SLOT";
const char rec_trigs_long_arm[] = "Record Arm", rec_trigs_short_arm[] = "ARM"; // its own value is not used: see ARM below

void rec_trigs_stock(const int32_t *in, const int32_t *usb);

volatile int32_t rec_trigs_pending;           // the track that fired in this block, plus 1
static volatile int32_t ours;                 // a rec trig's take is running
volatile int32_t rec_trigs_made;              // the takes in memory are rec trigs'
static volatile int32_t hold;                 // the SAMPLING page is up: no new take
static volatile int32_t cleared;              // frames of the memory silenced since power-on
static int32_t source, track;
static volatile int32_t hand_saved;           // the take made by hand that waits there is in a file: rec trigs may go on
static volatile int32_t held_back;            // a rec trig found a take made by hand in its way

// The recorder's memory holds a take for each slot, side by side. A slot keeps its place while its takes fit
// there, so a loop that is not recorded again stays as it is. A slot that needs a new place gets the memory
// after the last one given out, round and round: the takes that lie there make room. Written in the audio
// interrupt: a slot that keeps its place costs nothing to look up, and only a new place looks at its neighbours.
#define SLOTS 128
#define BLOCK 32
struct take {
    int32_t start, size;                      // its place, whole blocks; size 0: none
    int32_t length;                           // the frames that play
    uint8_t before, after;                    // the takes next to it in memory, by slot; 0 ends the chain
};
static struct take takes[SLOTS];              // [slot]; [0] is the chain's ends
static int32_t now;                           // the running take's slot
static int32_t next;                          // where the next new place begins

// LEN sixteenths at the tempo, never past the memory. TEMPO is BPM x 120: a sixteenth is 86,400,000 / TEMPO.
static int32_t frames_of(int32_t steps)
{
    int32_t t = TEMPO, whole, n;
    if (t < 1200)
        t = 1200;
    whole = 86400000 / t;
    n = steps * whole + steps * (86400000 - whole * t) / t;
    return n < REC_MAX ? n : REC_MAX;
}

static int32_t held(int32_t v, int32_t low, int32_t high)
{
    return v < low ? low : v > high ? high : v;
}

// A knob's value as played: its lock, or the kit's value, and the LFO.
static int32_t played(int32_t t, int32_t index)
{
    return ((SMOOTHED(t, index) + 0x8000) >> 16) + MODULATION(t, index);
}

static int in_memory(uint32_t data)
{
    return data - REC_HIGH < 2 * REC_MAX;
}

static int taken(int32_t slot)                // the slot holds a sample of the project's: that is never hidden
{
    uint32_t data = SAMPLES[slot].data;
    return data != EMPTY_DATA && !in_memory(data);
}

static void point(int32_t slot)
{
    volatile struct sample *e = &SAMPLES[slot];
    if (taken(slot))
        return;
    e->rate = RATE;
    e->ratio = RATIO_ONE;
    e->data = REC_HIGH + 2 * takes[slot].start;
    e->frames = takes[slot].length;
}

static void drop(int32_t slot)
{
    volatile struct sample *e = &SAMPLES[slot];
    struct take *k = &takes[slot];
    if (in_memory(e->data)) {
        e->frames = EMPTY_FRAMES;
        e->data = EMPTY_DATA;
        e->rate = 0;
        e->ratio = RATIO_ONE;
    }
    takes[k->before].after = k->after;
    takes[k->after].before = k->before;
    k->size = 0;
}

static void place(int32_t slot, int32_t length)
{
    int32_t size = (length + BLOCK - 1) & ~(BLOCK - 1), at, i, last;
    struct take *k = &takes[slot];
    if (k->size >= size)
        return;
    if (k->size) {                            // it moves: the entry follows in point()
        takes[k->before].after = k->after;
        takes[k->after].before = k->before;
        k->size = 0;
    }
    if (size > REC_MAX)
        size = REC_MAX;
    if (next + size > REC_MAX)
        next = 0;
    at = next;
    last = 0;                                 // the last take that ends at or before `at`
    for (i = takes[0].after; i && takes[i].start + takes[i].size <= at; i = takes[i].after)
        last = i;
    while (i && takes[i].start < at + size) {
        int32_t after = takes[i].after;
        drop(i);
        i = after;
    }
    k->start = at;
    k->size = size;
    k->before = (uint8_t)last;
    k->after = (uint8_t)i;
    takes[last].after = (uint8_t)slot;
    takes[i].before = (uint8_t)slot;
    next = at + size;
}

// ---- a player on the rec trig's own step ----
// It plays the take before while the new one is written over it, at the same speed and a few samples off: written
// at once, each block it played would be mostly new with a few samples of the old, a splice 1,500 times a second.
// So a block is written LATE blocks after it was recorded, and such a player stays in front, in the old take.
// Stock mixes the block and leaves the writing here (it writes only while its state is RECORDING).
#define LATE 2
static int32_t late[LATE][BLOCK], late_at[LATE] = { -1, -1 }, turn;

static void write_late(void)                  // the oldest block kept goes to its place; its room is free then
{
    int32_t at = late_at[turn], n, v;
    const int32_t *from = late[turn];
    volatile int16_t *high = (volatile int16_t *)REC_HIGH + at;
    volatile int8_t *low = (volatile int8_t *)REC_LOW + at;
    if (at < 0)
        return;
    late_at[turn] = -1;
    for (n = BLOCK; n; n--) {
        v = *from++ >> 8;
        *low++ = (int8_t)v;
        *high++ = (int16_t)(v >> 8);
    }
}

static void next_late(void)
{
    turn = turn + 1 < LATE ? turn + 1 : 0;
}

static void record(int32_t at, const int32_t *in, const int32_t *usb)
{
    int32_t setting = REC_SOURCE, n, *to = late[turn];   // the SAMPLING page's SRC is the player's: lent for this call
    const volatile int32_t *from = REC_MIX;
    REC_SOURCE = source;
    REC_STATE = IDLE;
    rec_trigs_stock(in, usb);
    REC_STATE = RECORDING;
    REC_SOURCE = setting;
    for (n = BLOCK; n; n--)
        *to++ = *from++;
    late_at[turn] = at;
    REC_FRAMES = at + BLOCK;
}

// ---- no click where a take is cut ----
// A take starts and ends in the middle of the sound. What it starts or ends on is taken off, fading out over
// FADE frames, so it meets silence without a step and a drum on the first step keeps its attack. The sixteen
// high bits do; near silence it is left out. In the audio interrupt, so the fade's square is summed up, not
// worked out: with f = value * k * k, the next one down is f - value * (2k - 1).
// Neither fade may pass under a player that reads the same frames. One whose trig sits a little after the rec trig
// (nudged by micro timing) follows the recording closely, and with LEN as long as the loop it gives the source
// through: it meets the raw start and the raw end, which join. So the start's fade follows HEAD_WAIT frames
// (43 ms) behind the recording, the end's begins TAIL_WAIT blocks after the take ended, before a player a
// sixteenth later comes. Both are out of the block in which a step fires, too, the dearest there is.
#define FADE 256
#define HEAD_WAIT (64 * BLOCK)
#define TAIL_WAIT 74
#define QUIET 12                              // of 32768
static int32_t head_value, tail_value, tail_at, tail_end, tail_slot, tail_wait;

// A block's frames from `at`, where the fade's k is `k` and goes down (way -1) or up (way 1).
static void take_off(int32_t at, int32_t value, int32_t k, int32_t way)
{
    volatile int16_t *p = (volatile int16_t *)REC_HIGH + at;
    int32_t f = value * k * k, d = value * (2 * k * way + 1), dd = 2 * value, n, v;
    for (n = BLOCK; n; n--) {
        v = *p - (f >> 16);
        f = (int32_t)((uint32_t)f + (uint32_t)d);  // may wrap past the last frame, where it is not read
        d += dd;
        if (v != (int16_t)v)
            v = v < 0 ? -32768 : 32767;
        *p++ = (int16_t)v;
    }
}

static int loud(int32_t v)
{
    return v > QUIET || v < -QUIET;
}

static void head(int32_t at)                  // the block just written, from its place in the take
{
    int32_t start = takes[now].start;
    at -= HEAD_WAIT;
    if (at < 0 || at >= FADE)
        return;
    if (at == 0)
        head_value = ((volatile int16_t *)REC_HIGH)[start];
    if (loud(head_value))
        take_off(start + at, head_value, FADE - at, -1);
}

static void ended(int32_t slot)
{
    const struct take *k = &takes[slot];
    if (k->length < 2 * FADE)
        return;
    tail_end = k->start + k->length;
    tail_at = tail_end - FADE;
    tail_slot = slot;
    tail_wait = TAIL_WAIT;
}

// A block of the end's fade. Given up when the take's end has moved meanwhile: recorded again, or its place
// given to another, or the new take over it is nearly there.
static void tail(void)
{
    const struct take *k = &takes[tail_slot];
    if (!rec_trigs_made || REC_STATE == NORMALIZING || !k->size || k->start + k->length != tail_end
        || (ours && now == tail_slot && REC_FRAMES + 2 * BLOCK > tail_at)) {
        tail_at = tail_end;
    } else if (tail_wait) {
        if (!--tail_wait) {                   // the last block is in its place by now
            tail_value = ((volatile int16_t *)REC_HIGH)[tail_end - 1];
            if (!loud(tail_value))
                tail_at = tail_end;
        }
    } else {
        take_off(tail_at, tail_value, FADE - (tail_end - tail_at) + 1, 1);
        tail_at += BLOCK;
    }
}

static void begin(int32_t t)
{
    int32_t state = REC_STATE, slot, length, done, last = ours ? now : 0;
    // A take made by hand, running, being normalized or not saved yet, is the player's: stock's key leaves
    // it alone too.
    if (hold || cleared < REC_MAX || state == ARMED || state == NORMALIZING || (state == RECORDING && !ours)
        || (state == DONE && !rec_trigs_made && !hand_saved)) {
        if (state >= RECORDING && !rec_trigs_made && !hold)
            held_back = 1;
        return;
    }
    slot = held(played(t, SLOT) >> 8, 1, SLOTS - 1);
    if (taken(slot))                          // nothing could play it, so whatever is running goes on
        return;
    source = held(played(t, SRC) >> 8, 0, SOURCES - 1);
    length = frames_of(held(played(t, LEN) >> 8, 0, 127) + 1);
    if (last && last != slot) {               // another slot's take was running: it ends here
        done = REC_FRAMES - takes[last].start;
        if (done > 0 && done < takes[last].length) {
            takes[last].length = done;
            point(last);
            ended(last);
        }
    }
    place(slot, length);
    takes[slot].length = length;
    now = slot;
    point(slot);
    track = t;
    REC_FRAMES = takes[slot].start;
    REC_LIMIT = 0;
    REC_STATE = RECORDING;
    ours = rec_trigs_made = 1;
    hand_saved = 0;
}

// In front of stock's recorder block (0x4013f738), with its arguments.
void rec_trigs_block(const int32_t *in, const int32_t *usb)
{
    int32_t t = rec_trigs_pending, start, end, at;
    if (t) {
        rec_trigs_pending = 0;
        begin(t - 1);
    }
    if (rec_trigs_made)
        write_late();
    else
        late_at[turn] = -1;
    if (ours && REC_STATE != RECORDING)       // stopped or cancelled by hand
        ours = 0;
    if (tail_at < tail_end)
        tail();
    if (!ours) {
        if (REC_STATE != DONE)                // discarded, or a new one begins
            hand_saved = 0;
        if (rec_trigs_made && REC_STATE == RECORDING)   // a take by hand has the memory now
            rec_trigs_made = 0;
        rec_trigs_stock(in, usb);
        next_late();
        return;
    }
    start = takes[now].start;
    end = start + takes[now].length;
    at = REC_FRAMES;
    // Stock would normalize a take that fills the memory, so its last block is left out.
    if (at + BLOCK >= REC_MAX) {
        end = at;
        takes[now].length = at - start;
        point(now);
    } else {
        record(at, in, usb);
        head(at - start);
    }
    next_late();
    PAD_LIGHT[track] = LIGHT;
    if (REC_FRAMES >= end) {
        ours = 0;
        at = takes[0].before;                 // the SAMPLING page shows every take, one after the other
        if (at && takes[at].start + takes[at].length > end)
            end = takes[at].start + takes[at].length;
        REC_FRAMES = end;
        if (hold) {
            for (t = 0; t < LATE; t++) {      // stock reads the whole take now
                write_late();
                next_late();
            }
            REC_FINISH();                     // the SAMPLING page is up: as a take by hand, or the page never sees it end
        } else {
            REC_STATE = DONE;
            ended(now);
        }
    }
}

// ---- the UI's tick, about 20 times a second ----

static volatile uint8_t *sound_of(int t)
{
    const volatile uint8_t *b = KIT_INDEX_BYTES;
    uint32_t k = (uint32_t)b[0] << 24 | (uint32_t)b[1] << 16 | (uint32_t)b[2] << 8 | b[3];
    return k < 128 ? (volatile uint8_t *)(LIVE_KITS + LIVE_KIT_SIZE * k + KIT_TEMPO_FIRST + SOUND_SIZE * t) : 0;
}

// ---- why nothing is recorded ----
// A take made by hand keeps the rec trigs waiting until it is saved or discarded; FUNC + SAMPLING starts one from
// any page. The first rec trig that finds one says so, and which keys end it: once while it runs, once when it waits.
static int32_t told;

// The box takes NO to close itself. With SAMPLING held it goes on to stock, which discards the take. The question
// takes YES and NO as its answer.
static uint32_t box_table[POPUP_VTABLE_WORDS];
static uint32_t *question, *progress;         // their boxes while they are up
static int32_t answer;                        // 1 YES, 2 NO, until the tick has acted on it

static void close_box(uint32_t *box)
{
    if ((int32_t)box[POPUP_TICKS] != 1)
        box[POPUP_TICKS] = 1;
}

static int box_key(uint32_t *box, void *event)
{
    int32_t key = EVENT_KEY(event);
    if (key == KEY_NO && KEY_HELD(KEY_SAMPLING)) {
        close_box(box);
        return 0;
    }
    if (box == question && (key == KEY_YES || key == KEY_NO)) {
        if (EVENT_PRESSED(event) && !EVENT_FUNC(event) && !answer) {
            answer = key == KEY_YES ? 1 : 2;
            close_box(box);
        }
        return 1;
    }
    return POPUP_KEY(box, event);
}

static void box_gone(uint32_t *box)
{
    if (box == question)
        question = 0;
    if (box == progress)
        progress = 0;
    ((void (*)(uint32_t *))POPUP_VTABLE[3])(box);
}

static uint32_t *show(const char *text)
{
    uint32_t string, brain = BRAIN, views = brain ? *(volatile uint32_t *)(brain + 32) : 0;
    struct { void *object, *counts; } shared;
    char allocator;
    uint32_t *box;
    int32_t i;
    if (!views)
        return 0;
    STRING_FROM_CSTR(&string, text, &allocator);
    box = (uint32_t *)MEM_NEW(POPUP_BYTES);
    POPUP_CTOR(box, &string);
    for (i = 0; i < POPUP_VTABLE_WORDS; i++)
        box_table[i] = POPUP_VTABLE[i];
    box_table[3] = (uint32_t)box_gone;
    box_table[4] = (uint32_t)box_key;
    box[0] = (uint32_t)(box_table + 2);
    SHARED_PTR_CTOR(&shared, box);
    SHOW_POPUP(views, &shared, 0);
    SHARED_PTR_RELEASE(&shared.counts);
    STRING_DTOR(&string);
    return box;
}

static void tell(void)
{
    int32_t state = REC_STATE, now_told;
    if (rec_trigs_made || state == IDLE)
        told = held_back = 0;
    if (!held_back)
        return;
    held_back = 0;
    now_told = state == RECORDING ? 1 : state == DONE ? 2 : 0;
    if (!now_told || told == now_told)
        return;
    told = now_told;
    show(state == RECORDING ? "REC WAITS FOR SAMPLER\nFUNC+SAMPLING: STOP"
                            : "REC WAITS FOR SAMPLER\nSAMPLING+NO: DISCARD");
}

static uint32_t sampling_page(void)           // the page, 0: not up
{
    uint32_t brain = BRAIN, views = brain ? *(volatile uint32_t *)(brain + 32) : 0, node;
    int n;
    if (!views)
        return 0;
    node = *(volatile uint32_t *)(views + 24);
    for (n = 0; n < 16 && node && node != views + 20; n++) {
        uint32_t view = *(volatile uint32_t *)(node + 8);
        if (view && *(volatile uint32_t *)view == SAMPLER_VIEW)
            return view;
        node = *(volatile uint32_t *)(node + 4);
    }
    return 0;
}

// Memory after power-on holds anything: silence it before a rec trig may point a slot at it.
#define CHUNK 65536

static void clear(void)
{
    volatile uint32_t *p = (volatile uint32_t *)(REC_HIGH + 2 * cleared);
    int32_t n = REC_MAX - cleared;
    if (REC_STATE != IDLE)                    // a take by hand came first: it is recorded over what is there
        cleared = REC_MAX;
    if (cleared >= REC_MAX)
        return;
    n = n < CHUNK ? n : CHUNK;
    cleared += n;
    for (; n > 0; n -= 2)
        *p++ = 0;
}

// SRC is a list and SLOT a sample slot, so the page shows them as stock shows such values (DST, SMP): the value
// itself in large letters, not a dial. The knobs' records in RAM (84 bytes each) hold the encoder's profile and
// step at words 1, 2 and 4 and the picture's draw function at word 12. The OS builds them after boot.
static int slot_text(char *b, int v);

static void draw(void *bmp, int32_t x, int32_t y, const char *text)
{
    LARGE_TEXT(bmp, LARGE_FONT(0x417e389c), x, y - 2, 1, 0, "XXX", "%s", text);
}

static void draw_source(void *f, int32_t value, void *bmp, int32_t x, int32_t y)
{
    (void)f;
    draw(bmp, x, y, SOURCE_NAMES[held(value >> 8, 0, SOURCES - 1)]);
}

static void draw_slot(void *f, int32_t value, void *bmp, int32_t x, int32_t y)
{
    char b[8];
    (void)f;
    slot_text(b, held(value >> 8, 1, 127));
    draw(bmp, x, y, b);
}

static void value(int32_t id, int32_t like, void (*how)(void *, int32_t, void *, int32_t, int32_t))
{
    volatile uint32_t *to = KNOB(id), *from = KNOB(like);
    if (!from[12] || to[12] == (uint32_t)how)
        return;
    to[1] = from[1];
    to[2] = from[2];
    to[4] = from[4];
    to[12] = (uint32_t)how;
}

static void values(void)
{
    value(ID_SRC, LIKE_MODE, draw_source);
    value(ID_SLOT, LIKE_SMP, draw_slot);
    if (KNOB(ID_ARM)[12] != KNOB(LIKE_SYN)[12]) {
        KNOB(ID_ARM)[7] = KNOB(LIKE_SYN)[7];  // its text: ON, OFF
        KNOB(ID_ARM)[8] = KNOB(LIKE_SYN)[8];
        value(ID_ARM, LIKE_SYN, (void (*)(void *, int32_t, void *, int32_t, int32_t))KNOB(LIKE_SYN)[12]);
    }
}

// ---- ARM ----
// Knob D is the TRIG page's SYN, the track's and each trig's. A parameter page asks one object for all it shows,
// turns and locks: the track's sound on the SRC page, the track's trigs on the TRIG page, both with the same methods.
// For ARM the sound's methods (rec_trigs_arm_* in hooks.s) go on in the trigs' with SYN's id, so nothing is stored twice.
uint32_t rec_trigs_trig_set(void)          // a number, so that both m68k ABIs return it in d0
{
    uint32_t project = PROJECT();
    return PARAMETER_SET(project, TRACK_INDEX_OF(SAMPLE_POOL(project)), PAGE_TRIG);
}

// ---- every take into its slot ----
// YES on the SAMPLING page saves one file, the part of the memory that is on the page. With several takes there it
// asks first: YES saves each as a file of its own, NAME + its slot, and loads it into that slot, so what plays the
// slot plays on. The files are written in stock's background job, by stock's routine; the UI says how far it is.
#define PATH_MAX 200
static uint32_t asked;                        // the SAMPLING page that waits for the answer
static int32_t answered, all;                 // the name on its way is for every take
static volatile int32_t saving;               // takes to save, 0: none; the memory stays as it is meanwhile
static volatile int32_t save_at, save_slot;   // the one being saved, from 1, and its slot
static volatile int32_t save_end;             // 1 saved, 2 the name is in use, 3 stopped
static int32_t save_done, shown_at, save_base; // the name begins there in the path
static uint8_t save_slots[SLOTS];
static char save_path[PATH_MAX + 8], *save_number, save_text[80];

static char *put(char *b, const char *s)
{
    while ((*b = *s++) != 0)
        b++;
    return b;
}

static char *put_number(char *b, int32_t v)
{
    if (v >= 100)
        *b++ = '0' + v / 100;
    if (v >= 10)
        *b++ = '0' + v / 10 % 10;
    *b++ = '0' + v % 10;
    *b = 0;
    return b;
}

static int32_t list_takes(void)
{
    int32_t i, n = 0;
    if (!rec_trigs_made || REC_STATE != DONE)
        return 0;
    for (i = 1; i < SLOTS; i++)
        if (takes[i].size && takes[i].length > 0 && !taken(i))
            save_slots[n++] = i;
    return n;
}

int32_t rec_trigs_ask(uint32_t page)          // 1: stock waits
{
    int32_t n;
    char *b;
    if (saving)
        return 1;
    if (answered) {
        answered = 0;
        return 0;
    }
    all = 0;
    n = list_takes();
    if (n < 2)
        return 0;
    if (!question) {
        b = put(save_text, "SAVE ALL ");
        b = put_number(b, n);
        put(b, " TAKES?\nYES: EACH TO ITS SLOT\nNO: SELECTION ONLY");
        question = show(save_text);
        if (!question)
            return 0;
        question[POPUP_TICKS] = 0;            // stays until it is answered
        answer = 0;
        asked = page;
    }
    return 1;
}

int32_t rec_trigs_save(const char *path, uint32_t first, int32_t frames)
{
    uint32_t print[4], pool;
    int32_t i, n, length;
    char *end;
    if (!all) {
        SAVE_FILE(path, first, frames);
        if (!rec_trigs_made && FILE_PRINT(path, print) >= 0)
            hand_saved = 1;
        return 0;
    }
    all = 0;
    n = list_takes();
    if (!n)
        return 1;
    save_done = save_at = shown_at = 0;
    saving = n;
    for (length = 0; path[length] && length < PATH_MAX; length++)
        if ((save_path[length] = path[length]) == '/')
            save_base = length + 1;
    end = save_number = save_path + length;
    *end++ = ' ';
    for (i = 0; i < n; i++) {                 // a file that is there is never written over
        put_number(end, save_slots[i]);
        if (FILE_PRINT(save_path, print) >= 0) {
            save_end = 2;
            return 1;
        }
    }
    pool = SAMPLE_POOL(PROJECT());
    for (i = 0; i < n; i++) {
        int32_t slot = save_slots[i];
        const struct take *k = &takes[slot];
        put_number(end, slot);
        save_slot = slot;
        save_at = i + 1;
        if (!k->size || taken(slot))
            break;
        SAVE_FILE(save_path, REC_HIGH + 2 * k->start, k->length);
        if (FILE_PRINT(save_path, print) < 0 || LOAD_SAMPLE(pool, print, slot) != 1)
            break;
        save_done++;
    }
    save_end = save_done == n ? 1 : 3;
    return 1;
}

static void saves(uint32_t page)
{
    uint32_t event[EVENT_WORDS], *box;
    int32_t i;
    char *b;
    if (question && page != asked)
        close_box(question);
    if (answer) {
        all = answer == 1;
        answer = 0;
        if (page && page == asked) {          // the same YES again: stock asks for the name
            answered = 1;
            EVENT_CTOR(event, KEY_YES, PRESSED, 0, 127);
            ((int (*)(uint32_t, void *))(*(uint32_t **)page)[2])(page, event);
            EVENT_DTOR(event);
            answered = 0;
        }
    }
    if (!saving)
        return;
    if (save_end) {
        if (progress)
            close_box(progress);
        progress = 0;
        if (save_end == 2)
            put(save_text, "THAT NAME IS IN USE\nPICK ANOTHER ONE");
        else {
            b = put_number(save_text, save_done);
            if (save_end == 1) {
                b = put(b, " TAKES SAVED ");
                if (saving <= 4) {
                    b = put(b, "TO\nSLOTS");
                    for (i = 0; i < saving; i++) {
                        *b++ = ' ';
                        b = put_number(b, save_slots[i]);
                    }
                } else
                    b = put(b, "\nEACH TO ITS SLOT");
                put(b, "\nNOW SAVE THE PROJECT");
            } else {
                b = put(b, " OF ");
                b = put_number(b, saving);
                put(b, " TAKES SAVED\nNO ROOM FOR THE REST");
            }
        }
        save_end = saving = 0;                // before the box: stock can call the tick again while it opens one
        box = show(save_text);
        if (box)
            box[POPUP_TICKS] *= 3;
    } else if (save_at != shown_at) {
        shown_at = save_at;
        if (progress)
            close_box(progress);
        b = put(save_text, "SAVING TAKE ");
        b = put_number(b, shown_at);
        b = put(b, " OF ");
        b = put_number(b, saving);
        *b++ = '\n';
        for (i = save_base; save_path[i] && save_path + i < save_number && i < save_base + 18; i++)
            *b++ = save_path[i];
        *b++ = ' ';
        put_number(b, save_slot);
        progress = show(save_text);
        if (progress)
            progress[POPUP_TICKS] = 0;
    }
}

void rec_trigs_tick(void *ctrl)
{
    int i, sr;
    uint32_t page = sampling_page();
    (void)ctrl;
    clear();
    // With the SAMPLING page up no new take begins: the running one ends and waits there to be trimmed and saved.
    hold = page || saving;
    for (i = 1; i < SLOTS; i++) {
        if (!takes[i].size)
            continue;
        __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr));
        if (takes[i].size && !(ours && now == i)) {
            if (SAMPLES[i].data == EMPTY_DATA)
                point(i);                     // a project load emptied the table
            else if (taken(i))
                drop(i);                      // the slot got a sample
        }
        __asm__ volatile("move.w %0,%%sr" : : "d"(sr));
    }
    values();
    tell();
    saves(page);
}

// ---- the knobs' texts ----

static int is_rec(void)
{
    int t = TRACK_INDEX_OF(PROJECT_SINGLETON() + PROJECT_TRACKSEL);
    const volatile uint8_t *s = (unsigned)t < TRACKS ? sound_of(t) : 0;
    return s && s[SOUND_MACHINE] == MACHINE;
}

static char *number(char *b, int n)
{
    if (n >= 100)
        *b++ = (char)('0' + n / 100);
    if (n >= 10)
        *b++ = (char)('0' + n / 10 % 10);
    *b++ = (char)('0' + n % 10);
    *b = 0;
    return b;
}

// ---- the take on SMPL WAVEFORM ----
// Stock's drawing of a sample: two rows of 124 signed bytes, the lowest and the highest frame of each column. All
// of this runs in the UI, while that page shows a slot with a take: a few columns a time, all of them for a new
// take, and at most WAVE_LOOKS frames a column. A quiet take is drawn 2, 4, 8 or 16 times as tall, so that its shape
// shows.
#define WAVE_LOOKS 128
#define WAVE_STEP 12
struct wave {
    uint32_t id;
    uint8_t unused[12];
    int8_t low[WAVE_COLUMNS], high[WAVE_COLUMNS];
    int8_t right[2 * WAVE_COLUMNS];
    uint8_t stereo;
};
struct wave rec_trigs_wave;
int32_t rec_trigs_wave_slot;                  // the slot it shows, 0 none
static int32_t wave_start, wave_length, wave_column;
static int16_t lows[WAVE_COLUMNS], highs[WAVE_COLUMNS];

static int wave_columns(int32_t n)
{
    int32_t size = wave_length / WAVE_COLUMNS, step = size / WAVE_LOOKS + 1, changed = 0;
    while (n--) {
        const volatile int16_t *p = (const volatile int16_t *)REC_HIGH + wave_start + wave_column * size, *end = p + size;
        int32_t low = 0, high = 0;
        for (; p < end; p += step) {
            int32_t v = *p;
            if (v < low)
                low = v;
            if (v > high)
                high = v;
        }
        if (lows[wave_column] != low || highs[wave_column] != high) {
            lows[wave_column] = low;
            highs[wave_column] = high;
            changed = 1;
        }
        if (++wave_column == WAVE_COLUMNS)
            wave_column = 0;
    }
    if (changed) {
        int32_t top = 0, up = 0, i;
        for (i = 0; i < WAVE_COLUMNS; i++) {
            if (highs[i] > top)
                top = highs[i];
            if (-lows[i] > top)
                top = -lows[i];
        }
        while (up < 4 && top << (up + 1) < 32768)
            up++;
        for (i = 0; i < WAVE_COLUMNS; i++) {
            rec_trigs_wave.low[i] = (lows[i] * (1 << up)) >> 8;
            rec_trigs_wave.high[i] = (highs[i] * (1 << up)) >> 8;
        }
    }
    return changed;
}

int rec_trigs_slot_is_empty(void *names, int32_t slot)
{
    if (slot < 1 || slot >= SLOTS || !takes[slot].size || taken(slot)) {
        rec_trigs_wave_slot = 0;
        return SLOT_IS_EMPTY(names, slot);
    }
    if (rec_trigs_wave_slot != slot) {
        rec_trigs_wave_slot = slot;
        wave_length = 0;
    }
    return 0;
}

// Each time the page looks where the playhead is.
void rec_trigs_wave_look(uint8_t *widget)
{
    const struct take *k = &takes[rec_trigs_wave_slot];
    int32_t n = WAVE_STEP;
    if (!rec_trigs_wave_slot || !k->size)
        return;
    if (wave_start != k->start || wave_length != k->length) {
        rec_trigs_wave.id = ~WAVE_NONE;
        wave_start = k->start;
        wave_length = k->length;
        wave_column = 0;
        n = WAVE_COLUMNS;
    }
    if (wave_columns(n) || n == WAVE_COLUMNS) // a new take: also when it is silent
        widget[WAVE_DIRTY] = 1;
}

static int slot_text(char *b, int v)
{
    int n;
    if (!rec_trigs_made && REC_STATE != IDLE && !hand_saved) {
        for (n = 0; n < 5; n++)               // a take made by hand is not saved or discarded yet
            b[n] = "WAIT"[n];
        return CORE_TEXT_DONE;
    }
    b = number(b, v);
    if (taken(v)) {                           // nothing is recorded into it
        *b++ = '!';
        *b = 0;
    }
    return CORE_TEXT_DONE;
}

int rec_trigs_text(struct core_text *x)
{
    int v = x->value >> 8;
    const char *s;
    char *b = x->buf;
    if (!is_rec())
        return CORE_TEXT_PASS;
    if (x->id == ID_SLOT)
        return slot_text(b, held(v, 1, 127));
    if (x->id == ID_LEN) {
        number(b, held(v, 0, 127) + 1);
        return CORE_TEXT_DONE;
    }
    for (s = SOURCE_NAMES[held(v, 0, SOURCES - 1)]; (*b++ = *s++) != 0;)
        ;
    return CORE_TEXT_DONE;
}

const struct core_param rec_trigs_params = { ID_SRC, ID_SLOT, 0, 0, rec_trigs_text };
