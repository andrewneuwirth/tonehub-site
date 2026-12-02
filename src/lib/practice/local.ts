/** Per-device settings in localStorage (the app keeps these in UserDefaults). Blocked storage just means defaults. */
export function load<T>(key: string, fallback: T): T {
  try { const s = localStorage.getItem(key); return s === null ? fallback : (JSON.parse(s) as T); } catch { return fallback; }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}
