// SPDX-License-Identifier: GPL-2.0-or-later
// Sidechain Shaper (SC SHAPER): chosen tracks, and the AUDIO IN jacks, duck to a volume shape in time.
//
// While any track is chosen, every voice leaves the analog main bus and comes back through the DAC: once an audio
// block (the base's ev_fx_sends, after stock has read this block's voices and before the returns are mixed) this
// module sets stock's main-disable mask to all voices and adds each voice, panned as stock pans it, to the PRE
// return pair of the block's output slot. The chosen tracks' voices, and AUDIO IN when chosen, go through one gain:
// the curve at the quarter note's place, deepened by DEP. With no track chosen it touches nothing.
//
// KEY says what restarts the curve: OFF, every quarter note of the sequencer (the pulses counted from PLAY, never a
// clock of this module's own; nothing ducks while it is stopped); a track, each hit heard in that track's voice;
// IN, each hit heard on AUDIO IN. A key restart runs the curve at the tempo and holds its end until the next hit.
//
// The curve is a shape made from five knobs (dsp.h, sc_build): SHAPE bends the ramp back up, SYMMETRY moves where
// it gets there, SMOOTH rounds the whole loop and OFFSET moves it later in the quarter note. MIX sets how deep. The
// shape is made again when a knob moves, never in the audio block, which reads it a frame at a time; drops are
// slewed over half a millisecond so they do not click.
//
// The page is SC SHAPER, behind COMP on the FX track (the AMP key, pressed again: core_view_pages). Knobs A KEY
// A RATE (the shape's length, 1/16 to four bars, 1/4 by default), B FLIP, C OFFSET, D KEY (a list, as stock's LFO
// destination), E SHAPE, F SYMMETRY, G SMOOTH, H MIX. As on stock's SMPL page the shape takes the whole width and
// the names sit where their knobs are; a turned knob shows its value for a moment. Trig keys 1-12 choose the
// tracks, 13 AUDIO IN, and light while the page is up. The settings are kept with the kit.
#include <stdint.h>

#include "analog-rytm-mk2/pages.h"
#include "analog-rytm-mk2/store.h"
#include "dsp.h"

// ---------------------------------------------------------------- OS 1.74
#define RX_AT 0x80007440                // the receive buffer: MAIN L R, the eight voice slots, AUDIO IN L R
#define RX_WORDS 12
#define RX_IN 10
#define TX_RING_AT 0x80000000           // the output ring, four slots of 32 frames, 16 words a frame
#define TX_SLOT_AT 0x42f92124           // the slot this block writes
#define TX_SLOT_BYTES 2048
#define TX_WORDS 16
#define TX_PRE 12                       // the PRE return pair: 24 bits, negated against the analog bus
#define MAIN_OFF_AT 0x80006466          // the main-disable mask: physical voices 7,6,5,4,0,1,2,3 from bit 7
#define VCA_L_AT 0x800063ca             // the main bus's left and right VCA words, a halfword a physical voice
#define VCA_R_AT 0x800063da
#define VOICE_SLOT_AT 0x401ef480        // physical voice -> receive slot (longs, 0..7)
#define VOICE_TRACK_AT 0x40291138       // physical voice -> the track playing it (bytes)
#define TEMPO_AT 0x40287ffc             // BPM x 120
#define MCLOCK_AT 0x8000fe54            // the musical clock: + 2 x tempo a block
#define SEQ_PULSE_AT 0x405c8b20         // the sequencer's next pulse on that clock (900,000 a pulse, 24 a quarter)
#define SEQ_STEP_AT 0x405c8c94          // its master step, 1 at PLAY
#define SEQ_PULSE_N_AT 0x405c8c96       // its pulse in that step
#define SEQ_PLAYING_AT 0x405c8cf8
#define SEQ_PATTERN_AT 0x405c8d04
#define PATTERNS_AT 0x407dd8e3          // the live patterns, 85,760 bytes each
#define PATTERN_BYTES 85760
#define PAT_SPEED 85690                 // 0..6, an index into SPEED_PULSES
#define SPEED_PULSES_AT 0x401db6f8      // pulses a step: 3, 4, 6, 8, 12, 24, 48
#define PULSE 900000
#define IS_KEY_HELD_AT 0x40081c28
#define PROJECT_AT 0x4017fa0a           // the project singleton
#define PROJECT_KIT 352                 // project + 352: the active kit
#define KIT_TRACK_SOUND_AT 0x400a67ca   // (kit, track) -> the track's sound accessor
#define ACC_LIVE_SOUND 0x28             // its vtable: the live sound
#define KIT_SOUND0 42                   // a live kit's first sound
#define FILLRECT_AT 0x40070726
#define TEXT_DRAW_AT 0x4007154c
#define TEXT_FONT_AT 0x40071be8
#define TEXT_CTX_AT 0x417e389c
#define LED_MANAGER_AT 0x401822f6       // () -> the LED manager
#define LED_SET_AT 0x400a05aa           // (manager, led, mode, colour, level)
#define COMP_LEDS_STOCK_AT 0x40078408   // the compressor view's LED slot as stock has it (0x401e146c)
#define LED_REGION_TRIGS 1

#define FRAMES 32
#define VOICES 8
#define TRACKS 12
#define TARGET_IN (1 << 12)             // the targets' bit for AUDIO IN
#define SC_DUCK_IN 1                    // AUDIO IN into the mix, ducked (trig 13)
#define IN_OPEN 128                     // AUDIO IN's gate: opens above about -66 dBFS (19-bit peak)
#define IN_HOLD 300                     // and closes about 200 ms (blocks) after the last block above it
#define IN_RAMP 8                       // its fade a frame, of 256: in or out over one block
#define KEY_BIT(k) ((k) >= 1 && (k) <= KEY_IN ? 1u << ((k) - 1) : 0u)   // the key's own target bit: never ducked
#define KEY_OFF 0
#define KEY_IN 13                       // 1..12 the tracks
#define G_VOICE 11300                   // a voice's gain into PRE at centre pan, Q15 x 2 (MAIN level as stock on a unit, SCD2)
#define G_IN 5650                        // AUDIO IN's, a side

