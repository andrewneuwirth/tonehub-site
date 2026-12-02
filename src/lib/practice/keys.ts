/** Desktop shortcuts for a tool page. Keys typed into a field, or on a focused button (which handles them itself), are left alone. */
export function shortcuts(map: Record<string, () => void>): () => void {
  const on = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, button, a, [contenteditable], [role="listbox"], [role="option"], dialog')) return;
    const fn = map[e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
  };
  window.addEventListener('keydown', on);
  return () => window.removeEventListener('keydown', on);
}
