/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "upload.h"
#include <stdio.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
static uint8_t bytes[MU_MAX_BYTES];
static void print_digest(const uint8_t digest[MU_DIGEST_BYTES])
{
    for (unsigned i = 0; i < MU_DIGEST_BYTES; ++i) printf("%02x", digest[i]);
    putchar('\n');
}

int main(void)
{
#ifdef _WIN32
    if (_setmode(_fileno(stdin), _O_BINARY) < 0) return 1;
#endif
    uint8_t digest[MU_DIGEST_BYTES];
    size_t n = fread(bytes, 1, sizeof bytes, stdin);
    if (ferror(stdin) || fgetc(stdin) != EOF) return 1;
    mu_sha256(bytes, (uint32_t)n, digest);
    print_digest(digest);

    static const unsigned chunks[] = {1, 63, 2, 127, 7, 512, 65};
    struct mu_sha256_state state;
    mu_sha256_start(&state);
    mu_sha256_update(&state, NULL, 0);
    for (size_t offset = 0, index = 0; offset < n; ++index) {
        unsigned count = chunks[index % (sizeof chunks / sizeof chunks[0])];
        if (count > n - offset) count = (unsigned)(n - offset);
        mu_sha256_update(&state, bytes + offset, count);
        offset += count;
    }
    mu_sha256_finish(&state, digest);
    print_digest(digest);
    return 0;
}
