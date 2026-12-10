/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "module-midi.h"
#include "../../runtime/loader/loader.h"
#include "module-probe-build.h"

extern unsigned mw_stock_transport(void);
extern volatile uint32_t mw_stock_current_task;
extern int mw_syntakt_usb_send(const uint8_t *, unsigned);
extern uint8_t __run_start[], __run_words[];

enum { CMD_DIAG = 0x22, CMD_MODS = 0x33, CMD_SET_IDENTITY = 0x34, REQUEST_MAX = 128,
       HEADER = 8, QUIET_TICKS = 300 };
static struct mw_syntakt_module_store store;
static struct mw_syntakt_module_midi midi;
#ifndef MW_SYNTAKT_UPLOAD_BYTES
#define MW_SYNTAKT_UPLOAD_BYTES 1024u
#endif
static uint8_t stage[MW_SYNTAKT_UPLOAD_BYTES], kept[1024], candidate[1024];
static const struct mw_syntakt_module_memory memory = {stage, kept, candidate, sizeof stage, sizeof kept};
static const uint8_t probe_digest[32] = MW_PROBE_DIGEST;
static uint8_t request[REQUEST_MAX], reply[HEADER + 2u + MW_SYNTAKT_UPLOAD_REPLY];
static volatile unsigned request_length;
static unsigned reply_length, quiet, boot_retry, started;
static uint32_t engine_task;
static volatile uint8_t engine_busy, in_module;
static enum mw_plusdrive_result boot_result = MW_PLUSDRIVE_IO;

#ifdef MODWERK_SYNTAKT_MAIN_HOOKS
extern volatile uint8_t mw_syntakt_settings_row_built;

/* Hooks and the loader share one stock task. Do not follow a module pointer
 * from a different task, during nested dispatch or during a loader operation. */
int mw_syntakt_ui_begin(void)
{
    if (!engine_task || engine_task != mw_stock_current_task || engine_busy || in_module) return 0;
    in_module = 1;
    return 1;
}

void mw_syntakt_ui_end(void) { in_module = 0; }
#endif

/* The smoke package is the only executable admitted by this variant.
 * It runs synchronously on the engine task and cannot publish a callback
 * or store a pointer into its own image. It uses no stock sites or DSP. */
