| SPDX-License-Identifier: GPL-3.0-or-later
| Rec Trigs: the audio block's end-of-track site (0x40120a66), over
| `lea 0x8000e508,%a3`. d2 is the track, d3 four times it; stock sets d0
| next and reads d1 and a0 only after setting them. The block's command for
| the track is final here (1 a trig, 2 a release) and nothing has acted on it.
| On a track on REC a trig is noted for this block's recorder call, which comes
| later in the same interrupt. The track's voice gets the trig too when its SMP
| is a slot, so it plays that sample as any track without a synth does; with
| SMP OFF the trig is kept from it, which saves the voice's work. The trig's
| locks are already in the played values here, so a lock on SMP counts. A
| release always goes on: the note it ends may have had another SMP.

        .text
        .align  2
        .globl  rec_trigs_gate
rec_trigs_gate:
        lea     0x8000e508,%a3                    | stock's own instruction
        lea     0x8000ea00,%a0                    | each track's machine
        moveq   #48,%d0
        cmp.b   (%a0,%d2.l),%d0
        bne.s   1f
        moveq   #12,%d0                           | the FX track has no machine
        cmp.l   %d2,%d0
        ble.s   1f
        moveq   #1,%d0
        cmp.l   (%a3,%d3.l),%d0
        bne.s   1f
        movea.l -120(%fp),%a0                     | the trig's flags, 0x80: SYN, which is ARM on REC
        move.l  (%a0),%d0
        btst    #7,%d0
        beq.s   2f                                | not armed: nothing is recorded
        move.l  %d2,%d0
        addq.l  #1,%d0
        move.l  %d0,rec_trigs_pending
2:      move.l  #168,%d0                          | 42 longs a track
        muls.l  %d2,%d0
        lea     0x8000ef38,%a0                    | played values, 16.16: SMP, its slot in the top byte
        tst.b   (%a0,%d0.l)
        bne.s   1f
        clr.l   (%a3,%d3.l)
1:      jmp     0x40120a6c

| Stock's recorder block, past the six bytes the site replaced.
        .align  2
        .globl  rec_trigs_stock
rec_trigs_stock:
        lea     -16(%sp),%sp
        moveq   #14,%d0
        jmp     0x4013f73e

| Stock's job at the end of a take (0x4013fba8) raises the whole memory, from its first frame to the last one
| recorded, until its loudest sample is at full scale. The takes of all the slots lie there, so theirs stay as
| they are: past the raise, to where the state becomes DONE. d0 is the loudest sample, the site compares it with
| full scale.
        .align  2
        .globl  rec_trigs_level
rec_trigs_level:
        tst.l   rec_trigs_made
        bne.s   1f
        cmpi.l  #0x80000000,%d0
        beq.s   1f
        jmp     0x4013fc1e
1:      jmp     0x4013fc94

| SMPL WAVEFORM asks whether the track's slot is empty (over stock's `jsr 0x400b8192`, its two arguments on the
| stack): a slot with a rec trig's take is not.
        .align  2
        .globl  rec_trigs_wave_ask
rec_trigs_wave_ask:
        jsr     rec_trigs_slot_is_empty
        jmp     0x400d2596

| The waveform's draw routine, a3 at stock's drawing of slot d5: that slot's take has its own.
        .align  2
        .globl  rec_trigs_wave_draw
rec_trigs_wave_draw:
        move.l  0x4027c548,%d6                    | stock's own instruction
        cmp.l   rec_trigs_wave_slot,%d5
        bne.s   1f
        lea     rec_trigs_wave,%a3
1:      jmp     0x4006cb6a

| The page's look at the playhead, over stock's `jsr 0x4006ca8a` (the widget is its first argument).
        .align  2
        .globl  rec_trigs_wave_poll
rec_trigs_wave_poll:
        jsr     0x4006ca8a
        move.l  (%sp),-(%sp)
        jsr     rec_trigs_wave_look
        addq.l  #4,%sp
        jmp     0x400d1f76

| SAMPLING page, YES with nothing left to trim: stock goes on to the name (over `movel %sp,%d5; addil #64,%d5`).
| a2 is the page. With several takes the question comes first.
        .align  2
        .globl  rec_trigs_save_ask
rec_trigs_save_ask:
        move.l  %a2,-(%sp)
        jsr     rec_trigs_ask
        addq.l  #4,%sp
        tst.l   %d0
        bne.s   1f
        move.l  %sp,%d5
        addi.l  #64,%d5
        jmp     0x40135674
1:      jmp     0x40135814

| Stock's background job writes the file (over `jsr 0x4009d1c2`, its three arguments on the stack), then asks for
| a pad. After saving every take there is nothing to ask: on to where it takes its own message down.
        .align  2
        .globl  rec_trigs_save_file
rec_trigs_save_file:
        jsr     rec_trigs_save
        tst.l   %d0
        bne.s   1f
        jmp     0x401347e6
1:      lea     12(%sp),%sp
        lea     -12(%fp),%a3
        jmp     0x40134846

| The machine list draws the picture beside a group of machines by its section (d0; over `moveq #13,%d1;
| subql #1,%d0; mvzb %d0,%d0`). REC has no section, so stock would leave it empty: it gets its own, where DISABLE has
| its cross. The item is at 20(%sp), d3 and d4 are the place.
        .align  2
        .globl  rec_trigs_icon
rec_trigs_icon:
        tst.l   %d0
        bne.s   1f
        move.l  20(%sp),-(%sp)
        jsr     0x40072d38                        | its machine
        addq.l  #4,%sp
        moveq   #48,%d1
        cmp.l   %d0,%d1
        bne.s   2f
        subq.l  #2,%d4
        addq.l  #2,%d3                            | in the middle of the column
        clr.l   32(%sp)
        move.l  %d4,28(%sp)
        move.l  %d3,24(%sp)
        move.l  #rec_trigs_picture,%d0
        jmp     0x400de862
1:      moveq   #13,%d1
        subq.l  #1,%d0
        mvz.b   %d0,%d0
        jmp     0x400de706
2:      jmp     0x400de878

| ARM. These stand in the sound's method table (stock's SoundParameterSet) in front of stock's methods. All take the
| object and then the parameter's id. For ARM (438) they go on in the same method of the selected track's trigs
| (TrigParameterSet), with SYN's id (34); for any other id in stock's.
        .macro arm slot, stock
        .align  2
        .globl  rec_trigs_arm_\slot
rec_trigs_arm_\slot:
        move.l  8(%sp),%d0
        cmpi.l  #438,%d0
        bne.s   1f
        moveq   #0x\slot,%d0
        bra     arm_goes_on
1:      jmp     \stock
        .endm

        .align  2
arm_goes_on:
        move.l  %d0,-(%sp)
        jsr     rec_trigs_trig_set
        move.l  (%sp)+,%d1
        move.l  %d0,4(%sp)
        movea.l %d0,%a0
        moveq   #34,%d0
        move.l  %d0,8(%sp)
        movea.l (%a0),%a0
        movea.l (%a0,%d1.l),%a0
        jmp     (%a0)

        arm     20, 0x400aa602
        arm     24, 0x400aa4ac
        arm     28, 0x400a8e66
        arm     2c, 0x400a9648
        arm     30, 0x400a9dea
        arm     3c, 0x400a98b4
        arm     40, 0x400a9926
        arm     44, 0x400a99c2
        arm     50, 0x400a8a08
        arm     60, 0x400a91d0
        arm     64, 0x400a94a2
        arm     70, 0x400aa00a
