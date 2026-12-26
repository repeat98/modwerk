#NO_APP
	.file	"lfo_learn.c"
	.text
	.align	2
	.globl	lfo_learn_knob_turned
	.type	lfo_learn_knob_turned, @function
lfo_learn_knob_turned:
	move.l 4(%sp),%d0
	move.l %d0,%d1
	and.l #248,%d1
	tst.l %d1
	jne .L1
	moveq #29,%d1
	cmp.l 8(%sp),%d1
	jcs .L1
	move.l 8(%sp),%a0
	mov3q.l #5,%d1
	subq.l #6,%a0
	cmp.l %a0,%d1
	jcc .L1
	mvz.b %d0,%d0
	clr.b %d1
	lea learned,%a0
	lea (11,%sp),%a1
	move.b (%a1),(%a0,%d0.l)
	lea used,%a0
	move.b %d1,(%a0,%d0.l)
.L1:
	rts
	.size	lfo_learn_knob_turned, .-lfo_learn_knob_turned
	.align	2
	.globl	lfo_learn_claims
	.type	lfo_learn_claims, @function
lfo_learn_claims:
	lea (-16,%sp),%sp
	move.l %a2,-(%sp)
	move.l 1187521622,%d1
	move.l %d2,-(%sp)
	move.b 269161676,%d0
	move.b 269161679,%d2
	move.l 1175263794,%a1
	move.w %d0,%a0
	move.b %d2,18(%sp)
	tst.l 28(%sp)
	jne .L8
	tst.l -2147483630
	jne .L8
	tst.l %d1
	jeq .L8
	mvz.b %d0,%d0
	mov3q.l #7,%d2
	move.l %d0,10(%sp)
	cmp.l %d0,%d2
	jcs .L8
	mov3q.l #2,%d0
	cmp.l %a1,%d0
	jcs .L8
	move.l #learned,%d0
	move.l 10(%sp),%a2
	move.b (%a2,%d0.l),%d0
	move.b %d0,19(%sp)
	mvz.b %d0,%d0
	cmp.l #255,%d0
	jeq .L8
	move.l 10(%sp),%d2
	lea used,%a2
	move.b (%a2,%d2.l),%d2
	mvz.b %d2,%d0
	move.b %d2,23(%sp)
	move.l %a1,%d2
	asr.l %d2,%d0
	move.l %d0,14(%sp)
	move.l 14(%sp),%d2
	mov3q.l #1,%d0
	and.l 14(%sp),%d0
	btst #0,%d2
	jne .L8
	move.w %a0,%d2
	lea (%a1,%d1.l),%a0
	mvz.b 18(%sp),%d1
	add.l #585373,%a0
	mulu.w #6322,%d1
	ext.w %d2
	mulu.w #24,%d2
	add.l %d2,%a0
	tst.b (%a0,%d1.l)
	jne .L5
	move.l %a1,%d2
	mov3q.l #1,%d1
	lsl.l %d2,%d1
	move.b 19(%sp),%d2
	move.l 10(%sp),%a0
	mov3q.l #1,%d0
	move.b %d2,lfo_learn_pmtr
	move.b 23(%sp),%d2
	or.l %d2,%d1
	move.b %d1,(%a2,%a0.l)
.L5:
	move.l (%sp)+,%d2
	move.l (%sp)+,%a2
	lea (16,%sp),%sp
	rts
.L8:
	move.l (%sp)+,%d2
	clr.l %d0
	move.l (%sp)+,%a2
	lea (16,%sp),%sp
	rts
	.size	lfo_learn_claims, .-lfo_learn_claims
	.globl	lfo_learn_pmtr
	.section	.bss
	.type	lfo_learn_pmtr, @object
	.size	lfo_learn_pmtr, 1
lfo_learn_pmtr:
	.zero	1
	.local	used
	.comm	used,8,1
	.data
	.type	learned, @object
	.size	learned, 8
learned:
	.base64	"//////////8="
	.ident	"GCC: (GNU) 16.2.0"
