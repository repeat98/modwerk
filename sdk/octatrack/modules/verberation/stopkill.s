| VERBERATION's stop kill, after sambanks' kill.s (upstream/modules/verberation/kill.s).
| STOP, STOP, STOP holds a track, and while it holds, the base raises ev_tail_kill for it
| each frame with the track's 64-byte DSP record (runtime.json subscribes this). VERBERATION
| uses every slot, and 0 is a value each can hold, so on a track whose FX2 is VERBERATION
| this sets TYPE's knob field (slot 6, record +48: x:(r6+$c) bits 16-23) to 127, which
| TYPE (four values) never has. verberation.asm cuts to dry and clears its tank and state
| while it reads 127; the track's next trig gives TYPE back.
        .text
        .equ    VB_ID,0x22              | manifest.py FX2_ID; the listing pins the package to it

        .global verberation_tail_kill
| void f(uint8_t *record, unsigned track)
verberation_tail_kill:
        movea.l 4(%sp),%a0
        moveq   #0,%d0
        move.w  56(%a0),%d0             | the track's FX2 id
        moveq   #VB_ID,%d1
        cmp.l   %d0,%d1
        bne.s   9f
        moveq   #0x7f,%d1
        move.b  %d1,48(%a0)             | TYPE = 127: the kill's mark
9:      rts
