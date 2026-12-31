import React, { useMemo, useRef, useState } from 'react';
import katex from 'katex';
import type { Mat2 } from '@/engine/math/core';
import { clamp } from '@/engine/math/core';
import { soundEngine } from '@/engine/audio/sound';

interface MathTexProps {
  tex: string;
  display?: boolean;
  className?: string;
}

export const MathTex: React.FC<MathTexProps> = React.memo(({ tex, display = false, className = '' }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: true,
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

MathTex.displayName = 'MathTex';

interface ScrubNumberProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  color?: string;
  suffix?: string;
  className?: string;
  title?: string;
}

/**
 * Bret Victor Tangle-inspired draggable numeric value.
 * Drag horizontally to smoothly scrub the math parameter live!
 */
export const ScrubNumber: React.FC<ScrubNumberProps> = ({
  value,
  onChange,
  min = -10,
  max = 10,
  step = 0.1,
  precision = 2,
  color = '#58C4DD',
  suffix = '',
  className = '',
  title = '左右拖拽直接调节数值',
}) => {
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);
  const startValRef = useRef(value);
  const lastStepRef = useRef(value);

  const handlePointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    startXRef.current = e.clientX;
    startValRef.current = value;
    lastStepRef.current = value;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!dragging) return;
    const dx = e.clientX - startXRef.current;
    const sensitivity = e.shiftKey ? 0.25 : 1;
    const raw = startValRef.current + (dx / 18) * step * 2 * sensitivity;
    const snapped = Math.round(raw / step) * step;
    const clamped = clamp(Number(snapped.toFixed(4)), min, max);
    if (Math.abs(clamped - lastStepRef.current) >= step * 0.9) {
      lastStepRef.current = clamped;
      soundEngine.playTick(760);
    }
    onChange(clamped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (dragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };

  return (
    <span
      title={title}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        color,
        borderColor: dragging ? color : `${color}55`,
        backgroundColor: dragging ? `${color}22` : `${color}12`,
      }}
      className={`inline-flex items-center justify-center rounded-md border border-dashed px-1.5 py-0.5 font-mono text-sm font-semibold cursor-ew-resize select-none transition-colors ${className}`}
    >
      {value.toFixed(precision)}
      {suffix}
    </span>
  );
};

interface InteractiveMatrix2x2Props {
  matrix: Mat2;
  onChange: (next: Mat2) => void;
  min?: number;
  max?: number;
}

/**
 * 3Blue1Brown color-coded 2x2 Matrix where column 1 = i-hat (Green) & column 2 = j-hat (Coral Red).
 * Users can scrub every single entry live.
 */
export const InteractiveMatrix2x2: React.FC<InteractiveMatrix2x2Props> = ({
  matrix,
  onChange,
  min = -3,
  max = 3,
}) => {
  const update = (r: 0 | 1, c: 0 | 1, val: number) => {
    const copy: Mat2 = [
      [matrix[0][0], matrix[0][1]],
      [matrix[1][0], matrix[1][1]],
    ];
    copy[r][c] = val;
    onChange(copy);
  };

  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-[#0B0E14]/80 px-2.5 py-2 border border-slate-700/60">
      <div className="h-16 w-2 rounded-l-md border-y-2 border-l-2 border-slate-300/80" />
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-2 px-1">
        <ScrubNumber
          value={matrix[0][0]}
          onChange={(v) => update(0, 0, v)}
          min={min}
          max={max}
          step={0.1}
          precision={1}
          color="#83C167"
          title="拖拽修改 î 的 x 分量"
        />
        <ScrubNumber
          value={matrix[0][1]}
          onChange={(v) => update(0, 1, v)}
          min={min}
          max={max}
          step={0.1}
          precision={1}
          color="#FC6255"
          title="拖拽修改 ĵ 的 x 分量"
        />
        <ScrubNumber
          value={matrix[1][0]}
          onChange={(v) => update(1, 0, v)}
          min={min}
          max={max}
          step={0.1}
          precision={1}
          color="#83C167"
          title="拖拽修改 î 的 y 分量"
        />
        <ScrubNumber
          value={matrix[1][1]}
          onChange={(v) => update(1, 1, v)}
          min={min}
          max={max}
          step={0.1}
          precision={1}
          color="#FC6255"
          title="拖拽修改 ĵ 的 y 分量"
        />
      </div>
      <div className="h-16 w-2 rounded-r-md border-y-2 border-r-2 border-slate-300/80" />
    </div>
  );
};
