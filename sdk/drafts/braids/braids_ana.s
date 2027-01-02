| Braids (c) Emilie Gillet, MIT; compiled by engine/regen.py. Do not edit.
#NO_APP
	.file	"analog_oscillator.cc"
	.text
	.align	2
	.globl	_ZN6braids16AnalogOscillator21ComputePhaseIncrementEs
	.type	_ZN6braids16AnalogOscillator21ComputePhaseIncrementEs, @function
_ZN6braids16AnalogOscillator21ComputePhaseIncrementEs:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l 16(%sp),%d0
	mvs.w %d0,%d1
	cmp.l #16383,%d1
	jle .L2
	move.w #16383,%d0
.L2:
	mvs.w %d0,%d0
	clr.l %d1
	add.l #-16384,%d0
.L3:
	add.l #1536,%d0
	addq.l #1,%d1
	tst.l %d0
	jlt .L3
	moveq #15,%d3
	and.l %d0,%d3
	asr.l #4,%d0
	lea _ZN6braids25lut_oscillator_incrementsE,%a1
	move.l (%a1,%d0.l*4),%a0
	move.l 4(%a1,%d0.l*4),%d2
	sub.l %a0,%d2
	muls.l %d3,%d2
	asr.l #4,%d2
	move.l %d2,%d0
	add.l %a0,%d0
	move.l (%sp)+,%d2
	lsr.l %d1,%d0
	move.l (%sp)+,%d3
	rts
	.size	_ZN6braids16AnalogOscillator21ComputePhaseIncrementEs, .-_ZN6braids16AnalogOscillator21ComputePhaseIncrementEs
	.align	2
	.globl	_ZN6braids16AnalogOscillator6RenderEPKhPsPhj
	.type	_ZN6braids16AnalogOscillator6RenderEPKhPsPhj, @function
_ZN6braids16AnalogOscillator6RenderEPKhPsPhj:
	lea (-84,%sp),%sp
	move.l 88(%sp),%a0
	movem.l #31996,(%sp)
	move.l 92(%sp),%a2
	move.l 28(%a0),%a1
	move.l 96(%sp),%a6
	move.l 100(%sp),%a5
	move.l 104(%sp),%d5
	cmp.l 32(%a0),%a1
	jeq .L226
	clr.b %d0
	clr.w %d1
	move.w #7680,%d6
	move.l #49153,%d3
	moveq #1,%d2
	move.l %d3,18(%a0)
	move.l #503316480,%d7
	clr.l (%a0)
	move.l #7680,%d4
	move.l %d2,4(%a0)
	clr.l 14(%a0)
	move.l %d7,22(%a0)
	move.l %a1,32(%a0)
	clr.l %d3
	move.b %d0,12(%a0)
	move.w %d1,26(%a0)
	move.l #-8704,%d1
	clr.l %d0
.L11:
	add.l #1536,%d1
	addq.l #1,%d3
	tst.l %d1
	jlt .L11
	moveq #15,%d7
	and.l %d1,%d7
	asr.l #4,%d1
	lea _ZN6braids25lut_oscillator_incrementsE,%a3
	move.l (%a3,%d1.l*4),%d2
	move.l 4(%a3,%d1.l*4),%d1
	sub.l %d2,%d1
	muls.l %d7,%d1
	asr.l #4,%d1
	add.l %d1,%d2
	lsr.l %d3,%d2
	move.l %d2,4(%a0)
	cmp.l #16384,%d4
	jle .L12
	move.w #16384,%d1
	move.w %d1,22(%a0)
.L13:
	moveq #4,%d4
	cmp.l %a1,%d4
	jeq .L14
.L229:
	cmp.l %a1,%d4
	jcs .L15
	moveq #2,%d6
	cmp.l %a1,%d6
	jeq .L16
	moveq #3,%d7
	cmp.l %a1,%d7
	jeq .L17
	tst.l %a1
	jeq .L227
	move.l 8(%a0),%d6
	move.b 12(%a0),%d1
	move.l %d6,64(%sp)
	cmp.l %d2,%d6
	jcc .L98
	sub.l %d6,%d2
	move.l %d2,%d7
	divu.l %d5,%d7
	move.l %d7,%a4
.L99:
	mvs.w 14(%a0),%d2
	move.l 24(%a0),%a1
	cmp.l #1023,%d2
	jgt .L100
	move.w #1024,%d4
	move.w %d4,14(%a0)
.L100:
	move.l %d5,%d6
	subq.l #1,%d6
	move.l %d6,68(%sp)
	tst.l %d5
	jeq .L107
	mvs.w 14(%a0),%d2
	move.l 68(%sp),%a5
	move.l 64(%sp),%d3
	swap %d2
	clr.w %d2
	move.l %d2,%a2
.L106:
	add.l %a4,%d3
	add.l %d3,%d0
	cmp.l %d3,%d0
	scs %d6
	move.l %d0,%d5
	clr.l %d4
	sub.l %a2,%d5
	neg.l %d6
	tst.b %d1
	jne .L101
	cmp.l %a2,%d0
	jcs .L162
.L228:
	move.l %d3,%d1
	move.l %d5,%d2
	clr.w %d1
	swap %d1
	divu.l %d1,%d2
	cmp.l #65536,%d2
	jcs .L103
	move.l #65535,%d2
.L103:
	move.l #65535,%d1
	moveq #18,%d7
	sub.l %d2,%d1
	muls.l %d1,%d1
	muls.l %d2,%d2
	lsr.l %d7,%d1
	moveq #19,%d7
	lsr.l %d7,%d2
	neg.l %d1
	asr.l #1,%d1
	sub.l %d2,%a1
	sub.l %d1,%d4
.L101:
	tst.b %d6
	jeq .L163
	move.l %d3,%d1
	move.l %d0,%d2
	clr.w %d1
	swap %d1
	divu.l %d1,%d2
	cmp.l #65536,%d2
	jcs .L104
	move.l #65535,%d2
.L104:
	move.l #65535,%d1
	moveq #18,%d7
	sub.l %d2,%d1
	muls.l %d1,%d1
	muls.l %d2,%d2
	clr.b %d6
	lsr.l %d7,%d1
	moveq #19,%d7
	lsr.l %d7,%d2
	neg.l %d1
	asr.l #1,%d1
	sub.l %d2,%a1
	sub.l %d1,%d4
	cmp.l %a2,%d0
	jcc .L228
.L162:
	clr.b %d1
	move.l %a1,%d2
