#NO_APP
	.file	"beat.c"
	.text
	.align	2
	.type	stepped, @function
stepped:
	move.l %d2,-(%sp)
	move.l 8(%sp),%a0
	move.l 12(%sp),%d1
	move.l (%a0),%d0
	tst.l %d0
	jge .L2
	tst.l %d1
	jgt .L6
.L3:
	add.l %d0,%d1
	move.l %d1,%d0
	moveq #4,%d2
	addq.l #2,%d0
	cmp.l %d0,%d2
	jcc .L7
	tst.l %d1
	jle .L8
	clr.l %d1
	moveq #1,%d0
.L4:
	move.l (%sp)+,%d2
	move.l %d1,(%a0)
	rts
.L2:
	tst.l %d0
	jeq .L3
	tst.l %d1
	jge .L3
.L6:
	clr.l %d0
	jra .L3
.L7:
	clr.l %d0
	jra .L4
.L8:
	clr.l %d1
	moveq #-1,%d0
	jra .L4
	.size	stepped, .-stepped
	.align	2
	.type	swing, @function
swing:
	move.l %d3,-(%sp)
	moveq #31,%d1
	move.l %d2,-(%sp)
	move.l 16(%sp),%d0
	move.l 12(%sp),%a1
	cmp.l %d0,%d1
	jcs .L16
	moveq #71,%d1
.L13:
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
	jeq .L12
	mvz.b 82(%a1),%d0
	moveq #30,%d3
	cmp.l %d0,%d3
	jge .L15
	moveq #30,%d0
.L15:
	mulu.w 22(%sp),%d0
	move.l #52920,%d1
	muls.l %d1,%d0
.L12:
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L16:
	moveq #67,%d1
	jra .L13
	.size	swing, .-swing
	.align	2
	.type	capture, @function
capture:
	lea (-16,%sp),%sp
	move.w #-32768,%a1
	move.l 20(%sp),%a0
	move.l #32767,%d1
	movem.l #1052,(%sp)
	move.l 24(%sp),%d2
	move.l %d2,%d4
	add.l #128,%d4
.L23:
	move.l %d2,%a2
	move.l (%a2)+,%d0
	move.l (%a2),%d3
	swap %d0
	ext.l %d0
	swap %d3
	ext.l %d3
	add.l %d3,%d0
	asr.l #1,%d0
	cmp.l %d1,%d0
	jge .L21
	move.l %d0,%d1
.L21:
	cmp.l %a1,%d0
	jle .L22
	move.l %d0,%a1
.L22:
	addq.l #8,%d2
	cmp.l %d2,%d4
	jne .L23
	move.l #trace,%d2
	tst.l valid
	jeq .L26
	cmp.l grid+36.l,%a0
	jne .L26
	move.l %d2,%a2
	move.l (%a2,%a0.l*4),%d0
	move.l %d0,%d3
	swap %d3
	ext.l %d3
	cmp.l %d1,%d3
	jge .L27
	move.l %d3,%d1
.L27:
	mvs.w %d0,%d0
	cmp.l %a1,%d0
	jle .L26
	move.l %d0,%a1
.L26:
	swap %d1
	clr.w %d1
	move.l %a0,grid+36
	move.w %a1,%d1
	move.l %d2,%a1
	move.l %d1,(%a1,%a0.l*4)
	cmp.l valid.l,%a0
	jcs .L20
	addq.l #1,%a0
	move.l %a0,valid
.L20:
	movem.l (%sp),#1052
	lea (16,%sp),%sp
	rts
	.size	capture, .-capture
	.align	2
	.type	dot, @function
