/* SPDX-License-Identifier: MIT
 * Keep an exact copy of only the fields generation can replace. The last
 * write on each MIDI track is local to this load, never saved in a Part.
 * The ninth copy belongs to a question, not to an approved edit. */
#pragma once

typedef struct {
    uint32_t address; /* bank + pattern + track */
    uint8_t part, length;
    uint8_t step[MOTIF_STEPS][6];
} Written;

static Written written[8];
static struct {
    Written before;
    uint8_t controls[C_NONE], defaults[6];
    unsigned active, shown, page, edit, value;
} pending;

static void read_step(const volatile uint8_t *r, unsigned i, uint8_t out[6])
{
    unsigned k = 7u - i / 8u, bit = 1u << (i % 8u);
    out[0] = (uint8_t)((!!(r[k] & bit)) | (!!(r[k+8] & bit) << 1) |
                       (!!(r[k+16] & bit) << 2) | (!!(r[k+32] & bit) << 3));
    for (unsigned j = 0; j < 3; ++j) out[j+1] = r[MIDI_LOCKS + 32*i + j];
    out[4] = r[MIDI_TIMING + 2*i];
    out[5] = r[MIDI_TIMING + 2*i + 1];
}

static void remember(Written *s, uint32_t address, unsigned length)
{
    s->address = address;
    s->part = U8(PART_IDX);
    s->length = (uint8_t)length;
    for (unsigned i = 0; i < length; ++i) read_step(AT(address), i, s->step[i]);
}

/* A length increase can expose hidden notes. A decrease never authorizes
 * writing to the hidden portion. Swing and unrelated CCs stay untouched. */
static int protected_notes(const Written *s, uint32_t address, unsigned length, int confirming)
{
    int same = s->address == address && s->part == U8(PART_IDX);
    if (confirming && (!same || s->length != length)) return 1;
    int occupied = 0, changed = 0;
    for (unsigned i = 0; i < length; ++i) {
        uint8_t now[6];
        read_step(AT(address), i, now);
        int used = now[0] || now[1] != MOTIF_NO_LOCK || now[2] != MOTIF_NO_LOCK || now[3] != MOTIF_NO_LOCK;
        if (!same || i >= s->length) {
            if (used) return 1;
            continue;
        }
        occupied |= used;
        for (unsigned j = 0; j < 6; ++j) if (now[j] != s->step[i][j]) changed = 1;
        if (changed && (confirming || occupied)) return 1;
    }
    return 0;
}

static unsigned track_address(unsigned t)
{
    return U32(BANK_PTR) + PATTERN_STRIDE * U8(PATTERN_IDX) + MIDI_TRACKS + t * MIDI_TRACK_BYTES;
}

static int same_page(unsigned t)
{
    return valid_track(t) && U8(PATTERN_IDX) < 16 && pending.before.address == track_address(t) &&
           pending.before.part == U8(PART_IDX) && pending.page == U32(0x460d1684u);
}

static int propose(unsigned t, unsigned length, unsigned edit, unsigned value,
                   const uint8_t controls[C_NONE], int confirming)
{
    const volatile uint8_t *defaults = current_part() + MIDI_PAGE1(t);
    uint32_t address = track_address(t);
    if (confirming) {
        pending.active = 0;
        if (!pending.shown || !same_page(t) ||
            protected_notes(&pending.before, address, length, 1)) return 0;
        for (unsigned i = 0; i < C_NONE; ++i) if (controls[i] != pending.controls[i]) return 0;
        for (unsigned i = 0; i < 6; ++i) if (defaults[i] != pending.defaults[i]) return 0;
        return 1;
    }
    if (!protected_notes(&written[t], address, length, 0)) return 1;
    remember(&pending.before, address, length);
    for (unsigned i = 0; i < C_NONE; ++i) pending.controls[i] = controls[i];
    for (unsigned i = 0; i < 6; ++i) pending.defaults[i] = defaults[i];
    pending.page = U32(0x460d1684u);
    pending.edit = edit;
    pending.value = value;
    pending.shown = 0;
    pending.active = 1;
    return 0;
}

/* The generator table already routes YES. Take only the NO press and its
 * release on our question. Navigation cancels and still reaches stock. */
int motif_key(int code, int pressed)
{
    static int took_no;
    if (code == 0x32 && took_no) {
        if (!pressed) took_no = 0;
        return 1;
    }
    if (!pressed || !pending.active || code == 0x31) return 0;
    pending.active = 0;
    U32(0x46c7c72cu) = 1;
    if (code != 0x32 || !same_page(U8(TRACK_IDX))) return 0;
    took_no = 1;
    return 1;
}
