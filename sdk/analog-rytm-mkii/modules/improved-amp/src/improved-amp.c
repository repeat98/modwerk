// SPDX-License-Identifier: GPL-2.0-only
// Improved AMP (Nathaniel Pavel): the AMP envelope's HOLD order and ATK curve, fine DEC/REL/HLD
// steps, and times on the envelope knobs (HLD in steps), for the Analog Rytm MKII OS 1.74. The
// pre-fade (pre-fade.c, pre-fade.s) and OVR's curve (ovr.s) are beside it.
//
// HOLD (AMP page, id 57) keeps its stored byte, read as: 0 no hold, 1..126 a hold in steps of
// the voice's track (counted from the trig on the musical clock, so it follows the tempo and
// the track's speed), 127 AUTO (hold while the note is on, stock's 0). The decay
// never starts before the attack reaches the top, so every value but AUTO is at least a
// plain attack-decay. Stock's state machine (amp_env_commands 0x40109940) still runs; at
// its record write, improved_amp_voice sets the state it moves to: 1 (gate) or 2 (timed)
// after a trig, and in the timed state 2 or 3 (decay) by its own rule. To know when the
// attack is at the top, it follows each voice's level from the records sent (the level
// itself lives in the voice hardware and is not read back).
//
// ATK, DEC and REL share one curve of round times (tools/curves.json): 0 as fast as the hardware
// goes, then from the envelope's floor (the shortest time the unit was measured to play as its own)
// 0.1 ms steps to 3 ms, 0.2 to 5, 0.5 to 10, 1 to 20, 2 to 30 ms, then equal ratios to 10 s.
//
// ATK (id 56): improved_amp_voice puts the rate from atk_rate (tools/atk_table.py) into the
// attack's records.
//
// DEC and REL (AMP DEC id 58, FILTER DEC id 51, FILTER REL id 53; tools/dec_table.py):
// their stock tables are replaced by our own, through ptr sites in build.json, so stock's
// state machine and record writers read them unchanged. HLD (id 57) is counted in steps here;
// stock's own hold compare is kept from ending a hold (below).
//
// FILTER ATK (id 50) has its own table improved_amp_flt_atk: build.json's ptr site points
// stock's lea at 0x4010d2a8 (the filter envelope's attack table, read for the attack record
// and the state counter alike) at it.
//
// The AMP ATK and DEC and FILTER ATK, DEC and REL knobs show times: an attack's full ramp, a
// decay's or release's time to -60 dB. AMP HLD shows its length in steps.

#include <stdint.h>
#include "hot.h"
#include "analog-rytm-mk2/pages.h"

// IA_UI marks functions that run only in the UI task (keys, knobs, screen, parameter
// text, tick housekeeping), never in the audio block. cold builds them for size, out of the hot
// code, so the module takes less of the RAM all modules share; the rest stays at -O2. No
// behaviour change.
#define IA_UI __attribute__((cold))

typedef uint32_t word_t;

// ---- stock OS 1.74 ----
// (The stock tables of AMP DEC 0x401ee61c and FILTER DEC/REL 0x401ef030 are replaced by
// improved_amp_amp_dec and improved_amp_flt_dec below, through ptr sites; AMP HLD's 0x401ee81c is no
// longer read.)
// amp_env_commands' states: 0 a trig (sends the attack, moves to 1 or 2), 1 gate (holds while the
// note is on, then 3), 2 timed hold, 3 decay, 4 choke, -1 idle. The block that leaves 1 or 2 still
// sends the hold's record.
#define AMP_DECAY improved_amp_amp_dec
#define FLT_DECAY improved_amp_flt_dec
#define REC(id) (0x419a4888 + 84 * (id))            // a parameter's RAM record
#define JUMP_MANAGER(id) (*(volatile word_t *)(REC(id) + 0x4c))
#define JUMP_INVOKER(id) (*(volatile word_t *)(REC(id) + 0x50))
#define STOCK_MANAGER 0x400fe584                    // a stateless lambda's manager

#define ID_F_ATK 50
#define ID_F_DEC 51
#define ID_F_REL 53
#define ID_A_ATK 56
#define ID_A_HLD 57
#define ID_A_DEC 58