dot:
	move.l %d2,-(%sp)
	move.l 12(%sp),%d0
	move.l 16(%sp),%d1
	move.l %d1,%d2
	lsr.l #3,%d2
	lsl.l #3,%d0
	move.l %d0,%a0
	moveq #7,%d0
	and.l %d0,%d1
	sub.l %d2,%a0
	addq.l #7,%a0
	add.l 8(%sp),%a0
	moveq #1,%d0
	lsl.l %d1,%d0
	move.b (%a0),%d1
	or.l %d1,%d0
	move.b %d0,(%a0)
	move.l (%sp)+,%d2
	rts
	.size	dot, .-dot
	.align	2
	.type	text, @function
text:
	lea (-32,%sp),%sp
	movem.l #15420,(%sp)
	move.l 44(%sp),%a5
	moveq #4,%d4
	lea (keys.2),%a3
	lea (glyph.1),%a2
	lea dot,%a4
.L36:
	move.b (%a5),%d1
	jeq .L35
	mvs.b %d1,%d1
	addq.l #1,%a5
	clr.l %d0
	jra .L43
.L38:
	addq.l #1,%d0
.L43:
	move.b (%a3,%d0.l),%d2
	jeq .L37
	mvs.b %d2,%d2
	cmp.l %d2,%d1
	jne .L38
	mvz.w (%a2,%d0.l*2),%d5
	moveq #6,%d3
	jra .L44
.L41:
	move.l %d4,%d0
	lsr.l %d2,%d0
	and.l %d5,%d0
	tst.l %d0
	jeq .L40
	move.l %d3,-(%sp)
	move.l 44(%sp),%a0
	pea (%a0,%d2.l)
	move.l 44(%sp),-(%sp)
	jsr (%a4)
	lea (12,%sp),%sp
.L40:
	addq.l #1,%d2
	moveq #3,%d0
	cmp.l %d2,%d0
	jne .L41
	lsr.l #3,%d5
	subq.l #1,%d3
	moveq #1,%d0
	cmp.l %d3,%d0
	jeq .L37
.L44:
	clr.l %d2
	jra .L41
.L37:
	addq.l #4,40(%sp)
	jra .L36
.L35:
	movem.l (%sp),#15420
	lea (32,%sp),%sp
	rts
	.size	text, .-text
	.align	2
	.type	number, @function
number:
	link.w %fp,#-4
	move.l 16(%fp),%d0
	moveq #9,%d1
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	cmp.l %d0,%d1
	jcc .L58
	move.l %d0,%d1
	moveq #10,%d2
	divu.l %d2,%d1
	add.l #48,%d1
.L57:
	move.b %d1,-3(%fp)
	moveq #10,%d2
	remu.l %d2,%d1:%d0
	clr.b %d3
	pea -3(%fp)
	move.l 12(%fp),-(%sp)
	move.l 8(%fp),-(%sp)
	add.l #48,%d1
	move.b %d1,-2(%fp)
	move.b %d3,-1(%fp)
	jsr text
	move.l -12(%fp),%d2
	move.l -8(%fp),%d3
	lea (12,%sp),%sp
	unlk %fp
	rts
.L58:
	moveq #32,%d1
	jra .L57
	.size	number, .-number
	.align	2
	.type	height, @function
height:
	mvs.b ui+7,%d0
	lea (scale.0),%a0
	mvz.w 72(%a0,%d0.l*2),%d0
	lea (4,%sp),%a0
	muls.l (%a0),%d0
	move.l %d0,%d1
	add.l #524288,%d1
	add.l %d0,%d0
	subx.l %d0,%d0
	neg.l %d0
	sub.l %d0,%d1
	moveq #20,%d0
	asr.l %d0,%d1
	moveq #26,%d0
	cmp.l %d1,%d0
	jlt .L62
	moveq #36,%d0
	sub.l %d1,%d0
	moveq #62,%d1
	cmp.l %d0,%d1
	jge .L59
	moveq #62,%d0
.L59:
	rts
.L62:
	moveq #10,%d0
	jra .L59
	.size	height, .-height
	.align	2
	.globl	beat_key
	.type	beat_key, @function
