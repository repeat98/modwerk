/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 seniorspiz
 *
 * Bounce In Place, OS 1.40C: record tracks for one pattern pass into the active track's
 * recorder buffer, then make that track a Flex machine playing the take.
 * 0.4.0: passed the test procedure on one MKII, and its developer's own test (TESTING.md).
 *
 * DOWN+REC (or FUNC+PART > BOUNCE > BOUNCE TRACK) opens BOUNCE. Trig keys 1-8
 * add or remove tracks to merge; YES arms; NO closes or cancels.
 * Arm: the recorder takes the track itself (SRC3 = the track) or, when tracks
 * are merged, CUE with exactly those tracks cued; RLEN is one pass in master
 * 16ths (merged tracks: where their lengths meet, else the longest) and QREC
 * is PLEN, so stock starts the take on the next pattern start and ends it by
 * itself. Done: the Part gets FLEX on the track's own buffer with stock's FLEX,
 * AMP and no-LFO settings, FX1/FX2 none and its recorder setup back; the
 * pattern record gets one trig on step 1 and no locks; merged tracks are muted.
 * Then stock's SAVE THIS RECORDING writes the take as BOUNCES/B<track>-YYMMDD-HHMM.wav
 * in the project folder
 * and assigns the buffer to it, as SAVE ALL RECORDINGS does.
 * A Modwerk machine track (Grain, a synth) is bounced as it sounds; then the
 * player picks FLEX in the chooser, so the machine leaves through the base,
 * and Bounce finishes. RESET TRACK makes a track a stock STATIC track with a
 * fresh project's settings, no trigs and no locks. UNDO puts the track's Part
 * bytes, its pattern record and the mutes back from Bounce's own copy.
 *
 * Every write goes through stock's own routines where one exists (Part paste,
 * track write, the recorder mailbox), so the battery-backed copies follow.
 * Addresses: octabam docs/firmware (PARTS.md, STEP_LOCKS.md, RECORDER.md,
 * MIDI.md) and modules/free-loop/adapter.c; the text call and the lock index
 * as Pattern Sample Locks uses them. TESTING.md says which are measured. */
#include <stdint.h>
#include "modwerk_module.h"
#include "modwerk_events.h"

#define U8(a)  (*(volatile uint8_t *)(uintptr_t)(a))
#define U32(a) (*(volatile uint32_t *)(uintptr_t)(a))

/* ---- state the UI shows (MIDI.md, PSL's native.c, free-loop's adapter.c) ---- */
#define BANK_PTR    0x46c82456u   /* long: the current bank's RAM */
#define BANK0       0x400e21e0u
#define BANK_STRIDE 0x9b340u
#define CUR_PART    0x100b14cfu   /* the current Part, 0..3 */
#define CUR_PATTERN 0x100b14d0u   /* the current pattern, 0..15 */
#define CUR_TRACK   0x80000000u   /* the current audio track, 0..7 */
#define MIDI_MODE   0x80000012u   /* nonzero: MIDI tracks are shown */
#define TRANSPORT   0x800065b8u   /* long: 1 playing */
#define ROWS        0x46100b18u   /* the key matrix: row (code >> 3), bit (code & 7) */
#define MUTES       0x80000008u   /* long: bit 8+t muted, 16+t cued */
#define MUTES_CS1   0x100b14d4u   /* its battery-backed copy */
#define VOICE       0x800049d8u   /* + 0xa8 t: byte 1 nonzero while t's recorder runs */
#define LIMIT       0x46c7fe24u   /* long [t]: the last take's length, written at its stop */
#define REDRAW      0x46c7c72cu
#define LOCK_INDEX  0x46c7d48cu   /* + step: bit t, the track has a lock on that step */

/* ---- records (PARTS.md, STEP_LOCKS.md, ot_bank.py) ---- */
#define PAT_BYTES   0x8ed8u
#define TRK_BYTES   0x91au
#define PART_AT     0x8ed80u
#define PART_BYTES  0x18b2u
#define PAT_LEN     0x8e53u       /* pattern length, scale, scale mode (0 normal) */
#define PAT_SCALE   0x8e54u
#define PAT_MODE    0x8e55u
#define TRK_LEN     0x50u
#define TRK_SCALE   0x51u
#define TRK_LOCKS   0x59u
#define P_FX1       0x00u         /* + t */
#define P_FX2       0x08u
#define P_MACHINE   0x22u         /* + t: 0 STATIC 1 FLEX 2 THRU 3 NEIGHBOR 4 PICKUP */
#define P_SRC       0x2au         /* + 30 t: SRC pages, 6 bytes a machine (STATIC FLEX THRU NEIGHBOR PICKUP) */
#define P_PAGES     0x11au        /* + 24 t: LFO SPD1-3 DEP1-3, AMP ATK HOLD REL VOL BAL XVOL, FX1, FX2 */
#define P_SETUP     0x1dau        /* + 30 t: the machines' SETUP pages */
#define P_SLOTS     0x2cau        /* + 5 t: the slot bytes, FLEX at +1 */
#define P_PAGES2    0x2f2u        /* + 30 t: LFO PMTR1-3 WAVE1-3, the other setup pages */
#define FLEX_DEFAULTS 0x400d320cu /* stock's 12 FLEX bytes (page, then setup), as the base reads them */
#define BANK_INDEX  0x100b14ceu   /* the current bank, for stock's parameter load */
#define RELOAD_PARAMS 0x40001f18u /* (bank, Part, track): the track's live parameters from its Part */
#define LOADING     0x80000015u   /* nonzero: not now (Grain's guard on the same call) */
#define P_REC       0x602u        /* + 12 t: INAB INCD RLEN TRIG SRC3 LOOP FIN FOUT AB QREC QPL CD */
#define REC_INAB 0
#define REC_INCD 1
#define REC_RLEN 2
#define REC_SRC3 4
#define REC_QREC 9
#define SRC3_CUE 10u
#define QREC_PLEN 0u
#define STATIC 0u
#define FLEX 1u

