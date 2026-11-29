/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of the project's shared scale (scale.c) over a model of its battery RAM and Scale Quantizer's legacy
 * bytes: boot translation, the project file's lines (canonical, legacy, newer, damaged, failed loads), the save line,
 * the SEQUENCER rows and ev_scale_snap's provider. sdk/tests/test_base_scale.py builds it with the shared catalogue
 * (modwerk_scale_masks, modwerk_scale_from_quantizer) and a C copy of the written snap rule. */
#define SC_HOST
#include "scale.c"
#include <stdio.h>
#include <string.h>

struct sc_record sc_test_record;
uint8_t sc_test_legacy[5]; /* 0x100b14eb..ef: AUDIO OFF, SCALE, GLIDE, ROOT, MIDI OFF */
int modwerk_test_rule(int note, unsigned id, unsigned root); /* the generated reference */

static unsigned failures, checks;
#define CHECK(x) do { ++checks; if (!(x)) { ++failures; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
static void boot(void) { sc_ready = 0, sc_live = 0xdeadbeefu, sc_blocked = 7, sc_staging = 0; } /* a power cycle: RAM forgets */
static uint32_t pack(unsigned id, unsigned root, unsigned audio, unsigned midi) { return id | root << 8 | audio << 16 | midi << 24; }
static void load(const char *const *lines, unsigned n, int ok)
{
    modwerk_scale_project_begin();
    for (unsigned i = 0; i < n; ++i) modwerk_scale_project_read(lines[i]);
    modwerk_scale_project_loaded(ok);
}
static const char *saved(void)
{
    static char out[128];
    memset(out, 0x55, sizeof out);
    unsigned n = modwerk_scale_project_line(out, sizeof out);
    if (!n) return "";
    CHECK(out[n] == 0 && n == strlen(out));
    return out;
}
/* ev_scale_snap's answer against the rule for every track and pitch, and SCALE OFF / FOLLOW OFF / out of range. */
static void snaps(uint32_t v)
{
    unsigned id = v & 255u, root = v >> 8 & 255u;
    for (unsigned track = 0; track < 16; ++track)
        for (int pitch = -2; pitch < 130; ++pitch) {
            int follows = id && !(v >> (16 + track) & 1u) && pitch >= 0 && pitch <= 127;
            int want = follows ? modwerk_test_rule(pitch, id, track < 8 ? (root + 4u) % 12u : root) : pitch;
            CHECK(modwerk_scale_snap_track(track, pitch) == want);
        }
    CHECK(modwerk_scale_snap_track(16, 60) == 60 && modwerk_scale_snap_track(0xffffffffu, 60) == 60);
}
static int kept_record(void) { return sc_record_valid(&sc_test_record) && sc_test_record.legacy == sc_legacy(); }

