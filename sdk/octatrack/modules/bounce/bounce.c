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
 * Then stock's SAVE THIS RECORDING writes the take as BOUNCES/B-T<track>-<bank><pattern>-<n>.wav
 * in the project folder, and stock's assign loads it into a Flex or a Static slot
 * (BOUNCE TO, PROJ > MODWERK > SETTINGS, or LEFT/RIGHT in the window): the track's own
 * bounce slot again when nothing else uses it, else the first free one. The track then
 * plays that slot, so its recorder buffer is free for the next take; with no slot
 * free, the buffer is assigned to the file, as SAVE ALL RECORDINGS does.
 * CLEAN BOUNCES deletes the project's BOUNCES files that no slot holds.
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
#define REC_LOOP 5
#define REC_FIN 6
#define REC_FOUT 7
#define REC_QREC 9
/* The take's loop point (#2714; the author's unit, 6 December 2026). FIN stays 0, so step 1 keeps its attack; FOUT
 * (raw 1 = 0.063 step, octabam PARAM_PAGES) fades the take's end out; the clip's AMP ATK (raw 1) ramps its first sample in,
 * so a take that starts mid-sound does not click when it starts again, and a rebounce does not record that click.
 * Every take uses SETTINGS > BOUNCE's FADE OUT and CLIP ATTACK, whatever the track's REC SETUP and AMP say. */
static uint8_t fade_out = 1, clip_attack = 1;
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
/* Stock's engine task (priority 1) runs every card job: project and bank saves, WAV saves, slot loads. The UI task,
 * where Bounce runs, outranks it, so a write of Bounce's into the bank or Part RAM, or a call into the file system,
 * could land in the middle of a job and change what it writes: on the author's unit a project save wrote a bank file
 * with one cluster 64 bytes out of place after CLEAN and a rebounce (6 December 2026). So Bounce does neither while a
 * job runs or waits: the engine is idle when it waits on its empty queue (octabam docs/firmware/KERNEL.md: queue
 * +0x0c the waiting task, +0x18/+0x1c head and tail; measured in ot_emu during PROJECT > SAVE). */
#define ENGINE_QUEUE 0x460d17ceu
#define ENGINE_TCB  0x460ddde4u
static int engine_idle(void)
{
    return U32(ENGINE_QUEUE + 0x0cu) == ENGINE_TCB && U32(ENGINE_QUEUE + 0x18u) == U32(ENGINE_QUEUE + 0x1cu);
}
#define SAVE_DONE_B 0x46c8d198u   /* B after the assignment (modes 1, 2), (result): < 0 failed */
#define SAVE_WRITE  0x40024168u   /* (name): the naming keyboard's confirm past its name and overwrite
                                     * checks (SAVE_GO 0x40024288 calls it with SAVE_NAME): builds
                                     * "%s/%s.wav" from the folder SAVE_TO picks and the name, then
                                     * queues the write. The name may hold a '/', which SAVE_GO refuses. */
#define POOL_READY  0x46105408u   /* nonzero once the sample pool is up (the WAV writer's guard) */
/* ---- the take into a slot: stock's assign, which its SAVE AND ASSIGN menu's FLEX and
 * STATIC rows run (0x400240e8, 0x40024098; read from the image, 4 December 2026) ---- */
#define ASSIGN      0x40023f1cu   /* (kind, id, name, keep): writes the slot's path from the name
                                     * ("%s.wav", or "../AUDIO/%s.wav" when SAVE SAMPLES TO is the
                                     * pool), then queues stock's load; its end calls SAVE_DONE_B
                                     * (result). Kind 0 STATIC (id 0-127), 1 FLEX (0-135). It shows
                                     * stock's own "ASSIGNED TO ..." message. */
#define CLEAR_SLOT  0x40025288u   /* (kind, id): stock's CLEAR SLOT: unloads it, empties its record */
#define SLOT_FLEX   0x100b14f0u   /* + 1096 id: a Flex slot's record (128-135 the recorder buffers), its path at +0 */
#define SLOT_STATIC 0x100d5b30u   /* + 1096 id: a Static slot's record */
#define SLOT_RECORD 1096u
#define PATH_MAX_AT 200u          /* where Bounce stops reading a slot's path */
#define FLEX_FREE   0x46c922c4u   /* + 44 id, +8: 1 while the Flex slot is free (stock's own test) */
#define STATIC_FREE 0x46c90a78u   /* + 44 id, +8: 1 while the Static slot is free */
#define SLOTS       128u
#define NO_SLOT     0xffu
#define SAVED_PART_AT 0x9504au    /* bank + this: the saved Parts */
#define LOCK_SAMPLE 31u           /* a step's SAMPLE lock: record + TRK_LOCKS + 32 step + 31 (Pattern Sample Locks) */
/* ---- the card's folders (octabam docs/firmware/STORAGE.md section 1; stock's walker 0x40090a14) ---- */
#define FS_RESOLVE  0x4001aa70u   /* (path, entry): the entry of a path, < 0 none */
#define FS_OPENDIR  0x46c82442u   /* long: (cluster, iterator[3]), a folder's entries */
#define FS_NEXT     0x46c8244eu   /* long: (iterator, entry): 0 an entry, else the end */
#define FS_DELETE   0x46c8241au   /* long: (entry): delete a file (a folder is refused) */
#define FS_OPEN     0x46c8242au   /* long: (path, "r"): a file, > 0 */
#define FS_SIZE     0x46c8241eu   /* long: (file): its length in bytes */
#define FS_READ     0x46c82426u   /* long: (file, to, sectors): the next 512-byte sectors, < 0 failed (stock's copy 0x40016388) */
#define FS_CLOSE    0x46c82422u   /* long: (file) */
#define ENTRY_BYTES 0x140u        /* an entry: its name at +0, the attribute at +0x10d (0x10 a folder), its cluster at +0x11e */
#define E_ATTR      0x10du
#define E_CLUSTER   0x11eu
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
#define K_LEFT 0x34
#define K_RIGHT 0x21
#define TAKE_WORD 0xc010u         /* start, SRC3 (free-loop's take word) */
#define STOP_WORD 0x80u

