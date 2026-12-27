// SPDX-License-Identifier: GPL-3.0-or-later
// switches.c with machines.c on the host (sdk/tests/test_machine_base.py): PUNCH and GATE with MACHINES held, the
// LEDs, and MACHINES' press and release, against a made-up project of six sounds and the loader's rows.
// cc -std=c11 -DMODWERK_HOST -DMODWERK_RUNTIME_EVENTS -I . -I <loader> -I <upload> -I <include>
//     machines.c switches.c params.c voice.c test_switches.c
#include <stdio.h>
#include <string.h>
#include "loader.h"
#include "mc/machine.h"

uint8_t mw_test_stock_desc[76 * 56];
static uintptr_t volatile words[RUNTIME_SITE_EVENT_WORDS];
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = RUNTIME_SITE_EVENT_ROWS(words);
#define MACHINES_ROW (modwerk_runtime_event_row[MODWERK_MW_MACHINES - RUNTIME_EVENTS])
#define SWITCHES_ROW (modwerk_runtime_event_row[MODWERK_MW_MACHINE_SWITCHES - RUNTIME_EVENTS])

void mw_machines_boot(void);
int mw_switch_press(void *view, int32_t parameter);
int mw_switch_leds(int32_t track, int32_t gate, int32_t punch);
int mw_switch_mach(int fresh, void *event, void *view);
void mw_test_own(uint32_t entry, int32_t pmod, char *voice, const char *params) { (void)entry; (void)pmod; (void)voice; (void)params; }   // voice.c
void mw_test_mark(void *bmp, int x0, int y0, int x1, int y1, int f) { (void)bmp; (void)x0; (void)y0; (void)x1; (void)y1; (void)f; }

static int failed;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

// the OS, played by the test
static int held_machines, held_track, selected, list_open, released, leds_asked;
static uint8_t sounds[6][100];
int mw_test_held(int key) { return key == 5 ? held_machines : key == 2 ? held_track : 0; }
int mw_test_selected(void) { return selected; }
uint8_t *mw_test_sound(int track) { return track >= 0 && track < 6 ? sounds[track] : 0; }
int mw_test_list_open(void *view) { (void)view; return list_open; }
int mw_test_released(void *event) { (void)event; return released; }
void mw_test_view_leds(void *view) { (void)view; leds_asked++; }
// params.c, linked beside: no params in this test
static uint8_t ui[80][100], targets[6][66];
uint8_t *mw_test_track_sound(void *track) { return (uint8_t *)track; }
uint8_t *mw_test_ui(unsigned d) { return ui[d]; }
uint32_t mw_test_lookup(void *view, uint32_t knob, uint32_t func, int32_t track) { (void)view; (void)func; (void)track; return knob; }
uint8_t *mw_test_playing(unsigned t) { (void)t; return 0; }
uint8_t *mw_test_targets(unsigned t) { return targets[t]; }
static unsigned switches(int track) { return *(uint16_t *)(sounds[track] + 84); }

static const struct mw_machine sine = { MW_MACHINE_ABI, 6, 4, "SINE", 0, { { 0 } }, 0, {0}, 0, 0, { { 0 } } };
static const struct mw_machine other = { MW_MACHINE_ABI, 7, 0, "OTHER", 0, { { 0 } }, 0, {0}, 0, 0, { { 0 } } };
static const struct mw_machine_switch sine_punch = { MW_MACHINE_SWITCH_ABI, MW_SWITCH_PUNCH, 0, &sine };
static const struct mw_machine_switch sine_late = { MW_MACHINE_SWITCH_ABI, MW_SWITCH_GATE, 0, &sine };
static const struct mw_machine_switch other_both = { MW_MACHINE_SWITCH_ABI, 3, 0, &other };
static const struct mw_machine_switch next_abi = { MW_MACHINE_SWITCH_ABI + 1, 3, 0, &sine };

