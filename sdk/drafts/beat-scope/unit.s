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
	subq.l #4,%sp
	move.l %a6,-(%sp)
	move.l %d2,-(%sp)
	moveq #10,%d2
	move.l 24(%sp),%a6
	move.l %a6,%d1
	remu.l %d2,%d0:%d1
	divu.l %d2,%d1
	moveq #9,%d2
	add.l #48,%d0
	move.b %d0,10(%sp)
	clr.b %d0
	add.l #48,%d1
	move.b %d1,9(%sp)
	move.b %d0,11(%sp)
	move.l %sp,%d0
	cmp.l %a6,%d2
	jcs .L59
	add.l #10,%d0
.L57:
	move.l %d0,-(%sp)
	move.l 24(%sp),-(%sp)
	move.l 24(%sp),-(%sp)
	jsr text
	lea (12,%sp),%sp
	moveq #9,%d0
	cmp.l %a6,%d0
	jcs .L60
	moveq #4,%d0
.L58:
	add.l 20(%sp),%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%a6
	addq.l #4,%sp
	rts
.L59:
	add.l #9,%d0
	jra .L57
.L60:
	moveq #8,%d0
	jra .L58
	.size	number, .-number
	.section	.rodata.str1.1,"aMS",@progbits,1
.LC0:
	.string	"-"
.LC1:
	.string	"+"
	.text
	.align	2
	.type	signed_field, @function
signed_field:
	lea (-16,%sp),%sp
	movem.l #1052,(%sp)
	move.l 24(%sp),%d4
	move.l 20(%sp),%d3
	move.l 32(%sp),%d2
	move.l 28(%sp),-(%sp)
	move.l %d4,-(%sp)
	move.l %d3,-(%sp)
	lea text,%a2
	jsr (%a2)
	lea (12,%sp),%sp
	move.l %d4,%d1
	addq.l #8,%d1
	tst.l %d2
	jeq .L64
	jge .L65
	move.l #.LC0,%d0
.L63:
	move.l %d0,-(%sp)
	move.l %d1,-(%sp)
	move.l %d3,-(%sp)
	jsr (%a2)
	lea (12,%sp),%sp
	move.l %d4,%d1
	add.l #12,%d1
	tst.l %d2
	jge .L64
	neg.l %d2
.L64:
	move.l %d2,28(%sp)
	move.l %d3,20(%sp)
	movem.l (%sp),#1052
	move.l %d1,24(%sp)
	lea (16,%sp),%sp
	jra number
.L65:
	move.l #.LC1,%d0
	jra .L63
	.size	signed_field, .-signed_field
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
	jlt .L71
	moveq #36,%d0
	sub.l %d1,%d0
	moveq #62,%d1
	cmp.l %d0,%d1
	jge .L68
	moveq #62,%d0
.L68:
	rts
.L71:
	moveq #10,%d0
	jra .L68
	.size	height, .-height
	.align	2
	.globl	beat_key
	.type	beat_key, @function
beat_key:
	move.l %d2,-(%sp)
	moveq #32,%d2
	move.l 8(%sp),%d1
	move.l 12(%sp),%d0
	cmp.l %d1,%d2
	jne .L73
	move.b %d0,ui+4
.L74:
	clr.l %d0
.L87:
	move.l (%sp)+,%d2
	rts
.L73:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L75
	tst.l %d0
	jne .L76
	tst.b ui+5.l
	jeq .L87
	clr.b %d2
	move.b %d2,ui+5
	jra .L80
.L76:
	lea ui,%a0
	tst.b ui+4.l
	jne .L79
	tst.b (%a0)
	jeq .L74
.L79:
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
.L80:
	moveq #1,%d0
	jra .L87
.L75:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L74
	tst.l %d0
	jeq .L81
	tst.b ui.l
	jeq .L74
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+6
	move.b %d1,ui
	jra .L80
.L81:
	tst.b ui+6.l
	jeq .L87
	clr.b %d0
	move.b %d0,ui+6
	jra .L80
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	tst.b ui.l
	jne .L89
.L91:
	clr.l %d0