beat_key:
	move.l %d2,-(%sp)
	moveq #52,%d2
	move.l 8(%sp),%d1
	move.l 12(%sp),%d0
	cmp.l %d1,%d2
	jne .L64
	move.b %d0,ui+4
.L65:
	clr.l %d0
.L78:
	move.l (%sp)+,%d2
	rts
.L64:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L66
	tst.l %d0
	jne .L67
	tst.b ui+5.l
	jeq .L78
	clr.b %d2
	move.b %d2,ui+5
	jra .L71
.L67:
	lea ui,%a0
	tst.b ui+4.l
	jne .L70
	tst.b (%a0)
	jeq .L65
.L70:
	moveq #1,%d0
	moveq #1,%d1
	clr.l ui+16
	clr.l ui+12
	move.b %d0,ui+5
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	move.b (%a0),%d0
	eor.l %d1,%d0
	move.b %d0,(%a0)
.L71:
	moveq #1,%d0
	jra .L78
.L66:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L65
	tst.l %d0
	jeq .L72
	tst.b ui.l
	jeq .L65
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+6
	move.b %d1,ui
	jra .L71
.L72:
	tst.b ui+6.l
	jeq .L78
	clr.b %d0
	move.b %d0,ui+6
	jra .L71
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	tst.b ui.l
	jne .L80
.L82:
	clr.l %d0
.L81:
	move.l (%sp)+,%d2
	rts
.L80:
	moveq #5,%d2
	cmp.l %d0,%d2
	jcs .L82
	tst.l %d0
	jne .L83
	move.l %d1,-(%sp)
	mvs.b ui+7,%d2
	pea ui+12
	jsr stepped
	addq.l #8,%sp
	moveq #36,%d1
	add.l %d2,%d0
	cmp.l %d0,%d1
	jge .L84
	moveq #36,%d0
.L85:
	move.b %d0,ui+7
.L86:
	moveq #1,%d0
	jra .L81
.L84:
	moveq #-36,%d2
	cmp.l %d0,%d2
	jle .L85
	moveq #-36,%d0
	jra .L85
.L83:
	moveq #1,%d2
	cmp.l %d0,%d2
	jne .L87
	add.l %d1,ui+8
	move.l ui+8,%d1
	moveq #63,%d2
	cmp.l %d1,%d2
	jge .L88
	moveq #63,%d1
.L89:
	move.l %d1,ui+8
	jra .L81
.L88:
	moveq #-64,%d2
	cmp.l %d1,%d2
	jle .L89
	moveq #-64,%d1
	jra .L89
.L87:
	moveq #2,%d2
	cmp.l %d0,%d2
	jne .L90
	move.b ui+1,%d2
	move.l %d1,-(%sp)
	pea ui+16
	jsr stepped
	addq.l #8,%sp
	mvz.b %d2,%d1
	add.l %d1,%d0
	moveq #-1,%d1
	cmp.l %d0,%d1
	jeq .L94
	moveq #7,%d2
	cmp.l %d0,%d2
	jge .L91
	moveq #7,%d0
.L91:
	mvz.b ui+1,%d1
	cmp.l %d1,%d0
	jeq .L86
	move.b %d0,ui+1
.L98:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L86
.L94:
	clr.l %d0
	jra .L91