int modwerk_machine_image_validate(const struct runtime_dsp *image)
{
    unsigned different = 0;
    for (unsigned i = 0; i < sizeof probe_digest; ++i) different |= image->package_sha256[i] ^ probe_digest[i];
    return different ? RUNTIME_CONFLICT : RUNTIME_OK;
}
int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to)
{
    (void)from;
    return to->count || to->engine_count || to->foreign_roots ? RUNTIME_CONFLICT : RUNTIME_OK;
}
void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to)
{ (void)from; (void)to; }
int modwerk_machine_patchable(uint32_t address, uint32_t length) { (void)address; (void)length; return 0; }
uint8_t *modwerk_machine_code(uint32_t address) { (void)address; return 0; }
void *modwerk_machine_uncached(void *p) { return p; }
int modwerk_machine_stopped(void) { return !mw_stock_transport(); }
uint32_t modwerk_machine_mask(void)
{
    uint32_t sr;
    __asm__ volatile ("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "cc", "memory");
    return sr;
}
void modwerk_machine_unmask(uint32_t sr)
{ __asm__ volatile ("move.w %0,%%sr" :: "d"(sr) : "cc", "memory"); }
uint32_t modwerk_machine_lock(void) { return modwerk_machine_mask(); }
void modwerk_machine_unlock(uint32_t sr) { modwerk_machine_unmask(sr); }
unsigned modwerk_machine_paused(struct runtime_span *span, unsigned max, const struct runtime_context *context)
{
    (void)span; (void)context;
    /* With only the pinned probe, no other stack can own a reference.
     * Fail closed outside the one task or inside its probe callback. */
    return !engine_task || engine_task != mw_stock_current_task || in_module ? max + 1u : 0;
}
void modwerk_machine_invalidate_code(void)
{
    /* OS 1.42 sets A50CE100 at reset. Keep the operating bits and invalidate
     * the instruction and branch caches as the other ColdFire bases do. */
    __asm__ volatile ("movec %0,%%cacr\n\tnop" :: "d"(0xa40ce100u) : "memory");
}
void modwerk_machine_flush_data(uint32_t address, uint32_t length)
{
    for (uint32_t line = address & ~15u; line < address + length; line += 16u)
        for (unsigned way = 0; way < 4u; ++way)
            __asm__ volatile ("cpushl %%dc,(%0)" :: "a"(line | way) : "memory");
    __asm__ volatile ("nop" ::: "memory");
}

static void put32(uint8_t *p, uint32_t value)
{
    for (unsigned i = 0; i < 4u; ++i) p[i] = (uint8_t)(value >> (24u - 8u * i));
}
static unsigned pack(const uint8_t *source, unsigned length, uint8_t *dest)
{
    unsigned used = 0;
    for (unsigned i = 0; i < length;) {
        uint8_t *mask = dest + used++;
        *mask = 0;
        for (unsigned j = 0; j < 7u && i < length; ++j) {
            uint8_t byte = source[i++];
            if (byte & 0x80u) *mask |= 0x40u >> j;
            dest[used++] = byte & 0x7fu;
        }
    }
    return used;
}

/* The stock MIDI task is the only producer. Release the inbox only after
 * the UI task has finished both the operation and its deferred reply. */
int mw_syntakt_module_receive(const uint8_t *message, int length)
{
    if (length < HEADER + 1 || length > REQUEST_MAX || message[0] != 0xf0 ||
        message[1] != 0x7d || message[2] != 'M' || message[3] != 'W' || message[4] != 'L' ||
        message[5] != 1 || message[length - 1] != 0xf7) return 0;
    unsigned command = message[7];
    if (command != MW_SYNTAKT_UP_PART && command != MW_SYNTAKT_UP_RUN && command != CMD_MODS &&
        command != CMD_SET_IDENTITY && command != CMD_DIAG) return 0;
    for (int i = 6; i < length - 1; ++i) if (message[i] & 0x80) return 0;
    if (!request_length) {
        for (int i = 0; i < length; ++i) request[i] = message[i];
        __asm__ volatile ("" ::: "memory");
        request_length = (unsigned)length;
    }
    return 1;
}

static void respond(void)
{
    unsigned command = request[7], status = MW_SYNTAKT_UPLOAD_BAD;
    uint32_t length = request_length - HEADER - 1u, used = 0;
    uint8_t data[16 + 4 + 24u * RUNTIME_MODULES];
    uint8_t *out = reply + HEADER + 1;
    if (command == MW_SYNTAKT_UP_PART || command == MW_SYNTAKT_UP_RUN) {
#ifdef MODWERK_SYNTAKT_MAIN_HOOKS
        enum mu_phase before = store.upload.phase;
#endif
        status = mw_syntakt_module_command(&store, &midi, command, request + HEADER, length,
                                           out, MW_SYNTAKT_UPLOAD_REPLY, &used);
#ifdef MODWERK_SYNTAKT_MAIN_HOOKS
        if (before != MU_TRIAL && store.upload.phase == MU_TRIAL) modwerk_runtime_api.value = 0;
#endif
    } else if (command == CMD_DIAG && !length) {
        put32(data, boot_result);
        put32(data + 4, store.kept_generation);
        uint32_t value = modwerk_runtime_api.value;
#ifdef MODWERK_SYNTAKT_MAIN_HOOKS
        if (mw_syntakt_settings_row_built) value |= 1u << 19;
#endif
        put32(data + 8, value);
        put32(data + 12, store.keep_pending);
        used = pack(data, 16, out);
        status = MW_SYNTAKT_UPLOAD_OK;
    } else if (!store.loaded) {
        status = MW_SYNTAKT_UPLOAD_BUSY;
    } else if (command == CMD_SET_IDENTITY && !length) {
        modwerk_runtime_set_refresh();
        unsigned bytes = modwerk_runtime_set_identity(data);
        if (bytes) {
            used = pack(data, bytes, out);
            status = MW_SYNTAKT_UPLOAD_OK;
        } else status = MW_SYNTAKT_UPLOAD_BUSY;
    } else if (command == CMD_MODS && (!length || length == 5)) {
        uint32_t largest, free = modwerk_runtime_free(&largest);
        unsigned first = length ? request[HEADER] : 0;
        put32(data, free);
        put32(data + 4, largest);
        put32(data + 8, modwerk_runtime_refusal());
        put32(data + 12, modwerk_runtime_active());
        used = pack(data, 16u + modwerk_runtime_list(data + 16, first, RUNTIME_MODULES), out);
        status = MW_SYNTAKT_UPLOAD_OK;
    }
    if (status == MW_SYNTAKT_UPLOAD_OK) quiet = 0;
    for (unsigned i = 0; i < HEADER; ++i) reply[i] = request[i];
    reply[7] |= 0x40;
    reply[8] = (uint8_t)status;
    out[used] = 0xf7;
    reply_length = HEADER + 2u + used;
}

void mw_syntakt_module_tick(void)
{
    uint32_t task = mw_stock_current_task;
    if (!task || (engine_task && engine_task != task) || engine_busy) return;
    engine_task = task;
    engine_busy = 1;
    if (!started) {
        uint32_t seed[] = {*(volatile uint32_t *)0xfc07000cu,
                           *(volatile uint32_t *)0xfc07400cu,
                           *(volatile uint32_t *)0xfc07800cu, 0x4d575431u};
        uint8_t nonce[32], base[32];
        mu_sha256(__run_start, (uint32_t)(uintptr_t)__run_words * 4u, base);
        mu_sha256((const uint8_t *)seed, sizeof seed, nonce);
        started = mw_syntakt_modules_init(&store, &mw_syntakt_plusdrive, &memory, base, nonce);
    }
    if (started && !store.loaded && modwerk_machine_stopped()) {
        if (boot_retry) --boot_retry;
        else {
            boot_result = mw_syntakt_modules_boot(&store);
            boot_retry = 30;
        }
    }
    if (request_length) {
        if (!reply_length) respond();
        if (mw_syntakt_usb_send(reply, reply_length)) {
            reply_length = 0;
            __asm__ volatile ("" ::: "memory");
            request_length = 0;
        }
    }
    if (store.loaded && store.upload.phase != MU_NORMAL && ++quiet >= QUIET_TICKS) {
        quiet = QUIET_TICKS - 1u;
        if (mu_disconnect(&store.upload) == MU_OK) { quiet = 0; midi.used = 0; }
    }
#ifndef MODWERK_SYNTAKT_MAIN_HOOKS
    in_module = 1;
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        const struct runtime_module *module = modwerk_runtime_module(i);
        if (module && module->hook[RUNTIME_TICK])
            ((void (*)(struct modwerk_runtime_api *))module->hook[RUNTIME_TICK])(&modwerk_runtime_api);
    }
    in_module = 0;
#endif
    engine_busy = 0;
}
