; Show the patch name after a MIDI Program Change (issue #87), MS-70CDR 2.10 OS.
;
; Stock midi_channel_msg (0xC00ADF20) loads a PC with callp 0xC00B8A74 at
; 0xC00ADF88, then returns without the name popup that the footswitch step
; (0xC00AB8D0) and the patch list's EXIT show. That callp is retargeted here:
; load the patch as before, then call the same popup (0xC00CCD08: name for
; 1.5 s) unless MODE (B14+320) is 1, the same test the footswitch step makes.
; The CC 80/81 step (midi_cc/step.S) enters as a PC, so it shows the name too.
; The popup starts its timer under the OS lock, so it is safe from Task_MIDI.
;
; Entry: A4/B4/A6 = the loader's arguments (set in the callp's packet),
; B3 = return into midi_channel_msg. Its return value is unused there.
; In DDR at 0xC00F2E00 (free gap 0xC00F2D40-0xC00F3000).
        .text
        .nocmp
        .global pc_load
pc_load:
        stw     .D2T2   b3, *b15--[2]
        mvkl    .S2     0xC00B8A74, b5          ; load the patch
        mvkh    .S2     0xC00B8A74, b5
        b       .S2     b5
        mvkl    .S2     loaded, b3
        mvkh    .S2     loaded, b3
        nop     3
loaded:
        ldw     .D2T2   *+b14(320), b0          ; MODE
        nop     4
        cmpeq   .L2     1, b0, b0
  [b0]  b       .S1     done
        nop     5
        mvkl    .S2     0xC00CCD08, b5          ; name popup, as the footswitch
        mvkh    .S2     0xC00CCD08, b5
        b       .S2     b5
        mvkl    .S2     done, b3
        mvkh    .S2     done, b3
        nop     3
done:
        ldw     .D2T2   *++b15[2], b3
        nop     4
        b       .S2     b3
        nop     5
