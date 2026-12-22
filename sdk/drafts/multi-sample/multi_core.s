| SPDX-License-Identifier: MIT
#NO_APP
	.file	"multi_machine.c"
	.text
#APP
	.text
	.even
	.global multi_clear_entry, multi_undo_entry, multi_undo_all_entry
multi_clear_entry:
	jsr multi_poly_clear
	jmp 0x4005f12e
multi_undo_entry:
	jsr multi_poly_undo
	jmp 0x4005f0e0
multi_undo_all_entry:
	jsr multi_poly_undo_all
	jmp 0x4005f008

	.text
	.even
	.global multi_poly_entry
multi_poly_entry:
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	jsr multi_poly_track
	lea 12(%sp),%sp
	move.l %d0,4(%sp)
	lea -16(%sp),%sp
	movem.l %d2-%d4/%a2,(%sp)
	jmp 0x4004fb9c

	.text
	.even
.globl sf_ext_entry, sf_parse_entry, sf_size_entry, sf_slices_entry, sf_first_entry, sf_stream_entry, sf_trig_entry, sf_wave_entry, sf_list_entry, sf_pick_entry, sf_fresh_entry, sf_info_entry, sf_fetch_exit, sf_ring_entry, sf_prev_loop, sf_weight_entry
sf_ext_entry:
	move.l (%a2),%d0
	cmpi.l #0x53465a00,%d0
	jbeq 1f
	cmpi.l #0x454c4d55,%d0
	jbeq 1f
	moveq #3,%d2
	move.l %d2,8(%a3)
	moveq #-30,%d3
	jmp 0x40093aca
1:	jmp 0x40093ad4
sf_parse_entry:
	move.l (%a2),%d0
	cmpi.l #0x53465a00,%d0
	jbeq 1f
	cmpi.l #0x454c4d55,%d0
	jbeq 1f
	lea sf_on,%a0
	clr.b (0,%a0,%d7.l)
	jsr 0x400210fc
	jmp 0x40093b18
1:	pea -342(%fp)
	move.l %a2,-(%sp)
	move.l %d7,-(%sp)
	jsr sf_load
	lea 12(%sp),%sp
	jmp 0x40093b18
sf_fresh_entry:
	jsr 0x40099148
	move.l 4(%sp),%d0
	cmpi.l #128,%d0
	jbhi 1f
	lea sf_on,%a0
	tst.b (0,%a0,%d0.l)
	jbeq 1f
	move.l %d0,-(%sp)
	jsr sf_slices
	addq.l #4,%sp
1:	jmp 0x40084c3a
sf_size_entry:
	addq.l #4,%sp
	lea sf_on,%a0
	tst.b (0,%a0,%d7.l)
	jbne 1f
	cmp.l %d2,%d0
	jbcc 1f
	jmp 0x40093c10
1:	jmp 0x40093c2c
sf_slices_entry:
	lea sf_on,%a0
	tst.b (0,%a0,%d7.l)
	jbeq 1f
	move.l %d7,-(%sp)
	jsr sf_slices
	addq.l #4,%sp
1:	move.l %d7,-(%sp)
	clr.l -(%sp)
	jsr 0x40099680
	jmp 0x40093cf8
sf_first_entry:
	lea sf_on,%a0
	tst.b (0,%a0,%d7.l)
	jbne 1f
	movea.l 0x46c82426,%a0
	jsr (%a0)
	jmp 0x40093d96
1:	move.l 8(%sp),%d0
	movea.l 4(%sp),%a0
	pea 2
	move.l %d0,-(%sp)
	move.l %a0,-(%sp)
	clr.l -(%sp)
	move.l %d7,-(%sp)
	jsr sf_read
	lea 20(%sp),%sp
	jmp 0x40093d96
sf_stream_entry:
	move.l 4(%sp),%d0
	cmpi.l #128,%d0
	jbhi 1f
	lea sf_on,%a0
	tst.b (0,%a0,%d0.l)
	jbeq 1f
	jmp sf_stream
1:	lea -28(%sp),%sp
	movem.l %d2-%d7/%a2,(%sp)
	jmp 0x40017e80
sf_trig_entry:
	move.l 84(%sp),%d0
	lea sf_on,%a0
	tst.b (0,%a0,%d0.l)
	jbne 1f
	jsr 0x40018e40
	jmp 0x40094636
1:	move.l 8(%sp),%d1
	movea.l 4(%sp),%a0
	pea 1
	move.l %d1,-(%sp)
	move.l %a0,-(%sp)
	move.l %d6,%d1
	lsl.l #3,%d1
	move.l %d1,-(%sp)
	move.l %d0,-(%sp)
	jsr sf_read
	lea 20(%sp),%sp
	jmp 0x40094636
sf_wave_entry:
	move.l 92(%sp),%d0
	cmpi.l #128,%d0
	jbhi 2f
	lea sf_on,%a0
	tst.b (0,%a0,%d0.l)
	jbne 1f
2:	movea.l 0x46c82426,%a0
	jsr (%a0)
	jmp 0x400931be
1:	move.l 80(%sp),%d1
	muls.l %d3,%d1
	lsr.l #8,%d1
	lsr.l #1,%d1
	pea 3
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l %d1,-(%sp)
	move.l %d0,-(%sp)
	jsr sf_read
	lea 20(%sp),%sp
	jmp 0x400931be
sf_fetch_exit:
	movem.l (%sp),%d2-%d7/%a2
	lea 28(%sp),%sp
	tst.b sf_waiting
	jbne 1f
	movea.l 4(%sp),%a1
	tst.b 28(%a1)
	jbne 1f
	rts
1:	move.l %d1,-(%sp)
	move.l %d0,-(%sp)
	move.l 16(%sp),-(%sp)
	move.l 16(%sp),-(%sp)
	jsr sf_wait
	lea 16(%sp),%sp
	rts
sf_prev_loop:
	movea.l -72(%fp),%a0
	move.b 24(%a0),%d1
	move.b 21(%a2),%d0
	cmpi.b #-128,%d0
	jbne 1f
	tst.b sf_on+128
	jbeq 1f
	moveq #1,%d1
1:	jmp 0x40007b22
sf_weight_entry:
	move.l 36(%a2),-(%sp)
	cmpi.l #128,%d3
	jbhi 1f
	lea sf_on,%a1
	tst.b (0,%a1,%d3.l)
	jbeq 1f
	lea sf_bytes,%a1
	move.l (0,%a1,%d3.l*4),%d0
	jbra 2f
1:	jsr (%a0)
2:	jmp 0x400787e8
sf_ring_entry:
	move.l %fp,-(%sp)
	move.l %a4,-(%sp)
	jsr sf_give_way
	addq.l #8,%sp
	tst.l %d0
	jbeq 1f
	jmp 0x40092018
1:	moveq #0,%d0
	move.b 6(%a3),%d0
	addq.l #1,%d0
	moveq #11,%d1
	jmp 0x40091f76
sf_info_entry:
	jsr sf_info
	jmp 0x400848fa
sf_list_entry:
	move.l 12(%sp),%d0
	cmpi.l #0x400b655e,%d0
	jbne 1f
	move.l #sf_types,%d0
	move.l %d0,12(%sp)
1:	lea -2872(%sp),%sp
	movem.l %d2-%d7/%a2-%a6,(%sp)
	jmp 0x4007f23c
sf_pick_entry:
	addq.l #8,%sp
	tst.l %d0
	jbeq 1f
	move.l %d2,-(%sp)
	jsr sf_is
	addq.l #4,%sp
	tst.l %d0
	jbeq 2f
	tst.l 0x46c8d1a0
	jbeq 1f
2:	jmp 0x4006c530
1:	pea 0x104
	jmp 0x4006c4c8

	.text
	.even
multi_stock_pool:
	move.l %a2,-(%sp)
	tst.l 0x460e70e0
	jmp 0x400791ec

#NO_APP
	.align	2
	.type	ours, @function
ours:
	move.l 8(%sp),%d0
	moveq #7,%d1
	cmp.l %d0,%d1
	jcs .L6
	move.l 4(%sp),%a1
	lea 34(%a1,%d0.l),%a0
	move.b (%a0),%d1
	jne .L6
	moveq #30,%d1
	muls.l %d1,%d0
	moveq #77,%d1
	lea 60(%a1,%d0.l),%a0
	move.b (%a0),%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d1
	jeq .L9
.L6:
	clr.l %d0
	rts
.L9:
	move.b 1(%a0),%d0
	moveq #83,%d1
	mvz.b %d0,%d0
	cmp.l %d0,%d1
	jne .L6
	move.b 2(%a0),%d0
	moveq #1,%d1
	eor.l %d1,%d0
	tst.b %d0
	seq %d0
	mvs.b %d0,%d0
	neg.l %d0
	rts
	.size	ours, .-ours
	.align	2
	.type	reload, @function
reload:
	lea (-20,%sp),%sp
	move.l 24(%sp),%d1
	movem.l #7180,(%sp)
	move.l #6322,%d3
	muls.l %d1,%d3
	move.l 28(%sp),%d2
	move.l %d2,%d0
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l #9,%d0
	add.l %d0,%d0
	move.l %d2,%a4
	add.l #-2147479868,%a4
	move.l %d2,%a2
	add.l #-2147479860,%a2
	add.l %d3,%a0
	lea (%a0,%d2.l),%a1
	move.b (%a1),%d3
	lea 8(%a0,%d2.l),%a3
	add.l %d0,%a0
	move.l %d0,%a1
	add.l #-2147480514,%a1
	move.b %d3,(%a4)
	move.b (%a3),%d0
	move.b %d0,(%a2)
	move.b (%a0),%d0
	move.b %d0,(%a1)
	move.b 269161678,%d0
	move.l %d2,-(%sp)
	move.l %d1,-(%sp)
	mvz.b %d0,%d0
	move.l %d0,-(%sp)
	jsr 1073749784
	move.l %d2,36(%sp)
	movem.l 12(%sp),#7180
	lea (32,%sp),%sp
	jmp 1074387488
	.size	reload, .-reload
	.align	2
	.type	live1, @function
live1:
	lea (-28,%sp),%sp
	moveq #1,%d1
	movem.l #3196,(%sp)
	move.l 32(%sp),%d3
	moveq #72,%d6
	move.l 36(%sp),%d0
	move.l %d3,%a1
	move.l %d3,%d5
	add.l #536872270,%a1
	muls.l %d6,%d3
	move.l %a1,%d6
	moveq #-4,%d2
	and.l %d0,%d2
	lsl.l #2,%d6
	lsl.l %d0,%d1
	lsl.l #5,%d5
	move.l 40(%sp),%d4
	move.l %d0,%a2
	add.l #-2147481584,%a2
	add.l %d3,%a2
	move.l %d2,%a0
	add.l #-2147480140,%a0
	move.l %d6,%a1
	move.l (%a1),%d2
	not.l %d1
	add.l %d5,%d0
	move.l %d0,%a3
	add.l #-2147477928,%a3
	and.l %d2,%d1
	add.l %d5,%a0
	add.l #1187501780,%d0
	move.l %d1,(%a1)
	clr.b (%a3)
	move.b %d4,(%a2)
	move.l #160,(%a0)
	move.l %d0,%a0
	clr.b (%a0)
	movem.l (%sp),#3196
	lea (28,%sp),%sp
	rts
	.size	live1, .-live1
	.align	2
	.type	drop_key, @function
drop_key:
	lea (-12,%sp),%sp
	movem.l #3076,(%sp)
	move.l 16(%sp),%d2
	move.l %d2,%a3
	add.l #1175263005,%a3
	move.b (%a3),%d0
	jeq .L14
	mvz.b %d0,%d0
	clr.l -(%sp)
	move.l %d0,%a2
	pea -1(%a2)
	move.l %d2,-(%sp)
	jsr 1074068372
	move.b (%a3),%d0
	lea (12,%sp),%sp
	tst.b %d0
	jeq .L14
	move.l %d2,%d1
	move.l %d2,%d0
	lsl.l #5,%d1
	add.l #296878293,%d0
	lsl.l #2,%d0
	clr.b (%a3)
	move.l %d1,%a0
	add.l #1187504090,%a0
	move.b #-1,(%a0)
	move.l %d0,%a0
	moveq #64,%d0
	move.l %d0,(%a0)
	clr.l -(%sp)
	pea 71(%a2)
	move.l %d2,-(%sp)
	jsr 1074000808
	lea (12,%sp),%sp
.L14:
	movem.l (%sp),#3076
	lea (12,%sp),%sp
	rts
	.size	drop_key, .-drop_key
	.align	2
	.type	undo_voices, @function
undo_voices:
	lea (-28,%sp),%sp
	movem.l #1148,(%sp)
	move.l 40(%sp),%d3
	move.l 44(%sp),-(%sp)
	move.l %d3,-(%sp)
	move.l 44(%sp),-(%sp)
	move.l 44(%sp),%a0
	jsr (%a0)
	lea (12,%sp),%sp
	tst.l %d0
	jeq .L25
	mvz.b undo_pat,%d2
	cmp.l %d2,%d3
	jeq .L32
.L25:
	clr.b %d1
	movem.l (%sp),#1148
	move.b %d1,undo_n
	lea (28,%sp),%sp
	rts
.L32:
	mvz.b undo_track,%d5
	cmp.l 44(%sp),%d5
	jne .L25
	tst.b undo_n.l
	jeq .L25
	move.l #36568,%d1
	addq.l #1,%d5
	muls.l %d1,%d2
	move.l #2330,%d1
	clr.l %d4
	muls.l %d5,%d1
	move.l #undo_mem,%d3
	add.l %d1,%d2
.L26:
	move.l 1187521622,%a0
	move.l #1073875096,%a2
	pea 2330.w
	move.l %d3,-(%sp)
	pea (%a0,%d2.l)
	move.l %d0,36(%sp)
	jsr (%a2)
	pea 2330.w
	move.l %d3,-(%sp)
	move.l %d4,%d6
	add.l %d5,%d6
	move.l %d2,%d1
	add.l #268525902,%d1
	move.l %d1,-(%sp)
	jsr (%a2)
	move.l %d6,-(%sp)
	jsr 1073912732
	lea (28,%sp),%sp
	addq.l #1,%d4
	mvz.b undo_n,%d1
	add.l #2330,%d2
	add.l #2332,%d3
	move.l 24(%sp),%d0
	cmp.l %d1,%d4
	jcc .L25
	move.l 1187521622,%a0
	move.l #1073875096,%a2
	pea 2330.w
	move.l %d3,-(%sp)
	pea (%a0,%d2.l)
	move.l %d0,36(%sp)
	jsr (%a2)
	pea 2330.w
	move.l %d3,-(%sp)
	move.l %d4,%d6
	add.l %d5,%d6
	move.l %d2,%d1
	add.l #268525902,%d1
	move.l %d1,-(%sp)
	jsr (%a2)
	move.l %d6,-(%sp)
	jsr 1073912732
	lea (28,%sp),%sp
	addq.l #1,%d4
	mvz.b undo_n,%d1
	add.l #2330,%d2
	add.l #2332,%d3
	move.l 24(%sp),%d0
	cmp.l %d1,%d4
	jcs .L26
	jra .L25
	.size	undo_voices, .-undo_voices
	.align	2
	.type	voice_draw, @function
voice_draw:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	move.l #1187521622,%a2
	move.l 40(%sp),%d3
	move.l 44(%sp),%d4
	move.l 48(%sp),%d5
	move.l 56(%sp),%d6
	move.l 60(%sp),%d7
	move.l 64(%sp),%a3
	move.b 269161676,%d2
	move.b 269161679,%d1
	move.l (%a2),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L34
