#pragma once
#include <stdint.h>
struct perl_release_record {
    uint32_t sample, frames;
    uint8_t track, opening, mode, curve, cutoff, resonance;
    uint16_t reserved;
};
struct perl_release_mailbox {
    struct perl_release_record payload[2];
    uint32_t sequence;
};
extern volatile struct perl_release_mailbox perl_releases[8];

static inline uint32_t perl_next_sequence(uint32_t current) {
    return current==0xffffffu ? 2u : current+1u;
}
_Static_assert(sizeof(struct perl_release_mailbox)==36,"native mailbox layout");
