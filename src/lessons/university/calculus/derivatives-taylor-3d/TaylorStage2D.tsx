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
import { clamp, lerp } from '@/engine/math/core';
import { MANIM_COLORS } from '@/types/lesson';
import { soundEngine } from '@/engine/audio/sound';
import {
  estimateAccurateRadius,
  evaluateSmoothTaylor,
  TAYLOR_TARGETS,
  type TaylorTargetId,
} from './mathModels';

export interface TaylorStage2DProps {
  target: TaylorTargetId;
  order: number;
  showErrorBand: boolean;
  probeX: number;
  onChangeProbeX: (nextX: number) => void;
  onUserInteract?: () => void;
}

export const TaylorStage2D: React.FC<TaylorStage2DProps> = ({
  target,
  order,
  showErrorBand,
  probeX,
  onChangeProbeX,
  onUserInteract,
}) => {
  const [draggingProbe, setDraggingProbe] = useState(false);

  const smoothRef = useRef({
    order,
    centerY: TAYLOR_TARGETS[target].centerY,
    spanX: TAYLOR_TARGETS[target].worldSpanX,
    targetId: target,
  });

  const propsRef = useRef({ target, order, showErrorBand, probeX });
  propsRef.current = { target, order, showErrorBand, probeX };

  const lastViewportRef = useRef<Viewport2D | null>(null);
  const lastSoundTickRef = useRef(0);

  const onRender = useCallback(({ ctx, width, height, dtSec }: CanvasRenderInfo) => {
    const { target: curTarget, order: targetOrder, showErrorBand: drawErr, probeX: curProbe } =
      propsRef.current;
    const spec = TAYLOR_TARGETS[curTarget];
    const anim = smoothRef.current;

    // Reset smooth order smoothly if target function switches
    if (anim.targetId !== curTarget) {
      anim.targetId = curTarget;
      anim.order = targetOrder;
    }

    const alphaOrder = 1 - Math.exp(-7.5 * dtSec);
    const alphaCam = 1 - Math.exp(-6.5 * dtSec);
    anim.order = lerp(anim.order, targetOrder, alphaOrder);
    if (Math.abs(anim.order - targetOrder) < 0.004) {
      anim.order = targetOrder;
    }
    anim.centerY = lerp(anim.centerY, spec.centerY, alphaCam);
    anim.spanX = lerp(anim.spanX, spec.worldSpanX, alphaCam);

    const vp = createViewport(width, height, anim.spanX, [0, anim.centerY]);
    lastViewportRef.current = vp;

    clearCinemaCanvas(ctx, width, height);
    drawCoordinateGrid(ctx, vp, {
      step: 1,
      showNumbers: true,
      opacity: 0.9,
      xLabel: 'x',
      yLabel: 'y',
    });

    const smoothOrder = anim.order;
    const worldLeft = screenToWorld(vp, 0, 0)[0] - 0.3;
    const worldRight = screenToWorld(vp, width, 0)[0] + 0.3;

    // 1. Effective accurate interval [-R, R] highlighted along x-axis
    const accurateR = estimateAccurateRadius(curTarget, targetOrder, 0.08, 6.8);
    if (accurateR > 0.1) {
      const [rx1, axisY] = worldToScreen(vp, -accurateR, 0);
      const [rx2] = worldToScreen(vp, accurateR, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(131, 193, 103, 0.85)';
      ctx.lineWidth = 4;
      ctx.shadowColor = MANIM_COLORS.green;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(rx1, axisY);
      ctx.lineTo(rx2, axisY);
      ctx.stroke();

      // Bracket end ticks
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx1, axisY - 7);
      ctx.lineTo(rx1, axisY + 7);
      ctx.moveTo(rx2, axisY - 7);
      ctx.lineTo(rx2, axisY + 7);
      ctx.stroke();

      if (rx2 - rx1 > 90 && axisY > 24 && axisY < height - 60) {
        drawMathBadge(
          ctx,
          `贴合区间 ≈ [-${accurateR.toFixed(1)}, ${accurateR.toFixed(1)}]`,
          (rx1 + rx2) / 2,
          axisY + 24,
          MANIM_COLORS.green,
        );
      }
      ctx.restore();
    }

    // 2. Translucent coral-red error shading between f(x) and P_N(x)
    if (drawErr) {
      const samples = 240;
      const topPoints: Array<[number, number]> = [];
      const botPoints: Array<[number, number]> = [];
      const padClamp = 36;

      for (let i = 0; i <= samples; i++) {
        const x = worldLeft + ((worldRight - worldLeft) * i) / samples;
        const yTrue = spec.fn(x);
        const yPoly = evaluateSmoothTaylor(curTarget, x, smoothOrder);
        if (!Number.isFinite(yTrue) || !Number.isFinite(yPoly)) continue;
        const [sx, syTrue] = worldToScreen(vp, x, yTrue);
        const [, syPoly] = worldToScreen(vp, x, yPoly);
        topPoints.push([sx, clamp(syTrue, -padClamp, height + padClamp)]);
        botPoints.push([sx, clamp(syPoly, -padClamp, height + padClamp)]);
      }

      if (topPoints.length > 2) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(topPoints[0][0], topPoints[0][1]);
        for (let i = 1; i < topPoints.length; i++) {
          ctx.lineTo(topPoints[i][0], topPoints[i][1]);
        }
        for (let i = botPoints.length - 1; i >= 0; i--) {
          ctx.lineTo(botPoints[i][0], botPoints[i][1]);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(252, 98, 85, 0.22)';
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Target Function f(x) in Manim Blue
    drawFunctionCurve(ctx, vp, spec.fn, {
      color: MANIM_COLORS.blue,
      lineWidth: 3.1,
      glow: true,
      samples: 380,
    });

    // 4. Taylor Polynomial P_N(x) in glowing Manim Gold
    drawFunctionCurve(
      ctx,
      vp,
      (x) => evaluateSmoothTaylor(curTarget, x, smoothOrder),
      {
        color: MANIM_COLORS.yellow,
        lineWidth: 3.0,
        glow: true,
        samples: 380,
      },
    );

    // 5. Expansion center anchor at x = 0
    drawPointHandle(ctx, vp, [0, spec.fn(0)], {
      color: '#FFFFFF',
      radius: 5.5,
      label: '展开中心 x = 0',
      labelOffset: [64, -22],
    });

    // 6. Interactive Probe Vertical Inspection Bar
    const fProbe = spec.fn(curProbe);
    const pProbe = evaluateSmoothTaylor(curTarget, curProbe, smoothOrder);
    const [probeSx, probeAxisY] = worldToScreen(vp, curProbe, 0);
    const [, fProbeSy] = worldToScreen(vp, curProbe, fProbe);
    const [, pProbeSy] = worldToScreen(vp, curProbe, pProbe);
    const clampedPSy = clamp(pProbeSy, -12, height + 12);

    ctx.save();
    // Subtle vertical guideline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(probeSx, 0);
    ctx.lineTo(probeSx, height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Coral error segment connecting f(x) and P_N(x)
    ctx.strokeStyle = MANIM_COLORS.red;
    ctx.lineWidth = 3;
    ctx.shadowColor = MANIM_COLORS.red;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(probeSx, clamp(fProbeSy, -12, height + 12));
    ctx.lineTo(probeSx, clampedPSy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Dots on f(x) and P_N(x)
    if (fProbeSy > -10 && fProbeSy < height + 10) {
      ctx.beginPath();
      ctx.arc(probeSx, fProbeSy, 5, 0, Math.PI * 2);
      ctx.fillStyle = MANIM_COLORS.blue;
      ctx.fill();
      ctx.strokeStyle = '#0B0E14';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    if (pProbeSy > -10 && pProbeSy < height + 10) {
      ctx.beginPath();
      ctx.arc(probeSx, pProbeSy, 5, 0, Math.PI * 2);
      ctx.fillStyle = MANIM_COLORS.yellow;
      ctx.fill();
      ctx.strokeStyle = '#0B0E14';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // Draggable handle on x-axis
    const handleY = clamp(probeAxisY, 24, height - 62);
    ctx.beginPath();
    ctx.arc(probeSx, handleY, draggingProbe ? 8 : 6.5, 0, Math.PI * 2);
    ctx.fillStyle = MANIM_COLORS.red;
    ctx.fill();
    ctx.strokeStyle = '#0B0E14';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawMathBadge(
      ctx,
      `探测点 x = ${curProbe.toFixed(2)}`,
      clamp(probeSx, 72, width - 72),
      handleY - 22,
      MANIM_COLORS.red,
    );
    ctx.restore();
  }, [draggingProbe]);

  const updateProbeFromScreen = useCallback(
    (sx: number) => {
      const vp = lastViewportRef.current;
      if (!vp) return;
      const [wx] = screenToWorld(vp, sx, 0);
      const clamped = clamp(Number(wx.toFixed(2)), -6.2, 6.2);
      if (Math.abs(clamped - probeX) >= 0.02) {
        onChangeProbeX(clamped);
        const now = performance.now();
        if (now - lastSoundTickRef.current > 75) {
          soundEngine.playTick(540 + clamped * 35);
          lastSoundTickRef.current = now;
        }
      }
    },
    [onChangeProbeX, probeX],
  );

  const handlePointerDown = useCallback(
    (pos: { x: number; y: number; event: React.PointerEvent<HTMLCanvasElement> }) => {
      pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
      setDraggingProbe(true);
      onUserInteract?.();
      updateProbeFromScreen(pos.x);
    },
    [onUserInteract, updateProbeFromScreen],
  );

  const handlePointerMove = useCallback(
    (pos: { x: number; y: number }) => {
      if (!draggingProbe) return;
      updateProbeFromScreen(pos.x);
    },
    [draggingProbe, updateProbeFromScreen],
  );

  const handlePointerUp = useCallback(
    (pos: { event: React.PointerEvent<HTMLCanvasElement> }) => {
      if (draggingProbe) {
        try {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        } catch {
          // ignore
        }
        setDraggingProbe(false);
      }
    },
    [draggingProbe],
  );

  const spec = TAYLOR_TARGETS[target];
  const fVal = spec.fn(probeX);
  const pVal = spec.taylor(probeX, order);
  const absErr = Math.abs(fVal - pVal);

  return (
    <div className="relative w-full h-full">
      <CanvasStage2D
        onRender={onRender}
        animate
        cursor={draggingProbe ? 'grabbing' : 'ew-resize'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />

      {/* Crisp Top-Right Live Comparison HUD */}
      <div className="pointer-events-none absolute top-3 right-3 z-10 w-60 rounded-xl border border-slate-700/70 bg-[#0B0E14]/86 p-3 backdrop-blur-md shadow-xl space-y-2 text-xs font-mono">
        <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-1.5">
          <span>目标函数: {spec.label}</span>
          <span className="text-[#F7D060] font-bold">阶数 N = {order}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#58C4DD]">真实值 f({probeX.toFixed(1)})</span>
          <span className="text-[#58C4DD] font-semibold">{fVal.toFixed(4)}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#F7D060]">泰勒值 P_{order}({probeX.toFixed(1)})</span>
          <span className="text-[#F7D060] font-semibold">
            {Math.abs(pVal) > 999 ? pVal.toExponential(2) : pVal.toFixed(4)}
          </span>
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
          <span className="text-slate-400">截断误差 |f - P|</span>
          <span className={absErr < 0.05 ? 'text-[#83C167] font-bold' : 'text-[#FC6255] font-bold'}>
            {absErr < 0.0001
              ? '< 0.0001'
              : absErr > 999
                ? absErr.toExponential(2)
                : absErr.toFixed(4)}
          </span>
        </div>
      </div>
    </div>
  );
};