.L90:
	subq.l #3,%d0
	tst.l %d0
	jne .L86
	tst.l %d1
	jeq .L86
	sgt %d1
	mvz.b ui+3,%d2
	neg.l %d1
	mvz.b %d1,%d0
	cmp.l %d2,%d0
	jeq .L86
	move.b %d1,ui+3
	jra .L98
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	tst.b ui.l
	jeq .L99
	move.b -2147483648,%d1
	move.b -2147457603,%d0
	move.b -2147457602,%d4
	moveq #7,%d3
	moveq #15,%d2
	and.l %d1,%d3
	and.l %d2,%d0
	and.l %d2,%d4
	move.l -2147483420,%d2
	move.l %d3,%d1
	tst.b ui+3.l
	jne .L124
	moveq #1,%d5
	and.l %d5,%d2
	lsl.l #3,%d2
	add.l %d3,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L101:
	move.l #635712,%d6
	moveq #1,%d5
	move.l #36568,%d7
	muls.l %d6,%d0
	muls.l %d4,%d7
	move.l %d1,%a1
	add.l #-2147457808,%a1
	move.b (%a1),%d4
	lea (-32,%a1),%a1
	move.l %d7,%a0
	add.l %d0,%a0
	move.b (%a1),%d0
	add.l #1074668000,%a0
	move.w %d0,%a4
	cmp.l -2147457608.l,%d5
	jne .L125
	tst.b 48(%a1)
	sne %d0
	lea (48,%a1),%a1
	mvs.b %d0,%d0
	neg.l %d0
.L102:
	mvz.b grid+44,%d7
	move.l 1175473392,%d6
	mvz.b ui+1,%d5
	lea grid,%a1
	move.l %d7,%a3
	mvz.b ui+2,%d7
	cmp.l %a3,%d7
	jne .L103
	mvz.b grid+43,%d7
	cmp.l %d1,%d7
	jne .L103
	cmp.l grid+24.l,%a0
	jeq .L104
.L103:
	clr.b %d1
	move.b %d3,grid+43
	lea ui+2,%a2
	move.b (%a2),grid+44
	move.l %a0,grid+24
	clr.l valid
	clr.l grid+32
	move.b %d1,grid+41
.L104:
	tst.l %d5
	jne .L105
	move.l grid+32,%d0
	move.l %d0,%d3
	lsr.l #1,%d0
	moveq #127,%d5
	addq.l #1,%d3
	move.l %d2,-(%sp)
	move.l %d3,grid+32
	and.l %d0,%d5
	move.l %d5,-(%sp)
.L146:
	jsr capture
	addq.l #8,%sp
	jra .L99
.L124:
	move.l #-2147459488,%d2
	jra .L101
.L125:
	clr.l %d0
	jra .L102
.L105:
	tst.l %d0
	jne .L106
	clr.b %d6
	move.b %d6,grid+41
.L99:
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	rts
.L106:
	move.l %d6,%d1
	sub.l (%a1),%d1
	tst.b grid+41.l
	jeq .L107
	cmp.l #-3000000,%d1
	jlt .L107
	cmp.l #3000000,%d1
	jle .L108
.L107:
	clr.b %d7
	move.w #256,%a2
	clr.l valid
	move.b %d7,grid+40
	move.w %a2,grid+41
.L108:
	mvz.b %d4,%d3
	move.l %d6,(%a1)
	moveq #1,%d6
	cmp.l %d3,%d6
	jne .L109
	mvz.b grid+40,%d3
	cmp.l %d3,%d6
	jeq .L109
	move.w %a4,%d1
	move.l #36437,%a1
	mvz.b %d1,%d7
	mvz.b grid+43,%d1
	muls.w #2330,%d1
	lea (%a0,%d1.l),%a2
	tst.b (%a0,%a1.l)
	jeq .L110
	lea (80,%a2),%a0
.L111:
	mvz.b (%a0),%d1
	tst.l %d1
	jeq .L112
	move.l %d1,%d0
	moveq #64,%d3
	cmp.l %d1,%d3
	jge .L112
	moveq #64,%d0
.L112:
	mvz.b 1(%a0),%d1
	moveq #6,%d6
	cmp.l %d1,%d6
	jcs .L126
	lea (speeds.4),%a0
	mvz.b (%a0,%d1.l),%d1
	move.l %d1,%a3
.L114:
	tst.l %d7
	jeq .L115
	cmp.l %d7,%d0
	jcs .L115
	move.l %d7,%a0
	subq.l #1,%a0
	cmp.l %d7,%d0
	jne .L116
