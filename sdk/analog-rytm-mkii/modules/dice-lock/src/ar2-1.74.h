// SPDX-License-Identifier: GPL-3.0-or-later
// Stock routines and data on Analog Rytm MKII OS 1.74 (addresses only), as the machine guide
// (sdk/machines/analog-rytm-mkii/README.md) and QPER Live Rec give them.

#define PROJECT_SINGLETON_AT 0x4017fa0a     // () -> the project
#define PROJECT_SEQ_AT 0x400ae492           // project -> sequencer state
#define SELECTED_TRACK_AT 0x400b693e        // sequencer state -> selected track, 12 the FX track
#define KIT_PARAM_SET_AT 0x400a648e         // (kit, track) -> the sound's parameter set
#define IS_KEY_HELD_AT 0x40081c28
#define PAGE_INFO_AT 0x400ff5e0             // (page) -> its entry: name, then the ids on A..H
#define ID_TABLE_AT 0x401bfbc8              // the parameter id table, 52 bytes a row
#define ID_FINE_AT 0x400071a6               // (id): the row keeps fine bits
#define MACHINE_PAGES_AT 0x40288028         // a machine's SRC page, 36 bytes each (machines 0..52): name, ids on A..H

// The pattern and its step locks.
#define PATTERN_OF_AT 0x400af0ac            // (project) -> the pattern
#define PATTERN_TRACK_AT 0x400ab29e         // (pattern, track) -> the pattern track
#define STEP_LOCK_SET_AT 0x400c058c         // (track, step, word, value, fine), with its notice
#define STEP_LOCK_GET_AT 0x400bfbbe         // (track, step, word, 0): -1 for none
#define STEP_AUDIBLE_AT 0x400bff7e          // (track, step): a trig that plays
#define STEP_LOCK_TRIG_AT 0x400c000e        // (track, step): a lock trig
#define STEP_MAKE_LOCK_TRIG_AT 0x400c2698   // (track, step, on)
#define STEP_FLAG_GET_AT 0x400bfa78         // (track, step, mask): a trig flag of the step
#define STEP_FLAG_SET_AT 0x400c2482         // (track, step, mask, on), with its notice
#define TRIG_SLIDE 0x20                     // the step's parameter slide (the AR trig bits; 1 trig, 0x80.. the pl switches)

// The sequencer.
#define PLAYING_A_AT 0x405c8cf8             // both nonzero while it plays
#define PLAYING_B_AT 0x405c8c90
#define SEQ_STEP_AT 0x405c8c94              // u16, the pattern's step, a step ahead of what plays
#define LIVE_PATTERN_AT 0x405c8d04          // s8, the pattern playing
#define PATTERNS_AT 0x407dd8e3              // 85760 bytes a pattern
#define MUSIC_CLOCK_AT 0x8000fe54

// The screen.
#define TEXT_DRAW_AT 0x4007154c
#define TEXT_FONT_AT 0x40071be8
#define TEXT_CTX_AT 0x417e389c
#define POPUP_VTABLE 0x401d70c8
#define PAGES_TOP_VTABLE 0x4023502c         // the top view while a sound page shows
