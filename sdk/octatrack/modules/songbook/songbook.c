/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Andrey Sidorkin
 *
 * SONGBOOK 0.1: 128 arrangements per project, as 16 books of 8, every one an ordinary stock arrangement file.
 *
 * Book 1 is stock's: arr01-arr08. Book 2 is arr09-arr16, and so on to book 16, arr121-arr128, in the project
 * directory beside them, each written and read by stock's own routines, so every file is in stock's format (the
 * arrangement, the copy ARR SAVE keeps, the flags). Stock always works on the 8 in its slots; switching books writes
 * the slots to their book's files and reads the next book's files in.
 *
 *   In ARR > CHANGE, stopped: LEFT / RIGHT step to the book before / after.
 *
 * The card is used only in stock's card task: a switch posts stock's "write the arrangements" job (card job 15),
 * whose per-arrangement writer (0x400915ac) this module steps into; no project file or bank is written with it. On book 1 stock's writer runs as
 * always; on another book the book's 8 files are written instead. Then the next book is loaded. Leaving book 1 keeps a
 * backup of it (arr01.bak .. arr08.bak, stock's format); arriving at book 1 loads that backup and marks all 8 changed,
 * so stock's next write puts them back into arr01-08 even if those files were overwritten meanwhile.
 *
 * Every arrangement file stores all 8 slots' "has a saved copy" flags, and reading one sets all 8: the module always
 * writes a book's 8 files together, so whichever is read last holds the book's own flags.
 *
 * A project load makes stock read arr01-08 into the slots again, so the slots then hold book 1. A power cycle does not
 * (the developer's MKI kept book 3 through one): the slots keep the book they held.
 * After an install the module learns which book the slots hold from a fingerprint of the slots it keeps in battery RAM
 * (battery-ram.json): matching, they still hold the book it last loaded; otherwise book 1.
 *
 * Addresses: OS 1.40C (RESEARCH.md). generate.py compiles this into songbook_core.s; verify.py runs it on the
 * host against simulated memory and simulated stock file routines (AS_HOST). */
#include <stdint.h>

#define K_RIGHT 0x21
#define K_LEFT 0x34
#define K_FUNC 0x2d
#define K_PATTERN 0x2e
#define K_ARR 0x1f                                        /* MKII: FUNC + ARR is its arranger-mode switch */
#define K_CUE 0x2a
#define K_YES 0x31
#define K_NO 0x32
#define K_UP 0x33
#define K_DOWN 0x20
#define K_PLAY 0x28
#define K_STOP 0x27
#define K_REC 0x29

#define BOOKS 16u
#define SLOTS 8u
#define BLOCK 5652u                  /* one arrangement in battery RAM: a 20-byte header, 256 rows of 22 bytes */
#define WORKING 0x10000004u          /* the 8 working blocks, then the 8 blocks ARR SAVE keeps, then 8 flags */
#define CHANGED 0x1001614cu          /* one bit a slot: edited since read; stock's writer sets it again after writing (0x40091748) */
#define RECORD 0x100f8f10u           /* the module's battery-RAM record (battery-ram.json): magic, book, backup, sum, serial, events */
#define CHANGE_WINDOW 0x400c0b40u    /* ARR > CHANGE's window; 0 while closed */
#define PLAYING 0x800065b8u          /* the transport */

/* Stock routines, OS 1.40C. */
#define CARD_QUEUE 0x460d17ceu       /* the card task's job queue (0x4008484e takes from it) */
#define QUEUE_POST 0x40000c3cu       /* (queue, record): post a job record */
#define JOB_RUNNING 0x80000088u      /* 1 while a card job runs: SYNC TO CARD refuses (-3) */
#define SAVE_PENDING 0x100f847cu     /* a save pending: SYNC TO CARD refuses (-53), job 15 skips */
#define PROJECT_OPEN 0x400255ecu     /* () -> 0 with no project loaded */
#define PROJDIR 0x40025230u          /* projdir(0, 0) -> the project directory */
#define SPRINTF 0x40013a08u
#define F_OPEN 0x40016864u           /* (fo, path, mode, buffer, size) -> < 0 failed */
#define F_CLOSE 0x4001677cu          /* (fo) -> < 0 failed */
#define F_COPY 0x40016388u           /* (to, from, 0) -> < 0 failed, -12 no such file */
#define FS_EXISTS 0x46c823fau        /* -> the file system's exists(path): nonzero when there (F_COPY's own -12 test) */
#define ARR_WRITE 0x40089644u        /* (fo, slot) -> < 0 failed: one slot in stock's file format */
#define ARR_READ 0x4008b4d4u         /* (fo, slot, 0) -> < 0 failed: one file into a slot */
#define CLEAR_ARR 0x400a041cu        /* clear_arr(slot): empty rows, no saved copy, default name */
#define MESSAGE 0x4005a2b8u          /* message(text, 0x30), UI task only */
#define MESSAGE_UP 0x460d1e70u       /* stock's message box window, 0 while none is open */
#define MESSAGE_CLOSE 0x40056bec     /* closes it (stock's own, before it opens another) */
#define DRAW_CHANGE 0x40036e18u      /* draws ARR > CHANGE's list into its open window (stock: once, when it opens) */
#define ARR_STATE 0x800066a0u        /* the arranger's run state: 1 playing, 2 held by STOP; select_arr refuses unless 0 */
#define ARR_RESET 0x4009ae48u        /* stock's arranger reset, run at start-up and for each new project (0x40025af2) */
#define CUR_NAME 0x100f8378u         /* the project in use, as projdir() builds on it */
#define JOB_NAME 0x460bdec1u         /* the project a LOAD job loads (from the LOAD request, 0x40023b68) */
#define SET_CURSOR 0x400336bcu       /* set_cursor(row): the main screen's row cursor (0x460d16e4) */
#define ROWS_TOP 0x460d16e8u         /* the main screen's first row shown; set_cursor(0) leaves it (ot_emu, 24-row songs) */
#define SELECT_ARR 0x400a03a0u       /* select_arr(n): stock's choice of arrangement n (index, pointer, playback reset) */
#define INDEX 0x100b14d1u            /* the arrangement chosen, 0-7 */
#define ARR_MODE 0x460d1aecu         /* arranger mode on (FUNC + PATTERN) */
#define ARR_MODE_WANTED 0x80000010u  /* the mode stock applies when a load ends (0x4002390a); LOAD leaves it 0 */
#define ARR_MODE_APPLY 0x40055fd8u   /* stock's end of a load: arranger mode off, then on if asked (0x4002390a) */
#define ARR_MODE_ON 0x4005200cu      /* stock's switch into arranger mode (FUNC + PATTERN's, 0x4006103e); nothing if on */
#define LIST_TOP 0x400c0ba0u         /* ARR > CHANGE: the first row shown */
#define LIST_CURSOR 0x400c0ba4u      /* ARR > CHANGE: the cursor's row (stock opens the list with it on the choice) */
#define POST_EVENT 0x40000c3cu      /* post(queue, token): an event to a task's queue */
#define UI_QUEUE 0x460d17aeu        /* the UI task's queue */
#define ARR_EVENT 0x400c0c41u       /* the token stock posts as the arranger takes a chain (0x4004a834): the rows drawn again */
#define STEP 0x800065b2u            /* stock's step counter (u16): +1 a step, set back to the start offset at every pattern
                                     * start, the same pattern again too (0x400a422c, 0x400a4834) */
#define COUNT_RESET 0x400a539cu     /* stock's trig-condition pass counters (0x46107918) reset, -1 all: START's (0x400a12b8) */
#define CHAIN 0x80006694u           /* stock's CHAIN: the slot the arranger moves to past its last row, -1 none (0x4004a7e2) */
#define KEYS 0x46c7d8deu            /* each key code's routed press handler, 0x18 apart (as arr-rows reads it) */
#define MAIN_YES 0x4005e4c8u        /* YES's handler on the main screen (measured under ot_emu: menu 0x4003395c, editor 0x40058f34) */
#define LIST_CHOICE 0x400c0ba8u      /* ARR > CHANGE: the arrangement under the cursor, as YES selects it (0x400612b4) */

#define REC_MAGIC 0x41534231u        /* "ASB1" */
#define PLACE_MAGIC 0x41534250u      /* "ASBP": arrbook.work, the book in use and each book's last choice */
#define F_READ 0x40016564u           /* (fo, dst, n) -> 1 done */
#define F_WRITE 0x400166b8u          /* (fo, src, n) -> 1 done */
#define IOB_LEN 0x1000u
#define SUM_LEN (2u * SLOTS * BLOCK + SLOTS)

#ifdef AS_HOST
uint8_t host_rd8(uint32_t a);
void host_wr8(uint32_t a, uint8_t v);
int host_post_write(void);
const char *host_projdir(void);
int host_arr_write(const char *path, unsigned slot);
int host_open_read(const char *path);
int host_exists(const char *path);
int host_read_slot(const char *path, unsigned slot);
int host_copy(const char *to, const char *from);
int host_put(const char *path, const void *src, unsigned n);
int host_get(const char *path, void *dst, unsigned n);
void host_clear_arr(unsigned slot);
void host_message(const char *text);
int host_stock_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4);
#define rd8(a) host_rd8(a)
static void wr8(uint32_t a, uint32_t v) { host_wr8(a, (uint8_t)v); }
#define rd_long(a) rd32(a)
#else
static uint32_t rd_long(uint32_t a) { return *(volatile uint32_t *)a; }   /* one bus access of a long word, at an address of 4s */
static uint32_t rd8(uint32_t a) { return *(volatile uint8_t *)a; }
static void wr8(uint32_t a, uint32_t v) { *(volatile uint8_t *)a = (uint8_t)v; }
#endif
static uint32_t rd32(uint32_t a) { return (uint32_t)rd8(a) << 24 | (uint32_t)rd8(a + 1) << 16 | (uint32_t)rd8(a + 2) << 8 | rd8(a + 3); }
static void wr32(uint32_t a, uint32_t v) { wr8(a, v >> 24); wr8(a + 1, v >> 16); wr8(a + 2, v >> 8); wr8(a + 3, v); }

#define MAGIC 0x41535335u /* "ASS5": card builds do not zero .bss; the size beside it catches a layout change */

/* Setlists: 16 of up to 16 songs, each a book, its slot and the name it had (arrlists.work). */
#define LISTS 16u
#define LIST_LEN 16u
#define NAME_LEN 16u
struct sl_entry { uint8_t book, slot; char name[NAME_LEN]; };
struct sl_lists {
    uint8_t magic[4];        /* "ASL2" ("ASSL": the same without the names, still read) */
    uint8_t open;            /* the setlist CUE + YES adds to, 0 = 1 */
    uint8_t reserved[3];
    uint8_t count[LISTS];
    struct sl_entry e[LISTS][LIST_LEN];
    char name[LISTS][16];    /* stock's name editor's (15 characters and its end); empty: "SETLIST n" */
};
#define LISTS_V1_BYTES (8u + LISTS + LISTS * LIST_LEN * sizeof (struct sl_entry))

struct as_state {
    uint32_t magic;
    uint32_t size;           /* sizeof (struct as_state) when it was set up: another layout starts afresh */
    uint8_t book;            /* the book in the slots, 0 = book 1 */
    int8_t pending;          /* the book a posted write job loads, -1 none */
    uint8_t failed;          /* the card task could not finish a switch: the UI task says so */
    uint8_t backup;          /* arr01.bak .. arr08.bak hold book 1 as it was left */
    uint8_t ready;           /* the battery record was read since install */
    uint32_t seq;            /* the serial this copy last wrote into the record: another one there means another build ran */
    uint8_t damaged;         /* a file of the book in the slots did not read: write back only what is edited */
    uint8_t redraw;          /* a switch finished: the UI task chooses the book's arrangement and redraws the list */
    uint8_t reapply;         /* the switch was a return after a load: rebuild the arranger as stock's end of a load does */
    uint8_t select_tries;    /* frames stock refused that choice (a change of its own still pending, as after RELOAD) */
    uint8_t select_due;      /* a return in pattern mode: the book's choice is made once arranger mode is on */
    uint8_t due_index;       /* stock's index then: another means the musician chose one meanwhile */
    uint8_t last[BOOKS];     /* the arrangement last chosen in each book (0 = arrangement 1), kept in arrbook.work */
    int8_t restore;          /* a project was loaded on this book: the UI task switches to it once stock is done, -1 none */
    uint16_t restore_ticks;
    uint8_t mode_on;         /* after a load: the project was left in arranger mode, so turn it on again */
    uint8_t mode_pref;       /* arranger mode as the musician left it: off only after their own FUNC + PATTERN */
    uint8_t func_down, mode_key, mode_key_ticks, mode_seen;
    uint8_t check1;          /* after a start: slots taken for book 1 are compared with its names once */
    uint32_t fp_work[8];     /* each slot's fingerprint as its file of book fp_book holds it (fp_wmask: which are known) */
    uint32_t fp_bak[8];      /* the same for book 1's backup files (fp_bmask) */
    uint8_t fp_wmask, fp_bmask, fp_book, fp_own;
    uint32_t fp_one[8];      /* the same for arr01-08.work, as stock's writer last wrote them (fp_omask) */
    uint32_t one_sum;        /* the slots' fingerprint when book 1 was last found to be its own (one_ok) */
    uint8_t fp_omask, one_ok;
    uint8_t ahead;           /* a card job posted as the list opened: the book in use to its files before a switch */
    uint8_t ahead_seen;      /* asked once for this opening of the list */
    uint16_t ahead_ticks;    /* frames since it was posted */
    int8_t want;             /* chosen while that job runs, done right after it: a book, or BOOKS + the song a setlist starts at (-1 none) */
    int8_t view;             /* ARR > BOOKS over a setlist: the book shown (-1: the book in the slots); nothing switched */
    int8_t names_req;        /* a card job posted to read that book's names */
    uint8_t yes_held;        /* YES in ARR > BOOKS over a setlist was ours: so is its release */
    uint8_t redraw_list;     /* the names read: the list drawn again */
    uint16_t names_ok;       /* books whose names below are read */
    char names[16][8][16];   /* each book's arrangement names, as its files hold them */
    uint8_t pattern_held;    /* FUNC + PATTERN refused while a setlist plays: its release is ours too */
    uint8_t quiet;           /* frames since the last job, switch or mode change, after a load */
    uint16_t since_hook;     /* frames since stock's last project event: a load is several jobs */
    uint8_t loading;         /* a load or reload began: the slots hold the old book until stock's new-project step */
    uint8_t reloaded_slots;  /* that step came: stock now puts arr01-08 in the slots, and a return may follow it */
    uint8_t hush;            /* frames after a stock SYNC job in which its NOW SAFE TO EJECT! is closed */
    uint8_t ours;            /* the card job posted is the module's own (job 15: no message box to close) */
    int8_t restore_rc;       /* the last answer to posting the return after a load, for the diagnostic word */
    uint8_t loads, reloads;  /* project loads and reloads seen, for the diagnostic word */
    uint8_t new_check;       /* stock's new-project step came outside a load: which book the slots hold is decided once
                              * stock's job is done (new_resolve), by whether the slots changed */
    uint8_t new_posted;
    uint8_t verify;          /* installed with slots that no longer match the record: book_check decides the book */
    uint32_t new_sum;        /* the slots' fingerprint at that step, before stock touched them */
    char dir[244];           /* the project directory the module's files were last written to: another one, outside a
                              * load, is SAVE TO NEW's copy, which gets the module's files too */
    uint8_t place[24];       /* arrbook.work: magic, book, the 16 last choices */
    struct sl_lists lists;   /* the setlists, as in arrlists.work once lists_dirty is 0 */
    uint8_t lists_dirty;     /* changed since written: the card task writes them with the next sync */
    uint8_t lists_unread;    /* installed into an open project: arrlists.work not read yet (the next card job reads it) */
    uint8_t lists_req;       /* a card job posted only to read them */
    uint8_t reread_posted;
    uint8_t reread;          /* installed while a setlist played (the record says so): slots 7 and 8 hold its songs, not
                              * the book's; the next card job reads the book again and writes none of it */
    uint8_t cue_down;        /* CUE held: YES adds to the setlist, LEFT/RIGHT move an arrangement in the book */
    uint8_t cue_yes;         /* a YES taken with CUE: its release is ours too */
    char msg[24];            /* the text of the module's last message box (stock may draw it again later) */
    uint8_t page;            /* the SETLSTS page is open (the Arranger menu's CHAIN item, replaced) */
    uint8_t page_gone;       /* frames the main screen's keys were in front with the page open */
    uint8_t page_cur, page_top;  /* its cursor (a song of the open setlist) and the first song shown */
    uint16_t trig_held;      /* frames since the last trig key press */
    uint8_t trig_alone;      /* the trig just pressed was the only one held */
    uint8_t page_seen;       /* the song playing when the page last looked: the cursor follows a change */
    uint8_t page_play;       /* a FUNC + PLAY taken on the page: PLAY's release is ours too */
    uint8_t page_stop;       /* a FUNC + STOP taken on the page: STOP's release is ours too */
    uint8_t clip_n;          /* songs copied on the page (FUNC + REC one, CUE + FUNC + REC the setlist), 0 none */
    struct sl_entry clip[LIST_LEN];
    /* A setlist playing: its songs in the module's memory, two of them at a time in slots 7 and 8 (SL_A, SL_B), the
     * next one chained by stock's own CHAIN. The book's other slots stay; its files are not written meanwhile. */
    int8_t sl_req;           /* YES on the page: the song to start from, for the card job; -1 none */
    uint8_t sl_active;       /* the slots hold setlist songs */
    uint8_t sl_go;           /* loaded: the UI task selects the first song and sets the chain */
    uint8_t sl_end;          /* ending: the card job writes edited songs back and reads the book again */
    int8_t sl_restart;       /* YES on the page while one plays: after ending, start again from this song; -1 none */
    uint8_t sl_n, sl_cur;    /* its songs, and the one playing (or chosen) */
    uint8_t sl_list;         /* the setlist playing (0 = 1) */
    uint8_t foreign;         /* times a setlist slot held something other than its song when it was taken back */
    int8_t resume;           /* a load of a project left in a setlist: that setlist (0 = 1), started again once the load is
                              * done; -1 none */
    uint8_t resume_cur;      /* and the song it was on */
    uint8_t rec7;            /* the record's setlist byte as this copy found it (a power cycle's: the song it was on) */
    uint8_t boot_place;      /* a power cycle in a setlist (no load hook comes): the next card job reads arrbook.work */
    uint8_t load_read;       /* a load began: the new project's arrbook.work and arrlists.work still to be read */
    uint8_t load_posted;
    uint8_t cnt_arm;         /* a setlist song handed over: its pass counters reset at its first step */
    uint16_t cnt_step;       /* stock's step counter as last seen while armed */
    uint8_t go_tries;        /* frames stock refused a setlist's first song */
    uint32_t page_keys[2];   /* keys whose press the SETLSTS page took: their releases are its too */
    uint8_t reloading;       /* RELOAD read the (same) project's files already: a later ev_banks_load keeps that */
    uint8_t peek_go;         /* stopped, a song chosen there (+1): the setlist starts again from it once CUE is up */
    uint8_t peek;            /* CUE + YES on the main screen: the playing setlist shown while CUE is held */
    uint8_t peek_cur;        /* there, the cursor (UP/DOWN) */
    uint8_t peek_next;       /* and the song marked to come next ('>'; a further YES moves it to the cursor); 0xff none */
    uint8_t cue_main;        /* CUE went down on the main screen (stock routes YES elsewhere once CUE is held) */
    uint8_t sl_cur_slot;     /* the slot that song is in (SL_A or SL_B) */
    uint8_t song_at[2];      /* the song in SL_A, SL_B; 0xff none */
    uint16_t sl_edited;      /* songs changed while they played: written to their own files at the end */
    struct sl_entry sl_e[LIST_LEN];
    uint8_t songs[LIST_LEN][BLOCK];
    uint16_t ticks;
    char path[260];
    char path2[260];
    uint8_t fo[24];
    uint8_t iob[IOB_LEN];
};
static struct as_state st;
/* The last four project events, newest lowest (the diagnostic word's top half): 1 load begins, 2 load done, 3 reload
 * done, 4 save done, 5 arrbook read (then its book), 6 arrbook missing, 7 return posted, 8 refused, 9 switch done,
 * A write without a switch, B a setlist slot no longer held its song (not taken back), C arranger mode went on, D it went off, E a new project,
 * F the install handler fell back to book 1. */
static uint32_t evlog;
static void ev(unsigned code)
{
    evlog = evlog << 4 | (code & 15u);
    wr32(RECORD + 16, evlog);                            /* kept through a power cycle, to read it back after */
}
static struct as_state *volatile st_at = &st;

#ifdef AS_HOST
void as_host_reinstall(void) { st_at->magic = 0; } /* a fresh install: the module's memory is new */
static struct as_state saved_st;
void as_host_keep_memory(void) { saved_st = st; }     /* another build runs a trial over this one ... */
void as_host_back_memory(void) { st = saved_st; }     /* ... and this one comes back with its memory as it was */
int as_host_waiting(void) { return st_at->want >= 0; } /* a switch chosen while the job of an opened list runs */
int as_host_ahead(void) { return st_at->ahead; }
int as_host_setlist(void) { return st_at->sl_active; }
#endif

static void title_follow(const struct as_state *s);

static void load_read(struct as_state *s);
static int post_write(void);
static int our_post(struct as_state *s) { int rc = post_write(); if (rc >= 0) s->ours = 1; return rc; }
/* A LOAD of a project other than the one in use: stock's project name still names the last one until the load is over,
 * the load job's record the new one (the developer's MKI, 24 November 2026). */
static int loading_other(void)
{
    for (uint32_t i = 0; i < 256u; ++i) {
        uint8_t a = rd8(CUR_NAME + i), b = rd8(JOB_NAME + i);
        if (a != b) return 1;
        if (!a) return 0;
    }
    return 0;
}
static char *put_text(char *t, const char *x);
static char *put_num(char *t, unsigned n);
static char *list_title(const struct as_state *s, char *t, unsigned l);
static struct as_state *ready(void)
{
    struct as_state *s = st_at;
    if (s->magic == MAGIC && s->size == sizeof *s) return s;
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->magic = MAGIC;
    s->size = sizeof *s;
    s->pending = -1;
    s->view = -1;
    s->names_req = -1;
    s->want = -1;
    evlog = rd32(RECORD + 16);                           /* the events before a power cycle */
    s->restore = -1;
    s->sl_req = -1;
    s->sl_restart = -1;
    s->resume = -1;
    s->rec7 = rd8(RECORD + 7);                           /* before this copy writes the record: a power cycle's song */
    s->lists_unread = 1;                                 /* a project may be open already: its setlists not read */
    s->mode_pref = rd32(ARR_MODE) ? 1 : 0;
    s->since_hook = 4000;
    s->trig_held = 0xffffu;
    title_follow(s);
    return s;
}

/* ---------------------------------------------------------------- stock calls */
#ifdef AS_HOST
static int post_write(void) { return host_post_write(); }
void host_post_event(void);
static void post_event(void) { host_post_event(); }
static const char *projdir(void) { return host_projdir(); }
static void clear_arr(unsigned slot) { host_clear_arr(slot); }
static void message(const char *t) { host_message(t); }
void host_draw_change(void);
static void draw_change(void) { host_draw_change(); }
void host_arr_mode_on(void);
static void arr_mode_on(void) { host_arr_mode_on(); }
int host_close_message(void);
static void close_message(void) { host_close_message(); }
int host_select_arr(unsigned n);
void host_arr_apply(int on);
static void arr_apply(int on) { host_arr_apply(on); }
static int select_arr(unsigned n) { return host_select_arr(n); }
void host_arr_reset(void);
static void arr_reset(void) { host_arr_reset(); }
void host_set_cursor(int row);
static void set_cursor(int row) { host_set_cursor(row); }
void host_count_reset(void);
static void count_reset(void) { host_count_reset(); }
static int stock_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4) { return host_stock_writer(a1, a2, a3, a4); }
static int arr_write_io(struct as_state *s, unsigned slot) { return host_arr_write(s->path, slot) >= 0; }
static int open_read(struct as_state *s) { return host_open_read(s->path); }
static int file_exists(struct as_state *s) { return host_exists(s->path); }
static int read_slot(struct as_state *s, unsigned slot) { return host_read_slot(s->path, slot) > 0; }
static void close_read(struct as_state *s) { (void)s; }
static int copy_file(struct as_state *s) { return host_copy(s->path2, s->path); }
static int put_data(struct as_state *s, const void *p, unsigned n) { return host_put(s->path, p, n); }
static int get_data(struct as_state *s, void *p, unsigned n) { return host_get(s->path, p, n); }
#else
/* Stock's card job 15 writes the arrangements a mask names, and nothing else: no project file, no bank, no SYNCING
 * box and no NOW SAFE TO EJECT! (the card task's switch, 0x40084866; case 0x40085a18). Posted to the card queue as
 * SYNC TO CARD's job is (0x40022cd4), refused for the same reasons: a job running (-3), a save pending (-53), no
 * project (-7). Its writer call is the module's way in, as SYNC TO CARD's was, and a switch takes about 0.2 s instead
 * of SYNC TO CARD's 1.3-1.6 s (MKII, 14 Dec 2026). Edits stay in RAM until the musician's own SYNC or SAVE.
 * The record: type, mask at +3, then UI callbacks stock posts with the job's status: +4 at its start, +8 at its end,
 * +12 for each file the writer finishes (the dispatcher's progress closure, 0x40084270). Each is skipped when 0; the
 * last one unset crashed the unit on the first writer call with a file to write (MKII, 13 Dec 2026: address error at
 * 0x40062474). The rest of the record stays 0. */