/* ---- stock routines ---- */
#define REC_POST    0x40005178u   /* (track, word, quantised): the REC keys' mailbox */
#define PART_PASTE  0x40029a4cu   /* (src, part): working Part and CS1, unsaved bit, applied */
#define CS1_PATTERNS 0x1001614eu  /* the current bank's patterns, battery-backed (STEP_LOCKS.md) */
#define BANK_EDITED 0x9b332u      /* bank + this: the next bank write takes it */
#define PROJ_EDITED 0x100f8598u
#define P_SIG       60u           /* + 30 t: a Modwerk machine's two letters and version (modwerk_events.h) */
#define MACHINE_SET 0x400972fcu   /* (part, track, old machine): the transition Part Reload runs */
#define EDITED      0x40027e00u
#define TRACK_PREP  0x4009da20u   /* (track): prepare the track's steps again */
#define MUTE_EVENT  0x400053d8u   /* (0x1a, 0, 0, 0, 0, 0): the screen after a mute */
#define TEXT        0x40012bd8u
#define FONT        0x400ba876u
#define SURFACE     0x400bf10au

/* ---- the take's WAV: stock's SAVE THIS RECORDING, save and assign to self (octabam
 * docs/firmware/SAMPLE_SAVE.md; the same chain as stock's SAVE ALL RECORDINGS,
 * 0x4003108c, as octabam's buffer-saver drives it, measured there on a MKII) ---- */
#define SAVE_KIND   0x460be9e8u   /* long: the object's kind, 1 FLEX */
#define SAVE_OBJ    0x460be9ecu   /* long: the object, recorder buffer n = 128 + n */
#define SAVE_NAME   0x460be9f0u   /* the file name, no extension */
#define SAVE_MODE   0x460bcfc8u   /* long: 0 save only; 2 save, then assign the buffer to the file */
#define SAVE_ASSIGN 0x40024148u   /* (): assign SAVE_OBJ to SAVE_NAME's file, then SAVE_DONE_B (mode 2 runs it after the .ot) */
#define SAVE_DONE_A 0x46c8d194u   /* done callbacks: A after the WAV (mode 0) */
#define SAVE_DONE_B 0x46c8d198u   /* B after the assignment (modes 1, 2), (result): < 0 failed */
#define SAVE_WRITE  0x40024168u   /* (name): the naming keyboard's confirm past its name and overwrite
                                     * checks (SAVE_GO 0x40024288 calls it with SAVE_NAME): builds
                                     * "%s/%s.wav" from the folder SAVE_TO picks and the name, then
                                     * queues the write. The name may hold a '/', which SAVE_GO refuses. */
#define POOL_READY  0x46105408u   /* nonzero once the sample pool is up (the WAV writer's guard) */
#define SLOT_STATE  0x46c922c4u   /* + 44 id: the slot's state, +16 its length in frames */
#define CLOCK_NAME  0x400819fcu   /* (): "YYMMDD-HHMM", stock's recording name */
#define SPRINTF     0x40013a08u
#define SAVE_TO     0x800000a4u   /* long: SAVE SAMPLES TO, nonzero = the project's folder */
#define PROJ_DIR_OK 0x40024eecu   /* (): nonzero when the project has a folder of its own */
#define PROJ_DIR    0x40025230u   /* (0, 0): the project's folder */
#define SET_DIR     0x100f8480u   /* the set's folder */
#define FILE_EXISTS 0x46c823fau   /* long: the file-exists test, (path); answers for a folder too */
#define FS_MKDIR    0x46c8240au   /* long: create one folder, (path): 0 made, < 0 failed (STEM_REC.md 6) */
#define MASTER_TRACK 0x80000034u  /* nonzero: T8 is the master track (STORAGE.md) */
#define CUE_LEVEL   0x80000c51u   /* + 2t: the track's cue level (MIDI.md, CC 47) */

/* ---- the trig key lamps (octabam docs/firmware/PANEL.md section 8, KEYMAP.md "LED colours"):
 * trig key n is LED id 2(n-1) red, 2(n-1)+1 green, eight ids a bitmap byte. The panel shows
 * STEADY ^ TIMED; set_led's countdowns own TIMED, stock's drawers STEADY. ---- */
#define LED_LOCK    0x460ba9c0u   /* the LED semaphore set_led takes */
#define LED_STEADY  0x460ba98cu
#define LED_TIMED   0x460ba9aeu
#define LED_FLUSH   0x400136a8u   /* (): sends the rows that changed; with LED_LOCK held */
#define LOCK_TAKE   0x400009f4u
#define LOCK_GIVE   0x40000ab4u

#define K_DOWN 0x20
#define K_REC  0x29
#define K_YES  0x31
#define K_NO   0x32
#define TAKE_WORD 0xc010u         /* start, SRC3 (free-loop's take word) */
#define STOP_WORD 0x80u

enum { CLOSED, SELECT, ARMED, RECORDING, MESSAGE, WAIT_PLAY, PICK_FLEX, CONFIRM_RESET, SAVING, PICK_INFO };
#define PICKING (phase == PICK_FLEX || phase == PICK_INFO)   /* waits for FLEX: the popup, then the strip */

/* A track's own bytes in its Part, in this order: what Bounce and RESET TRACK
 * change and UNDO puts back (PARTS.md; ot_project.py, ot_spec.py). */
static const struct { uint16_t at; uint8_t stride, n; } TRACK_BYTES[] = {
    {P_FX1, 1, 1}, {P_FX2, 1, 1}, {P_MACHINE, 1, 1}, {P_SRC, 30, 30}, {P_PAGES, 24, 24},
    {P_SETUP, 30, 30}, {P_SLOTS, 5, 5}, {P_PAGES2, 30, 30}, {P_REC, 12, 12},
};
#define RANGES (sizeof TRACK_BYTES / sizeof *TRACK_BYTES)
/* A fresh project's values for one track, in that order (every track the same
 * but its slots, set in reset_track): STATIC, FX1 FILTER, FX2 DELAY. */
