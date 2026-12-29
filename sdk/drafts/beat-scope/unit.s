#NO_APP
	.file	"beat.c"
	.text
	.align	2
	.type	clear_trace, @function
clear_trace:
	clr.l columns
	move.l #128,%d0
	clr.l columns+4
	clr.l columns+8
	move.l %d0,grid+36
	clr.l columns+12
	rts
	.size	clear_trace, .-clear_trace
	.align	2
	.type	stepped, @function
stepped:
	move.l %d2,-(%sp)
	move.l 8(%sp),%a0
	move.l 12(%sp),%d1
	move.l (%a0),%d0
	tst.l %d0
	jge .L3
	tst.l %d1
	jgt .L7
.L4:
	add.l %d0,%d1
	move.l %d1,%d0
	moveq #4,%d2
	addq.l #2,%d0
	cmp.l %d0,%d2
	jcc .L8
	tst.l %d1
	jle .L9
	clr.l %d1
	moveq #1,%d0
.L5:
	move.l (%sp)+,%d2
	move.l %d1,(%a0)
	rts
.L3:
	tst.l %d0
	jeq .L4
	tst.l %d1
	jge .L4
.L7:
	clr.l %d0
	jra .L4
.L8:
	clr.l %d0
	jra .L5
.L9:
	clr.l %d1
	moveq #-1,%d0
	jra .L5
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
	jcs .L17
	moveq #71,%d1
.L14:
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
	jeq .L13
	mvz.b 82(%a1),%d0
	moveq #30,%d3
	cmp.l %d0,%d3
	jge .L16
	moveq #30,%d0
.L16:
	mulu.w 22(%sp),%d0
	move.l #52920,%d1
	muls.l %d1,%d0
.L13:
	move.l (%sp)+,%d2
	move.l (%sp)+,%d3
	rts
.L17:
	moveq #67,%d1
	jra .L14
	.size	swing, .-swing
	.align	2
	.type	capture, @function
capture:
	lea (-16,%sp),%sp
	movem.l #3084,(%sp)
	move.l 20(%sp),%a0
	move.l #-65536,%d1
	move.l 24(%sp),%d2
	move.l %d2,%a2
	lea (128,%a2),%a2
	move.l #65534,%d0
.L24:
	move.l %d2,%a3
	move.w (%a3),%a1
	mvs.w %a1,%d3
	move.l %d3,%a1
	mvs.w 4(%a3),%d3
	add.l %d3,%a1
	cmp.l %d0,%a1
	jge .L22
	move.l %a1,%d0
.L22:
	cmp.l %d1,%a1
	jle .L23
	move.l %a1,%d1
.L23:
	addq.l #8,%d2
	cmp.l %d2,%a2
	jne .L24
	asr.l #1,%d0
	asr.l #1,%d1
	lea trace,%a2
	cmp.l grid+36.l,%a0
	jne .L25
	move.l (%a2,%a0.l*4),%d2
	move.l %d2,%d3
	swap %d3
	ext.l %d3
	mvs.w %d2,%d2
	move.l %d3,%a1
	cmp.l %d3,%d0
	jlt .L26
	cmp.l %d1,%d2
	jge .L21
.L26:
	cmp.l %a1,%d0
	jge .L28
	move.l %d0,%a1
.L28:
	move.l %a1,%d0
	swap %d0
	clr.w %d0
	cmp.l %d1,%d2
	jle .L29
	move.l %d2,%d1
.L29:
	move.w %d1,%d0
	move.l %d0,(%a2,%a0.l*4)
.L21:
	movem.l (%sp),#3084
	lea (16,%sp),%sp
	rts
.L25:
	swap %d0
	clr.w %d0
	move.l %a0,%d2
	lsr.l #5,%d2
	lea columns,%a1
	move.l %a0,grid+36
	move.w %d1,%d0
	moveq #31,%d1
	move.l %d0,(%a2,%a0.l*4)
	move.l %a0,%d0
	and.l %d1,%d0
	moveq #1,%d1
	lsl.l %d0,%d1
	or.l %d1,(%a1,%d2.l*4)
	jra .L21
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
.L33:
	move.b (%a5),%d1
	jeq .L32
	mvs.b %d1,%d1
	addq.l #1,%a5
	clr.l %d0
	jra .L40
