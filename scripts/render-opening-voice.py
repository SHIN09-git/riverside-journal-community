"""Render Ivy's optional opening line. Uses Sherpa-ONNX and FFmpeg offline."""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np
from sherpa_onnx import OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig, OfflineTtsVitsModelConfig


LINE = "好，路引交给我。等断旗关打开，路也准备好，你就能出发。"
OUTPUT = Path(__file__).resolve().parents[1] / "src/client/assets/ivy-first-stop.mp3"


def render(model_dir):
    config = OfflineTtsConfig(
        model=OfflineTtsModelConfig(
            vits=OfflineTtsVitsModelConfig(
                model=str(model_dir / "model.onnx"),
                lexicon=str(model_dir / "lexicon.txt"),
                tokens=str(model_dir / "tokens.txt"),
                noise_scale=0.0,
                noise_scale_w=0.0,
            ),
            provider="cpu",
            num_threads=2,
        ),
        rule_fsts=",".join(
            str(model_dir / name)
            for name in ("phone.fst", "date.fst", "number.fst", "new_heteronym.fst")
        ),
        rule_fars=str(model_dir / "rule.far"),
    )
    if not config.validate():
        raise ValueError("Missing files in the extracted vits-icefall-zh-aishell3 model folder.")
    audio = OfflineTts(config).generate(LINE, sid=5, speed=1.03)
    if not len(audio.samples):
        raise RuntimeError("Ivy's line rendered without audio.")
    pcm = (np.clip(audio.samples, -1, 1) * 32767).astype("<i2")
    with TemporaryDirectory() as temporary:
        raw = Path(temporary) / "ivy.wav"
        with wave.open(str(raw), "wb") as wav:
            wav.setparams((1, 2, audio.sample_rate, len(pcm), "NONE", ""))
            wav.writeframes(pcm.tobytes())
        voice = raw.with_suffix(".mp3")
        subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(raw), "-af", "loudnorm=I=-22:TP=-3:LRA=7",
             "-ar", "22050", "-c:a", "libmp3lame", "-b:a", "48k", str(voice)],
            check=True,
        )
        OUTPUT.write_bytes(voice.read_bytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path, help="Extracted vits-icefall-zh-aishell3 model folder")
    render(parser.parse_args().model_dir.resolve())