static const uint8_t FRESH[134] = {
    0x04, 0x08, 0x00,
    0x40, 0x00, 0x00, 0x7f, 0x00, 0x4f, 0x40, 0x00, 0x00, 0x7f, 0x00, 0x4f, 0x00, 0x40, 0x00, 0x00, 0x40, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x40, 0x02, 0x01, 0x7f, 0x40, 0x01,
    0x20, 0x20, 0x20, 0x00, 0x00, 0x00, 0x00, 0x7f, 0x7f, 0x40, 0x40, 0x7f, 0x00, 0x7f, 0x00, 0x40, 0x00, 0x40,
    0x2f, 0x00, 0x7f, 0x00, 0x7f, 0x00,
    0x01, 0x00, 0x00, 0x00, 0x01, 0x40, 0x01, 0x00, 0x00, 0x00, 0x01, 0x40, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x40,
    0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x03, 0x00,
    0x00, 0x01, 0x7f, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x01, 0x40, 0x00, 0x09, 0x01, 0x00, 0x00, 0x00, 0xff, 0xff, 0x00,
};
#define AMP_AT 6u                 /* in P_PAGES: ATK HOLD REL VOL BAL XVOL */
#define DEP_AT 3u                 /* in P_PAGES: DEP1-3 */
static const uint8_t AMP_CLIP[6] = {0x00, 0x7f, 0x7f, 0x40, 0x40, 0x7f};   /* stock's AMP: the clip as recorded */

struct ctx {
    uint32_t bank;
    uint8_t pattern, part, track, merged;
    uint32_t mutes;
};

static unsigned phase, consumed_lo, consumed_hi, shown_ticks;
static const char *message, *message2;   /* a second line, or 0 */
static struct ctx arm;            /* the bounce in progress */
static struct ctx last;           /* the last finished bounce, for UNDO */
static unsigned undo_ready;
static uint8_t record_copy[TRK_BYTES];   /* the track's pattern record as it was (UNDO) */
static uint8_t record_new[TRK_BYTES];
static uint8_t part_copy[PART_BYTES];    /* the Part as it was before the last finished bounce (UNDO) */
static uint8_t rec_copy[12];             /* the armed track's recorder setup, put back after the take */
static uint8_t part_buf[PART_BYTES];
static char note[32];                    /* a message built at run time */
static volatile int saved_result, saved_in, wav_result, wav_in;
static uint32_t wav_in_project, assigning;
static uint32_t saved_ticks, prev_done_a, prev_done_b, prev_mode;
static char wav_name[24], wav_base[24], wav_dir[136], wav_path[160];

static void call6(uint32_t fn, uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f)
{ ((void (*)(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t))(uintptr_t)fn)(a, b, c, d, e, f); }
static void call3(uint32_t fn, uint32_t a, uint32_t b, uint32_t c)
{ ((void (*)(uint32_t, uint32_t, uint32_t))(uintptr_t)fn)(a, b, c); }
static void call2(uint32_t fn, uint32_t a, uint32_t b)
{ ((void (*)(uint32_t, uint32_t))(uintptr_t)fn)(a, b); }
static void call1(uint32_t fn, uint32_t a) { ((void (*)(uint32_t))(uintptr_t)fn)(a); }
static void call0(uint32_t fn) { ((void (*)(void))(uintptr_t)fn)(); }

static void copy(uint8_t *to, const volatile uint8_t *from, unsigned n) { while (n--) *to++ = *from++; }
/* Struct copies by hand: there is no memcpy, and gcc calls it for a struct assignment. */
static void copy_ctx(struct ctx *to, const struct ctx *from) { copy((uint8_t *)to, (const uint8_t *)from, sizeof *to); }
static void redraw(void) { U32(REDRAW) = 1; }
static unsigned held(unsigned code) { return (U8(ROWS + (code >> 3)) >> (code & 7u)) & 1u; }
static unsigned recording(unsigned t) { return U8(VOICE + 0xa8u * t + 1u) != 0; }
static unsigned bank_ok(uint32_t b)
{ return b >= BANK0 && b <= BANK0 + 15u * BANK_STRIDE && (b - BANK0) % BANK_STRIDE == 0; }

static uint32_t pattern_at(const struct ctx *c) { return c->bank + c->pattern * PAT_BYTES; }
static uint32_t record_at(const struct ctx *c) { return pattern_at(c) + c->track * TRK_BYTES; }
static uint32_t part_at(const struct ctx *c) { return c->bank + PART_AT + c->part * PART_BYTES; }

/* The context the UI shows now; 0 when it is not an audio track view. */
static int current(struct ctx *c)
{
    uint32_t b = U32(BANK_PTR);
    unsigned p = U8(CUR_PATTERN), part = U8(CUR_PART), t = U8(CUR_TRACK);
    if (!bank_ok(b) || p >= 16u || part >= 4u || t >= 8u || U32(MIDI_MODE)) return 0;
    c->bank = b; c->pattern = (uint8_t)p; c->part = (uint8_t)part; c->track = (uint8_t)t;
    return 1;
}
static int same_place(const struct ctx *a, const struct ctx *b)
{ return a->bank == b->bank && a->pattern == b->pattern && a->part == b->part; }

static unsigned per_track(const struct ctx *c) { return U8(pattern_at(c) + PAT_MODE) != 0; }
/* One pass of track t in ticks (a master 16th is 6), or 0. PER TRACK mode: the
 * track's own length and scale (rlen-plen's cave reads the same pair). */
static unsigned track_ticks(const struct ctx *c, unsigned t)
{
    static const uint8_t ticks[7] = {3, 4, 6, 8, 12, 24, 48};   /* 2X ... 1/8X */
    uint32_t pat = pattern_at(c), rec = pat + t * TRK_BYTES;
    unsigned len = per_track(c) ? U8(rec + TRK_LEN) : U8(pat + PAT_LEN);
    unsigned scale = per_track(c) ? U8(rec + TRK_SCALE) : U8(pat + PAT_SCALE);
    return scale > 6u || !len ? 0 : len * ticks[scale];
}
static unsigned gcd(unsigned a, unsigned b) { while (b) { unsigned r = a % b; a = b; b = r; } return a; }
/* The take, in master 16ths, 1 to 64 (RLEN's range), or 0: where the chosen
 * tracks' passes meet, a whole number of 16ths. Past 64, the longest pass,
 * rounded up to a 16th, and *longest says so. */