.L35:
	addq.l #1,%d0
.L40:
	move.b (%a3,%d0.l),%d2
	jeq .L34
	mvs.b %d2,%d2
	cmp.l %d2,%d1
	jne .L35
	mvz.w (%a2,%d0.l*2),%d5
	moveq #6,%d3
	jra .L41
.L38:
	move.l %d4,%d0
	lsr.l %d2,%d0
	and.l %d5,%d0
	tst.l %d0
	jeq .L37
	move.l %d3,-(%sp)
	move.l 44(%sp),%a0
	pea (%a0,%d2.l)
	move.l 44(%sp),-(%sp)
	jsr (%a4)
	lea (12,%sp),%sp
.L37:
	addq.l #1,%d2
	moveq #3,%d0
	cmp.l %d2,%d0
	jne .L38
	lsr.l #3,%d5
	subq.l #1,%d3
	moveq #1,%d0
	cmp.l %d3,%d0
	jeq .L34
.L41:
	clr.l %d2
	jra .L38
.L34:
	addq.l #4,40(%sp)
	jra .L33
.L32:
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
	jcs .L56
	add.l #10,%d0
.L54:
	move.l %d0,-(%sp)
	move.l 24(%sp),-(%sp)
	move.l 24(%sp),-(%sp)
	jsr text
	lea (12,%sp),%sp
	moveq #9,%d0
	cmp.l %a6,%d0
	jcs .L57
	moveq #4,%d0
.L55:
	add.l 20(%sp),%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%a6
	addq.l #4,%sp
	rts
.L56:
	add.l #9,%d0
	jra .L54
.L57:
	moveq #8,%d0
	jra .L55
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
	jeq .L61
	jge .L62
	move.l #.LC0,%d0
.L60:
	move.l %d0,-(%sp)
	move.l %d1,-(%sp)
	move.l %d3,-(%sp)
	jsr (%a2)
	lea (12,%sp),%sp
	move.l %d4,%d1
	add.l #12,%d1
	tst.l %d2
	jge .L61
	neg.l %d2
.L61:
	move.l %d2,28(%sp)
	move.l %d3,20(%sp)
	movem.l (%sp),#1052
	move.l %d1,24(%sp)
	lea (16,%sp),%sp
	jra number
.L62:
	move.l #.LC1,%d0
	jra .L60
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
	jlt .L68
	moveq #36,%d0
	sub.l %d1,%d0
	moveq #62,%d1
	cmp.l %d0,%d1
	jge .L65
	moveq #62,%d0
.L65:
	rts
.L68:
	moveq #10,%d0
	jra .L65
	.size	height, .-height
	.align	2
	.type	edge.constprop.0, @function
edge.constprop.0:
	lea (-24,%sp),%sp
	movem.l #1148,(%sp)
	mvz.b grid+43,%d3
	move.l 28(%sp),%a0
	move.l #36437,%d0
	move.l 32(%sp),%d4
	muls.w #2330,%d3
	mvz.b (%a0,%d0.l),%d6
	add.l %a0,%d3
	tst.l %d6
	jeq .L70
	move.l %d3,%a2
	lea (80,%a2),%a2
.L71:
	mvz.b (%a2),%d0
	tst.l %d0
	jeq .L86
	moveq #64,%d1
	cmp.l %d0,%d1
	jge .L72
	moveq #64,%d0
.L72:
	mvz.b 1(%a2),%d1
	move.l %d0,%a1
	moveq #6,%d2
	cmp.l %d1,%d2
	jcs .L87
	lea (speeds.4),%a2
	mvz.b (%a2,%d1.l),%d2
.L74:
	move.l #36432,%d1
	move.b (%a0,%d1.l),%d5
	move.l #36433,%d1
	move.b (%a0,%d1.l),%d1
	tst.l %d6
	jeq .L77
	lsl.l #8,%d5
	mvz.b %d1,%d1
	or.l %d5,%d1
	tst.w %d1
	jle .L77
	move.l #36434,%d5
	moveq #6,%d6
	mvz.b (%a0,%d5.l),%d5
	cmp.l %d5,%d6
	jcs .L88
	lea (speeds.4),%a0
	mvz.b (%a0,%d5.l),%d5
