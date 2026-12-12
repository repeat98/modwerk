/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Mutate Return: the mutation engine. Pure C, no OS calls, so the host tests can run it.
 * A step is what the TRIG page shows for one step: whether it has a note trig, and its NOTE, VEL, LEN
 * and micro timing. -1 in NOTE, VEL or LEN means the track's default, as in the stock pattern data. */
#ifndef MR_ENGINE_H
#define MR_ENGINE_H

typedef unsigned int mutret_u32;

#define MR_STEPS 64
#define MR_TRACKS 16
#define MR_SCALES 10
#define MR_EVERIES 5
#define MR_MODES 2
#define MR_KEEPS 4
#define MR_NOTE_MAX 24      /* NOTE: how many scale notes a step may wander, each way */
#define MR_MICRO_MAX 23     /* the stock micro timing range, each way */
#define MR_LEN_MAX 63       /* the highest stock LEN index */
#define MR_ORDER_ALL 127    /* ORDER at this value returns every step and holds the chaos off */

enum { MR_DRIFT = 0, MR_WOBBLE = 1 };
enum { MR_KEEP_OFF = 0, MR_KEEP_BEAT = 1, MR_KEEP_TRIGS = 2, MR_KEEP_BOTH = 3 };

typedef struct {
    signed char on, note, vel, len, micro;
} mutret_step;

typedef struct {            /* the track's defaults, for steps that hold -1 */
    signed char note, vel, len;
} mutret_defaults;

typedef struct {
    /* page 1, CHAOS */
    unsigned char amount;   /* 0-127: the chance a step changes on a pass */
    unsigned char trig;     /* 0-127: the chance a change adds or removes the trig */
    unsigned char note;     /* 0-24 scale notes each way */
    unsigned char vel;      /* 0-127: VEL spread each way, in half steps of velocity */
    unsigned char len;      /* 0-127: LEN spread each way, scaled to 16 LEN indices */
    unsigned char time;     /* 0-127: micro timing spread each way, scaled to 23 */
    unsigned char every;    /* index into mutret_every_loops */
    unsigned char order;    /* 0-127: the chance a changed field returns to the snapshot on a pass; 127 also holds the chaos off */
    /* page 2, SHAPE */
    unsigned char root;     /* 0-11, C to B */
    unsigned char scale;    /* index into mutret_scale_mask */
    unsigned char mode;     /* MR_DRIFT or MR_WOBBLE */
    unsigned char keep;     /* MR_KEEP_* */
} mutret_settings;

extern const unsigned short mutret_scale_mask[MR_SCALES];   /* bit n: n semitones above the root */
extern const char *const mutret_scale_name[MR_SCALES];
extern const unsigned char mutret_every_loops[MR_EVERIES];

void mutret_defaults_init(mutret_settings *s);

/* xorshift32; *state must not be 0 (mutret_seed makes sure). */
mutret_u32 mutret_rand(mutret_u32 *state);
void mutret_seed(mutret_u32 *state, mutret_u32 seed);

/* One pass over one step that has just played. snap is the snapshot, cur the step as the pattern holds
 * it now. chaos is nonzero on the passes EVERY allows. Writes the step it should become to *out and
 * returns 1 when that differs from cur. */
int mutret_mutate(const mutret_settings *s, mutret_u32 *rng, int step, int chaos, const mutret_step *snap,
              const mutret_step *cur, const mutret_defaults *def, mutret_step *out);

int mutret_same(const mutret_step *a, const mutret_step *b);

/* A note moved by k notes of the scale from n (n is first moved down onto the scale), within 0-127. */
int mutret_scale_move(int n, int k, int root, int scale);

#endif