static unsigned pass_steps(const struct ctx *c, unsigned *longest)
{
    unsigned meet = 6u, most = 0, over = 0;
    *longest = 0;
    for (unsigned t = 0; t < 8u; ++t) {
        if (!(c->merged >> t & 1u)) continue;
        unsigned x = track_ticks(c, t);
        if (!x) return 0;
        if (x > most) most = x;
        if (!over) { meet = meet / gcd(meet, x) * x; over = meet > 64u * 6u; }
    }
    if (!over) return meet / 6u;
    *longest = 1;
    most = (most + 5u) / 6u;
    return most <= 64u ? most : 0;
}

/* Track t's own bytes into the Part image `to`: from a Part image (whole) or from FRESH's order. */
static void put_track(uint8_t *to, const uint8_t *from, unsigned t, unsigned whole)
{
    unsigned k = 0;
    for (unsigned r = 0; r < RANGES; ++r) {
        unsigned at = TRACK_BYTES[r].at + TRACK_BYTES[r].stride * t;
        for (unsigned i = 0; i < TRACK_BYTES[r].n; ++i, ++k) to[at + i] = whole ? from[at + i] : from[k];
    }
}
/* Paste the Part image, then bring the track's machine and live parameters in
 * line with it: the transition Part Reload runs when the type changed, else
 * stock's parameter load (relive() in the base's machine_registry.c). */
static void paste(const struct ctx *c, unsigned t, unsigned old)
{
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, c->part);
    unsigned now = part_buf[P_MACHINE + t];
    if (old != now) call3(MACHINE_SET, c->part, t, old);
    else if ((U8(CUR_PART) & 3u) == c->part && !U8(LOADING)) call3(RELOAD_PARAMS, U8(BANK_INDEX), c->part, t);
}

/* The mute and cue long and its battery-backed copy, as stock's mute stores it. */
static void set_mutes(uint32_t value)
{
    uint16_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    U32(MUTES) = value; U32(MUTES_CS1) = value;
    __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory");
    call6(MUTE_EVENT, 0x1a, 0, 0, 0, 0, 0);
}

/* The lock index of the current pattern, for one track, from its record. */
static void lock_index(const struct ctx *c)
{
    uint32_t rec = record_at(c);
    for (unsigned step = 0; step < 64u; ++step) {
        unsigned locked = 0;
        for (unsigned slot = 0; slot < 31u && !locked; ++slot)
            locked = U8(rec + TRK_LOCKS + 32u * step + slot) != 0xffu;
        uint8_t bit = (uint8_t)(1u << c->track), v = U8(LOCK_INDEX + step);
        U8(LOCK_INDEX + step) = locked ? (uint8_t)(v | bit) : (uint8_t)(v & ~bit);
    }
}

/* Bytes into the working record and its battery-backed copy, interrupts held
 * for one span at a time so the sequencer reads a span wholly old or new. */
static void write_span(uint32_t work, uint32_t cs1, const uint8_t *src, unsigned n)
{
    uint16_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    for (unsigned i = 0; i < n; ++i) { U8(work + i) = src[i]; U8(cs1 + i) = src[i]; }
    __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory");
}
/* The whole record: stock's track write (0x40029754) left it unchanged on the
 * unit (2 December 2026), so Bounce writes it as Pattern Sample Locks does. */
static void write_record(const struct ctx *c, const uint8_t *src)
{
    uint32_t work = record_at(c), cs1 = CS1_PATTERNS + c->pattern * PAT_BYTES + c->track * TRK_BYTES;
    write_span(work, cs1, src, TRK_LOCKS);
    for (unsigned step = 0; step < 64u; ++step)
        write_span(work + TRK_LOCKS + 32u * step, cs1 + TRK_LOCKS + 32u * step, src + TRK_LOCKS + 32u * step, 32u);
    write_span(work + TRK_LOCKS + 64u * 32u, cs1 + TRK_LOCKS + 64u * 32u, src + TRK_LOCKS + 64u * 32u,
               TRK_BYTES - TRK_LOCKS - 64u * 32u);
    lock_index(c);
    U32(c->bank + BANK_EDITED) = 1; U32(PROJ_EDITED) = 1;
    call0(EDITED);
    call1(TRACK_PREP, c->track);
}

/* A Modwerk machine (Grain, a synth ...) signs the track in the Part. Only the
 * base switches a track off one (its leave clears the machine's own bytes), so
 * the player picks FLEX or STATIC in the chooser and Bounce waits for it. */
static unsigned modwerk_machine(uint32_t part, unsigned t)
{
    uint32_t s = part + P_SIG + 30u * t;
    unsigned a = U8(s), b = U8(s + 1), v = U8(s + 2);
    return a >= 'A' && a <= 'Z' && ((b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9')) && v >= 1u && v <= 63u
           && U8(part + P_MACHINE + t) == FLEX;   /* syntiz signs models 1-15 */
}

static void number(char *at, unsigned v);
static void append(char *at, const char *s);
static unsigned sticky;                  /* the message stays until a key */
static void show(const char *text) { message2 = 0; sticky = 0; message = text; phase = MESSAGE; shown_ticks = 0; redraw(); }
/* The take is in the recorder buffer and the track plays it, but no WAV was written (a full
 * card, most likely): it stays until a key, so the player saves it in the Audio Editor. */
static void not_saved(void) { show("NOT SAVED: TAKE IN BUFFER"); message2 = "SAVE IT IN AUDIO EDITOR"; sticky = 1; }
static void close_view(void) { phase = CLOSED; message = 0; redraw(); }

/* ---- arm, cancel, finish, undo ---- */
static void open_select(void)
{
    struct ctx c;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING) return;
    if (PICKING) phase = CLOSED;   /* the take stays in the recorder buffer, nothing else changed */
    if (!current(&c)) { show("AUDIO TRACKS ONLY"); return; }
    copy_ctx(&arm, &c); arm.merged = (uint8_t)(1u << c.track);
    phase = SELECT; message = 0; redraw();
}

static void start(void)
{
    struct ctx now;
    if (!current(&now) || !same_place(&now, &arm) || now.track != arm.track) { show("TRACK CHANGED"); return; }
    unsigned t = arm.track, longest, steps = pass_steps(&arm, &longest);
    unsigned merge = arm.merged != (uint8_t)(1u << t);
    if (!steps) { show("PASS OVER 64 STEPS"); return; }
    if (U8(MASTER_TRACK) && (arm.merged & 0x80u)) { show("T8 IS THE MASTER TRACK"); return; }
    for (unsigned m = 0; merge && m < 8u; ++m)
        if ((arm.merged >> m & 1u) && !U8(CUE_LEVEL + 2u * m)) {   /* the take is the CUE bus */
            note[0] = 0; append(note, "T"); number(note + 1, m + 1u); append(note, " CUE LEVEL IS 0");
            show(note); return;
        }
    if (recording(t)) { show("RECORDER BUSY"); return; }
    uint32_t part = part_at(&arm);
    arm.mutes = U32(MUTES);            /* the cue bits, put back after the take; UNDO's copy waits for the take */
    copy(rec_copy, (const volatile uint8_t *)(uintptr_t)(part + P_REC + 12u * t), 12u);

    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    uint8_t *r = part_buf + P_REC + 12u * t;
    r[REC_INAB] = 0; r[REC_INCD] = 0; r[REC_RLEN] = (uint8_t)(steps - 1u);
    r[REC_SRC3] = (uint8_t)(merge ? SRC3_CUE : t + 1u); r[REC_QREC] = QREC_PLEN;
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, arm.part);
    if (merge) set_mutes((arm.mutes & ~0x00ff0000u) | (uint32_t)arm.merged << 16);
    U32(LIMIT + 4u * t) = 0;
    if (U32(TRANSPORT)) { call3(REC_POST, t, TAKE_WORD, 1); phase = ARMED; }
    else phase = WAIT_PLAY;          /* stopped: stock started the take at once (unit, 2 December 2026) */
    redraw();
}