.L78:
	mulu.w %d5,%d1
	move.l %d2,%a0
	lea -1(%a0,%d1.l),%a0
	move.l %a0,%d1
	divu.l %d2,%d1
	cmp.l %d0,%d1
	jcc .L77
	move.l %d1,%a1
.L77:
	tst.l %d4
	jeq .L80
	cmp.l %d4,%a1
	jcs .L80
	move.l %d4,%d0
	subq.l #1,%d0
	cmp.l %d4,%a1
	jne .L81
.L98:
	clr.l %d4
.L81:
	move.b grid+42,%d6
	jeq .L89
	move.l grid+28,%d1
	addq.l #1,%d1
.L82:
	move.l %d2,-(%sp)
	move.l %d0,-(%sp)
	move.l %d3,-(%sp)
	move.l %d1,grid+28
	lea swing,%a2
	jsr (%a2)
	move.l %d2,-(%sp)
	move.l %d4,-(%sp)
	move.l %d3,-(%sp)
	move.l %d0,%d5
	move.l %d0,grid+8
	jsr (%a2)
	lea (24,%sp),%sp
	move.l #2646000,%d1
	muls.l %d2,%d1
	add.l %d1,%d0
	move.l %d0,%d1
	sub.l %d5,%d1
	tst.b %d6
	jeq .L90
	move.l grid+16,%d0
.L83:
	move.l %d0,grid+20
	cmp.l grid+12.l,%d1
	jeq .L84
	moveq #10,%d0
	move.l %d1,grid+12
	lsr.l %d0,%d1
	moveq #-1,%d0
	divu.l %d1,%d0
	move.l %d0,grid+16
.L84:
	cmp.l 36(%sp),%d2
	jcs .L91
	move.l 36(%sp),%d0
	move.l #2646000,%d1
	subq.l #1,%d0
	muls.l %d1,%d0
.L85:
	moveq #1,%d2
	move.l %d0,grid+4
	move.b %d2,grid+42
	movem.l (%sp),#1148
	lea (24,%sp),%sp
	rts
.L70:
	move.l #36435,%a2
	add.l %a0,%a2
	jra .L71
.L86:
	moveq #1,%d0
	jra .L72
.L87:
	moveq #6,%d2
	jra .L74
.L88:
	moveq #6,%d5
	jra .L78
.L80:
	move.l %a1,%d0
	subq.l #1,%d0
	jra .L98
.L89:
	move.l %d0,%d1
	jra .L82
.L90:
	clr.l %d0
	jra .L83
.L91:
	clr.l %d0
	jra .L85
	.size	edge.constprop.0, .-edge.constprop.0
	.align	2
	.globl	beat_key
	.type	beat_key, @function
beat_key:
	move.l %d2,-(%sp)
	moveq #32,%d2
	move.l 8(%sp),%d1
	move.l 12(%sp),%d0
	cmp.l %d1,%d2
	jne .L100
	move.b %d0,ui+4
.L101:
	clr.l %d0
.L114:
	move.l (%sp)+,%d2
	rts
.L100:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L102
	tst.l %d0
	jne .L103
	tst.b ui+5.l
	jeq .L114
	clr.b %d2
	move.b %d2,ui+5
	jra .L107
.L103:
	lea ui,%a0
	tst.b ui+4.l
	jne .L106
	tst.b (%a0)
	jeq .L101
.L106:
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
.L107:
	moveq #1,%d0
	jra .L114
.L102:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L101
	tst.l %d0
	jeq .L108
	tst.b ui.l
	jeq .L101
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+6
	move.b %d1,ui
	jra .L107
.L108:
	tst.b ui+6.l
	jeq .L114
	clr.b %d0
	move.b %d0,ui+6
	jra .L107
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	tst.b ui.l
	jne .L116
.L118:
	clr.l %d0
