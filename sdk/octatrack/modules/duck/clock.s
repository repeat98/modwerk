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
	movem.l #15612,(%sp)
	moveq #7,%d3
	and.l 48(%sp),%d3
	move.l 52(%sp),%a0
	move.b -2147457603,%d0
	move.b %d0,43(%sp)
	move.b -2147457602,%d6
	move.l -2147483640,%d1
	move.l %d1,%d2
	mvz.b %d2,%d2
	tst.b %d1
	jeq .L10
	eor.l #255,%d2
.L10:
	lsr.l #8,%d1
	muls.w #257,%d2
	move.l 56(%sp),%a1
	mvz.b %d1,%d1
	or.l %d2,%d1
	move.w %d1,2(%a1)
	move.l %d3,%a1
	add.l #-2147457808,%a1
	lea (-32,%a1),%a1
	moveq #1,%d1
	move.b 32(%a1),%d0
	move.w %d0,%a3
	move.b (%a1),%d4
	cmp.l -2147457608.l,%d1
	jne .L44
	tst.b 48(%a1)
	sne %d5
	lea (48,%a1),%a1
	mvs.b %d5,%d5
	neg.l %d5
.L11:
	moveq #34,%d2
	muls.l %d3,%d2
	lea tracks,%a2
	move.l 1175473392,%a5
	lea (%a2,%d2.l),%a1
	tst.b 33(%a1)
	jeq .L12
	cmp.l (%a2,%d2.l),%a0
	jne .L12
.L69:
	move.w 28(%a1),%d1
	jra .L13
.L44:
	clr.l %d5
	jra .L11
.L12:
	lea (%a2,%d2.l),%a1
	move.l %a5,%a4
	sub.l 4(%a1),%a4
	tst.b 32(%a1)
	jne .L14
.L16:
	moveq #1,%d7
.L15:
	move.w %a3,%d0
	mvz.b %d0,%d1
	moveq #1,%d0
	cmp.l %d1,%d0
	jne .L45
	tst.l %d7
	jne .L46
	move.b 30(%a2,%d2.l),%d1
	eor.l %d0,%d1
	tst.b %d1
	sne %d1
	mvs.b %d1,%d1
	neg.l %d1
.L17:
	moveq #1,%d0
	lea (%a2,%d2.l),%a1
	move.l %a0,(%a2,%d2.l)
	move.b %d5,32(%a1)
	move.l %a5,4(%a1)
	move.b %d0,33(%a1)
	move.w %a3,%d0
	lea tracks,%a3
	move.b %d0,30(%a1)
	tst.l %d7
	jne .L18
	tst.l %d5
	jne .L19
.L18:
	moveq #-1,%d7
	lea (%a3,%d2.l),%a0
	clr.l 16(%a0)
	move.w %d7,28(%a0)
	tst.l %d5
	jne .L20
.L42:
	moveq #-1,%d1
.L13:
	movem.l (%sp),#15612
	move.l 56(%sp),%a0
	move.w %d1,(%a0)
	lea (44,%sp),%sp
	rts
.L14:
	move.l (%a2,%d2.l),%d1
	addq.l #1,%d1
	cmp.l %a0,%d1
	jne .L16
	cmp.l #3000000,%a4
	jgt .L16
	cmp.l #-3000000,%a4
	slt %d7
	mvs.b %d7,%d7
	neg.l %d7
	jra .L15
.L45:
	clr.l %d1
	jra .L17
.L46:
	move.l %d7,%d1
	jra .L17
.L19:
	lea (16,%a1),%a0
	tst.l %d1
	jeq .L21
	move.l (%a0),%d5
	tst.l %d5
	jeq .L22
	move.l 20(%a1),%d5
.L22:
	move.b 43(%sp),%d0
	moveq #15,%d1
	and.l %d1,%d6
	move.l #635712,%d7
	mulu.w #2330,%d3
	move.l %d5,24(%a2,%d2.l)
	mvz.b %d4,%d4
	and.l %d1,%d0
	move.l #36568,%d1
	muls.l %d1,%d6
	muls.l %d7,%d0
	move.l %d0,%a0
	move.l #36437,%d0
	add.l %d6,%a0
	add.l #1074668000,%a0
	mvz.b (%a0,%d0.l),%d7
	lea (%a0,%d3.l),%a4
	tst.l %d7
	jeq .L23
	move.b 81(%a4),%d0
.L24:
	mvz.b %d0,%d0
	moveq #6,%d3
	cmp.l %d0,%d3
	jcs .L47
	lea (ticks.0),%a1
	mvz.b (%a1,%d0.l),%d6
