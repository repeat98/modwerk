/* SPDX-License-Identifier: MIT */
#include "nrpn.h"

#ifdef NRPN_HOST
const char *nrpn_storage_project_dir(void);
int nrpn_storage_exists(const char *path);
int nrpn_storage_read(const char *path, uint8_t *data, unsigned length);
int nrpn_storage_write(const char *path, const uint8_t *data, unsigned length);
int nrpn_storage_copy(const char *to, const char *from);
void nrpn_storage_notice(const char *text);
#else
enum {
    PROJDIR = 0x40025230u, F_OPEN = 0x40016864u, F_READ = 0x40016564u,
    F_WRITE = 0x400166b8u, F_COPY = 0x40016388u, F_CLOSE = 0x4001677cu,
    FS_EXISTS = 0x46c823fau, FS_SIZE = 0x46c8241eu, MESSAGE = 0x4005a2b8u
};
static uint32_t file_object[6];
static uint8_t file_buffer[4096];

static const char *nrpn_storage_project_dir(void) {
    return ((const char *(*)(int, int))(uintptr_t)PROJDIR)(0, 0);
}

static int nrpn_storage_exists(const char *path) {
    return (*(int (**)(const char *))(uintptr_t)FS_EXISTS)(path) != 0;
}

static int nrpn_storage_read(const char *path, uint8_t *data, unsigned length) {
    typedef int open_fn(void *, const char *, const char *, void *, unsigned);
    typedef int read_fn(void *, void *, unsigned);
    if (((open_fn *)(uintptr_t)F_OPEN)(file_object, path, "r", file_buffer, sizeof file_buffer) < 0)
        return 0;
    int size = (*(int (**)(uint32_t))(uintptr_t)FS_SIZE)(file_object[0]);
    int ok = size >= 0 && (unsigned)size == length &&
             ((read_fn *)(uintptr_t)F_READ)(file_object, data, length) == 1;
    return ((int (*)(void *))(uintptr_t)F_CLOSE)(file_object) >= 0 && ok;
}

static int nrpn_storage_write(const char *path, const uint8_t *data, unsigned length) {
    typedef int open_fn(void *, const char *, const char *, void *, unsigned);
    typedef int write_fn(void *, const void *, unsigned);
    if (((open_fn *)(uintptr_t)F_OPEN)(file_object, path, "w", file_buffer, sizeof file_buffer) < 0)
        return 0;
    int ok = ((write_fn *)(uintptr_t)F_WRITE)(file_object, data, length) == 1;
    return ((int (*)(void *))(uintptr_t)F_CLOSE)(file_object) >= 0 && ok;
}

static int nrpn_storage_copy(const char *to, const char *from) {
    return ((int (*)(const char *, const char *, int))(uintptr_t)F_COPY)(to, from, 0) >= 0;
}

static void nrpn_storage_notice(const char *text) {
    ((void (*)(const char *, int))(uintptr_t)MESSAGE)(text, 0x3c);
}
#endif

enum { PROJECT_BANKS = 0x400853deu, LOAD_TICKS = 3600u };
static char path[260], backup[260], loaded_path[260];
static uint8_t data[NRPN_LEGACY_SIZE], baseline[NRPN_LEGACY_SIZE], check[NRPN_LEGACY_SIZE];
static NrpnProject file_check;
static NrpnVersion clean, store_version;
static uint8_t pending, loaded, loading_change, has_file, fault, notice, midi_notice, store_ready;
static uint32_t ticks, loading_at;

void nrpn_storage_tick(void) {
    uint16_t sr = nrpn_device_lock();
    ++ticks;
    int show = notice;
    notice = 0;
    int show_midi = !show && midi_notice;
    if (show_midi) midi_notice = 0;
    nrpn_device_unlock(sr);
    if (show) nrpn_storage_notice("NRPN FILE ERROR");
    else if (show_midi) nrpn_storage_notice("NRPN MIDI ERROR");
}

void nrpn_storage_midi_error(void) {
    uint16_t sr = nrpn_device_lock();
    midi_notice = 1;
    nrpn_device_unlock(sr);
}

static uint32_t current_tick(void) {
    uint16_t sr = nrpn_device_lock();
    uint32_t now = ticks;
    nrpn_device_unlock(sr);
    return now;
}

static int in_change(void) {
    return loading_change && (uint32_t)(current_tick() - loading_at) < LOAD_TICKS;
}

static void file_error(void) {
    uint16_t sr = nrpn_device_lock();
    fault = 1;
    notice = 1;
    nrpn_device_unlock(sr);
}