.L117:
	move.l (%sp)+,%d2
	rts
.L116:
	moveq #5,%d2
	cmp.l %d0,%d2
	jcs .L118
	tst.l %d0
	jne .L119
	move.l %d1,-(%sp)
	mvs.b ui+7,%d2
	pea ui+12
	jsr stepped
	addq.l #8,%sp
	moveq #36,%d1
	add.l %d2,%d0
	cmp.l %d0,%d1
	jge .L120
	moveq #36,%d0
.L121:
	move.b %d0,ui+7
.L122:
	moveq #1,%d0
	jra .L117
.L120:
	moveq #-36,%d2
	cmp.l %d0,%d2
	jle .L121
	moveq #-36,%d0
	jra .L121
.L119:
	moveq #1,%d2
	cmp.l %d0,%d2
	jne .L123
	add.l %d1,ui+8
	move.l ui+8,%d1
	moveq #63,%d2
	cmp.l %d1,%d2
	jge .L124
	moveq #63,%d1
.L125:
	move.l %d1,ui+8
	jra .L117
.L124:
	moveq #-64,%d2
	cmp.l %d1,%d2
	jle .L125
	moveq #-64,%d1
	jra .L125
.L123:
	moveq #2,%d2
	cmp.l %d0,%d2
	jne .L126
	move.b ui+1,%d2
	move.l %d1,-(%sp)
	pea ui+16
	jsr stepped
	addq.l #8,%sp
	mvz.b %d2,%d1
	add.l %d1,%d0
	moveq #-1,%d1
	cmp.l %d0,%d1
	jeq .L130
	moveq #7,%d2
	cmp.l %d0,%d2
	jge .L127
	moveq #7,%d0
.L127:
	mvz.b ui+1,%d1
	cmp.l %d1,%d0
	jeq .L122
	move.b %d0,ui+1
.L134:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L122
.L130:
	clr.l %d0
	jra .L127
.L126:
	subq.l #3,%d0
	tst.l %d0
	jne .L122
	tst.l %d1
	jeq .L122
	sgt %d1
	mvz.b ui+3,%d2
	neg.l %d1
	mvz.b %d1,%d0
	cmp.l %d2,%d0
	jeq .L122
	move.b %d1,ui+3
	jra .L134
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-40,%sp),%sp
	movem.l #1276,(%sp)
	tst.b ui.l
	jeq .L135
	move.b -2147483648,%d0
	moveq #7,%d1
	moveq #15,%d4
	moveq #15,%d5
	and.l %d0,%d1
	move.l %d1,30(%sp)
	move.b -2147457603,%d3
	move.l %d1,%d0
	and.l %d4,%d3
	move.b -2147457602,%d4
	move.l -2147483420,%d2
	and.l %d5,%d4
	tst.b ui+3.l
	jne .L154
	moveq #1,%d7
	and.l %d7,%d2
	lsl.l #3,%d2
	add.l %d1,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L137:
	move.l #635712,%d1
	moveq #1,%d7
	move.l #36568,%d5
	muls.l %d1,%d3
	muls.l %d5,%d4
	move.l %d0,%a0
	add.l #-2147457808,%a0
	move.b (%a0),%d6
	lea (-32,%a0),%a0
	add.l %d4,%d3
	add.l #1074668000,%d3
	move.b (%a0),39(%sp)
	cmp.l -2147457608.l,%d7
	jne .L155
	tst.b 48(%a0)
	sne %d4
	lea (48,%a0),%a0
	mvs.b %d4,%d4
	neg.l %d4
.L138:
	mvz.b grid+44,%d1
	move.l 1175473392,%d7
	mvz.b ui+1,%d5
	lea grid,%a2
	move.l %d1,%a1
	mvz.b ui+2,%d1
	cmp.l %a1,%d1
	jne .L139
	mvz.b grid+43,%d1
	cmp.l %d0,%d1
	jne .L139
	cmp.l grid+24.l,%d3
	jeq .L140
.L139:
	clr.b %d0
	lea ui+2,%a0
	move.b (%a0),grid+44
	lea (33,%sp),%a0
	move.b (%a0),grid+43
	move.l %d3,grid+24
	clr.l grid+32
	move.b %d0,grid+41
	jsr clear_trace
