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
	lea (-24,%sp),%sp
	move.w #-32768,%a1
	move.l 28(%sp),%a0
	move.l #32767,%d1
	movem.l #3132,(%sp)
	move.l 32(%sp),%d2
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
	cmp.l %d4,%d2
	jne .L23
	move.l %a0,%d4
	moveq #31,%d0
	move.l %a0,%d3
	move.l #columns,%d2
	and.l %d0,%d4
	lsr.l #5,%d3
	lea trace,%a2
	cmp.l grid+36.l,%a0
	jne .L26
	move.l %d2,%a3
	move.l (%a3,%d3.l*4),%d0
	btst %d4,%d0
	jeq .L26
	move.l (%a2,%a0.l*4),%d0
	move.l %d0,%d5
	swap %d5
	ext.l %d5
	cmp.l %d1,%d5
	jge .L27
	move.l %d5,%d1
.L27:
	mvs.w %d0,%d0
	cmp.l %a1,%d0
	jle .L26
	move.l %d0,%a1
.L26:
	swap %d1
	clr.w %d1
	moveq #1,%d0
	lsl.l %d4,%d0
	move.l %a0,grid+36
	move.w %a1,%d1
	move.l %d1,(%a2,%a0.l*4)
	move.l %d2,%a0
	or.l %d0,(%a0,%d3.l*4)
	movem.l (%sp),#3132
	lea (24,%sp),%sp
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
.L32:
	move.b (%a5),%d1
	jeq .L31
	mvs.b %d1,%d1
	addq.l #1,%a5
	clr.l %d0
	jra .L39
.L34:
	addq.l #1,%d0
.L39:
	move.b (%a3,%d0.l),%d2
	jeq .L33
	mvs.b %d2,%d2
	cmp.l %d2,%d1
	jne .L34
	mvz.w (%a2,%d0.l*2),%d5
	moveq #6,%d3
	jra .L40
.L37:
	move.l %d4,%d0
	lsr.l %d2,%d0
	and.l %d5,%d0
	tst.l %d0
	jeq .L36
	move.l %d3,-(%sp)
	move.l 44(%sp),%a0
	pea (%a0,%d2.l)
	move.l 44(%sp),-(%sp)
	jsr (%a4)
	lea (12,%sp),%sp
.L36:
	addq.l #1,%d2
	moveq #3,%d0
	cmp.l %d2,%d0
	jne .L37
	lsr.l #3,%d5
	subq.l #1,%d3
	moveq #1,%d0
	cmp.l %d3,%d0
	jeq .L33
.L40:
	clr.l %d2
	jra .L37
.L33:
	addq.l #4,40(%sp)
	jra .L32
.L31:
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
	jcs .L55
	add.l #10,%d0
.L53:
	move.l %d0,-(%sp)
	move.l 24(%sp),-(%sp)
	move.l 24(%sp),-(%sp)
	jsr text
	lea (12,%sp),%sp
	moveq #9,%d0
	cmp.l %a6,%d0
	jcs .L56
	moveq #4,%d0
.L54:
	add.l 20(%sp),%d0
	move.l (%sp)+,%d2
	move.l (%sp)+,%a6
	addq.l #4,%sp
	rts
.L55:
	add.l #9,%d0
	jra .L53
.L56:
	moveq #8,%d0
	jra .L54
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
	jeq .L60
	jge .L61
	move.l #.LC0,%d0
.L59:
	move.l %d0,-(%sp)
	move.l %d1,-(%sp)
	move.l %d3,-(%sp)
	jsr (%a2)
	lea (12,%sp),%sp
	move.l %d4,%d1
	add.l #12,%d1
	tst.l %d2
	jge .L60
	neg.l %d2
.L60:
	move.l %d2,28(%sp)
	move.l %d3,20(%sp)
	movem.l (%sp),#1052
	move.l %d1,24(%sp)
	lea (16,%sp),%sp
	jra number
.L61:
	move.l #.LC1,%d0
	jra .L59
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
	jlt .L67
	moveq #36,%d0
	sub.l %d1,%d0
	moveq #62,%d1
	cmp.l %d0,%d1
	jge .L64
	moveq #62,%d0