enum { CLOSED, SELECT, ARMED, RECORDING, MESSAGE, WAIT_PLAY, PICK_FLEX, CONFIRM_RESET, SAVING, PICK_INFO, CLEAN_ASK, CLEANING, SECURE_ASK, SECURING };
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
static uint32_t rec_full;           /* the buffer's length while the take records: the whole buffer */
static uint32_t end_ticks;          /* ticks since the recorder stopped without the take's length */
static uint32_t saved_ticks, prev_done_a, prev_done_b, prev_mode;
static char wav_name[24], wav_base[24], wav_dir[136], wav_path[160];
/* The slot the take goes into, and what UNDO needs to put back there. */
static unsigned default_kind = FLEX, arm_kind = FLEX;   /* BOUNCE TO; the window's choice */
static unsigned load_kind, load_slot = NO_SLOT, load_reused;
static unsigned last_kind, last_slot = NO_SLOT, last_reused, last_prev_project;
static char last_prev[64];                 /* the reused slot's file before, as ASSIGN takes a name */
static const char *fallback;               /* why the take stayed in the buffer */
static volatile int undo_in, undo_loading;
static unsigned undo_ticks;
static uint32_t undo_prev_b;
/* CLEAN BOUNCES */
#define CLEAN_ROOM 64u
static char clean_names[CLEAN_ROOM][32];
static unsigned clean_count, clean_done, clean_failed, clean_more;
static uint8_t entry[ENTRY_BYTES], folder[ENTRY_BYTES];
static uint32_t iterator[3];
static uint8_t sector[512] __attribute__((aligned(16)));
static char path_line[PATH_MAX_AT + 8u];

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

static void call4(uint32_t fn, uint32_t a, uint32_t b, uint32_t c, uint32_t d)
{ ((void (*)(uint32_t, uint32_t, uint32_t, uint32_t))(uintptr_t)fn)(a, b, c, d); }
static int ask2(uint32_t fn, uint32_t a, uint32_t b) { return ((int (*)(uint32_t, uint32_t))(uintptr_t)fn)(a, b); }

/* ---- slots and file names ---- */
static char upper(char c) { return c >= 'a' && c <= 'z' ? (char)(c - 32) : c; }
/* The same name up to its extension, letters in either case. */
static int same_name(const char *a, const char *b)
{
    for (;; ++a, ++b) {
        char x = upper(*a), y = upper(*b);
        if (x == '.') x = 0;
        if (y == '.') y = 0;
        if (x != y) return 0;
        if (!x) return 1;
    }
}
/* A name Bounce writes: B-T<track>-... (0.5.0) or B<track>-... (before), a .wav or its .ot. */
static int bounce_file(const char *n)
{
    unsigned k = n[1] == '-' && upper(n[2]) == 'T' ? 3u : 1u, dots = 0;
    if (upper(n[0]) != 'B' || n[k] < '1' || n[k] > '8' || n[k + 1u] != '-') return 0;
    const char *ext = 0;
    for (const char *c = n; *c; ++c) if (*c == '.') { ext = c + 1; ++dots; }
    if (dots != 1u) return 0;
    if (upper(ext[0]) == 'W' && upper(ext[1]) == 'A' && upper(ext[2]) == 'V' && !ext[3]) return 1;
    return upper(ext[0]) == 'O' && upper(ext[1]) == 'T' && !ext[2];
}
static const char *slot_path(unsigned kind, unsigned id)
{ return (const char *)(uintptr_t)((kind == FLEX ? SLOT_FLEX : SLOT_STATIC) + SLOT_RECORD * id); }
/* A slot's path when it is one of Bounce's files in a BOUNCES folder: its file name, else 0. */
static const char *bounce_in(const char *p)
{
    static const char dir[8] = {'B', 'O', 'U', 'N', 'C', 'E', 'S', '/'};
    unsigned n = 0, last = 0;
    for (; n < PATH_MAX_AT && p[n]; ++n) if (p[n] == '/') last = n + 1u;
    if (!n || n >= PATH_MAX_AT || last < 8u || !bounce_file(p + last)) return 0;
    for (unsigned i = 0; i < 8u; ++i) if (upper(p[last - 8u + i]) != dir[i]) return 0;
    return last == 8u || p[last - 9u] == '/' ? p + last : 0;
}
/* Does anything but `skip`'s track use slot n of this kind: a slot byte in any Part,
 * working or saved, of any bank, or a SAMPLE lock in any pattern? */
static int slot_used(unsigned kind, unsigned n, const struct ctx *skip)
{
    for (unsigned b = 0; b < 16u; ++b) {
        uint32_t bank = BANK0 + b * BANK_STRIDE;
        for (unsigned part = 0; part < 4u; ++part)
            for (unsigned saved = 0; saved < 2u; ++saved) {
                uint32_t at = bank + (saved ? SAVED_PART_AT : PART_AT) + part * PART_BYTES + P_SLOTS + kind;
                for (unsigned t = 0; t < 8u; ++t)
                    if (U8(at + 5u * t) == n && !(skip && bank == skip->bank && part == skip->part && t == skip->track)) return 1;
            }
        for (unsigned p = 0; p < 16u; ++p)
            for (unsigned t = 0; t < 8u; ++t) {
                uint32_t r = bank + p * PAT_BYTES + t * TRK_BYTES + TRK_LOCKS + LOCK_SAMPLE;
                for (unsigned step = 0; step < 64u; ++step) if (U8(r + 32u * step) == n) return 1;
            }
    }
    return 0;
}
/* The slot for the take: the track's own slot of that kind (its Part's slot byte, whichever
 * machine it plays) when it holds a bounce that nothing else uses, else the first free slot,
 * as stock's SAVE AND ASSIGN picks it. A track so keeps one FLEX and one STATIC slot. */
static unsigned pick_slot(unsigned kind, unsigned *reused)
{
    unsigned t = arm.track, n = part_copy[P_SLOTS + 5u * t + kind];
    *reused = 0;
    if (n < SLOTS && bounce_in(slot_path(kind, n)) && !slot_used(kind, n, &arm)) {
        *reused = 1;
        return n;
    }
    for (n = 0; n < SLOTS; ++n)
        if (U32((kind == FLEX ? FLEX_FREE : STATIC_FREE) + 44u * n + 8u) == 1u) return n;
    return NO_SLOT;
}

static void number(char *at, unsigned v);
static void append(char *at, const char *s);
static unsigned sticky;                  /* the message stays until a key */
static void show(const char *text) { message2 = 0; sticky = 0; message = text; phase = MESSAGE; shown_ticks = 0; redraw(); }
/* The take is in the recorder buffer and the track plays it, but no WAV was written (a full
 * card, most likely): it stays until a key, so the player saves it in the Audio Editor. */