.L140:
	tst.l %d5
	jne .L141
	move.l grid+32,%d0
	move.l %d0,%d1
	lsr.l #1,%d0
	move.l %d2,-(%sp)
	moveq #127,%d2
	addq.l #1,%d1
	move.l %d1,grid+32
	and.l %d0,%d2
	move.l %d2,-(%sp)
.L166:
	jsr capture
	addq.l #8,%sp
	jra .L135
.L154:
	move.l #-2147459488,%d2
	jra .L137
.L155:
	clr.l %d4
	jra .L138
.L141:
	tst.l %d4
	jne .L142
	move.b %d4,grid+41
.L135:
	movem.l (%sp),#1276
	lea (40,%sp),%sp
	rts
.L142:
	move.l %d7,%d4
	mvz.b %d6,%d0
	sub.l (%a2),%d4
	tst.b grid+41.l
	jeq .L143
	cmp.l #-3000000,%d4
	jlt .L144
	cmp.l #3000000,%d4
	jgt .L144
.L145:
	move.l %d7,(%a2)
	tst.b grid+42.l
	jne .L147
	tst.l %d0
	jeq .L148
.L150:
	move.l %d0,-(%sp)
	mvz.b 43(%sp),%d0
	move.l %d0,-(%sp)
	move.l %d3,-(%sp)
	jsr (edge.constprop.0)
	lea (12,%sp),%sp
.L148:
	move.b %d6,grid+40
	tst.b grid+42.l
	jeq .L135
	subq.l #1,%d5
	move.l #128,%d3
	lsr.l %d5,%d3
	move.l grid+28,%d4
	move.l grid+4,%d1
	move.l grid+8,%d0
	muls.l %d3,%d4
	cmp.l %d1,%d0
	jls .L151
	move.l grid+20,%d5
	tst.l %d5
	jeq .L135
	sub.l %d1,%d0
	moveq #10,%d1
	subq.l #1,%d4
	lsr.l %d1,%d0
	muls.l %d5,%d0
	moveq #25,%d5
	lsr.l %d5,%d0
	mulu.w %d3,%d0
	lsr.l #7,%d0
	sub.l %d0,%d4
.L152:
	moveq #127,%d1
	and.l %d4,%d1
	move.l %d2,-(%sp)
	move.l %d1,-(%sp)
	jra .L166
.L143:
	tst.b grid+42.l
	jeq .L146
.L144:
	move.l %d0,34(%sp)
	jsr clear_trace
	move.l 34(%sp),%d0
.L146:
	moveq #1,%d1
	move.w %d1,grid+40
	clr.b %d1
	move.b %d1,grid+42
	jra .L145
.L147:
	moveq #1,%d7
	cmp.l %d0,%d7
	jne .L149
	mvz.b grid+40,%d1
	cmp.l %d1,%d7
	jne .L150
.L149:
	tst.l %d4
	jle .L148
	add.l %d4,grid+4
	jra .L148
.L151:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L156
	moveq #10,%d7
	moveq #25,%d0
	lsr.l %d7,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L153:
	mulu.w %d1,%d3
	lsr.l #7,%d3
	add.l %d3,%d4
	jra .L152
.L156:
	moveq #127,%d1
	jra .L153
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
	lea (-56,%sp),%sp
	movem.l #31996,(%sp)
	move.l 60(%sp),%a2
	tst.b ui.l
	jeq .L167
	mvz.b ui+1,%d1
	clr.l %d0
	move.l %d1,44(%sp)
.L169:
	clr.b %d5
	move.b %d5,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L169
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
	move.l 72(%sp),%d1
	lea (labels.3),%a0
	move.l (%a0,%d1.l*4),-(%sp)
	pea 85.w
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (40,%sp),%sp
	tst.b ui+3.l
	jeq .L170
	pea .LC6
	pea 111.w
.L199:
	move.l %a2,-(%sp)
	moveq #5,%d5
	jsr (%a3)
	lea (12,%sp),%sp
	cmp.l 44(%sp),%d5
	jcc .L185
	moveq #16,%d0