/* The armed track's recorder setup back in its Part, while that bank and Part are
 * loaded (any pattern: the setup lives in the Part). */
static void restore_rec(void)
{
    unsigned t = arm.track;
    if (U32(BANK_PTR) != arm.bank || (U8(CUR_PART) & 3u) != arm.part) return;
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part_at(&arm), PART_BYTES);
    for (unsigned i = 0; i < 12u; ++i) part_buf[P_REC + 12u * t + i] = rec_copy[i];
    call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, arm.part);
}

/* Only the cue bits a merged take set go back: mutes the player changed meanwhile stay. */
static void restore_cues(void)
{
    if (arm.merged == (uint8_t)(1u << arm.track)) return;
    uint32_t mutes = (U32(MUTES) & ~0x00ff0000u) | (arm.mutes & 0x00ff0000u);
    if (U32(MUTES) != mutes) set_mutes(mutes);
}

/* Put back the recorder setup and the cue bits without any bounce. UNDO keeps the last bounce. */
static void cancel(const char *why)
{
    unsigned t = arm.track;
    if (recording(t)) call3(REC_POST, t, STOP_WORD, 0);
    restore_rec();
    restore_cues();
    show(why);
}

/* The take is in: UNDO's copy is the Part, record and mutes as they are now, before the clip. */
static void snapshot(void)
{
    copy(part_copy, (const volatile uint8_t *)(uintptr_t)part_at(&arm), PART_BYTES);
    copy(record_copy, (const volatile uint8_t *)(uintptr_t)record_at(&arm), TRK_BYTES);
    copy_ctx(&last, &arm); last.mutes = U32(MUTES);
    undo_ready = 0;                   /* ready again once the clip is applied */
}

/* The Part and the record of a FLEX track playing the take, from the Part as
 * it is now (a machine track: after the player picked FLEX). */
static void apply_clip(void)
{
    unsigned t = arm.track, longest;
    uint32_t part = part_at(&arm);
    unsigned old = U8(part + P_MACHINE + t), steps = pass_steps(&arm, &longest);
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    for (unsigned i = 0; i < 12u; ++i) part_buf[P_REC + 12u * t + i] = rec_copy[i];
    part_buf[P_MACHINE + t] = FLEX; part_buf[P_FX1 + t] = 0; part_buf[P_FX2 + t] = 0;
    part_buf[P_SLOTS + 5u * t + FLEX] = (uint8_t)(0x80u + t);
    for (unsigned k = 0; k < 12u; ++k)                      /* stock's FLEX page and setup */
        part_buf[(k < 6u ? P_SRC : P_SETUP) + 30u * t + 6u + k % 6u] = U8(FLEX_DEFAULTS + k);
    uint8_t *pages = part_buf + P_PAGES + 24u * t;
    for (unsigned k = 0; k < 3u; ++k) pages[DEP_AT + k] = 0;  /* no LFO moves the clip */
    for (unsigned k = 0; k < 6u; ++k) pages[AMP_AT + k] = AMP_CLIP[k];
    paste(&arm, t, old);

    for (unsigned i = 0; i < TRK_BYTES; ++i) record_new[i] = record_copy[i];
    for (unsigned i = 0; i < 64u; ++i) record_new[i] = 0;                 /* the eight step masks */
    record_new[7] = 1;                                                    /* mask 0, step 1 */
    for (unsigned i = 0; i < 64u * 32u; ++i) record_new[TRK_LOCKS + i] = 0xffu;
    if (per_track(&arm) && steps) { record_new[TRK_LEN] = (uint8_t)steps; record_new[TRK_SCALE] = 2; } /* 1X: one pass */
    write_record(&arm, record_new);

    uint32_t mutes = U32(MUTES) | ((uint32_t)(arm.merged & (uint8_t)~(1u << t)) << 8);
    if (U32(MUTES) != mutes) set_mutes(mutes);
    undo_ready = 1;
}

/* The WAV. Stock names it B<track>-YYMMDD-HHMM (-2 .. -99 while that file
 * exists in <project>/BOUNCES: nothing is overwritten) and writes it and its .ot
 * there, whatever SAVE SAMPLES TO says. wav_saved() comes after the WAV; the tick
 * then assigns the buffer to it, and stock calls saved(). A project SAVE then keeps
 * the path, and a reload fills the buffer again. */
