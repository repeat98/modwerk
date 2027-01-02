| Braids (c) Emilie Gillet, MIT; compiled by engine/regen.py. Do not edit.
#NO_APP
	.file	"braids_glue.cc"
	.text
	.align	2
	.globl	memset
	.type	memset, @function
memset:
	lea (-24,%sp),%sp
	movem.l #3132,(%sp)
	move.l 32(%sp),%d3
	move.l %d3,%d0
	mvz.b %d0,%d0
	move.l 36(%sp),%d1
	move.l #16843009,%d2
	move.l 28(%sp),%a0
	muls.l %d2,%d0
	tst.l %d1
	jeq .L18
	move.l %a0,%d2
	moveq #3,%d4
	and.l %d4,%d2
	move.l %a0,%a1
.L25:
	tst.l %d2
	jeq .L3
	move.b %d3,(%a1)
	addq.l #1,%a1
	move.l %a1,%d2
	moveq #3,%d5
	and.l %d5,%d2
	subq.l #1,%d1
	tst.l %d1
	jne .L25
.L5:
	move.l %d1,%d0
	subq.l #1,%d0
	tst.l %d1
	jeq .L18
.L8:
	lea 1(%a1,%d0.l),%a3
.L13:
	move.l %a1,%a2
	addq.l #1,%a1
	move.b %d3,(%a2)
	cmp.l %a1,%a3
	jne .L13
.L18:
	movem.l (%sp),#3132
	move.l %a0,%d0
	lea (24,%sp),%sp
	rts
.L3:
	moveq #15,%d2
	cmp.l %d1,%d2
	jcc .L28
	move.l %d1,%d2
	moveq #-16,%d5
	add.l #-16,%d2
	and.l %d5,%d2
	lea 16(%a1,%d2.l),%a2
.L10:
	move.l %d0,(%a1)
	move.l %d0,4(%a1)
	move.l %d0,8(%a1)
	move.l %d0,12(%a1)
	lea (16,%a1),%a1
	cmp.l %a1,%a2
	jne .L10
	moveq #12,%d2
	moveq #15,%d4
	and.l %d1,%d2
	and.l %d4,%d1
	tst.l %d2
	jeq .L5
	move.l %a2,%d4
	move.l %a2,%a1
	add.l %d1,%d4
.L11:
	move.l %a1,%a3
	addq.l #4,%a1
	move.l %d4,%d2
	moveq #3,%d5
	move.l %d0,(%a3)
	sub.l %a1,%d2
	cmp.l %d2,%d5
	jcs .L11
	move.l %d1,%d0
	moveq #-4,%d2
	subq.l #4,%d0
	and.l %d2,%d0
	and.l %d5,%d1
	lea 4(%a2,%d0.l),%a1
	move.l %d1,%d0
	subq.l #1,%d0
	tst.l %d1
	jne .L8
	jra .L18
.L28:
	moveq #3,%d4
	cmp.l %d1,%d4
	jcc .L29
	move.l %a1,%a2
	move.l %a2,%d4
	move.l %a2,%a1
	add.l %d1,%d4
	jra .L11
.L29:
	move.l %d1,%d0
	subq.l #1,%d0
	lea 1(%a1,%d0.l),%a3
	jra .L13
	.size	memset, .-memset
	.align	2
	.globl	braids_init
	.type	braids_init, @function
braids_init:
	move.l %a3,-(%sp)
	move.l #8824,%d1
	move.l %a2,-(%sp)
	move.l 12(%sp),%d0
	pea 8824.w
	clr.l -(%sp)
	muls.l %d1,%d0
	lea memset,%a3
	move.l %d0,%a2
	add.l #_ZL5store,%a2
	move.l %a2,-(%sp)
	jsr (%a3)
	clr.b %d0
	pea 194.w
	clr.l -(%sp)
	pea 256(%a2)
	moveq #1,%d1
	move.l %d1,114(%a2)
	move.l #49153,%d1
	move.l %d1,128(%a2)
	clr.l 110(%a2)
	clr.l 124(%a2)
	clr.l 146(%a2)
	clr.l 160(%a2)
	clr.l 182(%a2)
	clr.l 196(%a2)
	move.b %d0,122(%a2)
	clr.w %d0
	clr.b %d1
	move.w %d0,136(%a2)
	move.l #503316480,%d0
	move.l %d0,132(%a2)
	moveq #1,%d0
	move.l %d0,150(%a2)
	clr.w %d0
	move.b %d1,158(%a2)
	move.l #49153,%d1
	move.l %d1,164(%a2)
	move.l #503316480,%d1
	move.l %d1,168(%a2)
	clr.b %d1
	move.w %d0,172(%a2)
	moveq #1,%d0
	move.l %d0,186(%a2)
	move.l #49153,%d0
	move.l %d0,200(%a2)
	clr.w %d0
	move.b %d1,194(%a2)
	move.l #503316480,%d1
	move.l %d1,204(%a2)
	move.w %d0,208(%a2)
	jsr (%a3)
	moveq #1,%d1
	clr.l 450(%a2)
	clr.l 458(%a2)
	move.l #4093,%d0
	move.l %d0,454(%a2)
	move.l %d0,474(%a2)
	move.l %d0,494(%a2)
	move.l %d0,514(%a2)
	moveq #1,%d0
	move.l %d0,556(%a2)
	move.l %d0,586(%a2)
	clr.l 462(%a2)
	clr.l 470(%a2)
	clr.l 478(%a2)
	clr.l 482(%a2)
	clr.l 490(%a2)
	clr.l 498(%a2)
	clr.l 502(%a2)
	clr.l 510(%a2)
	clr.l 518(%a2)
	clr.l 522(%a2)
	clr.l 548(%a2)
	clr.l 552(%a2)
	clr.l 536(%a2)
	clr.l 578(%a2)
	clr.l 582(%a2)
	clr.l 566(%a2)
	clr.l 608(%a2)
	clr.l 612(%a2)
	lea (24,%sp),%sp
	move.b %d1,530(%a2)
	move.b %d1,560(%a2)
	move.b %d1,590(%a2)
	move.l #276840448,%d1
	move.l %d1,532(%a2)
	move.l %d1,562(%a2)
	move.l %d1,592(%a2)
	move.w #257,%d1
	clr.l 596(%a2)
	move.l %d0,616(%a2)
	clr.l 218(%a2)
	clr.l 106(%a2)
	clr.l 4(%a2)
	move.w %d1,245(%a2)
	move.l (%sp)+,%a2
	move.l (%sp)+,%a3
	rts
	.size	braids_init, .-braids_init
	.align	2
	.globl	braids_block
	.type	braids_block, @function