.L90:
	move.l (%sp)+,%d2
	rts
.L89:
	moveq #5,%d2
	cmp.l %d0,%d2
	jcs .L91
	tst.l %d0
	jne .L92
	move.l %d1,-(%sp)
	mvs.b ui+7,%d2
	pea ui+12
	jsr stepped
	addq.l #8,%sp
	moveq #36,%d1
	add.l %d2,%d0
	cmp.l %d0,%d1
	jge .L93
	moveq #36,%d0
.L94:
	move.b %d0,ui+7
.L95:
	moveq #1,%d0
	jra .L90
.L93:
	moveq #-36,%d2
	cmp.l %d0,%d2
	jle .L94
	moveq #-36,%d0
	jra .L94
.L92:
	moveq #1,%d2
	cmp.l %d0,%d2
	jne .L96
	add.l %d1,ui+8
	move.l ui+8,%d1
	moveq #63,%d2
	cmp.l %d1,%d2
	jge .L97
	moveq #63,%d1
.L98:
	move.l %d1,ui+8
	jra .L90
.L97:
	moveq #-64,%d2
	cmp.l %d1,%d2
	jle .L98
	moveq #-64,%d1
	jra .L98
.L96:
	moveq #2,%d2
	cmp.l %d0,%d2
	jne .L99
	move.b ui+1,%d2
	move.l %d1,-(%sp)
	pea ui+16
	jsr stepped
	addq.l #8,%sp
	mvz.b %d2,%d1
	add.l %d1,%d0
	moveq #-1,%d1
	cmp.l %d0,%d1
	jeq .L103
	moveq #7,%d2
	cmp.l %d0,%d2
	jge .L100
	moveq #7,%d0
.L100:
	mvz.b ui+1,%d1
	cmp.l %d1,%d0
	jeq .L95
	move.b %d0,ui+1
.L107:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L95
.L103:
	clr.l %d0
	jra .L100
.L99:
	subq.l #3,%d0
	tst.l %d0
	jne .L95
	tst.l %d1
	jeq .L95
	sgt %d1
	mvz.b ui+3,%d2
	neg.l %d1
	mvz.b %d1,%d0
	cmp.l %d2,%d0
	jeq .L95
	move.b %d1,ui+3
	jra .L107
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-36,%sp),%sp
	movem.l #7420,(%sp)
	tst.b ui.l
	jeq .L108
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
	jne .L133
	moveq #1,%d5
	and.l %d5,%d2
	lsl.l #3,%d2
	add.l %d3,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L110:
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
	jne .L134
	tst.b 48(%a1)
	sne %d0
	lea (48,%a1),%a1
	mvs.b %d0,%d0
	neg.l %d0
.L111:
	mvz.b grid+44,%d7
	move.l 1175473392,%d6
	mvz.b ui+1,%d5
	lea grid,%a1
	move.l %d7,%a3
	mvz.b ui+2,%d7
	cmp.l %a3,%d7
	jne .L112
	mvz.b grid+43,%d7
	cmp.l %d1,%d7
	jne .L112
	cmp.l grid+24.l,%a0
	jeq .L113
.L112:
	clr.b %d1
	move.b %d3,grid+43
	lea ui+2,%a2
	move.b (%a2),grid+44
	move.l %a0,grid+24
	clr.l valid
	clr.l grid+32
	move.b %d1,grid+41
.L113:
	tst.l %d5
	jne .L114
	move.l grid+32,%d0
	move.l %d0,%d3
	lsr.l #1,%d0
	moveq #127,%d5
	addq.l #1,%d3
	move.l %d2,-(%sp)
	move.l %d3,grid+32
	and.l %d0,%d5
	move.l %d5,-(%sp)
.L155:
	jsr capture
	addq.l #8,%sp
	jra .L108
.L133:
	move.l #-2147459488,%d2
	jra .L110
.L134:
	clr.l %d0
	jra .L111
.L114:
	tst.l %d0
	jne .L115
	clr.b %d6
	move.b %d6,grid+41
.L108:
	movem.l (%sp),#7420
	lea (36,%sp),%sp
	rts
