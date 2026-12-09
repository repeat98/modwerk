/* SPDX-License-Identifier: GPL-3.0-or-later */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "../plusdrive.h"
#include "../module-midi.h"
#include "../../../runtime/loader/journal.h"
#include "../../../runtime/loader/set_package.h"
#include "../../../runtime/upload/wire.h"

#define SECTOR 512u
#define A (0x02400000u / SECTOR)
#define B (0x02c00000u / SECTOR)
#define END (0x03400000u / SECTOR)
#define HEADER 84u
#define LENGTH (HEADER + 8u + 1100u)

static uint8_t card[END - A][SECTOR], snapshot[END - A][SECTOR];
static uint8_t candidate[MW_PLUSDRIVE_SET_CAPACITY];
static uint8_t restored[MW_PLUSDRIVE_SET_CAPACITY];
static const uint8_t base[32] = { 1 }, other_base[32] = { 2 };
volatile uint32_t mw_stock_mmc_ready = 1, mw_stock_mmc_sectors = END;
static uint32_t read_fault, fail_write, write_count, calls, rejected_generation;
static unsigned cut_bytes;
static int lose_commit_reply, damage_readback, blocked_admission;
static uint32_t generation;

int mw_stock_mmc_read(uint32_t lba, uint32_t size, void *out)
{
    uint8_t *sector = out;
    assert(size == SECTOR && lba >= A && lba < END && !((uintptr_t)sector % 16u));
    if (lba == read_fault) return -1;
    memcpy(sector, card[lba - A], SECTOR);
    if (damage_readback && write_count && lba == B) sector[100] ^= 1u;
    return 0;
}
int mw_stock_mmc_write(uint32_t lba, uint32_t size, const void *sector)
{
    assert(size == SECTOR && lba >= A && lba < END && !((uintptr_t)sector % 16u));
    assert(lba != B - 2u && lba != END - 2u);
    if (++write_count == fail_write) {
        memcpy(card[lba - A], sector, cut_bytes);
        return -1;
    }
    memcpy(card[lba - A], sector, SECTOR);
    if (lose_commit_reply && lba == END - 1u) read_fault = lba;
    return 0;
}
#define io mw_syntakt_plusdrive

