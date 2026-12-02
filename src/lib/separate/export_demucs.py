# Usage: cd ~/Developer/tonematch/bench && uv run --group sep --with onnx --with onnxruntime python ~/Developer/tonehub-site/src/lib/separate/export_demucs.py [out_dir]
"""Export Demucs htdemucs_6s (github.com/adefossez/demucs, MIT) for "Hear the guitar alone" (separate.worker.ts).

The STFT and iSTFT stay outside the network (ONNX has no iSTFT; stft.ts does both in the browser), the rest of
HTDemucs.forward is exported for one fixed 7.8 s segment (343980 samples at 44.1 kHz), guitar source only:
  inputs  "mix" (1, 2, 343980) float32, "mag" (1, 4, 2048, 336) = _magnitude(_spec(mix)) (cac: re/im per channel)
  outputs "spec" (1, 4, 2048, 336) the guitar's complex spectrogram (re/im per channel) before _ispec,
          "wave" (1, 2, 343980) the time branch's guitar; guitar = _ispec(spec) + wave.
Weights are stored as fp16 with a Cast to fp32 (half the download; ORT folds the casts at load, compute stays fp32).
Checks the split (numpy STFT + ONNX core + numpy iSTFT) against model(mix) and prints the file's sha for its R2 key.
"""

import hashlib
import math
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from demucs.pretrained import get_model
from onnx import numpy_helper, helper

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
model = get_model("htdemucs_6s").models[0].eval()
GI = model.sources.index("guitar")
L = int(model.segment * model.samplerate)  # 343980
NFFT, HL = model.nfft, model.hop_length


class Core(torch.nn.Module):
    """HTDemucs.forward from `x = mag` to the denormalized branch outputs (eval, input already training length)."""

    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, mix, mag):
        m = self.m
        x = mag
        B, C, Fq, T = x.shape
        mean = x.mean(dim=(1, 2, 3), keepdim=True)
        std = x.std(dim=(1, 2, 3), keepdim=True)
        x = (x - mean) / (1e-5 + std)
        xt = mix
        meant = xt.mean(dim=(1, 2), keepdim=True)
        stdt = xt.std(dim=(1, 2), keepdim=True)
        xt = (xt - meant) / (1e-5 + stdt)
        saved, saved_t, lengths, lengths_t = [], [], [], []
        for idx, encode in enumerate(m.encoder):
            lengths.append(x.shape[-1])
            inject = None
            if idx < len(m.tencoder):
                lengths_t.append(xt.shape[-1])
                tenc = m.tencoder[idx]
                xt = tenc(xt)
                if not tenc.empty:
                    saved_t.append(xt)
                else:
                    inject = xt
            x = encode(x, inject)
            if idx == 0 and m.freq_emb is not None:
                frs = torch.arange(x.shape[-2], device=x.device)
                emb = m.freq_emb(frs).t()[None, :, :, None].expand_as(x)
                x = x + m.freq_emb_scale * emb
            saved.append(x)
        if m.bottom_channels:
            b, c, f, t = x.shape
            x = m.channel_upsampler(x.reshape(b, c, f * t)).reshape(b, -1, f, t)
            xt = m.channel_upsampler_t(xt)
        x, xt = m.crosstransformer(x, xt)
        if m.bottom_channels:
            b, c, f, t = x.shape
            x = m.channel_downsampler(x.reshape(b, c, f * t)).reshape(b, -1, f, t)
            xt = m.channel_downsampler_t(xt)
        for idx, decode in enumerate(m.decoder):
            skip = saved.pop(-1)
            x, pre = decode(x, skip, lengths.pop(-1))
            offset = m.depth - len(m.tdecoder)
            if idx >= offset:
                tdec = m.tdecoder[idx - offset]
                length_t = lengths_t.pop(-1)
                if tdec.empty:
                    xt, _ = tdec(pre[:, :, 0], None, length_t)
                else:
                    xt, _ = tdec(xt, saved_t.pop(-1), length_t)
        S = len(m.sources)
        x = x.view(B, S, -1, Fq, T) * std[:, None] + mean[:, None]
        xt = xt.view(B, S, -1, L) * stdt[:, None] + meant[:, None]
        return x[:, GI], xt[:, GI]