/* why: 1 no take in the buffer, 2 no folder, 3 99 names taken, 4 stock's WAV write, 5 stock's save,
 * 6 no answer in 30 s; code: stock's result, negated. Shown so a report can say which. */
static char note2[32];
static void not_saved(unsigned why, int code)
{
    show("NOT SAVED: TAKE IN BUFFER");
    note2[0] = 0; append(note2, "SAVE IT IN AED  E"); number(note2 + 17, why);
    if (code < 0) { append(note2, "/"); unsigned n = 0; while (note2[n]) ++n; number(note2 + n, (unsigned)-code); }
    message2 = note2; sticky = 1;
}
static void close_view(void) { phase = CLOSED; message = 0; redraw(); }

/* ---- arm, cancel, finish, undo ---- */
static void open_select(void)
{
    struct ctx c;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING) return;
    if (PICKING) phase = CLOSED;   /* the take stays in the recorder buffer, nothing else changed */
    if (!current(&c)) { show("AUDIO TRACKS ONLY"); return; }
    copy_ctx(&arm, &c); arm.merged = (uint8_t)(1u << c.track);
    arm_kind = default_kind;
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
    if (undo_loading) { show("UNDO STILL LOADING"); return; }
    uint32_t part = part_at(&arm);
    arm.mutes = U32(MUTES);            /* the cue bits, put back after the take; UNDO's copy waits for the take */
    copy(rec_copy, (const volatile uint8_t *)(uintptr_t)(part + P_REC + 12u * t), 12u);

    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    uint8_t *r = part_buf + P_REC + 12u * t;
    r[REC_INAB] = 0; r[REC_INCD] = 0; r[REC_RLEN] = (uint8_t)(steps - 1u);
    r[REC_SRC3] = (uint8_t)(merge ? SRC3_CUE : t + 1u); r[REC_QREC] = QREC_PLEN;
    r[REC_LOOP] = 0;                 /* one pass, whatever the setup says; rec_copy puts LOOP back */
    r[REC_FIN] = 0; r[REC_FOUT] = fade_out;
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
    last_slot = NO_SLOT;              /* set once the take is in a slot */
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
    pages[AMP_AT] = clip_attack;                             /* ATK */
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

/* The WAV. Bounce names it B-T<track>-<bank><pattern>-<n>, the first n from 1 to 99
 * whose file is not in <project>/BOUNCES (nothing is overwritten), and stock writes
 * it and its .ot there, whatever SAVE SAMPLES TO says. wav_saved() comes after the
 * WAV; the tick then has stock's assign load it into the slot (load_slot), and stock
 * calls saved(); the track then plays that slot. With no slot, or when the load
 * fails (Flex memory full), the buffer is assigned to the file instead, as SAVE ALL
 * RECORDINGS does, and the track plays the buffer. A project SAVE keeps the path. */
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
 * the pool), so it is set for those calls only, and put back at once. */
static void with_folder(uint32_t fn, uint32_t arg)
{
    uint32_t save_to = U32(SAVE_TO);
    U32(SAVE_TO) = wav_in_project;
    call1(fn, arg);
    U32(SAVE_TO) = save_to;
}
static void assign(unsigned kind, unsigned id, const char *name, unsigned in_project)
{
    uint32_t save_to = U32(SAVE_TO);
    U32(SAVE_TO) = in_project;
    call4(ASSIGN, kind, id, (uint32_t)(uintptr_t)name, 0);
    U32(SAVE_TO) = save_to;
}
static void save_take(void)
{
    unsigned t = arm.track, bank = (arm.bank - BANK0) / BANK_STRIDE, pattern = arm.pattern + 1u;
    if (!U32(POOL_READY) || (int32_t)U32(SLOT_STATE + 44u * (128u + t) + 16u) <= 0) { not_saved(1, 0); return; }
    printf_fn pf = (printf_fn)(uintptr_t)SPRINTF;
    wav_base[0] = 0; append(wav_base, "B-T");
    wav_base[3] = (char)('1' + t); wav_base[4] = '-'; wav_base[5] = (char)('A' + bank);
    wav_base[6] = (char)('0' + pattern / 10u); wav_base[7] = (char)('0' + pattern % 10u); wav_base[8] = 0;
    int (*exists)(const char *) = (int (*)(const char *))(uintptr_t)U32(FILE_EXISTS);
    int (*mkdir)(const char *) = (int (*)(const char *))(uintptr_t)U32(FS_MKDIR);
    /* Always <project>/BOUNCES, whatever SAVE SAMPLES TO says; a project without a
     * folder of its own (never saved) gets <set>/AUDIO/BOUNCES. */
    unsigned in_project = ((int (*)(void))(uintptr_t)PROJ_DIR_OK)() != 0;
    wav_in_project = in_project;
    if (in_project) pf(wav_dir, "%s/BOUNCES", ((const char *(*)(int, int))(uintptr_t)PROJ_DIR)(0, 0));
    else pf(wav_dir, "%s/AUDIO/BOUNCES", (const char *)(uintptr_t)SET_DIR);
    if (!exists || !mkdir || (!exists(wav_dir) && mkdir(wav_dir) < 0)) { not_saved(2, 0); return; }
    for (int k = 1; k <= 99; ++k) {
        pf(wav_name, "%s-%d", wav_base, k);
        pf(wav_path, "%s/%s.wav", wav_dir, wav_name);
        if (!exists(wav_path)) break;
        if (k == 99) { not_saved(3, 0); return; }
    }
    pf((char *)(uintptr_t)SAVE_NAME, "BOUNCES/%s", wav_name);
    U32(SAVE_KIND) = 1; U32(SAVE_OBJ) = 128u + t;
    prev_mode = U32(SAVE_MODE); prev_done_a = U32(SAVE_DONE_A); prev_done_b = U32(SAVE_DONE_B);
    U32(SAVE_MODE) = 0; U32(SAVE_DONE_A) = (uint32_t)(uintptr_t)wav_saved; U32(SAVE_DONE_B) = (uint32_t)(uintptr_t)saved;
    saved_in = 0; wav_in = 0; assigning = 0; saved_ticks = 0; fallback = 0; load_slot = NO_SLOT; phase = SAVING; redraw();
    with_folder(SAVE_WRITE, SAVE_NAME);
}
/* The buffer keeps the take (no slot, or its load failed): it is assigned to the file. */
static void keep_in_buffer(const char *why)
{
    fallback = why; assigning = 2; saved_in = 0; saved_ticks = 0;
    with_folder(SAVE_ASSIGN, 0);
}
/* The WAV is on the card: load it into a slot of arm_kind. */
static void load_take(void)
{
    unsigned reused, n = pick_slot(arm_kind, &reused);
    if (n == NO_SLOT) { keep_in_buffer(arm_kind == FLEX ? "NO FREE FLEX SLOT" : "NO FREE STATIC SLOT"); return; }
    if (reused) {                         /* UNDO loads the file it held before again */
        const char *p = slot_path(arm_kind, n);
        unsigned pool = p[0] == '.' && p[1] == '.' && p[2] == '/', i = 0;
        if (pool) p += 9;                 /* "../AUDIO/" */
        for (; i < sizeof last_prev - 1u && p[i] && !(p[i] == '.' && upper(p[i + 1u]) == 'W'); ++i) last_prev[i] = p[i];
        last_prev[i] = 0; last_prev_project = !pool;
    }
    load_kind = arm_kind; load_slot = n; load_reused = reused;
    assigning = 1; saved_in = 0; saved_ticks = 0;
    assign(load_kind, n, (const char *)(uintptr_t)SAVE_NAME, wav_in_project);
}
/* The take is in slot load_slot: the track plays it, while it still plays its buffer
 * in the take's bank and Part (else the player changed it, and it stays as they set it). */