.L102:
	add.l #-16384,%d2
	add.l %d2,%d2
	moveq #18,%d6
	subq.l #1,%a5
	lsr.l %d6,%d5
	move.l %d0,%d7
	lsr.l %d6,%d7
	move.l %d7,%a1
	add.l %d5,%a1
	add.l %d4,%a1
	move.w %d2,(%a6)+
	moveq #-1,%d2
	cmp.l %a5,%d2
	jne .L106
	move.l 68(%sp),%d3
	move.l %a4,%d4
	move.l 64(%sp),%d2
	add.l %a4,%d2
	muls.l %d4,%d3
	add.l %d2,%d3
	move.l %d3,64(%sp)
.L107:
	move.l 64(%sp),%d7
	move.b %d1,12(%a0)
	move.l %a1,24(%a0)
	move.l %d7,8(%a0)
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L12:
	tst.w %d6
	jge .L13
	clr.w %d3
	moveq #4,%d4
	move.w %d3,22(%a0)
	cmp.l %a1,%d4
	jne .L229
.L14:
	move.l 8(%a0),%a1
	cmp.l %d2,%a1
	jcc .L126
	move.l %d2,%d4
	sub.l %a1,%d4
	divu.l %d5,%d4
.L127:
	move.l %d5,%a2
	subq.l #1,%a2
	tst.l %d5
	jeq .L128
	move.l %a2,%d5
	move.l %a1,%d3
.L129:
	add.l %d4,%d3
	move.l %d3,%d1
	lsr.l #1,%d1
	subq.l #1,%d5
	move.l %d1,%d6
	add.l %d0,%d6
	move.l %d1,%d0
	add.l %d6,%d0
	move.l %d6,%d2
	move.l %d0,%d1
	move.l %d0,%d7
	add.l %d7,%d7
	add.l %d6,%d6
	add.l %d1,%d1
	subx.l %d1,%d1
	add.l %d2,%d2
	subx.l %d2,%d2
	eor.l %d7,%d1
	eor.l %d6,%d2
	moveq #17,%d6
	moveq #-1,%d7
	asr.l %d6,%d1
	asr.l %d6,%d2
	eor.l #-16384,%d1
	eor.l #-16384,%d2
	add.l %d2,%d1
	move.w %d1,(%a6)+
	cmp.l %d5,%d7
	jne .L129
	move.l %a2,%d6
	add.l %d4,%a1
	muls.l %d4,%d6
	add.l %d6,%a1
.L128:
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	move.l %a1,8(%a0)
	lea (84,%sp),%sp
	rts
.L15:
	moveq #6,%d1
	cmp.l %a1,%d1
	jeq .L20
	moveq #7,%d3
	cmp.l %a1,%d3
	jeq .L21
	moveq #5,%d4
	cmp.l %a1,%d4
	jne .L230
	move.l 8(%a0),%a3
	cmp.l %d2,%a3
	jcc .L130
	move.l %d2,%d6
	sub.l %a3,%d6
	divu.l %d5,%d6
.L131:
	move.l %d5,%a4
	subq.l #1,%a4
	tst.l %d5
	jeq .L132
	move.l %a4,%d4
	move.l %a3,%d3
	lea _ZN6braids8wav_sineE,%a1
	moveq #24,%d2
	move.l %d6,%a5
.L133:
	add.l %a5,%d3
	add.l %d3,%d0
	move.l %d0,%d1
	move.l %d0,%d6
	subq.l #1,%d4
#APP
| 96 "./stmlib/utils/dsp.h" 1
	lsr.l %d2,%d1
	mvs.w (%a1,%d1.l*2),%d5
	mvs.w 2(%a1,%d1.l*2),%d7
	sub.l %d5,%d7
	lsr.l #8,%d6
	mvz.w %d6,%d6
	muls.l %d6,%d7
	swap %d7
	add.l %d7,%d5
| 0 "" 2
#NO_APP
	moveq #-1,%d7
	move.w %d5,(%a6)+
	cmp.l %d4,%d7
	jne .L133
	move.l %a5,%d6
	move.l %a4,%d1
	muls.l %d6,%d1
	add.l %a5,%a3
	add.l %d1,%a3
.L132:
	move.l %a3,8(%a0)
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L226:
	move.w 22(%a0),%d6
	mvs.w %d6,%d4
	move.w %d6,%d1
	cmp.l #16383,%d4
	jgt .L231
	mvs.w %d1,%d1
	move.l (%a0),%d0
	add.l #-16384,%d1
.L232:
	clr.l %d3
	jra .L11
.L231:
	move.w #16383,%d1
	move.l (%a0),%d0
	mvs.w %d1,%d1
	add.l #-16384,%d1
	jra .L232
.L21:
	move.l 8(%a0),%d3
	move.l %d3,68(%sp)
	cmp.l %d2,%d3
	jcc .L138
	sub.l %d3,%d2
	divu.l %d5,%d2
	move.l %d2,60(%sp)
.L139:
	move.l #32767,%d2
	divu.l %d5,%d2
	move.w 14(%a0),%d4
	mvs.w 16(%a0),%d6
	move.l %d5,%d7
	subq.l #1,%d7
	move.l %d7,76(%sp)
	move.l %d6,64(%sp)
	mvs.w %d4,%d1
	move.w %d4,72(%sp)
	sub.l %d6,%d1
	tst.l %d5
	jeq .L140
	muls.l %d2,%d1
	move.w #24,%a3
	move.l 68(%sp),%d6
	move.l %a0,80(%sp)
	lea _ZN6braids8wav_sineE,%a1
	lea _ZN6braids12ws_sine_foldE,%a2
	move.l %d0,44(%sp)
	move.l %d1,%d5
	move.l %d1,%a0
	move.l %d7,48(%sp)
.L141:
	moveq #15,%d0
	move.l %d5,%d1
	asr.l %d0,%d1
	move.l #30720,%d3
	add.l %a0,%d5
	add.l 60(%sp),%d6
	add.l 64(%sp),%d1
	subq.l #1,48(%sp)
	move.l %d6,%d2
	lsr.l #1,%d2
	muls.l %d1,%d3
	move.l %d3,56(%sp)
	move.l 44(%sp),%d3
	add.l %d2,%d3
	add.l %d3,%d2
	move.l %d2,44(%sp)
	move.l %d2,%d4
	move.l %a3,%d2
	move.l %d3,%d1
