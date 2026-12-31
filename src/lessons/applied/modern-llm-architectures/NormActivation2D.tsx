import React, { useCallback, useRef } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas, drawMathBadge } from '@/engine/stage2d/drawPrimitives';
import { clamp, gelu, rmsNorm, silu, type Vec2 } from '@/engine/math/core';

export interface NormActivation2DProps {
  /** Scale factor spreading the raw pre-RMSNorm 2D token vectors (0.3 .. 3.2) */
  spreadScale: number;
  /** Learned RMSNorm scaling parameter gamma (0.6 .. 1.6) */
  gamma: number;
  /** 0 = raw vectors, 1 = fully projected onto RMSNorm circle */
  normBlend: number;
  /** Interactive x probe along the activation function curves (-4 .. 4) */
  probeX: number;
  /** SwiGLU gate weight W1 */
  gateW1: number;
  /** SwiGLU linear signal weight W3 */
  signalW3: number;
  onChangeProbeX?: (x: number) => void;
  onUserInteract?: () => void;
}

// Deterministic vivid cloud of raw 2D feature vectors (various directions and wild magnitudes)
const BASE_VECTORS: Array<{ v: Vec2; color: string; isHero?: boolean }> = [
  { v: [1.95, 1.35], color: '#F7D060', isHero: true },
  { v: [0.42, 0.31], color: '#58C4DD' },
  { v: [-1.75, 1.25], color: '#FC6255' },
  { v: [-0.36, -0.52], color: '#83C167' },
  { v: [2.25, -0.65], color: '#F472B6' },
  { v: [-2.1, -1.45], color: '#FF862F' },
  { v: [0.55, -1.95], color: '#5CD0B3' },
  { v: [-0.85, 2.2], color: '#9A72AC' },
  { v: [1.35, -1.65], color: '#58C4DD' },
  { v: [-1.45, 0.38], color: '#83C167' },
  { v: [0.22, 0.85], color: '#F472B6' },
  { v: [-0.95, -1.8], color: '#F7D060' },
  { v: [1.65, 0.28], color: '#FC6255' },
  { v: [-0.25, -0.28], color: '#5CD0B3' },
];

