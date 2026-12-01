/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: machine switches, the table mw_machine_switches (events.json, include/mc/machine.h),
 * OS 1.13. MACHINES held + PUNCH or GATE flips a switch of the machine the selected track plays, when a module gave
 * that machine a switch on that key; the base owns the gesture, the machine only names its keys and reads the switch
 * in its sound (mw_machine_switches). switches.s holds the sites; this file decides.
 *
 * Where it rests (OS 1.13, read from the code by model27, notes/63 §16, §17.2, §24; on a unit there):
 * - 0x4001ac4a(view, parameter 44 PUNCH or 45 GATE) is what both presses call from MainScreenView's key handler, on a
 *   fresh press without FUNC; it toggles PUNCH or GATE on the selected track, or on all six with TRACK held.
 * - MainScreenView's LED method reads PUNCH (d2) and GATE (d0) of the selected track (d4) at 0x4001cc86 and lights
 *   LED 19 and 20 from them.
 * - Its MACHINES case asks whether the event is a fresh press (0x4001ca1e) and toggles the MACHINES list then; the
 *   list's view has the vtable 0x40117920 among the controller's views (MainScreenView +44, list +20: node +0 next,
 *   +8 view). 0x40072470(event) is 1 for a release.
 * - A track's sound: the project singleton (0x400cf866) + 212 + 68 t, its sound from the method at +40 of its vtable;
 *   the machine in the sound's byte +38, the switches in k 32 (+84). The sound record functions (save 0x4005afa0 and
 *   0x4005b054, load 0x4005aecc) keep k 0..22; the base carries k 32 in record slot 18 (+64), which stock leaves 0. */
#include <stdint.h>
#include "loader.h"
#include "mc/machine.h"

#define ROW (MODWERK_MW_MACHINE_SWITCHES - RUNTIME_EVENTS)
#define K_TRACK 2
#define K_MACHINES 5
#define SWITCHES_AT MW_SOUND_K32
#define MACHINE_AT 38

const struct mw_machine *mw_machine_at(unsigned slot);   /* machines.c: the row's record for an added slot, or 0 */
int mw_params_take(unsigned slot);                       /* params.c: its machine has a param on a knob */

static uint8_t pending;     /* a MACHINES press on a switch track waits for its release to open the list */
static uint8_t used;        /* a switch was flipped while MACHINES was held */

#ifdef MODWERK_HOST                                      /* test_switches.c plays the OS */
int mw_test_held(int key);
int mw_test_selected(void);
uint8_t *mw_test_sound(int track);
int mw_test_list_open(void *view);
int mw_test_released(void *event);
void mw_test_view_leds(void *view);
#define HELD(k) mw_test_held(k)
#define SELECTED() mw_test_selected()
#define SOUND(t) mw_test_sound(t)
#define LIST_OPEN(v) mw_test_list_open(v)
#define RELEASED(e) mw_test_released(e)
#define VIEW_LEDS(v) mw_test_view_leds(v)
#else
typedef uint32_t word_t;                                 /* the firmware returns pointers in d0 */
#define CALL0(a) ((word_t (*)(void))(a))()
#define CALL1(a, x) ((word_t (*)(word_t))(a))((word_t)(x))
#define HELD(k) ((int (*)(int))0x4007faf4u)(k)
#define RELEASED(e) (((int (*)(void *))0x40072470u)(e) & 0xff)
#define VIEW_LEDS(v) ((void (*)(void *))0x400760bau)(v)

static int SELECTED(void)
{
    word_t project = CALL0(0x400cf866u);
    return project ? (int)CALL1(0x40012412u, CALL1(0x4000eb90u, project)) : -1;
}

static uint8_t *SOUND(int t)
{
    word_t project = CALL0(0x400cf866u), track, vt, get;
    if (!project || t < 0 || t > 5)
        return 0;
    track = project + 212u + 68u * (word_t)t;
    vt = *(word_t *)track;
    get = vt ? *(word_t *)(vt + 40u) : 0;
    return get ? (uint8_t *)CALL1(get, track) : 0;
}

