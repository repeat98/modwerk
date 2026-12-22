/* SPDX-License-Identifier: GPL-3.0-or-later
 * One word of a core's load meter window (dsp_receiver.asm: serial, least, most, sum, missed), read whole. A window
 * stands for 1,024 frames, about 22 UI ticks, and PEEK answers one bit a tick, so a plain 24-bit read always mixes two
 * windows: one wrong high bit made peaks no DSP played. So wait for the serial to move, then read only the bits the word
 * can use, and take them when the frames since the last look before it moved are fewer than a window's. */
struct dsp_window { uint32_t step, serial, value, from; };
#define WINDOW_FRAMES 1000u  /* of 1,024: the DSP skips a frame now and then that the ColdFire does not count */
#define WINDOW_LEAST_BITS 13u /* at most 72,520 / 14 passes a frame */
#define WINDOW_SUM_FROM 6u    /* the sum of 1,024 frames: bits 6-22, a sixteenth of a pass a frame */
#define WINDOW_SUM_BITS 17u
/* The bit to ask for: its word << 8 | its number. `sum`: the window's sum, else its least. */
static inline unsigned dsp_window_ask(const struct dsp_window *w, int sum)
{
    if (w->step < 2u) return 0;                      /* the serial's bit 0: as it stands, then until it moved */
    return sum ? 3u << 8 | (WINDOW_SUM_FROM + w->step - 2u) : 1u << 8 | (w->step - 2u);
}
/* Its answer, asked for at frame `asked`, read at `now`; 1 once w->value is a whole word. */
static inline int dsp_window_take(struct dsp_window *w, int sum, unsigned bit, uint32_t asked, uint32_t now)
{
    if (w->step < 2u) {
        if (w->step && bit != w->serial) w->step = 2u, w->value = 0;
        else w->step = 1u, w->from = asked;
        w->serial = bit;
        return 0;
    }
    w->value |= (uint32_t)bit << ((sum ? WINDOW_SUM_FROM : 0u) + w->step - 2u);
    if (++w->step < 2u + (sum ? WINDOW_SUM_BITS : WINDOW_LEAST_BITS)) return 0;
    w->step = 0;
    return now - w->from < WINDOW_FRAMES;
}
