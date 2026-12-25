/** Whether cards use a custom text panel over cropped art instead of the complete printed scan. */
import { useEffect, useState } from 'preact/hooks';
import { read, write } from './store.ts';

const KEY = 'cardTextOverlay';
const listeners = new Set<(enabled: boolean) => void>();
let current = read(KEY) === 'true';

/** Applied once at startup and whenever the preference changes. */
export function applyCardTextOverlay(): void {
  document.documentElement.dataset.cardText = current ? 'overlay' : 'full';
}

export function setCardTextOverlay(enabled: boolean): void {
  current = enabled;
  write(KEY, String(enabled));
  applyCardTextOverlay();
  listeners.forEach(listener => listener(enabled));
}

export function useCardTextOverlay(): boolean {
  const [enabled, setEnabled] = useState(current);
  useEffect(() => {
    setEnabled(current);
    listeners.add(setEnabled);
    return () => { listeners.delete(setEnabled); };
  }, []);
  return enabled;
}
