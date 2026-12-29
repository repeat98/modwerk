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
	.globl	beat_key
	.type	beat_key, @function
beat_key:
	move.l %d2,-(%sp)
	moveq #52,%d2
	move.l 8(%sp),%d1
	move.l 12(%sp),%d0
	cmp.l %d1,%d2
	jne .L60
	move.b %d0,ui+4
.L61:
	clr.l %d0
.L74:
	move.l (%sp)+,%d2
	rts
.L60:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L62
	tst.l %d0
	jne .L63
	tst.b ui+6.l
	jeq .L74
	clr.b %d2
	move.b %d2,ui+6
	jra .L67
.L63:
	lea ui,%a0
	tst.b ui+4.l
	jne .L66
	tst.b (%a0)
	jeq .L61
.L66:
	moveq #1,%d0
	moveq #1,%d1
	clr.l ui+16
	clr.l ui+12
	move.b %d0,ui+6
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	move.b (%a0),%d0
	eor.l %d1,%d0
	move.b %d0,(%a0)
.L67:
	moveq #1,%d0
	jra .L74
.L62:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L61
	tst.l %d0
	jeq .L68
	tst.b ui.l
	jeq .L61
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+7
	move.b %d1,ui
	jra .L67
.L68:
	tst.b ui+7.l
	jeq .L74
	clr.b %d0
	move.b %d0,ui+7
	jra .L67
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l 12(%sp),%d2
	move.l 16(%sp),%d0
	tst.b ui.l
	jne .L76
.L78:
	clr.l %d2
.L77:
	move.l %d2,%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L76:
	moveq #5,%d1
	cmp.l %d2,%d1
	jcs .L78
	tst.l %d2
	jne .L79
	move.l %d0,-(%sp)
	mvz.b ui+5,%d3
	pea ui+12
	jsr stepped
	addq.l #8,%sp
	moveq #-1,%d1
	add.l %d3,%d0
	cmp.l %d0,%d1
	jeq .L80
	move.l %d0,%d2
	moveq #36,%d0
	cmp.l %d2,%d0
	jge .L80
	moveq #36,%d2
.L80:
	move.b %d2,ui+5
.L82:
	moveq #1,%d2
	jra .L77
.L79:
	moveq #1,%d1
	cmp.l %d2,%d1
	jne .L83
	add.l %d0,ui+8
	move.l ui+8,%d0
	moveq #63,%d1
	cmp.l %d0,%d1
	jge .L84
	moveq #63,%d0
.L85:
	move.l %d0,ui+8
	jra .L77
.L84:
	moveq #-64,%d1
	cmp.l %d0,%d1
	jle .L85
	moveq #-64,%d0
	jra .L85
.L83:
	moveq #2,%d1
	cmp.l %d2,%d1
	jne .L86
	move.b ui+1,%d2
	move.l %d0,-(%sp)
	pea ui+16
	jsr stepped
	addq.l #8,%sp
	moveq #-1,%d1
	mvz.b %d2,%d2
	add.l %d2,%d0
	cmp.l %d0,%d1
	jeq .L90
	moveq #7,%d1
	cmp.l %d0,%d1
	jge .L87
	moveq #7,%d0
.L87:
	mvz.b ui+1,%d1
	cmp.l %d1,%d0
	jeq .L82
	move.b %d0,ui+1
.L97:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L82
.L90:
	clr.l %d0
	jra .L87
.L86:
	subq.l #3,%d2
	tst.l %d2
	jne .L82
	tst.l %d0
	jeq .L82
	sgt %d0
	mvz.b ui+3,%d2
	neg.l %d0
	mvz.b %d0,%d1
	cmp.l %d2,%d1
	jeq .L82
	move.b %d0,ui+3
	jra .L97
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	tst.b ui.l
	jeq .L98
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
	jne .L123
	moveq #1,%d5
	and.l %d5,%d2
	lsl.l #3,%d2
	add.l %d3,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L100:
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
	jne .L124
	tst.b 48(%a1)
	sne %d0
	lea (48,%a1),%a1
	mvs.b %d0,%d0
	neg.l %d0
.L101:
	mvz.b grid+44,%d7
	move.l 1175473392,%d6
	mvz.b ui+1,%d5
	lea grid,%a1
	move.l %d7,%a3
	mvz.b ui+2,%d7
	cmp.l %a3,%d7
	jne .L102
	mvz.b grid+43,%d7
	cmp.l %d1,%d7
	jne .L102
	cmp.l grid+24.l,%a0
	jeq .L103
.L102:
	clr.b %d1
	move.b %d3,grid+43
	lea ui+2,%a2
	move.b (%a2),grid+44
	move.l %a0,grid+24
	clr.l valid
	clr.l grid+32
	move.b %d1,grid+41
