// SPDX-License-Identifier: GPL-3.0-or-later
// Rotate All Tracks, Analog Rytm MKII OS 1.74.
//
// In GRID RECORDING, FUNC + UP moves every track's trigs one step later and FUNC + DOWN
// one step earlier. It is stock's FUNC + RIGHT and LEFT (one track) done for all thirteen,
// with stock's own routine: a track wraps within its own length, and its swing trigs stay
// where they are.
//
// Two things stock's shift leaves out are added:
// - A track in Euclidean mode has its TRO turned a step, so its pulses come along.
// - On the FX track the retrig settings of steps without a retrig stay in place. Stock
//   plays nothing from them, and another module may keep data of a step there.
//
// A menu or window that uses UP and DOWN takes them before the sequencer's main view does.
// A held TRIG (its retrig window), STEP RECORDING and CHROMATIC mode, where FUNC + UP and
// DOWN move the pads an octave, are left to stock here.

typedef unsigned word_t;
typedef word_t (*fn0_t)(void);
typedef word_t (*fn1_t)(word_t);
typedef word_t (*fn2_t)(word_t, word_t);
typedef word_t (*fn3_t)(word_t, word_t, word_t);
typedef void (*make_message_t)(word_t *count, int a, int b, word_t *scratch, const char *text);

#define VIEW_KEY_AT 0x4003cc94              // (view, event) -> taken: the main view's slot 2
#define VIEW_EDITOR 108                     // ... its editor state
#define IN_GRID_REC_AT 0x4003625c           // (editor state)
#define IN_STEP_REC_AT 0x400363bc           // (editor state): true together with the one above
#define TRIG_HELD_AT 0x400367c6             // (editor state)

#define EV_KEY 12
#define EV_FLAGS 16
#define FLAG_DOWN 1
#define FLAG_FUNC 2
#define KEY_UP 0x42
#define KEY_DOWN 0x43

// The view stack: brain + 32 the manager, + 20 its list's sentinel, + 24 the top node; a
// node's next at + 4, its view at + 8.
#define BRAIN_AT 0x419f28f8
#define BRAIN_VIEWS 32
#define MANAGER_LIST 20
#define MANAGER_TOP 24
#define NODE_NEXT 4
#define NODE_VIEW 8
#define CHROMATIC_VTABLE 0x401e1394

#define PROJECT_SINGLETON_AT 0x4017fa0a     // () -> the project
#define PATTERN_AT 0x400af0ac               // (project) -> the pattern being edited
#define PATTERN_TRACK_AT 0x400ab29e         // (pattern, track) -> the track's accessor
#define PATTERN_STEPS_AT 0x400ab2c4         // (pattern, track) -> its steps
#define SHIFT_TRACK_AT 0x400c1d7a           // (track, 1 or -1, steps): FUNC + RIGHT or LEFT
#define TRACK_NOTIFY 16                     // track method: (track, what changed), 0 is all
#define TRACK_DATA 40                       // track method: (track) -> its live data

#define IS_EUCLIDEAN_AT 0x400c0e6e          // (track)
#define SET_TRO_AT 0x400c11aa               // (track, value), 63 is no rotation
#define PLACE_PULSES_AT 0x400c1a04          // (track, 1): as after a turn of the EUCLIDEAN page's knobs
#define DATA_TRO 719
#define TRO_ZERO 63

#define DATA_RETRIG 384                     // LEN, RATE and VEL, a byte a step each
#define RETRIG_FIELDS 3
#define STEP_RETRIG 2
#define TRACKS 13
#define FX 12
#define STEPS 64

// Stock's short message: a shared object of kind MESSAGE_KIND with a text.
#define MAKE_MESSAGE_AT 0x40185958          // (&shared.count, 0, 0, &scratch, text)
#define SHARED_OBJECT_AT 0x40170c76         // (&shared.count, kind) -> the object
#define MESSAGE_KIND 0x401c5de0
#define SHOW_MESSAGE_AT 0x40078684          // (view, &shared, 0)
#define SHARED_DROP_AT 0x40170bd8           // (&shared.count)

#define METHOD(o, at) (*(word_t *)(*(word_t *)(o) + (at)))

static unsigned char kept[RETRIG_FIELDS][STEPS];
static unsigned char had[STEPS];            // the step had a retrig before the shift

static void banner(word_t view)
{
    struct { word_t object, count; } made = { 0, 0 };
    word_t scratch = 0;

    ((make_message_t)MAKE_MESSAGE_AT)(&made.count, 0, 0, &scratch, "ROTATE ALL TRACKS");
    if (!made.count)
        return;
    made.object = ((fn2_t)SHARED_OBJECT_AT)((word_t)&made.count, MESSAGE_KIND);
    ((fn3_t)SHOW_MESSAGE_AT)(view, (word_t)&made, 0);
    ((fn1_t)SHARED_DROP_AT)((word_t)&made.count);
}

