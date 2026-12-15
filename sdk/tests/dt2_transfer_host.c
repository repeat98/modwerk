/* SPDX-License-Identifier: GPL-3.0-or-later
 * Use the real OS transfer encoder's messages (test_dt2_transfer.py) and the upload
 * controller's states. A frame draws only while the host is transferring. */
#include <assert.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include "../machines/digitakt-ii/elekloader/base/transfer.c"

const char fw_font[] = "";
static unsigned pending, draws;
static char labels[6][64];
uint32_t dt2_fx_status(void) { return 0xe0000000u | pending; }

void fw_fillrect(void *bmp, int x, int y, int right, int top, int color)
{
    (void)bmp;
    assert(0 <= x && x <= right && right < 128 && 0 <= y && y <= top && top < 64);
    assert(color == SET || color == CLEAR || color == INVERT);
}

int fw_textf(void *bmp, const void *font, int x, int y, unsigned flags, const char *format, ...)
{
    (void)bmp;
    assert(font == fw_font && flags == CENTER && draws < 6 && x >= 0 && x < 128 && y >= 0 && y <= 59);
    va_list args;
    va_start(args, format);
    int n = vsnprintf(labels[draws++], sizeof labels[0], format, args);
    va_end(args);
    return n;
}

static struct mu_context upload;
static uint8_t ctrl[0x21];
static void tick(unsigned expected, int prompt)
{
    ctrl[0x20] = 0;
    dt2_transfer_tick(ctrl, &upload, prompt);
    assert(view == expected);
    draws = 0;
    dt2_transfer_draw(NULL, ctrl);
    assert((draws != 0) == (expected != IDLE));
}

static void packet(const char *path)
{
    uint8_t data[2500];
    FILE *f = fopen(path, "rb");
    assert(f);
    unsigned n = (unsigned)fread(data, 1, sizeof data, f);
    assert(n < sizeof data && feof(f));
    fclose(f);
    dt2_transfer_rx(data, n);
}

int main(int argc, char **argv)
{
    assert(argc == 5);
    tick(IDLE, 0);
    packet(argv[2]); /* a write alone never opens the screen */
    tick(IDLE, 0);
    packet(argv[1]);
    tick(UPDATE, 0);
    assert(!strcmp(labels[0], "BASE UPDATE") && !strcmp(labels[2], "0%"));
    packet(argv[2]);
    tick(UPDATE, 0);
    assert(!strcmp(labels[2], "49%"));
    for (unsigned i = 1; i < 90; ++i) tick(UPDATE, 0);
    tick(IDLE, 0);
    assert(ctrl[0x20]);
    packet(argv[3]);
    tick(UPDATE, 0);
    assert(!strcmp(labels[2], "99%"));
    packet(argv[4]); /* short final block */
    tick(IDLE, 0);
    assert(ctrl[0x20]);
    packet(argv[1]);
    tick(UPDATE, 0);
    tick(IDLE, 1); /* never cover UPGRADE OS NOW? */
    tick(IDLE, 0);
    upload.phase = MU_RECEIVING;
    upload.offer.length = 200;
    for (upload.received = 0; upload.received <= 200; upload.received++) tick(RECEIVE, 0);
    assert(!strcmp(labels[0], "MODWERK SYNC") && !strcmp(labels[2], "100%"));
    upload.phase = MU_NORMAL;
    tick(IDLE, 0);
    assert(ctrl[0x20]); /* abort or disconnect */
    upload.phase = MU_VERIFIED;
    tick(START, 0);
    pending = 1;
    upload.phase = MU_PENDING;
    tick(START, 0);
    upload.phase = MU_TRIAL;
    for (unsigned i = 0; i < 90; ++i) tick(START, 0);
    pending = 0;
    tick(IDLE, 0);
    assert(ctrl[0x20]);
    tick(IDLE, 0);
    assert(!ctrl[0x20]);
    return 0;
}
