/* SPDX-License-Identifier: GPL-3.0-or-later
 * OS 1.40C glue for the EP0 vendor transport (sdk/runtime/upload/vendor.c).
 *
 * USB ISR (usb_base.s shims): modwerk_ep0_dispatch from the unknown-request
 * tail, modwerk_ep0_poll at the start of the transfer path, and
 * modwerk_ep0_bus_reset at bus reset and session end. Engine task:
 * modwerk_engine_idle, chained before the logger's idle hook.
 *
 * A SUBMIT data stage goes into a descriptor of our own with
 * interrupt-on-complete. The stock completion loop may take its completion
 * bit (harmlessly, in its idle state 11 with no awaited OUT descriptor), but
 * the completion raises the USB interrupt again, and the poll finishes the
 * transfer from the descriptor itself. No ISR spin waits for the host.
 *
 * The controller's backend is boot.c's: the runtime loader's for module
 * packages, plus whole OS images for a RAM boot. */
#include "status.h"
#ifdef MODWERK_SETTINGS
#include "settings.h"
#endif
#ifdef MODWERK_DSP_LOADER
#include "selftest.h"
#include "fxids.h"
#include "diag.h"
#include "in_use.h"
#include "context.h"
#endif
#include "vendor.h"
#include "usb_base.h"
#include "usb_attach.h"
#include "usb_stock_sends.h"
#ifdef MODWERK_USB_FUNCTIONS
#include "usb_function.h"
#endif
#include "runtime.h"
#include "boot.h"
#include "flash.h"
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
#include "volatile_service.h"
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
#include "saved_set_session.h"
#endif
#ifdef MODWERK_DEV
void modwerk_cost_stamp(unsigned k); /* diag.c: the development profile of the base's hooks */
#define MW_STAMP(k) modwerk_cost_stamp(k)
#else
#define MW_STAMP(k) ((void)0)
#endif

#define UNCACHED(p) ((void *)((uintptr_t)(p) + 0x08000000u))
#define STOCK_POOL ((volatile uint32_t *)0x4ec95000u) /* usb_stock_sends.h */
#define REG(a) (*(volatile uint32_t *)(a))
/* The stock copy of the SETUP packet being handled, in USB byte order. */
#define SETUP ((const uint8_t *)0x46c8ce08u)
#define ENDPTSETUPSTAT REG(0xfc0b01acu)
#define ENDPTPRIME REG(0xfc0b01b0u)
#define ENDPTSTAT REG(0xfc0b01b8u)
#define ENDPTFLUSH REG(0xfc0b01b4u)
#define ENDPTCOMPLETE REG(0xfc0b01bcu)
#define ENDPTCTRL0 REG(0xfc0b01c0u)
#define ENDPTCTRL1 REG(0xfc0b01c4u)
#define USBCMD REG(0xfc0b0140u)  /* bit 0 RS: the pull-up */
#define PORTSC1 REG(0xfc0b0184u)
#define OTGSC REG(0xfc0b01a4u)
#define DEVICEADDR REG(0xfc0b0154u) /* USBADR in bits 31-25: 0 until a host addresses the unit, and after a bus reset */
#define FRINDEX REG(0xfc0b014cu)    /* the frame number of the host's last start-of-frame packet */
/* Stock EP0 state: 10 while an IN stage is pending, 11 when idle. */
#define EP0_STATE REG(0x460bb3ecu)
/* Stock's awaited OUT descriptor; null unless one of its own OUT stages runs. */
#define EP0_OUT_AWAITED REG(0x460bb3f4u)
/* Points at the EP0 OUT queue head. */
#define EP0_OUT_QH REG(0x46c8ce18u)
#define ENGINE_QUEUE ((void *)0x460d17ceu)
/* kernel post(queue, message): never blocks, masks interrupts itself; the
 * stock USB ISR posts with it. */
#define POST ((void (*)(void *, const void *))0x40000c3cu)
/* Stock status IN: a zero-length IN on EP0, state 10. Uses d0/a0/a1 only. */
#define STATUS_IN ((void (*)(void))0x4001d524u)

#define DTD_ACTIVE 0x80u
#define DTD_ERRORS 0x68u /* halted, data buffer error, transaction error */
#define DTD_IOC 0x8000u

#define MODWERK_EP0_REFUSE 0xffffffffu
#define MODWERK_EP0_RECEIVING 0xfffffffeu

struct dtd { uint32_t next, token, page[5], reserved; };

extern const uint8_t modwerk_base_digest[MU_DIGEST_BYTES];
static struct mv_transport transport;
/* usb_ep0_send fills only the first page of its transfer descriptor:
 * 256-byte alignment keeps every reply inside one 4 KiB page. */
static uint8_t reply[512] __attribute__((aligned(512))); /* within one 4 KiB page */
/* EP0 DMA addresses a single page. Filled only when the host asks for a frame. */
static uint16_t lcd_reply[514] __attribute__((aligned(2048)));
static struct dtd data_dtd __attribute__((aligned(32)));
static uint8_t started, receiving;
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
static struct mvs_service volatile_service __attribute__((aligned(16)));
#define VOLATILE_SERVICE ((struct mvs_service *)UNCACHED(&volatile_service))
static uint8_t volatile_started, volatile_receiving;
#endif
static volatile uint8_t wake_posted;
static volatile uint8_t held; /* a frame put off until settled: the tick wakes the engine to look again */
static uint32_t expected, frames, refusals, resets;
/* Hardware-run evidence for DIAG: what the data stage path saw last. */
static uint32_t primes, completions, submit_state, last_token, last_received, prime_status, qh_next, frame_head, abandons;
/* The tick's catch-ups and refusals (modwerk_ep0_tick), the descriptor's token at the last abandon (not active: the
 * data had come) and the queue head's overlay token at the last refusal (what the controller had received). */
static volatile uint32_t caught, stalled, abandoned_token, stuck_overlay;
/* Only the last normal SUBMIT may answer a sequence-specific DIAG. Zero means no sample. */
static uint16_t sample_sequence, remaining_plus_one;
static uint8_t track_receive;
static uint32_t waited; /* ticks the primed data stage has not completed */
const uint8_t *modwerk_ep0_reply;
#ifdef MODWERK_DSP_LOADER
/* IN USE's question and answer (in_use.h): the ISR asks, the engine answers; both through the uncached alias. */
static struct in_use_box in_use_box;
#endif
/* The engine ignores messages whose first byte is above 45 and returns to
 * its receive, where the idle hook runs: a wake-up and nothing else. */
static const uint8_t wake_message[4] __attribute__((aligned(4))) = {0xff, 0, 0, 0};

