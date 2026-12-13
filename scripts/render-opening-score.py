"""The village, open road and watchtower. Render locally with numpy and ffmpeg.
Usage: python scripts/render-opening-score.py [track-name ...]
The same instruments, recording room and mastering are used on both sides of the gate.
"""
from pathlib import Path
import runpy
import sys

lib = runpy.run_path(str(Path(__file__).with_name("render-travel-score.py")))
Room, tune, chords = lib['Room'], lib['tune'], lib['chords']
chords.update({
    'C6':(36,48,57,64), 'Cm':(36,48,55,63), 'E7':(40,47,56,62),
    'G/B':(35,50,55,62), 'G/D':(38,50,59,67), 'G7':(43,50,59,65),
    'F9':(41,48,55,64), 'Dm/F':(41,48,57,62), 'A7':(45,52,55,61),
    'Bm7':(35,47,57,62), 'Em7':(40,47,55,62), 'B7':(35,47,57,63),
    'Am7':(45,52,55,60), 'F#':(42,49,58,64), 'Bb6':(34,46,55,62)
})


def bridge():
    # A four-bar conversation. The end of a phrase is answered on the other
    # bank, first by the piano's high keys, then the flute and later the viola.
    harmony = ('G D/F Em C9 G/B Am D7 G '
               'G D/F Em7 C9 G/B Am D7 G7 '
               'C D Bm7 Em Am7 G/B C9 D7 '
               'Em Bm C G/B Am E7 Am D7 '
               'G6 D/F Em C G/B Am D7 G '
               'C6 Cm G/B E7 Am D7 G6 Ds').split()
    a = [(71,3,69,1,67,2,62,1,64,1), (66,2,0,1,69,1,74,3,0,1),
         (0,1,67,1,71,2,74,2,76,1,74,1), (72,3,71,1,67,2,0,2),
         (71,2,74,3,76,1,79,2), (76,1,74,1,72,2,69,3,0,1),
         (0,1,66,1,69,2,72,2,71,1,69,1), (67,5,0,1,62,1,64,1)]
    answer = [(71,1,74,2,69,1,67,2,0,2), (69,1,66,1,62,2,0,1,69,1,74,2),
              (71,3,67,1,64,2,67,1,71,1), (74,3,72,1,67,3,0,1),
              (62,1,67,1,69,1,71,2,74,1,79,2), (76,2,72,1,69,1,71,2,72,2),
              (74,2,72,1,71,1,69,2,66,2), (67,4,0,1,69,1,71,1,74,1)]
    walk = [(76,4,0,1,79,1,76,1,74,1), (74,3,69,1,66,2,69,2),
            (71,2,66,1,69,1,74,2,71,1,69,1), (67,3,64,1,71,2,0,2),
            (72,2,71,1,69,2,72,1,76,2), (74,3,71,1,67,3,0,1),
            (64,1,67,1,72,1,74,2,76,1,74,1,72,1), (69,5,0,1,66,1,69,1)]
    fall = [(67,3,0,1,64,2,67,1,69,1), (66,4,62,3,0,1),
            (64,2,67,2,72,3,71,1), (69,1,67,1,62,3,0,3),
            (60,2,64,2,69,2,72,2), (71,2,68,1,64,2,0,1,67,1,68,1),
            (69,3,64,1,60,2,64,2), (66,3,69,1,74,2,72,1,69,1)]
    turn = [(76,2,74,1,72,1,69,3,0,1), (75,3,72,1,67,2,0,2),
            (74,3,71,1,67,2,69,1,71,1), (68,2,64,2,62,3,0,1),
            (60,1,64,1,69,1,71,2,72,1,76,2), (74,2,72,1,71,1,69,2,66,2),
            (67,4,0,1,71,1,74,2), (67,3,0,2,62,1,64,1,66,1)]
    melody = a + answer + walk + fall + a[:-1]+[(67,5,0,1,71,1,74,1)] + turn
    assert len(harmony)==len(melody)
    s=Room(200,len(harmony),8,253)
    for i,(key,line) in enumerate(zip(harmony,melody)):
        t=8*i
        root,f,m,h=chords[key]
        phrase=i//8
        lilting=phrase in (1,2,4)
        drum=phrase in (2,4)
        s.add(t,root,6.6,-19,'felt' if not lilting else 'bass',.44)
        pattern=(f,m,h,m,f+12,h,m) if i%2==0 else (f,h,m,f+12,h,m,h)
        for j,n in enumerate(pattern):
            if i%8 in (3,7) and j>=4 or i==46 and j>2:continue
            if j==3 and phrase!=3: continue
            lilt=.074 if j%2==0 else 0
            s.add(t+1+j+lilt,n,4.4,-24.6-(j%3)*.85,'lute' if lilting else 'felt',.26+.065*(j%3))
        if lilting:
            s.add(t+4,root+7 if key not in ('D/F','G/B') else f,2.8,-24,'bass',.43)
        if phrase==2:
            tune(s,t,line,-23.5,'flute',.64)
            if i%2: s.add(t+.045,m,6,-26,'bow',.29)
        else:
            j=0
            for pitch,n in zip(line[::2],line[1::2]):
                if pitch:
                    level=-16+.45*(n>1)-(j%2)*1.3-1.2*(phrase==3)-max(0,pitch-72)*.18
                    s.add(t+j+.048*(j%2),pitch,n+3.2,level,'felt',.52+.004*(pitch-59))
                    if drum and j in (0,4):
                        s.add(t+j+.038,pitch-12,n+1.3,-26,'hammer',.68)
                j+=n
            assert j==8
        if phrase in (1,4) and i%2==1:
            for j,n in enumerate([h,m+12,h+12] if i%4==3 else [m,h,m]):
                s.add(t+4+j*1.25,n,1.12,-27.8,'flute',.25)
        if phrase in (3,5) and i%8<6:
            s.add(t+.05,m,7.3,-29,'bow',.7)
        if i%8==3 or i==46:
            for j,n in enumerate([h+12,m+12,f+12]):
                s.add(t+5+j,n,3.5,-28.5-.5*j,'bell',.7-.16*j)
        if drum and i%8!=7:
            for j in [0,4]:s.add(t+j,38,2,-30,'skin',.45)
            for j in [2,6]:s.add(t+j,71,1.3,-34,'block',.78)
            for j in [1,3,5,7]:s.add(t+j+.085,64,.75,-42,'brush',.26)
    s.save('bridge-morning',.31)


