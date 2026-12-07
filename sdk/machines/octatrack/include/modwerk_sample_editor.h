/* SPDX-License-Identifier: MIT
 * Proposed shared Octatrack sample-editor interface. Not released capability.
 * The base owns source access, confirmation and publication; packages own their
 * algorithms and controls. No sample pointer crosses this API. A later tail
 * can copy absolute peaks.
 */
#ifndef MODWERK_SAMPLE_EDITOR_H
#define MODWERK_SAMPLE_EDITOR_H
#include <stdint.h>
#include <stddef.h>
#define MODWERK_SAMPLE_EDITOR_ABI 1u
#define MODWERK_SAMPLE_EDITOR_SLICES 64u
#define MODWERK_SAMPLE_ACTION_BYTES 64u

enum modwerk_sample_kind { MODWERK_SAMPLE_STATIC, MODWERK_SAMPLE_FLEX };
enum modwerk_sample_reply {
    MODWERK_SAMPLE_OK, MODWERK_SAMPLE_BUSY, MODWERK_SAMPLE_STALE,
    MODWERK_SAMPLE_UNSUPPORTED, MODWERK_SAMPLE_INVALID,
    MODWERK_SAMPLE_PRESERVATION, MODWERK_SAMPLE_CONFIRMING,
    MODWERK_SAMPLE_APPLIED, MODWERK_SAMPLE_NO_CHANGE, MODWERK_SAMPLE_FAULT,
    MODWERK_SAMPLE_ANALYZING, MODWERK_SAMPLE_ANALYSIS_FAILED, MODWERK_SAMPLE_ANALYSIS_LIMIT,
    MODWERK_SAMPLE_READ_FAILED
};
struct modwerk_slice_record { uint32_t start, end, loop; };
struct modwerk_sample_view {
    uint32_t kind, slot, frames, frame_rate;
    uint32_t trim_start, trim_end, loop, sample_bpm24, project_bpm24;
    uint32_t count;
    struct modwerk_slice_record records[MODWERK_SAMPLE_EDITOR_SLICES];
} __attribute__((aligned(4)));
/* A proposed edit, never a native write. The base independently checks bounds,
 * complete-record/ordinal preservation and the still-current captured source.
 * There is no promise of amplitude analysis or click-free playback here. */
struct modwerk_sample_grid {
    uint32_t count;
    uint32_t starts[MODWERK_SAMPLE_EDITOR_SLICES];
} __attribute__((aligned(4)));
struct modwerk_sample_editor_api {
    uint32_t abi, bytes;
    /* Functions live in the base. The opening's token is passed BY VALUE to
     * open(), never read later from a mutable shared API object. Tokens cannot
     * survive source, project, writer or owner retirement, or be reused. */
    unsigned (*copy)(uint32_t token, struct modwerk_sample_view *);
    /* Copies the proposal before returning. CONFIRMING means the BASE owns the
     * normal instrument confirmation; it does not mean markers were applied.
     * The module must leave its own modal before the base shows that prompt.
     * NO/cancellation changes nothing. YES revalidates before one publication.
     * No project/sample save is implicit, and no slice Undo is supplied. */
    unsigned (*confirm)(uint32_t token, const struct modwerk_sample_grid *);
    void (*cancel)(uint32_t token);
    /* Replace the active slice table, after the base warns REPLACE SLICES?
     * when the captured count is nonzero. This is a required ABI 1 member;
     * confirm() above offers preservation-only edits. */
    unsigned (*replace)(uint32_t token, const struct modwerk_sample_grid *);
};
/* Keep the ABI-1 prefix type and sizeof unchanged for existing source builds. */
struct modwerk_sample_editor_options_api {
    struct modwerk_sample_editor_api base;
    /* Optional ABI-1 tail, available only when bytes covers this member.
     * SNAP uses the opening's native waveform channel selection. This copies
     * a replacement proposal and shows the same CREATE/REPLACE question.
     * Only YES starts base-owned bounded analysis; no PCM/pointer/callback
     * crosses the interface. A stale/cancelled/failed job publishes nothing.
     * The final slice end may align outside trim, within actual sample bounds.
     * No additional alignment question, implicit save or user Undo is added. */
    unsigned (*replace_options)(uint32_t token,const struct modwerk_sample_grid *,uint32_t options);
} __attribute__((aligned(4)));
/* Optional tail after replace_options. bytes covers read only when the base
 * copies peaks. An options-sized client still sees replace_options, and an
 * ABI-1 client still sees only the prefix. read copies count absolute peaks,
 * each the loudest of span frames: peaks[i] covers frame+i*span up to the
 * next window or the trim end. Every window starts inside the captured trim.
 * channel 0 is the louder of the pair, 1 is left, 2 is right. count is at
 * most MODWERK_SAMPLE_READ_FRAMES and span at most MODWERK_SAMPLE_READ_SPAN;
 * span 1 reads single frames. The first call arms engine work and returns
 * BUSY; the engine reads it in bounded steps; the same request later copies
 * the result. Static and recorder reads use the engine task, as SNAP does.
 * No sample pointer is returned. */
#define MODWERK_SAMPLE_READ_FRAMES 32u
#define MODWERK_SAMPLE_READ_SPAN 4096u
struct modwerk_sample_editor_read_api {
    struct modwerk_sample_editor_options_api options;
    unsigned (*read)(uint32_t token,uint32_t frame,uint32_t count,uint32_t span,uint32_t channel,
                     int32_t *peaks,uint32_t cap,uint32_t *got);
} __attribute__((aligned(4)));
typedef char modwerk_sample_read_follows_options[
    offsetof(struct modwerk_sample_editor_read_api,read)==sizeof(struct modwerk_sample_editor_options_api)?1:-1];
#define MODWERK_SAMPLE_EDITOR_V1_BYTES sizeof(struct modwerk_sample_editor_api)
#define MODWERK_SAMPLE_SNAP_ZERO 1u
#define MODWERK_SAMPLE_EDITOR_HAS_OPTIONS 1
/* One typed contribution to the proposed base-owned action table. The record
 * is 64 bytes and four-byte aligned on ColdFire; label is inline, printable,
 * NUL + zero padding. ColdFire C otherwise permits two-byte struct alignment.
 * open is relocated with the package and must lie in its initialized image.
 * The base copies metadata and retains an image-relative offset plus the full
 * published owner, never a module label/callback in stock's menu arrays.
 * open runs synchronously in the UI task and cannot block. Retained views must
 * be the package's own copies. It receives only a fresh token and the immutable base API. Existing runtime
 * tick/draw/key/encoder hooks drive the module's own dialog afterwards.
 */
/* flags. TEMPO_FREE: the action's proposal does not depend on the project
 * tempo (it places slices from the audio, not from a beat grid). The base then
 * keeps the action open when the project tempo changes, for example under an
 * LFO or external clock; the view keeps the tempo seen at opening. Every other
 * source change still ends the action. Unknown bits refuse the record. */
#define MODWERK_SAMPLE_ACTION_TEMPO_FREE 1u
#define MODWERK_SAMPLE_ACTION_FLAGS MODWERK_SAMPLE_ACTION_TEMPO_FREE
struct modwerk_sample_action {
    uint32_t abi, bytes, action, flags;
    void (*open)(uint32_t token, const struct modwerk_sample_editor_api *);
    char label[32];
    uint32_t reserved[3];
} __attribute__((aligned(4)));
#if UINTPTR_MAX == 0xffffffffu
typedef char modwerk_sample_action_size[
    sizeof(struct modwerk_sample_action)==MODWERK_SAMPLE_ACTION_BYTES ? 1 : -1];
#endif
#endif
