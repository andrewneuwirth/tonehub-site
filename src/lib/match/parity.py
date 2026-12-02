# Usage: cd ~/Developer/tonematch/bench && uv run --group afx --with onnxruntime python ~/Developer/tonehub-site/src/lib/match/parity.py [wav ...]
"""Parity: Python reference (tonebench.encoder in PyTorch) vs the web pipeline (features.ts under node +
public/models/tone-encoder.onnx under onnxruntime). Default clips: Guitar-TECHS mic'd-amp recordings
(stereo -> mean, as match.ts does). Long clips go through the loudest-10 s pick in both pipelines.
Reports max |diff| of features and knobs (0-10 scale); fails if a knob differs by >= 0.05."""

import glob
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf
import torch

sys.path.insert(0, str(Path.cwd()))  # run from tonematch/bench
from tonebench import encoder

HERE = Path(__file__).resolve().parent
ONNX = HERE.parents[2] / "public" / "models" / "tone-encoder.onnx"
DATA = Path.home() / "Developer/tonehub-app/data/guitar-techs"
SR, CLIP_S = 48000, 10

NODE = """
import { readFileSync, writeFileSync } from "node:fs";
import { logMel, loudestClip, MEL_MATRIX } from "%s";
const [, inp, out, melOut] = process.argv;
const b = readFileSync(inp);
const pcm = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
const { values, frames } = logMel(loudestClip(pcm));
writeFileSync(out, Buffer.from(values.buffer));
writeFileSync(melOut, Buffer.from(MEL_MATRIX.buffer));
console.log(frames);
""" % (HERE / "features.ts")


def loudest(x, seconds=CLIP_S):  # Python twin of loudestClip / iOS ToneMatcher.listenClip
    length = min(len(x), round(seconds * SR))
    if length >= len(x):
        return x
    step = round(0.25 * SR)
    nb = len(x) // step
    e = (x[: nb * step].astype(np.float64) ** 2).reshape(nb, step).sum(1)
    prefix = np.concatenate([[0.0], np.cumsum(e)])
    blocks = length // step
    s = int(np.argmax(prefix[blocks:] - prefix[: nb - blocks + 1]))
    return x[s * step : s * step + length]


def main():
    paths = sys.argv[1:] or (sorted(glob.glob(str(DATA / "P3_music/**/micamp/*.wav"), recursive=True))[:3]
                             + sorted(glob.glob(str(DATA / "P1_chords/**/micamp/*.wav"), recursive=True))[:2])
    m = encoder.load()
    sess = ort.InferenceSession(str(ONNX), providers=["CPUExecutionProvider"])
    worst_f = worst_k = 0.0
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for p in paths:
            x, sr = sf.read(p, dtype="float32", always_2d=True)
            assert sr == SR, f"{p}: {sr} Hz"
            x = x.mean(axis=1).astype(np.float32)
            (tmp / "in.bin").write_bytes(x.tobytes())
            frames = int(subprocess.run(["node", "--input-type=module", "-e", NODE, "--", str(tmp / "in.bin"),
                                         str(tmp / "out.bin"), str(tmp / "mel.bin")],
                                        check=True, capture_output=True, text=True).stdout)
            ts = np.frombuffer((tmp / "out.bin").read_bytes(), np.float32).reshape(1, 1, encoder.N_MELS, frames)
            mel_ts = np.frombuffer((tmp / "mel.bin").read_bytes(), np.float32).reshape(encoder.N_MELS, -1)

            clip = loudest(x)
            with torch.no_grad():
                feat = m.front(torch.from_numpy(clip)[None])
                _, k_py = m.net(feat)
            k_py = 10 * k_py.numpy()[0]
            k_web = 10 * sess.run(["knobs"], {"logmel": ts})[0][0]
            df = float(np.abs(ts - feat.numpy()).max())
            dk = float(np.abs(k_web - k_py).max())
            worst_f, worst_k = max(worst_f, df), max(worst_k, dk)
            print(f"{Path(p).parent.parent.parent.name}/{Path(p).name}: {len(x) / SR:.1f} s -> {frames} frames | "
                  f"max|feat diff| {df:.2e} | max|knob diff| {dk:.2e} | knobs py {' '.join(f'{v:.2f}' for v in k_py)}")
    dm = float(np.abs(mel_ts - np.load(encoder.MODELS / "mel_matrix.npy")).max())
    print(f"mel matrix vs mel_matrix.npy: max|diff| {dm:.2e}")
    print(f"WORST: features {worst_f:.2e}, knobs {worst_k:.2e} (0-10 scale)")
    assert worst_k < 0.05, "knob parity failed"


if __name__ == "__main__":
    main()
