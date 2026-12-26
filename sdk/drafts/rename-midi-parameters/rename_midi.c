/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 GnocchiBalboa
 * Project-file handling adapted from Pattern Mute, Copyright (C) 2026 Jannik Assfalg (MIT).
 *
 * RENAME MIDI PARAMETERS: CC1-CC10 on MIDI CONTROL 1 and 2 get names of up to four characters.
 *
 * Hold CUE and click a knob: stock's own name editor opens on that knob's name. YES keeps it, NO leaves it. An empty
 * name brings the stock one back. A name belongs to the MIDI track and the knob, whatever CC number the knob sends,
 * and holds for the whole project. PB and AT keep their names.
 *
 * The press, its release and any turn in between are taken from stock; the editor opens on the release, so it never
 * sees half a click. FUNC + click (stock's ON/OFF) is left alone. The label the main page is about
 * to draw is asked for at 0x4004e474 (label.s). Nothing runs per frame.
 *
 * The names live in ccnames.work in the project folder and are written as soon as YES is pressed, without a project
 * save. SAVE PROJECT copies the file to ccnames.strd and RELOAD PROJECT brings that copy back, as stock does with its
 * own files. Reading and writing happen in stock's card task only: in the base's project
 * hooks (runtime.json), or in a card job of the module's own. That job is stock's "copy a file" (type 40) with the
 * module's record; its one call of the copy routine goes through rmp_copy, which does the module's file work for that
 * record and stock's copy for every other. generate.py compiles this into rename_midi_core.s;
 * verify.py runs it on the host (RMP_HOST). Addresses: OS 1.40C. */
#include <stdint.h>

#define TRACKS 8u
#define KNOBS 10u                    /* CC1..CC10 */
#define LEN 4u                       /* stock lays the label out for four ("XXXX") */
#define K_CUE 0x2au
#define K_FUNC 0x2du
#define PUSH_A 0x38u                 /* the clicks of knobs A-F: 0x38..0x3d */
#define HELD_ROWS 0x46100b18u        /* one bit per held key, row = code >> 3 */
#define MIDI_MODE 0x80000012u        /* a long, nonzero on the MIDI tracks */
#define TRACK 0x100b14ccu            /* the current track 0..7 */
#define LAYER 0x400bcd14u            /* the SETUP opened last, of any page: stock leaves it there once closed. Its window
                                      * at +8 is 0 while closed */
#define EDITOR 0x460e7612u           /* the name editor's window, 0 while closed */
#define POPUP 0x460e5e30u            /* a popup menu's window */
#define PAGE_CTRL1 0x400d42f4u       /* the descriptors of MIDI CONTROL 1 and 2 */
#define PAGE_CTRL2 0x400d4486u
#define PROJECT_BANKS 0x400853deu    /* ev_bank_load's caller in job 4, the load of a project */
#define LOAD_TICKS 3600u             /* each step of a load comes within this of the last (60 ticks a second) */
#define NEW_TICKS 1800u              /* and a new project's folder within this */
#define START_TICKS 60u              /* ev_modules_ready had this long to come: it waits for the base's card gate, which
                                      * a recorder row stock left set holds shut until a power cycle */
#define DIR_LEN 244u
#define FILE_LEN (4u + TRACKS * KNOBS * LEN)

struct rmp {
    uint32_t ticks, loading_at, new_at;
    uint8_t taken;                   /* knobs whose click was taken: bit per knob */
    uint8_t edit_track, edit_knob;   /* what the open editor names */
    uint8_t loaded;                  /* names[] is the current project's */
    uint8_t pending;                 /* ccnames.work still to be read */
    uint8_t loading;                 /* a load or reload began */
    uint8_t new_check;               /* stock ran its new-project step: really new once the folder differs */
    uint8_t nowrite;                 /* the file is there but did not read: never write over it */
    uint8_t dirty;
    uint8_t posted;                  /* the module's card job waits or runs */
    uint8_t told;                    /* the musician knows that names do not reach the card */
    uint8_t failed;                  /* the last write failed */
    uint32_t retry_at;               /* no job before this tick */
    char names[TRACKS][KNOBS][LEN];  /* padded with 0 */
    char edit[20];                   /* the editor's buffer: it writes no end of its own, so the rest stays 0 */
    char shown[2 * LEN + 1];         /* the label being drawn: stock takes it as a format, so % is doubled */
    char clip[KNOBS][LEN];           /* the names of the MIDI track stock's clipboard holds */
    char undo[KNOBS][LEN];           /* what the last paste replaced */
    uint8_t clip_ok, undo_track;     /* clip[] is set; 1 + the track undo[] belongs to, 0 none */
    char dir[DIR_LEN];               /* the folder the names belong to */
};
static struct rmp st;
static struct rmp *volatile st_at = &st;

/* ---------------------------------------------------------------- stock calls */
#ifdef RMP_HOST
uint32_t h_rd32(uint32_t a);
uint8_t h_rd8(uint32_t a);
uint32_t h_page(void);
void h_redraw(void);
void h_editor(unsigned length, const char *title, char *buffer);
const char *h_projdir(void);
int h_exists(const char *path);
int h_read(const char *path, uint8_t *b, unsigned n);
int h_write(const char *path, const uint8_t *b, unsigned n);
int h_copy(const char *to, const char *from);
int h_card_free(void);
void h_post(void *record);
void h_message(const char *text);
int h_track_copy(int pattern, int track);
int h_track_paste(int pattern, int track);
int h_track_undo(int kind, int pattern, int track);
static uint32_t rd32(uint32_t a) { return h_rd32(a); }
static uint8_t rd8(uint32_t a) { return h_rd8(a); }
static uint32_t page(void) { return h_page(); }
static void redraw(void) { h_redraw(); }
static const char *projdir(void) { return h_projdir(); }
static int exists(const char *p) { return h_exists(p); }
static int read_file(const char *p, uint8_t *b, unsigned n) { return h_read(p, b, n); }
static int write_file(const char *p, const uint8_t *b, unsigned n) { return h_write(p, b, n); }
static int stock_copy(const char *to, const char *from, int flag) { (void)flag; return h_copy(to, from); }
static int card_free(void) { return h_card_free(); }
static void post(void *record) { h_post(record); }
static void message(const char *t) { h_message(t); }
#define stock_track_copy h_track_copy
#define stock_track_paste h_track_paste
#define stock_track_undo h_track_undo
#else
#define PAGE_LOOKUP 0x40031ee0u      /* (-1 this track, -1 this page) -> the page's descriptor */
#define NAME_EDIT 0x4007e664u        /* (length, title, buffer, 1, done(ok)): stock's name editor */
#define REDRAW 0x4004d948u
#define PROJDIR 0x40025230u          /* (0, 0) -> the project folder */
#define F_OPEN 0x40016864u           /* (fo, path, mode, buffer, size) -> < 0 failed */
#define F_CLOSE 0x4001677cu
#define F_READ 0x40016564u           /* (fo, dst, n) -> 1 done */
#define F_WRITE 0x400166b8u
#define F_COPY 0x40016388u           /* (to, from, flag) -> < 0 failed: what job 40 calls */
#define CARD_QUEUE 0x460d17ceu       /* the card task's jobs */
#define QUEUE_POST 0x40000c3cu       /* (queue, record): keeps the pointer */
#define JOB_RUNNING 0x80000088u      /* 1: SYNC TO CARD refuses */
#define SAVE_PENDING 0x100f847cu     /* nonzero: SYNC TO CARD refuses */
#define PROJECT_OPEN 0x400255ecu     /* () -> 0 with no project */
#define MESSAGE 0x4005a2b8u          /* (text, duration), the UI task */
#define FS_EXISTS 0x46c823fau
#define IOB_LEN 0x1000u
static uint8_t fo[24];
static uint8_t iob[IOB_LEN];
static uint32_t rd32(uint32_t a) { return *(volatile uint32_t *)(uintptr_t)a; }
static uint8_t rd8(uint32_t a) { return *(volatile uint8_t *)(uintptr_t)a; }
static uint32_t page(void) { return ((uint32_t (*)(int, int))PAGE_LOOKUP)(-1, -1); }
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
static int stock_copy(const char *to, const char *from, int flag)
{
    return ((int (*)(const char *, const char *, int))F_COPY)(to, from, flag);
}
static int card_free(void)
{
    return rd32(JOB_RUNNING) != 1u && !rd32(SAVE_PENDING) && ((int (*)(void))PROJECT_OPEN)();
}
static void post(void *record) { ((void (*)(uint32_t, void *))QUEUE_POST)(CARD_QUEUE, record); }
static void message(const char *t) { ((void (*)(const char *, int))MESSAGE)(t, 0x3c); }
#define stock_track_copy ((int (*)(int, int))0x40029730u)       /* COPY MIDI TRACK */
#define stock_track_paste ((int (*)(int, int))0x4002b62cu)      /* -> 0: the clipboard holds no MIDI track */
#define stock_track_undo ((int (*)(int, int, int))0x4002b5b4u)  /* -> 0: nothing to undo, so stock pastes */
#endif

/* ---------------------------------------------------------------- the names */
static void clear(struct rmp *s)
{
    char *p = &s->names[0][0][0];
    for (unsigned i = 0; i < TRACKS * KNOBS * LEN; ++i) p[i] = 0;
    s->dirty = s->undo_track = 0;
}

/* The CC knob (0-9) that slot (0-5) of a page is, or -1: PB, AT and every other page. */
static int knob_of(uint32_t descriptor, unsigned slot)
{
    if (slot > 5u) return -1;
    if (descriptor == PAGE_CTRL1) return slot >= 2u ? (int)slot - 2 : -1;
    if (descriptor == PAGE_CTRL2) return (int)slot + 4;
    return -1;
}

/* label.s: what the main page is about to draw over a knob. */
const char *rmp_label(uint32_t descriptor, unsigned slot, const char *stock)
{
    int k = knob_of(descriptor, slot);
    if (k < 0) return stock;
    struct rmp *s = st_at;
    unsigned t = rd8(TRACK);
    if (!s->loaded || t >= TRACKS || !s->names[t][k][0]) return stock;
    char *o = s->shown;
    for (unsigned i = 0; i < LEN && s->names[t][k][i]; ++i) {
        if (s->names[t][k][i] == '%') *o++ = '%';
        *o++ = s->names[t][k][i];
    }
    *o = 0;
    return s->shown;
}

/* ---------------------------------------------------------------- the file */
static char path[260], saved[260];
static uint8_t buf[FILE_LEN];

/* The file in the folder the names belong to (s->dir), whatever project stock names meanwhile. */
static void put_path(char *t, const char *dir, const char *name)
{
    while (*dir) *t++ = *dir++;
    while (*name) *t++ = *name++;
    *t = 0;
}
static void file_path(const struct rmp *s) { put_path(path, s->dir, "/ccnames.work"); }
static void saved_path(const struct rmp *s) { put_path(saved, s->dir, "/ccnames.strd"); }

static int same_dir(const struct rmp *s)
{
    const char *d = projdir();
    for (unsigned i = 0; i < DIR_LEN - 1u; ++i) {
        if (s->dir[i] != d[i]) return 0;
        if (!d[i]) return 1;
    }
    return 1;
}

static void keep_dir(struct rmp *s)
{
    const char *d = projdir();
    unsigned i = 0;
    for (; i < DIR_LEN - 1u && d[i]; ++i) s->dir[i] = d[i];
    s->dir[i] = 0;
}

static void write_if_dirty(struct rmp *s)
{
    if (!s->dirty || !s->loaded || s->nowrite || !s->dir[0]) return;
    s->dirty = 0;                                           /* first: a name given during the write stays dirty */
    buf[0] = 'C'; buf[1] = 'C'; buf[2] = 'N'; buf[3] = '1';
    const char *p = &s->names[0][0][0];
    for (unsigned i = 0; i < TRACKS * KNOBS * LEN; ++i) buf[4 + i] = (uint8_t)p[i];
    file_path(s);
    s->failed = 0;
    if (!write_file(path, buf, FILE_LEN)) s->dirty = s->failed = 1;
}

/* ccnames.work into names[]. Not while a load runs: until its bank load the folder is the last project's. */
static void try_read(struct rmp *s)
{
    if (!s->pending || s->loading) return;
    s->pending = 0;
    s->nowrite = s->told = s->failed = 0;
    clear(s);
    keep_dir(s);
    file_path(s);
    if (exists(path)) {
        if (read_file(path, buf, FILE_LEN) && buf[0] == 'C' && buf[1] == 'C' && buf[2] == 'N' && buf[3] == '1') {
            char *p = &s->names[0][0][0];
            for (unsigned i = 0; i < TRACKS * KNOBS * LEN; ++i) {
                uint8_t c = buf[4 + i];
                p[i] = (char)(c >= 0x20u && c < 0x7fu ? c : 0);
            }
        } else s->nowrite = 1;
    }
    s->loaded = 1;
}

/* What the card task has to do for the module now. */
static void card_work(struct rmp *s)
{
    if (s->new_check && !same_dir(s)) {                     /* really a new project: the last one's names stay with it */
        write_if_dirty(s);
        s->new_check = s->loading = 0;
        s->pending = 1;
    }
    try_read(s);
    if (!s->loaded || s->pending) return;
    if (!s->new_check && !s->loading && !same_dir(s)) {   /* SAVE TO NEW: the copy gets them too */
        write_if_dirty(s);
        keep_dir(s);
        s->nowrite = s->told = 0;
        file_path(s);
        if (exists(path)) { s->pending = 1; try_read(s); } else s->dirty = 1;
    }
    write_if_dirty(s);
}

/* ---------------------------------------------------------------- the module's own card job */
/* Stock's job 40: type, the source path at +1, the target at +261, three callbacks (none) after +522. Its paths only
 * have to be there; rmp_copy knows the record by the address of its source. */
static struct card_job { uint8_t type; char from[260]; char to[261]; uint32_t status, start, done, spare[2]; } job
    __attribute__((aligned(4)));
#ifndef RMP_HOST
_Static_assert(__builtin_offsetof(struct card_job, to) == 261 && __builtin_offsetof(struct card_job, status) == 522
               && __builtin_offsetof(struct card_job, done) == 530, "stock's job 40");
#endif

int rmp_copy(const char *to, const char *from, int flag)
{
    if (from != job.from) return stock_copy(to, from, flag);
    struct rmp *s = st_at;
    card_work(s);
    s->retry_at = s->ticks + (s->dirty || s->pending ? 180u : 0u);
    s->posted = 0;
    return 0;
}

/* The UI tick: a name to write, or a project whose names are not read yet, gets a card job once the card is free. */
static void ask_card(struct rmp *s)
{
    if (s->posted || (int32_t)(s->ticks - s->retry_at) < 0) return;
    int want = (s->pending && !s->loading) || (s->loaded && s->dirty && !s->nowrite)
        || (s->new_check && !same_dir(s));
    if (!want || !card_free()) return;
    s->posted = 1;
    job.type = 40u;
    job.from[0] = job.to[0] = '-';
    post(&job);
}

/* ---------------------------------------------------------------- the base's project hooks (card task) */
unsigned rmp_banks_load(void)
{
    struct rmp *s = st_at;
    write_if_dirty(s);
    s->loading = 1;
    s->loading_at = s->ticks;
    s->new_check = 0;
    s->pending = 1;
    s->loaded = 0;
    clear(s);
    return 0;
}
unsigned rmp_banks_loaded(void) { st_at->loading_at = st_at->ticks; return 0; }

/* A load and a reload raise it too (job 4, before it switches the folder), and before base 0.8.9 so does leaving USB
 * DISK MODE with the project still loaded: the names go only once the folder is another one. */
void rmp_project_new(void)
{
    struct rmp *s = st_at;
    if (s->loading) { s->loading_at = s->ticks; return; }
    s->new_check = 1;
    s->new_at = s->ticks;
}

/* Job 4 reads the banks of the project it loads: 0x4009000c, just before, put that project's name into the folder. The
 * name in the bank job's record (0x460bdec1) is no help: on the unit it was still the last project's. */
void rmp_bank_load(unsigned mask, uint32_t caller)
{
    (void)mask;
    if (caller != PROJECT_BANKS) return;
    struct rmp *s = st_at;
    write_if_dirty(s);                                      /* into the folder they were given in */
    s->loading = s->new_check = 0;
    s->pending = 1;
    try_read(s);
}

unsigned rmp_bank_written(void) { card_work(st_at); return 0; }

/* SAVE PROJECT: the names as they are now are what RELOAD PROJECT brings back. */
unsigned rmp_project_stored(void)
{
    struct rmp *s = st_at;
    card_work(s);
    if (!s->loaded || s->pending || s->nowrite || s->dirty) return 0;
    file_path(s);
    saved_path(s);
    if (exists(path)) stock_copy(saved, path, 0);
    return 0;
}

/* RELOAD PROJECT: the names of the last SAVE PROJECT; without any, the project had none then. Stock's own load steps
 * follow (rmp_banks_load, sometimes, and rmp_project_new). */
unsigned rmp_project_reloaded(void)
{
    struct rmp *s = st_at;
    if (!s->dir[0]) keep_dir(s);
    file_path(s);
    saved_path(s);
    int had = exists(saved);
    if (had && stock_copy(path, saved, 0) < 0) return 0;    /* the card failed: the names stay as they are */
    s->loading = s->new_check = 0;
    if (had) { s->pending = 1; try_read(s); }
    else if (exists(path)) { clear(s); s->loaded = s->dirty = 1; s->pending = s->nowrite = 0; write_if_dirty(s); }
    s->loading = 1;
    s->loading_at = s->ticks;
    return 0;
}

unsigned rmp_modules_ready(void)
{
    struct rmp *s = st_at;
    if (s->loaded || s->pending) return 0;
    s->pending = 1;
    try_read(s);
    return 0;
}

/* ---------------------------------------------------------------- the UI task */
static int held(unsigned code) { return (rd8(HELD_ROWS + (code >> 3)) >> (code & 7u)) & 1; }

/* The CC knob a click names now, or -1: a CONTROL page in front, no window or menu over it. */
static int target(unsigned slot)
{
    if (!rd32(MIDI_MODE) || rd32(EDITOR) || rd32(POPUP) || rd8(TRACK) >= TRACKS) return -1;
    if (rd32(rd32(LAYER) + 8u)) return -1;                   /* a SETUP window is open */
    return knob_of(page(), slot);
}

/* The editor closed: YES (ok) keeps the name. */
void rmp_named(int ok)
{
    struct rmp *s = st_at;
    if (ok && s->edit_track < TRACKS && s->edit_knob < KNOBS) {
        char *n = s->names[s->edit_track][s->edit_knob];
        const char *e = s->edit;
        unsigned i = 0, end = 0;
        for (; i < LEN && e[i]; ++i) if (e[i] != ' ') end = i + 1u;
        for (i = 0; i < LEN; ++i) {
            char c = i < end ? e[i] : 0;
            if (n[i] != c) { n[i] = c; s->dirty = 1; }
        }
    }
    redraw();
}

static void open_editor(struct rmp *s, unsigned knob)
{
    unsigned t = rd8(TRACK), i;
    s->edit_track = (uint8_t)t;
    s->edit_knob = (uint8_t)knob;
    for (i = 0; i < sizeof s->edit; ++i) s->edit[i] = 0;
    for (i = 0; i < LEN; ++i) s->edit[i] = s->names[t][knob][i];
#ifdef RMP_HOST
    h_editor(LEN, "CC NAME", s->edit);
#else
    ((void (*)(int, const char *, char *, int, void (*)(int)))NAME_EDIT)((int)LEN, "CC NAME", s->edit, 1, rmp_named);
#endif
}

int rmp_key(int code, int pressed)
{
    struct rmp *s = st_at;
    unsigned slot = (unsigned)code - PUSH_A;
    if (slot > 5u) return 0;
    unsigned bit = 1u << slot;
    if (pressed) {
        s->taken &= (uint8_t)~bit;
        if (!held(K_CUE) || held(K_FUNC) || target(slot) < 0) return 0;
        s->taken |= (uint8_t)bit;
        return 1;
    }
    if (!(s->taken & bit)) return 0;
    s->taken &= (uint8_t)~bit;
    int k = target(slot);
    if (k >= 0 && s->loaded) open_editor(s, (unsigned)k);
    else if (k >= 0) message("CC NAMES NOT READY");         /* the project's names are not read yet */
    return 1;
}

/* ---------------------------------------------------------------- COPY, PASTE and UNDO MIDI TRACK (the UI task) */
/* Stock's key handlers call these three in place of its own routines: the names go with the track's CC setup. Copying
 * the trigs alone (GRID RECORDING) or a page is another routine and takes no names. */
static void track_names(char to[KNOBS][LEN], char from[KNOBS][LEN])
{
    for (unsigned k = 0; k < KNOBS; ++k) for (unsigned i = 0; i < LEN; ++i) to[k][i] = from[k][i];
}

int rmp_track_copy(int pattern, int track)
{
    struct rmp *s = st_at;
    int r = stock_track_copy(pattern, track);
    s->clip_ok = s->loaded && (unsigned)track < TRACKS;
    if (s->clip_ok) track_names(s->clip, s->names[track]);
    return r;
}

int rmp_track_paste(int pattern, int track)
{
    struct rmp *s = st_at;
    int r = stock_track_paste(pattern, track);
    if (!r) return r;
    s->undo_track = 0;
    if (s->clip_ok && s->loaded && (unsigned)track < TRACKS) {
        track_names(s->undo, s->names[track]);
        s->undo_track = (uint8_t)(track + 1);
        track_names(s->names[track], s->clip);
        s->dirty = 1;
        redraw();
    }
    return r;
}

int rmp_track_undo(int kind, int pattern, int track)
{
    struct rmp *s = st_at;
    int r = stock_track_undo(kind, pattern, track);
    if (r && s->undo_track && s->undo_track == track + 1 && s->loaded) {
        track_names(s->names[track], s->undo);
        s->dirty = 1;
        redraw();
    }
    if (r) s->undo_track = 0;
    return r;
}

/* A knob that slips while it is clicked for its name changes no value. */
int rmp_enc(int encoder, int delta)
{
    (void)delta;
    return encoder >= 0 && encoder < 6 && (st_at->taken >> encoder & 1u);
}

void rmp_tick(void *api)
{
    (void)api;
    struct rmp *s = st_at;
    s->ticks++;
    if (!s->loaded && !s->pending && !s->loading && s->ticks >= START_TICKS) s->pending = 1;
    if (s->new_check && s->ticks - s->new_at >= NEW_TICKS && same_dir(s)) s->new_check = 0;
    if (!s->failed && !(s->nowrite && s->dirty)) s->told = 0;
    else if (!s->told) { s->told = 1; message("CC NAMES NOT SAVED"); }
    if (s->loading && s->ticks - s->loading_at >= LOAD_TICKS) s->loading = 0;   /* the load failed: the folder stays */
    ask_card(s);
}