int main(void)
{
    mw_machines_boot();
    sounds[0][38] = 6;                      // track 1 plays slot 6, track 2 CHORD, track 3 slot 7
    sounds[1][38] = 5;
    sounds[2][38] = 7;

    // no switch record: every press, LED and MACHINES event is stock's
    held_machines = 1;
    CHECK(mw_switch_press(0, 44) == 0 && mw_switch_press(0, 45) == 0 && switches(0) == 0);
    CHECK(mw_switch_leds(0, 0x100, 0) == 2 && mw_switch_leds(0, 0, 0x100) == 1);
    CHECK(mw_switch_mach(1, 0, 0) == 1 && mw_switch_mach(0, 0, 0) == 0);

    // SINE in slot 6 with a switch on PUNCH; a later record for SINE, another ABI and a machine not in the row do not
    // count
    MACHINES_ROW[0] = (uintptr_t)&sine, MACHINES_ROW[1] = 0;
    SWITCHES_ROW[0] = (uintptr_t)&next_abi, SWITCHES_ROW[1] = (uintptr_t)&sine_punch;
    SWITCHES_ROW[2] = (uintptr_t)&sine_late, SWITCHES_ROW[3] = (uintptr_t)&other_both, SWITCHES_ROW[4] = 0;

    // the press: only with MACHINES held, TRACK not, on SINE's track, on PUNCH
    held_machines = 0;
    CHECK(mw_switch_press(0, 44) == 0);                              // PUNCH alone: stock's PUNCH
    held_machines = 1, held_track = 1;
    CHECK(mw_switch_press(0, 44) == 0);                              // TRACK held: Control All
    held_track = 0;
    CHECK(mw_switch_press(0, 45) == 0);                              // GATE: no switch there
    CHECK(mw_switch_press(0, 43) == 0 && mw_switch_press(0, 46) == 0);
    leds_asked = 0;
    CHECK(mw_switch_press(0, 44) == 1 && switches(0) == 0x100 && leds_asked == 1);
    CHECK(mw_switch_press(0, 44) == 1 && switches(0) == 0);
    selected = 1;
    CHECK(mw_switch_press(0, 44) == 0 && switches(1) == 0);          // CHORD's track
    selected = 2;
    CHECK(mw_switch_press(0, 44) == 0 && mw_switch_press(0, 45) == 0);  // slot 7 is not in the row
    selected = -1;
    CHECK(mw_switch_press(0, 44) == 0);                              // no project

    // the LEDs: with MACHINES held on SINE's track PUNCH's shows the switch, GATE's stays stock's
    selected = 0;
    CHECK(mw_switch_leds(0, 0x100, 0x100) == 3 - 1);                 // PUNCH on, switch off: PUNCH's LED off
    mw_switch_press(0, 44);
    CHECK(mw_switch_leds(0, 0, 0) == 1 && mw_switch_leds(0, 0x100, 0) == 3);
    held_machines = 0;
    CHECK(mw_switch_leds(0, 0, 0) == 0 && mw_switch_leds(0, 0, 0x100) == 1);   // MACHINES let go: stock's
    held_machines = 1;
    CHECK(mw_switch_leds(1, 0, 0) == 0 && mw_switch_leds(1, 0x100, 0x100) == 3); // CHORD's track: stock's

    // MACHINES on SINE's track: the list opens on the release, unless a switch was flipped meanwhile
    list_open = 0, released = 0;
    CHECK(mw_switch_mach(1, 0, 0) == 2);
    released = 1;
    CHECK(mw_switch_mach(0, 0, 0) == 1);                             // released, nothing flipped: open now
    CHECK(mw_switch_mach(0, 0, 0) == 0);                             // nothing more waits
    released = 0;
    CHECK(mw_switch_mach(1, 0, 0) == 2 && mw_switch_press(0, 44) == 1);
    released = 1;
    CHECK(mw_switch_mach(0, 0, 0) == 0);                             // a switch flipped: no list
    released = 0, list_open = 1;
    CHECK(mw_switch_mach(1, 0, 0) == 1);                             // the list open: the press closes it at once
    list_open = 0, selected = 1;
    CHECK(mw_switch_mach(1, 0, 0) == 1);                             // CHORD's track: stock's press

    // SINE out of its slot: its switch record no longer counts
    selected = 0, MACHINES_ROW[0] = 0;
    CHECK(mw_switch_press(0, 44) == 0 && mw_switch_mach(1, 0, 0) == 1);

    if (!failed)
        printf("switches: ok\n");
    return failed;
}