// The unit's VCA ramps run faster than the OS's timing model: attack 0.967x, decay 0.918x
// (Rytm MKII: 0.957 and 0.918 on 6 Nov 2026, EV06, a 1 kHz tone, ATK 2 to 380 ms and DEC from
// 1.2 ms; attacks of 2 to 15 ms read 0.976 on 22 Dec, so 0.967 is between the two). The tables are
// built for it; the times shown are scaled to it, in 1/1024.
#define HW_ATTACK 990
#define HW_DECAY 940
// Beside that the hardware has ends of its own, in ticks (1/24 ms): a short amp attack is heard
// shorter than its ramp, a short amp decay and a short filter decay or release longer than their
// fall (the same unit, 22 Dec 2026, BD and SD, 0.2 to 15 ms, the self-oscillating filter as the
// tone). The tables allow for it, so the texts do too. The filter's attack needs nothing.
#define AMP_ATK_EARLY 3
#define AMP_DEC_LATE 3
#define FLT_DEC_LATE 6
// The filter envelope runs at the model's speed (same unit, 6 Nov 2026, through the
// self-oscillating filter's pitch at ~1.3 kHz: attack 1.00x over 3..390 ms, decay and release
// 0.99-1.01x over 47 ms..1.2 s time constants), so FILTER text needs no factor. (An earlier
// low-pitch method, which cut the ends off each segment, had read 0.98x (0.984 used) and 0.90x.)

#define HLD_AUTO 127
#define LEVEL_ATTACK 0x4000007fu    // the trig's attack record (state 0): ramp to 127
#define LEVEL_HOLD 0x0000007fu      // states 1 and 2: the attack continued
#define TOP ((127 << 16) - (1 << 15))   // within half a level of the top

// Generated by tools/atk_table.py: AMP ATK knob -> linear rate coefficient, packed.
static const uint16_t atk_rate[128] = {
    0x0000, 0x3e6d, 0x41fb, 0x45ce, 0x48c4, 0x4b20, 0x4d0c, 0x4ea6,
    0x4fff, 0x524e, 0x544e, 0x560d, 0x5797, 0x58f5, 0x5a2e, 0x5b47,
    0x5c45, 0x5d2c, 0x5dff, 0x5ec0, 0x5f72, 0x602b, 0x615a, 0x6274,
    0x637a, 0x646e, 0x6553, 0x66f2, 0x6862, 0x69a9, 0x6acf, 0x6bd9,
    0x6cc9, 0x6da4, 0x6e6c, 0x6f24, 0x6fce, 0x7280, 0x74ec, 0x76f9,
    0x78bc, 0x7a43, 0x7b9b, 0x7cca, 0x7dd8, 0x7ec9, 0x7fa3, 0x8237,
    0x84ab, 0x86bf, 0x8888, 0x8a14, 0x8b6f, 0x8ca2, 0x8db2, 0x8ea6,
    0x8f81, 0x91fa, 0x9473, 0x968b, 0x9856, 0x99e5, 0x9bbb, 0x9d6a,
    0x9ef4, 0xa0bc, 0xa352, 0xa5b1, 0xa7dd, 0xa9da, 0xabac, 0xad57,
    0xaedf, 0xb08a, 0xb31a, 0xb574, 0xb79a, 0xb993, 0xbb60, 0xbd07,
    0xbe8b, 0xbfee, 0xc265, 0xc4b8, 0xc6da, 0xc8cd, 0xca96, 0xcc38,
    0xcdb8, 0xcf17, 0xd0b1, 0xd2fe, 0xd519, 0xd707, 0xd8cb, 0xda6a,
    0xdbe5, 0xdd40, 0xde7e, 0xdfa2, 0xe159, 0xe341, 0xe501, 0xe69a,
    0xe812, 0xe969, 0xeaa4, 0xebc4, 0xeccc, 0xedbe, 0xee9b, 0xef65,
    0xf03e, 0xf192, 0xf2c9, 0xf3e6, 0xf4eb, 0xf5da, 0xf6b5, 0xf77d,
    0xf835, 0xf8dd, 0xf977, 0xfa04, 0xfa85, 0xfafb, 0xfb67, 0xfbcb,
};

