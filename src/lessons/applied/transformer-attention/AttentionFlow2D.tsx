import React, { useCallback, useMemo, useRef } from 'react';
import { soundEngine } from '@/engine/audio/sound';
import { clamp, scaledDotProductAttention } from '@/engine/math/core';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas } from '@/engine/stage2d/drawPrimitives';
import { ATTENTION_HEADS, SENTENCE_TOKENS, VALUE_CHANNELS } from './data';
import type { AttentionHeadId } from './data';

export type AttentionFocusMode = 'qkv' | 'scores' | 'mask-softmax' | 'aggregate';

export interface AttentionFlow2DProps {
  headId: AttentionHeadId;
  selectedToken: number;
  onSelectToken: (idx: number) => void;
  causalMask: boolean;
  showRawScores: boolean;
  scaleTemp: number; // 1.0 = canonical 1/sqrt(d_k); lower = unscaled sharp saturation
  focusMode: AttentionFocusMode;
}

interface HitRegion {
  type: 'token' | 'matrix-row';
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function heatColor(t: number): string {
  const x = clamp(t, 0, 1);
  // Deep slate -> Manim blue -> Pink -> Luminous Gold
  if (x < 0.35) {
    const u = x / 0.35;
    const r = Math.round(18 + u * (35 - 18));
    const g = Math.round(28 + u * (107 - 28));
    const b = Math.round(48 + u * (142 - 48));
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (x < 0.7) {
    const u = (x - 0.35) / 0.35;
    const r = Math.round(35 + u * (244 - 35));
    const g = Math.round(107 + u * (114 - 107));
    const b = Math.round(142 + u * (182 - 142));
    return `rgb(${r}, ${g}, ${b})`;
  }
  const u = (x - 0.7) / 0.3;
  const r = Math.round(244 + u * (247 - 244));
  const g = Math.round(114 + u * (208 - 114));
  const b = Math.round(182 + u * (96 - 182));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  borderColor = 'rgba(71, 85, 105, 0.55)',
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(13, 18, 30, 0.78)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export const AttentionFlow2D: React.FC<AttentionFlow2DProps> = ({
  headId,
  selectedToken,
  onSelectToken,
  causalMask,
  showRawScores,
  scaleTemp,
  focusMode,
}) => {
  const head = useMemo(
    () => ATTENTION_HEADS.find((h) => h.id === headId) ?? ATTENTION_HEADS[0],
    [headId],
  );

  // Real Scaled Dot-Product Attention from core math engine!
  const attnResult = useMemo(
    () =>
      scaledDotProductAttention(head.queries, head.keys, head.values, {
        causal: causalMask,
        temperature: scaleTemp,
      }),
    [head, causalMask, scaleTemp],
  );

  const hitRegionsRef = useRef<HitRegion[]>([]);
  const hoverTokenRef = useRef<number | null>(null);
  const smoothWeightsRef = useRef<number[]>(new Array(SENTENCE_TOKENS.length).fill(0));
  const smoothOutputRef = useRef<number[]>([0, 0, 0, 0]);

  const stateRef = useRef({
    head,
    attnResult,
    selectedToken,
    causalMask,
    showRawScores,
    scaleTemp,
    focusMode,
  });
  stateRef.current = {
    head,
    attnResult,
    selectedToken,
    causalMask,
    showRawScores,
    scaleTemp,
    focusMode,
  };

  const renderFrame = useCallback(({ ctx, width, height, timeSec, dtSec }: CanvasRenderInfo) => {
    const {
      head: curHead,
      attnResult: curAttn,
      selectedToken: selIdx,
      causalMask: isCausal,
      showRawScores: rawMode,
      scaleTemp: curTemp,
      focusMode: curFocus,
    } = stateRef.current;

    clearCinemaCanvas(ctx, width, height);

    const n = SENTENCE_TOKENS.length;
    const targetRowW = curAttn.weights[selIdx] ?? new Array(n).fill(0);
    const targetOut = curAttn.outputs[selIdx] ?? [0, 0, 0, 0];
    const alphaLerp = 1 - Math.exp(-10 * dtSec);

    for (let i = 0; i < n; i++) {
      smoothWeightsRef.current[i] += (targetRowW[i] - smoothWeightsRef.current[i]) * alphaLerp;
    }
    for (let d = 0; d < 4; d++) {
      smoothOutputRef.current[d] += ((targetOut[d] ?? 0) - smoothOutputRef.current[d]) * alphaLerp;
    }

    const regions: HitRegion[] = [];

    // Safe margins below top-left overlay and above bottom subtitle
    const padX = Math.max(14, Math.min(26, width * 0.025));
    const topY = 56;
    const bottomReserve = 58;
    const usableH = Math.max(260, height - topY - bottomReserve);
    const usableW = Math.max(360, width - padX * 2);

    const topPanelH = Math.floor(usableH * 0.56);
    const gapY = 12;
    const arcBandY = topY + topPanelH + gapY;
    const arcBandH = Math.max(115, usableH - topPanelH - gapY);

    const gapX = 14;
    const leftW = Math.floor(usableW * 0.46);
    const rightW = usableW - leftW - gapX;
    const leftX = padX;
    const rightX = padX + leftW + gapX;

    // =========================================================================
    // TOP-LEFT PANEL: Interactive 6x6 Scaled Dot-Product / Softmax Matrix
    // =========================================================================
    drawRoundedPanel(
      ctx,
      leftX,
      topY,
      leftW,
      topPanelH,
      curFocus === 'scores' || curFocus === 'mask-softmax'
        ? `${curHead.accentColor}88`
        : 'rgba(71, 85, 105, 0.55)',
    );

    ctx.save();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 12px "Noto Sans SC", "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const matrixTitle = rawMode
      ? '6×6 缩放点积矩阵 QKᵀ / √d_k'
      : isCausal
        ? '6×6 因果掩码 Softmax 注意力矩阵'
        : '6×6 双向 Softmax 注意力矩阵';
    ctx.fillText(matrixTitle, leftX + 12, topY + 10);

    ctx.fillStyle = curHead.accentColor;
    ctx.font = '600 10.5px "JetBrains Mono", "Noto Sans SC", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(curHead.shortName, leftX + leftW - 12, topY + 11);

    const headerOffsetLeft = 44;
    const headerOffsetTop = 44;
    const matrixAvailW = leftW - headerOffsetLeft - 14;
    const matrixAvailH = topPanelH - headerOffsetTop - 12;
    const cellW = Math.floor(Math.min(matrixAvailW / n, matrixAvailH / n * 1.45));
    const cellH = Math.floor(Math.min(matrixAvailH / n, cellW * 0.86));
    const gridW = cellW * n;
    const gridH = cellH * n;
    const gridX = leftX + headerOffsetLeft + Math.max(0, (matrixAvailW - gridW) * 0.5);
    const gridY = topY + headerOffsetTop + Math.max(0, (matrixAvailH - gridH) * 0.45);

    // Axis captions
    ctx.fillStyle = '#FC6255';
    ctx.font = '600 10px "JetBrains Mono", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let j = 0; j < n; j++) {
      const cx = gridX + j * cellW + cellW * 0.5;
      ctx.fillStyle = j === selIdx ? '#F7D060' : '#FCA5A5';
      ctx.fillText(SENTENCE_TOKENS[j].text, cx, gridY - 4);
    }

    // Draw rows & cells
    for (let i = 0; i < n; i++) {
      const ry = gridY + i * cellH;
      const isSelectedRow = i === selIdx;
      const isHovered = hoverTokenRef.current === i;

      regions.push({
        type: 'matrix-row',
        index: i,
        x: leftX + 4,
        y: ry,
        w: leftW - 8,
        h: cellH,
      });

      // Row Query Token label
      ctx.fillStyle = isSelectedRow ? '#F7D060' : isHovered ? '#FFFFFF' : '#86EFAC';
      ctx.font = isSelectedRow
        ? '700 11px "Noto Sans SC", sans-serif'
        : '600 10.5px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(SENTENCE_TOKENS[i].text, gridX - 7, ry + cellH * 0.5);

      for (let j = 0; j < n; j++) {
        const cx = gridX + j * cellW;
        const masked = isCausal && j > i;
        const rawScore = curAttn.rawScores[i][j];
        const prob = curAttn.weights[i][j];

        const pad = 1.5;
        const rx = cx + pad;
        const ryy = ry + pad;
        const rw = cellW - pad * 2;
        const rh = cellH - pad * 2;

        if (masked) {
          // Red diagonal-hatched Causal Mask (-∞ eye mask!)
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(rx, ryy, rw, rh, 4);
          ctx.fillStyle = 'rgba(252, 98, 85, 0.14)';
          ctx.fill();
          ctx.clip();

          ctx.strokeStyle = 'rgba(252, 98, 85, 0.36)';
          ctx.lineWidth = 1.3;
          const shift = (timeSec * 14) % 10;
          for (let s = -rh; s < rw + rh; s += 8) {
            ctx.beginPath();
            ctx.moveTo(rx + s + shift, ryy);
            ctx.lineTo(rx + s - rh + shift, ryy + rh);
            ctx.stroke();
          }
          ctx.restore();

          ctx.strokeStyle = 'rgba(252, 98, 85, 0.42)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(rx, ryy, rw, rh, 4);
          ctx.stroke();

          ctx.fillStyle = 'rgba(252, 165, 165, 0.85)';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(rawMode ? '−∞' : '0', cx + cellW * 0.5, ry + cellH * 0.5);
        } else {
          const normVal = rawMode
            ? clamp((rawScore / curTemp + 1.4) / 4.8, 0, 1)
            : clamp(Math.pow(prob, 0.72), 0, 1);

          ctx.fillStyle = heatColor(normVal);
          ctx.beginPath();
          ctx.roundRect(rx, ryy, rw, rh, 4);
          ctx.fill();

          if (isSelectedRow) {
            ctx.strokeStyle = prob > 0.18 ? '#F7D060' : 'rgba(247, 208, 96, 0.45)';
            ctx.lineWidth = prob > 0.18 ? 1.5 : 0.8;
            ctx.stroke();
          }

          ctx.fillStyle = normVal > 0.58 ? '#0B0E14' : '#E2E8F0';
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const label = rawMode
            ? (rawScore / curTemp).toFixed(1)
            : prob >= 0.005
              ? prob.toFixed(2).replace(/^0/, '')
              : '.00';
          ctx.fillText(label, cx + cellW * 0.5, ry + cellH * 0.5);
        }
      }

      // Active row glowing frame
      if (isSelectedRow) {
        ctx.strokeStyle = '#F7D060';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(gridX - 2, ry - 1, gridW + 4, cellH + 2, 6);
        ctx.stroke();
      }
    }
    ctx.restore();

    // =========================================================================
    // TOP-RIGHT PANEL: Context-Aware Stage Panel (QKV / Dot-Product / Weighted V)
    // =========================================================================
    drawRoundedPanel(
      ctx,
      rightX,
      topY,
      rightW,
      topPanelH,
      curFocus === 'qkv'
        ? 'rgba(131, 193, 103, 0.65)'
        : curFocus === 'aggregate'
          ? 'rgba(88, 196, 221, 0.65)'
          : 'rgba(71, 85, 105, 0.55)',
    );

    const selToken = SENTENCE_TOKENS[selIdx];

    if (curFocus === 'qkv') {
      // Beat 2: Q, K, V Projection Pipeline for Selected Token
      ctx.save();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`线性投影：将「${selToken.text}」映射为 Q / K / V`, rightX + 12, topY + 10);

      const innerX = rightX + 16;
      const innerY = topY + 38;
      const innerW = rightW - 32;
      const innerH = topPanelH - 50;

      // Left input embedding box
      const embW = Math.min(72, innerW * 0.22);
      const embH = Math.min(86, innerH * 0.64);
      const embX = innerX;
      const embY = innerY + (innerH - embH) * 0.5;

      ctx.fillStyle = `${selToken.color}22`;
      ctx.strokeStyle = selToken.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(embX, embY, embW, embH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = selToken.color;
      ctx.font = '700 14px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selToken.text, embX + embW * 0.5, embY + embH * 0.36);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('eᵢ ∈ ℝᵈ', embX + embW * 0.5, embY + embH * 0.68);

      // Three branches: W_Q (Green), W_K (Red), W_V (Blue)
      const branches = [
        {
          label: 'Q 查询',
          mat: '× W_Q',
          color: '#83C167',
          vec: curHead.queries[selIdx],
          desc: '发出检索问题',
        },
        {
          label: 'K 键标签',
          mat: '× W_K',
          color: '#FC6255',
          vec: curHead.keys[selIdx],
          desc: '自身特征名片',
        },
        {
          label: 'V 内容值',
          mat: '× W_V',
          color: '#58C4DD',
          vec: curHead.values[selIdx],
          desc: '待传递的语义',
        },
      ];

      const gateX = embX + embW + innerW * 0.16;
      const outX = gateX + Math.min(64, innerW * 0.17) + 18;
      const outW = Math.max(70, innerX + innerW - outX);
      const rowStep = innerH / 3;

      branches.forEach((br, idx) => {
        const cy = innerY + rowStep * idx + rowStep * 0.5;
        const startX = embX + embW;
        const startY = embY + embH * 0.5;

        // Wire from Embedding -> Projection Matrix
        ctx.strokeStyle = `${br.color}88`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(
          startX + 26,
          startY,
          gateX - 24,
          cy,
          gateX,
          cy,
        );
        ctx.stroke();

        // Traveling signal photon along Bézier wire
        const tPulse = (timeSec * 0.75 + idx * 0.33) % 1;
        const inv = 1 - tPulse;
        const px =
          inv * inv * inv * startX +
          3 * inv * inv * tPulse * (startX + 26) +
          3 * inv * tPulse * tPulse * (gateX - 24) +
          tPulse * tPulse * tPulse * gateX;
        const py =
          inv * inv * inv * startY +
          3 * inv * inv * tPulse * startY +
          3 * inv * tPulse * tPulse * cy +
          tPulse * tPulse * tPulse * cy;

        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = br.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Matrix box W_Q / W_K / W_V
        const gw = Math.min(58, innerW * 0.16);
        const gh = Math.min(30, rowStep * 0.65);
        ctx.fillStyle = `${br.color}22`;
        ctx.strokeStyle = br.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(gateX, cy - gh * 0.5, gw, gh, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = br.color;
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(br.mat, gateX + gw * 0.5, cy);

        // Connector to output vector bars
        ctx.strokeStyle = `${br.color}99`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(gateX + gw, cy);
        ctx.lineTo(outX - 4, cy);
        ctx.stroke();

        // 4D Output Vector mini-bars
        const barAreaH = Math.min(24, rowStep * 0.52);
        const barGap = 4;
        const barW = Math.max(10, (outW - barGap * 3) / 4);
        ctx.fillStyle = br.color;
        ctx.font = '700 10px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${br.label}  (${br.desc})`, outX, cy - barAreaH * 0.5 - 2);

        br.vec.forEach((val, d) => {
          const bx = outX + d * (barW + barGap);
          const norm = clamp((val + 0.6) / 3.2, 0.08, 1);
          ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
          ctx.beginPath();
          ctx.roundRect(bx, cy - barAreaH * 0.5 + 4, barW, barAreaH * 0.72, 3);
          ctx.fill();

          ctx.fillStyle = br.color;
          ctx.beginPath();
          ctx.roundRect(bx, cy - barAreaH * 0.5 + 4, barW * norm, barAreaH * 0.72, 3);
          ctx.fill();
        });
      });
      ctx.restore();
    } else if (curFocus === 'scores') {
      // Beat 3: Component-by-component Dot Product & 1/sqrt(d_k) Scaling Demo
      ctx.save();
      // Find highest-scoring visible Key token for selected Query
      let bestJ = 0;
      let bestScore = -Infinity;
      for (let j = 0; j < n; j++) {
        if (isCausal && j > selIdx) continue;
        if (curAttn.rawScores[selIdx][j] > bestScore) {
          bestScore = curAttn.rawScores[selIdx][j];
          bestJ = j;
        }
      }
      const qVec = curHead.queries[selIdx];
      const kVec = curHead.keys[bestJ];
      const dk = qVec.length;
      const dotSum = qVec.reduce((acc, v, d) => acc + v * kVec[d], 0);
      const scaled = dotSum / (Math.sqrt(dk) * curTemp);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `逐维点积拆解：Q(「${selToken.text}」) · K(「${SENTENCE_TOKENS[bestJ].text}」)`,
        rightX + 12,
        topY + 10,
      );

      const innerX = rightX + 14;
      const innerY = topY + 38;
      const innerW = rightW - 28;
      const innerH = topPanelH - 50;

      // 4 dimension product columns
      const colGap = 8;
      const colW = (innerW - colGap * 3) / 4;
      const cardH = Math.min(76, innerH * 0.44);

      for (let d = 0; d < 4; d++) {
        const cx = innerX + d * (colW + colGap);
        const prod = qVec[d] * kVec[d];

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = prod > 1.0 ? '#F7D060AA' : 'rgba(71, 85, 105, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(cx, innerY, colW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#83C167';
        ctx.fillText(`q${d + 1}=${qVec[d].toFixed(1)}`, cx + colW * 0.5, innerY + cardH * 0.24);
        ctx.fillStyle = '#FC6255';
        ctx.fillText(`k${d + 1}=${kVec[d].toFixed(1)}`, cx + colW * 0.5, innerY + cardH * 0.52);
        ctx.fillStyle = '#F7D060';
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.fillText(`=${prod.toFixed(2)}`, cx + colW * 0.5, innerY + cardH * 0.8);
      }

      // Scaling Formula Bar
      const sumY = innerY + cardH + 12;
      const sumH = Math.max(54, innerH - cardH - 14);
      ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
      ctx.strokeStyle = 'rgba(92, 208, 179, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(innerX, sumY, innerW, sumH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11.5px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(
        `点积和 = ${dotSum.toFixed(2)}   ÷   √d_k (${Math.sqrt(dk).toFixed(1)}×${curTemp.toFixed(2)})  =  `,
        innerX + 12,
        sumY + sumH * 0.34,
      );
      ctx.fillStyle = '#5CD0B3';
      ctx.textAlign = 'right';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(scaled.toFixed(2), innerX + innerW - 14, sumY + sumH * 0.34);

      // Softmax saturation status bar
      const maxProb = Math.max(...curAttn.weights[selIdx]);
      const satColor = maxProb > 0.92 ? '#FC6255' : '#83C167';
      const satMsg =
        maxProb > 0.92
          ? `⚠ 缩放过弱：最高权重已饱和至 ${(maxProb * 100).toFixed(1)}%（梯度接近消失）`
          : `✓ 缩放健康：最高权重 ${(maxProb * 100).toFixed(1)}%，Softmax 保持平滑可微`;
      ctx.fillStyle = satColor;
      ctx.font = '600 10.5px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(satMsg, innerX + 12, sumY + sumH * 0.72);
      ctx.restore();
    } else {
      // Beats 4, 5, 7: Live Weighted Value Aggregation -> Updated Context Vector Slot
      ctx.save();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`语义加权聚合：刷新「${selToken.text}」的上下文向量`, rightX + 12, topY + 10);

      const innerX = rightX + 14;
      const innerY = topY + 34;
      const innerW = rightW - 28;
      const innerH = topPanelH - 44;

      // Top contributing tokens formula strip
      const sorted = SENTENCE_TOKENS.map((tok, idx) => ({
        tok,
        w: smoothWeightsRef.current[idx] ?? 0,
      }))
        .filter((item) => item.w >= 0.03)
        .sort((a, b) => b.w - a.w)
        .slice(0, 3);

      const chipH = 26;
      let cursorX = innerX;
      ctx.font = '700 10.5px "JetBrains Mono", "Noto Sans SC", sans-serif';
      ctx.textBaseline = 'middle';
      sorted.forEach((item, idx) => {
        const text = `${Math.round(item.w * 100)}%·V(${item.tok.text})`;
        const tw = ctx.measureText(text).width + 14;
        if (cursorX + tw <= innerX + innerW + 2) {
          ctx.fillStyle = `${item.tok.color}24`;
          ctx.strokeStyle = `${item.tok.color}99`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(cursorX, innerY, tw, chipH, 7);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = item.tok.color;
          ctx.textAlign = 'center';
          ctx.fillText(text, cursorX + tw * 0.5, innerY + chipH * 0.5 + 0.5);
          cursorX += tw + 5;
          if (idx < sorted.length - 1 && cursorX + 12 < innerX + innerW) {
            ctx.fillStyle = '#64748B';
            ctx.fillText('+', cursorX + 3, innerY + chipH * 0.5);
            cursorX += 11;
          }
        }
      });

      // 4-Channel Updated Semantic Vector Bars (Before vs After Self-Attention)
      const barsTop = innerY + chipH + 14;
      const barsH = Math.max(60, innerH - chipH - 18);
      const rowH = barsH / 4;
      const labelW = 58;
      const valW = 36;
      const trackW = Math.max(40, innerW - labelW - valW - 10);
      const channelColors = ['#83C167', '#F7D060', '#58C4DD', '#9A72AC'];

      VALUE_CHANNELS.forEach((chName, d) => {
        const ry = barsTop + d * rowH;
        const barH = Math.min(13, rowH * 0.48);
        const barY = ry + (rowH - barH) * 0.5;
        const beforeVal = clamp(selToken.embedding[d], 0, 1);
        const afterVal = clamp(smoothOutputRef.current[d] ?? 0, 0, 1);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 10.5px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(chName, innerX, ry + rowH * 0.5);

        const tx = innerX + labelW;
        // Track background
        ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
        ctx.beginPath();
        ctx.roundRect(tx, barY, trackW, barH, 4);
        ctx.fill();

        // Updated aggregated bar (glowing)
        ctx.save();
        ctx.fillStyle = channelColors[d];
        ctx.shadowColor = channelColors[d];
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.roundRect(tx, barY, Math.max(4, trackW * afterVal), barH, 4);
        ctx.fill();
        ctx.restore();

        // Original pre-attention marker tick
        const beforeX = tx + trackW * beforeVal;
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(beforeX, barY - 2);
        ctx.lineTo(beforeX, barY + barH + 2);
        ctx.stroke();

        ctx.fillStyle = channelColors[d];
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(afterVal.toFixed(2), innerX + innerW, ry + rowH * 0.5);
      });

      // Tiny legend for white tick
      ctx.fillStyle = '#64748B';
      ctx.font = '500 9.5px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('白竖线 = 融合前原值 · 彩条 = 加权聚合后新向量', rightX + rightW - 12, topY + topPanelH - 5);
      ctx.restore();
    }

    // =========================================================================
    // BOTTOM BAND: Token Cards + Glowing Bézier Attention Flow Arcs
    // =========================================================================
    drawRoundedPanel(ctx, padX, arcBandY, usableW, arcBandH, 'rgba(71, 85, 105, 0.55)');

    ctx.save();
    const cardW = Math.min(92, (usableW - 44) / n - 10);
    const cardH = Math.min(44, arcBandH * 0.36);
    const totalCardsW = n * cardW + (n - 1) * Math.min(26, (usableW - 40 - n * cardW) / (n - 1));
    const cardGap = (totalCardsW - n * cardW) / (n - 1);
    const startCardX = padX + (usableW - totalCardsW) * 0.5;
    const cardY = arcBandY + arcBandH - cardH - 14;

    const centers = SENTENCE_TOKENS.map((_, idx) => ({
      x: startCardX + idx * (cardW + cardGap) + cardW * 0.5,
      y: cardY,
    }));

    const targetCenter = centers[selIdx];

    // On Beat 2 (QKV), radiate an expanding query wave from selected token
    if (curFocus === 'qkv') {
      const wavePhase = (timeSec * 0.65) % 1;
      const maxR = usableW * 0.45;
      const radius = 16 + wavePhase * maxR;
      ctx.save();
      ctx.beginPath();
      ctx.rect(padX + 2, arcBandY + 2, usableW - 4, arcBandH - 4);
      ctx.clip();
      ctx.strokeStyle = `rgba(131, 193, 103, ${(1 - wavePhase) * 0.65})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(targetCenter.x, targetCenter.y + 8, radius, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Glowing Attention Bézier Arcs from every Key j -> Selected Query selIdx
    const arcAvailH = Math.max(46, cardY - arcBandY - 14);
    for (let j = 0; j < n; j++) {
      const masked = isCausal && j > selIdx;
      const w = smoothWeightsRef.current[j] ?? 0;
      const src = centers[j];

      if (masked) {
        // Faint dashed blocked arc
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(252, 98, 85, 0.22)';
        ctx.lineWidth = 1.2;
        const midX = (src.x + targetCenter.x) * 0.5;
        const lift = Math.min(arcAvailH * 0.8, 22 + Math.abs(j - selIdx) * 14);
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo(midX, src.y - lift, targetCenter.x, targetCenter.y);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (w < 0.008) continue;

      const tokColor = SENTENCE_TOKENS[j].color;
      const lineW = 1.2 + w * 8.5;

      if (j === selIdx) {
        // Self-attention glowing loop right above selected card
        const loopR = 16 + w * 18;
        ctx.save();
        ctx.strokeStyle = tokColor;
        ctx.globalAlpha = 0.35 + w * 0.65;
        ctx.lineWidth = Math.min(5, lineW);
        ctx.shadowColor = tokColor;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(src.x, src.y - 4, loopR, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.restore();
      } else {
        const dist = Math.abs(j - selIdx);
        const lift = Math.min(arcAvailH * 0.92, 24 + dist * (arcAvailH * 0.17));
        const ctrlX = (src.x + targetCenter.x) * 0.5;
        const ctrlY = src.y - lift;

        // Glowing Bézier curve
        ctx.save();
        ctx.strokeStyle = tokColor;
        ctx.globalAlpha = 0.22 + Math.min(0.78, w * 1.15);
        ctx.lineWidth = lineW;
        ctx.lineCap = 'round';
        ctx.shadowColor = tokColor;
        ctx.shadowBlur = 6 + w * 16;
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, targetCenter.x, targetCenter.y);
        ctx.stroke();

        // Traveling luminous photon pulses along arc (speed & count scale with weight!)
        const pulseCount = w > 0.35 ? 3 : w > 0.12 ? 2 : 1;
        const speed = 0.28 + w * 0.85;
        for (let p = 0; p < pulseCount; p++) {
          const t = (timeSec * speed + p / pulseCount + j * 0.17) % 1;
          const inv = 1 - t;
          const px = inv * inv * src.x + 2 * inv * t * ctrlX + t * t * targetCenter.x;
          const py = inv * inv * src.y + 2 * inv * t * ctrlY + t * t * targetCenter.y;
          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 0.65 + w * 0.35;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(px, py, 2.2 + w * 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Percentage pill at apex for significant weights
        if (w >= 0.08) {
          const apexX = 0.25 * src.x + 0.5 * ctrlX + 0.25 * targetCenter.x;
          const apexY = 0.25 * src.y + 0.5 * ctrlY + 0.25 * targetCenter.y;
          const pctText = `${Math.round(w * 100)}%`;
          ctx.save();
          ctx.font = '700 10.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(pctText).width + 12;
          ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
          ctx.strokeStyle = tokColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(apexX - tw * 0.5, apexY - 10, tw, 20, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = tokColor;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pctText, apexX, apexY + 0.5);
          ctx.restore();
        }
      }
    }

    // Draw 6 Interactive Token Cards
    SENTENCE_TOKENS.forEach((tok, idx) => {
      const cx = startCardX + idx * (cardW + cardGap);
      const isSelected = idx === selIdx;
      const isHovered = hoverTokenRef.current === idx;
      const masked = isCausal && idx > selIdx;
      const w = smoothWeightsRef.current[idx] ?? 0;

      regions.push({
        type: 'token',
        index: idx,
        x: cx,
        y: cardY,
        w: cardW,
        h: cardH,
      });

      ctx.save();
      if (isSelected) {
        ctx.shadowColor = '#F7D060';
        ctx.shadowBlur = 14;
      }

      ctx.fillStyle = isSelected
        ? 'rgba(247, 208, 96, 0.2)'
        : masked
          ? 'rgba(15, 23, 42, 0.55)'
          : isHovered
            ? 'rgba(30, 41, 59, 0.95)'
            : 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = isSelected
        ? '#F7D060'
        : masked
          ? 'rgba(252, 98, 85, 0.35)'
          : `${tok.color}${w > 0.15 ? 'DD' : '66'}`;
      ctx.lineWidth = isSelected ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.roundRect(cx, cardY, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Token word
      ctx.fillStyle = masked ? '#64748B' : isSelected ? '#FFFFFF' : tok.color;
      ctx.font = '700 13.5px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tok.text, cx + cardW * 0.5, cardY + cardH * 0.38);

      // Sub-badge: Query / Mask / Weight %
      ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans SC", sans-serif';
      if (isSelected) {
        ctx.fillStyle = '#83C167';
        ctx.fillText('● 当前 Q 查询', cx + cardW * 0.5, cardY + cardH * 0.76);
      } else if (masked) {
        ctx.fillStyle = '#FC6255';
        ctx.fillText('🔒 未来屏蔽', cx + cardW * 0.5, cardY + cardH * 0.76);
      } else {
        ctx.fillStyle = '#94A3B8';
        ctx.fillText(`K/V · ${(w * 100).toFixed(0)}%`, cx + cardW * 0.5, cardY + cardH * 0.76);
      }
      ctx.restore();
    });

    // Subtle hint label in top-left of arc band
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 10.5px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `注意力信息流（点击任意词卡切换查询源 Q）`,
      padX + 12,
      arcBandY + 8,
    );

    ctx.restore();

    hitRegionsRef.current = regions;
  }, []);

  const findHit = (x: number, y: number): HitRegion | null => {
    for (const r of hitRegionsRef.current) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  };

  return (
    <CanvasStage2D
      onRender={renderFrame}
      animate={true}
      cursor="pointer"
      onPointerMove={({ x, y }) => {
        const hit = findHit(x, y);
        hoverTokenRef.current = hit ? hit.index : null;
      }}
      onPointerDown={({ x, y }) => {
        const hit = findHit(x, y);
        if (hit && hit.index !== selectedToken) {
          soundEngine.playTick(640 + hit.index * 55);
          onSelectToken(hit.index);
        }
      }}
    />
  );
};