typedef int (*printf_fn)(char *, const char *, ...);
static void saved(int result) { saved_result = result; saved_in = 1; }
static void wav_saved(int result) { wav_result = result; wav_in = 1; }
static void save_done_restore(void)
{
    if (U32(SAVE_DONE_B) == (uint32_t)(uintptr_t)saved) { U32(SAVE_DONE_B) = prev_done_b; U32(SAVE_DONE_A) = prev_done_a; }
    if (U32(SAVE_MODE) == 0u) U32(SAVE_MODE) = prev_mode;
}
/* SAVE SAMPLES TO picks the folder both when stock builds the WAV's path and
 * when it writes the slot's path ("%s.wav" in the project, "../AUDIO/%s.wav" in
 * the pool), so it is set for those two calls only, and put back at once. */
static void with_folder(uint32_t fn, uint32_t arg)
{
    uint32_t save_to = U32(SAVE_TO);
    U32(SAVE_TO) = wav_in_project;
    call1(fn, arg);
    U32(SAVE_TO) = save_to;
}
static void save_take(void)
{
    unsigned t = arm.track;
    if (!U32(POOL_READY) || (int32_t)U32(SLOT_STATE + 44u * (128u + t) + 16u) <= 0) { not_saved(); return; }
    printf_fn pf = (printf_fn)(uintptr_t)SPRINTF;
    pf(wav_base, "B%d-%s", (int)(t + 1u), ((const char *(*)(void))(uintptr_t)CLOCK_NAME)());
    int (*exists)(const char *) = (int (*)(const char *))(uintptr_t)U32(FILE_EXISTS);
    int (*mkdir)(const char *) = (int (*)(const char *))(uintptr_t)U32(FS_MKDIR);
    /* Always <project>/BOUNCES, whatever SAVE SAMPLES TO says; a project without a
     * folder of its own (never saved) gets <set>/AUDIO/BOUNCES. */
    unsigned in_project = ((int (*)(void))(uintptr_t)PROJ_DIR_OK)() != 0;
    wav_in_project = in_project;
    if (in_project) pf(wav_dir, "%s/BOUNCES", ((const char *(*)(int, int))(uintptr_t)PROJ_DIR)(0, 0));
    else pf(wav_dir, "%s/AUDIO/BOUNCES", (const char *)(uintptr_t)SET_DIR);
    if (!exists || !mkdir || (!exists(wav_dir) && mkdir(wav_dir) < 0)) { not_saved(); return; }
    for (int k = 1; k <= 99; ++k) {
        if (k == 1) pf(wav_name, "%s", wav_base); else pf(wav_name, "%s-%d", wav_base, k);
        pf(wav_path, "%s/%s.wav", wav_dir, wav_name);
        if (!exists(wav_path)) break;
        if (k == 99) { not_saved(); return; }
    }
    pf((char *)(uintptr_t)SAVE_NAME, "BOUNCES/%s", wav_name);
    U32(SAVE_KIND) = 1; U32(SAVE_OBJ) = 128u + t;
    prev_mode = U32(SAVE_MODE); prev_done_a = U32(SAVE_DONE_A); prev_done_b = U32(SAVE_DONE_B);
    U32(SAVE_MODE) = 0; U32(SAVE_DONE_A) = (uint32_t)(uintptr_t)wav_saved; U32(SAVE_DONE_B) = (uint32_t)(uintptr_t)saved;
    saved_in = 0; wav_in = 0; assigning = 0; saved_ticks = 0; phase = SAVING; redraw();
    with_folder(SAVE_WRITE, SAVE_NAME);
}
/* Once a tick while SAVING: stock's answer, or none (a failed write shows
 * stock's own error and never calls back). */
static void saving_tick(void)
{
    if (saved_in) {
        save_done_restore();
        if (saved_result < 0) not_saved();
        else { show("BOUNCED, SAVED AS"); message2 = wav_name; }
    } else if (wav_in && !assigning) {      /* the WAV is written: assign the buffer to it */
        assigning = 1;
        if (wav_result < 0) { save_done_restore(); not_saved(); }
        else with_folder(SAVE_ASSIGN, 0);
    } else if (++saved_ticks > 1800u) { save_done_restore(); not_saved(); }   /* 30 s: a full card, stock's own error shown */
}

static void finish(void)
{
    struct ctx now;
    unsigned t = arm.track;
    if (!current(&now) || !same_place(&now, &arm)) { cancel("PATTERN CHANGED"); return; }
    if (!U32(LIMIT + 4u * t)) { cancel("TAKE INCOMPLETE"); return; }
    restore_rec();
    restore_cues();
    snapshot();
    if (modwerk_machine(part_at(&arm), t)) {   /* the take is in; the machine plays on until the player picks FLEX */
        phase = PICK_INFO; message = 0; redraw();   /* a popup says what to do, until a key */
        return;
    }
    apply_clip();
    save_take();
}

/* After a machine track's take: once the player has picked FLEX for it, finish. */
static void pick_tick(void)
{
    struct ctx now;
    uint32_t part = part_at(&arm);
    if (!current(&now) || !same_place(&now, &arm)) { show("TAKE LEFT IN BUFFER"); return; }
    unsigned type = U8(part + P_MACHINE + arm.track);
    if (type != FLEX) { show("TAKE LEFT IN BUFFER"); return; }   /* the player picked another machine */
    if (!modwerk_machine(part, arm.track)) { apply_clip(); save_take(); }
}