static struct mu_context controller;
static uint8_t controller_started;
#ifdef MODWERK_SAVED_SET_EXPORT
/* Source-linked BSS reservation: ISR and engine use only its uncached alias. */
struct msx_session modwerk_saved_set_export __attribute__((aligned(4)));
#define SAVED_SET ((struct msx_session *)UNCACHED(&modwerk_saved_set_export))
int modwerk_modset_export_idle(void);
int modwerk_dsp_export_idle(void);
int octamod_log_can_flush(void);
int modwerk_saved_set_busy(void) { return msx_session_active(SAVED_SET); }
static int saved_set_structural_safe(void)
{
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE)) return 0;
#endif
    if (receiving || held || (controller_started && controller.phase != MU_NORMAL) ||
        !modwerk_modset_export_idle() || !modwerk_dsp_export_idle() ||
        !modwerk_machine_stopped() || REG(0x460d1cb8u) != 1u || REG(0x460e76a0u)) return 0;
#ifdef MODWERK_RESIDENT_STOCK_HOOKS
    /* Mandatory board-owned ACK/reset state. No permissive weak default. */
    int modwerk_stock_hook_export_idle(void);
    if (!modwerk_stock_hook_export_idle()) return 0;
#endif
    return 1;
}
int modwerk_saved_set_safe(void)
{
    uint32_t lock = modwerk_machine_lock();
    int safe = msx_session_reading(SAVED_SET) && saved_set_structural_safe() && octamod_log_can_flush();
    modwerk_machine_unlock(lock);
    return safe;
}
#elif defined(MODWERK_RESIDENT_STOCK_HOOKS)
/* No saved-set export in this base, so no export session is ever busy. The resident stock hooks and the controller
 * board ask before their writes (resident_base.patch, controller_board.c). */
int modwerk_saved_set_busy(void) { return 0; }
#endif
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
/* Called only while the loader retains the real board stable lock. No new
 * lock, work, logger flush or transport initialization occurs here. */
int modwerk_machine_journal_begin_safe(void)
{
#ifdef MODWERK_SAVED_SET_EXPORT
    const struct mv_transport *t = UNCACHED(&transport);
    return started && !wake_posted && t->resets == t->handled && t->lapses == t->lapses_handled &&
        !modwerk_saved_set_busy() && saved_set_structural_safe();
#else
    return 0;
#endif
}
#endif
/* A host session is open (an install, a trial, its self-test): dsp.c moves no code meanwhile. */
/* status.c's transfer screens: what a host is sending now. 0 nothing; else what (1 modules, 2 a base's container for
 * flash.c, 3 a whole base for a RAM boot: told by the first staged bytes) and, shifted up by four, how far (0 arriving,
 * with `permille` of it here; 1 all here and being started). Read from the UI task: single words of the engine's state,
 * and a figure a frame late is no harm. */
unsigned modwerk_upload_view(uint32_t *permille);
unsigned modwerk_upload_view(uint32_t *permille)
{
    *permille = 0;
    if (!controller_started) return 0;
    unsigned phase = controller.phase, step = phase == MU_VERIFIED || phase == MU_PUBLISHING;
    uint32_t got = controller.received, all = controller.offer.length;
    if ((phase != MU_RECEIVING && !step) || !all) return 0;
    const uint8_t *d = controller.staging;
    unsigned what = got < 4u ? 0 : d[0] == 'E' && d[1] == 'L' && d[2] == 'E' && d[3] == 'K' ? 2u :
                    d[0] == 0x4fu && d[1] == 0xefu && d[2] == 0xffu && d[3] == 0xe4u ? 3u : 1u; /* boot.c's OS_FIRST */
    *permille = step || got >= all ? 1000u : got / (all / 1000u + 1u);
    return what ? what | step << 4 : 0;
}
int modwerk_upload_busy(void);
int modwerk_upload_busy(void) {
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE)) return 1;
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    if (modwerk_saved_set_busy()) return 1;
#endif
    return controller_started && controller.phase != MU_NORMAL;
}
/* A settled trial may use the instrument. Receiving, publication, rollback and disconnect still own it. */
int modwerk_upload_settled(void)
{
    if(receiving || held)return 0;
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE))return 0;
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    if(modwerk_saved_set_busy())return 0;
#endif
    return !controller_started || (controller.initialized && controller.active_known && !controller.disconnecting &&
        (controller.phase==MU_NORMAL || controller.phase==MU_TRIAL));
}
#ifdef MODWERK_SAMPLE_EDITOR
int mw_sample_ep0_wake(const void *message) { return message==wake_message; }
int mw_sample_transport_ready(void) { return modwerk_upload_settled(); }
#endif

static void wake(void)
{
    if (wake_posted) return;
    wake_posted = 1;
    POST(ENGINE_QUEUE, wake_message);
}

static struct mv_transport *vendor(void)
{
    struct mv_transport *t = UNCACHED(&transport);
    if (!started) {
        (void)mv_init(t, MODWERK_VENDOR_INTERFACE, modwerk_base_digest, MODWERK_MODEL, MV_CAN_SUBMIT);
        started = 1;
    }
    return t;
}

static void flush_receive(void)
{
    ENDPTFLUSH = 1u;
    for (uint32_t i = 0; (ENDPTFLUSH & 1u) && i < 100000u; ++i) {}
}

static uint32_t prime_receive(uint8_t *buffer,uint32_t length)
{
        track_receive = SETUP[1] == MV_SUBMIT;
        /* Stock's completion loop handles an EP0 OUT completion harmlessly
         * only in its idle state (11) with no awaited OUT descriptor; in any
         * other state it spins on the bit forever. This new SETUP has ended
         * whatever transfer stock was tracking (its SETUP path also cleared
         * the EP0 completion bits), so take EP0 into the idle state for ours.
         * On hardware the state was not idle here: a fast host's SETUP can
         * clear the previous IN completion before stock processes it. */
        submit_state = EP0_STATE << 16 | (EP0_OUT_AWAITED != 0);
        EP0_STATE = 11u;
        EP0_OUT_AWAITED = 0;
        struct dtd *d = UNCACHED(&data_dtd);
        uint32_t at = (uint32_t)(uintptr_t)buffer;
        d->next = 1u;
        d->token = length << 16 | DTD_IOC | DTD_ACTIVE;
        d->page[0] = at;
        for (uint32_t i = 1; i < 5; ++i) d->page[i] = (at & ~0xfffu) + 0x1000u * i;
        volatile uint32_t *qh = (volatile uint32_t *)(uintptr_t)EP0_OUT_QH;
        /* ZLT off: with it on (stock's setting) a stage of whole 64-byte packets
         * waits for a zero-length packet the host never sends (hardware, usbtest9). */
        qh[0] |= 1u << 29;
        qh[2] = (uint32_t)(uintptr_t)d;
        ENDPTPRIME = ENDPTPRIME | 1u;
        ++primes, waited = 0;
        qh_next = qh[2];
        prime_status = ENDPTPRIME << 16 | (ENDPTSTAT & 0xffffu);
        expected = length;
        receiving = 1;
        return MODWERK_EP0_RECEIVING;
}

/* DIAG (0xC1, bRequest 4, wValue 0, wLength 68, never a multiple of 64; see
 * vendor.h): read-only counters for a hardware run, big-endian after "MWUD",
 * version 3, flags (bit 0 supports the 70-byte read) and two zero bytes:
 * runtime ticks, the test module's value, whether a module is active, frames
 * received, our refusals, bus resets, data stages primed and completed, the
 * stock EP0 state (high 16 bits) and awaited-OUT flag at the last SUBMIT,
 * the last descriptor token and received count, ENDPTPRIME (high) and
 * ENDPTSTAT (low) right after priming, the queue head's next pointer read
 * back, the first four bytes received, and data stages abandoned. */
