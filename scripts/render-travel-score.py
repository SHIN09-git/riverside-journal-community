"""Original chamber score. Run with Python + numpy and ffmpeg to re-render any Ogg.
Usage: python scripts/render-travel-score.py [one-or-more-track-names]
Times in the score are eighth notes. The delay lines wrap onto the opening bar.
"""
from functools import lru_cache
from pathlib import Path
import sys
import subprocess
import numpy as np

SR = 32000
TAU = np.pi * 2
OUT = Path(__file__).resolve().parents[1] / 'src/client/assets/music'


def envelope(t, attack, release):
    return np.minimum(1., t/attack)*np.minimum(1., (t[-1]-t)/release)


@lru_cache(maxsize=180)
def voice(instrument, key, size, style):
    # Physical attacks are separate from the ringing strings. Three slightly
    # different strikes of each pitch stop the repeated notes phasing together.
    r = np.random.default_rng(700+key*2303+size+971*style)
    t = np.arange(size)/SR
    rng = r.random
    hz = 440 * 2**((key-69+(style-1)*.018)/12)
    a = TAU*t*hz
    s = np.sin
    ex = np.exp
    if instrument in ['flute','bow','haze']:
        depth = dict(flute=.12,bow=.21,haze=.08)[instrument]
        v = a + (depth*s(TAU*(4.8+rng()*.5)*t) * (1-ex(-t*4))) - .5*ex(-t*29)
        breath = (r.normal(0.,1.,size)+r.normal(0.,1.,size)*s(2*v))*.03
        if instrument=='flute':
            f = s(v)+.18*s(2*v+.6)+.07*s(3*v+.1)+.023*s(5*v)+breath*(.42+ex(-t*19))
            amp = (.88+.08*s(10*t)+.05*s(21*t))*(.83+.17*ex(-t*10))
            f *= envelope(t,.064,.142)*amp
        elif instrument=='haze':
            f = (.45*s(.997*v)+.52*s(v*1.002)+.13*s(v*2.005)+.07*s(v*3.01))
            f *= envelope(t,.48,.79)
        else:
            f = np.zeros(size)
            for i,amount in enumerate([.83,.44,.23,.24,.125,.05,.04,.058,.02]):
                f += s((i+1)*v+rng()*2.)*amount
            f = f*.75+.23*s(v*1.004)+breath*.31
            f *= envelope(t,.098,.19)*(.89+.11*s(12*t))
    elif instrument == 'pipe':
        # Closed wood pipes. Each register has a slightly different onset.
        f = .76*s(a)+.19*s(3.0004*a)+.048*s(5*a)+.061*s(a*2.001)
        f += (.17*s(a*2.998-.4)+.066*s(a*.9994))*ex(-t*8)
        breath = r.normal(0.,.017,size)
        f += (breath+np.roll(breath,1))*(.15+ex(-t*24))
        f *= envelope(t,.105,.22)*(.94+.045*s(t*7.9))
    elif instrument == 'bronze':
        f = np.zeros(size)
        for ratio,level,rate in ((.5,.24,1.26),(1,.82,1.77),(1.003,.23,2.14),(1.498,.27,2.8),
                                 (2.406,.24,4.6),(3.77,.12,7.6),(5.16,.08,16)):
            f += s(a*ratio+rng()*.4)*level*ex(-t*rate)
        f *= envelope(t,.006,.2)
    elif instrument == 'reed':
        # Small capped single reed. Slightly hollow attack and a lower
        # register dominated by the third partial.
        reed = a + .125*s(TAU*4.9*t)*(1-ex(-3*t)) - .75*ex(-28*t)
        wind = r.normal(0.,1.,size)
        wind = (wind+np.roll(wind,1)+np.roll(wind,2))*.013
        f = .82*s(reed)+.065*s(2*reed)+.27*s(3*reed+.29)+.087*s(5*reed)+.037*s(7*reed+.5)
        f *= (.91+.09*s(13*t))*(.79+.21*ex(-5*t))
        f = (f + wind*(.23+ex(-17*t)))*envelope(t,.046,.11)
    elif instrument == 'horn':
        rasp = .67 + .36*ex(-t*7)
        phase = a - 1.3*(1-ex(-t*55)) + .043*s(TAU*5*t)
        f = np.zeros(size)
        for n,w in enumerate([.78,.69,.42,.29,.18,.07,.036,.044],1):
            f += w*(s(phase*n)+.26*s(phase*n*1.003+.37))*rasp**(n-1)
        f = .65*np.tanh(f)*envelope(t,.041,.094)
    elif instrument == 'felt':
        # A felt hammer, two slightly detuned strings and a quiet soundboard.
        # Shorter treble strings go sharp above the first partial.
        stiff = .000145 + .00031 * ((key-54)/24)**2
        ring = .94 * 2**((key-60)/45)
        f = np.zeros(size)
        for n,weight in enumerate([.96,.56,.43,.24,.14,.13,.072,.019,.044,.039,.02,.015],1):
            partial = n*np.sqrt(1+stiff*(n*n-1))
            if partial*hz>SR*.41:
                break
            phase = a*partial + rng()*.46 + .031*partial*(1.-ex(-t*37))
            twin = phase + a*partial*(.0012 + style*.00018)
            bend = .6*s(phase) + .4*s(twin)
            # High harmonics die away soon after the initial strike.
            decay = (.66*ex(-t*ring*(1.1+.51*n)) + .34*ex(-t*ring*(.67+.12*n)))
            f += bend*weight*(decay + (.91+.024*n)*ex(-t*(24+1.4*n)))
        felt = r.normal(0.,1.,size)
        for _ in range(4):
            felt = .5*(felt + np.roll(felt,1))
        f += .29*felt*ex(-t*126) + .105*s(TAU*111*t)*ex(-t*32)
        f *= envelope(t,.0039,.19)
    elif instrument in ['lute','harp','bass','hammer','bell','short']:
        weights,rate = {
            'lute': ([.92,.47,.26,.07,.135,.04,.012,.06],2.85),
            'harp': ([1.,.33,.13,.07,.012,.017],1.8),
            'short':([.72,.42,.33,.16,.07,.036],6.2),
            'bass': ([.95,.53,.19,.12,.03,.05],1.72),
            'hammer':([.81,.48,.11,.09,.065,.041],2.52),
            'bell':([.84,.31,.18,.11,.032],1.41)
        }[instrument]
        f = np.zeros(size)
        for i,w in enumerate(weights):
            overtone = [1.,2.005,2.99,4.19,5.40][i] if instrument=='bell' else (i+1)*(1+.000036*i**2)
            if overtone*hz > SR*.38:
                continue
            angle = a*overtone+.065*ex(-t*25)*overtone
            ring = s(angle+rng()*.3)
            if instrument in ['lute','hammer','bell']:
                ring = ring*.68+s(angle*(1.0019+rng()*.002)+.27)*.32
            f += w*ring*ex(-t*rate*(1+.17*i))
        f += r.normal(0.,.15,size)*ex(-t*175)
        f *= envelope(t,.002 if instrument in ['bell','hammer'] else .006,.12)
    else:
        noise = r.normal(0.,.65,size)
        if instrument=='tabor':
            phase = a + 2.15*(1-ex(-t*97))
            f = (.9*s(phase)+.45*s(1.52*phase+.18)+.24*s(2.31*phase))*ex(-t*7.3)
            wire = noise + .22*np.roll(noise,3) - .4*np.roll(noise,6)
            f += wire*(.19*ex(-t*24) + .57*ex(-t*107))
        elif instrument=='skin':
            f = (s(TAU*hz*t+4.1*(1-ex(-t*78)))+.19*s(2.14*a)+.15*s(3.62*a))*ex(-t*11)+noise*ex(-t*69)*.46
        elif instrument=='block':
            f = (s(a)+.52*s(1.46*a)+.29*s(2.67*a)+noise*.69)*ex(-t*36)
        else:
            f = (noise-np.roll(noise,1))*ex(-t*27)
        f *= envelope(t,.001,.045)
    return f.astype(np.float32)


