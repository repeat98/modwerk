| Generated from clock.c by generate.py
#NO_APP
	.file	"clock.c"
	.text
	.align	2
	.type	swing_delay, @function
swing_delay:
	move.l %d3,-(%sp)
	moveq #31,%d1
	move.l %d2,-(%sp)
	move.l 16(%sp),%d0
	move.l 12(%sp),%a1
	cmp.l %d0,%d1
	jcs .L5
	moveq #71,%d1
.L2:
	move.l %d0,%d2
	lsr.l #3,%d2
	moveq #3,%d3
	and.l %d3,%d2
	sub.l %d2,%d1
	moveq #7,%d2
	and.l %d2,%d0
	mvz.b (%a1,%d1.l),%d1
	lsr.l %d0,%d1
	moveq #1,%d0
	and.l %d1,%d0
	btst #0,%d1
	jeq .L1
	mvz.b 82(%a1),%d0
	moveq #30,%d3
	cmp.l %d0,%d3
	jcc .L4
	moveq #30,%d0
.L4:
	mulu.w 22(%sp),%d0
	move.l #52920,%d1
	muls.l %d1,%d0
.L1:
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L5:
	moveq #67,%d1
	jra .L2
	.size	swing_delay, .-swing_delay
	.align	2
	.globl	duck_fill
	.type	duck_fill, @function
duck_fill:
	lea (-44,%sp),%sp
	moveq #7,%d1
	movem.l #15612,(%sp)
	and.l 48(%sp),%d1
	move.l 52(%sp),%a3
	moveq #1,%d4
	move.b -2147457603,%d0
	move.b -2147457602,%d2
	move.l %d1,%a0
	add.l #-2147457808,%a0
	move.b (%a0),%d7
	lea (-32,%a0),%a0
	move.w %d0,%a1
	move.w %d2,%a5
	move.b (%a0),43(%sp)
	cmp.l -2147457608.l,%d4
	jne .L43
	tst.b 48(%a0)
	sne %d4
	lea (48,%a0),%a0
	mvs.b %d4,%d4
	neg.l %d4
.L10:
	moveq #34,%d2
	muls.l %d1,%d2
	lea tracks,%a2
	move.l 1175473392,%a4
	lea (%a2,%d2.l),%a0
	tst.b 33(%a0)
	jeq .L11
	cmp.l (%a2,%d2.l),%a3
	jne .L11
	move.w 28(%a0),%d1
.L12:
	movem.l (%sp),#15612
	move.l 56(%sp),%a0
	move.w %d1,(%a0)
	lea (44,%sp),%sp
	rts
.L43:
	clr.l %d4
	jra .L10
.L11:
	lea (%a2,%d2.l),%a0
	move.l %a4,%d6
	sub.l 4(%a0),%d6
	tst.b 32(%a0)
	jne .L13
.L15:
	moveq #1,%d5
.L14:
	mvz.b %d7,%d3
	moveq #1,%d0
	cmp.l %d3,%d0
	jne .L44
	tst.l %d5
	jne .L45
	move.b 30(%a2,%d2.l),%d3
	eor.l %d0,%d3
	tst.b %d3
	sne %d3
	mvs.b %d3,%d3
	neg.l %d3
.L16:
	moveq #1,%d0
	move.l %a3,(%a2,%d2.l)
	lea (%a2,%d2.l),%a0
	move.b %d7,30(%a0)
	move.b %d4,32(%a0)
	move.l %a4,4(%a0)
	lea tracks,%a3
	move.b %d0,33(%a0)
	tst.l %d5
	jne .L17
	tst.l %d4
	jne .L18
.L17:
	moveq #-1,%d5
	lea (%a3,%d2.l),%a0
	clr.l 16(%a0)
	move.w %d5,28(%a0)
	tst.l %d4
	jne .L19
.L41:
	moveq #-1,%d1
	jra .L12
.L13:
	move.l (%a2,%d2.l),%a0
	addq.l #1,%a0
	cmp.l %a3,%a0
	jne .L15
	cmp.l #3000000,%d6
	jgt .L15
	cmp.l #-3000000,%d6
	slt %d5
	mvs.b %d5,%d5
	neg.l %d5
	jra .L14
.L44:
	clr.l %d3
	jra .L16
.L45:
	move.l %d5,%d3
	jra .L16
.L18:
	lea (16,%a0),%a4
	tst.l %d3
	jeq .L20
	move.l (%a4),%d3
	tst.l %d3
	jeq .L21
	move.l 20(%a0),%d3
.L21:
	moveq #15,%d4
	move.l %a1,%d0
	move.l #635712,%d5
	and.l %d4,%d0
	move.l %a5,%d4
	mulu.w #2330,%d1
	move.l %d3,24(%a2,%d2.l)
	mvz.b 43(%sp),%d7
	muls.l %d5,%d0
	moveq #15,%d5
	and.l %d5,%d4
	move.l #36568,%d5
	move.l %d0,%a0
	move.l #36437,%d0
	muls.l %d5,%d4
	add.l %d4,%a0
	add.l #1074668000,%a0
	mvz.b (%a0,%d0.l),%d4
	lea (%a0,%d1.l),%a4
	tst.l %d4
	jeq .L22
	move.b 81(%a4),%d0
.L23:
	mvz.b %d0,%d0
	moveq #6,%d1
	cmp.l %d0,%d1
	jcs .L46
	lea (ticks.0),%a1
	mvz.b (%a1,%d0.l),%d6