static int diag(const uint8_t *s, uint8_t *out)
{
    if (s[0] != MV_RESULT_TYPE || s[1] != 4 || s[4] != MODWERK_VENDOR_INTERFACE || s[5] || s[7]) return 0;
    uint16_t sequence = s[2] | (uint16_t)s[3] << 8;
    if (s[6] != 70 && (s[6] != 68 || sequence)) return 0;
    uint32_t words[15] = {modwerk_runtime_calls(), modwerk_runtime_value(), modwerk_runtime_active() != 0,
                          frames, refusals, resets, primes, completions, submit_state, last_token,
                          last_received, prime_status, qh_next, frame_head, abandons};
    out[0] = 'M'; out[1] = 'W'; out[2] = 'U'; out[3] = 'D'; out[4] = 3; out[5] = 1; out[6] = out[7] = 0;
    for (uint32_t i = 0; i < 60; ++i) out[8 + i] = (uint8_t)(words[i / 4] >> (24 - 8 * (i % 4)));
    if (s[6] == 70) {
        uint16_t remaining = remaining_plus_one && sequence == sample_sequence ? remaining_plus_one - 1u : 0xffffu;
        out[68] = remaining >> 8; out[69] = (uint8_t)remaining;
    }
    return s[6];
}

static void sample_token(uint32_t token)
{
    uint32_t remaining = token >> 16 & 0x7fffu;
    if (track_receive && remaining <= expected) remaining_plus_one = (uint16_t)(remaining + 1u);
}

/* Before completion the dTD can still hold the original length. Only the controller's
 * current overlay, after it has consumed this prime, measures partial progress. */
static void sample_overlay(void)
{
    volatile uint32_t *qh = (volatile uint32_t *)(uintptr_t)EP0_OUT_QH;
    if (!(ENDPTPRIME & 1u) && qh[1] == (uint32_t)(uintptr_t)UNCACHED(&data_dtd))
        sample_token(qh[3]);
}

/* What Windows asks before it binds WinUSB to the vendor interface: the BOS
 * descriptor (GET_DESCRIPTOR 0x0F) and the Microsoft OS 2.0 descriptor set
 * (vendor device request, wIndex 7); both from usb_base.py. Replies are cut
 * to wLength, so neither needs a zero-length packet. */
static uint32_t windows(const uint8_t *s, uint8_t *out)
{
    const uint8_t *blob;
    uint32_t n, want = s[6] | (uint32_t)s[7] << 8;
    if (s[0] == 0x80 && s[1] == 6 && s[3] == 0x0f && !s[2] && !s[4] && !s[5])
        blob = modwerk_bos, n = MODWERK_BOS_BYTES;
    else if (s[0] == 0xc0 && s[1] == MODWERK_MS_VENDOR_CODE && !s[2] && !s[3] && s[4] == MODWERK_MS_OS_20_INDEX && !s[5]) {
        blob = modwerk_msos20, n = MODWERK_MSOS20_BYTES;
#ifdef MODWERK_USB_FUNCTIONS
        if (want) modwerk_usb_function_ms_os();
#endif
    } else return 0;
    if (n > want) n = want;
    for (uint32_t i = 0; i < n; ++i) out[i] = blob[i];
    modwerk_ep0_reply = out;
    return n;
}

#ifdef MODWERK_DSP_LOADER
/* Out of line: `out` is the reply's uncached alias, which GCC would otherwise take for a write past `reply`. */
static __attribute__((noinline, noclone)) unsigned in_use_isr(unsigned key, uint8_t *out)
{
    int ask;
    unsigned n = in_use_ask(UNCACHED(&in_use_box), key, out, &ask);
    if (ask) wake();
    return n;
}
#endif
/* Unknown-request tail. A length sends modwerk_ep0_reply; 0 leaves a request
 * that is not ours to the stock STALL; REFUSE stalls EP0 both ways; RECEIVING
 * returns with our data stage primed and no status yet. */
uint32_t modwerk_ep0_dispatch(void);
uint32_t modwerk_ep0_dispatch(void)
{
    struct mv_transport *t = vendor();
    uint8_t *out = UNCACHED(reply);
    if (receiving) sample_overlay();
    if (SETUP[0] == MV_SUBMIT_TYPE && SETUP[1] == MV_SUBMIT && SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5]) {
        remaining_plus_one = 0;
        sample_sequence = SETUP[2] | (uint16_t)SETUP[3] << 8;
        track_receive = 0;
    }
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    /* A new SETUP abandons an incomplete private OUT. Unknown writes trigger
     * board expiry/recovery, never controller adoption or frame replay. */
    if(receiving && volatile_receiving) {
        receiving=volatile_receiving=0;++abandons;flush_receive();
        modwerk_volatile_reset(VOLATILE_SERVICE);wake();
    }
    if(SETUP[1]>=34u && SETUP[1]<=36u) {
        uint32_t length=(uint32_t)SETUP[6]|(uint32_t)SETUP[7]<<8;
        if(SETUP[2] || SETUP[3] || SETUP[4]!=MODWERK_VENDOR_INTERFACE || SETUP[5]) return MODWERK_EP0_REFUSE;
        if(SETUP[1]!=34u) {
            if(SETUP[0]!=MV_RESULT_TYPE || length!=MVS_STATUS_BYTES) return MODWERK_EP0_REFUSE;
            if(!volatile_started) { wake();return MODWERK_EP0_REFUSE; }
            modwerk_ep0_reply=out;return modwerk_volatile_status(VOLATILE_SERVICE,out);
        }
        if(SETUP[0]!=MV_SUBMIT_TYPE || !volatile_started || length<MVS_HEADER_BYTES ||
           length>MVS_FRAME_BYTES || !(length%64u) || VOLATILE_SERVICE->queued ||
           (controller_started && controller.phase!=MU_NORMAL) || receiving || held
#ifdef MODWERK_SAVED_SET_EXPORT
           || modwerk_saved_set_busy()
#endif
           ) return MODWERK_EP0_REFUSE;
        /* Only the bounded completed frame is queued. No parser, allocation,
         * source declaration, Begin or publication work runs in the ISR. */
        volatile_receiving=1;
        return prime_receive(t->frame,length);
    }
    if((modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE)) &&
       SETUP[0]==MV_SUBMIT_TYPE) return MODWERK_EP0_REFUSE;
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    /* The export lease freezes controller mutation before SETUP can reserve
     * a receiving frame. The completed queued frame also blocks export begin. */
    if (modwerk_saved_set_busy() && SETUP[0] == MV_SUBMIT_TYPE && SETUP[1] == MV_SUBMIT &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5]) return MODWERK_EP0_REFUSE;
