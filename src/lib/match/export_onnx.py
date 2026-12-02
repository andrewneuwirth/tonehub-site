# Usage: cd ~/Developer/tonematch/bench && uv run --group afx --with onnx --with onnxruntime python ~/Developer/tonehub-site/src/lib/match/export_onnx.py
"""Export ToneMatch's ToneNet (bench/models/encoder/best.pt, after the log-mel front end) to
public/models/tone-encoder.onnx. Input "logmel" float32 (1, 1, 96, T), T = 1 + samples // 512 at 48 kHz
(features.ts builds it); outputs "embedding" (1, 128) and "knobs" (1, 7) in 0..1 (KNOBS order)."""

import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

sys.path.insert(0, str(Path.cwd()))  # run from tonematch/bench so tonebench imports
from tonebench import encoder

OUT = Path(__file__).resolve().parents[3] / "public" / "models" / "tone-encoder.onnx"

m = encoder.load()
net = m.net.eval()
mel = m.front(torch.randn(1, 6 * 48000) * 0.1)
torch.onnx.export(net, (mel,), str(OUT), input_names=["logmel"], output_names=["embedding", "knobs"],
                  dynamic_axes={"logmel": {3: "frames"}}, opset_version=17, dynamo=False)

# check against PyTorch at a few lengths (32 frames = shortest the app sends, 938 = 10 s)
sess = ort.InferenceSession(str(OUT), providers=["CPUExecutionProvider"])
for n in (31 * 512, 6 * 48000, 480000):
    x = m.front(torch.randn(1, n) * 0.1)
    with torch.no_grad():
        e, k = net(x)
    oe, ok = sess.run(None, {"logmel": x.numpy()})
    print(f"T={x.shape[-1]} max|diff| embedding {np.abs(oe - e.numpy()).max():.2e} knobs {np.abs(ok - k.numpy()).max():.2e}")
print("saved", OUT, f"{OUT.stat().st_size / 1e6:.2f} MB")
