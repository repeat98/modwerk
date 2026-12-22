/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * SONGBOOK on the host: songbook.c (built with -DAS_HOST) against simulated battery RAM and simulated stock
 * routines: the per-file arrangement writer and reader (a file holds one slot's working and saved blocks and all 8
 * flags, as stock's do), the file copy, the project job's writer, clear and the message box. verify.py runs it. */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int as_key(int code, int pressed);
void as_tick(void *api);
void as_draw(unsigned char *frame);
int as_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4);
void as_setlists_open(void);
void as_list_named(int ok);
void as_project_load(void);
void as_project_new(void);
unsigned as_project_loaded(void);
unsigned as_project_stored(void);
unsigned as_project_reloaded(void);
unsigned as_modules_ready(void);
void as_host_reinstall(void);
int as_list_row(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t);
extern uint32_t host_row_name;
extern const char *host_row_text;
void as_host_drop_last(void);
extern char as_own_names[2][17];
void as_host_keep_memory(void);
void as_host_back_memory(void);

#define LEFT 0x34
#define RIGHT 0x21
#define CUE 0x2a
#define YES 0x31
#define NO 0x32
#define UP 0x33
#define DOWN 0x20
#define PLAY 0x28
#define FUNC 0x2d
#define REC 0x29
#define STOP 0x27
#define BLOCK 5652u
#define SLOTS 8u
#define W(n) (4u + (n) * BLOCK)                  /* offsets into cs1 */
#define S(n) (4u + (SLOTS + (n)) * BLOCK)
#define FLAGS (4u + 2u * SLOTS * BLOCK)
#define CHG 0x1614cu

static uint8_t cs1[0x16200];             /* 0x10000000 .. : the slots, their flags, the changed mask */
static uint8_t rec[20];                  /* 0x100f8f10 */
static uint8_t misc[0x2000];             /* 0x80004f00 .. */
static uint32_t change_window, playing, yes_handler;
static uint8_t leds[4];
static int led_writes;
static char cur_name[256] = "PROJ", job_name[256] = "PROJ";   /* the project in use; the one a load job loads */
static uint32_t arr_state;           /* 0x800066a0: the arranger's run state */
static int resets;
static uint8_t chosen;               /* 0x100b14d1: the arrangement chosen */
static uint8_t arr_mode;             /* 0x460d1aec's low byte: arranger mode */
static uint8_t mode_wanted;          /* 0x80000010: the mode stock applies when a load ends */
static int cursor_row = -1;
static uint8_t rows_top[4] = { 0, 0, 0, 21 };   /* scrolled down a long song */
static uint8_t msg_up;               /* 0x460d1e70's low byte: a message box is open */
static int closes, events;
extern char as_chain_text[16];
extern uint8_t as_title_index;
extern char as_title_fmt[32];
#define chain_text as_chain_text
static int shared_writes;
static char *named;                      /* the buffer stock's name editor was opened on */
void host_name_edit(char *buffer) { named = buffer; }
void host_post_event(void) { ++events; }
static uint8_t list[16];             /* 0x400c0ba0: the CHANGE list's first row shown, then its cursor */
static int failures, checks;

uint8_t host_rd8(uint32_t a)
{
    if (a >= 0x10000000u && a < 0x10000000u + sizeof cs1) return cs1[a - 0x10000000u];
    if (a >= 0x100f8f10u && a <= 0x100f8f23u) return rec[a - 0x100f8f10u];
    if (a >= 0x400c0b40u && a < 0x400c0b44u) return (uint8_t)(change_window >> (8 * (3 - (a - 0x400c0b40u))));
    if (a >= 0x460ba98cu && a < 0x460ba990u) return leds[a - 0x460ba98cu];
    if (a >= 0x800065b8u && a < 0x800065bcu) return (uint8_t)(playing >> (8 * (3 - (a - 0x800065b8u))));
    if (a >= 0x800066a0u && a < 0x800066a4u) return (uint8_t)(arr_state >> (8 * (3 - (a - 0x800066a0u))));
    if (a >= 0x100f8378u && a < 0x100f8378u + 256u) return (uint8_t)cur_name[a - 0x100f8378u];
    if (a >= 0x460bdec1u && a < 0x460bdec1u + 256u) return (uint8_t)job_name[a - 0x460bdec1u];
    if (a >= 0x80004f00u && a < 0x80004f00u + sizeof misc) return misc[a - 0x80004f00u];
    if (a == 0x100b14d1u) return chosen;
    if (a == 0x80000005u) return chosen;               /* stock's other copy of the index */
    if (a == 0x460d1aefu) return arr_mode;
    if (a >= 0x460d1aecu && a < 0x460d1aefu) return 0;
    if (a == 0x460d1e73u) return msg_up;
    if (a >= 0x460d1e70u && a < 0x460d1e73u) return 0;
    if (a >= 0x400c0ba0u && a < 0x400c0bb0u) return list[a - 0x400c0ba0u];
    if (a >= 0x46c7d8deu + 0x31u * 0x18u && a < 0x46c7d8deu + 0x31u * 0x18u + 4u)   /* YES's routed handler */
        return (uint8_t)((yes_handler ? yes_handler : 0x4003395cu) >> (8 * (3 - (a - (0x46c7d8deu + 0x31u * 0x18u)))));   /* 0: the Arranger menu */
    fprintf(stderr, "read of 0x%08x\n", a);
    return 0;
}
void host_wr8(uint32_t a, uint8_t v)
{
    if (a >= 0x10000000u && a < 0x10000000u + sizeof cs1) { cs1[a - 0x10000000u] = v; return; }
    if (a >= 0x100f8f10u && a <= 0x100f8f23u) { rec[a - 0x100f8f10u] = v; return; }
    if (a == 0x80000010u) { mode_wanted = v; return; }
    if (a >= 0x400c0ba0u && a < 0x400c0bb0u) { list[a - 0x400c0ba0u] = v; return; }
    if (a >= 0x80006694u && a < 0x80006698u) { misc[a - 0x80004f00u] = v; return; }   /* stock's CHAIN */
    if (a >= 0x400b4652u && a < 0x400b4660u) { ++shared_writes; return; }   /* stock's "CHAIN ARR. %d": never written */
    if (a >= 0x460ba98cu && a < 0x460ba990u) { leds[a - 0x460ba98cu] = v; ++led_writes; return; }   /* the trig LEDs */
    if (a >= 0x460d16e8u && a < 0x460d16ecu) { rows_top[a - 0x460d16e8u] = v; return; }   /* the main screen's first row shown */
    fprintf(stderr, "write of 0x%08x\n", a);
}

/* ---- stock's arrangement files: one slot's two blocks and all 8 flags */
struct file { char path[64]; uint8_t work[BLOCK], saved[BLOCK], flags[SLOTS]; int used; };
static struct file files[700];
static int writes, reads, fail_read;
static const char *fail_read_path;      /* one file that will not read, NULL none */
static int fail_bak_writes_after = -1;  /* backup writes that succeed before the rest fail, -1 never */
static struct file *find(const char *path)
{
    for (int i = 0; i < 700; ++i) if (files[i].used && !strcmp(files[i].path, path)) return &files[i];
    return 0;
}
static struct file *create(const char *path)
{
    struct file *f = find(path);
    for (int i = 0; i < 700 && !f; ++i) if (!files[i].used) { f = &files[i]; f->used = 1; snprintf(f->path, sizeof f->path, "%s", path); }
    return f;
}
static void files_remove(const char *path) { struct file *f = find(path); if (f) f->used = 0; }
static int file_count(void) { int n = 0; for (int i = 0; i < 700; ++i) n += files[i].used; return n; }
int host_arr_write(const char *path, unsigned slot)
{
    if (fail_bak_writes_after >= 0 && strstr(path, ".bak")) {
        if (fail_bak_writes_after == 0) return -1;
        --fail_bak_writes_after;
    }
    struct file *f = create(path);
    memcpy(f->work, &cs1[W(slot)], BLOCK); memcpy(f->saved, &cs1[S(slot)], BLOCK); memcpy(f->flags, &cs1[FLAGS], SLOTS);
    ++writes;
    return 0;
}
static const char *fail_open_path;      /* one file whose opens fail fail_opens more times while it stays there */
static int fail_opens, fail_exists;     /* fail_exists: the exists check fails too (answers "not there") */
int host_open_read(const char *path)
{
    if (fail_open_path && !strcmp(path, fail_open_path) && fail_opens > 0) { --fail_opens; return -1; }
    return find(path) ? 0 : -1;
}
int host_exists(const char *path)
{
    if (fail_exists && fail_open_path && !strcmp(path, fail_open_path)) return 0;
    return find(path) != 0;
}
int host_read_slot(const char *path, unsigned slot)
{
    struct file *f = find(path);
    if (!f) return 0;
    if (fail_read || (fail_read_path && !strcmp(path, fail_read_path))) return -1;
    memcpy(&cs1[W(slot)], f->work, BLOCK); memcpy(&cs1[S(slot)], f->saved, BLOCK); memcpy(&cs1[FLAGS], f->flags, SLOTS);
    cs1[CHG] &= (uint8_t)~(1u << slot);
    ++reads;
    return 1;
}
int host_put(const char *path, const void *src, unsigned n) { struct file *f = create(path); memcpy(f->work, src, n); return 1; }
static int looks;                                /* files opened to look at their first bytes */
int host_get(const char *path, void *dst, unsigned n) { ++looks; struct file *f = find(path); if (!f) return 0; memcpy(dst, f->work, n); return 1; }
int host_copy(const char *to, const char *from)
{
    struct file *f = find(from);
    if (!f) return 0;
    struct file *t = create(to);
    memcpy(t->work, f->work, BLOCK); memcpy(t->saved, f->saved, BLOCK); memcpy(t->flags, f->flags, SLOTS);
    return 1;
}

/* ---- the rest of stock */
static int posted, post_refuse, stock_writes, clears;
static char last_message[32];
int host_post_write(void) { if (post_refuse) return post_refuse == 7 ? -7 : -3; ++posted; return 1; }
static const char *host_dir = "/SET/PROJ";      /* the project in use, as stock's projdir() answers */
const char *host_projdir(void) { return host_dir; }
void host_clear_arr(unsigned slot) { ++clears; memset(&cs1[W(slot)], 0, BLOCK); memset(&cs1[S(slot)], 0, BLOCK); cs1[FLAGS + slot] = 0; }
void host_message(const char *t) { snprintf(last_message, sizeof last_message, "%s", t); }
static int list_draws;
void host_draw_change(void) { ++list_draws; }
void host_arr_mode_on(void) { arr_mode = 1; }
int host_close_message(void) { msg_up = 0; ++closes; return 0; }
static int select_busy;                         /* frames stock refuses select_arr (a change of its own pending) */
static int applies;
void host_arr_apply(int on) { ++applies; arr_mode = (uint8_t)!!on; }
int host_select_arr(unsigned n) { if (select_busy) { --select_busy; return -1; } if (arr_state) return -1; chosen = (uint8_t)n; return 0; }
void host_arr_reset(void) { arr_state = 0; ++resets; }
void host_set_cursor(int row) { cursor_row = row; }
static int count_resets;                        /* stock's trig-condition counters reset (0x400a539c, -1) */
void host_count_reset(void) { ++count_resets; }
static void step_at(unsigned v) { misc[0x800065b2u - 0x80004f00u] = (uint8_t)(v >> 8); misc[0x800065b3u - 0x80004f00u] = (uint8_t)v; }
/* Stock's writer: each changed slot (or one with no file yet) to arr0N.work. */
int host_stock_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4)
{
    (void)a1; (void)a3; (void)a4;
    char p[64];
    /* As stock's writer (0x40091680): a slot whose bit is in the mask, or whose file is missing, is written, and its
     * bit in 0x1001614c is then SET (0x40091748): that byte says "may differ from the project's saved copy". */
    for (unsigned n = 0; n < SLOTS; ++n) {
        snprintf(p, sizeof p, "/SET/PROJ/arr%02u.work", n + 1);
        if ((a2 >> n & 1) || !find(p)) { host_arr_write(p, n); cs1[CHG] |= (uint8_t)(1u << n); }
    }
    ++stock_writes;
    return 0;
}
static unsigned char lcd[1024];
/* Stock's text routine, as the module calls it: what was drawn where, in order. */
static struct { int x, top; char t[32]; } texts[16];
static int ntexts;
void host_text(unsigned char *frame, int x, int top, const char *s)
{
    (void)frame;
    if (ntexts < 16) { texts[ntexts].x = x; texts[ntexts].top = top; snprintf(texts[ntexts].t, sizeof texts[ntexts].t, "%s", s); ++ntexts; }
}
static const char *text_at(int top) { for (int i = 0; i < ntexts; ++i) if (texts[i].top == top) return texts[i].t; return ""; }
static uint32_t chain(void) { const uint8_t *c = &misc[0x80006694u - 0x80004f00u]; return (uint32_t)c[0] << 24 | c[1] << 16 | c[2] << 8 | c[3]; }
/* The arranger past its last row: stock takes the CHAIN (0x4004a7e2) */
static void stock_chain(void) { if (chain() != 0xffffffffu) { chosen = (uint8_t)chain(); memset(&misc[0x80006694u - 0x80004f00u], 0xff, 4); } }
static void page_draw(void) { memset(lcd, 0, sizeof lcd); ntexts = 0; as_draw(lcd); }
void host_set(unsigned char *frame, int x, int y, int on) { unsigned char *b = frame + x * 8 + 7 - (y >> 3), m = (unsigned char)(1u << (y & 7)); if (on) *b |= m; else *b &= (unsigned char)~m; }
extern char as_count_fmt[10];
int as_head_fill(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t);
static int lit(int x, int y) { return lcd[x * 8 + 7 - (y >> 3)] >> (y & 7) & 1; }
int host_pixel(const unsigned char *frame, int x, int y) { return frame[x * 8 + 7 - (y >> 3)] >> (y & 7) & 1; }
/* The main screen's arrangement row as stock draws it: a black bar, the icon's three white lines, then the name. */
static void main_screen(void)
{
    memset(lcd, 0, sizeof lcd);
    for (int x = 42; x < 128; ++x) for (int y = 32; y <= 38; ++y) host_set(lcd, x, y, 1);
    for (int x = 45; x <= 49; ++x) for (int y = 33; y <= 37; y += 2) host_set(lcd, x, y, 0);
}

static void check(const char *name, int ok)
{
    ++checks;
    if (!ok) { ++failures; printf("[FAIL] %s\n", name); }
    else printf("[PASS] %s\n", name);
}

