/* Final segment only, inside the existing controller write lease.
 * The voice reads the fixed slot even if FLEX supplied the first segment.
 * Reserve exactly the original cursor span, including the empty header. */
    volatile uint32_t *p = (volatile uint32_t *)(uintptr_t)U32(0x80001c80u);
    const volatile uint16_t *src = (const volatile uint16_t *)(uintptr_t)U32(0x800062a8u);
    const volatile uint8_t *setup = (const volatile uint8_t *)(uintptr_t)(0x80000830u + 72u*track);
    volatile uint32_t *slot = (volatile uint32_t *)(uintptr_t)
        (0x80001c90u + (ping & 1u)*0xa80u + 336u*track);
    unsigned count = 4 + 2*(start < 16 ? 16-start : 0);
    if (count & 2) {
        *p++ = 0; *p++ = 0;
        count -= 2;
    }
    do {
        *p++ = 0; *p++ = 0; *p++ = 0; *p++ = 0;
        count -= 4;
    } while (count);
    unsigned trig = (U8(0x46104d0cu + track) >> 4) & 1u;
    slot[0] = 0xab090000u;
    slot[1] = 0x09090000u | trig;
    slot[2] = 0;
    slot[3] = 0;
    /* SRC high bytes are live, including locks and LFOs. Ignore fractional
     * bits. Legacy FIXD bytes other than 1 still select free variation. */
    slot[4] = ((uint32_t)(src[0] >> 8) << 16) | (src[1] >> 8);
    slot[5] = ((uint32_t)(src[2] >> 8) << 16) | (src[3] >> 8);
    slot[6] = ((uint32_t)(src[4] >> 8) << 16) | (src[5] >> 8);
    slot[7] = ((uint32_t)setup[0] << 16) | (setup[1] == 1);
    slot[8] = ((uint32_t)setup[2] << 16) | setup[3];
    slot[9] = ((uint32_t)setup[4] << 16) | setup[5];
    if (trig) ++ab_hits;
    U32(0x80001c80u) = (uint32_t)(uintptr_t)p;