static void play_slot(void)
{
    unsigned t = arm.track, n = load_slot, kind = load_kind;
    uint32_t part = part_at(&arm);
    last_kind = kind; last_slot = n; last_reused = load_reused;
    if (U32(BANK_PTR) != arm.bank || (U8(CUR_PART) & 3u) != arm.part
        || U8(part + P_MACHINE + t) != FLEX || U8(part + P_SLOTS + 5u * t + FLEX) != 0x80u + t) return;
    copy(part_buf, (const volatile uint8_t *)(uintptr_t)part, PART_BYTES);
    part_buf[P_SLOTS + 5u * t + kind] = (uint8_t)n;
    if (kind == STATIC) {                 /* the clip's FLEX pages, on STATIC's (the same layout) */
        part_buf[P_MACHINE + t] = STATIC;
        uint8_t was = part_copy[P_SLOTS + 5u * t + FLEX];   /* the track keeps its FLEX slot for the next FLEX bounce */
        if (was < SLOTS) part_buf[P_SLOTS + 5u * t + FLEX] = was;
        for (unsigned k = 0; k < 6u; ++k) {
            part_buf[P_SRC + 30u * t + k] = part_buf[P_SRC + 30u * t + 6u + k];
            part_buf[P_SETUP + 30u * t + k] = part_buf[P_SETUP + 30u * t + 6u + k];
        }
    }
    paste(&arm, t, FLEX);
}
/* Once a tick while SAVING: stock's answer, or none (a failed write shows
 * stock's own error and never calls back). */
static void saving_tick(void)
{
    if (saved_in && assigning == 1) {
        if (saved_result < 0) {           /* the slot did not load: free it, and keep the buffer */
            call2(CLEAR_SLOT, load_kind, load_slot);
            if (load_reused) { last_kind = load_kind; last_slot = load_slot; last_reused = 1; }
            load_slot = NO_SLOT;
            keep_in_buffer(load_kind == FLEX ? "FLEX MEMORY FULL?" : "STATIC LOAD FAILED");
            return;
        }
        save_done_restore();
        play_slot();
        show("BOUNCED, SAVED AS"); message2 = wav_name;
    } else if (saved_in) {
        save_done_restore();
        if (saved_result < 0) not_saved(5, saved_result);
        else if (fallback) { show(fallback); message2 = "TAKE PLAYS FROM BUFFER"; sticky = 1; }
        else { show("BOUNCED, SAVED AS"); message2 = wav_name; }
    } else if (wav_in && !assigning) {      /* the WAV is written: load it into a slot */
        if (wav_result < 0) { save_done_restore(); not_saved(4, wav_result); }
        else load_take();
    } else if (++saved_ticks > 1800u) { save_done_restore(); not_saved(6, 0); }   /* 30 s: a full card, stock's own error shown */
}