.L103:
	tst.l %d5
	jne .L104
	move.l grid+32,%d0
	move.l %d0,%d3
	lsr.l #1,%d0
	moveq #127,%d5
	addq.l #1,%d3
	move.l %d2,-(%sp)
	move.l %d3,grid+32
	and.l %d0,%d5
	move.l %d5,-(%sp)
.L145:
	jsr capture
	addq.l #8,%sp
	jra .L98
.L123:
	move.l #-2147459488,%d2
	jra .L100
.L124:
	clr.l %d0
	jra .L101
.L104:
	tst.l %d0
	jne .L105
	clr.b %d6
	move.b %d6,grid+41
.L98:
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	rts
.L105:
	move.l %d6,%d1
	sub.l (%a1),%d1
	tst.b grid+41.l
	jeq .L106
	cmp.l #-3000000,%d1
	jlt .L106
	cmp.l #3000000,%d1
	jle .L107
.L106:
	clr.b %d7
	move.w #256,%a2
	clr.l valid
	move.b %d7,grid+40
	move.w %a2,grid+41
.L107:
	mvz.b %d4,%d3
	move.l %d6,(%a1)
	moveq #1,%d6
	cmp.l %d3,%d6
	jne .L108
	mvz.b grid+40,%d3
	cmp.l %d3,%d6
	jeq .L108
	move.w %a4,%d1
	move.l #36437,%a1
	mvz.b %d1,%d7
	mvz.b grid+43,%d1
	muls.w #2330,%d1
	lea (%a0,%d1.l),%a2
	tst.b (%a0,%a1.l)
	jeq .L109
	lea (80,%a2),%a0
.L110:
	mvz.b (%a0),%d1
	tst.l %d1
	jeq .L111
	move.l %d1,%d0
	moveq #64,%d3
	cmp.l %d1,%d3
	jge .L111
	moveq #64,%d0
.L111:
	mvz.b 1(%a0),%d1
	moveq #6,%d6
	cmp.l %d1,%d6
	jcs .L125
	lea (speeds.4),%a0
	mvz.b (%a0,%d1.l),%d1
	move.l %d1,%a3
.L113:
	tst.l %d7
	jeq .L114
	cmp.l %d7,%d0
	jcs .L114
	move.l %d7,%a0
	subq.l #1,%a0
	cmp.l %d7,%d0
	jne .L115
.L144:
	clr.l %d7
.L115:
	move.b grid+42,%d6
	jeq .L126
	move.l grid+28,%d0
	addq.l #1,%d0
.L116:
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
	jeq .L127
	move.l grid+16,%d1
.L117:
	move.l %d1,grid+20
	moveq #10,%d1
	lsr.l %d1,%d0
	moveq #-1,%d1
	clr.l grid+4
	divu.l %d0,%d1
	moveq #1,%d3
	move.l %d1,grid+16
	move.b %d3,grid+42
.L118:
	subq.l #1,%d5
	move.l #128,%d3
	lsr.l %d5,%d3
	move.l grid+28,%d5
	move.l grid+4,%d1
	move.l grid+8,%d0
	move.b %d4,grid+40
	muls.l %d3,%d5
	cmp.l %d1,%d0
	jls .L120
	move.l grid+20,%d4
	tst.l %d4
	jeq .L98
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
.L121:
	move.l %d2,-(%sp)
	moveq #127,%d2
	and.l %d1,%d2
	move.l %d2,-(%sp)
	jra .L145
.L109:
	add.l #36435,%a0
	jra .L110
.L125:
	move.w #6,%a3
	jra .L113
.L114:
	move.l %d0,%a0
	subq.l #1,%a0
	jra .L144
.L126:
	move.l %a0,%d0
	jra .L116
.L127:
	clr.l %d1
	jra .L117
.L108:
	tst.b grid+42.l
	jne .L119
	move.b %d4,grid+40
	jra .L98
.L119:
	tst.l %d1
	jle .L118
	add.l %d1,grid+4
	jra .L118
.L120:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L128
	moveq #10,%d7
	moveq #25,%d0
	lsr.l %d7,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L122:
	mulu.w %d3,%d1
	lsr.l #7,%d1
	add.l %d5,%d1
	jra .L121
.L128:
	moveq #127,%d1
	jra .L122
	.size	beat_frame, .-beat_frame
	.section	.rodata.str1.1,"aMS",@progbits,1
.LC0:
	.string	"B-"
.LC1:
	.string	"B+"
.LC2:
	.string	"T"
.LC3:
	.string	"G"
.LC4:
	.string	"dB"
.LC5:
	.string	"MAIN"
.LC6:
	.string	"TRACK"
	.text
	.align	2
	.globl	beat_draw
	.type	beat_draw, @function
beat_draw:
	lea (-48,%sp),%sp
	movem.l #15612,(%sp)
	move.l 52(%sp),%a2
	tst.b ui.l
	jeq .L146
	mvz.b ui+1,%d4
	clr.l %d0
