/* SPDX-License-Identifier: GPL-3.0-or-later
 * Use the real link and wire decoder with the existing host panel stubs. */
#define main other_link_cases
#include "dt2_link_host.c"
#undef main

static unsigned poll_trial(unsigned command, unsigned bad)
{
    uint8_t request_bytes[MU_WIRE_HEADER] = {'M','W','U','P',0,MU_WIRE_VERSION,0,command};
    uint8_t m[HEADER + PACKED(MU_WIRE_HEADER) + 1] = {0xf0,0x7d,'M','W','L',LINK_VERSION,1,CMD_UPLOAD};
    if (bad) request_bytes[bad] ^= 1;
    uint8_t *end = pack(m + HEADER, request_bytes, sizeof request_bytes);
    *end++ = 0xf7;
    upload(m, (int)(end - m));
    return last_reply[8];
}

int main(void)
{
    armed = 1;
    human_ticks = 0;
    mw_link_identity(0x12345678, 1234);
    CHECK(upload_start());
    CHECK(poll_trial(MU_HELLO, 0) == ST_HUMAN);
    const uint8_t bytes[16] = {1,2,3,4};
    struct mu_offer offer = {.transaction=1, .length=sizeof bytes, .generation=controller.generation};
    memcpy(offer.session, controller.session, MU_DIGEST_BYTES);
    memcpy(offer.base, controller.base, MU_DIGEST_BYTES);
    mu_sha256(bytes, sizeof bytes, offer.digest);
    CHECK(mu_enter(&controller) == MU_OK);
    CHECK(mu_begin(&controller, &offer) == MU_OK);
    CHECK(mu_chunk(&controller, 1, 0, bytes, sizeof bytes) == MU_OK);
    CHECK(mu_verify(&controller, 1) == MU_OK);
    CHECK(mu_commit(&controller, 1) == MU_OK);
    CHECK(mu_leave(&controller) == MU_OK && controller.phase == MU_TRIAL);
    for (unsigned tick = 0; tick < HOST_TICKS * 3; ++tick) {
        human_ticks = 0;
        if (!(tick % 30)) {
            CHECK(poll_trial(MU_HELLO, 0) == ST_OK && upload_quiet == 0);
            uint8_t raw[MU_WIRE_RESPONSE];
            unpack_reply(last_reply + HEADER + 1, raw, sizeof raw);
            CHECK(be(raw + 16) == MU_OK && be(raw + 20) == MU_TRIAL);
        }
        upload_tick();
        CHECK(controller.phase == MU_TRIAL);
    }
    upload_quiet = 123;
    for (unsigned cmd = MU_ENTER; cmd <= MU_DISCONNECT; ++cmd)
        CHECK(poll_trial(cmd, 0) == ST_HUMAN);
    for (unsigned byte = 1; byte < MU_WIRE_HEADER; ++byte)
        CHECK(poll_trial(MU_HELLO, byte) == ST_HUMAN);
    armed = 0;
    CHECK(poll_trial(MU_HELLO, 0) == ST_NOT_ARMED);
    CHECK(upload_quiet == 123 && controller.phase == MU_TRIAL && !set_kept_calls);
    armed = 1;
    for (unsigned tick = 0; tick <= HOST_TICKS; ++tick) upload_tick();
    CHECK(controller.phase == MU_NORMAL && !set_kept_calls);
    CHECK(!memcmp(controller.active, controller.base, MU_DIGEST_BYTES));
    return failed;
}