static int faulted(void) {
    uint16_t sr = nrpn_device_lock();
    int result = fault;
    nrpn_device_unlock(sr);
    return result;
}

static void clear_fault(void) {
    uint16_t sr = nrpn_device_lock();
    fault = 0;
    nrpn_device_unlock(sr);
}

static int file_path(char *out, const char *suffix) {
    const char *dir = nrpn_storage_project_dir();
    if (!dir || !*dir) return 0;
    unsigned n = 0;
    while (dir[n]) {
        if (n >= sizeof path - 1) return 0;
        out[n] = dir[n];
        ++n;
    }
    while (*suffix) {
        if (n >= sizeof path - 1) return 0;
        out[n++] = *suffix++;
    }
    out[n] = 0;
    return 1;
}

static int equal_bytes(const uint8_t *a, const uint8_t *b, unsigned n) {
    for (unsigned i = 0; i < n; ++i) if (a[i] != b[i]) return 0;
    return 1;
}

static int same_path(const char *a, const char *b) {
    while (*a && *a == *b) { ++a; ++b; }
    return *a == *b;
}

static void copy_path(char *to, const char *from) {
    while ((*to++ = *from++) != 0) {}
}

static int valid_file(const char *name, uint8_t *out) {
    if (!nrpn_storage_read(name, out, NRPN_LEGACY_SIZE)) return 0;
    nrpn_project_init(&file_check);
    return nrpn_project_begin(&file_check) == NRPN_OK &&
           nrpn_project_legacy(&file_check, out, NRPN_LEGACY_SIZE) == NRPN_OK &&
           nrpn_project_finish(&file_check) == NRPN_OK;
}

static void remember_loaded(void) {
    copy_path(loaded_path, path);
    if (has_file) {
        for (unsigned i = 0; i < sizeof baseline; ++i) baseline[i] = check[i];
    }
}

static void try_load(int directory_confirmed) {
    if (!pending || (loading_change && !directory_confirmed)) return;
    if (!file_path(path, "/nrpn.work")) return;
    has_file = nrpn_storage_exists(path);
    if (has_file &&
        (!valid_file(path, check) ||
         nrpn_device_load_sidecar(check, sizeof check) != NRPN_OK)) {
        nrpn_device_load_cancel();
        file_error();
        pending = 0;
        return;
    }
    clear_fault();
    if (nrpn_device_load_finish_versioned(&clean) == NRPN_OK) {
        remember_loaded();
        loaded = 1;
    } else file_error();
    pending = 0;
}

static int begin_load(void) {
    if (pending) return 1;
    if (nrpn_device_load_begin() != NRPN_OK) return 0;
    pending = 1;
    loaded = 0;
    store_ready = 0;
    return 1;
}

static int save_work(int force) {
    NrpnVersion captured;
    if (!loaded || pending || faulted()) return 0;
    if (!file_path(path, "/nrpn.work") || !file_path(backup, "/nrpn.bak")) {
        file_error();
        return 0;
    }
    if (!same_path(path, loaded_path)) {
        if (nrpn_storage_exists(path) || nrpn_storage_exists(backup)) {
            file_error();
            return 0;
        }
        has_file = 0;
        force = 1;
        copy_path(loaded_path, path);
    }
    if (!force && nrpn_device_snapshot_current(&clean)) return 1;
    if (nrpn_device_snapshot_versioned(data, sizeof data, &captured) != NRPN_OK) {
        file_error();
        return 0;
    }
    if (nrpn_storage_exists(path) != has_file ||
        (has_file && (!valid_file(path, check) || !equal_bytes(check, baseline, sizeof baseline)))) {
        file_error();
        return 0;
    }
    if (has_file) {
        if ((nrpn_storage_exists(backup) && !valid_file(backup, check)) ||
            !nrpn_storage_copy(backup, path) || !valid_file(backup, check) ||
            !equal_bytes(check, baseline, sizeof baseline)) {
            file_error();
            return 0;
        }
    }
    if (!nrpn_storage_write(path, data, sizeof data) ||
        !valid_file(path, check) || !equal_bytes(data, check, sizeof data)) {
        file_error();
        return 0;
    }
    for (unsigned i = 0; i < sizeof baseline; ++i) baseline[i] = data[i];
    has_file = 1;
    clean = captured;
    return 1;
}

unsigned nrpn_ev_bank_written(void) {
    try_load(0);
    if (loaded && !pending) save_work(0);
    return 0;
}

void nrpn_ev_part_clear(unsigned part) {
    if (nrpn_device_clear_part(part) == NRPN_INVALID) file_error();
}

