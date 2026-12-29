/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Jannik Aßfalg
 *
 * PATTERN MUTE 0.1: a second mute layer that belongs to each pattern, beside stock's project-wide mutes.
 *
 *   GLOBAL  (stock's own): FUNC + TRACK mutes a track in every pattern. Nothing of it changes here.
 *   PATTERN (this module): FUNC + TRACK mutes a track in the pattern that is playing only.
 *   Double-tap FUNC to switch which layer FUNC + TRACK edits. A track is silent when either layer mutes it.
 *
 * Idea: octabam's pattern-mute, after the Digitakt II's mute mode. This is Modwerk's own implementation: no stock
 * mute word is rewritten and no stock site is patched. The pattern layer silences a track through the base's hooks:
 * ev_voice_bind drops the fresh voice a trig would start (so a note already sounding finishes, as a trig mute does),
 * and ev_trig_muted tells a machine module that starts its own notes which tracks to skip. FUNC + TRACK in the
 * PATTERN layer is taken here, so stock's global mute word never sees it.
 *
 * The layer table lives in the module's memory and in its own file in the project folder, patmute.work (patmute.strd
 * after SAVE PROJECT), written and read in stock's card task through the base's project hooks (runtime.json).
 * Audio tracks only in 0.1: stock MIDI tracks have no hook that drops their notes.
 *
 * Addresses: OS 1.40C, each cited from the Modwerk module that measured it. generate.py compiles this into
 * pattern_mute_core.s; verify.py runs it on the host against simulated memory and files (PM_HOST). */
#include <stdint.h>

#define K_FUNC 0x2du                 /* panel code (songbook.c) */
#define K_TRACK1 0x10u               /* T1..T8 = 0x10..0x17 (track_solo.c) */
#define DOUBLE_TICKS 18u             /* two FUNC presses within 0.3 s of the 60 Hz UI tick */
#define LOAD_TICKS 3600u             /* a load's own ev_project_new comes within this (songbook.c's window) */
#define PATTERNS 256u
#define MAGIC_FILE 0x504d5531u       /* "PMU1" */
#define FILE_LEN (4u + 2u * PATTERNS) /* magic, 256 audio masks, 256 MIDI masks (kept 0 until MIDI tracks can be muted) */

#define SEQ_BANK 0x800065bdu         /* the playing bank 0..15 (playmodes adapter.c) */
#define SEQ_PATTERN 0x800065beu      /* the playing pattern 0..15 (playmodes adapter.c) */
#define MIDI_MODE 0x80000012u        /* nonzero: the track keys are the MIDI tracks (track_solo.c, quantizer.s) */
#define HELD_ROWS 0x46100b18u        /* one bit per held key, row = code >> 3 (screen_off.c) */
#define PROJECT_BANKS 0x400853deu    /* ev_bank_load's caller in stock's load of a whole project (HOOKS.md) */

enum { GLOBAL = 0, PATTERN = 1 };
enum { LOAD = 1, RELOAD = 2 };

struct pm {
    uint32_t ticks;                  /* UI ticks since install */
    uint32_t func_at;                /* the tick of the last lone FUNC press */
    uint32_t loading_at;             /* the tick a load or reload began */
    uint8_t layer;                   /* what FUNC + TRACK edits: GLOBAL (stock) or PATTERN */
    uint8_t func_down, func_tap;     /* FUNC held; one tap counted, no other key since */
    uint8_t taken;                   /* track keys whose press was taken: their release is ours too */
    uint8_t loaded;                  /* the table holds the current project's (or a new, empty one) */
    uint8_t pending;                 /* patmute.work still to be read */
    uint8_t loading;                 /* LOAD: projdir() may still name the last project. RELOAD: it names the right one */
    uint8_t nowrite;                 /* the file could not be read: never write over it */
    uint8_t dirty;                   /* edited since the last write */
    uint8_t has_file;                /* patmute.work exists for this project */
    uint8_t any;                     /* some pattern of the project has a pattern mute (ev_in_use) */
    uint8_t audio[PATTERNS];         /* bank * 16 + pattern: bit t mutes audio track t + 1 */
    uint8_t midi[PATTERNS];          /* reserved, written as 0 */
};
static struct pm st;
static struct pm *volatile st_at = &st;