.L64:
	rts
.L67:
	moveq #10,%d0
	jra .L64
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
	jne .L69
	move.b %d0,ui+4
.L70:
	clr.l %d0
.L83:
	move.l (%sp)+,%d2
	rts
.L69:
	moveq #24,%d2
	cmp.l %d1,%d2
	jne .L71
	tst.l %d0
	jne .L72
	tst.b ui+5.l
	jeq .L83
	clr.b %d2
	move.b %d2,ui+5
	jra .L76
.L72:
	lea ui,%a0
	tst.b ui+4.l
	jne .L75
	tst.b (%a0)
	jeq .L70
.L75:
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
.L76:
	moveq #1,%d0
	jra .L83
.L71:
	moveq #50,%d2
	cmp.l %d1,%d2
	jne .L70
	tst.l %d0
	jeq .L77
	tst.b ui.l
	jeq .L70
	moveq #1,%d0
	clr.b %d1
	move.b %d0,ui+6
	move.b %d1,ui
	jra .L76
.L77:
	tst.b ui+6.l
	jeq .L83
	clr.b %d0
	move.b %d0,ui+6
	jra .L76
	.size	beat_key, .-beat_key
	.align	2
	.globl	beat_enc
	.type	beat_enc, @function
beat_enc:
	move.l %d2,-(%sp)
	move.l 8(%sp),%d0
	move.l 12(%sp),%d1
	tst.b ui.l
	jne .L85
.L87:
	clr.l %d0
.L86:
	move.l (%sp)+,%d2
	rts
.L85:
	moveq #5,%d2
	cmp.l %d0,%d2
	jcs .L87
	tst.l %d0
	jne .L88
	move.l %d1,-(%sp)
	mvs.b ui+7,%d2
	pea ui+12
	jsr stepped
	addq.l #8,%sp
	moveq #36,%d1
	add.l %d2,%d0
	cmp.l %d0,%d1
	jge .L89
	moveq #36,%d0
.L90:
	move.b %d0,ui+7
.L91:
	moveq #1,%d0
	jra .L86
.L89:
	moveq #-36,%d2
	cmp.l %d0,%d2
	jle .L90
	moveq #-36,%d0
	jra .L90
.L88:
	moveq #1,%d2
	cmp.l %d0,%d2
	jne .L92
	add.l %d1,ui+8
	move.l ui+8,%d1
	moveq #63,%d2
	cmp.l %d1,%d2
	jge .L93
	moveq #63,%d1
.L94:
	move.l %d1,ui+8
	jra .L86
.L93:
	moveq #-64,%d2
	cmp.l %d1,%d2
	jle .L94
	moveq #-64,%d1
	jra .L94
.L92:
	moveq #2,%d2
	cmp.l %d0,%d2
	jne .L95
	move.b ui+1,%d2
	move.l %d1,-(%sp)
	pea ui+16
	jsr stepped
	addq.l #8,%sp
	mvz.b %d2,%d1
	add.l %d1,%d0
	moveq #-1,%d1
	cmp.l %d0,%d1
	jeq .L99
	moveq #7,%d2
	cmp.l %d0,%d2
	jge .L96
	moveq #7,%d0
.L96:
	mvz.b ui+1,%d1
	cmp.l %d1,%d0
	jeq .L91
	move.b %d0,ui+1
.L103:
	move.b ui+2,%d0
	addq.l #1,%d0
	move.b %d0,ui+2
	jra .L91
.L99:
	clr.l %d0
	jra .L96
.L95:
	subq.l #3,%d0
	tst.l %d0
	jne .L91
	tst.l %d1
	jeq .L91
	sgt %d1
	mvz.b ui+3,%d2
	neg.l %d1
	mvz.b %d1,%d0
	cmp.l %d2,%d0
	jeq .L91
	move.b %d1,ui+3
	jra .L103
	.size	beat_enc, .-beat_enc
	.align	2
	.globl	beat_frame
	.type	beat_frame, @function