static struct { uint8_t type, pad[2], mask; uint32_t start, done, progress, spare[4]; } arr_job;
static int post_write(void)
{
    if (rd32(JOB_RUNNING) == 1u) return -3;
    if (rd32(SAVE_PENDING)) return -53;
    if (!((int (*)(void))PROJECT_OPEN)()) return -7;
    arr_job.type = 15u; arr_job.mask = 0xffu; arr_job.start = arr_job.done = arr_job.progress = 0;
    ((void (*)(uint32_t, void *))QUEUE_POST)(CARD_QUEUE, &arr_job);
    return 1;
}
static void post_event(void) { ((void (*)(uint32_t, uint32_t))POST_EVENT)(UI_QUEUE, ARR_EVENT); }
static const char *projdir(void) { return ((const char *(*)(int, int))PROJDIR)(0, 0); }
static void clear_arr(unsigned slot) { ((void (*)(int))CLEAR_ARR)((int)slot); }
static void message(const char *t) { ((void (*)(const char *, int))MESSAGE)(t, 0x30); }
static void draw_change(void) { ((void (*)(void))DRAW_CHANGE)(); }
static void arr_mode_on(void) { ((void (*)(void))ARR_MODE_ON)(); }
static void close_message(void) { ((void (*)(void))MESSAGE_CLOSE)(); }
static int select_arr(unsigned n) { return ((int (*)(int))SELECT_ARR)((int)n); }
static void arr_reset(void) { ((void (*)(void))ARR_RESET)(); }
static void set_cursor(int row) { ((void (*)(int))SET_CURSOR)(row); }
void as_count_reset(void);                                 /* below: stock's reset, all tracks, interrupts masked as stock calls it */
static void count_reset(void) { as_count_reset(); }
static void arr_apply(int on) { ((void (*)(int))ARR_MODE_APPLY)(on); }
int as_stock_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4); /* below: stock's writer, entered past the site */
static int stock_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4) { return as_stock_writer(a1, a2, a3, a4); }

typedef int f_open_t(void *, const char *, const char *, void *, unsigned);
static int f_open(struct as_state *s, const char *mode) { return ((f_open_t *)F_OPEN)(s->fo, s->path, mode, s->iob, IOB_LEN); }
static int f_close(struct as_state *s) { return ((int (*)(void *))F_CLOSE)(s->fo); }
typedef int f_io_t(void *, void *, unsigned);

/* n bytes to s->path / from it, through the module's own buffer. 1 when done. */
static int put_data(struct as_state *s, const void *p, unsigned n)
{
    if (f_open(s, "w") < 0) return 0;
    int ok = ((f_io_t *)F_WRITE)(s->fo, (void *)p, n) == 1;
    return f_close(s) >= 0 && ok;
}
static int get_data(struct as_state *s, void *p, unsigned n)
{
    if (f_open(s, "r") < 0) return 0;
    int ok = ((f_io_t *)F_READ)(s->fo, p, n) == 1;
    f_close(s);
    return ok;
}

/* One slot to s->path, by stock's own writer. 1 when written and closed. */
static int arr_write_io(struct as_state *s, unsigned slot)
{
    if (f_open(s, "w") < 0) return 0;
    int ok = ((int (*)(void *, unsigned))ARR_WRITE)(s->fo, slot) >= 0;
    return f_close(s) >= 0 && ok;
}

static int open_read(struct as_state *s) { return f_open(s, "r"); }
static int file_exists(struct as_state *s) { return (*(int (**)(const char *))FS_EXISTS)(s->path) != 0; }
static int read_slot(struct as_state *s, unsigned slot) { return ((int (*)(void *, unsigned, int))ARR_READ)(s->fo, slot, 0) >= 0; }
static void close_read(struct as_state *s) { f_close(s); }

/* s->path to s->path2 by stock's own copy. 1 copied, 0 no such file, -1 failed. */
static int copy_file(struct as_state *s)
{
    int rc = ((int (*)(const char *, const char *, int))F_COPY)(s->path2, s->path, 0);
    return rc >= 0 ? 1 : rc == -12 ? 0 : -1;
}
#endif

/* ---------------------------------------------------------------- the files */
/* "<project>/arr<NN>.<ext>": NN is 1-128 (two digits at least, as stock's arr01). */
static void arr_path_in(char *out, const char *dir, unsigned number, const char *ext)
{
    char *t = out;
    while (*dir && t < out + 240) *t++ = *dir++;
    *t++ = '/'; *t++ = 'a'; *t++ = 'r'; *t++ = 'r';
    if (number >= 100) *t++ = (char)('0' + number / 100);
    *t++ = (char)('0' + number / 10 % 10);
    *t++ = (char)('0' + number % 10);
    *t++ = '.';
    while (*ext) *t++ = *ext++;
    *t = 0;
}
static void arr_path(char *out, unsigned number, const char *ext) { arr_path_in(out, projdir(), number, ext); }

static unsigned arr_number(unsigned book, unsigned slot) { return book * SLOTS + slot + 1; }

/* "<project>/<name>.<ext>": arrbook (where the project was left, so a load comes back to it), arrlists (the setlists). */
static void project_file_in(char *out, const char *dir, const char *name, const char *ext)
{
    char *t = out;
    while (*dir && t < out + 240) *t++ = *dir++;
    *t++ = '/';
    while (*name) *t++ = *name++;
    *t++ = '.';
    while (*ext) *t++ = *ext++;
    *t = 0;
}
static void project_file(char *out, const char *name, const char *ext) { project_file_in(out, projdir(), name, ext); }
static void place_path(char *out, const char *ext) { project_file(out, "arrbook", ext); }
static void lists_path(char *out, const char *ext) { project_file(out, "arrlists", ext); }

static void write_place(struct as_state *s)
{
    s->place[0] = 'A'; s->place[1] = 'S'; s->place[2] = 'B'; s->place[3] = 'P';
    s->place[4] = s->book;
    for (unsigned b = 0; b < BOOKS; ++b) s->place[5 + b] = s->last[b];
    s->place[21] = s->mode_pref;                         /* not stock's flag: LOAD clears it before its own save */
    s->place[22] = (uint8_t)(s->sl_active && s->mode_pref ? 0x80u | s->sl_list : 0u);   /* a setlist, so a load comes back
                                                                                   * into it; not one left for pattern mode */
    s->place[23] = s->sl_cur;
    place_path(s->path, "work");
    put_data(s, s->place, sizeof s->place);
}

/* arrbook.work into the memory of choices: the book the project was left on, or -1 when it has none. */
static int read_place(struct as_state *s)
{
    s->resume = -1;
    place_path(s->path, "work");
    if (!get_data(s, s->place, sizeof s->place)) { ev(6); return -1; }
    ev(5); ev(s->place[4]);
    if (s->place[0] != 'A' || s->place[1] != 'S' || s->place[2] != 'B' || s->place[3] != 'P'
        || s->place[4] >= BOOKS) return -1;
    for (unsigned b = 0; b < BOOKS; ++b) s->last[b] = (uint8_t)(s->place[5 + b] & 7u);
    s->mode_on = s->place[21] == 1;
    s->resume = (int8_t)(s->place[22] & 0x80u ? s->place[22] & 15u : -1);
    /* A LOAD or RELOAD starts the setlist from its first song, as a show does; a power cycle comes back on the song it
     * was on, which only the record knows (a song change writes no file while playing). */
    s->resume_cur = 0;
    if (s->resume >= 0 && (s->rec7 & 0x80u)) s->resume_cur = (uint8_t)(s->rec7 & 15u);
    if ((s->rec7 & 0xc0u) == 0xc0u) { s->resume = -1; s->mode_on = 0; }   /* left for pattern mode, then a power cycle */
    s->rec7 = 0;
    s->mode_pref = s->mode_on;
    return s->place[4];
}

/* Battery RAM into a fingerprint, a long word at a time (all blocks are whole long words, at even ones): a byte at a
 * time it was a good part of a book switch. The shift carries a word's top bits down: without it the same top bit
 * changed in two words would cancel out. */
static uint32_t sum_words(uint32_t h, uint32_t a, uint32_t end)
{
    for (; a < end; a += 4u) { h = (h ^ rd_long(a)) * 16777619u; h ^= h >> 15; }
    return h;
}
/* A fingerprint of the slots: the working blocks, the saved blocks and their flags. */
static uint32_t slots_sum(void) { return sum_words(2166136261u, WORKING, WORKING + SUM_LEN); }
/* As 0.2.5 and before wrote it into the record: an update keeps the book in the slots. */
static uint32_t slots_sum_old(void)
{
    uint32_t h = 2166136261u;
    for (uint32_t a = WORKING; a < WORKING + SUM_LEN; ++a) h = (h ^ rd8(a)) * 16777619u;
    return h;
}

static void remember(struct as_state *s)
{
    s->seq = rd32(RECORD + 12) + 1u;
    wr32(RECORD + 12, s->seq);
    wr32(RECORD, REC_MAGIC);
    wr8(RECORD + 4, s->book);
    wr8(RECORD + 5, s->backup);
    wr8(RECORD + 6, s->damaged);                         /* a book read only in part: kept through a reload (#1737) */
    /* Byte 7 (slots 7 and 8 hold setlist songs) is set and cleared only by slots_foreign(). */
    wr32(RECORD + 8, slots_sum());
}

/* Slots 7 and 8 hold setlist copies (the record's byte 7): nothing writes them to a book's files then, whatever asked
 * (a mid-load save of the last project, a book switch, stock's writer with its mask). The owner's review of #2431. */
static int lent(void) { return (rd8(RECORD + 7) & 0x80u) != 0; }
static uint32_t lend_mask(uint32_t a2) { return lent() ? a2 & ~0xc0u : a2; }

/* The book's own names of arrangements 7 and 8 while a setlist borrows their slots: ARR > BOOKS shows these, not the
 * setlist's copies (the developer's MKI, 1 December 2026). Taken as the setlist starts (lend()). */
char as_own_names[2][17];
uint8_t as_own_ok;

/* One slot's file as written now: its working and saved blocks and the 8 flags every file carries. */
static uint32_t slot_fp(unsigned n)
{
    uint32_t h = sum_words(2166136261u, WORKING + n * BLOCK, WORKING + (n + 1u) * BLOCK);
    h = sum_words(h, WORKING + (SLOTS + n) * BLOCK, WORKING + (SLOTS + n + 1u) * BLOCK);
    return sum_words(h, WORKING + 2u * SLOTS * BLOCK, WORKING + SUM_LEN);
}
static void fp_forget(struct as_state *s) { s->fp_wmask = 0; s->fp_bmask = 0; s->fp_omask = 0; s->one_ok = 0; s->names_ok = 0; }
/* Any write but write_book's own (a setlist's songs, only the edited ones) may change a book's files: what the module
 * knew of them is forgotten, and the next switch writes all 8 again. */
static int arr_write(struct as_state *s, unsigned slot)
{
    if (!s->fp_own) fp_forget(s);
    return arr_write_io(s, slot);
}

/* The 8 slots to a book's 8 files (book 0: book 1's backup, arr01.bak .. arr08.bak). 1 when all were written.
 * A slot whose file already holds it, as the module read or wrote that file, is not written again: a book only looked
 * at costs no writes (the developer, 13 December 2026: about a second a switch). */
static int write_book(struct as_state *s, unsigned book)
{
    int ok = 1;
    uint32_t *fp = book ? s->fp_work : s->fp_bak;
    uint8_t *known = book ? &s->fp_wmask : &s->fp_bmask;
    if (book && s->fp_book != book) s->fp_wmask = 0;
    s->fp_own = 1;
    for (unsigned n = 0; n < SLOTS; ++n) {
        if (n >= 6u && lent()) continue;                 /* setlist copies: never a book's arrangements 7 and 8 */
        uint32_t h = slot_fp(n);
        if ((*known >> n & 1u) && fp[n] == h) continue;
        arr_path(s->path, arr_number(book, n), book ? "work" : "bak");
        if (arr_write(s, n)) { fp[n] = h; *known |= (uint8_t)(1u << n); }
        else { ok = 0; *known &= (uint8_t)~(1u << n); }
    }
    s->fp_own = 0;
    if (book) s->fp_book = (uint8_t)book;
    s->names_ok &= (uint16_t)~(1u << book);              /* its names as now written: read again when shown */
    return ok;
}

/* s->path into a slot, by stock's own reader. 1 read, 0 no such file (the slot is untouched), -1 failed.
 * An open that fails is "no such file" only when the file system says the file is not there and a second open fails
 * too: a file that is there but did not open is a failure, so its book is written back only where edited and its
 * saved arrangement survives (found by the owner in review, #1737). */
static int arr_read(struct as_state *s, unsigned slot)
{
    if (open_read(s) < 0) {
        if (file_exists(s) || open_read(s) < 0) return file_exists(s) ? -1 : 0;
    }
    int ok = read_slot(s, slot);
    close_read(s);
    return ok ? 1 : -1;
}

/* A book's 8 files into the slots; a file not there yet gives an empty arrangement, and so does one that does not
 * read. 1 when nothing failed. */
static int read_book(struct as_state *s, unsigned book, const char *ext)
{
    int ok = 1;
    s->fp_wmask = 0;
    s->fp_book = (uint8_t)book;
    for (unsigned n = 0; n < SLOTS; ++n) {
        arr_path(s->path, arr_number(book, n), ext);
        int r = arr_read(s, n);
        if (r <= 0) clear_arr(n);
        if (r < 0) ok = 0;
        if (r > 0) { s->fp_work[n] = slot_fp(n); s->fp_wmask |= (uint8_t)(1u << n); }
    }
    return ok;
}

