"""Draw Whitebriar and Banner Pass with Pillow, using only geometric shapes."""

from pathlib import Path

from PIL import Image, ImageDraw
from random import Random
from math import sin
rng=Random(307)
w,h=544,340
im=Image.new('RGB',(w,h)); d=ImageDraw.Draw(im)
def rect(x,y,w,h,c): d.rectangle((x,y,x+w-1,y+h-1),fill=c)
def poly(points,c): d.polygon(points,fill=c)
def color(a,b,t): return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
for y in range(h):
    for x in range(0,w,3):
        warm=color((33,42,51),(196,143,105),min(y/190,1))
        cold=color((24,35,51),(100,110,128),min(y/200,1))
        t=max(0,min(1,(x-68)/395))
        rect(x,y,3,1,color(warm,cold,t))
for _ in range(55):
    x=rng.randrange(w); y=rng.randrange(40,195)
    width=rng.randrange(15,112)
    c=im.getpixel((x,y))
    poly([(x,y),(x+width//8,y-2),(x+width//3,y-2),(x+width//2,y-1),(x+width,y),(x+width//3,y+1)],color(c,(225,170,131),.11))
poly([(0,185),(46,154),(76,167),(109,149),(147,181),(173,192),(202,182),(237,154),(276,183),(306,174),(331,149),(359,162),(396,131),(413,132),(467,101),(475,108),(505,91),(544,92),(544,300),(0,300)],'#555e68')
poly([(0,212),(39,188),(72,178),(110,201),(134,187),(166,207),(227,199),(275,174),(317,210),(356,189),(395,152),(432,161),(485,124),(544,140),(544,300),(0,300)],'#414e56')
poly([(0,235),(46,218),(67,208),(106,199),(140,224),(188,205),(223,212),(258,197),(318,223),(355,206),(400,202),(451,173),(501,169),(544,164),(544,340),(0,340)],'#343e43')
def grove(x,y,s,c0,c1):
    poly([(x-s//5,y),(x-s//7,y-s//2),(x-1,y-s),(x+4,y-s//2),(x+s//5,y)],c0)
    for n in [1,2,3]:
        at=y-s+s*n//5
        poly([(x,at-s//4),(x-s*n//9,at+s//6),(x+s*n//9,at+s//7)],c1 if n==1 else c0)
for _ in range(115):
    x=rng.randrange(w);y=209+rng.randrange(45)+round(sin(x/40)*6)
    grove(x,y,rng.randrange(8,31),'#333f3b','#4b5748')
poly([(0,251),(62,249),(95,259),(125,252),(171,252),(193,257),(222,237),(265,244),(300,228),(334,217),(383,220),(415,225),(460,222),(544,241),(544,340),(0,340)],'#37453d')
poly([(0,313),(67,299),(135,291),(188,288),(232,271),(268,267),(293,248),(315,241),(365,236),(397,217),(401,224),(369,242),(341,250),(313,258),(294,274),(261,282),(238,304),(215,340),(0,340)],'#957d61')
poly([(0,326),(74,308),(152,301),(193,298),(230,289),(256,279),(290,270),(266,289),(234,308),(220,340),(0,340)],'#ad8b65')
for _ in range(100):
    x=rng.randrange(w-8);y=rng.randrange(234,h)
    c=im.getpixel((x,y))
    rect(x,y,rng.randrange(2,7),1,color(c,(80,82,64),.19))
def building(x,y,bw,bh,c,hi):
    peak=y-bh-16
    poly([(x-8,y+1),(x+bw+8,y+1),(x+bw+17,y+7),(x+18,y+10)],'#303a31')
    rect(x,y-bh,bw,bh,'#765640');rect(x+4,y-bh+4,bw-8,bh-8,'#d6a972')
    for a in range(x+4,x+bw-3,19):
        rect(a,y-bh+1,2,bh-3,'#674a3d')
        if a+10<x+bw-3:
            rect(a+4,y-13,8,8,'#453b34');rect(a+5,y-12,6,6,'#f2b462')
            rect(a+5,y-12,6,1,'#ffdc83');rect(a+8,y-12,1,6,'#9e6b4d')
    rect(x+bw//2-5,y-15,12,15,'#554237');rect(x+bw//2-3,y-13,8,12,'#73513d')
    poly([(x-8,y-bh+2),(x+11,peak-8),(x+bw-14,peak-9),(x+bw+8,y-bh+2)],'#432e30')
    poly([(x-5,y-bh-1),(x+12,peak-6),(x+bw-14,peak-7),(x+bw+5,y-bh-1)],c)
    for i in range(4):
        yy=y-bh-i*5; ins=round(i*3.6)
        rect(x-4+ins,yy,bw+9-ins*2,1,hi)
        for a in range(x+4+ins+i,x+bw-ins,9): rect(a,yy-3,1,3,hi)
    rect(x+11,peak-6,bw-24,2,hi)
    rect(x+bw-22,peak-12,8,14,'#6f564b');rect(x+bw-23,peak-13,10,3,'#a7836b')
    for i in range(12):
        sx=x+bw-18+i*2
        rect(sx,peak-16-i,4+i//3,1,color(im.getpixel((sx,peak-16-i)),(186,171,145),.31-i*.018))
building(108,265,53,19,'#7a5648','#a07158')
building(44,279,82,31,'#8d5042','#b67854')
building(-25,310,67,27,'#754b3c','#97684a')
def ruined_wall(x,y,bw,bh):
    rect(x,y-bh,bw,bh,'#3b424e')
    rect(x+1,y-bh+1,bw-2,bh-3,'#64717e')
    for j in range(1,bh-2,5):
        yy=y-bh+j
        for i in range((-4 if j%2 else 0),bw,10):
            xx=x+max(1,i); width=min(x+bw-2,x+i+8)-xx
            if width>0:
                rect(xx,yy,width,4,rng.choice(['#5b6671','#66717d','#707b84','#52606d']))
                rect(xx,yy,width,1,'#81909a')
    for n in range(0,bw,10):
        if n%30<19: rect(x+n,y-bh-5,6,7,'#6c7782')
    rect(x+2,y-3,bw-4,3,'#353e4a')
ruined_wall(409,207,132,23)
ruined_wall(391,219,36,72)
ruined_wall(460,221,39,81)
ruined_wall(421,221,43,60)
poly([(424,222),(425,203),(430,193),(438,188),(448,188),(456,194),(460,204),(460,222)],'#272e39')
poly([(427,222),(428,204),(435,194),(446,192),(454,201),(456,221)],'#454d56')
for x,y in [(405,159),(480,145)]:
    rect(x,y-2,2,28,'#c7ac87')
    poly([(x+2,y+1),(x+15,y+2),(x+13,y+16),(x+9,y+13),(x+4,y+20),(x+2,y+14)],'#774e58')
    rect(x+6,y+4,2,8,'#a47267')
for x,y in [(-2,341),(29,342),(47,352),(519,337),(539,330),(550,330),(519,277),(526,288),(282,354)]:
    grove(x,y,72,'#2a3937','#435044')
if __name__ == "__main__":
    output = Path(__file__).resolve().parents[1] / "src/client/assets/whitebriar-cover.webp"
    im.save(output, quality=92, method=6)