// FILTER ATK knob -> linear rate coefficient (0 -> 127 levels), read by stock through the lea at
// 0x4010d2a8 (attack record and the state counter alike), so full 32-bit words.
const uint32_t improved_amp_flt_atk[128] __attribute__((aligned(4))) = {
    0x00000, 0x48e6b, 0x4d097, 0x4fea8, 0x54128, 0x5752f, 0x59e5b, 0x5bfbf,
    0x5db60, 0x5f29c, 0x60cd9, 0x62f0a, 0x64cd8, 0x6670e, 0x67e49, 0x69304,
    0x6a5a0, 0x6b66e, 0x6c5ad, 0x6d392, 0x6e04a, 0x6ebf9, 0x6f6be, 0x70168,
    0x713e1, 0x72510, 0x73515, 0x75214, 0x76ba0, 0x7824c, 0x7968e, 0x7a8c4,
    0x7b93a, 0x7c82d, 0x7d5d0, 0x7e24e, 0x7edca, 0x80da2, 0x83749, 0x85a7d,
    0x878a2, 0x892bc, 0x8a98f, 0x8bdaf, 0x8cf90, 0x8df8c, 0x8edee, 0x90d85,
    0x936de, 0x959d6, 0x977cc, 0x991bf, 0x9a872, 0x9bc78, 0x9ce43, 0x9de2e,
    0x9ec80, 0xa0a75, 0xa33a8, 0xa5682, 0xa7460, 0xa8e40, 0xaacc5, 0xac8b6,
    0xae24a, 0xaf9b6, 0xb1e50, 0xb4595, 0xb6989, 0xb8a75, 0xba89a, 0xbc433,
    0xbdd79, 0xbf49d, 0xc139c, 0xc3a6b, 0xc5df3, 0xc7e7d, 0xc9c48, 0xcb790,
    0xcd08c, 0xce76c, 0xcfc5f, 0xd1f1c, 0xd423e, 0xd6269, 0xd7fdf, 0xd9ad9,
    0xdb38d, 0xdca2b, 0xddee2, 0xdf1da, 0xe0673, 0xe2643, 0xe4365, 0xe5e12,
    0xe7680, 0xe8cdf, 0xea15b, 0xeb41e, 0xec54b, 0xed507, 0xee36e, 0xef09f,
    0xefcb4, 0xf0f89, 0xf23cb, 0xf3659, 0xf4757, 0xf56e5, 0xf6525, 0xf7231,
    0xf7e23, 0xf8915, 0xf9319, 0xf9c47, 0xfa4ad, 0xfac5f, 0xfb36b, 0xfb9df,
    0xfbfc7, 0xfc531, 0xfca25, 0xfceaf, 0xfd2d7, 0xfd6a5, 0xfda21, 0xfdd51,
};

// AMP DEC knob -> one-pole coefficient (time to -60 dB, for the VCA at 0.918x), read by stock
// through the lea at 0x40109bee.
const uint32_t improved_amp_amp_dec[128] __attribute__((aligned(4))) = {
    0x00000, 0x0fd14, 0x14b18, 0x186bb, 0x1b44b, 0x1d828, 0x1f517, 0x219d0,
    0x241af, 0x2638b, 0x280a5, 0x299ec, 0x2b015, 0x2c3ab, 0x2d519, 0x2e4b6,
    0x2f2c7, 0x2ff84, 0x31636, 0x32b62, 0x33ece, 0x350af, 0x36132, 0x3707d,
    0x37eb2, 0x38bed, 0x39848, 0x3aeae, 0x3c275, 0x3d40b, 0x3e3c8, 0x3f1f4,
    0x3fec8, 0x414e3, 0x42a30, 0x43db8, 0x44fb1, 0x476ea, 0x4979c, 0x4b348,
    0x4cb02, 0x4df94, 0x4f193, 0x502ec, 0x51f29, 0x5386f, 0x54f2e, 0x5767a,
    0x5973a, 0x5b2f1, 0x5cab3, 0x5df4b, 0x5f150, 0x6026d, 0x61eb2, 0x637fe,
    0x64ec2, 0x67615, 0x696dc, 0x6b297, 0x6ca5d, 0x6def8, 0x6f746, 0x71b10,
    0x743d4, 0x76929, 0x78b5a, 0x7aaa8, 0x7c754, 0x7e196, 0x7f9a2, 0x81f4d,
    0x847a2, 0x86c90, 0x88e62, 0x8ad5b, 0x8c9b7, 0x8e3b0, 0x8fb79, 0x92283,
    0x94a67, 0x96eef, 0x99063, 0x9af06, 0x9cb14, 0x9e4c4, 0x9fc4b, 0xa23ad,
    0xa4b22, 0xa6f44, 0xa905b, 0xaaea8, 0xaca68, 0xae3d1, 0xafb16, 0xb20ca,
    0xb47d1, 0xb6b8e, 0xb8c48, 0xbaa41, 0xbc5b3, 0xbded5, 0xbf5d9, 0xc15d9,
    0xc3c73, 0xc5fcd, 0xc802b, 0xc9dd0, 0xcb8f5, 0xcd1d1, 0xce895, 0xcfd6d,
    0xd2109, 0xd43ff, 0xd6404, 0xd8155, 0xd9c2f, 0xdb4c5, 0xdcb49, 0xddfe7,
    0xdf2c9, 0xe0826, 0xe27d1, 0xe44d1, 0xe5f5f, 0xe77b0, 0xe8df5, 0xea25a,
};

