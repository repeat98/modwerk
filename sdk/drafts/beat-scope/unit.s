#NO_APP
	.file	"beat.c"
	.text
	.align	2
	.type	swing, @function
swing:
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
	jge .L4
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
.L12:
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
	jge .L10
	move.l %d0,%d1
.L10:
	cmp.l %a1,%d0
	jle .L11
	move.l %d0,%a1
.L11:
	addq.l #8,%d2
	cmp.l %d2,%d4
	jne .L12
	move.l #trace,%d2
	tst.l valid
	jeq .L15
	cmp.l grid+36.l,%a0
	jne .L15
	move.l %d2,%a2
	move.l (%a2,%a0.l*4),%d0
	move.l %d0,%d3
	swap %d3
	ext.l %d3
	cmp.l %d1,%d3
	jge .L16
	move.l %d3,%d1
.L16:
	mvs.w %d0,%d0
	cmp.l %a1,%d0
	jle .L15
	move.l %d0,%a1
.L15:
	swap %d1
	clr.w %d1
	move.l %a0,grid+36
	move.w %a1,%d1
	move.l %d2,%a1
	move.l %d1,(%a1,%a0.l*4)
	cmp.l valid.l,%a0
	jcs .L9
	addq.l #1,%a0
	move.l %a0,valid
.L9:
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
	lea (keys.1),%a3
	lea (glyph.0),%a2
	lea dot,%a4
.L25:
	move.b (%a5),%d1
	jeq .L24
	mvs.b %d1,%d1
	addq.l #1,%a5
	clr.l %d0
	jra .L32
.L27:
	addq.l #1,%d0
.L32:
	move.b (%a3,%d0.l),%d2
	jeq .L26
	mvs.b %d2,%d2
	cmp.l %d2,%d1
	jne .L27
	mvz.w (%a2,%d0.l*2),%d5
	moveq #6,%d3
	jra .L33
.L30:
	move.l %d4,%d0
	lsr.l %d2,%d0
	and.l %d5,%d0
	tst.l %d0
	jeq .L29
	move.l %d3,-(%sp)
	move.l 44(%sp),%a0
	pea (%a0,%d2.l)
	move.l 44(%sp),-(%sp)
	jsr (%a4)
	lea (12,%sp),%sp
.L29:
	addq.l #1,%d2
	moveq #3,%d0
	cmp.l %d2,%d0
	jne .L30
	lsr.l #3,%d5
	subq.l #1,%d3
	moveq #1,%d0
	cmp.l %d3,%d0
	jeq .L26
.L33:
	clr.l %d2
	jra .L30
.L26:
	addq.l #4,40(%sp)
	jra .L25
.L24:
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
	jcc .L47
	move.l %d0,%d1
	moveq #10,%d2
	divu.l %d2,%d1
	add.l #48,%d1
.L46:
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
.L47:
	moveq #32,%d1
	jra .L46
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
	jne .L49
	move.b %d0,ui+4
.L50:
	clr.l %d0
.L63:
	move.l (%sp)+,%d2
	rts
.L49:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L51
	tst.l %d0
	jne .L52
	tst.b ui+6.l
	jeq .L63
	clr.b %d2
	move.b %d2,ui+6
	jra .L56
.L52:
	lea ui,%a0
	tst.b ui+4.l
	jne .L55
	tst.b (%a0)
	jeq .L50
.L55:
	moveq #1,%d0
	moveq #1,%d1
	move.b %d0,ui+6
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	move.b (%a0),%d0
	eor.l %d1,%d0
	move.b %d0,(%a0)
.L56:
	moveq #1,%d0
	jra .L63
.L51:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L50
	tst.l %d0
	jeq .L57
	tst.b ui.l
	jeq .L50
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+7
	move.b %d1,ui
	jra .L56
.L57:
	tst.b ui+7.l
	jeq .L63
	clr.b %d0
	move.b %d0,ui+7
	jra .L56
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	tst.b ui.l
	jne .L65
.L67:
	clr.l %d0
.L66:
	move.l (%sp)+,%d2
	rts
