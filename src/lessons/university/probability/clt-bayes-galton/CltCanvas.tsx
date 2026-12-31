import React, { useCallback, useEffect, useRef } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas, drawMathBadge } from '@/engine/stage2d/drawPrimitives';
import {
  clamp,
  distributionStats,
  lerp,
  normalPdf,
  sampleBaseDistribution,
  type BaseDistributionType,
} from '@/engine/math/core';
import { soundEngine } from '@/engine/audio/sound';
import { MANIM_COLORS } from '@/types/lesson';

export interface CltStats {
  sampleCount: number;
  empMean: number;
  empStd: number;
  theoMean: number;
  theoStd: number;
}

interface CltCanvasProps {
  distribution: BaseDistributionType;
  sampleSize: number;
  autoSample: boolean;
  showNormalFit: boolean;
  burstSignal: number;
  resetSignal: number;
  onStatsChange?: (stats: CltStats) => void;
}

interface FallingMeanDrop {
  x: number; // normalized [0, 1]
  t: number; // 0..1 animation from top panel to bottom panel
  samples: number[]; // individual draws in this batch (for flashing markers)
}

const HIST_BINS = 64;

const DIST_TITLES: Record<BaseDistributionType, string> = {
  uniform: '均匀分布 Uniform(0, 1)',
  skewed: '强右偏分布 Power-Law Skewed',
  bimodal: '双峰分布 Bimodal Mixture',
  'u-shaped': '极端 U 形分布 Arcsine(0, 1)',
};

/** Exact normalized PDF curve shape on x in (0, 1) matching sampleBaseDistribution in core.ts */
function populationPdf(type: BaseDistributionType, x: number): number {
  const cx = clamp(x, 0.015, 0.985);
  switch (type) {
    case 'uniform':
      return 1.0;
    case 'skewed': {
      // X = U^2.6 => f(x) = (1/2.6) * x^(1/2.6 - 1)
      const val = (1 / 2.6) * Math.pow(cx, 1 / 2.6 - 1);
      return Math.min(val, 4.2);
    }
    case 'bimodal': {
      const tri = (center: number, w: number) => Math.max(0, 1 - Math.abs(cx - center) / w) / w;
      return 0.5 * tri(0.22, 0.14) + 0.5 * tri(0.78, 0.14);
    }
    case 'u-shaped': {
      // Arcsine PDF = 1 / (pi * sqrt(x*(1-x)))
      const val = 1 / (Math.PI * Math.sqrt(cx * (1 - cx)));
      return Math.min(val, 3.6);
    }
  }
}