.L145:
	clr.l %d7
.L116:
	move.b grid+42,%d6
	jeq .L127
	move.l grid+28,%d0
	addq.l #1,%d0
.L117:
	move.l %a3,-(%sp)
	move.l %a0,-(%sp)
	move.l %a2,-(%sp)
	lea swing,%a4
	move.l %d0,grid+28
	jsr (%a4)
	move.l %a3,-(%sp)
	move.l %d7,-(%sp)
	move.l #2646000,%d7
	move.l %a2,-(%sp)
	move.l %d0,%d3
	move.l %d0,grid+8
	jsr (%a4)
	lea (24,%sp),%sp
	move.l %a3,%d1
	muls.l %d7,%d1
	add.l %d1,%d0
	sub.l %d3,%d0
	move.l %d0,grid+12
	tst.b %d6
	jeq .L128
	move.l grid+16,%d1
.L118:
	move.l %d1,grid+20
	moveq #10,%d1
	lsr.l %d1,%d0
	moveq #-1,%d1
	clr.l grid+4
	divu.l %d0,%d1
	moveq #1,%d3
	move.l %d1,grid+16
	move.b %d3,grid+42
.L119:
	subq.l #1,%d5
	move.l #128,%d3
	lsr.l %d5,%d3
	move.l grid+28,%d5
	move.l grid+4,%d1
	move.l grid+8,%d0
	move.b %d4,grid+40
	muls.l %d3,%d5
	cmp.l %d1,%d0
	jls .L121
	move.l grid+20,%d4
	tst.l %d4
	jeq .L99
	move.l %d5,%a0
	sub.l %d1,%d0
	moveq #10,%d5
	moveq #25,%d6
	lsr.l %d5,%d0
	subq.l #1,%a0
	move.l %a0,%d1
	muls.l %d4,%d0
	lsr.l %d6,%d0
	mulu.w %d3,%d0
	lsr.l #7,%d0
	sub.l %d0,%d1
.L122:
	move.l %d2,-(%sp)
	moveq #127,%d2
	and.l %d1,%d2
	move.l %d2,-(%sp)
	jra .L146
.L110:
	add.l #36435,%a0
	jra .L111
.L126:
	move.w #6,%a3
	jra .L114
.L115:
	move.l %d0,%a0
	subq.l #1,%a0
	jra .L145
.L127:
	move.l %a0,%d0
	jra .L117
.L128:
	clr.l %d1
	jra .L118
.L109:
	tst.b grid+42.l
	jne .L120
	move.b %d4,grid+40
	jra .L99
.L120:
	tst.l %d1
	jle .L119
	add.l %d1,grid+4
	jra .L119
.L121:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L129
	moveq #10,%d7
	moveq #25,%d0
	lsr.l %d7,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L123:
	mulu.w %d3,%d1
	lsr.l #7,%d1
	add.l %d5,%d1
	jra .L122
.L129:
	moveq #127,%d1
	jra .L123
	.size	beat_frame, .-beat_frame
	.section	.rodata.str1.1,"aMS",@progbits,1
.LC0:
	.string	"-"
.LC1:
	.string	"+"
.LC2:
	.string	"B-"
.LC3:
	.string	"B+"
.LC4:
	.string	"T"
.LC5:
	.string	"G"
.LC6:
	.string	"dB"
.LC7:
	.string	"MAIN"
.LC8:
	.string	"TRACK"
	.text
	.align	2
	.globl	beat_draw
	.type	beat_draw, @function
beat_draw:
	lea (-48,%sp),%sp
	movem.l #31868,(%sp)
	move.l 52(%sp),%a2
	tst.b ui.l
	jeq .L147
	mvz.b ui+1,%d4
	clr.l %d0
