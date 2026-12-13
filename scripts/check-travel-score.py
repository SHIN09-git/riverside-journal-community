"""Offline mastering check for the original travel loops. Requires ffmpeg and numpy."""
import json
import subprocess
import numpy as np
from pathlib import Path

out={}
root=Path(__file__).resolve().parents[1] / 'src/client/assets/music'
book=json.loads((root.parents[1]/'scores.json').read_text(encoding='utf8'))
tracks={meta['file']:(meta['tempo'],meta['ticks']) for meta in book.values()}
assert len(tracks)==len(book)
assert {p.stem for p in root.glob('*.ogg')}==set(tracks)
for name,(tempo,ticks) in tracks.items():
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(root/(name+'.ogg')),'-f','f32le','-ar','32000','-ac','2','-'])
    wave=np.frombuffer(data,dtype='<f4').reshape(-1,2)
    duration=len(wave)/32000
    def rms(x):
        return float(np.mean(x*x)**.5)
    stats={'duration':round(duration,5),'rms':round(rms(wave),5),'peak':round(float(np.abs(wave).max()),5),
           'stereoDifference':round(rms(wave[:,0]-wave[:,1]),5),
           'quietestHalfSecond':round(min(rms(part) for part in np.array_split(wave,round(duration*2))),5),
           'joinStep':round(float(np.abs(wave[0]-wave[-1]).max()),6),
           'usualTopStep':round(float(np.quantile(np.abs(np.diff(wave,axis=0)),.9999)),6)}
    assert abs(duration - ticks*60/tempo)<.025, (name,stats)
    assert .062<=stats['rms']<=.115 and stats['peak']<.91 and stats['stereoDifference']>.003, (name,stats)
    assert stats['quietestHalfSecond']>.002 and stats['joinStep']<stats['usualTopStep']*2, (name,stats)
    out[name]=stats
print(json.dumps(out,indent=2))
