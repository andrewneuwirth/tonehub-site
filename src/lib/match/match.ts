// "Match this tone": song clip -> 7 amp knob settings (0-10), all on the visitor's device.
// ToneMatch encoder (public/models/tone-encoder.onnx, exported by export_onnx.py) on onnxruntime-web (wasm).
import type { InferenceSession } from "onnxruntime-web/wasm";
import { logMel, loudestClip, MIN_SAMPLES, N_MELS, SAMPLE_RATE } from "./features";
export { CLIP_SECONDS, loudestStart, SAMPLE_RATE } from "./features";

export const MODEL_URL = "/models/tone-encoder.onnx";

export type Knobs = {
  gain: number; bass: number; mid: number; treble: number; presence: number; cabTone: number; cabResonance: number;
};
// Model output order (tonebench.amp.KNOBS): gain, bass, mid, treble, presence, cab_tone, cab_res.
const KNOB_NAMES = ["gain", "bass", "mid", "treble", "presence", "cabTone", "cabResonance"] as const;

let session: Promise<{ ort: typeof import("onnxruntime-web/wasm"); sess: InferenceSession }> | null = null;

/** Loads onnxruntime-web and the model once, on first use (the matcher starts it early, while the clip decodes). */
export function getSession() {
  session ??= (async () => {
    const ort = await import("onnxruntime-web/wasm"); // CPU-only build: ~14.8 MB wasm (2.4 MB brotli), not the 29 MB WebGPU one
    // One thread, so the page needs no cross-origin isolation. Vite bundles the wasm next to this module.
    ort.env.wasm.numThreads = 1;
    const sess = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"] });
    return { ort, sess };
  })().catch((e) => { session = null; throw e; }); // allow a retry after a failed load
  return session;
}

/** Decodes an audio File to mono 48 kHz PCM (decodeAudioData resamples to the context's rate). */
export async function decodeFile(file: Blob): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  return mixToMono(buf);
}

function mixToMono(buf: AudioBuffer): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= buf.numberOfChannels;
  return out;
}

/** Resamples mono PCM to 48 kHz with an OfflineAudioContext (browser only). */
export async function resampleTo48k(pcm: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (sampleRate === SAMPLE_RATE) return pcm;
  const ctx = new OfflineAudioContext(1, Math.ceil((pcm.length * SAMPLE_RATE) / sampleRate), SAMPLE_RATE);
  const src = ctx.createBufferSource();
  const buf = ctx.createBuffer(1, pcm.length, sampleRate);
  buf.getChannelData(0).set(pcm);
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** Mono PCM at any rate -> knob settings on a 0-10 scale (10 x the model's 0..1 outputs, as on iOS). */
export async function matchTone(pcm: Float32Array, sampleRate: number): Promise<{ knobs: Knobs }> {
  return { knobs: await knobsForClip(loudestClip(await resampleTo48k(pcm, sampleRate))) };
}

/** The encoder on one mono 48 kHz clip (the loudest window, as matchTone picks it). */
export async function knobsForClip(clip: Float32Array): Promise<Knobs> {
  if (clip.length < MIN_SAMPLES) throw new Error("Clip is too short: use at least half a second of audio.");
  const { values, frames } = logMel(clip);
  const { ort, sess } = await getSession();
  const out = await sess.run({ logmel: new ort.Tensor("float32", values, [1, 1, N_MELS, frames]) });
  const k = out.knobs.data as Float32Array;
  return Object.fromEntries(KNOB_NAMES.map((name, i) => [name, 10 * k[i]])) as Knobs;
}
