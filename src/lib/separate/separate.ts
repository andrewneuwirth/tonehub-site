// "Hear the guitar alone", main-thread side: decode the visitor's clip (first 30 s, stereo 44.1 kHz), separate the
// guitar in separate.worker.ts, stream the finished part back. Nothing leaves the device.
import { SR } from './dsp';
import type { Out } from './separate.worker';

export { wav } from './dsp';
export const SEPARATE_SECONDS = 30;
export const SEPARATE_RATE = SR;

export type Progress =
  | { phase: 'download'; loaded: number; total: number }
  | { phase: 'separate'; segments: number; done: number; backend: 'webgpu' | 'wasm' };

/** The clip as the separation reads it: its first 30 s, stereo at 44.1 kHz (mono files are doubled). */
export async function decodeStereo(file: Blob): Promise<Float32Array[]> {
  const buf = await new OfflineAudioContext(2, 1, SR).decodeAudioData(await file.arrayBuffer());
  const n = Math.min(buf.length, SEPARATE_SECONDS * SR);
  return [0, 1].map((c) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).slice(0, n));
}

let stem: Float32Array[] | null = null;

/** The separated guitar so far (mono, 44.1 kHz), for the re-enactment to pitch-track. Null before the first part. */
export function guitarStem(): { pcm: Float32Array; sampleRate: number } | null {
  if (!stem) return null;
  const [l, r] = stem, pcm = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) pcm[i] = (l[i] + r[i]) / 2;
  return { pcm, sampleRate: SR };
}

export class SeparateError extends Error {
  constructor(readonly reason: 'device' | 'network' | 'other', message: string) { super(message); }
}

/**
 * Separates the guitar from `mix` (decodeStereo's output). onPart gets the finished stereo guitar from the start of
 * the clip each time a segment lands (a longer prefix each time, the whole clip last). Resolves with the whole stem.
 */
export function separateGuitar(mix: Float32Array[], onProgress: (p: Progress) => void, onPart: (guitar: Float32Array[]) => void,
  signal?: AbortSignal): Promise<Float32Array[]> {
  stem = null;
  const worker = new Worker(new URL('./separate.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Float32Array[]>((resolve, reject) => {
    let backend: 'webgpu' | 'wasm' = 'wasm';
    const end = () => worker.terminate();
    signal?.addEventListener('abort', () => { end(); reject(new DOMException('Stopped', 'AbortError')); });
    worker.onerror = (e) => { end(); reject(new SeparateError('other', e.message || 'The separation stopped.')); };
    worker.onmessage = ({ data: m }: MessageEvent<Out>) => {
      if (m.type === 'download') onProgress({ phase: 'download', loaded: m.loaded, total: m.total });
      else if (m.type === 'start') { backend = m.backend; onProgress({ phase: 'separate', segments: m.segments, done: 0, backend }); }
      else if (m.type === 'part') {
        stem = m.channels;
        onProgress({ phase: 'separate', segments: m.segments, done: m.k, backend });
        onPart(m.channels);
        if (m.done === mix[0].length) { end(); resolve(m.channels); }
      } else { end(); reject(new SeparateError(m.reason, m.message)); }
    };
    // Copies: the caller keeps its mix for playback.
    worker.postMessage({ left: mix[0].slice(), right: mix[1].slice() });
  });
}