.L65:
	moveq #5,%d2
	cmp.l %d0,%d2
	jcs .L67
	tst.l %d0
	jne .L68
	mvz.b ui+5,%d0
	add.l %d1,%d0
	moveq #6,%d1
	cmp.l %d0,%d1
	jge .L69
	moveq #6,%d0
.L70:
	move.b %d0,ui+5
.L71:
	moveq #1,%d0
	jra .L66
.L69:
	tst.l %d0
	jge .L70
	clr.l %d0
	jra .L70
.L68:
	moveq #1,%d2
	cmp.l %d0,%d2
	jne .L72
	add.l %d1,ui+8
	move.l ui+8,%d1
	moveq #63,%d2
	cmp.l %d1,%d2
	jge .L73
	moveq #63,%d1
.L74:
	move.l %d1,ui+8
	jra .L66
.L73:
	moveq #-64,%d2
	cmp.l %d1,%d2
	jle .L74
	moveq #-64,%d1
	jra .L74
.L72:
	moveq #2,%d2
	cmp.l %d0,%d2
	jne .L75
	mvz.b ui+1,%d0
	add.l %d1,%d0
	moveq #7,%d1
	cmp.l %d0,%d1
	jge .L76
	moveq #7,%d0
.L77:
	move.b %d0,ui+1
.L79:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L71
.L76:
	tst.l %d0
	jge .L77
	clr.l %d0
	jra .L77
.L75:
	subq.l #3,%d0
	tst.l %d0
	jne .L71
	tst.l %d1
	jeq .L71
	sgt %d1
	mvz.b ui+3,%d0
	move.l %d0,%a0
	neg.l %d1
	mvz.b %d1,%d0
	cmp.l %a0,%d0
	jeq .L71
	move.b %d1,ui+3
	jra .L79
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	tst.b ui.l
	jeq .L80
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
	jne .L105
	moveq #1,%d5
	and.l %d5,%d2
	lsl.l #3,%d2
	add.l %d3,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L82:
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
	jne .L106
	tst.b 48(%a1)
	sne %d0
	lea (48,%a1),%a1
	mvs.b %d0,%d0
	neg.l %d0
.L83:
	mvz.b grid+44,%d7
	move.l 1175473392,%d6
	mvz.b ui+1,%d5
	lea grid,%a1
	move.l %d7,%a3
	mvz.b ui+2,%d7
	cmp.l %a3,%d7
	jne .L84
	mvz.b grid+43,%d7
	cmp.l %d1,%d7
	jne .L84
	cmp.l grid+24.l,%a0
	jeq .L85
.L84:
	clr.b %d1
	move.b %d3,grid+43
	lea ui+2,%a2
	move.b (%a2),grid+44
	move.l %a0,grid+24
	clr.l valid
	clr.l grid+32
	move.b %d1,grid+41
.L85:
	tst.l %d5
	jne .L86
	move.l grid+32,%d0
	move.l %d0,%d3
	lsr.l #1,%d0
	moveq #127,%d5
	addq.l #1,%d3
	move.l %d2,-(%sp)
	move.l %d3,grid+32
	and.l %d0,%d5
	move.l %d5,-(%sp)
.L127:
	jsr capture
	addq.l #8,%sp
	jra .L80
.L105:
	move.l #-2147459488,%d2
	jra .L82
.L106:
	clr.l %d0
	jra .L83
.L86:
	tst.l %d0
	jne .L87
	clr.b %d6
	move.b %d6,grid+41
.L80:
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	rts
.L87:
	move.l %d6,%d1
	sub.l (%a1),%d1
	tst.b grid+41.l
	jeq .L88
	cmp.l #-3000000,%d1
	jlt .L88
	cmp.l #3000000,%d1
	jle .L89
.L88:
	clr.b %d7
	move.w #256,%a2
	clr.l valid
	move.b %d7,grid+40
	move.w %a2,grid+41
.L89:
	mvz.b %d4,%d3
	move.l %d6,(%a1)
	moveq #1,%d6
	cmp.l %d3,%d6
	jne .L90
	mvz.b grid+40,%d3
	cmp.l %d3,%d6
	jeq .L90
	move.w %a4,%d1
	move.l #36437,%a1
	mvz.b %d1,%d7
	mvz.b grid+43,%d1
	muls.w #2330,%d1
	lea (%a0,%d1.l),%a2
	tst.b (%a0,%a1.l)
	jeq .L91
	lea (80,%a2),%a0
