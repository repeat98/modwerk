/* SPDX-License-Identifier: MIT */
#include <stddef.h>
void *memset(void *dst, int value, size_t count) {
    unsigned char *p = dst;
    while (count--)
        *p++ = (unsigned char)value;
    return dst;
}
void *memcpy(void *dst, const void *src, size_t count) {
    unsigned char *d = dst;
    const unsigned char *s = src;
    while (count--)
        *d++ = *s++;
    return dst;
}