#APP
| 96 "./stmlib/utils/dsp.h" 1
	lsr.l %d2,%d3
	mvs.w (%a1,%d3.l*2),%d7
	mvs.w 2(%a1,%d3.l*2),%d0
	sub.l %d7,%d0
	lsr.l #8,%d1
	mvz.w %d1,%d1
	muls.l %d1,%d0
	swap %d0
	add.l %d0,%d7
| 0 "" 2
#NO_APP
	move.l %d4,%d0
	move.l %d7,52(%sp)
#APP
| 96 "./stmlib/utils/dsp.h" 1
	lsr.l %d2,%d4
	mvs.w (%a1,%d4.l*2),%d3
	mvs.w 2(%a1,%d4.l*2),%d7
	sub.l %d3,%d7
	lsr.l #8,%d0
	mvz.w %d0,%d0
	muls.l %d0,%d7
	swap %d7
	add.l %d7,%d3
| 0 "" 2
#NO_APP
	moveq #15,%d2
	move.l 56(%sp),%d1
	asr.l %d2,%d1
	move.w 54(%sp),%d2
	add.l #2048,%d1
	muls.w %d1,%d2
	muls.w %d3,%d1
	moveq #15,%d3
	asr.l %d3,%d2
	asr.l %d3,%d1
	add.l #-32768,%d2
	add.l #-32768,%d1
	mvz.w %d2,%d2
	mvz.w %d1,%d1
	move.l %d2,%d7
	move.l %d1,%d0
#APP
| 123 "./stmlib/utils/dsp.h" 1
	lsr.l #8,%d2
	mvs.w (%a2,%d2.l*2),%d3
	mvs.w 2(%a2,%d2.l*2),%d4
	sub.l %d3,%d4
	mvz.b %d7,%d7
	muls.l %d7,%d4
	asr.l #8,%d4
	add.l %d4,%d3
| 0 "" 2
| 123 "./stmlib/utils/dsp.h" 1
	lsr.l #8,%d1
	mvs.w (%a2,%d1.l*2),%d2
	mvs.w 2(%a2,%d1.l*2),%d4
	sub.l %d2,%d4
	mvz.b %d0,%d0
	muls.l %d0,%d4
	asr.l #8,%d4
	add.l %d4,%d2
| 0 "" 2
#NO_APP
	mvs.w %d3,%d3
	mvs.w %d2,%d2
	asr.l #1,%d3
	asr.l #1,%d2
	moveq #-1,%d1
	add.l %d2,%d3
	move.w %d3,(%a6)+
	cmp.l 48(%sp),%d1
	jne .L141
	move.l 60(%sp),%d1
	move.l 76(%sp),%d2
	move.l 68(%sp),%a1
	move.l 44(%sp),%d0
	muls.l %d2,%d1
	add.l 60(%sp),%a1
	move.l 80(%sp),%a0
	add.l %a1,%d1
	move.l %d1,68(%sp)
.L140:
	move.w 72(%sp),%d3
	move.l 68(%sp),%d4
	move.l %d0,(%a0)
	move.l %d4,8(%a0)
	move.w %d3,16(%a0)
	movem.l (%sp),#31996
	lea (84,%sp),%sp
	rts
.L227:
	move.l 8(%a0),%a4
	tst.l %a2
	jeq .L24
	move.b 12(%a0),%d6
	move.b %d6,64(%sp)
	cmp.l %d2,%a4
	jcc .L25
	sub.l %a4,%d2
	divu.l %d5,%d2
	move.l %d2,%a3
.L26:
	move.l %d5,%d7
	subq.l #1,%d7
	move.l 24(%a0),%d4
	move.l %d7,68(%sp)
	tst.l %d5
	jeq .L27
	move.l %a2,%d1
	add.l %d5,%d1
	move.l %a4,72(%sp)
	move.l %a4,%d5
	move.l %d4,%a1
	move.l %d1,%a4
.L35:
	move.b (%a2)+,%d3
	add.l %a3,%d5
	move.l %d5,%d7
	add.l %d0,%d7
	tst.b %d3
	jeq .L28
	mvz.b %d3,%d3
	moveq #9,%d1
	moveq #17,%d2
	move.l %d5,%d4
	clr.w %d4
	swap %d4
	subq.l #1,%d3
	lsl.l %d1,%d3
	move.l #65535,%d1
	sub.l %d3,%d1
	muls.l %d4,%d1
	move.l %d3,%d6
	move.l %d1,%a5
	add.l %d0,%a5
	move.l %a5,%d1
	lsr.l %d2,%d1
	cmp.l #65536,%d3
	jcs .L29
	move.l #65535,%d6
.L29:
	move.l #65535,%d2
	sub.l %d6,%d2
	muls.l %d6,%d6
	muls.l %d2,%d2
	move.l %d6,76(%sp)
	moveq #18,%d6
	lsr.l %d6,%d2
	move.l 76(%sp),%d6
	move.l %d2,60(%sp)
	moveq #18,%d2
	lsr.l %d2,%d6
	move.l 60(%sp),%d2
	neg.l %d2
	muls.l %d1,%d6
	muls.l %d2,%d1
	moveq #15,%d2
	asr.l %d2,%d6
	asr.l %d2,%d1
	sub.l %d6,%a1
	neg.l %d1
	cmp.l %d5,%d7
	jcc .L221
	moveq #1,%d6
	move.b %d6,60(%sp)
	cmp.l %a5,%d0
	jls .L221
.L32:
	move.l %d7,%d0
	divu.l %d4,%d0
	cmp.l #65536,%d0
	jcs .L33
	move.l #65535,%d0
.L33:
	move.l #65535,%d2
	moveq #18,%d6
	sub.l %d0,%d2
	muls.l %d0,%d0
	muls.l %d2,%d2
	move.l %d0,%a5
	move.l %d7,%d0
	lsr.l %d6,%d2
	move.l %a5,%d7
	lsr.l %d6,%d7
	add.l %d1,%d2
	sub.l %d7,%a1
	tst.b 60(%sp)
	jne .L31
.L34:
	move.l %a1,%d1
	add.l #-16384,%d1
	add.l %d1,%d1
	moveq #17,%d4
	move.l %d0,%d3
	lsr.l %d4,%d3
	move.l %d3,%a1
	add.l %d2,%a1
	move.w %d1,(%a6)+
	cmp.l %a4,%a2
	jne .L35
	move.l 68(%sp),%d5
	move.l %a3,%d1
	move.l 72(%sp),%a4
	move.l %a1,%d4
	muls.l %d5,%d1
	lea (%a3,%a4.l),%a1
	lea (%a1,%d1.l),%a4
