/* SPDX-License-Identifier: MIT */
#include "nrpn.h"

void module_tick(void) {
    nrpn_device_tick();
    nrpn_storage_tick();
}

void module_draw(unsigned char *frame) {
    nrpn_device_draw(frame);
}

int module_key(int code, int pressed) {
    return nrpn_device_key(code, pressed);
}

int module_enc(int encoder, int delta) {
    return nrpn_device_enc(encoder, delta);
}
