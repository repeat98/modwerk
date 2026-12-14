/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <stdio.h>
#include <stdarg.h>
#include <string.h>
#include "../machines/digitakt-ii/elekloader/base/transfer.c"

const char fw_font[] = "";
static unsigned draws, last;
static char labels[3][32];
static struct mu_context upload;
static uint8_t ctrl[0x21];
uint32_t dt2_fx_status(void) { return 0xe0000000u; }
void fw_fillrect(void *bmp, int x, int y, int right, int top, int color)
{
    (void)bmp;
    (void)color;
    assert(x >= 0 && x <= right && right < 128 && y >= 0 && y <= top && top < 64);
}
int fw_textf(void *bmp, const void *font, int x, int y, unsigned flags, const char *format, ...)
{
    (void)bmp;
    assert(font == fw_font && flags == CENTER && draws < 3 && x >= 0 && x < 128 && y >= 0 && y <= 59);
    va_list args;
    va_start(args, format);
    int n = vsnprintf(labels[draws++], sizeof labels[0], format, args);
    va_end(args);
    return n;
}
static void frame(unsigned phase)
{
    upload.phase = phase;
    dt2_transfer_tick(ctrl, &upload, 0);
    draws = 0;
    dt2_transfer_draw(NULL, ctrl);
    assert(view == BATCH && draws == 3 && !strcmp(labels[0], "MODWERK SYNC"));
    assert(amount >= last && amount <= 100);
    last = amount;
}
int main(void)
{
    assert(dt2_link_features(1) == 3u);
    assert(dt2_link_features(0) == 7u);
    assert(dt2_link_features(1) == 3u);
    assert(!dt2_transfer_batch(2, 1) && !dt2_transfer_batch(1, 128));
    for (unsigned n = 1; n <= 8; ++n) {
        assert(dt2_transfer_batch(n, 8));
        frame(MU_NORMAL);
        char line[24];
        snprintf(line, sizeof line, "MODULE %u OF 8", n);
        assert(!strcmp(labels[1], line));
        upload.offer.length = 100;
        for (upload.received = 0; upload.received <= 100; ++upload.received) frame(MU_RECEIVING);
        frame(MU_VERIFIED);
        frame(MU_TRIAL);
        frame(MU_PENDING);
        for (int i = 0; i < 50; ++i) frame(MU_NORMAL);
        assert(amount < 100);
        if (n != 8) assert(!dt2_transfer_batch(0, 8));
    }
    assert(dt2_transfer_batch(0, 8));
    frame(MU_NORMAL);
    assert(amount == 100 && !strcmp(labels[1], "SAVED"));
    for (int i = 0; i < COMPLETE_TICKS; ++i) dt2_transfer_tick(ctrl, &upload, 0);
    assert(view == IDLE);
    for (int stop = 0; stop < 3; ++stop) {
        assert(dt2_transfer_batch(1, 3));
        dt2_transfer_tick(ctrl, &upload, 0);
        assert(view == BATCH);
        if (stop == 0) assert(dt2_transfer_batch(0, 0));
        if (stop == 1) dt2_transfer_tick(ctrl, &upload, 1);
        for (int i = 0; i < (stop == 2 ? BATCH_TIMEOUT : 1); ++i) dt2_transfer_tick(ctrl, &upload, 0);
        assert(view == IDLE && !dt2_transfer_batch(2, 3));
    }
    return 0;
}