#endif
    struct mv_reply r = mv_setup(t, SETUP);
    if (receiving) { /* mv_setup abandoned it; take it off the queue too. */
        receiving = 0;
        ++abandons;
        flush_receive();
    }
    if (r.action == MV_PASS) {
        uint32_t n = windows(SETUP, out);
#ifdef MODWERK_USB_FUNCTIONS
        /* Neither stock's nor the vendor interface's: a module's USB function may answer it itself
         * (ev_usb_control). Nothing is sent or stalled here then: stock's done path. */
        if (!n && modwerk_usb_function_control()) return MODWERK_EP0_RECEIVING;
#endif
        return n;
    }
    uint32_t diagnostic_bytes = r.action == MV_STALL ? diag(SETUP, out) : 0;
    if (diagnostic_bytes) {
        modwerk_ep0_reply = out;
        return diagnostic_bytes;
    }
    /* CAPABILITIES (0xC1, bRequest 29, wValue 0, wLength 12): MWCP v1,
     * loader ABI, feature bits, site/copy bounds. Older bases stall; canSubmit
     * alone does not imply that a package's runtime ABI is supported. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 29 && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6] == 12u && !SETUP[7]) {
        modwerk_ep0_reply = out;
        unsigned n = modwerk_runtime_capabilities(out);
        out[6] |= 1u; /* feature bit 8: this base writes its own container to NOR over USB (flash.c) */
        out[6] |= 0x20u; /* feature bit 13: composed LCD over USB */
#ifdef MODWERK_DSP_LOADER
        out[6] |= 0x40u; /* feature bit 14: IN USE (in_use.h) */
#endif
        return n;
    }
    /* Same fixed MWLC reply as the development reader. Stock's UI task swaps
     * the displayed buffer after a flush; it cannot redraw during this ISR.
     * The front buffer includes menus and overlays (octabam TRAPS, the page plane). */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 7 && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == sizeof lcd_reply) {
        const uint16_t *front = *(const uint16_t *volatile *)0x400b970cu;
        if (!front || ((uintptr_t)front & 1u)) return MODWERK_EP0_REFUSE;
        uint16_t *snapshot = UNCACHED(lcd_reply);
        snapshot[0] = 0x4d57; snapshot[1] = 0x4c43; /* MWLC, big endian */
        for (unsigned i = 0; i < 512; ++i) snapshot[i + 2] = front[i];
        modwerk_ep0_reply = (const uint8_t *)snapshot;
        return sizeof lcd_reply;
    }
    /* SLOTS (0xC1, bRequest 39, wValue 0, wLength 24): the two-slot layout as the engine last read it (flash.h),
     * zeros before its first look. Read-only; bases before the two slots stall it. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 39 && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6] == FLASH_SLOTS_BYTES && !SETUP[7]) {
        for (unsigned i = 0; i < FLASH_SLOTS_BYTES; ++i) out[i] = modwerk_flash_slots[i];
        modwerk_ep0_reply = out;
        return FLASH_SLOTS_BYTES;
    }
#ifdef MODWERK_USB_FUNCTIONS
    /* USB FUNCTION (0xC1, bRequest 41, wValue 0, wLength 8): whether the base is about to reconnect or is
     * reconnecting because a module's USB function came or went, and whether the configuration the host read holds
     * one (usb_function.h). Read-only; bases without ot_usb_functions stall it. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 41 && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6] == MODWERK_USB_FUNCTION_STATUS_BYTES && !SETUP[7]) {
        modwerk_ep0_reply = out;
        return modwerk_usb_function_status(out);
    }
#endif
#ifdef MODWERK_SETTINGS
    /* Read-only install presets. The current panel choice remains private to the unit. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 42u && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6] == 4 + 8 * MODWERK_SETTINGS_ROOM && !SETUP[7]) {
        unsigned n = modwerk_settings_presets(out);
        if (!n) return MODWERK_EP0_REFUSE;
        modwerk_ep0_reply = out;
        return n;
    }
#endif
#ifdef MODWERK_RUNTIME_SETS
    /* Exact baseline identity; only cached copies in the ISR. A stale cache
     * wakes its engine owner and refuses this read until it is refreshed. */
    if(r.action==MV_STALL && SETUP[0]==MV_RESULT_TYPE && SETUP[1]==38u && !SETUP[2] && !SETUP[3] &&
       SETUP[4]==MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6]==40u && !SETUP[7]) {
        unsigned n=modwerk_runtime_set_identity(out);
        if(!n) { wake();return MODWERK_EP0_REFUSE; }
        modwerk_ep0_reply=out;return n;
    }