static void put32(uint8_t *dest, uint32_t value)
{
    for (unsigned i = 0; i < 4u; ++i) dest[i] = (uint8_t)(value >> (24u - 8u*i));
}
static void pack(const uint8_t *identity, uint8_t marker, uint32_t length, uint8_t trial[32])
{
    memset(candidate, 0, length);
    memcpy(candidate, "MWST", 4);
    put32(candidate + 4, 1);
    put32(candidate + 16, length);
    memcpy(candidate + 20, identity, 32);
    uint32_t id = 0x12345678;
    uint8_t sha[32];
    if (length > HEADER) {
        uint32_t bytes = length - HEADER - 8u;
        uint8_t *package = candidate + HEADER + 8u;
        put32(candidate + 12, 1);
        put32(candidate + HEADER, id);
        put32(candidate + HEADER + 4, bytes);
        memcpy(package, "MWRM", 4);
        package[5] = 4;
        put32(package + 8, bytes - 32u);
        put32(package + 28, id);
        memset(package + 32, marker, bytes - 32u);
        mu_sha256(package, bytes, sha);
    }
    mu_sha256(candidate + HEADER, length - HEADER, candidate + 52);
    assert(runtime_journal_set_digest(&id, sha, length > HEADER, trial));
}
static int admit(void *context, const uint8_t *set, uint32_t length)
{
    uint8_t *marker = context;
    ++calls;
    assert(runtime_set_u32(set + 16) == length);
    if (runtime_set_u32(set + 8) == rejected_generation) return blocked_admission ? -1 : 0;
    *marker = length == HEADER ? 0 : set[length - 1];
    return 1;
}
static void expect_restore(const uint8_t *identity, uint32_t expected, uint8_t marker)
{
    uint8_t got = 0xff;
    assert(mw_plusdrive_restore(&io, identity, restored, sizeof restored,
                                admit, &got, &generation) == MW_PLUSDRIVE_OK);
    assert(generation == expected && got == marker);
}
static void reset_faults(void)
{
    read_fault = fail_write = write_count = calls = rejected_generation = 0;
    lose_commit_reply = damage_readback = blocked_admission = 0;
}
static void test_transaction(void)
{
    uint8_t trial[32], got;
    assert(mw_plusdrive_restore(&io, base, restored, sizeof restored,
                                admit, &got, &generation) == MW_PLUSDRIVE_EMPTY);
    pack(base, 0x11, LENGTH, trial);
    trial[0] ^= 1u;
    assert(mw_plusdrive_keep(&io, base, 0, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_INVALID);
    assert(!write_count);
    trial[0] ^= 1u;
    assert(mw_plusdrive_keep(&io, base, 0, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_OK);
    assert(generation == 1 && write_count == 4 && runtime_set_u32(candidate + 8) == 0);
    expect_restore(base, 1, 0x11);
    memcpy(snapshot, card, sizeof card);
    pack(base, 0x22, LENGTH, trial);

    /* A torn write in every payload sector or in the commit sector. */
    for (unsigned step = 1; step <= 4; ++step) {
        memcpy(card, snapshot, sizeof card);
        reset_faults();
        fail_write = step;
        cut_bytes = step == 4 ? 60 : 100;
        assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_IO);
        assert(write_count == step);
        expect_restore(base, 1, 0x11);
    }
    memcpy(card, snapshot, sizeof card);
    reset_faults();
    damage_readback = 1;
    assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_IO);
    assert(write_count == 3);
    expect_restore(base, 1, 0x11);

    reset_faults();
    read_fault = END - 1u;
    assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_IO);
    assert(!write_count);
    expect_restore(base, 1, 0x11);

    reset_faults();
    lose_commit_reply = 1;
    assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_UNCERTAIN);
    assert(generation == 1 && write_count == 4);
    reset_faults();
    expect_restore(base, 2, 0x22);
    assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_OK);
    assert(generation == 2 && !write_count);

    rejected_generation = 2;
    blocked_admission = 1;
    calls = 0;
    assert(mw_plusdrive_restore(&io, base, restored, sizeof restored,
                                admit, &got, &generation) == MW_PLUSDRIVE_RECOVERY);
    assert(calls == 1 && generation == 2);
    blocked_admission = 0;
    calls = 0;
    expect_restore(base, 1, 0x11);
    assert(calls == 2);
    rejected_generation = 0;
    card[B - A + 1][12] ^= 1u;
    expect_restore(base, 1, 0x11);
    card[B - A + 1][12] ^= 1u;
    card[END - A - 1][12] ^= 1u;
    expect_restore(base, 1, 0x11);
    card[END - A - 1][12] ^= 1u;

    /* Keep after falling back at boot: preserve the generation we restored. */
    pack(base, 0x33, LENGTH, trial);
    assert(mw_plusdrive_keep(&io, base, 1, trial, candidate, LENGTH, &generation) == MW_PLUSDRIVE_OK);
    assert(generation == 3 && !memcmp(card, snapshot, (B - A) * SECTOR));
    expect_restore(base, 3, 0x33);
}