.L27:
	move.b 64(%sp),%d6
	move.l %d4,24(%a0)
	move.l %a4,8(%a0)
	move.l %d0,(%a0)
	move.b %d6,12(%a0)
	movem.l (%sp),#31996
	lea (84,%sp),%sp
	rts
.L230:
	mvs.w 14(%a0),%d4
	move.l #32767,%d1
	moveq #10,%d6
	mvs.w 22(%a0),%d3
	moveq #14,%d7
	sub.l %d4,%d1
	asr.l #1,%d1
	add.l %d3,%d1
	move.l %d1,%d3
	asr.l %d6,%d3
	lsl.l #6,%d1
	cmp.l %d3,%d7
	jcc .L142
	moveq #14,%d3
.L142:
	lea _ZN6braids14waveform_tableE,%a2
	moveq #14,%d4
	move.l 12(%a2,%d3.l*4),%a1
	cmp.l %d3,%d4
	jeq .L164
	addq.l #4,%d3
.L143:
	move.l (%a2,%d3.l*4),%a2
	move.l %d5,%d7
	subq.l #1,%d7
	tst.l %d5
	jeq .L144
	mvz.w %d1,%d1
	move.l %d0,%d6
	moveq #24,%d4
	move.l %d2,64(%sp)
	move.l %d0,60(%sp)
	move.l %d5,%a4
	move.l %d1,68(%sp)
.L145:
	subq.l #1,%d7
	add.l 64(%sp),%d6
	move.l %d6,%d0
	move.l %d6,%d1
	move.l %d6,%d2
#APP
| 96 "./stmlib/utils/dsp.h" 1
	lsr.l %d4,%d0
	mvs.w (%a1,%d0.l*2),%d3
	mvs.w 2(%a1,%d0.l*2),%d5
	sub.l %d3,%d5
	lsr.l #8,%d2
	mvz.w %d2,%d2
	muls.l %d2,%d5
	swap %d5
	add.l %d5,%d3
| 0 "" 2
#NO_APP
	move.l %d6,%d2
#APP
| 96 "./stmlib/utils/dsp.h" 1
	lsr.l %d4,%d1
	mvs.w (%a2,%d1.l*2),%d0
	mvs.w 2(%a2,%d1.l*2),%d5
	sub.l %d0,%d5
	lsr.l #8,%d2
	mvz.w %d2,%d2
	muls.l %d2,%d5
	swap %d5
	add.l %d5,%d0
| 0 "" 2
#NO_APP
	mvs.w %d3,%d1
	mvs.w %d0,%d0
	move.l 68(%sp),%d5
	sub.l %d1,%d0
	muls.l %d5,%d0
	swap %d0
	ext.l %d0
	add.l %d3,%d0
	move.w %d0,(%a6)+
	moveq #-1,%d0
	cmp.l %d7,%d0
	jne .L145
	move.l 64(%sp),%d2
	move.l %a4,%d5
	move.l 60(%sp),%d0
	muls.l %d2,%d5
	add.l %d5,%d0
.L144:
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L20:
	move.l 8(%a0),%a1
	move.l %a1,60(%sp)
	cmp.l %d2,%a1
	jcc .L134
	move.l %d2,%d7
	sub.l %a1,%d7
	divu.l %d5,%d7
.L135:
	move.l #32767,%d2
	divu.l %d5,%d2
	move.w 14(%a0),%d1
	mvs.w 16(%a0),%d3
	move.l %d5,%d4
	subq.l #1,%d4
	move.l %d4,68(%sp)
	move.l %d3,%a2
	move.w %d1,64(%sp)
	mvs.w %d1,%d1
	sub.l %d3,%d1
	tst.l %d5
	jeq .L136
	muls.l %d2,%d1
	move.l 60(%sp),%d5
	move.l %d4,%d6
	lea _ZN6braids11ws_tri_foldE,%a1
	move.l %d7,76(%sp)
	move.l %d6,80(%sp)
	move.l %d1,%a3
	move.l %d1,%d4
.L137:
	moveq #15,%d6
	add.l 76(%sp),%d5
	move.l %d4,%d1
	asr.l %d6,%d1
	subq.l #1,80(%sp)
	add.l %a3,%d4
	move.l %d5,%d2
	lsr.l #1,%d2
	add.l %a2,%d1
	move.l %d2,%a5
	add.l %d0,%a5
	move.l %d2,%d0
	move.l %a5,%d2
	add.l %a5,%d0
	move.l %a5,%d7
	move.l %d0,%d3
	add.l %d2,%d2
	add.l %d7,%d7
	subx.l %d7,%d7
	add.l %d3,%d3
	move.l %d0,%d6
	add.l %d6,%d6
	subx.l %d6,%d6
	and.l #-131072,%d2
	move.l %d7,%a5
	move.l #30720,%d7
	and.l #-131072,%d3
	muls.l %d7,%d1
	move.l %d6,%a4
	moveq #15,%d6
	move.l %a5,%d7
	asr.l %d6,%d1
	eor.l %d7,%d2
	move.l %a4,%d6
	moveq #15,%d7
	eor.l %d6,%d3
	add.l #2048,%d1
	swap %d2
	ext.l %d2
	swap %d3
	ext.l %d3
	eor.l #-32768,%d2
	eor.l #-32768,%d3
	muls.w %d1,%d2
	muls.w %d3,%d1
	asr.l %d7,%d2
	asr.l %d7,%d1
	add.l #-32768,%d2
	move.l %d1,%d3
	add.l #-32768,%d3
	mvz.w %d2,%d1
	mvz.w %d3,%d2
	move.l %d1,%d7
#APP
| 123 "./stmlib/utils/dsp.h" 1
	lsr.l #8,%d1
	mvs.w (%a1,%d1.l*2),%d3
	mvs.w 2(%a1,%d1.l*2),%d6
	sub.l %d3,%d6
	mvz.b %d7,%d7
	muls.l %d7,%d6
	asr.l #8,%d6
	add.l %d6,%d3
| 0 "" 2
#NO_APP
	move.l %d3,72(%sp)
	moveq #-1,%d7
	move.l %d2,%d6
#APP
| 123 "./stmlib/utils/dsp.h" 1
	lsr.l #8,%d2
	mvs.w (%a1,%d2.l*2),%d3
	mvs.w 2(%a1,%d2.l*2),%d1
	sub.l %d3,%d1
	mvz.b %d6,%d6
	muls.l %d6,%d1
	asr.l #8,%d1
	add.l %d1,%d3
