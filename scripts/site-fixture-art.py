"""Render the shared 32 px fixture frames. Coordinates are relative to their foot tile."""
from pathlib import Path
from PIL import Image, ImageDraw

assets = Path(__file__).resolve().parents[1] / 'src/client/assets/adventure'
frames = Image.new('RGBA', (64, 128))
edge, dark, wood, light = '#3c3035', '#664330', '#a96f43', '#d59b5c'
stone, cream, iron = '#746875', '#eac383', '#9fa9a5'


def sack(draw, x, y):
    outline = [(x+3,y),(x+9,y),(x+8,y+3),(x+11,y+6),(x+12,y+11),
               (x+10,y+13),(x+2,y+13),(x,y+10),(x+1,y+6),(x+4,y+3)]
    draw.polygon(outline, fill=wood, outline=edge)
    draw.line((x+3,y+5,x+2,y+10), fill=cream, width=2)
    draw.line((x+4,y+3,x+8,y+3), fill=dark)


def wheat_stook(draw, x, y):
    for stem, height in ((0, 6), (3, 9), (6, 7)):
        tip = (x + stem, y + 9 - height)
        draw.line((x + 3, y + 9, *tip), fill=dark)
        draw.line((*tip, tip[0] + 1, tip[1] + 2), fill=cream, width=2)
        draw.point((tip[0] + 1, tip[1]), fill='#f5d795')
    draw.line((x + 1, y + 7, x + 5, y + 7), fill='#9e664a')


for row in range(4):
    for col in range(2):
        frame = Image.new('RGBA', (32,32))
        d = ImageDraw.Draw(frame)
        d.ellipse((2,25,30,30),fill=(42,33,44,76))
        if row == 0:
            for x in (3,25):
                d.rectangle((x,4,x+4,28),fill=stone,outline=edge)
                for y in (9,17,24):
                    d.line((x+1,y,x+3,y),fill=iron)
            d.rectangle((3,2,29,6),fill=wood,outline=edge)
            d.line((4,3,28,3),fill=light)
            x1 = 8 if col == 0 else 22
            d.rectangle((x1,7,24,27),fill=wood,outline=edge)
            for x in range(x1+2,24,4):
                d.line((x,8,x,26),fill=dark)
            if col == 0:
                d.rectangle((7,16,25,19),fill=iron,outline=edge)
                d.point((20,17),fill=cream)
            else:
                d.line((9,27,21,27),fill=light)
        elif row == 1:
            d.line((22,17,30,23),fill=edge,width=3)
            d.rectangle((3,12,23,23),fill=dark,outline=edge)
            d.rectangle((5,14,21,18),fill=wood)
            if col:
                sack(d,5,5)
                sack(d,12,6)
            d.rectangle((2,17,24,21),fill=wood,outline=edge)
            d.line((4,18,22,18),fill=light)
            for x in (5,18):
                d.ellipse((x,20,x+8,28),fill=dark,outline=edge)
                d.line((x+4,22,x+4,26),fill=light)
                d.point((x+4,24),fill=iron)
        elif row == 2:
            d.polygon([(1,23),(12,19),(30,22),(20,28)],fill=wood,outline=edge)
            d.line((4,23,20,26),fill=light)
            if col:
                sack(d,3,10)
                sack(d,14,11)
                wheat_stook(d,13,10)
        else:
            d.rectangle((2,19,30,26),fill=wood,outline=edge)
            d.line((3,21,29,21),fill=light)
            d.line((4,26,4,28),fill=dark,width=2)
            d.line((27,26,27,28),fill=dark,width=2)
            # A small stringed lute and a long flute on their stand.
            d.ellipse((5,12,15,21),fill=light,outline=edge)
            d.ellipse((9,14,12,17),fill=dark)
            d.line((12,14,20,4),fill=edge,width=3)
            d.line((11,16,19,6),fill=cream)
            d.line((16,20,26,12),fill=cream,width=2)
            for x,y in ((18,18),(20,16),(23,14)): d.point((x,y),fill=dark)
            if col == 0:
                d.line((4,8,4,3,8,2,8,6),fill='#fae5a1')
                d.rectangle((2,7,4,9),fill='#fae5a1')
                d.rectangle((6,6,8,7),fill='#fae5a1')
            else:
                d.polygon([(4,17),(16,17),(17,21),(3,21)],fill='#657888',outline=edge)
        frames.alpha_composite(frame,(32*col,32*row))
frames.save(assets / 'Site_Fixtures.png', optimize=True)