beat_frame:
	lea (-48,%sp),%sp
	movem.l #31996,(%sp)
	tst.b ui.l
	jeq .L104
	move.b -2147483648,%d0
	moveq #7,%d4
	moveq #15,%d2
	and.l %d0,%d4
	move.b -2147457603,%d0
	move.b -2147457602,%d1
	move.l %d4,%a1
	and.l %d2,%d0
	and.l %d2,%d1
	move.l -2147483420,%d2
	tst.b ui+3.l
	jne .L139
	moveq #1,%d3
	and.l %d3,%d2
	lsl.l #3,%d2
	add.l %d4,%d2
	lsl.l #7,%d2
	add.l #-2147470960,%d2
.L106:
	move.l #635712,%d5
	move.l #36568,%d6
	muls.l %d5,%d0
	muls.l %d6,%d1
	move.l #-2147457808,%a2
	add.l %a1,%a2
	move.b (%a2),47(%sp)
	move.l #-2147457840,%a2
	add.l %a1,%a2
	move.l %d0,%a0
	moveq #1,%d0
	add.l %d1,%a0
	move.b (%a2),%d3
	add.l #1074668000,%a0
	cmp.l -2147457608.l,%d0
	jne .L140
	move.l #-2147457792,%a2
	add.l %a1,%a2
	tst.b (%a2)
	sne %d1
	mvs.b %d1,%d1
	neg.l %d1
.L107:
	move.l 1175473392,%d7
	mvz.b ui+1,%d5
	mvz.b grid+44,%d6
	mvz.b ui+2,%d0
	lea grid,%a2
	move.l %d5,%a6
	cmp.l %d6,%d0
	jne .L108
	mvz.b grid+43,%d0
	cmp.l %a1,%d0
	jne .L108
	cmp.l grid+24.l,%a0
	jeq .L109
.L108:
	clr.b %d0
	move.b %d4,grid+43
	lea ui+2,%a1
	move.b (%a1),grid+44
	clr.l columns
	clr.l columns+4
	clr.l columns+8
	move.l %a0,grid+24
	clr.l grid+32
	clr.l columns+12
	move.b %d0,grid+41
.L109:
	tst.l %a6
	jne .L110
	move.l grid+32,%d0
	move.l %d0,%d1
	lsr.l #1,%d0
	move.l %d2,-(%sp)
	moveq #127,%d2
	addq.l #1,%d1
	move.l %d1,grid+32
	and.l %d0,%d2
	move.l %d2,-(%sp)
.L164:
	jsr capture
	addq.l #8,%sp
	jra .L104
.L139:
	move.l #-2147459488,%d2
	jra .L106
.L140:
	clr.l %d1
	jra .L107
.L110:
	tst.l %d1
	jne .L111
	clr.b %d3
	move.b %d3,grid+41
.L104:
	movem.l (%sp),#31996
	lea (48,%sp),%sp
	rts
.L111:
	move.l %d7,%d0
	mvz.b 47(%sp),%d4
	sub.l (%a2),%d0
	tst.b grid+41.l
	jeq .L112
	cmp.l #-3000000,%d0
	jlt .L113
	cmp.l #3000000,%d0
	jgt .L113
.L114:
	move.l %d7,(%a2)
	move.b grid+42,%d7
	jne .L116
	tst.l %d4
	jne .L117
	clr.b %d6
	move.b %d6,grid+40
	jra .L104
.L112:
	tst.b grid+42.l
	jeq .L115
.L113:
	clr.l columns
	clr.l columns+4
	clr.l columns+8
	clr.l columns+12
.L115:
	moveq #1,%d5
	clr.b %d6
	move.w %d5,grid+40
	move.b %d6,grid+42
	jra .L114
.L116:
	moveq #1,%d5
	cmp.l %d4,%d5
	jne .L119
	mvz.b grid+40,%d6
	cmp.l %d6,%d5
	jeq .L119
.L117:
	mvz.b grid+43,%d0
	move.l #36437,%a1
	mvz.b %d3,%d6
	muls.w #2330,%d0
	lea (%a0,%d0.l),%a3
	mvz.b (%a0,%a1.l),%d0
	move.l %d0,%a5
	tst.l %d0
	jeq .L120
	lea (80,%a3),%a2