| 0 "" 2
#NO_APP
	mvs.w 74(%sp),%d1
	mvs.w %d3,%d2
	asr.l #1,%d2
	asr.l #1,%d1
	add.l %d2,%d1
	move.w %d1,(%a6)+
	cmp.l 80(%sp),%d7
	jne .L137
	move.l 76(%sp),%d7
	move.l 68(%sp),%d1
	move.l 60(%sp),%a1
	add.l %d7,%a1
	muls.l %d7,%d1
	add.l %a1,%d1
	move.l %d1,60(%sp)
.L136:
	move.w 64(%sp),%a1
	movem.l (%sp),#31996
	move.l 60(%sp),%d1
	move.l %d0,(%a0)
	move.l %d1,8(%a0)
	move.w %a1,16(%a0)
	lea (84,%sp),%sp
	rts
.L17:
	move.l 8(%a0),%d3
	move.b 12(%a0),%d1
	move.l %d3,60(%sp)
	tst.l %a2
	jeq .L50
	cmp.l %d2,%d3
	jcc .L51
	sub.l %d3,%d2
	move.l %d2,%d4
	divu.l %d5,%d4
	move.l %d4,64(%sp)
.L52:
	mvs.w 14(%a0),%d3
	cmp.l #32000,%d3
	jle .L53
	move.w #32000,%d7
	move.w %d7,14(%a0)
.L53:
	move.l %d5,%a1
	subq.l #1,%a1
	move.l 24(%a0),%d2
	move.l %a1,72(%sp)
	tst.l %d5
	jeq .L54
	mvs.w 14(%a0),%d3
	add.l %a2,%d5
	move.l %d5,68(%sp)
	move.l #32768,%d5
	move.l 60(%sp),%a3
	move.l %a2,%a4
	sub.l %d3,%d5
	swap %d5
	clr.w %d5
	move.l %a0,76(%sp)
.L72:
	move.b (%a4)+,%d3
	add.l 64(%sp),%a3
	move.l %a3,%d4
	clr.w %d4
	swap %d4
	tst.b %d3
	jeq .L55
	mvz.b %d3,%d3
	moveq #9,%d6
	subq.l #1,%d3
	lsl.l %d6,%d3
	move.l %d3,%a5
	move.l #65535,%d3
	sub.l %a5,%d3
	muls.l %d4,%d3
	move.l %d3,%a0
	add.l %d0,%a0
	cmp.l %a0,%d0
	jhi .L151
	tst.b %d1
	jne .L152
	cmp.l %d5,%a0
	jcc .L153
	move.l %d2,%a0
	clr.l %d2
.L69:
	clr.b %d1
	move.l %a5,%d0
	muls.l %d4,%d0
.L70:
	cmp.l %d5,%d0
	jcs .L71
	add.l #32767,%d2
.L71:
	move.l %a0,%d3
	add.l #-16384,%d3
	add.l %d3,%d3
	move.w %d3,(%a6)+
	cmp.l 68(%sp),%a4
	jne .L72
	move.l 64(%sp),%d7
	move.l %d7,%a1
	move.l 72(%sp),%d3
	add.l 60(%sp),%a1
	move.l 76(%sp),%a0
	muls.l %d7,%d3
	add.l %a1,%d3
	move.l %d3,60(%sp)
.L54:
	move.l %d2,24(%a0)
	movem.l (%sp),#31996
	move.l 60(%sp),%a1
	move.l %d0,(%a0)
	move.b %d1,12(%a0)
	move.l %a1,8(%a0)
	lea (84,%sp),%sp
	rts
.L16:
	move.l 8(%a0),%a1
	move.b 12(%a0),%d3
	move.l %a1,72(%sp)
	cmp.l %d2,%a1
	jcc .L109
	sub.l %a1,%d2
	divu.l %d5,%d2
	move.l %d2,68(%sp)
.L110:
	move.l %d5,%d1
	subq.l #1,%d1
	move.l 24(%a0),%a1
	move.l %d1,76(%sp)
	tst.l %d5
	jeq .L111
	mvs.w 14(%a0),%d1
	move.l #49152,%d2
	move.l 76(%sp),%a4
	move.l #65535,%a3
	move.l 72(%sp),%a2
	muls.l %d1,%d2
	move.l %d2,64(%sp)
.L125:
	add.l 68(%sp),%a2
	move.l 64(%sp),%d5
	move.l %a2,%d4
	lsl.l #3,%d4
	move.l %d4,60(%sp)
	cmp.l %d4,%d5
	jls .L112
	move.l %d5,60(%sp)
.L112:
	add.l %a2,%d0
	tst.b %d3
	jne .L113
	clr.l %d4
	cmp.l %a2,%d0
	scs %d6
	move.w 20(%a0),%d1
	clr.b %d3
	neg.l %d6
	cmp.l 60(%sp),%d0
	jcs .L115
.L234:
	moveq #18,%d2
	move.l %a2,%d3
	move.l %d0,%d7
	clr.w %d3
	swap %d3
	lsr.l %d2,%d7
	move.l %d7,%d5
	sub.l %d1,%d5
	move.l %d0,%d1
	move.l %d7,%a5
	sub.l 60(%sp),%d1
	mvs.w %d5,%d5
	divu.l %d3,%d1
	cmp.l #65536,%d1
	jcs .L116
	move.l %a3,%d1
.L116:
	move.l #65535,%d2
	moveq #18,%d7
	sub.l %d1,%d2
	muls.l %d2,%d2
	muls.l %d1,%d1
	lsr.l %d7,%d2
	lsr.l %d7,%d1
	neg.l %d2
	muls.l %d5,%d1
	muls.l %d5,%d2
	moveq #15,%d5
	asr.l %d5,%d1
	asr.l %d5,%d2
	add.l %d1,%a1
	add.l %d2,%d4
	tst.b %d6
	jeq .L233
.L117:
	move.l %d0,%d2
	divu.l %d3,%d2
	mvs.w 18(%a0),%d5
	asr.l #2,%d5
	move.l %d5,%d3
	add.l #-18431,%d5
	add.l #-2048,%d3
	move.w %d3,%d1
	move.w %d3,20(%a0)
	mvs.w %d5,%d5
	cmp.l #65536,%d2
	jcs .L120
	move.l %a3,%d2
.L120:
	move.l #65535,%d3
	moveq #18,%d7
	sub.l %d2,%d3
	muls.l %d3,%d3
	muls.l %d2,%d2
	clr.b %d6
	lsr.l %d7,%d3
	lsr.l %d7,%d2
	neg.l %d3
	muls.l %d5,%d3
	muls.l %d5,%d2
	moveq #15,%d5
	asr.l %d5,%d3
	asr.l %d5,%d2
	add.l %d3,%d4
	clr.b %d3
	add.l %d2,%a1
	cmp.l 60(%sp),%d0
	jcc .L234