#endif
    /* INVENTORY (0xC1, bRequest 27, wValue the first entry, wLength 316): the installed modules (loader.c
     * modwerk_runtime_list), so the site can make the unit match a module set; 13 a page, so a host asks on from
     * wValue 13 while a page comes back full. Read-only. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 27 && SETUP[2] < RUNTIME_MODULES && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == 4u + 24u * 13u) {
        modwerk_ep0_reply = out;
        return modwerk_runtime_list(out, SETUP[2], 13u);
    }
    /* OFF (0xC1, bRequest 40, wValue the first entry, wLength 288): the modules switched off on the unit (modset.c
     * modwerk_modset_off_list), so the site shows them and leaves them off; 5 a page, so a host asks on from wValue 5
     * while a page comes back full. Refused while the shelf moves: the host asks again. Read-only; bases before the
     * MODULES page stall it. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 40 && SETUP[2] < RUNTIME_MODULES && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == 8u + MODSET_OFF_ENTRY * MODSET_OFF_PAGE) {
        unsigned n = modwerk_modset_off_list(out, SETUP[2], MODSET_OFF_PAGE);
        if (!n) return MODWERK_EP0_REFUSE;
        modwerk_ep0_reply = out;
        return n;
    }
    /* RESTORE (0xC1, bRequest 43, wValue the first entry, wLength 168): what this start's restore did with each package
     * of the card's set, loaded or left out and why (modset.c modwerk_modset_restore_list), where the unit says only SOME
     * MODULES FAILED; 5 a page, so a host asks on from wValue 5 while a page comes back full. Read-only; older bases stall it. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 43 && SETUP[2] < RUNTIME_MODULES && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == 8u + MODSET_RESTORE_ENTRY * MODSET_RESTORE_PAGE) {
        modwerk_ep0_reply = out;
        return modwerk_modset_restore_list(out, SETUP[2], MODSET_RESTORE_PAGE);
    }
#ifdef MODWERK_SAVED_SET_EXPORT
    if (r.action == MV_STALL && SETUP[1] >= 31u && SETUP[1] <= 33u) {
        uint32_t lock = modwerk_machine_lock();
        int begin_safe = !wake_posted && t->resets == t->handled && t->lapses == t->lapses_handled &&
                         saved_set_structural_safe();
        unsigned n = msx_session_request(SAVED_SET, SETUP, out, MODWERK_VENDOR_INTERFACE, begin_safe);
        modwerk_machine_unlock(lock);
        if (n) {
            if (SAVED_SET->file.status == MSX_PENDING) wake();
            modwerk_ep0_reply = out;
            return n;
        }
        return MODWERK_EP0_REFUSE;
    }
#endif
#ifdef MODWERK_DSP_LOADER
    /* LOAD: one cached snapshot, no meter request or task message. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 30 && !SETUP[2] && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && SETUP[6] == 48u && !SETUP[7]) {
        unsigned modwerk_status_load(uint8_t *);
        modwerk_ep0_reply = out;
        return modwerk_status_load(out);
    }
    /* LOG (0xC1, bRequest 37, wValue the page, wLength 244): diag.c's diagnostics log, a page at a time, from
     * battery RAM; the site uploads it only with the member's consent. Read-only. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == DIAG_LOG_REQUEST && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == DIAG_PAGE) {
        modwerk_ep0_reply = out;
        return modwerk_diag_read(out, SETUP[2]);
    }
    /* MISSING (0xC1, bRequest 14, wValue the first entry, wLength 316): the modules the project names that are not
     * installed (dsp.c modwerk_dsp_missing_list), so the host can offer them; at most 13 a page, so a host asks on
     * from wValue 13 while a page comes back full (page 0 is the reply from before pages). Read-only. */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 14 && SETUP[2] < MODWERK_MISSING_MAX && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == 4u + 24u * MODWERK_MISSING_PAGE) {
        unsigned modwerk_dsp_missing_list(uint8_t *, unsigned, unsigned);
        modwerk_ep0_reply = out;
        return modwerk_dsp_missing_list(out, SETUP[2], MODWERK_MISSING_PAGE);
    }
    /* IN USE (0xC1, bRequest 44, wValue entry | how << 8, wLength 24): where the unit would refuse a change of that
     * module as in use (in_use.h). Notes the question and wakes the engine, which answers it; read-only. */
    if (r.action == MV_STALL && SETUP[1] == IN_USE_REQUEST) {
        unsigned key = in_use_key(SETUP, MODWERK_VENDOR_INTERFACE, RUNTIME_MODULES);
        if (!key) return MODWERK_EP0_REFUSE;
        modwerk_ep0_reply = out;
        return in_use_isr(key, out);
    }
    /* SELFTEST (0xC1, bRequest 21, wValue 1 start or 0 read, wLength 96): dsp.c's self-test (PROJ > MODWERK > SELF
     * TEST), which the site runs on a trial before it is kept; the record either way (selftest.h). */
    if (r.action == MV_STALL && SETUP[0] == MV_RESULT_TYPE && SETUP[1] == 21 && SETUP[2] <= 1u && !SETUP[3] &&
        SETUP[4] == MODWERK_VENDOR_INTERFACE && !SETUP[5] && (SETUP[6] | SETUP[7] << 8) == sizeof modwerk_selftest) {
#ifdef MODWERK_SAVED_SET_EXPORT
        if (SETUP[2] && modwerk_saved_set_busy()) return MODWERK_EP0_REFUSE;
#endif
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
        if(SETUP[2] && (modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE))) return MODWERK_EP0_REFUSE;
#endif
        if (SETUP[2]) (void)modwerk_selftest_start();
        modwerk_selftest_refresh();
        for (unsigned i = 0; i < sizeof modwerk_selftest; ++i) out[i] = ((const volatile uint8_t *)&modwerk_selftest)[i];
        /* The refusal word's top byte (big-endian, so its first): what keeps a change from beginning now (runtime.h
         * MACHINE_BUSY_*), so a host can say why it was refused as `unsafe`. Until 0.8.2 a stopped unit was refused
         * until a power cycle and no log could say why (#2211). The loader's refusal and its slot keep the low bytes. */
        out[__builtin_offsetof(struct selftest, refusal)] = (uint8_t)modwerk_machine_busy();
        modwerk_ep0_reply = out;
        return sizeof modwerk_selftest;
    }
#endif
#ifdef MODWERK_DEV
    if (r.action == MV_STALL) { /* development bases: KEY and SCREEN (dev.c) */
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
        if(modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE)) return MODWERK_EP0_REFUSE;
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
        if (modwerk_saved_set_busy()) return MODWERK_EP0_REFUSE;
#endif
        uint32_t modwerk_dev_request(const uint8_t *, const uint8_t **, uint8_t *);
        uint32_t n = modwerk_dev_request(SETUP, &modwerk_ep0_reply, out);
        if (n) return n;
    }
#endif
    if (r.action == MV_RECEIVE) return prime_receive(r.buffer,r.length);
    if (r.action != MV_SEND || r.length > sizeof reply) { ++refusals; return MODWERK_EP0_REFUSE; }
    for (uint32_t i = 0; i < r.length; ++i) out[i] = r.buffer[i];
    modwerk_ep0_reply = out;
    return r.length;
}

void modwerk_usb_retire_replies(void);
/* Start of the transfer path, before stock reads a new SETUP. */
void modwerk_ep0_poll(void);
void modwerk_ep0_poll(void)
{
    if (usb_stock_sends_full(STOCK_POOL, REG(0x400b986eu))) modwerk_usb_retire_replies();
#ifdef MODWERK_USB_FUNCTIONS
    modwerk_usb_function_isr(); /* ev_usb_isr: a module's USB function retires its endpoint before stock's loop */
#endif
    if (!receiving) return;
    struct mv_transport *t = vendor();
    if (ENDPTSETUPSTAT & 1u) { /* The host gave this data stage up. */
        sample_overlay();
        receiving = 0;
        ++abandons;
        abandoned_token = ((volatile struct dtd *)UNCACHED(&data_dtd))->token;
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
        if(volatile_receiving) { volatile_receiving=0;modwerk_volatile_reset(VOLATILE_SERVICE);wake(); }
        else
#endif
        mv_abandon(t);
        flush_receive();
        return;
    }
    uint32_t token = ((volatile struct dtd *)UNCACHED(&data_dtd))->token;
    if (token & DTD_ACTIVE) return;
    sample_token(token);
    receiving = 0;
    ENDPTCOMPLETE = 1u; /* Ours, if the stock loop has not taken it. */
    uint32_t received = token & DTD_ERRORS ? 0 : expected - (token >> 16 & 0x7fffu);
    const volatile uint8_t *head = t->frame;
    ++completions; last_token = token; last_received = received;
    frame_head = (uint32_t)head[0] << 24 | (uint32_t)head[1] << 16 | (uint32_t)head[2] << 8 | head[3];
    int accepted;
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(volatile_receiving) { volatile_receiving=0;accepted=received==expected &&
        modwerk_volatile_queue(VOLATILE_SERVICE,t->frame,received); }
    else
#endif
    accepted=mv_data(t,received);
    if (accepted) {
        ++frames;
        STATUS_IN();
        wake();
    } else {
        ++refusals;
        ENDPTCTRL0 = ENDPTCTRL0 | 0x00010001u; /* Refuse the status stage. */
    }
}

/* Selecting the same USB configuration again need not pass through a bus reset.
 * Discard only the old disk replies here. A full reset also ends the trial. */