/* Book 1 from its backup, slot by slot. A slot read from arr0N.bak is marked changed, so stock's next write puts it
 * back into arr0N.work (which may have been overwritten while the module was away). A backup file missing or not
 * readable leaves that slot to arr0N.work itself, unmarked, so a valid arr0N.work is never replaced by an empty
 * arrangement (found by the owner in review, #1737). Returns the mask of slots to mark; *ok 0 when a slot read neither. */
static unsigned restore_book1(struct as_state *s, int *ok)
{
    unsigned mark = 0;
    *ok = 1;
    for (unsigned n = 0; n < SLOTS; ++n) {
        arr_path(s->path, arr_number(0, n), "bak");
        if (arr_read(s, n) > 0) { mark |= 1u << n; s->fp_bak[n] = slot_fp(n); s->fp_bmask |= (uint8_t)(1u << n); continue; }
        s->fp_bmask &= (uint8_t)~(1u << n);
        arr_path(s->path, arr_number(0, n), "work");
        int r = arr_read(s, n);
        if (r <= 0) clear_arr(n);
        if (r < 0) *ok = 0;
    }
    return mark;
}

/* Only the slots edited, to their files: after a failed load, a slot that did not read keeps its file untouched. */
static int write_changed(struct as_state *s, unsigned book)
{
    int ok = 1;
    for (unsigned n = 0; n < SLOTS; ++n) if (rd8(CHANGED) >> n & 1) {
        if (n >= 6u && lent()) continue;                 /* setlist copies: never a book's arrangements 7 and 8 */
        arr_path(s->path, arr_number(book, n), "work");
        ok &= arr_write(s, n);
    }
    return ok;
}

/* ---------------------------------------------------------------- setlists */
/* An entry copied byte by byte: a struct assignment can compile to a call of memcpy, which the module has not got. */
static void entry_copy(struct sl_entry *to, const struct sl_entry *from)
{
    const uint8_t *f = (const uint8_t *)from;
    uint8_t *t = (uint8_t *)to;
    for (unsigned i = 0; i < sizeof *to; ++i) t[i] = f[i];
}

static void sl_clear(struct as_state *s)
{
    uint8_t *p = (uint8_t *)&s->lists;
    for (unsigned i = 0; i < sizeof s->lists; ++i) p[i] = 0;
    s->lists_dirty = 0;
    s->lists_unread = 0;
}

/* A slot's name, as stock's list shows it ("%.16s" of the block's first bytes). */
static void slot_name(char *out, unsigned slot)
{
    for (unsigned i = 0; i < NAME_LEN; ++i) out[i] = (char)rd8(WORKING + slot * BLOCK + i);
}

/* The arrangement at slot of book, added at the end of the open setlist: its position (1-16), 0 when full. */
static unsigned sl_add(struct as_state *s, unsigned book, unsigned slot)
{
    unsigned l = s->lists.open, n = s->lists.count[l];
    if (n >= LIST_LEN) return 0;
    struct sl_entry *e = &s->lists.e[l][n];
    e->book = (uint8_t)book;
    e->slot = (uint8_t)slot;
    slot_name(e->name, slot);
    s->lists.count[l] = (uint8_t)(n + 1);
    s->lists_dirty = 1;
    return n + 1;
}

/* Two arrangements of a book changed places: every setlist keeps pointing at the same songs. */
static void sl_swapped(struct as_state *s, unsigned book, unsigned a, unsigned b)
{
    for (unsigned l = 0; l < LISTS; ++l) for (unsigned i = 0; i < s->lists.count[l]; ++i) {
        struct sl_entry *e = &s->lists.e[l][i];
        if (e->book != book) continue;
        if (e->slot == a) { e->slot = (uint8_t)b; s->lists_dirty = 1; }
        else if (e->slot == b) { e->slot = (uint8_t)a; s->lists_dirty = 1; }
    }
}

/* Song i of setlist l one place up (dir -1) or down: its new place. */
static unsigned sl_move(struct as_state *s, unsigned l, unsigned i, int dir)
{
    int j = (int)i + dir;
    if (j < 0 || j >= (int)s->lists.count[l]) return i;
    struct sl_entry t;
    entry_copy(&t, &s->lists.e[l][i]);
    entry_copy(&s->lists.e[l][i], &s->lists.e[l][j]);
    entry_copy(&s->lists.e[l][j], &t);
    s->lists_dirty = 1;
    return (unsigned)j;
}

/* Song i out of setlist l; the arrangement itself stays in its book. */
static void sl_remove(struct as_state *s, unsigned l, unsigned i)
{
    unsigned n = s->lists.count[l];
    if (i >= n) return;
    for (unsigned k = i; k + 1 < n; ++k) entry_copy(&s->lists.e[l][k], &s->lists.e[l][k + 1]);
    s->lists.count[l] = (uint8_t)(n - 1);
    s->lists_dirty = 1;
}
#ifdef AS_HOST
void as_host_drop_last(void) { struct as_state *s = ready(); unsigned l = s->lists.open; if (s->lists.count[l]) sl_remove(s, l, s->lists.count[l] - 1u); }
#endif

/* The book in the slots: its songs' names as they are now (a rename shows in the setlists). */
static void sl_names(struct as_state *s)
{
    char name[NAME_LEN];
    for (unsigned l = 0; l < LISTS; ++l) for (unsigned i = 0; i < s->lists.count[l]; ++i) {
        struct sl_entry *e = &s->lists.e[l][i];
        if (e->book != s->book) continue;
        slot_name(name, e->slot);
        for (unsigned k = 0; k < NAME_LEN; ++k) if (e->name[k] != name[k]) { e->name[k] = name[k]; s->lists_dirty = 1; }
    }
}

/* arrlists.work, in the card task: written when changed; read on a load (empty when missing or not ours). */
static void write_lists(struct as_state *s)
{
    if (!s->lists_dirty) return;
    s->lists.magic[0] = 'A'; s->lists.magic[1] = 'S'; s->lists.magic[2] = 'L'; s->lists.magic[3] = '2';
    lists_path(s->path, "work");
    if (put_data(s, &s->lists, sizeof s->lists)) s->lists_dirty = 0;
}
static void read_lists(struct as_state *s)
{
    lists_path(s->path, "work");
    int ok = get_data(s, &s->lists, sizeof s->lists)
        && s->lists.magic[0] == 'A' && s->lists.magic[1] == 'S' && s->lists.magic[2] == 'L' && s->lists.magic[3] == '2';
    if (!ok) {                                            /* the first format, without names */
        ok = get_data(s, &s->lists, LISTS_V1_BYTES)
            && s->lists.magic[0] == 'A' && s->lists.magic[1] == 'S' && s->lists.magic[2] == 'S' && s->lists.magic[3] == 'L';
        for (unsigned l = 0; l < LISTS; ++l) for (unsigned i = 0; i < 16u; ++i) s->lists.name[l][i] = 0;
    }
    ok = ok && s->lists.open < LISTS;
    for (unsigned l = 0; ok && l < LISTS; ++l) s->lists.name[l][15] = 0;
    for (unsigned l = 0; ok && l < LISTS; ++l) {
        if (s->lists.count[l] > LIST_LEN) ok = 0;
        for (unsigned i = 0; ok && i < s->lists.count[l]; ++i)
            if (s->lists.e[l][i].book >= BOOKS || s->lists.e[l][i].slot >= SLOTS) ok = 0;
    }
    if (!ok) sl_clear(s);
    s->lists_dirty = 0;
    s->lists_unread = 0;
}

/* ---------------------------------------------------------------- a setlist playing */
/* The battery record's byte 7: slots 7 and 8 hold setlist songs (bit 7) and the song playing (bits 0-3). Set when a
 * setlist starts and at each song; cleared only once the book has been read back into its slots from its files. While
 * it is set and no setlist is playing in this copy's memory (a power cycle, a reinstall, a load), every card job first
 * reads the book back and writes none of it: the slots were written into book 1's arr07/arr08 after a power cycle on
 * the developer's MKI (23 November 2026). */
/* Bit 6: the musician left arranger mode (FUNC + PATTERN) while the setlist had the slots; a power cycle then comes back
 * in pattern mode, the book given back, not into the setlist (the developer's MKI, 6 December 2026). */
static void slots_foreign(int on, unsigned cur)
{
    wr8(RECORD + 7, (uint8_t)(on ? 0x80u | (rd8(RECORD + 7) & 0x40u) | (cur & 15u) : 0u));
}
static int slots_are_foreign(void) { return (rd8(RECORD + 7) & 0x80u) != 0; }
#define SL_A 6u
#define SL_B 7u
static uint32_t work_at(unsigned slot) { return WORKING + slot * BLOCK; }
static void block_from_slot(uint8_t *to, unsigned slot) { for (uint32_t i = 0; i < BLOCK; ++i) to[i] = rd8(work_at(slot) + i); }
static void block_to_slot(unsigned slot, const uint8_t *from) { for (uint32_t i = 0; i < BLOCK; ++i) wr8(work_at(slot) + i, from[i]); }


/* The chain row's text: stock's two arranger-row drawings take their format from here instead of "CHAIN ARR. %d"
 * (manifest.py's SymbolRefs on their pea operands, 0x40048eb8 and 0x400496e6): the name of what is in the slot the chain
 * names (">SONG BRAVO"). The module's own buffer: writing into a declared stock change made the loader's check of its
 * bytes fail, and every later install was refused as busy until a power cycle (the developer's MKI, 23 November 2026).
 * It is a format string, so a % in a name becomes a space; stock's own text and its shared "%d" stay untouched. */
char as_chain_text[16];
/* The arranger position drawn right of the name on the main screen (row:bar:beat, stock's "%d:%d:%d", 0x400b45a3, printed
 * by 0x40045940; manifest.py's SymbolRef on its pea operand): none while a setlist plays in arranger mode, so the name has
 * the room (the developer, 29 November 2026). */
char as_count_fmt[10] = "%d:%d:%d";
static void count_follow(const struct as_state *s)
{
    static const char stock[10] = "%d:%d:%d";
    int hide = s->sl_active && rd32(ARR_MODE);
    for (unsigned i = 0; i < sizeof stock; ++i) as_count_fmt[i] = hide ? 0 : stock[i];
}
/* The arranger's name bar on the main screen (0x4003ced4): stock fills x 45-88 and fits the name into 37 px, the position
 * taking 90-116. While a setlist plays the position is left out, and the name runs to the bar's end (the developer, 29
 * November 2026). These stand in for stock's fill 0x40012254 and fit 0x40012f88 at their calls (manifest.py). */