export const NormActivation2D: React.FC<NormActivation2DProps> = ({
  spreadScale,
  gamma,
  normBlend,
  probeX,
  gateW1,
  signalW3,
  onChangeProbeX,
  onUserInteract,
}) => {
  const draggingProbeRef = useRef(false);
  const plotBoundsRef = useRef({ left: 50, right: 400, top: 260, bottom: 480 });

  const xMin = -4.0;
  const xMax = 4.0;

  const updateProbeFromScreenX = useCallback(
    (sx: number) => {
      const b = plotBoundsRef.current;
      const t = clamp((sx - b.left) / Math.max(1, b.right - b.left), 0, 1);
      const nextX = xMin + t * (xMax - xMin);
      onChangeProbeX?.(Number(nextX.toFixed(2)));
    },
    [onChangeProbeX],
  );

  const onRender = useCallback(
    ({ ctx, width, height, timeSec }: CanvasRenderInfo) => {
      clearCinemaCanvas(ctx, width, height);

      const splitY = Math.floor(height * 0.48);

      // Horizontal glowing divider between Top (RMSNorm) and Bottom (SwiGLU)
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(16, splitY);
      ctx.lineTo(width - 16, splitY);
      ctx.stroke();
      ctx.restore();

      // ================================================================
      // TOP PANEL: RMSNorm 2D Vector Cloud -> Radius sqrt(d)*gamma Ring
      // ================================================================
      const topH = splitY;
      const padTop = 44; // room for top overlay pill
      const panelCenterY = padTop + (topH - padTop - 10) * 0.52;
      const ringWorldR = Math.SQRT2 * gamma;
      const worldExtent = 3.6;
      const topScale = Math.min((topH - padTop - 22) / (worldExtent * 1.95), (width * 0.34) / (worldExtent * 1.95));

      const leftCx = width * 0.27;
      const rightCx = width * 0.73;

      // Subpanel titles
      ctx.save();
      ctx.font = '700 12px "Noto Sans SC", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FC6255';
      ctx.fillText('① 归一化前：发散的原始激活向量 x', leftCx, padTop + 6);
      ctx.fillStyle = '#83C167';
      ctx.fillText(`② RMSNorm 稳压后：锁定半径 γ√2 = ${ringWorldR.toFixed(2)}`, rightCx, padTop + 6);
      ctx.restore();

      // Helper to draw a crisp mini 2D coordinate circle frame
      const drawMiniAxes = (cx: number, cy: number, accentRing: boolean) => {
        ctx.save();
        // Subtle radial background
        const rad = topScale * 3.1;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        for (let r = 1; r <= 3; r++) {
          ctx.beginPath();
          ctx.arc(cx, cy, r * topScale, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Axes
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.beginPath();
        ctx.moveTo(cx - rad, cy);
        ctx.lineTo(cx + rad, cy);
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx, cy + rad);
        ctx.stroke();

        // Target RMSNorm circle radius = sqrt(2) * gamma
        ctx.beginPath();
        ctx.arc(cx, cy, ringWorldR * topScale, 0, Math.PI * 2);
        if (accentRing) {
          ctx.strokeStyle = '#83C167';
          ctx.lineWidth = 2.6;
          ctx.shadowColor = '#83C167';
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(131, 193, 103, 0.06)';
          ctx.fill();
        } else {
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = 'rgba(131, 193, 103, 0.45)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      };

      drawMiniAxes(leftCx, panelCenterY, false);
      drawMiniAxes(rightCx, panelCenterY, true);

      // Center transformation flow arrow between left & right spaces
      const midX = width * 0.5;
      ctx.save();
      const arrowLeft = leftCx + topScale * 2.55;
      const arrowRight = rightCx - topScale * 2.55;
      if (arrowRight - arrowLeft > 42) {
        const grad = ctx.createLinearGradient(arrowLeft, panelCenterY, arrowRight, panelCenterY);
        grad.addColorStop(0, '#FC6255');
        grad.addColorStop(1, '#83C167');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(arrowLeft, panelCenterY);
        ctx.lineTo(arrowRight - 10, panelCenterY);
        ctx.stroke();

        ctx.fillStyle = '#83C167';
        ctx.beginPath();
        ctx.moveTo(arrowRight, panelCenterY);
        ctx.lineTo(arrowRight - 11, panelCenterY - 5.5);
        ctx.lineTo(arrowRight - 11, panelCenterY + 5.5);
        ctx.closePath();
        ctx.fill();

        // Moving pulse dot along flow arrow
        const pT = (timeSec * 0.75) % 1;
        const px = arrowLeft + (arrowRight - 10 - arrowLeft) * pT;
        ctx.fillStyle = '#F7D060';
        ctx.shadowColor = '#F7D060';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, panelCenterY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        drawMathBadge(ctx, 'y = (x / RMS(x)) · γ', midX, panelCenterY - 24, '#5CD0B3');
      }
      ctx.restore();

      // Compute and render raw & normalized points using rmsNorm from @/engine/math/core
      let heroRawLen = 0;
      let heroNormLen = 0;

      for (const item of BASE_VECTORS) {
        const rx = item.v[0] * spreadScale;
        const ry = item.v[1] * spreadScale;
        const normed = rmsNorm([rx, ry]);
        const nx = normed[0] * gamma;
        const ny = normed[1] * gamma;

        // Blended right-side vector (so user can animate or inspect exact projection)
        const bx = rx + (nx - rx) * normBlend;
        const by = ry + (ny - ry) * normBlend;

        const rawLen = Math.hypot(rx, ry);
        const normLen = Math.hypot(nx, ny);
        if (item.isHero) {
          heroRawLen = rawLen;
          heroNormLen = normLen;
        }

        // Left panel: raw scattered vector
        const lsx = leftCx + clamp(rx, -3.25, 3.25) * topScale;
        const lsy = panelCenterY - clamp(ry, -3.0, 3.0) * topScale;

        ctx.save();
        ctx.strokeStyle = item.isHero ? item.color : `${item.color}66`;
        ctx.lineWidth = item.isHero ? 2.6 : 1.3;
        ctx.beginPath();
        ctx.moveTo(leftCx, panelCenterY);
        ctx.lineTo(lsx, lsy);
        ctx.stroke();

        ctx.fillStyle = item.color;
        if (item.isHero) {
          ctx.shadowColor = item.color;
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.arc(lsx, lsy, item.isHero ? 5.5 : 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Right panel: projection ray from raw ghost to RMSNorm ring
        const ghostX = rightCx + clamp(rx, -3.25, 3.25) * topScale;
        const ghostY = panelCenterY - clamp(ry, -3.0, 3.0) * topScale;
        const rsx = rightCx + clamp(bx, -3.25, 3.25) * topScale;
        const rsy = panelCenterY - clamp(by, -3.0, 3.0) * topScale;

        ctx.save();
        // Dashed projection path from raw position onto circle
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = `${item.color}44`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ghostX, ghostY);
        ctx.lineTo(rsx, rsy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Stabilized vector from origin to ring
        ctx.strokeStyle = item.isHero ? '#83C167' : `${item.color}AA`;
        ctx.lineWidth = item.isHero ? 2.8 : 1.5;
        ctx.beginPath();
        ctx.moveTo(rightCx, panelCenterY);
        ctx.lineTo(rsx, rsy);
        ctx.stroke();

        ctx.fillStyle = item.isHero ? '#F7D060' : item.color;
        if (item.isHero) {
          ctx.shadowColor = '#F7D060';
          ctx.shadowBlur = 12;
        }
        ctx.beginPath();
        ctx.arc(rsx, rsy, item.isHero ? 5.8 : 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Live magnitude comparison badges on top panel
      drawMathBadge(
        ctx,
        `‖x*‖ = ${heroRawLen.toFixed(2)}`,
        leftCx,
        splitY - 16,
        heroRawLen > 2.2 || heroRawLen < 0.7 ? '#FC6255' : '#F7D060',
      );
      drawMathBadge(
        ctx,
        `‖RMSNorm(x*)‖ = ${heroNormLen.toFixed(2)} (恒稳!)`,
        rightCx,
        splitY - 16,
        '#83C167',
      );

      // ================================================================
      // BOTTOM PANEL: ReLU vs GELU vs SiLU vs SwiGLU + Gate Valve Animation
      // ================================================================
      const botTop = splitY + 12;
      const botBottom = height - 48; // leave room for bottom subtitle caption
      const plotLeft = 52;
      const plotRight = Math.max(plotLeft + 210, Math.floor(width * 0.61));
      const plotTop = botTop + 26;
      const plotBottom = Math.max(plotTop + 95, botBottom - 16);
      plotBoundsRef.current = { left: plotLeft, right: plotRight, top: plotTop, bottom: plotBottom };

      const yMin = -1.6;
      const yMax = 4.6;
      const toPlotX = (x: number) => plotLeft + ((x - xMin) / (xMax - xMin)) * (plotRight - plotLeft);
      const toPlotY = (y: number) => plotBottom - ((y - yMin) / (yMax - yMin)) * (plotBottom - plotTop);

      // Bottom-left Title
      ctx.save();
      ctx.font = '700 12px "Noto Sans SC", "Inter", sans-serif';
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.fillText('③ 激活函数演进：ReLU → GELU → SiLU → SwiGLU（拖拽探测线）', plotLeft, botTop + 12);
      ctx.restore();

      // Plot Frame & Grid
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(plotLeft, plotTop, plotRight - plotLeft, plotBottom - plotTop, 10);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(plotLeft, plotTop, plotRight - plotLeft, plotBottom - plotTop, 10);
      ctx.clip();

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      for (let gx = -3; gx <= 3; gx++) {
        const sx = toPlotX(gx);
        ctx.beginPath();
        ctx.moveTo(sx, plotTop);
        ctx.lineTo(sx, plotBottom);
        ctx.stroke();
      }
      for (let gy = -1; gy <= 4; gy++) {
        const sy = toPlotY(gy);
        ctx.beginPath();
        ctx.moveTo(plotLeft, sy);
        ctx.lineTo(plotRight, sy);
        ctx.stroke();
      }

      // Zero axes
      const zeroX = toPlotX(0);
      const zeroY = toPlotY(0);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(plotLeft, zeroY);
      ctx.lineTo(plotRight, zeroY);
      ctx.moveTo(zeroX, plotTop);
      ctx.lineTo(zeroX, plotBottom);
      ctx.stroke();

      // Activation functions
      const reluFn = (x: number) => Math.max(0, x);
      const geluFn = (x: number) => gelu(x);
      const siluFn = (x: number) => silu(x);
      const swigluFn = (x: number) => silu(x * gateW1) * (x * signalW3);

      const drawCurve = (
        fn: (x: number) => number,
        color: string,
        lineWidth: number,
        dashed = false,
        glow = false,
      ) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (dashed) ctx.setLineDash([5, 4]);
        if (glow) {
          ctx.shadowColor = color;
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        const steps = 180;
        for (let i = 0; i <= steps; i++) {
          const x = xMin + (i / steps) * (xMax - xMin);
          const y = fn(x);
          const sx = toPlotX(x);
          const sy = toPlotY(y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawCurve(reluFn, '#94A3B8', 1.8, true, false);
      drawCurve(geluFn, '#58C4DD', 2.1, false, false);
      drawCurve(siluFn, '#F7D060', 2.1, false, false);
      drawCurve(swigluFn, '#F472B6', 3.0, false, true);

      // Interactive Probe vertical cursor
      const pSx = toPlotX(probeX);
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pSx, plotTop);
      ctx.lineTo(pSx, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      const pRelu = reluFn(probeX);
      const pGelu = geluFn(probeX);
      const pSilu = siluFn(probeX);
      const pSwiglu = swigluFn(probeX);

      const dots: Array<{ y: number; color: string; r: number }> = [
        { y: pRelu, color: '#94A3B8', r: 4 },
        { y: pGelu, color: '#58C4DD', r: 4.5 },
        { y: pSilu, color: '#F7D060', r: 4.5 },
        { y: pSwiglu, color: '#F472B6', r: 6 },
      ];
      for (const d of dots) {
        const sy = toPlotY(d.y);
        if (sy >= plotTop - 8 && sy <= plotBottom + 8) {
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(pSx, sy, d.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0B0E14';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Legend inside top-left of plot
      const legendItems = [
        { label: `ReLU=${pRelu.toFixed(2)}`, color: '#94A3B8' },
        { label: `GELU=${pGelu.toFixed(2)}`, color: '#58C4DD' },
        { label: `SiLU=${pSilu.toFixed(2)}`, color: '#F7D060' },
        { label: `SwiGLU=${pSwiglu.toFixed(2)}`, color: '#F472B6' },
      ];
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      legendItems.forEach((leg, i) => {
        const ly = plotTop + 14 + i * 16;
        ctx.fillStyle = leg.color;
        ctx.fillRect(plotLeft + 10, ly - 3, 10, 6);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(leg.label, plotLeft + 25, ly);
      });

      ctx.restore(); // end clip

      // Probe x badge below plot
      drawMathBadge(ctx, `x = ${probeX.toFixed(2)}`, clamp(pSx, plotLeft + 36, plotRight - 36), plotBottom + 2, '#F7D060');

      // ================================================================
      // BOTTOM-RIGHT: SwiGLU Dynamic Signal Gating Valve Diagram
      // ================================================================
      const valveLeft = plotRight + 18;
      const valveRight = width - 18;
      const valveW = valveRight - valveLeft;
      const valveH = plotBottom - plotTop;

      if (valveW > 140 && valveH > 80) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(valveLeft, plotTop, valveW, valveH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
        ctx.fillStyle = '#F472B6';
        ctx.textAlign = 'center';
        ctx.fillText('SwiGLU 双路门控阀门', valveLeft + valveW * 0.5, plotTop + 16);

        const inX = valveLeft + 24;
        const midY = plotTop + valveH * 0.56;
        const topY = plotTop + valveH * 0.36;
        const botY = plotTop + valveH * 0.76;
        const gateX = valveLeft + valveW * 0.45;
        const hubX = valveLeft + valveW * 0.74;
        const outX = valveRight - 16;

        const gateOpenRatio = 1 / (1 + Math.exp(-(probeX * gateW1))); // sigmoid(xW1) in (0, 1)
        const gateVal = silu(probeX * gateW1);
        const sigVal = probeX * signalW3;
        const outVal = gateVal * sigVal;

        // Input node x
        ctx.fillStyle = '#58C4DD';
        ctx.beginPath();
        ctx.arc(inX, midY, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0B0E14';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('x', inX, midY + 0.5);

        // Two pipes from input x
        ctx.strokeStyle = 'rgba(247, 208, 96, 0.7)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(inX + 11, midY);
        ctx.bezierCurveTo(inX + 26, midY, gateX - 36, topY, gateX - 20, topY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(88, 196, 221, 0.7)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(inX + 11, midY);
        ctx.bezierCurveTo(inX + 26, midY, gateX - 36, botY, gateX - 20, botY);
        ctx.stroke();

        // Top branch box: SiLU(xW1) Gate Valve
        const gateColor = gateOpenRatio > 0.55 ? '#83C167' : gateOpenRatio > 0.25 ? '#F7D060' : '#FC6255';
        ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
        ctx.strokeStyle = gateColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(gateX - 22, topY - 16, 56, 32, 8);
        ctx.fill();
        ctx.stroke();

        // Visual aperture fill bar inside gate box showing opening %
        ctx.fillStyle = `${gateColor}44`;
        ctx.beginPath();
        ctx.roundRect(gateX - 20, topY - 14, 52 * gateOpenRatio, 28, 6);
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.fillText('SiLU 阀', gateX + 6, topY - 4);
        ctx.fillStyle = gateColor;
        ctx.fillText(`${Math.round(gateOpenRatio * 100)}%开`, gateX + 6, topY + 8);

        // Bottom branch box: xW3 linear value
        ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
        ctx.strokeStyle = '#58C4DD';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(gateX - 22, botY - 15, 56, 30, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.fillText('x·W₃', gateX + 6, botY - 4);
        ctx.fillStyle = '#58C4DD';
        ctx.fillText(sigVal.toFixed(2), gateX + 6, botY + 7);

        // Pipes into Hadamard hub ⊙
        ctx.strokeStyle = gateColor;
        ctx.lineWidth = 2 + gateOpenRatio * 2;
        ctx.beginPath();
        ctx.moveTo(gateX + 34, topY);
        ctx.bezierCurveTo(hubX - 18, topY, hubX - 16, midY, hubX - 13, midY);
        ctx.stroke();

        ctx.strokeStyle = '#58C4DD';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(gateX + 34, botY);
        ctx.bezierCurveTo(hubX - 18, botY, hubX - 16, midY, hubX - 13, midY);
        ctx.stroke();

        // Flowing animated signal pulses along the pipes!
        const pulseT = (timeSec * 0.95) % 1;
        // Pulse on signal pipe (always moves)
        const sPx = gateX + 34 + (hubX - 13 - (gateX + 34)) * pulseT;
        const sPy = botY + (midY - botY) * pulseT;
        ctx.fillStyle = '#58C4DD';
        ctx.beginPath();
        ctx.arc(sPx, sPy, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Hadamard multiply hub ⊙
        ctx.fillStyle = '#0B0E14';
        ctx.strokeStyle = '#F7D060';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = '#F7D060';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(hubX, midY, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#F7D060';
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.fillText('⊙', hubX, midY + 1);

        // Output modulated stream
        const outIntensity = clamp(Math.abs(outVal) / 3.5, 0.2, 1);
        ctx.strokeStyle = '#F472B6';
        ctx.lineWidth = 1.6 + outIntensity * 3.8;
        ctx.shadowColor = '#F472B6';
        ctx.shadowBlur = 10 * outIntensity;
        ctx.beginPath();
        ctx.moveTo(hubX + 13, midY);
        ctx.lineTo(outX, midY);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Output glowing pulse whose size reflects SwiGLU output magnitude
        const oPx = hubX + 13 + (outX - (hubX + 13)) * pulseT;
        ctx.fillStyle = '#F472B6';
        ctx.beginPath();
        ctx.arc(oPx, midY, 2.5 + outIntensity * 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Output value readout
        ctx.fillStyle = '#F472B6';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`输出 ${outVal.toFixed(2)}`, valveLeft + valveW * 0.5, plotBottom - 10);

        ctx.restore();
      }
    },
    [spreadScale, gamma, normBlend, probeX, gateW1, signalW3],
  );

  return (
    <CanvasStage2D
      onRender={onRender}
      animate
      cursor="ew-resize"
      onPointerDown={({ x, y, event }) => {
        const b = plotBoundsRef.current;
        if (x >= b.left - 12 && x <= b.right + 12 && y >= b.top - 10 && y <= b.bottom + 14) {
          event.currentTarget.setPointerCapture(event.pointerId);
          draggingProbeRef.current = true;
          onUserInteract?.();
          updateProbeFromScreenX(x);
        }
      }}
      onPointerMove={({ x }) => {
        if (!draggingProbeRef.current) return;
        updateProbeFromScreenX(x);
      }}
      onPointerUp={({ event }) => {
        if (draggingProbeRef.current) {
          draggingProbeRef.current = false;
          try {
            event.currentTarget.releasePointerCapture(event.pointerId);
          } catch {
            // ignore
          }
        }
      }}
    />
  );
};
