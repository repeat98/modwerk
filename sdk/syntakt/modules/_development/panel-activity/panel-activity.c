/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "../../../../machines/syntakt/include/modwerk_events.h"
#include "../../../../runtime/loader/modwerk_module.h"

modwerk_ev_tick panel_tick __asm__("module_tick");
modwerk_ev_draw panel_draw __asm__("module_draw");
modwerk_ev_key panel_key __asm__("module_key");
modwerk_ev_enc panel_encoder __asm__("module_enc");

/* Bound against the official OS image by the private Syntakt builder. */
typedef void fill_rectangle(void *, int, int, int, int, unsigned);
static fill_rectangle *const rectangle = (fill_rectangle *)0x400f7fb6u;
enum { PULSE_TICKS = 60, REDRAW_OFFSET = 0x20, DRAW_SEEN = 1u << 16, KEY_SEEN = 1u << 17, ENCODER_SEEN = 1u << 18 };
static uint8_t remaining, encoder;

void panel_tick(struct modwerk_runtime_api *api, void *controller)
{
    const uint32_t previous = api->value;
    api->value = (previous & 0xffff0000u) | (uint16_t)(previous + 1);
    if (!remaining) return;
    if (controller && (remaining == PULSE_TICKS || remaining == 1))
        ((uint8_t *)controller)[REDRAW_OFFSET] = 1;
    --remaining;
}

void panel_draw(void *bitmap, void *controller, struct modwerk_runtime_api *api)
{
    (void)controller;
    api->value |= DRAW_SEEN;
    if (bitmap && remaining) {
        /* Native bitmap coordinates count up from the bottom. */
        rectangle(bitmap, 109, 2, 125, 12, 0);
        if (encoder) rectangle(bitmap, 111, 6, 123, 8, 1);
        else rectangle(bitmap, 114, 4, 120, 10, 1);
    }
}

int panel_key(void *brain, const void *event, struct modwerk_runtime_api *api)
{
    (void)brain;
    if (event) {
        api->value |= KEY_SEEN;
        encoder = 0;
        remaining = PULSE_TICKS;
    }
    return 0;
}

int panel_encoder(void *brain, const void *event, struct modwerk_runtime_api *api)
{
    (void)brain;
    if (event) {
        api->value |= ENCODER_SEEN;
        encoder = 1;
        remaining = PULSE_TICKS;
    }
    return 0;
}
