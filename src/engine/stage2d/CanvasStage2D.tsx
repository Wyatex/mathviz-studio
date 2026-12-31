import React, { useEffect, useRef } from 'react';

export interface CanvasRenderInfo {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  dtSec: number;
}

interface CanvasStage2DProps {
  /** Called every frame if animate=true, or on dependency updates when animate=false */
  onRender: (info: CanvasRenderInfo) => void;
  /** Keep continuous 60fps requestAnimationFrame loop (needed for particles/physics/waves) */
  animate?: boolean;
  className?: string;
  onPointerDown?: (pos: { x: number; y: number; width: number; height: number; event: React.PointerEvent<HTMLCanvasElement> }) => void;
  onPointerMove?: (pos: { x: number; y: number; width: number; height: number; event: React.PointerEvent<HTMLCanvasElement> }) => void;
  onPointerUp?: (pos: { x: number; y: number; width: number; height: number; event: React.PointerEvent<HTMLCanvasElement> }) => void;
  cursor?: string;
}

export const CanvasStage2D: React.FC<CanvasStage2DProps> = ({
  onRender,
  animate = true,
  className = '',
  onPointerDown,
  onPointerMove,
  onPointerUp,
  cursor = 'default',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderRef = useRef(onRender);
  const sizeRef = useRef({ width: 800, height: 500 });
  renderRef.current = onRender;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      sizeRef.current = { width, height };

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!animate) {
          renderRef.current({ ctx, width, height, timeSec: performance.now() / 1000, dtSec: 0.016 });
        }
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    if (!animate) {
      return () => ro.disconnect();
    }

    let rafId = 0;
    let last = performance.now();
    const start = last;

    const loop = (now: number) => {
      const dtSec = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderRef.current({
          ctx,
          width: sizeRef.current.width,
          height: sizeRef.current.height,
          timeSec: (now - start) / 1000,
          dtSec,
        });
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [animate]);

  // If non-animated, re-render whenever onRender closure updates
  useEffect(() => {
    if (animate) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderRef.current({
      ctx,
      width: sizeRef.current.width,
      height: sizeRef.current.height,
      timeSec: performance.now() / 1000,
      dtSec: 0.016,
    });
  }, [animate, onRender]);

  const toLocal = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      event: e,
    };
  };

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className}`}>
      <canvas
        ref={canvasRef}
        style={{ cursor, touchAction: 'none' }}
        className="block w-full h-full"
        onPointerDown={onPointerDown ? (e) => onPointerDown(toLocal(e)) : undefined}
        onPointerMove={onPointerMove ? (e) => onPointerMove(toLocal(e)) : undefined}
        onPointerUp={onPointerUp ? (e) => onPointerUp(toLocal(e)) : undefined}
      />
    </div>
  );
};