.L24:
	tst.l %d4
	jeq .L25
	move.b 80(%a4),%d5
.L26:
	mvz.b %d5,%d5
	move.l %d5,%d0
	subq.l #1,%d0
	lsr.l #6,%d0
	jeq .L27
	moveq #16,%d5
.L27:
	move.l #36432,%d0
	move.b (%a0,%d0.l),%d1
	move.l #36433,%d0
	move.b (%a0,%d0.l),%d0
	tst.l %d4
	jeq .L30
	lsl.l #8,%d1
	mvz.b %d0,%d0
	or.l %d1,%d0
	tst.w %d0
	jle .L30
	move.l #36434,%d1
	moveq #6,%d4
	mvz.b (%a0,%d1.l),%d1
	cmp.l %d1,%d4
	jcs .L48
	lea (ticks.0),%a0
	mvz.b (%a0,%d1.l),%d1
.L31:
	muls.w %d1,%d0
	move.l %d6,%a0
	lea -1(%a0,%d0.l),%a0
	move.l %a0,%d0
	divu.l %d6,%d0
	cmp.l %d5,%d0
	jcc .L30
	move.l %d0,%d5
.L30:
	tst.l %d7
	jeq .L33
	cmp.l %d7,%d5
	jcs .L33
	move.l %d7,%d4
	subq.l #1,%d4
	cmp.l %d7,%d5
	jne .L34
.L64:
	clr.l %d7
.L34:
	move.l %d6,-(%sp)
	move.l %d4,-(%sp)
	move.l %a4,-(%sp)
	lea swing_delay,%a5
	add.l %d2,%a2
	jsr (%a5)
	move.l %d0,12(%a2)
	move.l %d6,-(%sp)
	move.l %d7,-(%sp)
	move.l %d0,%d5
	move.l %a4,-(%sp)
	jsr (%a5)
	clr.l 8(%a2)
	lea (24,%sp),%sp
	move.l #2646000,%d1
	muls.l %d1,%d6
	moveq #-1,%d1
	add.l %d6,%d0
	sub.l %d5,%d0
	moveq #10,%d5
	move.l %d0,16(%a2)
	lsr.l %d5,%d0
	divu.l %d0,%d1
	move.l %d1,20(%a2)
	tst.l %d3
	jeq .L35
	move.b 31(%a2),%d0
	moveq #7,%d1
	addq.l #1,%d0
	and.l %d1,%d0
.L36:
	move.b %d0,31(%a3,%d2.l)
.L37:
	lea (%a3,%d2.l),%a1
	move.l 16(%a1),%d3
	tst.l %d3
	jne .L39
	move.w 28(%a1),%d1
	jra .L12
.L22:
	move.l #36436,%d0
	move.b (%a0,%d0.l),%d0
	jra .L23
.L46:
	moveq #6,%d6
	jra .L24
.L25:
	move.l #36435,%d0
	move.b (%a0,%d0.l),%d5
	jra .L26
.L48:
	moveq #6,%d1
	jra .L31
.L33:
	move.l %d5,%d4
	subq.l #1,%d4
	jra .L64
.L35:
	moveq #7,%d0
	and.l %d4,%d0
	jra .L36
.L20:
	tst.l (%a4)
	jeq .L37
	addq.l #8,%a0
	add.l %d6,(%a0)
	move.l (%a0),%d0
	tst.l %d0
	jge .L38
	clr.l %d0
.L38:
	move.l %d0,(%a0)
	jra .L37
.L39:
	move.l 8(%a1),%d0
	move.l 12(%a1),%d1
	cmp.l %d0,%d1
	jls .L40
	move.l 24(%a1),%d3
	tst.l %d3
	jeq .L41
	sub.l %d0,%d1
	moveq #10,%d5
	moveq #12,%d4
	mvz.b 31(%a1),%d2
	lsr.l %d5,%d1
	moveq #20,%d0
	lsl.l %d4,%d2
	muls.l %d3,%d1
	lsr.l %d0,%d1
	move.l %d2,%a0
	subq.l #1,%a0
	move.l %a0,%d0
	sub.l %d1,%d0
	and.l #32767,%d0
	move.w %d0,%d1
	move.w %d0,28(%a1)
	jra .L12
.L40:
	and.l #-1024,%d3
	sub.l %d1,%d0
	cmp.l %d0,%d3
	jls .L49
	moveq #10,%d1
	moveq #20,%d4
	lsr.l %d1,%d0
	lea (20,%a1),%a1
	muls.l (%a1),%d0
	lsr.l %d4,%d0
.L42:
	add.l %d2,%a3
	mvz.b 31(%a3),%d1
	moveq #12,%d5
	lsl.l %d5,%d1
	or.l %d1,%d0
	move.w %d0,%d1
	move.w %d0,28(%a3)
	jra .L12
.L49:
	move.l #4095,%d0
	jra .L42
.L19:
	tst.l %d3
	jeq .L37
	clr.l %d3
	jra .L21
	.size	duck_fill, .-duck_fill
	.section	.rodata
	.type	ticks.0, @object
	.size	ticks.0, 7
ticks.0:
	.base64	"AwQGCAwYMA=="
	.section	.data,"aw"
	.align	2
	.type	tracks, @object
	.size	tracks, 272
tracks:
	.zero	272

        .section .rodata
        .balign 4
        .globl duck_record
duck_record:
        .long 1,0,0,0
        .word 1,0
        .long duck_fill,0,0
