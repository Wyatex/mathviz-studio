import React, { useCallback, useRef, useState } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import {
  clearCinemaCanvas,
  createViewport,
  drawCoordinateGrid,
  drawFunctionCurve,
  drawMathBadge,
  drawPointHandle,
  screenToWorld,
  worldToScreen,
  type Viewport2D,
} from '@/engine/stage2d/drawPrimitives';
import { clamp, lerp, smoothstep } from '@/engine/math/core';
import { MANIM_COLORS } from '@/types/lesson';
import { soundEngine } from '@/engine/audio/sound';
import { microscopeDerivative, microscopeFn } from './mathModels';

export interface DerivativeMicroscope2DProps {
  x0: number;
  dx: number;
  zoom: number;
  showSecant: boolean;
  showTangent: boolean;
  onChangeX0: (nextX0: number) => void;
  onChangeDx: (nextDx: number) => void;
  onUserInteract?: () => void;
}

const NICE_STEPS = [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];

function pickAdaptiveStep(scalePxPerUnit: number): number {
  const targetPx = 76;
  let best = NICE_STEPS[0];
  let bestDiff = Infinity;
  for (const s of NICE_STEPS) {
    const px = s * scalePxPerUnit;
    const diff = Math.abs(px - targetPx);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best;
}

export const DerivativeMicroscope2D: React.FC<DerivativeMicroscope2DProps> = ({
  x0,
  dx,
  zoom,
  showSecant,
  showTangent,
  onChangeX0,
  onChangeDx,
  onUserInteract,
}) => {
  const [dragTarget, setDragTarget] = useState<'none' | 'x0' | 'dx'>('none');
  const [hoverTarget, setHoverTarget] = useState<'none' | 'x0' | 'dx'>('none');

  // Smooth animated internal camera/parameter state for silky 3B1B transitions
  const animRef = useRef({
    x0,
    dx,
    zoom,
  });
  const targetRef = useRef({ x0, dx, zoom, showSecant, showTangent });
  targetRef.current = { x0, dx, zoom, showSecant, showTangent };

  const lastViewportRef = useRef<Viewport2D | null>(null);
  const lastSoundTickRef = useRef(0);
  const dragStartRef = useRef({
    pointerX: 0,
    startX0: x0,
    startDx: dx,
    scale: 80,
  });

  const buildViewport = useCallback(
    (width: number, height: number, curX0: number, curZoom: number): Viewport2D => {
      const y0 = microscopeFn(curX0);
      // Smoothly pan camera center from overview (0, 0.85) onto (x0, f(x0)) as zoom grows
      const centerWeight = smoothstep(1.0, 2.8, curZoom);
      const cx = lerp(0, curX0, centerWeight);
      const cy = lerp(0.85, y0, centerWeight);
      const worldSpanX = 9.8 / curZoom;
      return createViewport(width, height, worldSpanX, [cx, cy]);
    },
    [],
  );

  const onRender = useCallback(
    ({ ctx, width, height, dtSec }: CanvasRenderInfo) => {
      const tgt = targetRef.current;
      const anim = animRef.current;

      // Exponential smoothing (zoom interpolated in log-space for constant visual speed!)
      const alphaParam = 1 - Math.exp(-10 * dtSec);
      const alphaZoom = 1 - Math.exp(-4.6 * dtSec);

      if (dragTarget === 'x0') {
        anim.x0 = tgt.x0;
      } else {
        anim.x0 = lerp(anim.x0, tgt.x0, alphaParam);
      }
      if (dragTarget === 'dx') {
        anim.dx = tgt.dx;
      } else {
        anim.dx = lerp(anim.dx, tgt.dx, alphaParam);
      }
      const logCur = Math.log(Math.max(1, anim.zoom));
      const logTgt = Math.log(Math.max(1, tgt.zoom));
      anim.zoom = Math.exp(lerp(logCur, logTgt, alphaZoom));
      if (Math.abs(anim.zoom - tgt.zoom) < 0.005) {
        anim.zoom = tgt.zoom;
      }

      const curX0 = anim.x0;
      const curDx = anim.dx;
      const curZoom = anim.zoom;
      const y0 = microscopeFn(curX0);
      const slope = microscopeDerivative(curX0);

      const vp = buildViewport(width, height, curX0, curZoom);
      lastViewportRef.current = vp;

      clearCinemaCanvas(ctx, width, height);

      // Adaptive coordinate grid that stays crisp all the way to 30x zoom
      const gridStep = pickAdaptiveStep(vp.scale);
      drawCoordinateGrid(ctx, vp, {
        step: gridStep,
        showNumbers: true,
        opacity: 0.92,
        xLabel: 'x',
        yLabel: 'f(x)',
      });

      // Subtle microscope optical ring + crosshair reticle when zoomed in
      const lensAlpha = smoothstep(1.5, 4.5, curZoom);
      if (lensAlpha > 0.01) {
        const [px, py] = worldToScreen(vp, curX0, y0);
        const radius = Math.min(width, height) * 0.41;
        ctx.save();
        // Outer soft lens vignette
        const vig = ctx.createRadialGradient(px, py, radius * 0.72, px, py, radius * 1.45);
        vig.addColorStop(0, 'rgba(9, 12, 18, 0)');
        vig.addColorStop(1, `rgba(6, 9, 15, ${0.58 * lensAlpha})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, width, height);

        // Luminous microscope rim
        ctx.strokeStyle = `rgba(247, 208, 96, ${0.34 * lensAlpha})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Tiny compass ticks on lens rim
        ctx.strokeStyle = `rgba(88, 196, 221, ${0.42 * lensAlpha})`;
        ctx.lineWidth = 1.5;
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(ang) * (radius - 7), py + Math.sin(ang) * (radius - 7));
          ctx.lineTo(px + Math.cos(ang) * (radius + 7), py + Math.sin(ang) * (radius + 7));
          ctx.stroke();
        }
        ctx.restore();
      }

      // 1. True Tangent Line L(x) = f(x0) + f'(x0)(x - x0)
      if (tgt.showTangent) {
        const xLeft = screenToWorld(vp, -40, 0)[0];
        const xRight = screenToWorld(vp, width + 40, 0)[0];
        const yLeft = y0 + slope * (xLeft - curX0);
        const yRight = y0 + slope * (xRight - curX0);
        const [sx1, sy1] = worldToScreen(vp, xLeft, yLeft);
        const [sx2, sy2] = worldToScreen(vp, xRight, yRight);

        ctx.save();
        ctx.strokeStyle = MANIM_COLORS.yellow;
        ctx.lineWidth = curZoom > 8 ? 3.2 : 2.6;
        ctx.shadowColor = MANIM_COLORS.yellow;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Main Function Curve f(x) = sin(x) + 0.35 x^2
      drawFunctionCurve(ctx, vp, microscopeFn, {
        color: MANIM_COLORS.blue,
        lineWidth: 3.1,
        glow: true,
        samples: 420,
      });

      // 3. Secant Line + Right-Angle Rise/Run Triangle
      const qx = curX0 + curDx;
      const qy = microscopeFn(qx);
      const dy = qy - y0;
      const hasSecant = tgt.showSecant && Math.abs(curDx) > 0.008;

      if (hasSecant) {
        const secSlope = dy / curDx;
        const xLeft = screenToWorld(vp, -40, 0)[0];
        const xRight = screenToWorld(vp, width + 40, 0)[0];
        const syL = y0 + secSlope * (xLeft - curX0);
        const syR = y0 + secSlope * (xRight - curX0);
        const [lx1, ly1] = worldToScreen(vp, xLeft, syL);
        const [lx2, ly2] = worldToScreen(vp, xRight, syR);

        // Dashed extended secant line
        ctx.save();
        ctx.strokeStyle = 'rgba(252, 98, 85, 0.78)';
        ctx.lineWidth = 2.1;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx2, ly2);
        ctx.stroke();
        ctx.restore();

        // Rise/Run right triangle P -> R(qx, y0) -> Q(qx, qy)
        const [pxS, pyS] = worldToScreen(vp, curX0, y0);
        const [rxS, ryS] = worldToScreen(vp, qx, y0);
        const [qxS, qyS] = worldToScreen(vp, qx, qy);

        ctx.save();
        ctx.fillStyle = 'rgba(252, 98, 85, 0.12)';
        ctx.beginPath();
        ctx.moveTo(pxS, pyS);
        ctx.lineTo(rxS, ryS);
        ctx.lineTo(qxS, qyS);
        ctx.closePath();
        ctx.fill();

        // Horizontal leg Δx (Green)
        ctx.strokeStyle = MANIM_COLORS.green;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(pxS, pyS);
        ctx.lineTo(rxS, ryS);
        ctx.stroke();

        // Vertical leg Δy (Coral Red)
        ctx.strokeStyle = MANIM_COLORS.red;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(rxS, ryS);
        ctx.lineTo(qxS, qyS);
        ctx.stroke();

        // Solid chord P -> Q
        ctx.strokeStyle = MANIM_COLORS.red;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = MANIM_COLORS.red;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(pxS, pyS);
        ctx.lineTo(qxS, qyS);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Right-angle corner marker at R
        const legW = Math.abs(rxS - pxS);
        const legH = Math.abs(qyS - ryS);
        if (legW > 18 && legH > 18) {
          const sq = Math.min(11, legW * 0.25, legH * 0.25);
          const sxDir = rxS > pxS ? -1 : 1;
          const syDir = qyS < ryS ? -1 : 1;
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(rxS + sxDir * sq, ryS);
          ctx.lineTo(rxS + sxDir * sq, ryS + syDir * sq);
          ctx.lineTo(rxS, ryS + syDir * sq);
          ctx.stroke();
        }

        // Leg badges when long enough to be legible
        if (legW > 42) {
          const midX = (pxS + rxS) / 2;
          const offsetY = qyS < ryS ? 18 : -18;
          drawMathBadge(ctx, `Δx = ${curDx.toFixed(2)}`, midX, ryS + offsetY, MANIM_COLORS.green);
        }
        if (legH > 32) {
          const midY = (ryS + qyS) / 2;
          const offsetX = rxS >= pxS ? 44 : -44;
          drawMathBadge(ctx, `Δy = ${dy.toFixed(2)}`, rxS + offsetX, midY, MANIM_COLORS.red);
        }
        ctx.restore();

        // Point Q handle (only if inside canvas bounds with padding)
        if (qxS > -30 && qxS < width + 30 && qyS > -30 && qyS < height + 30) {
          drawPointHandle(ctx, vp, [qx, qy], {
            color: MANIM_COLORS.red,
            radius: 6.5,
            active: dragTarget === 'dx' || hoverTarget === 'dx',
            label: 'Q',
            labelOffset: [15, -14],
          });
        }
      }

      // 4. Tangent Point P(x0, f(x0)) handle (drawn on top)
      drawPointHandle(ctx, vp, [curX0, y0], {
        color: MANIM_COLORS.yellow,
        radius: 7.5,
        active: dragTarget === 'x0' || hoverTarget === 'x0',
        label: `P(${curX0.toFixed(2)}, ${y0.toFixed(2)})`,
        labelOffset: [-62, -22],
      });

      // Zoom badge on bottom-left of canvas when zoomed in
      if (curZoom > 1.15) {
        drawMathBadge(
          ctx,
          `显微镜倍率 ×${curZoom.toFixed(1)}`,
          86,
          height - 64,
          MANIM_COLORS.yellow,
        );
      }
    },
    [buildViewport, dragTarget, hoverTarget],
  );

  const hitTestHandle = useCallback((sx: number, sy: number): 'none' | 'x0' | 'dx' => {
    const vp = lastViewportRef.current;
    if (!vp) return 'none';
    const curX0 = animRef.current.x0;
    const curDx = animRef.current.dx;
    const [px, py] = worldToScreen(vp, curX0, microscopeFn(curX0));
    const distP = Math.hypot(sx - px, sy - py);

    let distQ = Infinity;
    if (targetRef.current.showSecant && Math.abs(curDx) > 0.008) {
      const [qx, qy] = worldToScreen(vp, curX0 + curDx, microscopeFn(curX0 + curDx));
      distQ = Math.hypot(sx - qx, sy - qy);
    }

    if (distP <= 26 && distP <= distQ) return 'x0';
    if (distQ <= 24) return 'dx';
    return 'none';
  }, []);

  const handlePointerDown = useCallback(
    (pos: { x: number; y: number; event: React.PointerEvent<HTMLCanvasElement> }) => {
      const vp = lastViewportRef.current;
      const hit = hitTestHandle(pos.x, pos.y);
      if (hit !== 'none') {
        pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
        dragStartRef.current = {
          pointerX: pos.x,
          startX0: x0,
          startDx: dx,
          scale: vp?.scale ?? 80,
        };
        setDragTarget(hit);
        onUserInteract?.();
      } else if (vp) {
        // Clicking near the curve also smoothly moves P(x0) horizontally
        const [wx, wy] = screenToWorld(vp, pos.x, pos.y);
        const curveY = microscopeFn(wx);
        const [, curveSy] = worldToScreen(vp, wx, curveY);
        if (Math.abs(pos.y - curveSy) < 34 || Math.abs(wy - curveY) < 0.4) {
          const clampedX = clamp(Number(wx.toFixed(2)), -3.0, 3.0);
          pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
          dragStartRef.current = {
            pointerX: pos.x,
            startX0: clampedX,
            startDx: dx,
            scale: vp.scale,
          };
          setDragTarget('x0');
          onUserInteract?.();
          onChangeX0(clampedX);
        }
      }
    },
    [dx, hitTestHandle, onChangeX0, onUserInteract, x0],
  );

  const handlePointerMove = useCallback(
    (pos: { x: number; y: number }) => {
      const vp = lastViewportRef.current;
      if (!vp) return;

      if (dragTarget === 'none') {
        const hit = hitTestHandle(pos.x, pos.y);
        if (hit !== hoverTarget) setHoverTarget(hit);
        return;
      }

      const start = dragStartRef.current;
      const deltaWorldX = (pos.x - start.pointerX) / start.scale;
      const now = performance.now();
      if (dragTarget === 'x0') {
        const nextX0 = clamp(Number((start.startX0 + deltaWorldX).toFixed(2)), -3.0, 3.0);
        if (Math.abs(nextX0 - x0) >= 0.01) {
          onChangeX0(nextX0);
          if (now - lastSoundTickRef.current > 75) {
            soundEngine.playTick(620 + nextX0 * 40);
            lastSoundTickRef.current = now;
          }
        }
      } else if (dragTarget === 'dx') {
        const nextDx = clamp(Number((start.startDx + deltaWorldX).toFixed(2)), 0.02, 2.2);
        if (Math.abs(nextDx - dx) >= 0.01) {
          onChangeDx(nextDx);
          if (now - lastSoundTickRef.current > 75) {
            soundEngine.playTick(760 - nextDx * 80);
            lastSoundTickRef.current = now;
          }
        }
      }
    },
    [dragTarget, dx, hitTestHandle, hoverTarget, onChangeDx, onChangeX0, x0],
  );

  const handlePointerUp = useCallback(
    (pos: { event: React.PointerEvent<HTMLCanvasElement> }) => {
      if (dragTarget !== 'none') {
        try {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        } catch {
          // ignore if capture already released
        }
        setDragTarget('none');
      }
    },
    [dragTarget],
  );

  // Live metrics for top-right HUD card
  const y0 = microscopeFn(x0);
  const trueSlope = microscopeDerivative(x0);
  const safeDx = Math.max(0.001, dx);
  const dyVal = microscopeFn(x0 + safeDx) - y0;
  const secantSlope = dyVal / safeDx;
  const linearApproxError = Math.abs(microscopeFn(x0 + safeDx) - (y0 + trueSlope * safeDx));

  const cursor =
    dragTarget !== 'none' ? 'grabbing' : hoverTarget !== 'none' ? 'grab' : 'crosshair';

  return (
    <div className="relative w-full h-full">
      <CanvasStage2D
        onRender={onRender}
        animate
        cursor={cursor}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />

      {/* Crisp Top-Right Live Metrics HUD */}
      <div className="pointer-events-none absolute top-3 right-3 z-10 w-56 rounded-xl border border-slate-700/70 bg-[#0B0E14]/86 p-3 backdrop-blur-md shadow-xl space-y-2 text-xs font-mono">
        <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-1.5">
          <span>f(x) = sin(x) + 0.35x²</span>
          <span className="text-[#F7D060] font-bold">×{zoom.toFixed(1)}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400">切线导数 f&apos;(x₀)</span>
          <span className="text-[#F7D060] font-bold">{trueSlope.toFixed(3)}</span>
        </div>

        {showSecant && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">割线斜率 Δy/Δx</span>
              <span className="text-[#FC6255] font-bold">{secantSlope.toFixed(3)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">线性化误差</span>
              <span className="text-[#83C167] font-semibold">
                {linearApproxError < 0.001
                  ? '< 0.001'
                  : linearApproxError.toFixed(4)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
