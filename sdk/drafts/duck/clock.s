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
	moveq #7,%d0
	movem.l #3324,(%sp)
	and.l 48(%sp),%d0
	move.l #-2147457808,%a0
	moveq #1,%d4
	move.l 52(%sp),%d3
	move.b -2147457603,%d1
	add.l %d0,%a0
	move.l %d0,%a1
	move.b %d1,37(%sp)
	move.b -2147457602,%d2
	move.b (%a0),%d6
	move.l #-2147457840,%a0
	add.l %d0,%a0
	move.b (%a0),43(%sp)
	move.b %d2,41(%sp)
	cmp.l -2147457608.l,%d4
	jne .L36
	move.l #-2147457792,%a0
	add.l %d0,%a0
	tst.b (%a0)
	sne %d0
	mvs.b %d0,%d0
	neg.l %d0
	move.l %d0,%a0
.L10:
	move.l %a1,%d2
	moveq #34,%d5
	muls.l %d5,%d2
	lea tracks,%a2
	move.l 1175473392,%d7
	lea (%a2,%d2.l),%a3
	tst.b 33(%a3)
	jeq .L11
	cmp.l (%a2,%d2.l),%d3
	jne .L11
	move.w 28(%a3),%d1
.L12:
	movem.l (%sp),#3324
	move.l 56(%sp),%a0
	move.w %d1,(%a0)
	lea (44,%sp),%sp
	rts
.L36:
	sub.l %a0,%a0
	jra .L10
.L11:
	lea (%a2,%d2.l),%a3
	move.l %d7,%d5
	sub.l 4(%a3),%d5
	tst.b 32(%a3)
	jne .L13
.L15:
	moveq #1,%d4
.L14:
	mvz.b %d6,%d0
	moveq #1,%d1
	cmp.l %d0,%d1
	jne .L37
	tst.l %d4
	jne .L38
	move.b 30(%a2,%d2.l),%d0
	eor.l %d1,%d0
	tst.b %d0
	sne %d0
	mvs.b %d0,%d0
	neg.l %d0
.L16:
	lea (%a2,%d2.l),%a3
	move.b %d6,30(%a3)
	moveq #1,%d1
	move.w %a0,%d6
	move.l %d3,(%a2,%d2.l)
	move.l #tracks,%d3
	move.l %d7,4(%a3)
	move.b %d1,33(%a3)
	move.b %d6,32(%a3)
	tst.l %d4
	jne .L17
	tst.l %a0
	jne .L18
.L17:
	moveq #-1,%d1
	moveq #7,%d4
	move.l %d3,%a3
	add.l %d2,%a3
	clr.l 16(%a3)
	move.w %d1,28(%a3)
	move.b %d4,31(%a3)
	tst.l %a0
	jne .L19
.L34:
	moveq #-1,%d1
	jra .L12
.L13:
	move.l (%a2,%d2.l),%d0
	addq.l #1,%d0
	cmp.l %d3,%d0
	jne .L15
	cmp.l #3000000,%d5
	jgt .L15
	cmp.l #-3000000,%d5
	slt %d4
	mvs.b %d4,%d4
	neg.l %d4
	jra .L14
.L37:
	clr.l %d0
	jra .L16
.L38:
	move.l %d4,%d0
	jra .L16
.L18:
	lea (16,%a3),%a0
	tst.l %d0
	jeq .L20
	move.l (%a0),%d0
	tst.l %d0
	jeq .L21
	move.l 20(%a3),%d0
.L21:
	move.b 37(%sp),%d1
	move.b 41(%sp),%d4
	moveq #15,%d5
	move.l #635712,%d6
	move.l %d0,24(%a2,%d2.l)
	move.l #36437,%d0
	and.l %d5,%d1
	and.l %d5,%d4
	move.l #36568,%d5
	muls.l %d6,%d1
	move.w %a1,%d6
	muls.l %d5,%d4
	move.l %d1,%a0
	add.l %d4,%a0
	add.l #1074668000,%a0
	mulu.w #2330,%d6
	mvz.b (%a0,%d0.l),%d1
	mvz.b 43(%sp),%d4
	lea (%a0,%d6.l),%a3
	tst.l %d1
	jeq .L22
	move.b 81(%a3),%d0
