| Generated from panel.c by generate.py
#NO_APP
	.file	"panel.c"
	.text
	.align	2
	.type	dot, @function
dot:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	move.l %d1,%d2
	lsr.l #3,%d2
	lea panel,%a1
	lsl.l #3,%d0
	sub.l %d2,%d0
	moveq #7,%d2
	and.l %d1,%d2
	moveq #1,%d1
	lsl.l %d2,%d1
	move.b 20(%a1,%d0.l),%d2
	move.w %d2,%a0
	move.l %a0,%d2
	or.l %d2,%d1
	move.b %d1,20(%a1,%d0.l)
	move.l (%sp)+,%d2
	rts
	.size	dot, .-dot
	.align	2
	.type	glyph, @function
glyph:
	lea (-20,%sp),%sp
	movem.l #1084,(%sp)
	move.l 28(%sp),%d4
	moveq #8,%d3
	moveq #4,%d5
	lea dot,%a2
.L3:
	clr.l %d2
.L5:
	move.l %d5,%d0
	lsr.l %d2,%d0
	and.l %d4,%d0
	tst.l %d0
	jeq .L4
	move.l %d3,-(%sp)
	move.l 28(%sp),%a0
	pea (%a0,%d2.l)
	jsr (%a2)
	addq.l #8,%sp
.L4:
	addq.l #1,%d2
	moveq #3,%d0
	cmp.l %d2,%d0
	jne .L5
	lsr.l #3,%d4
	subq.l #1,%d3
	cmp.l %d3,%d0
	jne .L3
	movem.l (%sp),#1084
	lea (20,%sp),%sp
	rts
	.size	glyph, .-glyph
	.align	2
	.type	label, @function
label:
	lea (-32,%sp),%sp
	movem.l #15420,(%sp)
	move.l 36(%sp),%d2
	clr.l %d4
	move.l 40(%sp),%d3
	lea glyph,%a5
	move.w %d2,%d0
	move.l %a5,%a4
	mulu.w #43,%d0
	move.l %d0,%d5
	move.l %d0,%a2
	mvz.w %d2,%d0
	addq.l #3,%d5
	lsl.l #3,%d0
	move.l %d0,%a3
	add.l #names.1,%a3
.L12:
	mvz.w (%a3)+,%d0
	addq.l #1,%d4
	move.l %d0,-(%sp)
	move.l %d5,-(%sp)
	jsr (%a5)
	addq.l #4,%d5
	addq.l #8,%sp
	moveq #4,%d1
	cmp.l %d4,%d1
	jne .L12
	lea (digits.0),%a3
	moveq #100,%d4
	cmp.l %d3,%d4
	jne .L13
	pea 11415.w
	pea 21(%a2)
	jsr (%a5)
	addq.l #8,%sp
.L14:
	moveq #10,%d4
	move.l %d3,%d0
	divu.l %d4,%d0
	remu.l %d4,%d1:%d0
	mvz.w (%a3,%d1.l*2),%d0
	move.l %d0,-(%sp)
	pea 25(%a2)
	jsr (%a4)
	addq.l #8,%sp
	jra .L15
.L13:
	moveq #9,%d0
	cmp.l %d3,%d0
	jcs .L14
.L15:
	moveq #10,%d1
	remu.l %d1,%d0:%d3
	mvz.w (%a3,%d0.l*2),%d0
	move.l %d0,-(%sp)
	pea 29(%a2)
	jsr (%a4)
	pea 21157.w
	pea 34(%a2)
	jsr (%a4)
	mvz.b panel+11,%d0
	lea (16,%sp),%sp
	cmp.l %d0,%d2
	jne .L11
	move.l %a2,%d0
	addq.l #1,%d0
	lea (42,%a2),%a2
	cmp.l %d0,%a2
	scs %d0
	neg.l %d0
	tst.b %d0
	jeq .L17
	move.w #1,%a1
.L18:
	mulu.w #344,%d2
	clr.l %d0
	move.l %d2,%a0
	add.l #panel+19,%a0
.L19:
	move.b 1(%a0),%d1
	moveq #-2,%d2
	moveq #15,%d4
	addq.l #1,%d0
	addq.l #8,%a0
	eor.l %d2,%d1
	move.b %d1,-7(%a0)
	move.b -8(%a0),%d1
	eor.l %d4,%d1
	move.b %d1,-8(%a0)
	cmp.l %a1,%d0
	jne .L19
.L11:
	movem.l (%sp),#15420
	lea (32,%sp),%sp
	rts
.L17:
	move.w #42,%a1
	jra .L18
	.size	label, .-label
	.align	2
	.globl	duck_turn
	.type	duck_turn, @function
