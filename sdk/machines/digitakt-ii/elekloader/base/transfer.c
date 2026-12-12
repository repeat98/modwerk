/* SPDX-License-Identifier: GPL-3.0-or-later
 * The Octatrack's sync box and base update view on the Digitakt II's 128 x 64 display.
 * No keys, writes or replies here. The OS owns its confirmation, write and restart. */
#include "mk2/core.h"
#include "transfer.h"
#include "fx-packages.h"

enum { CLEAR = 0, SET = 1, INVERT = -1, CENTER = 2 };
enum { IDLE, RECEIVE, START, UPDATE, BATCH };
static unsigned view, amount, shown, shown_total;
/* UI task only. The site announces each package after checking the previous
 * save. Zero position closes the batch (same count on success, zero on abort).
 * The display owns no upload state and never delays a save or a key. */
static unsigned item, items, progress, remaining;
enum { BATCH_TIMEOUT = 300, COMPLETE_TICKS = 12 };

int dt2_transfer_batch(unsigned position, unsigned count)
{
    if (count > 127 || position > count) return 0;
    if (!position) {
        if (count && (!remaining || item != count || items != count)) return 0;
        remaining = count ? COMPLETE_TICKS : 0;
        item = 0;
        items = count;
        progress = count ? 100 : 0;
        return 1;
    }
    if (position != 1 && (!remaining || items != count || item + 1 != position)) return 0;
    item = position;
    items = count;
    progress = (200u * (item - 1) + items) / (2u * items);
    remaining = BATCH_TIMEOUT;
    return 1;
}

/* Same two steps per package as the site. Hold the halfway mark during
 * activation, +Drive writes and verification, even when the loader is idle. */
static unsigned batch_fill(const struct mu_context *upload)
{
    if (!item) return progress;
    unsigned stage = 0;
    if (upload->phase == MU_RECEIVING && upload->offer.length)
        stage = upload->received * 100u / upload->offer.length;
    else if (upload->phase == MU_VERIFIED || upload->phase == MU_PUBLISHING ||
             upload->phase == MU_PENDING || upload->phase == MU_TRIAL)
        stage = 100;
    unsigned value = ((item - 1) * 200u + stage + items) / (items * 2u);
    if (value >= 100) value = 99;
    if (value > progress) {
        progress = value;
        remaining = BATCH_TIMEOUT;
    }
    return progress;
}

/* Observe Elektron's USB OS packets (os-upgrade.ts). The MIDI task publishes one word:
 * bytes seen plus one, zero outside a transfer. The UI never reads the upload buffer. */
static volatile uint32_t total, cursor;
static unsigned unpack_byte(const uint8_t *p, unsigned n)
{
    p += n / 7 * 8;
    unsigned k = n % 7;
    return p[1 + k] | ((p[0] << (k + 1)) & 128u);
}

void dt2_transfer_rx(const uint8_t *m, uint32_t len)
{
    if (len < 26 || m[0] != 0xf0 || m[1] || m[2] != 0x20 || m[3] != 0x3c ||
        m[4] != 0x10 || m[5] || m[len - 1] != 0xf7) return;
    const uint8_t *p = m + 6;
    unsigned op = unpack_byte(p, 4);
    if (op == 0x50 && len == 26) {
        const char *type = "sysex";
        for (unsigned i = 0; i < 6; ++i) if (unpack_byte(p, 9 + i) != (unsigned)type[i]) return;
        uint32_t size = 0;
        for (unsigned i = 0; i < 4; ++i) size |= unpack_byte(p, 5 + i) << (i * 8);
        if (!size || size > 0x1000000u) return;
        total = size;
        cursor = 1;
    } else if (op == 0x51 && cursor && len >= 28) {
        uint32_t size = 0, off = 0;
        for (unsigned i = 0; i < 4; ++i) {
            size = size << 8 | unpack_byte(p, 9 + i);
            off = off << 8 | unpack_byte(p, 13 + i);
        }
        if (!size || size > 2048 || off >= total || size > total - off ||
            len != 7 + 17 + size + (17 + size + 6) / 7) return;
        cursor = off + size == total ? 0 : off + size + 1;
    }
}