typedef unsigned long word_t;
typedef unsigned (*is_key_held_t)(int key);
typedef word_t (*singleton_t)(void);
typedef word_t (*kit_track_sound_t)(void *kit, int track);
typedef void (*fillrect_t)(void *bmp, int x0, int y0, int x1, int y1, int colour);
typedef void (*text_draw_t)(void *bmp, void *font, int x, int y, int centred, int a5, const char *width, const char *fmt, ...);
typedef word_t (*text_font_t)(void *ctx);
typedef word_t (*led_manager_t)(void);
typedef void (*led_set_t)(void *manager, int led, int mode, int colour, int level);
typedef void (*view_leds_t)(void *view, uint32_t *regions);

// ---------------------------------------------------------------- settings
// The kit fields: sidechain_kit TGT 13 bits (tracks 1-12, then IN), KEY 4 (0 OFF, 1-12 a track, 13 IN), MIX 7
// kept as 127 - MIX (a new kit ducks fully), RATE 3 kept xor 1/4's index (0 is 1/4), FLIP 2; sidechain_shape
// SHAPE 7 and SYMMETRY 7 (two's complement, -64..+63), SMOOTH 7 and OFFSET 7 (0..127). Every field 0 is the
// default: a quarter-note ramp, full depth.
STORE_FIELD(sidechain_kit);
STORE_FIELD(sidechain_shape);
#define F_TGT(v) ((v) & 0x1fff)
#define F_KEY(v) (((v) >> 13) & 15)
#define F_MIX(v) (127 - (int)(((v) >> 17) & 127))
#define RATE_DEC(s) ((s) == 5 ? 0 : ((s) ^ 2) + 1)    // stored 0 is 1/4 as in earlier builds; 5, unused then, 1/32
#define RATE_ENC(r) ((r) == 0 ? 5 : ((r) - 1) ^ 2)
#define F_RATE(v) ((int)RATE_DEC(((v) >> 24) & 7))
#define F_FLIP(v) ((int)(((v) >> 27) & 3))
#define F_MAKE(tgt, key, mix, rate, flip) ((unsigned)(tgt) | (unsigned)(key) << 13 | (unsigned)(127 - (mix)) << 17 \
    | (unsigned)RATE_ENC(rate) << 24 | (unsigned)(flip) << 27)
#define F_WITH(c, tgt, key, mix) F_MAKE(tgt, key, mix, F_RATE(c), F_FLIP(c))
#define S_GET(v, n) ((int)(((v) >> (7 * (n))) & 127))
#define S_SIGNED(n) ((n) < 2)           // SHAPE and SYMMETRY are signed
#define KEYS 14                         // OFF, BD..CB, IN
#define KNOBS 8                         // A RATE, B FLIP, C OFFSET, D KEY, E SHAPE, F SYMMETRY, G SMOOTH, H MIX
#define ENC_RATE 0
#define ENC_FLIP 1
#define ENC_KEY 3
#define ENC_MIX 7

static volatile unsigned cfg;           // the live kit's fields, as the audio block reads them
static volatile unsigned cfg_shape;
static unsigned short tabs[2][SC_POINTS + 1];   // the shape, two copies: the audio block reads tabs[tab_cur]
static volatile int tab_cur;
static unsigned tab_made = ~0u;         // the cfg_shape and FLIP tabs[tab_cur] was made from

static int shape_knob(unsigned v, int n)        // n 0..3: SHAPE, SYMMETRY, SMOOTH, OFFSET
{
    int x = S_GET(v, n);
    return S_SIGNED(n) && x > 63 ? x - 128 : x;
}

// The shape from the kit's knobs, into the copy the audio block is not reading; then it reads that one.
static void shape_make(void)
{
    unsigned v = cfg_shape, flip = (unsigned)F_FLIP(cfg), made = v | flip << 28;
    int next = !tab_cur;
    if (made == tab_made)
        return;
    sc_build(tabs[next], shape_knob(v, 0), shape_knob(v, 1), shape_knob(v, 2), shape_knob(v, 3) * SC_POINTS / 127,
             (int)flip);   // PHASE 127 is the whole loop round: where 0 is
    tab_cur = next;
    tab_made = made;
}

static void *live_kit(void)
{
    char *project = (char *)((singleton_t)PROJECT_AT)();
    void *acc, *sound;
    if (!project)
        return 0;
    acc = (void *)((kit_track_sound_t)KIT_TRACK_SOUND_AT)(project + PROJECT_KIT, 0);
    if (!acc)
        return 0;
    sound = (void *)(*(word_t (***)(void *))acc)[ACC_LIVE_SOUND / 4](acc);
    return sound ? (char *)sound - KIT_SOUND0 : 0;
}

static void cfg_set(unsigned v)
{
    void *kit = live_kit();
    cfg = v;
    shape_make();
    if (kit)
        core_store_set(STORE(sidechain_kit), kit, 0, v);
}

static void shape_set(int n, int x)
{
    void *kit = live_kit();
    unsigned v = (cfg_shape & ~(127u << (7 * n))) | ((unsigned)x & 127) << (7 * n);
    cfg_shape = v;
    shape_make();
    if (kit)
        core_store_set(STORE(sidechain_shape), kit, 0, v);
}

// ---------------------------------------------------------------- audio
#define SLEW (SC_UNITY / 24)            // the most the gain falls in a frame: silence in half a millisecond
#define RISE (SC_UNITY / 192)           // the gain's return to unity when the key stops: about 4 ms