class Room:
    def __init__(self, tempo, count, beats, seed):
        self.b = 60/tempo
        self.n = round(beats*self.b*count*SR)
        self.rng = np.random.default_rng(seed)
        self.track = np.zeros((self.n,2),np.float32)
        self.beats = beats

    def add(self, at, key, ticks, db, kind, pan=.5):
        if key is None:
            return
        rand=self.rng
        length = max(.07,ticks*self.b)
        tone=voice(kind,key,round(length*SR),int(rand.integers(3)))
        start = round((at*self.b+rand.uniform(-.009,.009))*SR)%self.n
        volume = 10**(db/20)*rand.uniform(.94,1.05)
        data = tone[:,None] * (np.sqrt([1-pan,pan])*volume).astype(np.float32)
        end=start+len(tone)
        if end>self.n:
            n=self.n-start
            self.track[start:] += data[:n]
            self.track[:end-self.n] += data[n:]
        else:
            self.track[start:end] += data

    def save(self,name,space=.14):
        song=self.track
        # Sparse early reflections plus a diffuse late tail, convolved circularly.
        mix=song.copy()
        for ch in range(2):
            ir=np.zeros(self.n)
            for dt,level in [(.047,.52),(.083,.44),(.132,.25),(.196,.14)]:
                ir[round(SR*(dt+ch*.007))]=level
            t=np.arange(round(SR*1.9))/SR
            tail=self.rng.normal(0.,1.,len(t))*np.minimum(t/.092,1)*np.exp(-4.1*t)
            for k in range(3):
                tail=(tail+np.roll(tail,1))*.5
            ir[:len(t)] += tail/np.linalg.norm(tail)*1.08
            wet = np.fft.irfft(np.fft.rfft(song[:,1-ch])*np.fft.rfft(ir),n=self.n)
            mix[:,ch] += space*wet
        mix = np.tanh(mix*1.35)
        mix -= mix.mean(axis=0)
        # A single static gain preserves the envelope and the cross-loop tail.
        rms=np.mean(mix**2)**.5
        mix *= min(.091/rms,.824/np.abs(mix).max())
        raw=mix.astype('<f4').tobytes()
        pipe=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','pipe:0',
              '-c:a','libvorbis','-q:a','4','-map_metadata','-1',str(OUT/(name+'.ogg'))]
        subprocess.run(pipe,input=raw,check=True)
        print('%s  %.2fs  peak %.3f  rms %.3f' %(name,self.n/SR,np.abs(mix).max(),np.mean(mix**2)**.5),flush=True)


# bass, fifth, third or suspension, upper voice
chords={
 'G':(43,50,59,62),'G6':(43,50,59,64),'C':(36,48,55,64),'C9':(36,48,55,62),
 'D':(38,50,57,66),'D7':(38,48,57,66),'Ds':(38,50,55,62),'Dm':(38,50,57,65),
 'Em':(40,52,59,67),'Em9':(40,47,55,66),'Bm':(35,47,54,62),'B':(35,47,54,63),
 'Am':(45,52,60,64),'A':(45,52,57,61),'As':(45,52,57,62),'F':(41,48,57,65),
 'Bb':(34,46,53,62),'F6':(41,48,57,62),'E':(40,47,56,64),'D9':(38,45,52,66),
 'Gm':(43,50,58,62),'D/F':(42,50,57,62),'C/E':(40,48,55,64)
}

# Explicit melody in pairs of (pitch,eighths). Rests are 0.
def tune(s,start,motif,db,kind,pan=.59,shift=0):
    t=start
    for i in range(0,len(motif),2):
        k,n=motif[i:i+2]
        if k:
            s.add(t,k+shift,n*(.91 if kind=='flute' else .96)+(1.8 if kind in ('bell','hammer','harp') else .18),
                  db-.9*(n<2),kind,pan)
        t+=n
    assert t-start<=s.beats+.01


def lanterns():
    # D major, a 6/8 lantern dance. The instrumental break turns toward B minor.
    sequence='D A Bm G D/F Em As A D G Bm Em G D/F A D Bm D G A Bm Em As A D A Bm G D/F Em A D'.split()
    head=[(0,1,69,1,74,1,78,2,76,1),(73,2,71,1,69,2,64,1),(66,1,71,2,74,2,76,1),(79,2,78,1,74,3),
          (78,2,74,1,69,1,71,2),(76,3,74,1,71,1,67,1),(69,2,74,1,76,2,74,1),(73,4,0,2)]
    turn=[(69,1,74,1,78,1,81,2,78,1),(79,3,74,1,71,2),(78,2,76,1,74,2,71,1),(76,4,0,1,78,1),
          (79,2,74,1,71,2,67,1),(69,1,74,2,78,2,74,1),(76,2,73,1,71,1,69,2),(74,4,0,2)]
    middle=[(71,3,69,1,66,2),(69,2,74,1,78,3),(67,2,71,1,74,2,71,1),(76,4,73,2),
            (74,2,71,1,66,2,64,1),(67,3,71,3),(69,1,71,1,74,1,76,2,74,1),(73,1,69,2,0,3)]
    s=Room(222,len(sequence),6,733)
    for bar,c in enumerate(sequence):
        t=bar*6;b,f,a,h=chords[c];part=bar//8
        s.add(t,b,4,-16,'bass',.48)
        if bar%8!=7:s.add(t+3,f,3.2,-20,'bass',.48)
        for at,pitch in [(0,f),(1,a),(2,h),(3,f+12),(4,a),(5,h)]:
            if at==5 and bar%2:continue
            s.add(t+at,pitch,3,-24 if at%3 else -21,'lute',.26)
        if part in (1,3):
            for at in [1.9,4.93]:
                s.add(t+at,a,1.5,-24,'short',.76);s.add(t+at+.045,h,1.7,-25,'short',.75)
        if part==2 or bar%8==6:
            s.add(t,a,6.5,-25,'bow',.32)
        if bar not in (0,1,15,23,31):
            s.add(t,42,2,-20,'skin',.46);s.add(t+3,48,2,-23,'skin',.54)
            for j in [1,2,4,5]:s.add(t+j,76,.53,-35,'brush',.72)
        phrase=[head,turn,middle,turn][part][bar%8]
        tune(s,t,phrase,-19 if part!=2 else -18,'flute' if part!=2 else 'hammer')
        if part==3 or bar%8 in (3,7):
            tune(s,t,phrase,-28,'harp',.32,-12)
        if bar%4==3:
            s.add(t+4,h+12,5,-26,'bell',.78)
    s.save('paper-lanterns',.19)