.L115:
	move.l %d6,%d1
	sub.l (%a1),%d1
	tst.b grid+41.l
	jeq .L116
	cmp.l #-3000000,%d1
	jlt .L116
	cmp.l #3000000,%d1
	jle .L117
.L116:
	clr.b %d7
	move.w #256,%a2
	clr.l valid
	move.b %d7,grid+40
	move.w %a2,grid+41
.L117:
	mvz.b %d4,%d3
	move.l %d6,(%a1)
	moveq #1,%d6
	cmp.l %d3,%d6
	jne .L118
	mvz.b grid+40,%d3
	cmp.l %d3,%d6
	jeq .L118
	move.w %a4,%d1
	move.l #36437,%a1
	mvz.b %d1,%d7
	mvz.b grid+43,%d1
	muls.w #2330,%d1
	lea (%a0,%d1.l),%a2
	tst.b (%a0,%a1.l)
	jeq .L119
	lea (80,%a2),%a0
.L120:
	mvz.b (%a0),%d1
	tst.l %d1
	jeq .L121
	move.l %d1,%d0
	moveq #64,%d3
	cmp.l %d1,%d3
	jge .L121
	moveq #64,%d0
.L121:
	mvz.b 1(%a0),%d1
	moveq #6,%d6
	cmp.l %d1,%d6
	jcs .L135
	lea (speeds.4),%a0
	mvz.b (%a0,%d1.l),%d1
	move.l %d1,%a3
.L123:
	tst.l %d7
	jeq .L124
	cmp.l %d7,%d0
	jcs .L124
	move.l %d7,%a0
	subq.l #1,%a0
	cmp.l %d7,%d0
	jne .L125
.L154:
	clr.l %d7
.L125:
	move.b grid+42,%d6
	jeq .L136
	move.l grid+28,%d0
	addq.l #1,%d0
.L126:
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
	jeq .L137
	move.l grid+16,%d1
.L127:
	move.l %d1,grid+20
	moveq #10,%d1
	lsr.l %d1,%d0
	moveq #-1,%d1
	clr.l grid+4
	divu.l %d0,%d1
	moveq #1,%d3
	move.l %d1,grid+16
	move.b %d3,grid+42
.L128:
	subq.l #1,%d5
	move.l #128,%d3
	lsr.l %d5,%d3
	move.l grid+28,%d5
	move.l grid+4,%d1
	move.l grid+8,%d0
	move.b %d4,grid+40
	muls.l %d3,%d5
	cmp.l %d1,%d0
	jls .L130
	move.l grid+20,%d4
	tst.l %d4
	jeq .L108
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
.L131:
	move.l %d2,-(%sp)
	moveq #127,%d2
	and.l %d1,%d2
	move.l %d2,-(%sp)
	jra .L155
.L119:
	add.l #36435,%a0
	jra .L120
.L135:
	move.w #6,%a3
	jra .L123
.L124:
	move.l %d0,%a0
	subq.l #1,%a0
	jra .L154
.L136:
	move.l %a0,%d0
	jra .L126
.L137:
	clr.l %d1
	jra .L127
.L118:
	tst.b grid+42.l
	jne .L129
	move.b %d4,grid+40
	jra .L108
.L129:
	tst.l %d1
	jle .L128
	add.l %d1,grid+4
	jra .L128
.L130:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L138
	moveq #10,%d7
	moveq #25,%d0
	lsr.l %d7,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L132:
	mulu.w %d3,%d1
	lsr.l #7,%d1
	add.l %d5,%d1
	jra .L131
.L138:
	moveq #127,%d1
	jra .L132
	.size	beat_frame, .-beat_frame
	.section	.rodata.str1.1
.LC2:
	.string	"T"
.LC3:
	.string	"G"
.LC4:
	.string	"dB"
.LC5:
	.string	"B"
.LC6:
	.string	"MAIN"
.LC7:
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
	jeq .L156
	mvz.b ui+1,%d5
	clr.l %d0