static void finish(void)
{
    struct ctx now;
    unsigned t = arm.track;
    if (!current(&now) || !same_place(&now, &arm)) { cancel("PATTERN CHANGED"); return; }
    if (!U32(LIMIT + 4u * t)) {               /* stock may write the length a moment after the recorder stops */
        if (++end_ticks < 30u) return;
        cancel("TAKE INCOMPLETE"); return;
    }
    /* A re-arm can leave LIMIT set before the take ends, and the buffer keeps the
     * whole buffer's length until stock writes the take's: saved then, the WAV
     * writer fails (E4/51). A take as long as the whole buffer goes on after 2 s. */
    if (U32(SLOT_STATE + 44u * (128u + t) + 16u) == rec_full && ++end_ticks < 120u) return;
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
    copy_ctx(&last, &c); last_slot = NO_SLOT; undo_ready = 1;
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

/* ---- CLEAN BOUNCES: the project's BOUNCES files that no slot holds, deleted after YES ---- */
static const char *name_of(const char *p) { const char *b = p; for (; *p; ++p) if (*p == '/') b = p + 1; return b; }
/* Does a slot (or a recorder buffer) hold this file, or does UNDO need it? */
static int kept(const char *name)
{
    for (unsigned id = 0; id < 136u; ++id) { const char *b = bounce_in(slot_path(FLEX, id)); if (b && same_name(b, name)) return 1; }
    for (unsigned id = 0; id < SLOTS; ++id) { const char *b = bounce_in(slot_path(STATIC, id)); if (b && same_name(b, name)) return 1; }
    return undo_ready && last_slot != NO_SLOT && last_reused && same_name(name_of(last_prev), name);
}
/* A line of the saved project: PATH= one of the files to delete keeps it. */
static void saved_line(const char *l)
{
    if (l[0] != 'P' || l[1] != 'A' || l[2] != 'T' || l[3] != 'H' || l[4] != '=') return;
    const char *b = bounce_in(l + 5);
    for (unsigned i = 0; b && i < clean_count; )
        if (same_name(clean_names[i], b)) {
            --clean_count;
            for (unsigned k = 0; k < 32u; ++k) clean_names[i][k] = clean_names[clean_count][k];
        } else ++i;
}
/* The files the saved project (project.strd, stock's copy of project.work at SAVE) names stay. */
static int keep_saved(void)
{
    ((printf_fn)(uintptr_t)SPRINTF)(wav_path, "%s/project.strd", ((const char *(*)(int, int))(uintptr_t)PROJ_DIR)(0, 0));
    int (*exists)(const char *) = (int (*)(const char *))(uintptr_t)U32(FILE_EXISTS);
    if (!exists || !exists(wav_path)) return 1;      /* never saved: only the slots count */
    int file = ((int (*)(const char *, const char *))(uintptr_t)U32(FS_OPEN))(wav_path, "r");
    if (file <= 0) return 0;
    int size = ((int (*)(int))(uintptr_t)U32(FS_SIZE))(file), ok = size >= 0;
    unsigned len = 0;
    for (int at = 0; ok && at < size; at += 512) {
        if (((int (*)(int, void *, int))(uintptr_t)U32(FS_READ))(file, sector, 1) < 0) { ok = 0; break; }
        unsigned n = size - at < 512 ? (unsigned)(size - at) : 512u;
        for (unsigned i = 0; i < n; ++i) {
            char c = (char)sector[i];
            if (c == '\n' || c == '\r') { path_line[len] = 0; saved_line(path_line); len = 0; }
            else if (len < sizeof path_line - 1u) path_line[len++] = c;
        }
    }
    path_line[len] = 0; saved_line(path_line);
    ((void (*)(int))(uintptr_t)U32(FS_CLOSE))(file);
    return ok;
}
static void open_clean(void)
{
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING || phase == CLEANING || undo_loading) return;
    if (PICKING) phase = CLOSED;
    /* A project with a folder of its own: a never-saved one bounces into the set's
     * AUDIO/BOUNCES, which other projects share, and CLEAN never goes there. */
    if (!((int (*)(void))(uintptr_t)PROJ_DIR_OK)()) { show("SAVE THE PROJECT FIRST"); return; }
    ((printf_fn)(uintptr_t)SPRINTF)(wav_dir, "%s/BOUNCES", ((const char *(*)(int, int))(uintptr_t)PROJ_DIR)(0, 0));
    clean_count = 0; clean_more = 0;
    if (ask2(FS_RESOLVE, (uint32_t)(uintptr_t)wav_dir, (uint32_t)(uintptr_t)folder) < 0 || !(folder[E_ATTR] & 0x10u)) {
        show("NO BOUNCES FOLDER"); return;
    }
    uint32_t cluster = (uint32_t)folder[E_CLUSTER] << 24 | (uint32_t)folder[E_CLUSTER + 1u] << 16
                     | (uint32_t)folder[E_CLUSTER + 2u] << 8 | folder[E_CLUSTER + 3u];
    call2(U32(FS_OPENDIR), cluster, (uint32_t)(uintptr_t)iterator);
    while (ask2(U32(FS_NEXT), (uint32_t)(uintptr_t)iterator, (uint32_t)(uintptr_t)entry) == 0) {
        const char *n = (const char *)entry;
        unsigned len = 0;
        while (len < 32u && n[len]) ++len;
        if ((entry[E_ATTR] & 0x10u) || len >= 32u || !bounce_file(n) || kept(n)) continue;
        if (clean_count == CLEAN_ROOM) { clean_more = 1; break; }
        for (unsigned i = 0; i <= len; ++i) clean_names[clean_count][i] = n[i];
        ++clean_count;
    }
    if (clean_count && !keep_saved()) { show("SAVED PROJECT UNREADABLE"); message2 = "NOTHING DELETED"; return; }
    if (!clean_count) { show("NOTHING TO CLEAN"); message2 = "EVERY BOUNCE IS IN USE"; return; }
    phase = CLEAN_ASK; message = 0; redraw();
}
/* One file a tick, so the screen moves on while the card works. */
static void clean_tick(void)
{
    unsigned i = clean_done + clean_failed;
    if (i >= clean_count) {
        note[0] = 0; append(note, "DELETED "); number(note + 8, clean_done); append(note, clean_done == 1u ? " FILE" : " FILES");
        show(note);
        message2 = clean_failed ? "SOME COULD NOT BE DELETED" : clean_more ? "MORE LEFT: CLEAN AGAIN" : 0;
        sticky = clean_failed || clean_more;
        return;
    }
    ((printf_fn)(uintptr_t)SPRINTF)(wav_path, "%s/%s", wav_dir, clean_names[i]);
    if (ask2(FS_RESOLVE, (uint32_t)(uintptr_t)wav_path, (uint32_t)(uintptr_t)entry) >= 0 && !(entry[E_ATTR] & 0x10u)
        && ((int (*)(void *))(uintptr_t)U32(FS_DELETE))(entry) >= 0) ++clean_done;
    else ++clean_failed;
    redraw();
}

/* ---- SECURE BOUNCES: a track that 0.4.0 left on a recorder buffer (FLEX slot 0x80+r,
 * the buffer assigned to a Bounce WAV) shares that buffer with every bank and Part that
 * points there, and the next recording into it changes them all. This loads each such
 * WAV into a Flex slot (one already holding it, else the first free) and points the
 * current bank's Parts, working and saved, at the slot. One bank at a time: only the
 * current bank's Parts go through stock's paste and its battery-backed copy. ---- */
