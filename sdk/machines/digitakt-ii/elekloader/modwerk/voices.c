/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Linked voices (OS 1.17): a lead track plays its notes on the tracks after it.
 *
 * SETTINGS > VOICES sets how many tracks, from the active track on, play the active track's notes: 1 (stock) to 8.
 * Every note the stock OS plays reaches the frame interrupt as a 0x6c-byte note record on the scheduler's list:
 * sequencer trigs, the keyboard and MIDI alike. The base looks at each record as the frame takes it
 * (core_voice_event_entry, at 0x4002dff4) and moves a lead's note-on to the next free track of its group, and a
 * note-off to the track that holds that note. The record already names the lead's sound (+0x3c, or a sound lock's),
 * so the voice track plays the lead's sound with that trig's own locks.
 *
 * While linked, a voice track belongs to its lead: its sound in the kit is a copy of the lead's (machine, filter, amp,
 * effects, everything), kept up to date each frame and saved with the kit, and it plays the notes its lead sends,
 * always with the lead's machine (machine-frame.c sends the sound chip the lead's type for it). Its own steps play
 * too, so chords recorded across the group play back as recorded with the lead's sound; its own key presses go to no
 * track. It keeps the copied sound once VOICES puts it back on its own. (Pointing a step's note record at the lead's
 * sound instead was tried: part of a note's settings come from its own track, so it played louder and unfiltered.)
 *
 * Notes from the keys and MIDI fill the group from the lead up (the first note on the lead, the next on the next
 * track), whatever the pattern plays there; the pattern's notes of the lead play on the lead, or, while it holds a
 * note, on a voice track with no steps of its own, so they never land on recorded chord notes.
 *
 * Live recording: the sequencer's live-record routine (0x40048fb2, core_voice_record_entry) records a lead's note
 * from the keys or MIDI on the track that will play it, so each note of a chord lands as an ordinary step on its own
 * track (editable afterwards like any step). The routine runs before the frame plays the note, so it picks the track
 * and leaves a pending entry; the frame then sends that note to the same track.
 *
 * Record fields used (read from the sequencer's constructor at 0x400d6d24 and the frame's note handling from
 * 0x4002e1b2): +0x00 kind (0 and 1 take the note path), +0x04 1 for a note-on, +0x10 the track, +0x14 the note's
 * source (1 for the sequencer), +0x1c/+0x20 the trig's lock rows and row index, +0x24 the record's own row,
 * +0x2c the pattern track. Stock keeps, per track, the source and pitch of the note it holds (0x47db4310 and
 * 0x47db4560); a note-off ends the note only where both match, so the base sends it to that track.
 *
 * The lead's track level (LEVEL, the mixer) is the group's too: each frame the voices' levels (0x80003340, one int16 a
 * track, which the stock smoother follows like the targets) are set to the lead's, and a track that leaves the group
 * gets its own from the kit again.
 *
 * Knob turns on the lead reach its voices: once a frame, before the transfer, the base compares the lead's 71
 * parameter targets (int16 from 0x80003362, 142 bytes a track, which the stock smoother at 0x400d9406 follows) with
 * the last frame's and copies the values that changed to each voice track. A frame in which a sequencer note started
 * on the lead itself only takes the lead's new values (its trig locks) without copying them, and each frame one voice
 * track holding no note is copied from the lead in full.
 *
 * Stock loads a track's sound in full only when the sound a note names (+0x3c; a note from the keys or MIDI names
 * none, which means the track's own) differs from the one the track last loaded (0x8000470c, one pointer a track).
 * A note-on the base moves to a voice track names the lead's sound, so the voice loads the lead's sound whenever it
 * last loaded another (its own, after stock forgot what it loaded), never its own.
 *
 * A track that leaves a group (VOICES lowered, or its lead's group moved) stays its lead's former voice until it plays
 * a note of its own: it keeps the lead's machine, so a note still ringing or fading there is not handed to another
 * machine's player midway, and a note-off naming the lead for a note it still holds goes to it. Its own note forgets
 * the sound it last loaded, so that note loads its own sound in full.
 *
 * The setting is the project's (core_project_archive, tag VOC1), saved with the project and reset by a project
 * saved without it. With every track at 1 nothing here changes a note. VOICES.md records what was checked in the
 * emulator and on a unit.
 */
#include <stdint.h>
#include "mk2/core.h"
#include "project-archive.h"

enum {
    TRACKS = 16,
    MAX_VOICES = 8,
    VALUES = 71,
    PATTERN_TRACK_VIEW = 0x30,
    NONE = 0xff,
    SEQUENCER = 1,           /* a record's source (+0x14) for the sequencer's notes */
    SOUND_STRIDE = 0x450,
    SOUND_WORDS = SOUND_STRIDE / 4,
    PENDING = 8,             /* recorded notes the frame has not played yet */
    PENDING_FRAMES = 64,     /* after which a pending entry is dropped (the frame plays it within a few) */
    FRESH_FRAMES = 64,       /* how long a note the frame played first waits for live recording */
    SOUND_SLICES = 6,        /* the idle copy compares a voice's sound with the lead's a sixth at a time */
    SLICE_WORDS = SOUND_WORDS / SOUND_SLICES,
    TRACK_STRIDE = 0x6a5,    /* a pattern's track data; its step words first, two bytes a step */
    STEPS = 128,
    TRACK_SETTINGS = 0x480,  /* a pattern track's settings after its steps */
    TRACK_SETTINGS_BYTES = 16,
    PATTERN_BASE = 0x41776cb8, /* pattern n's memory at this + n * PATTERN_STRIDE; it plays kit n */
    PATTERN_STRIDE = 0x1db8c,
};

#define CURRENT_PATTERN (*(const volatile uint32_t *)0x4316501cu)

#define TARGETS ((volatile int16_t *)0x80003362u)          /* track t's value j at [VALUES * t + j] */
#define NOTE_SOURCE ((const volatile uint32_t *)0x47db4310u) /* the source of the note each track holds, 0 none */
#define NOTE_PITCH ((const volatile int32_t *)0x47db4560u)   /* its pitch, -1 none */
#define MUTES (*(const volatile uint32_t *)0x8000467cu)
#define MUTES_OVERRIDE (*(const volatile uint32_t *)0x80004680u) /* nonzero: the inverse of the mutes in force */
/* The sound each track last loaded in full (vector-191 handler, 0x4002e53e); 0 makes its next note load its own. */
#define LOADED_SOUND ((volatile uint32_t *)0x8000470cu)
/* The kit's track sounds: track t's at this + 0x34 + 0x450 * t (what a note naming none loads, 0x4002e522). Its
 * track levels (the LEVEL knob, the mixer) are int16 at this + 0x14 + 2 t. */
#define TRACK_SOUNDS (*(const volatile uint32_t *)0x80004704u)
/* Track t's sound at KIT_SOUNDS + SOUND_STRIDE * t: the one way the base finds the kit's track sounds (0x426532ec in
 * the emulator, a record's +0x3c without a sound lock). */
#define KIT_SOUNDS (TRACK_SOUNDS + 0x34u)
/* Kit n's memory, whichever kit is on. PERFORM KIT plays a copy in the spare kit after the project's CORE_KITS and
 * leaves the pattern's own kit as it was, to go back to. */
extern const uint32_t core_store_layout[5]; /* core-dt2/store.s: the first kit, a kit's size, ... */
#define KIT_AT(n) (core_store_layout[0] + core_store_layout[1] * (uint32_t)(n))
#define PERFORMING (TRACK_SOUNDS == KIT_AT(CORE_KITS))
/* Each track's level as the sound chip gets it, int16 (just before the parameter targets; emulator: the LEVEL knob on
 * tracks 1 and 4 changed 0x80003340 and 0x80003346 with the kit's +0x14 and +0x1a). */
#define LEVELS ((volatile int16_t *)0x80003340u)
#define KIT_LEVELS ((const volatile int16_t *)(TRACK_SOUNDS + 0x14u))

static uint8_t voices[TRACKS];      /* the project's setting, 0 or 1 for a track that plays only its own notes */
static uint8_t lead_of[TRACKS] = { [0 ... TRACKS - 1] = NONE }; /* each track's lead, NONE outside a group */
static volatile uint8_t former_of[TRACKS] = { [0 ... TRACKS - 1] = NONE }; /* a track that left a group and has not
                                                                              * played a note of its own: its lead */
static volatile uint8_t formers;    /* nonzero while a former_of entry may be set */

/* A voice track's own sound and pattern settings from before it joined its group, put back when it leaves: its
 * machine, sample, filter and the rest, so VOICES back at 1 gives back the track it was. Kept in memory only, with the
 * kit (pattern_kit) and pattern they came from; a project load or another kit drops them. */
static uint32_t own_sound[TRACKS][SOUND_WORDS];
static uint8_t own_settings[TRACKS][TRACK_SETTINGS_BYTES];
static int16_t own_kit[TRACKS] = { [0 ... TRACKS - 1] = -1 }; /* -1: nothing kept */
static uint32_t own_pattern[TRACKS];
static uint8_t next_voice[TRACKS];  /* per lead: where the search for a free voice starts */
static uint8_t sync_next[TRACKS];   /* per lead: the voice track the idle copy looks at next */
static uint8_t sync_slice[TRACKS];  /* per lead: the part of the sound the idle copy compares */
static volatile uint16_t absorb;    /* leads whose own note set its targets this frame */
static volatile uint16_t leads;     /* leads with a group; written last by regroup */
static volatile uint8_t regrouping; /* nonzero while regroup rebuilds the groups: core_voice_event routes nothing */
static int16_t last[TRACKS][VALUES];

/* A note the live-record routine put on a track of its group, for the frame to play there. The task writes an entry
 * and sets `used` last; the frame interrupt clears it when it plays the note or the entry ages out. */
static struct {
    volatile uint8_t used;
    uint8_t lead;
    uint8_t track;
    int8_t pitch;
    uint16_t age;
} pending[PENDING];

/* Per track: a note from the keys or MIDI the frame put there without a pending entry, so before live recording saw
 * it (on a unit with the pattern running the frame can come first). Its recording then lands on this track. The frame
 * interrupt writes it; the task clears it when it records the note. */
static struct {
    volatile uint8_t age;    /* frames since the note started, 0 for none */
    int8_t pitch;
} fresh[TRACKS];

static int reserved(unsigned int track)
{
    for (unsigned int k = 0; k < PENDING; ++k) {
        if (pending[k].used && pending[k].track == track) {
            return 1;
        }
    }
    return 0;
}

/* Words `first` to `end` of a track's sound in the kit made a copy of another's, a word at a time and only where they
 * differ. Its own function, indexed, so the compiler does not reuse a post-incremented address register in one
 * instruction (sdk/runtime/m68k_codegen.py refuses that). */
static __attribute__((noinline)) void copy_sound(unsigned int to, unsigned int from, unsigned int first,
                                                 unsigned int end)
{
    volatile uint32_t *const d = (volatile uint32_t *)(KIT_SOUNDS + SOUND_STRIDE * to);
    const volatile uint32_t *const s = (const volatile uint32_t *)(KIT_SOUNDS + SOUND_STRIDE * from);
    for (unsigned int k = first; k < end; ++k) {
        const uint32_t w = s[k];
        if (d[k] != w) {
            d[k] = w;
        }
    }
}

/* A track's settings in the current pattern made the lead's: the TRIG page defaults its steps fall back on (the note
 * record's constructor at 0x400d6d24 reads them from +0x480 to +0x48b when a step sets no value of its own), then its
 * length, swing and speed (+0x48c to +0x48f), so the voice's own steps play as the lead's would and stay in time with
 * them. Without this a recorded chord note on a voice track took that track's own defaults (emulator: 9 dB louder and
 * no envelope). */
static void copy_track_settings(unsigned int to, unsigned int from)
{
    const uint32_t pattern = CURRENT_PATTERN;
    if (!pattern) {
        return;
    }
    volatile uint8_t *const d = (volatile uint8_t *)(pattern + TRACK_STRIDE * to + TRACK_SETTINGS);
    const volatile uint8_t *const s = (const volatile uint8_t *)(pattern + TRACK_STRIDE * from + TRACK_SETTINGS);
    for (unsigned int k = 0; k < TRACK_SETTINGS_BYTES; ++k) {
        const uint8_t b = s[k];
        if (d[k] != b) {
            d[k] = b;
        }
    }
}

/* Whether a track has steps of its own in the current pattern (a trig on any step). */
static int has_steps(unsigned int track)
{
    const uint32_t pattern = CURRENT_PATTERN;
    if (!pattern) {
        return 0;
    }
    const volatile uint8_t *const trigs = (const volatile uint8_t *)(pattern + TRACK_STRIDE * track);
    for (unsigned int s = 0; s < STEPS; ++s) {
        if (trigs[2 * s + 1] & 5u) {
            return 1;
        }
    }
    return 0;
}

/* Words of a track's sound copied between the kit and its kept copy. Its own function, indexed (see copy_sound). */
static __attribute__((noinline)) void move_words(volatile uint32_t *to, const volatile uint32_t *from, unsigned int n)
{
    for (unsigned int k = 0; k < n; ++k) {
        to[k] = from[k];
    }
}

static __attribute__((noinline)) void move_bytes(volatile uint8_t *to, const volatile uint8_t *from, unsigned int n)
{
    for (unsigned int k = 0; k < n; ++k) {
        to[k] = from[k];
    }
}

/* The kit of the pattern on, or -1 for none. core_kit_on gives none during PERFORM KIT; the pattern names it then. */
static int pattern_kit(void)
{
    const int kit = core_kit_on();
    if (kit >= 0 || !PERFORMING) {
        return kit;
    }
    const uint32_t at = CURRENT_PATTERN - PATTERN_BASE;
    return at % PATTERN_STRIDE || at / PATTERN_STRIDE >= CORE_KITS ? -1 : (int)(at / PATTERN_STRIDE);
}

/* Keep a track's own sound and settings as it joins a group (once: a kept copy stays until it is put back). During
 * PERFORM KIT the sound is the pattern's kit's, which comes back when it is switched off, not the performance's. */
static void keep_own(unsigned int track, int kit)
{
    if (own_kit[track] >= 0) {
        return; /* kept already: a regroup while it stays linked (VOICES 3 to 2 on the way to 1, on another pattern
                 * or kit) must not keep the lead's copy over its own (on a unit: the pattern settings were lost) */
    }
    const uint32_t from = (PERFORMING ? KIT_AT(kit) + 0x34u : KIT_SOUNDS) + SOUND_STRIDE * track;
    move_words(own_sound[track], (const volatile uint32_t *)from, SOUND_WORDS);
    const uint32_t pattern = CURRENT_PATTERN;
    own_pattern[track] = pattern;
    if (pattern) {
        move_bytes(own_settings[track], (const volatile uint8_t *)(pattern + TRACK_STRIDE * track + TRACK_SETTINGS),
                   TRACK_SETTINGS_BYTES);
    }
    own_kit[track] = (int16_t)kit;
}

/* Put back a track's own sound and settings as it leaves its group: the settings into the pattern they came from,
 * whichever pattern is on now (each pattern has its own memory: emulator, A01 at 0x41776cb8 and A02 at 0x41794844;
 * a project load drops what was kept), the sound if the kit on is the one it came from; its next note then loads
 * that sound in full. (On a unit, VOICES 1 set on another pattern left the first pattern with the lead's settings.)
 * During PERFORM KIT it also goes into the kit it came from, which may hold the lead's copy from before. */
static void restore_own(unsigned int track, int kit)
{
    if (own_kit[track] < 0) {
        return;
    }
    const uint32_t pattern = own_pattern[track];
    if (pattern) {
        move_bytes((volatile uint8_t *)(pattern + TRACK_STRIDE * track + TRACK_SETTINGS), own_settings[track],
                   TRACK_SETTINGS_BYTES);
    }
    if (own_kit[track] == kit) {
        move_words((volatile uint32_t *)(KIT_SOUNDS + SOUND_STRIDE * track), own_sound[track], SOUND_WORDS);
        LOADED_SOUND[track] = 0;
    }
    if (PERFORMING) {
        move_words((volatile uint32_t *)(KIT_AT(own_kit[track]) + 0x34u + SOUND_STRIDE * track), own_sound[track],
                   SOUND_WORDS);
    }
    own_kit[track] = -1;
}

static void regroup(void)
{
    uint16_t found = 0;
    uint8_t was[TRACKS];
    const int kit = pattern_kit();
    /* The frame interrupt reads the groups: route nothing while they change (the menu and a project load run in
     * tasks; `regrouping` stops core_voice_event, former voices included), and publish the leads last. */
    regrouping = 1;
    leads = 0;
    for (unsigned int t = 0; t < TRACKS; ++t) {
        was[t] = lead_of[t];
        lead_of[t] = NONE;
    }
    /* A track that is already another lead's voice leads nothing; a group ends at track 16. */
    for (unsigned int lead = 0; lead < TRACKS; ++lead) {
        const unsigned int count = voices[lead];
        if (count < 2 || lead_of[lead] != NONE) {
            continue;
        }
        unsigned int t = lead;
        for (; t < TRACKS && t < lead + count && lead_of[t] == NONE; ++t) {
            lead_of[t] = (uint8_t)lead;
        }
        if (t - lead < 2) {
            lead_of[lead] = NONE;
            continue;
        }
        found |= (uint16_t)(1u << lead);
        next_voice[lead] = (uint8_t)lead;
        /* The voices start as exact copies of the lead, their sounds in the kit and their parameter targets (every
         * parameter, its sample slot included), so each note of a chord sounds alike whichever track plays it; later
         * turns on the lead follow in core_voice_frame. */
        for (unsigned int v = lead + 1; v < t; ++v) {
            if (kit >= 0) {
                keep_own(v, kit);
            }
            copy_sound(v, lead, 0, SOUND_WORDS);
            copy_track_settings(v, lead);
        }
        for (unsigned int j = 0; j < VALUES; ++j) {
            const int16_t value = TARGETS[VALUES * lead + j];
            last[lead][j] = value;
            for (unsigned int v = lead + 1; v < t; ++v) {
                TARGETS[VALUES * v + j] = value;
            }
        }
    }
    /* A voice track back on its own stays its lead's former voice until it plays a note of its own (core_voice_event,
     * core_voice_lead); a track in a group now is no one's former voice. */
    for (unsigned int t = 0; t < TRACKS; ++t) {
        const unsigned int lead = was[t];
        if (lead_of[t] != NONE && lead_of[t] != t) {
            former_of[t] = NONE;
        } else if (lead != NONE && lead != t) {
            former_of[t] = (uint8_t)lead;
            formers = 1;
            LEVELS[t] = KIT_LEVELS[t]; /* its own level again (core_voice_frame gave it the lead's) */
            restore_own(t, kit);      /* and its own sound and settings */
        }
    }
    leads = found;
    regrouping = 0;
}

static unsigned int group_size(unsigned int lead)
{
    unsigned int size = 0;
    while (lead + size < TRACKS && lead_of[lead + size] == lead) {
        ++size;
    }
    return size;
}

/* The track a note-on of `lead` from the keys or MIDI goes to: the first track of the group from the lead on that holds
 * no note from the keys or MIDI (a pattern note there gives way), is not taken by a note just recorded and is not
 * muted, so the lead takes the first note of a chord (the trig keys and most MIDI senders send a chord's notes from the
 * lowest up) and each next track the next; with every track busy, the next one in turn that is not muted, which ends
 * its note as stock ends a track's note for a new one. */
static unsigned int pick(unsigned int lead, uint32_t mutes)
{
    const unsigned int size = group_size(lead);
    for (unsigned int t = lead; t < lead + size; ++t) {
        const uint32_t held = NOTE_SOURCE[t];
        if (!((mutes >> t) & 1u) && (!held || held == SEQUENCER) && !reserved(t)) {
            return t;
        }
    }
    const unsigned int start = next_voice[lead] - lead;
    for (unsigned int k = 0; k < size; ++k) {
        const unsigned int t = lead + (start + k) % size;
        if (!((mutes >> t) & 1u)) {
            next_voice[lead] = (uint8_t)(lead + ((t - lead + 1u) % size));
            return t;
        }
    }
    return lead;
}

/* The track a pattern note of `lead` goes to: the lead, or, while the lead holds a note, the first free voice track
 * with no steps of its own (recorded chord notes there keep their track to themselves), so a long note rings on; with
 * none, the lead, which ends its note as stock does. */
static unsigned int pick_pattern(unsigned int lead, uint32_t mutes)
{
    if (!NOTE_SOURCE[lead]) {
        return lead;
    }
    const unsigned int size = group_size(lead);
    for (unsigned int t = lead + 1; t < lead + size; ++t) {
        if (!((mutes >> t) & 1u) && !NOTE_SOURCE[t] && !reserved(t) && !has_steps(t)) {
            return t;
        }
    }
    return lead;
}

/* The pitch a record's note-off names, read as the frame's note-off path compares it with the held pitch
 * (0x4002e670): byte 2 of the trig's lock row, or of the record's own row (+0x24) when it has none. */
static int32_t record_pitch(const uint8_t *record)
{
    const int32_t row = *(const int32_t *)(record + 0x20);
    const uint8_t *lock = row >= 0 ? *(const uint8_t *const *)(record + 0x1c) + 6 * row : record + 0x24;
    return (int8_t)lock[2];
}

/* Former voices (regroup): a note-on of a former voice's own makes it its own track again, loading its own sound in
 * full; a note-off of `track` for a note a former voice of it still holds goes there (the older note ends first, as it
 * would on one track). Nonzero: the record is routed. */
static int former(uint8_t *record, unsigned int track)
{
    if (*(const uint32_t *)(record + 4) == 1u) {
        if (former_of[track] != NONE) {
            former_of[track] = NONE;
            LOADED_SOUND[track] = 0;
        }
        return 0;
    }
    const uint32_t source = *(const uint32_t *)(record + 0x14);
    const int32_t pitch = record_pitch(record);
    for (unsigned int t = 0; t < TRACKS; ++t) {
        if (former_of[t] == track && NOTE_SOURCE[t] == source && NOTE_PITCH[t] == pitch) {
            *(uint32_t *)(record + 0x10) = t;
            return 1;
        }
    }
    return 0;
}

void core_voice_event(uint8_t *record)
{
    if (regrouping || !(leads || formers) || *(const uint32_t *)record > 1u) {
        return; /* while the groups change a note plays where stock sends it */
    }
    const uint32_t lead = *(const uint32_t *)(record + 0x10);
    if (lead >= TRACKS) {
        return;
    }
    if (formers && former(record, lead)) {
        return;
    }
    if (!((leads >> lead) & 1u)) {
        if (lead_of[lead] == NONE) {
            return;
        }
        /* A linked voice track's own steps (chord notes recorded there) play as they are: its sound is the lead's
         * copy. Its own key presses go to no track (16). */
        if (*(const uint32_t *)(record + 0x14) != SEQUENCER) {
            *(uint32_t *)(record + 0x10) = TRACKS;
        }
        return;
    }
    const uint32_t mutes = MUTES_OVERRIDE ? ~MUTES_OVERRIDE : MUTES;
    if ((mutes >> lead) & 1u) {
        return; /* a muted lead stays muted: stock drops the note */
    }
    unsigned int to = lead;
    if (*(const uint32_t *)(record + 4) == 1u) {
        /* The keys play one note at a time: letting go of a key while another is held sends the held note again.
         * In a group that note is still ringing on its own track, so a note-on from the keys or MIDI (any source but
         * the sequencer, whose repeated notes should ring over) for a pitch a track of the group holds goes nowhere. */
        const uint32_t source = *(const uint32_t *)(record + 0x14);
        to = NONE;
        if (source != SEQUENCER) {
            const int32_t pitch = record_pitch(record);
            for (unsigned int t = lead; t < TRACKS && lead_of[t] == lead; ++t) {
                if (NOTE_SOURCE[t] == source && NOTE_PITCH[t] == pitch) {
                    *(uint32_t *)(record + 0x10) = TRACKS;
                    return;
                }
            }
            /* A note live recording has just put on a track of the group plays on that track. */
            for (unsigned int k = 0; k < PENDING; ++k) {
                if (pending[k].used && pending[k].lead == lead && pending[k].pitch == pitch) {
                    to = pending[k].track;
                    pending[k].used = 0;
                    break;
                }
            }
            if (to == NONE) {
                /* Not recorded yet: if live recording sees it later, it records it on the track it plays on. */
                to = pick(lead, mutes);
                fresh[to].pitch = (int8_t)pitch;
                fresh[to].age = 1;
            }
        }
        if (to == NONE) {
            to = pick_pattern(lead, mutes);
        }
    } else {
        const uint32_t source = *(const uint32_t *)(record + 0x14);
        const int32_t pitch = record_pitch(record);
        for (unsigned int t = lead; t < TRACKS && lead_of[t] == lead; ++t) {
            if (NOTE_SOURCE[t] == source && NOTE_PITCH[t] == pitch) {
                to = t;
                break;
            }
        }
    }
    if (to == lead) {
        /* A sequencer note on the lead loads its trig locks into the lead's targets: take them without copying them
         * to the voices. A note from the keys or MIDI carries no locks, so a knob turned in the same frame still
         * reaches the voices. */
        if (*(const uint32_t *)(record + 4) == 1u && *(const uint32_t *)(record + 0x14) == SEQUENCER) {
            absorb |= (uint16_t)(1u << lead);
        }
    } else {
        *(uint32_t *)(record + 0x10) = to;
        /* A note-on from the keys or MIDI names no sound, which would load the voice's own: name the lead's. */
        if (*(const uint32_t *)(record + 4) == 1u && !*(const uint32_t *)(record + 0x3c)) {
            *(uint32_t *)(record + 0x3c) = KIT_SOUNDS + SOUND_STRIDE * lead;
        }
    }
}

/* Live recording of a lead's note (core_voice_record_entry, the live-record routine at 0x40048fb2): args points at
 * its arguments (sequencer, track, note, velocity, flag, step, ...). The note is recorded on the track of the group it
 * will play on, chosen as the frame will choose it, and a pending entry tells the frame so. A note the frame has
 * already played (a fresh entry) is recorded on the track playing it. Any other note the group already holds (the keys
 * sending a held note again) is not recorded (track 16: the routine returns at once). */
void core_voice_record(uint32_t *args)
{
    const uint32_t lead = args[1];
    if (regrouping || !leads || lead >= TRACKS || !((leads >> lead) & 1u)) {
        return;
    }
    const int32_t pitch = (int32_t)args[2];
    for (unsigned int t = lead; t < TRACKS && lead_of[t] == lead; ++t) {
        if (fresh[t].age && fresh[t].pitch == pitch) {
            fresh[t].age = 0;
            args[1] = t;
            return;
        }
    }
    for (unsigned int t = lead; t < TRACKS && lead_of[t] == lead; ++t) {
        if (NOTE_SOURCE[t] && NOTE_SOURCE[t] != SEQUENCER && NOTE_PITCH[t] == pitch) {
            args[1] = TRACKS;
            return;
        }
    }
    unsigned int free = PENDING;
    for (unsigned int k = 0; k < PENDING; ++k) {
        if (!pending[k].used) {
            free = k;
        } else if (pending[k].lead == lead && pending[k].pitch == pitch) {
            args[1] = TRACKS; /* recorded already, not played yet */
            return;
        }
    }
    const uint32_t mutes = MUTES_OVERRIDE ? ~MUTES_OVERRIDE : MUTES;
    if ((mutes >> lead) & 1u) {
        return; /* a muted lead plays nothing: record as stock does */
    }
    const unsigned int to = pick(lead, mutes);
    args[1] = to;
    if (free < PENDING) {
        pending[free].lead = (uint8_t)lead;
        pending[free].track = (uint8_t)to;
        pending[free].pitch = (int8_t)pitch;
        pending[free].age = 0;
        pending[free].used = 1;
    }
}

/* A whole track's targets from a lead's last values, writing only those that differ. Its own function, indexed, so
 * the compiler does not reuse a post-incremented address register in one instruction (sdk/runtime/m68k_codegen.py
 * refuses that). */
static __attribute__((noinline)) void copy_values(volatile int16_t *to, const volatile int16_t *from)
{
    for (unsigned int j = 0; j < VALUES; ++j) {
        const int16_t value = from[j];
        if (to[j] != value) {
            to[j] = value;
        }
    }
}

void core_voice_frame(void)
{
    const uint16_t taken = absorb;
    absorb = 0;
    if (formers) {
        unsigned int any = 0;
        for (unsigned int t = 0; t < TRACKS; ++t) {
            any |= former_of[t] != NONE;
        }
        formers = (uint8_t)any;
    }
    for (unsigned int k = 0; k < PENDING; ++k) {
        if (pending[k].used && ++pending[k].age > PENDING_FRAMES) {
            pending[k].used = 0;
        }
    }
    for (unsigned int t = 0; t < TRACKS; ++t) {
        if (fresh[t].age && ++fresh[t].age > FRESH_FRAMES) {
            fresh[t].age = 0;
        }
    }
    for (unsigned int lead = 0; lead < TRACKS; ++lead) {
        if (!((leads >> lead) & 1u)) {
            continue;
        }
        volatile int16_t *const from = TARGETS + VALUES * lead;
        if ((taken >> lead) & 1u) {
            for (unsigned int j = 0; j < VALUES; ++j) {
                last[lead][j] = from[j];
            }
        } else {
            for (unsigned int j = 0; j < VALUES; ++j) {
                const int16_t value = from[j];
                if (value == last[lead][j]) {
                    continue;
                }
                last[lead][j] = value;
                for (unsigned int t = lead + 1; t < TRACKS && lead_of[t] == lead; ++t) {
                    TARGETS[VALUES * t + j] = value;
                }
            }
        }
        /* A safety net: each frame one voice track of the group that holds no note becomes an exact copy of the lead
         * again, so the next note there starts from the lead's settings even if a change was missed. */
        unsigned int end = lead + 1;
        while (end < TRACKS && lead_of[end] == lead) {
            ++end;
        }
        /* The lead's level (its LEVEL knob, the mixer) is the group's: not one of the 71 targets, so copied here. */
        const int16_t level = LEVELS[lead];
        for (unsigned int t = lead + 1; t < end; ++t) {
            if (LEVELS[t] != level) {
                LEVELS[t] = level;
            }
        }
        unsigned int v = sync_next[lead];
        if (v <= lead || v >= end) {
            v = lead + 1;
        }
        unsigned int slice = sync_slice[lead];
        if (slice >= SOUND_SLICES) {
            slice = 0;
        }
        if (v + 1 < end) {
            sync_next[lead] = (uint8_t)(v + 1);
        } else {
            /* Every voice had this part of its sound compared: the next part from the first voice on. */
            sync_next[lead] = (uint8_t)(lead + 1);
            sync_slice[lead] = (uint8_t)((slice + 1) % SOUND_SLICES);
        }
        if (v < end) {
            /* The voice's sound in the kit and its pattern track's settings follow the lead's (its own steps load them
             * when they play). A sixth of the sound a frame, so a change reaches every voice within a few dozen
             * frames and the frame interrupt stays short. (On a unit with the whole sound compared every frame, page
             * changes on a linked track grew slow while the pattern ran; with a sixth a frame, not.) */
            copy_sound(v, lead, SLICE_WORDS * slice, SLICE_WORDS * (slice + 1));
            copy_track_settings(v, lead);
            if (!NOTE_SOURCE[v]) {
                copy_values(TARGETS + VALUES * v, last[lead]);
            }
        }
    }
}

/* The track whose machine a track plays: its lead while it is linked, and as its lead's former voice until it plays a
 * note of its own, else itself (machine-frame.c sends that track's machine type for the sound chip's player
 * dispatch). */
unsigned int core_voice_lead(unsigned int track)
{
    if (track >= TRACKS) {
        return track;
    }
    if (lead_of[track] != NONE) {
        return lead_of[track];
    }
    const unsigned int lead = former_of[track];
    return lead != NONE ? lead : track;
}

/* ---- SETTINGS > VOICES ------------------------------------------------------------------------------------------ */

static unsigned int active_track(void)
{
    const uint8_t *const ui = fw_pattern_ui;
    const unsigned int track = ui ? fw_track_at(ui + PATTERN_TRACK_VIEW) : TRACKS;
    return track < TRACKS ? track : 0;
}

/* The row is core's value row (core-dt2 rows.c) with an icon and a label that follows the track. Like core_addvalue's,
 * it draws the count right-aligned at the row's x + 19 with the menus' value font, and only LEFT and RIGHT change it.
 * A SETTINGS row has its 9x9 icon at x + 0..8, two rows above its label's text, and the label from x + 12 (panel probe
 * of the stock rows), so the label starts with spaces and the count sits between the icon and the label's text. */
extern void core_addrow(void *menu, const void *const row[4], void *payload);
extern void core_voice_row_label(void); /* voices-entry.s: refreshes the label, then core's core_value_label */
extern uintptr_t fw_op_new(uint32_t bytes);
extern int fw_textbox(void *bmp, const void *font, int x, int y, int align, int deco, const char *tmpl,
                      const char *fmt, ...);
extern const char fw_font_menu[];

static const char *const counts[MAX_VOICES] = { "1", "2", "3", "4", "5", "6", "7", "8" };
#define LABEL_INDENT 3
static char label[16] = "   T1 VOICES";

/* The icon, rows top to bottom, bit c lit at x + c. */
static const uint16_t icon[9] = { 0x080, 0x180, 0x080, 0x08a, 0x0e0, 0x06e, 0x011, 0x011, 0x00e };

static uint32_t get_voices(void)
{
    const unsigned int v = voices[active_track()];
    return v ? v - 1u : 0;
}

static void set_voices(uint32_t value)
{
    if (value < MAX_VOICES) {
        voices[active_track()] = (uint8_t)(value + 1u);
        regroup();
    }
}

static const core_value_t voices_row = { label, counts, MAX_VOICES, get_voices, set_voices };

typedef struct {
    const core_value_t *row; /* first: core_value_label reads the label through it */
    void *menu;
} cell_t;

/* Called for the row's label each time the menu asks for it: the track on now. */
void core_voice_label_update(void)
{
    const unsigned int track = active_track() + 1u;
    unsigned int i = LABEL_INDENT + 1u;
    if (track >= 10) {
        label[i++] = '1';
        label[i++] = (char)('0' + track - 10u);
    } else {
        label[i++] = (char)('0' + track);
    }
    const char *const rest = " VOICES";
    for (unsigned int k = 0; rest[k]; ++k) {
        label[i++] = rest[k];
    }
    label[i] = 0;
}

static void row_select(cell_t **storage)
{
    (void)storage; /* YES does nothing */
}

static void row_draw(cell_t **storage, void *item, void *bmp, int x, int y)
{
    (void)storage;
    (void)item;
    for (int r = 0; r < 9; ++r) {
        const unsigned int bits = icon[r];
        int c = 0;
        while (c < 9) {
            if (!((bits >> c) & 1u)) {
                ++c;
                continue;
            }
            const int from = c;
            while (c < 9 && ((bits >> c) & 1u)) {
                ++c;
            }
            fw_fillrect(bmp, x + from, y + 8 - r, x + c - 1, y + 8 - r, 1); /* fw_fillrect counts rows upward */
        }
    }
    const uint32_t v = get_voices();
    if (v < MAX_VOICES) {
        fw_textbox(bmp, fw_font_menu, x + 19, y + 2, 2, 0, 0, counts[v]);
    }
}

static void row_change(cell_t **storage, void *item, int delta)
{
    cell_t *c = *storage;
    (void)item;
    int v = (int)get_voices() + delta;
    if (v < 0) {
        v = 0;
    }
    if (v >= MAX_VOICES) {
        v = MAX_VOICES - 1;
    }
    if ((uint32_t)v != get_voices()) {
        set_voices((uint32_t)v);
    }
    fw_invalidate((char *)c->menu + 0x38);
}

void core_voice_settings(void *menu)
{
    static const void *const callbacks[4] = {
        (const void *)core_voice_row_label, (const void *)row_select, (const void *)row_draw, (const void *)row_change,
    };
    cell_t *c = (cell_t *)fw_op_new(sizeof *c);
    if (!c) {
        return;
    }
    c->row = &voices_row;
    c->menu = menu;
    core_voice_label_update();
    core_addrow(menu, callbacks, c);
}

/* ---- the project's setting ---------------------------------------------------------------------------------------- */

static void save_voices(void *data)
{
    fw_memcpy(data, voices, sizeof voices);
}

static void load_voices(const void *data)
{
    for (unsigned int t = 0; t < TRACKS; ++t) {
        const uint8_t v = data ? ((const uint8_t *)data)[t] : 0;
        voices[t] = v <= MAX_VOICES ? v : 0;
    }
#ifdef MODWERK_VOICES_TEST
    voices[0] = MODWERK_VOICES_TEST; /* emulator test images only: track 1 leads from the first load */
#endif
    /* Another project: the groups start anew and nothing kept from the last one is put back into this one's kit. */
    regrouping = 1;
    leads = 0;
    for (unsigned int t = 0; t < TRACKS; ++t) {
        lead_of[t] = NONE;
        own_kit[t] = -1;
    }
    regroup();
}

const dt2_project_archive_t core_voice_archive = {
    UINT32_C(0x564f4331), sizeof voices, save_voices, load_voices, /* VOC1 */
};