def moon(wood=False):
    # The four notes G–E–E–E are the little shepherd's quiet route.
    seq='G6 D/F Em C9 G Am Ds D C Em Am Bm C G D G'.split()
    a=[(67,2,76,1,76,2,76,1),(74,4,0,1,69,1),(71,2,67,1,64,3),(0,3,64,1,67,2),
       (71,3,74,2,71,1),(72,3,69,2,67,1),(69,2,74,1,79,3),(78,3,74,1,0,2)]
    b=[(76,2,79,2,76,2),(71,4,69,2),(72,2,76,2,72,2),(71,3,66,3),
       (67,1,72,2,76,2,74,1),(71,3,67,2,64,1),(66,2,69,1,74,3),(67,4,0,2)]
    ferns=[(71,1,69,1,67,1,62,2,67,1),(69,2,66,1,62,3),(64,2,67,1,71,2,74,1),(76,4,0,2),
           (74,1,71,1,69,1,67,2,62,1),(64,3,69,2,72,1),(74,3,79,2,74,1),(78,3,69,2,0,1)]
    s=Room(187 if wood else 152,32,6,321 if wood else 294)
    for bar,c in enumerate(seq*2):
        t=bar*6;root,f,mid,top=chords[c];part=bar//8
        s.add(t,root,6.7,-19 if wood else -21,'bass' if wood else 'bow',.46)
        if bar%4!=3:
            s.add(t+.07,f,7.7,-23,'haze',.66)
            s.add(t+.17,top,7.4,-25,'haze',.38)
        for j,pitch in enumerate([f,mid,top,mid+12,top,mid]):
            if not wood and (j in (1,4) or (bar%3==2 and j>2)):continue
            s.add(t+j,pitch,3.7,-22-(j%3),'lute' if wood else 'harp',.29+.057*j)
        phrase=([ferns,b,a,ferns] if wood else [a,b,b,a])[part][bar%8]
        if part==2:
            tune(s,t,phrase,-23,'bow',.27,-12)
            if bar%2:
                s.add(t+2,mid+12,5,-22,'bell',.69)
                s.add(t+4,top+12,4,-25,'bell',.67)
        elif wood and part in (0,3):
            tune(s,t,phrase,-18,'harp',.68)
            if part==3:
                s.add(t,mid,5.3,-23,'flute',.47)
        elif not wood and (bar<4 or bar>29):
            tune(s,t,phrase,-22,'bell',.61)
        else:
            tune(s,t,phrase,-19.5,'flute',.65)
            if bar%4==2:s.add(t+3,mid+12,5,-25,'harp',.37)
        if wood and bar%2==1:
            for at in [1,3,5]:s.add(t+at,61,.7,-34,'block',.20)
    s.save('fern-letter' if wood else 'moonbell-vale',.21 if wood else .37)


def cavern():
    seq='Em9 C9 Am Em Bm C9 Ds D Em9 D/F C Am Em C9 Bm B'.split()
    notes=[(0,2,71,2,66,3,0,1),(67,5,0,3),(64,3,60,1,59,4),(0,4,59,2,64,2),
           (66,4,62,2,59,2),(60,6,0,2),(55,2,62,3,67,2,0,1),(66,4,0,4)]
    s=Room(112,16,8,825)
    for bar,c in enumerate(seq):
        t=8*bar;root,f,m,h=chords[c]
        s.add(t,root,8.6,-19,'haze',.48);s.add(t+.09,f,9.8,-24,'haze',.48)
        for offset,pitch in [(0,root+12),(1.5,m),(4,h),(6.5,f+12)]:
            s.add(t+offset,pitch,5.4,-26 if offset else -20,'harp',.22+offset*.07)
        if bar<8:tune(s,t,notes[bar],-21,'flute',.66)
        else:
            line=[(71,3,66,1,67,3,0,1),(69,5,0,3),(67,2,64,2,60,4),(64,5,0,3),
                  (59,2,64,1,67,1,71,4),(72,2,67,2,64,3,0,1),(66,6,0,2),(63,4,0,4)][bar-8]
            tune(s,t,line,-23,'bow',.41)
        if bar%4 in (1,3):
            s.add(t+2,h+12,7,-23,'bell',.78);s.add(t+3.5,m+12,8,-26,'bell',.23)
    s.save('crystal-well',.48)


def gallop():
    seq='Dm Dm Bb C Dm F G A Dm C Bb F Gm Dm As A'.split()
    line=[(62,2,65,1,69,2,67,1),(65,2,62,1,57,3),(58,2,62,1,65,2,67,1),(67,3,64,2,0,1),
          (65,2,69,1,74,3),(72,2,69,1,65,2,64,1),(67,1,69,1,71,1,74,2,71,1),(69,3,61,2,0,1),
          (74,3,69,2,65,1),(72,4,67,2),(70,2,65,1,62,2,65,1),(69,3,72,2,69,1),
          (67,3,70,2,67,1),(65,3,62,3),(64,1,69,1,74,1,76,2,74,1),(73,3,69,2,0,1)]
    s=Room(264,32,6,460)
    for bar,c in enumerate(seq*2):
        t=bar*6;root,f,m,h=chords[c]
        for pos,pitch in [(0,root),(2,root+12),(3,f),(5,root+12)]:
            s.add(t+pos,pitch,2.3,-16 if pos in [0,3] else -21,'bass',.44)
        for pos,pitch in enumerate([m,h,m,h,m,f+12]):
            s.add(t+pos,pitch,1.6,-22,'short',.24)
        for pos,key,db in [(0,39,-12),(2.5,50,-18),(3,43,-13),(5,48,-16)]:
            s.add(t+pos,key,2,db,'skin',.54)
        for pos in [1,2,4,5]:
            s.add(t+pos,58,.7,-27,'brush',.68)
        if bar%4!=3:
            s.add(t+3,69,.65,-24,'block',.32)
        if bar%4==3:
            s.add(t+4,56,.6,-25,'block',.68);s.add(t+5,63,.6,-23,'block',.64)
        tune(s,t,line[bar%16],-17,'bow',.6)
        if bar>15:
            tune(s,t,line[bar%16],-24,'flute',.72)
        elif bar%4 not in (1,3):
            s.add(t,m,5,-22,'bow',.34)
    s.save('running-hooves',.15)


