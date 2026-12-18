/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "usb-diagnostics.h"
#include "../../machines/octatrack/elekloader/diag.h"

enum { BAD_REQUEST = 2, OUT_OF_RANGE = 4 };
static struct diag_log log;

static void start_log(void)
{
    if (log.magic) return;
    log.magic = DIAG_MAGIC;
    log.version = DIAG_VERSION;
    log.nonce = *(const volatile uint32_t *)0xfc07000cu;
    log.boot = 1;
    log.seq = log.incidents = 2;
    log.incident[0].seq = 1;
    log.incident[0].boot = 1;
    log.incident[0].kind = DIAG_START;
    log.incident[1].seq = 2;
    log.incident[1].boot = 1;
    log.incident[1].kind = DIAG_BASE;
    log.incident[1].a = MW_SYNTAKT_DIAG_BUILD;
    for (unsigned i = 0; i < sizeof log.incident[0].keys; ++i) {
        log.incident[0].keys[i] = 0xff;
        log.incident[1].keys[i] = 0xff;
    }
}

static void put32(uint8_t *out, uint32_t word)
{
    for (unsigned i = 0; i < 5; ++i, word >>= 7) out[i] = word & 0x7f;
}

static uint32_t get32(const uint8_t *in)
{
    uint32_t word = 0;
    for (unsigned i = 0; i < 5; ++i) word |= (uint32_t)in[i] << (7 * i);
    return word;
}

static unsigned log_reply(uint8_t *out, uint32_t offset, uint32_t bytes)
{
    put32(out, offset);
    put32(out + 5, bytes);
    const uint8_t *source = (const uint8_t *)&log + offset;
    unsigned length = 10;
    while (bytes) {
        unsigned mask = length++;
        out[mask] = 0;
        for (unsigned bit = 0x40; bit && bytes; bit >>= 1, --bytes, ++source) {
            if (*source & 0x80) out[mask] |= bit;
            out[length++] = *source & 0x7f;
        }
    }
    return length;
}

unsigned mw_syntakt_diagnostics_reply(uint8_t command, const uint8_t *body, uint8_t length,
                                     uint8_t *status, uint8_t *payload)
{
    *status = 0;
    if (command == MW_SYNTAKT_DIAG && !length) {
        start_log();
        put32(payload, (uint32_t)(uintptr_t)&log);
        put32(payload + 5, sizeof log);
        return 10;
    }
    if (command == MW_SYNTAKT_LOG && length == MW_SYNTAKT_LOG_REQUEST_BYTES &&
        body[4] < 16 && body[9] < 16) {
        uint32_t offset = get32(body), count = get32(body + 5);
        if (count && count <= MW_SYNTAKT_LOG_CHUNK_BYTES && offset < sizeof log && count <= sizeof log - offset) {
            start_log();
            return log_reply(payload, offset, count);
        }
        *status = OUT_OF_RANGE;
    } else {
        /* LOAD reports unsupported until CPU2 audio has a verified meter. */
        *status = BAD_REQUEST;
    }
    return 0;
}