.L92:
	mvz.b (%a0),%d1
	tst.l %d1
	jeq .L93
	move.l %d1,%d0
	moveq #64,%d3
	cmp.l %d1,%d3
	jge .L93
	moveq #64,%d0
.L93:
	mvz.b 1(%a0),%d1
	moveq #6,%d6
	cmp.l %d1,%d6
	jcs .L107
	lea (speeds.3),%a0
	mvz.b (%a0,%d1.l),%d1
	move.l %d1,%a3
.L95:
	tst.l %d7
	jeq .L96
	cmp.l %d7,%d0
	jcs .L96
	move.l %d7,%a0
	subq.l #1,%a0
	cmp.l %d7,%d0
	jne .L97
.L126:
	clr.l %d7
.L97:
	move.b grid+42,%d6
	jeq .L108
	move.l grid+28,%d0
	addq.l #1,%d0
.L98:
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
	jeq .L109
	move.l grid+16,%d1
.L99:
	move.l %d1,grid+20
	moveq #10,%d1
	lsr.l %d1,%d0
	moveq #-1,%d1
	clr.l grid+4
	divu.l %d0,%d1
	moveq #1,%d3
	move.l %d1,grid+16
	move.b %d3,grid+42
.L100:
	subq.l #1,%d5
	move.l #128,%d3
	lsr.l %d5,%d3
	move.l grid+28,%d5
	move.l grid+4,%d1
	move.l grid+8,%d0
	move.b %d4,grid+40
	muls.l %d3,%d5
	cmp.l %d1,%d0
	jls .L102
	move.l grid+20,%d4
	tst.l %d4
	jeq .L80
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
.L103:
	move.l %d2,-(%sp)
	moveq #127,%d2
	and.l %d1,%d2
	move.l %d2,-(%sp)
	jra .L127
.L91:
	add.l #36435,%a0
	jra .L92
.L107:
	move.w #6,%a3
	jra .L95
.L96:
	move.l %d0,%a0
	subq.l #1,%a0
	jra .L126
.L108:
	move.l %a0,%d0
	jra .L98
.L109:
	clr.l %d1
	jra .L99
.L90:
	tst.b grid+42.l
	jne .L101
	move.b %d4,grid+40
	jra .L80
.L101:
	tst.l %d1
	jle .L100
	add.l %d1,grid+4
	jra .L100
.L102:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L110
	moveq #10,%d7
	moveq #25,%d0
	lsr.l %d7,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L104:
	mulu.w %d3,%d1
	lsr.l #7,%d1
	add.l %d5,%d1
	jra .L103
.L110:
	moveq #127,%d1
	jra .L104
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
	.string	"X"
.LC5:
	.string	"MAIN"
.LC6:
	.string	"TRACK"
	.text
	.align	2
	.globl	beat_draw
	.type	beat_draw, @function
beat_draw:
	lea (-52,%sp),%sp
	movem.l #31996,(%sp)
	move.l 56(%sp),%a2
	tst.b ui.l
	jeq .L128
	mvz.b ui+1,%d5
	clr.l %d0
.L130:
	clr.b %d1
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L130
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
	pea 24.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (36,%sp),%sp
	mvz.b ui+5,%d2
	moveq #1,%d0
	lsl.l %d2,%d0
	move.l %d0,-(%sp)
	pea 28.w
	move.l %a2,-(%sp)
	jsr (%a4)
	pea .LC4
	pea 36.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (24,%sp),%sp
	move.l ui+8,%d3
	tst.l %d3
	jge .L152
	move.l #.LC0,%d0
.L131:
	move.l %d0,-(%sp)
	pea 55.w
	move.l %a2,-(%sp)
	jsr (%a3)
	move.l %d3,%d0
	tst.l %d3
	jge .L132
	neg.l %d0
.L132:
	move.l %d0,-(%sp)
	pea 63.w
	move.l %a2,-(%sp)
	jsr (%a4)
	lea (labels.2),%a0
	move.l (%a0,%d5.l*4),-(%sp)
	pea 85.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (36,%sp),%sp
	tst.b ui+3.l
	jeq .L133
	pea .LC5
	pea 111.w
