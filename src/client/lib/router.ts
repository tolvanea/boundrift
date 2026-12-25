import { useEffect, useState } from 'preact/hooks';
import { TAB } from './store.ts';

const listeners = new Set<() => void>();
addEventListener('popstate', () => listeners.forEach(f => f()));
export function go(path: string, replace = false): void {
  const url = TAB ? `${path}${path.includes('?') ? '&' : '?'}p=${TAB}` : path;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  listeners.forEach(f => f());
  scrollTo(0, 0);
}
export function usePath(): string {
  const [path, set] = useState(location.pathname);
  useEffect(() => { const f = () => set(location.pathname); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return path;
}