// FILTER DEC and REL knob -> coefficient (the filter runs at the OS model's speed), read by
// stock through the leas at 0x4010d342, 0x4010d3b2 and 0x4010d3da.
const uint32_t improved_amp_flt_dec[128] __attribute__((aligned(4))) = {
    0x00000, 0x1b9a0, 0x1d9d8, 0x1f454, 0x214f2, 0x23a81, 0x25ac0, 0x276bc,
    0x28f3f, 0x2a4e4, 0x2b824, 0x2c960, 0x2d8e3, 0x2e6ee, 0x2f3b3, 0x2ff5c,
    0x31419, 0x327c5, 0x339ef, 0x34ac0, 0x35a5e, 0x368e8, 0x3832d, 0x39a43,
    0x3aeb6, 0x3c0f3, 0x3d151, 0x3e017, 0x3ed7c, 0x3f9b1, 0x409b7, 0x41e39,
    0x44ad9, 0x46fe8, 0x48f2c, 0x4a9e8, 0x4c106, 0x4d537, 0x4e700, 0x4f6ca,
    0x509cb, 0x52328, 0x54ee6, 0x5734a, 0x59208, 0x5ac5a, 0x5c324, 0x5d70f,
    0x5e89e, 0x5f838, 0x60c55, 0x6256c, 0x650ba, 0x674c9, 0x69345, 0x6ad62,
    0x6c401, 0x6dcdf, 0x6f3c6, 0x711ba, 0x73894, 0x75c5d, 0x77d52, 0x79bae,
    0x7b7a6, 0x7d168, 0x7e923, 0x7feff, 0x82646, 0x84b61, 0x86d90, 0x88d0e,
    0x8aa11, 0x8c4cb, 0x8dd6b, 0x8f41c, 0x91206, 0x9388b, 0x95c07, 0x97cba,
    0x99ada, 0x9b69b, 0x9d02e, 0x9e7be, 0x9fd74, 0xa22eb, 0xa47c8, 0xa69bf,
    0xa890b, 0xaa5e1, 0xac072, 0xad8ed, 0xaef7c, 0xb088a, 0xb2ed7, 0xb5221,
    0xb72a6, 0xb909d, 0xbac38, 0xbc5a9, 0xbdd19, 0xbf2b3, 0xc0d33, 0xc31e0,
    0xc53ab, 0xc72ce, 0xc8f7f, 0xca9ef, 0xcc24c, 0xcd8be, 0xced6d, 0xd00f7,
    0xd2416, 0xd4472, 0xd6244, 0xd7dbe, 0xd970f, 0xdae63, 0xdc3e2, 0xdd7b1,
    0xde9f1, 0xdfac2, 0xe1482, 0xe3111, 0xe4b61, 0xe63a0, 0xe79f7, 0xe8e8d,
};

// Stock's own hold compare (0x40109bc2..0x40109bd1, every block of state 2: the hold counter in
// ticks against the entry of the knob's live value in its hold table) must never end a hold: the hold
// is counted in steps by improved_amp_voice. build.json's two byte sites make it compare the counter
// with 0x7fffffff, out of its reach, for every knob value, 127 (AUTO, read when HLD is turned to AUTO
// in a hold) too: the lea of the table becomes `movea.l #0x7fffffff,%a0`, the indexed compare
// `tst.l %d1; cmp.l %a0,%d1`. (Up to 0.1.1 a ptr site pointed the lea at a 512-byte table of
// 0x7fffffff; the flags and the state it leaves are the same. a0 is scratch from there to the loop's
// end: the record hook's entries may use it, and the loop head loads it again.)

// AMP HLD knob -> hold in steps of the voice's track, x 225,000 (a quarter of the musical clock's
// units in a step at one pulse a step; tools/dec_table.py). At 120 BPM and 1x a value holds as
// long as the time table this module had before, but for 13 values set on the step grid, where
// FUNC + turn stops:
// 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16, 32 and 64 steps. 0 is no hold and 127 AUTO (not read).
const int32_t improved_amp_hold_steps[128] __attribute__((aligned(4))) = {
    0, 1200, 2400, 3600, 4800, 6000, 7200, 8400,
    9600, 10800, 12000, 13200, 14400, 15600, 16800, 18000,
    20400, 22800, 25200, 28125, 30000, 32400, 38400, 44400,
    50400, 56250, 62400, 68400, 74400, 80400, 86400, 92400,
    104400, 112500, 128400, 140400, 152400, 168750, 176400, 188400,
    200400, 212400, 225000, 236400, 248400, 260400, 272400, 296400,
    320400, 337500, 368400, 392400, 416400, 450000, 464400, 488400,
    512400, 536400, 567600, 601200, 637200, 675000, 714000, 756000,
    800400, 848400, 900000, 951600, 1006800, 1066800, 1129200, 1196400,
    1266000, 1340400, 1419600, 1503600, 1592400, 1686000, 1800000, 1891200,
    2002800, 2120400, 2245200, 2377200, 2517600, 2666400, 2823600, 2989200,
    3165600, 3352800, 3600000, 3759600, 3980400, 4215600, 4464000, 4726800,
    5005200, 5300400, 5613600, 5943600, 6294000, 6664800, 7200000, 7474800,
    7915200, 8380800, 8875200, 9398400, 9952800, 10538400, 11160000, 11817600,
    12514800, 13251600, 14400000, 14859600, 15735600, 16663200, 17646000, 18685200,
    19786800, 20953200, 22188000, 23496000, 24880800, 26347200, 27900000, 27900000,
};

