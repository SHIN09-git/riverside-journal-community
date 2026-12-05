"""Render the two original opening loops. Only needed when editing the score."""
from pathlib import Path
import subprocess
import tempfile
import wave

import numpy as np


RATE = 32000
OUT = Path(__file__).resolve().parents[1] / "src/client/assets/music"


def render(name, bpm, chords, melody, repeats, martial=False):
    beat = 60 / bpm
    size = round(RATE * beat * 4 * len(chords) * repeats)
    music = np.zeros((size, 2))

    def note(start, pitch, beats, volume, instrument, pan=0.5):
        t = np.arange(round(beats * beat * RATE)) / RATE
        w = 2 * np.pi * (440 * 2 ** ((pitch - 69) / 12)) * t
        if instrument == "lute":
            signal = (np.sin(w) + .33*np.sin(2*w) + .16*np.sin(3*w)) * np.exp(-4.4*t)
        elif instrument == "pipe":
            vibrato = .045 * np.sin(2*np.pi*4.7*t)
            signal = (np.sin(w+vibrato) + .15*np.sin(2*w+vibrato)) * (1+.04*np.sin(16*t))
        else:
            signal = (np.sin(w) + .19*np.sin(2*w)) * np.exp(-2.1*t)
        attack = .075 if instrument == "pipe" else .012
        release = .18 if instrument == "pipe" else .06
        signal *= volume * np.minimum(1,t/attack) * np.minimum(1,(len(t)/RATE-t)/release)
        # Wrap the release into bar one so the musical loop also joins smoothly.
        indices = (round(start * beat * RATE) + np.arange(len(t))) % size
        music[indices, 0] += signal * np.sqrt(1-pan)
        music[indices, 1] += signal * np.sqrt(pan)

    for cycle in range(repeats):
        for bar, chord in enumerate(chords):
            start = 4 * (cycle * len(chords) + bar)
            note(start, chord[0]-12, 2.4, .18, "bass")
            note(start+2, chord[2]-12, 1.4, .10, "bass")
            steps = [(0,0), (1.5,2), (2.5,1), (3,2)] if martial else [(0,0), (.5,1), (1,2), (2,1), (2.5,2), (3.5,1)]
            for pos, voice in steps:
                note(start+pos, chord[voice], 1.4, .10 if martial else .14, "lute", .30)
            for pos, pitch, length in melody[bar % len(melody)]:
                if cycle % 2 or bar < len(chords)-2:
                    note(start+pos, pitch, length, .095, "pipe", .67)
            if cycle % 2 and bar % 2 and not martial:
                note(start+3, chord[2]+12, .75, .06, "lute", .75)
    music += .11*np.roll(music[:, ::-1], round(RATE*.117), axis=0)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp)/"score.wav"
        with wave.open(str(wav),"wb") as output:
            output.setparams((2, 2, RATE, 0, "NONE", ""))
            output.writeframes((np.clip(music,-1,1)*32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg","-v","error","-y","-i",str(wav),"-af","loudnorm=I=-22:TP=-4:LRA=9",
                        "-ar",str(RATE),"-c:a","libvorbis","-q:a","4",str(OUT/(name+".ogg"))],check=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True,exist_ok=True)
    render("bridge-morning",86,[(55,59,62),(50,57,62),(52,55,59),(48,55,60),
        (55,59,62),(57,60,64),(50,57,60),(55,59,62)],[
        [(0,71,1.5),(2,69,.75),(3,67,1)],[(1,66,1),(2,69,1.75)],
        [(.5,67,1),(2,71,1),(3,74,.75)],[(0,72,2),(2.5,67,1.25)],
        [(0,71,1),(1,74,1),(2.5,76,1)],[(0,72,1.5),(2,69,1.5)],
        [(.5,66,1),(2,69,1.5)],[(0,67,3)]],4)
    render("at-the-gate",72,[(50,53,57),(50,55,57),(46,53,58),(48,55,60),
        (50,53,57),(46,53,58),(45,52,57),(50,53,57)],[
        [(0,62,1.5),(2.5,65,1)],[(0,67,1),(2,65,1.5)],[(1,65,2.3)],[(1,64,2)],
        [(0,62,1),(1.5,65,1),(3,67,.8)],[(.5,65,2)],[(1,61,2)],[(0,62,3)]],3,True)