.L149:
	clr.b %d1
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L149
	pea .LC4
	pea 1.w
	move.l %a2,-(%sp)
	lea text,%a3
	jsr (%a3)
	lea number,%a4
	mvz.b grid+43,%d0
	move.l %d0,%a0
	pea 1(%a0)
	pea 5.w
	move.l %a2,-(%sp)
	jsr (%a4)
	pea .LC5
	pea 17.w
	move.l %a2,-(%sp)
	jsr (%a3)
	move.b ui+7,%d1
	move.b %d1,%d2
	jpl .L150
	move.l %d1,%d2
	neg.l %d2
.L150:
	mvz.b %d2,%d2
	lea (36,%sp),%sp
	tst.b %d1
	jeq .L151
	jge .L171
	move.l #.LC0,%d1
.L152:
	moveq #9,%d0
	cmp.l %d2,%d0
	jcs .L172
	moveq #25,%d0
.L153:
	move.l %d1,-(%sp)
	move.l %d0,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L151:
	move.l %d2,-(%sp)
	pea 25.w
	move.l %a2,-(%sp)
	jsr (%a4)
	pea .LC6
	pea 33.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (24,%sp),%sp
	tst.l ui+8
	jge .L173
	move.l #.LC2,%d0
.L154:
	move.l %d0,-(%sp)
	pea 55.w
	move.l %a2,-(%sp)
	jsr (%a3)
	move.l ui+8,%d0
	tst.l %d0
	jge .L155
	neg.l %d0
.L155:
	move.l %d0,-(%sp)
	pea 63.w
	move.l %a2,-(%sp)
	jsr (%a4)
	lea (labels.3),%a0
	move.l (%a0,%d4.l*4),-(%sp)
	pea 85.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (36,%sp),%sp
	tst.b ui+3.l
	jeq .L156
	pea .LC7
	pea 111.w
.L191:
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
	moveq #5,%d1
	cmp.l %d4,%d1
	jcc .L174
	moveq #16,%d0
.L158:
	move.l valid,%a0
	subq.l #1,%d0
	sub.l %a3,%a3
	moveq #-1,%d6
	move.l %a0,40(%sp)
	move.l %d0,44(%sp)
	lea dot,%a4
	lea trace,%a6
	lea height,%a5
.L170:
	move.l %a3,%d3
	moveq #127,%d0
	sub.l ui+8,%d3
	and.l %d0,%d3
	tst.l %d4
	jeq .L159
	move.l 44(%sp),%d0
	and.l %d3,%d0
	tst.l %d0
	jne .L159
	moveq #11,%d2
.L160:
	move.l %d2,-(%sp)
	move.l %a3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #4,%d2
	lea (12,%sp),%sp
	moveq #63,%d1
	cmp.l %d2,%d1
	jne .L160
.L159:
	move.l %a3,%d0
	moveq #7,%d1
	and.l %d1,%d0
	tst.l %d0
	jne .L161
	pea 36.w
	move.l %a3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a4)
	lea (12,%sp),%sp
.L161:
	cmp.l 40(%sp),%d3
	jcc .L175
	move.l (%a6,%d3.l*4),%d0
	move.l %d0,%d5
	swap %d5
	ext.l %d5
	mvs.w %d0,%d0
	move.l %d0,-(%sp)
	jsr (%a5)
	move.l %d5,(%sp)
	move.l %d0,%d2
	jsr (%a5)
	addq.l #4,%sp
	move.l %d0,%d5
	moveq #-1,%d0
	cmp.l %d6,%d0
	jne .L163
.L165:
	move.l %d5,%d3
.L168:
	cmp.l %d3,%d2
	jle .L169
	move.l %d5,%d6
.L162:
	addq.l #1,%a3
	cmp.l #128,%a3
	jne .L170
.L147:
	movem.l (%sp),#31868
	lea (48,%sp),%sp
	rts
.L171:
	move.l #.LC1,%d1
	jra .L152
.L172:
	moveq #21,%d0
	jra .L153
.L173:
	move.l #.LC3,%d0
	jra .L154