.L115:
	mvs.w %d1,%d1
	add.l %d1,%d4
.L124:
	move.l %a1,%d1
	add.l #-8192,%d1
	add.l %d1,%d1
	subq.l #1,%a4
	move.l %d4,%a1
	moveq #-1,%d7
	move.w %d1,(%a6)+
	cmp.l %a4,%d7
	jne .L125
	move.l 68(%sp),%d2
	move.l 76(%sp),%d1
	muls.l %d2,%d1
	move.l 72(%sp),%d2
	add.l 68(%sp),%d2
	add.l %d2,%d1
	move.l %d1,72(%sp)
.L111:
	move.b %d3,12(%a0)
	move.l 72(%sp),%d3
	move.l %a1,24(%a0)
	move.l %d0,(%a0)
	move.l %d3,8(%a0)
	movem.l (%sp),#31996
	lea (84,%sp),%sp
	rts
.L233:
	moveq #1,%d3
	add.l %a5,%d4
	jra .L124
.L113:
	cmp.l %a2,%d0
	jcc .L119
	move.l %a2,%d3
	clr.l %d4
	clr.w %d3
	swap %d3
	jra .L117
.L119:
	cmp.l 60(%sp),%d0
	jcs .L122
	moveq #18,%d6
	move.l %d0,%d4
	lsr.l %d6,%d4
	moveq #1,%d3
	jra .L124
.L122:
	move.w 20(%a0),%d1
	clr.l %d4
	mvs.w %d1,%d1
	add.l %d1,%d4
	jra .L124
.L163:
	moveq #1,%d1
	move.l %a1,%d2
	jra .L102
.L126:
	move.l %a1,%d4
	sub.l %d2,%d4
	divu.l %d5,%d4
	not.l %d4
	jra .L127
.L130:
	move.l %a3,%d6
	sub.l %d2,%d6
	divu.l %d5,%d6
	not.l %d6
	jra .L131
.L98:
	move.l 64(%sp),%d3
	sub.l %d2,%d3
	divu.l %d5,%d3
	not.l %d3
	move.l %d3,%a4
	jra .L99
.L109:
	move.l 72(%sp),%d1
	sub.l %d2,%d1
	divu.l %d5,%d1
	not.l %d1
	move.l %d1,68(%sp)
	jra .L110
.L134:
	move.l 60(%sp),%d7
	sub.l %d2,%d7
	divu.l %d5,%d7
	not.l %d7
	jra .L135
.L138:
	move.l 68(%sp),%d1
	sub.l %d2,%d1
	divu.l %d5,%d1
	not.l %d1
	move.l %d1,60(%sp)
	jra .L139
.L24:
	tst.l %a5
	jeq .L37
	move.b 12(%a0),%d7
	move.b %d7,64(%sp)
	cmp.l %d2,%a4
	jcc .L38
	move.l %d2,%d7
	sub.l %a4,%d7
	divu.l %d5,%d7
.L39:
	move.l %d5,%a3
	subq.l #1,%a3
	move.l 24(%a0),%d1
	tst.l %d5
	jeq .L40
	add.l %a5,%d5
	move.l %a5,%a1
	move.l %a4,%d2
	move.l #65535,%a2
	move.l %d5,60(%sp)
.L43:
	add.l %d7,%d2
	move.l %d2,%d4
	move.l %d2,%d3
	clr.w %d4
	swap %d4
	lsr.l #7,%d3
	add.l %d2,%d0
	cmp.l %d2,%d0
	jcc .L149
	move.l %d0,%d6
	divu.l %d3,%d6
	move.l %d0,%d3
	divu.l %d4,%d3
	addq.l #1,%d6
	cmp.l #65536,%d3
	jcs .L42
	move.l %a2,%d3
.L42:
	move.l %d3,%d4
	muls.l %d3,%d4
	move.l %d4,%a5
	move.l #65535,%d4
	sub.l %d3,%d4
	muls.l %d4,%d4
	moveq #18,%d3
	move.l %a5,%d5
	lsr.l %d3,%d5
	lsr.l %d3,%d4
	move.l %d1,%d3
	sub.l %d5,%d3
.L41:
	add.l #-16384,%d3
	add.l %d3,%d3
	move.b %d6,(%a1)+
	moveq #17,%d5
	move.l %d0,%d1
	lsr.l %d5,%d1
	add.l %d4,%d1
	move.w %d3,(%a6)+
	cmp.l 60(%sp),%a1
	jne .L43
	move.l %a3,%d2
	muls.l %d7,%d2
	lea (%a4,%d7.l),%a1
	lea (%a1,%d2.l),%a4
.L40:
	move.b 64(%sp),%d6
	move.l %a4,8(%a0)
	move.l %d1,24(%a0)
	move.l %d0,(%a0)
	move.b %d6,12(%a0)
	movem.l (%sp),#31996
	lea (84,%sp),%sp
	rts
.L50:
	tst.l %a5
	jeq .L73
	cmp.l 60(%sp),%d2
	jls .L74
	sub.l 60(%sp),%d2
	move.l %d2,%d3
	divu.l %d5,%d3
	move.l %d3,%a3
.L75:
	mvs.w 14(%a0),%d2
	cmp.l #32000,%d2
	jle .L76
	move.w #32000,%d6
	move.w %d6,14(%a0)
.L76:
	move.l %d5,%d7
	subq.l #1,%d7
	move.l 24(%a0),%a1
	move.l %d7,64(%sp)
	tst.l %d5
	jeq .L77
	move.b %d1,%d6
	lea (%a5,%d5.l),%a4
	move.l #65535,%a2
	move.l 60(%sp),%d5
	move.l %d5,68(%sp)
.L85:
	mvs.w 14(%a0),%d1
	move.l %a3,%d2
	move.l #32768,%d4
	add.l %d2,68(%sp)
	addq.l #1,%a5
	add.l 68(%sp),%d0
	sub.l %d1,%d4
	swap %d4
	clr.w %d4
	cmp.l 68(%sp),%d0
	jcs .L78
	clr.b %d3
	move.b %d3,-1(%a5)
	tst.b %d6
	jeq .L222
	move.l %a1,%d1
	cmp.l %d4,%d0
	jcs .L158
	move.w #32767,%a1