.L25:
	tst.l %d7
	jeq .L26
	move.b 80(%a4),%d0
.L27:
	mvz.b %d0,%d0
	move.l %d0,%d1
	subq.l #1,%d1
	lsr.l #6,%d1
	jeq .L28
	moveq #16,%d0
.L28:
	move.l #36432,%d1
	move.b (%a0,%d1.l),%d3
	move.l #36433,%d1
	move.b (%a0,%d1.l),%d1
	tst.l %d7
	jeq .L31
	lsl.l #8,%d3
	mvz.b %d1,%d1
	or.l %d3,%d1
	tst.w %d1
	jle .L31
	move.l #36434,%a1
	moveq #6,%d7
	mvz.b (%a0,%a1.l),%d3
	cmp.l %d3,%d7
	jcs .L49
	lea (ticks.0),%a0
	mvz.b (%a0,%d3.l),%d3
.L32:
	muls.w %d3,%d1
	move.l %d6,%a0
	lea -1(%a0,%d1.l),%a0
	move.l %a0,%d1
	divu.l %d6,%d1
	cmp.l %d0,%d1
	jcc .L31
	move.l %d1,%d0
.L31:
	tst.l %d4
	jeq .L34
	cmp.l %d4,%d0
	jcs .L34
	move.l %d4,%d3
	subq.l #1,%d3
	cmp.l %d4,%d0
	jne .L35
.L68:
	clr.l %d4
.L35:
	move.l %d6,-(%sp)
	move.l %d3,-(%sp)
	move.l %a4,-(%sp)
	lea swing_delay,%a5
	add.l %d2,%a2
	jsr (%a5)
	move.l %d0,12(%a2)
	move.l %d6,-(%sp)
	move.l %d4,-(%sp)
	moveq #10,%d4
	move.l %d0,%d7
	move.l %a4,-(%sp)
	jsr (%a5)
	clr.l 8(%a2)
	lea (24,%sp),%sp
	move.l #2646000,%d1
	muls.l %d1,%d6
	moveq #-1,%d1
	add.l %d6,%d0
	sub.l %d7,%d0
	move.l %d0,16(%a2)
	lsr.l %d4,%d0
	divu.l %d0,%d1
	move.l %d1,20(%a2)
	tst.l %d5
	jeq .L36
	move.b 31(%a2),%d3
	moveq #7,%d7
	addq.l #1,%d3
	and.l %d7,%d3
.L37:
	move.b %d3,31(%a3,%d2.l)
.L38:
	lea (%a3,%d2.l),%a1
	move.l 16(%a1),%d3
	tst.l %d3
	jeq .L69
	move.l 8(%a1),%d0
	move.l 12(%a1),%d1
	cmp.l %d0,%d1
	jls .L41
	move.l 24(%a1),%d3
	tst.l %d3
	jeq .L42
	sub.l %d0,%d1
	moveq #10,%d7
	moveq #12,%d4
	mvz.b 31(%a1),%d2
	lsr.l %d7,%d1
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
	jra .L13
.L23:
	move.l #36436,%d0
	move.b (%a0,%d0.l),%d0
	jra .L24
.L47:
	moveq #6,%d6
	jra .L25
.L26:
	move.l #36435,%d0
	move.b (%a0,%d0.l),%d0
	jra .L27
.L49:
	moveq #6,%d3
	jra .L32
.L34:
	move.l %d0,%d3
	subq.l #1,%d3
	jra .L68
.L36:
	moveq #7,%d0
	and.l %d0,%d3
	jra .L37
.L21:
	tst.l (%a0)
	jeq .L38
	addq.l #8,%a1
	move.l %a4,%d1
	add.l %d1,(%a1)
	move.l (%a1),%d0
	tst.l %d0
	jge .L39
	clr.l %d0
.L39:
	move.l %d0,(%a1)
	jra .L38
.L41:
	and.l #-1024,%d3
	sub.l %d1,%d0
	cmp.l %d0,%d3
	jls .L50
	moveq #10,%d1
	moveq #20,%d3
	lsr.l %d1,%d0
	lea (20,%a1),%a1
	muls.l (%a1),%d0
	lsr.l %d3,%d0
.L43:
	add.l %d2,%a3
	mvz.b 31(%a3),%d1
	moveq #12,%d4
	lsl.l %d4,%d1
	or.l %d1,%d0
	move.w %d0,%d1
	move.w %d0,28(%a3)
	jra .L13
.L50:
	move.l #4095,%d0
	jra .L43
.L20:
	tst.l %d1
	jeq .L38
	clr.l %d5
	jra .L22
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
        .word 2,0
        .long duck_fill,0,0