void modwerk_usb_retire_replies(void)
{
    usb_stock_sends_retire(STOCK_POOL, &ENDPTFLUSH);
    REG(0x4ec948ccu) = 0; /* EP1 IN's queue head keeps a flushed reply's ACTIVE bit; stock's sender never clears it */
    /* The READ or WRITE they belonged to is over: a WRITE left open took the next command for its data, onto the card. */
    REG(0x460bb408u) = REG(0x460bb40cu) = REG(0x460bb3d4u) = 0;
}

/* CLEAR_FEATURE(halt) on the disk's endpoints, before stock answers it: the host gave a command up. Stock queues a status for
 * each such request, owed or not, and drops nothing, so every later status answers an older command, and with all twelve
 * slots waiting its interrupt spins for good (PC 0x4001d078). Outside DISK MODE each refused WRITE left one behind. */
void modwerk_ep1_clear_halt(void);
void modwerk_ep1_clear_halt(void)
{
    /* The card still brings the blocks of a READ given up (0x460bae18: card busy), and the next READ would take them for its own
     * with a good status. Stock's way once more: the host sees the wrong tag and clears again when the card is done. */
    if (REG(0x460bb408u) && REG(0x460bae18u)) return;
    modwerk_usb_retire_replies();
    REG(0x4ec96000u) = 0; /* The next command arrives in a given-up WRITE's data; stock then read this buffer, and ran the old WRITE again. */
    if (!(ENDPTCTRL1 & 0x00010000u)) REG(0x460bb37au) = 1; /* IN was not halted: no status owed, by stock's own flag */
}

/* Bus reset or session end: the controller's disconnect, on the engine. */
void modwerk_ep0_bus_reset(void);
void modwerk_ep0_bus_reset(void)
{
    struct mv_transport *t = vendor();
    ++resets;
    modwerk_usb_retire_replies();
    remaining_plus_one = 0;
    track_receive = 0;
#ifdef MODWERK_USB_FUNCTIONS
    modwerk_usb_function_bus_end(); /* ev_usb_bus_end: a module's USB function goes back to alternate setting 0 */
#endif
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    volatile_receiving=0;modwerk_volatile_reset(VOLATILE_SERVICE);wake();
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    msx_session_reset(SAVED_SET); /* running latch remains held until engine I/O returns */
#endif
    if (receiving) {
        receiving = 0;
        flush_receive();
    }
#ifdef MODWERK_USB_FUNCTIONS
    /* The base took the unit off the bus itself, to show the host a configuration with or without a module's USB
     * function (usb_function.c). The host is still there: an open sync or trial stays open. */
    if (modwerk_usb_reconnecting()) return;
#endif
    if (mv_reset(t)) wake();
}

/* Sys task, core-ot's 60 Hz ev_tick: a host silent for 10 s while an upload
 * or trial is open is handled as unplugged (mv_tick). */
#define HOST_TIMEOUT_TICKS 600u
int modwerk_modset_due(void); /* modset.c: a boot restore, project reads or a card save */
int modwerk_modset_switch_due(void); /* modset.c: PROJ > MODWERK > MODULES asked for a module on or off */
void modwerk_modset_notice_tick(void); /* modset.c: "MODULES LOADED" once the restored engines run */
int modwerk_machine_usb_disk(void); /* runtime.c: stock's USB DISK MODE is open */
/* usb_attach.h: how often the unit offered itself again because the host never enumerated it, and OTGSC (high half)
 * and PORTSC1 (low half) the last time; diag.c logs each. */
volatile uint32_t mw_usb_reoffers, mw_usb_reoffer_regs;
/* What counts as enumerated for the watchdog: the host configured the unit since the last bus reset (USB MIDI's
 * usbmidi_up: set at SET_CONFIGURATION, cleared at a bus reset and the session's end), not just addressed it. A Mac that
 * failed an enumeration after addressing the unit left it addressed and never configured: the address passed for
 * enumerated, no re-offer came, and the unit stayed off USB until a power cycle (owner's MKII, 26 November 2026: after
 * a RAM boot, a USB Audio install and a layout change, four times, the unit running on with no `usb` incident logged). */
#ifdef MODWERK_USB_FUNCTIONS
extern volatile uint8_t usbmidi_up;
static unsigned enumerated(void) { return usbmidi_up; }
/* usbmidi_rx.s (base_usb_functions.py DISK_HOLD): USB MIDI rests while DISK MODE is open, because stock's dormant
 * USB MIDI buffers lie inside DISK MODE's read buffer and a packet tore the blocks a computer read. */