#define CS1_SAVED_PARTS 0x100ab196u   /* the current bank's saved Parts, battery-backed (PARTS.md) */
static uint8_t secure_mask, secure_slot, secure_fresh;
static unsigned secure_takes, secure_tracks, secure_done, secure_ticks;
static volatile int secure_in, secure_result;
static uint32_t secure_prev_b;
static char secure_name[72];
static void secure_loaded(int result) { secure_result = result; secure_in = 1; }
static unsigned secure_users(unsigned r, int write, unsigned slot)
{
    uint32_t bank = U32(BANK_PTR);
    unsigned n = 0, cur = U8(CUR_PART) & 3u;
    for (unsigned p = 0; p < 4u; ++p) {
        uint32_t work = bank + PART_AT + p * PART_BYTES, kept_at = bank + SAVED_PART_AT + p * PART_BYTES;
        unsigned changed = 0;
        for (unsigned t = 0; t < 8u; ++t) {
            unsigned at = P_SLOTS + 5u * t + FLEX;
            if (U8(kept_at + at) == 0x80u + r) {
                ++n;
                if (write) { uint8_t v = (uint8_t)slot; write_span(kept_at + at, CS1_SAVED_PARTS + p * PART_BYTES + at, &v, 1); }
            }
            if (U8(work + at) != 0x80u + r) continue;
            ++n;
            if (!write) continue;
            if (!changed) copy(part_buf, (const volatile uint8_t *)(uintptr_t)work, PART_BYTES);
            part_buf[at] = (uint8_t)slot; changed |= 1u << t;
        }
        if (!changed) continue;
        call2(PART_PASTE, (uint32_t)(uintptr_t)part_buf, p);
        if (p == cur && !U8(LOADING))
            for (unsigned t = 0; t < 8u; ++t) if (changed >> t & 1u) call3(RELOAD_PARAMS, U8(BANK_INDEX), p, t);
    }
    return n;
}
static int same_path(const char *a, const char *b)
{
    for (unsigned i = 0; i < PATH_MAX_AT; ++i) {
        if (upper(a[i]) != upper(b[i])) return 0;
        if (!a[i]) return 1;
    }
    return 0;
}
static void open_secure(void)
{
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING || phase == CLEANING
        || phase == SECURING || undo_loading) return;
    if (PICKING) phase = CLOSED;
    struct ctx now;
    if (!current(&now)) { show("OPEN AN AUDIO TRACK"); return; }
    secure_mask = 0; secure_takes = secure_tracks = 0;
    for (unsigned r = 0; r < 8u; ++r) {
        if (!bounce_in(slot_path(FLEX, 128u + r))) continue;
        unsigned users = secure_users(r, 0, 0);
        if (!users) continue;
        secure_mask |= (uint8_t)(1u << r); ++secure_takes; secure_tracks += users;
    }
    if (!secure_takes) { show("NOTHING TO SECURE"); message2 = "NO BOUNCE IN A BUFFER"; return; }
    phase = SECURE_ASK; message = 0; redraw();
}
static void secure_finish(const char *why)
{
    if (why) { show(why); message2 = secure_done ? "SOME TAKES SECURED" : "NOTHING CHANGED"; sticky = 1; return; }
    note[0] = 0; append(note, "SECURED "); number(note + 8, secure_done); append(note, secure_done == 1u ? " TAKE" : " TAKES");
    show(note); message2 = "SAVE THE PROJECT"; sticky = 1;
}
/* Once a tick while SECURING: one take at a time, each waiting for stock's load. */
static void secure_tick(void)
{
    if (secure_slot != NO_SLOT) {                     /* a load is under way */
        if (!secure_in && ++secure_ticks <= 1800u) return;
        if (U32(SAVE_DONE_B) == (uint32_t)(uintptr_t)secure_loaded) U32(SAVE_DONE_B) = secure_prev_b;
        unsigned r = 0;
        while (!(secure_mask >> r & 1u)) ++r;
        if (!secure_in || secure_result < 0) {
            if (secure_fresh) call2(CLEAR_SLOT, FLEX, secure_slot);
            secure_slot = NO_SLOT;
            secure_finish("FLEX MEMORY FULL?");
            return;
        }
        secure_users(r, 1, secure_slot);
        secure_mask &= (uint8_t)~(1u << r); ++secure_done; secure_slot = NO_SLOT; redraw();
        return;
    }
    if (!secure_mask) { secure_finish(0); return; }
    unsigned r = 0;
    while (!(secure_mask >> r & 1u)) ++r;
    const char *path = slot_path(FLEX, 128u + r);
    for (unsigned n = 0; n < SLOTS; ++n)              /* a slot that holds the file already */
        if (U32(FLEX_FREE + 44u * n + 8u) != 1u && same_path(slot_path(FLEX, n), path)) {
            secure_users(r, 1, n);
            secure_mask &= (uint8_t)~(1u << r); ++secure_done; redraw();
            return;
        }
    unsigned n = 0;
    while (n < SLOTS && U32(FLEX_FREE + 44u * n + 8u) != 1u) ++n;
    if (n == SLOTS) { secure_finish("NO FREE FLEX SLOT"); return; }
    unsigned pool = path[0] == '.' && path[1] == '.' && path[2] == '/', i = 0;
    if (pool) path += 9;                              /* "../AUDIO/" */
    for (; i < sizeof secure_name - 1u && path[i] && !(path[i] == '.' && upper(path[i + 1u]) == 'W'); ++i) secure_name[i] = path[i];
    secure_name[i] = 0;
    secure_slot = (uint8_t)n; secure_fresh = 1; secure_in = 0; secure_ticks = 0;
    secure_prev_b = U32(SAVE_DONE_B);
    U32(SAVE_DONE_B) = (uint32_t)(uintptr_t)secure_loaded;
    assign(FLEX, n, secure_name, !pool);
}

static void undo_loaded(int result) { (void)result; undo_in = 1; }
static void undo(void)
{
    struct ctx now;
    if (phase == ARMED || phase == RECORDING || phase == WAIT_PLAY || phase == SAVING || undo_loading) return;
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
    if (last_slot != NO_SLOT) {
        if (last_reused && last_prev[0]) {   /* the slot held the track's earlier bounce: load it again */
            undo_prev_b = U32(SAVE_DONE_B); undo_in = 0; undo_loading = 1; undo_ticks = 0;
            U32(SAVE_DONE_B) = (uint32_t)(uintptr_t)undo_loaded;
            assign(last_kind, last_slot, last_prev, last_prev_project);
        } else call2(CLEAR_SLOT, last_kind, last_slot);   /* empty before the bounce: empty again. Not only when nothing
                                                        * points at it: Parts point at their default slots anyway, and a
                                                        * machine track (FM Synth) on FLEX's slot would play the take beside
                                                        * its own sound (seen on a MKII, 7 December 2026) */
        last_slot = NO_SLOT;
    }
    show("UNDONE");
}

/* ---- the trig key lamps: while BOUNCE is open or armed, keys 1-8 show the merge (tappable
 * yellow, the active track red, merged tracks green, T8 dark while MASTER TRACK is on) and
 * keys 9-16 are dark, so CHROMATIC's keyboard does not mix with them.
 * The panel shows STEADY ^ TIMED. Stock repaints STEADY on every step (CHROMATIC sets it all
 * lit), so Bounce leaves STEADY to stock and writes TIMED = wanted ^ STEADY with the keys'
 * countdowns at 0, which the 120 Hz countdown never clears: the keys stay right between
 * Bounce's ticks while STEADY holds still. Stock's TIMED bytes and countdowns come back on
 * close. Nothing runs while the lamps are stock's. ---- */