.L36:
	move.l %a3,64(%sp)
	move.l %d7,60(%sp)
	move.l %d6,56(%sp)
	move.l %d5,48(%sp)
	move.l %d4,44(%sp)
	move.l %d3,40(%sp)
	clr.l %d0
	move.l %d0,52(%sp)
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	jmp 1074031656
.L34:
	moveq #3,%d0
	and.l %d0,%d1
	moveq #7,%d0
	and.l %d2,%d0
	move.l #6322,%d2
	move.l (%a2),%a0
	add.l #585088,%a0
	muls.l %d1,%d2
	move.l %d0,-(%sp)
	move.l %d0,%a4
	pea (%a0,%d2.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L36
	move.w %a4,%d1
	move.l (%a2),%a0
	add.l #585088,%a0
	add.l %d2,%a0
	mulu.w #30,%d1
	lea 64(%a0,%d1.l),%a0
	moveq #3,%d1
	move.b (%a0),%d0
	move.l %a3,64(%sp)
	move.l %d7,60(%sp)
	move.l %d6,56(%sp)
	move.l %d5,48(%sp)
	move.l %d4,44(%sp)
	move.l %d3,40(%sp)
	and.l %d1,%d0
	movem.l (%sp),#7420
	move.l %d0,52(%sp)
	lea (36,%sp),%sp
	jmp 1074031656
	.size	voice_draw, .-voice_draw
	.align	2
	.type	vel_now, @function
vel_now:
	lea (-12,%sp),%sp
	movem.l #1036,(%sp)
	move.l #1187521622,%a2
	move.b 269161676,%d3
	move.b 269161679,%d1
	move.l (%a2),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L43
.L45:
	movem.l (%sp),#1036
	moveq #127,%d0
	lea (12,%sp),%sp
	rts
.L43:
	moveq #3,%d0
	moveq #7,%d2
	and.l %d0,%d1
	and.l %d2,%d3
	move.l #6322,%d2
	move.l (%a2),%a0
	add.l #585088,%a0
	muls.l %d1,%d2
	move.l %d3,-(%sp)
	pea (%a0,%d2.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L45
	mulu.w #30,%d3
	move.l (%a2),%a0
	add.l #585088,%a0
	add.l %d2,%a0
	moveq #126,%d2
	lea 66(%a0,%d3.l),%a0
	move.b (%a0),%d0
	mvz.b %d0,%d0
	move.l %d0,%d1
	subq.l #1,%d1
	cmp.l %d1,%d2
	jcs .L45
	movem.l (%sp),#1036
	lea (12,%sp),%sp
	rts
	.size	vel_now, .-vel_now
	.align	2
	.type	vel_text, @function
vel_text:
	lea (-16,%sp),%sp
	movem.l #1052,(%sp)
	move.l 20(%sp),%a2
	jsr vel_now
	moveq #99,%d1
	cmp.l %d0,%d1
	jcc .L52
	move.l %d0,%d1
	moveq #100,%d3
	divu.l %d3,%d1
	add.l #48,%d1
	move.b %d1,(%a2)+
.L53:
	moveq #10,%d3
	move.l %d0,%d1
	divu.l %d3,%d1
	move.l %d1,%d2
	remu.l %d3,%d4:%d2
	clr.b %d3
	moveq #10,%d2
	move.l %d4,%d1
	add.l #48,%d1
	move.b %d1,(%a2)+
	remu.l %d2,%d1:%d0
	move.b %d3,1(%a2)
	add.l #48,%d1
	move.b %d1,(%a2)
	movem.l (%sp),#1052
	lea (16,%sp),%sp
	rts
.L52:
	moveq #9,%d4
	cmp.l %d0,%d4
	jcs .L53
	moveq #10,%d2
	remu.l %d2,%d1:%d0
	clr.b %d3
	add.l #48,%d1
	move.b %d1,(%a2)
	move.b %d3,1(%a2)
	movem.l (%sp),#1052
	lea (16,%sp),%sp
	rts
	.size	vel_text, .-vel_text
	.align	2
	.type	vel_draw, @function
vel_draw:
	lea (-24,%sp),%sp
	movem.l #252,(%sp)
	move.l 28(%sp),%d2
	move.l 32(%sp),%d3
	move.l 36(%sp),%d4
	move.l 44(%sp),%d5
	move.l 48(%sp),%d6
	move.l 52(%sp),%d7
	jsr vel_now
	move.l %d6,48(%sp)
	move.l %d7,52(%sp)
	move.l %d5,44(%sp)
	move.l %d4,36(%sp)
	move.l %d3,32(%sp)
	move.l %d2,28(%sp)
	move.l %d0,40(%sp)
	movem.l (%sp),#252
	lea (24,%sp),%sp
	jmp 1074035124
	.size	vel_draw, .-vel_draw
	.align	2
	.type	pow2ms, @function
pow2ms:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l 12(%sp),%d0
	clr.l %d1
	tst.l %d0
	jge .L61
.L62:
	add.l #12000,%d0
	subq.l #1,%d1
	tst.l %d0
	jlt .L62
.L63:
	move.l #250,%d3
	remu.l %d3,%d2:%d0
	divu.l %d3,%d0
	lea pow2q,%a1
	move.l (%a1,%d0.l*4),%a0
	move.l 4(%a1,%d0.l*4),%d0
	sub.l %a0,%d0
	muls.l %d2,%d0
	divu.l %d3,%d0
	add.l %a0,%d0
.L68:
	moveq #-16,%d3
	cmp.l %d1,%d3
	jgt .L71
	lsr.l #8,%d0
	tst.l %d1
	jge .L65
	move.l (%sp)+,%d2
	neg.l %d1
	lsr.l %d1,%d0
	move.l (%sp)+,%d3
	rts
.L61:
	cmp.l #11999,%d0
	jle .L63
.L64:
	add.l #-12000,%d0
	addq.l #1,%d1
	cmp.l #11999,%d0
	jgt .L64
	move.l #250,%d3
	remu.l %d3,%d2:%d0
	divu.l %d3,%d0
	lea pow2q,%a1
	move.l (%a1,%d0.l*4),%a0
	move.l 4(%a1,%d0.l*4),%d0
	sub.l %a0,%d0
	muls.l %d2,%d0
	divu.l %d3,%d0
	moveq #5,%d2
	add.l %a0,%d0
	cmp.l %d1,%d2
	jge .L68
	lsr.l #8,%d0
	moveq #5,%d1
.L65:
	lsl.l %d1,%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L71:
	move.l (%sp)+,%d2
	clr.l %d0
	move.l (%sp)+,%d3
	rts
	.size	pow2ms, .-pow2ms
	.align	2
	.type	same, @function
same:
	lea (-20,%sp),%sp
	movem.l #1084,(%sp)
	move.l 24(%sp),%a1
	move.l 28(%sp),%a0
	move.b (%a1),%d0
	jeq .L105
.L79:
	move.l %a0,%a2
	moveq #25,%d4
	mvs.b %d0,%d0
	mvs.b (%a0)+,%d1
	move.l %d0,%d3
	add.l #-97,%d3
	move.l %d1,%d2
	add.l #-97,%d2
	cmp.l %d3,%d4
	jcs .L80
	move.l %d0,%d4
	moveq #25,%d5
	add.l #-32,%d4
	cmp.l %d2,%d5
	jcc .L81
	moveq #92,%d5
	cmp.l %d1,%d5
	jeq .L106
.L90:
	move.l %d1,%d5
	cmp.l %d5,%d4
	jne .L107
.L85:
	move.b 1(%a1),%d0
	addq.l #1,%a1
	tst.b %d0
	jne .L79
	mvs.b 1(%a2),%d1
	clr.l %d0
	move.l %d1,%d2
	add.l #-97,%d2
.L78:
	moveq #25,%d3
	cmp.l %d2,%d3
	jcs .L88
	add.l #-32,%d1
	cmp.l %d1,%d0
	seq %d0
	movem.l (%sp),#1084
	mvs.b %d0,%d0
	neg.l %d0
	lea (20,%sp),%sp
	rts
.L80:
	moveq #92,%d4
	cmp.l %d0,%d4
	jeq .L108
	moveq #25,%d4
	cmp.l %d2,%d4
	jcs .L86
	move.l %d0,%d4
.L81:
	move.l %d1,%d5
	add.l #-32,%d5
.L109:
	cmp.l %d5,%d4
	jeq .L85
	jra .L107
.L86:
	moveq #92,%d5
	move.l %d0,%d4
	cmp.l %d1,%d5
	jne .L90
	moveq #47,%d5
	cmp.l %d5,%d4
	jeq .L85
	jra .L107
.L108:
	moveq #25,%d5
	cmp.l %d2,%d5
	jcc .L91
	cmp.l %d1,%d4
	jeq .L85
	move.l %d1,%d5
	moveq #47,%d4
	cmp.l %d5,%d4
	jeq .L85
	jra .L107
.L91:
	move.l %d1,%d5
	moveq #47,%d4
	add.l #-32,%d5
	jra .L109
.L106:
	move.l %d4,%d0
.L95:
	moveq #47,%d1
	cmp.l %d1,%d0
	seq %d0
	movem.l (%sp),#1084
	mvs.b %d0,%d0
	neg.l %d0
	lea (20,%sp),%sp
	rts
.L88:
	moveq #92,%d4
	cmp.l %d1,%d4
	jeq .L95
	cmp.l %d1,%d0
	seq %d0
	movem.l (%sp),#1084
	mvs.b %d0,%d0
	neg.l %d0
	lea (20,%sp),%sp
	rts
.L107:
	moveq #25,%d4
	cmp.l %d3,%d4
	jcc .L110
	moveq #92,%d5
	cmp.l %d0,%d5
	jne .L78
	moveq #47,%d0
	jra .L78
.L105:
	mvs.b (%a0),%d1
	clr.l %d0
	move.l %d1,%d2
	add.l #-97,%d2
	jra .L78
.L110:
	add.l #-32,%d0
	jra .L78
	.size	same, .-same
	.align	2
	.type	decay_gain, @function
decay_gain:
	lea (-16,%sp),%sp
	movem.l #1052,(%sp)
	move.l 20(%sp),%a2
	move.l 24(%sp),%d3
	move.l 48(%a2),%d2
	move.l 40(%a2),%a0
	tst.l %d2
	jne .L112
	moveq #1,%d0
	swap %d0
	cmp.l %d3,%a0
	jcs .L126
.L114:
	move.l 28(%a2),%d1
	sub.l %d3,%d1
	cmp.l #255,%d1
	jhi .L111
	muls.l %d1,%d0
	lsr.l #8,%d0
.L111:
	movem.l (%sp),#1052
	lea (16,%sp),%sp
	rts
.L112:
	move.l %d2,%d1
	cmp.l %d2,%d3
	jcs .L127
	moveq #1,%d0
	swap %d0
	cmp.l %d1,%a0
	jcc .L111
.L113:
	move.l 44(%a2),%d0
	sub.l %a0,%d1
	cmp.l #1048576,%d0
	jhi .L120
.L129:
	cmp.l #32768,%d0
	jls .L121
	moveq #5,%d4
.L117:
	cmp.l %d0,%d1
	jcc .L122
.L128:
	lsr.l %d4,%d1
	lsr.l %d4,%d0
	move.l #119589,%d4
	muls.l %d4,%d1
	divu.l %d0,%d1
	neg.l %d1
	move.l %d1,-(%sp)
	jsr pow2ms
	addq.l #4,%sp
	tst.l %d2
	jeq .L114
	movem.l (%sp),#1052
	lea (16,%sp),%sp
	rts
.L120:
	moveq #10,%d4
	cmp.l %d0,%d1
	jcs .L128
.L122:
	movem.l (%sp),#1052
	clr.l %d0
	lea (16,%sp),%sp
	rts
.L127:
	moveq #1,%d0
	swap %d0
	move.l %d3,%d1
	cmp.l %d1,%a0
	jcc .L111
	jra .L113
.L126:
	move.l 44(%a2),%d0
	move.l %d3,%d1
	sub.l %a0,%d1
	cmp.l #1048576,%d0
	jhi .L120
	jra .L129
.L121:
	clr.l %d4
	jra .L117
	.size	decay_gain, .-decay_gain
	.align	2
	.type	milli, @function
milli:
	lea (-20,%sp),%sp
	move.l 24(%sp),%a0
	movem.l #1084,(%sp)
	move.l #133,%d2
.L132:
	move.b (%a0),%d1
	move.l %a0,%a1
	moveq #7,%d3
	addq.l #1,%a0
	move.l %d1,%d0
	add.l #-32,%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d3
	jcs .L131
	btst %d0,%d2
	jne .L132
	mvs.b %d1,%d3
	moveq #45,%d4
	cmp.l %d3,%d4
	jne .L144
.L174:
	move.b 1(%a1),%d1
	move.w #1,%a0
	addq.l #1,%a1
	clr.l %d2
	moveq #9,%d5
	move.l %d1,%d0
	add.l #-48,%d0
	mvz.b %d0,%d3
	cmp.l %d3,%d5
	jcs .L169
.L147:
	addq.l #1,%a1
	cmp.l #199999,%d2
	jgt .L146
	moveq #10,%d1
	muls.l %d1,%d2
	mvs.b %d0,%d0
	add.l %d0,%d2
.L146:
	move.b (%a1),%d1
	moveq #9,%d4
	move.l %d1,%d0
	add.l #-48,%d0
	mvz.b %d0,%d3
	cmp.l %d3,%d4
	jcc .L147
	cmp.l #2000000,%d2
	jle .L148
	move.l #2000000,%d2
.L148:
	mvs.b %d1,%d1
	move.l #1000,%d0
	muls.l %d2,%d0
	moveq #46,%d2
	cmp.l %d1,%d2
	jeq .L170
.L150:
	tst.l %a0
	jeq .L130
	neg.l %d0
.L130:
	movem.l (%sp),#1084
	lea (20,%sp),%sp
	rts
.L131:
	mvs.b %d1,%d2
	moveq #25,%d4
	move.l %d2,%d0
	move.l %d2,%d3
	add.l #-97,%d0
	cmp.l %d0,%d4
	jcs .L134
	moveq #6,%d5
	cmp.l %d0,%d5
	jcc .L171
	movem.l (%sp),#1084
	clr.l %d0
	lea (20,%sp),%sp
	rts
.L170:
	move.b 1(%a1),%d1
	lea (1,%a1),%a2
	moveq #9,%d3
	add.l #-48,%d1
	mvz.b %d1,%d2
	cmp.l %d2,%d3
	jcs .L150
	addq.l #4,%a1
	moveq #100,%d2
.L151:
	mvs.b %d1,%d3
	moveq #10,%d5
	addq.l #1,%a2
	move.b (%a2),%d1
	muls.l %d2,%d3
	divs.l %d5,%d2
	add.l #-48,%d1
	add.l %d3,%d0
	mvz.b %d1,%d3
	moveq #9,%d4
	cmp.l %d3,%d4
	jcs .L150
	cmp.l %a2,%a1
	jne .L151
	jra .L150
.L171:
	add.l #-32,%d2
.L136:
	move.b 1(%a1),%d3
	lea (N.4),%a0
	mvs.b -65(%a0,%d2.l),%d0
	moveq #35,%d2
	mvs.b %d3,%d1
	cmp.l %d1,%d2
	jeq .L172
	moveq #98,%d4
	cmp.l %d1,%d4
	jeq .L139
	addq.l #1,%a1
.L138:
	moveq #45,%d5
	cmp.l %d1,%d5
	jeq .L173
.L140:
	add.l #-48,%d3
	mvz.b %d3,%d3
	moveq #9,%d5
	cmp.l %d3,%d5
	jcs .L155
	add.l #-47,%d1
	moveq #12,%d2
	muls.l %d2,%d1
	move.l #1000,%d3
	add.l %d1,%d0
	muls.l %d3,%d0
.L175:
	movem.l (%sp),#1084
	lea (20,%sp),%sp
	rts
.L134:
	clr.l %d0
	moveq #92,%d4
	cmp.l %d2,%d4
	jeq .L130
	move.l %d2,%d0
	moveq #6,%d5
	add.l #-65,%d0
	cmp.l %d0,%d5
	jcc .L136
	moveq #45,%d4
	cmp.l %d3,%d4
	jeq .L174
	jra .L144
.L172:
	move.b 2(%a1),%d3
	addq.l #1,%d0
	addq.l #2,%a1
	moveq #45,%d5
	mvs.b %d3,%d1
	cmp.l %d1,%d5
	jne .L140
.L173:
	move.b 1(%a1),%d2
	moveq #9,%d3
	move.l %d2,%d1
	add.l #-48,%d1
	mvz.b %d1,%d1
	cmp.l %d1,%d3
	jcs .L154
	mvs.b %d2,%d2
	moveq #49,%d1
	moveq #12,%d4
	move.l #1000,%d3
	sub.l %d2,%d1
	muls.l %d4,%d1
	add.l %d1,%d0
	muls.l %d3,%d0
	jra .L175
.L144:
	moveq #43,%d5
	cmp.l %d3,%d5
	jne .L156
	move.b 1(%a1),%d1
	addq.l #1,%a1
	sub.l %a0,%a0
	clr.l %d2
	moveq #9,%d5
	move.l %d1,%d0
	add.l #-48,%d0
	mvz.b %d0,%d3
	cmp.l %d3,%d5
	jcc .L147
	jra .L169
.L155:
	moveq #60,%d1
	add.l %d1,%d0
	move.l #1000,%d3
	muls.l %d3,%d0
	jra .L175
.L139:
	move.b 2(%a1),%d3
	subq.l #1,%d0
	addq.l #2,%a1
	mvs.b %d3,%d1
	jra .L138
.L154:
	moveq #-36,%d1
	add.l %d1,%d0
	move.l #1000,%d3
	muls.l %d3,%d0
	jra .L175
.L169:
	mvs.b %d1,%d1
	clr.l %d0
	moveq #46,%d2
	cmp.l %d1,%d2
	jne .L150
	jra .L170
.L156:
	move.l %d1,%d0
	add.l #-48,%d0
	mvz.b %d0,%d3
	sub.l %a0,%a0
	clr.l %d2
	moveq #9,%d5
	cmp.l %d3,%d5
	jcc .L147
	jra .L169
	.size	milli, .-milli
	.align	2
	.type	integer, @function
integer:
	move.l %d3,-(%sp)
	moveq #32,%d0
	move.l %d2,-(%sp)
	move.l 12(%sp),%a0
	move.b (%a0),%d1
	mvs.b %d1,%d2
	cmp.l %d2,%d0
	jne .L177
.L178:
	move.b 1(%a0),%d1
	addq.l #1,%a0
	moveq #32,%d3
	mvs.b %d1,%d2
	cmp.l %d2,%d3
	jeq .L178
.L177:
	add.l #-48,%d1
	mvz.b %d1,%d1
	moveq #9,%d0
	cmp.l %d1,%d0
	jcs .L181
	clr.l %d0
.L180:
	moveq #10,%d3
	addq.l #1,%a0
	muls.l %d3,%d0
	move.b (%a0),%d1
	move.l %d0,%a1
	lea -48(%a1,%d2.l),%a1
	move.l %d1,%d3
	add.l #-48,%d3
	mvz.b %d3,%d3
	mvs.b %d1,%d2
	moveq #9,%d1
	move.l %a1,%d0
	cmp.l %d3,%d1
	jcc .L180
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L181:
	move.l (%sp)+,%d2
	clr.l %d0
	move.l (%sp)+,%d3
	rts
	.size	integer, .-integer
	.align	2
	.type	group_end, @function
group_end:
	move.l gm0,%d0
	sub.l %a0,%a0
	move.l gm1,%d1
	move.l %d2,-(%sp)
	tst.l %d0
	jeq .L188
.L189:
	move.l %d0,%d2
	subq.l #1,%d2
	and.l %d2,%d0
	addq.l #1,%a0
	tst.l %d0
	jne .L189
	tst.l %d1
	jeq .L208
.L194:
	move.l %d1,%d0
	subq.l #1,%d0
	and.l %d0,%d1
	addq.l #1,%a0
.L210:
	tst.l %d1
	jne .L194
.L208:
	moveq #1,%d0
	cmp.l pass.l,%d0
	jeq .L209
.L192:
	move.l (%sp)+,%d2
	move.l #-3000000,%d0
	clr.l gm1
	clr.l gm0
	move.l %d0,cur_vol
	rts
.L209:
	move.l best_cover,%d0
	cmp.l %d0,%a0
	jle .L195
	move.l cur_vol,%d0
	move.l %a0,best_cover
	lea gno,%a0
	move.l %d0,best_vol
	move.l (%a0),prim
.L211:
	move.l #-3000000,%d0
	move.l (%sp)+,%d2
	clr.l gm1
	clr.l gm0
	move.l %d0,cur_vol
	rts
.L188:
	tst.l %d1
	jeq .L192
	move.l %d1,%d0
	subq.l #1,%d0
	and.l %d0,%d1
	addq.l #1,%a0
	jra .L210
.L195:
	cmp.l %d0,%a0
	jne .L192
	move.l cur_vol,%d0
	cmp.l best_vol.l,%d0
	jle .L192
	move.l %a0,best_cover
	lea gno,%a0
	move.l %d0,best_vol
	move.l (%a0),prim
	jra .L211
	.size	group_end, .-group_end
	.align	2
	.type	starts, @function
starts:
	lea (-12,%sp),%sp
	movem.l #28,(%sp)
	move.l 16(%sp),%a1
	move.l 20(%sp),%a0
.L213:
	move.b (%a0)+,%d0
	jeq .L229
	mvs.b (%a1)+,%d1
	mvs.b %d0,%d0
	moveq #25,%d4
	move.l %d1,%d2
	add.l #-97,%d2
	move.l %d0,%d3
	add.l #-97,%d3
	cmp.l %d2,%d4
	jcs .L214
	add.l #-32,%d1
	cmp.l %d3,%d4
	jcc .L215
	moveq #92,%d2
	cmp.l %d0,%d2
	jeq .L226
.L216:
	cmp.l %d0,%d1
	jeq .L213
.L226:
	movem.l (%sp),#28
	clr.l %d0
	lea (12,%sp),%sp
	rts
.L231:
	moveq #25,%d1
	cmp.l %d3,%d1
	jcs .L230
	moveq #47,%d1
.L215:
	add.l #-32,%d0
	cmp.l %d0,%d1
	jeq .L213
	jra .L226
.L214:
	moveq #92,%d4
	cmp.l %d1,%d4
	jeq .L231
	moveq #25,%d2
	cmp.l %d3,%d2
	jcc .L215
	moveq #92,%d4
	cmp.l %d0,%d4
	jne .L216
	moveq #47,%d0
	cmp.l %d0,%d1
	jeq .L213
	jra .L226
.L229:
	movem.l (%sp),#28
	moveq #1,%d0
	lea (12,%sp),%sp
	rts
.L230:
	cmp.l %d0,%d4
	jeq .L213
	moveq #47,%d1
	cmp.l %d0,%d1
	jeq .L213
	jra .L226
	.size	starts, .-starts
	.align	2
	.type	no_step, @function
no_step:
	move.l 12(%sp),%d0
	rts
	.size	no_step, .-no_step
	.align	2
	.type	multi_setup_knob, @function
multi_setup_knob:
	moveq #1,%d0
	rts
	.size	multi_setup_knob, .-multi_setup_knob
	.align	2
	.type	pool_ours, @function
pool_ours:
	move.l %d2,-(%sp)
	tst.b pool_direct.l
	jeq .L243
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L243
	move.l (%a0),%d0
	cmp.l pool_bank.l,%d0
	jeq .L246
.L243:
	move.l (%sp)+,%d2
	clr.l %d0
	rts
.L246:
	move.b 269161679,%d0
	moveq #3,%d2
	mvz.b pool_part,%d1
	and.l %d2,%d0
	cmp.l %d1,%d0
	jne .L243
	move.b 269161676,%d0
	mvz.b pool_track,%d2
	mvz.b %d0,%d0
	cmp.l %d0,%d2
	jne .L243
	move.b -2147483627,%d2
	jne .L243
	move.l #6322,%d2
	muls.l %d2,%d1
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d0,-(%sp)
	pea (%a0,%d1.l)
	jsr ours
	addq.l #8,%sp
	move.l (%sp)+,%d2
	tst.l %d0
	sne %d0
	mvs.b %d0,%d0
	neg.l %d0
	rts
	.size	pool_ours, .-pool_ours
	.align	2
	.type	multi_chooser, @function
multi_chooser:
	lea (-24,%sp),%sp
	movem.l #3132,(%sp)
	lea pool_ours,%a2
	jsr (%a2)
	tst.l %d0
	jne .L249
	tst.b win_seen.l
	jne .L262
.L249:
	jsr (%a2)
	tst.l %d0
	jeq .L252
	mvz.b pool_part,%d0
	move.l #6322,%d2
	mvz.b pool_track,%d1
	move.l 1187521622,%a0
	add.l #585088,%a0
	muls.l %d2,%d0
	add.l %d0,%a0
	lea 34(%a0,%d1.l),%a0
	cmp.l 32(%sp),%a0
	jeq .L253
.L252:
	movem.l (%sp),#3132
	moveq #5,%d0
	lea (24,%sp),%sp
	rts
.L253:
	movem.l (%sp),#3132
	move.l 28(%sp),%d0
	lea (24,%sp),%sp
	rts
.L262:
	move.l 1175351520,%d0
	tst.l %d0
	jeq .L249
	move.l #1187521622,%a3
	move.l (%a3),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L249
	move.b -2147483627,%d0
	jne .L249
	move.b 269161679,%d4
	move.b 269161676,%d3
	mvz.b win_track,%d0
	mvz.b %d3,%d2
	cmp.l %d2,%d0
	jeq .L249
	moveq #7,%d0
	cmp.l %d2,%d0
	jcs .L249
	moveq #3,%d5
	and.l %d4,%d5
	move.l #6322,%d0
	move.l (%a3),%a0
	add.l #585088,%a0
	move.l %d2,-(%sp)
	move.l %d5,%d4
	muls.l %d0,%d5
	pea (%a0,%d5.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L249
	move.l (%a3),%a0
	add.l #585088,%a0
	add.l %d5,%a0
	lea 34(%a0,%d2.l),%a0
	cmp.l 32(%sp),%a0
	jne .L249
	moveq #1,%d1
	move.l (%a3),%d0
	move.b %d4,pool_part
	move.b %d3,pool_track
	move.b %d3,win_track
	move.l %d0,pool_bank
	move.b %d1,pool_direct
	move.b %d1,adopted
	jra .L249
	.size	multi_chooser, .-multi_chooser
	.align	2
	.type	multi_pool_left, @function
multi_pool_left:
	clr.b %d0
	move.b %d0,pool_direct
	jmp 1074235708
	.size	multi_pool_left, .-multi_pool_left
	.align	2
	.type	decode, @function
decode:
	move.l 8(%sp),%d0
	moveq #2,%d1
	move.l 4(%sp),%a0
	cmp.l %d0,%d1
	jeq .L273
	subq.l #3,%d0
	tst.l %d0
	jeq .L274
	mvz.b (%a0),%d0
	add.l #-128,%d0
	lsl.l #8,%d0
	rts
.L273:
	move.w (%a0),%d1
	move.l %d1,%d0
	lsl.l #8,%d0
	mvz.w %d1,%d1
	lsr.l #8,%d1
	or.l %d1,%d0
	mvs.w %d0,%d0
.L275:
	rts
.L274:
	move.w 1(%a0),%d1
	move.l %d1,%d0
	lsl.l #8,%d0
	mvz.w %d1,%d1
	lsr.l #8,%d1
	or.l %d1,%d0
	mvs.w %d0,%d0
	jra .L275
	.size	decode, .-decode
	.align	2
	.type	region_end.part.0, @function
region_end.part.0:
	lea (-84,%sp),%sp
	movem.l #31996,(%sp)
	lea reg,%a0
	move.l (%a0),%d2
	tst.l %d2
	jlt .L357
.L277:
	move.l reg+4,%d3
	tst.l %d3
	jlt .L279
.L364:
	move.l %d3,%d6
	moveq #99,%d0
	cmp.l %d3,%d0
	jlt .L347
.L281:
	move.l pv_lo,%d0
	tst.l %d0
	jlt .L348
	cmp.l %d0,%d2
	jlt .L285
	move.l reg+20,%d7
	move.l reg+24,%a4
	cmp.l pv_hi.l,%d2
	jgt .L284
	cmp.l pv_hv.l,%d7
	jgt .L284
	cmp.l pv_lv.l,%a4
	jlt .L284
.L285:
	jsr group_end
	addq.l #1,gno
.L348:
	move.l reg+20,%d7
	move.l reg+24,%a4
.L284:
	move.l %d2,pv_lo
	moveq #1,%d0
	move.l %d3,pv_hi
	move.l %d7,pv_lv
	move.l %a4,pv_hv
	cmp.l %d7,%d0
	jge .L358
	moveq #1,%d0
	move.b %d0,has_layers
.L287:
	moveq #36,%d1
	cmp.l %d2,%d1
	jle .L288
	moveq #36,%d2
.L288:
	cmp.l %d2,%d6
	jlt .L276
	moveq #1,%d0
	cmp.l pass.l,%d0
	jeq .L359
	move.l reg+12,%d0
	tst.l %d0
	jlt .L360
.L300:
	sub.l reg+16,%d0
	move.l %d0,80(%sp)
	cmp.l %d2,%d6
	jlt .L276
	move.l prim,%d0
	move.l %d7,%d1
	move.l sf_v,%d4
	sub.l %d4,%d1
	move.l %d1,72(%sp)
	move.l %d0,68(%sp)
	cmp.l %d4,%d7
	sgt %d0
	move.l gno,%a1
	move.l %a1,64(%sp)
	neg.l %d0
	tst.b %d0
	jne .L349
	move.l %d4,%d1
	sub.l %a4,%d1
.L349:
	move.l 68(%sp),%a1
	move.l %d2,%a3
	move.l %d1,60(%sp)
	moveq #-1,%d3
	move.l %a4,44(%sp)
	cmp.l 64(%sp),%a1
	seq %d0
	add.l #kc-36,%a3
	move.l %d7,%a4
	move.l %d2,%a2
	lea cands,%a6
	add.l #kprim-36,%a2
	mvs.b (%a3)+,%d7
	move.l %d6,%a5
	move.l %d0,%d1
	neg.l %d1
	mvz.b %d1,%d0
	move.b %d1,59(%sp)
	move.l %d0,76(%sp)
	tst.l %d7
	jlt .L303
.L362:
	move.l #176,%d0
	muls.l %d7,%d0
	lea (%a6,%d0.l),%a0
	move.l 20(%a0),%d1
	cmp.l %d4,%a4
	jgt .L304
	cmp.l 44(%sp),%d4
	jgt .L305
	cmp.l %d4,%d1
	jgt .L306
	cmp.l 24(%a0),%d4
	jgt .L315
.L310:
	mvz.b (%a2),%d1
	cmp.l 76(%sp),%d1
	jeq .L361
.L319:
	move.l 68(%sp),%a1
	cmp.l 64(%sp),%a1
	jne .L318
.L306:
	tst.l %d3
	jlt .L326
.L366:
	move.l %d0,%a0
	add.l #cands+140,%a0
	move.b (%a0),%d7
	move.b %d3,%d6
	move.l #176,%d5
	muls.l %d3,%d5
	subq.l #1,%d7
	move.b %d7,(%a0)
.L328:
	move.l %d5,%a0
	add.l #cands+140,%a0
	move.b (%a0),%d0
	move.b %d6,-1(%a3)
	move.b 59(%sp),(%a2)
	addq.l #1,%d0
	move.b %d0,(%a0)
.L318:
	move.l %d2,%d0
	addq.l #1,%a2
	addq.l #1,%d0
	cmp.l %d2,%a5
	jeq .L276
	mvs.b (%a3)+,%d7
	move.l %d0,%d2
	tst.l %d7
	jge .L362
.L303:
	tst.l %d3
	jlt .L326
	move.l #176,%d5
	muls.l %d3,%d5
	move.b %d3,%d6
	move.b 59(%sp),(%a2)
	move.l %d5,%a0
	add.l #cands+140,%a0
	move.b (%a0),%d0
	move.b %d6,-1(%a3)
	addq.l #1,%d0
	move.b %d0,(%a0)
	jra .L318
.L359:
	move.l sf_v,%d0
	cmp.l %d0,%d7
	jle .L363
.L276:
	movem.l (%sp),#31996
	lea (84,%sp),%sp
	rts
.L358:
	moveq #126,%d1
	cmp.l %a4,%d1
	jlt .L287
	moveq #1,%d0
	move.b %d0,has_layers
	jra .L287
.L357:
	move.l reg+8,%d2
	tst.l %d2
	jge .L277
	move.l reg+4,%d3
	clr.l %d2
	tst.l %d3
	jge .L364
.L279:
	move.l reg+8,%d3
	tst.l %d3
	jlt .L333
	move.l %d3,%d6
	moveq #99,%d1
	cmp.l %d3,%d1
	jge .L281
.L347:
	moveq #99,%d6
	jra .L281
.L308:
	move.l 24(%a0),%a0
	cmp.l %d4,%a0
	jge .L309
.L311:
	move.l %d4,%d5
	sub.l %a0,%d5
	cmp.l 60(%sp),%d5
	jeq .L310
.L315:
	cmp.l %d4,%a4
	jgt .L335
.L309:
	cmp.l 44(%sp),%d4
	jle .L365
	move.l %d4,%a0
	sub.l 44(%sp),%a0
	cmp.l %d4,%d1
	jle .L314
.L368:
	sub.l %d4,%d1
	cmp.l %d1,%a0
	jge .L318
.L369:
	tst.l %d3
	jge .L366
.L326:
	move.l 44(%sp),%a1
	clr.l %d3
	lea cands+140,%a0
.L329:
	lea (176,%a0),%a0
	tst.b -176(%a0)
	jeq .L367
	addq.l #1,%d3
	moveq #64,%d0
	cmp.l %d3,%d0
	jne .L329
	move.l #176,%d5
	muls.l %d3,%d5
	move.l %a1,44(%sp)
	pea 136.w
	pea reg
	move.l %a6,%d0
	add.l %d5,%d0
	move.l %d0,-(%sp)
	move.l %d0,64(%sp)
	jsr memcpy
	clr.b %d1
	move.l 64(%sp),%d0
	move.l %d0,%a0
	lea (92,%sp),%a1
	moveq #64,%d6
	lea (12,%sp),%sp
	move.l (%a1),136(%a0)
	move.b %d1,141(%a0)
	tst.l %d7
	jlt .L328
.L370:
	move.l #176,%d0
	muls.l %d7,%d0
	move.l %d0,%a0
	add.l #cands+140,%a0
	move.b (%a0),%d7
	subq.l #1,%d7
	move.b %d7,(%a0)
	jra .L328
.L304:
	cmp.l %d4,%d1
	jle .L312
	move.l %d1,%a0
	sub.l %d4,%a0
	cmp.l 60(%sp),%a0
	jeq .L310
.L335:
	move.l 72(%sp),%a0
	cmp.l %d4,%d1
	jgt .L368
.L314:
	move.l 24(%a6,%d0.l),%d5
	cmp.l %d4,%d5
	jge .L318
	move.l %d4,%d1
	sub.l %d5,%d1
	cmp.l %d1,%a0
	jge .L318
	jra .L369
.L312:
	move.l 24(%a0),%a0
	cmp.l %d4,%a0
	jlt .L311
	move.l 72(%sp),%a0
	jra .L314
.L305:
	cmp.l %d4,%d1
	jle .L308
	move.l %d1,%a0
	sub.l %d4,%a0
	cmp.l 60(%sp),%a0
	jne .L309
	mvz.b (%a2),%d1
	cmp.l 76(%sp),%d1
	jne .L319
.L361:
	move.l 32(%a6,%d0.l),%d1
	move.l reg+32,%a0
	cmp.l %a0,%d1
	jeq .L320
	jlt .L306
	jra .L318
.L367:
	move.l #176,%d5
	muls.l %d3,%d5
	move.l %a1,44(%sp)
	pea 136.w
	pea reg
	move.l %a6,%d0
	add.l %d5,%d0
	move.l %d0,-(%sp)
	move.l %d0,64(%sp)
	jsr memcpy
	clr.b %d1
	move.l 64(%sp),%d0
	move.l %d0,%a0
	lea (92,%sp),%a1
	move.b %d3,%d6
	lea (12,%sp),%sp
	move.l (%a1),136(%a0)
	move.b %d1,141(%a0)
	tst.l %d7
	jlt .L328
	jra .L370
.L360:
	move.l reg+8,%d0
	tst.l %d0
	jge .L300
	moveq #60,%d0
	jra .L300
.L363:
	cmp.l %d0,%a4
	jlt .L276
	add.l #-36,%d2
	add.l #-35,%d6
	cmp.l %d2,%d6
	jle .L294
	sub.l %a0,%a0
	move.l gm1,%d4
	moveq #1,%d0
	move.l gm0,%d5
	move.w %a0,%a1
.L297:
	move.l %d2,%d1
	move.l %d0,%d3
	add.l #-32,%d1
	lsl.l %d1,%d3
	move.l %d0,%d1
	moveq #31,%d7
	lsl.l %d2,%d1
	cmp.l %d2,%d7
	jlt .L295
	move.w #1,%a1
	or.l %d1,%d5
.L296:
	addq.l #1,%d2
	cmp.l %d6,%d2
	jne .L297
	move.w %a0,%d0
	move.w %a1,%a0
	tst.b %d0
	jeq .L298
	move.l %d4,gm1
.L298:
	move.w %a0,%d0
	tst.b %d0
	jeq .L294
	move.l %d5,gm0
.L294:
	move.l reg+32,%d0
	cmp.l cur_vol.l,%d0
	jle .L276
	movem.l (%sp),#31996
	move.l %d0,cur_vol
	lea (84,%sp),%sp
	rts
.L320:
	cmp.l 80(%sp),%d2
	jle .L322
	move.l %d2,%a1
	sub.l 80(%sp),%a1
.L323:
	move.l %d0,%d1
	add.l #cands+136,%d1
	move.l %d1,%a0
	move.l (%a0),%d1
	cmp.l %d2,%d1
	jge .L324
	move.l %d2,%d5
	sub.l %d1,%d5
	cmp.l %d5,%a1
	jlt .L306
	jra .L318
.L333:
	moveq #99,%d6
	moveq #127,%d3
	jra .L281
.L365:
	cmp.l %d4,%d1
	jgt .L306
	sub.l %a0,%a0
	jra .L314
.L322:
	move.l 80(%sp),%a1
	sub.l %d2,%a1
	jra .L323
.L295:
	move.w #1,%a0
	or.l %d3,%d4
	jra .L296
.L324:
	move.l %d1,%d5
	sub.l %d2,%d5
	cmp.l %d5,%a1
	jlt .L306
	jra .L318
	.size	region_end.part.0, .-region_end.part.0
	.align	2
	.type	ptch_step, @function
ptch_step:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l 16(%sp),%d0
	tst.l %d0
	jeq .L379
	jle .L373
	move.l 1187503398,%d0
	tst.l %d0
	jeq .L384
	moveq #1,%d0
	add.l 20(%sp),%d0
.L376:
	moveq #124,%d1
	cmp.l %d0,%d1
	jge .L377
.L385:
	moveq #124,%d0
.L371:
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L373:
	move.l 1187503398,%d0
	tst.l %d0
	jeq .L381
	moveq #-1,%d0
	add.l 20(%sp),%d0
	jra .L376
.L379:
	move.l 20(%sp),%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L384:
	subq.l #4,20(%sp)
	move.l 20(%sp),%d1
	moveq #5,%d3
	moveq #1,%d0
	divs.l %d3,%d1
	add.l %d1,%d0
	move.l %d0,%d1
	move.l %d0,%a0
	lsl.l #2,%d1
	lea 4(%a0,%d1.l),%a0
	move.l %a0,%d0
.L386:
	moveq #124,%d1
	cmp.l %d0,%d1
	jlt .L385
.L377:
	moveq #4,%d3
	cmp.l %d0,%d3
	jle .L371
	move.l (%sp)+,%d2
	moveq #4,%d0
	move.l (%sp)+,%d3
	rts
.L381:
	move.l 20(%sp),%d1
	moveq #5,%d3
	moveq #-1,%d0
	divs.l %d3,%d1
	add.l %d1,%d0
	move.l %d0,%d1
	move.l %d0,%a0
	lsl.l #2,%d1
	lea 4(%a0,%d1.l),%a0
	move.l %a0,%d0
	jra .L386
	.size	ptch_step, .-ptch_step
	.align	2
	.type	multi_pool_open, @function
multi_pool_open:
	lea (-16,%sp),%sp
	movem.l #3084,(%sp)
	move.l #1187521622,%a2
	move.l (%a2),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L387
	move.b -2147483627,%d0
	jne .L387
	move.l 1175346736,%d0
	tst.l %d0
	jne .L387
	move.l #1175351520,%a3
	move.l (%a3),%d0
	tst.l %d0
	jeq .L397
.L387:
	movem.l (%sp),#3084
	lea (16,%sp),%sp
	rts
.L397:
	move.b 269161679,%d2
	move.b 269161676,%d3
	moveq #3,%d1
	move.l (%a2),%a0
	add.l #585088,%a0
	and.l %d2,%d1
	mvz.b %d3,%d0
	move.l %d0,-(%sp)
	move.l #6322,%d0
	move.l %d1,%d2
	muls.l %d0,%d1
	pea (%a0,%d1.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L387
	moveq #1,%d1
	move.l (%a2),%d0
	move.b %d2,pool_part
	move.b %d3,pool_track
	move.l %d0,pool_bank
	move.b %d1,pool_direct
	clr.b %d1
	move.b %d1,adopted
	jsr multi_stock_pool
	move.l (%a3),%d0
	tst.l %d0
	jne .L391
	move.b %d0,pool_direct
.L391:
	pea -1.w
	jsr 1074059592
	addq.l #4,%sp
	movem.l (%sp),#3084
	lea (16,%sp),%sp
	rts
	.size	multi_pool_open, .-multi_pool_open
	.align	2
	.type	fg_full_step, @function
fg_full_step:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l 16(%sp),%d0
	tst.l %d0
	jeq .L404
	move.l 1187503398,%d1
	tst.l %d1
	jeq .L400
	tst.l %d0
	jle .L413
.L405:
	moveq #127,%d0
.L398:
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L400:
	move.l 12(%sp),%d1
	moveq #6,%d3
	remu.l %d3,%d2:%d1
	moveq #24,%d1
	muls.l %d1,%d2
	move.l %d2,%a0
	add.l #1187503662,%a0
	move.l (%a0),%d1
	tst.l %d1
	jeq .L402
	move.l %d0,%d1
	lsl.l #3,%d1
	sub.l %d0,%d1
	move.l %d1,%d0
.L402:
	move.l 20(%sp),%d1
	add.l %d0,%d1
	clr.l %d0
	tst.l %d1
	jlt .L398
	move.l %d1,%d0
	cmp.l #128,%d1
	jge .L405
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L404:
	move.l 20(%sp),%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L413:
	move.l (%sp)+,%d2
	clr.l %d0
	move.l (%sp)+,%d3
	rts
	.size	fg_full_step, .-fg_full_step
	.align	2
	.type	src_at, @function
src_at:
	lea (-52,%sp),%sp
	movem.l #31996,(%sp)
	move.l 56(%sp),%a2
	move.l %a2,%a4
	sub.l #rds,%a4
	move.l %a4,%d1
	asr.l #4,%d1
	move.l sf_gen,%d0
	moveq #9,%d2
	move.l 64(%sp),%d7
	lsr.l %d2,%d7
	move.l %d1,44(%sp)
	cmp.l (%a2),%d0
	jeq .L469
.L415:
	moveq #9,%d0
	move.l 68(%sp),%d4
	lsr.l %d0,%d4
	cmp.l %d7,%d4
	jls .L470
	move.b 1175484816,%d5
	move.l %d7,%d4
	mvz.b %d5,%d5
	cmp.l #rds+32,%a2
	jcc .L446
	moveq #17,%d6
.L420:
	moveq #-64,%d1
	moveq #16,%d2
	and.l #rd_raw+63,%d1
	move.l %d1,48(%sp)
	cmp.l %a4,%d2
	jcs .L421
.L475:
	move.l 44(%sp),%d0
	move.l #8704,%d1
	clr.l (%a2)
	muls.l %d1,%d0
	add.l 48(%sp),%d0
	bset #27,%d0
	move.l %d0,%a3
	tst.l %d5
	jeq .L424
.L476:
	moveq #1,%d0
	cmp.l 60(%sp),%d0
	jcc .L424
	move.l %d4,%d1
	move.l #1073741824,%a0
	remu.l %d5,%d3:%d1
	divu.l %d5,%d1
	move.l %d1,%a5
	move.l #rds,%d1
	cmp.l pushed_at.l,%d1
	jeq .L471
.L426:
	move.b (%a0),%d0
	lea (16,%a0),%a0
	cmp.l #1074003968,%a0
	jne .L426
	move.l %d1,pushed_at
	cmp.l %d4,%d5
	jhi .L427
.L429:
	move.l 60(%sp),%d2
	move.l %d2,%d0
.L428:
	move.l %d0,-(%sp)
	jsr 1073836324
	subq.l #1,%a5
	addq.l #4,%sp
	tst.l %a5
	jeq .L466
	tst.l %d0
	jne .L428
.L466:
	move.l %d0,%d2
	move.l %d3,%d1
	moveq #1,%d0
	cmp.l %d2,%d0
	jcc .L433
	clr.l %d3
	move.l %d1,%a6
.L436:
	moveq #9,%d1
	move.l %d3,%d0
	move.l %d5,%a5
	lsl.l %d1,%d0
	move.l %d2,%d1
	subq.l #2,%d1
	move.l %d6,%a0
	sub.l %a6,%a5
	muls.l %d5,%d1
	sub.l %d3,%a0
	cmp.l %a5,%a0
	jcc .L434
	move.l %a0,%a5
.L434:
	move.l 1175484832,%a0
	add.l %a6,%a0
	move.l 1184139374,%a1
	add.l %a5,%d3
	move.l (%a1),%a1
	pea 5.w
	pea (%a3,%d0.l)
	move.l %a5,-(%sp)
	pea (%a0,%d1.l)
	jsr (%a1)
	lea (16,%sp),%sp
	cmp.l %d6,%d3
	jcs .L472
	move.l %d3,%d0
	add.l %d4,%d0
	move.l 60(%sp),%d2
	move.l %d4,8(%a2)
	move.l %d3,12(%a2)
	move.l %d2,4(%a2)
	move.l sf_gen,(%a2)
	cmp.l %d0,%d7
	jcc .L424
.L416:
	moveq #9,%d2
	moveq #16,%d0
	lsl.l %d2,%d4
	lsl.l %d2,%d3
	move.l 64(%sp),%a0
	sub.l %d4,%a0
	move.l %d3,%d1
	add.l %d4,%d1
	sub.l 64(%sp),%d1
	cmp.l %a4,%d0
	jcs .L440
.L477:
	move.l 44(%sp),%d2
	move.l #8704,%d0
	muls.l %d0,%d2
	add.l 48(%sp),%d2
	bset #27,%d2
	add.l %d2,%a0
.L439:
	movem.l (%sp),#31996
	move.l 72(%sp),%a1
	move.l %a0,%d0
	move.l %d1,(%a1)
	lea (52,%sp),%sp
	rts
.L470:
	move.l %d7,%d0
	sub.l %d4,%d0
	cmp.l #rds+32,%a2
	jcc .L473
	moveq #16,%d2
	cmp.l %d0,%d2
	jcc .L474
	moveq #-64,%d1
	moveq #17,%d6
	move.b 1175484816,%d5
	and.l #rd_raw+63,%d1
	move.l %d7,%d4
	moveq #16,%d2
	mvz.b %d5,%d5
	move.l %d1,48(%sp)
	cmp.l %a4,%d2
	jcc .L475
.L421:
	move.l 44(%sp),%d2
	move.l #4608,%d1
	move.l 48(%sp),%d0
	add.l #8192,%d0
	clr.l (%a2)
	muls.l %d1,%d2
	move.l %d2,%a3
	add.l %d0,%a3
	move.l %a3,%d2
	bset #27,%d2
	move.l %d2,%a3
	tst.l %d5
	jne .L476
.L424:
	clr.l %d1
	sub.l %a0,%a0
.L479:
	movem.l (%sp),#31996
	move.l 72(%sp),%a1
	move.l %a0,%d0
	move.l %d1,(%a1)
	lea (52,%sp),%sp
	rts
.L469:
	move.l 60(%sp),%d1
	cmp.l 4(%a2),%d1
	jne .L415
	move.l 8(%a2),%d4
	cmp.l %d4,%d7
	jcs .L415
	move.l 12(%a2),%d3
	move.l %d4,%d0
	add.l %d3,%d0
	cmp.l %d0,%d7
	jcc .L415
	moveq #-64,%d2
	moveq #16,%d0
	and.l #rd_raw+63,%d2
	move.l 64(%sp),%a0
	move.l %d2,48(%sp)
	moveq #9,%d2
	lsl.l %d2,%d4
	lsl.l %d2,%d3
	sub.l %d4,%a0
	move.l %d3,%d1
	add.l %d4,%d1
	sub.l 64(%sp),%d1
	cmp.l %a4,%d0
	jcc .L477
.L440:
	move.l 44(%sp),%d0
	move.l #4608,%d2
	muls.l %d2,%d0
	move.l 48(%sp),%d2
	add.l #8192,%d2
	add.l %d0,%d2
	bset #27,%d2
	add.l %d2,%a0
	jra .L439
.L472:
	move.l %d2,-(%sp)
	jsr 1073836324
	sub.l %a6,%a6
	addq.l #4,%sp
	move.l %d0,%d2
	moveq #1,%d0
	cmp.l %d2,%d0
	jcs .L436
	move.l 60(%sp),%d1
	move.l %d4,8(%a2)
	move.l %d3,12(%a2)
	move.l %d1,4(%a2)
	move.l sf_gen,(%a2)
	tst.l %d3
	jeq .L424
	move.l %d3,%d0
	add.l %d4,%d0
	cmp.l %d0,%d7
	jcs .L416
	jra .L424
.L473:
	moveq #8,%d1
	cmp.l %d0,%d1
	jcc .L478
	move.b 1175484816,%d5
	moveq #9,%d6
	move.l %d7,%d4
	mvz.b %d5,%d5
	jra .L420
.L446:
	moveq #9,%d6
	jra .L420
.L474:
	move.b 1175484816,%d5
	moveq #17,%d6
	mvz.b %d5,%d5
	jra .L420
.L478:
	move.b 1175484816,%d5
	moveq #9,%d6
	mvz.b %d5,%d5
	jra .L420
.L471:
	cmp.l %d4,%d5
	jls .L429
.L427:
	move.l %d3,%d1
	clr.l %d3
	move.l 60(%sp),%d2
	move.l %d1,%a6
	jra .L436
.L433:
	move.l 60(%sp),%d1
	sub.l %a0,%a0
	move.l %d4,8(%a2)
	clr.l 12(%a2)
	move.l %d1,4(%a2)
	move.l sf_gen,(%a2)
	clr.l %d1
	jra .L479
	.size	src_at, .-src_at
	.align	2
	.type	get_line, @function
get_line:
	move.l tx_at,%d0
	lea (-28,%sp),%sp
	movem.l #3132,(%sp)
	cmp.l tx_size.l,%d0
	jcc .L486
	clr.l %d4
	clr.l %d3
	lea src_at,%a2
	lea line,%a3
.L485:
	pea 24(%sp)
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l tx_clus,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	tst.l %a0
	jeq .L494
	move.b (%a0),%d2
	move.l tx_at,%d0
	addq.l #1,%d0
	move.l %d0,tx_at
	moveq #1,%d4
	moveq #10,%d5
	mvz.b %d2,%d1
	cmp.l %d1,%d5
	jeq .L487
	moveq #13,%d5
	cmp.l %d1,%d5
	jeq .L484
	cmp.l #298,%d3
	jhi .L484
	move.b %d2,(%a3,%d3.l)
	addq.l #1,%d3
.L484:
	cmp.l tx_size.l,%d0
	jcs .L485
	clr.b %d0
	move.b %d0,(%a3,%d3.l)
	move.l %d4,%d0
	movem.l (%sp),#3132
	lea (28,%sp),%sp
	rts
.L494:
	clr.b %d0
	lea tx_size,%a0
	move.l (%a0),tx_at
	move.b %d0,(%a3,%d3.l)
	move.l %d4,%d0
	movem.l (%sp),#3132
	lea (28,%sp),%sp
	rts
.L487:
	clr.b %d0
	moveq #1,%d4
	move.b %d0,(%a3,%d3.l)
	move.l %d4,%d0
	movem.l (%sp),#3132
	lea (28,%sp),%sp
	rts
.L486:
	clr.b %d0
	clr.l %d3
	lea line,%a3
	clr.l %d4
	move.b %d0,(%a3,%d3.l)
	move.l %d4,%d0
	movem.l (%sp),#3132
	lea (28,%sp),%sp
	rts
	.size	get_line, .-get_line
	.section	.rodata.str1.1,"aMS",@progbits,1
.LC0:
	.string	"region"
.LC1:
	.string	"group"
.LC2:
	.string	"master"
.LC3:
	.string	"global"
.LC4:
	.string	"default_path"
.LC5:
	.string	"sample"
.LC6:
	.string	"loop_mode"
.LC7:
	.string	"no_loop"
.LC8:
	.string	"one_shot"
.LC9:
	.string	"trigger"
.LC10:
	.string	"attack"
.LC11:
	.string	"key"
.LC12:
	.string	"lokey"
.LC13:
	.string	"hikey"
.LC14:
	.string	"pitch_keycenter"
.LC15:
	.string	"transpose"
.LC16:
	.string	"tune"
.LC17:
	.string	"volume"
.LC18:
	.string	"lovel"
.LC19:
	.string	"hivel"
.LC20:
	.string	"offset"
.LC21:
	.string	"ampeg_decay"
.LC22:
	.string	"ampeg_hold"
.LC23:
	.string	"ampeg_sustain"
.LC24:
	.string	"pitch_keytrack"
	.text
	.align	2
	.type	sfz_text, @function
sfz_text:
	clr.b %d0
	lea (-48,%sp),%sp
	moveq #-1,%d1
	movem.l #31996,(%sp)
	pea 120.w
	move.l #-3000000,%d2
	clr.l -(%sp)
	moveq #-1,%d3
	pea glo+16
	moveq #127,%d6
	move.l %d1,pv_lo
	clr.l tx_at
	clr.l gno
	clr.l gm1
	clr.l gm0
	move.l %d2,cur_vol
	clr.l %d4
	move.b %d0,dflt
	jsr memset
	pea 120.w
	clr.l -(%sp)
	pea grp+16
	move.l #100000,%a0
	move.l %d3,glo+12
	move.l %d3,glo+8
	move.l %d3,glo+4
	move.l %d3,glo
	move.l %d6,glo+24
	move.l %a0,glo+48
	jsr memset
	lea (24,%sp),%sp
	move.l %d3,grp+12
	move.l %d3,grp+8
	move.l #100000,%a1
	move.l %d3,grp+4
	move.l %d3,grp
	move.l %d6,grp+24
	move.l %a1,grp+48
	clr.l 44(%sp)
.L496:
	jsr get_line
	tst.l %d0
	jeq .L566
	lea line,%a1
	move.b (%a1),%d3
	jeq .L496
	move.b %d3,%d1
	lea line,%a0
.L500:
	move.b %d1,%d0
	move.b 1(%a0),%d1
	moveq #47,%d2
	mvs.b %d0,%d0
	cmp.l %d0,%d2
	jeq .L654
.L497:
	addq.l #1,%a0
	tst.b %d1
	jne .L500
	mvs.b %d3,%d2
	lea line,%a2
	lea same,%a4
.L565:
	moveq #32,%d0
	cmp.l %d2,%d0
	jeq .L501
	moveq #9,%d1
	cmp.l %d2,%d1
	jne .L641
.L501:
	move.b 1(%a2),%d3
	addq.l #1,%a2
	mvs.b %d3,%d2
	jra .L565
.L654:
	mvs.b %d1,%d0
	cmp.l %d0,%d2
	jne .L497
	clr.b (%a0)
	lea line,%a0
	move.b (%a0),%d3
	jeq .L496
	mvs.b %d3,%d2
	lea line,%a2
	lea same,%a4
	jra .L565
.L658:
	move.l %d5,%a0
	move.l %d5,%a2
	move.b #60,(%a0)
.L641:
	tst.b %d3
	jeq .L496
	moveq #60,%d3
	cmp.l %d2,%d3
	jeq .L503
	move.l %a2,%a3
.L504:
	move.l %a3,%a5
	moveq #-33,%d1
	move.b (%a3)+,%d0
	moveq #25,%d6
	and.l %d0,%d1
	mvs.b %d0,%d2
	move.l %d2,%a0
	lea (-48,%a0),%a0
	add.l #-65,%d1
	mvz.b %d1,%d1
	cmp.l %d1,%d6
	jcc .L504
	moveq #9,%d1
	cmp.l %a0,%d1
	jcc .L504
	moveq #95,%d3
	cmp.l %d2,%d3
	jeq .L504
	moveq #45,%d6
	cmp.l %d2,%d6
	jeq .L504
	moveq #61,%d1
	cmp.l %d2,%d1
	jeq .L516
	tst.b %d0
	jeq .L496
	move.b 1(%a5),%d3
	move.l %a3,%a2
	tst.b %d3
	jeq .L496
.L659:
	mvs.b %d3,%d2
	jra .L565
.L516:
	move.b 1(%a5),%d3
	clr.b (%a5)
	move.l %a3,%d5
	tst.b %d3
	jeq .L655
.L517:
	mvs.b %d3,%d2
	moveq #60,%d0
	cmp.l %d2,%d0
	jeq .L523
	move.l %d5,%a6
	moveq #32,%d6
	addq.l #1,%a6
	cmp.l %d2,%d6
	jeq .L519
	moveq #9,%d0
	cmp.l %d2,%d0
	jeq .L519
.L520:
	move.b (%a6),%d3
	move.l %a6,%d5
	tst.b %d3
	jne .L517
.L570:
	clr.l %d2
.L523:
	cmp.l %d5,%a3
	jcc .L571
	move.l %d5,%a0
.L525:
	mvs.b -1(%a0),%d0
	lea (-1,%a0),%a1
	moveq #32,%d6
	move.l %a0,%d1
	move.l %a1,%a0
	cmp.l %d0,%d6
	jeq .L526
	moveq #9,%d6
	cmp.l %d0,%d6
	jne .L656
.L526:
	cmp.l %a0,%a3
	jne .L525
.L518:
	clr.b (%a1)
	pea .LC4
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L657
.L527:
	tst.l 44(%sp)
	jeq .L532
	pea .LC5
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L533
	lea dflt,%a1
	move.b (%a1),%d1
	move.l 44(%sp),%a3
	lea (64,%a3),%a3
	tst.b %d1
	jeq .L534
	clr.l %d0
	move.l %a3,%a0
.L536:
	move.b %d1,(%a0)+
	addq.l #1,%d0
	move.b (%a1,%d0.l),%d1
	jeq .L535
	moveq #71,%d6
	cmp.l %d0,%d6
	jne .L536
	move.l 44(%sp),%a3
	lea (135,%a3),%a3
.L539:
	clr.b (%a3)
.L532:
	moveq #60,%d0
	cmp.l %d2,%d0
	jeq .L658
	move.l %d5,%a6
	tst.b %d3
	jne .L563
	move.b (%a6),%d3
	move.l %d5,%a2
	tst.b %d3
	jne .L659
	jra .L496
.L519:
	move.l %a6,%a0
.L521:
	move.l %a0,%d7
	moveq #-33,%d0
	move.b (%a0)+,%d1
	moveq #25,%d6
	and.l %d1,%d0
	mvs.b %d1,%d1
	move.l %d1,%a1
	lea (-48,%a1),%a1
	add.l #-65,%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d6
	jcc .L521
	moveq #9,%d0
	cmp.l %a1,%d0
	jcc .L521
	moveq #95,%d6
	cmp.l %d1,%d6
	jeq .L521
	moveq #45,%d0
	cmp.l %d1,%d0
	jeq .L521
	cmp.l %d7,%a6
	jcc .L520
	moveq #61,%d6
	cmp.l %d1,%d6
	jeq .L523
	move.b (%a6),%d3
	move.l %a6,%d5
	tst.b %d3
	jne .L517
	jra .L570
.L571:
	move.l %d5,%a1
	clr.b (%a1)
	pea .LC4
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L527
.L657:
	clr.l %d1
	lea dflt,%a1
.L528:
	move.b (%a3)+,%d0
	mvs.b %d0,%d7
	tst.b %d0
	jeq .L530
	moveq #92,%d6
	cmp.l %d7,%d6
	jeq .L660
	move.b %d0,(%a1,%d1.l)
	addq.l #1,%d1
	moveq #71,%d0
	cmp.l %d1,%d0
	jne .L528
.L530:
	clr.b %d6
	move.b %d6,(%a1,%d1.l)
	jra .L532
.L656:
	move.l %d1,%a1
	jra .L518
.L655:
	move.l %a3,%a1
	clr.l %d2
	jra .L518
.L503:
	move.b 1(%a2),%d0
	move.l %a2,%d2
	addq.l #1,%d2
	move.l %d2,%a2
	tst.b %d0
	jeq .L506
.L505:
	mvs.b %d0,%d0
	moveq #62,%d6
	cmp.l %d0,%d6
	jeq .L661
	move.b 1(%a2),%d0
	addq.l #1,%a2
	tst.b %d0
	jne .L505
.L506:
	tst.l %d4
	jne .L662
.L509:
	pea .LC0
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	move.l %d0,%d4
	tst.l %d0
	jeq .L510
.L663:
	pea 136.w
	pea grp
	pea reg
	jsr memcpy
	lea (12,%sp),%sp
	move.b (%a2),%d3
	lea reg,%a0
	move.l %a0,44(%sp)
	tst.b %d3
	jne .L659
	jra .L496
.L662:
	tst.b reg+64.l
	jeq .L509
	tst.b reg+53.l
	jne .L509
	jsr (region_end.part.0)
	pea .LC0
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	move.l %d0,%d4
	tst.l %d0
	jne .L663
.L510:
	pea .LC1
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L664
.L512:
	pea 136.w
	pea glo
	pea grp
	jsr memcpy
	lea (12,%sp),%sp
	move.b (%a2),%d3
	lea grp,%a1
	move.l %a1,44(%sp)
	tst.b %d3
	jne .L659
	jra .L496
.L661:
	clr.b (%a2)+
	tst.l %d4
	jeq .L509
	jra .L662
.L563:
	move.b 1(%a6),%d3
	lea (1,%a6),%a2
	tst.b %d3
	jne .L659
	jra .L496
.L535:
	move.w #72,%a2
	add.l %d0,%a3
	moveq #71,%d1
	sub.l %d0,%a2
	cmp.l %d0,%d1
	jeq .L539
	move.l %a3,%a1
	moveq #1,%d1
.L540:
	move.b (%a5,%d1.l),%d0
	move.l %d1,%a0
	addq.l #1,%a0
	mvs.b %d0,%d7
	tst.b %d0
	jeq .L665
.L542:
	moveq #92,%d6
	cmp.l %d7,%d6
	jeq .L666
	move.b %d0,(%a1)+
	cmp.l %a2,%a0
	jeq .L667
.L572:
	move.l %a0,%d1
	move.l %d1,%a0
	move.b (%a5,%d1.l),%d0
	addq.l #1,%a0
	mvs.b %d0,%d7
	tst.b %d0
	jne .L542
.L665:
	lea -1(%a3,%d1.l),%a3
	clr.b (%a3)
	jra .L532
.L666:
	moveq #47,%d0
	move.b %d0,(%a1)+
	cmp.l %a2,%a0
	jne .L572
.L667:
	add.l %d1,%a3
	clr.b (%a3)
	jra .L532
.L664:
	pea .LC2
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L512
	pea .LC3
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	move.l %d0,%d4
	tst.l %d0
	jne .L668
	move.b (%a2),%d3
	clr.l 44(%sp)
	tst.b %d3
	jne .L659
	jra .L496
.L660:
	moveq #47,%d0
	move.b %d0,(%a1,%d1.l)
	addq.l #1,%d1
	moveq #71,%d0
	cmp.l %d1,%d0
	jne .L528
	jra .L530
.L533:
	pea .LC6
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L543
	pea .LC7
	move.l %a3,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L669
	moveq #1,%d0
	move.l 44(%sp),%a0
	move.b %d0,52(%a0)
	jra .L532
.L543:
	pea .LC9
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L545
	pea .LC10
	move.l %a3,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	seq %d0
	move.l 44(%sp),%a1
	neg.l %d0
	move.b %d0,53(%a1)
	jra .L532
.L566:
	tst.l %d4
	jne .L670
.L567:
	movem.l (%sp),#31996
	lea (48,%sp),%sp
	jra group_end
.L545:
	pea .LC11
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L546
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,8(%a0)
	jra .L532
.L546:
	pea .LC12
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L671
	pea .LC13
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L548
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,4(%a0)
	jra .L532
.L670:
	tst.b reg+64.l
	jeq .L567
	tst.b reg+53.l
	jne .L567
	jsr (region_end.part.0)
	movem.l (%sp),#31996
	lea (48,%sp),%sp
	jra group_end
.L669:
	pea .LC8
	move.l %a3,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	sne %d0
	move.l 44(%sp),%a0
	neg.l %d0
	move.b %d0,52(%a0)
	jra .L532
.L534:
	move.w #72,%a2
	move.l %a3,%a1
	moveq #1,%d1
	jra .L540
.L671:
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,(%a0)
	jra .L532
.L548:
	pea .LC14
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L672
	pea .LC15
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L550
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,16(%a0)
	jra .L532
.L668:
	pea 120.w
	move.l #glo,%d2
	clr.l -(%sp)
	move.l #100000,%d3
	pea glo+16
	jsr memset
	pea 136.w
	move.l %d2,-(%sp)
	pea grp
	moveq #-1,%d0
	moveq #127,%d1
	move.l %d3,glo+48
	move.l %d0,glo+12
	move.l %d0,glo+8
	move.l %d0,glo+4
	move.l %d0,glo
	move.l %d1,glo+24
	jsr memcpy
	lea (24,%sp),%sp
	clr.l %d4
	move.l %d2,44(%sp)
	move.b (%a2),%d3
	jne .L659
	jra .L496
.L672:
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,12(%a0)
	jra .L532
.L550:
	pea .LC16
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L551
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	move.l 44(%sp),%a1
	move.l %d0,36(%a1)
	jra .L532
.L551:
	pea .LC17
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L552
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	move.l 44(%sp),%a0
	move.l %d0,32(%a0)
	jra .L532
.L552:
	pea .LC18
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L553
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,20(%a0)
	jra .L532
.L553:
	pea .LC19
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L554
	move.l %a3,-(%sp)
	move.l #1000,%d6
	jsr milli
	addq.l #4,%sp
	divs.l %d6,%d0
	move.l 44(%sp),%a0
	move.l %d0,24(%a0)
	jra .L532
.L554:
	pea .LC20
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L555
	move.l %a3,-(%sp)
	jsr integer
	addq.l #4,%sp
	move.l 44(%sp),%a1
	move.l %d0,28(%a1)
	jra .L532
.L555:
	pea .LC21
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L556
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	cmp.l #400000,%d0
	jle .L557
	move.l #400000,%d0
.L557:
	move.l 44(%sp),%a0
	move.l %d0,44(%a0)
	jra .L532
.L556:
	pea .LC22
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L558
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	cmp.l #400000,%d0
	jle .L559
	move.l #400000,%d0
.L559:
	move.l 44(%sp),%a1
	move.l %d0,40(%a1)
	jra .L532
.L558:
	pea .LC23
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L560
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	move.l 44(%sp),%a0
	move.l %d0,48(%a0)
	jra .L532
.L560:
	pea .LC24
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L532
	move.l %a3,-(%sp)
	jsr milli
	addq.l #4,%sp
	tst.l %d0
	seq %d0
	move.l 44(%sp),%a1
	neg.l %d0
	move.b %d0,55(%a1)
	jra .L532
	.size	sfz_text, .-sfz_text
	.section	.rodata.str1.1
.LC25:
	.string	"MS\001"
	.text
	.align	2
	.type	multi_assign, @function
multi_assign:
	lea (-44,%sp),%sp
	movem.l #31996,(%sp)
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	move.l 48(%sp),%a2
	move.l 52(%sp),%a6
	cmp.l #133169151,%d0
	jhi .L702
	moveq #7,%d0
	cmp.l %a6,%d0
	jcs .L702
	move.l (%a0),%d0
	add.l #585088,%d0
	cmp.l %a2,%d0
	jeq .L703
	move.l (%a0),%d0
	add.l #591410,%d0
	cmp.l %a2,%d0
	jeq .L704
	move.l (%a0),%d0
	add.l #597732,%d0
	cmp.l %a2,%d0
	jeq .L705
	move.l (%a0),%d1
	moveq #-1,%d0
	add.l #604054,%d1
	moveq #3,%d5
	cmp.l %a2,%d1
	jeq .L676
	movem.l (%sp),#31996
	lea (44,%sp),%sp
	rts
.L704:
	moveq #1,%d5
.L676:
	move.l #6322,%d3
	muls.l %d5,%d3
	add.l #269110990,%d3
.L675:
	moveq #30,%d1
	move.l %a6,%d2
	muls.l %d2,%d1
	move.l %a6,-(%sp)
	move.l %a2,-(%sp)
	move.l %d1,%a3
	jsr ours
	move.l %d0,%d6
	jsr pool_ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L677
	mvz.b pool_part,%d1
	move.l #6322,%d4
	move.l 1187521622,%d0
	add.l #585088,%d0
	muls.l %d4,%d1
	add.l %d1,%d0
	cmp.l %a2,%d0
	jeq .L733
.L677:
	tst.l 56(%sp)
	jne .L680
	tst.l %d6
	jeq .L683
.L690:
	clr.l %d1
.L682:
	move.l %d1,%a1
	moveq #5,%d4
	lea 42(%a3,%d1.l),%a0
	add.l #1074606202,%a1
	cmp.l %d1,%d4
	jcc .L691
	move.l %d1,%d2
	moveq #6,%d4
	remu.l %d4,%d0:%d2
	move.b (%a1),%d2
	move.l %d3,%a0
	addq.l #1,%d1
	add.l %a3,%d0
	add.l #474,%d0
	add.l %d0,%a0
	add.l %a2,%d0
	move.b %d2,(%a0)
	move.l %d0,%a0
	moveq #12,%d0
	move.b %d2,(%a0)
	cmp.l %d1,%d0
	jne .L682
.L693:
	clr.l %d0
.L685:
	move.l 56(%sp),%d2
	add.l %a3,%d3
	lea (%a2,%a3.l),%a4
	clr.l %d1
	move.l %d3,%d7
	add.l #60,%d7
	or.l %d0,%d2
	lea (60,%a4),%a3
	lea .LC25,%a5
.L695:
	tst.l %d2
	jne .L734
	clr.b %d0
.L694:
	lea (%a3,%d1.l),%a1
	moveq #3,%d4
	move.b %d0,(%a1)
	move.l %d7,%a0
	add.l %d1,%a0
	move.b %d0,(%a0)
	addq.l #1,%d1
	cmp.l %d1,%d4
	jne .L695
	tst.l %d2
	jne .L696
	tst.l %d6
	jeq .L683
.L711:
	moveq #63,%d1
.L697:
	moveq #65,%d0
	cmp.l %d1,%d0
	jeq .L735
.L699:
	move.l %d3,%a1
	add.l %d1,%a1
	lea (%a4,%d1.l),%a0
	moveq #67,%d2
	clr.b (%a1)
	clr.b (%a0)
	addq.l #1,%d1
	cmp.l %d1,%d2
	jne .L697
	tst.l 56(%sp)
	jeq .L683
	tst.l %d6
	jne .L683
	lea 34(%a2,%a6.l),%a0
	move.b (%a0),%d0
	jne .L683
	move.b 269161679,%d0
	moveq #3,%d4
	and.l %d4,%d0
	cmp.l %d0,%d5
	jeq .L736
.L683:
	clr.l %d0
.L737:
	movem.l (%sp),#31996
	lea (44,%sp),%sp
	rts
.L702:
	movem.l (%sp),#31996
	moveq #-1,%d0
	lea (44,%sp),%sp
	rts
.L680:
	tst.l %d6
	jne .L693
	clr.l %d0
	lea ours12,%a1
	clr.l %d1
.L689:
	lea 42(%a3,%d1.l),%a0
	moveq #5,%d2
	cmp.l %d1,%d2
	jcc .L687
	move.l %d1,%d7
	moveq #6,%d4
	remu.l %d4,%d2:%d7
	move.b (%a1)+,%d7
	addq.l #1,%d1
	lea (%a3,%d2.l),%a0
	moveq #12,%d2
	lea (474,%a0),%a0
	lea (%a0,%d3.l),%a4
	add.l %a2,%a0
	move.b %d7,(%a4)
	move.b %d7,(%a0)
	cmp.l %d1,%d2
	jne .L689
	tst.l 56(%sp)
	jne .L685
	tst.l %d0
	jeq .L690
.L686:
	move.l 56(%sp),%d2
	add.l %a3,%d3
	moveq #1,%d0
	clr.l %d1
	lea (%a2,%a3.l),%a4
	move.l %d3,%d7
	add.l #60,%d7
	or.l %d0,%d2
	lea (60,%a4),%a3
	lea .LC25,%a5
	jra .L695
.L696:
	tst.l %d6
	jeq .L711
	clr.l %d0
	jra .L737
.L734:
	move.b (%a5,%d1.l),%d0
	jra .L694
.L735:
	moveq #66,%d1
	jra .L699
.L733:
	mvz.b pool_track,%d0
	cmp.l %d0,%a6
	jne .L677
	tst.l %d6
	jne .L686
	moveq #1,%d0
	clr.l %d1
	lea ours12,%a1
	jra .L689
.L687:
	move.b (%a1)+,%d2
	lea (%a0,%d3.l),%a4
	add.l %a2,%a0
	addq.l #1,%d1
	move.b %d2,(%a4)
	move.b %d2,(%a0)
	jra .L689
.L691:
	move.b (%a1),%d0
	lea (%a0,%d3.l),%a1
	add.l %a2,%a0
	addq.l #1,%d1
	move.b %d0,(%a1)
	move.b %d0,(%a0)
	jra .L682
.L736:
	move.b -2147483627,%d0
	jne .L683
	move.b 269161678,%d0
	move.l %a6,-(%sp)
	move.l %d5,-(%sp)
	mvz.b %d0,%d0
	move.l %d0,-(%sp)
	jsr 1073749784
	lea (12,%sp),%sp
	clr.l %d0
	jra .L737
.L703:
	move.l #269110990,%d3
	clr.l %d5
	jra .L675
.L705:
	moveq #2,%d5
	move.l #6322,%d3
	muls.l %d5,%d3
	add.l #269110990,%d3
	jra .L675
	.size	multi_assign, .-multi_assign
	.align	2
	.type	voice_text, @function
voice_text:
	lea (-20,%sp),%sp
	movem.l #7180,(%sp)
	move.l #269161676,%a3
	move.l #1187521622,%a4
	move.l 24(%sp),%a2
	move.b (%a3),%d3
	move.b 269161679,%d1
	move.l (%a4),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L739
.L745:
	moveq #49,%d1
	move.b (%a3),%d0
	move.l %a2,%a0
	move.b %d1,(%a0)+
.L744:
	clr.b (%a0)
	movem.l (%sp),#7180
	lea (20,%sp),%sp
	rts
.L739:
	moveq #3,%d0
	moveq #7,%d2
	and.l %d0,%d1
	and.l %d2,%d3
	move.l #6322,%d2
	move.l (%a4),%a0
	add.l #585088,%a0
	muls.l %d1,%d2
	move.l %d3,-(%sp)
	pea (%a0,%d2.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L745
	mulu.w #30,%d3
	move.l (%a4),%a0
	add.l #585088,%a0
	add.l %d2,%a0
	lea 64(%a0,%d3.l),%a0
	moveq #7,%d3
	move.b (%a0),%d1
	move.b (%a3),%d0
	mvz.b %d1,%d2
	and.l %d3,%d0
	moveq #64,%d3
	cmp.l %d2,%d3
	jcc .L743
	moveq #3,%d2
	add.l #49,%d0
	and.l %d2,%d1
	move.b #84,(%a2)
	lea (2,%a2),%a0
	sub.l %d1,%d0
	move.b %d0,1(%a2)
	clr.b (%a0)
	movem.l (%sp),#7180
	lea (20,%sp),%sp
	rts
.L743:
	moveq #3,%d3
	and.l %d3,%d1
	move.l %a2,%a0
	add.l #49,%d1
	move.b %d1,(%a0)+
	jra .L744
	.size	voice_text, .-voice_text
	.align	2
	.type	voices_of, @function
voices_of:
	lea (-20,%sp),%sp
	movem.l #3100,(%sp)
	move.l 28(%sp),%d2
	move.l 24(%sp),%a2
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L754
	moveq #30,%d1
	moveq #2,%d4
	muls.l %d2,%d1
	lea 64(%a2,%d1.l),%a0
	move.b (%a0),%d3
	move.l %d3,%d0
	subq.l #1,%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d4
	jcs .L754
	move.l %d2,%d0
	moveq #7,%d4
	addq.l #1,%d0
	cmp.l %d0,%d4
	jcs .L754
	lea 94(%a2,%d1.l),%a0
	lea 34(%a2,%d2.l),%a3
	mvz.b %d3,%d3
	moveq #8,%d4
	moveq #1,%d0
	sub.l %d2,%d4
.L750:
	lea (%a3,%d0.l),%a1
	move.b (%a1),%d1
	lea (-4,%a0),%a2
	tst.b %d1
	jne .L748
	move.b (%a2),%d1
	moveq #77,%d2
	mvz.b %d1,%d1
	cmp.l %d1,%d2
	jne .L748
	move.b -3(%a0),%d1
	moveq #83,%d2
	mvz.b %d1,%d1
	cmp.l %d1,%d2
	jeq .L759
.L748:
	movem.l (%sp),#3100
	lea (20,%sp),%sp
	rts
.L754:
	movem.l (%sp),#3100
	moveq #1,%d0
	lea (20,%sp),%sp
	rts
.L759:
	move.b -2(%a0),%d1
	mvz.b %d1,%d1
	subq.l #1,%d1
	tst.l %d1
	jne .L748
	move.b (%a0),%d2
	moveq #64,%d1
	or.l %d0,%d1
	mvz.b %d2,%d2
	cmp.l %d2,%d1
	jne .L748
	addq.l #1,%d0
	lea (30,%a0),%a0
	cmp.l %d3,%d0
	jhi .L748
	cmp.l %d0,%d4
	jne .L750
	movem.l (%sp),#3100
	lea (20,%sp),%sp
	rts
	.size	voices_of, .-voices_of
	.section	.rodata.str1.1
.LC26:
	.string	"VOIC"
.LC27:
	.string	"VEL"
.LC28:
	.string	"VIB"
.LC29:
	.string	"SPD"
	.text
	.align	2
	.type	multi_page_any, @function
multi_page_any:
	lea (-20,%sp),%sp
	movem.l #1084,(%sp)
	move.l #1297435732,%d0
	cmp.l page_built.l,%d0
	jeq .L761
	lea page,%a0
	move.l #1074606052,%d1
	sub.l %a0,%d1
.L762:
	lea (%a0,%d1.l),%a1
	move.b (%a1),%d0
	move.b %d0,(%a0)+
	cmp.l #page+458,%a0
	jne .L762
	move.l #no_step,%d1
	moveq #24,%d5
	move.l %d1,%d4
	lsr.l %d5,%d4
	clr.w %d5
	move.l %d1,%d2
	move.l #1296847872,%a0
	clr.w %d2
	swap %d2
	move.l %d1,%d3
	lsr.l #8,%d3
	move.l %a0,page+60
	move.l #1414070272,%a0
	lea page+84,%a2
	moveq #1,%d0
	move.l %a0,page+68
	clr.l page+72
	lea page+358,%a1
	move.l %a2,%a0
	move.w %d5,page+76
	move.l #5068108,%d5
	move.l %d5,page+64
	move.l #ptch_step,%d5
	move.l %d5,page+354
.L763:
	clr.w %d5
	clr.l (%a0)
	move.w %d5,4(%a0)
	moveq #3,%d5
	cmp.l %d0,%d5
	jcc .L813
	addq.l #1,%d0
	addq.l #6,%a0
	addq.l #4,%a1
	moveq #12,%d5
	cmp.l %d0,%d5
	jne .L763
	lea .LC27,%a0
	clr.l %d0
.L768:
	move.b (%a0)+,%d1
	move.l %d0,%a1
	addq.l #1,%d0
	tst.b %d1
	jeq .L814
	move.b %d1,(%a2)+
	moveq #5,%d1
	cmp.l %d0,%d1
	jne .L768
	moveq #6,%d1
	moveq #4,%d5
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+84,%a0
	cmp.l %d1,%d5
	jls .L815
.L769:
	moveq #2,%d0
	cmp.l %d1,%d0
	jls .L816
.L770:
	tst.l %d1
	jne .L817
.L771:
	moveq #127,%d1
	move.l #128,%d5
	clr.l %d0
	lea vel_text,%a0
	move.l %d5,page+214
	move.l #vel_step,%d5
	move.l %a0,page+262
	clr.l page+166
	move.l %d5,page+358
	lea .LC26,%a0
	lea page+90,%a1
	move.b %d1,page+151
	move.l #vel_draw,%d1
	move.l %d1,page+310
.L772:
	move.b (%a0)+,%d1
	move.l %d0,%d2
	addq.l #1,%d0
	tst.b %d1
	jeq .L818
	move.b %d1,(%a1)+
	moveq #5,%d1
	cmp.l %d0,%d1
	jne .L772
	moveq #6,%d1
	moveq #4,%d5
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+90,%a0
	cmp.l %d1,%d5
	jls .L819
.L775:
	moveq #2,%d0
	cmp.l %d1,%d0
	jls .L820
.L776:
	tst.l %d1
	jne .L821
.L777:
	clr.b %d1
	moveq #4,%d5
	clr.l %d0
	lea voice_text,%a0
	move.l %d5,page+218
	move.l #voice_step,%d5
	move.l %a0,page+266
	clr.l page+170
	move.l %d5,page+362
	lea .LC28,%a0
	lea page+102,%a1
	move.b %d1,page+152
	move.l #voice_draw,%d1
	move.l %d1,page+314
.L778:
	move.b (%a0)+,%d1
	move.l %d0,%d2
	addq.l #1,%d0
	tst.b %d1
	jeq .L822
	move.b %d1,(%a1)+
	moveq #5,%d1
	cmp.l %d0,%d1
	jne .L778
	moveq #6,%d1
	moveq #4,%d5
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+102,%a0
	cmp.l %d1,%d5
	jls .L823
.L781:
	moveq #2,%d0
	cmp.l %d1,%d0
	jls .L824
.L782:
	tst.l %d1
	jne .L825
.L783:
	clr.b %d1
	move.l #128,%d5
	clr.l %d0
	clr.l page+178
	move.l %d5,page+226
	clr.l page+274
	clr.l page+322
	lea .LC29,%a0
	lea page+108,%a1
	move.b %d1,page+154
.L784:
	move.b (%a0)+,%d1
	move.l %d0,%d2
	addq.l #1,%d0
	tst.b %d1
	jeq .L826
	move.b %d1,(%a1)+
	moveq #5,%d1
	cmp.l %d0,%d1
	jne .L784
	moveq #6,%d1
	moveq #4,%d5
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+108,%a0
	cmp.l %d1,%d5
	jls .L827
.L787:
	moveq #2,%d0
	cmp.l %d1,%d0
	jls .L828
.L788:
	tst.l %d1
	jne .L829
.L789:
	move.w #273,%d5
	moveq #79,%d1
	move.w #128,%a0
	move.l #fg_full_step,%d0
	move.l %d0,page+370
	move.l %d0,page+374
	moveq #17,%d0
	clr.l page+182
	move.l %a0,page+230
	clr.l page+278
	clr.l page+326
	move.l %d0,page+452
	move.w %d5,page+456
	move.b %d1,page+155
	move.l #1297435732,%d1
	move.l %d1,page_built
.L761:
	movem.l (%sp),#1084
	move.l #page+56,%d0
	lea (20,%sp),%sp
	rts
.L813:
	move.b %d4,(%a1)
	move.b %d2,1(%a1)
	move.b %d3,2(%a1)
	move.b %d1,3(%a1)
	addq.l #1,%d0
	addq.l #6,%a0
	addq.l #4,%a1
	jra .L763
.L829:
	moveq #79,%d1
	clr.b (%a0)
	move.w #273,%d5
	move.w #128,%a0
	move.l #fg_full_step,%d0
	move.b %d1,page+155
	move.l %d0,page+370
	move.l #1297435732,%d1
	move.l %d0,page+374
	moveq #17,%d0
	move.w %d5,page+456
	clr.l page+182
	move.l %a0,page+230
	clr.l page+278
	clr.l page+326
	move.l %d0,page+452
	move.l %d1,page_built
	jra .L761
.L828:
	clr.w (%a0)+
	subq.l #2,%d1
	tst.l %d1
	jeq .L789
	jra .L829
.L827:
	clr.l (%a0)+
	moveq #2,%d0
	subq.l #4,%d1
	cmp.l %d1,%d0
	jhi .L788
	jra .L828
.L825:
	clr.b %d1
	clr.b (%a0)
	move.l #128,%d5
	clr.l %d0
	lea .LC29,%a0
	lea page+108,%a1
	move.b %d1,page+154
	clr.l page+178
	move.l %d5,page+226
	clr.l page+274
	clr.l page+322
	jra .L784
.L824:
	clr.w (%a0)+
	subq.l #2,%d1
	tst.l %d1
	jeq .L783
	jra .L825
.L823:
	clr.l (%a0)+
	moveq #2,%d0
	subq.l #4,%d1
	cmp.l %d1,%d0
	jhi .L782
	jra .L824
.L821:
	clr.b %d1
	clr.b (%a0)
	moveq #4,%d5
	clr.l %d0
	lea voice_text,%a0
	lea page+102,%a1
	move.b %d1,page+152
	move.l %d5,page+218
	move.l #voice_draw,%d1
	move.l %a0,page+266
	move.l #voice_step,%d5
	clr.l page+170
	move.l %d1,page+314
	move.l %d5,page+362
	lea .LC28,%a0
	jra .L778
.L820:
	clr.w (%a0)+
	subq.l #2,%d1
	tst.l %d1
	jeq .L777
	jra .L821
.L819:
	clr.l (%a0)+
	moveq #2,%d0
	subq.l #4,%d1
	cmp.l %d1,%d0
	jhi .L776
	jra .L820
.L817:
	moveq #127,%d1
	clr.b (%a0)
	move.l #128,%d5
	clr.l %d0
	lea vel_text,%a0
	lea page+90,%a1
	move.b %d1,page+151
	move.l %d5,page+214
	move.l #vel_draw,%d1
	move.l %a0,page+262
	move.l #vel_step,%d5
	clr.l page+166
	move.l %d1,page+310
	move.l %d5,page+358
	lea .LC26,%a0
	jra .L772
.L816:
	clr.w (%a0)+
	subq.l #2,%d1
	tst.l %d1
	jeq .L771
	jra .L817
.L815:
	clr.l (%a0)+
	moveq #2,%d0
	subq.l #4,%d1
	cmp.l %d1,%d0
	jhi .L770
	jra .L816
.L818:
	moveq #6,%d1
	moveq #4,%d5
	move.l %d2,%d0
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+90,%a0
	cmp.l %d1,%d5
	jhi .L775
	jra .L819
.L822:
	moveq #6,%d1
	moveq #4,%d5
	move.l %d2,%d0
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+102,%a0
	cmp.l %d1,%d5
	jhi .L781
	jra .L823
.L826:
	moveq #6,%d1
	moveq #4,%d5
	move.l %d2,%d0
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+108,%a0
	cmp.l %d1,%d5
	jhi .L787
	jra .L827
.L814:
	moveq #6,%d1
	moveq #4,%d5
	move.l %a1,%d0
	move.l %d0,%a0
	sub.l %d0,%d1
	add.l #page+84,%a0
	cmp.l %d1,%d5
	jhi .L769
	jra .L815
	.size	multi_page_any, .-multi_page_any
	.align	2
	.type	multi_page, @function
multi_page:
	jra multi_page_any
	.size	multi_page, .-multi_page
	.align	2
	.type	multi_setup_page, @function
multi_setup_page:
	jra multi_page_any
	.size	multi_setup_page, .-multi_setup_page
	.align	2
	.type	vel_step, @function
vel_step:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	move.b 269161676,%d2
	move.b 269161679,%d4
	tst.l 44(%sp)
	jeq .L836
	move.l #1187521622,%a2
	move.l (%a2),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L851
.L836:
	movem.l (%sp),#7420
	move.l 48(%sp),%d0
	lea (36,%sp),%sp
	rts
.L851:
	moveq #3,%d0
	and.l %d0,%d4
	moveq #7,%d0
	and.l %d0,%d2
	move.l #6322,%d5
	move.l (%a2),%a0
	add.l #585088,%a0
	lea ours,%a3
	muls.l %d4,%d5
	move.l %d2,-(%sp)
	pea (%a0,%d5.l)
	jsr (%a3)
	addq.l #8,%sp
	tst.l %d0
	jeq .L836
	move.l (%a2),%d3
	add.l #585088,%d3
	jsr vel_now
	move.l 44(%sp),%d6
	add.l %d5,%d3
	add.l %d0,%d6
	cmp.l #128,%d6
	jlt .L838
	moveq #127,%d6
.L839:
	move.w %d2,%d0
	move.l %d3,%a2
	move.l %d5,%a4
	lea (714,%a2),%a2
	add.l #269111056,%a4
	clr.l %d2
	mulu.w #5,%d0
	move.l %d0,%a0
	lea (714,%a0),%a0
	add.l %d3,%a0
	move.b (%a0),%d7
	mvz.b %d7,%d7
.L841:
	move.l %d2,-(%sp)
	move.l %d3,-(%sp)
	jsr (%a3)
	addq.l #8,%sp
	tst.l %d0
	jeq .L840
	move.b (%a2),%d1
	mvz.b %d1,%d1
	cmp.l %d7,%d1
	jeq .L852
.L840:
	addq.l #1,%d2
	lea (30,%a4),%a4
	addq.l #5,%a2
	moveq #8,%d0
	cmp.l %d2,%d0
	jne .L841
	move.l 1187521622,%d1
	moveq #1,%d0
	move.l %d1,%a1
	add.l #610376,%a1
	move.b (%a1),%d2
	lsl.l %d4,%d0
	move.l #269161566,%a0
	add.l #635698,%d1
	or.l %d0,%d2
	move.b %d2,(%a1)
	move.b (%a0),%d2
	or.l %d2,%d0
	move.b %d0,(%a0)
	move.l %d1,%a0
	moveq #1,%d0
	move.l %d0,(%a0)
	moveq #1,%d0
	move.l %d0,269452696
	jsr 1073905152
	movem.l (%sp),#7420
	move.l 48(%sp),%d0
	lea (36,%sp),%sp
	rts
.L852:
	moveq #30,%d0
	muls.l %d2,%d0
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d5,%a0
	lea 66(%a0,%d0.l),%a0
	move.b %d6,(%a0)
	move.b %d6,(%a4)
	jra .L840
.L838:
	tst.l %d6
	jgt .L839
	move.w %d2,%d0
	move.l %d3,%a2
	move.l %d5,%a4
	moveq #1,%d6
	add.l #269111056,%a4
	lea (714,%a2),%a2
	clr.l %d2
	mulu.w #5,%d0
	move.l %d0,%a0
	lea (714,%a0),%a0
	add.l %d3,%a0
	move.b (%a0),%d7
	mvz.b %d7,%d7
	jra .L841
	.size	vel_step, .-vel_step
	.align	2
	.type	voice_step, @function
voice_step:
	lea (-32,%sp),%sp
	movem.l #7292,(%sp)
	move.b 269161676,%d2
	move.b 269161679,%d3
	tst.l 40(%sp)
	jeq .L855
	move.l #1187521622,%a2
	move.l (%a2),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L872
.L855:
	movem.l (%sp),#7292
	move.l 44(%sp),%d0
	lea (32,%sp),%sp
	rts
.L872:
	moveq #3,%d0
	moveq #7,%d1
	and.l %d0,%d3
	and.l %d1,%d2
	move.l #6322,%d4
	move.l (%a2),%a0
	add.l #585088,%a0
	muls.l %d3,%d4
	move.l %d2,-(%sp)
	pea (%a0,%d4.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L855
	move.w %d2,%d0
	move.l (%a2),%a0
	add.l #585088,%a0
	add.l %d4,%a0
	mulu.w #30,%d0
	add.l #64,%d0
	add.l %d0,%a0
	move.b (%a0),%d5
	move.b -2147483596,%d1
	mvz.b %d5,%d5
	tst.b %d1
	jeq .L873
	moveq #3,%d1
	cmp.l %d5,%d1
	jlt .L855
	moveq #6,%d1
	moveq #7,%d6
	sub.l %d2,%d1
	cmp.l %d2,%d6
	jeq .L855
.L858:
	moveq #3,%d6
	cmp.l %d1,%d6
	jge .L859
	moveq #3,%d1
.L859:
	move.l %d5,%a0
	tst.l 40(%sp)
	jle .L860
	addq.l #1,%a0
.L861:
	cmp.l %d1,%a0
	jge .L862
	move.l %a0,%d1
.L862:
	moveq #24,%d5
	clr.b %d6
	move.l #1187521622,%a3
	move.l (%a3),%a0
	add.l #585088,%a0
	lea want,%a4
	add.l %d4,%a0
	move.b %d1,(%a4,%d2.l)
	lea settle,%a4
	add.l %d0,%a0
	move.l %d4,%a2
	add.l #269110990,%a2
	move.b %d1,(%a0)
	add.l %d0,%a2
	move.b %d5,(%a4,%d2.l)
	lea broken,%a4
	move.b %d1,(%a2)
	move.b %d6,(%a4,%d2.l)
	moveq #1,%d2
	lsl.l %d3,%d2
	move.l #269161566,%a1
	move.l (%a3),%d0
	move.l %d0,%a0
	add.l #610376,%a0
	move.b (%a0),%d1
	add.l #635698,%d0
	or.l %d2,%d1
	move.b %d1,(%a0)
	move.l %d0,%a0
	moveq #1,%d0
	move.b (%a1),%d1
	or.l %d1,%d2
	move.b %d2,(%a1)
	move.l %d0,(%a0)
	moveq #1,%d0
	move.l %d0,269452696
	jsr 1073905152
	movem.l (%sp),#7292
	move.l 44(%sp),%d0
	lea (32,%sp),%sp
	rts
.L873:
	moveq #3,%d6
	cmp.l %d5,%d6
	jlt .L855
	moveq #7,%d1
	sub.l %d2,%d1
	jra .L858
.L860:
	subq.l #1,%a0
	tst.l %d5
	jne .L861
	sub.l %a0,%a0
	jra .L861
	.size	voice_step, .-voice_step
	.section	.rodata.str1.1
.LC30:
	.string	"SFZ"
.LC31:
	.string	"ELMULTI"
	.text
	.align	2
	.type	multi_ui_tick, @function
multi_ui_tick:
	move.l 1175351520,%d0
	lea (-204,%sp),%sp
	movem.l #31996,(%sp)
	tst.l %d0
	jne .L875
	move.b %d0,win_seen
	tst.b adopted.l
	jeq .L877
	move.b %d0,adopted
	move.b %d0,pool_direct
.L878:
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L887
	move.l (%a0),%d0
	cmp.l poly_bank.l,%d0
	jeq .L886
	clr.b %d1
	move.l (%a0),%d0
	clr.l broken
	clr.l broken+4
	move.l %d0,poly_bank
	clr.l settle
	clr.l settle+4
	move.b %d1,mutes_known
.L887:
	move.b (rest.9),%d0
	jne .L1115
	move.b at.10,%d2
	moveq #127,%d3
	moveq #3,%d4
	addq.l #1,%d2
	and.l %d3,%d2
	mvz.b %d2,%d0
	move.b %d2,at.10
	move.w %d0,%d1
	mulu.w #44,%d1
	move.l %d1,%a0
	add.l #1187580544,%a0
	move.l (%a0),%a0
	cmp.l %a0,%d4
	jeq .L1116
.L998:
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L874
	move.b 269161679,%d0
	moveq #3,%d1
	clr.l %d2
	move.l #6322,%d3
	clr.l %d4
	move.l (%a0),%d5
	add.l #585088,%d5
	lea ours,%a0
	move.l %a0,%a4
	and.l %d1,%d0
	muls.l %d3,%d0
	add.l %d0,%d5
	move.l %d5,%a3
	move.l %d5,%a2
	lea (66,%a3),%a3
	lea (714,%a2),%a2
.L1013:
	move.l %d4,-(%sp)
	move.l %d5,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L1117
.L1005:
	addq.l #1,%d4
	lea (30,%a3),%a3
	addq.l #5,%a2
	moveq #8,%d6
	cmp.l %d4,%d6
	jne .L1013
.L874:
	movem.l (%sp),#31996
	lea (204,%sp),%sp
	rts
.L875:
	move.b 269161676,%d2
	tst.b win_seen.l
	jne .L879
	moveq #1,%d1
	move.b %d2,win_track
	move.b %d1,win_seen
.L877:
	tst.b pool_direct.l
	jeq .L878
.L1123:
	jsr pool_ours
	tst.l %d0
	jne .L878
	clr.b %d7
	move.b %d7,pool_direct
	jra .L878
.L1117:
	move.b (%a2),%d6
	mvz.b %d6,%d3
	tst.l %d2
	jeq .L1006
	lea (196,%sp),%a0
	clr.l %d0
.L1007:
	mvz.b (%a0)+,%d1
	cmp.l %d3,%d1
	jeq .L1118
	addq.l #1,%d0
	cmp.l %d0,%d2
	jne .L1007
.L1006:
	lea (196,%sp),%a0
	move.b %d6,(%a0,%d2.l)
	addq.l #1,%d2
	cmp.l #128,%d3
	jcc .L1005
	lea sf_on,%a0
	tst.b (%a0,%d3.l)
	jeq .L1005
	lea sf_layers,%a0
	tst.b (%a0,%d3.l)
	jeq .L1005
	move.b (%a3),%d1
	lea sf_vel,%a0
	moveq #126,%d7
	move.b (%a0,%d3.l),%d0
	mvz.b %d1,%d1
	move.l %d1,%a1
	subq.l #1,%a1
	cmp.l %a1,%d7
	jcc .L1009
	tst.b %d0
	jeq .L1005
	mvz.b %d0,%d0
	moveq #127,%d1
.L1010:
	cmp.l %d0,%d1
	jeq .L1005
	move.l %d3,%d0
	lsl.l #8,%d0
	mvz.w (last.7),%d2
	move.l %d0,%d4
	or.l %d1,%d4
	cmp.l %d4,%d2
	jeq .L1011
	move.w %d4,(last.7)
	clr.b %d0
	movem.l (%sp),#31996
	move.b %d0,(still.8)
	lea (204,%sp),%sp
	rts
.L886:
	clr.l 108(%sp)
	moveq #3,%d3
	move.b 269161679,%d2
	move.b scene_turn,%d0
	moveq #15,%d4
	move.l #6322,%d6
	move.l (%a0),%d1
	add.l #585088,%d1
	lea broken,%a0
	lea saved-1509,%a1
	move.l %a0,76(%sp)
	move.l %a1,116(%sp)
	lea ours,%a0
	and.l %d2,%d3
	addq.l #1,%d0
	move.l %d1,%a1
	and.l %d4,%d0
	move.l %a0,136(%sp)
	lea ms_oct,%a2
	clr.l 92(%sp)
	clr.l 72(%sp)
	lea saved,%a6
	clr.l 64(%sp)
	move.l %d3,%d7
	muls.l %d6,%d7
	move.l %a2,112(%sp)
	move.l %d3,148(%sp)
	move.b %d0,scene_turn
	add.l %d7,%a1
	move.l %a1,132(%sp)
	move.l %d7,%a0
	add.l #269111011,%a0
	lea (64,%a1),%a1
	move.l %a0,120(%sp)
	move.l %d7,100(%sp)
	move.l %a1,172(%sp)
.L982:
	move.l 64(%sp),-(%sp)
	move.l 136(%sp),-(%sp)
	move.l 144(%sp),%a2
	jsr (%a2)
	addq.l #8,%sp
	tst.l %d0
	jeq .L888
	move.l 172(%sp),%a0
	add.l 72(%sp),%a0
	move.b (%a0),%d3
	mvz.b %d3,%d1
	move.l %d1,48(%sp)
	tst.b %d3
	jeq .L888
	move.l 72(%sp),%a0
	moveq #2,%d0
	move.l 48(%sp),%d1
	add.l #-65,%d1
	lea (64,%a0),%a0
	move.l %a0,140(%sp)
	cmp.l %d1,%d0
	jcc .L1119
	moveq #3,%d0
	cmp.l 48(%sp),%d0
	jcs .L1105
	lea settle,%a2
	move.l 64(%sp),%d1
	move.b (%a2,%d1.l),%d0
	jeq .L1120
	move.l 64(%sp),%a2
	lea want,%a1
	mvz.b (%a1,%a2.l),%d1
	cmp.l 48(%sp),%d1
	jeq .L1121
	clr.b %d4
	move.l 64(%sp),%a1
	lea settle,%a0
	lea (637,%a6),%a2
	move.l %a2,104(%sp)
	move.b %d4,(%a0,%a1.l)
	addq.l #1,%a1
	move.l %a1,84(%sp)
.L890:
	move.l 84(%sp),%d3
	moveq #30,%d4
	move.l #605,%d6
	moveq #24,%d0
	move.l 104(%sp),%a6
	move.l %d3,64(%sp)
	addq.l #1,76(%sp)
	add.l %d4,72(%sp)
	addq.l #5,108(%sp)
	subq.l #8,%d3
	add.l %d4,100(%sp)
	addq.l #2,120(%sp)
	addq.l #1,112(%sp)
	add.l %d6,116(%sp)
	add.l %d0,92(%sp)
	tst.l %d3
	jne .L982
.L1127:
	move.l -2147483640,%a2
	tst.b mutes_known.l
	jeq .L983
	move.l mutes_seen,%d6
	cmp.l %a2,%d6
	jeq .L983
	move.l %a2,%d2
	moveq #24,%d5
	eor.l %d6,%d2
	moveq #1,%d7
	move.l %a2,%d4
	move.l %d2,%a3
.L988:
	move.l %d5,%d3
	add.l #-24,%d3
	move.l %d3,-(%sp)
	moveq #1,%d6
	move.l 136(%sp),-(%sp)
	jsr voices_of
	addq.l #8,%sp
	move.l %d0,%d1
	cmp.l %d0,%d6
	jcc .L984
	add.l %d3,%d1
.L987:
	move.l %a3,%d0
	btst %d3,%d0
	jne .L1122
.L985:
	addq.l #8,%d3
	addq.l #8,%d1
	cmp.l %d5,%d3
	jne .L987
.L984:
	addq.l #1,%d5
	moveq #31,%d0
	cmp.l %d5,%d0
	jne .L988
	cmp.l %a2,%d4
	jeq .L983
	move.l %d4,-(%sp)
	jsr 1074250792
	move.l %d0,-2147483640
	move.l %d0,%a2
	move.l %d0,269161684
	jsr 1074059376
	jsr 1074253608
	addq.l #4,%sp
.L983:
	move.l %a2,mutes_seen
	moveq #1,%d2
	moveq #1,%d1
	move.l 132(%sp),%d7
	clr.l %d4
	lea drop_key,%a2
	move.b %d1,mutes_known
	move.b 269161676,%d5
	move.l %d4,-(%sp)
	move.l %d7,-(%sp)
	jsr voices_of
	addq.l #8,%sp
	move.l %d0,%d3
	mvz.b %d5,%d5
	cmp.l %d0,%d2
	jcc .L1106
.L989:
	move.b -2147483573,%d0
	moveq #2,%d6
	mvs.b %d0,%d0
	cmp.l %d0,%d6
	jlt .L991
	move.l 1175262960,%d0
	cmp.l %d5,%d4
	jeq .L993
.L992:
	move.l %d4,%d6
	addq.l #1,%d6
	move.l %d6,%d2
	add.l %d4,%d3
.L996:
	cmp.l %d5,%d2
	jeq .L995
	move.l %d2,-(%sp)
	jsr (%a2)
	addq.l #4,%sp
.L995:
	addq.l #1,%d2
	cmp.l %d3,%d2
	jne .L996
	move.l %d6,%d4
	moveq #7,%d3
	cmp.l %d6,%d3
	jeq .L887
.L1109:
	move.l %d4,-(%sp)
	moveq #1,%d2
	move.l %d7,-(%sp)
	jsr voices_of
	addq.l #8,%sp
	move.l %d0,%d3
	cmp.l %d0,%d2
	jcs .L989
.L1106:
	move.l %d4,%d6
	addq.l #1,%d6
.L1126:
	move.l %d6,%d4
	moveq #7,%d3
	cmp.l %d6,%d3
	jne .L1109
	jra .L887
.L879:
	mvz.b %d2,%d1
	moveq #7,%d3
	cmp.l %d1,%d3
	jcs .L877
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L877
	move.b 269161679,%d0
	moveq #3,%d4
	move.l #6322,%d6
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d1,-(%sp)
	and.l %d4,%d0
	muls.l %d6,%d0
	pea (%a0,%d0.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jne .L877
	move.b %d2,win_track
	tst.b pool_direct.l
	jeq .L878
	jra .L1123
.L1116:
	add.l #1187580548,%d1
	move.l %d1,%a0
	moveq #-30,%d3
	move.l (%a0),%d1
	cmp.l %d1,%d3
	jne .L998
	lea sf_on,%a0
	tst.b (%a0,%d0.l)
	jne .L998
	move.l #1096,%d4
	muls.l %d4,%d0
	move.l %d0,%d1
	add.l #269310768,%d1
	add.l #269311024,%d0
	move.l %d1,%d3
	move.l %d1,%a0
.L999:
	move.b (%a0),%d4
	addq.l #1,%a0
	mvs.b %d4,%d5
	tst.b %d4
	jeq .L1001
	moveq #46,%d6
	cmp.l %d5,%d6
	jeq .L1124
	cmp.l %d0,%a0
	jcs .L999
.L1001:
	cmp.l %d1,%d3
	jeq .L998
	pea .LC30
	move.l %d3,-(%sp)
	lea same,%a2
	jsr (%a2)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1125
	moveq #1,%d7
	clr.b %d0
	pea msg.11
	move.l #1175263182,-(%sp)
	clr.l msg.11+5
	move.b %d2,msg.11+5
	clr.l msg.11+1
	clr.l msg.11+9
	clr.l msg.11+13
	clr.l msg.11+17
	move.b %d7,msg.11
	move.b %d0,msg.11+21
	jsr 1073744956
	moveq #60,%d1
	addq.l #8,%sp
	move.b %d1,(rest.9)
.L1151:
	movem.l (%sp),#31996
	lea (204,%sp),%sp
	rts
.L991:
	move.l %d4,%a0
	add.l #-2147483549,%a0
	move.b (%a0),%d0
	cmp.l %d5,%d4
	jne .L992
	mvs.b %d0,%d0
.L993:
	subq.l #1,%d0
	tst.l %d0
	jne .L992
	move.l -2147483630,%d0
	tst.l %d0
	jne .L992
	move.l %d4,%d6
	addq.l #1,%d6
	jra .L1126
.L888:
	clr.b %d0
	move.l 76(%sp),%a0
	moveq #30,%d4
	move.l 64(%sp),%a1
	move.l #605,%d6
	lea (637,%a6),%a2
	clr.b (%a0)
	lea settle,%a0
	move.l %a2,104(%sp)
	move.l 104(%sp),%a6
	addq.l #1,76(%sp)
	add.l %d4,72(%sp)
	move.b %d0,(%a0,%a1.l)
	addq.l #1,%a1
	move.l %a1,84(%sp)
	moveq #24,%d0
	move.l 84(%sp),%d3
	addq.l #5,108(%sp)
	add.l %d4,100(%sp)
	move.l %d3,64(%sp)
	addq.l #2,120(%sp)
	subq.l #8,%d3
	addq.l #1,112(%sp)
	add.l %d6,116(%sp)
	add.l %d0,92(%sp)
	tst.l %d3
	jne .L982
	jra .L1127
.L1119:
	moveq #3,%d1
	and.l %d1,%d3
	cmp.l 64(%sp),%d3
	jls .L1128
.L892:
	move.l 76(%sp),%a0
	moveq #19,%d2
	move.b (%a0),%d0
	addq.l #1,%d0
	mvz.b %d0,%d1
	cmp.l %d1,%d2
	jcs .L893
	move.b %d0,(%a0)
.L1105:
	move.l 64(%sp),%a1
	addq.l #1,%a1
	lea (637,%a6),%a0
	move.l %a0,104(%sp)
	move.l %a1,84(%sp)
.L1149:
	move.l 84(%sp),%d3
	moveq #30,%d4
	move.l #605,%d6
	moveq #24,%d0
	move.l %d3,64(%sp)
	move.l 104(%sp),%a6
	subq.l #8,%d3
	addq.l #1,76(%sp)
	add.l %d4,72(%sp)
	addq.l #5,108(%sp)
	add.l %d4,100(%sp)
	addq.l #2,120(%sp)
	addq.l #1,112(%sp)
	add.l %d6,116(%sp)
	add.l %d0,92(%sp)
	tst.l %d3
	jne .L982
	jra .L1127
.L1118:
	cmp.l %d0,%d2
	jls .L1006
	addq.l #1,%d4
	lea (30,%a3),%a3
	addq.l #5,%a2
	moveq #8,%d6
	cmp.l %d4,%d6
	jne .L1013
	jra .L874
.L1115:
	movem.l (%sp),#31996
	subq.l #1,%d0
	move.b %d0,(rest.9)
	lea (204,%sp),%sp
	rts
.L1122:
	move.l %a2,%d2
	lsr.l %d3,%d2
	moveq #1,%d6
	move.l %d3,%d0
	addq.l #1,%d0
	and.l %d6,%d2
	move.l %d2,%a0
.L986:
	move.l %d7,%d2
	move.l %a0,%d6
	lsl.l %d0,%d2
	lsl.l %d0,%d6
	addq.l #1,%d0
	not.l %d2
	and.l %d2,%d4
	or.l %d6,%d4
	cmp.l %d1,%d0
	jeq .L985
	move.l %d7,%d2
	move.l %a0,%d6
	lsl.l %d0,%d2
	lsl.l %d0,%d6
	addq.l #1,%d0
	not.l %d2
	and.l %d2,%d4
	or.l %d6,%d4
	cmp.l %d1,%d0
	jne .L986
	jra .L985
.L1128:
	move.l 64(%sp),%d2
	sub.l %d3,%d2
	move.l %d2,-(%sp)
	move.l 136(%sp),-(%sp)
	move.l 144(%sp),%a0
	jsr (%a0)
	addq.l #8,%sp
	tst.l %d0
	jeq .L892
	moveq #30,%d0
	muls.l %d0,%d2
	move.l 132(%sp),%a1
	lea 64(%a1,%d2.l),%a0
	move.b (%a0),%d0
	mvz.b %d0,%d0
	cmp.l %d3,%d0
	jcs .L892
	move.b (%a0),%d0
	moveq #3,%d1
	mvz.b %d0,%d0
	cmp.l %d0,%d1
	jcs .L892
	move.l 64(%sp),%a2
	addq.l #1,%a2
	move.l %a2,84(%sp)
	moveq #30,%d4
	move.l 84(%sp),%d3
	move.l #605,%d6
	move.l 76(%sp),%a0
	moveq #24,%d0
	lea (637,%a6),%a1
	move.l %a1,104(%sp)
	move.l %d3,64(%sp)
	clr.b (%a0)
	move.l 104(%sp),%a6
	subq.l #8,%d3
	addq.l #1,76(%sp)
	add.l %d4,72(%sp)
	addq.l #5,108(%sp)
	add.l %d4,100(%sp)
	addq.l #2,120(%sp)
	addq.l #1,112(%sp)
	add.l %d6,116(%sp)
	add.l %d0,92(%sp)
	tst.l %d3
	jne .L982
	jra .L1127
.L1121:
	subq.l #1,%d0
	lea settle,%a0
	move.b %d0,(%a0,%a2.l)
	jne .L1129
	move.l 64(%sp),%d1
	move.l #605,%d3
	move.l 64(%sp),%d2
	addq.l #1,%d2
	move.l %d2,84(%sp)
	lsl.l #5,%d1
	muls.l %d3,%d2
	lea (637,%a6),%a0
	move.l %a0,104(%sp)
	move.l 100(%sp),%d6
	move.l %d7,%d5
	move.l 92(%sp),%a1
	add.l #269110990,%d5
	move.l 64(%sp),%a2
	move.l %a0,68(%sp)
	move.l %d2,124(%sp)
	move.l 72(%sp),%d2
	move.l %d1,160(%sp)
	lea (638,%a6),%a0
	move.l %d6,96(%sp)
	move.l 64(%sp),%d1
	lsr.l #2,%d1
	move.l %a0,128(%sp)
	move.l 160(%sp),%d3
	move.l %a1,80(%sp)
	move.l 64(%sp),%d4
	add.l %d7,%d4
	move.l %d1,164(%sp)
	moveq #1,%d1
	move.l %d4,88(%sp)
	move.l %a2,60(%sp)
	move.l %d2,56(%sp)
	move.l %d3,52(%sp)
	move.l %d1,%a6
.L907:
	move.b -2147483596,%d0
	jeq .L1018
	moveq #7,%d0
.L942:
	sub.l 64(%sp),%d0
	cmp.l %d0,%a6
	jcc .L944
	move.l 60(%sp),%d3
	move.l %a6,%d1
	move.l 1187521622,%a2
	add.l #585088,%a2
	add.l %d7,%a2
	lea 35(%a2,%d3.l),%a0
	moveq #64,%d2
	or.l %d2,%d1
	move.l 64(%sp),%d6
	add.l %a6,%d6
	move.b (%a0),%d0
	move.l %d1,144(%sp)
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	move.l 144(%sp),%a0
	mvz.b %d0,%d0
	move.l %d0,160(%sp)
	jsr (%a0)
	move.l 64(%sp),%a4
	addq.l #8,%sp
	lea (94,%a4),%a4
	tst.l %d0
	jeq .L908
	lea (%a2,%a4.l),%a0
	move.b (%a0),%d0
	mvz.b %d0,%d0
	cmp.l 144(%sp),%d0
	jeq .L1130
.L908:
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	move.l 144(%sp),%a1
	jsr (%a1)
	move.l 64(%sp),%a0
	lea (93,%a0),%a0
	move.l %a0,164(%sp)
	addq.l #8,%sp
	tst.l %d0
	jeq .L910
	lea (%a2,%a4.l),%a0
	moveq #64,%d1
	move.b (%a0),%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d1
	jcc .L910
	move.l 156(%sp),%a0
	add.l %a2,%a0
	move.b (%a0),%d0
	move.l 68(%sp),%a0
	mvz.b (%a0),%d1
	mvz.b %d0,%d0
	cmp.l %d1,%d0
	jeq .L911
.L910:
	move.l 128(%sp),%d1
	move.l 1187521622,%a1
	add.l #585088,%a1
	lea regions,%a3
	add.l %d7,%a1
.L912:
	move.w 4(%a3),%d0
	mvz.w %d0,%d4
	tst.w %d0
	jeq .L916
	mvz.w 2(%a3),%d0
	mvz.w (%a3),%d3
	move.l %a1,%d2
	sub.l %d1,%d2
	move.l %d1,%a0
	add.l %d4,%d1
	muls.l %d6,%d0
	add.l %d3,%d0
	add.l %d0,%d2
.L913:
	lea (%a0,%d2.l),%a5
	move.b (%a5),%d0
	move.b %d0,(%a0)+
	cmp.l %a0,%d1
	jne .L913
	move.l %a0,%d1
.L916:
	addq.l #6,%a3
	cmp.l #regions+54,%a3
	jne .L912
	move.l %a1,%d0
	add.l #1698,%d0
	add.l 52(%sp),%d0
	move.l 124(%sp),%a3
	sub.l %a1,%a3
	add.l #saved-1509,%a3
	sub.l %a1,%a1
.L914:
	move.l %d0,%a0
	lea (-32,%a0),%a0
.L917:
	move.b (%a0),%d1
	move.b %d1,(%a3,%a0.l)
	addq.l #1,%a0
	cmp.l %a0,%d0
	jne .L917
	move.l %a0,%d0
	add.l #256,%d0
	lea (32,%a1),%a1
	lea (-224,%a3),%a3
	cmp.l #512,%a1
	jne .L914
	move.l -66600948,%d1
	moveq #127,%d2
	move.l 68(%sp),%a0
	remu.l %d2,%d0:%d1
	addq.l #1,%d0
	move.b %d0,(%a0)
.L911:
	move.l %a4,%d0
	moveq #-1,%d3
	move.l %a6,%a4
	move.l %d0,%a6
	lea regions,%a3
.L919:
	move.w 4(%a3),%d0
	mvz.w %d0,%d1
	tst.w %d0
	jeq .L925
	mvz.w 2(%a3),%d0
	move.l 64(%sp),%d2
	mvz.w (%a3),%d4
	move.l %d6,168(%sp)
	muls.l %d0,%d2
	muls.l %d6,%d0
	move.l %d4,176(%sp)
	add.l %d4,%d2
	move.l %d0,%a1
	add.l %a2,%d2
	add.l %d4,%a1
	sub.l %a1,%d2
	move.l %a1,%d0
	add.l %d1,%a1
.L922:
	move.l %d2,%a5
	add.l %d0,%a5
	move.l %d5,%a0
	moveq #1,%d4
	move.b (%a5),%d1
	add.l %d0,%a0
	cmp.l %d3,%d4
	jcc .L1131
.L920:
	move.l 1187521622,%a5
	add.l #585088,%a5
	add.l %d7,%a5
	add.l %d0,%a5
	move.b %d1,(%a5)
	move.b %d1,(%a0)
	addq.l #1,%d0
	cmp.l %d0,%a1
	jne .L922
	move.l 168(%sp),%d6
.L925:
	addq.l #6,%a3
	addq.l #1,%d3
	cmp.l #regions+54,%a3
	jne .L919
	move.l %a6,%d0
	move.l #1187521622,%a1
	move.l %a4,%a6
	move.l %d0,%a4
	move.l (%a1),%d0
	add.l #585088,%d0
	add.l %d7,%d0
	add.l %a4,%d0
	move.l %d0,%a0
	move.b 147(%sp),(%a0)
	move.l 96(%sp),%a0
	add.l #269111084,%a0
	move.b 147(%sp),(%a0)
	move.l 52(%sp),%a5
	add.l 160(%sp),%a2
	move.l 52(%sp),%d2
	add.l #1698,%d2
	lea (32,%a5),%a5
	move.l 52(%sp),%d4
	move.l %a5,%d3
	add.l #4128,%d4
	move.l (%a1),%d0
	add.l #585088,%d0
	move.l 68(%sp),%a1
	add.l %d7,%d0
	add.l 156(%sp),%d0
	move.b (%a1),%d1
	move.l %d0,%a0
	move.b %d1,(%a0)
	move.l 96(%sp),%a0
	add.l #269111083,%a0
	move.b %d1,(%a0)
.L926:
	move.l %d3,%d0
	move.l %a2,%a4
	add.l #1634,%d0
	sub.l %d3,%a4
.L927:
	lea (%a4,%d0.l),%a0
	move.b (%a0),%d1
	move.l #1187521622,%a1
	move.l (%a1),%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d0,%a0
	move.l %d5,%a3
	add.l %d0,%a3
	addq.l #1,%d0
	move.b %d1,(%a0)
	move.b %d1,(%a3)
	cmp.l %d0,%d2
	jne .L927
	move.l %d0,%d2
	add.l #256,%d3
	lea (256,%a2),%a2
	add.l #256,%d2
	cmp.l %d3,%d4
	jne .L926
	move.l %d6,%d0
	lsr.l #2,%d0
	cmp.l 164(%sp),%d0
	jeq .L929
.L941:
	tst.l 152(%sp)
	jeq .L931
	move.l 152(%sp),-(%sp)
	move.l %d6,-(%sp)
	move.l 156(%sp),-(%sp)
	jsr 1074361084
	lea (12,%sp),%sp
.L931:
	move.l %d6,-(%sp)
	move.l #637,%d2
	move.l #605,%d3
	move.l 152(%sp),-(%sp)
	jsr reload
	move.l 120(%sp),%a0
	addq.l #8,%sp
	move.l %a5,52(%sp)
	moveq #30,%d0
	moveq #24,%d1
	move.b (%a0),(%a0,%a6.l)
	addq.l #1,%a6
	add.l %d0,56(%sp)
	addq.l #1,60(%sp)
	add.l %d1,80(%sp)
	addq.l #1,88(%sp)
	add.l %d0,96(%sp)
	add.l %d2,68(%sp)
	add.l %d3,124(%sp)
	add.l %d2,128(%sp)
	cmp.l 48(%sp),%a6
	jls .L907
.L944:
	move.l 148(%sp),%d4
	moveq #1,%d1
	move.l 1187521622,%d0
	move.l %d0,%a1
	move.l %d0,%a2
	add.l #610376,%a1
	move.b (%a1),%d0
	lsl.l %d4,%d1
	move.l #269161566,%a0
	add.l #635698,%a2
	moveq #1,%d2
	moveq #1,%d6
	or.l %d1,%d0
	move.b %d0,(%a1)
	move.b (%a0),%d0
	or.l %d0,%d1
	move.b %d1,(%a0)
	move.l %d2,(%a2)
	move.l %d6,269452696
	jsr 1073905152
.L905:
	move.l 64(%sp),-(%sp)
	move.l 136(%sp),-(%sp)
	jsr voices_of
	addq.l #8,%sp
	move.l %d0,%d3
	move.l %d0,%d2
	subq.l #1,%d3
	move.l 76(%sp),%a0
	cmp.l 48(%sp),%d3
	jeq .L1132
	move.b (%a0),%d0
	moveq #19,%d4
	addq.l #1,%d0
	mvz.b %d0,%d1
	cmp.l %d1,%d4
	jcs .L947
	move.b %d0,(%a0)
	moveq #1,%d0
	cmp.l %d2,%d0
	jcc .L890
.L946:
	move.l 148(%sp),%d3
	moveq #1,%d0
	move.l %d7,%d4
	add.l #269111702,%d4
	move.l %d4,184(%sp)
	moveq #72,%d4
	lsl.l %d3,%d0
	move.l 64(%sp),%d1
	lsr.l #2,%d1
	moveq #-6,%d3
	move.l %d7,%d6
	add.l #269110990,%d6
	move.l 72(%sp),%a0
	move.l %d1,52(%sp)
	move.l 84(%sp),%d1
	move.l 72(%sp),%a1
	lea (42,%a0),%a0
	muls.l %d3,%d1
	move.b %d0,167(%sp)
	move.l 64(%sp),%d0
	move.l %a0,168(%sp)
	lea (72,%a1),%a1
	muls.l %d4,%d0
	add.l 64(%sp),%d2
	move.l %d1,128(%sp)
	move.l 108(%sp),%a0
	move.l 84(%sp),%d1
	move.l 120(%sp),%d3
	move.l %a1,80(%sp)
	add.l #-2147481474,%d0
	move.l %d0,88(%sp)
	move.l 64(%sp),%d0
	lea (724,%a0),%a0
	move.l %d6,188(%sp)
	move.l %d1,60(%sp)
	add.l %d0,%d0
	move.l %d3,124(%sp)
	move.l %a0,96(%sp)
	move.l %d2,176(%sp)
	move.l %d0,%a1
	add.l #19,%d0
	lea (18,%a1),%a1
	move.l %a1,180(%sp)
	move.l %d0,192(%sp)
.L981:
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	move.l %a1,68(%sp)
	clr.l %d0
	add.l 80(%sp),%a1
	move.l 88(%sp),%a2
	move.l 60(%sp),%d4
	lsr.l #2,%d4
	move.b (%a1),144(%sp)
	move.l 68(%sp),%a1
	lea (-38,%a2),%a2
	move.l 68(%sp),%a3
	add.l 168(%sp),%a1
	move.l 52(%sp),%a4
	move.l 60(%sp),%d1
	move.l %d1,%a0
	move.l %a2,140(%sp)
	move.b (%a1),152(%sp)
	move.b (%a2),160(%sp)
	move.l 68(%sp),%a1
	lea (16,%a0),%a0
	add.l 64(%sp),%a1
	move.l %a1,%d6
	sub.l %d1,%d6
.L952:
	move.l %d6,%a2
	add.l %d1,%a2
	lea (%a3,%d1.l),%a1
	cmp.l %a4,%d4
	jeq .L1133
	move.b (%a2),%d3
	move.b (%a1),%d2
	mvz.b %d3,%d5
	mvz.b %d2,%d2
	cmp.l %d5,%d2
	jeq .L951
	moveq #31,%d2
	cmp.l %d5,%d2
	jcc .L1134
.L951:
	addq.l #8,%d1
	cmp.l %d1,%a0
	jne .L952
	move.l 68(%sp),%a1
	move.l %d4,%a4
	move.l 68(%sp),%d5
	move.l 96(%sp),%d6
	lea (719,%a1),%a1
	add.l 108(%sp),%a1
	move.l 188(%sp),%a3
	move.l 96(%sp),%d1
	subq.l #5,%d1
	sub.l 96(%sp),%a1
.L954:
	move.l %d5,%a0
	add.l %d1,%a0
	move.b (%a0),%d2
	lea (%a1,%d1.l),%a0
	move.b (%a0),%d3
	lea (%a3,%d1.l),%a2
	mvz.b %d2,%d2
	mvz.b %d3,%d4
	cmp.l %d2,%d4
	jeq .L953
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d1,%a0
	move.b %d3,(%a0)
	move.b %d3,(%a2)
	moveq #1,%d0
.L953:
	addq.l #1,%d1
	cmp.l %d1,%d6
	jne .L954
	move.l %a4,%d4
	move.l 68(%sp),%a4
	move.l 68(%sp),%a3
	move.l 184(%sp),%a5
	move.l 68(%sp),%d1
	add.l #294,%d1
	add.l 92(%sp),%d1
	lea (751,%a4),%a4
	lea (712,%a3),%a3
	move.w #-12,%a2
	add.l 72(%sp),%a4
	add.l 80(%sp),%a5
	add.l 80(%sp),%a3
	move.l 88(%sp),%a6
	move.l 80(%sp),%d2
	add.l #712,%d2
	move.l 128(%sp),%d5
	add.l #-472,%d5
	move.l %d0,156(%sp)
	move.l %d1,56(%sp)
	move.l %d4,44(%sp)
.L969:
	move.l %a2,%d3
	move.l %a2,%d1
	add.l #12,%d3
	add.l #-9,%d1
	moveq #1,%d4
	cmp.l %d1,%d4
	jcs .L1135
.L955:
	move.b -280(%a3),%d6
	move.b -277(%a4),%d1
	lea (-277,%a4),%a0
	mvz.b %d6,%d6
	mvz.b %d1,%d4
	cmp.l %d6,%d4
	jeq .L957
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	move.l %d2,%d0
	add.l #-280,%d0
	add.l %d0,%a0
	move.b %d1,(%a0)
	lea (-280,%a5),%a0
	moveq #5,%d6
	move.b %d1,(%a0)
	cmp.l %d3,%d6
	jcc .L1136
	moveq #1,%d0
.L957:
	moveq #11,%d1
	cmp.l %a2,%d1
	jcc .L1137
	move.b (%a3),%d6
	move.b 3(%a4),%d1
	mvz.b %d6,%d6
	move.l %d6,%a0
	mvz.b %d1,%d6
	cmp.l %a0,%d6
	jeq .L962
.L958:
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d2,%a0
	move.b %d1,(%a0)
	move.b %d1,(%a5)
	move.b %d1,(%a6)
	move.l %a2,%d1
	moveq #1,%d0
	add.l #9,%d1
	moveq #2,%d4
	cmp.l %d1,%d4
	jcc .L1138
.L962:
	moveq #23,%d4
	cmp.l %d3,%d4
	jcs .L964
.L959:
	move.l 44(%sp),%d1
	move.l 56(%sp),%a0
	add.l %a2,%a0
	move.b (%a0),%d6
	cmp.l 52(%sp),%d1
	jeq .L1139
.L967:
	lea (%a3,%d5.l),%a0
	move.b (%a0),%d1
	mvz.b %d6,%d3
	mvz.b %d1,%d1
	cmp.l %d1,%d3
	jeq .L961
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	move.l %d2,%d0
	add.l %d5,%d0
	add.l %d0,%a0
	move.b %d6,(%a0)
	lea (%a5,%d5.l),%a0
	move.b %d6,(%a0)
	move.l %d3,-(%sp)
	pea 18(%a2)
	move.l 68(%sp),-(%sp)
	jsr live1
	lea (12,%sp),%sp
	moveq #1,%d0
.L961:
	addq.l #1,%a2
	move.l %a2,%d3
	move.l %a2,%d1
	addq.l #1,%a4
	addq.l #1,%d2
	addq.l #1,%a5
	addq.l #1,%a6
	addq.l #1,%a3
	add.l #12,%d3
	add.l #-9,%d1
	moveq #1,%d4
	cmp.l %d1,%d4
	jcc .L955
	jra .L1135
.L929:
	move.l (%a1),%d2
	clr.l %d0
	move.l (%a1),%d1
	move.l %d1,%d3
	add.l #585088,%d3
	add.l %d7,%d3
	move.l %d3,%a2
	add.l %d6,%a2
	clr.b (%a2)
	move.l 88(%sp),%a2
	add.l #269110991,%a2
	clr.b (%a2)
	move.l 60(%sp),%a2
	add.l #585088,%d2
	moveq #90,%d1
	move.l 80(%sp),%a0
	add.l %d7,%d2
	move.w %a6,%d4
	addq.l #1,%d0
	lea (318,%a0),%a0
	moveq #6,%d3
	move.l (%a1),%a1
	add.l #585088,%a1
	add.l %d7,%a1
	lea 9(%a2,%a1.l),%a1
	clr.b (%a1)
	move.l 88(%sp),%a1
	add.l #269110999,%a1
	clr.b (%a1)
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l %a0,%a1
	move.b %d1,(%a1)
	lea (%a0,%d5.l),%a1
	move.b %d1,(%a1)
	cmp.l %d0,%d3
	jeq .L934
.L1142:
	moveq #1,%d1
	cmp.l %d0,%d1
	jeq .L1140
	moveq #2,%d1
	cmp.l %d0,%d1
	jeq .L1141
	clr.b %d1
	addq.l #1,%a0
.L1147:
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l %a0,%a1
	move.b %d1,(%a1)
	lea (%a0,%d5.l),%a1
	addq.l #1,%d0
	move.b %d1,(%a1)
	moveq #6,%d3
	cmp.l %d0,%d3
	jne .L1142
.L934:
	move.l 52(%sp),%d1
	add.l #1696,%d1
	move.l 52(%sp),%d3
	add.l #5792,%d3
.L936:
	move.l %d1,%d0
	add.l #-12,%d0
.L937:
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d0,%a0
	move.b #-1,(%a0)
	move.l %d5,%a1
	add.l %d0,%a1
	move.b #-1,(%a1)
	addq.l #1,%d0
	cmp.l %d0,%d1
	jne .L937
	move.l %d0,%d1
	add.l #256,%d1
	cmp.l %d1,%d3
	jne .L936
	add.l #754,%d2
	move.l 80(%sp),%d0
	clr.l %d1
	move.l 72(%sp),%d3
	add.l #309,%d0
	add.l %d2,%d3
.L940:
	move.l %d3,%a0
	add.l %d1,%a0
	move.b (%a0),%d2
	move.l %d5,%a1
	addq.l #1,%d1
	add.l %d0,%a1
	moveq #17,%d4
	mvz.b %d2,%d2
	cmp.l %d2,%d4
	jcc .L939
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d0,%a0
	clr.b (%a0)
	clr.b (%a1)
.L939:
	addq.l #1,%d0
	moveq #3,%d2
	cmp.l %d1,%d2
	jne .L940
	jra .L941
.L1130:
	move.l 52(%sp),%a5
	moveq #30,%d0
	move.l #637,%d2
	moveq #24,%d1
	move.l #605,%d3
	addq.l #1,%a6
	lea (32,%a5),%a5
	add.l %d0,56(%sp)
	addq.l #1,60(%sp)
	add.l %d1,80(%sp)
	addq.l #1,88(%sp)
	move.l %a5,52(%sp)
	add.l %d0,96(%sp)
	add.l %d2,68(%sp)
	add.l %d3,124(%sp)
	add.l %d2,128(%sp)
	cmp.l 48(%sp),%a6
	jls .L907
	jra .L944
.L964:
	addq.l #1,%a2
	addq.l #1,%a4
	addq.l #1,%d2
	addq.l #1,%a5
	addq.l #1,%a6
	addq.l #1,%a3
	moveq #18,%d6
	cmp.l %a2,%d6
	jne .L969
	move.l 60(%sp),%d3
	move.l 68(%sp),%a1
	move.l 44(%sp),%d4
	add.l %d3,%d3
	move.l %d3,%a0
	lea (18,%a0),%a0
	add.l %a0,%a1
	move.b (%a1),%d1
	move.l 68(%sp),%a1
	add.l 180(%sp),%a1
	move.b (%a1),%d2
	mvz.b %d1,%d1
	mvz.b %d2,%d5
	cmp.l %d5,%d1
	jeq .L970
	move.l 1187521622,%d1
	add.l #585088,%d1
	add.l %d7,%d1
	add.l %d1,%a0
	move.b %d2,(%a0)
	move.l 124(%sp),%a0
	subq.l #1,%a0
	moveq #1,%d0
	move.b %d2,(%a0)
	move.l %d3,%a0
	add.l #-2147480496,%a0
	move.b %d2,(%a0)
.L970:
	move.l %d3,%a1
	lea (19,%a1),%a1
	move.l 68(%sp),%a0
	add.l %a1,%a0
	move.b (%a0),%d1
	move.l 68(%sp),%a0
	add.l 192(%sp),%a0
	move.b (%a0),%d2
	mvz.b %d1,%d1
	mvz.b %d2,%d3
	cmp.l %d1,%d3
	jeq .L971
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %a1,%a0
	move.b %d2,(%a0)
	move.l 124(%sp),%a0
	moveq #1,%d0
	move.b %d2,(%a0)
.L971:
	mvz.b scene_turn,%d3
	move.l 60(%sp),%d2
	move.l %d7,%a3
	move.l 52(%sp),%d5
	moveq #-18,%d1
	move.l 68(%sp),%a4
	move.l %d0,%a6
	lsl.l #3,%d3
	move.l 68(%sp),%a0
	add.l %d3,%d2
	add.l 64(%sp),%d3
	lsl.l #5,%d2
	lsl.l #5,%d3
	add.l %d2,%a3
	add.l %d2,%a0
	move.l %d2,%a2
	add.l #269112642,%a3
	add.l %d3,%a4
	lea (1652,%a0),%a0
	lea (1652,%a4),%a4
	lea (1652,%a2),%a2
.L975:
	cmp.l %d5,%d4
	jeq .L1143
.L972:
	lea (%a4,%d1.l),%a1
	move.b (%a1),%d3
.L973:
	lea (%a0,%d1.l),%a1
	move.b (%a1),%d0
	mvz.b %d3,%d2
	move.l %a2,%d6
	add.l %d1,%d6
	lea (%a3,%d1.l),%a5
	addq.l #1,%d1
	mvz.b %d0,%d0
	cmp.l %d0,%d2
	jeq .L974
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l %d6,%a1
	move.b %d3,(%a1)
	move.b %d3,(%a5)
	move.w #1,%a6
.L974:
	moveq #14,%d2
	cmp.l %d1,%d2
	jne .L975
	tst.l %a6
	jeq .L977
	move.l #610376,%a2
	moveq #1,%d4
	move.l 1187521622,%a0
	add.l %a0,%a2
	move.b (%a2),%d0
	move.b 167(%sp),%d3
	move.l #269161566,%a1
	add.l #635698,%a0
	or.l %d3,%d0
	move.b %d0,(%a2)
	move.b (%a1),%d0
	or.l %d3,%d0
	move.b %d0,(%a1)
	moveq #1,%d0
	move.l %d0,(%a0)
	move.l %d4,269452696
	jsr 1073905152
	tst.l 156(%sp)
	jne .L1144
	move.l 60(%sp),-(%sp)
	jsr 1074387488
	addq.l #4,%sp
	mvz.b 144(%sp),%d1
	mvz.b 152(%sp),%d0
	cmp.l %d1,%d0
	jeq .L1145
.L977:
	move.l 176(%sp),%d2
	moveq #30,%d0
	moveq #72,%d1
	add.l %d0,80(%sp)
	addq.l #1,60(%sp)
	addq.l #2,124(%sp)
	subq.l #6,128(%sp)
	add.l %d1,88(%sp)
	addq.l #5,96(%sp)
	cmp.l 60(%sp),%d2
	jeq .L890
.L1112:
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	move.l %a1,68(%sp)
	add.l 80(%sp),%a1
	move.l 88(%sp),%a2
	clr.l %d0
	move.l 60(%sp),%d1
	move.l %d1,%a0
	lea (16,%a0),%a0
	move.b (%a1),144(%sp)
	move.l 68(%sp),%a1
	lea (-38,%a2),%a2
	move.l 60(%sp),%d4
	lsr.l #2,%d4
	add.l 168(%sp),%a1
	move.l 68(%sp),%a3
	move.l 52(%sp),%a4
	move.l %a2,140(%sp)
	move.b (%a1),152(%sp)
	move.l 68(%sp),%a1
	move.b (%a2),160(%sp)
	add.l 64(%sp),%a1
	move.l %a1,%d6
	sub.l %d1,%d6
	jra .L952
.L1139:
	moveq #5,%d4
	cmp.l %a2,%d4
	jcc .L1146
	moveq #17,%d4
	cmp.l %d3,%d4
	jcs .L1026
	move.l %a2,%d1
	moveq #2,%d3
	add.l #9,%d1
	cmp.l %d1,%d3
	jcs .L967
	move.b (%a4),%d1
	moveq #17,%d4
	mvz.b %d1,%d1
	cmp.l %d1,%d4
	jcc .L967
.L1026:
	clr.b %d6
	jra .L967
.L1143:
	moveq #11,%d0
	cmp.l %d1,%d0
	jcs .L972
	st %d3
	jra .L973
.L1134:
	move.l #327102769,%d2
	btst %d5,%d2
	jeq .L951
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l %d1,%a1
	move.b %d3,(%a1)
	move.l 188(%sp),%a1
	add.l %d1,%a1
	move.b %d3,(%a1)
	moveq #1,%d0
	jra .L951
.L1145:
	move.l 140(%sp),%a0
	moveq #30,%d0
	move.l 176(%sp),%d2
	moveq #72,%d1
	add.l %d0,80(%sp)
	move.b 160(%sp),(%a0)
	addq.l #1,60(%sp)
	addq.l #2,124(%sp)
	subq.l #6,128(%sp)
	add.l %d1,88(%sp)
	addq.l #5,96(%sp)
	cmp.l 60(%sp),%d2
	jne .L1112
	jra .L890
.L1136:
	move.b %d1,-6(%a6)
	lea (3,%a4),%a0
	move.b (%a3),%d0
	move.b (%a0),%d1
	mvz.b %d0,%d0
	mvz.b %d1,%d6
	cmp.l %d6,%d0
	jne .L958
	move.l 44(%sp),%d1
	moveq #1,%d0
	move.l 56(%sp),%a0
	add.l %a2,%a0
	move.b (%a0),%d6
	cmp.l 52(%sp),%d1
	jne .L967
	jra .L1139
.L1133:
	move.b (%a1),%d2
	clr.b %d3
	tst.b %d2
	jeq .L951
	move.l 1187521622,%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l %d1,%a1
	move.b %d3,(%a1)
	move.l 188(%sp),%a1
	add.l %d1,%a1
	move.b %d3,(%a1)
	moveq #1,%d0
	jra .L951
.L1018:
	moveq #8,%d0
	jra .L942
.L1144:
	move.l 60(%sp),-(%sp)
	move.l 152(%sp),-(%sp)
	jsr reload
	addq.l #8,%sp
	mvz.b 144(%sp),%d1
	mvz.b 152(%sp),%d0
	cmp.l %d1,%d0
	jne .L977
	jra .L1145
.L1141:
	move.b %d4,%d1
	addq.l #1,%a0
	jra .L1147
.L1140:
	moveq #37,%d1
	addq.l #1,%a0
	jra .L1147
.L893:
	move.l 76(%sp),%a2
	move.l 72(%sp),%a0
	clr.b (%a2)
	lea (63,%a0),%a0
	move.l 1187521622,%d0
	add.l #585088,%d0
	move.l %d0,%a4
	add.l %d7,%a4
	lea (%a4,%a0.l),%a1
	move.b (%a1),%d0
	jeq .L894
	mvz.b %d0,%d0
	mvz.b (%a6),%d1
	cmp.l %d0,%d1
	jeq .L1148
.L894:
	move.l #1187521622,%a2
	moveq #1,%d1
	move.l (%a2),%a1
	add.l #585088,%a1
	add.l %d7,%a1
	add.l 140(%sp),%a1
	move.l 148(%sp),%d2
	moveq #1,%d3
	clr.b (%a1)
	move.l 100(%sp),%a1
	add.l #269111054,%a1
	clr.b (%a1)
	lsl.l %d2,%d1
	move.l (%a2),%d0
	add.l #585088,%d0
	add.l %d7,%d0
	add.l %d0,%a0
	clr.b (%a0)
	move.l 100(%sp),%a0
	add.l #269111053,%a0
	clr.b (%a0)
	move.l #269161566,%a0
	move.l 1187521622,%d0
	move.l %d0,%a1
	move.l %d0,%a2
	add.l #610376,%a1
	move.b (%a1),%d0
	add.l #635698,%a2
	or.l %d1,%d0
	move.b %d0,(%a1)
	move.b (%a0),%d0
	or.l %d0,%d1
	move.b %d1,(%a0)
	move.l %d3,(%a2)
	moveq #1,%d3
	move.l %d3,269452696
	jsr 1073905152
.L1150:
	move.l 64(%sp),%a1
	addq.l #1,%a1
	lea (637,%a6),%a0
	move.l %a0,104(%sp)
	move.l %a1,84(%sp)
	jra .L1149
.L1009:
	tst.b %d0
	jeq .L1035
	mvz.b %d0,%d0
	jra .L1010
.L1120:
	lea (637,%a6),%a0
	addq.l #1,%d1
	move.l %a0,104(%sp)
	move.l %d1,84(%sp)
	jra .L905
.L1132:
	move.l 148(%sp),%d3
	moveq #1,%d0
	move.l %d7,%d4
	add.l #269111702,%d4
	move.l %d4,184(%sp)
	moveq #72,%d4
	lsl.l %d3,%d0
	move.l 64(%sp),%d1
	lsr.l #2,%d1
	moveq #-6,%d3
	move.l %d7,%d6
	add.l #269110990,%d6
	clr.b (%a0)
	move.l %d1,52(%sp)
	move.l 84(%sp),%d1
	move.l 72(%sp),%a0
	move.l 72(%sp),%a1
	muls.l %d3,%d1
	move.b %d0,167(%sp)
	move.l 64(%sp),%d0
	lea (42,%a0),%a0
	move.l %a0,168(%sp)
	muls.l %d4,%d0
	lea (72,%a1),%a1
	add.l 64(%sp),%d2
	move.l %d1,128(%sp)
	move.l 108(%sp),%a0
	move.l 84(%sp),%d1
	move.l 120(%sp),%d3
	add.l #-2147481474,%d0
	move.l %d0,88(%sp)
	move.l 64(%sp),%d0
	move.l %a1,80(%sp)
	lea (724,%a0),%a0
	move.l %d6,188(%sp)
	add.l %d0,%d0
	move.l %d1,60(%sp)
	move.l %d3,124(%sp)
	move.l %a0,96(%sp)
	move.l %d2,176(%sp)
	move.l %d0,%a1
	add.l #19,%d0
	lea (18,%a1),%a1
	move.l %a1,180(%sp)
	move.l %d0,192(%sp)
	jra .L981
.L1129:
	addq.l #1,%a2
	move.l %a2,84(%sp)
	moveq #30,%d4
	move.l 84(%sp),%d3
	move.l #605,%d6
	lea (637,%a6),%a1
	moveq #24,%d0
	move.l %a1,104(%sp)
	move.l %d3,64(%sp)
	move.l 104(%sp),%a6
	subq.l #8,%d3
	addq.l #1,76(%sp)
	add.l %d4,72(%sp)
	addq.l #5,108(%sp)
	add.l %d4,100(%sp)
	addq.l #2,120(%sp)
	addq.l #1,112(%sp)
	add.l %d6,116(%sp)
	add.l %d0,92(%sp)
	tst.l %d3
	jne .L982
	jra .L1127
.L1035:
	moveq #127,%d0
	jra .L1010
.L1148:
	lea (1,%a6),%a0
	lea regions,%a3
	lea regions+54,%a5
.L895:
	move.w 4(%a3),%d0
	mvz.w %d0,%d1
	tst.w %d0
	jeq .L899
	mvz.w 2(%a3),%d3
	move.l %a0,%d6
	add.l %d1,%d6
	move.l 64(%sp),%d1
	move.l %d7,%d4
	mvz.w (%a3),%d0
	sub.l %a0,%d4
	muls.l %d1,%d3
	move.l %a0,%d5
	add.l %d0,%d3
	add.l %d3,%d4
.L896:
	addq.l #1,%a0
	move.l %a0,%a1
	move.l %a0,%d1
	move.b -(%a1),%d2
	move.l 1187521622,%d0
	add.l #585088,%d0
	add.l %d7,%d0
	add.l #269110989,%d1
	add.l %d4,%d1
	sub.l %d5,%a1
	add.l %d3,%a1
	add.l %d0,%a1
	move.b %d2,(%a1)
	move.l %d1,%a1
	move.b %d2,(%a1)
	cmp.l %a0,%d6
	jne .L896
.L899:
	addq.l #6,%a3
	cmp.l %a5,%a3
	jne .L895
	move.l 64(%sp),%d0
	move.l %d7,%d2
	move.l 116(%sp),%a3
	add.l #269110990,%d2
	lsl.l #5,%d0
	move.l %d0,%d1
	move.l %d0,%d3
	add.l #1666,%d1
	add.l #5762,%d3
.L897:
	move.l %d1,%a1
	lea (-32,%a1),%a1
.L900:
	move.b (%a3,%a1.l),%d0
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %a1,%a0
	lea (%a1,%d2.l),%a2
	addq.l #1,%a1
	move.b %d0,(%a0)
	move.b %d0,(%a2)
	cmp.l %a1,%d1
	jne .L900
	move.l %a1,%d1
	add.l #256,%d1
	lea (-224,%a3),%a3
	cmp.l %d1,%d3
	jne .L897
	move.l 64(%sp),%a2
	clr.b (%a6)
	lea 34(%a4,%a2.l),%a0
	move.b (%a0),%d0
	jeq .L902
	clr.l -(%sp)
	move.l %a2,-(%sp)
	move.l 156(%sp),-(%sp)
	jsr 1074361084
	lea (12,%sp),%sp
.L902:
	moveq #1,%d3
	move.l 64(%sp),-(%sp)
	move.l 152(%sp),-(%sp)
	jsr reload
	addq.l #8,%sp
	move.l 1187521622,%d0
	moveq #1,%d1
	move.l 148(%sp),%d2
	move.l %d0,%a1
	move.l %d0,%a2
	add.l #610376,%a1
	move.b (%a1),%d0
	lsl.l %d2,%d1
	move.l #269161566,%a0
	add.l #635698,%a2
	or.l %d1,%d0
	move.b %d0,(%a1)
	move.b (%a0),%d0
	or.l %d0,%d1
	move.b %d1,(%a0)
	move.l %d3,(%a2)
	moveq #1,%d3
	move.l %d3,269452696
	jsr 1073905152
	jra .L1150
.L1124:
	move.l %a0,%d3
	cmp.l %d0,%a0
	jcs .L999
	jra .L1001
.L1011:
	move.b (still.8),%d0
	moveq #24,%d4
	addq.l #1,%d0
	mvz.b %d0,%d2
	cmp.l %d2,%d4
	jcs .L1012
	movem.l (%sp),#31996
	move.b %d0,(still.8)
	lea (204,%sp),%sp
	rts
.L1012:
	move.b %d1,(%a0,%d3.l)
	clr.w %d0
	moveq #1,%d1
	clr.b %d7
	clr.b %d2
	moveq #40,%d3
	clr.l msg.11+5
	pea msg.11
	move.l #1175263182,-(%sp)
	move.w %d0,(last.7)
	move.b %d1,msg.11
	clr.l msg.11+1
	clr.l msg.11+9
	move.b %d7,(still.8)
	move.b %d2,msg.11+21
	clr.l msg.11+13
	clr.l msg.11+17
	move.b %d6,msg.11+5
	jsr 1073744956
	move.b %d3,(rest.9)
	addq.l #8,%sp
	movem.l (%sp),#31996
	lea (204,%sp),%sp
	rts
.L947:
	move.l 76(%sp),%a0
	move.l #1187521622,%a1
	move.l 148(%sp),%d4
	moveq #1,%d1
	move.l #269161566,%a2
	moveq #1,%d6
	clr.b (%a0)
	lsl.l %d4,%d1
	move.l (%a1),%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l 140(%sp),%a0
	move.b %d3,(%a0)
	move.l 100(%sp),%a0
	add.l #269111054,%a0
	move.b %d3,(%a0)
	move.l (%a1),%d0
	move.l %d0,%a0
	move.l %d0,%a1
	add.l #610376,%a0
	move.b (%a0),%d0
	add.l #635698,%a1
	or.l %d1,%d0
	move.b %d0,(%a0)
	move.b (%a2),%d0
	or.l %d0,%d1
	move.b %d1,(%a2)
	moveq #1,%d1
	move.l %d1,(%a1)
	move.l %d6,269452696
	jsr 1073905152
	moveq #1,%d0
	cmp.l %d2,%d0
	jcs .L946
	jra .L890
.L1125:
	pea .LC31
	move.l %d3,-(%sp)
	jsr (%a2)
	addq.l #8,%sp
	tst.l %d0
	jeq .L998
	moveq #1,%d7
	clr.b %d0
	pea msg.11
	move.l #1175263182,-(%sp)
	clr.l msg.11+5
	move.b %d2,msg.11+5
	clr.l msg.11+1
	clr.l msg.11+9
	clr.l msg.11+13
	clr.l msg.11+17
	move.b %d7,msg.11
	move.b %d0,msg.11+21
	jsr 1073744956
	moveq #60,%d1
	addq.l #8,%sp
	move.b %d1,(rest.9)
	jra .L1151
.L1137:
	move.l %a2,%d1
	moveq #6,%d4
	divu.l %d4,%d1
	move.l 60(%sp),%a0
	lsl.l #3,%d1
	add.l %d1,%a0
	add.l 68(%sp),%a0
	add.l 64(%sp),%d1
	move.b (%a0),%d6
	move.l 68(%sp),%a0
	add.l %d1,%a0
	move.b (%a0),%d1
	mvz.b %d6,%d6
	mvz.b %d1,%d1
	cmp.l %d6,%d1
	jne .L961
	move.b (%a3),%d6
	move.b 3(%a4),%d1
	mvz.b %d6,%d6
	move.l %d6,%a0
	mvz.b %d1,%d6
	cmp.l %d6,%a0
	jeq .L959
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %d2,%a0
	move.b %d1,(%a0)
	move.b %d1,(%a5)
	move.b %d1,(%a6)
	move.l %a2,%d1
	moveq #1,%d0
	add.l #9,%d1
	moveq #2,%d4
	cmp.l %d1,%d4
	jcs .L962
	jra .L1138
.L1135:
	move.b -712(%a3),%d6
	move.b -709(%a4),%d1
	move.l %d2,%a1
	lea (-712,%a1),%a1
	mvz.b %d6,%d6
	move.l %d6,%a0
	mvz.b %d1,%d6
	cmp.l %a0,%d6
	jeq .L955
	move.l 1187521622,%a0
	add.l #585088,%a0
	add.l %d7,%a0
	add.l %a1,%a0
	move.b %d1,(%a0)
	lea (-712,%a5),%a0
	moveq #5,%d0
	move.b %d1,(%a0)
	cmp.l %d3,%d0
	jcc .L1152
	moveq #1,%d0
	jra .L955
.L1146:
	tst.l %a2
	jeq .L1022
	moveq #1,%d6
	cmp.l %a2,%d6
	jeq .L1023
	moveq #2,%d1
	cmp.l %a2,%d1
	jne .L1026
	move.l 60(%sp),%d6
	sub.l 64(%sp),%d6
	jra .L967
.L1138:
	moveq #10,%d0
	cmp.l %d6,%d0
	jcc .L963
	moveq #1,%d1
	move.l %d1,156(%sp)
.L963:
	move.l 68(%sp),%a0
	move.l 44(%sp),%d0
	lea (294,%a0),%a0
	add.l 92(%sp),%a0
	add.l %a2,%a0
	move.b (%a0),%d6
	cmp.l 52(%sp),%d0
	jeq .L1037
	moveq #1,%d0
	jra .L967
.L1023:
	moveq #37,%d6
	jra .L967
.L1022:
	moveq #90,%d6
	jra .L967
.L1152:
	move.l %d6,-(%sp)
	move.l %d3,-(%sp)
	move.l 68(%sp),-(%sp)
	jsr live1
	lea (12,%sp),%sp
	moveq #1,%d0
	jra .L955
.L1131:
	mvz.b %d1,%d6
	moveq #31,%d4
	move.l %d6,44(%sp)
	cmp.l %d6,%d4
	jcs .L921
	move.l #327102769,%a5
	move.l %a5,%d4
	btst %d6,%d4
	jne .L920
.L921:
	move.l 168(%sp),%a5
	add.l 176(%sp),%a5
	add.l %a2,%a5
	move.b (%a5),%d6
	mvz.b %d6,%d4
	cmp.l 44(%sp),%d4
	jeq .L920
	clr.b %d1
	jra .L920
.L1037:
	move.b (%a4),%d1
	moveq #1,%d0
	moveq #17,%d4
	mvz.b %d1,%d1
	cmp.l %d1,%d4
	jcs .L1026
	jra .L967
	.size	multi_ui_tick, .-multi_ui_tick
	.align	2
	.globl	multi_poly_clear
	.type	multi_poly_clear, @function
multi_poly_clear:
	clr.b %d0
	lea (-36,%sp),%sp
	moveq #7,%d1
	movem.l #7420,(%sp)
	move.l 44(%sp),%d3
	move.l 40(%sp),%d2
	move.l 48(%sp),%d5
	move.b %d0,undo_n
	cmp.l %d3,%d1
	jcs .L1154
	moveq #15,%d0
	cmp.l %d2,%d0
	jcs .L1154
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L1160
.L1154:
	move.l %d5,48(%sp)
	move.l %d3,44(%sp)
	move.l %d2,40(%sp)
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	jmp 1073978868
.L1160:
	move.b 269161679,%d0
	moveq #3,%d1
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d3,-(%sp)
	and.l %d1,%d0
	move.l #6322,%d1
	muls.l %d1,%d0
	pea (%a0,%d0.l)
	jsr voices_of
	addq.l #8,%sp
	move.l %d0,%a4
	moveq #1,%d0
	cmp.l %a4,%d0
	jcc .L1155
	move.l %d3,%d4
	move.l #36568,%d1
	addq.l #1,%d4
	move.l #2330,%d0
	muls.l %d2,%d1
	muls.l %d4,%d0
	move.l %d3,%d7
	move.l #undo_mem,%d6
	add.l %a4,%d7
	move.l %d1,%a3
	move.l %d0,%a2
.L1156:
	move.l 1187521622,%a0
	add.l %a3,%a0
	pea 2330.w
	pea (%a0,%a2.l)
	move.l %d6,-(%sp)
	jsr 1073875096
	move.l %d5,-(%sp)
	move.l %d4,-(%sp)
	move.l %d2,-(%sp)
	jsr 1073978868
	lea (2330,%a2),%a2
	addq.l #1,%d4
	add.l #2332,%d6
	lea (24,%sp),%sp
	cmp.l %d4,%d7
	jne .L1156
.L1155:
	move.b %d2,undo_pat
	move.b %d3,undo_track
	move.l %a4,%d0
	subq.l #1,%d0
	move.l %d5,48(%sp)
	move.l %d3,44(%sp)
	move.l %d2,40(%sp)
	movem.l (%sp),#7420
	move.b %d0,undo_n
	lea (36,%sp),%sp
	jmp 1073978868
	.size	multi_poly_clear, .-multi_poly_clear
	.align	2
	.globl	multi_poly_undo
	.type	multi_poly_undo, @function
multi_poly_undo:
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l #1073915100,-(%sp)
	jsr undo_voices
	lea (16,%sp),%sp
	rts
	.size	multi_poly_undo, .-multi_poly_undo
	.align	2
	.globl	multi_poly_undo_all
	.type	multi_poly_undo_all, @function
multi_poly_undo_all:
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l 12(%sp),-(%sp)
	move.l #1073918900,-(%sp)
	jsr undo_voices
	lea (16,%sp),%sp
	rts
	.size	multi_poly_undo_all, .-multi_poly_undo_all
	.align	2
	.globl	multi_poly_track
	.type	multi_poly_track, @function
multi_poly_track:
	lea (-32,%sp),%sp
	moveq #7,%d0
	movem.l #3196,(%sp)
	move.l 36(%sp),%d2
	cmp.l %d2,%d0
	jcs .L1168
	moveq #24,%d1
	cmp.l 40(%sp),%d1
	jcs .L1168
	move.l -2147483630,%d0
	tst.l %d0
	jne .L1168
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jls .L1191
.L1168:
	move.l %d2,%d0
.L1165:
	movem.l (%sp),#3196
	lea (32,%sp),%sp
	rts
.L1191:
	move.b 269161679,%d0
	moveq #3,%d1
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d2,-(%sp)
	and.l %d1,%d0
	move.l #6322,%d1
	muls.l %d1,%d0
	pea (%a0,%d0.l)
	jsr voices_of
	addq.l #8,%sp
	moveq #1,%d1
	cmp.l %d0,%d1
	jcc .L1168
	sub.l %a0,%a0
	move.l %d2,%d5
	add.l #1175263005,%d5
	lea (%a0,%d5.l),%a2
	move.b (%a2),%d1
	move.l 40(%sp),%a1
	move.l %a0,%d3
	addq.l #1,%a1
	move.l %d0,%d4
	addq.l #1,%d3
	mvz.b %d1,%d1
	cmp.l %d1,%a1
	jeq .L1192
.L1169:
	cmp.l %d0,%d3
	jeq .L1193
	move.l %d3,%a0
	move.l %a0,%d3
	lea (%a0,%d5.l),%a2
	addq.l #1,%d3
	move.b (%a2),%d1
	mvz.b %d1,%d1
	cmp.l %d1,%a1
	jne .L1169
.L1192:
	move.l %a0,%d4
	jra .L1169
.L1193:
	tst.l 44(%sp)
	jeq .L1194
	cmp.l %d4,%d0
	jeq .L1172
	move.l 1187503398,%d1
	move.l %d4,%d0
	lea age,%a2
	add.l %d2,%d0
	tst.l %d1
	jeq .L1195
.L1181:
	move.l age_clock,%d1
	addq.l #1,%d1
	move.l %d1,(%a2,%d0.l*4)
	move.l %d1,age_clock
	tst.l %d4
	jeq .L1165
	lea ms_oct,%a1
	moveq #1,%d1
	lea (%a1,%d2.l),%a2
	move.l #269161707,%a0
	move.b (%a2),(%a1,%d0.l)
	lsl.l %d0,%d1
	move.b (%a0),%d4
	move.b (%a0),%d3
	not.l %d1
	and.l %d4,%d1
	mvz.b %d3,%d3
	asr.l %d2,%d3
	moveq #1,%d2
	and.l %d3,%d2
	lsl.l %d0,%d2
	or.l %d2,%d1
	move.b %d1,(%a0)
	movem.l (%sp),#3196
	lea (32,%sp),%sp
	rts
.L1172:
	lea next_voice,%a3
	mvz.b (%a3,%d2.l),%d0
	move.l %d0,%a1
	lea -1(%a1,%d3.l),%a2
.L1177:
	move.l %d0,%d1
	remu.l %d3,%d4:%d1
	move.l %d4,%a1
	add.l %d5,%a1
	move.b (%a1),%d1
	jne .L1174
	cmp.l %d0,%a2
	jeq .L1175
	addq.l #1,%d0
	cmp.l %d4,%d3
	jeq .L1177
.L1176:
	move.l %d2,%d0
	add.l %d4,%d0
	lea age,%a2
.L1180:
	move.l %d4,%d1
	addq.l #1,%d1
	remu.l %d3,%d5:%d1
	move.b %d5,(%a3,%d2.l)
	move.l 1187503398,%d1
	tst.l %d1
	jne .L1181
.L1195:
	move.l %d0,-(%sp)
	move.l %d0,32(%sp)
	jsr drop_key
	addq.l #4,%sp
	move.l 28(%sp),%d0
	jra .L1181
.L1174:
	cmp.l %d0,%a2
	jeq .L1196
	addq.l #1,%d0
	jra .L1177
.L1194:
	cmp.l %d4,%d0
	jls .L1168
	move.l %d4,%d0
	add.l %d2,%d0
	movem.l (%sp),#3196
	lea (32,%sp),%sp
	rts
.L1196:
	move.l %d3,%d4
.L1175:
	cmp.l %d3,%d4
	jne .L1176
	move.l %d2,%d0
	clr.l %d4
	lsl.l #2,%d0
	lea age,%a2
	moveq #1,%d1
	move.l %d1,%d6
	addq.l #1,%d6
	move.l %d0,%a1
	move.l %d2,%d0
	add.l #age+4,%a1
	add.l %d4,%d0
	move.l (%a1)+,%d5
	sub.l (%a2,%d0.l*4),%d5
	jmi .L1197
.L1178:
	cmp.l %a0,%d1
	jeq .L1180
	move.l %d2,%d0
	add.l %d4,%d0
	move.l (%a1)+,%d5
	move.l %d6,%d1
	move.l %d1,%d6
	addq.l #1,%d6
	sub.l (%a2,%d0.l*4),%d5
	jpl .L1178
.L1197:
	move.l %d2,%d0
	move.l %d1,%d4
	add.l %d1,%d0
	jra .L1178
	.size	multi_poly_track, .-multi_poly_track
	.align	2
	.globl	memcpy
	.type	memcpy, @function
memcpy:
	move.l %a2,-(%sp)
	move.l 8(%sp),%a0
	move.l 12(%sp),%a1
	tst.l 16(%sp)
	jeq .L1199
	move.l %a0,%a2
	move.l 16(%sp),%d0
	add.l %a1,%d0
.L1200:
	move.b (%a1)+,(%a2)+
	cmp.l %a1,%d0
	jne .L1200
.L1199:
	move.l (%sp)+,%a2
	move.l %a0,%d0
	rts
	.size	memcpy, .-memcpy
	.align	2
	.globl	memset
	.type	memset, @function
memset:
	move.l 4(%sp),%a0
	tst.l 12(%sp)
	jeq .L1212
	move.b 11(%sp),%d1
	move.l 12(%sp),%d0
	move.l %a0,%a1
	add.l %a0,%d0
.L1209:
	move.b %d1,(%a1)+
	cmp.l %d0,%a1
	jne .L1209
.L1212:
	move.l %a0,%d0
	rts
	.size	memset, .-memset
	.align	2
	.globl	sf_read
	.type	sf_read, @function
sf_read:
	lea (-116,%sp),%sp
	moveq #2,%d1
	movem.l #31996,(%sp)
	move.l 120(%sp),%a0
	lea sf_ch,%a1
	mvz.b (%a1,%a0.l),%d0
	move.l %d0,%a1
	cmp.l %d0,%d1
	jeq .L1307
	moveq #1,%d3
	move.l %d3,84(%sp)
.L1216:
	lea sf_base,%a2
	moveq #9,%d6
	move.w (%a2,%a0.l*2),%d2
	move.l 132(%sp),%d0
	move.l %d0,%d1
	lea sf_n,%a2
	move.l 124(%sp),%d0
	lsl.l %d6,%d1
	mvz.b (%a2,%a0.l),%d3
	lsl.l %d6,%d0
	move.l 84(%sp),%d6
	mulu.w #76,%d2
	move.l %d3,76(%sp)
	lsr.l %d6,%d1
	lsr.l %d6,%d0
	move.l %d2,%a2
	add.l #zones,%a2
	move.l %d1,68(%sp)
	move.l %a2,80(%sp)
	move.l %d0,60(%sp)
	tst.l %d1
	jeq .L1287
	sub.l %a5,%a5
	move.l 136(%sp),%d0
	lsl.l #4,%d0
	add.l #rds,%d0
	move.l %d0,88(%sp)
.L1218:
	cmp.l 76(%sp),%a5
	jcc .L1219
	move.l %a5,%d0
	moveq #76,%d6
	muls.l %d6,%d0
	move.l 80(%sp),%a2
	move.l 76(%sp),%d2
	move.l 60(%sp),%d1
	lea 24(%a2,%d0.l),%a0
.L1263:
	move.l (%a0),%d0
	lea (76,%a0),%a0
	add.l -68(%a0),%d0
	cmp.l %d0,%d1
	jcs .L1308
	addq.l #1,%a5
	cmp.l %d2,%a5
	jne .L1263
.L1219:
	move.l 68(%sp),%d3
	move.l 84(%sp),%d1
	lsl.l %d1,%d3
	jeq .L1287
	move.l 68(%sp),%d2
	clr.l 68(%sp)
.L1223:
	move.l %d3,-(%sp)
	clr.l -(%sp)
	move.l 136(%sp),-(%sp)
	move.l %a1,56(%sp)
	jsr memset
	add.l %d3,140(%sp)
	add.l %d2,72(%sp)
	lea (12,%sp),%sp
	move.l 44(%sp),%a1
	tst.l 68(%sp)
	jne .L1218
.L1287:
	movem.l (%sp),#31996
	clr.l %d0
	lea (116,%sp),%sp
	rts
.L1308:
	cmp.l 76(%sp),%a5
	jcc .L1219
	move.l %a5,%d0
	moveq #76,%d1
	muls.l %d1,%d0
	move.l 80(%sp),%a4
	add.l %d0,%a4
	move.l 24(%a4),%d0
	cmp.l 60(%sp),%d0
	jhi .L1309
	move.l %d0,%d1
	add.l 32(%a4),%d1
	move.l 68(%sp),%d2
	sub.l 60(%sp),%d1
	move.l %d1,72(%sp)
	cmp.l %d1,%d2
	jcc .L1225
	move.l %d2,72(%sp)
.L1225:
	mvz.b 70(%a4),%d2
	mvz.b 71(%a4),%d1
	move.l 60(%sp),%d3
	sub.l %d0,%d3
	mulu.w %d1,%d2
	move.l %d2,64(%sp)
	tst.l 72(%sp)
	jeq .L1218
	move.l 72(%sp),%d6
	move.l 128(%sp),%a2
	move.l %a5,92(%sp)
	move.l %a1,%a5
	move.l %d3,%a1
	move.l %d6,56(%sp)
.L1262:
	move.l 28(%a4),%d4
	move.l 12(%a4),%d0
	cmp.l %d4,%a1
	jcs .L1310
	tst.l 44(%a4)
	jne .L1280
	mvz.w 68(%a4),%d3
	moveq #10,%d0
	sub.l %a3,%a3
	move.l 56(%sp),%d5
	sub.l %a0,%a0
	clr.l 56(%sp)
	moveq #1,%d7
	lsl.l %d0,%d3
	add.l %d5,%a1
	clr.l 52(%sp)
.L1249:
	tst.l %d5
	jeq .L1250
	move.l %a0,%a6
	clr.l %d4
	move.l %a4,%a0
.L1261:
	tst.l %d7
	jne .L1276
	tst.l %a3
	jeq .L1252
	mvs.w (%a3),%d2
	mvs.w 2(%a3),%d0
	addq.l #4,%a3
.L1251:
	cmp.l #4194304,%d3
	jeq .L1254
	move.l %d3,%d1
	asr.l #8,%d1
	add.l 52(%sp),%d3
	move.l %d1,%d6
	muls.l %d2,%d6
	muls.l %d0,%d1
	moveq #14,%d0
	move.l %d6,%d2
	asr.l %d0,%d2
	cmp.l #-536870912,%d6
	jge .L1255
	move.l #-32768,%d2
.L1256:
	moveq #14,%d6
	move.l %d1,%d0
	asr.l %d6,%d0
	cmp.l #-536870912,%d1
	jge .L1257
.L1311:
	move.l #-32768,%d0
.L1254:
	move.l %d2,%d1
	lsl.l #8,%d1
	mvz.w %d2,%d2
	lsr.l #8,%d2
	or.l %d2,%d1
	move.w %d1,(%a2)
	moveq #2,%d1
	cmp.l %a5,%d1
	jeq .L1259
.L1312:
	addq.l #2,%a2
	addq.l #1,%d4
	cmp.l %d4,%d5
	jne .L1261
.L1313:
	move.l %a0,%a4
.L1250:
	tst.l 56(%sp)
	jne .L1262
	move.l 72(%sp),%d0
	move.l %a5,%a1
	move.l 84(%sp),%d2
	move.l 72(%sp),%d3
	move.l 92(%sp),%a5
	lsl.l %d2,%d0
	add.l %d3,60(%sp)
	sub.l %d3,68(%sp)
	add.l %d0,128(%sp)
	tst.l 68(%sp)
	jne .L1218
	jra .L1287
.L1255:
	cmp.l #32767,%d2
	jle .L1256
	moveq #14,%d6
	move.l %d1,%d0
	move.l #32767,%d2
	asr.l %d6,%d0
	cmp.l #-536870912,%d1
	jlt .L1311
.L1257:
	cmp.l #32767,%d0
	jle .L1254
	move.l %d2,%d1
	move.l #32767,%d0
	lsl.l #8,%d1
	mvz.w %d2,%d2
	lsr.l #8,%d2
	or.l %d2,%d1
	move.w %d1,(%a2)
	moveq #2,%d1
	cmp.l %a5,%d1
	jne .L1312
.L1259:
	move.l %d0,%d1
	addq.l #4,%a2
	lsl.l #8,%d1
	mvz.w %d0,%d0
	lsr.l #8,%d0
	addq.l #1,%d4
	or.l %d1,%d0
	move.w %d0,-2(%a2)
	cmp.l %d4,%d5
	jne .L1261
	jra .L1313
.L1276:
	clr.l %d0
	clr.l %d2
	jra .L1251
.L1252:
	mvz.b 71(%a0),%d6
	lea decode,%a4
	move.l %d6,-(%sp)
	move.l %a6,-(%sp)
	move.l %a0,56(%sp)
	move.l %a1,52(%sp)
	jsr (%a4)
	move.l 56(%sp),%a0
	addq.l #8,%sp
	move.l %d0,%d2
	mvz.b 70(%a0),%d0
	move.l 44(%sp),%a1
	subq.l #2,%d0
	tst.l %d0
	jeq .L1314
	add.l 64(%sp),%a6
	move.l %d2,%d0
	jra .L1251
.L1310:
	move.l %d4,%d5
	sub.l %a1,%d5
	move.l (%a4),%a0
	cmp.l 56(%sp),%d5
	jls .L1228
	move.l 56(%sp),%d5
.L1228:
	tst.l %a0
	jeq .L1270
	add.l %a1,%d0
	tst.b 72(%a4)
	jeq .L1230
	move.l 20(%a4),%d1
	cmp.l %d0,%d1
	jhi .L1231
	move.l 16(%a4),%d2
	sub.l %d1,%d0
	move.l %d1,%d3
	sub.l %d2,%d3
	remu.l %d3,%d6:%d0
	move.l %d2,%d0
	add.l %d6,%d0
.L1231:
	move.l %d1,%d3
	sub.l %d0,%d3
	cmp.l %d5,%d3
	jcc .L1232
	move.l %d3,%d5
.L1232:
	move.b 74(%a4),%d2
	jne .L1315
.L1233:
	move.l 64(%sp),%d2
	move.l 16(%a4),%d4
	move.l 4(%a4),%d3
	muls.l %d0,%d2
	add.l %d3,%d2
	cmp.l %d0,%d4
	jhi .L1272
.L1267:
	move.l 64(%sp),%d6
	sub.l %d4,%d1
	move.l #4096,%d0
	muls.l %d6,%d1
	move.l 88(%sp),%d6
	cmp.l #rds+32,%d6
	jcc .L1238
	move.l #8192,%d0
.L1238:
	cmp.l %d1,%d0
	jcs .L1272
	move.l 64(%sp),%d1
	muls.l %d1,%d4
	move.l %d4,%d0
	add.l %d3,%d0
.L1237:
	pea 96(%sp)
	move.l %d0,-(%sp)
	move.l %d2,-(%sp)
	move.l %a0,-(%sp)
	lea src_at,%a3
	move.l 104(%sp),-(%sp)
	move.l %a1,64(%sp)
	jsr (%a3)
	lea (20,%sp),%sp
	move.l 44(%sp),%a1
	tst.l %a0
	jeq .L1273
.L1319:
	move.l 96(%sp),%d0
	cmp.l 64(%sp),%d0
	jcs .L1316
	move.l 64(%sp),%d2
	divu.l %d2,%d0
	cmp.l %d5,%d0
	jcc .L1243
	move.l %d0,%d5
.L1243:
	clr.l %d7
.L1239:
	tst.l 44(%a4)
	jeq .L1244
	move.l 28(%a4),%d4
	sub.l %a3,%a3
	cmp.l %d4,%a1
	jcs .L1264
	mvz.w 68(%a4),%d3
	move.l 56(%sp),%d0
	sub.l %d5,%d0
	move.l %d5,56(%sp)
	moveq #10,%d6
	add.l 56(%sp),%a1
	move.l 56(%sp),%d5
	sub.l %a3,%a3
	lsl.l %d6,%d3
	move.l %d0,56(%sp)
	clr.l 52(%sp)
	jra .L1249
.L1270:
	sub.l %a3,%a3
	moveq #1,%d7
	tst.l 44(%a4)
	jne .L1279
.L1317:
	mvz.w 68(%a4),%d3
	moveq #10,%d0
	sub.l %a0,%a0
	sub.l %d5,56(%sp)
	add.l %d5,%a1
	lsl.l %d0,%d3
	clr.l 52(%sp)
	jra .L1249
.L1315:
	move.l %d1,%d6
	add.l #-32,%d6
	cmp.l %d0,%d6
	jhi .L1234
	move.w #32,%a3
	mvz.b %d2,%d2
	clr.l %d7
	sub.l %d1,%a3
	add.l %a3,%d0
	subq.l #1,%d2
	lsl.l #2,%d0
	lsl.l #7,%d2
	move.l %d0,%a3
	add.l %d2,%a3
	add.l #xfade,%a3
	tst.l 44(%a4)
	jeq .L1317
.L1279:
	sub.l %a0,%a0
.L1264:
	moveq #32,%d3
	cmp.l %d5,%d3
	jcc .L1246
	moveq #32,%d5
.L1246:
	move.w 68(%a4),%d2
	move.l %a1,-(%sp)
	move.l %a4,-(%sp)
	move.l %a0,56(%sp)
	move.l %a1,52(%sp)
	jsr decay_gain
	addq.l #8,%sp
	mvz.w %d2,%d2
	lsr.l #2,%d2
	move.l %d0,%d3
	move.l 44(%sp),%a1
	add.l %d5,%a1
	move.l 48(%sp),%a0
	muls.l %d2,%d3
	lsr.l #4,%d3
	cmp.l %a1,%d4
	jls .L1318
	move.l %a1,%d4
	move.l %d2,%d6
	move.l %d4,-(%sp)
	move.l %a4,-(%sp)
	move.l %a0,56(%sp)
	move.l %a1,52(%sp)
	jsr decay_gain
	addq.l #8,%sp
	sub.l %d5,56(%sp)
	muls.l %d0,%d6
	move.l 44(%sp),%a1
	move.l 48(%sp),%a0
	lsr.l #4,%d6
	sub.l %d3,%d6
	divs.l %d5,%d6
	move.l %d6,52(%sp)
	jra .L1249
.L1230:
	move.l 8(%a4),%d1
	cmp.l %d0,%d1
	jls .L1270
	sub.l %d0,%d1
	cmp.l %d5,%d1
	jcc .L1236
	move.l %d1,%d5
.L1236:
	move.l 64(%sp),%d1
	lea src_at,%a3
	muls.l %d1,%d0
	add.l 4(%a4),%d0
	pea 96(%sp)
	move.l %d0,-(%sp)
	move.l %d0,%d2
	move.l %d2,-(%sp)
	move.l %a0,-(%sp)
	move.l 104(%sp),-(%sp)
	move.l %a1,64(%sp)
	jsr (%a3)
	lea (20,%sp),%sp
	move.l 44(%sp),%a1
	tst.l %a0
	jne .L1319
.L1273:
	moveq #1,%d7
	jra .L1239
.L1280:
	mvz.w 68(%a4),%d3
	add.l 56(%sp),%a1
	move.l 56(%sp),%d5
	clr.l %d0
	moveq #10,%d6
	sub.l %a0,%a0
	lsl.l %d6,%d3
	moveq #1,%d7
	sub.l %a3,%a3
	move.l %d0,56(%sp)
	clr.l 52(%sp)
	jra .L1249
.L1314:
	move.l %d6,-(%sp)
	pea (%a6,%d6.l)
	move.l %a0,56(%sp)
	move.l %a1,52(%sp)
	jsr (%a4)
	addq.l #8,%sp
	move.l 48(%sp),%a0
	move.l 44(%sp),%a1
	add.l 64(%sp),%a6
	jra .L1251
.L1318:
	subq.l #1,%d4
	move.l %d4,-(%sp)
	move.l %a4,-(%sp)
	move.l %a0,56(%sp)
	move.l %a1,52(%sp)
	jsr decay_gain
	move.l %d2,%d6
	addq.l #8,%sp
	sub.l %d5,56(%sp)
	muls.l %d0,%d6
	move.l 44(%sp),%a1
	move.l 48(%sp),%a0
	lsr.l #4,%d6
	sub.l %d3,%d6
	divs.l %d5,%d6
	move.l %d6,52(%sp)
	jra .L1249
.L1309:
	move.l %d0,%d2
	sub.l 60(%sp),%d2
	cmp.l 68(%sp),%d2
	jls .L1222
	move.l 68(%sp),%d2
.L1222:
	move.l 84(%sp),%d6
	move.l %d2,%d3
	sub.l %d2,68(%sp)
	lsl.l %d6,%d3
	jne .L1223
	add.l %d2,60(%sp)
	tst.l 68(%sp)
	jne .L1218
	jra .L1287
.L1234:
	add.l #-32,%d3
	cmp.l %d5,%d3
	jcc .L1233
	move.l 64(%sp),%d2
	move.l %d3,%d5
	move.l 16(%a4),%d4
	move.l 4(%a4),%d3
	muls.l %d0,%d2
	add.l %d3,%d2
	cmp.l %d0,%d4
	jls .L1267
.L1272:
	move.l %d2,%d0
	jra .L1237
.L1316:
	move.l 88(%sp),%d5
	move.l %sp,%d3
	add.l #100,%d3
	move.l 64(%sp),%d4
	sub.l %d3,%d2
	add.l %d3,%d4
	move.l %d3,%a6
	move.l %a1,%d6
.L1242:
	pea 96(%sp)
	move.l %d2,%d0
	add.l %a6,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l (%a4),-(%sp)
	move.l %d5,-(%sp)
	jsr (%a3)
	lea (20,%sp),%sp
	tst.l %a0
	jeq .L1274
	move.b (%a0),%d0
	move.b %d0,(%a6)+
	cmp.l %d4,%a6
	jne .L1242
.L1320:
	move.l %d6,%a1
	clr.l %d7
	move.l %d3,%a0
	moveq #1,%d5
	jra .L1239
.L1274:
	clr.b %d0
	move.b %d0,(%a6)+
	cmp.l %d4,%a6
	jne .L1242
	jra .L1320
.L1307:
	moveq #2,%d2
	move.l %d2,84(%sp)
	jra .L1216
.L1244:
	mvz.w 68(%a4),%d3
	moveq #10,%d0
	sub.l %a3,%a3
	sub.l %d5,56(%sp)
	add.l %d5,%a1
	lsl.l %d0,%d3
	clr.l 52(%sp)
	jra .L1249
	.size	sf_read, .-sf_read
	.align	2
	.globl	sf_stream
	.type	sf_stream, @function
sf_stream:
	clr.l -(%sp)
	move.l 20(%sp),-(%sp)
	move.l 20(%sp),-(%sp)
	move.l 20(%sp),-(%sp)
	move.l 20(%sp),-(%sp)
	jsr sf_read
	lea (20,%sp),%sp
	rts
	.size	sf_stream, .-sf_stream
	.align	2
	.globl	sf_is
	.type	sf_is, @function
sf_is:
	move.l %a2,-(%sp)
	pea .LC30
	move.l 12(%sp),-(%sp)
	lea same,%a2
	jsr (%a2)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1328
	move.l (%sp)+,%a2
	moveq #1,%d0
	rts
.L1328:
	pea .LC31
	move.l 12(%sp),-(%sp)
	jsr (%a2)
	addq.l #8,%sp
	move.l (%sp)+,%a2
	tst.l %d0
	sne %d0
	mvs.b %d0,%d0
	neg.l %d0
	rts
	.size	sf_is, .-sf_is
	.section	.rodata.str1.1
.LC32:
	.string	"[[key-zones]]"
.LC33:
	.string	"[[key-zones.velocity-layers]]"
.LC34:
	.string	"[[key-zones.velocity-layers.sample-slots]]"
.LC35:
	.string	"pitch"
.LC36:
	.string	"velocity"
.LC37:
	.string	"loop-mode"
.LC38:
	.string	"'Off'"
.LC39:
	.string	"\"Off\""
.LC40:
	.string	"loop-start"
.LC41:
	.string	"loop-end"
.LC42:
	.string	"trim-start"
	.text
	.align	2
	.globl	sf_load
	.type	sf_load, @function
sf_load:
	lea (-128,%sp),%sp
	moveq #48,%d0
	movem.l #31996,(%sp)
	move.l 144(%sp),%d2
	move.l 132(%sp),%d1
	move.l 140(%sp),%a3
	muls.l %d0,%d2
	move.l %d2,%a2
	add.l #1187538302,%a2
	cmp.l #128,%d1
	jhi .L1551
	lea zones+73,%a1
	tst.b zones_ready.l
	jne .L1778
	move.l %a1,96(%sp)
	move.l %a1,%a0
.L1332:
	move.b #-1,(%a0)
	lea (76,%a0),%a0
	cmp.l #zones+38985,%a0
	jne .L1332
	clr.b %d1
	moveq #1,%d0
	move.l 132(%sp),%a1
	lea sf_on,%a0
	lea sf_on,%a5
	addq.l #1,sf_gen
	lea sf_n,%a4
	move.b %d1,sf_xnew
	move.b %d0,zones_ready
	move.b %d1,(%a0,%a1.l)
	lea sf_n,%a0
	move.b %d1,(%a0,%a1.l)
	move.l %a5,%a0
	move.l #1187580544,%a1
.L1334:
	tst.b (%a0)+
	jeq .L1333
	move.l (%a1),%d0
	subq.l #1,%d0
	tst.l %d0
	jeq .L1779
.L1333:
	lea (44,%a1),%a1
	addq.l #1,%a4
	cmp.l #sf_on+129,%a0
	jne .L1334
.L1791:
	lea zones+73,%a0
.L1336:
	mvz.b (%a0),%d0
	cmp.l #255,%d0
	jeq .L1335
	tst.b (%a5,%d0.l)
	jne .L1335
	move.b #-1,(%a0)
.L1335:
	lea (76,%a0),%a0
	cmp.l #zones+38985,%a0
	jne .L1336
	lea cands+140,%a0
.L1337:
	clr.b %d4
	clr.w (%a0)
	lea (176,%a0),%a0
	move.b %d4,-143(%a0)
	cmp.l #cands+11580,%a0
	jne .L1337
	pea 64.w
	moveq #-1,%d5
	pea 255.w
	move.l #-3000000,%d6
	pea kc
	jsr memset
	lea (12,%sp),%sp
	move.l %d5,prim
	clr.l best_cover
	move.l (%a2),%d0
	move.l %d2,%a0
	add.l #1187538310,%a0
	move.l %d6,best_vol
	move.l %d0,tx_size
	move.l (%a0),%d1
	move.l %d1,tx_clus
	cmp.l #1048576,%d0
	jhi .L1469
	move.l 132(%sp),%d7
	cmp.l #128,%d7
	jeq .L1553
	lea sf_vel,%a0
	move.b (%a0,%d7.l),%d0
	jeq .L1553
	clr.b %d2
	move.l 136(%sp),%a1
	moveq #83,%d3
	mvz.b %d0,%d0
	mvs.b (%a1),%d1
	move.l %d0,sf_v
	move.b %d2,has_layers
	cmp.l %d1,%d3
	jeq .L1780
.L1340:
	clr.l tx_at
	moveq #-1,%d3
	clr.l el_n
	moveq #-1,%d2
	clr.l %d7
	clr.l %d5
	lea starts,%a5
.L1342:
	jsr get_line
	tst.l %d0
	jeq .L1345
.L1783:
	lea line,%a1
	moveq #32,%d1
	mvs.b (%a1),%d0
	move.l %a1,%a2
	cmp.l %d0,%d1
	jne .L1373
.L1343:
	mvs.b 1(%a2),%d0
	addq.l #1,%a2
	moveq #32,%d6
	cmp.l %d0,%d6
	jeq .L1343
.L1373:
	pea .LC32
	move.l %a2,-(%sp)
	jsr (%a5)
	addq.l #8,%sp
	tst.l %d0
	jne .L1781
	tst.l %d2
	jlt .L1342
	pea .LC33
	move.l %a2,-(%sp)
	jsr (%a5)
	addq.l #8,%sp
	tst.l %d0
	jne .L1554
	pea .LC34
	move.l %a2,-(%sp)
	jsr (%a5)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1782
	addq.l #1,%d7
	jsr get_line
	tst.l %d0
	jne .L1783
.L1345:
	move.l el_n,%d3
	moveq #1,%d2
	cmp.l %d3,%d2
	jge .L1379
	move.l #el_pitch+4,%d6
	moveq #1,%d5
	move.l #el_c+1,%d4
	lea el_c,%a5
.L1375:
	move.l %d4,%a0
	move.l %d6,%a1
.L1374:
	move.l (%a1),%d0
	move.l -4(%a1),%d1
	cmp.l %d1,%d0
	jge .L1378
	move.b (%a0),%d2
	move.b -1(%a0),(%a0)
	move.l %d1,(%a1)
	move.l %d0,-(%a1)
	move.b %d2,-(%a0)
	cmp.l #el_c,%a0
	jne .L1374
.L1378:
	addq.l #1,%d5
	addq.l #4,%d6
	addq.l #1,%d4
	cmp.l %d5,%d3
	jne .L1375
.L1376:
	move.l %a5,%d0
	add.l %d3,%d0
	lea el_c,%a1
.L1382:
	mvs.b (%a1)+,%d1
	move.l #176,%d5
	muls.l %d5,%d1
	move.l %d1,%a0
	add.l #cands+140,%a0
	clr.b (%a0)
	cmp.l %a1,%d0
	jne .L1382
	move.l #el_pitch,%d4
	moveq #36,%d2
	move.l %d4,%a0
	move.l (%a0),%d6
	lea kc,%a4
.L1385:
	lea el_pitch+4,%a6
	clr.l %d1
	move.l %d6,%a2
.L1384:
	move.l %d1,%d5
	addq.l #1,%d1
	cmp.l %d1,%d3
	jle .L1383
	move.l (%a6)+,%a1
	lea 1(%a2,%a1.l),%a0
	move.l %a1,%a2
	move.l %a0,%d0
	jpl .L1828
	addq.l #1,%d0
.L1828:
	asr.l #1,%d0
	cmp.l %d0,%d2
	jge .L1384
.L1383:
	move.b (%a5,%d5.l),%d0
	lea cands,%a0
	addq.l #1,%d2
	move.l %d4,%a1
	lea (%a1,%d5.l*4),%a2
	mvs.b %d0,%d1
	move.b %d0,(%a4)+
	move.l #176,%d0
	muls.l %d0,%d1
	add.l %d1,%a0
	move.b 140(%a0),%d0
	move.l (%a2),136(%a0)
	lea (140,%a0),%a0
	addq.l #1,%d0
	move.b %d0,(%a0)
	cmp.l #kc+64,%a4
	jne .L1385
.L1341:
	lea same,%a6
.L1422:
	lea cands+140,%a0
	clr.l %d4
.L1389:
	tst.b (%a0)
	jeq .L1386
	tst.b 33(%a0)
	jeq .L1784
.L1386:
	addq.l #1,%d4
	lea (176,%a0),%a0
	moveq #65,%d0
	cmp.l %d4,%d0
	jne .L1389
	move.l %sp,%d3
	add.l #124,%d3
	lea cands+52,%a6
	lea src_at,%a2
.L1464:
	tst.b 88(%a6)
	jeq .L1423
	tst.b 89(%a6)
	jne .L1424
.L1573:
	clr.b %d0
.L1425:
	move.b %d0,89(%a6)
.L1423:
	lea (176,%a6),%a6
	cmp.l #cands+11492,%a6
	jne .L1464
	move.l 132(%sp),%a2
	moveq #1,%d4
	lea sf_layers,%a0
	moveq #-1,%d3
	lea has_layers,%a1
	moveq #-1,%d2
	move.b (%a1),(%a0,%a2.l)
	lea kc,%a1
	clr.l %d1
	move.l %a1,%a0
	move.l %d4,%d5
.L1468:
	move.b (%a0)+,%d4
	mvs.b %d4,%d0
	tst.b %d4
	jlt .L1467
	move.l #176,%d6
	muls.l %d6,%d0
	move.l %d0,%a2
	add.l #cands+141,%a2
	tst.b (%a2)
	jne .L1466
	st %d7
	move.b %d7,-1(%a0)
.L1467:
	addq.l #1,%d1
	moveq #64,%d6
	cmp.l %d1,%d6
	jne .L1468
.L1807:
	move.l %d5,84(%sp)
	tst.l %d2
	jlt .L1469
	move.l 132(%sp),%d7
	lea sf_bytes,%a4
	clr.l (%a4,%d7.l*4)
	tst.b cands+140.l
	jeq .L1576
	tst.b cands+141.l
	jne .L1785
.L1576:
	lea cands+140,%a2
	clr.l %d1
.L1475:
	lea (176,%a2),%a2
	addq.l #1,%d1
	move.l %a2,%a3
	moveq #65,%d7
	cmp.l %d1,%d7
	jeq .L1476
.L1787:
	tst.b (%a2)
	jeq .L1475
	tst.b 1(%a2)
	jeq .L1475
	lea cands+140,%a0
	clr.l %d0
.L1471:
	tst.b (%a0)
	jeq .L1473
	tst.b 1(%a0)
	jeq .L1473
	move.l 2(%a3),%d4
	cmp.l 2(%a0),%d4
	jeq .L1786
.L1473:
	addq.l #1,%d0
	lea (176,%a0),%a0
	cmp.l %d0,%d1
	jne .L1471
	move.l 26(%a3),%d5
	move.l 132(%sp),%d6
	add.l %d5,(%a4,%d6.l*4)
.L1804:
	lea (176,%a2),%a2
	addq.l #1,%d1
	move.l %a2,%a3
	moveq #65,%d7
	cmp.l %d1,%d7
	jne .L1787
.L1476:
	tst.l %d2
	jeq .L1483
	move.l %d2,%d0
	add.l %a1,%d0
	lea kc,%a0
.L1482:
	move.b (%a1,%d2.l),(%a0)+
	cmp.l %d0,%a0
	jne .L1482
.L1483:
	moveq #62,%d0
	cmp.l %d3,%d0
	jlt .L1481
	move.l %d3,%a0
	add.l #kc+1,%a0
.L1485:
	move.b (%a1,%d3.l),(%a0)+
	cmp.l #kc+64,%a0
	jne .L1485
.L1481:
	moveq #35,%d1
	clr.l %d6
	lea kc,%a2
	sub.l %a1,%d1
	move.l %a2,48(%sp)
	clr.l %d7
	clr.l 60(%sp)
	lea (zc.6),%a4
	move.l %d1,104(%sp)
	lea (zn.5),%a5
.L1484:
	move.l %d6,%d4
	add.l #36,%d4
	move.l 48(%sp),%a1
	move.b (%a1),52(%sp)
	mvs.b 52(%sp),%d3
	tst.l %d7
	jle .L1486
	move.l #176,%d1
	clr.l %d0
	muls.l %d3,%d1
	lea cands,%a2
	lea zn.5+75,%a0
	lea 55(%a2,%d1.l),%a1
.L1489:
	mvs.b (%a4,%d0.l),%d1
	cmp.l %d3,%d1
	jeq .L1788
.L1487:
	addq.l #1,%d0
	lea (76,%a0),%a0
	cmp.l %d0,%d7
	jne .L1489
.L1486:
	moveq #76,%d2
	muls.l %d7,%d2
	pea 76.w
	move.l #65536,%a3
	clr.l -(%sp)
	move.l %d2,%a2
	add.l #zn.5,%a2
	move.l %a2,-(%sp)
	jsr memset
	move.w #4096,%d0
	move.b 147(%sp),73(%a2)
	move.l %a3,36(%a2)
	lea (12,%sp),%sp
	move.w %d0,68(%a2)
	move.l %d2,%a2
	add.l #zn.5+70,%a2
	move.w #258,(%a2)
	tst.l %d3
	jge .L1789
	lea (%a5,%d2.l),%a1
	moveq #19,%d5
	muls.l %d7,%d5
	move.b 52(%sp),%d2
	moveq #31,%d3
	and.l %d6,%d3
	move.l #1024,%d0
	move.l %d0,64(%sp)
	move.l #1088,%d1
	move.l 60(%sp),%d0
	add.l #255,%d0
	move.l %d5,%a0
	move.l %d6,%d5
	asr.l #5,%d5
	clr.l 56(%sp)
	and.l #-256,%d0
	move.b %d2,(%a4,%d7.l)
	move.l %d5,%a2
	moveq #1,%d2
	move.l %d1,32(%a1)
	lea 15(%a2,%a0.l),%a0
	lsl.l %d3,%d2
	move.l 56(%sp),%a2
	addq.l #1,%d7
	move.l 64(%sp),%a3
	move.b %d4,75(%a1)
	add.l #128,%d0
	add.l %d4,%d0
	move.l %d0,24(%a1)
	add.l %d1,%d0
	move.l %a2,56(%a1)
	or.l %d2,(%a5,%a0.l*4)
	move.l %a3,52(%a1)
	move.l %d0,60(%sp)
	cmp.l #268435456,%d0
	jhi .L1469
.L1490:
	addq.l #1,%d6
	moveq #64,%d0
	addq.l #1,48(%sp)
	cmp.l %d6,%d0
	jne .L1484
.L1808:
	cmp.l #512,%d7
	jhi .L1771
	sub.l %a2,%a2
	tst.l %d7
	jeq .L1547
.L1546:
	move.l %a2,%d1
	moveq #76,%d2
	muls.l %d2,%d1
	sub.l %a0,%a0
	move.l %d1,%a1
	add.l #zones+73,%a1
.L1548:
	mvz.b (%a1),%d0
	lea (76,%a1),%a1
	cmp.l #255,%d0
	jne .L1790
	addq.l #1,%a0
	cmp.l %d7,%a0
	jne .L1548
.L1544:
	moveq #76,%d0
	add.l #zones,%d1
	muls.l %d7,%d0
	move.l %d0,-(%sp)
	move.l %a5,-(%sp)
	move.l %d1,-(%sp)
	jsr memcpy
	lea (12,%sp),%sp
.L1547:
	lea sf_n,%a0
	lea (87,%sp),%a3
	moveq #2,%d0
	move.l 132(%sp),%a1
	move.l 84(%sp),%d2
	move.l 60(%sp),%d1
	add.l #256,%d1
	move.b %d7,(%a0,%a1.l)
	move.l 148(%sp),%a1
	add.l %d2,%d2
	move.l 148(%sp),%a0
	move.b (%a3),5(%a1)
	move.l 148(%sp),%a3
	move.b %d0,4(%a1)
	moveq #16,%d0
	lea (10,%a1),%a1
	lea (14,%a0),%a0
	move.b %d0,-4(%a1)
	move.b %d2,7(%a3)
	move.l 132(%sp),%d2
	clr.l %d0
	lea sf_total,%a3
	move.l %d1,(%a3,%d2.l*4)
	lea sf_base,%a3
	move.w %a2,(%a3,%d2.l*2)
	lea (87,%sp),%a3
	move.l %d1,(%a1)
	moveq #1,%d1
	clr.l (%a0)
	lea sf_ch,%a2
	lea sf_on,%a0
	move.b (%a3),(%a2,%d2.l)
	move.b %d1,(%a0,%d2.l)
	movem.l (%sp),#31996
	lea (128,%sp),%sp
	rts
.L1778:
	clr.b %d1
	move.l %a1,96(%sp)
	move.l 132(%sp),%a1
	lea sf_on,%a0
	lea sf_on,%a5
	lea sf_n,%a4
	addq.l #1,sf_gen
	move.b %d1,(%a0,%a1.l)
	lea sf_n,%a0
	move.b %d1,(%a0,%a1.l)
	move.b %d1,sf_xnew
	move.l %a5,%a0
	move.l #1187580544,%a1
	jra .L1334
.L1779:
	clr.b %d3
	clr.b (%a4)
	lea (44,%a1),%a1
	addq.l #1,%a4
	move.b %d3,-1(%a0)
	cmp.l #sf_on+129,%a0
	jne .L1334
	jra .L1791
.L1781:
	move.l %d2,%d4
	moveq #63,%d7
	addq.l #1,%d4
	cmp.l %d4,%d7
	jlt .L1345
	move.l #176,%d6
	moveq #-1,%d3
	muls.l %d4,%d6
	pea 136.w
	moveq #1,%d5
	clr.l -(%sp)
	addq.l #2,%d2
	clr.l %d7
	move.l %d6,%a2
	add.l #cands,%a2
	move.l %a2,-(%sp)
	jsr memset
	move.l %d3,8(%a2)
	move.l %d3,4(%a2)
	move.l %d2,el_n
	moveq #-1,%d0
	lea cands,%a0
	move.l %d0,(%a0,%d6.l)
	move.l #100000,%d1
	move.l %d0,12(%a2)
	moveq #127,%d0
	move.l %d0,24(%a2)
	moveq #60,%d0
	lea el_pitch,%a1
	add.l #140,%d6
	move.l %d0,(%a1,%d4.l*4)
	move.l %d1,48(%a2)
	move.w #256,%d0
	moveq #1,%d1
	lea cands,%a1
	lea el_c,%a0
	lea (12,%sp),%sp
	move.l %d4,%d2
	move.w %d0,(%a1,%d6.l)
	move.b %d1,52(%a2)
	move.b %d4,(%a0,%d4.l)
	jra .L1342
.L1784:
	move.b (%a3),%d1
	clr.l %d0
	lea dirpath,%a2
	tst.b %d1
	jeq .L1388
.L1387:
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	move.b (%a3,%d0.l),%d1
	jeq .L1388
	cmp.l #259,%d0
	jne .L1387
.L1388:
	move.l #176,%d1
	clr.l %d6
	muls.l %d1,%d4
	lea cands,%a0
	move.b 64(%a0,%d4.l),%d1
	jeq .L1393
	move.l %d4,%a1
	clr.l %d6
	add.l #cands+65,%a1
	sub.l %a0,%a0
.L1395:
	mvs.b %d1,%d1
	addq.l #1,%a0
	moveq #47,%d2
	cmp.l %d1,%d2
	jeq .L1792
	move.b (%a1)+,%d1
	jne .L1395
.L1800:
	tst.l %d6
	jeq .L1393
	tst.l %d0
	jeq .L1396
	mvs.b -1(%a2,%d0.l),%d1
	moveq #47,%d3
	cmp.l %d1,%d3
	jeq .L1563
.L1396:
	moveq #47,%d5
	move.l %d0,%d3
	addq.l #1,%d3
	move.b %d5,(%a2,%d0.l)
.L1397:
	moveq #1,%d0
	cmp.l %d6,%d0
	jeq .L1793
	move.l %d6,%d2
	subq.l #1,%d2
	move.l %d2,-(%sp)
	move.l %d4,%d7
	add.l #cands+64,%d7
	move.l %d7,-(%sp)
	move.l %d3,%a0
	add.l #dirpath,%a0
	move.l %a0,-(%sp)
	jsr memcpy
	lea (12,%sp),%sp
	move.l %d2,%d0
	add.l %d3,%d0
.L1393:
	clr.b %d1
	move.l %d4,%d7
	clr.l %d5
	add.l #cands+64,%d7
	lea cands+140,%a4
	move.b %d1,(%a2,%d0.l)
	sub.l %a2,%a2
.L1413:
	tst.b (%a4)
	jeq .L1399
	tst.b 33(%a4)
	jeq .L1794
.L1399:
	addq.l #1,%d5
	lea (176,%a4),%a4
	moveq #65,%d3
	lea (176,%a2),%a2
	cmp.l %d5,%d3
	jne .L1413
.L1801:
	move.l 1187521550,%a0
	pea dctx
	pea dirpath
	jsr (%a0)
	addq.l #8,%sp
	tst.l %d0
	jge .L1416
.L1420:
	lea cands+173,%a0
	mvz.b (%a0),%d0
	subq.l #1,%d0
	tst.l %d0
	jeq .L1795
.L1421:
	lea (176,%a0),%a0
	cmp.l #cands+11613,%a0
	jeq .L1422
.L1774:
	mvz.b (%a0),%d0
	subq.l #1,%d0
	tst.l %d0
	jne .L1421
	jra .L1795
.L1424:
	clr.b %d2
	move.l 90(%a6),%d4
	clr.l %d5
	clr.l 94(%a6)
	clr.l 110(%a6)
	move.b %d2,120(%a6)
	clr.l %d2
.L1427:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l %d2,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	move.l %d2,%d1
	addq.l #1,%d2
	lsl.l #3,%d1
	tst.l %a0
	jeq .L1426
	mvz.b (%a0),%d0
	lsl.l %d1,%d0
	or.l %d0,%d5
.L1426:
	moveq #4,%d6
	cmp.l %d2,%d6
	jne .L1427
	cmp.l #1179011410,%d5
	jne .L1573
	clr.l %d5
	clr.l %d2
.L1430:
	move.l %d3,-(%sp)
	move.l %d2,%d0
	addq.l #8,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	move.l %d2,%d1
	addq.l #1,%d2
	lsl.l #3,%d1
	tst.l %a0
	jeq .L1429
	mvz.b (%a0),%d0
	lsl.l %d1,%d0
	or.l %d0,%d5
.L1429:
	moveq #4,%d7
	cmp.l %d2,%d7
	jne .L1430
	cmp.l #1163280727,%d5
	jne .L1573
	clr.l %d5
	clr.l %d2
.L1432:
	move.l %d3,-(%sp)
	move.l %d2,%d0
	addq.l #4,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	move.l %d2,%d1
	addq.l #1,%d2
	lsl.l #3,%d1
	tst.l %a0
	jeq .L1431
	mvz.b (%a0),%d0
	lsl.l %d1,%d0
	or.l %d0,%d5
.L1431:
	moveq #4,%d0
	cmp.l %d2,%d0
	jne .L1432
	addq.l #8,%d5
	move.l %d5,114(%a6)
	moveq #19,%d1
	cmp.l %d5,%d1
	jcc .L1796
	move.w #12,%a3
	moveq #39,%d7
	moveq #20,%d6
	clr.l 52(%sp)
	move.l %d7,48(%sp)
	move.l %d5,%a4
.L1433:
	clr.l %d5
	clr.l %d2
.L1436:
	move.l %d3,-(%sp)
	move.l %a3,%d0
	add.l %d2,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	move.l %d2,%d1
	addq.l #1,%d2
	lsl.l #3,%d1
	tst.l %a0
	jeq .L1435
	mvz.b (%a0),%d0
	lsl.l %d1,%d0
	or.l %d0,%d5
.L1435:
	moveq #4,%d7
	cmp.l %d2,%d7
	jne .L1436
	lea (4,%a3),%a5
	clr.l %d7
	clr.l %d2
.L1438:
	move.l %d3,-(%sp)
	move.l %a5,-(%sp)
	move.l %a5,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%a5
	tst.l %a0
	jeq .L1437
	mvz.b (%a0),%d0
	lsl.l %d7,%d0
	or.l %d0,%d2
.L1437:
	addq.l #8,%d7
	moveq #32,%d0
	cmp.l %d7,%d0
	jne .L1438
	cmp.l #544501094,%d5
	jeq .L1797
	cmp.l #1635017060,%d5
	jeq .L1798
	cmp.l #1819307379,%d5
	jeq .L1799
.L1450:
	cmp.l %a4,%d2
	jhi .L1434
	addq.l #1,%d2
	moveq #-2,%d5
	and.l %d5,%d2
	lea 8(%a3,%d2.l),%a3
	move.l %a3,%d6
	addq.l #8,%d6
	cmp.l %a4,%d6
	jhi .L1434
	subq.l #1,48(%sp)
	tst.l 48(%sp)
	jne .L1433
.L1434:
	tst.l 94(%a6)
	jeq .L1573
	tst.l 110(%a6)
	jeq .L1573
	mvz.b 119(%a6),%d1
	mvz.b 118(%a6),%d0
	mulu.w %d1,%d0
	move.l 52(%sp),%d1
	divu.l %d0,%d1
	move.l %d1,98(%a6)
	tst.b 2(%a6)
	jeq .L1458
	moveq #1,%d6
	move.l 4(%a6),102(%a6)
	move.l 8(%a6),106(%a6)
	move.b %d6,120(%a6)
.L1458:
	tst.b (%a6)
	jeq .L1459
	clr.b %d7
	move.b %d7,120(%a6)
	cmp.l 106(%a6),%d1
	jcc .L1461
	move.l %d1,106(%a6)
.L1462:
	tst.b 120(%a6)
	jeq .L1461
	move.l 102(%a6),%d1
	addq.l #1,%d1
	cmp.l 106(%a6),%d1
	jcs .L1461
	clr.b %d1
	move.b %d1,120(%a6)
.L1461:
	cmp.l 52(%sp),%d0
	sls %d0
	neg.l %d0
	move.b %d0,89(%a6)
	jra .L1423
.L1799:
	moveq #59,%d7
	cmp.l %d2,%d7
	jcc .L1450
	sub.l %a5,%a5
	move.l %a3,%d5
	clr.l %d6
	add.l #36,%d5
	move.l %a5,%d7
.L1453:
	move.l %d3,-(%sp)
	move.l %d5,-(%sp)
	move.l %d5,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%d5
	tst.l %a0
	jeq .L1452
	mvz.b (%a0),%d0
	lsl.l %d7,%d0
	or.l %d0,%d6
.L1452:
	addq.l #8,%d7
	moveq #32,%d0
	cmp.l %d7,%d0
	jne .L1453
	tst.l %d6
	jeq .L1450
	sub.l %a5,%a5
	move.l %a3,%d6
	clr.l %d5
	add.l #52,%d6
	move.l %a5,%d7
.L1455:
	move.l %d3,-(%sp)
	move.l %d6,-(%sp)
	move.l %d6,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%d6
	tst.l %a0
	jeq .L1454
	mvz.b (%a0),%d0
	lsl.l %d5,%d0
	or.l %d0,%d7
.L1454:
	addq.l #8,%d5
	moveq #32,%d1
	cmp.l %d5,%d1
	jne .L1455
	move.l %d7,102(%a6)
	sub.l %a5,%a5
	move.l %a3,%d6
	clr.l %d5
	add.l #56,%d6
	move.l %a5,%d7
.L1457:
	move.l %d3,-(%sp)
	move.l %d6,-(%sp)
	move.l %d6,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%d6
	tst.l %a0
	jeq .L1456
	mvz.b (%a0),%d0
	lsl.l %d5,%d0
	or.l %d0,%d7
.L1456:
	addq.l #8,%d5
	moveq #32,%d0
	cmp.l %d5,%d0
	jne .L1457
	moveq #1,%d1
	move.l %d7,%a5
	addq.l #1,%a5
	move.l %a5,106(%a6)
	move.b %d1,120(%a6)
	jra .L1450
.L1792:
	move.b (%a1)+,%d1
	move.l %a0,%d6
	tst.b %d1
	jne .L1395
	jra .L1800
.L1794:
	sub.l %a1,%a1
	tst.l %d6
	jeq .L1401
	move.l %d7,%a0
	sub.l %a1,%a1
	move.l %d5,44(%sp)
.L1400:
	move.l %a0,%a5
	sub.l %d4,%a5
	mvs.b (%a5,%a2.l),%d0
	moveq #25,%d5
	mvs.b (%a0)+,%d1
	move.l %d0,%d3
	add.l #-97,%d3
	move.l %d1,%a5
	move.l %d1,%d2
	lea (-97,%a5),%a5
	cmp.l %d3,%d5
	jcs .L1402
	add.l #-32,%d0
	cmp.l %a5,%d5
	jcc .L1403
	moveq #92,%d1
	cmp.l %d2,%d1
	jeq .L1767
.L1406:
	cmp.l %d2,%d0
	jne .L1767
.L1407:
	addq.l #1,%a1
	cmp.l %a1,%d6
	jne .L1400
	move.l 44(%sp),%d5
.L1401:
	move.l #176,%d0
	muls.l %d5,%d0
	lea cands,%a0
	add.l %d0,%a0
	move.b 64(%a1,%a0.l),%d0
	jeq .L1410
	lea 65(%a1,%a2.l),%a0
	add.l #cands,%a0
.L1411:
	mvs.b %d0,%d0
	moveq #47,%d1
	cmp.l %d0,%d1
	jeq .L1399
	move.b (%a0)+,%d0
	jne .L1411
.L1410:
	moveq #1,%d2
	move.b %d6,34(%a4)
	addq.l #1,%d5
	lea (176,%a4),%a4
	moveq #65,%d3
	lea (176,%a2),%a2
	move.b %d2,-143(%a4)
	cmp.l %d5,%d3
	jne .L1413
	jra .L1801
.L1767:
	move.l 44(%sp),%d5
	cmp.l %d6,%a1
	jcc .L1401
	addq.l #1,%d5
	lea (176,%a4),%a4
	moveq #65,%d3
	lea (176,%a2),%a2
	cmp.l %d5,%d3
	jne .L1413
	jra .L1801
.L1803:
	lea cands+140,%a2
.L1418:
	tst.b (%a2)
	jeq .L1417
	mvz.b 33(%a2),%d0
	subq.l #1,%d0
	tst.l %d0
	jeq .L1802
.L1417:
	lea (176,%a2),%a2
	cmp.l #cands+11580,%a2
	jne .L1418
.L1416:
	move.l 1187521614,%a0
	pea drec
	pea dctx
	jsr (%a0)
	addq.l #8,%sp
	tst.l %d0
	jne .L1420
	tst.b drec+269.l
	jne .L1416
	jra .L1803
.L1795:
	move.b #2,(%a0)
	lea (176,%a0),%a0
	cmp.l #cands+11613,%a0
	jne .L1774
	jra .L1422
.L1802:
	mvz.b 34(%a2),%d0
	pea drec
	pea -76(%a2,%d0.l)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1417
	moveq #1,%d5
	lea drec+286,%a0
	lea (176,%a2),%a2
	move.b %d5,-175(%a2)
	move.l (%a0),%d0
	move.l %d0,-174(%a2)
	cmp.l #cands+11580,%a2
	jne .L1418
	jra .L1416
.L1563:
	move.l %d0,%d3
	jra .L1397
.L1786:
	cmp.l %d0,%d1
	jne .L1475
	move.l 26(%a3),%d5
	move.l 132(%sp),%d6
	add.l %d5,(%a4,%d6.l*4)
	jra .L1804
.L1785:
	move.l cands+166,%d0
	moveq #1,%d1
	lea cands+316,%a2
	move.l %a2,%a3
	add.l %d0,(%a4,%d7.l*4)
	tst.b cands+316.l
	jeq .L1475
	tst.b cands+317.l
	jeq .L1475
	lea cands+140,%a0
	clr.l %d0
	jra .L1471
.L1566:
	moveq #47,%d0
.L1403:
	move.l %d1,%d2
	add.l #-32,%d2
	cmp.l %d2,%d0
	jeq .L1407
	jra .L1767
.L1402:
	moveq #92,%d3
	cmp.l %d0,%d3
	jeq .L1805
	moveq #25,%d3
	cmp.l %a5,%d3
	jcc .L1403
	moveq #92,%d5
	cmp.l %d1,%d5
	jne .L1406
	moveq #47,%d2
	cmp.l %d2,%d0
	jeq .L1407
	jra .L1767
.L1805:
	moveq #25,%d5
	cmp.l %a5,%d5
	jcc .L1566
	cmp.l %d1,%d3
	jeq .L1407
	moveq #47,%d0
	cmp.l %d2,%d0
	jeq .L1407
	jra .L1767
.L1466:
	tst.l %d2
	jlt .L1806
.L1549:
	move.l %d0,%a2
	add.l #cands+170,%a2
	mvz.b (%a2),%d0
	move.l %d1,%d3
	subq.l #2,%d0
	tst.l %d0
	jne .L1467
	moveq #2,%d5
	addq.l #1,%d1
	moveq #64,%d6
	cmp.l %d1,%d6
	jne .L1468
	jra .L1807
.L1806:
	move.l %d1,%d2
	jra .L1549
.L1798:
	move.l %d6,94(%a6)
	move.l %d2,52(%sp)
	jra .L1450
.L1797:
	sub.l %a5,%a5
	clr.l %d5
	move.l %a5,%d7
.L1441:
	move.l %d3,-(%sp)
	move.l %d6,%d0
	add.l %d5,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	move.l %d5,%d1
	addq.l #1,%d5
	lsl.l #3,%d1
	tst.l %a0
	jeq .L1440
	mvz.b (%a0),%d0
	lsl.l %d1,%d0
	or.l %d0,%d7
.L1440:
	moveq #4,%d1
	cmp.l %d5,%d1
	jne .L1441
	move.l %d7,%d1
	clr.l %d6
	clr.w %d1
	swap %d1
	mvz.w %d7,%d7
	lea (12,%a3),%a5
	clr.l %d5
	move.b %d1,118(%a6)
.L1443:
	move.l %d3,-(%sp)
	move.l %a5,-(%sp)
	move.l %a5,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%a5
	tst.l %a0
	jeq .L1442
	mvz.b (%a0),%d0
	lsl.l %d6,%d0
	or.l %d0,%d5
.L1442:
	addq.l #8,%d6
	moveq #32,%d0
	cmp.l %d6,%d0
	jne .L1443
	move.l %d5,110(%a6)
	lea (20,%a3),%a5
	clr.l %d6
	clr.l %d5
.L1445:
	move.l %d3,-(%sp)
	move.l %a5,-(%sp)
	move.l %a5,-(%sp)
	move.l %d4,-(%sp)
	pea rds+32
	jsr (%a2)
	lea (20,%sp),%sp
	addq.l #1,%a5
	tst.l %a0
	jeq .L1444
	mvz.b (%a0),%d0
	lsl.l %d6,%d0
	or.l %d0,%d5
.L1444:
	addq.l #8,%d6
	moveq #32,%d1
	cmp.l %d6,%d1
	jne .L1445
	moveq #19,%d6
	moveq #1,%d0
	lsr.l %d6,%d5
	move.b %d5,119(%a6)
	cmp.l %d7,%d0
	jeq .L1446
	cmp.l #65534,%d7
	jne .L1573
.L1446:
	move.b 118(%a6),%d0
	moveq #1,%d1
	subq.l #1,%d0
	mvz.b %d0,%d0
	cmp.l %d0,%d1
	jcs .L1573
	subq.l #1,%d5
	mvz.b %d5,%d5
	moveq #2,%d6
	cmp.l %d5,%d6
	jcs .L1573
	move.l 110(%a6),%d0
	add.l #-4000,%d0
	cmp.l #96000,%d0
	jls .L1450
	clr.b %d0
	jra .L1425
.L1788:
	tst.l %d3
	jlt .L1488
	tst.b (%a1)
	jne .L1487
	mvz.b (%a0),%d2
	move.l %d4,%d1
	sub.l %d2,%d1
	add.l #36,%d1
	moveq #60,%d2
	cmp.l %d1,%d2
	jcs .L1487
.L1488:
	cmp.l %d7,%d0
	jge .L1486
	moveq #31,%d1
	moveq #19,%d3
	and.l %d6,%d1
	muls.l %d3,%d0
	move.l %d6,%d2
	asr.l #5,%d2
	addq.l #1,%d6
	addq.l #1,48(%sp)
	move.l %d2,%a1
	lea 15(%a1,%d0.l),%a0
	moveq #1,%d0
	lsl.l %d1,%d0
	or.l %d0,(%a5,%a0.l*4)
	moveq #64,%d0
	cmp.l %d6,%d0
	jne .L1484
	jra .L1808
.L1469:
	movem.l (%sp),#31996
	moveq #-10,%d0
	lea (128,%sp),%sp
	rts
.L1789:
	move.l 48(%sp),%a0
	move.l %d4,%d0
	move.l 104(%sp),%a1
.L1493:
	mvs.b (%a0)+,%d1
	cmp.l %d3,%d1
	jeq .L1809
	cmp.l #kc+64,%a0
	jne .L1493
.L1812:
	move.l #176,%d1
	muls.l %d3,%d1
	moveq #24,%d3
	move.l %d1,%a0
	add.l #cands+136,%a0
	move.l %d1,68(%sp)
	move.l (%a0),%a0
	move.l %d0,%d1
	sub.l %a0,%d1
	cmp.l %d1,%d3
	jlt .L1494
	move.l %d4,%d1
	moveq #-36,%d5
	sub.l %a0,%d1
	cmp.l %d1,%d5
	jgt .L1494
	cmp.l #128,%a0
	jcc .L1494
	move.l %a0,%d1
	clr.l %d0
	move.l 68(%sp),%a0
	add.l #cands,%a0
	tst.b 55(%a0)
	jeq .L1581
.L1818:
	move.l 16(%a0),%d0
	moveq #100,%d5
	move.l 68(%sp),%a0
	add.l #cands,%a0
	move.l 36(%a0),%d1
	move.l 162(%a0),%a1
	divs.l %d5,%d1
	moveq #15,%d5
	move.l %a1,%d3
	lsl.l %d5,%d3
	move.l #1000,%d5
	muls.l %d5,%d0
	move.l %d1,%a0
	move.l #44100,%d1
	moveq #15,%d5
	pea (%a0,%d0.l)
	divu.l %d1,%d3
	jsr pow2ms
	lea 36(%a5,%d2.l),%a0
	addq.l #4,%sp
	move.l %d0,%d1
	lsr.l %d5,%d1
	and.l #32767,%d0
	muls.l %d3,%d1
	muls.l %d3,%d0
	lsr.l %d5,%d0
	add.l %d1,%d0
	moveq #1,%d1
	cmp.l %d0,%d1
	jcs .L1749
.L1819:
	moveq #1,%d0
.L1499:
	move.l 68(%sp),%a3
	lea cands,%a1
	move.l %d0,(%a0)
	move.l #23916,%d0
	move.l 32(%a1,%a3.l),%d1
	cmp.l #12000,%d1
	jgt .L1500
	cmp.l #-96000,%d1
	jge .L1501
	move.l #-96000,%d1
.L1501:
	move.l #1993,%d0
	muls.l %d0,%d1
	move.l #1000,%d3
	move.l %d1,%d0
	divs.l %d3,%d0
.L1500:
	move.l %d0,-(%sp)
	jsr pow2ms
	addq.l #4,%sp
	move.l 68(%sp),%a1
	add.l #cands,%a1
	lea (142,%a1),%a0
	move.l %d0,%d1
	lsr.l #5,%d1
	move.l (%a0),(%a5,%d2.l)
	move.l 150(%a1),%a3
	lea (%a5,%d2.l),%a0
	move.w %d1,68(%a0)
	move.l %a3,8(%a0)
	move.l 28(%a1),%d0
	move.l 146(%a1),4(%a0)
	move.l 68(%sp),%d1
	add.l #170,%d1
	lea cands,%a1
	move.w (%a1,%d1.l),(%a2)
	cmp.l %a3,%d0
	jcs .L1502
	clr.l %d0
.L1502:
	move.l 68(%sp),%a1
	add.l #cands,%a1
	move.b 172(%a1),%d5
	move.l 154(%a1),%d1
	move.l 158(%a1),%d3
	lea (%a5,%d2.l),%a0
	lea (12,%a0),%a2
	move.l %d1,16(%a0)
	move.l %d3,20(%a0)
	move.l %d0,(%a2)
	move.b %d5,72(%a0)
	jeq .L1503
	move.l %d3,%a0
	sub.l %d1,%a0
	cmp.l %d3,%d0
	jcs .L1504
	lea (4095,%a0),%a3
	move.l %a3,%d3
	move.l %a0,%d5
	remu.l %d5,%d0:%d3
	clr.l (%a2)
	move.l 136(%sp),%a2
	move.l %d1,56(%sp)
	move.l %d0,%a1
	move.l %a3,%d0
	sub.l %a1,%d0
	add.l 56(%sp),%d0
	mvs.b (%a2),%d3
	move.l %d0,64(%sp)
	moveq #69,%d0
	cmp.l %d3,%d0
	jeq .L1810
.L1511:
	move.l 68(%sp),%a2
	lea cands,%a1
	move.l 44(%a1,%a2.l),%d3
	tst.l %d3
	jle .L1537
.L1594:
	move.w #-1,%a1
.L1508:
	move.w #1000,%a2
	move.l 68(%sp),%a0
	add.l #cands,%a0
	cmp.l 48(%a0),%a2
	jlt .L1533
	move.l 36(%a5,%d2.l),%d0
	lsr.l #1,%d0
	move.l #11332,%d1
	moveq #15,%d5
	move.l 40(%a0),%a2
	muls.l %d0,%d1
	lsr.l %d5,%d1
	move.l %d1,%a3
	add.l %d0,%a3
	tst.l %a2
	jlt .L1811
	cmp.l #200000,%a2
	jle .L1535
	move.l #200000,%a2
.L1535:
	moveq #100,%d5
	move.l %a3,%d1
	divu.l %d5,%d1
	moveq #10,%d0
	remu.l %d0,%d5:%d3
	divu.l %d0,%d3
	move.l %d3,44(%sp)
	move.l %d5,%a0
	move.l %a2,%d3
	remu.l %d0,%d5:%d3
	divu.l %d0,%d3
	move.l %a0,%d0
	muls.l %d1,%d0
	move.l %d3,%a2
	move.l 44(%sp),%d3
	move.l %d0,%a0
	move.l %d5,%d0
	move.l %a2,%d5
	muls.l %d1,%d3
	muls.l %d1,%d5
	muls.l %d1,%d0
	move.l %a0,%d1
	move.l %d3,44(%sp)
	moveq #10,%d3
	move.l %d5,%a2
	divu.l %d3,%d1
	move.l %d1,%a0
	divu.l %d3,%d0
	moveq #63,%d3
	move.l 44(%sp),%d1
	lea 1(%a0,%d1.l),%a0
	add.l %a2,%d0
	cmp.l %a0,%d3
	jcc .L1586
	move.l %a0,%d1
.L1536:
	lea (%a5,%d2.l),%a2
	move.l 60(%sp),%d5
	move.l %d0,40(%a2)
	move.l %d1,44(%a2)
	add.l %a0,%d0
	cmp.l #134217728,%d5
	jls .L1587
	moveq #4,%d1
.L1538:
	lea (%a5,%d2.l),%a0
	tst.b 72(%a0)
	jeq .L1539
	move.l %a3,%d3
	muls.l %d3,%d1
	cmp.l %d0,%d1
	jcc .L1539
	move.l 20(%a0),%d3
	sub.l 16(%a0),%d3
	cmp.l 56(%sp),%d1
	jls .L1588
	move.l %d3,%d0
	subq.l #1,%d0
	sub.l 56(%sp),%d0
	add.l %d1,%d0
	move.l %d0,%d5
	remu.l %d3,%d1:%d5
	sub.l %d1,%d0
	add.l 56(%sp),%d0
.L1540:
	move.l %d3,%a2
	lea (4095,%a2),%a2
	move.l %a2,%d1
	remu.l %d3,%d5:%d1
	lea (%a5,%d2.l),%a0
	move.l %d0,48(%a0)
	move.l %a2,%d1
	sub.l %d5,%d1
	add.l %d0,%d1
	move.l %d1,%a1
	lea (64,%a1),%a1
	move.l %d1,64(%sp)
	move.l %a1,56(%sp)
	move.l %a1,28(%a0)
	tst.l %d0
	jeq .L1541
	move.l %a1,%d1
	moveq #19,%d5
	lea (%a5,%d2.l),%a1
	moveq #31,%d3
	muls.l %d7,%d5
	move.b 52(%sp),%d2
	and.l %d6,%d3
	move.l %d0,56(%sp)
	move.l 60(%sp),%d0
	add.l #255,%d0
	and.l #-256,%d0
	move.l 64(%sp),%a3
	move.l %d5,%a0
	move.l %d6,%d5
	asr.l #5,%d5
	move.b %d4,75(%a1)
	move.l %d1,32(%a1)
	move.b %d2,(%a4,%d7.l)
	move.l %d5,%a2
	moveq #1,%d2
	lea 15(%a2,%a0.l),%a0
	move.l %a3,52(%a1)
	lsl.l %d3,%d2
	add.l #128,%d0
	add.l %d4,%d0
	move.l %d0,24(%a1)
	move.l 56(%sp),%a2
	add.l %d1,%d0
	addq.l #1,%d7
	move.l %d0,60(%sp)
	move.l %a2,56(%a1)
	or.l %d2,(%a5,%a0.l*4)
	cmp.l #268435456,%d0
	jls .L1490
	jra .L1469
.L1809:
	move.l %a1,%d0
	add.l %a0,%d0
	cmp.l #kc+64,%a0
	jne .L1493
	jra .L1812
.L1528:
	move.l 44(%sp),%a0
	addq.l #1,%d4
	addq.l #2,44(%sp)
	move.w %d0,(%a0)+
	moveq #64,%d0
	cmp.l %d4,%d0
	jne .L1532
	move.l 100(%sp),%d1
	moveq #1,%d6
	clr.l %d4
	move.l %d1,44(%sp)
.L1530:
	move.l 80(%sp),%a1
	move.l %d4,%d5
	mvz.b (%a2),%d0
	lsr.l #1,%d5
	move.l (%a1),%d3
	add.l #-32,%d3
	move.l 72(%sp),%a1
	add.l %d5,%d3
	move.l 76(%sp),%a3
	mvz.b (%a1),%d1
	move.w %d1,%d7
	subq.l #2,%d1
	mulu.w %d0,%d7
	muls.l %d7,%d3
	add.l (%a3),%d3
	tst.l %d1
	jeq .L1813
.L1521:
	tst.l %d0
	jeq .L1522
	lea (124,%sp),%a3
	clr.l %d7
	lea src_at,%a6
.L1524:
	pea 120(%sp)
	move.l %d3,%d0
	add.l %d7,%d0
	move.l %d0,-(%sp)
	move.l %d0,-(%sp)
	move.l (%a5,%d2.l),-(%sp)
	pea rds+32
	jsr (%a6)
	lea (20,%sp),%sp
	tst.l %a0
	jeq .L1584
	move.b (%a0),%d0
.L1523:
	mvz.b (%a2),%d1
	move.b %d0,(%a3)+
	addq.l #1,%d7
	cmp.l %d7,%d1
	jhi .L1524
	moveq #2,%d0
	cmp.l %d1,%d0
	jeq .L1814
	subq.l #3,%d1
	tst.l %d1
	jeq .L1815
.L1522:
	mvz.b 124(%sp),%d0
	add.l #-128,%d0
	lsl.l #8,%d0
.L1527:
	tst.l %d6
	jeq .L1528
	move.l 44(%sp),%a1
	moveq #31,%d3
	move.l %d5,%d7
	sub.l %d5,%d3
	addq.l #1,%d7
	mvs.w (%a1),%d1
	muls.l %d7,%d0
	muls.l %d3,%d1
	add.l %d1,%d0
	tst.l %d0
	jlt .L1816
	asr.l #5,%d0
	move.l 44(%sp),%a3
	addq.l #1,%d4
	addq.l #2,44(%sp)
	move.w %d0,(%a3)+
	moveq #64,%d0
	cmp.l %d4,%d0
	jne .L1530
.L1827:
	move.b sf_xnew,%d0
	move.l 68(%sp),%a1
	move.l 88(%sp),%d1
	addq.l #1,%d1
	move.b %d1,74(%a5,%d2.l)
	lea cands,%a0
	move.l 44(%a0,%a1.l),%d3
	lea (91,%sp),%a2
	lea sf_xlist,%a0
	move.l 108(%sp),%d7
	mvz.b %d0,%d1
	addq.l #1,%d0
	move.b %d0,sf_xnew
	move.l 112(%sp),%d4
	move.b (%a2),(%a0,%d1.l)
	move.l 116(%sp),%d6
	tst.l %d3
	jgt .L1594
	move.w #-1,%a1
.L1533:
	tst.b 72(%a5,%d2.l)
	jeq .L1509
.L1537:
	move.l 64(%sp),%d1
	add.l #64,%d1
	move.l %d1,28(%a5,%d2.l)
	moveq #19,%d5
	lea (%a5,%d2.l),%a1
	moveq #31,%d3
	muls.l %d7,%d5
	move.b 52(%sp),%d2
	move.l %d1,32(%a1)
	and.l %d6,%d3
	move.l 60(%sp),%d0
	add.l #255,%d0
	and.l #-256,%d0
	move.l %d5,%a0
	move.l %d6,%d5
	asr.l #5,%d5
	move.l 64(%sp),%a3
	move.b %d4,75(%a1)
	move.b %d2,(%a4,%d7.l)
	move.l %d5,%a2
	moveq #1,%d2
	lea 15(%a2,%a0.l),%a0
	lsl.l %d3,%d2
	add.l #128,%d0
	add.l %d4,%d0
	move.l 56(%sp),%a2
	addq.l #1,%d7
	move.l %d0,24(%a1)
	add.l %d1,%d0
	move.l %a2,56(%a1)
	move.l %a3,52(%a1)
	move.l %d0,60(%sp)
	or.l %d2,(%a5,%a0.l*4)
	cmp.l #268435456,%d0
	jls .L1490
	jra .L1469
.L1810:
	moveq #31,%d3
	cmp.l %d1,%d3
	jcc .L1511
	moveq #63,%d5
	cmp.l %a0,%d5
	jcc .L1511
	pea 96.w
	clr.l -(%sp)
	lea (used.3),%a2
	move.l %a2,-(%sp)
	jsr memset
	lea (12,%sp),%sp
	move.l 96(%sp),%a0
.L1513:
	mvz.b (%a0),%d0
	cmp.l #255,%d0
	jeq .L1512
	move.b 1(%a0),%d0
	mvz.b %d0,%d1
	tst.b %d0
	jeq .L1512
	moveq #1,%d0
	move.b %d0,-1(%a2,%d1.l)
.L1512:
	lea (76,%a0),%a0
	cmp.l #zones+38985,%a0
	jne .L1513
	move.b sf_xnew,%d0
	mvz.b %d0,%d1
	tst.b %d0
	jeq .L1517
	lea sf_xlist,%a0
	add.l %a0,%d1
.L1516:
	moveq #1,%d3
	mvz.b (%a0)+,%d0
	move.b %d3,(%a2,%d0.l)
	cmp.l %d1,%a0
	jne .L1516
.L1517:
	clr.l 88(%sp)
	clr.l %d0
	tst.b (%a2,%d0.l)
	jeq .L1817
.L1518:
	addq.l #1,%d0
	moveq #96,%d5
	cmp.l %d0,%d5
	jeq .L1511
	tst.b (%a2,%d0.l)
	jne .L1518
.L1817:
	move.l %d0,88(%sp)
	move.l %a5,%d0
	add.l %d2,%d0
	move.l %d0,%a3
	move.l %d0,%a1
	move.l %d0,%a2
	addq.l #4,%d0
	move.l %d0,76(%sp)
	move.l 88(%sp),%d0
	sub.l %a0,%a0
	lea (70,%a2),%a2
	clr.l %d1
	lea (20,%a3),%a3
	lea (16,%a1),%a1
	lsl.l #7,%d0
	move.l %a2,72(%sp)
	move.l %d4,112(%sp)
	move.l %d6,116(%sp)
	move.l %a3,92(%sp)
	move.l %a1,80(%sp)
	addq.l #1,%a2
	move.l %d7,108(%sp)
	move.l %a0,%d6
	move.l %d1,%d4
	add.l #xfade,%d0
	move.l %d0,100(%sp)
	move.l %d0,44(%sp)
.L1532:
	move.l 72(%sp),%a1
	move.l %d4,%d5
	mvz.b (%a2),%d0
	lsr.l #1,%d5
	mvz.b (%a1),%d1
	move.l 92(%sp),%a3
	move.w %d1,%d7
	move.l (%a3),%d3
	add.l #-32,%d3
	add.l %d5,%d3
	move.l 76(%sp),%a3
	subq.l #2,%d1
	mulu.w %d0,%d7
	muls.l %d7,%d3
	add.l (%a3),%d3
	tst.l %d1
	jne .L1521
	jra .L1813
.L1494:
	move.l %d4,%d1
	add.l %d0,%d1
	move.l %d1,%d1
	jpl .L1829
	addq.l #1,%d1
.L1829:
	moveq #24,%d3
	asr.l #1,%d1
	sub.l %d1,%d0
	cmp.l %d0,%d3
	jge .L1768
	move.l %d6,%d1
	add.l #60,%d1
.L1768:
	move.l %d1,%d0
	sub.l %a0,%d0
	move.l 68(%sp),%a0
	add.l #cands,%a0
	tst.b 55(%a0)
	jne .L1818
.L1581:
	move.l 68(%sp),%a0
	move.l %d1,%d4
	add.l #cands,%a0
	move.l 36(%a0),%d1
	moveq #100,%d5
	move.l 162(%a0),%a1
	divs.l %d5,%d1
	moveq #15,%d5
	move.l %a1,%d3
	lsl.l %d5,%d3
	move.l #1000,%d5
	muls.l %d5,%d0
	move.l %d1,%a0
	move.l #44100,%d1
	moveq #15,%d5
	pea (%a0,%d0.l)
	divu.l %d1,%d3
	jsr pow2ms
	lea 36(%a5,%d2.l),%a0
	addq.l #4,%sp
	move.l %d0,%d1
	lsr.l %d5,%d1
	and.l #32767,%d0
	muls.l %d3,%d1
	muls.l %d3,%d0
	lsr.l %d5,%d0
	add.l %d1,%d0
	moveq #1,%d1
	cmp.l %d0,%d1
	jcc .L1819
.L1749:
	cmp.l #1048576,%d0
	jcs .L1499
	move.l #1048575,%d0
	jra .L1499
.L1790:
	cmp.l %d7,%a0
	jeq .L1544
	lea 1(%a0,%a2.l),%a2
	move.l %d7,%d0
	add.l %a2,%d0
	cmp.l #512,%d0
	jls .L1546
.L1771:
	movem.l (%sp),#31996
	moveq #-16,%d0
	lea (128,%sp),%sp
	rts
.L1503:
	move.l 44(%a1),%d3
	move.l %a3,%a1
	sub.l %d0,%a1
	tst.l %d3
	jle .L1820
	move.l #1024,%d5
	move.l %d5,64(%sp)
	clr.l 56(%sp)
	jra .L1508
.L1820:
	move.l #1024,%d0
	move.l %d0,64(%sp)
	clr.l 56(%sp)
.L1509:
	lea (%a5,%d2.l),%a0
	move.l %a1,28(%a0)
	tst.l 48(%a0)
	jeq .L1591
.L1770:
	lea (%a5,%d2.l),%a1
	moveq #19,%d5
	muls.l %d7,%d5
	move.b 52(%sp),%d2
	moveq #31,%d3
	and.l %d6,%d3
	move.l 60(%sp),%d0
	add.l #255,%d0
	and.l #-256,%d0
	move.l 64(%sp),%a3
	move.l %d5,%a0
	move.l %d6,%d5
	asr.l #5,%d5
	move.l 64(%sp),%d1
	add.l #64,%d1
	move.b %d4,75(%a1)
	move.b %d2,(%a4,%d7.l)
	move.l %d5,%a2
	moveq #1,%d2
	lea 15(%a2,%a0.l),%a0
	lsl.l %d3,%d2
	add.l #128,%d0
	add.l %d4,%d0
	move.l 56(%sp),%a2
	addq.l #1,%d7
	move.l %d0,24(%a1)
	add.l %d1,%d0
	move.l %d1,32(%a1)
	move.l %a2,56(%a1)
	move.l %a3,52(%a1)
	move.l %d0,60(%sp)
	or.l %d2,(%a5,%a0.l*4)
	cmp.l #268435456,%d0
	jls .L1490
	jra .L1469
.L1591:
	move.l %a1,56(%sp)
.L1541:
	move.l 56(%sp),%a2
	move.l 56(%sp),%d1
	add.l #1088,%d1
	lea (1024,%a2),%a2
	move.l %a2,64(%sp)
.L1822:
	lea (%a5,%d2.l),%a1
	moveq #19,%d5
	muls.l %d7,%d5
	move.b 52(%sp),%d2
	moveq #31,%d3
	and.l %d6,%d3
	move.l 60(%sp),%d0
	add.l #255,%d0
	and.l #-256,%d0
	move.l 64(%sp),%a3
	move.l %d5,%a0
	move.l %d6,%d5
	asr.l #5,%d5
	move.b %d4,75(%a1)
	move.l %d1,32(%a1)
	move.b %d2,(%a4,%d7.l)
	move.l %d5,%a2
	moveq #1,%d2
	lea 15(%a2,%a0.l),%a0
	move.l %a3,52(%a1)
	lsl.l %d3,%d2
	add.l #128,%d0
	add.l %d4,%d0
	move.l %d0,24(%a1)
	move.l 56(%sp),%a2
	add.l %d1,%d0
	addq.l #1,%d7
	move.l %d0,60(%sp)
	move.l %a2,56(%a1)
	or.l %d2,(%a5,%a0.l*4)
	cmp.l #268435456,%d0
	jls .L1490
	jra .L1469
.L1504:
	cmp.l %d1,%d0
	jls .L1821
	sub.l %d0,%d3
	move.l %d3,56(%sp)
	lea (4095,%a0),%a3
	move.l %a3,%d3
	move.l %a0,%d5
	remu.l %d5,%d0:%d3
	move.l 136(%sp),%a2
	mvs.b (%a2),%d3
	move.l %d0,%a1
	move.l %a3,%d0
	sub.l %a1,%d0
	add.l 56(%sp),%d0
	move.l %d0,64(%sp)
	moveq #69,%d0
	cmp.l %d3,%d0
	jne .L1511
	jra .L1810
.L1539:
	cmp.l %d0,%a1
	jcc .L1542
	move.l %a1,%d0
.L1542:
	lea (%a5,%d2.l),%a0
	move.l %d0,28(%a0)
	tst.l 48(%a0)
	jne .L1770
	move.l %d0,56(%sp)
	move.l 56(%sp),%a2
	move.l 56(%sp),%d1
	add.l #1088,%d1
	lea (1024,%a2),%a2
	move.l %a2,64(%sp)
	jra .L1822
.L1553:
	clr.b %d2
	move.l 136(%sp),%a1
	moveq #127,%d0
	move.l %d0,sf_v
	moveq #83,%d3
	mvs.b (%a1),%d1
	move.b %d2,has_layers
	cmp.l %d1,%d3
	jne .L1340
.L1780:
	moveq #1,%d4
	moveq #2,%d5
	lea sfz_text,%a2
	move.l %d4,pass
	jsr (%a2)
	move.l %d5,pass
	jsr (%a2)
	lea same,%a6
	jra .L1422
.L1554:
	clr.l %d7
	jra .L1342
.L1587:
	moveq #30,%d1
	jra .L1538
.L1586:
	move.w #64,%a0
	moveq #64,%d1
	jra .L1536
.L1811:
	sub.l %a2,%a2
	jra .L1535
.L1782:
	move.l %a2,%a0
.L1348:
	move.b (%a0),%d0
	moveq #-33,%d1
	moveq #25,%d6
	move.l %a0,%a1
	addq.l #1,%a0
	and.l %d0,%d1
	mvs.b %d0,%d0
	move.l %d0,%d4
	add.l #-48,%d4
	add.l #-65,%d1
	mvz.b %d1,%d1
	cmp.l %d1,%d6
	jcc .L1348
	moveq #9,%d1
	cmp.l %d4,%d1
	jcc .L1348
	moveq #95,%d4
	cmp.l %d0,%d4
	jeq .L1348
	moveq #45,%d6
	cmp.l %d0,%d6
	jeq .L1348
	moveq #32,%d1
	move.l %a1,%a0
	cmp.l %d0,%d1
	jne .L1350
.L1351:
	mvs.b 1(%a0),%d0
	addq.l #1,%a0
	moveq #32,%d4
	cmp.l %d0,%d4
	jeq .L1351
.L1350:
	moveq #61,%d6
	cmp.l %d0,%d6
	jne .L1342
	clr.b (%a1)
	lea (1,%a0),%a4
	moveq #32,%d0
	mvs.b 1(%a0),%d4
	cmp.l %d4,%d0
	jne .L1352
.L1353:
	mvs.b 1(%a4),%d4
	addq.l #1,%a4
	moveq #32,%d1
	cmp.l %d4,%d1
	jeq .L1353
.L1352:
	pea .LC35
	move.l %a2,-(%sp)
	lea same,%a6
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jne .L1823
	pea .LC36
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	move.l %d0,%d6
	tst.l %d0
	jne .L1824
	tst.l %d5
	jeq .L1342
	moveq #1,%d0
	cmp.l %d7,%d0
	jne .L1342
	pea .LC5
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jne .L1825
	pea .LC37
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1368
	pea .LC38
	move.l %a4,-(%sp)
	jsr (%a5)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1826
	move.l #176,%d1
	moveq #1,%d0
	muls.l %d2,%d1
	lea cands,%a0
	move.b %d0,52(%a0,%d1.l)
.L1765:
	moveq #1,%d5
	jra .L1342
.L1588:
	move.l 56(%sp),%d0
	jra .L1540
.L1459:
	cmp.l 106(%a6),%d1
	jcc .L1462
	move.l %d1,106(%a6)
	jra .L1462
.L1813:
	moveq #1,%d1
	and.l %d4,%d1
	neg.l %d1
	and.l %d0,%d1
	add.l %d1,%d3
	jra .L1521
.L1816:
	add.l #31,%d0
	asr.l #5,%d0
	move.l 44(%sp),%a3
	addq.l #1,%d4
	addq.l #2,44(%sp)
	move.w %d0,(%a3)+
	moveq #64,%d0
	cmp.l %d4,%d0
	jne .L1530
	jra .L1827
.L1815:
	move.w 125(%sp),%d1
	move.l %d1,%d0
	lsl.l #8,%d0
	mvz.w %d1,%d1
	lsr.l #8,%d1
	or.l %d1,%d0
	mvs.w %d0,%d0
	jra .L1527
.L1584:
	clr.b %d0
	jra .L1523
.L1814:
	move.w 124(%sp),%d1
	move.l %d1,%d0
	lsl.l #8,%d0
	mvz.w %d1,%d1
	lsr.l #8,%d1
	or.l %d1,%d0
	mvs.w %d0,%d0
	jra .L1527
.L1379:
	lea el_c,%a5
	moveq #1,%d4
	cmp.l %d3,%d4
	jeq .L1376
	tst.l %d3
	jeq .L1341
	move.l #el_pitch,%d4
	moveq #36,%d2
	move.l %d4,%a0
	move.l (%a0),%d6
	lea kc,%a4
	jra .L1385
.L1823:
	move.l %a4,-(%sp)
	move.l #1000,%d4
	jsr milli
	addq.l #4,%sp
	lea el_pitch,%a0
	divs.l %d4,%d0
	move.l %d0,(%a0,%d2.l*4)
	jra .L1342
.L1796:
	clr.l 52(%sp)
	jra .L1434
.L1793:
	clr.b %d1
	move.l %d3,%d0
	move.l %d4,%d7
	lea cands+140,%a4
	add.l #cands+64,%d7
	clr.l %d5
	move.b %d1,(%a2,%d0.l)
	sub.l %a2,%a2
	jra .L1413
.L1821:
	move.l %d1,%d3
	sub.l %d0,%d3
	move.l %d3,56(%sp)
	lea (4095,%a0),%a3
	move.l %a3,%d3
	move.l %a0,%d5
	remu.l %d5,%d0:%d3
	move.l 136(%sp),%a2
	mvs.b (%a2),%d3
	move.l %d0,%a1
	move.l %a3,%d0
	sub.l %a1,%d0
	add.l 56(%sp),%d0
	move.l %d0,64(%sp)
	moveq #69,%d0
	cmp.l %d3,%d0
	jne .L1511
	jra .L1810
.L1551:
	movem.l (%sp),#31996
	moveq #-2,%d0
	lea (128,%sp),%sp
	rts
.L1824:
	move.l %a4,-(%sp)
	jsr milli
	addq.l #4,%sp
	cmp.l #1000,%d0
	jle .L1356
	moveq #127,%d5
	divs.l %d5,%d0
.L1356:
	tst.l %d3
	jlt .L1556
	move.l sf_v,%d1
	move.l #1000,%d6
	moveq #127,%d5
	muls.l %d6,%d1
	divs.l %d5,%d1
	cmp.l %d1,%d3
	jge .L1357
	cmp.l %d3,%d0
	jgt .L1358
.L1359:
	cmp.l %d3,%d0
	jeq .L1766
	moveq #1,%d0
	move.b %d0,has_layers
.L1766:
	clr.l %d5
	jra .L1342
.L1368:
	pea .LC40
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1371
	move.l %a4,-(%sp)
	moveq #1,%d5
	jsr integer
	addq.l #4,%sp
	move.l #176,%d1
	muls.l %d2,%d1
	lea cands,%a0
	add.l %d1,%a0
	moveq #1,%d1
	move.l %d0,56(%a0)
	move.b %d1,54(%a0)
	jra .L1342
.L1826:
	pea .LC39
	move.l %a4,-(%sp)
	jsr (%a5)
	addq.l #8,%sp
	move.l #176,%d1
	tst.l %d0
	sne %d0
	muls.l %d2,%d1
	lea cands,%a0
	mvs.b %d0,%d0
	neg.l %d0
	move.b %d0,52(%a0,%d1.l)
	jra .L1765
.L1825:
	moveq #39,%d1
	cmp.l %d4,%d1
	jeq .L1362
	moveq #34,%d5
	cmp.l %d4,%d5
	jeq .L1362
.L1363:
	move.b (%a4),%d0
	move.l #176,%d1
	sub.l %a1,%a1
	muls.l %d2,%d1
	tst.b %d0
	jeq .L1364
	move.l %d1,%a0
	add.l #cands+64,%a0
.L1365:
	mvs.b %d0,%d4
	cmp.l %d4,%d6
	jeq .L1364
	moveq #71,%d4
	cmp.l %a1,%d4
	jeq .L1364
	move.b %d0,(%a0)+
	addq.l #1,%a1
	move.b (%a4,%a1.l),%d0
	jne .L1365
.L1364:
	clr.b %d5
	moveq #1,%d6
	lea cands,%a0
	add.l %d1,%a0
	clr.l 60(%a0)
	clr.l 56(%a0)
	clr.l 28(%a0)
	move.b %d5,64(%a1,%a0.l)
	move.b %d5,54(%a0)
	move.b %d6,52(%a0)
	moveq #1,%d5
	jra .L1342
.L1362:
	addq.l #1,%a4
	move.l %d4,%d6
	jra .L1363
.L1371:
	pea .LC41
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1372
	move.l %a4,-(%sp)
	moveq #1,%d5
	jsr integer
	addq.l #4,%sp
	move.l #176,%d1
	muls.l %d2,%d1
	addq.l #1,%d0
	lea cands,%a0
	move.l %d0,60(%a0,%d1.l)
	moveq #1,%d0
	move.b %d0,54(%a0,%d1.l)
	jra .L1342
.L1357:
	cmp.l %d1,%d0
	jlt .L1359
	cmp.l %d3,%d0
	jlt .L1358
	jeq .L1766
	moveq #1,%d6
	clr.l %d5
	move.b %d6,has_layers
	jra .L1342
.L1358:
	moveq #1,%d1
	move.l %d0,%d3
	moveq #1,%d5
	move.b %d1,has_layers
	jra .L1342
.L1372:
	pea .LC42
	move.l %a2,-(%sp)
	jsr (%a6)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1765
	move.l %a4,-(%sp)
	moveq #1,%d5
	jsr integer
	addq.l #4,%sp
	move.l #176,%d1
	muls.l %d2,%d1
	lea cands,%a0
	move.l %d0,28(%a0,%d1.l)
	jra .L1342
.L1556:
	move.l %d0,%d3
	moveq #1,%d5
	jra .L1342
	.size	sf_load, .-sf_load
	.align	2
	.globl	sf_slices
	.type	sf_slices, @function
sf_slices:
	lea (-40,%sp),%sp
	movem.l #15612,(%sp)
	move.l 44(%sp),%d5
	move.l #1096,%d7
	lea sf_n,%a5
	muls.l %d5,%d7
	tst.b (%a5,%d5.l)
	jeq .L1831
	lea sf_base,%a0
	clr.l %d4
	move.w (%a0,%d5.l*2),%d0
	move.l %d7,%d6
	add.l #269311080,%d6
	mulu.w #76,%d0
	move.l %d0,%a1
	add.l #zones+24,%a1
.L1835:
	lea (-24,%a1),%a4
	clr.l %d0
	move.l %d6,%d1
.L1833:
	moveq #31,%d2
	and.l %d0,%d2
	move.l %d0,%d3
	lsr.l #5,%d3
	move.l %d1,%a3
	move.l %d1,%a2
	addq.l #8,%a3
	add.l #12,%d1
	move.l 60(%a4,%d3.l*4),%d3
	addq.l #1,%d0
	btst %d2,%d3
	jeq .L1832
	move.l (%a1),(%a2)+
	move.l (%a1),%a0
	add.l 28(%a1),%a0
	move.l %a0,(%a2)
	move.l (%a1),%a0
	add.l 32(%a1),%a0
	move.l %a0,(%a3)
.L1832:
	moveq #64,%d2
	cmp.l %d0,%d2
	jne .L1833
	cmp.l #128,%d5
	jeq .L1848
.L1834:
	mvz.b (%a5,%d5.l),%d0
	addq.l #1,%d4
	lea (76,%a1),%a1
	cmp.l %d0,%d4
	jcs .L1835
.L1831:
	cmp.l #128,%d5
	jeq .L1837
	lea sf_total,%a0
	moveq #64,%d0
	move.l (%a0,%d5.l*4),%d1
	move.l %d7,%a0
	add.l #269311068,%a0
	clr.l (%a0)
	move.l %d1,4(%a0)
	addq.l #4,%a0
	clr.l 4(%a0)
	move.l %d7,%a3
	add.l #269311860,%a3
	lea sf_bytes,%a4
	addq.l #4,%a0
	move.l %d0,(%a3)
	moveq #1,%d0
	move.l (%a4,%d5.l*4),%d1
	move.l %d7,%a2
	add.l #269311040,%a2
	clr.l (%a2)
	move.l %d7,%a1
	move.l %d7,%a0
	movem.l (%sp),#15612
	add.l #269311060,%a1
	add.l #269311028,%a0
	move.l %d0,(%a1)
	move.l %d1,(%a0)
	lea (40,%sp),%sp
	rts
.L1848:
	move.l 36(%a1),%d0
	and.l #16777216,%d0
	tst.l %d0
	jeq .L1834
	move.l (%a1),269451356
	move.l (%a1),%d0
	addq.l #1,%d4
	lea (76,%a1),%a1
	add.l -48(%a1),%d0
	move.l %d0,269451360
	move.l -76(%a1),%d0
	add.l -44(%a1),%d0
	move.l %d0,269451364
	mvz.b (%a5,%d5.l),%d0
	cmp.l %d0,%d4
	jcs .L1835
	jra .L1831
.L1837:
	clr.l %d0
	move.l %d7,%a3
	add.l #269311860,%a3
	lea sf_bytes,%a4
	move.l %d0,(%a3)
	moveq #1,%d0
	move.l (%a4,%d5.l*4),%d1
	move.l %d7,%a2
	add.l #269311040,%a2
	clr.l (%a2)
	move.l %d7,%a1
	move.l %d7,%a0
	movem.l (%sp),#15612
	add.l #269311060,%a1
	add.l #269311028,%a0
	move.l %d0,(%a1)
	move.l %d1,(%a0)
	lea (40,%sp),%sp
	rts
	.size	sf_slices, .-sf_slices
	.align	2
	.globl	sf_info
	.type	sf_info, @function
sf_info:
	lea (-16,%sp),%sp
	movem.l #7172,(%sp)
	move.l 20(%sp),%a3
	move.l 24(%sp),%a2
	move.b (%a3),%d0
	jeq .L1854
	move.l %a3,%a0
	move.l %a3,%d2
.L1852:
	mvs.b %d0,%d0
	addq.l #1,%a0
	moveq #46,%d1
	cmp.l %d0,%d1
	jeq .L1859
	move.b (%a0),%d0
	jne .L1852
.L1850:
	pea .LC30
	move.l %d2,-(%sp)
	lea same,%a4
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jeq .L1860
.L1853:
	move.w #258,%d1
	move.l %a2,%a0
	moveq #1,%d0
	clr.l (%a0)+
	clr.l (%a0)+
	clr.l (%a0)+
	clr.l (%a0)+
	clr.w (%a0)
	move.w %d1,4(%a2)
	moveq #16,%d1
	move.b %d1,6(%a2)
	move.w #-21436,%d1
	move.w %d1,8(%a2)
	movem.l (%sp),#7172
	lea (16,%sp),%sp
	rts
.L1859:
	move.b (%a0),%d0
	move.l %a0,%d2
	tst.b %d0
	jne .L1852
	jra .L1850
.L1860:
	pea .LC31
	move.l %d2,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L1853
	move.l %a2,24(%sp)
	move.l %a3,20(%sp)
	movem.l (%sp),#7172
	lea (16,%sp),%sp
	jmp 1073878572
.L1854:
	pea .LC30
	move.l %a3,%d2
	move.l %d2,-(%sp)
	lea same,%a4
	jsr (%a4)
	addq.l #8,%sp
	tst.l %d0
	jne .L1853
	jra .L1860
	.size	sf_info, .-sf_info
	.align	2
	.globl	sf_wait
	.type	sf_wait, @function
sf_wait:
	lea (-40,%sp),%sp
	movem.l #15612,(%sp)
	move.l 44(%sp),%a2
	tst.b wait_inside.l
	jne .L1862
	move.l %a2,%d2
	add.l #2147464744,%d2
	cmp.l #1343,%d2
	jhi .L1862
	move.l #168,%d1
	divu.l %d1,%d2
	move.l %d1,%d0
	muls.l %d2,%d0
	add.l #-2147464744,%d0
	cmp.l %d0,%a2
	jeq .L1896
.L1862:
	move.l 52(%sp),%d4
	move.l %d4,%d0
	move.l 56(%sp),%d3
	move.l %d3,%d1
	movem.l (%sp),#15612
	lea (40,%sp),%sp
	rts
.L1896:
	moveq #1,%d5
	lsl.l %d2,%d5
	move.b sf_waiting,%d0
	move.l 1074345012,%d6
	move.l 48(%a2),%a3
	lea (52,%a2),%a0
	move.l (%a0),%a4
	move.l %d5,%d1
	and.l %d0,%d1
	tst.b %d1
	jeq .L1882
	lea wait_at,%a0
	move.l (%a0,%d2.l*4),%a5
	move.l 48(%sp),%d1
	sub.l %a5,%d1
	cmp.l #2047,%d1
	jhi .L1866
	move.l %a5,%a0
	moveq #63,%d3
	sub.l %a3,%a0
	cmp.l %a0,%d3
	jcs .L1866
	lea wait_left,%a1
	move.l (%a1,%d2.l*4),%a0
	sub.l %d1,%a0
	move.l %a0,(%a1,%d2.l*4)
	tst.l %a0
	jlt .L1866
	lea (64,%a2),%a0
	lea (80,%a2),%a1
.L1867:
	move.l (%a0),%d0
	sub.l %d1,%d0
	move.l %d0,(%a0)+
	cmp.l %a1,%a0
	jne .L1867
	moveq #1,%d7
	move.l %a5,-(%sp)
	move.l %a2,-(%sp)
	clr.b %d3
	move.b %d7,wait_inside
	jsr 1074344680
	move.b sf_waiting,%d7
	move.b %d3,wait_inside
	addq.l #8,%sp
	move.l %a5,48(%sp)
	move.l %d0,%d4
	move.l %d1,%d3
.L1865:
	and.l %d5,%d7
	tst.b %d7
	jeq .L1863
	cmp.l %d6,%d4
	jeq .L1877
.L1881:
	tst.l %d3
	jle .L1873
	move.l 48(%sp),%d0
	add.l %d3,%d0
	cmp.l %d0,%a4
	jle .L1875
	moveq #1,%d1
	clr.b %d7
	move.l %d0,-(%sp)
	move.l %a2,-(%sp)
	move.b %d1,wait_inside
	jsr 1074344680
	move.b %d7,wait_inside
	addq.l #8,%sp
	cmp.l %d6,%d0
	jeq .L1873
.L1875:
	move.b sf_waiting,%d0
	not.l %d5
	move.l %d3,%d1
	and.l %d0,%d5
	move.l %d4,%d0
	move.b %d5,sf_waiting
	movem.l (%sp),#15612
	lea (40,%sp),%sp
	rts
.L1882:
	move.l 52(%sp),%d4
	move.l 56(%sp),%d3
.L1863:
	move.b 28(%a2),%d0
	jeq .L1862
	move.l 48(%sp),%d0
	moveq #63,%d7
	sub.l %a3,%d0
	cmp.l %d0,%d7
	jcs .L1862
	move.b 36(%a2),%d0
	jmi .L1862
	move.l 4(%a2),%d0
	add.l #-1187580536,%d0
	cmp.l #5675,%d0
	jhi .L1871
	moveq #44,%d7
	divu.l %d7,%d0
	lea sf_on,%a0
	tst.b (%a0,%d0.l)
	jne .L1872
.L1871:
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L1862
	move.b 269161679,%d0
	moveq #3,%d1
	move.l #6322,%d7
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d2,-(%sp)
	and.l %d1,%d0
	muls.l %d7,%d0
	pea (%a0,%d0.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L1862
.L1872:
	cmp.l %d6,%d4
	jne .L1881
	move.b sf_waiting,%d0
	move.l 48(%sp),%d1
	move.l #8192,%d3
	lea wait_at,%a0
	move.l %d1,(%a0,%d2.l*4)
	lea wait_left,%a0
	move.l %d3,(%a0,%d2.l*4)
	or.l %d5,%d0
	move.b %d0,sf_waiting
.L1877:
	move.l #1024,%d3
	move.l %d3,%d1
	move.l %d6,%d4
	move.l %d4,%d0
	movem.l (%sp),#15612
	lea (40,%sp),%sp
	rts
.L1866:
	move.l %d5,%d1
	not.l %d1
	and.l %d1,%d0
	move.l 52(%sp),%d4
	move.l 56(%sp),%d3
	move.b %d0,%d7
	move.b %d0,sf_waiting
	jra .L1865
.L1873:
	move.b sf_waiting,%d0
	move.l %d5,%d1
	and.l %d0,%d1
	tst.b %d1
	jne .L1877
	or.l %d5,%d0
	move.l 48(%sp),%d1
	move.l #8192,%d3
	lea wait_at,%a0
	move.l %d1,(%a0,%d2.l*4)
	lea wait_left,%a0
	move.l %d3,(%a0,%d2.l*4)
	move.b %d0,sf_waiting
	jra .L1877
	.size	sf_wait, .-sf_wait
	.align	2
	.globl	sf_give_way
	.type	sf_give_way, @function
sf_give_way:
	lea (-28,%sp),%sp
	moveq #20,%d0
	movem.l #1276,(%sp)
	move.l 32(%sp),%d3
	cmp.l 36(%sp),%d0
	jlt .L1901
	move.l 1074345012,%d5
	clr.l %d2
	move.l #-2147464744,%a2
.L1910:
	cmp.l %d3,%d2
	jeq .L1926
.L1900:
#APP
| 801 "multi_sfz.h" 1
	move.w %sr,%d4
	move.w #0x2700,%sr
| 0 "" 2
#NO_APP
	move.l 4(%a2),%d1
	move.b (%a2),%d0
	lea (4,%a2),%a0
	tst.b %d0
	jeq .L1903
	move.b 20(%a2),%d0
	jne .L1903
	move.b 36(%a2),%d0
	jmi .L1903
	add.l #-1187580536,%d1
	cmp.l #5675,%d1
	jhi .L1903
	moveq #44,%d6
	divu.l %d6,%d1
	lea sf_on,%a1
	tst.b (%a1,%d1.l)
	jeq .L1903
	move.l (%a0),%a0
	move.l 8(%a0),%d0
	tst.l %d0
	jne .L1903
	move.l 68(%a2),%d6
	move.l 52(%a2),%d7
	lea (52,%a2),%a0
	cmp.l %d6,%d7
	jle .L1903
	moveq #1,%d0
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	move.b %d0,wait_inside
	jsr 1074344680
	addq.l #8,%sp
	move.l %d0,%a0
	clr.b %d0
	move.b %d0,wait_inside
	cmp.l %d5,%a0
	jeq .L1927
	tst.l %d1
	jle .L1907
	move.l %d6,%d0
	add.l %d1,%d0
	cmp.l %d0,%d7
	jle .L1907
	moveq #1,%d6
	move.l %d0,-(%sp)
	move.l %a2,-(%sp)
	move.b %d6,wait_inside
	jsr 1074344680
	clr.b %d1
	move.b %d1,wait_inside
#APP
| 811 "multi_sfz.h" 1
	move.w %d4,%sr
| 0 "" 2
#NO_APP
	moveq #8,%d6
	addq.l #1,%d2
	addq.l #8,%sp
	cmp.l %d2,%d6
	jeq .L1928
	lea (168,%a2),%a2
	cmp.l %d0,%d5
	jne .L1910
	moveq #1,%d0
.L1897:
	movem.l (%sp),#1276
	lea (28,%sp),%sp
	rts
.L1903:
#APP
| 811 "multi_sfz.h" 1
	move.w %d4,%sr
| 0 "" 2
#NO_APP
	moveq #8,%d6
	addq.l #1,%d2
	cmp.l %d2,%d6
	jeq .L1901
.L1923:
	lea (168,%a2),%a2
.L1929:
	cmp.l %d3,%d2
	jne .L1900
.L1926:
	move.l %d3,%d2
	moveq #7,%d1
	addq.l #1,%d2
	cmp.l %d3,%d1
	jne .L1923
.L1901:
	movem.l (%sp),#1276
	clr.l %d0
	lea (28,%sp),%sp
	rts
.L1907:
#APP
| 811 "multi_sfz.h" 1
	move.w %d4,%sr
| 0 "" 2
#NO_APP
	moveq #8,%d1
	addq.l #1,%d2
	cmp.l %d2,%d1
	jeq .L1901
	lea (168,%a2),%a2
	jra .L1929
.L1928:
	cmp.l %d0,%d5
	seq %d0
	movem.l (%sp),#1276
	mvs.b %d0,%d0
	neg.l %d0
	lea (28,%sp),%sp
	rts
.L1927:
#APP
| 811 "multi_sfz.h" 1
	move.w %d4,%sr
| 0 "" 2
#NO_APP
	moveq #1,%d0
	jra .L1897
	.size	sf_give_way, .-sf_give_way
	.align	2
	.globl	multi_vibrato
	.type	multi_vibrato, @function
multi_vibrato:
	lea (-16,%sp),%sp
	moveq #7,%d0
	movem.l #60,(%sp)
	move.l 24(%sp),%d2
	cmp.l %d2,%d0
	jcc .L1961
.L1932:
	movem.l (%sp),#60
	clr.l %d0
	lea (16,%sp),%sp
	rts
.L1961:
	move.l #168,%d0
	muls.l %d2,%d0
	move.l %d0,%a0
	add.l #-2147464723,%a0
	move.b (%a0),%d1
	mvz.b %d1,%d1
	cmp.l #128,%d1
	jhi .L1933
	lea sf_on,%a0
	tst.b (%a0,%d1.l)
	jeq .L1933
	move.w %d1,%d3
	move.l %d0,%a1
	add.l #-2147464740,%a1
	move.l (%a1),%a1
	mulu.w #44,%d3
	move.l %d3,%a0
	add.l #1187580536,%a0
	cmp.l %a1,%a0
	jeq .L1962
.L1933:
	move.l -2147458392,%a0
	move.l %a0,%d0
	move.l -2147458396,%a1
	add.l #2147482352,%d0
	cmp.l #767,%d0
	jhi .L1938
	move.l %a1,%d0
	add.l #-2147483648,%d0
	cmp.l #65536,%d0
	jcc .L1938
	move.b 8(%a0),%d0
	moveq #127,%d1
	and.l %d1,%d0
	tst.b %d0
	jne .L1938
	move.l 4(%a1),%d0
	tst.l %d0
	jeq .L1932
.L1938:
	move.l #1187521622,%a0
	move.l (%a0),%d0
	add.l #-1073741824,%d0
	cmp.l #133169151,%d0
	jhi .L1932
	move.b 269161679,%d0
	moveq #3,%d3
	move.l #6322,%d4
	move.l (%a0),%a0
	add.l #585088,%a0
	move.l %d2,-(%sp)
	and.l %d3,%d0
	muls.l %d4,%d0
	pea (%a0,%d0.l)
	jsr ours
	addq.l #8,%sp
	tst.l %d0
	jeq .L1932
	move.l -2147458392,%a0
	move.l %a0,%d0
	move.l -2147458396,%a1
	add.l #2147482352,%d0
	cmp.l #767,%d0
	jhi .L1932
	move.l %a1,%d0
	add.l #-2147483648,%d0
	cmp.l #65536,%d0
	jcc .L1932
	clr.l 4(%a1)
	moveq #127,%d5
	move.b 8(%a0),%d0
	move.b 10(%a0),%d1
	lea spd_step,%a1
	lea phase,%a0
	and.l %d5,%d0
	and.l %d5,%d1
	move.l (%a1,%d1.l*4),%d1
	add.l (%a0,%d2.l*4),%d1
	move.l %d1,(%a0,%d2.l*4)
	tst.l %d0
	jeq .L1932
	clr.w %d1
	swap %d1
	add.l #16384,%d1
	mvz.w %d1,%d1
	cmp.l #32767,%d1
	jgt .L1940
	move.l %d1,%d4
	move.l #16129,%d5
	moveq #3,%d1
	swap %d1
	muls.l %d0,%d0
	add.l #-16384,%d4
	move.l 20(%sp),%a0
	move.l (%a0),%d2
	move.l %d2,%d3
	clr.w %d3
	swap %d3
	muls.l %d1,%d0
	divu.l %d5,%d0
	moveq #17,%d5
	moveq #10,%d1
	asr.l #4,%d0
	muls.l %d4,%d0
	move.l #3786,%d4
	asr.l %d1,%d0
	muls.l %d4,%d0
	swap %d0
	ext.l %d0
	move.l %d0,%d1
	muls.l %d0,%d1
	asr.l %d5,%d1
	add.l %d1,%d0
	muls.l %d3,%d0
	add.l %d2,%d0
	move.l %d0,(%a0)
.L1963:
	movem.l (%sp),#60
	clr.l %d0
	lea (16,%sp),%sp
	rts
.L1962:
	move.l %d0,%a1
	add.l #-2147464676,%a1
	lea sf_base,%a0
	moveq #1,%d4
	move.w (%a0,%d1.l*2),%d0
	lea sf_n,%a0
	mvz.b (%a0,%d1.l),%d1
	mulu.w #76,%d0
	move.l %d0,%a0
	add.l #zones,%a0
	move.l (%a1),%d0
	cmp.l %d1,%d4
	jcc .L1935
.L1934:
	subq.l #1,%d1
	cmp.l 100(%a0),%d0
	jcs .L1935
	lea (76,%a0),%a0
	moveq #1,%d5
	cmp.l %d1,%d5
	jne .L1934
.L1935:
	move.l 20(%sp),%a1
	move.l 36(%a0),%d3
	move.l (%a1),%d0
	move.l %d0,%d4
	clr.w %d4
	swap %d4
	cmp.l #65536,%d3
	jeq .L1933
	move.l %d3,%d1
	lsr.l #8,%d1
	move.l #268435456,%a0
	muls.l %d4,%d1
	cmp.l #1048576,%d1
	jcc .L1937
	mvz.w %d0,%d0
	move.l %d3,%d1
	lsr.l #4,%d1
	muls.l %d4,%d3
	muls.l %d1,%d0
	moveq #12,%d1
	lsr.l %d1,%d0
	move.l %d0,%a0
	add.l %d3,%a0
.L1937:
	move.l 20(%sp),%a1
	move.l %a0,(%a1)
	jra .L1933
.L1940:
	move.l #49152,%d4
	sub.l %d1,%d4
	moveq #3,%d1
	swap %d1
	muls.l %d0,%d0
	move.l #16129,%d5
	move.l 20(%sp),%a0
	move.l (%a0),%d2
	move.l %d2,%d3
	clr.w %d3
	swap %d3
	muls.l %d1,%d0
	divu.l %d5,%d0
	moveq #17,%d5
	moveq #10,%d1
	asr.l #4,%d0
	muls.l %d4,%d0
	move.l #3786,%d4
	asr.l %d1,%d0
	muls.l %d4,%d0
	swap %d0
	ext.l %d0
	move.l %d0,%d1
	muls.l %d0,%d1
	asr.l %d5,%d1
	add.l %d1,%d0
	muls.l %d3,%d0
	add.l %d2,%d0
	move.l %d0,(%a0)
	jra .L1963
	.size	multi_vibrato, .-multi_vibrato
	.local	used.3
	.comm	used.3,96,1
	.section	.rodata
	.type	N.4, @object
	.size	N.4, 7
N.4:
	.string	"\t\013"
	.ascii	"\002\004\005\007"
	.local	zn.5
	.comm	zn.5,4940,2
	.local	zc.6
	.comm	zc.6,65,1
	.globl	multi_machine
	.section	.rodata.str1.1
.LC43:
	.string	"MULTI"
	.section	.rodata
	.align	2
	.type	multi_machine, @object
	.size	multi_machine, 88
multi_machine:
	.long	1
	.ascii	"MS"
	.byte	1
	.byte	1
	.long	.LC43
	.long	82
	.zero	8
	.long	multi_assign
	.zero	4
	.long	multi_chooser
	.long	multi_page
	.long	multi_ui_tick
	.zero	4
	.long	multi_pool_open
	.long	multi_pool_left
	.zero	21
	.string	"\001\001"
	.long	multi_setup_page
	.long	multi_setup_knob
	.local	phase
	.comm	phase,32,2
	.align	2
	.type	spd_step, @object
	.size	spd_step, 512
spd_step:
	.long	1558265
	.long	1586775
	.long	1615806
	.long	1645369
	.long	1675473
	.long	1706127
	.long	1737342
	.long	1769128
	.long	1801496
	.long	1834456
	.long	1868020
	.long	1902197
	.long	1936999
	.long	1972438
	.long	2008526
	.long	2045274
	.long	2082694
	.long	2120799
	.long	2159601
	.long	2199113
	.long	2239348
	.long	2280319
	.long	2322039
	.long	2364523
	.long	2407785
	.long	2451837
	.long	2496696
	.long	2542375
	.long	2588891
	.long	2636257
	.long	2684490
	.long	2733605
	.long	2783619
	.long	2834548
	.long	2886408
	.long	2939218
	.long	2992994
	.long	3047753
	.long	3103515
	.long	3160297
	.long	3218117
	.long	3276996
	.long	3336952
	.long	3398004
	.long	3460174
	.long	3523481
	.long	3587947
	.long	3653592
	.long	3720437
	.long	3788506
	.long	3857821
	.long	3928403
	.long	4000277
	.long	4073466
	.long	4147994
	.long	4223885
	.long	4301165
	.long	4379859
	.long	4459993
	.long	4541593
	.long	4624685
	.long	4709298
	.long	4795460
	.long	4883197
	.long	4972540
	.long	5063517
	.long	5156159
	.long	5250496
	.long	5346559
	.long	5444379
	.long	5543989
	.long	5645421
	.long	5748710
	.long	5853888
	.long	5960990
	.long	6070052
	.long	6181110
	.long	6294199
	.long	6409357
	.long	6526623
	.long	6646033
	.long	6767629
	.long	6891449
	.long	7017535
	.long	7145927
	.long	7276669
	.long	7409802
	.long	7545371
	.long	7683421
	.long	7823997
	.long	7967144
	.long	8112911
	.long	8261344
	.long	8412493
	.long	8566408
	.long	8723138
	.long	8882736
	.long	9045254
	.long	9210746
	.long	9379265
	.long	9550868
	.long	9725610
	.long	9903549
	.long	10084744
	.long	10269254
	.long	10457140
	.long	10648463
	.long	10843287
	.long	11041675
	.long	11243693
	.long	11449407
	.long	11658885
	.long	11872195
	.long	12089408
	.long	12310595
	.long	12535829
	.long	12765184
	.long	12998735
	.long	13236559
	.long	13478735
	.long	13725341
	.long	13976459
	.long	14232172
	.long	14492563
	.long	14757718
	.long	15027724
	.long	15302671
	.long	15582648
	.local	wait_left
	.comm	wait_left,32,2
	.local	wait_at
	.comm	wait_at,32,2
	.local	wait_inside
	.comm	wait_inside,1,1
	.globl	sf_waiting
	.section	.bss
	.type	sf_waiting, @object
	.size	sf_waiting, 1
sf_waiting:
	.zero	1
	.section	.data,"aw"
	.align	2
	.type	last.7, @object
	.size	last.7, 2
last.7:
	.zero	2
	.type	still.8, @object
	.size	still.8, 1
still.8:
	.zero	1
	.type	rest.9, @object
	.size	rest.9, 1
rest.9:
	.zero	1
	.type	at.10, @object
	.size	at.10, 1
at.10:
	.zero	1
	.align	2
	.type	msg.11, @object
	.size	msg.11, 22
msg.11:
	.zero	22
	.local	dctx
	.comm	dctx,32,2
	.local	drec
	.comm	drec,336,4
	.local	el_c
	.comm	el_c,64,1
	.local	el_n
	.comm	el_n,4,2
	.local	el_pitch
	.comm	el_pitch,256,2
	.local	has_layers
	.comm	has_layers,1,1
	.local	pv_hv
	.comm	pv_hv,4,2
	.local	pv_lv
	.comm	pv_lv,4,2
	.local	pv_hi
	.comm	pv_hi,4,2
	.local	pv_lo
	.comm	pv_lo,4,2
	.local	pass
	.comm	pass,4,2
	.local	cur_vol
	.comm	cur_vol,4,2
	.local	best_vol
	.comm	best_vol,4,2
	.local	best_cover
	.comm	best_cover,4,2
	.local	prim
	.comm	prim,4,2
	.local	gno
	.comm	gno,4,2
	.local	gm1
	.comm	gm1,4,2
	.local	gm0
	.comm	gm0,4,2
	.local	tx_size
	.comm	tx_size,4,2
	.local	tx_at
	.comm	tx_at,4,2
	.local	tx_clus
	.comm	tx_clus,4,2
	.local	dirpath
	.comm	dirpath,400,1
	.local	line
	.comm	line,300,1
	.local	dflt
	.comm	dflt,72,1
	.local	kprim
	.comm	kprim,64,1
	.local	kc
	.comm	kc,64,1
	.local	cands
	.comm	cands,11440,2
	.local	reg
	.comm	reg,136,2
	.local	grp
	.comm	grp,136,2
	.local	glo
	.comm	glo,136,2
	.local	rd_raw
	.comm	rd_raw,26688,1
	.local	pushed_at
	.comm	pushed_at,4,2
	.local	rds
	.comm	rds,64,2
	.section	.rodata
	.align	2
	.type	pow2q, @object
	.size	pow2q, 196
pow2q:
	.long	16777216
	.long	17021246
	.long	17268826
	.long	17520007
	.long	17774841
	.long	18033382
	.long	18295684
	.long	18561801
	.long	18831788
	.long	19105703
	.long	19383602
	.long	19665543
	.long	19951585
	.long	20241787
	.long	20536211
	.long	20834917
	.long	21137968
	.long	21445426
	.long	21757357
	.long	22073825
	.long	22394897
	.long	22720638
	.long	23051117
	.long	23386403
	.long	23726566
	.long	24071677
	.long	24421808
	.long	24777031
	.long	25137421
	.long	25503054
	.long	25874004
	.long	26250350
	.long	26632170
	.long	27019544
	.long	27412552
	.long	27811277
	.long	28215802
	.long	28626210
	.long	29042588
	.long	29465022
	.long	29893600
	.long	30328413
	.long	30769550
	.long	31217103
	.long	31671166
	.long	32131834
	.long	32599202
	.long	33073369
	.long	33554432
	.data
	.align	2
	.type	sf_v, @object
	.size	sf_v, 4
sf_v:
	.long	127
	.local	sf_layers
	.comm	sf_layers,129,1
	.section	.data
	.type	sf_vel, @object
	.size	sf_vel, 129
sf_vel:
	.zero	129
	.globl	sf_types
	.section	.rodata
	.type	sf_types, @object
	.size	sf_types, 30
sf_types:
	.string	"WAV;AIFF;AIF;AIFC;SFZ;ELMULTI"
	.local	sf_bytes
	.comm	sf_bytes,516,2
	.local	sf_total
	.comm	sf_total,516,2
	.data
	.align	2
	.type	sf_gen, @object
	.size	sf_gen, 4
sf_gen:
	.long	1
	.local	sf_xnew
	.comm	sf_xnew,1,1
	.local	sf_xlist
	.comm	sf_xlist,65,1
	.local	sf_ch
	.comm	sf_ch,129,1
	.local	sf_n
	.comm	sf_n,129,1
	.local	sf_base
	.comm	sf_base,258,2
	.globl	sf_on
	.section	.bss
	.type	sf_on, @object
	.size	sf_on, 132
sf_on:
	.zero	132
	.local	zones_ready
	.comm	zones_ready,1,1
	.local	xfade
	.comm	xfade,12288,2
	.local	zones
	.comm	zones,38912,2
	.local	undo_track
	.comm	undo_track,1,1
	.local	undo_pat
	.comm	undo_pat,1,1
	.local	undo_n
	.comm	undo_n,1,1
	.local	undo_mem
	.comm	undo_mem,6996,1
	.local	scene_turn
	.comm	scene_turn,1,1
	.local	mutes_known
	.comm	mutes_known,1,1
	.local	poly_bank
	.comm	poly_bank,4,2
	.local	mutes_seen
	.comm	mutes_seen,4,2
	.local	age_clock
	.comm	age_clock,4,2
	.section	.data
	.align	2
	.type	age, @object
	.size	age, 32
age:
	.zero	32
	.type	next_voice, @object
	.size	next_voice, 8
next_voice:
	.zero	8
	.type	broken, @object
	.size	broken, 8
broken:
	.zero	8
	.type	want, @object
	.size	want, 8
want:
	.zero	8
	.type	settle, @object
	.size	settle, 8
settle:
	.zero	8
	.type	saved, @object
	.size	saved, 5096
saved:
	.byte	1
	.string	""
	.string	""
	.zero	122
	.string	""
	.string	""
	.zero	510
	.zero	4459
	.section	.rodata
	.align	2
	.type	regions, @object
	.size	regions, 54
regions:
	.word	34
	.word	1
	.word	1
	.word	0
	.word	1
	.word	1
	.word	8
	.word	1
	.word	1
	.word	18
	.word	2
	.word	2
	.word	42
	.word	30
	.word	30
	.word	474
	.word	30
	.word	30
	.word	282
	.word	24
	.word	24
	.word	754
	.word	30
	.word	30
	.word	714
	.word	5
	.word	5
	.local	adopted
	.comm	adopted,1,1
	.local	win_track
	.comm	win_track,1,1
	.local	win_seen
	.comm	win_seen,1,1
	.local	pool_direct
	.comm	pool_direct,1,1
	.local	pool_track
	.comm	pool_track,1,1
	.local	pool_part
	.comm	pool_part,1,1
	.local	pool_bank
	.comm	pool_bank,4,2
	.local	page_built
	.comm	page_built,4,2
	.local	page
	.comm	page,458,4
	.type	ours12, @object
	.size	ours12, 12
ours12:
	.string	"@0"
	.string	"\177"
	.string	"O\001\001"
	.string	""
	.string	""
	.ascii	"@"
	.section	.note.GNU-stack,"",@progbits