duck_turn:
	clr.b %d1
	move.l %d2,-(%sp)
	move.l 12(%sp),%d0
	move.b %d1,panel+8
	move.l 8(%sp),%d1
	and.l #248,%d1
	tst.l %d1
	jne .L22
	move.l %d0,%d1
	moveq #8,%d2
	add.l #-18,%d1
	cmp.l %d1,%d2
	jcs .L22
	moveq #6,%d2
	remu.l %d2,%d1:%d0
	divu.l %d2,%d0
	moveq #2,%d2
	cmp.l %d1,%d2
	jcs .L22
	lea (11,%sp),%a0
	move.b (%a0),panel+9
	move.b %d1,panel+11
	move.l #1187521622,%a0
	moveq #1,%d1
	move.l (%a0),panel+4
	move.l #-2147483645,%a0
	move.b (%a0),panel+10
	move.l #-66600948,%a0
	move.l (%a0),panel
	move.b %d1,panel+12
	move.b %d0,panel+8
.L22:
	move.l (%sp)+,%d2
	rts
	.size	duck_turn, .-duck_turn
	.align	2
	.globl	duck_draw
	.type	duck_draw, @function
duck_draw:
	lea (-64,%sp),%sp
	movem.l #31996,(%sp)
	move.b panel+8,%d2
	jeq .L24
	move.l -66600948,%d0
	sub.l panel,%d0
	cmp.l #197999999,%d0
	jls .L26
.L27:
	clr.b %d0
	move.b %d0,panel+8
.L24:
	movem.l (%sp),#31996
	lea (64,%sp),%sp
	rts
.L26:
	move.l panel+4,%d1
	move.l #1187521622,%a0
	cmp.l (%a0),%d1
	jne .L27
	move.l #-2147483645,%a1
	mvz.b (%a1),%d1
	mvz.b panel+10,%d0
	cmp.l %d1,%d0
	jne .L27
	mvz.b %d2,%d2
	mvz.b 1187502296,%d0
	cmp.l %d2,%d0
	jne .L27
	mvz.b panel+9,%d3
	mvz.b -2147483648,%d0
	cmp.l %d3,%d0
	jne .L27
	mvz.b (%a1),%d0
	lsr.l #2,%d0
	jne .L27
	move.l #1073741823,%a1
	cmp.l (%a0),%a1
	jcc .L27
	move.l #1207959551,%a2
	cmp.l (%a0),%a2
	jcs .L27
	tst.l -2147483630
	jne .L27
	tst.l 1175263068
	jne .L27
	move.l 1175346736,%d4
	tst.l %d4
	jne .L27
	move.b 1175456539,%d0
	moveq #6,%d1
	and.l %d1,%d0
	tst.b %d0
	jne .L27
	tst.w 1175263050.l
	jne .L27
	move.l %d2,-(%sp)
	move.l %d3,-(%sp)
	jsr 1073946020
	addq.l #8,%sp
	move.l %d0,%a0
	tst.l %d0
	jeq .L27
	mvz.b 4(%a0),%d0
	moveq #68,%d7
	cmp.l %d0,%d7
	jne .L27
	mvz.b 5(%a0),%d0
	moveq #85,%d1
	cmp.l %d0,%d1
	jne .L27
	mvz.b 6(%a0),%d0
	moveq #67,%d7
	cmp.l %d0,%d7
	jne .L27
	mvz.b 7(%a0),%d0
	moveq #75,%d1
	cmp.l %d0,%d1
	jne .L27
	mulu.w #24,%d3
	move.l 1187521622,%a0
	add.l #585382,%a0
	mvz.b -2147483645,%d0
	subq.l #3,%d2
	muls.w #6322,%d0
	add.l %d3,%a0
	moveq #6,%d3
	muls.l %d3,%d2
	add.l %d0,%a0
	add.l %d2,%a0
	tst.l %a0
	jeq .L27
	mvz.b (%a0),%d0
	moveq #100,%d7
	cmp.l %d0,%d7
	jcs .L27
	mvz.b 1(%a0),%d0
	cmp.l %d0,%d7
	jcs .L27
	mvz.b 2(%a0),%d0
	cmp.l %d0,%d7
	jcs .L27
	tst.b panel+12.l
	jeq .L28
	tst.b 4(%a0)
	jeq .L45
	mvz.b 4(%a0),%d1
	moveq #1,%d0
	moveq #8,%d2
	cmp.l %d1,%d2
	jcc .L30
	clr.l %d0
.L30:
	move.l %d0,52(%sp)
.L29:
	mvz.b 2(%a0),%d3
	mvz.b 1(%a0),%d5
	move.b (%a0),%d2
	clr.l %d6
	lea panel+13,%a0
	mvz.b %d2,%d0
.L31:
	clr.b %d7
	addq.l #1,%d6
	move.b %d7,-1(%a0,%d6.l)
	cmp.l #1024,%d6
	jne .L31
	move.l %d0,-(%sp)
	clr.l -(%sp)
	lea label,%a2
	jsr (%a2)
	move.l %d5,-(%sp)
	pea 1.w
	jsr (%a2)
	move.l %d3,-(%sp)
	mulu.w #6,%d3
	mulu.w #6,%d5
	pea 2.w
	jsr (%a2)
	mvz.b %d2,%d2
	move.w #4,%a6
	lea dot,%a4
	move.l %d3,72(%sp)
	moveq #10,%d1
	move.l %d5,%a3
	add.l %d3,%a3
	tst.l %a3
	sne %d0
	move.l %a3,%d3
	mulu.w #43,%d2
	lsl.l %d1,%d3
	lea (24,%sp),%sp
	move.l %d2,56(%sp)
	mvs.b %d0,%d0
	move.l %d3,%a2
	clr.l %d3
	neg.l %d0
	lsl.l %d1,%d0
