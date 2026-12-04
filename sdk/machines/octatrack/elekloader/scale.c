/* SPDX-License-Identifier: GPL-3.0-or-later
 * The project's shared scale (#1145; owner, 21 and 24 November 2026): SCALE (OFF or one of the 52 catalogue IDs of
 * ../modwerk_scale.s), ROOT (C..B) and each track's FOLLOW, on PROJECT > CONTROL > SEQUENCER, and ev_scale_snap, the
 * one answer every module asks (events.json). The base keeps them for the project: in project.work as one
 * '#MODWERK_SCALE=1:scale:root:audio-off:midi-off' line beside fxmap.c's (fxmap.s's seams), and in battery RAM
 * (battery-ram.json 'MWSC'), so a RAM boot or a power cycle keeps them as it keeps the project.
 *
 * Saved projects keep their scale (owner, 24 November 2026): a project Scale Quantizer or FM Synth saved carries
 * '#SEQUENCER_SCALE=n' (its own 24 indices), ROOT and the two OFF masks; the load reads them through
 * modwerk_scale_from_quantizer (scale_state.c), once, into the 52-ID state. The first boot of this base reads the
 * bytes those modules kept in battery RAM for the project in RAM the same way. A canonical line wins over legacy lines.
 *
 * A '#MODWERK_SCALE' line this base cannot read (a newer base's version, or a damaged one) is never guessed at: the
 * scale is OFF for the project, the SCALE row says NEWER or BAD, ev_scale_snap returns every pitch unchanged, and a
 * save writes the line back as it was (up to SC_LINE - 1 characters; a longer one is not kept). Changing SCALE, ROOT
 * or FOLLOW on the unit replaces it, from OFF.
 *
 * Tasks only, except modwerk_scale_snap_track, which reads one word (any context, the frame interrupt included). */
#include <stdint.h>
#include "scale_state.h"
#include "scale.h"
#include "modwerk_scale.h"
#include "modwerk_events.h" /* struct modwerk_sequencer_row */

#define SC_LINE 116u
struct sc_record {
    uint32_t magic;          /* 'MWSC', written last */
    uint32_t value;          /* scale_state.h's packed word */
    uint32_t legacy;         /* the legacy battery bytes as this base last read them (sc_legacy) */
    uint8_t unreadable, length, spare[2]; /* length of line; 255: one too long to keep */
    char line[SC_LINE];      /* the unreadable line, as read, without CR LF */
    uint32_t sum;
};
#define SC_MAGIC 0x4d575343u /* "MWSC" */
#define SC_TOO_LONG 255u

#ifdef SC_HOST /* test_scale.c maps these onto a model of the unit */
extern struct sc_record sc_test_record;
extern uint8_t sc_test_legacy[5];
#define SC_RECORD (&sc_test_record)
#define SC_LEGACY(i) sc_test_legacy[i]
#else
/* Battery RAM nothing else uses (battery-ram.json), after Songbook's 'ASB1' and Output Matrix's MET_REC. */
#define SC_RECORD ((volatile struct sc_record *)0x100f8f40u)
typedef char sc_fits[sizeof(struct sc_record) == 136u ? 1 : -1];
/* Scale Quantizer's and FM Synth's bytes in the stock settings block, 0x100b14eb..ef: AUDIO OFF bits, SCALE 0..24,
 * GLIDE (not the scale's), ROOT 0..11, MIDI OFF bits (sdk/octabam/modules/quantizer/upstream/quantizer/quantizer.s). */
#define SC_LEGACY(i) (((const volatile uint8_t *)0x100b14ebu)[i])
#endif

static volatile uint32_t sc_live;      /* the packed state in force: the one word ev_scale_snap reads */
static volatile unsigned sc_blocked;   /* 0, or why the project's line could not be read (1 damaged, 2 newer) */
static unsigned sc_ready;
static uint8_t sc_track;               /* the TRACK row: 0-7 AUDIO 1-8, 8-15 MIDI 1-8 (RAM, not saved) */