void mw_usb_midi_disk(int open);
#else
static unsigned enumerated(void) { return DEVICEADDR >> 25; }
#endif
/* A host's first request after 10 s of quiet: the unit says a host is linked (owner, 11 October 2026). */
static uint8_t host_heard;
static uint32_t host_quiet = HOST_TIMEOUT_TICKS;
/* #1985: a unit the host never enumerated, after a RAM boot or any start, offers itself again (usb_attach.h). */
static struct usb_attach attach;
volatile uint32_t mw_ep0_runs, mw_uf_calls; /* diag.c's USB_GONE: whether this tick, and its reconnect tick, still run */
#ifdef MODWERK_DSP_LOADER
/* diag.c's USB_GONE watch, from the frame interrupt: register and state reads only, nothing locked (a snapshot). */
uint32_t modwerk_usb_frindex(void) { return FRINDEX; }
int modwerk_usb_host_expected(void)
{
    if (modwerk_boot_pending()) return 0; /* an armed RAM boot takes the unit off the bus itself */
    if (host_quiet < HOST_TIMEOUT_TICKS || enumerated()) return 1;
#ifdef MODWERK_USB_FUNCTIONS
    if (modwerk_usb_reconnecting()) return 1;
#endif
    return 0;
}
unsigned modwerk_usb_reconnect_state(void)
{
#ifdef MODWERK_USB_FUNCTIONS
    return modwerk_usb_function_peek(0, 0, 0, 0);
#else
    return 0;
#endif
}
void modwerk_usb_sample(volatile struct diag_usb_sample *s)
{
    s->otgsc = OTGSC, s->portsc = PORTSC1, s->usbcmd = USBCMD, s->deviceaddr = DEVICEADDR, s->frindex = FRINDEX;
    s->wd_off = attach.off, s->wd_detached = attach.detached, s->wd_tries = attach.tries;
    unsigned flags = (attach.fresh ? 1u : 0u) | (enumerated() ? 2u : 0u) | (modwerk_machine_usb_disk() ? 4u : 0u) |
        (modwerk_boot_pending() ? 8u : 0u) | (receiving ? 32u : 0u) | (host_quiet < HOST_TIMEOUT_TICKS ? 64u : 0u);
#ifdef MODWERK_USB_FUNCTIONS
    uint16_t timer;
    uint8_t off_ticks, uf_flags, reconnects;
    s->uf_state = (uint8_t)modwerk_usb_function_peek(&timer, &off_ticks, &uf_flags, &reconnects);
    s->uf_timer = timer, s->uf_off_ticks = off_ticks, s->uf_flags = uf_flags, s->uf_reconnects = reconnects;
    if (modwerk_usb_reconnecting()) flags |= 16u;
#else
    s->uf_state = 0, s->uf_timer = 0, s->uf_off_ticks = 0, s->uf_flags = 0, s->uf_reconnects = 0;
#endif
    s->flags = (uint8_t)flags;
}
#endif
void modwerk_ep0_tick(void);
static void ep0_tick(void);
void modwerk_ep0_tick(void)
{
    MW_STAMP(2); ep0_tick(); MW_STAMP(3);
}
static void ep0_tick(void)
{
    mw_ep0_runs = mw_ep0_runs + 1u;
    modwerk_modset_notice_tick();
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(volatile_started && modwerk_volatile_tick(VOLATILE_SERVICE,modwerk_runtime_ticks)) wake();
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    msx_session_tick(SAVED_SET); /* only export traffic renews this independent lease */
#endif
    uint8_t activity = vendor()->activity;
    if (activity != host_heard) {
        if (host_quiet >= HOST_TIMEOUT_TICKS) ((void (*)(const char *, unsigned))0x4005a2b8u)("MODWERK CONNECTED", 0x60);
        host_heard = activity, host_quiet = 0;
        modwerk_flash_host = 1; /* a computer talks to this base: flash.c may confirm its slot */
#ifdef MODWERK_USB_FUNCTIONS
        modwerk_usb_function_host(); /* and it is back after the base's own reconnect */
#endif
    } else if (host_quiet < HOST_TIMEOUT_TICKS) ++host_quiet;
#ifdef MODWERK_USB_FUNCTIONS
    mw_usb_midi_disk(modwerk_machine_usb_disk());
#endif
    /* The attach watchdog (above): a link stock's USB DISK MODE, the base's own reconnect or an armed RAM boot owns is
     * theirs, also at the end of a drop. */
    {
        int busy = modwerk_machine_usb_disk() || modwerk_boot_pending();
#ifdef MODWERK_USB_FUNCTIONS
        busy = busy || modwerk_usb_reconnecting();
#endif
        uint32_t lock = modwerk_machine_lock(); /* the controller's registers with the USB interrupt held off */
        uint32_t portsc = PORTSC1, otgsc = OTGSC;
        enum usb_attach_action act = usb_attach_tick(&attach, USBCMD, portsc, otgsc, enumerated(), busy);
        if (act == USB_ATTACH_DROP) {
            USBCMD = USBCMD & ~USB_ATTACH_RS;
            mw_usb_reoffer_regs = (otgsc & 0xffffu) << 16 | (portsc & 0xffffu), mw_usb_reoffers = mw_usb_reoffers + 1u;
        } else if (act == USB_ATTACH_OFFER && !busy) USBCMD = USBCMD | USB_ATTACH_RS;
        modwerk_machine_unlock(lock);
    }
#ifdef MODWERK_USB_FUNCTIONS
    /* ot_usb_functions changed: the base reconnects by itself (usb_function.c). A host that does not reach the
     * vendor interface again is handled as unplugged; until then its silence is not counted. */
    mw_uf_calls = mw_uf_calls + 1u;
    if (modwerk_usb_function_tick(!receiving) && mv_reset(vendor())) wake();
    if (!modwerk_usb_reconnecting())
#endif
    if (started && controller_started && mv_tick(vendor(), controller.phase != MU_NORMAL, HOST_TIMEOUT_TICKS)) wake();
    if (controller_started && controller.disconnecting) wake(); /* finish all rows of an abandoned set */
    if (modwerk_boot_tick()) wake(); /* an armed RAM boot is due */
    if (modwerk_flash_tick()) wake(); /* the slots' first look, or the confirm (flash.c) */
    if (held) held = 0, wake(); /* the engine runs only when woken; an idle unit sends it nothing else */
    if (modwerk_modset_switch_due()) wake(); /* the engine switches it at its next service */
    /* Once settled() lets USB through, held no longer wakes us for a delayed boot restore.
     * Revisit it and any project reads or saves twice a second, even with no host sending frames.
     * The engine task alone checks the card gate and does the work. */
    static uint8_t card_wait;
    if (controller_started && ++card_wait >= 30u) {
        card_wait = 0;
        if (modwerk_modset_due()) wake();
    }
    /* A data stage that completes inside the ISR after its poll, while stock's completion loop runs, can lose its
     * interrupt to that loop: no status stage, and the host's transfer times out (owner's MKII, 11 October 2026, a
     * chunk now and then). Look again here with USB held off. A data stage can also stop half way: 64 bytes of a 120-byte frame came on the owner's MKII and the rest never
     * did, while the host waited on a status stage the base never sends (a browser may wait for ever). Half a
     * second without completion: refuse the frame and stall EP0, so the host's transfer fails at once and it
     * submits again (a refused frame never ran). */
    if (receiving) {
        uint32_t lock = modwerk_machine_lock();
        if (receiving && !(((volatile struct dtd *)UNCACHED(&data_dtd))->token & DTD_ACTIVE)) ++caught, modwerk_ep0_poll();
        else if (receiving && ++waited >= 30u) {
            stuck_overlay = ((volatile uint32_t *)(uintptr_t)EP0_OUT_QH)[3];
            sample_overlay();
            receiving = 0, waited = 0, ++stalled;
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
            if(volatile_receiving) { volatile_receiving=0;modwerk_volatile_reset(VOLATILE_SERVICE);wake(); }
            else
#endif
            mv_abandon(vendor());
            flush_receive();
            ENDPTCTRL0 = ENDPTCTRL0 | 0x00010001u; /* both ways; the next SETUP clears it */
        }
        modwerk_machine_unlock(lock);
    }
}

/* Engine task, on every return to its receive. Cheap unless woken. */
void modwerk_engine_idle(void);
void modwerk_modset_service(void); /* modset.c: the module set restored after boot, saved after a change */
int modwerk_modset_restored(void);
extern volatile uint32_t modwerk_runtime_ticks;
#ifdef MODWERK_DSP_LOADER
int dl_publication_idle(void);
#endif
/* After a boot the saved set is restored and its DSP code loaded first; a host frame meanwhile waits, pending (the
 * host polls it). An install in that window raced the restore on the owner's MKII (11 October 2026): an update was
 * refused as busy while the restored code loaded, and the restore reloads the card's set over one changed before
 * it, so it would put a removed module back. shortcut: past ten seconds hosts go ahead regardless,
 * so a restore the gate holds back longer (USB disk mode or playback right after boot) can still meet an install;
 * have the restore skip a set changed before it if that shows up. */
#ifdef MODWERK_DEV
volatile uint32_t modwerk_ep0_hold_until; /* dev.c's HOLD TEST: hold as after a boot until this tick */
#endif
static int settled(void);
#ifdef MODWERK_DSP_LOADER
uint32_t modwerk_dsp_in_use(const struct runtime_dsp *); /* dsp.c: the slots running its effect */
/* machine_admission_runtime.c: the board's checks; its MACHINE_HELD_* bits are in_use.h's IN_USE_HELD_PARTS, _PAGE and
 * _ELSEWHERE (test_machine_contributors.c checks they agree). */