.L121:
	mvz.b (%a2),%d0
	tst.l %d0
	jeq .L122
	move.l %d0,%d1
	moveq #64,%d3
	cmp.l %d0,%d3
	jge .L122
	moveq #64,%d1
.L122:
	mvz.b 1(%a2),%d0
	move.l %d1,%a1
	moveq #6,%d5
	cmp.l %d0,%d5
	jcs .L141
	lea (speeds.4),%a2
	mvz.b (%a2,%d0.l),%d0
	move.l %d0,%a2
.L124:
	move.l #36432,%a4
	move.b (%a0,%a4.l),%d0
	move.l #36433,%a4
	move.b (%a0,%a4.l),%d3
	tst.l %a5
	jeq .L126
	lsl.l #8,%d0
	mvz.b %d3,%d5
	or.l %d5,%d0
	tst.w %d0
	jle .L126
	move.l #36434,%a4
	moveq #6,%d5
	mvz.b (%a0,%a4.l),%d3
	cmp.l %d3,%d5
	jcs .L142
	lea (speeds.4),%a4
	mvz.b (%a4,%d3.l),%d3
	move.l %d3,%a0
.L128:
	move.w %a0,%d5
	move.l %a2,%d3
	mulu.w %d5,%d0
	lea -1(%a2,%d0.l),%a4
	move.l %a4,%d0
	divu.l %d3,%d0
	cmp.l %d1,%d0
	jcc .L126
	move.l %d0,%a1
.L126:
	tst.l %d6
	jeq .L130
	cmp.l %d6,%a1
	jcs .L130
	move.l %d6,%d0
	subq.l #1,%d0
	cmp.l %d6,%a1
	jne .L131
.L163:
	clr.l %d6
.L131:
	tst.b %d7
	jeq .L143
	move.l grid+28,%d1
	addq.l #1,%d1
.L132:
	move.l %a2,-(%sp)
	move.l %d0,-(%sp)
	move.l %a3,-(%sp)
	move.l %d1,grid+28
	lea swing,%a5
	jsr (%a5)
	move.l %a2,-(%sp)
	move.l %d6,-(%sp)
	move.l #2646000,%d6
	move.l %a3,-(%sp)
	move.l %d0,%a4
	move.l %d0,grid+8
	jsr (%a5)
	lea (24,%sp),%sp
	move.l %a2,%d1
	muls.l %d6,%d1
	add.l %d1,%d0
	sub.l %a4,%d0
	move.l %d0,grid+12
	tst.b %d7
	jeq .L144
	move.l grid+16,%d1
.L133:
	move.l %d1,grid+20
	moveq #10,%d1
	lsr.l %d1,%d0
	moveq #-1,%d1
	divu.l %d0,%d1
	move.l %d1,grid+16
	cmp.l %d4,%a2
	jcs .L145
	move.l %d4,%d0
	move.l #2646000,%d3
	subq.l #1,%d0
	muls.l %d3,%d0
.L134:
	moveq #1,%d5
	move.l %d0,grid+4
	move.b %d5,grid+42
.L135:
	move.b 47(%sp),%d1
	move.l %a6,%d5
	move.l #128,%d3
	subq.l #1,%d5
	lsr.l %d5,%d3
	move.l grid+28,%d4
	move.l grid+8,%d0
	muls.l %d3,%d4
	move.b %d1,grid+40
	move.l grid+4,%d1
	cmp.l %d1,%d0
	jls .L136
	move.l grid+20,%d5
	tst.l %d5
	jeq .L104
	sub.l %d1,%d0
	moveq #10,%d6
	moveq #25,%d1
	lsr.l %d6,%d0
	subq.l #1,%d4
	muls.l %d5,%d0
	lsr.l %d1,%d0
	mulu.w %d3,%d0
	lsr.l #7,%d0
	sub.l %d0,%d4
.L137:
	moveq #127,%d1
	and.l %d4,%d1
	move.l %d2,-(%sp)
	move.l %d1,-(%sp)
	jra .L164
.L120:
	move.l #36435,%a2
	add.l %a0,%a2
	jra .L121