#define LED_COUNT 0x460ba9ccu      /* set_led's per-id countdowns, a long each */
/* Each LED id also has a brightness level (0-15), which the panel applies over the bitmap:
 * CHROMATIC draws its keyboard by setting trig LED levels to 0, so a lamp Bounce lights there
 * stays dark (seen on a MKII, 7 December 2026). While the lamps are Bounce's, ids 0-15 get
 * level 15; any other level stock sets meanwhile is kept and comes back on close. */
#define LED_LEVEL     0x400b9714u  /* the panel's level for each LED id, a byte each */
#define LED_SET_LEVEL 0x400135b0u  /* (id, level): sets and sends one LED's level */
static uint8_t lamps_on, lamp_timed[4], lamp_level[16];

static void lamp_levels(unsigned want)
{
    for (unsigned id = 0; id < 16u; ++id) {
        uint8_t now = U8(LED_LEVEL + id);
        if (want) {
            if (now == 15u) continue;
            lamp_level[id] = now;                       /* stock's level, for the close */
            call2(LED_SET_LEVEL, id, 15);
        } else if (now != lamp_level[id]) call2(LED_SET_LEVEL, id, lamp_level[id]);
    }
}

static void lamps(void)
{
    unsigned want = phase == SELECT || phase == WAIT_PLAY || phase == ARMED || phase == RECORDING;
    if (!want && !lamps_on) return;
    unsigned changed = 0;
    call1(LOCK_TAKE, LED_LOCK);
    if (want && !lamps_on) {
        for (unsigned id = 0; id < 16u; ++id) lamp_level[id] = 15;
        for (unsigned r = 0; r < 4u; ++r) lamp_timed[r] = U8(LED_TIMED + r);
        for (unsigned id = 0; id < 32u; ++id) U32(LED_COUNT + 4u * id) = 0;   /* no flash ends on these keys */
    }
    for (unsigned r = 0; r < 4u; ++r) {
        uint8_t v = lamp_timed[r];
        if (want) {
            v = 0;                       /* keys 9-16 dark, as while a scene key is held */
            if (r < 2u) for (unsigned k = 0; k < 4u; ++k) {
                unsigned t = r * 4u + k;
                if (t == arm.track) v |= (uint8_t)(1u << (2u * k));                              /* the destination: red */
                else if (arm.merged & (1u << t)) v |= (uint8_t)(2u << (2u * k));                 /* merged: green */
                else if (t != 7u || !U8(MASTER_TRACK)) v |= (uint8_t)(3u << (2u * k));          /* tappable: yellow */
            }
            v ^= U8(LED_STEADY + r);
        }
        if (v != U8(LED_TIMED + r)) { U8(LED_TIMED + r) = v; changed = 1; }
    }
    if (want) for (unsigned id = 0; id < 32u; ++id) U32(LED_COUNT + 4u * id) = 0;
    if (changed) call0(LED_FLUSH);
    call1(LOCK_GIVE, LED_LOCK);
    lamp_levels(want);                   /* outside the LED lock: the level call sends on its own */
    lamps_on = (uint8_t)want;
}