/* The 8 slots marked with one byte, so a book's content can be told apart; flags too. */
static void mark(uint8_t m)
{
    for (unsigned i = 4; i < FLAGS; ++i) cs1[i] = (uint8_t)(m + i % 7);
    for (unsigned n = 0; n < SLOTS; ++n) cs1[FLAGS + n] = (uint8_t)((m + n) & 1);
}
static int marked(uint8_t m)
{
    for (unsigned i = 4; i < FLAGS; ++i) if (cs1[i] != (uint8_t)(m + i % 7)) return 0;
    for (unsigned n = 0; n < SLOTS; ++n) if (cs1[FLAGS + n] != (uint8_t)((m + n) & 1)) return 0;
    return 1;
}
static void put_arr01_08(void)
{
    char p[64];
    for (unsigned n = 0; n < SLOTS; ++n) { snprintf(p, sizeof p, "/SET/PROJ/arr%02u.work", n + 1); host_arr_write(p, n); }
}
static int tap(int code) { int t = as_key(code, 1); as_key(code, 0); return t; }
int as_host_waiting(void);
int as_host_ahead(void);
int as_host_setlist(void);
static void one_job(void) { as_writer(0x100b14f0u, 0xff, 0, 0); }
/* The card task runs the posted job. A switch chosen while an opened list's own job ran follows it: the next frame posts it. */
static void job(void) { one_job(); if (as_host_waiting()) { as_tick(0); one_job(); } }
static unsigned diag(void) { struct { volatile uint32_t value; } api = {0}; as_tick((void *)&api); return api.value; }
static unsigned book(void) { return diag() & 15; }
/* ARR > CHANGE's cursor on arrangement n (all 8 shown: the first row is 1) */
static void choose(unsigned n) { memset(list, 0, sizeof list); list[7] = (uint8_t)n; list[11] = (uint8_t)n; }
/* arrlists.work as written: setlist l's song count, and its entry i (book, slot, name) */
static int lists_count(unsigned l) { struct file *f = find("/SET/PROJ/arrlists.work"); return f ? f->work[8 + l] : -1; }
static const uint8_t *entry(unsigned l, unsigned i) { return &find("/SET/PROJ/arrlists.work")->work[24 + (l * 16 + i) * 18]; }
static void settle(void) { for (int i = 0; i < 125; ++i) as_tick(0); }   /* stock's load is over */

