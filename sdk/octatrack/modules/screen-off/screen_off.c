/* SPDX-License-Identifier: MIT
 * Copyright (C) 2026 jonathanwardle1992-beep
 *
 * SCREEN OFF. Hold UP and tap NO: the panel goes black until the same chord.
 * Every other key and every knob still reaches the firmware, so the machine
 * keeps working while the glass stays black. UP alone and NO alone are left
 * to stock (NO still disarms, or steps back in a list).
 *
 * The chord is the press of NO while UP is already down. A repeat of that
 * NO does not toggle again. The matching release is taken too, so stock
 * does not also see it. The screen comes back only on the next chord.
 *
 * UP counts as down when this hook saw it go down, or when the panel's
 * held-key row still has it (0x46100b18, the bytes stock's own key parser
 * updates before it posts the event). A press that happened before the
 * module was installed never arrives here, and an earlier base handler can
 * take that press; the row still shows the key under the finger.
 *
 * MKII: the page is still composed, and only the sending stops. Stock's
 * composer (0x40013abc) draws into a back buffer, sends the 8-byte blocks
 * that differ from the front buffer, and swaps the two. gate.s skips the
 * sending while `dark`, so the front buffer, which the base copies for a
 * picture over USB, stays the true page. The panel itself is blacked once
 * with stock's own routine (0x40013a24, what its saver calls after an hour:
 * both buffers and the panel cleared), and once more on the way back, so
 * the next page is compared with black and is sent whole.
 *
 * Stock's saver (the UI tick, 0x4005239a) must do nothing meanwhile: its
 * "off" stops the composer, and with it the USB picture. arm() keeps it at
 * "dimmed" with the hour just up. In that state it only counts, and this
 * tick runs before it and sets the count back. Once the module is removed,
 * nothing does: two ticks later the saver clears the buffers and the panel, and
 * the next key brings the whole page back, as after any hour. Without that,
 * stock would think the panel already shows the page and send nothing.
 *
 * Two things of the base's are shown even while dark, with the page under
 * them. BASE UPDATE (DO NOT TOUCH, KEEP THE POWER ON): a black panel then
 * invites switching off, and the base holds the keys. And its MODWERK SYNC
 * box, up before modules change: if this one goes, the panel already shows
 * the page, and no key is needed. A small change can be over before that box
 * is drawn. While a pattern plays the base presses STOP first, the press and
 * its release at once: at the press the key is already up, or the release
 * comes before the next tick. No finger does either. Such a STOP shows the
 * page for half a second, for the same reason: the events around it clear
 * the saver's count before its next tick.
 *
 * The base can also remove this module between that press and its release,
 * and at the press it then looks like a finger's. So while STOP is down the
 * front buffer is kept black, as the panel is: whoever draws next without
 * this module sends the whole page. A picture over USB is black for as long
 * as STOP is held, and the release draws the page again.
 *
 * MKI: no saver and another panel, not tried. There the composed frame is
 * cleared, as in 0.1.0, and the picture over USB is black with it.
 *
 * Panel codes are the MKII map (UP 0x33, NO 0x32); MKI and MKII share them.
 * All of this runs in the UI task: keys, tick and composer are events of
 * the same loop. core.s is generated from this file (generate.py).
 */
#include <stdint.h>

#define KEY_STOP 0x27
#define KEY_NO 0x32
#define KEY_UP 0x33
#define MAGIC 0x534f4632u /* "SOF2" */
#define FRAME 1024
#define HELD_ROWS 0x46100b18u /* boot.c: one bit per key, row = code >> 3 */
#define PEEK 30 /* UI ticks */
#define HOUR 215999u /* stock's last count before "off", in UI ticks */

struct so {
    uint32_t magic;
    uint8_t up, off, no_down, take;
    uint32_t toggles;
    uint8_t dark, lit, peek, stop; /* dark: what the panel was told; lit: the page is on it all the same; peek: for so
                                    * many ticks; stop: STOP went down in this tick */
};