typedef int (*fill6)(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t);
typedef int (*fit3)(uint32_t, uint32_t, uint32_t);
int as_pos_fill(uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f)
{
    if (!as_count_fmt[0]) return 0;
#ifdef AS_HOST
    (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; return 0;
#else
    return ((fill6)0x40012254u)(a, b, c, d, e, f);
#endif
}
/* The wide bar also fills x 89, the gap stock leaves between the name and the position; back to stock's bar, nothing
 * clears it, and a dot stayed after the name (the developer's MKI, 6 December 2026). Its rows (the fill's y1 and y2),
 * for as_draw to clear the gap once. */
static uint8_t head_wide, head_y0, head_y1;
int as_head_fill(uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f)
{
    if (!as_count_fmt[0] && d == 0x58u) {
        d = 0x74u;
        if (c <= e && e < 64u) { head_wide = 1; head_y0 = (uint8_t)c; head_y1 = (uint8_t)e; }
    }
#ifdef AS_HOST
    (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; return 0;
#else
    return ((fill6)0x40012254u)(a, b, c, d, e, f);
#endif
}
/* The name's text (stock 0x40012bd8: font, surface, x, y, at most so many letters, text): 16 letters, not 11. */
int as_head_text(uint32_t font, uint32_t surface, uint32_t x, uint32_t y, uint32_t most, uint32_t text)
{
    if (!as_count_fmt[0] && most == 0xbu) most = 16u;
#ifdef AS_HOST
    (void)font; (void)surface; (void)x; (void)y; (void)most; (void)text; return 0;
#else
    return ((fill6)0x40012bd8u)(font, surface, x, y, most, text);
#endif
}
/* A row of ARR > BOOKS (stock's list, 0x40036e18: "%c%d:%s" of its mark, number and the slot's name, through
 * 0x40013904): rows 7 and 8 name the book's own arrangements while a setlist borrows their slots. */
#ifdef AS_HOST
uint32_t host_row_name;
const char *host_row_text;                                /* a book's name as shown: the whole pointer (64-bit host) */
#endif
int as_list_row(uint32_t font, uint32_t win, uint32_t a2, uint32_t y, uint32_t a4, uint32_t a5, uint32_t lead, uint32_t fmt,
                uint32_t mark, uint32_t number, uint32_t name)
{
    const struct as_state *v = st_at;
    if (v->magic == MAGIC && v->view >= 0 && number >= 1u && number <= SLOTS)
    {
        const char *shown = (v->names_ok >> v->view & 1u) ? v->names[v->view][number - 1u] : "";
#ifdef AS_HOST
        host_row_text = shown;
#endif
        name = (uint32_t)(uintptr_t)shown;
    }
    else if (as_own_ok && lent()) {
        if (name == work_at(SL_A)) name = (uint32_t)(uintptr_t)as_own_names[0];
        else if (name == work_at(SL_B)) name = (uint32_t)(uintptr_t)as_own_names[1];
    }
#ifdef AS_HOST
    (void)font; (void)win; (void)a2; (void)y; (void)a4; (void)a5; (void)lead; (void)fmt; (void)mark; (void)number;
    host_row_name = name;
    return 0;
#else
    return ((int (*)(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t,
                     uint32_t))0x40013904u)(font, win, a2, y, a4, a5, lead, fmt, mark, number, name);
#endif
}
int as_head_fit(uint32_t font, uint32_t width, uint32_t text)
{
    if (!as_count_fmt[0] && width == 0x25u) width = 0x74u - 0x34u;
#ifdef AS_HOST
    (void)font; (void)text; return (int)width;
#else
    return ((fit3)0x40012f88u)(font, width, text);
#endif
}

/* The Arranger menu's title (stock: "ARR %d:%s" of its index + 1 and the name, 0x40057f1c): manifest.py's SymbolRefs
 * point its index byte and its format here. A single arrangement: "ARR B2:3:NAME" (book, arrangement, name). A setlist:
 * "STL:GIG IN:2:NAME" (its name, cut as far as the song's name needs the room but never under 7 characters, then the
 * song's name cut instead; the song's place; its name). At most
 * TITLE_MAX characters, the width of the menu's title bar. A % in a name becomes a space: this is a format. */
#define TITLE_MAX 26u
uint8_t as_title_index;
char as_title_fmt[32];
static void title_follow(const struct as_state *s)
{
    char *t = as_title_fmt;
    if (!s->sl_active) {
        t = put_text(t, "ARR B");                         /* "ARR B12:8:" and 16 letters: 26 at most */
        t = put_num(t, s->book + 1u);
        *t++ = ':';
        as_title_index = (uint8_t)rd8(0x80000005u);
    } else {
        unsigned song = 0, slot = s->sl_cur_slot;
        while (song < NAME_LEN && rd8(WORKING + slot * BLOCK + song)) ++song;
        unsigned place = s->sl_cur + 1u >= 10u ? 2u : 1u, used = 4u + 1u + place + 1u + song;   /* "STL:" ":" n ":" */
        unsigned room = TITLE_MAX > used ? TITLE_MAX - used : 0;
        char name[16], *e = list_title(s, name, s->sl_list);
        unsigned k = (unsigned)(e - name);
        if (k > 15u) k = 15u;
        unsigned keep = k < 7u ? k : 7u;                  /* the setlist's name keeps at least 7 characters */
        while (k > room && k > keep) --k;
        while (k && name[k - 1] == ' ') --k;
        t = put_text(t, "STL:");
        for (unsigned i = 0; i < k; ++i) *t++ = name[i] == '%' ? ' ' : name[i];
        if (k) *t++ = ':';
        as_title_index = s->sl_cur;
        if (k > room) {                                   /* then the song's name is cut: "%.Ns" */
            unsigned fit = song - (k - room);
            t = put_text(t, "%d:%.");
            t = put_num(t, fit);
            t = put_text(t, "s");
            *t = 0;
            return;
        }
    }
    t = put_text(t, "%d:%s");
    *t = 0;
}
static void next_text(unsigned slot)
{
    unsigned k = 0;
    as_chain_text[k++] = '>';
    for (unsigned i = 0; i < NAME_LEN && k < sizeof as_chain_text - 1u; ++i) {
        char c = (char)rd8(work_at(slot) + i);
        if (!c) break;
        as_chain_text[k++] = c == '%' ? ' ' : c;
    }
    while (k < sizeof as_chain_text) as_chain_text[k++] = 0;
}

/* Stock's CHAIN to a slot, its row naming the song there, and the rows drawn again (the arranger draws them as it
 * takes a chain, before the module sets the next one: the developer's MKI showed END OF ARR, 23 November 2026). */
static void set_chain(unsigned slot)
{
    wr32(CHAIN, slot);
    next_text(slot);
    post_event();
}

/* Song k into one of the setlist's two slots: the arranger plays it from there. */
static void put_song(struct as_state *s, unsigned which, unsigned k)
{
    block_to_slot(which ? SL_B : SL_A, s->songs[k]);
    s->song_at[which] = (uint8_t)k;
    wr8(CHANGED, (uint8_t)(rd8(CHANGED) & ~(1u << (which ? SL_B : SL_A))));
}

/* The first song from k on with rows: an empty arrangement in a setlist stopped playback until STOP (the developer's
 * MKI, 25 November 2026), so the chain passes over it. s->sl_n when none is left. */
static unsigned next_song(const struct as_state *s, unsigned k)
{
    while (k < s->sl_n && !(s->songs[k][0x12] | s->songs[k][0x13])) ++k;
    return k;
}

/* A song leaves its slot: what was edited in it while it played is kept, to be written to its own file at the end. */
static void take_back(struct as_state *s, unsigned which)
{
    unsigned k = s->song_at[which], slot = which ? SL_B : SL_A;
    if (k >= s->sl_n) return;
    /* Still the song put there? Its name unchanged, and not emptied while it had rows. Anything else came into the slot
     * from elsewhere (stock reloading the slots after a load, 23 November 2026: empty arrangements taken back as edits
     * wiped songs 2-8 of a setlist): never kept as an edit, never written. A rename during a show is not kept either. */
    int rows_now = rd8(work_at(slot) + 0x12) << 8 | rd8(work_at(slot) + 0x13);
    int rows_put = s->songs[k][0x12] << 8 | s->songs[k][0x13];
    int same = 1;
    for (unsigned i = 0; i < NAME_LEN; ++i) if (rd8(work_at(slot) + i) != s->songs[k][i]) same = 0;
    if (!same || (rows_put && !rows_now)) { ev(0xb); ++s->foreign; return; }
    for (uint32_t i = 0; i < BLOCK; ++i) {
        uint8_t v = rd8(work_at(slot) + i);
        if (v != s->songs[k][i]) { s->songs[k][i] = v; s->sl_edited |= (uint16_t)(1u << k); }
    }
}

/* The file a setlist song lives in: arr<NN>.work, or book 1's backup while another book is in the slots. */
static void song_path(struct as_state *s, const struct sl_entry *e, const char *ext)
{
    arr_path(s->path, arr_number(e->book, e->slot), ext);
}

/* Before a setlist borrows slots 7 and 8: the book's own arrangements 7 and 8 into arrNN.sl, and arrlend.work saying
 * this project lent them. Stock alone (a trial ended by a power cycle, the module removed) saves whatever the slots hold,
 * so the setlist's copies may land in arrNN.work; when the module gives the slots back it restores a slot from arrNN.sl
 * only while arrNN.work still holds such a copy: the note keeps each song's fingerprint and name and the book's own two
 * names, so work saved later in arrNN.work (a week on 0.1.0 or the stock OS) is kept (the owner's review of #2431).
 * The note is a file of the project's own, which neither stock nor Songbook 0.1.0 writes (0.1.0 rewrites arrbook.work
 * after a power cycle). */
struct lend_note {
    uint8_t magic[4];        /* "ASL2" */
    uint8_t book, on, count, pad;
    char own[2][NAME_LEN];   /* the book's own arrangements 7 and 8 */
    uint32_t fp[LIST_LEN];   /* the setlist's songs: a fingerprint of each working block ... */
    char name[LIST_LEN][NAME_LEN];   /* ... and its name */
};
static struct lend_note lend_buf;

static uint32_t fp_bytes(const uint8_t *p)
{
    uint32_t h = 2166136261u;
    for (uint32_t i = 0; i < BLOCK; ++i) h = (h ^ p[i]) * 16777619u;
    return h;
}
static uint32_t fp_slot(unsigned slot)
{
    uint32_t h = 2166136261u;
    for (uint32_t i = 0; i < BLOCK; ++i) h = (h ^ rd8(work_at(slot) + i)) * 16777619u;
    return h;
}
static int note_read(struct as_state *s, struct lend_note *n)
{
    project_file(s->path, "arrlend", "work");
    if (!get_data(s, n, sizeof *n) || n->magic[0] != 'A' || n->magic[1] != 'S' || n->magic[2] != 'L' || n->magic[3] != '2'
        || n->book >= BOOKS || n->count > LIST_LEN) { n->on = 0; return 0; }
    return 1;
}
static int note_write(struct as_state *s, const struct lend_note *n)
{
    project_file(s->path, "arrlend", "work");
    return put_data(s, n, sizeof *n);
}
static int note_off(struct as_state *s) { lend_buf.on = 0; return note_write(s, &lend_buf); }

/* Does the slot hold one of the setlist's copies (w: 0 for arrangement 7, 1 for 8)? Its exact block, or a song's name
 * that is not the book's own name for it. */
static int is_copy(const struct lend_note *n, unsigned slot, unsigned w)
{
    uint32_t h = fp_slot(slot);
    char name[NAME_LEN];
    for (unsigned i = 0; i < NAME_LEN; ++i) name[i] = (char)rd8(work_at(slot) + i);
    for (unsigned k = 0; k < n->count; ++k) if (n->fp[k] == h) return 1;
    int own = 1;
    for (unsigned i = 0; i < NAME_LEN; ++i) if (name[i] != n->own[w][i]) own = 0;
    if (own) return 0;
    for (unsigned k = 0; k < n->count; ++k) {
        int same = 1;
        for (unsigned i = 0; i < NAME_LEN; ++i) if (name[i] != n->name[k][i]) same = 0;
        if (same) return 1;
    }
    return 0;
}

/* The slots back from a setlist, after the book was read from arrNN.work: a slot still holding a setlist's copy comes
 * from arrNN.sl, and arrNN.work is repaired; anything else in arrNN.work is kept. Then the note is cleared. */
static int give_back(struct as_state *s)
{
    struct lend_note *n = &lend_buf;
    if (!note_read(s, n) || !n->on || n->book != s->book) return 1;
    int ok = 1;
    for (unsigned w = 0; w < 2; ++w) {
        unsigned slot = SL_A + w;
        if (!is_copy(n, slot, w)) continue;
        arr_path(s->path, arr_number(s->book, slot), "sl");
        int r = arr_read(s, slot);
        if (r < 0) ok = 0;
        if (r <= 0) continue;
        arr_path(s->path, arr_number(s->book, slot), "work");
        ok &= arr_write(s, slot);
    }
    return ok && note_off(s);
}

/* A note never given back, for another book (its record lost): that book's arrangements 7 and 8 repaired in its files
 * the same way, through slot 8, which then gets this book's own arrangement 8 back from arrNN.sl. */
static int give_back_other(struct as_state *s, const struct lend_note *n)
{
    int ok = 1;
    for (unsigned w = 0; w < 2; ++w) {
        unsigned number = arr_number(n->book, SL_A + w);
        arr_path(s->path, number, "work");
        if (arr_read(s, SL_B) <= 0 || !is_copy(n, SL_B, w)) continue;
        arr_path(s->path, number, "sl");
        int r = arr_read(s, SL_B);
        if (r < 0) ok = 0;
        if (r <= 0) continue;
        arr_path(s->path, number, "work");
        ok &= arr_write(s, SL_B);
        if (n->book == 0 && s->backup) { arr_path(s->path, number, "bak"); ok &= arr_write(s, SL_B); }
    }
    arr_path(s->path, arr_number(s->book, SL_B), "sl");
    if (arr_read(s, SL_B) <= 0) ok = 0;
    return ok;
}

static int lend(struct as_state *s)
{
    struct lend_note old;
    note_read(s, &old);
    int ok = 1;
    if (old.on && old.book == s->book) ok &= give_back(s);    /* this book's own, from an earlier setlist never ended */
    for (unsigned w = 0; w < 2; ++w) {
        for (unsigned i = 0; i < NAME_LEN; ++i) as_own_names[w][i] = (char)rd8(work_at(w ? SL_B : SL_A) + i);
        as_own_names[w][NAME_LEN] = 0;
    }
    as_own_ok = 1;
    for (unsigned n = SL_A; n <= SL_B; ++n) { arr_path(s->path, arr_number(s->book, n), "sl"); ok &= arr_write(s, n); }
    if (old.on && old.book != s->book) ok &= give_back_other(s, &old);
    struct lend_note *n = &lend_buf;
    n->magic[0] = 'A'; n->magic[1] = 'S'; n->magic[2] = 'L'; n->magic[3] = '2';
    n->book = s->book; n->on = 1; n->count = 0; n->pad = 0;
    for (unsigned w = 0; w < 2; ++w) for (unsigned i = 0; i < NAME_LEN; ++i) n->own[w][i] = as_own_names[w][i];
    return ok && note_write(s, n);
}

/* The note completed once the setlist's songs are in memory: what a copy of each looks like. */
static int lend_songs(struct as_state *s)
{
    struct lend_note *n = &lend_buf;
    n->count = s->sl_n;
    for (unsigned k = 0; k < s->sl_n; ++k) {
        n->fp[k] = fp_bytes(s->songs[k]);
        for (unsigned i = 0; i < NAME_LEN; ++i) n->name[k][i] = (char)s->songs[k][i];
    }
    return note_write(s, n);
}

/* Card task, after the book in the slots was written: the open setlist's songs into memory, the first two into
 * SL_A and SL_B. Songs of that book come from its slots; the others from their files, through SL_B. 1 when done. */
static int sl_load(struct as_state *s)
{
    unsigned l = s->lists.open, n = s->lists.count[l], start = (unsigned)s->sl_req;
    s->sl_req = -1;
    if (!n || start >= n) return 1;
    int lending = !lent();
    if (lending && !lend(s)) return 0;                     /* no backup of 7 and 8: the setlist does not start */
    int ok = 1;
    for (unsigned k = 0; k < n; ++k) {
        entry_copy(&s->sl_e[k], &s->lists.e[l][k]);
        if (s->sl_e[k].book == s->book) block_from_slot(s->songs[k], s->sl_e[k].slot);
    }
    for (unsigned k = 0; k < n && ok; ++k) {
        const struct sl_entry *e = &s->sl_e[k];
        if (e->book == s->book) continue;
        song_path(s, e, e->book == 0 && s->backup ? "bak" : "work");
        int r = arr_read(s, SL_B);
        if (r == 0) clear_arr(SL_B);                          /* never saved: an empty arrangement */
        if (r < 0) ok = 0;
        else block_from_slot(s->songs[k], SL_B);
    }
    if (!ok) {                                                /* the book as it was; the setlist does not start */
        read_book(s, s->book, "work");
        wr8(CHANGED, 0);
        if (lending) note_off(s);                             /* nothing lent: arrNN.work still holds 7 and 8 */
        return 0;
    }
    s->sl_n = (uint8_t)n;
    s->sl_list = (uint8_t)l;
    if (lending) lend_songs(s);                           /* what the copies look like, should stock save them */
    if (next_song(s, start) < n) start = next_song(s, start);   /* started on an empty song: the first with rows */
    s->sl_cur = (uint8_t)start;
    s->sl_cur_slot = SL_A;
    s->sl_edited = 0;
    s->song_at[1] = 0xff;
    put_song(s, 0, start);
    unsigned after = next_song(s, start + 1u);
    if (after < n) put_song(s, 1, after);
    s->sl_active = 1;
    s->sl_go = 1;
    slots_foreign(1, start);
    return 1;
}

/* Card task, ending: songs edited while they played to their own files (read first, so their ARR SAVE copy stays),
 * then the book back into its slots. 1 when every write and the reread succeeded. */
static int sl_finish(struct as_state *s)
{
    take_back(s, 0);
    take_back(s, 1);
    int ok = 1;
    for (unsigned k = 0; k < s->sl_n; ++k) if (s->sl_edited >> k & 1) {
        const struct sl_entry *e = &s->sl_e[k];
        int backup = e->book == 0 && s->book != 0 && s->backup;
        song_path(s, e, backup ? "bak" : "work");
        if (arr_read(s, SL_B) < 0) { ok = 0; continue; }     /* missing: written new */
        block_to_slot(SL_B, s->songs[k]);
        ok &= arr_write(s, SL_B);
        if (backup) { song_path(s, e, "work"); ok &= arr_write(s, SL_B); }
        if (e->book == s->book && e->slot >= SL_A) { song_path(s, e, "sl"); ok &= arr_write(s, SL_B); }
    }
    s->sl_active = 0;
    s->sl_end = 0;
    s->sl_go = 0;
    int back = read_book(s, s->book, "work") & give_back(s);
    ok &= back;
    if (back) slots_foreign(0, 0);                        /* the book's own arrangements in slots 7 and 8 again */
    wr8(CHANGED, 0);
    wr32(CHAIN, 0xffffffffu);
    s->redraw = 1;
    return ok;
}

#ifdef AS_HOST
#define FILE_NAME_AT 0u                                   /* the host's files are blocks */
#else
#define FILE_NAME_AT 0x18u                                /* stock's arrangement file: its header, then the block */
#endif
/* A book's 8 names from its files, for ARR > BOOKS shown over a setlist. A file not there: no name. */
static void read_names(struct as_state *s, unsigned book)
{
    char file[NAME_LEN + 24];
    for (unsigned n = 0; n < SLOTS; ++n) {
        arr_path(s->path, arr_number(book, n), "work");
        int ok = get_data(s, file, sizeof file);
        for (unsigned i = 0; i < NAME_LEN; ++i) s->names[book][n][i] = ok ? file[FILE_NAME_AT + i] : 0;
        s->names[book][n][NAME_LEN - 1u] = 0;
    }
    s->names_ok |= (uint16_t)(1u << book);
}

/* ---------------------------------------------------------------- the card task */
/* Stock's arrangement writer, stepped into at its entry (the site's jmp reaches as_writer_entry below). */
static int as_writer_(struct as_state *s, uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4);
static void new_resolve(struct as_state *s);

static int same_dir(const char *a, const char *b)
{
    while (*a && *a == *b) { ++a; ++b; }
    return *a == *b;
}
static void dir_keep(struct as_state *s)
{
    const char *d = projdir();
    unsigned i = 0;
    while (d[i] && i + 1u < sizeof s->dir) { s->dir[i] = d[i]; ++i; }
    s->dir[i] = 0;
}

/* SAVE TO NEW: stock saves the project into a new directory and works in that one from then on; its writer saves only
 * the book in the slots (the module's own writer, for another book). The module's other files come from the project
 * it was saved from: the other books, book 1 as its backup keeps it while another book is in use, the setlists, and
 * the borrowed slots' backup and note. The copies had only the book in use before (the developer's backups of 28
 * November and 2 December 2026). The book in use is written over its copy from the slots after this. */
static void copy_project(struct as_state *s)
{
    const char *old = s->dir;
    for (unsigned n = 1; n <= BOOKS * SLOTS; ++n) {
        if (n <= SLOTS) {
            int from_bak = s->book != 0 && s->backup;
            arr_path_in(s->path, old, n, from_bak ? "bak" : "work");
            arr_path(s->path2, n, "work");
            if (copy_file(s) <= 0 && from_bak) { arr_path_in(s->path, old, n, "work"); copy_file(s); }
            arr_path_in(s->path, old, n, "bak");
            arr_path(s->path2, n, "bak");
            copy_file(s);
        } else {
            arr_path_in(s->path, old, n, "work");
            arr_path(s->path2, n, "work");
            copy_file(s);
        }
        arr_path_in(s->path, old, n, "sl");
        arr_path(s->path2, n, "sl");
        copy_file(s);
    }
    project_file_in(s->path, old, "arrlists", "work");
    project_file(s->path2, "arrlists", "work");
    copy_file(s);
    project_file_in(s->path, old, "arrlend", "work");
    project_file(s->path2, "arrlend", "work");
    copy_file(s);
}

/* The slots against a book's files, by name: 1 when none differs and one at least is the same. Book 1 also matches its
 * backup while that counts. */
static int file_named(struct as_state *s, const char *name, unsigned number, const char *ext)
{
    char file[NAME_LEN + 24];
    arr_path(s->path, number, ext);
    if (!get_data(s, file, sizeof file)) return 0;
    unsigned i = 0;
    while (i < NAME_LEN && name[i] == file[FILE_NAME_AT + i] && name[i]) ++i;
    return i == NAME_LEN || name[i] == file[FILE_NAME_AT + i];
}
/* The slots against one kind of a book's files only (no backup fallback): how many named slots match, 0 on any miss. */
static unsigned names_in(struct as_state *s, unsigned book, const char *ext)
{
    unsigned same = 0;
    for (unsigned n = 0; n < SLOTS; ++n) {
        if (n >= 6u && lent()) continue;
        char name[NAME_LEN];
        slot_name(name, n);
        if (!name[0]) continue;
        if (!file_named(s, name, arr_number(book, n), ext)) return 0;
        ++same;
    }
    return same;
}
/* Book 1's backup is all there (arr01.bak .. arr08.bak), and at least one of its names is not the slots'. */
static int backup_differs(struct as_state *s)
{
    char file[NAME_LEN + 24];
    unsigned differs = 0;
    for (unsigned n = 0; n < SLOTS; ++n) {
        arr_path(s->path, arr_number(0, n), "bak");
        if (!get_data(s, file, sizeof file)) return 0;
        if (n >= 6u && lent()) continue;
        char name[NAME_LEN];
        slot_name(name, n);
        for (unsigned i = 0; i < NAME_LEN; ++i) {
            if (name[i] != file[FILE_NAME_AT + i]) { differs = 1; break; }
            if (!name[i]) break;
        }
    }
    return (int)differs;
}
/* Book 1's files hold another book: the slots match book 1's arr01-08 and that book's files, at least 3 names each, while
 * book 1's backup says otherwise. Stock without the module (a boot with no set, the module removed) saved that book's
 * slots over arr01-08 (the developer's MKII, 20 December 2026: book 2 over book 1, and the next switch then replaced
 * book 1's backup with the copy). The other book, or 0 when there is none. `own`: names_in(s, 0, "work"). */
static unsigned book1_overwritten(struct as_state *s, unsigned own)
{
    if (own < 3u || !backup_differs(s)) return 0;
    for (unsigned b = 1; b < BOOKS; ++b) if (names_in(s, b, "work") >= 3u) return b;
    return 0;
}

static int names_are(struct as_state *s, unsigned book)
{
    unsigned same = 0;
    for (unsigned n = 0; n < SLOTS; ++n) {
        if (n >= 6u && lent()) continue;
        char name[NAME_LEN];
        slot_name(name, n);
        if (!name[0]) continue;
        unsigned number = arr_number(book, n);
        if (!file_named(s, name, number, "work") && !(book == 0 && s->backup && file_named(s, name, number, "bak")))
            return 0;
        ++same;
    }
    return same != 0;
}
/* The record's book unless the slots are book 1 as stock read it, by its names: anything else (an arrangement named or
 * renamed and not saved before a power cycle) stays the record's book, written only as edited (the owner's review of
 * #2431: book 2 taken for book 1 was synced over arr01-08). */
static int any_name(void)
{
    for (unsigned n = 0; n < SLOTS; ++n) {
        if (n >= 6u && lent()) continue;
        char name[NAME_LEN];
        slot_name(name, n);
        if (name[0]) return 1;
    }
    return 0;
}
/* Taken for book 1 at a start, slots that hold another book by their names stay that book, written only as edited:
 * twice on the developer's MKI (9 December 2026, an update installed after a setlist of book 2's songs) book 1 showed
 * book 2's arrangements until RELOAD; a save then would have written them over arr01-08. */
static void book1_check(struct as_state *s)
{
    s->check1 = 0;
    if (s->book != 0 || !any_name()) return;
    unsigned own = names_in(s, 0, "work"), twin = book1_overwritten(s, own);
    if (twin) {                                          /* the slots are that book; book 1 comes back from its backup */
        s->book = (uint8_t)twin; s->backup = 1; s->damaged = 1; s->redraw_list = 1;
        message("BOOK 1 LOST: OPEN IT");
        remember(s);
        return;
    }
    if (own || names_are(s, 0)) { s->one_sum = slots_sum(); s->one_ok = 1; return; }
    for (unsigned b = 1; b < BOOKS; ++b)
        if (names_are(s, b)) { s->book = (uint8_t)b; s->backup = 0; s->damaged = 1; ev(0xd); remember(s); return; }
}
static void book_check(struct as_state *s)
{
    s->verify = 0;
    if (s->book != 0 && !names_are(s, s->book) && names_are(s, 0)) { s->book = 0; s->backup = 0; s->damaged = 0; }
    else if (names_are(s, s->book)) s->damaged = 0;
    remember(s);
}

/* A project left in a setlist: the return's job starts it again after the switch. 1 when it was handed over. */
static int return_setlist(struct as_state *s)
{
    int8_t l = s->resume;
    if (l < 0 || s->lists_unread || s->sl_active || s->resume_cur >= s->lists.count[l]) return 0;
    s->lists.open = (uint8_t)l;
    s->sl_req = (int8_t)s->resume_cur;
    s->resume = -1;
    return 1;
}
/* Book 1 through stock's own writer. A switch asks for all 8 arrangements: those whose file holds them already, as that
 * writer last wrote it, are left out, as write_book does for the other books. Any other job is stock's own, whole. */
static int write_one(struct as_state *s, uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4)
{
    uint32_t now[SLOTS];
    for (unsigned n = 0; n < SLOTS; ++n) {
        now[n] = slot_fp(n);
        if ((s->pending >= 0 || s->ahead) && (s->fp_omask >> n & 1u) && s->fp_one[n] == now[n]) a2 &= ~(1u << n);
    }
    if ((s->pending >= 0 || s->ahead) && s->fp_omask == 0xffu && !(a2 & 0xffu)) return 0;
    int rc = stock_writer(a1, a2, a3, a4);
    if (rc < 0) { s->fp_omask = 0; return rc; }
    for (unsigned n = 0; n < SLOTS; ++n) if (a2 >> n & 1u) { s->fp_one[n] = now[n]; s->fp_omask |= (uint8_t)(1u << n); }
    return rc;
}
/* Book 1 needs no look at the card for another book's arrangements: the slots are its backup's, or as they were when it
 * was last found to be its own. Anything edited since is looked at again. */
static int one_is_own(struct as_state *s)
{
    if (s->one_ok && s->one_sum == slots_sum()) return 1;
    if (s->fp_bmask != 0xffu) return 0;
    for (unsigned n = 0; n < SLOTS; ++n) if (s->fp_bak[n] != slot_fp(n)) return 0;
    return 1;
}
/* Leaving book 1: its backup, which counts only when all eight files were written: a partial one is never read back
 * (book 1 then comes from arr01-08 themselves). Book 1 holding another book's arrangements keeps its last own backup:
 * the copy never replaces it. */
static void back_up_one(struct as_state *s)
{
    if (!one_is_own(s) && book1_overwritten(s, names_in(s, 0, "work"))) { s->backup = 1; message("BOOK 1 BACKUP KEPT"); }
    else s->backup = !s->damaged && write_book(s, 0);
}
/* Does the module know that the files hold the book in use? Not after a start or a load: then the next switch writes
 * them all (8 files, for book 1 its 8 backups too), the wait the developer noticed on their MKII, 22 December 2026. */
static int files_known(const struct as_state *s)
{
    if (s->check1) return 0;
    if (s->book == 0) return s->fp_omask == 0xffu && s->fp_bmask == 0xffu;
    return s->fp_book == s->book && s->fp_wmask == 0xffu;
}
/* Every job the module posts (a switch, a setlist's start, end or restart, a load's read) is card job 15, which shows
 * no message box. A stock SYNC job the writer runs in still ends with NOW SAFE TO EJECT!: closed when it opens,
 * counted from the job's end (the developer's MKI: it showed when a setlist was restarted from another song,
 * 24 November 2026). */
int as_writer(uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4)
{
    struct as_state *s = ready();
    uint8_t ours = s->ours;                               /* job 15 shows no message box: nothing to close */
    s->ours = 0;
    if (s->new_check) new_resolve(s);                     /* stock's new-project step is done: the slots tell */
    if (s->verify && !s->load_read) book_check(s);
    if (s->check1 && !s->load_read && !s->loading && !s->new_check) book1_check(s);
    if (s->dir[0] && !s->load_read && !s->loading && !same_dir(s->dir, projdir())) {
        place_path(s->path, "work");                      /* a directory of the module's own already: never written over */
        if (!file_exists(s)) { s->hush = 1; copy_project(s); }   /* SAVE TO NEW: the module's files into the copy */
        fp_forget(s);                                     /* what it knew is of the other directory's files */
    }
    int rc = as_writer_(s, a1, a2, a3, a4);
    if (!s->load_read && !s->loading && !s->new_check) dir_keep(s);
    s->ahead = 0;
    if (ours) s->hush = 0;
    else if (s->hush) s->hush = 1;
    return rc;
}
static int as_writer_(struct as_state *s, uint32_t a1, uint32_t a2, uint32_t a3, uint32_t a4)
{
    int own_read = s->load_read && s->load_posted;        /* the module's job after the whole load */
    if (s->load_read && (s->load_posted || (!s->loading && !loading_other())))
        load_read(s);                                     /* the module's own job after the load, or any card job once
                                                           * stock's project name is the new one */
    if (s->load_read) {                                   /* mid-load, the new project not read yet: none of the */
        int rc = s->book == 0 ? stock_writer(a1, lend_mask(a2), a3, a4) : 0;   /* module's files written (LOAD saved the last */
        remember(s);                                      /* project before it began); book 1 is stock's own */
        return rc;
    }
    if (s->lists_unread) read_lists(s);                   /* installed into an open project: its setlists first */
    if (s->boot_place) {                                  /* after a power cycle in a setlist: where it was */
        s->boot_place = 0;
        int b = read_place(s);
        s->restore = (int8_t)(b > 0 ? b : -1);
        s->restore_ticks = 0;
        s->reloaded_slots = 1;                            /* the slots are as stock left them: a return may go now */
    }
    /* That job also takes the return to where the project was left (its book, and its setlist): one card job of the
     * module's after a LOAD of another project, not a second one (the developer's MKI, 24 November 2026). */
    if (own_read && s->pending < 0 && (s->restore < 0 || s->reloaded_slots)) {
        if (s->restore >= 0) {
            s->pending = s->restore;
            s->reapply = 1;
            s->restore = -1;
            s->reloaded_slots = 0;
            ev(7u);
        }
        return_setlist(s);                                /* book 1 too: the setlist in this job */
    }
    if (s->lists_req) { s->lists_req = 0; s->hush = 1; }
    if (s->names_req >= 0) { read_names(s, (unsigned)s->names_req); s->names_req = -1; s->hush = 1; s->redraw_list = 1; }
    if (!s->sl_active && slots_are_foreign()) {           /* slots 7 and 8 hold a setlist's songs no one plays: */
        s->hush = 1;                                      /* the book back from its files first, none of it written */
        int ok = read_book(s, s->book, "work") & give_back(s);
        wr8(CHANGED, 0);
        int only = s->reread_posted && s->pending < 0 && s->sl_req < 0;   /* the job the module posted for this */
        s->reread = 0;
        s->reread_posted = 0;
        s->damaged = (uint8_t)!ok;
        if (!ok) s->failed = 1;
        else slots_foreign(0, 0);
        s->redraw = 1;
        remember(s);
        if (!ok || only) { write_lists(s); return 0; }    /* nothing more in this job */
    }
    if (s->sl_active) {                                   /* slots 7 and 8 hold setlist songs: no book file written */
        if (s->sl_end) {
            s->hush = 1;
            int ok = sl_finish(s);
            if (ok && s->sl_restart >= 0) { s->sl_req = s->sl_restart; ok = sl_load(s); }
            s->sl_restart = -1;
            s->sl_req = -1;
            if (!ok) s->failed = 1;
        }
        /* YES on an arrangement in ARR > BOOKS ends the setlist and, on a book only shown, switches to it now. */
        if (s->sl_active || s->pending < 0) {
            write_lists(s);
            write_place(s);                               /* the setlist in it, or none once it ended */
            remember(s);
            return 0;
        }
    }
    if (s->sl_req >= 0) s->hush = 1;                      /* our job: its NOW SAFE TO EJECT! is closed after */
    int rc = 0;
    if (s->pending >= 0) s->hush = 1;                     /* our job: its NOW SAFE TO EJECT! is closed after */
    if (s->book == 0 && !s->damaged) rc = write_one(s, a1, lend_mask(a2), a3, a4);      /* book 1: arr01-08 as always */
    else if (s->book == 0) {
        /* Book 1 read only in part: stock's writer would write every slot its mask names (a sync: all 8), the empty
         * ones too, over arr01-08 (it chooses by the mask or a missing file, never by this byte). Only the edited ones. */
        if (rd8(CHANGED)) { if (write_changed(s, 0)) wr8(CHANGED, 0); else rc = -1; }
    }
    else if ((a2 & 0xffu) || rd8(CHANGED)) {
        /* Another book: its 8 files together, whenever stock asks for any (as stock's writer does with its mask: the
         * SYNC job, and so every switch, asks for all 8). Not only when something is marked changed: the list's
         * FUNC + PLAY clears an arrangement without marking it (0x400610ee), and stock saves it all the same. */
        if (s->damaged ? write_changed(s, s->book) : write_book(s, s->book)) wr8(CHANGED, 0);
        else rc = -1;
    }
    int switched = 0;
    if (s->pending >= 0) {
        unsigned to = (unsigned)s->pending;
        switched = 1;
        if (rc >= 0) {
            if (!s->select_due)                               /* (left for later: stock's index is not it) */
                s->last[s->book] = (uint8_t)(rd8(INDEX) & 7u); /* the book left: which arrangement was chosen */
            if (s->book == 0) back_up_one(s);
            int ok;
            if (to == 0 && s->backup) {
                unsigned mark = restore_book1(s, &ok);       /* stock's next write puts these back into arr01-08 */
                wr8(CHANGED, mark);
            } else {
                ok = read_book(s, to, "work");                /* never marked changed: nothing is written back */
                wr8(CHANGED, 0);
            }
            s->book = (uint8_t)to;                            /* the slots hold the new book now, even after a fault */
            s->redraw = 1;
            s->hush = (uint8_t)ok;
            s->damaged = (uint8_t)!ok;
            if (!ok) s->failed = 1;
        } else s->failed = 1;
        s->pending = -1;
    } else if (s->ahead && rc >= 0 && s->book == 0 && !s->damaged) back_up_one(s);   /* the list opened: a switch may follow */
    ev(switched ? 9u : 0xau);
    if (!switched && !s->select_due) s->last[s->book] = (uint8_t)(rd8(INDEX) & 7u);   /* the choice in the book in use, as saved */
    sl_names(s);                                          /* the setlists: names as the book in the slots has them */
    write_lists(s);
    write_place(s);                                       /* where the project is: a load comes back here */
    if (s->sl_req >= 0 && rc >= 0 && !s->damaged) {      /* YES on the SETLSTS page */
        if (!sl_load(s)) s->failed = 1;
        else write_place(s);                              /* the project says it is in this setlist, from its start */
    }
    s->sl_req = -1;
    remember(s);
    return rc;
}

#ifndef AS_HOST
/* Stock's trig-condition counter reset for every track (COUNT_RESET with -1), with interrupts masked, as stock calls it
 * at START and at a pattern switch. */
__asm__(
    "\t.text\n"
    "\t.globl as_count_reset\n"
    "as_count_reset:\n"
    "\tmove.l %d2,-(%sp)\n"
    "\tmove.w %sr,%d2\n"
    "\tmove.w #0x2700,%sr\n"
    "\tpea -1.w\n"
    "\tjsr 0x400a539c\n"
    "\taddq.l #4,%sp\n"
    "\tmove.w %d2,%sr\n"
    "\tmove.l (%sp)+,%d2\n"
    "\trts\n");
/* The site's jmp lands here with the caller's frame as at stock's entry: forward its four arguments to as_writer and
 * return to the caller. as_stock_writer replays the two instructions the site displaced and runs stock's writer. */
__asm__(
    "\t.text\n"
    "\t.globl as_writer_entry\n"
    "as_writer_entry:\n"
    "\tmove.l 16(%sp),-(%sp)\n"
    "\tmove.l 16(%sp),-(%sp)\n"
    "\tmove.l 16(%sp),-(%sp)\n"
    "\tmove.l 16(%sp),-(%sp)\n"
    "\tjsr as_writer\n"
    "\tlea 16(%sp),%sp\n"
    "\trts\n"
    "\t.globl as_stock_writer\n"
    "as_stock_writer:\n"
    "\tlink.w %fp,#-324\n"
    "\tmovem.l %d2-%d7/%a2-%a5,(%sp)\n"
    "\tjmp 0x400915b4\n");
#endif

/* Stock replaces the slots (a load, a reload, a new project): a setlist playing ends in memory, nothing of it taken
 * back or written (a reload drops unsaved edits anyway). Left running, the module took the arrangements stock reloads
 * into slots 7 and 8 for its songs, as edited (the developer's MKI and ot_emu, 23 November 2026). A load comes back into
 * the setlist afterwards (arrbook.work). */
static void sl_drop(struct as_state *s)
{
    s->sl_active = 0; s->sl_req = -1; s->sl_go = 0; s->sl_end = 0; s->sl_restart = -1;
    s->peek = 0; s->peek_go = 0; s->page = 0; s->reread = 0; s->view = -1;
    s->want = -1;                                         /* chosen in the project before: never in the next one */
    wr32(CHAIN, 0xffffffffu);                             /* its chain too: only setlists set one (SETLSTS replaces CHAIN) */
}

/* A project load or a new project: stock reads arr01-08 into the slots, so they hold book 1. */
void as_project_load(void)
{
    struct as_state *s = ready();
    ev(1);
    s->since_hook = 0;
    s->pending = -1;
    s->select_due = 0;
    /* Not yet book 1: this is stock's first load job, which only checks the files; its second job, after the
     * new-project step (ev_project_new), puts arr01-08 in the slots (0x4008fd28). Until then the slots still hold the
     * book in use, so the module keeps it: a write in between must not save them as arr01-08. */
    s->loading = 1;
    fp_forget(s);
    s->reloaded_slots = 0;
    s->dir[0] = 0;                                        /* another directory now is the load's, not SAVE TO NEW's */
    s->new_check = 0;
    /* Where the new project was left is read once stock's project directory names it: at ev_banks_loaded for a LOAD
     * of the project in use, else by a card job the module posts after the whole load. Loading another project, the
     * directory still names the last one at ev_banks_load and at ev_banks_loaded (the developer's MKI, 24 November
     * 2026: project B came up on A's book and setlist, read at either hook, and A's setlists were saved into B). */
    sl_drop(s);                                           /* stock replaces the slots: a setlist playing ends */
    if (s->reloading) { s->ready = 1; return; }           /* RELOAD's own reading stands (the same project) */
    for (unsigned b = 0; b < BOOKS; ++b) s->last[b] = 0;
    s->restore = -1;
    s->resume = -1;
    s->mode_on = 0;
    s->load_read = 1;
    s->load_posted = 0;
    s->lists_unread = 1;                                  /* the old project's setlists are not shown or changed */
    s->ready = 1;
}

/* The new project's arrbook.work and arrlists.work: where it was left (book, choices, arranger mode, setlist). */
static void load_read(struct as_state *s)
{
    s->load_read = 0;
    int b = read_place(s);
    read_lists(s);
    s->restore = (int8_t)(b > 0 ? b : -1);
    s->restore_ticks = 0;
    if (s->mode_on && s->loading) wr8(ARR_MODE_WANTED, 1);   /* stock applies it as its load ends */
}

/* A new project: empty, on book 1; nothing of the last one is read. */
void as_project_new(void)
{
    struct as_state *s = ready();
    ev(0xe);
    s->pending = -1;
    s->select_due = 0;
    s->ready = 1;
    sl_drop(s);                                           /* the slots are stock's again, in a load too */
    s->reloading = 0;
    int loading = s->loading && s->since_hook < 3600;     /* LOAD and RELOAD run this step too (the developer's MKI) */
    s->loading = 0;
    s->since_hook = 0;
    if (loading) {
        /* Stock's job now resets the project and reads arr01-08 into the slots: book 1 from here. The module's own
         * return job can only queue behind this one. */
        s->book = 0;
        s->backup = 0;
        s->damaged = 0;
        s->new_check = 0;
        remember(s);
        s->reloaded_slots = 1;                            /* a load's pending return stays, and may go now */
        return;
    }
    /* Outside a load, stock runs this step for a new project, but also where the slots stay as they are: at the end of
     * USB DISK MODE the setlists were gone (the developer's MKI, 6 December 2026), and a book taken for book 1 while
     * the slots still held another is saved over book 1's files and its backup (book 1 of the developer's project was
     * lost so). The book stays until stock's job is done; then new_resolve decides by whether the slots changed. */
    s->new_sum = slots_sum();
    s->new_check = 1;
    fp_forget(s);
    s->new_posted = 0;
    s->reloaded_slots = 0;
    s->restore = -1;
    s->resume = -1;
    s->page = 0;
    s->sl_req = -1; s->reread = 0;
}

/* After stock's new-project step outside a load, in the card task (its next job, or the module's own behind it): slots
 * as they were are still the book in use, its setlists with it. Slots stock replaced are a new project's or the project
 * read again: book 1, and where the project directory says it was left (a new one says nothing). */
static void new_resolve(struct as_state *s)
{
    s->new_check = 0;
    s->new_posted = 0;
    if (slots_sum() == s->new_sum) { remember(s); return; }
    s->dir[0] = 0;                                        /* a new project or the same one again: nothing to copy */
    s->book = 0;
    s->backup = 0;
    s->damaged = 0;
    s->mode_on = 0;
    for (unsigned b = 0; b < BOOKS; ++b) s->last[b] = 0;
    int b = read_place(s);
    read_lists(s);                                        /* none there: no setlists */
    s->restore = (int8_t)(b > 0 ? b : -1);
    s->restore_ticks = 0;
    s->reloaded_slots = 1;
    remember(s);
}

/* Stock has read the banks; it reads arr01-08 next, so the slots will hold book 1. Where the project was left is read
 * here, and the UI task goes back to it once stock is done (a switch as LEFT/RIGHT makes it). */
unsigned as_project_loaded(void)
{
    struct as_state *s = ready();
    ev(2);
    s->since_hook = 0;
    if (s->load_read && !loading_other()) load_read(s);  /* the same project: its directory is right already */
    ++s->loads;                                           /* the slots are replaced only after the new-project step */
    remember(s);
    return 0;
}

/* SAVE PROJECT copied arr01-08 .work to .strd: arr09-arr128 too, those there are. */
unsigned as_project_stored(void)
{
    struct as_state *s = ready();
    ev(4);
    if (!*projdir()) return 0;                            /* no project directory: never the card's root */
    for (unsigned n = SLOTS + 1; n <= BOOKS * SLOTS; ++n) {
        arr_path(s->path, n, "work");
        arr_path(s->path2, n, "strd");
        copy_file(s);
    }
    place_path(s->path, "work");
    place_path(s->path2, "strd");
    copy_file(s);
    lists_path(s->path, "work");
    lists_path(s->path2, "strd");
    copy_file(s);
    return 0;
}

/* RELOAD PROJECT copied arr01-08 .strd back to .work: arr09-arr128 too; stock's loads then put book 1 in the slots. */
unsigned as_project_reloaded(void)
{
    struct as_state *s = ready();
    ev(3);
    if (!*projdir()) return 0;                            /* no project directory: never the card's root */
    sl_drop(s);                                           /* stock reloads the slots next */
    s->reloading = 1;
    fp_forget(s);
    s->load_read = 0;
    s->since_hook = 0;
    for (unsigned n = SLOTS + 1; n <= BOOKS * SLOTS; ++n) {
        arr_path(s->path, n, "strd");
        arr_path(s->path2, n, "work");
        copy_file(s);
    }
    place_path(s->path, "strd");
    place_path(s->path2, "work");
    copy_file(s);
    lists_path(s->path, "strd");
    lists_path(s->path2, "work");
    int lists_saved = copy_file(s);
    s->loading = 1;                                       /* the slots change only at the new-project step */
    fp_forget(s);
    s->reloaded_slots = 0;
    /* Where it was saved: RELOAD's own hook, after the copy. On the developer's MKI a RELOAD was followed by stock's
     * new-project step (which keeps this) and sometimes by no ev_banks_load at all. */
    int b = read_place(s);
    if (lists_saved != 0) read_lists(s);                 /* a copy that failed: what the card holds */
    else { sl_clear(s); s->lists_dirty = 1; }             /* saved before it had setlists: none, as saved */
    s->restore = (int8_t)(b > 0 ? b : -1);
    s->restore_ticks = 0;
    if (s->mode_on) wr8(ARR_MODE_WANTED, 1);
    ++s->reloads;
    return 0;
}

/* Installed (or the set changed): which book do the slots hold? This copy's own memory, when the record still carries
 * the serial it last wrote (nothing else ran since); otherwise the record's, when the slots still match it. A build
 * whose memory survived another build's trial would otherwise trust a book the slots no longer hold, and its next
 * switch would save one book's arrangements as another's (the developer's MKI, 18 November 2026). */
unsigned as_modules_ready(void)
{
    struct as_state *s = ready();
    if (s->ready && rd32(RECORD) == REC_MAGIC && rd32(RECORD + 12) == s->seq) return 0;
    s->ready = 1;
    fp_forget(s);                                         /* memory kept through another build's trial: the files may differ */
    if (rd32(RECORD) == REC_MAGIC && rd8(RECORD + 4) < BOOKS
        && (rd32(RECORD + 8) == slots_sum() || rd32(RECORD + 8) == slots_sum_old())) {
        s->book = (uint8_t)rd8(RECORD + 4);
        s->backup = (uint8_t)rd8(RECORD + 5);
        /* The book in the slots was read only in part: still write back only what is edited, after a reinstall or
         * after another build's trial (the owner's review, #1737). */
        s->damaged = (uint8_t)(rd8(RECORD + 6) == 1);
    } else if (rd32(RECORD) == REC_MAGIC && rd8(RECORD + 4) != 0 && rd8(RECORD + 4) < BOOKS) {
        /* The record names another book, but the slots changed since it was written (an edit in the last two seconds
         * before a power cycle, or something before the module came up). Taken for book 1, that book was saved over
         * book 1's files at the next save. Its names decide, in the next card job (book_check); until then only what
         * is edited is written, and into that book's files. */
        s->book = (uint8_t)rd8(RECORD + 4);
        s->backup = (uint8_t)rd8(RECORD + 5);
        s->damaged = 1;
        s->verify = 1;
        ev(0xf);
    } else {
        s->book = 0;
        ev(0xf);
    }
    /* Fresh memory with the record saying slots 7 and 8 hold a setlist's songs: a power cycle (or a reinstall) in a
     * setlist. No load hook tells the module where the project was, so the next card job reads arrbook.work, and the
     * book and the setlist come back from it. Whether the slots still match the record does not tell a power cycle
     * apart: base 0.8.1 brings the module up before stock touches them (the developer's MKI, 24 November 2026). */
    if ((s->rec7 & 0x80u) && slots_are_foreign()) s->boot_place = 1;
    else s->rec7 = 0;
    s->check1 = 1;                                        /* book 1 by the names too, in the next card job */
    dir_keep(s);
    remember(s);
    return 0;
}

/* ---------------------------------------------------------------- the UI task */
static int stopped(void)
{
    if (rd32(PLAYING)) return 0;
    for (unsigned i = 0; i < 16; ++i) if (rd8(0x80006500u + i)) return 0;
    /* A track recorder's state, in the buffer the track uses (bit t of 0x80004f18): the other buffer can keep a state
     * after a load of an old project, and books then never switched, stopped (the developer's MKI, 25 November 2026). */
    uint32_t bank = rd32(0x80004f18u);
    for (unsigned t = 0; t < 8; ++t) if (rd8(0x80004f1eu + t * 84u + (bank >> t & 1u) * 672u)) return 0;
    return 1;
}

static char *put_text(char *t, const char *x) { while (*x) *t++ = *x++; return t; }
static char *put_num(char *t, unsigned n) { if (n >= 10) *t++ = (char)('0' + n / 10); *t++ = (char)('0' + n % 10); return t; }

/* The setlists in memory? After an install into an open project they are read by a card job first: post one (once)
 * and say so; 0 until it has run. */
static int lists_ready(struct as_state *s)
{
    if (!s->lists_unread) return 1;
    if (!stopped()) { message("STOP TO READ SETLISTS"); return 0; }   /* stock's card job would stop playback */
    if (!s->lists_req && s->pending < 0) {
        int rc = our_post(s);
        if (rc == -7) { s->lists_unread = 0; return 1; }      /* no project: nothing to read */
        if (rc >= 0) s->lists_req = 1;
    }
    message("READING SETLISTS");
    return 0;
}

/* CUE + YES in ARR > CHANGE: the arrangement under the cursor to the end of the open setlist, and say so. */
static void add_to_list(struct as_state *s)
{
    unsigned slot = rd32(LIST_CHOICE) & 7u, l = s->lists.open;
    unsigned book = s->view >= 0 ? (unsigned)s->view : s->book;
    if (s->view >= 0 && !(s->names_ok >> book & 1u)) return;    /* its names still being read */
    unsigned at = sl_add(s, book, slot);
    char *t = s->msg;
    if (!at) { t = put_text(t, "LIST "); t = put_num(t, l + 1); t = put_text(t, " IS FULL"); }
    else {
        *t++ = 'B'; t = put_num(t, book + 1u); *t++ = ' '; t = put_num(t, slot + 1u);
        t = put_text(t, " ADDED TO LIST "); t = put_num(t, l + 1);
    }
    *t = 0;
    message(s->msg);
}

/* Two arrangements of the book in the slots change places: working and saved copies and their flags. */
static void swap_slots(unsigned a, unsigned b)
{
    for (unsigned k = 0; k < 2; ++k) {
        uint32_t pa = WORKING + (k * SLOTS + a) * BLOCK, pb = WORKING + (k * SLOTS + b) * BLOCK;
        for (uint32_t i = 0; i < BLOCK; ++i) { uint8_t x = rd8(pa + i); wr8(pa + i, rd8(pb + i)); wr8(pb + i, x); }
    }
    uint32_t f = WORKING + 2u * SLOTS * BLOCK;
    uint8_t x = rd8(f + a); wr8(f + a, rd8(f + b)); wr8(f + b, x);
}

/* CUE + LEFT/RIGHT in ARR > CHANGE: the arrangement under the cursor one place up or down in its book. Both are
 * marked changed, so the next sync writes them to their files; the setlists follow; the choice and cursor go with it. */
static void move_arr(struct as_state *s, int dir)
{
    if (!stopped()) { message("STOP TO MOVE"); return; }
    int a = (int)(rd32(LIST_CHOICE) & 7u), b = a + dir;
    if (b < 0 || b >= (int)SLOTS) return;
    swap_slots((unsigned)a, (unsigned)b);
    wr8(CHANGED, (uint8_t)(rd8(CHANGED) | 1u << a | 1u << b));
    sl_swapped(s, s->book, (unsigned)a, (unsigned)b);
    unsigned idx = rd8(INDEX) & 7u;
    if (idx == (unsigned)a || idx == (unsigned)b) select_arr(idx == (unsigned)a ? (unsigned)b : (unsigned)a);
    uint8_t *last = &s->last[s->book];
    if (*last == a) *last = (uint8_t)b; else if (*last == b) *last = (uint8_t)a;
    wr32(LIST_CHOICE, (uint32_t)b);
    wr32(LIST_CURSOR, (uint32_t)b - rd32(LIST_TOP));
    draw_change();
}

#define PAGE_ROWS 7u
#define NAME_EDIT 0x4007e664u        /* stock's name editor (len, title, buffer, 1, done(ok)): RENAME's (0x40049c88) */

/* A setlist's title: its name, or "SETLIST n" without one. */
static char *list_title(const struct as_state *s, char *t, unsigned l)
{
    const char *n = s->lists.name[l];
    unsigned k = 0;
    while (k < 15u && n[k]) ++k;
    while (k && n[k - 1] == ' ') --k;                       /* the editor pads with spaces */
    if (!k) { t = put_text(t, "SETLIST "); return put_num(t, l + 1u); }
    for (unsigned i = 0; i < k; ++i) *t++ = n[i];
    return t;
}

/* A setlist's title row (the page, the main screen's window): its number, then its name, cut where the right-hand count
 * needs the room (x 25 to 101, 4 pixels a character). */
static void title_row(const struct as_state *s, unsigned char *frame, unsigned l, const char *right);
/* An unnamed setlist's name, SETLIST 1 and so on, put into the name itself before stock's editor opens on it: the
 * musician deletes it to type another (the developer's MKI, 24 November 2026). */
static void default_name(struct as_state *s, unsigned l)
{
    char *n = s->lists.name[l];
    unsigned k = 0;
    while (k < 15u && n[k]) ++k;
    while (k && n[k - 1] == ' ') --k;
    if (k) return;
    char *t = put_text(n, "SETLIST ");
    t = put_num(t, l + 1u);
    *t = 0;
}

/* Stock's name editor is done with a setlist's name: kept with the next sync. */
void as_list_named(int ok)
{
    struct as_state *s = ready();
    s->cue_down = 0;                                      /* keys in stock's editor never reach the module */
    s->func_down = 0;
    if (ok) s->lists_dirty = 1;
}
#ifdef AS_HOST
void host_name_edit(char *buffer);
static void name_edit(char *buffer) { host_name_edit(buffer); }
#else
static void name_edit(char *buffer)
{
    static const char title[] = "SETLIST NAME";
    ((void (*)(int, const char *, char *, int, void (*)(int)))NAME_EDIT)(15, title, buffer, 1, as_list_named);
}
#endif

/* The Arranger menu's fourth item (CHAIN in stock): its YES opens the SETLSTS page (manifest.py's SymbolRef). */
void as_setlists_open(void)
{
    struct as_state *s = ready();
    s->page = 1;
    s->page_keys[0] = s->page_keys[1] = 0;
    s->page_cur = 0;
    s->page_top = 0;
    if (s->lists_unread) { lists_ready(s); return; }     /* drawn as READING until the card job has read them */
    /* The cursor on the song playing, or else on the arrangement chosen now, when the setlist holds it. */
    unsigned l = s->lists.open, n = s->lists.count[l];
    if (s->sl_active && s->sl_list == l && s->sl_cur < n) s->page_cur = s->sl_cur;
    else for (unsigned i = 0; i < n; ++i)
        if (s->lists.e[l][i].book == s->book && s->lists.e[l][i].slot == (rd8(INDEX) & 7u)) { s->page_cur = (uint8_t)i; break; }
    s->page_seen = s->sl_active ? s->sl_cur : 0xff;
    if (s->page_cur >= PAGE_ROWS) s->page_top = (uint8_t)(s->page_cur - PAGE_ROWS + 1u);
}


/* FUNC + REC on the page: the song under the cursor copied, or with CUE held the whole setlist shown. */
static void page_copy(struct as_state *s, unsigned l, unsigned n)
{
    char *t = s->msg;
    if (!n) return;
    if (s->cue_down) {
        for (unsigned i = 0; i < n; ++i) entry_copy(&s->clip[i], &s->lists.e[l][i]);
        s->clip_n = (uint8_t)n;
        t = put_text(t, "COPIED LIST "); t = put_num(t, l + 1u);
    } else {
        entry_copy(&s->clip[0], &s->lists.e[l][s->page_cur]);
        s->clip_n = 1;
        t = put_text(t, "COPIED SONG");
    }
    *t = 0;
    message(s->msg);
}

/* FUNC + STOP on the page: what was copied, after the cursor (at the top of an empty setlist), as far as it fits. */
static void page_paste(struct as_state *s, unsigned l, unsigned n)
{
    if (!s->clip_n) return;
    unsigned at = n ? s->page_cur + 1u : 0u, room = LIST_LEN - n, k = s->clip_n < room ? s->clip_n : room;
    for (unsigned i = n; i-- > at;) entry_copy(&s->lists.e[l][i + k], &s->lists.e[l][i]);   /* make room */
    for (unsigned i = 0; i < k; ++i) entry_copy(&s->lists.e[l][at + i], &s->clip[i]);
    s->lists.count[l] = (uint8_t)(n + k);
    if (k) { s->lists_dirty = 1; s->page_cur = (uint8_t)(at + k - 1u); }
    if (k < s->clip_n) {
        char *t = put_text(s->msg, "LIST "); t = put_num(t, l + 1u); t = put_text(t, " IS FULL"); *t = 0;
        message(s->msg);
    }
}

/* Keys while the SETLSTS page is open: all but the transport, FUNC and CUE are the page's. A release is the page's
 * only when its press was: the YES that opened the page is released to stock, which otherwise keeps YES routed to the
 * Arranger menu, and the next YES anywhere opened SETLSTS again (the developer's MKI, PROJECT > CHANGE, 24 November
 * 2026). */
static int page_key_(struct as_state *s, int code, int pressed);
static int page_key(struct as_state *s, int code, int pressed)
{
    uint32_t *w = &s->page_keys[(code >> 5) & 1], bit = 1u << (code & 31);
    if (!pressed) {
        if (!(*w & bit)) return 0;                        /* pressed before the page opened: stock's */
        *w &= ~bit;
        return page_key_(s, code, 0);
    }
    int taken = page_key_(s, code, 1);
    if (taken) *w |= bit;
    return taken;
}
static int page_key_(struct as_state *s, int code, int pressed)
{
    if (code == K_FUNC) return 0;
    if (code == K_STOP && !s->page_stop && !(pressed && s->func_down)) return 0;    /* STOP stays stock's */
    if (code == K_STOP && !pressed) { s->page_stop = 0; return 1; }
    if (code == K_PLAY && !s->page_play && !(pressed && s->func_down)) return 0;  /* PLAY stays stock's */
    if (!pressed) { if (code == K_PLAY) s->page_play = 0; return 1; }
    unsigned l = s->lists.open, n = s->lists.count[l];
    if (s->lists_unread && code != K_NO) return 1;            /* still reading them */
    if (code < 16) {                                           /* a trig key: that setlist, as banks are chosen */
        if (s->trig_alone && !s->cue_down && (unsigned)code != l) {
            s->lists.open = (uint8_t)code;
            s->lists_dirty = 1;
            s->page_cur = 0;
            s->page_top = 0;
        }
        return 1;
    }
    switch (code) {
    case K_NO: s->page = 0; break;
    case K_UP: if (s->page_cur) --s->page_cur; break;
    case K_DOWN: if (s->page_cur + 1u < n) ++s->page_cur; break;
    case K_LEFT: case K_RIGHT: {
        int dir = code == K_RIGHT ? 1 : -1;
        if (s->cue_down) s->page_cur = (uint8_t)sl_move(s, l, s->page_cur, dir);
        else if ((int)l + dir >= 0 && (int)l + dir < (int)LISTS) {
            s->lists.open = (uint8_t)((int)l + dir);
            s->lists_dirty = 1;
            s->page_cur = 0;
            s->page_top = 0;
        }
        break;
    }
    case K_REC: if (s->func_down) page_copy(s, l, n); break;
    case K_STOP:                                               /* FUNC + STOP: paste */
        if (s->page_stop) break;
        s->page_stop = 1;
        page_paste(s, l, n);
        break;
    case K_PLAY:                                               /* FUNC + PLAY: the song out of the setlist */
        if (s->page_play) break;
        s->page_play = 1;
        sl_remove(s, l, s->page_cur);
        if (s->page_cur && s->page_cur >= s->lists.count[l]) --s->page_cur;
        break;
    case K_YES:
        if (s->func_down) {                                    /* FUNC + YES: its name, in stock's editor, */
            s->page = 0;                                       /* where no key reaches the module: CUE or FUNC */
            s->cue_down = 0;                                   /* released there would stay held (the developer's */
            s->func_down = 0;                                  /* MKI, 24 November 2026: LEFT/RIGHT moved songs) */
            default_name(s, l);
            name_edit(s->lists.name[l]);
            break;
        }
        if (!n) break;                                         /* YES: the setlist from this song */
        if (!stopped()) { message("STOP TO START"); break; }
        if (s->sl_active) { s->sl_end = 1; s->sl_restart = (int8_t)s->page_cur; our_post(s); s->page = 0; break; }
        if (s->ahead) { s->want = (int8_t)(BOOKS + s->page_cur); s->page = 0; break; }   /* the book first, then the setlist */
        {
            s->sl_req = (int8_t)s->page_cur;
            int rc = our_post(s);
            if (rc < 0) { s->sl_req = -1; message(rc == -7 ? "NO PROJECT" : "CARD BUSY"); break; }
            s->page = 0;
        }
        break;
    default: break;
    }
    if (s->page_cur < s->page_top) s->page_top = s->page_cur;
    if (s->page_cur >= s->page_top + PAGE_ROWS) s->page_top = (uint8_t)(s->page_cur - PAGE_ROWS + 1u);
    return 1;
}

/* YES in the playing-setlist window: playing, the song under the cursor comes next, at once (into the free slot,
 * chained), and the setlist goes on in order after it; stopped, the setlist starts again from it (the one it is on
 * included), as YES on the SETLSTS page. */
static void peek_choose(struct as_state *s)
{
    unsigned next = s->sl_cur_slot == SL_A ? 1u : 0u, k = s->peek_cur;
    if (next_song(s, k) < s->sl_n) k = next_song(s, k);   /* an empty song chosen: the first after it with rows */
    if (stopped()) {
        if (!s->sl_active || s->sl_end || k >= s->sl_n) return;
        /* Posted once CUE is up: the card job's message box took CUE's release, and stock stayed in its CUE layer
         * (YES routed away, the setlist's mark gone, the main screen as in a book: the developer's MKI, 6 December). */
        s->peek_go = (uint8_t)(k + 1u);
        s->peek = 0;
        s->cue_yes = 1;                                   /* this YES's release is ours too */
        return;
    }
    if (k == s->sl_cur) return;                           /* the song playing is not its own next */
    s->peek_next = (uint8_t)k;
    if (!s->sl_active || s->sl_end || k >= s->sl_n || s->song_at[next] == k) return;
    put_song(s, next, k);
    set_chain(next ? SL_B : SL_A);
}

/* ARR > BOOKS in front: its window open, and not the main screen's keys. After a power-up the window's word was seen
 * set with the main screen in front: the trig keys chose no bank and played nothing, one trig lit (the developer's MKI,
 * 6 December 2026). */
static int books_front(void)
{
    return rd32(CHANGE_WINDOW) && rd32(KEYS + K_YES * 0x18u) != MAIN_YES;
}

int as_key(int code, int pressed)
{
    struct as_state *s = ready();
    if (code == K_FUNC) s->func_down = (uint8_t)!!pressed;
    if (code >= 0 && code < 16) {                             /* the trig keys: which are held */
        /* Pressed together: a second trig within a few frames of the first does nothing. Not counted from the
         * releases, which do not always reach the module (the developer's MKI, 29 November 2026: trigs took a book
         * only now and then). */
        if (pressed) { s->trig_alone = (uint8_t)(s->trig_held >= 6u); s->trig_held = 0; }
    }
    /* A setlist playing stays in arranger mode: FUNC + PATTERN waits for STOP (the developer's MKI, 9 December 2026). */
    if ((code == K_PATTERN || code == K_ARR) && s->pattern_held) { if (!pressed) s->pattern_held = 0; return 1; }
    if ((code == K_PATTERN || code == K_ARR) && pressed && s->func_down && s->sl_active && rd32(ARR_MODE) && !stopped()) {
        s->pattern_held = 1;
        message("STOP TO LEAVE SETLIST");
        return 1;
    }
    if ((code == K_PATTERN || code == K_ARR) && pressed && s->func_down) { s->mode_key = 1; s->mode_key_ticks = 0; }  /* stock's again */
    if (code == K_CUE) {
        s->cue_down = (uint8_t)!!pressed;
        if (pressed) s->cue_main = rd32(KEYS + K_YES * 0x18u) == MAIN_YES;   /* before stock's CUE layer routes YES */
        if (!pressed) s->peek = 0;                            /* released: the window closes */
        return 0;
    }
    if (s->peek) {                                            /* the playing setlist shown */
        if (code == K_UP || code == K_DOWN) {                 /* the cursor only */
            if (pressed) {
                if (code == K_UP && s->peek_cur) --s->peek_cur;
                if (code == K_DOWN && s->peek_cur + 1u < s->sl_n) ++s->peek_cur;
            }
            return 1;
        }
        if (code == K_YES) {                                  /* a further YES: the '>' to the cursor */
            if (pressed && !s->cue_yes) peek_choose(s);
            if (!pressed) s->cue_yes = 0;                     /* the opening YES's release changes nothing */
            return 1;
        }
    }
    /* CUE + YES on the main screen while a setlist plays (stock does nothing with it there). */
    /* Only in arranger mode: in pattern mode the setlist waits (the developer's MKI, 9 December 2026: a restart chose
     * the song with the arranger off, and stock wrote its first row's 140 BPM into the pattern in front, D02). */
    if (code == K_YES && pressed && s->cue_down && s->sl_active && !s->sl_go && !s->sl_end && !s->page && s->cue_main
        && rd32(ARR_MODE)) {
        unsigned next = s->sl_cur_slot == SL_A ? 1u : 0u;
        s->peek = 1;
        s->cue_yes = 1;                                       /* this YES opens; its release is ours too */
        s->peek_cur = s->sl_cur;
        s->peek_next = s->song_at[next] < s->sl_n && !stopped() ? s->song_at[next] : 0xff;   /* stopped: no next, */
        return 1;                                             /* YES starts from the cursor */
    }
    if (!s->page && !pressed && (s->page_keys[(code >> 5) & 1] & (1u << (code & 31)))) {   /* the page closed */
        s->page_keys[(code >> 5) & 1] &= ~(1u << (code & 31));   /* by this key's press: its release is the page's */
        return 1;
    }
    if (s->page) return page_key(s, code, pressed);
    if (code == K_YES && (s->cue_yes || (s->cue_down && rd32(CHANGE_WINDOW)))) {
        if (!pressed) { s->cue_yes = 0; return 1; }           /* its release is ours too */
        if (s->cue_yes || s->pending >= 0) return 1;          /* a repeat, or a switch under way */
        s->cue_yes = 1;
        if (lists_ready(s)) add_to_list(s);
        return 1;
    }
    /* YES on an arrangement in ARR > BOOKS over a setlist: the setlist ends, then that arrangement is chosen, in the
     * book shown (the developer, 13 December 2026: opening the books to fill a setlist no longer ends it). */
    if (code == K_YES && s->yes_held) { if (!pressed) s->yes_held = 0; return 1; }
    if (code == K_YES && pressed && !s->cue_down && s->sl_active && books_front()) {
        s->yes_held = 1;
        if (!stopped()) { message("STOP TO LEAVE SETLIST"); return 1; }
        if (s->pending >= 0 || s->sl_end) return 1;
        int to = s->view >= 0 ? s->view : (int)s->book;
        s->last[to] = (uint8_t)(rd32(LIST_CHOICE) & 7u);
        s->view = -1;
        s->sl_end = 1; s->sl_restart = -1;
        if (to != (int)s->book) s->pending = (int8_t)to;
        if (our_post(s) < 0) { s->sl_end = 0; s->pending = -1; message("CARD BUSY"); }
        return 1;
    }
    int trig = code < 16 && !s->func_down;
    if (code != K_LEFT && code != K_RIGHT && !trig) return 0;
    if (!books_front()) return 0;                            /* only in ARR > BOOKS */
    if (!pressed) return 1;                                   /* its release is ours too */
    int cur = s->view >= 0 ? s->view : (int)s->book;
    if (trig && (!s->trig_alone || s->cue_down || code == cur)) return 1;   /* held with another, or this book */
    if (s->pending >= 0 || s->want >= 0) return 1;            /* a switch is under way */
    if (s->cue_down) { if (s->view < 0) move_arr(s, code == K_RIGHT ? 1 : -1); return 1; }
    if (!stopped()) { message("STOP TO CHANGE BOOK"); return 1; }
    int to = trig ? code : cur + (code == K_RIGHT ? 1 : -1);
    if (to < 0 || to >= (int)BOOKS) return 1;
    /* Over a setlist a book is only shown: its names, for CUE + YES to add from; nothing switched or written. */
    if (s->sl_active) {
        s->view = (int8_t)(to == (int)s->book ? -1 : to);
        if (s->view >= 0 && !(s->names_ok >> to & 1u) && s->names_req < 0) {
            s->names_req = (int8_t)to;
            if (our_post(s) < 0) { s->names_req = -1; s->view = -1; message("CARD BUSY"); }
        }
        draw_change();
        return 1;
    }
    if (s->ahead) { s->want = (int8_t)to; return 1; }         /* the book in use is on its way to the card: right after */
    s->pending = (int8_t)to;
    s->failed = 0;
    int rc = our_post(s);                                    /* stock: -7 no project, else busy or a save pending */
    if (rc < 0) { s->pending = -1; message(rc == -7 ? "NO PROJECT" : "CARD BUSY"); }
    return 1;
}

struct as_api { volatile uint32_t value; };

/* ARR > BOOKS opened, stopped: what the first switch after a start or a load would write is written now, while the
 * musician reads the list, by the same writer. Once an opening, and only when the module does not know the files. */
static void write_ahead(struct as_state *s)
{
    int front = books_front();
    if (!front) s->ahead_seen = 0;
    if (s->ahead && ++s->ahead_ticks > 600u) s->ahead = 0;    /* the job never came: a switch goes its own way */
    if (s->want >= 0 && !s->ahead) {
        int list = s->want >= (int)BOOKS;
        if (!stopped()) { s->want = -1; message(list ? "STOP TO START" : "STOP TO CHANGE BOOK"); }   /* the list may be closed by now: still done */
        else if (s->sl_active) s->want = -1;
        else {
            if (list) s->sl_req = (int8_t)(s->want - (int)BOOKS);
            else s->pending = s->want;
            s->failed = 0;
            int rc = our_post(s);
            if (rc < 0) { s->pending = -1; s->sl_req = -1; }
            if (rc >= 0 || rc == -7) s->want = -1;            /* else stock is still ending that job: again next frame */
            else if (++s->ahead_ticks > 1200u) { s->want = -1; message("CARD BUSY"); }   /* the keys never wait for ever */
            if (rc == -7) message("NO PROJECT");
        }
        return;
    }
    if (!front || s->ahead_seen || s->ahead || s->pending >= 0 || s->sl_active || s->damaged || s->verify || s->load_read
        || s->loading || s->new_check || s->restore >= 0 || s->since_hook <= 240 || slots_are_foreign() || !stopped()) return;
    s->ahead_seen = 1;
    if (files_known(s)) return;
    s->ahead = 1;                                             /* before the post: the card task may run at once */
    s->ahead_ticks = 0;
    if (our_post(s) < 0) s->ahead = 0;
}

/* A failed switch said, the fingerprint kept fresh, and the diagnostic word: bit 0-3 the book (0 = book 1), 4-7 the
 * book a switch is loading (+1; 0 none), 9 failed, 10 backup of book 1 kept. */
void as_tick(void *api)
{
    if (st_at->magic == MAGIC && st_at->trig_held < 0xffffu) ++st_at->trig_held;   /* frames since the last trig */
    if (st_at->magic == MAGIC) count_follow(st_at);
    struct as_state *s = ready();
    if (api) ((struct as_api *)api)->value = (uint32_t)s->book  /* the book, then the last seven events, newest lowest */
        | (evlog & 0x0fffffffu) << 4;
    /* A book only shown over a setlist: back to the book in the slots once the list closes, the transport starts or the
     * setlist has gone; the list drawn again with the names a read brought. */
    if (s->view >= 0 && (!books_front() || !stopped() || !s->sl_active)) {
        s->view = -1;
        if (books_front()) draw_change();
    }
    if (s->redraw_list && s->names_req < 0) { s->redraw_list = 0; if (books_front()) draw_change(); }
    /* Stock draws the list's names once, when it opens: after a switch, draw them again from the new book. */
    if (s->redraw && s->pending < 0) {
        /* The book's own last choice, as YES in the list makes it. Stock refuses it while a change of its own is
         * pending (0x800066a0; right after a RELOAD in arranger mode, on the developer's MKI): again next frame, for up
         * to two seconds, so the main screen does not keep the old book's name. */
        /* A project going back into a setlist: its first song is chosen when the setlist starts, so the book's own
         * choice is not made first (the developer's MKI, 24 November 2026: the pattern changed several times while
         * the project came back). */
        /* A return after a load in pattern mode: select_arr also applies the arrangement's first row (its mutes, tempo
         * and pattern) with the arranger off, where nothing shows or clears them (the developer's MKI, 7 December
         * 2026: after RELOAD every track but T5 silent, 60 BPM, until a power cycle). Chosen once arranger mode is on. */
        /* Also after a setlist ends in pattern mode, or a book switch there (MKII's arranger menu): never with the
         * arranger off (the developer's MKI, 9 December 2026: a choice then wrote its first row's tempo into the
         * pattern in front). */
        int later = !rd32(ARR_MODE) && s->resume < 0 && !s->sl_go && !s->sl_active;
        if (later) { s->select_due = 1; s->due_index = (uint8_t)(rd8(INDEX) & 7u); }
        int r = later || (s->reapply && (s->resume >= 0 || s->sl_go || s->sl_active)) ? 0 : select_arr(s->last[s->book]);
        /* Returning after a LOAD of another project, the arranger's run state can stay set with nothing playing (the
         * developer's MKI, 24 November 2026: the book came back on arrangement 1, every choice refused): once half a
         * second of refusals has passed, stopped, the arranger is reset as stock resets it for each new project, and
         * the choice made then. Arranger mode is applied again below. Never for LEFT/RIGHT. */
        if (r < 0 && s->reapply && s->select_tries >= 30 && stopped() && rd32(ARR_STATE)) {
            ev(0xbu);
            arr_reset();
            r = select_arr(s->last[s->book]);
        }
        if (r < 0 && ++s->select_tries < 120) { /* refused: again next frame */ }
        else {
            s->select_tries = 0;
            s->redraw = 0;
            if (!later) s->select_due = 0;               /* chosen now */
            /* After a load, stock's end of the load may already have put arranger mode on over book 1's slots (the
             * developer's MKI, RELOAD): the arranger and the main screen still show book 1. Apply the mode again as
             * stock does then, now over this book. Only for a return after a load, never for LEFT/RIGHT. */
            if (s->reapply && rd32(ARR_MODE)) arr_apply(1);
            s->reapply = 0;
            /* The list's cursor on it, open or not: stock keeps the cursor while the list is closed, and after a LOAD
             * it would open on the last project's row (the developer's MKI, 24 November 2026). */
            if (rd32(LIST_TOP) == 0) {                    /* the row drawn and the one YES and CUE + YES take */
                wr32(LIST_CURSOR, s->last[s->book]);
                wr32(LIST_CHOICE, s->last[s->book]);      /* (the cursor alone added arrangement 1: the developer's MKI) */
            }
            if (rd32(CHANGE_WINDOW)) draw_change();
        }
    }
    /* After a project load: back to the book it was left on, once stock has finished loading (its job queue frees). */
    if (s->since_hook < 4000) ++s->since_hook;
    if (s->restore >= 0 && s->pending < 0) {
        if (!s->reloaded_slots || s->since_hook < 30) { }  /* only once stock has put arr01-08 in the slots */
        else if (stopped()) {
            s->pending = s->restore;
            s->reapply = 1;
            /* A project left in a setlist: the same job starts it again, after the switch (one card job, not a second
             * one once the book is back: the developer's MKI, 24 November 2026). */
            int8_t resume = s->resume;
            return_setlist(s);
            int rc = our_post(s);
            s->restore_rc = (int8_t)rc;
            ev(rc >= 0 ? 7u : 8u);
            if (rc >= 0) { s->restore = -1; s->reloaded_slots = 0; }
            else {
                s->pending = -1;
                if (s->resume != resume) { s->resume = resume; s->sl_req = -1; }
                s->reapply = 0;                          /* stock still busy (a reload reads its samples): again */
                if (rc == -7 || ++s->restore_ticks > 18000) s->restore = -1;  /* no project, or busy for 5 minutes */
            }
        }
    }
    /* Left in a setlist on book 1: no switch to make, only the setlist to start again (a return waited for a book
     * switch, so book 1's setlists never came back after a power cycle). */
    if (s->restore < 0 && s->resume >= 0 && s->reloaded_slots && s->since_hook >= 30 && s->pending < 0
        && !s->load_read && !s->sl_active && s->sl_req < 0 && stopped()) {
        int8_t resume = s->resume;
        if (return_setlist(s)) {
            int rc = our_post(s);
            if (rc >= 0) s->reloaded_slots = 0;
            else { s->sl_req = -1; s->resume = rc == -7 ? -1 : resume; }
        }
    }
    /* The borrowed SYNC job ends with stock's NOW SAFE TO EJECT!: a switch of ours closes it as it opens (about a
     * second; any other message stays). */
    if (s->hush && s->pending < 0) {
        if (rd32(MESSAGE_UP)) { close_message(); s->hush = 0; }
        else if (++s->hush > 250) s->hush = 0;            /* stock's own part of the job can take a few seconds */
    }
    /* Arranger mode as the musician leaves it. Stock's LOAD switches it off and saves that before it loads; only a
     * FUNC + PATTERN of the musician's own records it as off. */
    { uint8_t now = rd32(ARR_MODE) ? 1 : 0; if (now != s->mode_seen) { s->mode_seen = now; s->quiet = 0; ev(now ? 0xcu : 0xdu); } }
    /* The book's choice a return in pattern mode left for later: made once arranger mode is on, stopped (stock may
     * refuse it for a few frames, as after a RELOAD). */
    if (s->select_due && (rd8(INDEX) & 7u) != s->due_index) s->select_due = 0;   /* the musician's own choice stands */
    if (s->select_due && rd32(ARR_MODE) && stopped() && s->pending < 0 && !s->redraw && !s->sl_active && !s->sl_go) {
        if (select_arr(s->last[s->book]) >= 0 || ++s->select_tries >= 120) {
            s->select_due = 0;
            s->select_tries = 0;
            if (rd32(CHANGE_WINDOW)) draw_change();
        }
    }
    if (slots_are_foreign() && s->sl_active && !s->sl_go) {   /* the setlist's slots: which mode a power cycle comes back to */
        uint8_t r = (uint8_t)rd8(RECORD + 7), want = (uint8_t)(rd32(ARR_MODE) ? r & ~0x40u : r | 0x40u);
        if (want != r) wr8(RECORD + 7, want);
    }
    if (rd32(ARR_MODE)) s->mode_pref = 1;
    else if (s->mode_key) { s->mode_pref = 0; s->mode_key = 0; }
    /* Pattern mode keeps a setlist waiting, untouched: arranger mode on again comes back into it on the row stock kept
     * (the developer's MKI, 9 December 2026: ending it there was confusing). */
    if (s->mode_key && ++s->mode_key_ticks > 60) s->mode_key = 0;
    /* After a load: stock's LOAD starts in pattern mode; a project left in arranger mode gets it back, once its book
     * and arrangement are chosen (RELOAD keeps the mode, and then this does nothing). */
    if (s->mode_on) {
        if (s->pending >= 0 || s->restore >= 0 || s->redraw || s->hush) s->quiet = 0;
        else if (++s->quiet >= 120) {                     /* two seconds of quiet: stock is done with the load */
            s->mode_on = 0;
            s->quiet = 0;
            if (s->mode_pref && !rd32(ARR_MODE)) arr_mode_on();
        }
    }
    /* A setlist: its first song chosen and the next chained, once loaded; then each time stock has taken the chain
     * (it moved to the other slot past the last row, and CHAIN went back to -1), the finished song's edits kept and
     * the song after next put into the freed slot and chained. Opening ARR > CHANGE, stopped, ends it. */
    if (s->peek_go && !s->cue_down) {                     /* CUE + YES stopped: the restart, CUE now up */
        unsigned k = s->peek_go - 1u;
        s->peek_go = 0;
        if (s->sl_active && !s->sl_end && k < s->sl_n && stopped() && rd32(ARR_MODE)) {
            uint8_t open = s->lists.open;
            s->lists.open = s->sl_list;                   /* the restart reads the open setlist: the one playing */
            s->sl_end = 1; s->sl_restart = (int8_t)k;
            if (our_post(s) < 0) { s->sl_end = 0; s->sl_restart = -1; s->lists.open = open; message("CARD BUSY"); }
        }
    }
    /* Stock refuses the choice while the arranger's run state is set: after a LOAD it can stay set with nothing
     * playing, as can a STOP's hold. A setlist starts its first song from its first row, so after half a second of
     * refusals, stopped, the arranger is reset as stock resets it for a new project (the chain is set just below). */
    int go = 0;
    /* The first song is chosen in arranger mode only: chosen with the arranger off, stock applies its first row to the
     * pattern in front and writes the row's tempo into it (the developer's MKI, 9 December 2026). Arranger mode first,
     * stopped; after a load, the load's own switch (mode_on) comes first. */
    if (s->sl_go && s->pending < 0 && !rd32(ARR_MODE) && !s->mode_on && stopped()) arr_mode_on();
    if (s->sl_go && s->pending < 0 && rd32(ARR_MODE)) {
        /* Stopped, the song starts at its first row: after a power cycle the arranger kept the last position, and the
         * list showed only END OF ARR (the developer's MKI, 26 November 2026). */
        if (!s->go_tries && stopped()) arr_reset();
        go = select_arr(SL_A) >= 0;
        if (!go && ++s->go_tries >= 30 && stopped() && rd32(ARR_STATE)) {
            ev(0xbu);
            arr_reset();
            go = select_arr(SL_A) >= 0;
        }
        if (go || s->go_tries >= 30) s->go_tries = 0;
    }
    if (go) {
        s->sl_go = 0;
        if (s->song_at[1] != 0xff) set_chain(SL_B);
        if (!rd32(ARR_MODE)) arr_mode_on();
        /* The rows and the name bar drawn again now: back in a setlist after a load on its last song, the main screen
         * kept END OF ARR and the name cut until a key moved the cursor (the developer's MKI, 6 December 2026). */
        post_event();
    }
    if (s->sl_active && !s->sl_go && !s->sl_end) {
        unsigned next = s->sl_cur_slot == SL_A ? 1u : 0u, next_slot = next ? SL_B : SL_A;
        /* Stock moved to the next song (its index is the next slot): the finished one's edits kept, the song after
         * it (or the end) into the freed slot. Decided from the index alone, before the chain is set again below. */
        if ((rd8(INDEX) & 7u) == next_slot && s->song_at[next] < s->sl_n) {
            unsigned done = next ^ 1u;
            take_back(s, done);
            s->sl_cur = s->song_at[next];                 /* the next one, or the one chosen with CUE + YES */
            slots_foreign(1, s->sl_cur);                  /* a power cycle comes back to it */
            s->sl_cur_slot = (uint8_t)next_slot;
            unsigned k = next_song(s, s->sl_cur + 1u);
            if (k < s->sl_n) put_song(s, done, k); else s->song_at[done] = 0xff;
            next = done;
            next_slot = done ? SL_B : SL_A;
            /* The window open over it follows: the '>' on the new next song. */
            if (s->peek) s->peek_next = s->song_at[next] < s->sl_n ? s->song_at[next] : 0xff;
            /* The new song counts its trig conditions (A:B, 1ST) from its start, as from START. Stock resets the
             * counters at a pattern switch, but a track of its own length that wraps there keeps one pass (4:4 on the
             * third pass, the developer's MKI, 6 December 2026), and the same pattern again resets nothing. The index
             * moves about 0.7 s before the boundary: the reset waits for the step counter's return, the new row's start. */
            s->cnt_arm = 1;
            s->cnt_step = (uint16_t)(rd8(STEP) << 8 | rd8(STEP + 1u));
            /* Stopped, YES on the next song's row took it: the cursor stayed on that row, and the new song showed from
             * its end (the developer's MKI, 6 December 2026). Its first row, as stock shows a chosen arrangement. */
            if (stopped()) { wr32(ROWS_TOP, 0); set_cursor(0); post_event(); }
        }
        /* The chain to the next slot, every frame: song 2 played with its chain gone on the developer's MKI (23
         * November 2026), and a chain cleared while a song plays would loop it instead of going on. */
        /* The last song has no chain: it ends as stock ends any arrangement, on its END OF ARR row. */
        if (s->song_at[next] == 0xff) { if (rd32(CHAIN) != 0xffffffffu) { wr32(CHAIN, 0xffffffffu); post_event(); } }
        else if (rd32(CHAIN) != next_slot) set_chain(next_slot);
        if (s->cnt_arm) {
            uint16_t st = (uint16_t)(rd8(STEP) << 8 | rd8(STEP + 1u));
            if (stopped()) s->cnt_arm = 0;
            else if (st < s->cnt_step) { count_reset(); s->cnt_arm = 0; }
            else s->cnt_step = st;
        }
    }
    if (s->load_read && !s->loading && !s->load_posted && s->since_hook > 60 && s->pending < 0 && stopped()
        && our_post(s) >= 0) s->load_posted = 1;         /* the new project's files, read by the card task */
    if (s->new_check && !s->new_posted && s->since_hook > 30 && s->pending < 0 && our_post(s) >= 0)
        s->new_posted = 1;                               /* behind stock's job: new_resolve in the card task */
    if (!s->sl_active && slots_are_foreign() && s->resume < 0 && s->sl_req < 0 && s->pending < 0 && !s->reread_posted
        && !s->loading && s->since_hook > 240 && stopped() && our_post(s) >= 0) s->reread_posted = 1;   /* the book back into slots 7 and 8 (a resume's job
                                                                    * does it first anyway) */
    /* A project left in a setlist: once its load is over (the book back, arranger mode restored, quiet), that setlist
     * again from the song it was on, stopped, as YES on the SETLSTS page starts it. */
    if (s->resume >= 0 && !s->loading && s->since_hook > 240 && s->restore < 0 && s->pending < 0 && !s->redraw
        && !s->mode_on && !s->sl_active && !s->lists_unread && stopped()) {
        unsigned l = (unsigned)s->resume;
        if (!s->lists.count[l] || s->resume_cur >= s->lists.count[l]) s->resume = -1;   /* changed since: not again */
        else {
            s->lists.open = (uint8_t)l;
            s->sl_req = (int8_t)s->resume_cur;
            if (our_post(s) >= 0) s->resume = -1;
            else s->sl_req = -1;                          /* stock still busy: again next frame */
        }
    }
    /* The SETLSTS page lives over the Arranger menu: with the main screen's keys in front it is not there any more, and
     * it would keep every key (the same power-up). */
    if (s->page && rd32(KEYS + K_YES * 0x18u) == MAIN_YES && !s->cue_down && !s->func_down) {
        if (++s->page_gone > 30) { s->page = 0; s->page_gone = 0; }
    } else s->page_gone = 0;
    write_ahead(s);
    title_follow(s);
    if (s->failed) { s->failed = 0; message("BOOK FILE ERROR"); }
    if (s->book && s->pending < 0 && ++s->ticks >= 120) { s->ticks = 0; remember(s); }
}

/* ---------------------------------------------------------------- the screen */
/* The SETLSTS item's icon (the module's own, drawn as stock draws a menu icon, 0x400128a8): a sheet of three list
 * lines; selected, the second line highlighted. Left normal, right selected:
 * ...........................   ...........................
 * ....###################....   ....###################....
 * ....#.................#....   ....#.................#....
 * ....#.##..#########...#....   ....#.##..#########...#....
 * ....#.................#....   ....#.................#....
 * ....#.................#....   ....###################....
 * ....#.##..#########...#....   ....##..##.........####....
 * ....#.................#....   ....###################....
 * ....#.................#....   ....#.................#....
 * ....#.##..#########...#....   ....#.##..#########...#....
 * ....#.................#....   ....#.................#....
 * ....###################....   ....###################....
 * ...........................   ...........................
 * Each picture is 27 columns of one word, the top row in bit 31; its mask covers the 13 rows. */
static const uint32_t ICON_NORMAL[27] = {
    0x00000000u, 0x00000000u, 0x00000000u, 0x00000000u, 0x7ff00000u, 0x40100000u,
    0x52500000u, 0x52500000u, 0x40100000u, 0x40100000u, 0x52500000u, 0x52500000u,
    0x52500000u, 0x52500000u, 0x52500000u, 0x52500000u, 0x52500000u, 0x52500000u,
    0x52500000u, 0x40100000u, 0x40100000u, 0x40100000u, 0x7ff00000u, 0x00000000u,
    0x00000000u, 0x00000000u, 0x00000000u,
};
static const uint32_t ICON_SELECTED[27] = {
    0x00000000u, 0x00000000u, 0x00000000u, 0x00000000u, 0x7ff00000u, 0x47100000u,
    0x55500000u, 0x55500000u, 0x47100000u, 0x47100000u, 0x55500000u, 0x55500000u,
    0x55500000u, 0x55500000u, 0x55500000u, 0x55500000u, 0x55500000u, 0x55500000u,
    0x55500000u, 0x47100000u, 0x47100000u, 0x47100000u, 0x7ff00000u, 0x00000000u,
    0x00000000u, 0x00000000u, 0x00000000u,
};
static const uint32_t ICON_MASK[27] = {
    0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u,
    0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u,
    0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u, 0xfff80000u,
};
/* As stock's entries hold it (0x400be5c2): width, height, 1, picture, mask; then the same for the selected one. The
 * menu entry's icon pointer is this (manifest.py's SymbolRef). */
struct icon_pic { uint32_t width, height, depth; const uint32_t *image, *mask; };   /* 20 bytes on the ColdFire */
const struct icon_pic as_setlists_icon[2] = {
    {27, 13, 1, ICON_NORMAL, ICON_MASK},
    {27, 13, 1, ICON_SELECTED, ICON_MASK},
};

/* 3x5 glyphs, row-major, 15 bits each (top row in bits 14-12): the module's own. 0-9, then B, O, K, L, I, S, T. */
static const uint16_t GLYPH[17] = {
    0x7b6f, 0x2c97, 0x73e7, 0x72cf, 0x5bc9, 0x79cf, 0x79ef, 0x7292, 0x7bef, 0x7bcf, 0x6bae, 0x2b6a, 0x5bad,
    0x4927, 0x7497, 0x388e, 0x7492,
};
#define G_B 10
#define G_O 11
#define G_K 12
#define G_L 13
#define G_I 14
#define G_S 15
#define G_T 16

#ifdef AS_HOST
void host_set(unsigned char *frame, int x, int y, int on);
int host_pixel(const unsigned char *frame, int x, int y);
void host_text(unsigned char *frame, int x, int top, const char *t);
static void put(unsigned char *frame, int x, int y, int on) { host_set(frame, x, y, on); }
static int get(const unsigned char *frame, int x, int y) { return host_pixel(frame, x, y); }
static void text(unsigned char *frame, int x, int top, const char *t) { host_text(frame, x, top, t); }
#else
static void put(unsigned char *frame, int x, int y, int on)
{
    unsigned char *b = frame + x * 8 + 7 - (y >> 3), m = (unsigned char)(1u << (y & 7));
    if (on) *b |= m; else *b &= (unsigned char)~m;
}
static int get(const unsigned char *frame, int x, int y) { return frame[x * 8 + 7 - (y >> 3)] >> (y & 7) & 1; }
/* Text in stock's own list font (0x400ba876), top row at `top`, by stock's text routine on a copy of its drawing
 * surface aimed at this frame (as pattern-sample-locks' native.c draws). */
static void text(unsigned char *frame, int x, int top, const char *t)
{
    uint32_t surface[7];
    for (unsigned i = 0; i < 7u; ++i) surface[i] = rd32(0x400bf10au + 4u * i);
    surface[3] = (uint32_t)(uintptr_t)frame;
    ((void (*)(uint32_t, void *, int, int, int, const char *))0x40012bd8u)(0x400ba876u, surface, x, 59 - top, -1, t);
}
#endif
/* The playing song's mark: a filled triangle pointing right, 3 wide and 5 high, its top-left at x, top. */
static void playing_mark(unsigned char *frame, int x, int top)
{
    for (int r = 0; r < 5; ++r) put(frame, x, top + r, 1);
    for (int r = 1; r < 4; ++r) put(frame, x + 1, top + r, 1);
    put(frame, x + 2, top + 2, 1);
}
static void invert(unsigned char *frame, int x0, int y0, int x1, int y1)
{
    for (int y = y0; y <= y1; ++y) for (int x = x0; x <= x1; ++x) put(frame, x, y, !get(frame, x, y));
}

static void glyph(unsigned char *frame, int x, int y, unsigned g)
{
    uint16_t bits = GLYPH[g];
    for (int r = 0; r < 5; ++r) for (int k = 0; k < 3; ++k) if (bits & (1u << (14 - r * 3 - k))) put(frame, x + k, y + r, 0);
}

/* A four-letter word and a number (1-16) knocked out of a solid box at the screen's right edge, rows top to top + 8. */
static void label(unsigned char *frame, int top, const uint8_t word[4], unsigned n)
{
    int digits = n >= 10 ? 2 : 1;
    int dx = 124 - 4 * (digits - 1), bx = dx - 19;          /* right-aligned: the word, a space, the number */
    for (int y = top; y < top + 9; ++y) for (int x = bx - 2; x < 128; ++x) put(frame, x, y, 1);
    for (int i = 0; i < 4; ++i) glyph(frame, bx + 4 * i, top + 2, word[i]);
    if (digits == 2) glyph(frame, dx, top + 2, n / 10);
    glyph(frame, 124, top + 2, n % 10);
}

/* In ARR > CHANGE, over whatever stock drew there: "BOOK 12" at the top right, and "LIST 3" (the setlist CUE + YES
 * adds to) at the bottom right. */
/* The SETLSTS page, in a window where stock's lists open: "SETLIST 3" and its song count on an inverted title row,
 * then seven songs as "book.arrangement name" ("2.5 SONG CHARLIE"), the cursor's row inverted. */
static void title_row(const struct as_state *s, unsigned char *frame, unsigned l, const char *right)
{
    unsigned r = 0;
    while (right[r]) ++r;
    char line[24], name[24], *t = put_num(line, l + 1u);
    *t++ = ':';
    unsigned k = (unsigned)(list_title(s, name, l) - name);
    unsigned room = 19u - r - 1u - (unsigned)(t - line);  /* 19 characters, a space before the count */
    if (k > room) k = room;
    for (unsigned i = 0; i < k; ++i) *t++ = name[i];
    *t = 0;
    text(frame, 25, 4, line);
    text(frame, 101 - 4 * (int)r, 4, right);
    invert(frame, 24, 3, 101, 9);
}

static void draw_page(struct as_state *s, unsigned char *frame)
{
    for (int y = 2; y <= 62; ++y) for (int x = 23; x <= 103; ++x) put(frame, x, y, 0);
    for (int y = 2; y <= 61; ++y) { put(frame, 23, y, 1); put(frame, 102, y, 1); put(frame, 103, y + 1, 1); }
    for (int x = 23; x <= 102; ++x) { put(frame, x, 2, 1); put(frame, x, 61, 1); put(frame, x + 1, 62, 1); }
    if (s->lists_unread) { text(frame, 25, 4, "SETLISTS"); invert(frame, 24, 3, 101, 9); text(frame, 25, 12, "READING..."); return; }
    unsigned l = s->lists.open, n = s->lists.count[l];
    char line[24], *t = put_num(line, n);
    t = put_text(t, "/16"); *t = 0;
    title_row(s, frame, l, line);
    if (!n) { text(frame, 25, 12, "EMPTY"); return; }
    /* The setlist moved to another song (a restart from this page lands a job later): the cursor goes with it, or it
     * stayed on the old song (the developer's MKI, 25 November 2026). */
    if (s->sl_active && s->sl_list == l && s->sl_cur != s->page_seen && s->sl_cur < n) {
        s->page_cur = s->sl_cur;
        if (s->page_cur < s->page_top) s->page_top = s->page_cur;
        if (s->page_cur >= s->page_top + PAGE_ROWS) s->page_top = (uint8_t)(s->page_cur - PAGE_ROWS + 1u);
    }
    s->page_seen = s->sl_active ? s->sl_cur : 0xff;
    for (unsigned r = 0; r < PAGE_ROWS && s->page_top + r < n; ++r) {
        const struct sl_entry *e = &s->lists.e[l][s->page_top + r];
        t = put_num(line, e->book + 1u); *t++ = '.'; t = put_num(t, e->slot + 1u); *t++ = ' ';
        for (unsigned k = 0; k < 12u && e->name[k]; ++k) *t++ = e->name[k];
        *t = 0;
        int top = 12 + 7 * (int)r;
        text(frame, 29, top, line);                        /* x 25-27: the playing song's mark */
        if (s->sl_active && s->sl_list == l && s->page_top + r == s->sl_cur) playing_mark(frame, 25, top);
        if (s->page_top + r == s->page_cur) invert(frame, 24, top - 1, 101, top + 5);
    }
}

/* The playing setlist over the main screen while CUE is held: the cursor's row inverted, the song playing marked '*',
 * the one to come next '>'. Seven rows, kept so the cursor is in view. */
static void draw_peek(struct as_state *s, unsigned char *frame)
{
    for (int y = 2; y <= 62; ++y) for (int x = 23; x <= 103; ++x) put(frame, x, y, 0);
    for (int y = 2; y <= 61; ++y) { put(frame, 23, y, 1); put(frame, 102, y, 1); put(frame, 103, y + 1, 1); }
    for (int x = 23; x <= 102; ++x) { put(frame, x, 2, 1); put(frame, x, 61, 1); put(frame, x + 1, 62, 1); }
    unsigned n = s->sl_n, cur = s->sl_cur, nx = s->peek_next, cs = s->peek_cur;
    char line[24], *t = put_num(line, cur + 1u);
    *t++ = '/'; t = put_num(t, n); *t = 0;
    title_row(s, frame, s->sl_list, line);
    unsigned top = cs >= PAGE_ROWS ? cs - PAGE_ROWS + 1u : 0;
    for (unsigned r = 0; r < PAGE_ROWS && top + r < n; ++r) {
        unsigned k = top + r;
        const struct sl_entry *e = &s->sl_e[k];
        t = line;
        *t++ = k == nx ? '>' : ' ';
        t = put_num(t, e->book + 1u); *t++ = '.'; t = put_num(t, e->slot + 1u); *t++ = ' ';
        for (unsigned i = 0; i < 12u && e->name[i]; ++i) *t++ = e->name[i];
        *t = 0;
        int y = 12 + 7 * (int)r;
        text(frame, 25, y, line);
        if (k == cur && k != nx) playing_mark(frame, 25, y);   /* the song playing */
        if (k == cs) invert(frame, 24, y - 1, 101, y + 5);
    }
}

/* While a setlist plays, the main screen's left column shows it instead of the Part and the pattern (no arrangement row is
 * covered): the Part box (x 11-40, white on black) its name over two lines of 7 (broken at a space where it can; "LIST n"
 * without one), and the pattern line under it (x 10-41) the setlist sign (a vertical line and three rules) and the
 * song's place ("2/6"). */
static void draw_mark(struct as_state *s, unsigned char *frame, unsigned list, unsigned cur, unsigned count)
{
    char a[8], b[8], nm[24], *t;
    const char *n = nm;
    unsigned k = (unsigned)(list_title(s, nm, list) - nm);   /* its name, or SETLIST 1 and so on */
    a[0] = b[0] = 0;
    {
        unsigned cut = k <= 7u ? k : 7u;
        if (k > 7u) for (unsigned i = 7u; i > 0; --i)        /* at a space, when the rest then fits the second line */
            if (n[i] == ' ') { if (k - i - 1u <= 7u) cut = i; break; }
        unsigned i = 0;
        for (; i < cut; ++i) a[i] = n[i];
        a[i] = 0;
        unsigned from = cut;
        while (from < k && n[from] == ' ') ++from;
        for (i = 0; i < 7u && from + i < k; ++i) b[i] = n[from + i];
        b[i] = 0;
    }
    for (int y = 33; y <= 46; ++y) for (int x = 11; x <= 40; ++x) put(frame, x, y, 0);
    text(frame, 12, 34, a);
    if (b[0]) text(frame, 12, 41, b);
    invert(frame, 11, 33, 40, 46);
    char line[8];
    t = put_num(line, cur + 1u);
    *t++ = '/';
    t = put_num(t, count);
    *t = 0;
    for (int y = 48; y <= 56; ++y) for (int x = 10; x <= 41; ++x) put(frame, x, y, 0);
    for (int y = 50; y <= 54; ++y) put(frame, 12, y, 1);                             /* the sign's vertical line */
    for (int r = 0; r < 5; r += 2) for (int x = 14; x <= 16; ++x) put(frame, x, 50 + r, 1);   /* and its rules */
    text(frame, 42 - 4 * (int)(t - line), 50, line);
}

/* The trig LEDs as banks show them: in ARR > BOOKS the book in use, on the SETLSTS page the setlist open, lit. Stock's
 * LED bitmap (0x460ba98c, one bit an id; trig n's "current" LED is id 2n: led_on 0x400131a0) gets ids 0-31 redrawn
 * by stock's running-light pass each frame, so they are set again here, after it. */
#define LED_BITS 0x460ba98cu
static uint8_t leds_shown, leds_kept[4];   /* stock's trig LEDs as they were before the module lit its own */
static void trig_leds(unsigned n)
{
    if (!leds_shown) for (unsigned b = 0; b < 4; ++b) leds_kept[b] = (uint8_t)rd8(LED_BITS + b);
    leds_shown = 1;
    for (unsigned b = 0; b < 4; ++b) wr8(LED_BITS + b, 0);
    unsigned id = 2u * n;
    wr8(LED_BITS + (id >> 3), (uint8_t)(1u << (id & 7u)));
}

void as_draw(unsigned char *frame)
{
    struct as_state *s = ready();
    if (s->page && !s->lists_unread) trig_leds(s->lists.open);
    else if (!s->page && !s->peek && books_front()) trig_leds(s->book);
    else if (leds_shown) {                                /* closed (NO left one lit: the developer's MKI) */
        leds_shown = 0;
        for (unsigned b = 0; b < 4; ++b) wr8(LED_BITS + b, leds_kept[b]);
    }
    if (s->peek) { draw_peek(s, frame); return; }
    /* Not over a stock message (NO's DISARM ALL), and only in arranger mode (it stayed in pattern mode): the developer's
     * MKI, 25 November 2026. */
    if (!s->page && !rd32(CHANGE_WINDOW) && rd32(KEYS + K_YES * 0x18u) == MAIN_YES && !rd32(MESSAGE_UP) && rd32(ARR_MODE)) {
        if (head_wide && as_count_fmt[0]) {               /* stock's narrow bar again: the gap after the name cleared */
            for (int y = head_y0; y <= head_y1; ++y) put(frame, 89, y, 0);
            head_wide = 0;
        }
        if (s->sl_active && !s->sl_go) draw_mark(s, frame, s->sl_list, s->sl_cur, s->sl_n);
        /* A project going back into a setlist after a load: shown from the start, not the book first and then the
         * setlist (the developer's MKI, 24 November 2026). */
        else if (!s->sl_active && s->resume >= 0 && !s->lists_unread && s->resume_cur < s->lists.count[s->resume])
            draw_mark(s, frame, (unsigned)s->resume, s->resume_cur, s->lists.count[s->resume]);
        else if (!s->sl_active && s->sl_req >= 0 && (unsigned)s->sl_req < s->lists.count[s->lists.open])   /* posted */
            draw_mark(s, frame, s->lists.open, (unsigned)s->sl_req, s->lists.count[s->lists.open]);
        else if (s->sl_go) draw_mark(s, frame, s->sl_list, s->sl_cur, s->sl_n);
    }
    if (s->page) { draw_page(s, frame); return; }
    if (!rd32(CHANGE_WINDOW)) return;
    static const uint8_t book[4] = {G_B, G_O, G_O, G_K}, list[4] = {G_L, G_I, G_S, G_T};
    label(frame, 0, book, (unsigned)(s->view >= 0 ? s->view : s->book) + 1u);
    label(frame, 55, list, s->lists.open + 1u);
}