/* ---------------------------------------------------------------- stock calls */
#ifdef PM_HOST
uint8_t pm_host_rd8(uint32_t address);
void pm_host_message(const char *text);
void pm_host_redraw(void);
const char *pm_host_projdir(void);
int pm_host_exists(const char *path);
int pm_host_read(const char *path, uint8_t *buffer, unsigned length);   /* 1 read in full */
int pm_host_write(const char *path, const uint8_t *buffer, unsigned length);
int pm_host_copy(const char *to, const char *from);                     /* 1 copied, 0 no such file, -1 failed */
void pm_host_set(unsigned char *frame, int x, int y, int on);
static uint8_t rd8(uint32_t a) { return pm_host_rd8(a); }
static void message(const char *t) { pm_host_message(t); }
static void redraw(void) { pm_host_redraw(); }
static const char *projdir(void) { return pm_host_projdir(); }
static int exists(const char *p) { return pm_host_exists(p); }
static int read_file(const char *p, uint8_t *b, unsigned n) { return pm_host_read(p, b, n); }
static int write_file(const char *p, const uint8_t *b, unsigned n) { return pm_host_write(p, b, n); }
static int copy_file(const char *to, const char *from) { return pm_host_copy(to, from); }
static void put(unsigned char *frame, int x, int y, int on) { pm_host_set(frame, x, y, on); }
void pm_host_reinstall(void)
{
    uint8_t *p = (uint8_t *)st_at;
    for (unsigned i = 0; i < sizeof st; ++i) p[i] = 0;
}
struct pm *pm_state_for_test(void) { return st_at; }
#else
#define PROJDIR 0x40025230u          /* projdir(0, 0) -> the project directory (songbook.c) */
#define F_OPEN 0x40016864u           /* (fo, path, mode, buffer, size) -> < 0 failed (songbook.c) */
#define F_CLOSE 0x4001677cu          /* (fo) -> < 0 failed */
#define F_READ 0x40016564u           /* (fo, dst, n) -> 1 done */
#define F_WRITE 0x400166b8u          /* (fo, src, n) -> 1 done */
#define F_COPY 0x40016388u           /* (to, from, 0) -> < 0 failed, -12 no such file */
#define FS_EXISTS 0x46c823fau        /* -> the file system's exists(path) */
#define MESSAGE 0x4005a2b8u          /* message(text, duration), the UI task (playmodes hooks.s) */
#define REDRAW 0x4004d948u           /* mark the display; the UI loop composes it (screen_off.c) */
#define IOB_LEN 0x1000u
static uint8_t fo[24];
static uint8_t iob[IOB_LEN];
static uint8_t rd8(uint32_t a) { return *(volatile uint8_t *)(uintptr_t)a; }
static void message(const char *t) { ((void (*)(const char *, int))MESSAGE)(t, 0x3c); }
static void redraw(void) { ((void (*)(int))REDRAW)(-1); }
static const char *projdir(void) { return ((const char *(*)(int, int))PROJDIR)(0, 0); }
static int exists(const char *p) { return (*(int (**)(const char *))FS_EXISTS)(p) != 0; }
typedef int f_open_t(void *, const char *, const char *, void *, unsigned);
typedef int f_io_t(void *, void *, unsigned);
static int read_file(const char *p, uint8_t *b, unsigned n)
{
    if (((f_open_t *)F_OPEN)(fo, p, "r", iob, IOB_LEN) < 0) return 0;
    int ok = ((f_io_t *)F_READ)(fo, b, n) == 1;
    ((int (*)(void *))F_CLOSE)(fo);
    return ok;
}
static int write_file(const char *p, const uint8_t *b, unsigned n)
{
    if (((f_open_t *)F_OPEN)(fo, p, "w", iob, IOB_LEN) < 0) return 0;
    int ok = ((f_io_t *)F_WRITE)(fo, (void *)b, n) == 1;
    return ((int (*)(void *))F_CLOSE)(fo) >= 0 && ok;
}
static int copy_file(const char *to, const char *from)
{
    int rc = ((int (*)(const char *, const char *, int))F_COPY)(to, from, 0);
    return rc >= 0 ? 1 : rc == -12 ? 0 : -1;
}
static void put(unsigned char *frame, int x, int y, int on)
{
    unsigned char *b = frame + x * 8 + 7 - (y >> 3), m = (unsigned char)(1u << (y & 7));
    if (on) *b |= m; else *b &= (unsigned char)~m;
}
#endif

/* ---------------------------------------------------------------- the table */
static unsigned playing(void)
{
    unsigned bank = rd8(SEQ_BANK), pattern = rd8(SEQ_PATTERN);
    return bank < 16u && pattern < 16u ? bank * 16u + pattern : PATTERNS;
}

static unsigned mask(void)
{
    unsigned p = playing();
    return p < PATTERNS ? st_at->audio[p] : 0u;
}

static void recount(struct pm *s)
{
    s->any = 0;
    for (unsigned p = 0; p < PATTERNS; ++p) if (s->audio[p]) { s->any = 1; return; }
}