/* RESET TRACK: a fresh project's STATIC track, its slots its own, no trigs or locks. */
static void reset_track(void)
{
    struct ctx c;
    if (!current(&c) || c.track != arm.track || !same_place(&c, &arm)) { show("TRACK CHANGED"); return; }
    unsigned t = c.track;
    uint32_t part = part_at(&c);
    if (modwerk_machine(part, t)) { show("PICK STATIC FIRST"); return; }
    if (recording(t)) { show("RECORDER BUSY"); return; }
    c.merged = (uint8_t)(1u << t); c.mutes = U32(MUTES);
    copy(part_copy, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    copy(record_copy, (const volatile uint8_t *)(uintptr_t)record_at(&c), TRK_BYTES);
    unsigned old = part_copy[P_MACHINE + t];
    copy(part_buf, part_copy, PART_BYTES);
    put_track(part_buf, FRESH, t, 0);
    uint8_t *slots = part_buf + P_SLOTS + 5u * t;
    slots[0] = slots[1] = (uint8_t)t; slots[4] = (uint8_t)(0x80u + t);
    paste(&c, t, old);

    for (unsigned i = 0; i < TRK_BYTES; ++i) record_new[i] = 0;
    for (unsigned i = 0x40u; i < 0x48u; ++i) record_new[i] = 0xaau;     /* a fresh pattern's mask 8 */
    record_new[TRK_LEN] = record_copy[TRK_LEN]; record_new[TRK_SCALE] = record_copy[TRK_SCALE];
    record_new[0x53] = 0xffu;
    for (unsigned i = 0; i < 64u * 32u; ++i) record_new[TRK_LOCKS + i] = 0xffu;
    record_new[TRK_BYTES - 1u] = record_copy[TRK_BYTES - 1u];             /* not this track's (the next record) */
    write_record(&c, record_new);
    copy_ctx(&last, &c); undo_ready = 1;
    show("TRACK RESET");
}

static void open_reset(void)
{
    struct ctx c;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING) return;
    if (PICKING) phase = CLOSED;
    if (!current(&c)) { show("AUDIO TRACKS ONLY"); return; }
    copy_ctx(&arm, &c); arm.merged = (uint8_t)(1u << c.track);
    phase = CONFIRM_RESET; message = 0; redraw();
}

static void undo(void)
{
    struct ctx now;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING) return;
    if (PICKING) { show("TAKE LEFT IN BUFFER"); return; }
    if (!undo_ready) { show("NOTHING TO UNDO"); return; }
    if (!current(&now) || !same_place(&now, &last)) { show("UNDO: OPEN ITS PATTERN"); return; }
    unsigned t = last.track;
    uint32_t part = part_at(&last);
    unsigned old = U8(part + P_MACHINE + t);
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    put_track(part_buf, part_copy, t, 1);         /* a Modwerk machine's signature too: the base takes it as a paste */
    paste(&last, t, old);
    write_record(&last, record_copy);
    uint32_t bits = (uint32_t)last.merged << 8;
    uint32_t mutes = (U32(MUTES) & ~bits) | (last.mutes & bits);
    if (U32(MUTES) != mutes) set_mutes(mutes);
    undo_ready = 0;
    show("UNDONE");
}

/* ---- the trig key lamps: while BOUNCE is open or armed, keys 1-8 show the merge (tappable
 * yellow, the active track red, merged tracks green, T8 dark while MASTER TRACK is on). Stock's steady bytes are kept as stock last drew
 * them and put back when the window closes; stock's own drawing comes back on its next pass.
 * Nothing runs while the lamps are stock's. ---- */
static uint8_t lamps_on, lamp_stock[2], lamp_mine[2];

static void lamps(void)
{
    unsigned want = phase == SELECT || phase == WAIT_PLAY || phase == ARMED || phase == RECORDING;
    if (!want && !lamps_on) return;
    unsigned changed = 0;
    call1(LOCK_TAKE, LED_LOCK);
    for (unsigned r = 0; r < 2u; ++r) {
        uint8_t now = U8(LED_STEADY + r), v = 0;
        if (!lamps_on || now != lamp_mine[r]) lamp_stock[r] = now;   /* stock drew since */
        if (want) {
            for (unsigned k = 0; k < 4u; ++k) {
                unsigned t = r * 4u + k;
                if (t == arm.track) v |= (uint8_t)(1u << (2u * k));                              /* the destination: red */
                else if (arm.merged & (1u << t)) v |= (uint8_t)(2u << (2u * k));                 /* merged: green */
                else if (t != 7u || !U8(MASTER_TRACK)) v |= (uint8_t)(3u << (2u * k));          /* tappable: yellow */
            }
            v ^= U8(LED_TIMED + r);     /* a stock flash on these keys must not invert them */
        } else v = lamp_stock[r];
        if (v != now) { U8(LED_STEADY + r) = v; changed = 1; }
        lamp_mine[r] = v;
    }
    if (changed) call0(LED_FLUSH);
    call1(LOCK_GIVE, LED_LOCK);
    lamps_on = (uint8_t)want;
}

/* ---- hooks ---- */
void module_tick(struct modwerk_runtime_api *api)
{
    if (phase == WAIT_PLAY) {
        if (U32(TRANSPORT)) { call3(REC_POST, arm.track, TAKE_WORD, 1); phase = ARMED; redraw(); }
    } else if (phase == ARMED) {
        if (recording(arm.track)) { phase = RECORDING; redraw(); }
    } else if (phase == RECORDING) {
        if (!U32(TRANSPORT)) cancel("STOPPED - NO BOUNCE");
        else if (!recording(arm.track)) finish();
    } else if (PICKING) pick_tick();
    else if (phase == SAVING) saving_tick();
    else if (phase == MESSAGE && !sticky && ++shown_ticks > 90u) close_view();
    lamps();
    /* The readout: phase, merged tracks, transport, the track's recorder, UNDO ready. */
    api->value = (uint32_t)phase << 24 | (uint32_t)arm.merged << 16 | (U32(TRANSPORT) ? 0x200u : 0)
               | (recording(arm.track) ? 0x100u : 0) | undo_ready;
}

int module_key(int code, int pressed)
{
    if (code < 0 || code >= 64) return 0;
    unsigned *consumed = code < 32 ? &consumed_lo : &consumed_hi;
    unsigned bit = 1u << ((unsigned)code & 31u);
    if (!pressed) {
        if (!(*consumed & bit)) return 0;
        *consumed &= ~bit; return 1;
    }
    if (*consumed & bit) return 1;
    if (phase == SAVING) return 0;               /* stock's save owns the screen */
    if (phase == PICK_INFO) {                    /* any key closes the popup; the strip stays until FLEX */
        phase = PICK_FLEX; redraw();
        if (code != K_YES && code != K_NO) return 0;   /* FUNC, SRC ... go on to stock */
    } else if (phase == CLOSED || phase == PICK_FLEX) {    /* PICK FLEX leaves every key to the chooser */
        if (code != K_REC || !held(K_DOWN)) return 0;
        open_select();
    } else if (phase == CONFIRM_RESET) {
        if (code == K_YES) reset_track();
        else if (code == K_NO) close_view();
        else return 0;
    } else if (phase == SELECT) {
        if (code < 8) {
            if ((unsigned)code != arm.track) arm.merged ^= (uint8_t)(1u << code);
            redraw();
        } else if (code == K_YES) start();
        else if (code == K_NO) close_view();
        else { close_view(); return 0; }
    } else if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY) {
        if (code != K_NO) return 0;
        cancel("BOUNCE CANCELLED");
    } else {
        close_view();
        if (code != K_YES && code != K_NO) return 0;
    }
    *consumed |= bit;
    return 1;
}