int main(void)
{
    /* A fresh battery, no Scale Quantizer before: OFF, C, every track following, and a record. */
    memset(&sc_test_record, 0, sizeof sc_test_record), memset(sc_test_legacy, 0, sizeof sc_test_legacy);
    boot();
    CHECK(modwerk_scale_value() == 0 && !modwerk_scale_unreadable() && kept_record());
    CHECK(!strcmp(modwerk_scale_get_scale(), "OFF") && !strcmp(modwerk_scale_get_root(), "C"));
    CHECK(!strcmp(saved(), "#MODWERK_SCALE=1:0:0:0:0\r\n"));
    snaps(0);

    /* The first boot after a base with Scale Quantizer: its bytes (SCALE 8 = PENT.MN, ROOT D, AUDIO 1 and MIDI 8 OFF)
     * come back as the catalogue's minor pentatonic, ID 40, once. */
    memset(&sc_test_record, 0, sizeof sc_test_record);
    sc_test_legacy[0] = 0x01, sc_test_legacy[1] = 8, sc_test_legacy[2] = 77, sc_test_legacy[3] = 2, sc_test_legacy[4] = 0x80;
    boot();
    uint32_t pent = pack(40, 2, 0x01, 0x80);
    CHECK(modwerk_scale_value() == pent && kept_record());
    CHECK(!strcmp(modwerk_scale_get_scale(), "PMIN") && !strcmp(modwerk_scale_get_root(), "D"));
    snaps(pent);
    /* The review's vector: C MAJOR, audio raw 67 (E flat) goes down to 66 (D); MIDI 67 (G) stays; 64 stays both ways. */
    modwerk_scale_set_scale(-99, 0), modwerk_scale_set_scale(1, 0), modwerk_scale_set_root(-99, 0);
    for (unsigned t = 0; t < 16; ++t) { sc_track = (uint8_t)t; modwerk_scale_set_follow(1, 0); }
    CHECK(modwerk_scale_value() == pack(1, 0, 0, 0));
    CHECK(modwerk_scale_snap_track(0, 67) == 66 && modwerk_scale_snap_track(8, 67) == 67);
    CHECK(modwerk_scale_snap_track(0, 64) == 64 && modwerk_scale_snap_track(8, 64) == 64);
    CHECK(modwerk_scale_snap_track(8, 66) == 65 && modwerk_scale_snap_track(8, 127) == 127 && modwerk_scale_snap_track(0, 0) == 1); /* raw 0 is G#: A, above */

    /* A power cycle keeps what the unit set; out-of-range legacy bytes would read as OFF / C but are not read again. */
    boot();
    CHECK(modwerk_scale_value() == pack(1, 0, 0, 0));
    /* Another base changed the legacy bytes since (Scale Quantizer on a RAM boot into it): they are read again. */
    sc_test_legacy[1] = 24, sc_test_legacy[3] = 13, sc_test_legacy[0] = 0, sc_test_legacy[4] = 0;
    boot();
    CHECK(modwerk_scale_value() == pack(11, 0, 0, 0)); /* LYD.DOM is ID 11; ROOT 13 is out of range: C */
    /* A record cut short by a power failure (no magic) or damaged (its sum) is not used. */
    sc_test_legacy[1] = 6;
    modwerk_scale_set_root(5, 0);
    sc_test_record.magic = 0, boot();
    CHECK(modwerk_scale_value() == pack(6, 0, 0, 0));
    modwerk_scale_set_root(5, 0), sc_test_record.value ^= 1u, boot();
    CHECK(modwerk_scale_value() == pack(6, 0, 0, 0));

    /* A project saved by this base. Lines only count on a storing load, and only once it succeeded. */
    {
        const char *lines[] = {"#MODWERK_FX=27:873d83cc:1:E-Verb", "#MODWERK_SCALE=1:41:11:3:240", "PATTERN_CHANGE_AUTO_SILENCE_TRACKS=0"};
        modwerk_scale_project_read(lines[1]); /* no load running */
        CHECK(modwerk_scale_value() == pack(6, 0, 0, 0));
        load(lines, 3, 0); /* failed: the project still there keeps its scale */
        CHECK(modwerk_scale_value() == pack(6, 0, 0, 0));
        load(lines, 3, 1);
        uint32_t blues = pack(41, 11, 3, 240);
        CHECK(modwerk_scale_value() == blues && kept_record());
        CHECK(!strcmp(saved(), "#MODWERK_SCALE=1:41:11:3:240\r\n"));
        CHECK(!strcmp(modwerk_scale_get_scale(), "BLUS") && !strcmp(modwerk_scale_get_root(), "B"));
        snaps(blues);
        boot();
        CHECK(modwerk_scale_value() == blues);
    }
    /* A project Scale Quantizer saved: its 24 indices go through the shared table, its masks to the two OFF bytes;
     * a missing line is its default. A canonical line, wherever it stands, wins over legacy ones. */
    {
        const char *lines[] = {"#SEQUENCER_SCALE=13", "#SYNTH_GLIDE=40", "#SEQUENCER_ROOT=4", "#SEQUENCER_AUDIO_SCALE_OFF=129"};
        load(lines, 4, 1);
        CHECK(modwerk_scale_value() == pack(modwerk_scale_from_quantizer[13], 4, 129, 0));
        CHECK(modwerk_scale_from_quantizer[13] == 41u); /* Scale Quantizer's BLUES is the catalogue's BLUS */
        CHECK(!strcmp(saved(), "#MODWERK_SCALE=1:41:4:129:0\r\n"));
        const char *both[] = {"#SEQUENCER_SCALE=13", "#MODWERK_SCALE=1:2:1:0:0", "#SEQUENCER_SCALE=3"};
        load(both, 3, 1);
        CHECK(modwerk_scale_value() == pack(2, 1, 0, 0));
        const char *none[] = {"TEMPO=120"};
        load(none, 1, 1); /* a project with no scale line: OFF */
        CHECK(modwerk_scale_value() == 0 && !modwerk_scale_unreadable());
        const char *wrong[] = {"#SEQUENCER_SCALE=25", "#SEQUENCER_ROOT=12"};
        load(wrong, 2, 1); /* out of Scale Quantizer's range: its own default, OFF / C */
        CHECK(modwerk_scale_value() == 0);
    }
    /* A newer base's line: OFF, NEWER, every pitch unchanged, and the save writes it back as it was, across a power cycle. */
    {
        const char *newer = "#MODWERK_SCALE=2:61:7:0:0:SOMETHING-LATER";
        const char *lines[] = {"#MODWERK_SCALE=1:6:9:0:0", newer, "#MODWERK_SCALE=1:5:9:0:0"};
        load(lines, 3, 1);
        CHECK(modwerk_scale_unreadable() == 2u && modwerk_scale_value() == 0 && !strcmp(modwerk_scale_get_scale(), "NEWER"));
        snaps(0);
        char want[128];
        snprintf(want, sizeof want, "%s\r\n", newer);
        CHECK(!strcmp(saved(), want));
        boot();
        CHECK(modwerk_scale_unreadable() == 2u && !strcmp(saved(), want));
        /* The writer's buffer too small for it: nothing, never a part of it. */
        char small[8];
        CHECK(modwerk_scale_project_line(small, sizeof small) == 0);
        /* Turning SCALE on the unit replaces it, from OFF. */
        modwerk_scale_set_scale(1, 0);
        CHECK(!modwerk_scale_unreadable() && modwerk_scale_value() == pack(1, 0, 0, 0));
        CHECK(!strcmp(saved(), "#MODWERK_SCALE=1:1:0:0:0\r\n"));
    }
    /* A damaged line (a scale past 52, a missing field, a bare key): BAD, kept the same way. A newer line too long to
     * keep is not written back at all. */
    {
        const char *bad[] = {"#MODWERK_SCALE=1:53:0:0:0"};
        load(bad, 1, 1);
        CHECK(modwerk_scale_unreadable() == 1u && !strcmp(modwerk_scale_get_scale(), "BAD"));
        CHECK(!strcmp(saved(), "#MODWERK_SCALE=1:53:0:0:0\r\n"));
        const char *bare[] = {"#MODWERK_SCALE"};
        load(bare, 1, 1);
        CHECK(modwerk_scale_unreadable() == 1u && !strcmp(saved(), "#MODWERK_SCALE\r\n"));
        char longer[200] = "#MODWERK_SCALE=3:";
        while (strlen(longer) < 150) strcat(longer, "x");
        const char *lines[] = {longer};
        load(lines, 1, 1);
        CHECK(modwerk_scale_unreadable() == 2u && !strcmp(saved(), ""));
        boot();
        CHECK(modwerk_scale_unreadable() == 2u && !strcmp(saved(), ""));
        char edge[SC_LINE + 1];
        memset(edge, 'y', sizeof edge), memcpy(edge, "#MODWERK_SCALE=9:", 17), edge[SC_LINE - 1] = 0; /* 115 characters: kept */
        const char *at[] = {edge};
        load(at, 1, 1);
        CHECK(strlen(saved()) == SC_LINE - 1 + 2);
        edge[SC_LINE - 1] = 'y', edge[SC_LINE] = 0; /* 116: not */
        load(at, 1, 1);
        CHECK(!strcmp(saved(), ""));
        /* Other keys stay their owners': SCALES, SCALE_OTHER and the FX map are not read. */
        const char *others[] = {"#MODWERK_SCALES=1:9:9:9:9", "#MODWERK_SCALE_OTHER=4", "#MODWERK_FX=27:873d83cc:1:E-Verb"};
        load(others, 3, 1);
        CHECK(!modwerk_scale_unreadable() && modwerk_scale_value() == 0);
    }
    /* PROJECT > NEW (and the start of CHANGE / RELOAD): OFF, C, every track following. */
    {
        const char *lines[] = {"#MODWERK_SCALE=1:6:9:255:255"};
        load(lines, 1, 1);
        CHECK(modwerk_scale_value() == pack(6, 9, 255, 255));
        modwerk_scale_project_new();
        CHECK(modwerk_scale_value() == 0 && kept_record());
        /* A load cut off by a new project before it ended stages nothing more. */
        modwerk_scale_project_begin(), modwerk_scale_project_read(lines[0]), modwerk_scale_project_new(), modwerk_scale_project_loaded(1);
        CHECK(modwerk_scale_value() == 0);
    }
    /* The rows: the knob and arrows step and stop at the ends, [YES] wraps; TRACK picks the track FOLLOW shows. */
    {
        modwerk_scale_set_scale(-1, 0);
        CHECK(!strcmp(modwerk_scale_get_scale(), "OFF"));
        modwerk_scale_set_scale(-1, 1);
        CHECK(!strcmp(modwerk_scale_get_scale(), "CHRM") && (modwerk_scale_value() & 255u) == 52u);
        modwerk_scale_set_scale(1, 1);
        CHECK(!strcmp(modwerk_scale_get_scale(), "OFF"));
        modwerk_scale_set_scale(500, 0);
        CHECK((modwerk_scale_value() & 255u) == 52u);
        modwerk_scale_set_root(11, 0), modwerk_scale_set_root(1, 0);
        CHECK(!strcmp(modwerk_scale_get_root(), "B"));
        modwerk_scale_set_root(1, 1);
        CHECK(!strcmp(modwerk_scale_get_root(), "C"));
        sc_track = 0;
        modwerk_scale_set_track(-1, 0);
        CHECK(!strcmp(modwerk_scale_get_track(), "AUDIO 1"));
        modwerk_scale_set_track(-1, 1);
        CHECK(!strcmp(modwerk_scale_get_track(), "MIDI 8"));
        CHECK(!strcmp(modwerk_scale_get_follow(), "ON"));
        modwerk_scale_set_follow(1, 1); /* [YES]: a toggle */
        CHECK(!strcmp(modwerk_scale_get_follow(), "OFF") && modwerk_scale_value() >> 31 == 1u);
        modwerk_scale_set_follow(-1, 0);
        CHECK(!strcmp(modwerk_scale_get_follow(), "OFF"));
        modwerk_scale_set_follow(1, 0);
        CHECK(!strcmp(modwerk_scale_get_follow(), "ON") && modwerk_scale_value() >> 16 == 0);
        modwerk_scale_set_track(1, 1), modwerk_scale_set_follow(1, 1);
        CHECK(!strcmp(modwerk_scale_get_track(), "AUDIO 1") && (modwerk_scale_value() >> 16 & 255u) == 1u);
        const struct modwerk_sequencer_row *rows = 0;
        CHECK(modwerk_scale_rows(&rows) == 4 && !strcmp(rows[0].label, "SCALE") && !strcmp(rows[1].label, "ROOT") &&
              !strcmp(rows[2].label, "TRACK") && !strcmp(rows[3].label, "FOLLOW"));
        CHECK(rows[0].get == (const void *)modwerk_scale_get_scale && rows[3].set == (const void *)modwerk_scale_set_follow);
        for (unsigned id = 1; id <= MODWERK_SCALE_COUNT; ++id) CHECK(strlen(sc_names[id - 1]) >= 3 && strlen(sc_names[id - 1]) <= 4);
    }
    if (failures) { fprintf(stderr, "FAIL scale: %u of %u checks\n", failures, checks); return 1; }
    printf("PASS scale: %u checks\n", checks);
    return 0;
}