int main(void)
{
    arr_mode = 1;                                  /* ARR > BOOKS is in arranger mode (MKI: its only way in) */
    as_modules_ready();
    check("installed with no record: book 1", book() == 0);

    mark(0x10);                                    /* book 1's songs, already on the card */
    put_arr01_08();
    change_window = 0;
    check("LEFT/RIGHT outside ARR > CHANGE are stock's", tap(RIGHT) == 0 && tap(LEFT) == 0);
    change_window = 0x46c7d384u;
    playing = 1;
    check("while playing, RIGHT in ARR > CHANGE is taken but changes nothing", tap(RIGHT) == 1 && posted == 0 && !strcmp(last_message, "STOP TO CHANGE BOOK"));
    playing = 0;
    check("LEFT at book 1 changes nothing", tap(LEFT) == 1 && posted == 0);
    check("RIGHT posts stock's write job", tap(RIGHT) == 1 && posted == 1);
    check("a second press while it runs is ignored", tap(RIGHT) == 1 && posted == 1);
    job();
    check("the job wrote book 1 through stock's writer", stock_writes == 1);
    check("leaving book 1 kept its backup, arr01.bak .. arr08.bak", find("/SET/PROJ/arr01.bak") && find("/SET/PROJ/arr08.bak"));
    check("a book never used starts as 8 cleared arrangements", clears == 8);
    as_tick(0);
    check("the open list is drawn again with the new book's names, once", list_draws == 1 && (as_tick(0), list_draws == 1));
    check("a book never visited starts on arrangement 1", chosen == 0);
    msg_up = 1; as_tick(0);
    check("the module's job (stock's job 15) shows no box, so a message up after it is left alone", msg_up == 1 && closes == 0);
    msg_up = 0;
    msg_up = 1; as_tick(0);
    check("only that one: a later message stays", msg_up == 1);
    msg_up = 0;
    check("now on book 2, nothing changed, nothing written as arr09 yet", book() == 1 && cs1[CHG] == 0 && !find("/SET/PROJ/arr09.work"));

    mark(0x20); cs1[CHG] = 0x04;                   /* book 2's songs, one changed */
    int w = writes;
    job();
    check("a write on book 2 writes all 8 of arr09-arr16, not arr01-08", stock_writes == 1 && writes == w + 8 && find("/SET/PROJ/arr09.work") && find("/SET/PROJ/arr16.work") && cs1[CHG] == 0);
    w = writes;
    job();
    check("the SYNC job again, nothing edited: none rewritten (their files hold them)", writes == w);
    cs1[W(2) + 300] ^= 1; w = writes;
    job();
    check("one slot edited unmarked (as FUNC + PLAY's clear): only its file written", writes == w + 1);
    w = writes;
    as_writer(0x100b14f0u, 0, 0, 0);
    check("a job asking for none, with nothing changed: nothing written", writes == w);
    /* the list's FUNC + PLAY: an arrangement cleared without being marked changed */
    host_clear_arr(4); cs1[CHG] = 0;
    tap(LEFT); job(); as_tick(0); tap(RIGHT); job(); as_tick(0);
    check("a clear the list did not mark changed stays cleared after leaving the book", book() == 1 && cs1[W(4) + 30] == 0 && cs1[W(3) + 30] != 0);
    /* trig keys choose the book, as banks are chosen: the lit one does nothing, two held together nothing */
    for (int i = 0; i < 10; ++i) as_tick(0);
    tap(2); job(); as_tick(0);
    check("trig 3 in BOOKS: book 3", book() == 2);
    { int pp = posted; for (int i = 0; i < 10; ++i) as_tick(0); tap(2); as_tick(0); check("the trig of the book in use does nothing", posted == pp && book() == 2); }
    { int pp = posted; for (int i = 0; i < 10; ++i) as_tick(0); as_key(0, 1); as_key(2, 1); as_key(2, 0); as_key(0, 0); job(); as_tick(0);
      check("two trigs held together: only the first one's book", book() == 0 && posted == pp + 1); }
    for (int i = 0; i < 10; ++i) as_tick(0);
    tap(1); job(); as_tick(0);
    last_message[0] = 0; misc[0x1e + 672] = 1;                          /* a recorder state left in a track's other buffer (an old project) */
    tap(LEFT); job(); as_tick(0); tap(RIGHT); job(); as_tick(0);
    check("a state in a recorder's other buffer does not stop a book switch", book() == 1 && strcmp(last_message, "STOP TO CHANGE BOOK") != 0);
    misc[0x1e + 672] = 0;
    mark(0x20); job();                             /* book 2 as before, for the checks below */

    tap(RIGHT); job();                             /* to book 3, new */
    mark(0x30); cs1[CHG] = 1;
    tap(LEFT); job();                              /* back to book 2: book 3 written first */
    check("back on book 2: its songs and flags are in the slots", book() == 1 && marked(0x20) && cs1[CHG] == 0);
    check("book 3 went to arr17-arr24", find("/SET/PROJ/arr17.work") && find("/SET/PROJ/arr24.work"));
    tap(RIGHT); job();
    check("book 3's songs come back", book() == 2 && marked(0x30));
    chosen = 5; tap(LEFT); job(); as_tick(0);                       /* arrangement 6 chosen in book 3, then to book 2 */
    check("book 2 comes back on its own last choice, not book 3's", book() == 1 && chosen == 0);
    chosen = 2; tap(RIGHT); job(); as_tick(0);
    check("and book 3 on arrangement 6 again", book() == 2 && chosen == 5);
    check("with the list's cursor on it", list[7] == 5 && list[4] == 0);
    tap(LEFT); job(); tap(LEFT); job();
    check("back on book 1: its songs from the backup", book() == 0 && marked(0x10));
    int sw = stock_writes;
    check("arriving at book 1 marks all 8 changed, so stock rewrites arr01-08", cs1[CHG] == 0xff);
    job();
    check("then stock's writer writes them", stock_writes == sw + 1 && find("/SET/PROJ/arr03.work")->work[100] == cs1[W(2) + 100]);

    /* arr01-08 overwritten while the module was away: book 1 comes back from the backup and repairs them */
    tap(RIGHT); job();                             /* to book 2; the backup is fresh */
    mark(0x66);
    put_arr01_08();
    mark(0x20);
    tap(LEFT); job();
    check("damaged arr01-08: book 1 still comes back from its backup", book() == 0 && marked(0x10));
    job();
    { struct file *f = find("/SET/PROJ/arr03.work"); check("and stock's next write repairs arr01-08", f && f->work[100] == cs1[W(2) + 100]); }

    post_refuse = 1;
    tap(RIGHT);
    check("a refused job leaves the book as it is", book() == 0 && !strcmp(last_message, "CARD BUSY"));
    post_refuse = 7;
    tap(RIGHT);
    check("with no project loaded it says so", book() == 0 && !strcmp(last_message, "NO PROJECT"));
    post_refuse = 0;

    tap(RIGHT); job();                             /* book 2 */
    fail_read = 1;
    tap(LEFT); job();
    check("a file that will not read is reported", (as_tick(0), !strcmp(last_message, "BOOK FILE ERROR")));
    fail_read = 0;
    { uint8_t keep4 = find("/SET/PROJ/arr04.work")->work[9];
      int w = writes, sw = stock_writes; job();      /* a sync on book 1, read only in part, nothing edited */
      check("a sync on book 1 read only in part writes none of arr01-08 (stock's writer would write all 8)", writes == w && stock_writes == sw && find("/SET/PROJ/arr04.work")->work[9] == keep4);
    }
    tap(RIGHT); job(); tap(LEFT); job();
    check("nothing marked changed after it, so arr01-08 stay as they are", cs1[CHG] == 0 && find("/SET/PROJ/arr04.work")->work[9] == (uint8_t)(0x10 + (W(3) + 9) % 7));
    tap(RIGHT); job(); tap(LEFT); job();
    check("and book 1 comes back from arr01-08, the backup left alone", book() == 0 && marked(0x10));

    /* the owner's review (#1737): a backup file missing, unreadable, or written only in part */
    tap(RIGHT); job(); as_tick(0);                 /* book 2; book 1's backup is fresh */
    mark(0x20); cs1[CHG] = 0;
    files_remove("/SET/PROJ/arr03.bak");           /* the owner's case: one backup file missing */
    { uint8_t keep3 = find("/SET/PROJ/arr03.work")->work[100];
      tap(LEFT); job(); as_tick(0);
      check("a missing arr03.bak: slot 3 comes from arr03.work, unmarked", book() == 0 && cs1[W(2) + 100] == keep3 && !(cs1[CHG] & 0x04));
      check("the slots that read from their backup are marked, so arr01-08 are repaired", (cs1[CHG] & 0xfb) == 0xfb);
      job();
      check("and the next save leaves arr03.work as it was, not empty", find("/SET/PROJ/arr03.work")->work[100] == keep3); }
    tap(RIGHT); job(); as_tick(0);                 /* book 2 again; a full backup is written */
    mark(0x20); cs1[CHG] = 0;
    fail_read_path = "/SET/PROJ/arr05.bak";        /* one backup file there but not readable */
    { uint8_t keep5 = find("/SET/PROJ/arr05.work")->work[100];
      tap(LEFT); job(); as_tick(0);
      check("an unreadable arr05.bak: slot 5 comes from arr05.work, unmarked", book() == 0 && cs1[W(4) + 100] == keep5 && !(cs1[CHG] & 0x10));
      job();
      check("and the next save leaves arr05.work as it was", find("/SET/PROJ/arr05.work")->work[100] == keep5); }
    fail_read_path = 0;
    /* a backup write that fails half way when leaving book 1 is never read back */
    mark(0x10); cs1[CHG] = 0xff; job();          /* book 1 as it should be, written to arr01-08 */
    fail_bak_writes_after = 3;
    for (int n = 0; n < 8; ++n) cs1[W(n) + 200] ^= 1;  /* every slot edited: all 8 backups written */
    tap(RIGHT); job(); as_tick(0);
    fail_bak_writes_after = -1;
    mark(0x20);
    { uint8_t want = find("/SET/PROJ/arr07.work")->work[100];
      find("/SET/PROJ/arr07.bak")->work[100] = (uint8_t)(want + 1);  /* the stale backup differs from arr07.work */
      tap(LEFT); job(); as_tick(0);
      check("after a partial backup, book 1 comes from arr01-08, nothing marked", book() == 0 && cs1[W(6) + 100] == want && cs1[CHG] == 0); }

    /* the owner's review (#1737): an existing arrangement file that fails to open once is not "no such file" */
    tap(RIGHT); job(); as_tick(0);                 /* book 2 */
    mark(0x20); cs1[CHG] = 0xff; job();            /* book 2's songs saved to arr09-16 */
    { uint8_t keep11 = find("/SET/PROJ/arr11.work")->work[100];
      tap(RIGHT); job(); as_tick(0);               /* book 3 */
      fail_open_path = "/SET/PROJ/arr11.work"; fail_opens = 1;
      last_message[0] = 0;
      tap(LEFT); job(); as_tick(0);                /* back to book 2: arr11.work does not open this once */
      check("arr11.work there but not opened: reported as a book file error", book() == 1 && !strcmp(last_message, "BOOK FILE ERROR"));
      as_host_reinstall(); as_modules_ready();      /* the owner's review: the module reloads before the next sync */
      check("after a reinstall it still knows book 2 was read only in part", book() == 1);
      int w0 = writes; job();                      /* the next sync, nothing edited */
      check("the next sync writes none of book 2's files", writes == w0);
      check("and arr11.work keeps its saved arrangement", find("/SET/PROJ/arr11.work")->work[100] == keep11);
      cs1[W(0) + 100] ^= 0x5a; cs1[CHG] = 0x01; job();   /* an edit of slot 1 on that book */
      check("an edit on that book is still saved, to arr09.work only", find("/SET/PROJ/arr09.work")->work[100] == cs1[W(0) + 100] && find("/SET/PROJ/arr11.work")->work[100] == keep11);
      fail_open_path = 0; fail_opens = 0;
      /* the same after Undo: this copy comes back with its memory from before the failed read (another build ran) */
      tap(RIGHT); job(); as_tick(0);              /* book 3 */
      as_host_keep_memory();
      fail_open_path = "/SET/PROJ/arr11.work"; fail_opens = 1;
      tap(LEFT); job(); as_tick(0);                /* the failed read happens in another build's trial */
      fail_open_path = 0; fail_opens = 0;
      as_host_back_memory(); as_modules_ready();
      { int w1 = writes; job();
        check("back after Undo: the next sync still writes nothing of book 2", book() == 1 && writes == w1 && find("/SET/PROJ/arr11.work")->work[100] == keep11); }
      tap(RIGHT); job(); tap(LEFT); job(); as_tick(0);
      check("opened again later, arr11.work reads into slot 3", book() == 1 && cs1[W(2) + 100] == keep11);
      tap(RIGHT); job();
      fail_open_path = "/SET/PROJ/arr11.work"; fail_opens = 1; fail_exists = 1;
      tap(LEFT); job(); as_tick(0);                /* the open and the exists check fail once, the second open works */
      check("a failed open and a failed exists check: the second open reads it", book() == 1 && cs1[W(2) + 100] == keep11 && cs1[CHG] == 0);
      fail_open_path = 0; fail_opens = 0; fail_exists = 0; }
    mark(0x20); cs1[CHG] = 0xff; job();            /* book 2 saved as before the edit, for the cases below */
    tap(LEFT); job(); as_tick(0);                  /* back to book 1 */

    /* reinstalls and power cycles */
    tap(RIGHT); job();
    check("on book 2", book() == 1 && marked(0x20));
    as_host_reinstall(); as_modules_ready();
    check("reinstalled without a project load: the slots still hold book 2, and it knows", book() == 1);
    mark(0x10);                                    /* a power cycle: stock read arr01-08 (book 1) into the slots */
    as_host_reinstall(); as_modules_ready();
    check("after a power cycle the record's book 2 is only taken as edited-only until the names are compared", book() == 1);
    job();
    check("after a power cycle the slots hold book 1, and it knows once a card job compared the names", book() == 0);
    as_modules_ready();
    check("a second ev_modules_ready changes nothing", book() == 0);
    tap(RIGHT); job();
    check("from there, book 2's own songs come back", book() == 1 && marked(0x20));
    /* the developer's MKI, 9 December 2026: after an update the module took book 2's slots for book 1 (how its record
     * came to say book 1 is not known); the names now put it right in the next card job, and nothing is written */
    rec[4] = 0; rec[8] ^= 0xff;                    /* the record says book 1, and its fingerprint does not match */
    as_host_reinstall(); as_modules_ready();
    check("a start whose record says book 1 over book 2's slots: book 1 until a card job", book() == 0);
    { int w0 = writes; job();
      check("the card job finds book 2's names: book 2, nothing written", book() == 1 && marked(0x20) && writes == w0); }

    as_project_load(); as_project_loaded();       /* stock's first job: it only checks the files */
    check("while stock's first load job runs, the slots still hold book 2, and it knows", book() == 1 && marked(0x20));
    { int sw0 = stock_writes; cs1[CHG] = 1; job();   /* a write between the two jobs (the developer's book 1 loss) */
      check("a write between the two jobs saves book 2 to its own files, never arr01-08", stock_writes == sw0 && book() == 1); }
    as_project_new(); mark(0x10);                 /* the second: the new-project step, then arr01-08 into the slots */
    check("a project load: book 1", book() == 0);

    /* a kept build on book 2; a trial of another build switches to book 1; the kept build comes back with its memory */
    tap(RIGHT); job();
    check("the kept build on book 2", book() == 1 && marked(0x20));
    as_host_keep_memory();
    as_host_reinstall(); as_modules_ready();       /* the trial build */
    check("the trial build sees book 2", book() == 1);
    tap(LEFT); job();
    check("and switches to book 1", book() == 0 && marked(0x10));
    as_host_back_memory(); as_modules_ready();     /* rolled back: the kept build, its memory saying book 2 */
    check("the kept build does not trust its old memory: book 1", book() == 0);
    w = writes;
    cs1[CHG] = 1; job();
    check("so a write goes to arr01-08, not book 1's songs into arr09-arr16", stock_writes > 0 && find("/SET/PROJ/arr09.work")->work[50] == (uint8_t)(0x20 + (W(0) + 50) % 7));
    as_modules_ready();
    check("with nothing else run since, its own memory stands", book() == 0);

    /* SAVE PROJECT and RELOAD PROJECT */
    tap(RIGHT); job();
    int before = file_count();
    as_project_stored();
    check("SAVE PROJECT copies arr09-arr24 and arrbook to .strd, and nothing past them", find("/SET/PROJ/arr09.strd") && find("/SET/PROJ/arr24.strd") && !find("/SET/PROJ/arr25.strd") && find("/SET/PROJ/arrbook.strd") && file_count() == before + 17);
    host_dir = ""; before = file_count();          /* stock answered no project directory */
    as_project_stored(); as_project_reloaded();
    check("SAVE or RELOAD with no project directory writes nothing (not to the card's root)", file_count() == before && !find("/arrlists.strd") && !find("/arr09.strd"));
    host_dir = "/SET/PROJ";
    mark(0x55); cs1[CHG] = 1; job();               /* book 2 edited and written after the save */
    as_project_reloaded(); as_project_new(); mark(0x10);
    check("RELOAD PROJECT leaves the slots on book 1", book() == 0);
    tap(RIGHT); job();
    check("book 2 is as saved, not as edited after", book() == 1 && marked(0x20));


    /* a project load comes back to the book and arrangement it was left on */
    while (book() != 2) { tap(book() < 2 ? RIGHT : LEFT); job(); as_tick(0); }
    chosen = 4; job();                             /* book 3, arrangement 5, SYNC */
    as_key(0x2d, 1); as_key(0x2e, 1); as_key(0x2e, 0); as_key(0x2d, 0); arr_mode = 0; as_tick(0);  /* left in pattern mode */
    as_project_load(); as_project_loaded();
    { int p1 = posted; for (int i = 0; i < 300; ++i) as_tick(0);
      check("no return switch between stock's two load jobs, however long the gap", posted == p1 && book() == 2); }
    as_project_new(); mark(0x10); chosen = 1;      /* LOAD's new-project step, then arr01-08 */
    check("after stock's new-project step: book 1, as stock loaded it", book() == 0);
    settle();
    post_refuse = 3; as_tick(0); as_tick(0);
    check("while stock is still loading, it waits", book() == 0 && cs1[CHG] == 0);
    post_refuse = 0; as_tick(0); job(); as_tick(0);
    check("then it goes back to book 3, arrangement 5 under the list's cursor", book() == 2 && marked(0x30) && list[11] == 4);
    check("left in pattern mode: it stays in pattern mode, nothing chosen (its first row's mutes and tempo would apply)",
          arr_mode == 0 && chosen == 1);
    arr_mode = 1; as_tick(0);
    check("arranger mode on: arrangement 5 chosen then", chosen == 4);
    job();                                         /* SYNC */
    mode_wanted = 0; arr_mode = 0; as_tick(0);     /* LOAD switches it off and clears the byte as it starts ... */
    job();                                         /* ... and saves the project before loading it */
    as_project_load(); as_project_loaded();
    check("left in arranger mode: during the load, the byte stock applies at its end says arranger", mode_wanted == 1);
    as_project_new(); mark(0x10); arr_mode = mode_wanted;  /* stock's end of the load applies it */
    settle(); job(); as_tick(0); as_tick(0);
    for (int i = 0; i < 130; ++i) as_tick(0);     /* two seconds of quiet */
    check("after LOAD: arranger mode, on book 3", arr_mode == 1 && book() == 2);
    as_key(0x2d, 1); as_key(0x2e, 1); as_key(0x2e, 0); as_key(0x2d, 0); arr_mode = 0; as_tick(0);  /* FUNC + PATTERN: off */
    job();                                         /* SYNC in pattern mode */
    mode_wanted = 0; as_tick(0); job();            /* LOAD: off, save, load */
    as_project_load(); as_project_loaded();
    check("switched off by the musician: LOAD leaves pattern mode", mode_wanted == 0);
    as_project_new(); mark(0x10); settle(); job(); for (int i = 0; i < 130; ++i) as_tick(0);
    check("and nothing turns it on", arr_mode == 0 && book() == 2);
    /* RELOAD PROJECT: where it was saved, not where it was left after */
    as_project_stored();                           /* saved on book 3, arrangement 5 */
    tap(LEFT); job(); as_tick(0); chosen = 6; job();  /* book 2, arrangement 7, SYNC */
    as_project_reloaded(); as_project_load(); as_project_new(); mark(0x10);   /* no ev_banks_loaded after a reload */
    settle(); job(); as_tick(0);
    check("RELOAD PROJECT comes back to where it was saved: book 3, nothing chosen in pattern mode", book() == 2 && chosen == 6);
    job(); as_tick(0);
    check("a card job meanwhile keeps arrangement 5 as the book's choice", (arr_mode = 1, as_tick(0), chosen == 4));
    arr_mode = 0;
    /* right after a RELOAD in arranger mode, stock refuses the choice for a few frames */
    as_project_stored();
    tap(LEFT); job(); as_tick(0); chosen = 6; job();
    as_project_reloaded(); as_project_new(); mark(0x10); settle(); job();
    select_busy = 5; chosen = 1;
    as_tick(0); arr_mode = 1;
    for (int i = 0; i < 10; ++i) as_tick(0);
    check("a refused choice is tried again until stock takes it: book 3, arrangement 5", book() == 2 && chosen == 4 && select_busy == 0);
    arr_mode = 0;
    /* RELOAD in arranger mode: stock's end of the load turned it on over book 1; the return applies it again */
    as_project_stored();
    tap(LEFT); job(); as_tick(0); chosen = 6; job();
    { int a0 = applies;
      arr_mode = 1; as_project_reloaded(); as_project_new(); mark(0x10); settle(); job();
      for (int i = 0; i < 3; ++i) as_tick(0);
      check("after RELOAD in arranger mode the return applies arranger mode again, once", applies == a0 + 1 && arr_mode == 1 && book() == 2);
      tap(LEFT); job(); for (int i = 0; i < 3; ++i) as_tick(0);
      check("a LEFT/RIGHT switch never does", applies == a0 + 1);
      tap(RIGHT); job(); for (int i = 0; i < 3; ++i) as_tick(0);
      arr_mode = 0; }
    /* RELOAD as the unit raised it the second time: the reload, stock's new-project step, and no ev_banks_load */
    as_project_stored();                           /* saved on book 3, arrangement 5 */
    tap(LEFT); job(); as_tick(0); chosen = 6; job();
    as_project_reloaded(); as_project_new(); mark(0x10);
    settle(); job(); as_tick(0);
    arr_mode = 1; as_tick(0);
    check("RELOAD without ev_banks_load still comes back: book 3, arrangement 5", book() == 2 && chosen == 4);
    arr_mode = 0;
    /* in pattern mode the musician chooses another before arranger mode goes on: that choice stands */
    as_project_stored();
    tap(LEFT); job(); as_tick(0); chosen = 6; job();
    as_project_reloaded(); as_project_new(); mark(0x10);
    settle(); job(); as_tick(0);
    chosen = 2; as_tick(0); arr_mode = 1;
    for (int i = 0; i < 3; ++i) as_tick(0);
    check("a choice of the musician's in pattern mode stands once arranger mode is on", book() == 2 && chosen == 2);
    arr_mode = 0;
    as_project_load(); as_project_loaded(); as_project_new(); mark(0x10); settle(); job(); as_tick(0);
    /* saved on book 1: a load stays there, with no job */
    while (book() != 0) { tap(LEFT); job(); as_tick(0); }
    job();
    int p0 = posted;
    as_project_load(); as_project_loaded(); as_project_new(); mark(0x10); settle(); job(); as_tick(0);
    check("left on book 1: it stays on book 1, with no job", book() == 0 && posted == p0 && marked(0x10));
    tap(RIGHT); job(); as_tick(0);                 /* book 2 again for the label checks */

    /* the label in ARR > CHANGE */
    memset(lcd, 0, sizeof lcd);
    as_draw(lcd);
    check("BOOK 2 knocked out of a solid box at the top right", lit(103, 0) && !lit(102, 0) && lit(127, 8) && !lit(105, 2) && !lit(124, 2) && !lit(126, 2) && lit(120, 2));
    for (int i = 0; i < 10; ++i) { tap(RIGHT); job(); }
    memset(lcd, 0, sizeof lcd);
    as_draw(lcd);
    check("book 12: two digits, 1 then 2, the box wider", book() == 11 && lit(99, 0) && !lit(101, 2) && lit(120, 2) && !lit(121, 2) && !lit(120, 3) && !lit(124, 2) && !lit(126, 2));
    for (int i = 0; i < 4; ++i) { tap(RIGHT); job(); }
    check("book 16 is the last", book() == 15 && tap(RIGHT) == 1 && book() == 15);
    mark(0x77); cs1[CHG] = 1; job();
    check("book 16 is arr121-arr128", find("/SET/PROJ/arr121.work") && find("/SET/PROJ/arr128.work"));
    memset(lcd, 0xff, sizeof lcd);
    as_draw(lcd);
    check("drawn the same over a lit background", lit(99, 0) && !lit(101, 2));
    change_window = 0;
    memset(lcd, 0, sizeof lcd);
    as_draw(lcd);
    check("nothing drawn outside ARR > CHANGE", !lit(99, 0) && !lit(127, 8));
    main_screen(); as_draw(lcd);
    check("the main screen's mode icon is left alone", lit(44, 33) && !lit(45, 33) && lit(45, 34));
    int d = list_draws;
    post_refuse = 0; change_window = 0x46c7d384u; tap(LEFT); change_window = 0; job(); as_tick(0);
    check("a switch that ends with the list closed draws nothing", list_draws == d);

    /* setlists: CUE + YES adds, CUE + LEFT/RIGHT moves an arrangement in its book, arrlists.work with the project */
    files_remove("/SET/PROJ/arrlists.work"); files_remove("/SET/PROJ/arrlists.strd");
    files_remove("/SET/PROJ/arrbook.work");          /* a new project: none of the module's files */
    as_project_new(); mark(0x10); cs1[CHG] = 0; chosen = 0;   /* a new project: book 1, no setlists */
    job();                                            /* stock's job done: the slots changed, so book 1 */
    for (unsigned n = 0; n < SLOTS; ++n) { char nm[17]; snprintf(nm, sizeof nm, "SONG %c", 'A' + n); memset(&cs1[W(n)], 0, 16); memcpy(&cs1[W(n)], nm, strlen(nm)); }
    change_window = 0x46c7d384u;
    choose(2);
    as_key(CUE, 1);
    check("CUE + YES in ARR > CHANGE is taken", tap(YES) == 1);
    as_key(CUE, 0);
    check("and says what it added where", !strcmp(last_message, "B1 3 ADDED TO LIST 1"));
    check("YES alone stays stock's", tap(YES) == 0);
    { struct file *f = find("/SET/PROJ/arrlists.work"); check("nothing written before the next sync", !f); }
    job();
    { struct file *f = find("/SET/PROJ/arrlists.work");
      check("the next sync writes arrlists.work: one song, book 1 arrangement 3, its name", f && !memcmp(f->work, "ASL2", 4) && f->work[8] == 1 && f->work[24] == 0 && f->work[25] == 2 && !memcmp(&f->work[26], "SONG C", 6)); }
    choose(5);
    as_key(CUE, 1); as_key(YES, 1); as_key(YES, 1); as_key(YES, 0); as_key(CUE, 0);   /* a held YES repeats */
    job();
    check("a held YES adds once", lists_count(0) == 2 && !strcmp(last_message, "B1 6 ADDED TO LIST 1"));
    memcpy(&cs1[W(2)], "INTRO", 6); job();
    check("a renamed song's new name is in the setlist after the next sync", !memcmp(entry(0, 0) + 2, "INTRO", 6));
    /* moving: arrangement 3 (in the setlist, chosen) one place down */
    chosen = 2; choose(2);
    uint8_t a3 = cs1[W(2) + 100], a4 = cs1[W(3) + 100], s3 = cs1[S(2) + 100], f3 = cs1[FLAGS + 2], f4 = cs1[FLAGS + 3];
    int q0 = posted;
    as_key(CUE, 1);
    check("CUE + RIGHT in ARR > CHANGE is taken", tap(RIGHT) == 1);
    as_key(CUE, 0);
    check("arrangements 3 and 4 changed places, working and saved copies and flags", cs1[W(3) + 100] == a3 && cs1[W(2) + 100] == a4 && cs1[S(3) + 100] == s3 && cs1[FLAGS + 3] == f3 && cs1[FLAGS + 2] == f4);
    check("both are marked changed, so the next sync writes them", (cs1[CHG] & 0x0c) == 0x0c && posted == q0);
    check("the choice, the list's cursor and the chosen arrangement go with it", list[11] == 3 && list[7] == 3 && chosen == 3);
    job();
    check("the setlist still points at the same song, now arrangement 4", entry(0, 0)[1] == 3 && !memcmp(entry(0, 0) + 2, "INTRO", 6));
    check("and arr03/arr04 hold the swapped arrangements", find("/SET/PROJ/arr04.work")->work[100] == a3 && find("/SET/PROJ/arr03.work")->work[100] == a4);
    choose(0); cs1[CHG] = 0;                        /* the sync before set its bits, as stock's writer does */
    as_key(CUE, 1); tap(LEFT); as_key(CUE, 0);
    check("nothing moves above arrangement 1", list[11] == 0 && cs1[CHG] == 0);
    playing = 1; choose(3); cs1[CHG] = 0;
    as_key(CUE, 1); tap(LEFT); as_key(CUE, 0);
    playing = 0;
    check("while playing it says so and moves nothing", !strcmp(last_message, "STOP TO MOVE") && cs1[CHG] == 0 && cs1[W(3) + 100] == a3);
    p0 = posted;
    as_key(CUE, 1); tap(RIGHT); as_key(CUE, 0);
    check("CUE + RIGHT never switches the book", book() == 0 && posted == p0);
    as_key(CUE, 1); tap(LEFT); as_key(CUE, 0); job();          /* back as they were */
    /* a full setlist */
    for (int i = 0; i < 14; ++i) { as_key(CUE, 1); tap(YES); as_key(CUE, 0); }
    job();
    check("16 songs fill a setlist", lists_count(0) == 16);
    as_key(CUE, 1); tap(YES); as_key(CUE, 0); job();
    check("a 17th is refused, and it says so", lists_count(0) == 16 && !strcmp(last_message, "LIST 1 IS FULL"));
    /* SAVE, RELOAD, LOAD, a new project */
    as_project_stored();
    check("SAVE PROJECT copies arrlists.work to arrlists.strd", find("/SET/PROJ/arrlists.strd") && find("/SET/PROJ/arrlists.strd")->work[8] == 16);
    find("/SET/PROJ/arrlists.work")->work[8] = 3;                /* edited since */
    as_project_reloaded(); as_project_new(); job();
    as_key(CUE, 1); tap(YES); as_key(CUE, 0); job();
    check("RELOAD PROJECT brings the saved setlists back", lists_count(0) == 16 && !strcmp(last_message, "LIST 1 IS FULL"));
    files_remove("/SET/PROJ/arrlists.work"); files_remove("/SET/PROJ/arrbook.work");   /* a new project's directory */
    as_project_new(); cs1[W(7) + 300] ^= 1; job();    /* stock's new project changes the slots (names kept for below) */
    as_key(CUE, 1); tap(YES); as_key(CUE, 0); job();
    check("a new project starts with empty setlists", lists_count(0) == 1);
    as_project_stored();
    find("/SET/PROJ/arrlists.work")->work[8] = 5;
    as_project_load(); as_project_new(); job();
    as_key(CUE, 1); tap(YES); as_key(CUE, 0); job();
    check("a project load reads arrlists.work", lists_count(0) == 6);
    files_remove("/SET/PROJ/arrlists.strd");
    as_project_reloaded(); as_project_new(); job();
    check("RELOAD of a project saved before it had setlists: none, written so", lists_count(0) == 0);
    find("/SET/PROJ/arrlists.work")->work[0] = 'X';
    as_project_load(); as_project_new(); job();
    as_key(CUE, 1); tap(YES); as_key(CUE, 0); job();
    check("an arrlists.work that is not ours reads as no setlists", lists_count(0) == 1);
    memset(lcd, 0, sizeof lcd);
    as_draw(lcd);
    check("LIST 1 knocked out of a solid box at the bottom right", lit(105, 55) && !lit(102, 55) && lit(127, 63) && !lit(105, 57) && !lit(105, 61) && lit(106, 57) && !lit(124, 58) && lit(123, 57));
    check("BOOK 1 still at the top right", lit(103, 0) && !lit(105, 2));
    change_window = 0;
    as_key(CUE, 1);
    check("CUE + YES outside ARR > CHANGE stays stock's", tap(YES) == 0);
    as_key(CUE, 0);

    /* the SETLSTS page (the Arranger menu's CHAIN item): setlist 1 holds one song here (INTRO, now arrangement 4) */
    change_window = 0x46c7d384u;
    for (unsigned n = 0; n < 3; ++n) { choose(n == 0 ? 0 : n == 1 ? 4 : 7); as_key(CUE, 1); tap(YES); as_key(CUE, 0); }
    change_window = 0;
    job();
    check("four songs in setlist 1 for the page checks", lists_count(0) == 4);
    page_draw();
    check("nothing of the page before it is opened", ntexts == 0);
    as_setlists_open();
    page_draw();
    check("the page: SETLIST 1 and its count on the title row", !strcmp(text_at(4), "1:SETLIST 1") && !strcmp(texts[1].t, "4/16"));
    check("its songs as book.arrangement and name", !strcmp(text_at(12), "1.4 INTRO") && !strcmp(text_at(19), "1.1 SONG A") && !strcmp(text_at(26), "1.5 SONG E") && !strcmp(text_at(33), "1.8 SONG H"));
    check("the title row inverted, the first song under the cursor too", lit(60, 3) && lit(100, 11) && !lit(100, 18));
    check("UP/DOWN are the page's; PLAY stays stock's", tap(DOWN) == 1 && tap(UP) == 1 && tap(PLAY) == 0);
    tap(DOWN); tap(DOWN); page_draw();
    check("DOWN moves the cursor", lit(100, 25) && !lit(100, 11));
    as_key(CUE, 1); tap(LEFT); as_key(CUE, 0); job();
    check("CUE + LEFT moves the song up, and the cursor with it", entry(0, 1)[1] == 4 && entry(0, 2)[1] == 0 && (page_draw(), lit(100, 18)));
    as_key(FUNC, 1);
    check("FUNC + PLAY is the page's", tap(PLAY) == 1);
    as_key(FUNC, 0); job();
    check("and takes the song out of the setlist, the arrangement left in its book", lists_count(0) == 3 && entry(0, 1)[1] == 0 && !memcmp(&cs1[W(4)], "SONG E", 6));
    for (int i = 0; i < 5; ++i) tap(DOWN);
    page_draw();
    check("the cursor stops at the last song", lit(100, 25) && !lit(100, 32));
    /* FUNC + YES: the setlist's name, in stock's name editor */
    as_key(FUNC, 1);
    check("FUNC + YES on the page is the page's", tap(YES) == 1);
    as_key(FUNC, 0);
    check("and opens stock's name editor on the setlist's name, the page closed", named != 0 && (page_draw(), ntexts == 0));
    memcpy(named, "GIG 1          ", 16); named[15] = 0;   /* typed, padded with spaces as the editor does */
    as_list_named(1); job();
    as_setlists_open(); page_draw();
    check("the page's title is its number and name", !strcmp(text_at(4), "1:GIG 1"));
    check("kept in arrlists.work with the next sync", !memcmp(find("/SET/PROJ/arrlists.work")->work + 24 + 16 * 16 * 18, "GIG 1", 5));
    tap(UP); tap(UP); tap(DOWN);                     /* the cursor on song 2 of 3 */
    as_key(FUNC, 1); tap(REC); as_key(FUNC, 0);
    check("FUNC + REC copies the song under the cursor", !strcmp(last_message, "COPIED SONG"));
    check("STOP alone stays the transport's", tap(STOP) == 0);
    as_key(FUNC, 1);
    check("FUNC + STOP is the page's", tap(STOP) == 1);
    as_key(FUNC, 0); job();
    check("and pastes it after the cursor: four songs, the copy third", lists_count(0) == 4 && entry(0, 2)[0] == entry(0, 1)[0] && entry(0, 2)[1] == entry(0, 1)[1]);
    as_key(FUNC, 1); tap(PLAY); as_key(FUNC, 0); job();   /* the copy out again */
    check("FUNC + PLAY takes the pasted copy out again", lists_count(0) == 3);
    as_key(CUE, 1); as_key(FUNC, 1); tap(REC); as_key(FUNC, 0); as_key(CUE, 0);
    check("CUE + FUNC + REC copies the whole setlist", !strcmp(last_message, "COPIED LIST 1"));
    tap(RIGHT); as_key(FUNC, 1); tap(STOP); as_key(FUNC, 0); job();
    check("FUNC + STOP on setlist 2 pastes all three", lists_count(1) == 3 && entry(1, 0)[1] == entry(0, 0)[1] && entry(1, 2)[1] == entry(0, 2)[1]);
    for (int i = 0; i < 3; ++i) { as_key(FUNC, 1); tap(PLAY); as_key(FUNC, 0); }   /* setlist 2 empty again */
    job(); tap(LEFT);
    tap(RIGHT); page_draw();
    check("RIGHT shows setlist 2, empty", !strcmp(text_at(4), "2:SETLIST 2") && !strcmp(text_at(12), "EMPTY"));
    tap(NO); page_draw();
    check("NO closes the page", ntexts == 0);
    change_window = 0x46c7d384u; choose(1);
    as_key(CUE, 1); tap(YES); as_key(CUE, 0);
    check("and CUE + YES now adds to setlist 2", !strcmp(last_message, "B1 2 ADDED TO LIST 2"));
    memset(lcd, 0, sizeof lcd); as_draw(lcd);
    check("LIST 2 shown in ARR > CHANGE", !lit(124, 57) && !lit(126, 57));
    change_window = 0; job();
    for (int i = 0; i < 9; ++i) { change_window = 0x46c7d384u; choose(i % 8); as_key(CUE, 1); tap(YES); as_key(CUE, 0); }
    change_window = 0; job();
    as_setlists_open(); for (int i = 0; i < 9; ++i) tap(DOWN); page_draw();
    check("a long setlist scrolls: the cursor's song on the last row", lit(100, 54) && !lit(100, 47) && !strcmp(text_at(54), "1.1 SONG A") && !strcmp(text_at(12), "1.3 SONG D"));
    /* installed into an open project: its setlists are read by a card job before they are shown or added to */
    as_host_reinstall(); as_modules_ready();
    { int pp = posted; change_window = 0x46c7d384u; choose(1);
      as_key(CUE, 1); tap(YES); as_key(CUE, 0); change_window = 0;
      check("after an install, CUE + YES first reads the setlists: a card job, READING SETLISTS, nothing added", posted == pp + 1 && !strcmp(last_message, "READING SETLISTS"));
      as_setlists_open(); page_draw();
      check("the page meanwhile says READING", !strcmp(text_at(12), "READING...") && posted == pp + 1);
      job(); page_draw();
      check("once read, the page shows setlist 2 with its ten songs", !strcmp(text_at(4), "2:SETLIST 2") && !strcmp(texts[1].t, "10/16"));
      tap(NO); }
    as_project_load(); page_draw();
    check("a project load closes the page", ntexts == 0);
    as_project_new(); job();

    /* playing a setlist: B2 3, B1 2, B1 5 (one song from another book's file, two from the slots) */
    memset(&misc[0x80006694u - 0x80004f00u], 0xff, 4);
    files_remove("/SET/PROJ/arrlists.work"); files_remove("/SET/PROJ/arrbook.work");
    as_project_new();                                 /* a new project, not a load: no setlists */
    mark(0x10); cs1[CHG] = 0xff; job();               /* book 1, saved */
    change_window = 0x46c7d384u;
    tap(RIGHT); job(); as_tick(0);
    mark(0x20); cs1[CHG] = 0xff; job();               /* book 2, saved as arr09-16 */
    choose(2); as_key(CUE, 1); tap(YES); as_key(CUE, 0);
    tap(LEFT); job(); as_tick(0);                     /* back to book 1 */
    choose(1); as_key(CUE, 1); tap(YES); as_key(CUE, 0);
    choose(4); as_key(CUE, 1); tap(YES); as_key(CUE, 0);
    change_window = 0; job();
    check("the setlist: B2 3, B1 2, B1 5", book() == 0 && lists_count(0) == 3 && entry(0, 0)[0] == 1 && entry(0, 0)[1] == 2 && entry(0, 2)[1] == 4);
    uint8_t s0 = find("/SET/PROJ/arr11.work")->work[100], s1 = cs1[W(1) + 100], s2 = cs1[W(4) + 100], b7 = cs1[W(6) + 100], b8 = cs1[W(7) + 100];
    uint8_t saved2 = find("/SET/PROJ/arr02.work")->saved[100];
    chosen = 4; as_setlists_open(); page_draw();
    check("the page opened stopped: the cursor on the arrangement chosen now (B1 5, the third song)", lit(100, 25) && !lit(100, 11));
    tap(NO); chosen = 0;
    playing = 1; as_setlists_open(); tap(UP); tap(UP); tap(YES);
    check("YES while playing: it says so and starts nothing", !strcmp(last_message, "STOP TO START") && (page_draw(), ntexts > 0));
    playing = 0;
    int pp = posted; tap(YES);
    check("YES on the first song posts the card job and closes the page", posted == pp + 1 && (page_draw(), ntexts == 0));
    job();
    check("the first two songs in slots 7 and 8: one from book 2's file, one from book 1's slot", cs1[W(6) + 100] == s0 && cs1[W(7) + 100] == s1);
    as_tick(0);
    check("the first song chosen, the second chained, arranger mode on", chosen == 6 && chain() == 7 && arr_mode == 1);
    stock_chain(); as_tick(0);
    check("past the first song: the third into the freed slot 7, chained", chosen == 7 && cs1[W(6) + 100] == s2 && chain() == 6);
    as_setlists_open(); page_draw();
    check("the page opened while it plays: the cursor on the song playing (the second)", lit(100, 18) && !lit(100, 11));
    tap(NO);
    memset(&misc[0x80006694u - 0x80004f00u], 0xff, 4); as_tick(0);   /* something clears the chain mid-song */
    { int e0 = events;
      memset(&misc[0x80006694u - 0x80004f00u], 0xff, 4); as_tick(0);
      check("and stock's arranger event is posted, so the rows are drawn with it", chain() == 6 && events == e0 + 1);
      check("the chain row names the next song (its first 14 characters)", chain_text[0] == '>' && !memcmp(&chain_text[1], &cs1[W(6)], 14) && chain_text[15] == 0); }
    check("a chain cleared while a song plays is set again the next frame", chain() == 6 && cs1[W(6) + 100] == s2);
    cs1[W(7) + 200] ^= 0xff;                         /* the second song edited while it plays */
    uint8_t edited = cs1[W(7) + 200];
    { int w = writes; job();
      check("a save while the setlist plays writes none of the book's files", writes == w && find("/SET/PROJ/arr07.work")->work[100] == b7); }
    { int c0 = count_resets; playing = 1; step_at(60); stock_chain(); as_tick(0);
      check("the hand-over seen ahead of the boundary: the counters not reset yet", count_resets == c0);
      step_at(63); as_tick(0);
      check("the old song's last steps: still not", count_resets == c0);
      step_at(0); as_tick(0);
      check("the step counter back at the new row's start: the counters reset once, as START does", count_resets == c0 + 1);
      step_at(1); as_tick(0); step_at(0); as_tick(0);
      check("and only once: the next wrap inside the song is stock's", count_resets == c0 + 1);
      playing = 0; }
    as_tick(0);
    check("past the second song: the last one plays, nothing chained (it ends as stock ends any arrangement)", chosen == 6 && chain() == 0xffffffffu);
    { int e0 = events; memset(&misc[0x80006694u - 0x80004f00u], 0, 4); as_tick(0);
      check("a chain that appears on the last song is taken away again, the rows drawn again", chain() == 0xffffffffu && events == e0 + 1); }
    playing = 0; as_tick(0);
    check("stopped at its end, the last song stays chosen", chosen == 6 && cs1[W(6) + 100] == s2);
    change_window = 0x46c7d384u; pp = posted; as_tick(0);
    check("opening ARR > BOOKS over a setlist ends nothing", posted == pp);
    { struct file *f = create("/SET/PROJ/arr10.work"); memset(f->work, 0, BLOCK); memcpy(f->work, "SONG TEN", 9);
      int ps = posted;
      tap(RIGHT);
      check("RIGHT there only shows book 2: its names read by a card job, nothing switched", posted == ps + 1 && book() == 0);
      job(); as_tick(0);
      as_list_row(0, 0, 4, 0, 0, 0, 0, 0, ' ', 2, 0x10000004u + 1u * BLOCK);
      check("row 2 names book 2's arrangement 2", host_row_text && !strcmp(host_row_text, "SONG TEN"));
      check("and the setlist still on, its songs in slots 7 and 8", (rec[7] & 0x80) && book() == 0);
      choose(1); as_key(CUE, 1); tap(YES); as_key(CUE, 0);
      check("CUE + YES adds book 2's arrangement 2", !strncmp(last_message, "B2 2 ADDED TO LIST", 18));
      as_host_drop_last();                         /* the setlist as the checks after this expect it */
      tap(LEFT);
      as_list_row(0, 0, 4, 0, 0, 0, 0, 0, ' ', 2, 0x10000004u + 1u * BLOCK);
      check("LEFT: book 1's own rows again, no card job", host_row_name == 0x10000004u + 1u * BLOCK && posted == ps + 1);
      tap(RIGHT);
      check("book 2 again: its names known, no second read", posted == ps + 1);
      change_window = 0; as_tick(0); change_window = 0x46c7d384u; as_tick(0);
      as_list_row(0, 0, 4, 0, 0, 0, 0, 0, ' ', 2, 0x10000004u + 1u * BLOCK);
      check("the list closed and opened again: book 1 shown", host_row_name == 0x10000004u + 1u * BLOCK); }
    pp = posted;
    tap(YES);
    check("YES on an arrangement there ends the setlist with a card job", posted == pp + 1);
    job(); as_tick(0);
    check("the edited song saved to its own file, arr02.work", find("/SET/PROJ/arr02.work")->work[200] == edited);
    check("its ARR SAVE copy kept", find("/SET/PROJ/arr02.work")->saved[100] == saved2);
    check("the book back in its slots: slots 7 and 8 its own again, the edit in slot 2", cs1[W(6) + 100] == b7 && cs1[W(7) + 100] == b8 && cs1[W(1) + 200] == edited && cs1[CHG] == 0);
    check("songs not edited are not written", find("/SET/PROJ/arr11.work")->work[100] == s0 && chain() == 0xffffffffu);
    change_window = 0;
    /* installed again while a setlist plays: slots 7 and 8 hold its songs; nothing of them is written, the book read */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    check("a setlist playing again: its songs in slots 7 and 8, the record says so", cs1[W(6) + 100] == s0 && (rec[7] & 0x80));
    as_host_reinstall(); as_modules_ready();
    { int w = writes, sw = stock_writes, pp = posted; as_tick(0);
      check("installed again: a card job is posted to read the book back", posted == pp + 1);
      job(); as_tick(0);
      check("and it reads the book, slots 7 and 8 its own again (arr07.work, arr08.work hold no copy, so nothing is written)", writes == w && stock_writes == sw && cs1[W(6) + 100] == b7 && cs1[W(7) + 100] == b8 && rec[7] == 0
            && find("/SET/PROJ/arr07.work")->work[100] == b7 && find("/SET/PROJ/arr08.work")->work[100] == b8); }
    { int sw = stock_writes; cs1[CHG] = 1; job();
      check("after it the book is written as usual", stock_writes == sw + 1); }
    /* The owner's review of #2431: a trial ended by a power cycle while a setlist plays, then SAVE PROJECT on the stock OS
     * alone. Stock saves whatever its slots hold, so the setlist's copies land in arr07.work and arr08.work; the module,
     * once installed again, puts the book's own arrangements 7 and 8 back from the backup it took at the setlist's start. */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    check("a setlist on book 1: copies in slots 7 and 8, the book's own 7 and 8 in arr07.sl and arr08.sl",
          (rec[7] & 0x80) && cs1[W(6) + 100] == s0 && find("/SET/PROJ/arr07.sl") && find("/SET/PROJ/arr07.sl")->work[100] == b7
          && find("/SET/PROJ/arr08.sl") && find("/SET/PROJ/arr08.sl")->work[100] == b8);
    as_list_row(0, 0, 4, 0, 0, 0, 0, 0, ' ', 7, 0x10000004u + 6u * BLOCK);
    check("ARR > BOOKS names row 7 by the book's own arrangement 7, not the setlist's copy",
          host_row_name == (uint32_t)(uintptr_t)as_own_names[0] && !memcmp(as_own_names[0], find("/SET/PROJ/arr07.sl")->work, 16)
          && memcmp(as_own_names[0], &cs1[W(6)], 16));
    as_list_row(0, 0, 4, 0, 0, 0, 0, 0, ' ', 2, 0x10000004u + 1u * BLOCK);
    check("and row 2 as stock does", host_row_name == 0x10000004u + 1u * BLOCK);
    check("and arrlend.work notes that book 1 lent them", find("/SET/PROJ/arrlend.work") && !memcmp(find("/SET/PROJ/arrlend.work")->work, "ASL2\0\1", 6));
    host_stock_writer(0, 0xffu, 0, 0);               /* the module gone: stock alone saves its 8 slots */
    find("/SET/PROJ/arrbook.work")->work[22] = 0;    /* and Songbook 0.1.0, kept, rewrote arrbook.work without the setlist */
    check("stock alone writes the copies over arr07.work and arr08.work", find("/SET/PROJ/arr07.work")->work[100] != b7);
    as_host_reinstall(); as_modules_ready();
    as_tick(0); job(); as_tick(0);
    check("installed again: arrangements 7 and 8 back from their backup, in slots 7 and 8 and in arr07.work, arr08.work",
          cs1[W(6) + 100] == b7 && cs1[W(7) + 100] == b8 && find("/SET/PROJ/arr07.work")->work[100] == b7
          && find("/SET/PROJ/arr08.work")->work[100] == b8 && rec[7] == 0 && find("/SET/PROJ/arrlend.work")->work[5] == 0);
    /* The owner's review: newer work saved over arrangement 7 after the module was gone is kept, not the old backup. */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    for (int i = 0; i < 3 && !(rec[7] & 0x80); ++i) { job(); as_tick(0); }
    { struct file *a7 = find("/SET/PROJ/arr07.work");
      memcpy(a7->work, find("/SET/PROJ/arr07.sl")->work, BLOCK); a7->work[400] ^= 0x33;   /* its own 7, edited and saved */
      uint8_t mine = a7->work[400];
      host_stock_writer(0, 0x80u, 0, 0);            /* stock alone: only 8 saved with the setlist's copy */
      as_host_reinstall(); as_modules_ready(); as_tick(0); job(); as_tick(0);
      check("installed again after a week's edit of arrangement 7: arr07.work keeps the edit, arr08.work looks its own back",
            find("/SET/PROJ/arr07.work")->work[400] == mine && cs1[W(6) + 400] == mine && find("/SET/PROJ/arr08.work")->work[100] == b8
            && cs1[W(7) + 100] == b8 && find("/SET/PROJ/arrlend.work")->work[5] == 0); }
    /* The owner's review: a note never given back (the record lost), then a setlist on another book: the first book's
     * arrangements 7 and 8 are repaired in its files (and book 1's backup) before the note is written for the new book. */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    for (int i = 0; i < 3 && !(rec[7] & 0x80); ++i) { job(); as_tick(0); }
    host_stock_writer(0, 0xc0u, 0, 0);               /* stock alone saves the copies over arr07, arr08 */
    rec[7] = 0;                                      /* and the record no longer says the slots are lent */
    as_host_reinstall(); as_modules_ready(); as_tick(0);
    change_window = 0x46c7d384u; tap(RIGHT); job(); as_tick(0); change_window = 0;   /* on to book 2 */
    check("book 2 after the lost record: book 1's arr07.work still holds the copy", book() == 1 && find("/SET/PROJ/arr07.work")->work[100] != b7);
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    for (int i = 0; i < 3 && !(rec[7] & 0x80); ++i) { job(); as_tick(0); }
    check("a setlist on book 2: book 1's arrangements 7 and 8 repaired first, in arr07/08.work and their backup",
          find("/SET/PROJ/arr07.work")->work[100] == b7 && find("/SET/PROJ/arr08.work")->work[100] == b8
          && find("/SET/PROJ/arr07.bak")->work[100] == b7 && find("/SET/PROJ/arr08.bak")->work[100] == b8);
    check("and the note is book 2's now", find("/SET/PROJ/arrlend.work")->work[4] == 1 && find("/SET/PROJ/arrlend.work")->work[5] == 1);
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); as_tick(0);   /* the setlist ends */
      tap(LEFT); job(); as_tick(0); change_window = 0; yes_handler = y; as_tick(0); }                           /* back to book 1 */
    check("then the setlist ended and back on book 1, its 7 and 8 its own", book() == 0 && !(rec[7] & 0x80) && cs1[W(6) + 100] == b7 && cs1[W(7) + 100] == b8);
    { int sw = stock_writes; cs1[W(6) + 300] ^= 0x5a; uint8_t ed = cs1[W(6) + 300]; cs1[CHG] = 0x40; job();
      check("after that an edit of arrangement 7 is saved as usual, to arr07.work", stock_writes == sw + 1 && find("/SET/PROJ/arr07.work")->work[300] == ed); }
    /* A card job inside a LOAD while a setlist plays on book 1 (the module's mid-load path hands it to stock's writer):
     * with slots 7 and 8 lent, their bits come off its mask, so no setlist copy is written as arrangement 7 or 8. */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);
    for (int i = 0; i < 3 && !(rec[7] & 0x80); ++i) { job(); as_tick(0); }
    check("a setlist playing on book 1 again", (rec[7] & 0x80) && cs1[W(6) + 100] == s0);
    { uint8_t a7 = find("/SET/PROJ/arr07.work")->work[100], a8 = find("/SET/PROJ/arr08.work")->work[100];
      as_project_load(); as_project_loaded();
      cs1[CHG] = 0xff; job();
      check("a write inside a LOAD in a setlist: slots 7 and 8 (the copies) not written to arr07.work, arr08.work",
            find("/SET/PROJ/arr07.work")->work[100] == a7 && find("/SET/PROJ/arr08.work")->work[100] == a8);
      as_project_new(); mark(0x10); settle(); job(); for (int i = 0; i < 300; ++i) as_tick(0); job(); as_tick(0); }

    /* a song whose file does not read: the setlist does not start, the book stays */
    fail_read_path = "/SET/PROJ/arr11.work";
    as_setlists_open(); tap(YES); job(); as_tick(0);
    check("a song file that does not read: reported, the book as it was", !strcmp(last_message, "BOOK FILE ERROR") && cs1[W(6) + 100] == b7);
    { int sw = stock_writes; cs1[CHG] = 1; job();
      check("and no setlist: the next save writes the book again", stock_writes == sw + 1); }
    fail_read_path = 0;
    /* starting from the last song: nothing chained */
    as_setlists_open(); tap(DOWN); tap(DOWN); tap(YES); job(); as_tick(0);
    check("from the last song: it alone, nothing chained", chosen == 6 && cs1[W(6) + 100] == s2 && chain() == 0xffffffffu);
    { int sw = stock_writes; job();
      check("while it plays, the next save leaves the book's files alone", stock_writes == sw); }
    /* CUE + YES on the main screen: the setlist playing; UP/DOWN the cursor, a further YES the '>' to it, CUE released applies it */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */   /* the last run ended */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* again from the first song */
    check("a setlist from the first song: song 2 next", chosen == 6 && chain() == 7 && cs1[W(7) + 100] == s1);
    check("the Arranger menu's title in a setlist: its name kept to 7 characters, the song's 16-letter name cut to 12 instead (26 in all)", !strcmp(as_title_fmt, "STL:SETLIST:%d:%.12s") && as_title_index == 0);
    yes_handler = 0x40058f34u;                       /* the editor's: not the main screen */
    as_key(CUE, 1);
    check("CUE + YES in the editor is not the setlist's", tap(YES) == 0);
    as_key(CUE, 0);
    yes_handler = 0x4005e4c8u;                       /* the main screen's */
    playing = 1;                                     /* playing: CUE + YES picks the next song */
    as_key(CUE, 1);
    check("CUE + YES on the main screen opens the playing setlist", tap(YES) == 1);
    page_draw();
    check("its title; the cursor on the song playing; the next marked >", !strcmp(text_at(4), "1:SETLIST 1") && !strcmp(texts[1].t, "1/3") && lit(100, 11) && text_at(19)[0] == '>');
    check("the opening YES moved nothing", text_at(19)[0] == '>');
    tap(DOWN); tap(DOWN); page_draw();
    check("UP/DOWN move the cursor only: the third row inverted, the > still on the second, * on the first", lit(100, 25) && !lit(100, 11) && text_at(19)[0] == '>' && text_at(12)[0] == ' ' && lit(25, 14) && lit(27, 14) && !lit(28, 14) && text_at(26)[0] == ' ');
    check("YES is the window's", tap(YES) == 1);
    page_draw();
    check("and moves the > to the cursor", text_at(26)[0] == '>' && text_at(19)[0] == ' ');
    check("the third song is next at once, chained, before CUE is released", cs1[W(7) + 100] == s2 && chain() == 7);
    as_key(CUE, 0); page_draw();
    check("releasing CUE only closes it", text_at(4)[0] == 0 && cs1[W(7) + 100] == s2 && chain() == 7);
    playing = 0;
    stock_chain(); as_tick(0);
    check("past the first song the third plays, and it is the last: nothing chained", chosen == 7 && chain() == 0xffffffffu);
    /* the developer's MKI, 23 November 2026: stock put other (empty) arrangements into slots 7 and 8 under a setlist; the
     * arranger then ran through the chain. Nothing of that may be taken back as an edit or written to a song's file. */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song */
    { uint8_t f0 = find("/SET/PROJ/arr11.work")->work[100], f1 = find("/SET/PROJ/arr02.work")->work[100], f2 = find("/SET/PROJ/arr05.work")->work[100];
      memset(&cs1[W(6)], 0, BLOCK); memset(&cs1[W(7)], 0, BLOCK);   /* stock reloads the slots: empty arrangements */
      stock_chain(); as_tick(0); stock_chain(); as_tick(0);          /* and runs through the chain */
      int w = writes;
      { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */   /* the setlist ends */
      check("slots emptied under a setlist: no song's file written when it ends", find("/SET/PROJ/arr11.work")->work[100] == f0 && find("/SET/PROJ/arr02.work")->work[100] == f1 && find("/SET/PROJ/arr05.work")->work[100] == f2);
      check("only the book read back, nothing written", writes == w); }

    /* The developer's MKI, 9 December 2026: a setlist left for pattern mode (FUNC + PATTERN) and CUE + YES there
     * restarted it with the arranger off; stock wrote the song's first-row tempo (140) into the pattern in front (D02).
     * Pattern mode keeps the setlist waiting, choosing nothing; arranger mode on again comes back into it as stock kept it. */
    { uint32_t y = yes_handler;
      as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song */
      check("a setlist from the first song (pattern-mode case)", chosen == 6 && chain() == 7);
      yes_handler = 0x4005e4c8u;                       /* the main screen's */
      int pp = posted;
      playing = 1;
      as_key(FUNC, 1);
      check("FUNC + PATTERN while a setlist plays: refused, stopping first", as_key(0x2e, 1) == 1 && as_key(0x2e, 0) == 1);
      as_key(FUNC, 0);
      as_key(FUNC, 1);
      check("MKII: FUNC + ARR while a setlist plays: refused too", as_key(0x1f, 1) == 1 && as_key(0x1f, 0) == 1);
      as_key(FUNC, 0);
      playing = 0; as_tick(0);
      as_key(FUNC, 1);
      check("stopped, FUNC + PATTERN is stock's", as_key(0x2e, 1) == 0 && as_key(0x2e, 0) == 0);
      as_key(FUNC, 0); arr_mode = 0; as_tick(0); as_tick(0);
      playing = 1;                                     /* pattern mode, playing again */
      as_key(CUE, 1);
      check("CUE + YES on the main screen in pattern mode is stock's", tap(YES) == 0);
      as_key(CUE, 0);
      playing = 0; chosen = 3; for (int i = 0; i < 60; ++i) as_tick(0);
      check("stopped in pattern mode: the setlist waits, no job, nothing chosen with the arranger off", posted == pp && chosen == 3);
      as_key(CUE, 1);
      check("and CUE + YES there is still stock's", tap(YES) == 0);
      as_key(CUE, 0);
      as_key(FUNC, 1); as_key(0x2e, 1); as_key(0x2e, 0); as_key(FUNC, 0); arr_mode = 1; for (int i = 0; i < 5; ++i) as_tick(0);
      check("arranger mode on again: back in the setlist where stock kept it, nothing chosen or posted, the next still chained", chosen == 3 && chain() == 7 && posted == pp);
      yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; as_tick(0);   /* ARR > BOOKS: ended */
      yes_handler = y; as_tick(0); }

    /* RELOAD while a setlist plays (ot_emu, 23 November 2026): stock reloads the slots ~10 s later and the arranger runs
     * on; the module must have let go of the setlist, take nothing back and write nothing, then come back into it */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(DOWN); tap(YES); job(); as_tick(0);   /* from song 2 */
    job();                                            /* SAVE's sync: arrbook.work says setlist 1, song 2 */
    as_project_stored();
    { uint8_t f0 = find("/SET/PROJ/arr11.work")->work[100], f1 = find("/SET/PROJ/arr02.work")->work[100], f2 = find("/SET/PROJ/arr05.work")->work[100];
      int w = writes;
      as_project_reloaded(); as_project_new();
      memset(&cs1[W(6)], 0, BLOCK); memset(&cs1[W(7)], 0, BLOCK);   /* stock's reload puts arr07/arr08 (empty) in */
      stock_chain(); as_tick(0);
      check("RELOAD in a setlist: it is let go at once, nothing taken back or written", writes == w && find("/SET/PROJ/arr11.work")->work[100] == f0 && find("/SET/PROJ/arr02.work")->work[100] == f1 && find("/SET/PROJ/arr05.work")->work[100] == f2);
      mark(0x10); as_project_loaded();
      int pp = posted; for (int i = 0; i < 400; ++i) as_tick(0);
      check("then, the load over, the setlist starts again", posted == pp + 1);
      job(); as_tick(0);
      check("RELOAD starts it from its first song, as CHANGE does: song 1 in slot 7, song 2 chained", chosen == 6 && cs1[W(6) + 100] == s0 && chain() == 7 && cs1[W(7) + 100] == s1); }

    /* a power cycle in a setlist, no sync since it started: it comes back on the song it was on (the record's) */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song */
    check("starting a setlist writes it into arrbook.work at once", find("/SET/PROJ/arrbook.work")->work[22] == 0x80);
    stock_chain(); as_tick(0);                        /* song 2 plays; no sync */
    check("the record knows song 2", rec[7] == 0x81);
    as_host_reinstall(); mark(0x10); as_modules_ready();   /* a power cycle: fresh memory, stock's book 1 in the slots */
    as_project_load(); as_project_new(); mark(0x10); as_project_loaded(); chosen = 0;
    { int pp = posted; for (int i = 0; i < 400; ++i) as_tick(0);
      check("after the power cycle's load the setlist starts again", posted == pp + 1); }
    job(); as_tick(0);
    check("on song 2, the song it was on", chosen == 6 && cs1[W(6) + 100] == s1 && chain() == 7);

    /* the developer's MKI, 23 November 2026: a power cycle in a setlist keeps the setlist's copies in slots 7 and 8
     * (battery RAM) while the fingerprint is stale; the resume's card job must not write them into book 1's arr07/08 */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    { uint8_t a7 = find("/SET/PROJ/arr07.work")->work[100], a8 = find("/SET/PROJ/arr08.work")->work[100];
      as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);            /* from the first song */
      stock_chain(); as_tick(0);                      /* song 2: slot 7 now holds song 3 */
      cs1[W(3) + 5] ^= 1;                             /* the fingerprint stale */
      as_host_reinstall(); as_modules_ready();        /* the power cycle: the slots kept as they were */
      as_project_load(); as_project_new(); as_project_loaded(); chosen = 0;
      for (int i = 0; i < 400; ++i) as_tick(0);
      job(); as_tick(0);
      check("a power cycle in a setlist: book 1's arr07/arr08 never get the setlist's copies", find("/SET/PROJ/arr07.work")->work[100] == a7 && find("/SET/PROJ/arr08.work")->work[100] == a8);
      check("and it comes back into the setlist on song 2", chosen == 6 && cs1[W(6) + 100] == s1);
      cs1[W(3) + 5] ^= 1; }

    /* a power cycle in a setlist where no load hook reaches the module (it comes up after stock's load, as on the
     * developer's MKI): arrbook.work read in the first card job, the setlist back on the song it was on */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    { uint8_t a7 = find("/SET/PROJ/arr07.work")->work[100], a8 = find("/SET/PROJ/arr08.work")->work[100];
      as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);            /* from the first song */
      stock_chain(); as_tick(0);                      /* song 2 */
      cs1[W(3) + 5] ^= 1;                             /* the fingerprint stale */
      as_host_reinstall(); as_modules_ready(); chosen = 1;   /* the power cycle, no load hook */
      int pp = posted;
      for (int i = 0; i < 10; ++i) as_tick(0);
      check("after a power cycle in a setlist, a card job is posted at once", posted == pp + 1);
      job();
      check("it reads the book back and writes none of it", find("/SET/PROJ/arr07.work")->work[100] == a7 && find("/SET/PROJ/arr08.work")->work[100] == a8);
      for (int i = 0; i < 400; ++i) as_tick(0);
      check("then the setlist is started again", posted == pp + 2);
      job(); as_tick(0);
      check("on song 2, the song it was on", chosen == 6 && cs1[W(6) + 100] == s1 && chain() == 7);
      { uint8_t am = arr_mode, mu = msg_up; arr_mode = 1; msg_up = 0; page_draw(); int shown = ntexts;
        msg_up = 1; page_draw(); int over_msg = ntexts; msg_up = 0; arr_mode = 0; page_draw(); int in_pattern = ntexts;
        arr_mode = am; msg_up = mu;
        check("the setlist box is drawn in arranger mode, not over a message or in pattern mode", shown && !over_msg && !in_pattern); }
      cs1[W(3) + 5] ^= 1; }
    /* the same on base 0.8.1, where the module comes up before stock touches the slots: they still match the record
     * (the developer's MKI, 24 November 2026: it came back in BOOKS) */
    { as_setlists_open(); tap(YES); job(); as_tick(0);        /* the same setlist again, from the first song */
      stock_chain(); as_tick(0);                      /* song 2 */
      as_host_reinstall(); as_modules_ready(); chosen = 1;   /* the power cycle, slots as the record has them */
      int pp = posted;
      for (int i = 0; i < 10; ++i) as_tick(0);
      check("base 0.8.1 power cycle in a setlist: a card job is posted at once", posted == pp + 1);
      job();
      for (int i = 0; i < 400; ++i) as_tick(0);
      check("base 0.8.1: then the setlist is started again", posted == pp + 2);
      job(); as_tick(0);
      check("base 0.8.1: back in the setlist on the song it was on", chosen == 6); }
    /* left for pattern mode (FUNC + PATTERN) in a setlist, then a power cycle: back in pattern mode with the book's own
     * slots, not in the setlist (the developer's MKI, 6 December 2026) */
    { as_setlists_open(); tap(YES); job(); as_tick(0);
      stock_chain(); as_tick(0);                      /* song 2 */
      arr_mode = 0; as_tick(0);                       /* pattern mode */
      check("left for pattern mode in a setlist: the record says so", (rec[7] & 0xc0) == 0xc0);
      as_host_reinstall(); as_modules_ready(); chosen = 1;   /* the power cycle */
      int pp = posted;
      for (int i = 0; i < 10; ++i) as_tick(0);
      job();
      for (int i = 0; i < 400; ++i) { as_tick(0); if (posted > pp + 1) job(); }
      check("a power cycle then: pattern mode kept, the setlist not started again, the book's own 7 and 8 back",
            arr_mode == 0 && !(rec[7] & 0x80) && chain() == 0xffffffffu);
      arr_mode = 1; }

    uint32_t yes_was = yes_handler; yes_handler = 0;  /* the Arranger menu in front */
    /* the YES that opened the page (stock's menu took its press): its release is stock's, or stock keeps YES routed to
     * the Arranger menu and the next YES anywhere opens SETLSTS (the developer's MKI, PROJECT > CHANGE) */
    as_setlists_open();
    check("the release of the YES that opened the page goes to stock", as_key(YES, 0) == 0);
    check("NO's press and release are the page's, and close it", as_key(NO, 1) == 1 && (page_draw(), ntexts == 0) && as_key(NO, 0) == 1);
    check("a YES after that is stock's", as_key(YES, 1) == 0 && as_key(YES, 0) == 0);
    /* Stock re-routes YES while FUNC or CUE is held: the page stays open (the developer's MKI, 24 November 2026: FUNC
     * closed the page with a check on YES's route) */
    as_setlists_open(); as_tick(0);
    as_key(FUNC, 1); yes_handler = 0x400402ecu; as_tick(0);
    check("FUNC held, YES re-routed: the page stays open", (page_draw(), ntexts > 0));
    yes_handler = 0; as_key(FUNC, 0); tap(NO); as_tick(0);
    /* FUNC + YES's name editor takes every key: a CUE released in it is not left held */
    as_setlists_open(); as_key(CUE, 1); as_key(FUNC, 1); tap(YES);
    memcpy(named, "LIST 1         ", 16); named[15] = 0; as_list_named(1); job();
    as_setlists_open(); { unsigned char e0[64]; memcpy(e0, entry(0, 0), 32); memcpy(e0 + 32, entry(0, 1), 32);
      page_draw(); char t0[24]; strcpy(t0, text_at(4));
      tap(RIGHT); page_draw();
      check("after the editor, RIGHT switches setlists", strcmp(text_at(4), t0) != 0);
      tap(LEFT); page_draw();
      check("LEFT back, nothing moved", !strcmp(text_at(4), t0) && !memcmp(e0, entry(0, 0), 32) && !memcmp(e0 + 32, entry(0, 1), 32)); }
    tap(NO); as_tick(0);
    yes_handler = yes_was;

    /* LOAD of another project while in a setlist (the developer's MKI, 24 November 2026): stock's project directory
     * names the last project at ev_banks_load and at ev_banks_loaded, and the new one only after the whole load */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* project A, from the first song */
    stock_chain(); as_tick(0);                        /* song 2 */
    job();                                            /* LOAD's save of project A first */
    strcpy(job_name, "PROJB");                        /* LOAD of project B: its job names B */
    as_project_load(); as_project_loaded(); as_project_new(); mark(0x30); chosen = 0;   /* B, never used */
    host_dir = "/SET/PROJB"; strcpy(cur_name, "PROJB");   /* the directory names B once the load is over */
    for (int i = 0; i < 400; ++i) as_tick(0);
    job(); for (int i = 0; i < 400; ++i) as_tick(0);   /* the job reading B's book back into slots 7 and 8 */
    check("project B: no setlist started (B has none), nothing chained", chosen == 0 && chain() == 0xffffffffu);
    as_setlists_open(); page_draw();
    check("and B's setlists are its own: empty, not A's", !strcmp(text_at(12), "EMPTY")); tap(NO);
    job();                                            /* a sync in B */
    check("no file of B looks A's setlists or place", !find("/SET/PROJB/arrlists.work") && !(find("/SET/PROJB/arrbook.work") && find("/SET/PROJB/arrbook.work")->work[22]));
    job();                                            /* LOAD's save of project B */
    { uint32_t y = yes_handler; yes_handler = 0x4005e4c8u; page_draw();
      check("in B: no setlist shown in the Part box", text_at(34)[0] == 0);
      yes_handler = y; }
    strcpy(job_name, "PROJ");                         /* back to A */
    as_project_load(); as_project_loaded(); as_project_new(); mark(0x10); chosen = 0;
    host_dir = "/SET/PROJ"; strcpy(cur_name, "PROJ");
    arr_state = 2;                                    /* the arranger's run state left set after the load */
    { int pp = posted; for (int i = 0; i < 400; ++i) as_tick(0);   /* the module's job reads A's files */
      job(); as_tick(0);
      { uint32_t y = yes_handler; yes_handler = 0x4005e4c8u; page_draw();
        check("back in A, before its setlist starts: the setlist already in the Part box, not the book", text_at(34)[0] != 0 && !strcmp(text_at(50), "1/3"));
        yes_handler = y; }
      for (int i = 0; i < 400; ++i) as_tick(0);
      check("back in project A: its setlist started again, in the job that read its files", posted == pp + 1); }
    job(); for (int i = 0; i < 60; ++i) as_tick(0);
    check("on song 1 (a LOAD starts the show from its first song), the run state reset (a stopped start begins at the first row)", chosen == 6 && cs1[W(6) + 100] == s0 && resets >= 1 && arr_state == 0);
    check("and song 2 chained after the reset", chain() == 7 && cs1[W(7) + 100] == s1);

    /* a project left in a setlist comes back into it after a load, from its first song (a power cycle: on its song) */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song */
    stock_chain(); as_tick(0); job();                 /* song 2 plays; a sync writes where the project is */
    check("arrbook.work says: setlist 1, song 2", find("/SET/PROJ/arrbook.work")->work[22] == 0x80 && find("/SET/PROJ/arrbook.work")->work[23] == 1);
    as_project_load(); as_project_new(); mark(0x10); as_project_loaded(); chosen = 0;
    { int pp = posted; for (int i = 0; i < 400; ++i) as_tick(0);
      check("after the load, once it is over, the setlist is started again", posted == pp + 1); }
    job(); as_tick(0);
    check("on song 1: it in slot 7, chosen, song 2 chained", chosen == 6 && cs1[W(6) + 100] == s0 && chain() == 7 && cs1[W(7) + 100] == s1);
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    check("ended, arrbook.work says no setlist", find("/SET/PROJ/arrbook.work")->work[22] == 0);
    { int pp = posted; as_project_load(); as_project_new(); mark(0x10); as_project_loaded();
      for (int i = 0; i < 400; ++i) as_tick(0);
      check("a load of a project left outside a setlist starts none", posted == pp); }
    /* the window open across a song change: the * and the > follow, unless a song was chosen with YES */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song */
    playing = 1;
    as_key(CUE, 1); tap(YES);                         /* open, nothing chosen */
    stock_chain(); as_tick(0); page_draw();           /* song 2 starts while it is open */
    check("open across a song change: the playing mark on song 2, > on song 3", text_at(19)[0] == ' ' && lit(27, 21) && text_at(26)[0] == '>' && text_at(12)[0] == ' ' && !strcmp(texts[1].t, "2/3"));
    as_key(CUE, 0);
    check("released with nothing chosen: song 3 stays next", chain() == 6 && cs1[W(6) + 100] == s2);
    playing = 0;
    /* stopped: CUE + YES picks the song to start from, the one it is on included (the developer, 6 December 2026) */
    as_key(CUE, 1); tap(YES); page_draw();
    check("stopped, the window marks no next song", text_at(12)[0] == ' ' && text_at(19)[0] == ' ' && text_at(26)[0] == ' ');
    { int pp = posted; tap(UP); tap(YES); as_tick(0);
      check("YES on song 1 closes the window, and no card job while CUE is held (its box took CUE's release)", posted == pp && (page_draw(), text_at(4)[0] == 0));
      as_key(CUE, 0); as_tick(0);
      check("CUE up: the setlist starts again from song 1, one card job", posted == pp + 1); }
    job(); as_tick(0);
    check("song 1 in slot 7, chosen, song 2 chained", chosen == 6 && cs1[W(6) + 100] == s0 && chain() == 7 && cs1[W(7) + 100] == s1);
    cursor_row = -1; stock_chain(); as_tick(0);         /* stopped, YES on the >SONG row: stock takes the chain */
    check("stopped, YES on the next song's row: that song from its first row, the cursor on row 0, shown from row 0", chosen == 7 && cursor_row == 0 && !rows_top[3]);
    cursor_row = -1;
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }   /* ARR > BOOKS opened and closed */
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); as_tick(0);              /* from the first song again */
    playing = 1;
    as_key(CUE, 1); tap(YES); tap(DOWN); tap(DOWN); tap(YES);   /* song 3 chosen to follow song 1 */
    stock_chain(); as_tick(0); page_draw();           /* but song 2 starts before CUE is released */
    check("song 3 was chosen at once, so song 3 starts: the mark on it (white on the cursor's row), nothing after it", lit(100, 28) && !lit(27, 28) && chain() == 0xffffffffu);
    as_key(CUE, 0);
    check("playing, a hand-over leaves stock's cursor alone", cursor_row == -1);
    playing = 0;
    page_draw();
    check("while a setlist plays: its name in the Part box", !strcmp(text_at(34), "LIST 1") && lit(40, 33) && lit(15, 42));
    check("and the sign and the song's place on the pattern line", !strcmp(text_at(50), "3/3") && lit(12, 50) && lit(12, 54) && lit(15, 52) && !lit(13, 52));
    as_setlists_open(); as_key(FUNC, 1); tap(YES); as_key(FUNC, 0);   /* a name for the playing setlist */
    memcpy(named, "GIG IN KYIV    ", 16); named[15] = 0; as_list_named(1);
    page_draw();
    check("a long name over the Part box's two lines, broken at a space", !strcmp(text_at(34), "GIG IN") && !strcmp(text_at(41), "KYIV"));
    yes_handler = 0;
    page_draw();
    check("no mark off the main screen", text_at(34)[0] == 0 && text_at(50)[0] == 0);

    as_project_load(); as_project_new(); mark(0x10); as_tick(0);
    { int sw = stock_writes; cs1[CHG] = 1; job();
      check("a project load ends it: the next save writes the book again", stock_writes == sw + 1); }
    check("and the title is a single arrangement's: ARR, the book, stock's index", !strcmp(as_title_fmt, "ARR B1:%d:%s") && as_title_index == chosen);
    /* the first file format (no names, "ASSL") is still read */
    { struct file *f = find("/SET/PROJ/arrlists.work");
      memcpy(f->work, "ASSL", 4); memset(f->work + 24 + 16 * 16 * 18, 'X', 256);
      as_project_load(); as_project_new(); job();
      as_setlists_open(); page_draw();
      check("a setlists file of the first format keeps its songs, the names empty", text_at(12)[0] != 0 && !strncmp(text_at(4), "1:SETLIST", 9));
      tap(NO); }

    check("stock's CHAIN ARR. %d text (and its shared %d) was never written", shared_writes == 0);
    /* A setlist restarted from another song while one plays: its job shows no box, and a message up after it stays
     * (0.2.4: stock's job 15 instead of SYNC TO CARD's, whose NOW SAFE TO EJECT! was closed; MKI, 24 November 2026) */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); change_window = 0; yes_handler = y; as_tick(0); }
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); for (int i = 0; i < 300; ++i) as_tick(0);   /* from song 1 */
    as_setlists_open(); tap(DOWN); tap(YES);          /* again, from song 2 */
    { int c0 = closes; job(); msg_up = 1; for (int i = 0; i < 5; ++i) as_tick(0);
      check("restarting a playing setlist from another song: a message up after its job stays", closes == c0); msg_up = 0; }

    /* A project left in a setlist on a book other than 1: the load's return switches the book and starts the setlist
     * in one card job (the developer's MKI, 24 November 2026: a second job after the book was back) */
    { uint32_t y = yes_handler; yes_handler = 0; change_window = 0x46c7d384u; as_tick(0); tap(YES); job();   /* the setlist ended */
      tap(RIGHT); job(); for (int i = 0; i < 200; ++i) as_tick(0);   /* book 2 */
      change_window = 0; yes_handler = y; as_tick(0); }
    as_setlists_open(); tap(UP); tap(UP); tap(YES); job(); for (int i = 0; i < 300; ++i) as_tick(0);   /* from song 1 */
    stock_chain(); as_tick(0); job();                 /* song 2; a sync writes where the project is */
    { unsigned bk = book();
      as_project_load(); as_project_loaded(); as_project_new(); mark(0x10); chosen = 0;
      int pp = posted; for (int i = 0; i < 700; ++i) as_tick(0);
      check("left on book 2 in a setlist: one card job brings both back", posted == pp + 1);
      job(); for (int i = 0; i < 60; ++i) as_tick(0);
      check("after it: the book back and the setlist on song 2", book() == bk && bk != 0 && chosen == 6 && chain() == 7);
      for (int i = 0; i < 700; ++i) as_tick(0);
      check("and no second job", posted == pp + 1); }
    /* the same after a LOAD of another project and back: the job that reads the files also switches and starts */
    { unsigned bk = book();
      job();                                          /* LOAD's save of A */
      strcpy(job_name, "PROJB");
      as_project_load(); as_project_loaded(); as_project_new(); mark(0x30); chosen = 0;
      host_dir = "/SET/PROJB"; strcpy(cur_name, "PROJB");
      for (int i = 0; i < 700; ++i) as_tick(0); job(); for (int i = 0; i < 700; ++i) as_tick(0);
      job();                                          /* LOAD's save of B */
      strcpy(job_name, "PROJ");
      as_project_load(); as_project_loaded(); as_project_new(); mark(0x10); chosen = 0;
      host_dir = "/SET/PROJ"; strcpy(cur_name, "PROJ");
      int pp = posted; for (int i = 0; i < 700; ++i) as_tick(0);
      check("back in A from B: one card job of the module's", posted == pp + 1);
      job(); for (int i = 0; i < 700; ++i) as_tick(0);
      check("which brings back A's book 2 and its setlist on song 2, and no second job", book() == bk && chosen == 6 && chain() == 7 && posted == pp + 1); }

    /* An unnamed setlist's name is SETLIST n: stock's editor opens on it, to be deleted for another (the developer's MKI,
     * 24 November 2026); the title row shows the setlist's number before its name, cut to fit */
    { uint32_t y = yes_handler; yes_handler = 0;
      as_setlists_open(); for (int i = 0; i < 4; ++i) tap(RIGHT);   /* setlist 5, never named */
      page_draw();
      check("an unnamed setlist's title row: 5:SETLIST 5", !strcmp(text_at(4), "5:SETLIST 5"));
      named = 0; as_key(FUNC, 1); tap(YES); as_key(FUNC, 0);
      check("FUNC + YES opens stock's editor on SETLIST 5", named && !strcmp(named, "SETLIST 5"));
      memcpy(named, "GIG IN KYIV 2026", 15); named[15] = 0; as_list_named(1); job();
      as_setlists_open(); page_draw();
      check("a 15-letter name cut where the count needs the room", !strncmp(text_at(4), "5:GIG IN KYIV", 13) && strlen(text_at(4)) <= 14u);
      tap(NO); yes_handler = y; as_tick(0); }

    /* A switch with ARR > BOOKS closed: the list's cursor and the arrangement YES and CUE + YES take are both on the
     * book's choice (the developer's MKI, 24 November 2026: the cursor alone was moved, CUE + YES added arrangement 1) */
    { uint32_t y = yes_handler; yes_handler = 0;
      change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); for (int i = 0; i < 60; ++i) as_tick(0);   /* any setlist ended */
      chosen = 5; tap(RIGHT); job(); for (int i = 0; i < 60; ++i) as_tick(0);   /* the next book */
      list[11] = 0; list[7] = 0; change_window = 0;
      tap(LEFT);                                      /* nothing: the list is closed */
      change_window = 0x46c7d384u; tap(LEFT); change_window = 0;   /* back, and the list closes before the redraw */
      job(); for (int i = 0; i < 200; ++i) as_tick(0);
      check("after a switch, the closed list's cursor and choice both on the book's arrangement 6", list[7] == 5 && list[11] == 5 && list[3] == 0);
      yes_handler = y; as_tick(0); }

    /* Stock's new-project step outside a load (USB DISK MODE's end), SAVE TO NEW, and a power cycle whose slots no longer
     * match the record: the developer's project lost book 1 to book 2's songs (6 December 2026) */
    { uint32_t y = yes_handler; yes_handler = 0;
      change_window = 0x46c7d384u; as_tick(0); tap(YES); job(); for (int i = 0; i < 60; ++i) as_tick(0);   /* any setlist ended */
      for (int t = 0; t < 16 && book() != 0; ++t) { tap(LEFT); job(); for (int i = 0; i < 60; ++i) as_tick(0); }
      mark(0x40); cs1[CHG] = 0xff; job();             /* book 1's songs, saved */
      uint8_t b1[64]; memcpy(b1, find("/SET/PROJ/arr01.work")->work, sizeof b1);
      tap(RIGHT); job(); for (int i = 0; i < 60; ++i) as_tick(0);
      mark(0x50); cs1[CHG] = 0xff; job();             /* book 2's songs, saved as arr09-16 */
      change_window = 0;
      int lc = lists_count(0);
      check("on book 2, with setlists", book() == 1 && marked(0x50) && lc > 0
            && !memcmp(find("/SET/PROJ/arr01.bak")->work, b1, sizeof b1));
      as_project_new(); for (int i = 0; i < 40; ++i) as_tick(0); job();   /* the step, the slots kept; the module's job */
      check("stock's new-project step outside a load with the slots kept: still book 2", book() == 1 && marked(0x50));
      cs1[CHG] = 0xff; job();
      check("and the next save writes book 2's files: book 1's and its backup stay",
            !memcmp(find("/SET/PROJ/arr01.work")->work, b1, sizeof b1) && !memcmp(find("/SET/PROJ/arr01.bak")->work, b1, sizeof b1));
      check("its setlists stay", lists_count(0) == lc);
      as_project_new(); mark(0x40); job();            /* the step, then arr01-08 read again */
      check("the slots replaced by arr01-08: book 1", book() == 0);
      for (int i = 0; i < 60; ++i) as_tick(0); job(); for (int i = 0; i < 60; ++i) as_tick(0);
      check("then back to book 2, where the project was left", book() == 1 && marked(0x50));
      check("book 1's files untouched through it all", !memcmp(find("/SET/PROJ/arr01.work")->work, b1, sizeof b1));

      host_dir = "/SET/COPY"; cs1[CHG] = 0xff; job();   /* SAVE TO NEW: stock saves into the new directory */
      check("SAVE TO NEW: the copy has book 1, from its backup",
            find("/SET/COPY/arr01.work") && !memcmp(find("/SET/COPY/arr01.work")->work, b1, sizeof b1));
      check("book 2 from the slots", find("/SET/COPY/arr09.work") && !memcmp(find("/SET/COPY/arr09.work")->work, &cs1[W(0)], 64));
      check("the setlists, and where it was left", find("/SET/COPY/arrlists.work") && find("/SET/COPY/arrlists.work")->work[8] == lc
            && find("/SET/COPY/arrbook.work") && find("/SET/COPY/arrbook.work")->work[4] == 1);
      check("the original as it was", !memcmp(find("/SET/PROJ/arr01.work")->work, b1, sizeof b1) && lists_count(0) == lc);
      { struct file *c = find("/SET/COPY/arr01.work"); c->work[0] ^= 1;   /* the copy changes; a second save */
        cs1[CHG] = 0xff; job();
        check("a later save into the copy copies nothing again", c->work[0] == (uint8_t)(b1[0] ^ 1)); }

      host_dir = "/SET/PROJ";                         /* LOAD of the original again */
      as_project_load(); as_project_loaded(); as_project_new(); mark(0x40); settle(); job();
      for (int i = 0; i < 200; ++i) as_tick(0); job(); for (int i = 0; i < 60; ++i) as_tick(0);
      check("back in the original, on book 2", book() == 1 && marked(0x50));
      cs1[W(0) + 100] ^= 0x5a;                       /* an edit the record has not seen yet, then a power cycle */
      as_host_reinstall(); as_modules_ready(); job();
      check("a power cycle right after an edit: the names say book 2, and it stays book 2", book() == 1);
      cs1[CHG] = 0xff; job();
      check("book 1's files untouched by its save", !memcmp(find("/SET/PROJ/arr01.work")->work, b1, sizeof b1));
      /* the owner's review of #2431: an arrangement of book 2 renamed and not saved, then a power cycle: the names match
       * neither book, so it stays book 2 and writes only the edit, never book 2's slots over arr01-08 */
      cs1[W(0)] = (uint8_t)(cs1[W(0)] == 'Q' ? 'R' : 'Q');
      { uint8_t renamed = cs1[W(0)];
        as_host_reinstall(); as_modules_ready(); job();
        check("a power cycle right after a rename: the names match neither book, and it stays book 2", book() == 1);
        cs1[CHG] = 0x01; job();
        check("the rename saved into book 2's arr09.work", find("/SET/PROJ/arr09.work")->work[0] == renamed);
        check("and book 1's files untouched", !memcmp(find("/SET/PROJ/arr01.work")->work, b1, sizeof b1)); }
      yes_handler = y; }

    /* The BOOKS window's word set with the main screen in front (after a power-up, the developer's MKI, 6 December 2026):
     * the trig keys stay stock's, no trig LED is lit */
    { uint32_t y = yes_handler; yes_handler = 0x4005e4c8u;   /* the main screen's YES */
      change_window = 0; as_draw(lcd);                 /* any LEDs of the module's given back first */
      change_window = 0x46c7d384u;
      check("a trig on the main screen stays stock's, whatever the window's word says", tap(3) == 0);
      int lw = led_writes; memset(lcd, 0, sizeof lcd); as_draw(lcd);
      check("and no trig LED of the module's is lit", led_writes == lw);
      change_window = 0; yes_handler = y; as_tick(0); }

    /* The wide name bar fills x 89, which stock's own bar leaves as a gap: once back, the gap is cleared once (a dot
     * stayed after the name, the developer's MKI, 6 December 2026) */
    { uint32_t y = yes_handler; yes_handler = 0x4005e4c8u; change_window = 0; arr_mode = 1;
      as_count_fmt[0] = 0;                           /* the setlist's wide bar */
      as_head_fill(0, 0x2d, 20, 0x58, 26, 0);
      as_tick(0);                                    /* no setlist: stock's bar and position again */
      memset(lcd, 0xff, sizeof lcd); as_draw(lcd);
      check("back to stock's bar: x 89 cleared on the bar's rows, nothing else", !lit(89, 20) && !lit(89, 26) && lit(89, 27) && lit(88, 20) && lit(90, 20));
      memset(lcd, 0xff, sizeof lcd); as_draw(lcd);
      check("and only once", lit(89, 20));
      yes_handler = y; }

    /* YES on an arrangement of a book only shown over a setlist: the setlist ends, that book is switched to and the
     * arrangement chosen, in one card job (the developer, 13 December 2026). */
    { uint32_t y = yes_handler; playing = 0;
      yes_handler = 0; change_window = 0x46c7d384u; as_tick(0);
      tap(LEFT); job(); for (int i = 0; i < 5; ++i) as_tick(0);   /* book 1, read whole */
      unsigned b0 = book();
      choose(0); as_key(CUE, 1); tap(YES); as_key(CUE, 0); choose(1); as_key(CUE, 1); tap(YES); as_key(CUE, 0);
      change_window = 0; as_tick(0);
      as_setlists_open();
      tap(YES); job(); as_tick(0);
      int on = (rec[7] & 0x80) != 0;
      yes_handler = 0; change_window = 0x46c7d384u; as_tick(0);
      tap(RIGHT); job(); as_tick(0);
      check("a setlist on, the next book shown", on && (rec[7] & 0x80) && book() == b0);
      choose(2); int pp = posted; tap(YES);
      check("YES there: one card job", posted == pp + 1);
      job(); for (int i = 0; i < 5; ++i) as_tick(0);
      check("the setlist ended and that book in the slots", !(rec[7] & 0x80) && book() == b0 + 1u);
      check("its arrangement 3 chosen", chosen == 2);
      change_window = 0; yes_handler = y; as_tick(0); }

    /* The developer's MKII, 20 December 2026: a boot with no set while book 2 was in the slots let stock save book 2
     * over arr01-08; the module came back taking the slots for book 1, and the next switch replaced book 1's backup
     * with the copy. Book 1's own arrangements were then nowhere on the card. */
    { char p[64];
      mark(0x10);
      for (unsigned n = 0; n < SLOTS; ++n) { snprintf(p, sizeof p, "/SET/PROJ/arr%02u.bak", n + 1); host_arr_write(p, n); }
      mark(0x20);
      for (unsigned n = 0; n < SLOTS; ++n) { snprintf(p, sizeof p, "/SET/PROJ/arr%02u.work", n + 9); host_arr_write(p, n); }
      put_arr01_08();                                 /* stock without the module: book 2's slots over arr01-08 */
      rec[4] = 0; rec[8] ^= 0xff;                     /* the record says book 1, its fingerprint off */
      cs1[CHG] = 0; last_message[0] = 0;
      as_host_reinstall(); as_modules_ready();
      int w0 = writes; job();
      check("book 1 overwritten by book 2: the slots are taken for book 2, and nothing is written", book() == 1 && writes == w0);
      check("it says book 1 comes back from its backup", strstr(last_message, "BOOK 1 LOST") != 0);
      check("book 1's backup is kept", find("/SET/PROJ/arr01.bak")->work[50] == (uint8_t)(0x10 + (W(0) + 50) % 7));
      change_window = 0x46c7d384u; tap(LEFT); change_window = 0; job();
      check("opening book 1 brings back its own arrangements", book() == 0 && marked(0x10));
      cs1[CHG] = 0xff; job();
      check("and the next write puts them back into arr01-08", find("/SET/PROJ/arr01.work")->work[50] == (uint8_t)(0x10 + (W(0) + 50) % 7)
            && find("/SET/PROJ/arr09.work")->work[50] == (uint8_t)(0x20 + (W(0) + 50) % 7));
      /* Taken for book 1 once more with the copy in the slots (no start check this time): leaving it keeps the backup. */
      mark(0x20); put_arr01_08(); cs1[CHG] = 0; last_message[0] = 0;
      change_window = 0x46c7d384u; tap(RIGHT); change_window = 0; job();
      check("leaving book 1 that holds book 2's arrangements does not replace its backup", find("/SET/PROJ/arr01.bak")->work[50] == (uint8_t)(0x10 + (W(0) + 50) % 7)
            && strstr(last_message, "BOOK 1 BACKUP KEPT") != 0);
      /* A book 1 of its own, unlike any other book, still refreshes its backup on leaving. */
      change_window = 0x46c7d384u; tap(LEFT); change_window = 0; job(); mark(0x40); cs1[CHG] = 0xff; job(); last_message[0] = 0;
      change_window = 0x46c7d384u; tap(RIGHT); change_window = 0; job();
      check("an ordinary book 1 still writes its backup", find("/SET/PROJ/arr01.bak")->work[50] == (uint8_t)(0x40 + (W(0) + 50) % 7) && !strstr(last_message, "BACKUP KEPT")); }

    /* 0.2.5 looked at up to 24 files on every switch from book 1, and stock's writer wrote arr01-08 again each time
     * (the developer's MKII, 22 December 2026: 1 to 2 got slower). Books 1 and 2 with names of their own. */
    { struct file *a1;
      #define GO(k) do { change_window = 0x46c7d384u; tap(k); change_window = 0; job(); } while (0)
      while (book()) GO(LEFT);
      mark(0x50); cs1[CHG] = 0xff; job(); GO(RIGHT);              /* saved, and its backup written */
      GO(LEFT);
      int w = writes, sw = stock_writes, g = looks; GO(RIGHT);
      check("1 to 2 with nothing edited: no file of book 1 written, none looked at", book() == 1 && writes == w && stock_writes == sw && looks == g);
      GO(LEFT); check("and book 1 comes back as it was", book() == 0 && marked(0x50));
      cs1[W(3) + 100] ^= 0x15; w = writes; GO(RIGHT);
      a1 = find("/SET/PROJ/arr04.work");
      check("one arrangement of book 1 edited: only its file and its backup are written", writes == w + 2 && a1->work[100] == find("/SET/PROJ/arr04.bak")->work[100]);
      GO(LEFT); check("and the edit comes back", cs1[W(3) + 100] == a1->work[100]);
      cs1[W(3) + 40] ^= 0x80; cs1[W(3) + 80] ^= 0x80; w = writes; GO(RIGHT);
      check("the same top bit changed in two rows is an edit too", writes == w + 2);
      GO(LEFT); w = writes; job();
      check("a job of stock's own on book 1 still writes all 8", writes == w + 8);
      { uint32_t h = 2166136261u;                                 /* the record as 0.2.5 wrote it, book 2 in the slots */
        GO(RIGHT);
        for (unsigned i = 4; i < 4 + 2 * SLOTS * BLOCK + SLOTS; ++i) h = (h ^ cs1[i]) * 16777619u;
        rec[8] = (uint8_t)(h >> 24); rec[9] = (uint8_t)(h >> 16); rec[10] = (uint8_t)(h >> 8); rec[11] = (uint8_t)h;
        as_host_reinstall(); as_modules_ready();
        check("updated from 0.2.5 on book 2: still book 2, whole", book() == 1 && rec[6] == 0); }
      w = writes; GO(LEFT); GO(RIGHT);
      check("after an update the first switch from book 1 writes its 8 files and its backup again", writes >= w + 8);
      /* The list opened after a start writes the book in use ahead, so the first switch does not have to (0.2.6). */
      #define OPEN() do { change_window = 0; as_tick(0); change_window = 0x46c7d384u; as_tick(0); } while (0)
      while (book()) GO(LEFT);
      mark(0x51); as_host_reinstall(); as_modules_ready();        /* edits of book 1 only battery RAM has */
      int p0 = posted; w = writes; OPEN();
      check("the list opened after a start posts one card job", posted == p0 + 1 && as_host_ahead() && writes == w);
      as_tick(0); check("and only one", posted == p0 + 1);
      one_job(); a1 = find("/SET/PROJ/arr01.work");
      check("it writes book 1's files and its backup, and stays on book 1", book() == 0 && marked(0x51) && !as_host_ahead()
            && a1->work[50] == cs1[W(0) + 50] && find("/SET/PROJ/arr01.bak")->work[50] == cs1[W(0) + 50] && writes >= w + 16);
      p0 = posted; OPEN(); check("opened again: nothing to write, no job", posted == p0);
      w = writes; sw = stock_writes; tap(RIGHT); one_job();
      check("then the first switch writes no file of book 1", book() == 1 && writes == w && stock_writes == sw);
      as_tick(0); tap(LEFT); job(); check("and book 1 comes back", book() == 0 && marked(0x51));

      as_host_reinstall(); as_modules_ready(); OPEN(); p0 = posted; tap(RIGHT);
      check("a switch chosen while that job runs waits", as_host_waiting() && posted == p0 && book() == 0);
      tap(RIGHT); change_window = 0; one_job(); post_refuse = 3;       /* book() is a frame too */
      check("not in the same job; stock still ending it: asked again", book() == 0 && as_host_waiting() && posted == p0); post_refuse = 0;
      as_tick(0); one_job(); check("then it is made, once, the list closed or not", book() == 1 && !as_host_waiting() && posted == p0 + 1);

      /* a load begins before the kept switch is made: it is not carried into the project loaded */
      while (book()) GO(LEFT);
      as_host_reinstall(); as_modules_ready(); OPEN(); tap(RIGHT); change_window = 0;
      check("a switch is kept as a load begins", as_host_waiting());
      as_project_load(); as_project_loaded(); as_project_new(); mark(0x51); settle(); job(); as_tick(0); job(); as_tick(0);
      check("and dropped: the project loaded stays on its book", !as_host_waiting() && book() == 0);
      /* stock busy for good: the keys come back */
      while (book()) GO(LEFT);
      as_host_reinstall(); as_modules_ready(); OPEN(); tap(RIGHT); change_window = 0; one_job(); post_refuse = 3;
      for (int i = 0; i < 1300; ++i) as_tick(0);
      check("stock busy for 20 s: given up, and it says so", !as_host_waiting() && book() == 0 && !strcmp(last_message, "CARD BUSY")); post_refuse = 0;
      GO(RIGHT); check("and the next press switches", book() == 1);

      as_host_reinstall(); as_modules_ready(); w = writes; OPEN(); one_job();
      check("on book 2 its own files are written, none of book 1", book() == 1 && writes >= w + 8 && a1->work[50] != cs1[W(0) + 50]);
      w = writes; tap(LEFT); job(); check("so leaving it writes nothing", book() == 0 && marked(0x51) && writes == w);

      as_host_reinstall(); as_modules_ready(); OPEN();
      { p0 = posted; for (int i = 0; i < 601; ++i) as_tick(0);
        check("a job that never came is given up", !as_host_ahead()); one_job(); }
      as_host_reinstall(); as_modules_ready(); post_refuse = 3; OPEN(); post_refuse = 0;
      check("refused by stock: a switch goes its own way", !as_host_ahead());
      tap(RIGHT); one_job(); check("at once", book() == 1);
      as_tick(0); tap(LEFT); job();
      while (book()) GO(LEFT);
      /* a setlist chosen while the job runs starts after it, never CARD BUSY */
      as_host_reinstall(); as_modules_ready(); change_window = 0; as_setlists_open(); one_job(); tap(NO);   /* its setlists read */
      for (int i = 0; i < 300; ++i) as_tick(0);
      OPEN(); change_window = 0; as_setlists_open(); last_message[0] = 0; p0 = posted;
      tap(YES); check("a setlist started while that job runs waits", as_host_waiting() && posted == p0 && strcmp(last_message, "CARD BUSY"));
      one_job(); as_tick(0); check("and has its own job right after", posted == p0 + 1 && !as_host_waiting()); one_job(); as_tick(0);
      check("then it plays from its songs", as_host_setlist());
      #undef OPEN
      #undef GO
    }

    printf("%d checks, %d failed\n", checks, failures);
    return failures != 0;
}
