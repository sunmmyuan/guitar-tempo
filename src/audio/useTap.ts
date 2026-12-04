import { useCallback, useRef } from "react";

/** Tapping a few times in a row estimates the tempo from the average interval. */
export function useTapTempo(onTempo: (bpm: number) => void) {
  const taps = useRef<number[]>([]);
  const callback = useRef(onTempo);
  callback.current = onTempo;

  return useCallback(() => {
    const now = performance.now();
    const list = taps.current.filter((time) => now - time < 3000);
    list.push(now);
    if (list.length > 9) list.splice(0, list.length - 9);
    taps.current = list;
    if (list.length < 2) return;
    const span = list[list.length - 1] - list[0];
    if (span <= 0) return;
    const bpm = Math.round(((list.length - 1) * 60000) / span);
    if (bpm >= 30 && bpm <= 300) callback.current(bpm);
  }, []);
}