.L43:
	move.l %a6,%d7
	subq.l #4,%d7
	move.l %d7,44(%sp)
	cmp.l %d5,%d3
	jcs .L46
	move.l %d3,%a0
	sub.l %d5,%a0
	cmp.l 48(%sp),%a0
	jcc .L47
	move.l %a2,%d1
	move.l 48(%sp),%d2
	divu.l %d2,%d1
	moveq #20,%d7
	move.l %d1,%d2
	move.l %d1,%a0
	muls.l %d1,%d2
	move.l #1536,%d1
	sub.l %a0,%d1
	muls.l %d1,%d2
	add.l #262144,%d2
	add.l %d2,%d2
	lsr.l %d7,%d2
	move.l %d2,%a5
.L32:
	tst.l 52(%sp)
	jne .L34
	tst.l %a3
	jeq .L34
	cmp.l #570,%d3
	jls .L34
	move.w #1024,%a0
	move.l %d3,%a1
	moveq #23,%d1
	lea (-570,%a1),%a1
	sub.l %a5,%a0
	cmp.l %a1,%d1
	jcs .L48
	moveq #10,%d7
	move.l %d3,%d2
	move.l #608256,%a5
	lsl.l %d7,%d2
	sub.l %d2,%a5
	moveq #24,%d2
	move.l %a5,%d1
	divu.l %d2,%d1
	move.l #1536,%d2
	moveq #20,%d7
	sub.l %d1,%d2
	mulu.w %d1,%d1
	muls.l %d1,%d2
	add.l #262144,%d2
	add.l %d2,%d2
	lsr.l %d7,%d2
.L36:
	move.l %a0,%d1
	moveq #10,%d7
	muls.l %d1,%d2
	move.w #1024,%a5
	add.l #512,%d2
	lsr.l %d7,%d2
	sub.l %d2,%a5
.L34:
	move.l %d0,%d2
	cmp.l %d0,%a5
	jls .L37
	move.l %a5,%d2
.L37:
	move.l 56(%sp),%d1
	move.l #102400,%d7
	muls.l %d1,%d2
	add.l #51200,%d2
	divu.l %d7,%d2
	move.l %d2,%d7
	add.l #16,%d7
	cmp.l %d0,%a5
	jcc .L38
	move.l %a5,%d0
.L38:
	move.l 56(%sp),%d1
	move.l #102400,%d2
	muls.l %d1,%d0
	add.l #51200,%d0
	divu.l %d2,%d0
	move.l %d0,%d2
	add.l #15,%d2
.L39:
	cmp.l %d7,%d2
	jls .L40
	move.l 44(%sp),%d2
	moveq #5,%d7
	remu.l %d7,%d0:%d2
	tst.l %d0
	jne .L41
	pea 61.w
	move.l %a6,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
.L41:
	moveq #30,%d1
	move.l 44(%sp),%d7
	remu.l %d1,%d0:%d7
	tst.l %d0
	jne .L42
	pea 60.w
	move.l %a6,-(%sp)
	jsr (%a4)
	addq.l #8,%sp
.L42:
	addq.l #5,%d3
	addq.l #1,%a6
	lea (-5120,%a2),%a2
	moveq #125,%d2
	cmp.l %a6,%d2
	jne .L49
	clr.b %d3
	move.b %d3,panel+12
.L28:
	lea panel+13,%a0
.L44:
	move.l 68(%sp),%a1
	lea (%a0,%d4.l),%a2
	move.b (%a2),(%a1,%d4.l)
	addq.l #1,%d4
	cmp.l #1024,%d4
	jne .L44
	jra .L24
.L45:
	clr.l 52(%sp)
	jra .L29
.L49:
	move.l %a5,%d0
	jra .L43
.L46:
	move.l %d6,%a5
	jra .L32
.L47:
	sub.l %a5,%a5
	jra .L32
.L48:
	clr.l %d2
	jra .L36
.L40:
	move.l %d2,-(%sp)
	move.l %a6,-(%sp)
	jsr (%a4)
	addq.l #1,%d2
	addq.l #8,%sp
	jra .L39
	.size	duck_draw, .-duck_draw
	.section	.rodata
	.align	2
	.type	digits.0, @object
	.size	digits.0, 20
digits.0:
	.word	31599
	.word	11415
	.word	29671
	.word	29647
	.word	23497
	.word	31183
	.word	31215
	.word	29330
	.word	31727
	.word	31695
	.align	2
	.type	names.1, @object
	.size	names.1, 24
names.1:
	.word	11245
	.word	24557
	.word	29842
	.zero	2
	.word	23533
	.word	31599
	.word	18727
	.word	27502
	.word	27565
	.word	31143
	.word	18727
	.zero	2
	.data
	.align	2
	.type	panel, @object
	.size	panel, 1038
panel:
	.zero	1038