// ---- the voice's amp level, followed from the records ----
//
// A record is a level word (W, start S, target T as signed bytes) and a rate word: mode
// [31:28], sub-block nibble, flags [23:20] (0 linear, 1 one-pole) and a 20-bit
// coefficient. Modes as measured on the unit: B and 3 head for T from the current level,
// F (and 7) load S first, 9 changes the rate only, A and 2 freeze, 0 and 8 send nothing
// (the running segment goes on). Per tick (2 samples) a linear segment moves step / 2^23
// levels; a one-pole one keeps (2^31 - step) / 2^31 of its distance to T.
//
// Levels are kept in 1/65536, from silence (-128) at boot: an idle voice gets no records.
// The follower errs low: a one-pole block takes 16 x step / 2^31 of the distance at the unit's
// measured decay speed (HW_DECAY), slightly more than the hardware's 1 - (1 - x)^16, so a
// falling level is followed at or below the real one; the attack is followed at the model's
// speed, slower than the unit's (HW_ATTACK). So the attack is never thought done early.
// (Stock's amp sends no rising one-pole segment.)
struct amp {
    int32_t level, target;
    uint32_t step;
    uint8_t one_pole, frozen;
};
#define SILENT (-128 * 65536)
static struct amp amps[8] = {
    { SILENT, SILENT, 0, 0, 0 }, { SILENT, SILENT, 0, 0, 0 }, { SILENT, SILENT, 0, 0, 0 },
    { SILENT, SILENT, 0, 0, 0 }, { SILENT, SILENT, 0, 0, 0 }, { SILENT, SILENT, 0, 0, 0 },
    { SILENT, SILENT, 0, 0, 0 }, { SILENT, SILENT, 0, 0, 0 },
};

static uint32_t atk_coeff(int k)
{
    uint32_t u = atk_rate[k < 0 ? 0 : k > 127 ? 127 : k];
    return (u >> 12) << 16 | (u & 0xfff) << 4;
}

static uint32_t rate_step(uint32_t c)
{
    uint32_t e = c >> 16 & 15, m = c & 0xffff;
    return ((0x7fffffffu - (m << 14)) >> e) - 32768u;
}

__attribute__((noinline)) static void follow(struct amp *a, uint32_t rate, uint32_t lw)
{
    unsigned mode = rate >> 28;
    int32_t d;
    uint32_t ad, move;

    if (mode == 0xa || mode == 0x2) {
        a->frozen = 1;
    } else if (mode && mode != 8) {
        if (mode & 4)
            a->level = (int32_t)(int8_t)(lw >> 8) * 65536;
        if (mode != 9)
            a->target = (int32_t)(int8_t)lw * 65536;
        a->step = rate_step(rate & 0xfffff);
        a->one_pole = rate >> 20 & 1;
        a->frozen = 0;
    }
    if (a->frozen)
        return;
    d = a->target - a->level;
    ad = d < 0 ? (uint32_t)-d : (uint32_t)d;
    if (!ad)
        return;
    if (!a->one_pole) {
        move = a->step >> 3;                    // 16 ticks: step x 16 x 65536 / 2^23
        if (!move)
            move = 1;                           // a rate this slow still ends
        if (move >= ad) {
            a->level = a->target;
            return;
        }
        ad -= move;
    } else {
        // 16 ticks: 16 x step / 2^31, in 1/65536, at the unit's decay speed (1 / 0.918),
        // rounded up (step >> 6 keeps the fraction for slow decays); 2^27 and up is instant.
        move = a->step >= (1u << 27) ? 65536 : (((a->step >> 6) * 1116) >> 15) + 1;
        if (move >= 65536) {
            a->level = a->target;
            return;
        }
        ad -= (ad >> 8) * move >> 8;
    }
    a->level = d < 0 ? a->target + (int32_t)ad : a->target - (int32_t)ad;
}

