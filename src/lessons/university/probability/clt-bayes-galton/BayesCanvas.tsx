import React, { useCallback, useRef, useState } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas } from '@/engine/stage2d/drawPrimitives';
import { bayesPosterior, clamp, lerp } from '@/engine/math/core';
import { useSmoothNumbers } from '@/engine/director/useDirector';
import { soundEngine } from '@/engine/audio/sound';
import { MANIM_COLORS } from '@/types/lesson';

interface BayesCanvasProps {
  prior: number; // P(H)
  sensitivity: number; // P(E|H)
  falsePositiveRate: number; // P(E|~H)
  conditionFocus: number; // 0 = show whole population square, 1 = spotlight positive evidence E
  onDirectChange?: (next: Partial<{ prior: number; sensitivity: number; falsePositiveRate: number }>) => void;
}

type DragTarget = 'none' | 'prior' | 'sensitivity' | 'fpr';

interface SquareRect {
  x: number;
  y: number;
  size: number;
}

function fmtPct(v: number): string {
  const pct = v * 100;
  if (pct < 1 && pct > 0) return `${pct.toFixed(2)}%`;
  if (pct < 10) return `${pct.toFixed(1)}%`;
  return `${pct.toFixed(1)}%`;
}

export const BayesCanvas: React.FC<BayesCanvasProps> = ({
  prior,
  sensitivity,
  falsePositiveRate,
  conditionFocus,
  onDirectChange,
}) => {
  const smooth = useSmoothNumbers(
    {
      prior,
      sensitivity,
      falsePositiveRate,
      conditionFocus,
    },
    11,
  );

  const smoothRef = useRef(smooth);
  smoothRef.current = smooth;

  const squareRef = useRef<SquareRect>({ x: 80, y: 90, size: 300 });
  const dragRef = useRef<DragTarget>('none');
  const lastTickRef = useRef(0);
  const [hoverTarget, setHoverTarget] = useState<DragTarget>('none');

  const hitTest = useCallback((px: number, py: number): DragTarget => {
    const sq = squareRef.current;
    const s = smoothRef.current;
    const splitX = sq.x + s.prior * sq.size;
    const tpTopY = sq.y + (1 - s.sensitivity) * sq.size;
    const fpTopY = sq.y + (1 - s.falsePositiveRate) * sq.size;

    const inY = py >= sq.y - 12 && py <= sq.y + sq.size + 12;
    if (inY && Math.abs(px - splitX) <= 14) {
      return 'prior';
    }
    // Left column sensitivity divider (plus generous handle tab to the left of square for tiny priors!)
    const inLeftCol = px >= sq.x - 28 && px <= Math.max(splitX, sq.x + 24);
    if (inLeftCol && Math.abs(py - tpTopY) <= 13) {
      return 'sensitivity';
    }
    // Right column false-positive divider (plus generous handle tab on right edge)
    const inRightCol = px >= Math.min(splitX, sq.x + sq.size - 24) && px <= sq.x + sq.size + 28;
    if (inRightCol && Math.abs(py - fpTopY) <= 13) {
      return 'fpr';
    }
    return 'none';
  }, []);

  const applyDrag = useCallback(
    (target: DragTarget, px: number, py: number) => {
      if (!onDirectChange || target === 'none') return;
      const sq = squareRef.current;
      const now = performance.now();
      if (now - lastTickRef.current > 45) {
        soundEngine.playTick(target === 'prior' ? 660 : 780);
        lastTickRef.current = now;
      }
      if (target === 'prior') {
        const val = clamp((px - sq.x) / sq.size, 0.005, 0.95);
        onDirectChange({ prior: Number(val.toFixed(3)) });
      } else if (target === 'sensitivity') {
        const val = clamp(1 - (py - sq.y) / sq.size, 0.05, 0.995);
        onDirectChange({ sensitivity: Number(val.toFixed(3)) });
      } else if (target === 'fpr') {
        const val = clamp(1 - (py - sq.y) / sq.size, 0.002, 0.95);
        onDirectChange({ falsePositiveRate: Number(val.toFixed(3)) });
      }
    },
    [onDirectChange],
  );

  const handlePointerDown = useCallback(
    (pos: { x: number; y: number; event: React.PointerEvent<HTMLCanvasElement> }) => {
      const target = hitTest(pos.x, pos.y);
      if (target !== 'none') {
        pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
        dragRef.current = target;
        setHoverTarget(target);
        applyDrag(target, pos.x, pos.y);
      }
    },
    [hitTest, applyDrag],
  );

  const handlePointerMove = useCallback(
    (pos: { x: number; y: number }) => {
      if (dragRef.current !== 'none') {
        applyDrag(dragRef.current, pos.x, pos.y);
      } else {
        const hit = hitTest(pos.x, pos.y);
        setHoverTarget((prev) => (prev === hit ? prev : hit));
      }
    },
    [applyDrag, hitTest],
  );

  const handlePointerUp = useCallback(
    (pos: { event: React.PointerEvent<HTMLCanvasElement> }) => {
      if (dragRef.current !== 'none') {
        try {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        } catch {
          // ignore if not captured
        }
        dragRef.current = 'none';
      }
    },
    [],
  );

  const renderFrame = useCallback(({ ctx, width, height }: CanvasRenderInfo) => {
    const s = smoothRef.current;
    const focus = clamp(s.conditionFocus, 0, 1);
    const bayes = bayesPosterior(s.prior, s.sensitivity, s.falsePositiveRate);

    clearCinemaCanvas(ctx, width, height);

    const topPad = 76;
    const bottomPad = 78;
    const usableH = Math.max(220, height - topPad - bottomPad);
    const wideLayout = width >= 660;

    // Reserve clean area for the unit square + posterior breakdown panel
    const sqSize = wideLayout
      ? Math.min(usableH - 42, width * 0.44, 380)
      : Math.min(usableH * 0.56, width - 96, 290);
    const sqX = wideLayout
      ? Math.max(52, width * 0.5 - sqSize - 24)
      : (width - sqSize) * 0.5;
    const sqY = wideLayout
      ? topPad + (usableH - sqSize) * 0.46
      : topPad + 16;

    squareRef.current = { x: sqX, y: sqY, size: sqSize };

    const splitX = sqX + s.prior * sqSize;
    const leftW = s.prior * sqSize;
    const rightW = (1 - s.prior) * sqSize;

    const tpH = s.sensitivity * sqSize;
    const fnH = (1 - s.sensitivity) * sqSize;
    const fpH = s.falsePositiveRate * sqSize;
    const tnH = (1 - s.falsePositiveRate) * sqSize;

    const tpY = sqY + fnH;
    const fpY = sqY + tnH;

    // Dimming factor for non-positive regions (FN & TN) when conditioning on E
    const dimAlpha = lerp(0.55, 0.08, focus);
    const evBoost = lerp(0.75, 1.0, focus);

    // ==========================================
    // 1. Draw the 4 Quadrants of the 1x1 Square
    // ==========================================
    ctx.save();

    // Soft outer backdrop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(sqX - 2, sqY - 2, sqSize + 4, sqSize + 4, 8);
    ctx.fill();

    // False Negative (Top-Left): H and ~E
    ctx.fillStyle = `rgba(131, 193, 103, ${0.18 * dimAlpha})`;
    ctx.fillRect(sqX, sqY, leftW, fnH);

    // True Negative (Top-Right): ~H and ~E
    ctx.fillStyle = `rgba(148, 163, 184, ${0.16 * dimAlpha})`;
    ctx.fillRect(splitX, sqY, rightW, tnH);

    // True Positive (Bottom-Left): H and E -> Glowing Teal/Green!
    const tpGrad = ctx.createLinearGradient(sqX, tpY, sqX, sqY + sqSize);
    tpGrad.addColorStop(0, `rgba(92, 208, 179, ${0.95 * evBoost})`);
    tpGrad.addColorStop(1, `rgba(131, 193, 103, ${0.88 * evBoost})`);
    ctx.fillStyle = tpGrad;
    if (focus > 0.3) {
      ctx.shadowColor = MANIM_COLORS.teal;
      ctx.shadowBlur = 16 * focus;
    }
    ctx.fillRect(sqX, tpY, Math.max(leftW, 2.5), tpH);
    ctx.shadowBlur = 0;

    // False Positive (Bottom-Right): ~H and E -> Glowing Coral Red!
    const fpGrad = ctx.createLinearGradient(splitX, fpY, splitX, sqY + sqSize);
    fpGrad.addColorStop(0, `rgba(252, 98, 85, ${0.92 * evBoost})`);
    fpGrad.addColorStop(1, `rgba(220, 62, 54, ${0.82 * evBoost})`);
    ctx.fillStyle = fpGrad;
    if (focus > 0.3) {
      ctx.shadowColor = MANIM_COLORS.red;
      ctx.shadowBlur = 14 * focus;
    }
    ctx.fillRect(splitX, fpY, rightW, fpH);
    ctx.shadowBlur = 0;

    // Highlight borders around Positive Evidence (TP & FP) when conditioned
    if (focus > 0.08) {
      ctx.strokeStyle = `rgba(167, 243, 208, ${0.95 * focus})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(sqX, tpY, Math.max(leftW, 2.5), tpH);

      ctx.strokeStyle = `rgba(254, 202, 202, ${0.9 * focus})`;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(splitX, fpY, rightW, fpH);
    }

    // Outer frame of 1x1 unit square
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(sqX, sqY, sqSize, sqSize);

    // Interactive Divider Lines + Grab Handles
    // Vertical P(H) divider
    ctx.strokeStyle = '#F7D060';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(splitX, sqY - 6);
    ctx.lineTo(splitX, sqY + sqSize + 6);
    ctx.stroke();

    // Drag knob on vertical divider
    ctx.fillStyle = '#F7D060';
    ctx.beginPath();
    ctx.arc(splitX, sqY - 6, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Left Sensitivity horizontal handle
    ctx.strokeStyle = MANIM_COLORS.teal;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sqX - 10, tpY);
    ctx.lineTo(Math.max(splitX, sqX + 6), tpY);
    ctx.stroke();
    ctx.fillStyle = MANIM_COLORS.teal;
    ctx.beginPath();
    ctx.arc(sqX - 10, tpY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Right False Positive horizontal handle
    ctx.strokeStyle = MANIM_COLORS.red;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, fpY);
    ctx.lineTo(sqX + sqSize + 10, fpY);
    ctx.stroke();
    ctx.fillStyle = MANIM_COLORS.red;
    ctx.beginPath();
    ctx.arc(sqX + sqSize + 10, fpY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // ==========================================
    // 2. Clean Axis & Quadrant Annotations
    // ==========================================
    ctx.font = '600 11px "JetBrains Mono", "Noto Sans SC", monospace';

    // Top column labels: H vs ~H
    ctx.textBaseline = 'bottom';
    if (leftW > 56) {
      ctx.fillStyle = MANIM_COLORS.green;
      ctx.textAlign = 'center';
      ctx.fillText(`H (${fmtPct(s.prior)})`, sqX + leftW * 0.5, sqY - 12);
    } else {
      // Callout shifted left so tiny 1% prior never overlaps ~H label
      ctx.fillStyle = MANIM_COLORS.green;
      ctx.textAlign = 'left';
      ctx.fillText(`← H: ${fmtPct(s.prior)}`, sqX, sqY - 14);
    }

    if (rightW > 74) {
      ctx.fillStyle = '#CBD5E1';
      ctx.textAlign = 'center';
      ctx.fillText(`¬H (${fmtPct(1 - s.prior)})`, splitX + rightW * 0.5, sqY - 12);
    } else {
      ctx.fillStyle = '#CBD5E1';
      ctx.textAlign = 'right';
      ctx.fillText(`¬H: ${fmtPct(1 - s.prior)} →`, sqX + sqSize, sqY - 14);
    }

    // Left vertical label: P(E|H)
    ctx.save();
    ctx.fillStyle = MANIM_COLORS.teal;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmtPct(s.sensitivity), sqX - 16, tpY);
    ctx.restore();

    // Right vertical label: P(E|~H)
    ctx.save();
    ctx.fillStyle = MANIM_COLORS.red;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmtPct(s.falsePositiveRate), sqX + sqSize + 16, fpY);
    ctx.restore();

    // In-quadrant text labels when space allows
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (leftW > 58 && tpH > 32) {
      ctx.fillStyle = '#071318';
      ctx.font = '700 11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillText('真阳性 TP', sqX + leftW * 0.5, tpY + tpH * 0.5 - 7);
      ctx.fillText(fmtPct(bayes.truePositive), sqX + leftW * 0.5, tpY + tpH * 0.5 + 8);
    }
    if (rightW > 64 && fpH > 26) {
      ctx.fillStyle = '#FFF5F5';
      ctx.font = '700 11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillText(`假阳性 FP · ${fmtPct(bayes.falsePositive)}`, splitX + rightW * 0.5, fpY + fpH * 0.5);
    }
    if (rightW > 70 && tnH > 36 && focus < 0.7) {
      ctx.fillStyle = `rgba(148, 163, 184, ${0.85 * (1 - focus * 0.65)})`;
      ctx.font = '500 11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillText(`真阴性 TN · ${fmtPct(bayes.trueNegative)}`, splitX + rightW * 0.5, sqY + tnH * 0.5);
    }

    // Bottom legend under square
    ctx.font = '11px "Inter", "Noto Sans SC", sans-serif';
    ctx.fillStyle = MANIM_COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('1 × 1 总体面积正方形（可直接拖拽金色/青色/红色分割线）', sqX + sqSize * 0.5, sqY + sqSize + 10);

    // ==========================================
    // 3. Posterior Spotlight Panel (TP vs FP Proportion Bar)
    // ==========================================
    const panelX = wideLayout ? sqX + sqSize + 52 : Math.max(24, (width - Math.min(width - 48, 420)) * 0.5);
    const panelW = wideLayout ? Math.max(200, Math.min(width - panelX - 24, 310)) : Math.min(width - 48, 420);
    const panelY = wideLayout ? sqY + 6 : sqY + sqSize + 36;
    const panelH = wideLayout ? sqSize - 12 : Math.max(118, height - bottomPad - panelY - 8);

    ctx.fillStyle = 'rgba(13, 18, 30, 0.86)';
    ctx.strokeStyle =
      focus > 0.5 ? 'rgba(247, 208, 96, 0.45)' : 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 14);
    ctx.fill();
    ctx.stroke();

    const innerPad = 16;
    const ix = panelX + innerPad;
    const iw = panelW - innerPad * 2;
    let cy = panelY + 18;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 11px "JetBrains Mono", "Noto Sans SC", monospace';
    ctx.fillStyle = MANIM_COLORS.yellow;
    ctx.fillText(
      focus > 0.5 ? '已聚焦阳性证据 E（新宇宙 = TP + FP）' : '观测到阳性证据 E 后的面积比值',
      ix,
      cy,
    );
    cy += 22;

    // Big Posterior Readout
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillStyle = MANIM_COLORS.teal;
    ctx.fillText(fmtPct(bayes.posteriorGivenPositive), ix, cy);

    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'right';
    ctx.fillText('后验概率 P(H | E)', ix + iw, cy + 10);
    cy += 38;

    // Horizontal Conditioned Proportion Bar: TP / (TP + FP)
    const barH = 26;
    const tpFrac = clamp(bayes.posteriorGivenPositive, 0, 1);
    const tpBarW = iw * tpFrac;
    const fpBarW = iw - tpBarW;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ix, cy, iw, barH, 6);
    ctx.clip();

    // TP slice
    ctx.fillStyle = MANIM_COLORS.teal;
    ctx.fillRect(ix, cy, tpBarW, barH);
    // FP slice
    ctx.fillStyle = MANIM_COLORS.red;
    ctx.fillRect(ix + tpBarW, cy, fpBarW, barH);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(ix, cy, iw, barH, 6);
    ctx.stroke();

    // Percentage labels inside or below bar
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    if (tpBarW > 42) {
      ctx.fillStyle = '#071318';
      ctx.textAlign = 'center';
      ctx.fillText('TP', ix + tpBarW * 0.5, cy + barH * 0.5);
    }
    if (fpBarW > 42) {
      ctx.fillStyle = '#FFF5F5';
      ctx.textAlign = 'center';
      ctx.fillText('FP', ix + tpBarW + fpBarW * 0.5, cy + barH * 0.5);
    }
    cy += barH + 14;

    // Detailed Area Breakdown (shown when tall enough)
    if (cy + 78 <= panelY + panelH) {
      ctx.textBaseline = 'top';
      ctx.font = '11px "JetBrains Mono", "Noto Sans SC", monospace';

      // TP row
      ctx.fillStyle = MANIM_COLORS.teal;
      ctx.textAlign = 'left';
      ctx.fillText('■ 真阳性 TP = P(H)·P(E|H)', ix, cy);
      ctx.textAlign = 'right';
      ctx.fillText(fmtPct(bayes.truePositive), ix + iw, cy);
      cy += 20;

      // FP row
      ctx.fillStyle = MANIM_COLORS.red;
      ctx.textAlign = 'left';
      ctx.fillText('■ 假阳性 FP = P(¬H)·P(E|¬H)', ix, cy);
      ctx.textAlign = 'right';
      ctx.fillText(fmtPct(bayes.falsePositive), ix + iw, cy);
      cy += 20;

      // Divider
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.moveTo(ix, cy);
      ctx.lineTo(ix + iw, cy);
      ctx.stroke();
      cy += 8;

      // Total positive evidence row
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.fillText('总阳性面积 P(E) = TP + FP', ix, cy);
      ctx.textAlign = 'right';
      ctx.fillText(fmtPct(bayes.evidencePositive), ix + iw, cy);
      cy += 24;

      // Visual ratio insight
      if (cy + 36 <= panelY + panelH) {
        const odds =
          bayes.falsePositive > 1e-9
            ? bayes.truePositive / bayes.falsePositive
            : 999;
        ctx.fillStyle = 'rgba(247, 208, 96, 0.9)';
        ctx.textAlign = 'left';
        ctx.font = '11px "Inter", "Noto Sans SC", sans-serif';
        const msg =
          bayes.posteriorGivenPositive < 0.25
            ? `直觉震撼：假阳性面积是真阳性的 ${(1 / Math.max(odds, 1e-4)).toFixed(1)} 倍！`
            : bayes.posteriorGivenPositive > 0.8
              ? `高置信度：真阳性面积占绝对主导（TP : FP ≈ ${odds.toFixed(1)} : 1）`
              : `面积比值：TP : FP ≈ ${odds.toFixed(2)} : 1`;
        ctx.fillText(msg, ix, cy);
      }
    }

    ctx.restore();
  }, []);

  const cursor =
    hoverTarget === 'prior'
      ? 'ew-resize'
      : hoverTarget === 'sensitivity' || hoverTarget === 'fpr'
        ? 'ns-resize'
        : 'default';

  return (
    <CanvasStage2D
      onRender={renderFrame}
      animate
      cursor={cursor}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    />
  );
};