int module_enc(int encoder, int delta)
{
    (void)encoder; (void)delta;
    return phase == SELECT || phase == CONFIRM_RESET;   /* no stock edit under the open window */
}

/* ---- drawing: frame[x * 8 + 7 - y / 8], bit y % 8 (hello.c) ---- */
static void dot(unsigned char *f, unsigned x, unsigned y, unsigned on)
{
    unsigned char *b = &f[x * 8u + 7u - y / 8u], m = (unsigned char)(1u << (y % 8u));
    *b = on ? (unsigned char)(*b | m) : (unsigned char)(*b & ~m);
}
static void fill(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h, unsigned on)
{ for (unsigned a = x; a < x + w; ++a) for (unsigned b = y; b < y + h; ++b) dot(f, a, b, on); }
static void invert(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h)
{
    for (unsigned a = x; a < x + w; ++a) for (unsigned b = y; b < y + h; ++b)
        f[a * 8u + 7u - b / 8u] ^= (unsigned char)(1u << (b % 8u));
}
static void frame_box(unsigned char *f, unsigned x, unsigned y, unsigned w, unsigned h)
{
    fill(f, x, y, w, 1, 1); fill(f, x, y + h - 1u, w, 1, 1);
    fill(f, x, y, 1, h, 1); fill(f, x + w - 1u, y, 1, h, 1);
}
static void text(unsigned char *f, unsigned x, unsigned top, const char *s)
{
    uint32_t surface[7];
    for (unsigned i = 0; i < 7u; ++i) surface[i] = U32(SURFACE + 4u * i);
    surface[3] = (uint32_t)(uintptr_t)f;
    ((void (*)(uint32_t, void *, int, int, int, const char *))(uintptr_t)TEXT)
        (FONT, surface, (int)x, 59 - (int)top, -1, s);
}
static void number(char *at, unsigned v)
{
    if (v >= 10u) *at++ = (char)('0' + v / 10u);
    *at++ = (char)('0' + v % 10u); *at = 0;
}
static void append(char *at, const char *s)
{
    while (*at) ++at;
    while ((*at++ = *s++)) ;
}

void module_draw(unsigned char *frame)
{
    if (phase == CLOSED || phase == SAVING || !frame) return;
    if (phase == PICK_FLEX) {                      /* a strip, so the chooser stays readable */
        char line[24];
        line[0] = 0; append(line, "BOUNCED: T"); line[10] = (char)('1' + arm.track); line[11] = 0;
        append(line, " PICK FLEX");
        fill(frame, 0, 56, 128, 8, 0);
        text(frame, 2, 57, line);
        invert(frame, 0, 56, 128, 8);
        return;
    }
    if (phase == PICK_INFO) {                      /* a small popup: what to do next, until a key */
        char line[20];
        line[0] = 0; append(line, "CHANGE T"); line[8] = (char)('1' + arm.track); line[9] = 0;
        append(line, " TO FLEX");
        fill(frame, 16, 18, 96, 26, 0);
        frame_box(frame, 16, 18, 96, 26);
        text(frame, 20, 21, "TAKE RECORDED");
        invert(frame, 17, 20, 94, 7);
        text(frame, 20, 32, line);
        return;
    }
    fill(frame, 6, 10, 116, 44, 0);
    frame_box(frame, 6, 10, 116, 44);
    char title[12];
    title[0] = 0; append(title, "BOUNCE T");
    title[8] = (char)('1' + arm.track); title[9] = 0;
    if (phase == CONFIRM_RESET) { title[0] = 0; append(title, "RESET T"); title[7] = (char)('1' + arm.track); title[8] = 0; }
    text(frame, 10, 13, phase == MESSAGE ? "BOUNCE" : title);
    invert(frame, 7, 12, 114, 7);
    if (phase == MESSAGE) {
        text(frame, 10, 27, message ? message : "");
        if (message2) text(frame, 10, 35, message2);
        return;
    }
    if (phase == CONFIRM_RESET) {
        text(frame, 10, 24, "STOCK STATIC TRACK");
        text(frame, 10, 31, "NO TRIGS, NO LOCKS");
        text(frame, 10, 45, "YES: RESET NO: BACK");
        return;
    }
    for (unsigned t = 0; t < 8u; ++t) {
        char label[3];
        label[0] = 'T'; label[1] = (char)('1' + t); label[2] = 0;
        unsigned x = 10u + 14u * t;
        text(frame, x, 22, label);
        if (arm.merged & (1u << t)) invert(frame, x - 1u, 21, 12, 7);
    }
    if (phase == SELECT) {
        char line[24];
        line[0] = 0; append(line, "PASS ");
        unsigned longest, steps = pass_steps(&arm, &longest);
        if (steps) { number(line + 5, steps); append(line, longest ? " (LONGEST)" : " STEPS"); }
        else append(line, "OVER 64 STEPS");
        text(frame, 10, 31, line);
        text(frame, 10, 38, "TRIG 1-8: MERGE");
        text(frame, 10, 45, "YES: REC  NO: CLOSE");
    } else {
        text(frame, 10, 31, phase == WAIT_PLAY ? "PRESS PLAY" : phase == ARMED ? "WAIT" : "RECORDING ONE PASS");
        text(frame, 10, 45, "NO: CANCEL");
    }
}

/* ---- FUNC+PART: the base's Part Edit window (ot_part_menu) ---- */
static const char *const bounce_actions[3] = {"BOUNCE TRACK", "RESET TRACK", "UNDO"};
static void bounce_choose(unsigned action) { if (action == 2u) undo(); else if (action) open_reset(); else open_select(); }
struct modwerk_part_menu bounce_part_menu = {MODWERK_PART_MENU_ABI, "BOUNCE", 3u, bounce_actions, bounce_choose, 0};