.L169:
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
	moveq #5,%d0
	cmp.l %d5,%d0
	jcc .L153
	moveq #16,%d0
.L135:
	moveq #26,%d4
	subq.l #1,%d0
	lsl.l %d2,%d4
	move.l valid,%d1
	clr.l %d6
	moveq #-1,%d7
	move.l %d0,48(%sp)
	move.l %d1,44(%sp)
	lea dot,%a3
	lea trace,%a4
.L151:
	move.l %d6,%d0
	moveq #127,%d2
	sub.l %d3,%d0
	and.l %d0,%d2
	move.l %d2,%a5
	tst.l %d5
	jeq .L136
	move.l %d2,%d0
	and.l 48(%sp),%d0
	tst.l %d0
	jne .L136
	moveq #11,%d2
.L137:
	move.l %d2,-(%sp)
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #4,%d2
	lea (12,%sp),%sp
	moveq #63,%d0
	cmp.l %d2,%d0
	jne .L137
.L136:
	moveq #7,%d0
	and.l %d6,%d0
	tst.l %d0
	jne .L138
	pea 36.w
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L138:
	cmp.l 44(%sp),%a5
	jcc .L154
	move.l (%a4,%a5.l*4),%d0
	move.l %d0,%d1
	moveq #15,%d2
	swap %d1
	ext.l %d1
	mvs.w %d0,%d0
	muls.l %d4,%d0
	asr.l %d2,%d0
	moveq #26,%d2
	cmp.l %d0,%d2
	jlt .L155
	moveq #36,%d2
	sub.l %d0,%d2
	moveq #62,%d0
	cmp.l %d2,%d0
	jge .L140
	moveq #62,%d2
.L140:
	muls.l %d4,%d1
	moveq #15,%d0
	asr.l %d0,%d1
	moveq #26,%d0
	cmp.l %d1,%d0
	jlt .L156
	move.w #36,%a6
	sub.l %d1,%a6
	moveq #62,%d1
	cmp.l %a6,%d1
	jge .L142
	move.w #62,%a6
.L142:
	moveq #-1,%d0
	cmp.l %d7,%d0
	jne .L144
.L146:
	move.l %a6,%a5
.L149:
	cmp.l %a5,%d2
	jle .L150
	move.l %a6,%d7
.L139:
	addq.l #1,%d6
	cmp.l #128,%d6
	jne .L151
.L128:
	movem.l (%sp),#31996
	lea (52,%sp),%sp
	rts
.L152:
	move.l #.LC1,%d0
	jra .L131
.L133:
	pea .LC6
	pea 107.w
	jra .L169
.L153:
	moveq #32,%d0
	jra .L135
.L155:
	moveq #10,%d2
	jra .L140
.L156:
	move.w #10,%a6
	jra .L142
.L144:
	tst.l %a5
	jeq .L146
	move.l grid+36,%d0
	moveq #127,%d1
	addq.l #1,%d0
	and.l %d1,%d0
	cmp.l %d0,%a5
	jeq .L146
	cmp.l %d2,%d7
	jge .L147
	move.l %d7,%d2
.L147:
	move.l %a6,%a5
	cmp.l %a6,%d7
	jle .L149
	move.l %d7,%a5
	jra .L149
.L150:
	move.l %d2,-(%sp)
	move.l %d6,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #1,%d2
	lea (12,%sp),%sp
	jra .L149
.L154:
	moveq #-1,%d7
	jra .L139
	.size	beat_draw, .-beat_draw
	.section	.rodata
	.align	2
	.type	glyph.0, @object
	.size	glyph.0, 52
glyph.0:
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
	.type	keys.1, @object
	.size	keys.1, 27
keys.1:
	.string	"0123456789TGBX+-/FREMAINCK"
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
	.type	labels.2, @object
	.size	labels.2, 32
labels.2:
	.long	.LC7
	.long	.LC8
	.long	.LC9
	.long	.LC10
	.long	.LC11
	.long	.LC12
	.long	.LC13
	.long	.LC14
	.type	speeds.3, @object
	.size	speeds.3, 7
speeds.3:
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
	.size	ui, 12
ui:
	.zero	1
	.byte	3
	.zero	10