struct sc_state {
    unsigned since;                     // key mode: Q24 since the last hit, held at SC_PHASE_END
    unsigned shown;                     // the curve's place last shown, Q24 (the page's playhead)
    int count, last_pulse, was_playing; // the sequencer's pulses since PLAY, counted from its own records
    int gain;                           // the ducked group's gain as the last frame left it, Q15
    int routed;                         // the voices go through the DAC
    int ducking;                        // a curve is running (the playhead shows)
    int idle_from;                      // key mode: the frame this block from which no hit runs, the gain back to unity
    int in_hold, in_g;                  // AUDIO IN's gate: blocks left open, and its gain of 256
    struct sc_detect det;
};
static struct sc_state st __attribute__((aligned(16))) = { SC_PHASE_END, 0, 0, 0, 0, SC_UNITY, 0, 0, FRAMES, 0, 0, { 0, 1000 } };

// The quarter note's phase from the sequencer, Q16, or -1 while it is stopped. Counted as stock counts its own
// steps: a (re)start, or a pulse that is not the one after the last, counts again from the master step and pulse.
static int seq_phase(int period)
{
    int pulse = *(volatile int *)SEQ_PULSE_AT, clock = *(volatile int *)MCLOCK_AT;
    int playing = *(volatile int *)SEQ_PLAYING_AT != 0;

    if (!playing) {
        st.was_playing = 0;
        return -1;
    }
    if (!st.was_playing || (pulse != st.last_pulse && pulse - st.last_pulse != PULSE)) {
        int p = *(volatile signed char *)SEQ_PATTERN_AT, speed = 2, pps, step, n;
        if (p >= 0 && p < 128)
            speed = ((volatile signed char *)PATTERNS_AT)[PATTERN_BYTES * p + PAT_SPEED];
        if (speed < 0 || speed > 6)
            speed = 2;
        pps = ((const int *)SPEED_PULSES_AT)[speed];
        step = *(volatile unsigned short *)SEQ_STEP_AT;
        n = *(volatile unsigned char *)SEQ_PULSE_N_AT;
        if (n >= pps) n = pps - 1;
        st.count = (step - 1) * pps + n;
    } else if (pulse != st.last_pulse) {
        st.count++;
    }
    st.was_playing = 1;
    st.last_pulse = pulse;
    if (st.count >= 24 * 4096) st.count -= 24 * 4096;
    return (int)sc_cycle_phase(st.count, pulse - clock, period);
}

static inline int mag16(int32_t w)
{
    int v = w >> 16;
    return v < 0 ? -v : v;
}

// The key's level this block, a frame at a time into m[]; its peak, or -1 when nothing plays the key.
static int key_levels(int key, int *m)
{
    volatile int32_t *rx = (volatile int32_t *)RX_AT;
    int word = -1, p, n, pk = 0;

    if (key == KEY_IN)
        word = RX_IN;
    else
        for (p = 0; p < VOICES; p++)
            if (((volatile unsigned char *)VOICE_TRACK_AT)[p] == key - 1) {
                word = 2 + (((volatile int *)VOICE_SLOT_AT)[p] & 7);
                break;
            }
    if (word < 0)
        return -1;
    for (n = 0; n < FRAMES; n++, rx += RX_WORDS) {
        int v = mag16(rx[word]);
        if (key == KEY_IN) {
            int r = mag16(rx[RX_IN + 1]);
            if (r > v) v = r;
        }
        m[n] = v;
        if (v > pk) pk = v;
    }
    return pk;
}

// The shape's gain at a place (Q24; past the end, the shape's end), MIX deep.
static inline int gain_at(unsigned c, unsigned place)
{
    const unsigned short *t = tabs[tab_cur & 1];
    if (place >= SC_PHASE_END)
        return sc_gain(t[SC_POINTS], F_MIX(c));
    return sc_gain(sc_curve(t, place >> 8), F_MIX(c));
}

// This block's target gains, a frame at a time, Q15.
static void block_gains(unsigned c, int *tg)
{
    int key = F_KEY(c), rate = F_RATE(c), per = sc_rate_pulses[rate];
    int d = (int)(sc_phase_step(*(volatile int *)TEMPO_AT) * 24u / (unsigned)per) / FRAMES;   // a frame, this length
    int n, ph = seq_phase(per);

    st.idle_from = FRAMES;

    if (key == KEY_OFF) {
        if (ph < 0) {
            for (n = 0; n < FRAMES; n++) tg[n] = SC_UNITY;
            st.ducking = 0;
            return;
        }
        for (n = 0; n < FRAMES; n++)
            tg[n] = gain_at(c, (((unsigned)ph << 8) + (unsigned)(n * d)) & 0xffffff);
        st.shown = (unsigned)ph << 8;
        st.ducking = 1;
        return;
    }
    {
        int m[FRAMES], pk = key_levels(key, m), onset = FRAMES;
        if (sc_detect_block(&st.det, pk < 0 ? 0 : pk))
            for (onset = 0; onset < FRAMES - 1 && m[onset] * 2 < pk; onset++)
                ;
        for (n = 0; n < FRAMES; n++) {
            if (n == onset)
                st.since = 0;
            else if (st.since < SC_PHASE_END)
                st.since = st.since + (unsigned)d > SC_PHASE_END ? SC_PHASE_END : st.since + (unsigned)d;
            tg[n] = st.since < SC_PHASE_END ? gain_at(c, st.since) : SC_UNITY;   // muted or silent key: no effect
            if (st.since >= SC_PHASE_END && st.idle_from > n)
                st.idle_from = n;
        }
        st.shown = st.since;
        st.ducking = st.since < SC_PHASE_END;
    }
}
#ifdef SC_STATS
// Development builds only (build.json cflags -DSC_STATS, never released): MAIN's mean |level| a block, routed or
// not, while a voice plays, for rytm_link.py mem.
struct sc_stats { uint32_t magic, blocks, sum[2], n[2]; };
volatile struct sc_stats sidechain_stats __attribute__((aligned(16))) = { 0x53435354 };
static void stats_block(int routed)
{
    volatile int32_t *rx = (volatile int32_t *)RX_AT;
    uint32_t m = 0, v = 0;
    int n, s;
    for (n = 0; n < FRAMES; n++, rx += RX_WORDS) {
        int a = rx[0] >> 8;
        m += (uint32_t)(a < 0 ? -a : a) >> 5;
        for (s = 2; s < 10; s++) v |= (uint32_t)mag16(rx[s]) > 64;
    }
    sidechain_stats.blocks++;
    if (v) { sidechain_stats.sum[routed] += m >> 8; sidechain_stats.n[routed]++; }
}
#endif

