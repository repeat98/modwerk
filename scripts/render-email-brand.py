"""Draws the email logo (public/email/modwerk-logo.png) and official avatar (modwerk-avatar.png) from the mark's
geometry in public/modwerk-mark.svg and Host Grotesk, since mail clients show no SVG and Gmail loads no web fonts.
Usage: python3 -I scripts/render-email-brand.py public/fonts/host-grotesk-latin.woff2 public/email/modwerk-logo.png public/email/modwerk-avatar.png"""
import sys, io
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
font_src, out_logo, out_mark = sys.argv[1:4]
f = TTFont(font_src); f.flavor = None; buf = io.BytesIO(); f.save(buf); buf.seek(0)
CREAM, RED, PAGE, INK = (0xe9,0xe3,0xd6,255), (0xe0,0x54,0x3a,255), (0x1a,0x1a,0x1a,255), (0x1e,0x1c,0x1a,255)
SS = 8  # supersample

def mark(draw, ox, oy, size):
    s = size / 58.0
    P = lambda x, y: (ox + (x - 1) * s, oy + (y - 1) * s)
    w = 4 * s
    # Open frame: rounded square r13 from (3,3) to (57,57), open at the bottom-right between (37,57) and (57,37).
    def arc(cx, cy, a0, a1):
        x0, y0 = P(cx - 13, cy - 13); x1, y1 = P(cx + 13, cy + 13)
        # PIL strokes an arc inward from its box: widen the box by half a stroke so it meets the lines.
        draw.arc([x0 - w/2, y0 - w/2, x1 + w/2, y1 + w/2], a0, a1, fill=CREAM, width=round(w))
    arc(16, 44, 90, 180); arc(16, 16, 180, 270); arc(44, 16, 270, 360)
    for a, b in [((16, 57), (37, 57)), ((3, 44), (3, 16)), ((16, 3), (44, 3)), ((57, 16), (57, 37))]:
        (x0, y0), (x1, y1) = P(*a), P(*b)
        draw.line([(x0, y0), (x1, y1)], fill=CREAM, width=round(w))
    for x, y in [(37, 57), (57, 37)]:
        cx, cy = P(x, y); draw.ellipse([cx - w/2, cy - w/2, cx + w/2, cy + w/2], fill=CREAM)
    for x in (11, 25, 39):
        for y in (11, 25, 39):
            if (x, y) == (39, 39): continue
            x0, y0 = P(x, y); x1, y1 = P(x + 10, y + 10)
            draw.rounded_rectangle([x0, y0, x1, y1], radius=2.2 * s, fill=CREAM)
    x0, y0 = P(45, 45); x1, y1 = P(57, 57)
    draw.rounded_rectangle([x0, y0, x1, y1], radius=2.6 * s, fill=RED)

# Logo lockup, at 3x of 34px mark + 10px gap + 20px "Modwerk", height 34.
scale = 3
H = 34 * scale
font = ImageFont.truetype(buf, 19 * scale * SS); font.set_variation_by_axes([650])
tmp = Image.new('RGBA', (10, 10)); tw = ImageDraw.Draw(tmp).textlength('Modwerk', font=font)
PADX = 2 * scale * SS
W = int(PADX + (34 * scale + 10 * scale) * SS + tw + 4 * scale * SS)
img = Image.new('RGBA', (W, H * SS), PAGE); d = ImageDraw.Draw(img)
mark(d, PADX + 1.5 * scale * SS, 1.5 * scale * SS, H * SS - 3 * scale * SS)
asc, desc = font.getmetrics()
bbox = d.textbbox((0, 0), 'Modwerk', font=font)
ty = (H * SS - (bbox[3] - bbox[1])) / 2 - bbox[1]
d.text((PADX + (34 + 10) * scale * SS, ty), 'Modwerk', font=font, fill=(0xf4,0xf4,0xf4,255))
W -= W % SS
img = img.crop((0, 0, W, H * SS)).resize((W // SS, H), Image.LANCZOS).convert('RGB')
img.save(out_logo, optimize=True)
print('logo', img.size)
# Official avatar: the mark on its ink tile, 32px at 3x, round like the forum's official avatar.
S = 96 * SS
img = Image.new('RGBA', (S, S), PAGE); d = ImageDraw.Draw(img)
d.ellipse([0, 0, S - 1, S - 1], fill=INK)
pad = S * 0.2; mark(d, pad, pad, S - 2 * pad)
img.resize((96, 96), Image.LANCZOS).convert('RGB').save(out_mark, optimize=True)