static uint32_t sc_sum(const volatile struct sc_record *r)
{
    const volatile uint32_t *w = (const volatile uint32_t *)r;
    uint32_t sum = 0x5c41u;
    for (unsigned i = 1; i < (sizeof(struct sc_record) - 4u) / 4u; ++i) sum = sum * 31u + w[i]; /* after the magic */
    return sum;
}
/* The legacy bytes: SCALE, ROOT, AUDIO OFF, MIDI OFF, as one word, to see whether another base changed them. */
static uint32_t sc_legacy(void)
{
    return (uint32_t)SC_LEGACY(1) | (uint32_t)SC_LEGACY(3) << 8 | (uint32_t)SC_LEGACY(0) << 16 | (uint32_t)SC_LEGACY(4) << 24;
}
/* What those bytes mean, as the modules read them at boot: an out-of-range SCALE or ROOT is OFF or C. */
static uint32_t sc_translate(uint32_t legacy)
{
    unsigned scale = legacy & 255u, root = legacy >> 8 & 255u;
    return modwerk_scale_state_legacy(scale <= MODWERK_SCALE_QUANTIZER_COUNT ? scale : 0, root <= 11u ? root : 0,
                                      legacy >> 16 & 255u, legacy >> 24 & 255u);
}
static void sc_keep(uint32_t value, unsigned blocked, const char *line, unsigned length)
{
    volatile struct sc_record *r = SC_RECORD;
    sc_live = blocked ? 0 : value;
    sc_blocked = blocked;
    r->magic = 0; /* a power cut before the end leaves no record, never half of one */
    r->value = blocked ? 0 : value, r->legacy = sc_legacy(), r->unreadable = (uint8_t)blocked;
    r->length = (uint8_t)(blocked ? length : 0), r->spare[0] = r->spare[1] = 0;
    for (unsigned i = 0; i < SC_LINE; ++i) r->line[i] = blocked && length < SC_LINE && i < length ? line[i] : 0;
    r->sum = sc_sum(r);
    r->magic = SC_MAGIC;
}
static int sc_record_valid(const volatile struct sc_record *r)
{
    return r->magic == SC_MAGIC && r->sum == sc_sum(r) && r->unreadable <= 2u && !r->spare[0] && !r->spare[1] &&
           (r->unreadable ? !r->value && (r->length < SC_LINE || r->length == SC_TOO_LONG) : !r->length) &&
           modwerk_scale_state_valid(r->value);
}
/* The record, else (a fresh battery, a base before this one) the legacy bytes; again when another base changed those
 * since this one last read them (a RAM boot into a base with Scale Quantizer and back, say). */
static void sc_init(void)
{
    if (sc_ready) return;
    const volatile struct sc_record *r = SC_RECORD;
    uint32_t legacy = sc_legacy();
    if (sc_record_valid(r) && r->legacy == legacy) sc_live = r->value, sc_blocked = r->unreadable;
    else sc_keep(sc_translate(legacy), 0, 0, 0);
    sc_ready = 1;
}
uint32_t modwerk_scale_value(void) { sc_init(); return sc_live; }
unsigned modwerk_scale_unreadable(void) { sc_init(); return sc_blocked; }

/* ---- ev_scale_snap (events.json): one word, no state written; SCALE OFF / FOLLOW OFF / out of range: unchanged. */
int modwerk_scale_snap_track(unsigned track, int pitch)
{
    return modwerk_scale_state_snap(sc_live, track, pitch);
}

/* ---- the project file: staged on the storing pass, in force once the engine says the load succeeded (fxmap.c). */
static struct modwerk_scale_read sc_read;
static char sc_staged[SC_LINE];
static unsigned sc_staged_length, sc_staging;
void modwerk_scale_project_begin(void)
{
    sc_init();
    modwerk_scale_read_begin(&sc_read);
    sc_staged_length = 0, sc_staging = 1;
}
void modwerk_scale_project_read(const char *line)
{
    if (!sc_staging) return;
    unsigned before = sc_read.error;
    if (!modwerk_scale_read_line(&sc_read, line, 0) || before || !sc_read.error) return;
    /* The first line that could not be read: kept as it is, for the save. */
    unsigned n = 0;
    while (line[n] && line[n] != '\r' && line[n] != '\n' && n < SC_LINE) ++n;
    if (n >= SC_LINE) { sc_staged_length = SC_TOO_LONG; return; }
    for (unsigned i = 0; i < n; ++i) sc_staged[i] = line[i];
    sc_staged_length = n;
}
void modwerk_scale_project_loaded(int ok)
{
    if (!sc_staging) return;
    sc_staging = 0;
    if (!ok) return; /* a failed load keeps the project that is still there */
    uint32_t value = 0;
    unsigned why = modwerk_scale_read_finish(&sc_read, &value);
    sc_keep(why ? 0 : value, why == MODWERK_SCALE_READ_FUTURE ? 2u : why ? 1u : 0u, sc_staged, sc_staged_length);
}
unsigned modwerk_scale_project_line(char *out, unsigned capacity)
{
    sc_init();
    if (!sc_blocked) return modwerk_scale_state_line(sc_live, out, capacity);
    const volatile struct sc_record *r = SC_RECORD;
    unsigned n = r->length;
    if (n >= SC_LINE || capacity < n + 3u) return 0; /* too long to have been kept */
    for (unsigned i = 0; i < n; ++i) out[i] = r->line[i];
    out[n] = '\r', out[n + 1u] = '\n', out[n + 2u] = 0;
    return n + 2u;
}
void modwerk_scale_project_new(void)
{
    sc_init();
    sc_staging = 0;
    sc_keep(0, 0, 0, 0);
}