// A Q15 x 16-bit product at the PRE words' 24-bit scale.
#define MUL(y, c) (((y) * (c)) >> 7)

// One frame's voices of one group into l and r: each voice's 16-bit sample by its two coefficients.
#define GROUP(list, nv, l, r) do { int _i; for (_i = 0; _i < (nv); _i++) { \
    const struct sc_voice *_v = &(list)[_i]; int _y = rx[_v->word] >> 16; \
    (l) += MUL(_y, _v->cl); (r) += MUL(_y, _v->cr); } } while (0)

struct sc_voice { int word, cl, cr; };

void sidechain_fx_sends(int *delay_send, int *reverb_send)
{
    static struct sc_voice va[VOICES], vb[VOICES];  // the plain voices and the ducked ones, this block
    unsigned c = cfg, tgt = F_TGT(c) & ~KEY_BIT(F_KEY(c)) & (SC_DUCK_IN ? ~0u : ~(unsigned)TARGET_IN), mask;
    volatile int32_t *rx = (volatile int32_t *)RX_AT, *pre;
    int p, n, na = 0, nb = 0, g, in_on, tg[FRAMES];

    (void)delay_send;
    (void)reverb_send;
#ifdef SC_STATS
    stats_block(tgt != 0);
#endif
    if (!tgt || tab_made == ~0u) {      // nothing chosen, or no shape made yet: stock's routing
        st.routed = 0;
        st.gain = SC_UNITY;
        return;
    }
    mask = *(volatile unsigned char *)MAIN_OFF_AT;            // stock's own routing, read before it is replaced
    *(volatile unsigned char *)MAIN_OFF_AT = 0xff;
    st.routed = 1;

    for (p = 0; p < VOICES; p++) {
        static const unsigned char bit[VOICES] = { 3, 2, 1, 0, 4, 5, 6, 7 };
        unsigned wl = ((volatile unsigned short *)VCA_L_AT)[p], wr = ((volatile unsigned short *)VCA_R_AT)[p];
        int t = ((volatile unsigned char *)VOICE_TRACK_AT)[p], f;
        struct sc_voice *v;
        if (mask >> bit[p] & 1 || !(wl | wr))                 // off the main bus in stock's routing, or silent
            continue;
        v = t < TRACKS && (tgt >> t & 1) ? &vb[nb++] : &va[na++];
        v->word = 2 + (((volatile int *)VOICE_SLOT_AT)[p] & 7);
        f = (int)((wl << 15) / (wl + wr));
        v->cl = (G_VOICE * f) >> 15;
        v->cr = G_VOICE - v->cl;
    }
    in_on = SC_DUCK_IN && (tgt & TARGET_IN) != 0;
    if (in_on) {                        // the gate: no input, nothing of its noise floor in the mix
        volatile int32_t *q = rx;
        int pk = 0, a;
        for (n = 0; n < FRAMES; n++, q += RX_WORDS) {
            a = q[RX_IN] >> 13; if (a < 0) a = -a; if (a > pk) pk = a;
            a = q[RX_IN + 1] >> 13; if (a < 0) a = -a; if (a > pk) pk = a;
        }
        if (pk > IN_OPEN) st.in_hold = IN_HOLD;
        else if (st.in_hold) st.in_hold--;
    } else
        st.in_g = st.in_hold = 0;

    block_gains(c, tg);
    g = st.gain;

    pre = (volatile int32_t *)(TX_RING_AT + (*(volatile int32_t *)TX_SLOT_AT & 3) * TX_SLOT_BYTES) + TX_PRE;
    for (n = 0; n < FRAMES; n++, rx += RX_WORDS, pre += TX_WORDS) {
        int al = 0, ar = 0, bl = 0, br = 0, l, r;
        g = tg[n] < g - SLEW ? g - SLEW : tg[n];       // falls at most SLEW a frame; rises with the curve
        if (n >= st.idle_from && g > st.gain + RISE)    // back to unity once the key is quiet: gently
            g = st.gain + RISE;
        st.gain = g;
        GROUP(va, na, al, ar);
        GROUP(vb, nb, bl, br);
        if (in_on) {                    // 19 bits of AUDIO IN, as Audio In FX reads it: 16 left a grain on quiet input
            int want = st.in_hold ? 256 : 0;
            st.in_g += st.in_g < want ? IN_RAMP : st.in_g > want ? -IN_RAMP : 0;
            if (st.in_g) {
                bl += ((rx[RX_IN] >> 13) * G_IN >> 10) * st.in_g >> 8;
                br += ((rx[RX_IN + 1] >> 13) * G_IN >> 10) * st.in_g >> 8;
            }
        }
        // the group by the gain in two parts, 32-bit each: the top bits, then the nine below them
        l = (pre[0] << 8 >> 8) - al - (((bl >> 9) * g >> 6) + ((bl & 511) * g >> 15));
        r = (pre[1] << 8 >> 8) - ar - (((br >> 9) * g >> 6) + ((br & 511) * g >> 15));
        if (l > 0x7fffff) l = 0x7fffff; else if (l < -0x800000) l = -0x800000;
        if (r > 0x7fffff) r = 0x7fffff; else if (r < -0x800000) r = -0x800000;
        pre[0] = l & 0xffffff;
        pre[1] = r & 0xffffff;
    }
    st.gain = g;
}