export const CltCanvas: React.FC<CltCanvasProps> = ({
  distribution,
  sampleSize,
  autoSample,
  showNormalFit,
  burstSignal,
  resetSignal,
  onStatsChange,
}) => {
  const distRef = useRef(distribution);
  const sampleSizeRef = useRef(sampleSize);
  const autoRef = useRef(autoSample);
  const showFitRef = useRef(showNormalFit);
  const onStatsRef = useRef(onStatsChange);

  distRef.current = distribution;
  sampleSizeRef.current = sampleSize;
  autoRef.current = autoSample;
  showFitRef.current = showNormalFit;
  onStatsRef.current = onStatsChange;

  const simRef = useRef({
    bins: new Array<number>(HIST_BINS).fill(0),
    binFlash: new Array<number>(HIST_BINS).fill(0),
    sampleCount: 0,
    sumM: 0,
    sumM2: 0,
    latestSamples: [] as number[],
    latestMean: 0.5,
    latestFlash: 0,
    drops: [] as FallingMeanDrop[],
    autoAcc: 0,
    pendingBurst: 0,
    lastStatsMs: 0,
    lastSoundMs: 0,
    fitAlpha: showNormalFit ? 1 : 0,
  });

  const resetHistogram = useCallback(() => {
    const s = simRef.current;
    s.bins = new Array<number>(HIST_BINS).fill(0);
    s.binFlash = new Array<number>(HIST_BINS).fill(0);
    s.sampleCount = 0;
    s.sumM = 0;
    s.sumM2 = 0;
    s.latestSamples = [];
    s.latestFlash = 0;
    s.drops = [];
    s.autoAcc = 0.95;
    s.pendingBurst = autoRef.current ? 180 : 0;
    const stats = distributionStats(distRef.current);
    onStatsRef.current?.({
      sampleCount: 0,
      empMean: 0,
      empStd: 0,
      theoMean: stats.mean,
      theoStd: stats.std / Math.sqrt(sampleSizeRef.current),
    });
  }, []);

  // Reset whenever distribution or sampleSize changes so histogram stays mathematically pure
  useEffect(() => {
    resetHistogram();
  }, [distribution, sampleSize, resetHistogram]);

  const prevResetRef = useRef(resetSignal);
  useEffect(() => {
    if (resetSignal !== prevResetRef.current) {
      prevResetRef.current = resetSignal;
      resetHistogram();
    }
  }, [resetSignal, resetHistogram]);

  const prevBurstRef = useRef(burstSignal);
  useEffect(() => {
    if (burstSignal !== prevBurstRef.current) {
      prevBurstRef.current = burstSignal;
      simRef.current.pendingBurst += 500;
    }
  }, [burstSignal]);

  const recordMean = useCallback((meanVal: number) => {
    const s = simRef.current;
    const idx = clamp(Math.floor(meanVal * HIST_BINS), 0, HIST_BINS - 1);
    s.bins[idx] += 1;
    s.binFlash[idx] = 1;
    s.sampleCount += 1;
    s.sumM += meanVal;
    s.sumM2 += meanVal * meanVal;
  }, []);

  const drawBatch = useCallback(
    (animateDrop: boolean) => {
      const s = simRef.current;
      const n = sampleSizeRef.current;
      const type = distRef.current;
      let sum = 0;
      const draws: number[] = [];
      for (let i = 0; i < n; i++) {
        const v = sampleBaseDistribution(type);
        sum += v;
        if (animateDrop) draws.push(v);
      }
      const meanVal = sum / n;
      if (animateDrop) {
        s.latestSamples = draws;
        s.latestMean = meanVal;
        s.latestFlash = 1;
        if (s.drops.length < 28) {
          s.drops.push({ x: meanVal, t: 0, samples: draws });
        } else {
          recordMean(meanVal);
        }
      } else {
        recordMean(meanVal);
      }
    },
    [recordMean],
  );

  const renderFrame = useCallback(
    ({ ctx, width, height, dtSec }: CanvasRenderInfo) => {
      const s = simRef.current;
      const type = distRef.current;
      const n = sampleSizeRef.current;
      const { mean: popMean, std: popStd } = distributionStats(type);
      const theoSE = popStd / Math.sqrt(n);

      s.fitAlpha = lerp(s.fitAlpha, showFitRef.current ? 1 : 0, 1 - Math.exp(-7 * dtSec));

      // Auto-sampling stream
      if (autoRef.current) {
        // Gentle visual pace early on, speeds up slightly once user has seen individual drops
        const rate = s.sampleCount < 15 ? 4.5 : s.sampleCount < 120 ? 22 : 65;
        s.autoAcc += rate * dtSec;
        const maxPerFrame = 8;
        let count = 0;
        while (s.autoAcc >= 1 && count < maxPerFrame) {
          s.autoAcc -= 1;
          drawBatch(count === 0 && s.drops.length < 18);
          count++;
        }
        if (s.autoAcc > 4) s.autoAcc = 0;
      }

      // Burst (+500) fast sampling
      if (s.pendingBurst > 0) {
        const batchCount = Math.min(s.pendingBurst, Math.max(18, Math.ceil(900 * dtSec)));
        for (let i = 0; i < batchCount; i++) {
          drawBatch(i === 0 && s.drops.length < 12);
          s.pendingBurst -= 1;
        }
      }

      // Advance animated falling mean droplets
      const nowMs = performance.now();
      const remainingDrops: FallingMeanDrop[] = [];
      for (let i = 0; i < s.drops.length; i++) {
        const d = s.drops[i];
        d.t += dtSec * 3.1;
        if (d.t >= 1) {
          recordMean(d.x);
          if (nowMs - s.lastSoundMs > 75) {
            soundEngine.playPegBounce(d.x);
            s.lastSoundMs = nowMs;
          }
        } else {
          remainingDrops.push(d);
        }
      }
      s.drops = remainingDrops;

      // Decay flashes
      const decay = Math.exp(-6 * dtSec);
      s.latestFlash *= Math.exp(-3.2 * dtSec);
      for (let i = 0; i < HIST_BINS; i++) {
        if (s.binFlash[i] > 0.005) s.binFlash[i] *= decay;
        else s.binFlash[i] = 0;
      }

      // Emit stats ~10Hz
      if (nowMs - s.lastStatsMs > 100) {
        s.lastStatsMs = nowMs;
        const m = s.sampleCount;
        const empMean = m > 0 ? s.sumM / m : 0;
        const empStd = m > 1 ? Math.sqrt(Math.max(0, s.sumM2 / m - empMean * empMean)) : 0;
        onStatsRef.current?.({
          sampleCount: m,
          empMean,
          empStd,
          theoMean: popMean,
          theoStd: theoSE,
        });
      }

      // ==========================================
      // Rendering Split Vertical Canvas
      // ==========================================
      clearCinemaCanvas(ctx, width, height);

      const topPad = 68;
      const bottomPad = 78;
      const sidePad = Math.max(36, Math.min(72, width * 0.08));
      const plotW = Math.max(200, width - sidePad * 2);
      const plotLeft = sidePad;
      const plotRight = plotLeft + plotW;

      const usableH = Math.max(240, height - topPad - bottomPad);
      const topPanelTop = topPad + 14;
      const topPanelH = usableH * 0.34;
      const topBaseY = topPanelTop + topPanelH;

      const gapH = Math.max(34, usableH * 0.12);
      const botPanelTop = topBaseY + gapH;
      const botBaseY = height - bottomPad;
      const botPanelH = Math.max(85, botBaseY - botPanelTop);

      const xToScreen = (x: number) => plotLeft + clamp(x, 0, 1) * plotW;

      // ---------- TOP PANEL: Population Distribution ----------
      // Panel header
      ctx.save();
      ctx.font = '600 12px "Inter", "Noto Sans SC", sans-serif';
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`原始总体分布 X · ${DIST_TITLES[type]}`, plotLeft, topPanelTop - 2);

      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillStyle = MANIM_COLORS.muted;
      ctx.textAlign = 'right';
      ctx.fillText(`μ = ${popMean.toFixed(2)}   σ = ${popStd.toFixed(3)}`, plotRight, topPanelTop - 2);

      // Baseline
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(plotLeft, topBaseY);
      ctx.lineTo(plotRight, topBaseY);
      ctx.stroke();

      // Compute max PDF height for clean normalization in top panel
      const samplesCount = 160;
      let maxPopPdf = 0.01;
      const pdfVals = new Float32Array(samplesCount + 1);
      for (let i = 0; i <= samplesCount; i++) {
        const xv = i / samplesCount;
        const pv = populationPdf(type, xv);
        pdfVals[i] = pv;
        if (pv > maxPopPdf) maxPopPdf = pv;
      }
      const popDrawH = topPanelH - 14;

      // Fill area under population curve
      ctx.beginPath();
      ctx.moveTo(plotLeft, topBaseY);
      for (let i = 0; i <= samplesCount; i++) {
        const sx = plotLeft + (i / samplesCount) * plotW;
        const sy = topBaseY - (pdfVals[i] / maxPopPdf) * popDrawH;
        ctx.lineTo(sx, sy);
      }
      ctx.lineTo(plotRight, topBaseY);
      ctx.closePath();

      const popGrad = ctx.createLinearGradient(0, topPanelTop, 0, topBaseY);
      popGrad.addColorStop(0, 'rgba(154, 114, 172, 0.42)');
      popGrad.addColorStop(1, 'rgba(154, 114, 172, 0.06)');
      ctx.fillStyle = popGrad;
      ctx.fill();

      // Glowing population curve outline
      ctx.strokeStyle = MANIM_COLORS.purple;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = MANIM_COLORS.purple;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      for (let i = 0; i <= samplesCount; i++) {
        const sx = plotLeft + (i / samplesCount) * plotW;
        const sy = topBaseY - (pdfVals[i] / maxPopPdf) * popDrawH;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Population mean dashed vertical line
      const popMeanX = xToScreen(popMean);
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(popMeanX, topPanelTop + 6);
      ctx.lineTo(popMeanX, topBaseY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw flashing sample markers from the latest batch of size n
      const convergeY = topBaseY + gapH * 0.72;
      if (s.latestSamples.length > 0 && s.latestFlash > 0.04) {
        const meanScreenX = xToScreen(s.latestMean);
        const alpha = Math.min(1, s.latestFlash * 1.15);

        // Converging filaments from each drawn sample to their batch mean
        ctx.strokeStyle = `rgba(92, 208, 179, ${0.34 * alpha})`;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < s.latestSamples.length; i++) {
          const sx = xToScreen(s.latestSamples[i]);
          ctx.beginPath();
          ctx.moveTo(sx, topBaseY - 2);
          ctx.quadraticCurveTo((sx + meanScreenX) * 0.5, topBaseY + gapH * 0.52, meanScreenX, convergeY);
          ctx.stroke();

          // Glowing sample bead on baseline
          ctx.beginPath();
          ctx.arc(sx, topBaseY - 2, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(92, 208, 179, ${alpha})`;
          ctx.fill();
        }

        // Batch mean glowing marker
        ctx.fillStyle = `rgba(247, 208, 96, ${alpha})`;
        ctx.shadowColor = MANIM_COLORS.yellow;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(meanScreenX, convergeY, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.restore();

      // Connector label between top and bottom panels
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillStyle = 'rgba(247, 208, 96, 0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `↓  随机抽取 n = ${n} 个样本求均值  x̄ₙ = (X₁ + … + Xₙ) / ${n}  ↓`,
        plotLeft + plotW * 0.5,
        topBaseY + Math.min(16, gapH * 0.34),
      );
      ctx.restore();

      // ---------- BOTTOM PANEL: Sampling Distribution of X-bar ----------
      ctx.save();
      ctx.font = '600 12px "Inter", "Noto Sans SC", sans-serif';
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`样本均值分布 x̄ₙ  (已抽样 ${s.sampleCount} 组)`, plotLeft, botPanelTop - 2);

      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillStyle = MANIM_COLORS.yellow;
      ctx.textAlign = 'right';
      ctx.fillText(
        `理论正态 N(${popMean.toFixed(2)}, (${theoSE.toFixed(3)})²)`,
        plotRight,
        botPanelTop - 2,
      );

      // Baseline & axis ticks (0.0, 0.25, 0.5, 0.75, 1.0)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(plotLeft, botBaseY);
      ctx.lineTo(plotRight, botBaseY);
      ctx.stroke();

      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let tick = 0; tick <= 4; tick++) {
        const val = tick * 0.25;
        const tx = xToScreen(val);
        ctx.fillText(val.toFixed(2), tx, botBaseY + 5);
        ctx.beginPath();
        ctx.moveTo(tx, botBaseY);
        ctx.lineTo(tx, botBaseY + 3.5);
        ctx.stroke();
      }

      // Compute shared vertical density scale for histogram + Normal PDF
      const binWidth = 1 / HIST_BINS;
      const maxBinCount = Math.max(...s.bins, 0);
      const totalM = s.sampleCount;
      const peakTheoDensity = normalPdf(popMean, popMean, theoSE);
      const peakEmpDensity = totalM > 0 ? maxBinCount / (totalM * binWidth) : 0;
      const maxDensity =
        totalM > 0
          ? Math.max(peakEmpDensity, peakTheoDensity * 1.08, 1.2)
          : Math.max(peakTheoDensity * 1.15, 1.2);
      const histDrawH = botPanelH - 14;

      // Draw ±σ/√n shrinking width band
      const leftSeX = xToScreen(popMean - theoSE);
      const rightSeX = xToScreen(popMean + theoSE);
      ctx.fillStyle = 'rgba(247, 208, 96, 0.08)';
      ctx.fillRect(leftSeX, botPanelTop + 2, rightSeX - leftSeX, botPanelH - 2);

      // Bracket showing ±σ/√n
      const bracketY = botPanelTop + 14;
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.7)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(leftSeX, bracketY - 4);
      ctx.lineTo(leftSeX, bracketY + 4);
      ctx.moveTo(leftSeX, bracketY);
      ctx.lineTo(rightSeX, bracketY);
      ctx.moveTo(rightSeX, bracketY - 4);
      ctx.lineTo(rightSeX, bracketY + 4);
      ctx.stroke();
      drawMathBadge(
        ctx,
        `±σ/√n = ±${theoSE.toFixed(3)}`,
        clamp(popMeanX, plotLeft + 64, plotRight - 64),
        bracketY + 18,
        MANIM_COLORS.yellow,
      );

      // Draw Histogram Bars
      const pxBinW = plotW / HIST_BINS;
      for (let i = 0; i < HIST_BINS; i++) {
        const count = s.bins[i];
        if (count <= 0) continue;
        const density = count / (totalM * binWidth);
        const bh = Math.max(2, (density / maxDensity) * histDrawH);
        const bx = plotLeft + i * pxBinW;
        const by = botBaseY - bh;
        const flash = s.binFlash[i] ?? 0;

        const barGrad = ctx.createLinearGradient(0, by, 0, botBaseY);
        barGrad.addColorStop(0, flash > 0.2 ? '#93F5FF' : '#58C4DD');
        barGrad.addColorStop(1, 'rgba(35, 107, 142, 0.72)');
        ctx.fillStyle = barGrad;
        ctx.beginPath();
        ctx.roundRect(bx + 0.6, by, Math.max(2, pxBinW - 1.2), bh, [3, 3, 0, 0]);
        ctx.fill();
      }

      // Draw Gold Theoretical Normal Curve N(mu, sigma^2/n)
      if (s.fitAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = s.fitAlpha;
        ctx.strokeStyle = MANIM_COLORS.yellow;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = MANIM_COLORS.yellow;
        ctx.shadowBlur = 12;
        if (totalM === 0) ctx.setLineDash([6, 5]);
        ctx.beginPath();
        const curveSteps = 180;
        for (let i = 0; i <= curveSteps; i++) {
          const xv = i / curveSteps;
          const dens = normalPdf(xv, popMean, theoSE);
          const sx = plotLeft + xv * plotW;
          const sy = botBaseY - (dens / maxDensity) * histDrawH;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw Falling Mean Droplets traveling from Top Panel into Bottom Histogram
      for (let i = 0; i < s.drops.length; i++) {
        const d = s.drops[i];
        const sx = xToScreen(d.x);
        const startY = topBaseY + gapH * 0.45;
        const binIdx = clamp(Math.floor(d.x * HIST_BINS), 0, HIST_BINS - 1);
        const binDens = totalM > 0 ? s.bins[binIdx] / (totalM * binWidth) : 0;
        const endY = botBaseY - (binDens / maxDensity) * histDrawH;
        const sy = lerp(startY, endY, d.t * d.t);

        ctx.beginPath();
        ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = MANIM_COLORS.yellow;
        ctx.shadowColor = MANIM_COLORS.yellow;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
    },
    [drawBatch, recordMean],
  );

  return <CanvasStage2D onRender={renderFrame} animate />;
};