/* ---- PROJECT > CONTROL > SEQUENCER: SCALE, ROOT, TRACK, FOLLOW, as Scale Quantizer's rows were. Each getter returns
 * its value's text (7 characters at most: the column is 33 pixels wide); each setter takes (delta, wrap) as stock's
 * rows do: the LEVEL knob and the arrows step and stop at the ends, [YES] wraps. */
/* The catalogue's 4-character names, by ID from 1: octabam's sc_shorts (modules/scales/scales.s, Copyright (c) 2026
 * Sam Banks, MIT; vendored at vendor/octabam-scales/, sdk/tests/test_base_scale.py checks them). */
static const char sc_names[MODWERK_SCALE_COUNT][5] = {
    "MAJ", "DOR", "PHR", "LYD", "MIX", "MIN", "LOC",
    "MMIN", "DOb2", "LYD+", "LYDD", "MXb6", "LC#2", "ALT",
    "HMIN", "LC#6", "IO#5", "DO#4", "PHRD", "LY#2", "ALT7",
    "HMAJ", "DOb5", "PHb4", "LYb3", "MXb2", "LA#2", "LCb7",
    "DHAR", "L#26", "UPHR", "HUNG", "ORNT", "I#25", "LC37",
    "PMAJ", "EGYP", "MGNG", "RITU", "PMIN",
    "BLUS", "BMAJ",
    "HIRA", "INSN", "IWAT", "KUMO", "PELG",
    "WHOL", "DWH", "DHW", "AUG", "CHRM"};
static const char sc_roots[12][3] = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"};
static char sc_track_name[8]; /* the TRACK row's text: "AUDIO 1" .. "MIDI 8", drawn as soon as the getter returns */
static int sc_step(int value, int delta, int wrap, int max)
{
    value += delta;
    if (wrap) return value > max ? 0 : value < 0 ? max : value;
    return value > max ? max : value < 0 ? 0 : value;
}
/* An edit starts from the state in force; from OFF when the project's line could not be read, which it replaces. */
static void sc_edit(unsigned shift, unsigned bits, unsigned field)
{
    uint32_t value = sc_blocked ? 0 : sc_live;
    value = (value & ~(bits << shift)) | (field & bits) << shift;
    sc_keep(value, 0, 0, 0);
}
const char *modwerk_scale_get_scale(void)
{
    sc_init();
    unsigned id = sc_live & 255u;
    return sc_blocked == 2u ? "NEWER" : sc_blocked ? "BAD" : id && id <= MODWERK_SCALE_COUNT ? sc_names[id - 1u] : "OFF";
}
void modwerk_scale_set_scale(int delta, int wrap)
{
    sc_init();
    sc_edit(0, 255u, (unsigned)sc_step(sc_blocked ? 0 : (int)(sc_live & 255u), delta, wrap, (int)MODWERK_SCALE_COUNT));
}
const char *modwerk_scale_get_root(void) { sc_init(); return sc_roots[(sc_live >> 8 & 255u) % 12u]; }
void modwerk_scale_set_root(int delta, int wrap)
{
    sc_init();
    sc_edit(8, 255u, (unsigned)sc_step(sc_blocked ? 0 : (int)(sc_live >> 8 & 255u), delta, wrap, 11));
}
const char *modwerk_scale_get_track(void)
{
    unsigned track = sc_track & 15u, n = 0;
    for (const char *kind = track < 8u ? "AUDIO " : "MIDI "; *kind; ++kind) sc_track_name[n++] = *kind;
    sc_track_name[n] = (char)('1' + (track & 7u)), sc_track_name[n + 1u] = 0;
    return sc_track_name;
}
void modwerk_scale_set_track(int delta, int wrap) { sc_track = (uint8_t)sc_step(sc_track & 15u, delta, wrap, 15); }
const char *modwerk_scale_get_follow(void)
{
    sc_init();
    return modwerk_scale_state_follows(sc_blocked ? 0 : sc_live, sc_track & 15u) ? "ON" : "OFF";
}
void modwerk_scale_set_follow(int delta, int wrap)
{
    sc_init();
    unsigned track = sc_track & 15u, on = (unsigned)modwerk_scale_state_follows(sc_blocked ? 0 : sc_live, track);
    on = wrap ? (on + (unsigned)delta) & 1u : (unsigned)sc_step((int)on, delta, 0, 1);
    sc_edit(16u + track, 1u, !on); /* the bit set is OFF */
}
static const struct modwerk_sequencer_row sc_rows[4] = {
    {"SCALE", (const void *)modwerk_scale_get_scale, (const void *)modwerk_scale_set_scale},
    {"ROOT", (const void *)modwerk_scale_get_root, (const void *)modwerk_scale_set_root},
    {"TRACK", (const void *)modwerk_scale_get_track, (const void *)modwerk_scale_set_track},
    {"FOLLOW", (const void *)modwerk_scale_get_follow, (const void *)modwerk_scale_set_follow}};
unsigned modwerk_scale_rows(const struct modwerk_sequencer_row **rows)
{
    sc_init();
    *rows = sc_rows;
    return 4;
}