// ---------------------------------------------------------------- the page
#define PAGE_SC 14                      // a page id no stock page or other module uses
#define VIEW_PAGES 124                  // a view: its page list (core's copy)
#define VIEW_SEL 140                    // and the selected index in it
#define KEY_FUNC 0x80
#define KEY_TRIG_LAST 0x0f
#define KEY_LEFT 0x40
#define KEY_RIGHT 0x41
#define KEY_UP 0x42
#define KEY_DOWN 0x43
#define KEY_YES 0x44
#define KEY_NO 0x45
#define KEY_PUSH_A 0x70
#define KEY_PUSH_KEY (KEY_PUSH_A + ENC_KEY)   // knob D's press
#define KEY_PUSH_FLIP (KEY_PUSH_A + ENC_FLIP) // knob B's press
#define KEY_PUSH_H 0x77
#define KEY_PRESSED 1
#define KEY_REPEAT 8
#define CTRL_REDRAW 0x20
#define LED_STEADY 1                    // steady, as stock's playhead (modes 0 and 4 are off on a unit)
#define LED_BLINK 2                     // blinking (modes 2 and 3 blink on a unit)
#define LED_COLOUR 6                    // the colour the probe lit at every level (SCDB, on a unit)
#define LED_DIM 1                       // a track not chosen: barely lit
#define LED_FULL 15                     // a chosen track, and the key
#define LIST_ROWS 6                     // as stock's SMPL slot list
#define LIST_DETENTS 2                  // a list moves a row every two detents, whatever the knob's speed
#define LIST_DETENTS_INV 3              // INV's short list felt faster at two (on a unit)

static char *sc_view;                   // the COMP view, as core last asked shown with it
static int asked, page_up, redraw;
static int list_open, list_cursor, list_first, list_turns;  // 0, or the knob whose list is open + 1 (RATE, INV, KEY)

static const struct core_page sc_page = { PAGE_SC, "SC SHAPER", { 0 } };

static const struct core_page *sc_info(int32_t page)
{
    (void)page;
    asked = 1;
    return &sc_page;
}

static int32_t sc_shown(void *view)
{
    sc_view = (char *)view;
    return 1;
}

const struct core_page_fn sidechain_page_fn = { PAGE_SC, sc_info };
const struct core_view_page sidechain_view = { CORE_VIEW_COMP, PAGE_SC, sc_shown };

#define BRAIN_AT 0x419f28f8             // stock's UI brain: +32 its view manager
#define MANAGER_LIST 20                 // the manager's list of views, the sentinel
#define MANAGER_LAST 24                 // its top node; a node's previous at +4, its view at +8
#define VT_SCENE_FX 0x401e2ee8          // scene and performance mode: above the page, drawing it as it is
#define VT_PERF_FX 0x401e2a54
#define VT_SCENE 0x401e305c
#define VT_PERF 0x401e26c4
#define VT_SAMPLER_LEDS 0x4023502c      // views stock keeps above the pages, drawing nothing over them
#define VT_QUICK_PERF 0x402310a8        // (read on a unit by their RTTI names, OS 1.74)
#define VT_HELP_BUBBLE 0x401cbf84
#define VT_PATTERN_SEL 0x401cccb4
#define VT_QUICK_MUTE 0x401e2bbc         // MUTE and CHRO modes: the page in sight, the trigs and their LEDs stock's
#define VT_CHROM_PADS 0x401e1394
#define VT_PLAY_MODE 0x40234f80          // PLAY held: the same

static int pad_mode;                    // MUTE, CHRO or PLAY held is over the page

// The COMP view is the top of stock's view stack, or under only views that leave the page in sight: a menu (SETTINGS,
// PROJECT, GLOBAL) over it hides the page, and the page must not draw over the menu.
static int view_on_top(char *v)
{
    char *brain = *(char *volatile *)BRAIN_AT, *views = brain ? *(char **)(brain + 32) : 0, *node;
    int n;
    pad_mode = 0;
    if (!views)
        return 0;
    for (node = *(char **)(views + MANAGER_LAST), n = 0; node && node != views + MANAGER_LIST && n < 32;
         node = *(char **)(node + 4), n++) {
        char *view = *(char **)(node + 8);
        unsigned vt;
        if (!view)
            continue;
        if (view == v)
            return 1;
        vt = *(unsigned *)view;
        if (vt == VT_QUICK_MUTE || vt == VT_CHROM_PADS || vt == VT_PLAY_MODE) {
            pad_mode = 1;
            continue;
        }
        if (vt != VT_SCENE_FX && vt != VT_PERF_FX && vt != VT_SCENE && vt != VT_PERF && vt != VT_SAMPLER_LEDS
            && vt != VT_QUICK_PERF && vt != VT_HELP_BUBBLE && vt != VT_PATTERN_SEL)
            return 0;
    }
    return 0;
}

static int view_on_page(void)
{
    char *v = sc_view;
    return v && (*(int **)(v + VIEW_PAGES))[*(int *)(v + VIEW_SEL)] == PAGE_SC && view_on_top(v);
}

static int up(void)
{
    return page_up && view_on_page();
}