// ---- HLD in steps ----
// The hold is counted on the musical clock: a step of a track is SPEED_PULSES[speed] pulses of
// 900,000 clock units (5,400,000 a step at 1x), whatever the tempo and whether the clock is the
// Rytm's own or a master's. pre-fade.c reads the clock once a block and leaves what it moved
// in SCAN_DELTA; a quarter of that is added to a holding voice's HOLD_ACC.
#define SEQ_PATTERN (*(volatile int8_t *)SEQ_PATTERN_AT)
#define PATTERN(p) ((const volatile int8_t *)PATTERNS_AT + 85760 * (p))
#define SPEED_PULSES ((const int32_t *)SPEED_PULSES_AT)    // 3, 4, 6, 8, 12, 24, 48 pulses a step
#define PAT_SCALE 85689                                    // 1: ADVANCED, each track its own speed
#define PAT_SPEED 85690                                    // 0..6, as SPEED_PULSES
#define TRACK_BYTES 917
#define TRK_SPEED 711
#define VOICE_TRACK ((const volatile uint8_t *)0x40291138) // [voice] the track it plays
#define HOLD_STEPS improved_amp_hold_steps
#define HOLD_FIRST 0xffffffffu                             // HOLD_ACC: the trig's block, nothing counted yet

// The pulses in a step of the track voice v plays: the pattern's speed, or the track's own in
// ADVANCED scale.
static uint32_t voice_pulses(int v)
{
    int track = VOICE_TRACK[v & 7], p = SEQ_PATTERN, speed = 2;

    if (p >= 0 && p < 128) {
        const volatile int8_t *pattern = PATTERN(p);
        speed = pattern[PAT_SCALE] == 1 && (unsigned)track < 12 ? pattern[TRACK_BYTES * track + TRK_SPEED]
                                                                 : pattern[PAT_SPEED];
    }
    if (speed < 0 || speed > 6)
        speed = 2;
    return (uint32_t)SPEED_PULSES[speed];
}

// The writer's skip state (amp-write.s reads it for every voice every block) is in hot.h:
// GATE_STILL the voices whose last record left the level follower unchanged, GATE_RATE and GATE_LW
// that record's two words, GATE_ZERO the voices among them whose record was 0/0.

// Called by improved_amp_write (amp-write.s) for every voice every block, after stock's state
// machine and before the record is stored; returns the rate word to store. st[0] is the
// voice's state (st[1], stock's own hold counter in ticks, is not used); snd[0] is the track's
// ATK, snd[2] its HLD. HOLD_ACC(v) is what the musical clock has moved since the block after
// the trig, in quarters: as stock's counter it reads 0 in the first block that holds.
uint32_t improved_amp_voice(int32_t v, volatile int32_t *st, const volatile int8_t *snd, uint32_t rate,
                     uint32_t lw)
{
    struct amp *a = &amps[v & 7], was = *a;
    int h = snd[2];
    uint32_t bit = 1u << (v & 7);

    // The attack's records (the trig's, then each held block's): this module's ATK curve.
    if (lw == LEVEL_ATTACK || lw == LEVEL_HOLD)
        rate = (rate & 0xfff00000u) | atk_coeff(snd[0]);

    if (lw == LEVEL_ATTACK) {
        st[0] = h == HLD_AUTO ? 1 : 2;
        HOLD_ACC(v & 7) = HOLD_FIRST;
    } else if (lw == LEVEL_HOLD || (uint32_t)(st[0] - 1) < 2u) {
        // Every block of the gate and hold states counts: the ones whose record the pre-fade
        // has taken for its fade too (such a voice is not left to the writer's skip, below).
        uint32_t acc = HOLD_ACC(v & 7), moved = SCAN_DELTA >> 2;

        if (acc == HOLD_FIRST)
            acc = 0;
        else if (acc + moved < acc || acc + moved == HOLD_FIRST)
            acc = HOLD_FIRST - 1;       // as long as it can count
        else
            acc += moved;
        HOLD_ACC(v & 7) = acc;
        if (lw == LEVEL_HOLD && h == HLD_AUTO && st[0] == 2) {
            st[0] = 1;          // turned to AUTO while held: the gate (set at the trig) ends it
        } else if (lw == LEVEL_HOLD && h != HLD_AUTO && (uint32_t)(st[0] - 1) < 3u) {
            // States 1 and 2 send the continued attack; 3 here is a gate that ended in this
            // block, on a voice whose HLD was turned from AUTO to a value: it holds its steps
            // from the trig too. (With HLD at AUTO a 3 is the note's end and is left alone.) The
            // track's speed is read only once the count has reached the hold at the fastest one.
            uint32_t steps = h > 0 ? (uint32_t)HOLD_STEPS[h] : 0;

            st[0] = a->level >= TOP && acc >= steps * 3u && acc >= steps * voice_pulses(v) ? 3 : 2;
        }
    }
    follow(a, rate, lw);
    // A record that is neither attack word and left the follower as it was does the same next
    // time: until the record changes, the writer skips this call (amp-write.s). Idle voices and
    // a decay that has reached its end get the same record every block. A voice in its gate or
    // hold whose record the pre-fade has taken is not skipped: its hold goes on counting.
    if (lw != LEVEL_ATTACK && lw != LEVEL_HOLD && (uint32_t)(st[0] - 1) >= 2u &&
        a->level == was.level && a->target == was.target &&
        a->step == was.step && a->one_pole == was.one_pole && a->frozen == was.frozen) {
        GATE_RATE(v & 7) = rate;
        GATE_LW(v & 7) = lw;
        GATE_STILL |= bit;
        // An idle voice's record is 0/0: the writer tells that from the two words alone.
        if (rate == 0 && lw == 0)
            GATE_ZERO |= bit;
        else
            GATE_ZERO &= ~bit;
    } else {
        GATE_STILL &= ~bit;
        GATE_ZERO &= ~bit;
    }
    return rate;
}