def gate():
    # In the fight the five-note opening call fits between two low drum hits.
    # The middle eight drop the drums so the wooden mallet cue stands out.
    changes=('Dm Dm Bb C Dm Bb A Dm '
             'Gm Dm/F C Bb Gm Dm A7 A '
             'Bb F C Dm Bb Gm A A '
             'Dm C Bb Gm Dm Bb A7 Dm').split()
    call=[(62,3,65,1,69,2,67,1,65,1), (67,2,65,2,62,3,0,1),
          (65,2,62,1,65,1,70,3,69,1), (67,3,64,1,60,3,0,1),
          (62,2,65,1,67,1,69,3,62,1), (65,2,70,2,69,2,65,2),
          (64,3,61,1,57,2,61,2), (62,6,0,2)]
    climb=[(67,2,62,2,58,1,62,1,67,2), (69,2,65,2,62,1,65,1,69,2),
           (72,3,67,1,64,2,67,2), (70,2,69,1,67,1,65,2,62,2),
           (58,2,62,2,67,2,70,2), (69,3,65,1,62,2,65,2),
           (64,2,61,2,57,3,0,1), (61,1,64,1,69,2,73,3,0,1)]
    wait=[(74,4,70,3,69,1), (69,4,65,3,0,1), (64,3,67,1,72,3,67,1), (69,6,0,2),
          (70,3,65,1,62,4), (67,3,62,1,58,3,0,1), (61,3,57,1,64,4), (69,6,0,2)]
    end=[call[0],call[3],call[2],climb[4],climb[5],call[5],call[6],call[7]]
    s=Room(258,len(changes),8,1357)
    for i,(name,line) in enumerate(zip(changes,call+climb+wait+end,strict=True)):
        t=i*8
        b,f,m,h=chords[name]
        thin=16<=i<23
        s.add(t,b,7.7,-22,'bow',.4)
        if thin:
            tune(s,t,line,-25,'flute',.66)
            for j,key in enumerate([f,m,h,m]):
                s.add(t+j*2,key,4.1,-24.5-j%2,'felt',.32)
            continue
        for j in [0,3,4,6]:
            s.add(t+j,b if j in (0,4) else f,2.3,-18-(j%4),'bass',.45)
        for j,k in enumerate([m,m,h,m,f,m,h,m]):
            if i%4==3 and j>=5:continue
            s.add(t+j,k,1.5,-22.5-1.2*(j%2),'short',.25)
        s.add(t+.08,h,5.3,-27,'haze',.68)
        for j in ([0,3,4.5,6] if i%4==2 else [0,3,4,7]):
            s.add(t+j,38 if j==0 else 40,2.7,-12 if j%4==0 else -16,'tabor',.44)
        for j in ([2,6,6.5,7.2] if i%4==3 else [2,5.5,6]):
            s.add(t+j,50,1.7,-18 if j in [2,6] else -24,'tabor',.66)
            s.add(t+j,76,1.3,-27,'brush',.59)
        if i%4!=3:
            for j in [1,2.5,5,7.5]:s.add(t+j,60,.9,-32,'brush',.28)
        tune(s,t,line,-19.5,'bow',.65)
        if i%4 not in (1,3) or i>=24:
            tune(s,t,line,-18.8,'horn',.34,-12 if i>=24 else 0)
        if i%4==3:
            s.add(t,b+12,3.55,-17,'horn',.34)
        if i==23 or i>=24 and i%2==0:
            tune(s,t,line,-23,'lute',.27,-12)
        if i in (0,7,15,24,31):
            s.add(t,h+12,5.6,-30,'bell',.76)
    s.save('at-the-gate',.235)


