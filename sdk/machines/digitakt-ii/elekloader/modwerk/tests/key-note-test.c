/* SPDX-License-Identifier: GPL-2.0-or-later */
#undef NDEBUG
#include <assert.h>
#include "../key-note.h"
#include "../runtime-rows.h"

uint16_t MIDI_TRACKS;
uint32_t PLAYING;
int core_key_note_press(uint32_t track, uint32_t pitch, uint32_t velocity);
int core_key_note_release(uint32_t track, uint32_t pitch);
static struct dt2_key_note last;
static int calls, answer;
static int handler(const struct dt2_key_note *note) { last = *note; ++calls; return answer; }
static uintptr_t row[3];
const uintptr_t volatile *mw_runtime_row(unsigned index) { assert(index == MW_ROW_MIDI_KEY_NOTE); return row; }
dt2_key_note_handler const ev_midi_key_note[4];

int main(void)
{
    row[0] = (uintptr_t)handler;
    assert(!core_key_note_press(3, 60, 100) && !calls);           /* an audio track */
    MIDI_TRACKS = 1 << 3 | 1 << 15;                               /* tracks 4 and 16 */
    assert(!core_key_note_press(3, 60, 100) && calls == 1 && last.velocity == 100 && !last.playing);
    assert(!core_key_note_release(3, 60) && calls == 2 && !last.velocity);  /* stock's note ends as stock's */
    PLAYING = 2; assert(!core_key_note_press(3, 60, 100) && !last.playing); /* after one STOP */
    assert(!core_key_note_release(3, 60));
    answer = 1; PLAYING = 1;
    assert(core_key_note_press(15, 127, 0) && last.track == 15 && last.velocity == 100 && last.playing);
    assert(core_key_note_press(3, 60, 90) && core_key_note_press(3, 61, 90));
    answer = 0; assert(core_key_note_release(3, 60) && !core_key_note_release(3, 60));
    MIDI_TRACKS = 0; row[0] = 0; assert(core_key_note_release(3, 61));        /* taken, then the module and the track went */
    assert(core_key_note_release(15, 127));
    calls = 0; row[0] = (uintptr_t)handler; row[1] = (uintptr_t)handler; MIDI_TRACKS = 8; answer = 1;
    assert(core_key_note_press(3, 1, 1) && calls == 2);                      /* everyone hears it */
    answer = 0; assert(!core_key_note_press(3, 1, 1) && !core_key_note_release(3, 1)); /* the last press decides */
    assert(!core_key_note_press(16, 1, 1) && !core_key_note_press(3, 128, 1) && !core_key_note_release(16, 1));
    return 0;
}