/* ---- hooks ---- */
void module_tick(struct modwerk_runtime_api *api)
{
    unsigned idle = engine_idle();       /* nothing below writes the project or the card while stock's engine works */
    if (phase == WAIT_PLAY) {
        if (U32(TRANSPORT)) { call3(REC_POST, arm.track, TAKE_WORD, 1); phase = ARMED; redraw(); }
    } else if (!idle) {
    } else if (phase == ARMED) {
        if (recording(arm.track)) { phase = RECORDING; end_ticks = 0; rec_full = 0; redraw(); }
    } else if (phase == RECORDING) {
        rec_full = U32(SLOT_STATE + 44u * (128u + arm.track) + 16u);
        if (!U32(TRANSPORT)) cancel("STOPPED - NO BOUNCE");
        else if (!recording(arm.track)) finish();
    } else if (PICKING) pick_tick();
    else if (phase == SAVING) saving_tick();
    else if (phase == CLEANING) clean_tick();
    else if (phase == SECURING) secure_tick();
    if (idle && undo_loading && (undo_in || ++undo_ticks > 1800u)) {   /* stock's load for UNDO is over (or 30 s): its callback back */
        if (U32(SAVE_DONE_B) == (uint32_t)(uintptr_t)undo_loaded) U32(SAVE_DONE_B) = undo_prev_b;
        undo_loading = 0;
    }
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
    if (!engine_idle()) {                        /* stock is saving or loading: no change to the project now */
        if ((phase == SELECT || phase == CONFIRM_RESET) && code == K_YES) { show("CARD BUSY: TRY AGAIN"); *consumed |= bit; return 1; }
        if ((phase == ARMED || phase == RECORDING || phase == WAIT_PLAY) && code == K_NO) { *consumed |= bit; return 1; }   /* NO again once it is done */
    }
    if (phase == PICK_INFO) {                    /* any key closes the popup; the strip stays until FLEX */
        phase = PICK_FLEX; redraw();
        if (code != K_YES && code != K_NO) return 0;   /* FUNC, SRC ... go on to stock */
    } else if (phase == CLOSED || phase == PICK_FLEX) {    /* PICK FLEX leaves every key to the chooser */
        if (code != K_REC || !held(K_DOWN)) return 0;
        open_select();
    } else if (phase == CLEAN_ASK) {
        if (code == K_YES) { clean_done = clean_failed = 0; phase = CLEANING; redraw(); }
        else if (code == K_NO) close_view();
        else { close_view(); return 0; }
    } else if (phase == SECURE_ASK) {
        if (code == K_YES) { secure_done = 0; secure_slot = NO_SLOT; phase = SECURING; redraw(); }
        else if (code == K_NO) close_view();
        else { close_view(); return 0; }
    } else if (phase == CLEANING || phase == SECURING) {
        return 0;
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
        else if (code == K_LEFT || code == K_RIGHT) { arm_kind = arm_kind == FLEX ? STATIC : FLEX; redraw(); }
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
    return phase == SELECT || phase == CONFIRM_RESET || phase == CLEAN_ASK || phase == SECURE_ASK;   /* no stock edit under the open window */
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
        char line[32];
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
    text(frame, 10, 13, phase == MESSAGE ? "BOUNCE" : phase == CLEAN_ASK || phase == CLEANING ? "CLEAN BOUNCES"
         : phase == SECURE_ASK || phase == SECURING ? "SECURE BOUNCES" : title);
    invert(frame, 7, 12, 114, 7);
    if (phase == MESSAGE) {
        text(frame, 10, 27, message ? message : "");
        if (message2) text(frame, 10, 35, message2);
        return;
    }
    if (phase == CLEAN_ASK || phase == CLEANING) {
        char line[32];
        line[0] = 0;
        if (phase == CLEANING) { append(line, "DELETING "); number(line + 9, clean_done + clean_failed + 1u); append(line, " OF "); }
        else append(line, "DELETE ");
        { unsigned at = 0; while (line[at]) ++at; number(line + at, clean_count); }
        append(line, clean_more ? "+ FILES" : clean_count == 1u ? " FILE" : " FILES");
        text(frame, 10, 24, line);
        text(frame, 10, 31, "THE PROJECT DOES NOT USE");
        if (phase == CLEAN_ASK) text(frame, 10, 45, "YES: DELETE NO: KEEP");
        return;
    }
    if (phase == SECURE_ASK || phase == SECURING) {
        char line[32];
        line[0] = 0;
        if (phase == SECURING) { append(line, "LOADING "); number(line + 8, secure_done + 1u); append(line, " OF "); }
        { unsigned at = 0; while (line[at]) ++at; number(line + at, secure_takes); }
        if (phase == SECURE_ASK) append(line, secure_takes == 1u ? " TAKE IN A BUFFER" : " TAKES IN BUFFERS");
        text(frame, 10, 24, line);
        line[0] = 0; number(line, secure_tracks); append(line, " USES IN THIS BANK");
        text(frame, 10, 31, line);
        if (phase == SECURE_ASK) text(frame, 10, 45, "YES: TO FLEX NO: KEEP");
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
        char line[32];
        line[0] = 0; append(line, "PASS ");
        unsigned longest, steps = pass_steps(&arm, &longest);
        if (steps) { number(line + 5, steps); append(line, longest ? " (LONGEST)" : " STEPS"); }
        else append(line, "OVER 64 STEPS");
        text(frame, 10, 31, line);
        text(frame, 10, 38, arm_kind == FLEX ? "TRIG:MERGE <>:FLEX" : "TRIG:MERGE <>:STATIC");
        text(frame, 10, 45, "YES: REC  NO: CLOSE");
    } else {
        text(frame, 10, 31, phase == WAIT_PLAY ? "PRESS PLAY" : phase == ARMED ? "WAIT" : "RECORDING ONE PASS");
        text(frame, 10, 45, "NO: CANCEL");
    }
}

/* ---- FUNC+PART: the base's Part Edit window (ot_part_menu) ---- */
static const char *const bounce_actions[5] = {"BOUNCE TRACK", "RESET TRACK", "UNDO", "CLEAN BOUNCES", "SECURE BOUNCES"};
static void bounce_choose(unsigned action)
{
    if (phase == SECURING || phase == CLEANING) return;   /* one card job at a time: it finishes first */
    if ((action == 2u || action == 3u) && !engine_idle()) { show("CARD BUSY: TRY AGAIN"); return; }
    if (action == 4u) open_secure(); else if (action == 3u) open_clean(); else if (action == 2u) undo(); else if (action) open_reset(); else open_select();
}
struct modwerk_part_menu bounce_part_menu = {MODWERK_PART_MENU_ABI, "BOUNCE", 5u, bounce_actions, bounce_choose, 0};

/* ---- PROJ > MODWERK > SETTINGS > BOUNCE (ot_settings, a grouped record): where a take goes by
 * default and its fades. The saved word: bits 0-1 BOUNCE TO, 2-3 CLIP ATTACK, 4-5 FADE OUT, each a
 * choice index; 0 is every row's first choice, so a new unit (word 0) has FLEX, ATK 1 and
 * the shortest fade-out. ---- */
enum { SET_TO, SET_ATK, SET_FOUT, SET_ROWS };
static const char *const row_names[SET_ROWS] = {"BOUNCE TO", "CLIP ATTACK", "FADE OUT"};
static const char *const to_names[2] = {"FLEX", "STATIC"};
static const char *const atk_names[2] = {"ON", "OFF"};
static const char *const fout_names[3] = {"0.063", "0.125", "OFF"};
static const char *const *const row_choices[SET_ROWS] = {to_names, atk_names, fout_names};
static const unsigned row_counts[SET_ROWS] = {2u, 2u, 3u};
static const uint8_t ATK_RAW[2] = {1, 0}, FOUT_RAW[3] = {1, 2, 0};   /* AMP ATK 1 or 0; recorder FOUT: 0.063, 0.125, 0 steps */

static unsigned row_choice(uint32_t saved, unsigned row)
{
    unsigned c = (unsigned)(saved >> (2u * row)) & 3u;
    return c < row_counts[row] ? c : 0u;
}
static void bounce_settings_page(uint32_t saved, unsigned field, struct modwerk_choice_page *page)
{
    page->count = page->active = 0;
    if (field == MODWERK_SETTING_FIELDS) {
        for (unsigned r = 0; r < SET_ROWS; ++r) { page->names[r] = row_names[r]; page->values[r] = row_choices[r][row_choice(saved, r)]; }
        page->count = SET_ROWS;
    } else if (field < SET_ROWS) {
        page->label = row_names[field];
        for (unsigned c = 0; c < row_counts[field]; ++c) page->names[c] = row_choices[field][c];
        page->count = row_counts[field];
        page->active = row_choice(saved, field);
    }
}
static uint32_t bounce_settings_choose(uint32_t saved, unsigned field, unsigned choice)
{
    if (field >= SET_ROWS || choice >= row_counts[field]) return saved;
    return (saved & ~(3u << (2u * field))) | (uint32_t)choice << (2u * field);
}
static void bounce_settings_apply(unsigned saved)
{
    default_kind = row_choice(saved, SET_TO) == 1u ? STATIC : FLEX;
    clip_attack = ATK_RAW[row_choice(saved, SET_ATK)];
    fade_out = FOUT_RAW[row_choice(saved, SET_FOUT)];
}
static const struct modwerk_setting_pages bounce_settings_pages = {bounce_settings_page, bounce_settings_choose};
struct modwerk_setting bounce_settings = {MODWERK_SETTING_GROUP_ABI, "BOUNCE", 0u,
    (const char *const *)(const void *)&bounce_settings_pages, bounce_settings_apply, 0};