braids_block:
	lea (-28,%sp),%sp
	move.l 32(%sp),%d1
	movem.l #3196,(%sp)
	move.l #8824,%d6
	muls.l %d1,%d6
	move.l 36(%sp),%d0
	move.l 40(%sp),%d3
	move.l 44(%sp),%d2
	move.l 48(%sp),%a1
	move.l 52(%sp),%a0
	move.l 56(%sp),%d5
	move.l %d6,%a2
	add.l #_ZL5store,%a2
	move.l 60(%sp),%d4
	cmp.l 8820(%a2),%d0
	jeq .L33
	moveq #1,%d6
	move.b %d6,246(%a2)
.L33:
	move.w %d3,8(%a2)
	move.w %d2,(%a2)
	move.w %a1,2(%a2)
	move.l %d0,8820(%a2)
	tst.l %a0
	jeq .L34
	moveq #1,%d2
	move.b %d2,246(%a2)
.L34:
	moveq #22,%d6
	cmp.l %d0,%d6
	jeq .L35
	add.l #-32,%d0
	moveq #1,%d2
	cmp.l %d0,%d2
	jcc .L35
.L36:
	move.l %d4,44(%sp)
	move.l %d5,40(%sp)
	move.l %a2,32(%sp)
	movem.l (%sp),#3196
	clr.l 36(%sp)
	lea (28,%sp),%sp
	jra _ZN6braids15MacroOscillator6RenderEPKhPsj
.L35:
	lea _ZZ12braids_blockE5carry,%a0
	moveq #11,%d6
	mvz.b (%a0,%d1.l),%d0
	add.l %d4,%d0
	cmp.l %d0,%d6
	jcc .L37
	clr.l %d3
.L38:
	add.l #-12,%d0
	addq.l #1,%d3
	moveq #11,%d2
	cmp.l %d0,%d2
	jcs .L38
	move.b %d0,(%a0,%d1.l)
	moveq #1,%d6
	cmp.l %d3,%d6
	jeq .L36
	lea _ZN6braids15MacroOscillator6RenderEPKhPsj,%a3
.L42:
	move.l %d4,%d2
	divu.l %d3,%d2
	subq.l #1,%d3
	moveq #-2,%d0
	addq.l #1,%d2
	and.l %d0,%d2
	move.l %d2,-(%sp)
	move.l %d5,-(%sp)
	clr.l -(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	sub.l %d2,%d4
	lea (16,%sp),%sp
	move.l %d2,%d0
	moveq #1,%d2
	add.l %d0,%d0
	add.l %d0,%d5
	cmp.l %d3,%d2
	jeq .L36
	move.l %d4,%d2
	divu.l %d3,%d2
	subq.l #1,%d3
	moveq #-2,%d0
	addq.l #1,%d2
	and.l %d0,%d2
	move.l %d2,-(%sp)
	move.l %d5,-(%sp)
	clr.l -(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	sub.l %d2,%d4
	lea (16,%sp),%sp
	move.l %d2,%d0
	moveq #1,%d2
	add.l %d0,%d0
	add.l %d0,%d5
	cmp.l %d3,%d2
	jne .L42
	jra .L36
.L37:
	move.b %d0,(%a0,%d1.l)
	move.l %d4,44(%sp)
	move.l %d5,40(%sp)
	move.l %a2,32(%sp)
	movem.l (%sp),#3196
	clr.l 36(%sp)
	lea (28,%sp),%sp
	jra _ZN6braids15MacroOscillator6RenderEPKhPsj
	.size	braids_block, .-braids_block
	.section	.data,"aw"
	.type	_ZZ12braids_blockE5carry, @object
	.size	_ZZ12braids_blockE5carry, 8
_ZZ12braids_blockE5carry:
	.zero	8
	.local	_ZL5store
	.comm	_ZL5store,70592,2