static void test_capacity_and_base(void)
{
    uint8_t trial[32], got;
    reset_faults();
    pack(other_base, 0, HEADER, trial);
    assert(mw_plusdrive_keep(&io, other_base, 3, trial, candidate, HEADER, &generation) == MW_PLUSDRIVE_STALE);
    assert(!write_count);
    assert(mw_plusdrive_restore(&io, other_base, restored, sizeof restored,
                                admit, &got, &generation) == MW_PLUSDRIVE_EMPTY);
    mw_stock_mmc_sectors = END - 1u;
    assert(mw_plusdrive_keep(&io, other_base, 0, trial, candidate, HEADER, &generation) == MW_PLUSDRIVE_IO);
    assert(!write_count);
    mw_stock_mmc_sectors = END;
    assert(mw_plusdrive_keep(&io, other_base, 0, trial, candidate, HEADER, &generation) == MW_PLUSDRIVE_OK);
    expect_restore(other_base, 4, 0);
    expect_restore(base, 3, 0x33);

    pack(other_base, 0x44, sizeof candidate, trial);
    assert(mw_plusdrive_keep(&io, other_base, 4, trial, candidate, sizeof candidate + 1u, &generation) == MW_PLUSDRIVE_INVALID);
    assert(mw_plusdrive_keep(&io, other_base, 4, trial, candidate, sizeof candidate, &generation) == MW_PLUSDRIVE_OK);
    assert(mw_plusdrive_restore(&io, other_base, restored, sizeof restored - 1u,
                                admit, &got, &generation) == MW_PLUSDRIVE_LIMIT);
    expect_restore(other_base, 5, 0x44);
    assert(!memcmp(candidate + 12, restored + 12, sizeof candidate - 12u));
}

static void test_native_guards(void)
{
    _Alignas(16) uint8_t sector[SECTOR] = { 0 };
    reset_faults();
    assert(io.read(io.user, A - 1u, sector) != 0 && io.write(io.user, END, sector) != 0);
    assert(io.read(io.user, A, sector + 1) != 0 && io.write(io.user, A, 0) != 0);
    mw_stock_mmc_ready = 0;
    assert(io.sectors(io.user) == 0 && io.read(io.user, A, sector) != 0 && io.write(io.user, A, sector) != 0);
    mw_stock_mmc_ready = 1;
    mw_stock_mmc_sectors = UINT32_MAX;
    assert(io.read(io.user, A, sector) != 0 && io.write(io.user, A, sector) != 0);
    mw_stock_mmc_sectors = END;
    assert(!write_count);
}

static void test_streaming_sha(void)
{
    static const char message[] = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
    static const uint8_t expected[32] = {
        0x24,0x8d,0x6a,0x61,0xd2,0x06,0x38,0xb8,0xe5,0xc0,0x26,0x93,0x0c,0x3e,0x60,0x39,
        0xa3,0x3c,0xe4,0x59,0x64,0xff,0x21,0x67,0xf6,0xec,0xed,0xd4,0x19,0xdb,0x06,0xc1
    };
    struct mu_sha256_state sha;
    uint8_t got[32];
    mu_sha256_start(&sha);
    for (unsigned i = 0; i < sizeof message - 1; ++i)
        mu_sha256_update(&sha, (const uint8_t *)message + i, 1);
    mu_sha256_finish(&sha, got);
    assert(!memcmp(expected, got, sizeof got));
}

/* Actual shared loader and wire controller. The fake board has no stock
 * patches, no DSP, and never executes the loaded module image. */
static int stopped = 1, locked, masked;
static uint32_t rejected_module;
int modwerk_machine_stopped(void) { return stopped; }
void *modwerk_machine_uncached(void *p) { return p; }
void modwerk_machine_invalidate_code(void) {}
int modwerk_machine_patchable(uint32_t address, uint32_t length) { (void)address; (void)length; return 0; }
uint8_t *modwerk_machine_code(uint32_t address) { (void)address; return 0; }
void modwerk_machine_flush_data(uint32_t address, uint32_t length) { (void)address; (void)length; }
uint32_t modwerk_machine_lock(void) { assert(!locked); locked = 1; return 4; }
void modwerk_machine_unlock(uint32_t sr) { assert(locked && !masked && sr == 4); locked = 0; }
uint32_t modwerk_machine_mask(void) { assert(locked && !masked); masked = 1; return 7; }
void modwerk_machine_unmask(uint32_t sr) { assert(locked && masked && sr == 7); masked = 0; }
unsigned modwerk_machine_paused(struct runtime_span *span, unsigned max, const struct runtime_context *context)
{ (void)span; (void)max; (void)context; return 0; }
int modwerk_machine_dsp_admit(const struct runtime_dsp *from, struct runtime_dsp *to)
{ (void)from; return to->count || (rejected_module && to->module == rejected_module) ? RUNTIME_CONFLICT : RUNTIME_OK; }
void modwerk_machine_dsp_switch(const struct runtime_dsp *from, const struct runtime_dsp *to)
{ (void)from; (void)to; assert(locked && !masked); }