static void clear(struct pm *s)
{
    for (unsigned p = 0; p < PATTERNS; ++p) s->audio[p] = s->midi[p] = 0;
    s->any = 0;
    s->dirty = 0;
}

/* ---------------------------------------------------------------- the file */
static char path[260], path2[260];
static uint8_t buf[FILE_LEN];

static void file_path(char *out, const char *ext)
{
    const char *dir = projdir(), *name = "/patmute.";
    char *t = out;
    while (*dir && t < out + 240) *t++ = *dir++;
    while (*name) *t++ = *name++;
    while (*ext) *t++ = *ext++;
    *t = 0;
}

/* Within a load's or reload's own steps; one that never ends (a card error) is given up after LOAD_TICKS. */
static int in_step(const struct pm *s, unsigned step) { return s->loading == step && s->ticks - s->loading_at < LOAD_TICKS; }

/* patmute.work into the table. Not during a LOAD: until its bank load the folder is still the last project's, whose
 * mutes would land in the new one (#3240). A file that is there but does not read is never written over: that project
 * then has no pattern mutes until the file is fixed or removed. */
static void try_read(struct pm *s)
{
    if (!s->pending || in_step(s, LOAD)) return;
    s->pending = 0;
    s->loaded = 1;
    s->nowrite = 0;
    clear(s);
    file_path(path, "work");
    s->has_file = (uint8_t)(exists(path) ? 1 : 0);
    if (!s->has_file) return;
    uint32_t magic = 0;
    if (read_file(path, buf, FILE_LEN)) magic = (uint32_t)buf[0] << 24 | (uint32_t)buf[1] << 16 | (uint32_t)buf[2] << 8 | buf[3];
    if (magic != MAGIC_FILE) { s->nowrite = 1; return; }
    for (unsigned p = 0; p < PATTERNS; ++p) s->audio[p] = buf[4 + p];
    recount(s);
}

static void write_if_dirty(struct pm *s)
{
    if (!s->dirty || !s->loaded || s->pending || s->nowrite) return;
    s->dirty = 0;                                           /* before the copy: a UI-task edit during the write stays dirty */
    buf[0] = 'P'; buf[1] = 'M'; buf[2] = 'U'; buf[3] = '1';
    for (unsigned p = 0; p < PATTERNS; ++p) { buf[4 + p] = s->audio[p]; buf[4 + PATTERNS + p] = 0; }
    file_path(path, "work");
    if (write_file(path, buf, FILE_LEN)) s->has_file = 1; else s->dirty = 1;
}

/* ---------------------------------------------------------------- the base's project hooks (card task) */
unsigned pm_ev_banks_load(void)
{
    struct pm *s = st_at;
    if (in_step(s, RELOAD)) return 0;                       /* the same project: its table is read already */
    s->loading = LOAD;
    s->loading_at = s->ticks;
    s->pending = 1;
    s->loaded = 0;
    clear(s);
    return 0;
}

/* A LOAD raises it before stock switches the folder, a RELOAD after its files are back. */
void pm_ev_project_new(void)
{
    struct pm *s = st_at;
    if (in_step(s, LOAD)) { s->loading_at = s->ticks; return; }
    int reload = in_step(s, RELOAD);
    s->loading = 0;
    if (reload) { try_read(s); return; }
    clear(s);
    s->pending = 0;
    s->loaded = 1;
    s->nowrite = 0;
    s->has_file = 0;
}

/* Stock has just switched the folder to the project it loads: read that project's file, whatever came before. */
void pm_ev_bank_load(unsigned banks, uint32_t caller)
{
    (void)banks;
    if (caller != PROJECT_BANKS) return;
    struct pm *s = st_at;
    s->loading = 0;
    s->pending = 1;
    try_read(s);
}

unsigned pm_ev_bank_written(void)
{
    struct pm *s = st_at;
    try_read(s);
    write_if_dirty(s);
    return 0;
}

void pm_ev_project_store(void)
{
    struct pm *s = st_at;
    try_read(s);
    write_if_dirty(s);
}

unsigned pm_ev_project_stored(void)
{
    struct pm *s = st_at;
    if (!s->loaded || s->pending || s->nowrite || !s->has_file) return 0;
    file_path(path, "strd");
    file_path(path2, "work");
    copy_file(path, path2);
    return 0;
}

/* RELOAD PROJECT: the saved table comes back. Without a saved one the project had none when it was saved. */
unsigned pm_ev_project_reloaded(void)
{
    struct pm *s = st_at;
    file_path(path, "work");
    file_path(path2, "strd");
    int rc = copy_file(path, path2);
    s->loading = RELOAD;
    s->loading_at = s->ticks;
    if (rc < 0) return 0;                                   /* the card failed: keep what is in memory */
    s->pending = 1;
    try_read(s);
    if (rc == 0 && s->has_file && !s->nowrite) { clear(s); s->dirty = 1; write_if_dirty(s); }  /* no saved one: empty */
    return 0;
}