def wheel():
    seq='C G Am Em F C Dm G C G Am Em F C G C'.split()
    line=[(64,2,67,1,69,1,72,3,0,1),(71,2,67,2,62,2,67,2),(69,3,72,1,76,2,72,2),(71,4,0,4),
          (69,2,65,2,60,2,65,2),(67,2,72,2,76,2,72,2),(74,2,69,2,65,1,69,1,72,2),(71,3,67,1,62,4),
          (64,1,67,1,72,2,76,2,72,2),(74,2,71,2,67,3,0,1),(72,2,69,1,72,1,76,2,79,2),(76,2,71,2,67,4),
          (65,2,69,2,72,3,0,1),(76,2,72,2,67,2,64,2),(62,1,67,1,71,2,74,2,71,2),(72,5,0,3)]
    s=Room(172,32,8,800)
    for bar,c in enumerate(seq*2):
        t=bar*8;b,f,m,h=chords[c]
        for j,pitch in [(0,b),(4,f)]:s.add(t+j,pitch,3.4,-18,'bass',.44)
        for j,pitch in enumerate([f,m,h,m,f+12,m,h,m]):
            s.add(t+j,pitch,2.6,-23-(j%2),'lute',.27)
        if bar%4!=3:
            for j in [0,3,4,7]:
                s.add(t+j,64+j%3,.6,-26,'block',.17)
        tune(s,t,line[bar%16],-19,'flute' if bar//8 in (1,3) else 'hammer',.68)
        if bar>=16:s.add(t,m,7.6,-23,'bow',.43)
    s.save('mill-turns',.18)


def hearth():
    # A little waltz at the inn. Leave the third beat of each answer
    # empty for the tail of the harp. Bring the tune home an octave lower.
    harmony='G6 D/F Em9 C9 G Bm Am Ds G6 D/F Em C G Am D7 G Em Bm C9 G Am G6 D7 G'.split()
    song=[
        (0,1,67,2,69,1,71,2),(74,3,69,2,0,1),(71,1,69,1,67,1,66,2,64,1),(62,4,0,2),
        (62,1,67,2,71,3),(69,2,66,1,62,2,0,1),(64,1,67,2,69,1,72,2),(69,3,67,1,66,2),
        (67,2,69,1,71,2,74,1),(74,3,69,1,71,2),(71,2,67,1,64,3),(67,2,64,1,60,2,0,1),
        (59,1,62,1,67,1,71,2,69,1),(72,3,69,2,64,1),(66,2,67,1,69,3),(67,4,0,2),
        (71,2,76,1,79,3),(78,2,74,1,71,2,0,1),(76,1,74,1,72,1,67,2,64,1),(62,4,0,2),
        (64,2,67,1,72,3),(71,2,67,1,64,2,0,1),(66,2,62,1,69,2,66,1),(67,4,0,2)]
    s=Room(132,24,6,1441)
    for i,c in enumerate(harmony):
        start=i*6;b,f,m,h=chords[c]
        s.add(start,b,4.2,-21,'bass',.47)
        for k,pitch in enumerate([f,m,h,m,f+12,m]):
            if k==5 and i%2:continue
            s.add(start+k*.98+.08,pitch,3.6,-24-(k%2)*1.6,'lute',.28)
        if i%4 in [0,2]:s.add(start+.13,m,9.5,-25,'haze',.6)
        if 8<=i<16 or 20<=i:
            tune(s,start,song[i],-20,'bow',.61,-12)
            s.add(start+3.05,h+12,2.7,-28,'harp',.36)
        else:
            tune(s,start,song[i],-16.5,'harp',.67)
        if i in (3,11,15,23):
            s.add(start+4.04,f+12,4.5,-29,'bell',.25)
            s.add(start+5.09,m+12,4,-32,'bell',.21)
    s.save('wait-by-the-fire',.158)


def snowclock():
    # The bird tries the same three steps backwards, then finds its way
    # forward in the viol. The last bar leaves its answer to the loop.
    changes=('Em9 Bm C9 G6 Am Em D/F B '
             'Em Bm C9 G Am D7 G6 B '
             'C G Bm Em Am G D9 B '
             'Em9 Bm C9 G6 Am Em B Em').split()
    steps=[
        (76,1,74,1,71,1,0,1,67,2),(66,3,0,1,71,1,74,1),(76,2,79,1,74,2,71,1),(67,3,0,3),
        (69,1,72,1,76,1,79,2,76,1),(74,1,71,2,67,3),(66,2,69,1,74,2,76,1),(75,3,0,2,71,1),
        (67,1,71,1,76,1,78,2,79,1),(78,3,74,1,71,2),(72,1,76,2,79,2,76,1),(74,3,71,3),
        (72,2,71,1,69,2,67,1),(66,1,69,2,72,1,74,2),(71,3,69,1,67,2),(71,3,0,3)]
    window=[
        (64,3,67,2,69,1),(71,4,67,2),(66,3,62,1,66,2),(67,2,69,1,71,2,0,1),
        (72,3,76,2,72,1),(71,3,67,2,64,1),(66,2,69,1,74,3),(75,3,71,2,0,1),
        (67,1,71,1,76,1,0,1,79,2),(78,3,74,2,71,1),(72,2,76,1,79,2,76,1),(74,3,0,3),
        (72,2,76,1,81,2,79,1),(76,2,74,1,71,2,67,1),(66,1,71,2,75,3),(76,3,0,3)]
    s=Room(176,32,6,1399)
    for i,c in enumerate(changes):
        start=i*6;b,f,m,h=chords[c]
        home=16<=i<24
        s.add(start,b,4.3,-20,'bass',.47)
        for j,p in enumerate([f,m,h,m+12,h,m]):
            if j==5 and i%2 or j==3 and i%4==3:continue
            s.add(start+j+.02,p,2.25,-26-(j%3),'short' if not home else 'harp',.26)
        if i%2==0:s.add(start+.07,m,9.6,-26,'haze',.51)
        if i%4!=3 and not home:
            for j,p in [(0,74),(2,71),(3,76)]:
                s.add(start+j+.06,p,.32,-34 if j==2 else -32,'block',.37 if j<3 else .67)
        if home:
            tune(s,start,window[i-16],-19.6,'bow',.59)
            s.add(start+1.03,m+24,4,-31,'bell',.23)
            s.add(start+4.04,h+12,3.5,-29,'bell',.73)
        else:
            phrase=(steps+window)[i]
            tune(s,start,phrase,-19.5 if i<8 else -18,'bell' if i<8 else 'hammer',.62)
            if 8<=i<16 or i>=24:
                s.add(start+.09,h,5.9,-25,'bow',.4)
        if i in [3,7,15,27,31]:
            for k,p in enumerate([h,m,f] if i<=15 else [f,m,h]):
                s.add(start+3.07+k,p+12,3.5,-28-k,'harp',.35)
    s.save('snow-clock',.214)


def windwell():
    # D Dorian. A camel's two short steps and long step, in 7/8.
    # First the caravan, then a reed on the opposite shore, then both.
    walk='Dm C G Dm F C G As Dm Am G C F Em G Dm F G Am Em Dm C G Dm'.split()
    lead=[
      (62,2,65,1,67,1,69,2,0,1),(67,2,64,2,60,2,62,1),(59,1,62,1,67,2,71,2,69,1),(65,1,64,1,62,3,0,2),
      (65,2,69,2,72,2,74,1),(76,2,72,1,69,1,67,2,64,1),(62,1,64,1,67,2,71,2,67,1),(69,3,0,2,57,1,60,1),
      (62,4,69,2,67,1),(64,2,60,2,64,3),(67,2,71,1,69,1,67,2,62,1),(64,3,60,1,0,3),
      (69,2,72,2,77,2,76,1),(71,1,67,3,64,2,62,1),(59,2,62,1,67,1,69,2,67,1),(65,2,64,1,62,1,0,3),
      (65,1,69,1,72,2,74,3),(71,2,67,1,62,1,67,2,71,1),(69,2,72,2,76,2,72,1),(71,3,67,1,64,2,0,1),
      (62,2,65,1,67,1,69,2,0,1),(67,2,64,2,60,2,62,1),(59,1,62,1,67,2,71,2,69,1),(65,1,64,1,62,3,0,2)]
    s=Room(168,len(walk),7,7311)
    for i,key in enumerate(walk):
        t=i*7
        b,f,m,h=chords[key]
        s.add(t,b,6.75,-21.8,'bass',.51)
        if i%2==0:s.add(t,50,12.5,-28,'haze',.36)
        if i not in (3,7,11,15,23):
            for n,pitch in ((0,f),(1,h),(2,m),(3,f),(4,h),(6,m)):
                s.add(t+n+.04,pitch,2.4,-24.8 if n%2 else -22.7,'harp' if 8<=i<16 else 'short',.28)
            if i<8 or i>=16:
                for off in (1.48,3.52,5.5,6.53):
                    s.add(t+off,54,.33,-36.4 if off<6 else -32,'seeds',.73)
                s.add(t,46,.96,-18.5,'tabor',.50)
                s.add(t+4,49,.69,-21.2,'skin',.61)
                if i%2:s.add(t+6,71,.24,-32,'block',.26)
        if 8<=i<20:
            tune(s,t,lead[i],-21.6,'flute',.62)
            if 16<=i:tune(s,t,lead[i],-24.8,'lute',.36,-12)
        else:
            tune(s,t,lead[i],-15.1,'lute',.63)
        if i in (3,7,11,15,19,23):
            for n,note in enumerate([81,79,74] if i%8==7 else [74,76,81]):
                s.add(t+4+n,note,3.8,-31,'hammer',.36+n*.15)
    s.save('wind-well',.223)


def riverlights():
    # The three notes of the paper boats (D, F#, A) drift back in reverse
    # order. Measures 9–16 pass the answer to the cello on the far bank.
    progression='D D/F G6 A Bm G Em A D/F G D A Bm G6 Em As G A D/F Bm Em A D D'.split()
    song=[
        (62,2,66,1,69,2,0,1),(69,2,71,1,69,2,66,1),(67,3,62,2,64,1),(64,3,0,2,61,1),
        (62,1,66,2,71,3),(69,1,67,2,66,2,62,1),(64,2,66,1,67,1,69,1,71,1),(69,4,0,2),
        (74,3,69,2,66,1),(67,2,69,1,71,2,0,1),(69,2,66,1,62,3),(61,2,59,1,57,2,0,1),
        (59,2,62,1,66,2,69,1),(67,2,62,1,64,2,67,1),(71,2,69,1,67,2,64,1),(62,2,64,1,69,2,0,1),
        (71,2,74,1,79,2,78,1),(76,1,74,1,73,1,69,3),(69,2,66,1,62,2,57,1),(59,2,62,1,66,3),
        (67,2,71,1,76,2,71,1),(69,2,67,1,64,2,61,1),(62,3,66,2,69,1),(74,4,0,2)]
    s=Room(156,len(song),6,5537)
    for i,key in enumerate(progression):
        base=i*6
        b,f,m,h=chords[key]
        s.add(base,b,5.9,-22,'bass',.48)
        for j,pitch in enumerate([f,m,h,f+12,h,m]):
            if i in (3,7,11,15,23) and j>=3: continue
            s.add(base+.03+j,pitch,3.8,-24.5-(j%3)*1.2,'harp',.27)
        if i%2==0:s.add(base,m,9,-28,'haze',.64)
        if 8<=i<16:
            tune(s,base,song[i],-19.4,'bow',.58,-12)
            if i%2:s.add(base+3,h+12,3.1,-27,'flute',.21)
        elif 16<=i<22:
            tune(s,base,song[i],-21.8,'flute',.62)
            s.add(base+.05,h-12,5.8,-25.5,'bow',.43)
        else:
            tune(s,base,song[i],-15.5,'lute',.64)
        if i in (3,7,15,23):
            for off,pitch in enumerate((81,78,74) if i in (7,23) else (76,73,69)):
                s.add(base+3+off,pitch,3.2,-32.5,'bell',.37+off*.13)
    s.save('three-lanterns',.28)


def postmark():
    # Four rising notes on a letter, first heard deep in the clarinet.
    # The lilt is a sixteenth late on beats two and four. At the end of
    # the phrases the postmark and seal make a little woodblock duet.
    walk='D G6 Bm As D G6 Em A D G6 Bm A G D/F Em A Bm G6 D A Em9 Bm G A D G6 Bm As G6 D/F Em A'.split()
    s=Room(128,len(walk),4,48228)
    lead=[
      (57,1,62,1,64,1,66,1),(67,1.5,66,.5,64,1,62,1),(59,1,62,1,66,1,69,1),(64,2,62,1,0,1),
      (57,1,62,1,64,1,66,1),(71,2,69,1,67,1),(64,1,62,1,59,1,55,1),(57,2.5,0,1.5),
      (66,1.5,64,.5,62,1,57,1),(59,2,62,1,64,1),(66,1,69,1,71,1,66,1),(64,2,61,1,0,1),
      (67,1,66,1,64,1,62,1),(57,2,54,1,57,1),(59,1.5,62,.5,64,1,66,1),(64,3,0,1),
      (59,2,66,1,71,1),(69,1,67,1,62,1,64,1),(66,1.5,64,.5,62,1,57,1),(64,2,0,1,61,1),
      (59,2,62,1,64,1),(66,1,62,1,59,2),(55,1,59,1,62,1,67,1),(69,2.5,0,1.5),
      (57,1,62,1,64,1,66,1),(67,1.5,66,.5,64,1,62,1),(59,1,62,1,66,1,69,1),(64,3,0,1),
      (67,1,71,1,69,1,67,1),(66,2,62,1,57,1),(59,1,62,1,64,1,67,1),(64,2,61,1,0,1)]
    for i,key in enumerate(walk):
        t=i*4
        b,f,m,h=chords[key]
        s.add(t,b,2.98,-21,'bass',.51)
        s.add(t+2,f,1.6,-24,'short',.53)
        if 16<=i<24:
            tune(s,t,lead[i],-17,'felt',.36,12)
            s.add(t,m,4.2,-27,'bow',.64)
            s.add(t+1.08,h,3,-24,'harp',.75)
        else:
            tune(s,t,lead[i],-18.5,'reed',.58)
            for off in (1.08,3.04):
                if off>2 and i%4==3: continue
                for k in (m,h):s.add(t+off,k,.88,-25,'short',.28)
            if 8<=i<12 or i>=24:
                s.add(t+.05,lead[i][0]+12,2.7,-26,'hammer',.74)
            if i%4 in (1,3):
                s.add(t+2.51,65,.49,-26,'block',.31)
                s.add(t+3.15,72,.42,-26.5,'block',.64)
                s.add(t+3.1,h+12,2.2,-27,'bell',.7)
        if i>=8 and i<16 or i>=24:
            s.add(t+.54,58,.41,-37,'seeds',.68)
            s.add(t+2.46,63,.36,-38,'seeds',.35)
    s.save('low-tide-post',.148)


def kite():
    # A 6/8 air for the hand holding the spool. The rising four notes of
    # the letter move up a fourth, then pass from flute to plucked strings.
    walk='G C9 G D Em9 C G6 D G C G6 Bm C9 D G G6 Em9 Bm C G Am Em C D G C9 G D7 Em Am D G'.split()
    s=Room(202,len(walk),6,53191)
    lead=[
      (62,1,67,1,69,1,71,2,74,1),(76,2,74,1,72,1,71,1,67,1),(69,1,71,1,74,1,79,2,78,1),(74,3,0,2,69,1),
      (71,2,69,1,67,2,64,1),(60,1,64,1,67,1,72,2,71,1),(69,1,67,2,64,1,62,2),(66,3,0,3),
      (62,1,67,1,69,1,71,2,74,1),(76,2,74,1,72,1,71,1,67,1),(79,2,76,1,74,2,71,1),(78,3,74,2,0,1),
      (76,2,74,1,72,2,67,1),(69,2,71,1,74,2,66,1),(67,4,69,1,71,1),(67,2,0,4),
      (64,3,67,1,71,1,76,1),(78,2,74,1,71,2,69,1),(67,1,64,1,60,1,64,2,67,1),(62,4,0,2),
      (69,2,72,1,76,2,72,1),(71,2,69,1,67,3),(60,1,64,1,67,1,72,2,76,1),(74,4,69,2),
      (62,1,67,1,69,1,71,2,74,1),(76,2,74,1,72,1,71,1,67,1),(69,1,71,1,74,1,79,2,78,1),(74,2,72,1,69,3),
      (71,2,69,1,67,1,64,1,62,1),(60,1,64,1,69,1,72,2,71,1),(69,3,66,1,62,2),(67,4,0,2)]
    for i,key in enumerate(walk):
        t=i*6;b,f,m,h=chords[key]
        high=16<=i<24
        s.add(t,b,4.5,-22 if high else -20.5,'bass',.52)
        if i%2==0:s.add(t,m,7.75,-29,'haze',.71)
        for j,note in enumerate([f,m,h,f,h,m] if i%2==0 else [f,h,m,f,m,h]):
            if i in (7,15,31) and j>2: continue
            s.add(t+j,note,2.18,-25+(j==0 or j==3),'lute' if not high else 'harp',.29)
        tune(s,t,lead[i],-16.8 if high else -20.1,'hammer' if high else 'flute',.57)
        if high:
            s.add(t+.05,f+12,4.5,-27,'bow',.4)
        elif i>7 and i%4!=3:
            tune(s,t,lead[i],-23,'lute',.69,-12)
        if i in (3,7,15,23,31):
            for n,note in enumerate([h,m,f]):
                s.add(t+3.0+n*.91,note+12,2.4,-27,'bell',.72-n*.13)
        if not high and i%8!=7:
            s.add(t,42,1.12,-20,'skin',.52)
            for off in [1.95,3.45,4.54,5.48]:s.add(t+off,52,.4,-37.4,'seeds',.8)
            if i%4==2:s.add(t+3,51,.89,-24,'skin',.68)
    s.save('paper-sails',.201)


def landfall():
    # In the mist the bright motif is heard in the relative minor.
    # Leave the horns to the player's hands. A held viola and two soft
    # piano notes take the space once occupied by the reel.
    walk='Em9 C G6 Ds Em C Am B Em9 Bm C G Am Em9 C Ds G6 D/F Em C9 Am Em9 B Em'.split()
    s=Room(132,len(walk),6,9251)
    lead=[
      (59,1,64,2,66,1,67,2),(64,3,60,2,0,1),(59,1,62,1,64,1,67,3),(69,3,0,3),
      (71,2,67,1,64,3),(67,3,64,2,62,1),(60,1,59,1,57,2,52,2),(54,4,0,2),
      (59,1,64,2,66,1,67,2),(66,2,62,2,59,2),(60,3,64,1,67,2),(62,4,0,2),
      (57,2,59,1,60,2,64,1),(66,2,67,1,71,3),(72,2,71,1,67,2,64,1),(62,3,0,3),
      (62,1,67,2,69,1,71,2),(69,3,66,2,62,1),(64,2,67,1,71,2,67,1),(64,4,0,2),
      (60,2,59,1,57,2,52,1),(55,2,59,1,64,3),(63,2,59,2,54,2),(52,4,0,2)]
    for i,key in enumerate(walk):
        t=i*6;b,f,m,h=chords[key]
        s.add(t,b,6.7,-25,'bow',.46)
        s.add(t+.1,m,7.2,-25.5,'haze',.31)
        if i%2==0:s.add(t,h,9,-29.5,'haze',.66)
        for off,n in ((0,f),(3,m),(4,h)):
            if off==4 and i%4==3:continue
            s.add(t+off,n,4.7,-24 if off==0 else -27,'harp',.36)
        if 8<=i<16:
            tune(s,t,lead[i],-22.6,'reed',.58)
        else:
            tune(s,t,lead[i],-17.7,'felt',.56)
        if i%4==3:
            s.add(t+2.85,h+12,4,-29,'bell',.28)
            s.add(t+4.0,m+12,4,-28,'felt',.71)
        if i in (0,8,16):s.add(t+.07,h+12,4.3,-31,'bell',.72)
        if 16<=i<20:s.add(t+2,h,3.7,-26,'flute',.61)
    s.save('home-in-fog',.27)


def greenhouse():
    # Drop on a pane, a second drop further down. The high and low hands
    # answer one another on the other side of the bar. No time pressure.
    walk=('F6 C/E Dm Am Bb F Gm C9 F C/E Dm Am Bb Gm C9 C '
          'Dm Am Bb F Gm Dm Bb C9 F6 Am Bb C9 Gm Dm C F6').split()
    s=Room(157,len(walk),6,24042)
    melody=[
        (0,1,69,1,72,2,74,1,72,1),(67,2,64,2,0,1,67,1),
        (69,3,65,1,64,1,62,1),(60,2,64,1,0,3),
        (0,1,65,1,70,2,72,1,74,1),(72,2,69,1,65,3),
        (67,1,69,1,70,2,62,2),(64,2,67,2,0,2),
        (0,1,69,1,72,2,74,1,72,1),(67,2,64,1,67,2,72,1),
        (77,2,76,1,74,2,72,1),(69,3,0,3),
        (70,2,74,1,77,1,74,2),(67,3,62,2,65,1),
        (64,1,67,1,72,2,74,2),(72,3,0,3),
        (65,3,69,2,72,1),(71,2,69,1,64,3),
        (65,2,62,2,58,1,60,1),(57,2,60,1,65,2,0,1),
        (67,3,70,1,69,1,67,1),(69,2,65,1,62,3),
        (58,2,62,1,65,2,62,1),(60,3,64,1,67,1,0,1),
        (69,1,72,2,74,2,72,1),(64,2,69,2,0,1,64,1),
        (65,1,70,2,74,2,72,1),(67,2,64,2,0,2),
        (67,2,70,1,69,1,67,2),(65,2,62,1,57,2,60,1),
        (64,2,67,1,60,2,0,1),(65,3,0,3)]
    for i,key in enumerate(walk):
        b,f,m,h=chords[key]
        t=6*i
        bridge=16<=i<24
        s.add(t,b,5.86,-24.8,'bow' if bridge else 'harp',.46)
        s.add(t+.15,m,7.1,-25.6,'haze',.66)
        s.add(t+1.9,f,3.9,-25,'harp',.26)
        s.add(t+3.08,h,2.8,-27.2,'harp',.76)
        if i%4!=3:s.add(t+5.03,m,2.1,-28.7,'felt',.27)
        if bridge:
            tune(s,t,melody[i],-21.6,'reed',.43)
        elif 8<=i<16 or 24<=i<28:
            tune(s,t,melody[i],-22.4,'flute',.56)
        else:
            tune(s,t,melody[i],-17.8,'felt',.56)
        if i%4 in (0,3):
            for off,n,pan in [(0 if i%4==0 else 3,h+12,.26),(1.54 if i%4==0 else 4.54,m+12,.73)]:
                s.add(t+off,n,3.3,-27.8,'bell',pan)
        if 12<=i<28 and i%4!=3:
            s.add(t+.18,f,5,-29,'bow',.36)
    s.save('glass-blossom',.222)


def sunchapel():
    # The long pedal is answered by a small dance in the opposite aisle.
    # Leave space between the replies for footsteps and the wing warning.
    walk=('F C/E Dm Am Bb F Gm C9 F Am Bb Gm Dm C/E F6 C '
          'Dm Bb C F Gm Bb Dm Am Bb F C/E Dm Gm C9 C F').split()
    s=Room(141,len(walk),6,16951)
    song=[
        (65,3,69,2,72,1),(76,3,72,2,67,1),(69,2,72,1,74,3),(72,3,0,3),
        (0,1,65,1,70,2,72,2),(69,3,65,3),(67,2,69,1,70,2,65,1),(67,3,0,3),
        (69,2,72,1,77,3),(76,2,72,1,69,3),(74,3,77,2,74,1),(70,2,69,1,67,3),
        (65,1,69,1,72,1,74,3),(67,3,64,2,60,1),(62,3,65,2,69,1),(67,3,0,3),
        (62,3,65,3),(70,3,69,2,65,1),(67,2,64,1,60,3),(65,4,0,2),
        (62,1,67,1,69,1,70,3),(74,2,70,1,65,3),(69,2,65,1,62,3),(64,3,0,3),
        (70,3,74,2,77,1),(72,2,69,1,65,3),(67,2,72,1,76,3),(74,2,69,1,65,3),
        (67,3,70,3),(67,2,65,1,62,3),(64,3,67,2,64,1),(65,4,0,2)]
    for i,key in enumerate(walk):
        b,f,m,h=chords[key]
        t=i*6
        s.add(t,b,6.1,-23.5,'pipe',.46)
        s.add(t+.07,m,6.2,-27.6,'haze',.62)
        if i%8 not in (3,7):
            s.add(t+.14,f,4.4,-27,'pipe',.32)
        else:
            s.add(t+3.1,m,2.7,-20.7,'harp',.29)
            s.add(t+4.2,h,3.1,-21.3,'harp',.29)
        if 8<=i<16 or i>=24:
            s.add(t+1,f,2,-23.6,'harp',.74)
            s.add(t+2,m,1.8,-24.8,'harp',.74)
            if i%4!=3:s.add(t+4.1,h,2,-25.5,'harp',.71)
        if 16<=i<24:
            tune(s,t,song[i],-21.6,'bow',.35)
            s.add(t+2.1,h+12,3.3,-29.3,'bell',.68)
        else:
            tune(s,t,song[i],-20.4,'pipe' if i<8 or i>=24 else 'flute',.55)
        if i in (0,8,20,24,31):s.add(t,b+24,7,-24,'bronze',.21)
    s.save('sun-window',.31)


def daybreak():
    # Five bells turn into a call and answer across the valley.
    walk=('D G D/F Em9 Bm G A D Bm G Em A G D/F As A '
          'G D/F Em Bm G D As D').split()
    s=Room(157,len(walk),8,30498)
    song=[
        (62,2,69,1,66,2,71,1,69,2),(67,3,62,2,0,3),
        (0,1,66,1,69,2,74,3,73,1),(71,3,66,1,64,2,0,2),
        (66,2,69,1,71,3,74,2),(79,3,74,1,71,2,69,2),
        (76,2,73,1,69,2,64,1,69,2),(66,3,62,1,0,4),
        (71,3,74,1,78,2,76,2),(74,2,71,1,67,3,0,2),
        (64,1,66,1,67,2,71,3,74,1),(73,3,69,1,76,3,0,1),
        (74,3,71,1,67,2,71,2),(69,2,66,1,62,3,0,2),
        (64,2,69,2,74,3,76,1),(73,3,69,2,0,3),
        (67,2,74,1,71,2,76,1,74,2),(69,3,66,2,0,3),
        (71,1,69,1,67,2,64,2,66,2),(62,3,59,2,0,3),
        (67,2,71,2,74,3,76,1),(78,2,76,1,74,3,69,2),
        (76,3,74,1,69,2,64,2),(66,2,64,1,62,2,0,3)]
    for i,key in enumerate(walk):
        b,f,m,h=chords[key]
        t=i*8
        s.add(t,b,6.7,-23.6,'bow' if 8<=i<16 else 'bass',.43)
        s.add(t,m,8.2,-25.7,'haze',.62)
        s.add(t+1.12,f,3.1,-22.4,'harp',.28)
        if i%4!=3:
            s.add(t+3.03,h,3.7,-24.3,'harp',.68)
            s.add(t+5,m,2.5,-22.4,'harp',.31)
            s.add(t+6.13,f,2.7,-24.6,'lute',.31)
        else:
            s.add(t+5.2,b+24,3,-23,'felt',.37)
            s.add(t+6.8,h,2.2,-24,'felt',.31)
        if i in (0,1,16,17):
            tune(s,t,song[i],-18.9,'bronze',.61)
        elif i<8 or i>=20:
            tune(s,t,song[i],-22.3,'flute',.58)
        else:
            tune(s,t,song[i],-19.8,'horn' if i<12 else 'reed',.34,-12 if i<12 else 0)
        if i in (5,11,15,17,19,23):
            s.add(t+5.3,71,1.3,-21.2,'block',.72)
            s.add(t+6.4,66,1.3,-23.3,'block',.68)
        if 8<=i<16 or 18<=i<23:
            s.add(t+.06,f+12,5.5,-28,'bow',.71)
            s.add(t+4.06,h+12,5.1,-29,'bell',.65)
    s.save('bells-above-clouds',.28)


def kneading():
    # Dough rising. A lopsided little schottische against the even bass.
    turns=('G C/E G6 D7 Em Am D7 G C G Am D Em9 C Ds D '
           'G6 B Em C9 Am D7 G D7 G C/E G D7 C G6 D7 G').split()
    s=Room(206,len(turns),8,88831)
    head=[
        (0,.5,67,1,69,.5,71,1.5,74,.5,71,1.5,67,.5,69,1,71,1),
        (72,2,76,1.5,72,.5,67,2.5,0,1.5),
        (71,1.5,74,.5,79,1.5,76,.5,74,2,71,1,69,1),
        (66,2,69,1,72,1,69,1.5,66,.5,62,1,0,1),
        (64,1,67,1,71,2,67,1.5,64,.5,67,2),
        (69,1.5,72,.5,76,2,72,2,71,1,69,1),
        (66,1.5,67,.5,69,1,72,1,74,2,66,2),
        (67,2,62,1,59,1,55,2,0,2)]
    second=[
        (76,2,72,1,74,1,76,1,79,2,0,1),(74,3,71,1,67,1,69,1,71,2),
        (72,2,76,1.5,72,.5,69,2,67,1,64,1),(66,2,62,1,66,1,69,2,0,2),
        (71,2.5,74,.5,76,1,79,1.5,76,.5,74,1,71,1),(72,2,67,1,64,1,62,3,0,1),
        (67,2.5,62,.5,67,1,69,1,67,1,62,2),(66,3,69,1,74,2,0,2)]
    bridge=[
        (64,2,67,2,71,3,0,1),(63,1,66,2,71,1,75,3,0,1),
        (76,3,74,1,71,1.5,69,.5,67,1,64,1),(67,2,64,1,62,1,60,3,0,1),
        (60,1,64,1,69,2,72,1,71,1,69,2),(69,1,72,1,74,2,78,1,76,1,74,2),
        (74,2,71,1,69,1,67,3,0,1),(66,1,69,1,62,2,0,2,62,1,64,1)]
    for i,name in enumerate(turns):
        t=i*8;b,f,m,h=chords[name];quiet=16<=i<24
        s.add(t,b,2.9,-20,'bass',.48)
        s.add(t+4,f if not quiet else b,2.1,-24,'bass',.53)
        for off in (2,6):
            s.add(t+off,m,1.4,-24.5,'short',.29)
            s.add(t+off+.04,h,1.5,-27,'lute',.33)
        if not quiet:
            s.add(t+.12,f,1.2,-29,'skin',.39)
            if i%4==3:
                for off in (5,6.5):s.add(t+off,67,1.5,-22,'block',.68)
            else:
                s.add(t+3.54,f+12,1,-27,'lute',.71)
                s.add(t+7.55,m,1.3,-28,'lute',.7)
        if i<8 or i>=24:
            tune(s,t,head[i%8],-19.5,'reed' if i<8 else 'flute',.56)
            if i>=24:s.add(t+.15,m,5.6,-27,'bow',.29)
        elif quiet:
            tune(s,t,bridge[i%8],-18.3,'felt',.49)
            s.add(t+.52,h,5.8,-26,'haze',.72)
        else:
            tune(s,t,second[i%8],-18.8,'hammer',.64)
            if i%4 in (1,3):tune(s,t,(0,4,f,1,m,1,h,2),-21,'reed',.36)
    s.save('second-batch',.128)


def lamplighter():
    # A bar of 5/4: the water comes forward in three, recedes in two.
    # Scallop doorknocker answers the sunken bronze bell on the far bank.
    tide='Dm C9 G Dm Bb C Dm A Dm F Gm C9 F C/E G As Dm C G Bb Gm A Dm As'.split()
    s=Room(163,len(tide),10,17521)
    call=[
        (0,2,62,2,69,3,67,2,65,1),(64,4,62,2,60,2,0,2),
        (59,2,62,1,67,3,69,2,71,2),(69,4,65,2,62,3,0,1),
        (65,3,62,1,58,2,60,2,62,2),(64,2,67,3,72,1,74,3,0,1),
        (69,2,65,1,64,1,62,4,0,2),(61,3,57,2,0,2,64,1,69,2)]
    answer=[
        (74,4,69,2,65,1,67,1,69,2),(72,4,69,2,65,2,64,1,65,1),
        (67,2,70,4,69,1,70,1,74,2),(72,4,67,1,64,1,62,3,0,1),
        (65,2,69,3,72,1,77,4),(76,3,72,1,67,3,64,2,0,1),
        (62,2,67,2,71,2,69,2,67,2),(69,2,74,3,76,1,69,2,0,2)]
    reprise=[*call[:3],(70,4,65,1,62,3,0,2),(62,2,67,4,70,2,69,2),
             (64,2,69,2,73,2,76,2,0,2),(74,3,69,1,65,2,62,3,0,1),(57,4,62,2,64,2,0,2)]
    for i,name in enumerate(tide):
        b,f,m,h=chords[name];t=i*10
        s.add(t,b,10.4,-22.4,'bow' if 8<=i<16 else 'haze',.43)
        s.add(t+.06,b+12,5.2,-21,'harp',.33)
        for k,(off,pitch) in enumerate([(2,f),(3.1,m),(4.01,h),(6,h+12),(8.13,f+12)]):
            if i%4==3 and k in (2,4):continue
            s.add(t+off,pitch,4.2,-23.8-k*.72,'harp',.22+.14*k)
        if i in (0,4,8,12,16,21):
            s.add(t,50,8.5,-25,'bronze',.19)
            for off in (7.03,8.12):s.add(t+off,74,3,-27.5,'block',.77)
        elif i%4==3:
            s.add(t+3.2,h+12,6.5,-28,'bell',.64)
        if i<8:tune(s,t,call[i],-20.6,'flute',.57)
        elif i<16:
            tune(s,t,answer[i-8],-18.8,'felt',.57)
            s.add(t+.46,m,9.8,-26,'bow',.33)
        else:
            tune(s,t,reprise[i-16],-20.4,'horn' if i<20 else 'flute',.55,-12 if i<20 else 0)
            s.add(t+1.4,m+12,8,-30,'haze',.19)
    s.save('house-under-the-tide',.39)


def pairskate():
    # A seal plays the heel taps back on the last two beats of each phrase.
    # The second player takes the lead half-way through the waltz.
    turn='F C/E Dm Am Bb F Gm C F6 Am Bb C9 Dm Gm C F'.split()
    floor=turn+['Gm','Dm','Gm','A','Dm','C','Bb','C']+turn[:8]+turn[8:]
    s=Room(238,len(floor),6,4097)
    glide=[
        (65,1,69,1,72,3,69,1),(67,2,64,2,60,2),
        (62,1,65,1,69,2,74,2),(72,3,69,1,0,2),
        (70,2,74,2,77,2),(76,1,74,1,72,2,69,2),
        (67,1,69,1,70,2,62,2),(64,2,60,1,64,1,67,2),
        (69,3,72,1,74,2),(76,2,72,2,69,2),
        (70,1,69,1,70,2,74,2),(72,2,67,2,0,2),
        (74,3,72,1,69,2),(70,2,67,1,65,1,62,2),
        (60,1,64,1,67,2,76,2),(77,3,72,1,0,2)]
    spin=[
        (62,1,67,1,70,1,74,1,70,1,67,1),(65,2,69,3,0,1),
        (67,2,74,1,70,1,67,2),(69,3,64,1,61,2),
        (62,1,65,1,69,1,74,1,69,1,65,1),(64,2,67,3,0,1),
        (65,1,67,1,70,2,74,2),(76,2,72,2,67,2)]
    for i,name in enumerate(floor):
        t=i*6;b,f,m,h=chords[name]
        s.add(t,b,2.75,-21,'bass',.49)
        for off in [2,4]:
            s.add(t+off,f,1.3,-25.2,'short',.27)
            s.add(t+off+.04,m,1.42,-24.3,'short',.3)
            s.add(t+off+.077,h,1.9,-26.4,'lute',.69)
        if i%4==3:
            for off in [4.06,5.12]:
                s.add(t+off,70,1,-20.8,'block',.24 if i%8==3 else .79)
                s.add(t+off+.04,43,.74,-29,'skin',.59)
        if 16<=i<24:
            tune(s,t,spin[i-16],-18.6,'hammer',.61)
            s.add(t+.45,h,4.8,-26,'bow',.27)
        else:
            bar=i if i<16 else i-24
            voice1=['hammer','flute','felt','reed'][i//8 if i<16 else i//8-1]
            tune(s,t,glide[bar],-19.4,voice1,.38 if i<16 else .68)
            if i>=24:
                tune(s,t,(0,2,f,1,m,1,h,2),-24.5,'flute' if i<32 else 'harp',.26)
        if i in (0,6,8,11,14,22,24,25,32,36,38):s.add(t+.2,h+12,4,-26.2,'bell',.72)
    s.save('whisker-waltz',.213)


if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    pieces={'paper-lanterns':lanterns,'moonbell-vale':moon,'fern-letter':lambda:moon(True),'running-hooves':gallop,
            'crystal-well':cavern,'mill-turns':wheel,'wait-by-the-fire':hearth,'snow-clock':snowclock,'three-lanterns':riverlights,'wind-well':windwell,
            'low-tide-post':postmark,'paper-sails':kite,'home-in-fog':landfall,'glass-blossom':greenhouse,
            'sun-window':sunchapel,'bells-above-clouds':daybreak,
            'second-batch':kneading,'house-under-the-tide':lamplighter,'whisker-waltz':pairskate}
    for name in sys.argv[1:] or pieces:
        pieces[name]()
        voice.cache_clear()