static int LIST_OPEN(void *view)
{
    char *controller = *(char **)((char *)view + 44), *list, *node;
    if (!controller)
        return 0;
    list = controller + 20;
    for (node = *(char **)list; node && node != list; node = *(char **)node) {
        char *v = *(char **)(node + 8);
        if (v && *(word_t *)v == 0x40117920u)
            return 1;
    }
    return 0;
}
#endif

/* The keys a switch record gives the machine of `slot`, while that machine is in its slot: the first record in the
 * row's order that names it. */
static unsigned presses_of(unsigned slot)
{
    const struct mw_machine *m = mw_machine_at(slot);
    if (!m)
        return 0;
    for (uintptr_t volatile *row = modwerk_runtime_event_row[ROW]; *row; ++row) {
        const struct mw_machine_switch *s = (const struct mw_machine_switch *)*row;
        if (s->abi == MW_MACHINE_SWITCH_ABI && s->machine == m)
            return s->presses & 3u;
    }
    return 0;
}

/* The track's sound and the keys its machine's switches take, or 0. */
static unsigned track_presses(int track, uint8_t **sound)
{
    uint8_t *s = SOUND(track);
    *sound = s;
    return s ? presses_of(s[MACHINE_AT]) : 0;
}

/* params.c: MACHINES + a knob turned a param (or showed that there is none) while MACHINES was held. */
void mw_machines_hold_used(void);
void mw_machines_hold_used(void)
{
    used = 1;
}

/* A track on which MACHINES is a held key: its machine has a switch or a param on a knob. */
static int takes_hold(int track)
{
    uint8_t *sound;
    return track_presses(track, &sound) || (sound && mw_params_take(sound[MACHINE_AT]));
}

/* MACHINES held and TRACK not: the switches' modifier. */
static int modifier(void)
{
    return HELD(K_MACHINES) && !HELD(K_TRACK);
}

/* switches.s, 0x4001ac4a: a press of PUNCH (44) or GATE (45). 1: a switch flipped, the press taken (PUNCH or GATE
 * stays); 0: stock's press. */
int mw_switch_press(void *view, int32_t parameter)
{
    unsigned key = (unsigned)(parameter - 44);
    uint8_t *sound;
    if (key > 1 || !modifier() || !(track_presses(SELECTED(), &sound) >> key & 1u))
        return 0;
    *(uint16_t *)(sound + SWITCHES_AT) ^= (uint16_t)(MW_K32_PUNCH << key);
    used = 1;
    VIEW_LEDS(view);
    return 1;
}

/* switches.s, 0x4001cc86: what PUNCH's and GATE's LEDs show for the selected track, bit 0 PUNCH lit, bit 1 GATE lit.
 * With the modifier on a switch track, the switches its machine takes; else the parameters, as stock. */
int mw_switch_leds(int32_t track, int32_t gate, int32_t punch)
{
    uint8_t *sound;
    unsigned lit = (punch != 0) | (gate != 0) << 1, take;
    if (!modifier() || !(take = track_presses(track, &sound)))
        return (int)lit;
    unsigned word = *(uint16_t *)(sound + SWITCHES_AT) >> MW_K32_SWITCH_SHIFT;
    return (int)((lit & ~take) | (word & take));
}

/* switches.s, 0x4001ca1e: MainScreenView's MACHINES case, after stock's test (`fresh`: a fresh press). Returns what
 * stock's code then tests (1 toggles the list), or 2: the press taken, nothing toggled. On a track whose machine has a
 * switch or a param on a knob, a fresh press waits for its release, which opens the list if no switch was flipped and
 * no param turned meanwhile; a press with the list open closes it at once, as stock. */
int mw_switch_mach(int fresh, void *event, void *view)
{
    if (fresh) {
        if (takes_hold(SELECTED()) && !LIST_OPEN(view)) {
            pending = 1;
            used = 0;
            return 2;
        }
        pending = 0;
        return 1;
    }
    if (pending && RELEASED(event)) {
        pending = 0;
        return !used;
    }
    return 0;
}
