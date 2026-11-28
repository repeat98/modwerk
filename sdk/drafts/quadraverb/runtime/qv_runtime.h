/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Quadraverb's ColdFire half (qv_runtime.c): its ot_dsp_effects record, and the tables engine/qvcf.py generates
 * into gen/qv_tables.h from the owner's ROM image (committed under his 27 Nov 2026 waiver). This header holds no ROM
 * data. */
#ifndef QV_RUNTIME_H
#define QV_RUNTIME_H
#include <stdint.h>

/* Copied from the base's sdk/machines/octatrack/include/modwerk_events.h (ot_dsp_effects; the deferred record from
 * branch work/stream-deferred, stream_use from work/stream-use): keep it identical. */
struct modwerk_dsp_effect {
    uint32_t abi;                       /* MODWERK_DSP_EFFECT_ABI */
    uint32_t program_words;             /* the P words of each of its program areas, 1-2048: the most one program's code takes; 0 none */
    int32_t (*program)(unsigned slot);  /* the program slot runs from now: 0-0x7fffff, or -1 none yet */
    uint32_t (*code)(unsigned slot, int32_t program, uint32_t at, uint32_t *out); /* that program's words for P address at */
    uint16_t stream_in, stream_out;     /* the stream: halfwords a frame to the slot's DSP code and from it; 0 none */
    void (*fill)(unsigned slot, uint32_t frame, volatile uint16_t *in);         /* the in-block the DSP reads in that frame */
    void (*take)(unsigned slot, uint32_t frame, const volatile uint16_t *out);  /* the out-block the DSP wrote in that frame */
    uint32_t (*stream_use)(unsigned slot); /* 0, or the halfwords a frame slot's blocks must carry now: in | out << 16, at most stream_in, stream_out (bases before the sized stream read it as reserved) */
};
#define MODWERK_DSP_EFFECT_ABI 1u
#define MODWERK_DSP_EFFECT_ABI_DEFERRED 3u  /* fill and take run after the frame interrupt, one frame later */
#define MODWERK_DSP_STREAM_LAG_DEFERRED 4u  /* such a record's fill(slot, f) has every out-block up to frame f - 4 */

/* One program's stream plan (qvs.Plan, as qvs.ColdFire reads it) and its area (engine/qvarea.py). */
struct qv_line { uint32_t at, mask; };   /* a streamed line's ring: its offset in the slot's rings, its length - 1 */
struct qv_window {                       /* an in-block run of w halfwords from ring line, newest first */
    int32_t b;                           /* its start B: b (static), or b + the published U (moving) */
    uint16_t line, w, u0;                /* line: index in qv_lines; u0: U before any was published */
    int8_t mv;                           /* -1 static, else its moving window's index in the out-block */
    int8_t kg;                           /* -1, else the TIME group that moves it: b + 42 (ms - factory ms) */
};
/* One program's live knobs (engine/qvk.py, qvs.knob_words): B LEN, C TIME, D SPD, E DEP, each relative to the factory
 * value (64 is the factory program). */
struct qv_knob {
    uint8_t len_kind, time_kind;         /* LEN 0 none, 1 decay, 2 feedback, 3 none (reverse), 4 none (delay-led); TIME 0 none, 1 pre-delay, 2 delay, 3 none (reverse), 4 none (a reverb) */
    uint8_t len_n, time_n;               /* groups: LEN feedback L, R; TIME L, R (R keeps its factory ratio to L) */
    uint8_t lf[2], lhi[2];               /* LEN: factory value and top (bottom 0) */
    uint16_t tf[2], thi[2];              /* TIME: factory ms and top (bottom 1) */
    uint8_t sweep;                       /* 0 none, else the depth divisor B (1 or 3) | 0x80: the centre moves with the depth */
    uint8_t s, d;                        /* the sweep's factory speed and depth */
    uint8_t kw;                          /* knob words after the windows, the marker included; 0 none */
    uint8_t kind[6];                     /* each knob word: 1, 2 LEN group 0, 1; 3 rate; 4 depth; 5 centre */
    uint16_t c0;                         /* the sweep's centre, or its centre less the depth */
    uint8_t dhi;                         /* DEP's top: 98, less where the stream has no room for a deeper sweep */
};
struct qv_prog {
    uint16_t lines, line0, windows, win0, moving, in_words;
    uint32_t ring;                       /* halfwords of all its rings */
    uint32_t area0, area_n, reloc0, reloc_n, origin; /* area words qv_area[3 * area0..], relocations qv_relocs[reloc0..] */
};

extern const struct modwerk_dsp_effect qv_effect;
int32_t qv_program(unsigned slot);
uint32_t qv_code(unsigned slot, int32_t program, uint32_t at, uint32_t *out);
uint32_t qv_use(unsigned slot);
void qv_fill(unsigned slot, uint32_t frame, volatile uint16_t *in);
void qv_take(unsigned slot, uint32_t frame, const volatile uint16_t *out);
const char *qv_name(unsigned value);  /* PROG's message box line */
const char *qv_label(unsigned slot, unsigned value, const volatile uint8_t *part); /* runtime/qv_entry.s: knob A-E's */
uint32_t qv_page(void);               /* runtime/qv_entry.s: our installed FX2 page, or 0 */
int qv_knob_heard(unsigned index, unsigned slot);     /* whether knob slot (1-4: B-E) does anything on that program */
void qv_show(volatile uint8_t *page, unsigned index); /* the page's descriptor: B-E kept or gone for that program */

/* Diagnostics, never an ABI: resyncs, takes with no room in the pool, samples asked before they arrived, out-blocks
 * missed, blocks with a tag that is not ours. */
extern volatile uint32_t qv_resyncs, qv_no_room, qv_missing, qv_gaps, qv_bad_tags;
#endif