// ---- FUNC + turn on HOLD: 0, the step grid (0.125 .. 64 steps), AUTO ----
IA_UI static int32_t hold_jump(const void *fn, int32_t value, int32_t delta, int32_t min, int32_t max,
                         int32_t def)
{
    static const int8_t pos[] = { 0, 19, 25, 33, 37, 42, 49, 53, 61, 66, 78, 90, 102, 114, HLD_AUTO };  // HOLD_STEPS' grid
    int v = value >> 8, i;

    (void)fn, (void)min, (void)max, (void)def;
    if (delta > 0) {
        for (i = 0; i < (int)sizeof pos; i++)
            if (pos[i] > v)
                return pos[i] << 8;
    } else {
        for (i = (int)sizeof pos - 1; i >= 0; i--)
            if (pos[i] < v)
                return pos[i] << 8;
    }
    return v << 8;
}

// The records are built at boot; the jump goes in once and is checked at the UI's rate.
IA_UI void improved_amp_tick(void *ctrl)
{
    (void)ctrl;
    if (JUMP_INVOKER(ID_A_HLD) != (word_t)hold_jump) {
        JUMP_MANAGER(ID_A_HLD) = STOCK_MANAGER;
        JUMP_INVOKER(ID_A_HLD) = (word_t)hold_jump;
    }
}

// ---- times on the knobs ----
IA_UI __attribute__((noinline)) static char *put_uint(char *p, uint32_t v)
{
    char t[10];
    int n = 0;
    do
        t[n++] = (char)('0' + v % 10);
    while ((v /= 10) && n < 10);
    while (n)
        *p++ = t[--n];
    return p;
}

IA_UI __attribute__((noinline)) static void put_text(char *p, const char *s)
{
    while ((*p++ = *s++))
        ;
}

// ticks of 2 samples: "0", "0.4ms", "9.5ms", "11ms", "87ms", "1234ms", "2.1s", "10.0s".
IA_UI __attribute__((noinline)) static void put_time(char *p, uint32_t ticks)
{
    uint32_t ms10, ms, s10;

    if (ticks > 40000000u)
        ticks = 40000000u;
    ms10 = (ticks * 10 + 12) / 24;
    if (!ms10) {
        put_text(p, "0");
        return;
    }
    if (ms10 < 98) {                    // tenths below 10 ms, whole ms from there, as the curve's steps are
        p = put_uint(p, ms10 / 10);
        *p++ = '.';
        p = put_uint(p, ms10 % 10);
        put_text(p, "ms");
        return;
    }
    // Each unit rounds from the ticks, not from the unit below it (31.46 ms shows 31ms).
    ms = (ticks + 12) / 24;
    if (ms < 2000) {                    // whole ms up to 2 s: HLD's 6 % steps stay apart
        put_text(put_uint(p, ms), "ms");
        return;
    }
    s10 = (ticks + 1200) / 2400;
    if (s10 < 1000) {
        p = put_uint(p, s10 / 10);
        *p++ = '.';
        p = put_uint(p, s10 % 10);
        put_text(p, "s");
        return;
    }
    put_text(put_uint(p, (ticks + 12000) / 24000), "s");
}

