// SPDX-License-Identifier: GPL-3.0-or-later
// Unqualified Digitakt mk1 / OS 1.54 note-stage bridge, with selector adapters.
#include "velocity.h"

int32_t mvl_note_velocity(int32_t track, int32_t velocity)
{
    if (track < 0 || track >= 8 || velocity < 1 || velocity > 127)
        return velocity;

    // Stock's MIDI task owns these words. This hook runs in that same task,
    // after its per-track LFO pass, not on the UI task or MIDI input interrupt.
    const volatile int16_t *params = (const volatile int16_t *)0x421c9188;
    int32_t destination = (uint16_t)params[53 * track + 4] >> 8;
    if (destination != MVL_RELATIVE && destination != MVL_ABSOLUTE)
        return velocity;

    // First LFO's output record is at state base +24 (destination) and +28
    // (scaled amount), in an 80-byte stride. Cross-reference the producer and
    // stock MIDI task consumer; indexed objdump displacements are hexadecimal.
    // This local 1.54 interpretation is not hardware-qualified.
    const volatile int32_t *offset = (const volatile int32_t *)(uintptr_t)
        (0x421f4bacu + 80u * (uint32_t)track);
    return mvl_velocity(destination, velocity, *offset);
}
