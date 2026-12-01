/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of IN USE's wire and its question box (in_use.h): a malformed request is refused, a question is answered
 * only after the engine has looked (PENDING until then), an answer is given once, a question changed meanwhile drops the
 * stale answer, and the reply's layout. What the answer says comes from the admission's own checks, tested beside them
 * (test_dsp.c, test_machine_contributors.c, test_module_ui_roots.c, test_controller_board.py). */
#include "in_use.h"
#include <stdio.h>
#include <string.h>
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
#define INTERFACE 3u
static void setup(uint8_t *s, unsigned entry, unsigned how)
{
    s[0] = 0xc1u, s[1] = IN_USE_REQUEST, s[2] = (uint8_t)entry, s[3] = (uint8_t)how, s[4] = INTERFACE, s[5] = 0;
    s[6] = IN_USE_BYTES, s[7] = 0;
}
int main(void)
{
    uint8_t s[8], out[IN_USE_BYTES], answer[IN_USE_BYTES];
    struct in_use_box box;
    memset(&box, 0, sizeof box);
    /* Well formed: the key is entry | how << 8. Anything else is refused (stalled), whatever field is off. */
    setup(s, 3, IN_USE_REMOVED); CHECK(in_use_key(s, INTERFACE, 32) == (3u | 1u << 8));
    setup(s, 31, IN_USE_REPLACED); CHECK(in_use_key(s, INTERFACE, 32) == (31u | 2u << 8));
    setup(s, 32, IN_USE_REMOVED); CHECK(!in_use_key(s, INTERFACE, 32)); /* past the positions */
    setup(s, 0, 0); CHECK(!in_use_key(s, INTERFACE, 32));               /* how 0 */
    setup(s, 0, 3); CHECK(!in_use_key(s, INTERFACE, 32));               /* how 3 */
    setup(s, 0, 1); s[0] = 0x41u; CHECK(!in_use_key(s, INTERFACE, 32)); /* host to device */
    setup(s, 0, 1); s[4] = 2; CHECK(!in_use_key(s, INTERFACE, 32));     /* another interface */
    setup(s, 0, 1); s[5] = 1; CHECK(!in_use_key(s, INTERFACE, 32));
    setup(s, 0, 1); s[6] = 64; CHECK(!in_use_key(s, INTERFACE, 32));    /* another length */
    setup(s, 0, 1); s[7] = 1; CHECK(!in_use_key(s, INTERFACE, 32));
    setup(s, 0, 1); s[1] = 43; CHECK(!in_use_key(s, INTERFACE, 32));
    /* The first ask is PENDING and wakes the engine; asking again before it looked is PENDING again. */
    unsigned key = 5u | IN_USE_REMOVED << 8, due_key;
    uint32_t seq;
    int wake;
    CHECK(!in_use_due(&box, &due_key, &seq));
    CHECK(in_use_ask(&box, key, out, &wake) == IN_USE_BYTES && wake);
    CHECK(!memcmp(out, "MWIU", 4) && out[4] == 1 && out[5] == IN_USE_PENDING && out[6] == IN_USE_REMOVED && out[7] == 5);
    for (unsigned i = 8; i < IN_USE_BYTES; ++i) CHECK(!out[i]);
    CHECK(in_use_ask(&box, key, out, &wake) == IN_USE_BYTES && out[5] == IN_USE_PENDING);
    /* The engine answers it; the next ask returns that answer once, and the one after asks anew. */
    CHECK(in_use_due(&box, &due_key, &seq) && due_key == key);
    const uint8_t parts[8] = {0, 0x04, 0, 0, 0, 0x80, 0, 0};
    in_use_encode(answer, key, 0x873d83ccu, 7u, IN_USE_HELD_EFFECT | IN_USE_HELD_PARTS, 1u << 13 | 1u << 2, parts);
    in_use_store(&box, due_key, seq, answer);
    CHECK(!in_use_due(&box, &due_key, &seq));
    memset(out, 0xee, sizeof out);
    CHECK(in_use_ask(&box, key, out, &wake) == IN_USE_BYTES && !wake && !memcmp(out, answer, IN_USE_BYTES));
    CHECK(out[5] == IN_USE_ANSWERED && out[8] == 0x87 && out[9] == 0x3d && out[10] == 0x83 && out[11] == 0xcc);
    CHECK(out[12] == 7 && out[13] == (IN_USE_HELD_EFFECT | IN_USE_HELD_PARTS) && out[14] == 0x20 && out[15] == 0x04);
    CHECK(out[17] == 0x04 && out[21] == 0x80 && !out[16] && !out[23]);
    CHECK(in_use_ask(&box, key, out, &wake) == IN_USE_BYTES && wake && out[5] == IN_USE_PENDING);
    CHECK(in_use_due(&box, &due_key, &seq) && due_key == key);
    /* Another question while the engine looks: its answer for the old one is dropped, the new one waits. */
    unsigned other = 0u | IN_USE_REPLACED << 8;
    CHECK(in_use_ask(&box, other, out, &wake) == IN_USE_BYTES && wake && out[5] == IN_USE_PENDING && out[6] == 2 && !out[7]);
    in_use_store(&box, due_key, seq, answer);
    CHECK(in_use_ask(&box, other, out, &wake) == IN_USE_BYTES && out[5] == IN_USE_PENDING);
    CHECK(in_use_due(&box, &due_key, &seq) && due_key == other);
    in_use_head(answer, IN_USE_BUSY, other);
    in_use_store(&box, due_key, seq, answer);
    CHECK(in_use_ask(&box, other, out, &wake) == IN_USE_BYTES && out[5] == IN_USE_BUSY && out[6] == 2);
    /* The reply is never a whole multiple of 64 bytes (OCTATRACK_HARDWARE_TRAPS.md). */
    CHECK(IN_USE_BYTES % 64u);
    if (failures) return 1;
    puts("IN USE: malformed requests refused; PENDING until the engine answers; each answer once; a stale one dropped.");
    return 0;
}
