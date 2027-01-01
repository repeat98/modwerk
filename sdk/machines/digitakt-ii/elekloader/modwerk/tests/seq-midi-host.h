/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The unit's 32-bit addresses on a 64-bit computer: offsets into one block of memory. */
#include <string.h>
extern uint8_t host[1 << 20];
enum { FREE_EVENTS = 16, FREE_DEADLINES = 20, FREE_PAYLOADS = 24, FREE_LOCKS = 28, HOST_PATTERN = 0x40000 };
#define WORD(p, offset) (*(uint32_t *)((uint8_t *)(p) + (offset)))
#define PATTERN(slot) ((const uint8_t *)host + HOST_PATTERN + 0 * (slot))
#define NEXT_FREE(head) WORD(host, head)
#define POINTER(word) ((word) ? host + (word) : 0)
#define ADDRESS(p) ((uint32_t)((const uint8_t *)(p) - host))
uintptr_t allocate_event(void);
uintptr_t allocate_payload(void);
uintptr_t allocate_locks(void);
void submit(void *event, uint32_t deadline);
extern uint32_t LENGTHS[128];