// -------- the trig LEDs: the compressor view's LED slot (0x401e146c, stock's does nothing). On the page, trigs
// 1-13 show the chosen tracks lit, the rest dim and the key blinking; the views below are told the trig region is
// taken. The trig keys ignore the colour, so brightness and blinking carry the meaning.
static void leds_paint(void)
{
    void *mgr = (void *)((led_manager_t)LED_MANAGER_AT)();
    unsigned c = cfg, tgt = F_TGT(c) & ~KEY_BIT(F_KEY(c));
    int i;
    for (i = 0; i < 16; i++) {
        int key = F_KEY(c) == i + 1 || (i == 12 && F_KEY(c) == KEY_IN);
        if (i >= 13 || (i == 12 && !SC_DUCK_IN && !key))
            ((led_set_t)LED_SET_AT)(mgr, i, 0, 0, 0);
        else
            ((led_set_t)LED_SET_AT)(mgr, i, key ? LED_BLINK : LED_STEADY, LED_COLOUR,
                                    key || tgt >> i & 1 ? LED_FULL : LED_DIM);
    }
}

void sidechain_leds(void *view, uint32_t *regions)
{
    if (up() && !pad_mode && regions && (*regions & LED_REGION_TRIGS)) {
        leds_paint();
        *regions &= ~(uint32_t)LED_REGION_TRIGS;
    }
    ((view_leds_t)COMP_LEDS_STOCK_AT)(view, regions);
}

// -------- drawing: y counts down from the top row (0) here
static void *g_bmp;
static unsigned *g_words;
static int g_w, g_h, g_stride;

static void px(int x, int y, int on)
{
    int r = 63 - y;
    unsigned *w, b;
    if (x < 0 || x >= g_w || x >= 128 || r < 0 || r >= g_h || y < 0)
        return;
    w = g_words + x * g_stride + (r >> 5);
    b = 0x80000000u >> (r & 31);
    if (on) *w |= b;
    else *w &= ~b;
}

static void rect(int x0, int y0, int x1, int y1, int on)
{
    ((fillrect_t)FILLRECT_AT)(g_bmp, x0, 63 - y1, x1, 63 - y0, on);
}

static void box(int x0, int y0, int x1, int y1)
{
    rect(x0 + 1, y0, x1 - 1, y0, 1); rect(x0 + 1, y1, x1 - 1, y1, 1);
    rect(x0, y0 + 1, x0, y1 - 1, 1); rect(x1, y0 + 1, x1, y1 - 1, 1);
}

static void text_w(int cx, int y, const char *width, const char *t)
{
    void *font = (void *)((text_font_t)TEXT_FONT_AT)((void *)TEXT_CTX_AT);
    ((text_draw_t)TEXT_DRAW_AT)(g_bmp, font, cx, 63 - y, 1, 0, width, "%s", t);
}


static void number(int cx, int y, int v, int sign)
{
    void *font = (void *)((text_font_t)TEXT_FONT_AT)((void *)TEXT_CTX_AT);
    ((text_draw_t)TEXT_DRAW_AT)(g_bmp, font, cx, 63 - y, 1, 0, "XXXX", sign ? "%+d" : "%d", v);
}

static const char track_name[KEYS][4] = { "OFF", "BD", "SD", "RS", "CP", "BT", "LT", "MT", "HT", "CH", "OH", "CY", "CB", "IN" };