.L148:
	clr.b %d1
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L148
	pea .LC2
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
	pea .LC3
	pea 21.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (36,%sp),%sp
	mvz.b ui+5,%d0
	move.l %d0,-(%sp)
	pea 25.w
	move.l %a2,-(%sp)
	jsr (%a4)
	pea .LC4
	pea 33.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (24,%sp),%sp
	tst.l ui+8
	jge .L170
	move.l #.LC0,%d0
.L149:
	move.l %d0,-(%sp)
	pea 55.w
	move.l %a2,-(%sp)
	jsr (%a3)
	move.l ui+8,%d0
	tst.l %d0
	jge .L150
	neg.l %d0
.L150:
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
	jeq .L151
	pea .LC5
	pea 111.w
.L187:
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
	moveq #5,%d0
	cmp.l %d4,%d0
	jcc .L171
	moveq #16,%d0
.L153:
	move.l valid,%d1
	subq.l #1,%d0
	clr.l %d3
	moveq #-1,%d5
	move.l %d1,40(%sp)
	move.l %d0,44(%sp)
	lea dot,%a3
	lea trace,%a4
	lea (scale.0),%a5
.L169:
	move.l %d3,%d6
	moveq #127,%d2
	sub.l ui+8,%d6
	and.l %d2,%d6
	tst.l %d4
	jeq .L154
	move.l 44(%sp),%d0
	and.l %d6,%d0
	tst.l %d0
	jne .L154
	moveq #11,%d2
.L155:
	move.l %d2,-(%sp)
	move.l %d3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #4,%d2
	lea (12,%sp),%sp
	moveq #63,%d0
	cmp.l %d2,%d0
	jne .L155
.L154:
	moveq #7,%d0
	and.l %d3,%d0
	tst.l %d0
	jne .L156
	pea 36.w
	move.l %d3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L156:
	cmp.l 40(%sp),%d6
	jcc .L172
	mvz.b ui+5,%d2
	move.l (%a4,%d6.l*4),%d0
	move.l %d0,%d1
	mvz.w (%a5,%d2.l*2),%d7
	mvs.w %d0,%d0
	moveq #20,%d2
	swap %d1
	ext.l %d1
	muls.l %d7,%d0
	asr.l %d2,%d0
	moveq #26,%d2
	cmp.l %d0,%d2
	jlt .L173
	moveq #36,%d2
	sub.l %d0,%d2
	moveq #62,%d0
	cmp.l %d2,%d0
	jge .L158
	moveq #62,%d2
.L158:
	muls.l %d7,%d1
	moveq #20,%d0
	asr.l %d0,%d1
	moveq #26,%d0
	cmp.l %d1,%d0
	jlt .L174
	moveq #36,%d7
	sub.l %d1,%d7
	moveq #62,%d1
	cmp.l %d7,%d1
	jge .L160
	moveq #62,%d7
.L160:
	moveq #-1,%d0
	cmp.l %d5,%d0
	jne .L162
.L164:
	move.l %d7,%d6
.L167:
	cmp.l %d6,%d2
	jle .L168
	move.l %d7,%d5
.L157:
	addq.l #1,%d3
	cmp.l #128,%d3
	jne .L169
.L146:
	movem.l (%sp),#15612
	lea (48,%sp),%sp
	rts
.L170:
	move.l #.LC1,%d0
	jra .L149
.L151:
	pea .LC6
	pea 107.w
	jra .L187
.L171:
	moveq #32,%d0
	jra .L153
.L173:
	moveq #10,%d2
	jra .L158
.L174:
	moveq #10,%d7
	jra .L160
.L162:
	tst.l %d6
	jeq .L164
	move.l grid+36,%d0
	moveq #127,%d1
	addq.l #1,%d0
	and.l %d1,%d0
	cmp.l %d0,%d6
	jeq .L164
	cmp.l %d2,%d5
	jge .L165
	move.l %d5,%d2
.L165:
	move.l %d7,%d6
	cmp.l %d7,%d5
	jle .L167
	move.l %d5,%d6
	jra .L167
.L168:
	move.l %d2,-(%sp)
	move.l %d3,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #1,%d2
	lea (12,%sp),%sp
	jra .L167
.L172:
	moveq #-1,%d5
	jra .L157
	.size	beat_draw, .-beat_draw
	.section	.rodata
	.align	2
	.type	scale.0, @object
	.size	scale.0, 74
scale.0:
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
.LC7:
	.string	"FREE"
.LC8:
	.string	"1/16"
.LC9:
	.string	"1/8"
.LC10:
	.string	"1/4"
.LC11:
	.string	"1/2"
.LC12:
	.string	"1B"
.LC13:
	.string	"2B"
.LC14:
	.string	"4B"
	.section	.rodata
	.align	2
	.type	labels.3, @object
	.size	labels.3, 32
labels.3:
	.long	.LC7
	.long	.LC8
	.long	.LC9
	.long	.LC10
	.long	.LC11
	.long	.LC12
	.long	.LC13
	.long	.LC14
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