.L23:
	mvz.b %d0,%d0
	moveq #6,%d5
	cmp.l %d0,%d5
	jcs .L39
	lea (ticks.0),%a1
	mvz.b (%a1,%d0.l),%d5
.L24:
	tst.l %d1
	jeq .L25
	move.b 80(%a3),%d0
.L26:
	mvz.b %d0,%d0
	move.l %d0,%d1
	subq.l #1,%d1
	lsr.l #6,%d1
	jeq .L27
	moveq #16,%d0
.L27:
	tst.l %d4
	jeq .L28
	cmp.l %d4,%d0
	jcs .L28
	move.l %d4,%d1
	subq.l #1,%d1
	cmp.l %d4,%d0
	jne .L29
.L53:
	clr.l %d4
.L29:
	move.l %d5,-(%sp)
	move.l #swing_delay,%d7
	move.l %d1,-(%sp)
	move.l %a3,-(%sp)
	move.l %d7,%a0
	add.l %d2,%a2
	jsr (%a0)
	lea (31,%a2),%a2
	move.l %d7,%a0
	move.l %d0,-19(%a2)
	move.l %d5,-(%sp)
	move.l %d4,-(%sp)
	moveq #10,%d4
	move.l %d0,%d6
	move.l %a3,-(%sp)
	jsr (%a0)
	clr.l -23(%a2)
	lea (24,%sp),%sp
	move.l #2646000,%d1
	muls.l %d1,%d5
	moveq #-1,%d1
	add.l %d5,%d0
	sub.l %d6,%d0
	move.l %d0,-15(%a2)
	moveq #7,%d5
	lsr.l %d4,%d0
	divu.l %d0,%d1
	move.l %d1,-11(%a2)
	move.b (%a2),%d0
	addq.l #1,%d0
	and.l %d5,%d0
	move.b %d0,(%a2)
.L30:
	move.l %d3,%a1
	add.l %d2,%a1
	move.l 16(%a1),%d4
	tst.l %d4
	jne .L32
	move.w 28(%a1),%d1
	jra .L12
.L22:
	move.l #36436,%d0
	move.b (%a0,%d0.l),%d0
	jra .L23
.L39:
	moveq #6,%d5
	jra .L24
.L25:
	move.l #36435,%d0
	move.b (%a0,%d0.l),%d0
	jra .L26
.L28:
	move.l %d0,%d1
	subq.l #1,%d1
	jra .L53
.L20:
	tst.l (%a0)
	jeq .L30
	addq.l #8,%a3
	add.l %d5,(%a3)
	move.l (%a3),%d0
	tst.l %d0
	jge .L31
	clr.l %d0
.L31:
	move.l %d0,(%a3)
	jra .L30
.L32:
	move.l 8(%a1),%d0
	move.l 12(%a1),%d1
	cmp.l %d0,%d1
	jls .L33
	move.l 24(%a1),%d2
	tst.l %d2
	jeq .L34
	sub.l %d0,%d1
	moveq #10,%d0
	moveq #12,%d6
	lsr.l %d0,%d1
	mvz.b 31(%a1),%d3
	muls.l %d2,%d1
	lsl.l %d6,%d3
	moveq #20,%d2
	lsr.l %d2,%d1
	move.l %d3,%a0
	subq.l #1,%a0
	move.l %a0,%d0
	sub.l %d1,%d0
	and.l #32767,%d0
	move.w %d0,%d1
	move.w %d0,28(%a1)
	jra .L12
.L33:
	and.l #-1024,%d4
	sub.l %d1,%d0
	cmp.l %d0,%d4
	jls .L41
	moveq #10,%d4
	moveq #20,%d5
	lsr.l %d4,%d0
	lea (20,%a1),%a1
	muls.l (%a1),%d0
	lsr.l %d5,%d0
.L35:
	move.l %d3,%a0
	add.l %d2,%a0
	mvz.b 31(%a0),%d1
	moveq #12,%d6
	lsl.l %d6,%d1
	or.l %d1,%d0
	move.w %d0,%d1
	move.w %d0,28(%a0)
	jra .L12
.L41:
	move.l #4095,%d0
	jra .L35
.L19:
	tst.l %d0
	jeq .L30
	clr.l %d0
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