static struct mw_syntakt_module_store modules;
static struct mw_syntakt_module_midi midi;
static uint8_t staging[512], kept[512], next[512];
static const struct mw_syntakt_module_memory memory = {staging, kept, next, sizeof staging, sizeof kept};
static uint8_t session[32] = { 7 };
static uint8_t offer[512];
static unsigned offer_bytes, offer_count;

static void midi32(uint8_t *p, uint32_t number)
{
    for (unsigned i = 0; i < 5u; ++i, number >>= 7) p[i] = (uint8_t)(number & 0x7fu);
}
static unsigned pack_part(uint8_t *p, const uint8_t *frame, unsigned offset, unsigned length)
{
    midi32(p, offset);
    unsigned used = 5;
    for (unsigned at = 0; at < length;) {
        unsigned mask = used++;
        p[mask] = 0;
        for (unsigned k = 0; k < 7u && at < length; ++k) {
            uint8_t byte = frame[at++];
            if (byte & 0x80u) p[mask] |= 0x40u >> k;
            p[used++] = byte & 0x7fu;
        }
    }
    return used;
}
static enum mu_result request(unsigned cmd, uint32_t transaction, const uint8_t *body, uint32_t length)
{
    uint8_t frame[MU_WIRE_HEADER + 4u + sizeof offer], response[MU_WIRE_RESPONSE];
    uint8_t part[5u + MW_SYNTAKT_PART_BYTES + 14u], packed[MW_SYNTAKT_UPLOAD_REPLY];
    assert(length <= sizeof frame - MU_WIRE_HEADER);
    memcpy(frame, "MWUP", 4);
    put32(frame + 4, (MU_WIRE_VERSION << 16) | cmd);
    put32(frame + 8, transaction);
    put32(frame + 12, length);
    memcpy(frame + 16, session, sizeof session);
    if (length) memcpy(frame + MU_WIRE_HEADER, body, length);
    uint32_t packed_bytes, frame_bytes = MU_WIRE_HEADER + length;
    for (unsigned at = 0; at < frame_bytes; at += MW_SYNTAKT_PART_BYTES) {
        unsigned count = frame_bytes - at;
        if (count > MW_SYNTAKT_PART_BYTES) count = MW_SYNTAKT_PART_BYTES;
        unsigned n = pack_part(part, frame + at, at, count);
        assert(mw_syntakt_module_command(&modules, &midi, MW_SYNTAKT_UP_PART, part, n,
            0, 0, &packed_bytes) == MW_SYNTAKT_UPLOAD_OK && !packed_bytes);
    }
    midi32(part, frame_bytes);
    assert(mw_syntakt_module_command(&modules, &midi, MW_SYNTAKT_UP_RUN, part, 5,
        packed, sizeof packed, &packed_bytes) == MW_SYNTAKT_UPLOAD_OK && packed_bytes == sizeof packed);
    unsigned bytes = 0;
    for (unsigned at = 0; at < packed_bytes;) {
        unsigned mask = packed[at++];
        for (unsigned k = 0; k < 7u && at < packed_bytes; ++k)
            response[bytes++] = packed[at++] | (mask & (0x40u >> k) ? 0x80u : 0u);
    }
    assert(bytes == sizeof response && !memcmp(response, "MWUR", 4));
    return (enum mu_result)runtime_set_u32(response + 16);
}
static void offer_start(void)
{
    memset(offer, 0, sizeof offer);
    memcpy(offer, "MWMS", 4);
    offer[5] = 1;
    memcpy(offer + 16, base, sizeof base);
    uint32_t status = modwerk_machine_lock();
    assert(modwerk_runtime_journal_digest(offer + 48));
    modwerk_machine_unlock(status);
    offer_bytes = RUNTIME_SET_HEADER;
    offer_count = 0;
}
static void offer_row(uint32_t id, unsigned marker)
{
    uint32_t payload = marker ? 8u : 0u;
    uint8_t *p = offer + offer_bytes + 4;
    put32(p - 4, 48u + payload);
    memcpy(p, "MWRM", 4);
    p[5] = 4;
    put32(p + 8, payload);
    put32(p + 20, RUNTIME_EVENTS);
    put32(p + 28, id);
    memset(p + 32, 0xff, 16);
    memset(p + 48, marker, payload);
    offer_bytes += 52u + payload;
    offer[7] = (uint8_t)++offer_count;
    put32(offer + 8, offer_bytes);
}
static void stage_offer(uint32_t tx, enum mu_result verify_result)
{
    uint8_t begin[72], chunk[4 + sizeof offer];
    memcpy(begin, base, sizeof base);
    mu_sha256(offer, offer_bytes, begin + 32);
    put32(begin + 64, modules.upload.generation);
    put32(begin + 68, offer_bytes);
    put32(chunk, 0);
    memcpy(chunk + 4, offer, offer_bytes);
    assert(request(MU_ENTER, 0, 0, 0) == MU_OK);
    assert(request(MU_BEGIN, tx, begin, sizeof begin) == MU_OK);
    assert(request(MU_CHUNK, tx, chunk, 4u + offer_bytes) == MU_OK);
    assert(request(MU_VERIFY, tx, 0, 0) == verify_result);
}
static void expect_module(uint32_t id, unsigned marker)
{
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        const struct runtime_module *module = modwerk_runtime_module(i);
        if (module && module->id == id) { assert(module->dsp.image[0] == marker); return; }
    }
    assert(0);
}
/* Simulate the empty runtime after a reboot without touching the fake eMMC. */
static void reset_runtime(void)
{
    const struct mu_backend *loader = &modwerk_runtime_set_backend;
    offer_start();
    for (unsigned i = 0; i < RUNTIME_MODULES; ++i) {
        const struct runtime_module *module = modwerk_runtime_module(i);
        if (module) offer_row(module->id, 0);
    }
    assert(loader->enter(loader->user) && loader->prepare(loader->user, offer, offer_bytes));
    for (unsigned i = 1; i < offer_count; ++i) assert(loader->publish(loader->user) == MU_PUBLISHING_MORE);
    assert(loader->publish(loader->user) == MU_APPLIED && loader->retire(loader->user));
    assert(loader->leave(loader->user) && !modwerk_runtime_active());
    ++session[0];
    assert(mw_syntakt_modules_init(&modules, &io, &memory, base, session));
}
static void test_loader_lifecycle(void)
{
    memset(card, 0, sizeof card);
    reset_faults();
    assert(mw_syntakt_modules_init(&modules, &io, &memory, base, session));
    assert(!mw_syntakt_modules_request(&modules, 0, 0, 0, 0));
    mw_stock_mmc_ready = 0;
    assert(mw_syntakt_modules_boot(&modules) == MW_PLUSDRIVE_IO);
    mw_stock_mmc_ready = 1;
    assert(mw_syntakt_modules_boot(&modules) == MW_PLUSDRIVE_EMPTY);

    uint8_t partial[7] = {0, 0, 0, 0, 0, 0, 'M'}, reply[MW_SYNTAKT_UPLOAD_REPLY];
    uint32_t reply_bytes;
    assert(mw_syntakt_module_command(&modules, &midi, MW_SYNTAKT_UP_PART, partial, sizeof partial,
        reply, sizeof reply, &reply_bytes) == MW_SYNTAKT_UPLOAD_OK);
    partial[0] = 2; /* a gap */
    assert(mw_syntakt_module_command(&modules, &midi, MW_SYNTAKT_UP_PART, partial, sizeof partial,
        reply, sizeof reply, &reply_bytes) == MW_SYNTAKT_UPLOAD_RANGE && !midi.used);
    midi32(partial, MU_WIRE_HEADER);
    assert(mw_syntakt_module_command(&modules, &midi, MW_SYNTAKT_UP_RUN, partial, 5,
        reply, sizeof reply, &reply_bytes) == MW_SYNTAKT_UPLOAD_RANGE && !reply_bytes);

    offer_start(); offer_row(11, 0x11); offer_row(12, 0x22);
    stage_offer(1, MU_OK);
    assert(request(MU_COMMIT, 1, 0, 0) == MU_PROGRESS);
    assert(request(MU_ACCEPT, 1, 0, 0) == MU_STATE && !write_count);
    assert(request(MU_COMMIT, 1, 0, 0) == MU_OK);
    assert(request(MU_LEAVE, 1, 0, 0) == MU_OK && !write_count);
    assert(request(MU_ENTER, 0, 0, 0) == MU_OK);
    fail_write = 1;
    assert(request(MU_ACCEPT, 1, 0, 0) == MU_BACKEND && !modules.keep_pending);
    assert(request(MU_ROLLBACK, 1, 0, 0) == MU_NEEDS_RECOVERY);
    assert(request(MU_ROLLBACK, 1, 0, 0) == MU_OK && !modwerk_runtime_active());
    assert(!modules.kept_generation);
    assert(request(MU_LEAVE, 1, 0, 0) == MU_OK);

    reset_faults();
    stage_offer(2, MU_OK);
    assert(request(MU_COMMIT, 2, 0, 0) == MU_PROGRESS);
    assert(request(MU_COMMIT, 2, 0, 0) == MU_OK);
    assert(request(MU_ACCEPT, 2, 0, 0) == MU_OK && modules.kept_generation == 1);
    assert(request(MU_LEAVE, 2, 0, 0) == MU_OK);
    expect_module(11, 0x11);
    expect_module(12, 0x22);

    /* A delta can fit upload RAM when the resulting bank would be too large
     * to stage again at boot. Refuse it before starting publication. */
    uint32_t upload_capacity = modules.upload.capacity, writes_before = write_count;
    modules.upload.capacity = 160;
    offer_start(); offer_row(14, 0x44);
    stage_offer(3, MU_REJECTED);
    assert(request(MU_LEAVE, 3, 0, 0) == MU_OK && writes_before == write_count);
    assert(modwerk_runtime_active() == 2);
    modules.upload.capacity = upload_capacity;

    offer_start(); offer_row(11, 0); offer_row(13, 0x33);
    stage_offer(4, MU_OK);
    assert(request(MU_COMMIT, 4, 0, 0) == MU_PROGRESS);
    assert(request(MU_COMMIT, 4, 0, 0) == MU_OK);
    lose_commit_reply = 1;
    assert(request(MU_ACCEPT, 4, 0, 0) == MU_BACKEND && modules.keep_pending);
    assert(request(MU_ROLLBACK, 4, 0, 0) == MU_BACKEND && modules.upload.phase == MU_PENDING);
    assert(request(MU_DISCONNECT, 4, 0, 0) == MU_BACKEND && !modules.upload.disconnecting);
    reset_faults();
    assert(request(MU_ACCEPT, 4, 0, 0) == MU_OK && modules.kept_generation == 2 && !write_count);
    assert(request(MU_LEAVE, 4, 0, 0) == MU_OK);
    assert(modwerk_runtime_active() == 2);
    expect_module(12, 0x22);
    expect_module(13, 0x33);

    reset_runtime();
    assert(mw_syntakt_modules_boot(&modules) == MW_PLUSDRIVE_OK && modules.kept_generation == 2);
    assert(modwerk_runtime_active() == 2 && !write_count);
    expect_module(12, 0x22);
    expect_module(13, 0x33);
    reset_runtime();
    rejected_module = 13;
    assert(mw_syntakt_modules_boot(&modules) == MW_PLUSDRIVE_OK && modules.kept_generation == 1);
    rejected_module = 0;
    assert(modwerk_runtime_active() == 2 && !write_count);
    expect_module(11, 0x11);
    expect_module(12, 0x22);
}

int main(void)
{
    test_streaming_sha();
    test_native_guards();
    test_transaction();
    test_capacity_and_base();
    test_loader_lifecycle();
    puts("PASS: Syntakt +Drive fault recovery and shared MWUP Trial / Keep / Undo / boot restore");
    return 0;
}