// A hold in steps from HOLD_STEPS, three digits: "0", "0.005", "0.080", "1.64", "14.9", "21.0",
// "124". A hold of whole eighths of a step below 100, which the grid's 13 are and no other value
// is, drops the zeros at its end: "0.125", "0.5", "1", "1.5", "64".
IA_UI __attribute__((noinline)) static void put_steps(char *p, uint32_t cq)
{
    uint32_t q, d;
    char *end;

    if (!cq) {
        put_text(p, "0");
        return;
    }
    // Each unit rounds from the table's value, not from the unit below it.
    q = (cq + 112) / 225;                       // thousandths of a step
    if (!q)
        q = 1;                                  // a hold there is never reads as none
    if (q < 1000) {
        *p++ = '0';
        *p++ = '.';
        *p++ = (char)('0' + q / 100);
        *p++ = (char)('0' + q / 10 % 10);
        *p++ = (char)('0' + q % 10);
    } else if ((d = (cq + 1125) / 2250) < 1000) {       // hundredths, below 10
        p = put_uint(p, d / 100);
        *p++ = '.';
        *p++ = (char)('0' + d / 10 % 10);
        *p++ = (char)('0' + d % 10);
    } else if ((d = (cq + 11250) / 22500) < 1000) {     // tenths, below 100
        p = put_uint(p, d / 10);
        *p++ = '.';
        *p++ = (char)('0' + d % 10);
    } else {
        put_uint(p, (cq + 112500) / 225000)[0] = 0;
        return;
    }
    end = p;
    if (cq % 28125 == 0) {                      // on the grid: every form above has a point before its last digits
        while (end[-1] == '0')
            end--;
        if (end[-1] == '.')
            end--;
    }
    *end = 0;
}

// log2(y) x 65536, y > 0.
IA_UI __attribute__((noinline)) static int32_t log2_q16(uint32_t y)
{
    int32_t n = 31, bit, f = 0;
    uint32_t m;

    while (!(y & 0x80000000u)) {
        y <<= 1;
        n--;
    }
    m = y >> 16;
    for (bit = 15; bit >= 0; bit--) {
        m = (m * m) >> 15;
        if (m >= 65536) {
            m >>= 1;
            f |= 1 << bit;
        }
    }
    return (n << 16) + f;
}

// A one-pole segment's ticks to fall 60 dB: ln 1000 / -ln p, p = 1 - step / 2^31 a tick.
// The OS's own (0x4011e85c) runs on the MAC in fractional mode, which only the audio
// interrupt sets, so it reads wrong from the UI. Small steps: -ln p = x (1 + x / 2), x =
// step / 2^31 (the next term is under 0.01 %); larger: log2, 1/65536 resolution.
IA_UI __attribute__((noinline)) static uint32_t t60_ticks(uint32_t c)
{
    uint32_t s = rate_step(c), d;
    int32_t q;

    if (s < 16)
        return 0x7fffffffu;
    if (s < (1u << 25)) {
        d = (s >> 4) + (s >> 18) * (s >> 18);   // x (1 + x / 2), in 2^-27
        return (927143219u + d / 2) / d;        // ln 1000 x 2^27
    }
    if (s >= 0x7fff0000u)
        return 0;
    q = (31 << 16) - log2_q16(0x7fffffffu - s);
    return q > 0 ? (653118u + (uint32_t)q / 2) / (uint32_t)q : 0x7fffffffu;   // log2 1000 x 65536
}

// A linear segment's ticks over levels, as the OS counts them (0x4011e7d6), rounded.
IA_UI __attribute__((noinline)) static uint32_t linear_ticks(uint32_t levels, uint32_t c)
{
    uint32_t s = rate_step(c);
    return s ? ((levels << 23) + s / 2) / s + 1 : 0x7fffffffu;
}

// ticks x f / 1024, rounded, without overflow (ticks up to 0x7fffffff). Rounded, not
// floored, so short attacks (a few dozen ticks) read their nearest tenth.
IA_UI static uint32_t scaled(uint32_t ticks, uint32_t f)
{
    return (ticks >> 10) * f + (((ticks & 1023) * f + 512) >> 10);
}

IA_UI static int improved_amp_text(struct core_text *t)
{
    int v = t->value >> 8;

    if (v < 0)
        v = 0;
    if (v > 127)
        v = 127;
    switch (t->id) {
    case ID_A_ATK:
        put_time(t->buf, v ? scaled(linear_ticks(255, atk_coeff(v)), HW_ATTACK) - AMP_ATK_EARLY : 0);
        break;
    case ID_A_HLD:
        if (v == HLD_AUTO)
            put_text(t->buf, "AUTO");
        else
            put_steps(t->buf, v ? (uint32_t)HOLD_STEPS[v] : 0);
        break;
    case ID_A_DEC:
        if (v == 127)
            put_text(t->buf, "INF");
        else
            put_time(t->buf, v ? scaled(t60_ticks(AMP_DECAY[v] & 0xfffff), HW_DECAY) + AMP_DEC_LATE : 0);
        break;
    case ID_F_ATK:
        put_time(t->buf, linear_ticks(127, improved_amp_flt_atk[v]));
        break;
    case ID_F_DEC:
    case ID_F_REL:
        put_time(t->buf, v ? t60_ticks(FLT_DECAY[v] & 0xfffff) + FLT_DEC_LATE : 0);
        break;
    default:
        return CORE_TEXT_PASS;
    }
    return CORE_TEXT_DONE;
}

const struct core_param improved_amp_params = { ID_F_ATK, ID_A_DEC, 0, 0, improved_amp_text };