def road():
    # A walking song for innkeepers and caravan stops. The whistled reply
    # slots into the two empty beats at the end of each picked phrase.
    keys=('F C/E Dm Bb F Gm C F F Bb C Dm Gm F C F '
          'Dm Am Bb F Gm Dm Bb C F C/E Dm Bb F Gm C F').split()
    verse=[(0,1,69,1,72,2,69,2,0,2), (67,3,64,1,67,2,0,2),
           (65,2,69,1,72,1,74,3,0,1), (72,2,70,3,65,1,0,2),
           (69,2,65,2,0,1,72,2,69,1), (70,3,67,2,0,3),
           (0,1,64,1,67,3,60,1,64,2), (65,5,0,3)]
    refrain=[(72,2,69,3,70,1,72,2), (74,3,70,1,65,2,0,2),
             (67,1,69,1,72,2,76,3,0,1), (74,3,69,1,65,2,0,2),
             (67,3,70,1,74,2,70,2), (72,2,69,3,65,1,0,2),verse[6],verse[7]]
    crest=[(69,2,62,2,65,1,67,1,69,2),(64,3,60,1,57,3,0,1),
           (58,2,62,1,65,2,70,1,69,2),(65,4,60,3,0,1),
           (67,1,70,1,74,3,70,1,67,2),(65,4,62,4),
           (65,3,70,1,74,3,70,1),(72,3,67,1,64,2,0,2)]
    s=Room(188,len(keys),8,676)
    for i,(key,line) in enumerate(zip(keys,verse+refrain+crest+verse,strict=True)):
        t=i*8
        b,f,m,h=chords[key]
        s.add(t,b,4.3,-19,'bass',.45)
        s.add(t+4,f,3.8,-21,'bass',.48)
        for j,pitch in enumerate((m,h,m,f,h,m)):
            offset=(1,2,3.1,5,6,7.1)[j]
            if j>=4 and i%8==7: continue
            s.add(t+offset,pitch,2.4,-24-(j%3!=1)*1.5,'hammer' if i//8==2 else 'lute',.28)
        tune(s,t,line,-23.5 if 8<=i<16 else -15.8,'flute' if 8<=i<16 else 'lute',.62)
        if (i<8 or i>=24) and i%2:
            for j,pitch in enumerate((h+12,m+12,h+12) if i%8!=7 else (m+12,h+12,m+12)):
                s.add(t+5+j,pitch,.94,-29-j*.6,'flute',.33)
        if 8<=i<24:
            s.add(t+2,m,5.8,-29,'bow',.4)
        if 4<=i<16 or 24<=i<31:
            for j in [0,4]:
                s.add(t+j,45,2.2,-27,'skin',.51)
                s.add(t+j+2,78,.98,-33,'block',.73)
                s.add(t+j+2,80,1.4,-40,'brush',.28)
    s.save('post-road',.22)


def beacon():
    # A slow E minor canon for the abandoned post. The flute answers what
    # the strings played two measures earlier, with a bar of open wind.
    keys=('Em C D Am C Bm D Em '
          'Em7 G6 C9 D Am7 G/B B7 Em '
          'C G/B D Am7 C Bm7 D Em').split()
    low=[(59,4,55,1,52,3),(),(57,4,54,3,0,1),(52,6,0,2),
         (55,3,52,1,59,3,0,1),(54,3,50,3,0,2),(0,2,50,2,54,4),(52,6,0,2)]
    echo=[(55,3,52,1,59,4),(62,4,59,4),(60,4,55,1,52,2,0,1),(54,3,57,1,62,3,0,1),
          (60,3,57,1,55,3,0,1),(59,5,0,3),(54,2,51,2,47,4),(52,6,0,2)]
    s=Room(120,len(keys),8,728)
    for i,(key,line) in enumerate(zip(keys,low+echo+low,strict=True)):
        t=i*8
        b,f,m,h=chords[key]
        s.add(t,b,9.4,-23,'haze',.51)
        s.add(t+.13,m,7.8,-28,'haze',.34)
        s.add(t,f,6.3,-25,'harp',.26)
        for j,n in enumerate([h,m,f+12]):
            if i%4!=3 or not j:s.add(t+2+2*j,n,5,-25-j*2,'felt',.64)
        tune(s,t,line,-24,'bow',.43)
        if 10<=i<16:
            tune(s,t,echo[i-10],-30,'flute',.72,12)
        if i in (0,3,7,8,11,15,19,23):
            s.add(t+4.07,h+12,7,-28,'bell',.33)
            s.add(t+5.6,m+12,6,-31,'bell',.73)
        if 16<=i<23:s.add(t+1.5,b+12,6.2,-24,'lute',.19)
    s.save('cold-beacon',.385)


if __name__=='__main__':
    lib['OUT'].mkdir(parents=True,exist_ok=True)
    pieces={'bridge-morning':bridge, 'at-the-gate':gate, 'post-road':road, 'cold-beacon':beacon}
    for name in sys.argv[1:] or pieces:
        pieces[name]()
        lib['voice'].cache_clear()
