/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "scale_state.h"
#include "modwerk_scale.h" /* ../include/: the build copies it beside this file */

static uint32_t pack(unsigned id, unsigned root, unsigned audio, unsigned midi)
{
    return id | root << 8 | audio << 16 | midi << 24;
}
uint32_t modwerk_scale_state_legacy(unsigned scale, unsigned root, unsigned audio, unsigned midi)
{
    return pack(scale <= MODWERK_SCALE_QUANTIZER_COUNT ? modwerk_scale_from_quantizer[scale] : 0,
                root <= 11 ? root : 0, audio <= 255 ? audio : 0, midi <= 255 ? midi : 0);
}
int modwerk_scale_state_valid(uint32_t value)
{
    return (value & 255u) <= MODWERK_SCALE_COUNT && (value >> 8 & 255u) <= 11;
}
int modwerk_scale_state_follows(uint32_t value, unsigned track)
{
    if (track >= 16 || !modwerk_scale_state_valid(value)) return 0;
    return !(value & (1u << (16u + track)));
}
int modwerk_scale_state_snap(uint32_t value, unsigned track, int pitch)
{
    if ((unsigned)pitch > 127 || !(value & 255u) || !modwerk_scale_state_follows(value, track)) return pitch;
    unsigned root = value >> 8 & 255u;
    /* Move the tonic, not the input: subtracting four from a boundary note would
     * move it outside the shared helper's valid range and change its tie rule. */
    if (track < 8) { root += 4; if (root >= 12) root -= 12; }
    return modwerk_scale_snap(pitch, value & 255u, root);
}
void modwerk_scale_read_begin(struct modwerk_scale_read *read)
{
    read->legacy = read->canonical = read->canonical_seen = read->error = 0;
}
static const char *prefix(const char *line, const char *key)
{
    while (*key) if (*line++ != *key++) return 0;
    return line;
}
static int end(const char *s)
{
    if (*s == '\r') ++s;
    if (*s == '\n') ++s;
    return !*s;
}
/* Range-check before each multiply: arbitrarily long corrupt values cannot wrap. */
static const char *decimal(const char *s, unsigned limit, unsigned *out)
{
    unsigned v = 0, digits = 0;
    while ((unsigned char)*s - (unsigned)'0' < 10u) {
        unsigned d = (unsigned char)*s++ - '0';
        if (v > limit / 10u || (v == limit / 10u && d > limit % 10u)) return 0;
        v = 10u * v + d; ++digits;
    }
    if (!digits) return 0;
    *out = v;
    return s;
}
int modwerk_scale_read_line(struct modwerk_scale_read *read, const char *line, int parse_only)
{
    static const char *const keys[] = {"#SEQUENCER_SCALE=", "#SEQUENCER_ROOT=",
                                      "#SEQUENCER_AUDIO_SCALE_OFF=", "#SEQUENCER_MIDI_SCALE_OFF="};
    static const unsigned limits[] = {24, 11, 255, 255};
    const char *s = prefix(line, "#MODWERK_SCALE");
    unsigned v;
    /* A different identifier is another owner's key. The reserved name itself
     * with a missing/wrong delimiter is our malformed record, not a legacy load. */
    if (s && !((*s >= 'A' && *s <= 'Z') || (*s >= 'a' && *s <= 'z') ||
               (*s >= '0' && *s <= '9') || *s == '_')) {
        if (parse_only) return 1;
        read->canonical_seen = 1;
        if (*s++ != '=') { read->error = MODWERK_SCALE_READ_BAD; return 1; }
        s = decimal(s, 255, &v);
        if (!s || *s++ != ':') { read->error = MODWERK_SCALE_READ_BAD; return 1; }
        if (v != 1) { read->error = MODWERK_SCALE_READ_FUTURE; return 1; }
        unsigned fields[4];
        for (unsigned i = 0; i < 4; ++i) {
            s = decimal(s, i == 0 ? MODWERK_SCALE_COUNT : i == 1 ? 11 : 255, &fields[i]);
            if (!s || (i < 3 ? *s++ != ':' : !end(s))) {
                read->error = MODWERK_SCALE_READ_BAD; return 1;
            }
        }
        /* An invalid record is not healed by a later valid duplicate. Preserve the
         * error so a caller cannot overwrite future-version data in the same file. */
        read->canonical = pack(fields[0], fields[1], fields[2], fields[3]);
        return 1;
    }
    for (unsigned i = 0; i < 4; ++i) if ((s = prefix(line, keys[i]))) {
        if (parse_only) return 1;
        s = decimal(s, limits[i], &v);
        if (!s || !end(s)) v = 0; /* old defaults: OFF/C/every track follows */
        if (!i) v = modwerk_scale_from_quantizer[v];
        read->legacy = (read->legacy & ~(255u << (8u * i))) | v << (8u * i);
        return 1;
    }
    return 0;
}
unsigned modwerk_scale_read_finish(const struct modwerk_scale_read *read, uint32_t *value)
{
    if (read->error) return read->error;
    *value = read->canonical_seen ? read->canonical : read->legacy;
    return MODWERK_SCALE_READ_OK;
}
unsigned modwerk_scale_state_line(uint32_t value, char *out, unsigned capacity)
{
    static const char key[] = "#MODWERK_SCALE=1:";
    char line[40];
    unsigned n = 0;
    if (!modwerk_scale_state_valid(value)) return 0;
    for (const char *p = key; *p; ++p) line[n++] = *p;
    for (unsigned i = 0; i < 4; ++i) {
        unsigned v = value >> (8u * i) & 255u;
        if (v >= 100) line[n++] = (char)('0' + v / 100);
        if (v >= 10) line[n++] = (char)('0' + v / 10 % 10);
        line[n++] = (char)('0' + v % 10);
        if (i != 3) line[n++] = ':';
    }
    line[n++] = '\r'; line[n++] = '\n'; line[n] = 0;
    if (capacity <= n) return 0;
    for (unsigned i = 0; i <= n; ++i) out[i] = line[i];
    return n;
}
