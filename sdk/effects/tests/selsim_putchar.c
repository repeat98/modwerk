/* SPDX-License-Identifier: MIT */
/* putchar for a program run under selsim (sdk/tests/test_effects.py): UART0 of the ADSP-21569, as selsim models it.
 * Enables the transmitter once, then waits for the holding register to be empty before each character. */
#include <stdint.h>

#define MMR(a) (*(volatile uint32_t *)(a))
#define UART0_CTL 0x31003004u
#define UART0_STAT 0x31003008u
#define UART0_CLK 0x31003010u
#define UART0_THR 0x31003024u

int putchar(int c)
{
    static int ready;
    if (!ready) {
        MMR(UART0_CTL) = 0;
        MMR(UART0_CLK) = 0x80000001u;
        MMR(UART0_CTL) = 0x301u;
        ready = 1;
    }
    while ((MMR(UART0_STAT) & 0x20u) == 0)
        ;
    MMR(UART0_THR) = (uint32_t)(uint8_t)c;
    return c;
}