static unsigned char *data_of(word_t track)
{
    return (unsigned char *)((fn1_t)METHOD(track, TRACK_DATA))(track);
}

// TRO past either end of its range is no rotation: a whole turn.
static void turn_pulses(word_t track, int by, int steps)
{
    int tro = data_of(track)[DATA_TRO] - TRO_ZERO + by;

    if (tro >= steps || tro <= -steps)
        tro = 0;
    ((fn2_t)SET_TRO_AT)(track, (word_t)(tro + TRO_ZERO));
    ((fn2_t)PLACE_PULSES_AT)(track, 1);
}

// The FX track: retrigs take their settings along, every other step keeps its own. A step
// a retrig left gets the settings of the step that the retrigs moved onto, so that the
// opposite shift restores everything.
static void shift_fx(word_t track, int by, int steps)
{
    unsigned char *data = data_of(track);
    const unsigned short *flags = (const unsigned short *)data;
    int s, f, from;

    for (s = 0; s < STEPS; s++) {
        had[s] = flags[s] & STEP_RETRIG;
        for (f = 0; f < RETRIG_FIELDS; f++)
            kept[f][s] = data[DATA_RETRIG + STEPS * f + s];
    }
    ((fn3_t)SHIFT_TRACK_AT)(track, (word_t)by, (word_t)steps);
    for (s = 0; s < steps; s++) {
        if (flags[s] & STEP_RETRIG)
            continue;
        for (from = s; had[from];) {
            from += by;
            if (from < 0)
                from = steps - 1;
            else if (from >= steps)
                from = 0;
        }
        for (f = 0; f < RETRIG_FIELDS; f++)
            data[DATA_RETRIG + STEPS * f + s] = kept[f][from];
    }
    ((fn2_t)METHOD(track, TRACK_NOTIFY))(track, 0);     // stock saves what it is told of
}

static void rotate_all(int by)
{
    word_t pattern = ((fn1_t)PATTERN_AT)(((fn0_t)PROJECT_SINGLETON_AT)());
    int t;

    for (t = 0; t < TRACKS; t++) {
        word_t track = ((fn2_t)PATTERN_TRACK_AT)(pattern, (word_t)t);
        int steps = (int)((fn2_t)PATTERN_STEPS_AT)(pattern, (word_t)t);

        if (!data_of(track) || steps < 1 || steps > STEPS)
            continue;
        if (t == FX)
            shift_fx(track, by, steps);
        else
            ((fn3_t)SHIFT_TRACK_AT)(track, (word_t)by, (word_t)steps);
        if (((fn1_t)IS_EUCLIDEAN_AT)(track) & 0xff)
            turn_pulses(track, by, steps);
    }
}

static int chromatic(void)
{
    word_t brain = *(volatile word_t *)BRAIN_AT, views = brain ? *(word_t *)(brain + BRAIN_VIEWS) : 0, node;
    int n;

    if (!views)
        return 0;
    for (node = *(word_t *)(views + MANAGER_TOP), n = 0; node && node != views + MANAGER_LIST && n < 32;
         node = *(word_t *)(node + NODE_NEXT), n++) {
        word_t view = *(word_t *)(node + NODE_VIEW);
        if (view && *(word_t *)view == CHROMATIC_VTABLE)
            return 1;
    }
    return 0;
}

static int in_grid_rec(word_t editor)
{
    return (((fn1_t)IN_GRID_REC_AT)(editor) & 0xff) && !(((fn1_t)IN_STEP_REC_AT)(editor) & 0xff);
}

// In place of the main view's key routine. A key kept down repeats, as FUNC + LEFT and RIGHT do.
int rotate_all_key(word_t view, word_t event)
{
    word_t key = *(word_t *)(event + EV_KEY), flags = *(word_t *)(event + EV_FLAGS);
    word_t editor = *(word_t *)(view + VIEW_EDITOR);

    if ((key == KEY_UP || key == KEY_DOWN) && (flags & FLAG_DOWN) && (flags & FLAG_FUNC)
        && in_grid_rec(editor) && !(((fn1_t)TRIG_HELD_AT)(editor) & 0xff) && !chromatic()) {
        rotate_all(key == KEY_UP ? 1 : -1);
        banner(view);
        return 1;
    }
    return (int)((fn2_t)VIEW_KEY_AT)(view, event);
}
