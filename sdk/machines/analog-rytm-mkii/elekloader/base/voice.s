| SPDX-License-Identifier: GPL-2.0-or-later
| Modwerk's Analog Rytm MKII base: ev_sound_applied's site.
|
| Stock's routine that applies a sound to a track (0x4011f60a: kit and sound loads,
| a trig's sound lock, SOUND SETTINGS) copies the sound's machine and settings into
| the audio side's per-track arrays, with the sound in a2 and the track in d2. The
| site is its second array's `lea 0x8000ea0c,%a0` (6 bytes), after the track's
| machine byte (0x8000ea00) is written; d0 (84) and d1 (0) are live there. The jsr
| that replaces it calls mw_voice_applied(sound, track) with d0, d1 and a1 kept,
| then runs the displaced instruction. (Sample Rate gates the first array's lea at
| 0x4011f642 itself; it can subscribe to ev_sound_applied once its builds take the
| base.)
|
| The page reload ([PAGE]+NO, 0x400380ce to 0x400b0686) copies the page's words
| from the saved kit with 0x400af32c(project, track, ids, machine), machine the
| track's on a SYNTH page and -1 on any other. For a drum track (0..11) the copy
| ends at 0x400af45c with a3 the live kit, a4 the saved kit and d2 the track, and
| applies the sound there through 0x4011f5c4, not the routine above:
|
|   400af45c  move.l  %d2,-(%sp)
|   400af45e  move.l  #152,%d0
|   400af464  muls.l  %d0,%d2
|   400af468  pea     42(%a3,%d2.l)
|   400af46c  jsr     0x4011f5c4
|
| Both paths of the copy reach 0x400af45c with the stack as the routine's
| prologue left it, so machine is at 76(%sp) there. No branch lands inside the
| site's 8 bytes (jsr mw_voice_reload_gate, nop). The gate calls
| mw_voice_page_reload(live kit, saved kit, track, machine), then does the two
| instructions it replaced: d2 pushed under the return address and d0 = 152.

        .text
        .globl  mw_voice_applied_gate
        .globl  mw_voice_reload_gate
        .extern mw_voice_applied
        .extern mw_voice_page_reload

mw_voice_applied_gate:
        lea     -12(%sp),%sp
        movem.l %d0-%d1/%a1,(%sp)
        move.l  %d2,-(%sp)                      | the track
        move.l  %a2,-(%sp)                      | the sound
        jsr     mw_voice_applied
        addq.l  #8,%sp
        movem.l (%sp),%d0-%d1/%a1
        lea     12(%sp),%sp
        lea     0x8000ea0c,%a0                  | displaced
        rts

        .align  2
mw_voice_reload_gate:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  96(%sp),-(%sp)                  | machine: 76 + 4 (return) + 16
        move.l  %d2,-(%sp)                      | the track
        move.l  %a4,-(%sp)                      | the saved kit
        move.l  %a3,-(%sp)                      | the live kit
        jsr     mw_voice_page_reload
        lea     16(%sp),%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
        move.l  (%sp),-(%sp)                    | the return address again,
        move.l  %d2,4(%sp)                      | d2 where it was (displaced)
        move.l  #152,%d0                        | displaced
        rts
