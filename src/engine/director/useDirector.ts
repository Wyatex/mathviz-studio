import { useCallback, useEffect, useRef, useState } from 'react';
import type { LessonBeat } from '@/types/lesson';
import { soundEngine } from '@/engine/audio/sound';

export interface DirectorState {
  beatIndex: number;
  currentBeat: LessonBeat;
  totalBeats: number;
  isPlaying: boolean;
  beatProgress: number; // 0..1 within current beat when auto-playing
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
  togglePlay: () => void;
  pause: () => void;
  reset: () => void;
}

export function useDirector(
  beats: LessonBeat[],
  options?: {
    onBeatChange?: (index: number) => void;
    onComplete?: () => void;
  },
): DirectorState {
  const [beatIndex, setBeatIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [beatProgress, setBeatProgress] = useState(0);

  const onBeatChangeRef = useRef(options?.onBeatChange);
  const onCompleteRef = useRef(options?.onComplete);
  onBeatChangeRef.current = options?.onBeatChange;
  onCompleteRef.current = options?.onComplete;

  const totalBeats = beats.length;
  const currentBeat = beats[Math.min(beatIndex, totalBeats - 1)];

  const goTo = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(totalBeats - 1, index));
      setBeatIndex(clamped);
      setBeatProgress(0);
      soundEngine.playBeatChime();
      onBeatChangeRef.current?.(clamped);
      if (clamped === totalBeats - 1) {
        onCompleteRef.current?.();
      }
    },
    [totalBeats],
  );

  const next = useCallback(() => {
    setBeatIndex((prev) => {
      if (prev >= totalBeats - 1) {
        setIsPlaying(false);
        return prev;
      }
      const nextIdx = prev + 1;
      setBeatProgress(0);
      soundEngine.playBeatChime();
      onBeatChangeRef.current?.(nextIdx);
      if (nextIdx === totalBeats - 1) {
        onCompleteRef.current?.();
      }
      return nextIdx;
    });
  }, [totalBeats]);

  const prev = useCallback(() => {
    setBeatIndex((p) => {
      if (p <= 0) return 0;
      const nextIdx = p - 1;
      setBeatProgress(0);
      soundEngine.playBeatChime();
      onBeatChangeRef.current?.(nextIdx);
      return nextIdx;
    });
  }, []);

  const togglePlay = useCallback(() => {
    setIsPlaying((p) => {
      if (!p && beatIndex >= totalBeats - 1) {
        setBeatIndex(0);
        setBeatProgress(0);
        onBeatChangeRef.current?.(0);
      }
      return !p;
    });
  }, [beatIndex, totalBeats]);

  const pause = useCallback(() => setIsPlaying(false), []);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setBeatIndex(0);
    setBeatProgress(0);
    onBeatChangeRef.current?.(0);
  }, []);

  // Auto-play timer using requestAnimationFrame for silky progress bar
  useEffect(() => {
    if (!isPlaying) return;
    const duration = currentBeat?.durationMs ?? 7500;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = beatProgress * duration;

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTime);
      lastTime = now;
      elapsed += dt;
      if (elapsed >= duration) {
        if (beatIndex < totalBeats - 1) {
          next();
        } else {
          setBeatProgress(1);
          setIsPlaying(false);
          onCompleteRef.current?.();
        }
        return;
      }
      setBeatProgress(elapsed / duration);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, beatIndex, totalBeats, currentBeat?.durationMs, next]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        next();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        prev();
      } else if (e.key === 'r' || e.key === 'R') {
        reset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [next, prev, reset, togglePlay]);

  return {
    beatIndex,
    currentBeat,
    totalBeats,
    isPlaying,
    beatProgress,
    next,
    prev,
    goTo,
    togglePlay,
    pause,
    reset,
  };
}

/**
 * Smoothly interpolates a numeric record toward target values at 60fps.
 * Gives every beat transition and parameter change a 3Blue1Brown fluid glide.
 */
export function useSmoothNumbers<T extends Record<string, number>>(
  target: T,
  speed = 8,
): T {
  const [current, setCurrent] = useState<T>(target);
  const currentRef = useRef<T>({ ...target });
  const targetRef = useRef<T>(target);
  targetRef.current = target;

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const alpha = 1 - Math.exp(-speed * dt);

      let changed = false;
      const nextObj = { ...currentRef.current };
      const tgt = targetRef.current;

      for (const key of Object.keys(tgt) as Array<keyof T>) {
        const c = currentRef.current[key] ?? tgt[key];
        const t = tgt[key];
        const diff = t - c;
        if (Math.abs(diff) > 1e-4) {
          (nextObj as Record<string, number>)[key as string] = c + diff * alpha;
          changed = true;
        } else if (c !== t) {
          (nextObj as Record<string, number>)[key as string] = t;
          changed = true;
        }
      }

      if (changed) {
        currentRef.current = nextObj;
        setCurrent(nextObj);
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [JSON.stringify(target), speed]);

  return current;
}