.L82:
	add.l #-16384,%d1
	add.l %d1,%d1
	move.w %d1,(%a6)+
	cmp.l %a4,%a5
	jne .L85
	move.l 64(%sp),%d3
	move.l %a3,%d2
	move.b %d6,%d1
	muls.l %d3,%d2
	move.l 60(%sp),%d3
	add.l %a3,%d3
	add.l %d3,%d2
	move.l %d2,60(%sp)
.L77:
	move.l 60(%sp),%d4
	move.b %d1,12(%a0)
	move.l %a1,24(%a0)
	move.l %d4,8(%a0)
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L25:
	move.l %a4,%d1
	sub.l %d2,%d1
	divu.l %d5,%d1
	not.l %d1
	move.l %d1,%a3
	jra .L26
.L221:
	move.l %d1,%d2
.L31:
	clr.b %d7
	move.l %d4,%d0
	muls.l %d3,%d0
	move.b %d7,64(%sp)
	jra .L34
.L51:
	move.l 60(%sp),%d3
	sub.l %d2,%d3
	divu.l %d5,%d3
	not.l %d3
	move.l %d3,64(%sp)
	jra .L52
.L156:
	moveq #1,%d6
.L222:
	clr.l %d3
.L80:
	cmp.l %d4,%d0
	jcs .L157
	move.l 68(%sp),%d2
	move.l %d0,%d1
	sub.l %d4,%d1
	clr.w %d2
	swap %d2
	divu.l %d2,%d1
	cmp.l #65536,%d1
	jcs .L83
	move.l %a2,%d1
.L83:
	move.l #65535,%d7
	moveq #18,%d5
	sub.l %d1,%d7
	muls.l %d1,%d1
	muls.l %d7,%d7
	lsr.l %d5,%d1
	lsr.l %d5,%d7
	add.l %d1,%a1
	sub.l %d7,%d3
	tst.b %d6
	jeq .L235
.L81:
	move.l %d0,%d1
	divu.l %d2,%d1
	cmp.l #65536,%d1
	jcs .L84
	move.l %a2,%d1
.L84:
	move.l #65535,%d2
	moveq #18,%d7
	sub.l %d1,%d2
	muls.l %d1,%d1
	muls.l %d2,%d2
	clr.b %d6
	lsr.l %d7,%d1
	lsr.l %d7,%d2
	sub.l %d1,%a1
	add.l %d2,%d3
	jra .L80
.L73:
	cmp.l 60(%sp),%d2
	jls .L86
	move.l %d2,%d7
	sub.l 60(%sp),%d7
	divu.l %d5,%d7
	move.l %d7,%a4
.L87:
	mvs.w 14(%a0),%d2
	cmp.l #32000,%d2
	jle .L88
	move.w #32000,%d6
	move.w %d6,14(%a0)
.L88:
	move.l %d5,%a3
	subq.l #1,%a3
	move.l 24(%a0),%d3
	tst.l %d5
	jeq .L89
	mvs.w 14(%a0),%d2
	move.l #32768,%d4
	move.w #32767,%a5
	move.l 60(%sp),%d5
	move.l %a3,%a2
	sub.l %d2,%d4
	swap %d4
	clr.w %d4
	move.l %d4,64(%sp)
.L97:
	add.l %a4,%d5
	add.l %d5,%d0
	tst.b %d1
	jne .L90
	move.l %d3,%a1
	clr.l %d3
	cmp.l %d5,%d0
	scs %d1
	move.l %d1,%d6
	neg.l %d6
.L96:
	cmp.l 64(%sp),%d0
	jcs .L159
	move.l %d5,%d2
	move.l %d0,%d7
	clr.w %d2
	swap %d2
	sub.l 64(%sp),%d7
	divu.l %d2,%d7
	cmp.l #65536,%d7
	jcs .L92
	move.l #65535,%d7
.L92:
	move.l #65535,%d1
	moveq #18,%d4
	sub.l %d7,%d1
	muls.l %d7,%d7
	muls.l %d1,%d1
	lsr.l %d4,%d7
	lsr.l %d4,%d1
	add.l %d7,%a1
	sub.l %d1,%d3
	tst.b %d6
	jeq .L236
.L93:
	move.l %d0,%d1
	divu.l %d2,%d1
	cmp.l #65536,%d1
	jcs .L95
	move.l #65535,%d1
.L95:
	move.l #65535,%d2
	moveq #18,%d7
	sub.l %d1,%d2
	muls.l %d1,%d1
	muls.l %d2,%d2
	clr.b %d6
	lsr.l %d7,%d1
	lsr.l %d7,%d2
	sub.l %d1,%a1
	add.l %d2,%d3
	jra .L96
.L37:
	cmp.l %d2,%a4
	jcc .L44
	move.l %d2,%d6
	sub.l %a4,%d6
	divu.l %d5,%d6
.L45:
	move.l %d5,%d7
	subq.l #1,%d7
	move.l 24(%a0),%d1
	tst.l %d5
	jeq .L46
	move.l %d7,%a1
	move.l %a4,%d4
	move.l #65535,%a3
.L49:
	add.l %d6,%d4
	move.l %d4,%d3
	add.l %d4,%d0
	clr.w %d3
	swap %d3
	cmp.l %d4,%d0
	jcc .L150
	move.l %d0,%d2
	divu.l %d3,%d2
	cmp.l #65536,%d2
	jcs .L48
	move.l %a3,%d2
.L48:
	move.l %d2,%d5
	move.l #65535,%d3
	muls.l %d2,%d5
	sub.l %d2,%d3
	muls.l %d3,%d3
	moveq #18,%d2
	lsr.l %d2,%d5
	lsr.l %d2,%d3
	move.l %d1,%d2
	sub.l %d5,%d2
.L47:
	add.l #-16384,%d2
	add.l %d2,%d2
	moveq #17,%d5
	subq.l #1,%a1
	move.l %d0,%d1
	lsr.l %d5,%d1
	add.l %d3,%d1
	move.w %d2,(%a6)+
	moveq #-1,%d2
	cmp.l %a1,%d2
	jne .L49
	muls.l %d6,%d7
	lea (%a4,%d6.l),%a1
	lea (%a1,%d7.l),%a4
.L46:
	move.l %a4,8(%a0)
	movem.l (%sp),#31996
	move.l %d1,24(%a0)
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L236:
	moveq #1,%d1
	add.l #32767,%d3