/* Installed, or the set changed: the project is loaded already, so read its file once. */
unsigned pm_ev_modules_ready(void)
{
    struct pm *s = st_at;
    if (s->loaded || s->pending) return 0;
    s->pending = 1;
    try_read(s);
    return 0;
}

/* ---------------------------------------------------------------- the frame (rests: ev_in_use) */
/* ev_voice_bind: drop the fresh voice of a track the playing pattern mutes; track 8 or more is every track. */
int pm_voice_bind(unsigned track) { return track < 8u ? (int)((mask() >> track) & 1u) : 0; }

/* ev_trig_muted: a machine module asks which tracks' new trigs to drop now. */
unsigned pm_trig_muted(void) { return mask(); }

/* ev_in_use: in use while any pattern of the project has a pattern mute. */
unsigned pm_in_use(void) { return st_at->any; }

/* ---------------------------------------------------------------- the UI task */
static int func_held(const struct pm *s)
{
    if (s->func_down) return 1;
    return (rd8(HELD_ROWS + (K_FUNC >> 3)) >> (K_FUNC & 7u)) & 1u;
}

static int audio_keys(void)
{
    return !(rd8(MIDI_MODE) | rd8(MIDI_MODE + 1) | rd8(MIDI_MODE + 2) | rd8(MIDI_MODE + 3));
}

int pm_key(int code, int pressed)
{
    struct pm *s = st_at;
    unsigned c = (unsigned)code;
    if (c >= 64u) return 0;
    if (c == K_FUNC) {
        if (!pressed) { s->func_down = 0; if (s->layer == PATTERN) redraw(); return 0; }
        if (s->func_down) return 0;                         /* a repeat of the held key */
        s->func_down = 1;
        if (s->func_tap && s->ticks - s->func_at <= DOUBLE_TICKS) {
            s->func_tap = 0;
            s->layer ^= 1u;
            message(s->layer == PATTERN ? "PATTERN MUTE" : "GLOBAL MUTE");
        } else {
            s->func_tap = 1;
            s->func_at = s->ticks;
        }
        if (s->layer == PATTERN) redraw();
        return 0;                                           /* stock's FUNC runs on every press */
    }
    if (pressed) s->func_tap = 0;                           /* FUNC used with another key is no tap */
    if (c < K_TRACK1 || c >= K_TRACK1 + 8u) return 0;
    unsigned bit = 1u << (c - K_TRACK1);
    if (!pressed) {
        if (!(s->taken & bit)) return 0;
        s->taken &= (uint8_t)~bit;
        return 1;
    }
    if (s->taken & bit) return 1;                           /* a repeat of a taken press */
    if (s->layer != PATTERN || !func_held(s) || !audio_keys()) return 0;
    unsigned p = playing();
    if (p >= PATTERNS || !s->loaded || s->pending) return 0;
    s->audio[p] ^= (uint8_t)bit;
    s->dirty = 1;
    if (s->audio[p]) s->any = 1; else recount(s);
    s->taken |= (uint8_t)bit;
    redraw();
    return 1;
}

void pm_tick(void *api)
{
    (void)api;
    st_at->ticks++;
}

/* While FUNC is held in the PATTERN layer: a "P" and the 8 audio tracks at the top right, a filled cell for each
 * track the playing pattern mutes, knocked out of a solid box over whatever stock drew there. */
void pm_draw(unsigned char *frame)
{
    struct pm *s = st_at;
    if (!frame || s->layer != PATTERN || !func_held(s) || !audio_keys()) return;
    unsigned m = mask();
    const int bx = 73;
    for (int y = 0; y < 9; ++y) for (int x = bx; x < 128; ++x) put(frame, x, y, 1);
    static const uint16_t P = 0x7be4;                       /* 3x5, top row in bits 14-12 */
    for (int r = 0; r < 5; ++r) for (int k = 0; k < 3; ++k) if (P & (1u << (14 - r * 3 - k))) put(frame, bx + 2 + k, 2 + r, 0);
    for (unsigned t = 0; t < 8u; ++t) {
        int x0 = bx + 7 + (int)t * 6;
        for (int y = 2; y < 7; ++y)
            for (int x = x0; x < x0 + 5; ++x)
                if ((m >> t & 1u) || y == 2 || y == 6 || x == x0 || x == x0 + 4) put(frame, x, y, 0);
    }
}