.L156:
	pea .LC8
	pea 107.w
	jra .L191
.L174:
	moveq #32,%d0
	jra .L158
.L163:
	tst.l %d3
	jeq .L165
	move.l grid+36,%d0
	moveq #127,%d1
	addq.l #1,%d0
	and.l %d1,%d0
	cmp.l %d0,%d3
	jeq .L165
	cmp.l %d2,%d6
	jge .L166
	move.l %d6,%d2
.L166:
	move.l %d5,%d3
	cmp.l %d5,%d6
	jle .L168
	move.l %d6,%d3
	jra .L168
.L169:
	move.l %d2,-(%sp)
	move.l %a3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a4)
	addq.l #1,%d2
	lea (12,%sp),%sp
	jra .L168
.L175:
	moveq #-1,%d6
	jra .L162
	.size	beat_draw, .-beat_draw
	.section	.rodata
	.align	2
	.type	scale.0, @object
	.size	scale.0, 146
scale.0:
	.word	13
	.word	15
	.word	17
	.word	19
	.word	21
	.word	23
	.word	26
	.word	30
	.word	33
	.word	37
	.word	42
	.word	47
	.word	52
	.word	59
	.word	66
	.word	74
	.word	83
	.word	93
	.word	105
	.word	118
	.word	132
	.word	148
	.word	166
	.word	186
	.word	209
	.word	234
	.word	263
	.word	295
	.word	331
	.word	372
	.word	417
	.word	468
	.word	525
	.word	589
	.word	661
	.word	742
	.word	832
	.word	934
	.word	1047
	.word	1175
	.word	1319
	.word	1480
	.word	1660
	.word	1863
	.word	2090
	.word	2345
	.word	2631
	.word	2952
	.word	3312
	.word	3716
	.word	4170
	.word	4679
	.word	5250
	.word	5890
	.word	6609
	.word	7415
	.word	8320
	.word	9335
	.word	10474
	.word	11752
	.word	13186
	.word	14795
	.word	16601
	.word	18626
	.word	20899
	.word	23449
	.word	26310
	.word	29520
	.word	-32413
	.word	-28372
	.word	-23837
	.word	-18749
	.word	-13040
	.align	2
	.type	glyph.1, @object
	.size	glyph.1, 54
glyph.1:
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
	.word	29842
	.word	31087
	.word	27566
	.word	23213
	.word	1488
	.word	448
	.word	4772
	.word	31140
	.word	27565
	.word	31143
	.word	24557
	.word	11245
	.word	29847
	.word	24573
	.word	14627
	.word	23469
	.word	4847
	.type	keys.2, @object
	.size	keys.2, 28
keys.2:
	.string	"0123456789TGBX+-/FREMAINCKd"
	.section	.rodata.str1.1
.LC9:
	.string	"FREE"
.LC10:
	.string	"1/16"
.LC11:
	.string	"1/8"
.LC12:
	.string	"1/4"
.LC13:
	.string	"1/2"
.LC14:
	.string	"1B"
.LC15:
	.string	"2B"
.LC16:
	.string	"4B"
	.section	.rodata
	.align	2
	.type	labels.3, @object
	.size	labels.3, 32
labels.3:
	.long	.LC9
	.long	.LC10
	.long	.LC11
	.long	.LC12
	.long	.LC13
	.long	.LC14
	.long	.LC15
	.long	.LC16
	.type	speeds.4, @object
	.size	speeds.4, 7
speeds.4:
	.base64	"AwQGCAwYMA=="
	.data
	.align	2
	.type	valid, @object
	.size	valid, 4
valid:
	.zero	4
	.align	2
	.type	trace, @object
	.size	trace, 512
trace:
	.zero	512
	.align	2
	.type	grid, @object
	.size	grid, 46
grid:
	.zero	46
	.align	2
	.type	ui, @object
	.size	ui, 20
ui:
	.zero	1
	.byte	3
	.zero	18