static struct so so = {MAGIC, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static struct so *volatile so_at = &so;

#ifdef SO_HOST
uint32_t so_saver_state, so_saver_count, so_mkii = 1;
uint8_t so_front[FRAME];
int so_redraws, so_wipes, so_row_up;
#define SAVER_STATE so_saver_state
#define SAVER_COUNT so_saver_count
#define MKII so_mkii
#define FRONT so_front
struct so *so_state_for_test(void) { return so_at; }
static void request_redraw(void) { so_redraws++; }
static void wipe(void) { so_wipes++; for (int i = 0; i < FRAME; ++i) so_front[i] = 0; }
int so_shows;
static void show(void) { so_shows++; }
int so_row_stop;
static int held(int code) { return code == KEY_UP ? so_row_up : code == KEY_STOP ? so_row_stop : 0; }
#else
#define SAVER_STATE (*(volatile uint32_t *)0x460d1a54u) /* 0 on, 1 dimmed, 2 off */
#define SAVER_COUNT (*(volatile uint32_t *)0x460d1a50u) /* UI ticks since a key */
#define MKII (*(volatile uint32_t *)0x46c8d18cu)
#define FRONT (*(uint8_t *volatile *)0x400b970cu)
static void request_redraw(void)
{
    ((void (*)(int))0x4004d948u)(-1); /* mark the display; the UI loop flushes it */
}
static void wipe(void) { ((void (*)(void))0x40013a24u)(); }
/* The front buffer to the panel, as stock's wipe sends black: 8 rows of 16 blocks, 8 bytes each. */
static void show(void)
{
    void (*const begin)(void) = (void (*)(void))0x40010db0u, (*const end)(void) = (void (*)(void))0x40010d90u;
    void (*const command)(int) = (void (*)(int))0x40010aa4u;
    void (*const data)(int, const uint8_t *) = (void (*)(int, const uint8_t *))0x40010b1cu;
    const uint8_t *front = FRONT;
    for (int r = 0; r < 8; ++r)
        for (int x = 0; x < 128; x += 8) {
            uint8_t block[8];
            for (int i = 0; i < 8; ++i) block[i] = front[8 * (x + i) + r];
            begin(), command(0x10 | r), command(x), data(8, block), end();
        }
}
static int held(int code) { return *(volatile uint8_t *)(HELD_ROWS + ((unsigned)code >> 3)) >> (code & 7) & 1; }
#endif

static struct so *ready(void)
{
    struct so *s = so_at;
    if (s->magic == MAGIC) return s;
    uint8_t *p = (uint8_t *)s;
    for (unsigned i = 0; i < sizeof *s; ++i) p[i] = 0;
    s->magic = MAGIC;
    return s;
}

static void blank(uint8_t *frame) { for (int i = 0; i < FRAME; ++i) frame[i] = 0; }

/* Not one count more: a tick can pass without this module's (seen in the emulator), and stock also draws inside its
 * tick, before the saver. */
static void arm(void) { SAVER_STATE = 1, SAVER_COUNT = HOUR; }

int so_key(int code, int pressed)
{
    struct so *s = ready();
    if (s->dark && MKII) {
        if (!s->lit) arm(); /* the key just cleared the count */
        if (code == KEY_STOP && (pressed ? !held(KEY_STOP) : s->stop)) {
            if (!s->lit && pressed) show(); /* now: with more events waiting stock would not draw before the change */
            else request_redraw(); /* its press blanked the front buffer: the next page is sent whole */
            s->lit = 1, s->peek = PEEK, SAVER_COUNT = 0;
        } else if (code == KEY_STOP && !s->lit) {
            if (pressed) blank(FRONT); /* this module may be gone before the release */
            request_redraw();
        }
        s->stop = code == KEY_STOP && pressed;
    }
    if (code == KEY_UP) {
        s->up = pressed ? 1u : 0u;
        return 0;
    }
    if (code != KEY_NO) return 0;
    if (!pressed) {
        int take = s->take ? 1 : 0;
        s->no_down = 0;
        s->take = 0;
        return take;
    }
    if (s->no_down) return s->take ? 1 : 0;
    s->no_down = 1;
    if (!s->up && !held(KEY_UP)) return 0;
    s->off ^= 1u;
    s->take = 1;
    s->toggles++;
    return 1; /* the tick does the rest, where stock's saver does it */
}

/* The MKI's blank. */
void so_draw(unsigned char *frame)
{
    struct so *s = ready();
    if (!s->off || !frame || MKII) return;
    blank(frame);
}

/* Whether columns x0 to x1 of row y are all lit (on 1) or all dark. A column is 8 bytes, the last its top. */
static int row(const uint8_t *frame, int y, int x0, int x1, int on)
{
    unsigned bit = 63u - (unsigned)y, mask = 0x80u >> (bit & 7u);
    for (const uint8_t *c = frame + 8 * x0 + (bit >> 3), *end = c + 8 * (x1 - x0); c <= end; c += 8)
        if (((*c & mask) != 0) != on) return 0;
    return 1;
}

/* What the base shows over the page while it changes itself or the modules (status.c), known by its frame:
 * BASE UPDATE, the title inverted across rows 0-8 and a rule across row 43 (a step) or most of row 39 (the verdict);
 * the MODWERK SYNC box, its edges at rows 12 and 51 and the rule under its title, with the clear rows between. */
static int base_message(const uint8_t *f)
{
    if (row(f, 0, 0, 127, 1))
        return row(f, 8, 0, 127, 1) && row(f, 1, 0, 127, 1) && row(f, 9, 0, 127, 0) && row(f, 4, 0, 29, 1) &&
               row(f, 4, 98, 127, 1) && (row(f, 43, 0, 127, 1) || row(f, 39, 10, 117, 1));
    return row(f, 12, 14, 113, 1) && row(f, 51, 14, 113, 1) && row(f, 22, 14, 113, 1) && row(f, 13, 15, 112, 0) &&
           row(f, 21, 15, 112, 0) && row(f, 23, 15, 112, 0) && row(f, 50, 15, 112, 0);
}

/* gate.s, once the page and everything over it is drawn: nonzero keeps it from the panel. */
int so_hold(uint8_t *frame)
{
    struct so *s = ready();
    if (!s->dark || !MKII) return 0;
    if (s->peek || base_message(frame)) {
        if (!s->lit) {
            blank(FRONT); /* the panel is black: send it whole */
            s->lit = 1;
        }
        SAVER_COUNT = 0; /* the panel shows the page: nothing to bring back if the module goes now */
        return 0;
    }
    if (s->lit) s->lit = 0, s->dark = 2; /* black again at the next tick */
    arm(); /* so may the event before this page */
    if (held(KEY_STOP)) blank(frame); /* it becomes the front buffer */
    return 1;
}

struct so_api { volatile uint32_t value; };

void so_tick(struct so_api *api)
{
    struct so *s = ready();
    if (s->dark != s->off) {
        s->dark = s->off;
        s->lit = s->peek = 0;
        if (MKII) {
            wipe();
            if (!s->off) SAVER_STATE = 1, SAVER_COUNT = 0; /* stock wakes: full brightness, a redraw */
        }
        request_redraw();
    }
    s->stop = 0;
    if (s->peek && !--s->peek) request_redraw();
    if (s->dark && MKII) {
        if (s->lit) SAVER_COUNT = 0;
        else {
            if (SAVER_STATE == 2u) request_redraw(); /* it went off all the same: draw again */
            arm();
        }
    }
    api->value = (s->toggles << 1) | s->off;
}

#ifdef SO_HOST
_Static_assert(sizeof(struct so) == 16, "screen-off state layout");
#endif