.L91:
	move.l %a1,%d2
	add.l #-16384,%d2
	add.l %d2,%d2
	subq.l #1,%a2
	move.w %d2,(%a6)+
	moveq #-1,%d2
	cmp.l %a2,%d2
	jne .L97
	move.l %a4,%d2
	move.l %a3,%d4
	muls.l %d4,%d2
	move.l 60(%sp),%a1
	add.l %a4,%a1
	add.l %a1,%d2
	move.l %d2,60(%sp)
.L89:
	move.l 60(%sp),%d5
	move.l %d3,24(%a0)
	move.b %d1,12(%a0)
	move.l %d5,8(%a0)
	movem.l (%sp),#31996
	move.l %d0,(%a0)
	lea (84,%sp),%sp
	rts
.L235:
	move.l %a1,%d1
	move.l %d3,%a1
	moveq #1,%d6
	lea (32767,%a1),%a1
	jra .L82
.L28:
	cmp.l %d5,%d7
	jcc .L165
	clr.b %d1
	move.l %d5,%d4
	clr.l %d3
	clr.w %d4
	swap %d4
	move.b %d1,60(%sp)
	clr.l %d1
	jra .L32
.L55:
	add.l %a3,%d0
	cmp.l %a3,%d0
	scs %d6
	move.l %d2,%a0
	sub.l %a5,%a5
	sub.l %a2,%a2
	sub.l %a1,%a1
	clr.l %d2
	neg.l %d6
	tst.b %d1
	jeq .L66
.L61:
	tst.b %d6
	jeq .L64
.L237:
	move.l %d0,%d1
	divu.l %d4,%d1
	cmp.l #65536,%d1
	jcs .L65
	move.l #65535,%d1
.L65:
	move.l #65535,%d3
	moveq #18,%d7
	sub.l %d1,%d3
	muls.l %d1,%d1
	muls.l %d3,%d3
	clr.b %d6
	lsr.l %d7,%d1
	lsr.l %d7,%d3
	sub.l %d1,%a0
	move.w %a1,%d1
	add.l %d3,%d2
	tst.b %d1
	jne .L66
	move.w %a2,%d3
	tst.b %d3
	jne .L69
	cmp.l %d5,%d0
	jcs .L67
.L68:
	move.l %d0,%d1
	sub.l %d5,%d1
	divu.l %d4,%d1
	cmp.l #65536,%d1
	jcs .L63
	move.l #65535,%d1
.L63:
	move.l #65535,%d3
	moveq #18,%d7
	sub.l %d1,%d3
	muls.l %d1,%d1
	muls.l %d3,%d3
	lsr.l %d7,%d1
	lsr.l %d7,%d3
	add.l %d1,%a0
	sub.l %d3,%d2
	tst.b %d6
	jne .L237
.L64:
	move.w %a2,%d6
	tst.b %d6
	jne .L69
	moveq #1,%d1
	jra .L70
.L66:
	cmp.l %d5,%d0
	jcc .L68
	move.w %a2,%d3
	tst.b %d3
	jne .L69
.L67:
	clr.b %d1
	jra .L71
.L149:
	clr.b %d6
	move.l %d1,%d3
	clr.l %d4
	jra .L41
.L78:
	move.l 68(%sp),%d2
	lsr.l #7,%d2
	move.l %d0,%d1
	divu.l %d2,%d1
	addq.l #1,%d1
	move.b %d1,-1(%a5)
	tst.b %d6
	jeq .L156
	move.l 68(%sp),%d2
	clr.l %d3
	clr.w %d2
	swap %d2
	jra .L81
.L165:
	clr.l %d2
	move.l %d7,%d0
	jra .L34
.L151:
	move.w #1,%a1
	cmp.l %d5,%a0
	jcs .L238
.L57:
	move.l %a5,%d6
	cmp.l #65536,%a5
	jcs .L60
	move.l #65535,%d6
.L60:
	move.l %d6,%d7
	move.l #65535,%d3
	muls.l %d6,%d7
	sub.l %d6,%d3
	add.l %a3,%d0
	move.w %a1,%a2
	move.l %d7,%a0
	move.l %d3,%d7
	muls.l %d3,%d7
	moveq #18,%d3
	move.l %a0,%d6
	lsr.l %d3,%d6
	move.l %d2,%a0
	sub.l %d6,%a0
	move.l %d7,%d2
	lsr.l %d3,%d2
	cmp.l %a3,%d0
	scs %d6
	move.w %a1,%d7
	neg.l %d6
	tst.b %d7
	jeq .L69
.L225:
	tst.b %d1
	jne .L61
	jra .L66
.L238:
	add.l %a3,%d0
	cmp.l %a3,%d0
	scs %d6
	move.w %a1,%d7
	move.l %d2,%a0
	clr.l %d2
	move.w %a1,%a2
	neg.l %d6
	tst.b %d7
	jne .L225
	jra .L69
.L157:
	move.l %a1,%d1
	move.l %d3,%a1
	clr.b %d6
	jra .L82
.L90:
	cmp.l %d5,%d0
	jcc .L94
	move.l %d5,%d2
	move.l %d3,%a1
	clr.w %d2
	swap %d2
	clr.l %d3
	jra .L93
.L94:
	move.l %d3,%a1
	cmp.l 64(%sp),%d0
	jcs .L160
	move.l %a5,%d3
	jra .L91
.L150:
	move.l %d1,%d2
	clr.l %d3
	jra .L47
.L152:
	sub.l %a1,%a1
	cmp.l %d5,%a0
	jcc .L57
	jra .L238
.L158:
	sub.l %a1,%a1
	jra .L82
.L159:
	clr.b %d1
	jra .L91
.L164:
	moveq #17,%d3
	jra .L143
.L153:
	move.w #1,%a1
	jra .L57
.L160:
	clr.l %d3
	jra .L91
.L38:
	move.l %a4,%d1
	sub.l %d2,%d1
	divu.l %d5,%d1
	move.l %d1,%d7
	not.l %d7
	jra .L39
.L74:
	move.l 60(%sp),%d3
	sub.l %d2,%d3
	divu.l %d5,%d3
	not.l %d3
	move.l %d3,%a3
	jra .L75
.L86:
	move.l 60(%sp),%d3
	sub.l %d2,%d3
	divu.l %d5,%d3
	not.l %d3
	move.l %d3,%a4
	jra .L87
.L44:
	move.l %a4,%d1
	sub.l %d2,%d1
	divu.l %d5,%d1
	move.l %d1,%d6
	not.l %d6
	jra .L45
	.size	_ZN6braids16AnalogOscillator6RenderEPKhPsPhj, .-_ZN6braids16AnalogOscillator6RenderEPKhPsPhj