// The shape, MIX deep, with the playhead: x0..x1, y0 (unity) .. y1 (silence).
static void graph(unsigned c, int x0, int y0, int x1, int y1)
{
    int x, last = -1, w = x1 - x0, h = y1 - y0;
    box(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
    for (x = 0; x <= w; x++) {
        int g = gain_at(c, (unsigned)(x * 65535 / w) << 8), y = y1 - g * h / SC_UNITY, k;
        if (last >= 0)
            for (k = last < y ? last : y; k <= (last < y ? y : last); k++) px(x0 + x, k, 1);
        else px(x0 + x, y, 1);
        last = y;
    }
    if (st.routed && st.ducking)
        for (x = y0; x <= y1; x += 2) px(x0 + (int)((st.shown >> 8) * (unsigned)w >> 16), x, 1);
}

// Stock's small list font, 3x5: each glyph five rows of three pixels, the top row first.
static const char glyph_chars[] = "0123456789ABCDEFGHILMNOPRSTUVYZ+/";
static const unsigned short glyph_bits[] = {
    0x7b6f, 0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf, 0x7bed, 0x6bae, 0x7927, 0x6b6e, 0x79e7, 0x79e4,
    0x796f, 0x5bed, 0x7497, 0x4927, 0x5fed, 0x6b6d, 0x7b6f, 0x7be4, 0x6bad, 0x79cf, 0x7492, 0x5b6f, 0x5b6a, 0x5a92, 0x72a7, 0x05d0, 0x12a4
};

static void small_text(int x, int y, const char *t, int on)
{
    for (; *t; t++) {
        const char *g = glyph_chars;
        int i;
        if (*t == ':') { px(x, y + 1, on); px(x, y + 3, on); x += 2; continue; }
        while (*g && *g != *t) g++;
        if (*g)
            for (i = 0; i < 15; i++)
                if (glyph_bits[g - glyph_chars] >> (14 - i) & 1) px(x + i % 3, y + i / 3, on);
        x += 4;
    }
}

static const char flip_long[4][11] = { "OFF", "HORIZONTAL", "VERTICAL", "BOTH" };

static const char rate_name[SC_RATES][5] = { "1/32", "1/16", "1/8", "1/4", "1/2", "1/1", "2/1", "4/1" };

static int list_count(void)
{
    return list_open == ENC_FLIP + 1 ? 4 : KEYS;
}

// The open list over the right of the page, as stock's SMPL slot list: six rows, the cursor's row highlighted,
// a scroll bar at the edge.
static void draw_list(void)
{
    int n = list_count(), i, y;
    rect(68, 9, 127, 54, 0);
    for (i = 0; i < LIST_ROWS && list_first + i < n; i++) {
        int k = list_first + i, ty = 12 + i * 7, on = k == list_cursor, j = 0;
        const char *t = list_open == ENC_FLIP + 1 ? flip_long[k] : k == KEY_IN ? "AUDIO IN" : track_name[k];
        char buf[16];
        if (k >= 10) buf[j++] = (char)('0' + k / 10);
        buf[j++] = (char)('0' + k % 10);
        buf[j++] = ':';
        while (*t && j < 15) buf[j++] = *t++;
        buf[j] = 0;
        if (on)
            rect(72, ty - 1, 122, ty + 5, 1);
        small_text(73, ty, buf, !on);
    }
    for (y = 10; y <= 53; y++)
        px(y & 1 ? 126 : 125, y, 1);
    if (n > LIST_ROWS) {
        int th = 44 * LIST_ROWS / n, t0 = 10 + (44 - th) * list_first / (n - LIST_ROWS);
        rect(124, t0, 127, t0 + th - 1, 1);
    } else
        rect(124, 10, 127, 53, 1);
}

// The knobs: the shape knob each one turns (dsp.h's order: SHAPE, SYMMETRY, SMOOTH, OFFSET), -1 for the others.
static const signed char knob_shape[KNOBS] = { -1, -1, 3, -1, 0, 1, 2, -1 };
static const char knob_name[KNOBS][4] = { "RAT", "INV", "PHS", "KEY", "SHP", "SYM", "SMO", "MIX" };
#define POP_TICKS 20                    // a turned knob shows its value about a second
static int pop_knob = -1, pop_ticks, rate_turns;

// A knob's name, or its value for a moment while it is being turned.
static void knob_label(unsigned c, unsigned v, int i)
{
    int cx = 16 + (i & 3) * 32, y = i < 4 ? 17 : 52, n = knob_shape[i];
    if (i == ENC_RATE) {                // RATE shows its value, 1/4 by default
        text_w(cx, y, "XXXX", rate_name[F_RATE(c)]);
        return;
    }
    if (i == ENC_KEY) {                 // KEY shows the key once one is chosen
        text_w(cx, y, "XXXX", F_KEY(c) == KEY_OFF ? "KEY" : track_name[F_KEY(c)]);
        return;
    }
    if (i != pop_knob) {
        text_w(cx, y, "XXXX", knob_name[i]);
        return;
    }
    if (i == ENC_MIX)
        number(cx, y, F_MIX(c), 0);
    else {
        int x = shape_knob(v, n);
        number(cx, y, x, S_SIGNED(n) && x != 0);
    }
}

static void draw_page(void *bmp)
{
    char *b = (char *)bmp;
    unsigned c = cfg, v = cfg_shape;
    int i;

    g_bmp = bmp;
    g_w = *(int *)(b + 4);
    g_h = *(int *)(b + 8);
    g_stride = *(int *)(b + 12);
    g_words = *(unsigned **)(b + 16);
    rect(0, 10, 127, 53, 0);            // stock's header and its bottom bar stay
    graph(c, 5, 21, 122, 42);           // the whole width, as stock's SMPL page draws its sample
    for (i = 0; i < KNOBS; i++)         // the names where the knobs sit: A-D over the shape, E-H under it
        knob_label(c, v, i);
    if (list_open)
        draw_list();
}

// ev_draw, after each compose: stock asks the page's info while it draws it.
void sidechain_draw(void *bmp, void *ctrl)
{
    (void)ctrl;
    if (asked)
        page_up = 1;
    asked = 0;
    if (up())
        draw_page(bmp);
    else
        list_open = 0;
}

static unsigned leds_shown = ~0u, leds_age;

// ev_tick, about 20 Hz: the kit's settings into the audio block's copy, and the playhead.
void sidechain_tick(char *ctrl)
{
    void *kit = live_kit();
    if (kit) {
        unsigned v = core_store_get(STORE(sidechain_kit), kit, 0);
        unsigned sh = core_store_get(STORE(sidechain_shape), kit, 0);
        if (v != cfg || sh != cfg_shape) {
            cfg = v;
            cfg_shape = sh;
            redraw = 1;
        }
    }
    shape_make();
    if (up() && !pad_mode) {            // stock repaints the trigs only when it wants to: after a change, here
        unsigned want = F_TGT(cfg) | F_KEY(cfg) << 16;
        if (want != leds_shown || !(++leds_age & 15)) {
            leds_paint();
            leds_shown = want;
        }
    } else
        leds_shown = ~0u;
    if (pop_ticks && !--pop_ticks) {
        pop_knob = -1;
        redraw = 1;
    }
    if (redraw || (up() && st.routed)) {
        redraw = 0;
        ctrl[CTRL_REDRAW] = 1;
    }
}

void sidechain_project(int how, unsigned dropped)
{
    (void)how;
    (void)dropped;
    st.since = SC_PHASE_END;
    st.was_playing = 0;
    list_open = 0;
    redraw = 1;
    tab_made = ~0u;                     // the next tick makes the new kit's shape
}

// Open a knob's list on its current value.
static void list_show(int k)
{
    unsigned c = cfg;
    list_open = k + 1;
    list_cursor = k == ENC_FLIP ? F_FLIP(c) : (int)F_KEY(c);
    list_first = list_cursor > list_count() - LIST_ROWS ? list_count() - LIST_ROWS : list_cursor;
    if (list_first < 0) list_first = 0;
    list_turns = 0;
    redraw = 1;
}

// Move the list's cursor; nothing changes until YES or the knob's press takes it.
static void list_move(int d)
{
    int n = list_count();
    list_cursor += d;
    if (list_cursor < 0) list_cursor = 0;
    if (list_cursor > n - 1) list_cursor = n - 1;
    if (list_cursor < list_first) list_first = list_cursor;
    if (list_cursor >= list_first + LIST_ROWS) list_first = list_cursor - LIST_ROWS + 1;
    redraw = 1;
}

// YES or the knob's press: the cursor's choice, and the list closes.
static void list_take(void)
{
    unsigned c = cfg;
    if (list_open == ENC_FLIP + 1)
        cfg_set(F_MAKE(F_TGT(c), F_KEY(c), F_MIX(c), F_RATE(c), (unsigned)list_cursor));
    else
        cfg_set(F_WITH(c, F_TGT(c) & ~KEY_BIT(list_cursor), (unsigned)list_cursor, F_MIX(c)));   // the new key is never ducked
    list_open = 0;
    redraw = 1;
}

// ev_enc while the page is up, at stock's speed: A RATE, B INV's list, C PHASE, D KEY's list,
// E SHAPE, F SYMMETRY, G SMOOTH, H MIX. A turned knob shows its value in place of its name for a moment.
int sidechain_enc(void *brain, char *event)
{
    int k = *(int *)(event + 12), d = *(int *)(event + 16);
    unsigned c = cfg;

    (void)brain;
    if (!up() || k < 0 || k >= KNOBS)
        return 0;
    if (k == ENC_KEY || k == ENC_FLIP) {
        if (list_open != k + 1)
            list_show(k);
        else if (d) {                   // a detent a turn event, a row every LIST_DETENTS
            if ((d > 0) != (list_turns > 0))
                list_turns = 0;
            list_turns += d > 0 ? 1 : -1;
            int per = k == ENC_FLIP ? LIST_DETENTS_INV : LIST_DETENTS;
            if (list_turns >= per || list_turns <= -per) {
                list_move(list_turns > 0 ? 1 : -1);
                list_turns = 0;
            }
        }
        return 1;
    }
    list_open = 0;                      // another knob closes the list unchosen and turns as usual
    if (k == ENC_RATE) {                // a step every LIST_DETENTS, as the lists move
        if ((d > 0) != (rate_turns > 0))
            rate_turns = 0;
        rate_turns += d > 0 ? 1 : d < 0 ? -1 : 0;
        if (rate_turns >= LIST_DETENTS || rate_turns <= -LIST_DETENTS) {
            int rate = F_RATE(c) + (rate_turns > 0 ? 1 : -1);
            rate_turns = 0;
            rate = rate < 0 ? 0 : rate > SC_RATES - 1 ? SC_RATES - 1 : rate;
            cfg_set(F_MAKE(F_TGT(c), F_KEY(c), F_MIX(c), (unsigned)rate, F_FLIP(c)));
        }
    } else if (k == ENC_MIX) {
        int mix = F_MIX(c) + d;
        pop_knob = k;
        pop_ticks = POP_TICKS;
        cfg_set(F_WITH(c, F_TGT(c), F_KEY(c), mix < 0 ? 0 : mix > 127 ? 127 : mix));
    } else {
        int n = knob_shape[k], x = shape_knob(cfg_shape, n) + d;
        pop_knob = k;
        pop_ticks = POP_TICKS;
        if (S_SIGNED(n))
            x = x < -SC_PARAM ? -SC_PARAM : x > SC_PARAM - 1 ? SC_PARAM - 1 : x;
        else
            x = x < 0 ? 0 : x > SC_KNOB_MAX ? SC_KNOB_MAX : x;
        shape_set(n, x);
    }
    redraw = 1;
    return 1;
}

// ev_key: with a list open, UP and DOWN move, YES or the knob's press take the choice, NO closes it unchanged. Otherwise trig keys
// 1-13 choose the ducked tracks and IN while the page is up (FUNC + trig passes), and knob B's or D's press
// opens its list. Any other key but FUNC and the knobs' presses may leave the page.
int sidechain_key(void *brain, char *event)
{
    int key = *(int *)(event + 12), flags = *(int *)(event + 16), press = (flags & KEY_PRESSED) && !(flags & KEY_REPEAT);

    (void)brain;
    if (list_open && up()) {
        if (key == KEY_UP || key == KEY_DOWN) {
            if (flags & KEY_PRESSED)
                list_move(key == KEY_UP ? -1 : 1);
            return 1;
        }
        if (key == KEY_YES || key == KEY_PUSH_A + list_open - 1) {
            if (press) list_take();
            return 1;
        }
        if (key == KEY_NO) {
            if (press) { list_open = 0; redraw = 1; }
            return 1;
        }
        if ((key <= KEY_TRIG_LAST && !pad_mode) || key == KEY_FUNC || (key >= KEY_PUSH_A && key <= KEY_PUSH_H))
            return 1;
        if (key > KEY_TRIG_LAST)
            list_open = 0;
    }
    if ((key == KEY_PUSH_KEY || key == KEY_PUSH_FLIP) && up()) {
        if (press)
            list_show(key - KEY_PUSH_A);
        return 1;
    }
    if (key != KEY_FUNC && key > KEY_TRIG_LAST && (key < KEY_PUSH_A || key > KEY_PUSH_H)) {
        page_up = 0;                    // it may leave the page: the next compose says whether it did
        asked = 0;
        redraw = 1;
        return 0;
    }
    if (!up() || pad_mode || key > 12 || ((is_key_held_t)IS_KEY_HELD_AT)(KEY_FUNC))
        return 0;
    if (press) {
        unsigned c = cfg;
        if (KEY_BIT(F_KEY(c)) != 1u << key && (key != 12 || SC_DUCK_IN))  // the key's own trig chooses nothing
            cfg_set(F_WITH(c, F_TGT(c) ^ (1u << key), F_KEY(c), F_MIX(c)));
        redraw = 1;
    }
    return 1;
}