void nrpn_ev_project_store(void) {
    store_ready = 0;
    try_load(0);
    if (!save_work(!has_file) || !nrpn_device_snapshot_current(&clean)) {
        if (!faulted()) file_error();
        return;
    }
    store_version = clean;
    store_ready = 1;
}

unsigned nrpn_ev_project_stored(void) {
    if (!store_ready) return 0;
    store_ready = 0;
    if (!nrpn_device_snapshot_current(&store_version) ||
        !file_path(path, "/nrpn.strd") || !file_path(backup, "/nrpn.sbak")) {
        file_error();
        return 0;
    }
    char work[260];
    if (!file_path(work, "/nrpn.work") || !same_path(work, loaded_path) ||
        !valid_file(work, check) || !equal_bytes(check, baseline, sizeof baseline)) {
        file_error();
        return 0;
    }
    if (nrpn_storage_exists(path)) {
        if (!valid_file(path, data) ||
            (nrpn_storage_exists(backup) && !valid_file(backup, check)) ||
            !nrpn_storage_copy(backup, path) || !valid_file(backup, check) ||
            !equal_bytes(data, check, sizeof data)) {
            file_error();
            return 0;
        }
    }
    if (!nrpn_storage_copy(path, work) || !valid_file(path, check) ||
        !equal_bytes(check, baseline, sizeof baseline)) file_error();
    return 0;
}

void nrpn_ev_project_reload(void) {
    store_ready = 0;
    loading_change = 2;
    loading_at = current_tick();
    if (!loaded || pending || faulted() || !begin_load()) file_error();
}

unsigned nrpn_ev_project_reloaded(void) {
    char saved[260];
    if (loading_change != 2 || !pending || faulted()) return 0;
    if (!file_path(path, "/nrpn.work") || !same_path(path, loaded_path) ||
        !file_path(backup, "/nrpn.bak") || !file_path(saved, "/nrpn.strd") ||
        nrpn_storage_exists(path) != has_file ||
        (has_file && (!valid_file(path, check) || !equal_bytes(check, baseline, sizeof baseline)))) {
        goto failed;
    }
    int saved_exists = nrpn_storage_exists(saved);
    if (saved_exists) {
        if (!valid_file(saved, data)) goto failed;
    } else {
        nrpn_project_init(&file_check);
        if (nrpn_project_legacy_encode(&file_check, data, sizeof data) != NRPN_OK) goto failed;
    }
    if (nrpn_device_load_sidecar(data, sizeof data) != NRPN_OK) goto failed;
    if (has_file) {
        if ((nrpn_storage_exists(backup) && !valid_file(backup, check)) ||
            !nrpn_storage_copy(backup, path) || !valid_file(backup, check) ||
            !equal_bytes(check, baseline, sizeof baseline)) goto failed;
    }
    if (has_file || saved_exists) {
        if (!nrpn_storage_write(path, data, sizeof data) ||
            !valid_file(path, check) || !equal_bytes(check, data, sizeof data)) goto failed;
        has_file = 1;
    }
    clear_fault();
    if (nrpn_device_load_finish_versioned(&clean) != NRPN_OK) goto failed;
    remember_loaded();
    loaded = 1;
    pending = 0;
    loading_at = current_tick();
    return 0;

failed:
    nrpn_device_load_cancel();
    pending = 0;
    file_error();
    return 0;
}

void nrpn_ev_banks_load(void) {
    if (loading_change == 2 && in_change()) return;
    loading_change = 1;
    loading_at = current_tick();
    begin_load();
}

unsigned nrpn_ev_banks_loaded(void) {
    try_load(0);
    return 0;
}

void nrpn_ev_bank_load(unsigned banks, uint32_t caller) {
    (void)banks;
    if (caller == PROJECT_BANKS && pending) {
        loading_at = current_tick();
        try_load(1);
    }
}

void nrpn_ev_project_new(void) {
    if (pending && loading_change) return;
    if (in_change()) {
        try_load(0);
        if (!pending) loading_change = 0;
        return;
    }
    if (pending) {
        nrpn_device_load_cancel();
        pending = 0;
    }
    loading_change = 0;
    if (!begin_load()) return;
    clear_fault();
    if (!file_path(path, "/nrpn.work") || nrpn_storage_exists(path) ||
        nrpn_device_load_finish_versioned(&clean) != NRPN_OK) {
        nrpn_device_load_cancel();
        file_error();
    } else {
        has_file = 0;
        remember_loaded();
        loaded = 1;
    }
    pending = 0;
}

unsigned nrpn_ev_modules_ready(void) {
    if (loaded) return 0;
    if (begin_load()) try_load(0);
    return 0;
}
