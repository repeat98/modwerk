/* SPDX-License-Identifier: MIT
 *
 * Digitakt Mk1 OS 1.53 and 1.54 adapter for the BoomKick engine.
 *
 * The RAM addresses below are the ones STRING (Alez22, MIT) reads, first
 * found by the digisophie project (MIT); they did not move in OS 1.54.
 * BoomKick needs no firmware routine or table: the pitch comes straight
 * from the track's note and TUNE in semitones.
 */
#include "boomkick.h"

#define BK_MACHINE 11
#define TRACKS 8
#define BLOCK 32u

/* Each track's render machine: core 2.1's export. */
extern volatile uint8_t core_track_machine[TRACKS];
#define MACH(t) (core_track_machine[(t)])
/* Sound parameter block: one int16 per SRC slot, value in the high byte. */
#define VP(t, o) (*(volatile const int16_t *)(unsigned long)(0x80002794u + 106u * (uint32_t)(t) + (uint32_t)(o)))
#define NOTE(t) (*(volatile const int32_t *)(unsigned long)(0x80001f28u + 4u * (uint32_t)(t)))
#define VEL(t) (*(volatile const int16_t *)(unsigned long)(0x80001f18u + 2u * (uint32_t)(t)))
#define TRIG_BITS (*(volatile const uint32_t *)(unsigned long)0x80001228u)

/* SRC slots A..H (byte offsets into VP), SLICE's eight slots; ui.c gives
 * them BoomKick's names, ranges and defaults through machine-pages:
 *   A TUNE  stock                -> pitch
 *   B PNCH  0..127, def 0        -> fast pitch drop, up to an octave
 *   C TONE  0..127, def 64       -> click brightness
 *   D TGHT  0..127, def 0        -> low-cut under the drum (0: off)
 *   E DCAY  0..127, def 64       -> T60 0.1 .. 15 s
 *   F SWEP  0..24,  def 2        -> measured pitch drop, semitones
 *   G SWTM  0..127, def 38       -> its time constant, ms
 *   H CLIK  0..127, def 64       -> click level
 * The engine clamps every value, so an old project or MIDI cannot push one
 * out of range. */
#define P_TUNE 0
#define P_PNCH 2
#define P_TONE 4
#define P_TGHT 6
#define P_DCAY 8
#define P_SWEP 10
#define P_SWTM 12
#define P_CLIK 14

/* An untransposed C4 plays the measured drum's 50 Hz: MIDI note 31.35,
 * in 1/128 semitone. The stock pitch word is in 1/65536 semitone with C4 at 60 << 16
 * (the stock table's ratio 1.0, as STRING and SOPHIE read it). */
#define BK_BASE_Q7 4013
#define BK_C4 (60 << 16)

static struct bk_voice bk_voices[TRACKS];
static uint8_t bk_ready;

static uint8_t bk_u7(int32_t track, int32_t offset)
{ return (uint8_t)(((uint32_t)(uint16_t)VP(track, offset) >> 8) & 0x7fu); }

static void bk_read_params(int32_t track, struct bk_params *p)
{
    int32_t pitch = ((int32_t)VP(track, P_TUNE) - 0x4000) * 256 + NOTE(track);
    p->pitch_q7 = BK_BASE_Q7 + ((pitch - BK_C4) >> 9);
    p->punch = bk_u7(track, P_PNCH);
    p->tone = bk_u7(track, P_TONE);
    p->decay = bk_u7(track, P_DCAY);
    p->sweep = bk_u7(track, P_SWEP);
    p->sweep_ms = bk_u7(track, P_SWTM);
    p->click = bk_u7(track, P_CLIK);
    p->tight = bk_u7(track, P_TGHT);
    p->velocity = (uint8_t)(((uint32_t)(uint16_t)VEL(track) >> 8) & 0x7fu);
}

/**
 * @brief Render every BoomKick track into its block.
 * machine-pages' ev_render_voices handler (order 20: a machine that makes
 * a track's sound), called once per 32-frame block after the stock
 * playback and before AMP/filter. Interrupt level: no firmware calls,
 * static memory only.
 * @param blocks every track's block: 32 samples a track, the sample in the
 *               high 16 bits, as the stock playback leaves it.
 */
void boomkick_render(int32_t *blocks)
{
    uint32_t triggers = TRIG_BITS;
    int32_t track;
    if (!bk_ready) {
        for (track = 0; track < TRACKS; ++track) bk_init(&bk_voices[track]);
        bk_ready = 1;
    }
    for (track = 0; track < TRACKS; ++track) {
        struct bk_voice *v = &bk_voices[track];
        int32_t *block = blocks + BLOCK * (uint32_t)track;
        uint32_t i;
        if (MACH(track) != BK_MACHINE) {
            if (!v->asleep) bk_init(v);
            continue;
        }
        /* Every knob acts live on a ringing kick (locks and LFOs too), so
         * the parameters are read each block while the voice sounds. */
        if ((triggers & (1u << track)) || !v->asleep) {
            struct bk_params p;
            bk_read_params(track, &p);
            bk_set(v, &p);
            if (triggers & (1u << track)) bk_trigger(v, p.velocity);
        }
        bk_render(v, block, BLOCK);
        /* The engine's full scale is half full scale at the source: at STRING's
         * 0.25 FS the kick sat clearly under stock samples on the author's
         * unit (BK03). The engine never exceeds +-65534 (TGHT's overshoot,
         * CLIK's burst), so this never passes full scale. */
        for (i = 0; i < BLOCK; ++i) block[i] = (block[i] >> 1) * 65536;
    }
}