.L141:
	move.w #6,%a2
	jra .L124
.L142:
	move.w #6,%a0
	jra .L128
.L130:
	move.l %a1,%d0
	subq.l #1,%d0
	jra .L163
.L143:
	move.l %d0,%d1
	jra .L132
.L144:
	clr.l %d1
	jra .L133
.L145:
	clr.l %d0
	jra .L134
.L119:
	tst.l %d0
	jle .L135
	add.l %d0,grid+4
	jra .L135
.L136:
	sub.l %d0,%d1
	move.l grid+12,%d0
	and.l #-1024,%d0
	cmp.l %d1,%d0
	jls .L146
	moveq #10,%d5
	moveq #25,%d0
	lsr.l %d5,%d1
	lea grid+16,%a0
	muls.l (%a0),%d1
	lsr.l %d0,%d1
.L138:
	mulu.w %d1,%d3
	lsr.l #7,%d3
	add.l %d3,%d4
	jra .L137
.L146:
	moveq #127,%d1
	jra .L138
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
	movem.l #31996,(%sp)
	move.l 52(%sp),%a2
	tst.b ui.l
	jeq .L165
	mvz.b ui+1,%d5
	clr.l %d0
.L167:
	clr.b %d1
	move.b %d1,(%a2,%d0.l)
	addq.l #1,%d0
	cmp.l #1024,%d0
	jne .L167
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
	jeq .L168
	pea .LC6
	pea 111.w
.L197:
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
	moveq #5,%d1
	cmp.l %d5,%d1
	jcc .L183
	moveq #16,%d0
.L170:
	subq.l #1,%d0
	clr.l %d2
	moveq #-1,%d7
	move.l %d0,44(%sp)
	lea dot,%a3
	lea columns,%a5
	lea trace,%a6
	lea height,%a4
.L182:
	move.l %d2,%d3
	moveq #127,%d4
	sub.l ui+8,%d3
	and.l %d3,%d4
	tst.l %d5
	jeq .L171
	move.l 44(%sp),%d0
	and.l %d4,%d0
	tst.l %d0
	jne .L171
	moveq #11,%d6
.L172:
	move.l %d6,-(%sp)
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #4,%d6
	lea (12,%sp),%sp
	moveq #63,%d0
	cmp.l %d6,%d0
	jne .L172
.L171:
	moveq #7,%d0
	and.l %d2,%d0
	tst.l %d0
	jne .L173
	pea 36.w
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	lea (12,%sp),%sp
.L173:
	moveq #31,%d1
	move.l %d4,%d0
	lsr.l #5,%d0
	and.l %d1,%d3
	move.l (%a5,%d0.l*4),%d0
	btst %d3,%d0
	jeq .L184
	move.l (%a6,%d4.l*4),%d0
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
	jne .L175
.L177:
	move.l %d6,%d4
.L180:
	cmp.l %d4,%d3
	jle .L181
	move.l %d6,%d7
.L174:
	addq.l #1,%d2
	cmp.l #128,%d2
	jne .L182
.L165:
	movem.l (%sp),#31996
	lea (48,%sp),%sp
	rts
.L168:
	pea .LC7
	pea 107.w
	jra .L197
.L183:
	moveq #32,%d0
	jra .L170
.L175:
	tst.l %d4
	jeq .L177
	move.l grid+36,%d0
	moveq #127,%d1
	addq.l #1,%d0
	and.l %d1,%d0
	cmp.l %d0,%d4
	jeq .L177
	cmp.l %d3,%d7
	jge .L178
	move.l %d7,%d3
.L178:
	move.l %d6,%d4
	cmp.l %d6,%d7
	jle .L180
	move.l %d7,%d4
	jra .L180
.L181:
	move.l %d3,-(%sp)
	move.l %d2,-(%sp)
	move.l %a2,-(%sp)
	jsr (%a3)
	addq.l #1,%d3
	lea (12,%sp),%sp
	jra .L180
.L184:
	moveq #-1,%d7
	jra .L174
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
	.zero	46
	.align	2
	.type	ui, @object
	.size	ui, 20
ui:
	.zero	1
	.byte	3
	.zero	18