.L172:
	move.w #-1,%a6
	subq.l #1,%d0
	move.l %a2,%d3
	clr.l %d2
	move.l %d0,52(%sp)
	move.l #255,%d7
	lea dot,%a3
	lea trace,%a5
.L184:
	move.l %d2,%d5
	moveq #127,%d4
	sub.l ui+8,%d5
	and.l %d5,%d4
	tst.l 44(%sp)
	jeq .L173
	move.l 52(%sp),%d0
	and.l %d4,%d0
	tst.l %d0
	jne .L173
	move.w #11,%a4
.L174:
	move.l %a4,-(%sp)
	moveq #63,%d6
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #4,%a4
	lea (12,%sp),%sp
	cmp.l %a4,%d6
	jne .L174
.L173:
	moveq #7,%d0
	and.l %d2,%d0
	tst.l %d0
	jne .L175
	pea 36.w
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L175:
	moveq #31,%d1
	move.l %d4,%d0
	lsr.l #5,%d0
	and.l %d1,%d5
	lea columns,%a0
	move.l (%a0,%d0.l*4),%d0
	btst %d5,%d0
	jeq .L186
	move.l (%a5,%d4.l*4),%d0
	move.l %d0,%d5
	swap %d5
	ext.l %d5
	mvs.w %d0,%d0
	lea height,%a4
	move.l %d0,-(%sp)
	jsr (%a4)
	move.l %d5,(%sp)
	moveq #-1,%d5
	move.l %d0,52(%sp)
	jsr (%a4)
	addq.l #4,%sp
	move.l 48(%sp),%d1
	cmp.l %a6,%d5
	jne .L177
.L179:
	move.l %d0,%d4
.L178:
	moveq #7,%d6
	and.l %d1,%d6
	move.w #7,%a0
	move.l %d4,%d5
	lsr.l #3,%d5
	lsr.l #3,%d1
	move.l %d3,%a1
	addq.l #7,%a1
	sub.l %d5,%a0
	move.l %d7,%d5
	sub.l %d1,%a1
	lsl.l %d6,%d5
.L182:
	move.l %a1,%d1
	sub.l %d3,%d1
	cmp.l %a0,%d1
	jhi .L183
	moveq #7,%d1
	not.l %d4
	and.l %d1,%d4
	move.l %d7,%d1
	add.l %d3,%a0
	move.l %d0,%a6
	lsr.l %d4,%d1
	and.l %d1,%d5
	move.b (%a0),%d1
	or.l %d1,%d5
	move.b %d5,(%a0)
.L176:
	addq.l #1,%d2
	addq.l #8,%d3
	cmp.l #128,%d2
	jne .L184
.L167:
	movem.l (%sp),#31996
	lea (56,%sp),%sp
	rts
.L170:
	pea .LC7
	pea 107.w
	jra .L199
.L185:
	moveq #32,%d0
	jra .L172
.L177:
	tst.l %d4
	jeq .L179
	move.l grid+36,%d6
	moveq #127,%d5
	addq.l #1,%d6
	and.l %d5,%d6
	cmp.l %d6,%d4
	jeq .L179
	cmp.l %d1,%a6
	jge .L180
	move.l %a6,%d1
.L180:
	move.l %d0,%d4
	cmp.l %d0,%a6
	jle .L178
	move.l %a6,%d4
	jra .L178
.L183:
	move.b (%a1),%d1
	subq.l #1,%a1
	or.l %d5,%d1
	move.l %d7,%d5
	move.b %d1,1(%a1)
	jra .L182
.L186:
	move.w #-1,%a6
	jra .L176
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
	.type	columns, @object
	.size	columns, 16
columns:
	.zero	16
	.align	2
	.type	trace, @object
	.size	trace, 512
trace:
	.zero	512
	.align	2
	.type	grid, @object
	.size	grid, 46
grid:
	.zero	36
	.long	128
	.zero	6
	.align	2
	.type	ui, @object
	.size	ui, 20
ui:
	.zero	1
	.byte	3
	.zero	18