# The browser side, in numpy (stft.ts is the same maths): HTDemucs._spec/_magnitude and _mask/_ispec.
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NFFT) / NFFT))  # periodic Hann
LE = math.ceil(L / HL)  # 336 frames
PAD = HL // 2 * 3


def spec(mix):  # (2, L) -> (4, 2048, 336)
    x = np.pad(mix, ((0, 0), (PAD, PAD + LE * HL - L)), mode="reflect")
    x = np.pad(x, ((0, 0), (NFFT // 2, NFFT // 2)), mode="reflect")
    fr = np.stack([x[:, (2 + t) * HL:(2 + t) * HL + NFFT] for t in range(LE)], -1)  # (2, nfft, 336)
    z = np.fft.rfft(fr * WIN[None, :, None], axis=1)[:, :-1] / math.sqrt(NFFT)
    return np.stack([z.real, z.imag], 1).reshape(4, NFFT // 2, LE)


def ispec(s):  # (4, 2048, 336) -> (2, L)
    z = s.reshape(2, 2, NFFT // 2, LE)
    z = np.pad(z[:, 0] + 1j * z[:, 1], ((0, 0), (0, 1), (2, 2)))
    fr = np.fft.irfft(z, n=NFFT, axis=1) * math.sqrt(NFFT) * WIN[None, :, None]
    n = HL * (LE + 4 - 1) + NFFT
    y, env = np.zeros((2, n)), np.zeros(n)
    for t in range(LE + 4):
        y[:, t * HL:t * HL + NFFT] += fr[:, :, t]
        env[t * HL:t * HL + NFFT] += WIN ** 2
    y = y[:, NFFT // 2:] / env[NFFT // 2:]
    return y[:, PAD:PAD + L]


core = Core(model).eval()
torch.manual_seed(0)
mix = torch.randn(1, 2, L) * 0.1
mag = torch.as_tensor(spec(mix[0].numpy().astype(np.float64)), dtype=torch.float32)[None]
with torch.no_grad():
    ref = model(mix)[0, GI].numpy()
    zm = model._magnitude(model._spec(mix))
print("spec max|diff|", float((zm - mag).abs().max()))

OUT.mkdir(parents=True, exist_ok=True)
f32 = OUT / "htdemucs_6s_guitar.fp32.onnx"
torch.onnx.export(core, (mix, mag), str(f32), input_names=["mix", "mag"], output_names=["spec", "wave"],
                  opset_version=17, dynamo=False, do_constant_folding=True)

# fp16 storage: every large float initializer becomes fp16 + Cast(to float).
g = onnx.load(str(f32))
nodes = []
for init in g.graph.initializer:
    if init.data_type == onnx.TensorProto.FLOAT and np.prod(init.dims) >= 1024:
        a = numpy_helper.to_array(init)
        name = init.name
        init.CopyFrom(numpy_helper.from_array(a.astype(np.float16), name + "_fp16"))
        nodes.append(helper.make_node("Cast", [name + "_fp16"], [name], to=onnx.TensorProto.FLOAT))
rest = list(g.graph.node)
del g.graph.node[:]
g.graph.node.extend(nodes + rest)
f16 = OUT / "htdemucs_6s_guitar.onnx"
onnx.save(g, str(f16))

for path in (f32, f16):
    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    s, w = sess.run(None, {"mix": mix.numpy(), "mag": mag.numpy()})
    y = ispec(s.astype(np.float64)) + w
    err = y - ref
    print(path.name, f"{path.stat().st_size / 1e6:.1f} MB", "SNR vs torch", f"{10 * np.log10((ref ** 2).sum() / (err ** 2).sum()):.1f} dB")
print("sha256[:12]", hashlib.sha256(f16.read_bytes()).hexdigest()[:12])