.L158:
	clr.b %d1
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L158
	pea .LC2
	pea 1.w
	move.l %a2,-(%sp)
	lea text,%a3
	jsr (%a3)
	lea signed_field,%a4
	mvz.b grid+43,%d0
	move.l %d0,%a0
	pea 1(%a0)
	pea 5.w
	move.l %a2,-(%sp)
	jsr number
	mvs.b ui+7,%d0
	move.l %d0,-(%sp)
	pea .LC3
	pea 17.w
	move.l %a2,-(%sp)
	jsr (%a4)
	lea (36,%sp),%sp
	move.l #.LC4,(%sp)
	move.l %d0,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	move.l ui+8,-(%sp)
	pea .LC5
	pea 55.w
	move.l %a2,-(%sp)
	jsr (%a4)
	lea (labels.3),%a0
	move.l (%a0,%d5.l*4),-(%sp)
	pea 85.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (40,%sp),%sp
	tst.b ui+3.l
	jeq .L159
	pea .LC6
	pea 111.w
.L188:
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
	moveq #5,%d1
	cmp.l %d5,%d1
	jcc .L174
	moveq #16,%d0
.L161:
	move.l valid,%a0
	subq.l #1,%d0
	clr.l %d2
	moveq #-1,%d7
	move.l %a0,40(%sp)
	move.l %d0,44(%sp)
	lea dot,%a3
	lea trace,%a5
	lea height,%a4
.L173:
	move.l %d2,%d4
	moveq #127,%d0
	sub.l ui+8,%d4
	and.l %d0,%d4
	tst.l %d5
	jeq .L162
	move.l 44(%sp),%d0
	and.l %d4,%d0
	tst.l %d0
	jne .L162
	moveq #11,%d3
.L163:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #4,%d3
	lea (12,%sp),%sp
	moveq #63,%d1
	cmp.l %d3,%d1
	jne .L163
.L162:
	moveq #7,%d0
	and.l %d2,%d0
	tst.l %d0
	jne .L164
	pea 36.w
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L164:
	cmp.l 40(%sp),%d4
	jcc .L175
	move.l (%a5,%d4.l*4),%d0
	move.l %d0,%d6
	swap %d6
	ext.l %d6
	mvs.w %d0,%d0
	move.l %d0,-(%sp)
	jsr (%a4)
	move.l %d6,(%sp)
	move.l %d0,%d3
	jsr (%a4)
	addq.l #4,%sp
	move.l %d0,%d6
	moveq #-1,%d0
	cmp.l %d7,%d0
	jne .L166
.L168:
	move.l %d6,%d4
.L171:
	cmp.l %d4,%d3
	jle .L172
	move.l %d6,%d7
.L165:
	addq.l #1,%d2
	cmp.l #128,%d2
	jne .L173
.L156:
	movem.l (%sp),#15612
	lea (48,%sp),%sp
	rts
.L159:
	pea .LC7
	pea 107.w
	jra .L188
.L174:
	moveq #32,%d0
	jra .L161
.L166:
	tst.l %d4
	jeq .L168
	move.l grid+36,%d0
	moveq #127,%d1
	addq.l #1,%d0
	and.l %d1,%d0
	cmp.l %d0,%d4
	jeq .L168
	cmp.l %d3,%d7
	jge .L169
	move.l %d7,%d3
.L169:
	move.l %d6,%d4
	cmp.l %d6,%d7
	jle .L171
	move.l %d7,%d4
	jra .L171
.L172:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #1,%d3
	lea (12,%sp),%sp
	jra .L171
.L175:
	moveq #-1,%d7
	jra .L165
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
.LC8:
	.string	"FREE"
.LC9:
	.string	"1/16"
.LC10:
	.string	"1/8"
.LC11:
	.string	"1/4"
.LC12:
	.string	"1/2"
.LC13:
	.string	"1B"
.LC14:
	.string	"2B"
.LC15:
	.string	"4B"
	.section	.rodata
	.align	2
	.type	labels.3, @object
	.size	labels.3, 32
labels.3:
	.long	.LC8
	.long	.LC9
	.long	.LC10
	.long	.LC11
	.long	.LC12
	.long	.LC13
	.long	.LC14
	.long	.LC15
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
