/**
 * The official YouTube IFrame Player API, as the app drives it (ToneHub/Songs/YouTube/YouTubePlayer.swift): playVideo,
 * pauseVideo, seekTo(t, true), setPlaybackRate only with a rate the player reports, the state and rate events, and the
 * same error texts. Nothing is downloaded or extracted; YouTube plays the video.
 */

export interface YTPlayer {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, allowSeekAhead: boolean): void;
  setPlaybackRate(r: number): void; getAvailablePlaybackRates(): number[]; getPlaybackRate(): number;
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number; destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: {
    videoId: string; width: string; height: string; playerVars: Record<string, string | number>;
    events: Record<string, (e: { data: number; target: YTPlayer }) => void>;
  }) => YTPlayer;
}
declare global { interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void } }

/** YouTubePlayerModel.State. */
export const STATE = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

let loading: Promise<YTNamespace> | null = null;
/** Loads the API once; rejects after 15 s (offline or blocked), like the app's apiFailed. */
export function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { loading = null; reject(new Error('load')); };
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('timeout')), 15000);
  });
  return loading;
}

/** YouTubePlayerModel.describeError. */
export function describeError(code: number): string {
  switch (code) {
    case 2: return 'Invalid video ID.';
    case 5: return 'This video cannot play in an HTML5 player.';
    case 100: return 'Video not found or private.';
    case 101: case 150: return 'The owner does not allow this video to be embedded.';
    case 152: case 153: return `YouTube rejected the embed (client identification). Error ${code}.`;
    default: return `Player error ${code}.`;
  }
}

/** YouTubeTransport.practiceRates: 0.5, 0.75 and 1, the ones this player offers. */
export function practiceRates(available: number[]): number[] {
  const r = [0.5, 0.75, 1].filter((x) => available.includes(x));
  return r.length ? r : [1];
}

/** "1:05". */
export const clock = (s: number) => { const t = Math.floor(Math.max(0, s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
