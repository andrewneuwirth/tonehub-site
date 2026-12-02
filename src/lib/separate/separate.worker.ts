/// <reference lib="webworker" />
// "Hear the guitar alone": Demucs htdemucs_6s (guitar source) on the visitor's device, in this worker so the page
// never stalls. The network part is export_demucs.py's ONNX file on onnxruntime-web (WebGPU when the browser has it,
// else wasm); the STFT/iSTFT and apply_model's 7.8 s split are dsp.ts. Both the model and the runtime are on R2
// (img.tonehub.app): Workers static assets stop at 25 MB and the WebGPU runtime's wasm alone is 28.7 MB.
// Downloads go to the Cache API, so a second visit starts at once.
import type * as Ort from 'onnxruntime-web';
import { BINS, FRAMES, SEG, Stitch, ispec, padded, spec } from './dsp';

const BASE = 'https://img.tonehub.app/models/';
const ORT = `${BASE}ort-1.31.1/`; // onnxruntime-web 1.31.1 dist: ort.webgpu.bundle.min.mjs + its asyncify wasm
const FILES = [
  { url: `${BASE}htdemucs_6s_guitar-db19087f59e8.onnx`, bytes: 59_960_162 },
  { url: `${ORT}ort-wasm-simd-threaded.asyncify.wasm`, bytes: 28_747_738 },
];
const CACHE = 'tonehub-models-v1';

export type In = { left: Float32Array; right: Float32Array };
export type Out =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'start'; backend: 'webgpu' | 'wasm'; segments: number }
  | { type: 'part'; k: number; done: number; segments: number; channels: Float32Array[]; ms: number }
  | { type: 'error'; reason: 'device' | 'network' | 'other'; message: string };

const post = (m: Out, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

async function download(onBytes: (n: number) => void): Promise<ArrayBuffer[]> {
  const cache = await caches.open(CACHE).catch(() => null);
  return Promise.all(FILES.map(async ({ url }) => {
    const hit = await cache?.match(url);
    if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return b; }
    const r = await fetch(url);
    if (!r.ok || !r.body) throw Object.assign(new Error(`${url}: HTTP ${r.status}`), { reason: 'network' });
    const parts: Uint8Array[] = [];
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); onBytes(value.byteLength);
    }
    const blob = new Blob(parts as BlobPart[]);
    await cache?.put(url, new Response(blob)).catch(() => {}); // quota: just download again next time
    return blob.arrayBuffer();
  }));
}

async function session(ort: typeof Ort, model: ArrayBuffer) {
  // WebGPU first; a device without it (or whose adapter fails) runs the same graph on the CPU.
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (gpu && await gpu.requestAdapter().catch(() => null)) {
    try { return { sess: await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] }), backend: 'webgpu' as const }; } catch { /* fall back */ }
  }
  return { sess: await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }), backend: 'wasm' as const };
}

self.onmessage = async ({ data }: MessageEvent<In>) => {
  try {
    const { left, right } = data;
    const total = FILES.reduce((s, f) => s + f.bytes, 0);
    let loaded = 0, last = 0;
    const [ort, [model, wasm]] = await Promise.all([
      import(/* @vite-ignore */ `${ORT}ort.webgpu.bundle.min.mjs`) as Promise<typeof Ort>,
      download((n) => { loaded += n; const t = performance.now(); if (t - last > 100) { last = t; post({ type: 'download', loaded, total }); } }),
    ]);
    post({ type: 'download', loaded: total, total });
    ort.env.wasm.wasmBinary = wasm;
    ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which the site doesn't have
    const { sess, backend } = await session(ort, model);

    // Peak-normalized like tonebench separate.guitar(); the model normalizes internally, this just keeps it in range.
    let peak = 1e-8;
    for (const ch of [left, right]) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
    const mix = [left, right].map((ch) => ch.map((v) => v / peak));
    const st = new Stitch(left.length);
    post({ type: 'start', backend, segments: st.count });
    for (const [k, o] of st.offsets.entries()) {
      const t0 = performance.now();
      const seg = mix.map((ch) => padded(ch, o, Math.min(SEG, ch.length - o)));
      const both = new Float32Array(2 * SEG); both.set(seg[0]); both.set(seg[1], SEG);
      const mixT = new ort.Tensor('float32', both, [1, 2, SEG]);
      const magT = new ort.Tensor('float32', spec(seg), [1, 4, BINS, FRAMES]);
      const out = await sess.run({ mix: mixT, mag: magT });
      st.add(ispec(out.spec.data as Float32Array, out.wave.data as Float32Array));
      const channels = st.final().map((ch) => ch.map((v) => v * peak));
      post({ type: 'part', k: k + 1, done: channels[0].length, segments: st.count, channels, ms: performance.now() - t0 }, channels.map((c) => c.buffer));
    }
    await sess.release();
  } catch (e) {
    const err = e as Error & { reason?: 'network' };
    const msg = String(err?.message ?? e);
    // Out of memory or no usable backend: this device can't run it.
    const device = /memory|alloc|OOM|backend|WebAssembly|webgpu/i.test(msg);
    post({ type: 'error', reason: err?.reason ?? (device ? 'device' : 'other'), message: msg });
  }
};