/* UI task, at 30 Hz. Invalidate once on exit too, even over a stationary page.
 * A lost OS transfer expires without waiting for another MIDI packet. A module
 * trial is playable as soon as the engine has acknowledged its last block. */
void dt2_transfer_tick(uint8_t *ctrl, const struct mu_context *upload, int prompt)
{
    static unsigned seen, quiet, step;
    unsigned next = IDLE, fill = 0;
    uint32_t pos = cursor;
    if (pos != seen) seen = pos, quiet = 0;
    else if (quiet < 90) ++quiet;
    if (remaining && (prompt || (pos && quiet < 90))) dt2_transfer_batch(0, 0);
    if (prompt) quiet = 90;
    else if (pos && quiet < 90 && total >= pos) {
        next = UPDATE;
        fill = (pos - 1u) * 100u / total;
    } else if (remaining) {
        next = BATCH;
        fill = batch_fill(upload);
        --remaining;
    } else if (upload->phase == MU_RECEIVING && upload->offer.length) {
        next = RECEIVE;
        fill = upload->received * 100u / upload->offer.length;
    } else if (upload->phase == MU_VERIFIED || upload->phase == MU_PUBLISHING ||
               ((upload->phase == MU_PENDING || upload->phase == MU_TRIAL) && (dt2_fx_status() & 0x3fffu))) {
        next = START;
        fill = (++step / 2) % 40;
        if (fill > 20) fill = 40 - fill;
    }
    if (view != next || amount != fill || (next == BATCH && (shown != item || shown_total != items))) {
        shown = item;
        shown_total = items;
        view = next;
        amount = fill;
        ctrl[0x20] = 1;
    }
}

static void centred(void *bmp, int y, const char *s)
{
    fw_textf(bmp, fw_font, 64, y, CENTER, "%s", s);
}

static void bar(void *bmp, int x, int y, int width)
{
    fw_fillrect(bmp, x, y, x + width - 1, y + 8, SET);
    fw_fillrect(bmp, x + 1, y + 1, x + width - 2, y + 7, CLEAR);
    if (view == START) {
        int left = x + 2 + (int)amount * (width - 20) / 20;
        fw_fillrect(bmp, left, y + 2, left + 15, y + 6, SET);
    } else {
        int n = (int)amount * (width - 4) / 100;
        if (n) fw_fillrect(bmp, x + 2, y + 2, x + 1 + n, y + 6, SET);
    }
}

void dt2_transfer_draw(void *bmp, const uint8_t *ctrl)
{
    (void)ctrl;
    if (!view) return;
    if (view == UPDATE) {
        fw_fillrect(bmp, 0, 0, 127, 63, CLEAR);
        centred(bmp, 56, "BASE UPDATE");
        fw_fillrect(bmp, 0, 54, 127, 63, INVERT);
        centred(bmp, 44, "RECEIVING OS");
        bar(bmp, 10, 32, 108);
        fw_textf(bmp, fw_font, 64, 23, CENTER, "%d%%", amount);
        fw_fillrect(bmp, 0, 19, 127, 19, SET);
        centred(bmp, 11, "KEEP POWER ON");
        centred(bmp, 3, "DO NOT UNPLUG USB");
        return;
    }
    fw_fillrect(bmp, 10, 11, 117, 52, CLEAR);
    fw_fillrect(bmp, 11, 12, 116, 51, SET);
    fw_fillrect(bmp, 12, 13, 115, 50, CLEAR);
    centred(bmp, 43, "MODWERK SYNC");
    fw_fillrect(bmp, 12, 41, 115, 50, INVERT);
    if (view == BATCH) {
        if (shown) fw_textf(bmp, fw_font, 64, 31, CENTER, "MODULE %d OF %d", shown, shown_total);
        else centred(bmp, 31, "SAVED");
    } else centred(bmp, 31, view == START ? "STARTING MODULE" : "RECEIVING MODULE");
    bar(bmp, 18, 18, view == START ? 92 : 67);
    if (view == RECEIVE || view == BATCH) fw_textf(bmp, fw_font, 98, 20, CENTER, "%d%%", amount);
}
