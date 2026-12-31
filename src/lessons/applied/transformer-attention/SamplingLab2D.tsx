import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { soundEngine } from '@/engine/audio/sound';
import { clamp, softmax } from '@/engine/math/core';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas } from '@/engine/stage2d/drawPrimitives';
import { CANDIDATE_TOKENS, SAMPLING_PROMPT } from './data';

export interface SamplingLab2DProps {
  temperature: number;
  topP: number;
  rollTrigger: number;
  lastSampledId: string | null;
  onSampledToken: (tokenId: string) => void;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

export function computeTopPMask(probs: number[], topP: number): {
  included: boolean[];
  cumulative: number[];
  cutoffIndex: number;
  renormalized: number[];
} {
  const included: boolean[] = [];
  const cumulative: number[] = [];
  let acc = 0;
  let cutoffIndex = probs.length - 1;
  let reached = false;

  for (let i = 0; i < probs.length; i++) {
    acc += probs[i];
    cumulative.push(acc);
    if (!reached) {
      included.push(true);
      cutoffIndex = i;
      if (acc >= topP - 1e-6) {
        reached = true;
      }
    } else {
      included.push(false);
    }
  }

  const keptSum = probs.reduce((s, p, idx) => (included[idx] ? s + p : s), 0) || 1;
  const renormalized = probs.map((p, idx) => (included[idx] ? p / keptSum : 0));
  return { included, cumulative, cutoffIndex, renormalized };
}

export function computeEntropyBits(probs: number[]): number {
  let h = 0;
  for (const p of probs) {
    if (p > 1e-9) {
      h -= p * Math.log2(p);
    }
  }
  return h;
}

export const SamplingLab2D: React.FC<SamplingLab2DProps> = ({
  temperature,
  topP,
  rollTrigger,
  lastSampledId,
  onSampledToken,
}) => {
  const logits = useMemo(() => CANDIDATE_TOKENS.map((t) => t.logit), []);
  const rawProbs = useMemo(() => softmax(logits, temperature), [logits, temperature]);
  const nucleus = useMemo(() => computeTopPMask(rawProbs, topP), [rawProbs, topP]);
  const entropyBits = useMemo(
    () => computeEntropyBits(nucleus.renormalized),
    [nucleus.renormalized],
  );
  const perplexity = Math.pow(2, entropyBits);

  const smoothProbsRef = useRef<number[]>([...rawProbs]);
  const particlesRef = useRef<BurstParticle[]>([]);
  const barCentersRef = useRef<Array<{ x: number; y: number }>>([]);

  // Roulette sampling animation state
  const rouletteRef = useRef<{
    active: boolean;
    highlightIdx: number;
    winnerIdx: number;
    stepsRemaining: number;
    timer: number;
    stepInterval: number;
    celebrateTimer: number;
  }>({
    active: false,
    highlightIdx: -1,
    winnerIdx: -1,
    stepsRemaining: 0,
    timer: 0,
    stepInterval: 0.045,
    celebrateTimer: 0,
  });

  const onSampledRef = useRef(onSampledToken);
  onSampledRef.current = onSampledToken;

  const stateRef = useRef({
    temperature,
    topP,
    rawProbs,
    nucleus,
    entropyBits,
    perplexity,
    lastSampledId,
  });
  stateRef.current = {
    temperature,
    topP,
    rawProbs,
    nucleus,
    entropyBits,
    perplexity,
    lastSampledId,
  };

  // Start animated roulette roll whenever rollTrigger increments
  const lastTriggerRef = useRef(rollTrigger);
  useEffect(() => {
    if (rollTrigger === lastTriggerRef.current) return;
    lastTriggerRef.current = rollTrigger;

    const { nucleus: curNucleus } = stateRef.current;
    // Sample winner from Top-p renormalized distribution
    const r = Math.random();
    let acc = 0;
    let winner = 0;
    for (let i = 0; i < curNucleus.renormalized.length; i++) {
      acc += curNucleus.renormalized[i];
      if (r <= acc) {
        winner = i;
        break;
      }
    }

    const activeIndices = curNucleus.included
      .map((inc, idx) => (inc ? idx : -1))
      .filter((idx) => idx >= 0);

    const totalSteps = Math.max(8, activeIndices.length * 3 + 4);
    rouletteRef.current = {
      active: true,
      highlightIdx: activeIndices[0] ?? 0,
      winnerIdx: winner,
      stepsRemaining: totalSteps,
      timer: 0,
      stepInterval: 0.042,
      celebrateTimer: 0,
    };
  }, [rollTrigger]);

  const spawnBurst = (idx: number) => {
    const pos = barCentersRef.current[idx];
    if (!pos) return;
    const color = CANDIDATE_TOKENS[idx]?.color ?? '#F7D060';
    for (let k = 0; k < 24; k++) {
      const ang = (Math.PI * 2 * k) / 24 + (Math.random() - 0.5) * 0.3;
      const spd = 65 + Math.random() * 145;
      particlesRef.current.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        color,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
      });
    }
  };

  const renderFrame = useCallback(({ ctx, width, height, timeSec, dtSec }: CanvasRenderInfo) => {
    const {
      temperature: curT,
      topP: curTopP,
      rawProbs: targetProbs,
      nucleus: curNucleus,
      entropyBits: curH,
      perplexity: curPPL,
      lastSampledId: curSampledId,
    } = stateRef.current;

    clearCinemaCanvas(ctx, width, height);

    // Smoothly damp bar probabilities
    const alpha = 1 - Math.exp(-12 * dtSec);
    for (let i = 0; i < targetProbs.length; i++) {
      smoothProbsRef.current[i] += (targetProbs[i] - smoothProbsRef.current[i]) * alpha;
    }

    // Step roulette animation
    const rl = rouletteRef.current;
    if (rl.active) {
      rl.timer += dtSec;
      if (rl.timer >= rl.stepInterval) {
        rl.timer = 0;
        rl.stepsRemaining -= 1;
        const activeIndices = curNucleus.included
          .map((inc, idx) => (inc ? idx : -1))
          .filter((idx) => idx >= 0);

        if (rl.stepsRemaining <= 0) {
          rl.active = false;
          rl.highlightIdx = rl.winnerIdx;
          rl.celebrateTimer = 1.4;
          soundEngine.playBeatChime();
          spawnBurst(rl.winnerIdx);
          const winToken = CANDIDATE_TOKENS[rl.winnerIdx];
          if (winToken) {
            onSampledRef.current(winToken.id);
          }
        } else {
          // Ease out interval as roulette slows down
          rl.stepInterval = Math.min(0.18, rl.stepInterval * 1.11);
          const curPos = activeIndices.indexOf(rl.highlightIdx);
          const nextPos = (curPos + 1) % Math.max(1, activeIndices.length);
          rl.highlightIdx =
            rl.stepsRemaining === 1
              ? rl.winnerIdx
              : (activeIndices[nextPos] ?? 0);
          soundEngine.playTick(540 + rl.highlightIdx * 65);
        }
      }
    } else if (rl.celebrateTimer > 0) {
      rl.celebrateTimer = Math.max(0, rl.celebrateTimer - dtSec);
    }

    // Layout geometry
    const padX = Math.max(18, Math.min(34, width * 0.04));
    const topY = 58;
    const bottomReserve = 62;
    const usableW = Math.max(320, width - padX * 2);
    const usableH = Math.max(240, height - topY - bottomReserve);

    // -------------------------------------------------------------------------
    // Top Prompt Banner + Entropy/Perplexity HUD
    // -------------------------------------------------------------------------
    const bannerH = 58;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 18, 30, 0.84)';
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(padX, topY, usableW, bannerH, 14);
    ctx.fill();
    ctx.stroke();

    // Sentence prompt on left
    const activeToken =
      rl.active && rl.highlightIdx >= 0
        ? CANDIDATE_TOKENS[rl.highlightIdx]
        : curSampledId
          ? CANDIDATE_TOKENS.find((t) => t.id === curSampledId)
          : null;

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 11px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('自回归预测上下文（Next-Token Prediction）', padX + 14, topY + 9);

    ctx.fillStyle = '#EEF2F8';
    ctx.font = '700 16px "Noto Sans SC", sans-serif';
    ctx.textBaseline = 'middle';
    const promptX = padX + 14;
    const promptY = topY + 38;
    ctx.fillText(`「${SAMPLING_PROMPT}`, promptX, promptY);
    const promptW = ctx.measureText(`「${SAMPLING_PROMPT}`).width;

    // Glowing predicted token slot
    const slotX = promptX + promptW + 8;
    const slotW = 68;
    const slotH = 26;
    const slotColor = activeToken ? activeToken.color : '#FF862F';
    ctx.fillStyle = `${slotColor}24`;
    ctx.strokeStyle = slotColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(slotX, promptY - slotH * 0.5, slotW, slotH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = activeToken ? activeToken.color : '#FF862F';
    ctx.font = '700 14px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    const blink = Math.sin(timeSec * 5) > 0 ? '___' : '   ';
    ctx.fillText(activeToken ? activeToken.text : blink, slotX + slotW * 0.5, promptY + 0.5);

    ctx.fillStyle = '#EEF2F8';
    ctx.font = '700 16px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('」', slotX + slotW + 5, promptY);

    // Entropy & Perplexity readouts on right
    const modeLabel =
      curT < 0.45 ? '极度保守 · 确定性' : curT < 1.15 ? '自然平衡 · 流畅' : '高温发散 · 创意';
    const modeColor = curT < 0.45 ? '#58C4DD' : curT < 1.15 ? '#83C167' : '#FF862F';

    if (usableW > 460) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = modeColor;
      ctx.font = '700 11px "Noto Sans SC", sans-serif';
      ctx.fillText(`T = ${curT.toFixed(2)} · ${modeLabel}`, padX + usableW - 14, topY + 10);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 11.5px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillText(
        `熵 H = ${curH.toFixed(2)} bits  |  困惑度 PPL = ${curPPL.toFixed(2)}`,
        padX + usableW - 14,
        topY + 31,
      );
    }
    ctx.restore();

    // -------------------------------------------------------------------------
    // Main Animated Probability Distribution Bar Chart + Top-p Cutoff
    // -------------------------------------------------------------------------
    const chartTop = topY + bannerH + 14;
    const chartH = Math.max(155, usableH - bannerH - 14);

    ctx.save();
    ctx.fillStyle = 'rgba(13, 18, 30, 0.72)';
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(padX, chartTop, usableW, chartH, 14);
    ctx.fill();
    ctx.stroke();

    const innerLeft = padX + 44;
    const innerRight = padX + usableW - 22;
    const innerTop = chartTop + 34;
    const innerBottom = chartTop + chartH - 54;
    const plotW = Math.max(200, innerRight - innerLeft);
    const plotH = Math.max(80, innerBottom - innerTop);

    // Horizontal percentage grid lines (0%, 25%, 50%, 75%, 100%)
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const tick of [0, 0.25, 0.5, 0.75, 1]) {
      const y = innerBottom - tick * plotH;
      ctx.strokeStyle = tick === 0 ? 'rgba(148, 163, 184, 0.45)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = tick === 0 ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(innerLeft, y);
      ctx.lineTo(innerRight, y);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.fillText(`${Math.round(tick * 100)}%`, innerLeft - 8, y);
    }

    // Horizontal Top-p threshold line on cumulative axis
    const topPY = innerBottom - clamp(curTopP, 0, 1) * plotH;
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(247, 208, 96, 0.58)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(innerLeft, topPY);
    ctx.lineTo(innerRight, topPY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#F7D060';
    ctx.font = '700 10.5px "JetBrains Mono", "Noto Sans SC", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`Top-p 累积阈值 = ${(curTopP * 100).toFixed(0)}%`, innerRight - 4, topPY - 4);

    // Bars geometry
    const n = CANDIDATE_TOKENS.length;
    const slotSpan = plotW / n;
    const barW = Math.min(68, slotSpan * 0.58);
    const centers: Array<{ x: number; y: number }> = [];
    const cumPoints: Array<{ x: number; y: number }> = [];

    // Shade excluded Top-p region if any token is cut off
    if (curNucleus.cutoffIndex < n - 1) {
      const cutX = innerLeft + (curNucleus.cutoffIndex + 1) * slotSpan;
      ctx.save();
      ctx.fillStyle = 'rgba(252, 98, 85, 0.08)';
      ctx.fillRect(cutX, innerTop - 6, innerRight - cutX, plotH + 6);

      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#FC6255';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cutX, innerTop - 6);
      ctx.lineTo(cutX, innerBottom);
      ctx.stroke();

      ctx.fillStyle = '#FC6255';
      ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('✂ Top-p 截断区', cutX + 6, innerTop - 2);
      ctx.restore();
    }

    CANDIDATE_TOKENS.forEach((tok, idx) => {
      const p = clamp(smoothProbsRef.current[idx] ?? 0, 0, 1);
      const included = curNucleus.included[idx];
      const cx = innerLeft + (idx + 0.5) * slotSpan;
      const bx = cx - barW * 0.5;
      const bh = Math.max(3, p * plotH);
      const by = innerBottom - bh;

      centers.push({ x: cx, y: by });

      const cumVal = curNucleus.cumulative[idx] ?? 1;
      cumPoints.push({ x: cx, y: innerBottom - clamp(cumVal, 0, 1) * plotH });

      const isRouletteHit = rl.active && rl.highlightIdx === idx;
      const isWinnerGlow =
        !rl.active &&
        ((rl.celebrateTimer > 0 && rl.winnerIdx === idx) ||
          (curSampledId !== null && tok.id === curSampledId));

      ctx.save();
      if (isRouletteHit || isWinnerGlow) {
        ctx.shadowColor = isRouletteHit ? '#F7D060' : tok.color;
        ctx.shadowBlur = isRouletteHit ? 22 : 16;
      }

      // Bar fill gradient
      const grad = ctx.createLinearGradient(0, by, 0, innerBottom);
      if (included) {
        grad.addColorStop(0, tok.color);
        grad.addColorStop(1, `${tok.color}55`);
      } else {
        grad.addColorStop(0, 'rgba(100, 116, 139, 0.45)');
        grad.addColorStop(1, 'rgba(51, 65, 85, 0.25)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, bh, [7, 7, 2, 2]);
      ctx.fill();

      // Diagonal hatch if truncated by Top-p
      if (!included) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(bx, by, barW, bh, [7, 7, 2, 2]);
        ctx.clip();
        ctx.strokeStyle = 'rgba(252, 98, 85, 0.38)';
        ctx.lineWidth = 1.2;
        for (let s = -bh; s < barW + bh; s += 8) {
          ctx.beginPath();
          ctx.moveTo(bx + s, by);
          ctx.lineTo(bx + s - bh, by + bh);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Highlight outline during roulette or winner
      if (isRouletteHit || isWinnerGlow) {
        ctx.strokeStyle = isRouletteHit ? '#F7D060' : '#FFFFFF';
        ctx.lineWidth = isRouletteHit ? 2.6 : 2;
        ctx.beginPath();
        ctx.roundRect(bx - 1, by - 1, barW + 2, bh + 2, [8, 8, 2, 2]);
        ctx.stroke();
      }
      ctx.restore();

      // Probability % above bar
      ctx.fillStyle = included ? '#EEF2F8' : '#64748B';
      ctx.font = '700 11.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${(p * 100).toFixed(1)}%`, cx, by - 6);

      // Token word label below x-axis
      ctx.fillStyle = included ? tok.color : '#64748B';
      ctx.font = '700 13px "Noto Sans SC", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(tok.text, cx, innerBottom + 8);

      // Raw Logit badge underneath
      ctx.fillStyle = '#64748B';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      const logitStr = tok.logit >= 0 ? `z=+${tok.logit.toFixed(1)}` : `z=${tok.logit.toFixed(1)}`;
      ctx.fillText(included ? logitStr : '已截断', cx, innerBottom + 27);
    });

    barCentersRef.current = centers;

    // Cumulative probability polyline overlay
    if (cumPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      cumPoints.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      cumPoints.forEach((pt, idx) => {
        ctx.fillStyle = curNucleus.included[idx] ? '#F7D060' : '#64748B';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.3, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Legend top-left inside chart
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 10.5px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('柱高 = Softmax 概率 P(wᵢ)   ·   黄折线 = 累积概率', padX + 14, chartTop + 10);

    // Celebratory burst particles on sampled token
    const nextParticles: BurstParticle[] = [];
    for (const pt of particlesRef.current) {
      pt.life += dtSec;
      if (pt.life < pt.maxLife) {
        pt.x += pt.vx * dtSec;
        pt.y += pt.vy * dtSec;
        pt.vy += 260 * dtSec; // gentle gravity
        const fade = 1 - pt.life / pt.maxLife;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.fillStyle = pt.color;
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2 * fade + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        nextParticles.push(pt);
      }
    }
    particlesRef.current = nextParticles;

    ctx.restore();
  }, []);

  return <CanvasStage2D onRender={renderFrame} animate={true} />;
};