unsigned modwerk_machine_holds(const struct runtime_dsp *, int removed, const struct runtime_context *, uint8_t where[8],
                                unsigned *refusal);
/* The engine, with the context a prepare would have (the paused tasks a table owner's check reads), the stable lock
 * held while it reads, as the loader holds it across its admission. The live module is found in here, below the
 * captured stack, so the question's own frame never counts as a task holding it. */
static unsigned __attribute__((used)) in_use_context(unsigned key, uint8_t *out, uint32_t unused,
                                                    const struct runtime_context *context)
{
    (void)unused;
    uint32_t lock = modwerk_machine_lock();
    const struct runtime_module *m = 0;
    for (unsigned i = 0, seen = 0; !m && i < RUNTIME_MODULES; ++i) {
        const struct runtime_module *at = modwerk_runtime_module(i);
        if (at && seen++ == (key & 0xffu)) m = at;
    }
    if (!m) { modwerk_machine_unlock(lock); in_use_head(out, IN_USE_NO_MODULE, key); return 0; }
    uint8_t parts[8] = {0};
    unsigned refusal = 0, board = modwerk_machine_holds(&m->dsp, key >> 8 == IN_USE_REMOVED, context, parts, &refusal);
    uint32_t slots = key >> 8 == IN_USE_REMOVED ? modwerk_dsp_in_use(&m->dsp) : 0u, module = m->id; /* an update parks them */
    modwerk_machine_unlock(lock);
    unsigned holds = (slots ? IN_USE_HELD_EFFECT : 0u) | (board & (IN_USE_HELD_PARTS | IN_USE_HELD_PAGE | IN_USE_HELD_ELSEWHERE));
    /* The board's checks come first in a prepare (loader.c), the DSP's after them. */
    in_use_encode(out, key, module, refusal ? refusal : slots ? (unsigned)RUNTIME_IN_USE : 0u, holds, slots, parts);
    return 0;
}
#ifdef __m68k__
unsigned modwerk_in_use_read(unsigned key, uint8_t *out, uint32_t unused);
RUNTIME_CONTEXT_WRAPPER(modwerk_in_use_read, in_use_context, RUNTIME_CONTEXT_THREE, 80);
#else
static unsigned modwerk_in_use_read(unsigned key, uint8_t *out, uint32_t unused) { return in_use_context(key, out, unused, 0); }
#endif
/* Not while anything holds the loader: the host learns BUSY and sends as it would without asking. */
static void in_use_service(void)
{
    struct in_use_box *b = UNCACHED(&in_use_box);
    unsigned key;
    uint32_t seq, lock = modwerk_machine_lock();
    int due = in_use_due(b, &key, &seq);
    modwerk_machine_unlock(lock);
    if (!due) return;
    int busy = !settled() || receiving || held || (controller_started && controller.phase != MU_NORMAL);
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    busy = busy || modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE);
#endif
#ifdef MODWERK_SAVED_SET_EXPORT
    busy = busy || modwerk_saved_set_busy();
#endif
    busy = busy || modwerk_runtime_set_busy();
    /* Static, not on the stack: the machine checks scan the paused task's stack upward from here for pointers into a
     * module, and stale bytes in an uninitialised local could read as a hold. Only the engine task runs this. */
    static uint8_t answer[IN_USE_BYTES];
    if (busy) in_use_head(answer, IN_USE_BUSY, key);
    else (void)modwerk_in_use_read(key, answer, 0);
    lock = modwerk_machine_lock();
    in_use_store(b, key, seq, answer);
    modwerk_machine_unlock(lock);
}
#endif
static int settled(void)
{
#ifdef MODWERK_DEV
    if ((int32_t)(modwerk_ep0_hold_until - modwerk_runtime_ticks) > 0) return 0;
#endif
    if (modwerk_runtime_ticks > 600u) return 1;
#ifdef MODWERK_DSP_LOADER
    if (!dl_publication_idle()) return 0;
#endif
    return modwerk_modset_restored();
}
void modwerk_engine_idle(void)
{
#ifdef MODWERK_SAVED_SET_EXPORT
    /* Engine only; no ISR card work. Reader rechecks the complete gate before
     * each bounded sector and after close. Interrupted publication is fenced. */
    if (modwerk_saved_set_busy()) {
        wake_posted = 0; /* consume the coalesced export wake; release can queue a fresh operation */
        msx_session_service(SAVED_SET, modwerk_saved_set_safe, modwerk_saved_set_read, mu_sha256);
        return;
    }
#endif
    modwerk_modset_service();
#ifdef MODWERK_RUNTIME_SETS
    modwerk_runtime_set_refresh();
#endif
    if (!wake_posted) return;
    wake_posted = 0;
#ifdef MODWERK_DSP_LOADER
    in_use_service(); /* IN USE, before a frame this wake may carry is served */
#endif
    if (!settled()) { held = 1; (void)mv_service_held(UNCACHED(&transport), &controller); return; }
    if (!controller_started) {
        /* A per-boot session nonce, not a secret: timer counts and the USB
         * frame index at the first request, bound to this base identity. */
        uint32_t seed[6 + MU_DIGEST_BYTES / 4];
        uint8_t session[MU_DIGEST_BYTES];
        seed[0] = REG(0xfc07000cu); seed[1] = REG(0xfc07400cu);
        seed[2] = REG(0xfc07800cu); seed[3] = REG(0xfc07c00cu);
        seed[4] = REG(0xfc0b014cu); seed[5] = 0x4d575553u;
        for (uint32_t i = 0; i < MU_DIGEST_BYTES; ++i) ((uint8_t *)&seed[6])[i] = modwerk_base_digest[i];
        mu_sha256((const uint8_t *)seed, sizeof seed, session);
        session[0] |= 1u;
        if (!mu_init(&controller, modwerk_boot_staging(), BOOT_IMAGE_BYTES,
                     modwerk_base_digest, session, modwerk_base_digest, 0, &modwerk_flash_backend)) return;
        controller_started = 1;
    }
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    if(!volatile_started) {
        if(!modwerk_volatile_init(VOLATILE_SERVICE,modwerk_boot_staging(),BOOT_IMAGE_BYTES,
            modwerk_base_digest,controller.session)) return;
        volatile_started=1;
    }
    modwerk_volatile_service(VOLATILE_SERVICE,modwerk_runtime_ticks);
    if(modwerk_runtime_volatile_busy() || modwerk_volatile_busy(VOLATILE_SERVICE)) return;
#endif
    (void)mv_service(UNCACHED(&transport), &controller);
#ifdef MODWERK_RUNTIME_VOLATILE_JOURNAL
    /* Legacy publication can change the inventory. Refresh the engine-owned
     * cached digest before a host reads it; ISR reads do no hashing. */
    modwerk_volatile_service(VOLATILE_SERVICE,modwerk_runtime_ticks);
#endif
    modwerk_modset_service(); /* a set this pass accepted is saved now: the one above ran before the host's command */
    modwerk_flash_service(); /* the slots read once after start, and the confirm (flash.c) */
    modwerk_boot_service(); /* an armed RAM boot, once due (boot.c): does not return then */
}
