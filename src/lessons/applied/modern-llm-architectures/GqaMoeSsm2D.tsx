import React, { useCallback, useRef } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas, drawMathBadge } from '@/engine/stage2d/drawPrimitives';
import { clamp, softmax } from '@/engine/math/core';

export type ArchitectureMode2D = 'kv' | 'moe' | 'ssm';
export type KvArchType = 'mha' | 'gqa' | 'mqa' | 'mla';
export type MoeTokenType = 'code' | 'math' | 'poetry' | 'translate';

export interface GqaMoeSsm2DProps {
  mode: ArchitectureMode2D;
  // KV Cache mode
  kvArch: KvArchType;
  onSelectKvArch?: (arch: KvArchType) => void;
  // Sparse MoE mode
  moeTokenType: MoeTokenType;
  moeTopK: number;
  onSelectTokenType?: (t: MoeTokenType) => void;
  // SSM vs O(L^2) mode
  seqLenK: number; // 1 .. 128 (in K tokens)
  ssmDecayA: number; // 0.5 .. 0.98
}

interface KvArchSpec {
  id: KvArchType;
  label: string;
  subtitle: string;
  models: string;
  kvRatio: number; // fraction of MHA KV cache
  memGB: number; // illustrative 70B @ 32K context KV cache GB
  color: string;
}

export const KV_ARCH_SPECS: Record<KvArchType, KvArchSpec> = {
  mha: {
    id: 'mha',
    label: 'MHA',
    subtitle: '8Q : 8KV 独立缓存',
    models: 'GPT-3 / LLaMA-1',
    kvRatio: 1.0,
    memGB: 80.0,
    color: '#FC6255',
  },
  gqa: {
    id: 'gqa',
    label: 'GQA',
    subtitle: '8Q : 2KV 分组共享',
    models: 'LLaMA-3 / Qwen2.5',
    kvRatio: 0.25,
    memGB: 20.0,
    color: '#83C167',
  },
  mqa: {
    id: 'mqa',
    label: 'MQA',
    subtitle: '8Q : 1KV 极致共享',
    models: 'PaLM / Falcon',
    kvRatio: 0.125,
    memGB: 10.0,
    color: '#F7D060',
  },
  mla: {
    id: 'mla',
    label: 'MLA',
    subtitle: '低秩潜向量 c_KV 压缩',
    models: 'DeepSeek-V2 / V3',
    kvRatio: 0.065,
    memGB: 5.2,
    color: '#F472B6',
  },
};

export interface MoeTokenSpec {
  id: MoeTokenType;
  label: string;
  sample: string;
  color: string;
  logits: number[]; // router logits for 8 experts
}

export const MOE_TOKEN_SPECS: Record<MoeTokenType, MoeTokenSpec> = {
  code: {
    id: 'code',
    label: '代码 Code',
    sample: 'async fn()',
    color: '#58C4DD',
    logits: [3.2, 2.4, 0.7, -0.4, -0.9, 0.2, 1.3, 0.4],
  },
  math: {
    id: 'math',
    label: '数学 Math',
    sample: '∫ e^x dx',
    color: '#F7D060',
    logits: [1.1, 3.1, 2.7, -0.5, -0.7, -0.3, 0.2, 0.9],
  },
  poetry: {
    id: 'poetry',
    label: '诗歌 Poetry',
    sample: '孤帆远影',
    color: '#F472B6',
    logits: [-0.8, -0.3, 0.1, 3.3, 2.6, 0.8, 0.5, 1.2],
  },
  translate: {
    id: 'translate',
    label: '翻译 Trans',
    sample: 'Hello→你好',
    color: '#83C167',
    logits: [-0.4, 0.2, -0.2, 1.1, 0.6, 3.2, 2.5, 0.9],
  },
};

const EXPERT_NAMES = [
  'E1 代码算法',
  'E2 逻辑推理',
  'E3 符号微积分',
  'E4 文学意象',
  'E5 韵律修辞',
  'E6 跨语对齐',
  'E7 句法结构',
  'E8 世界常识',
];

interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

export const GqaMoeSsm2D: React.FC<GqaMoeSsm2DProps> = ({
  mode,
  kvArch,
  onSelectKvArch,
  moeTokenType,
  moeTopK,
  onSelectTokenType,
  seqLenK,
  ssmDecayA,
}) => {
  const hitRectsRef = useRef<HitRect[]>([]);
  const smoothBarRef = useRef<Record<KvArchType, number>>({
    mha: 1,
    gqa: 0.25,
    mqa: 0.125,
    mla: 0.065,
  });

  const onRender = useCallback(
    ({ ctx, width, height, timeSec, dtSec }: CanvasRenderInfo) => {
      clearCinemaCanvas(ctx, width, height);
      hitRectsRef.current = [];

      const topSafe = 48;
      const bottomSafe = 52;
      const usableH = Math.max(200, height - topSafe - bottomSafe);

      // ================================================================
      // MODE 1: MHA -> GQA -> MQA -> MLA KV-Cache Compression
      // ================================================================
      if (mode === 'kv') {
        const spec = KV_ARCH_SPECS[kvArch];
        const leftW = Math.floor(width * 0.62);
        const rightX = leftW + 14;
        const rightW = width - rightX - 18;

        // Title Banner
        ctx.save();
        ctx.font = '700 14px "Noto Sans SC", "Inter", sans-serif';
        ctx.fillStyle = spec.color;
        ctx.textAlign = 'left';
        ctx.fillText(`当前架构：${spec.label} — ${spec.subtitle} (${spec.models})`, 22, topSafe + 14);
        ctx.restore();

        // 8 Query Heads across top row
        const qCount = 8;
        const qAreaLeft = 28;
        const qAreaRight = leftW - 22;
        const qStep = (qAreaRight - qAreaLeft) / qCount;
        const qY = topSafe + usableH * 0.22;
        const qCenters: Array<[number, number]> = [];

        for (let i = 0; i < qCount; i++) {
          const cx = qAreaLeft + qStep * (i + 0.5);
          qCenters.push([cx, qY]);
          const boxW = Math.min(44, qStep - 8);
          const boxH = 34;

          ctx.save();
          ctx.fillStyle = 'rgba(88, 196, 221, 0.16)';
          ctx.strokeStyle = '#58C4DD';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(cx - boxW / 2, qY - boxH / 2, boxW, boxH, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#E2E8F0';
          ctx.font = '700 11.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`Q${i + 1}`, cx, qY);
          ctx.restore();
        }

        // Bottom KV Targets depending on architecture
        const kvY = topSafe + usableH * 0.78;
        const latentY = topSafe + usableH * 0.56;

        const drawAnimatedWire = (
          x1: number,
          y1: number,
          x2: number,
          y2: number,
          color: string,
          phaseOffset: number,
        ) => {
          const cpY = (y1 + y2) * 0.5;
          ctx.save();
          ctx.strokeStyle = `${color}88`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.bezierCurveTo(x1, cpY, x2, cpY, x2, y2);
          ctx.stroke();

          // Flowing glowing KV packet traveling from KV up to Q
          const t = (timeSec * 0.65 + phaseOffset) % 1;
          const u = 1 - t;
          const px =
            u * u * u * x2 +
            3 * u * u * t * x2 +
            3 * u * t * t * x1 +
            t * t * t * x1;
          const py =
            u * u * u * y2 +
            3 * u * u * t * cpY +
            3 * u * t * t * cpY +
            t * t * t * y1;

          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 9;
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };

        if (kvArch === 'mha') {
          for (let i = 0; i < 8; i++) {
            const [qx] = qCenters[i];
            drawAnimatedWire(qx, qY + 18, qx, kvY - 22, '#FC6255', i * 0.12);
            const bw = Math.min(44, qStep - 8);
            ctx.save();
            ctx.fillStyle = 'rgba(252, 98, 85, 0.2)';
            ctx.strokeStyle = '#FC6255';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect(qx - bw / 2, kvY - 20, bw, 40, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FECACA';
            ctx.font = '700 10.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`K${i + 1}V${i + 1}`, qx, kvY);
            ctx.restore();
          }
          drawMathBadge(ctx, '8 份完整 KV 缓存 → 显存压力 100%', (qAreaLeft + qAreaRight) * 0.5, kvY + 36, '#FC6255');
        } else if (kvArch === 'gqa') {
          const groupCenters = [
            (qCenters[0][0] + qCenters[3][0]) * 0.5,
            (qCenters[4][0] + qCenters[7][0]) * 0.5,
          ];
          for (let i = 0; i < 8; i++) {
            const gIdx = i < 4 ? 0 : 1;
            drawAnimatedWire(qCenters[i][0], qY + 18, groupCenters[gIdx], kvY - 24, '#83C167', i * 0.14);
          }
          groupCenters.forEach((gx, gIdx) => {
            ctx.save();
            ctx.fillStyle = 'rgba(131, 193, 103, 0.2)';
            ctx.strokeStyle = '#83C167';
            ctx.lineWidth = 2.2;
            ctx.shadowColor = '#83C167';
            ctx.shadowBlur = 12;
            ctx.beginPath();
            ctx.roundRect(gx - 56, kvY - 22, 112, 44, 10);
            ctx.fill();
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#DCFCE7';
            ctx.font = '700 12px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`共享 KV 组 #${gIdx + 1}`, gx, kvY - 5);
            ctx.font = '600 10px "Noto Sans SC", sans-serif';
            ctx.fillStyle = '#83C167';
            ctx.fillText(gIdx === 0 ? '服务 Q1~Q4' : '服务 Q5~Q8', gx, kvY + 10);
            ctx.restore();
          });
          drawMathBadge(ctx, 'KV 头数 8 → 2：显存瞬间直降 75%！', (qAreaLeft + qAreaRight) * 0.5, kvY + 38, '#83C167');
        } else if (kvArch === 'mqa') {
          const cx = (qAreaLeft + qAreaRight) * 0.5;
          for (let i = 0; i < 8; i++) {
            drawAnimatedWire(qCenters[i][0], qY + 18, cx, kvY - 24, '#F7D060', i * 0.11);
          }
          ctx.save();
          ctx.fillStyle = 'rgba(247, 208, 96, 0.2)';
          ctx.strokeStyle = '#F7D060';
          ctx.lineWidth = 2.4;
          ctx.shadowColor = '#F7D060';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.roundRect(cx - 78, kvY - 22, 156, 44, 10);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FEF9C3';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('单一全局 KV 缓存', cx, kvY - 5);
          ctx.font = '600 10px "Noto Sans SC", sans-serif';
          ctx.fillStyle = '#F7D060';
          ctx.fillText('8 个 Q 头全部共享', cx, kvY + 10);
          ctx.restore();
          drawMathBadge(ctx, '显存压缩 87.5%（但表达力略受限）', cx, kvY + 38, '#F7D060');
        } else {
          // MLA: DeepSeek Multi-head Latent Attention
          const cx = (qAreaLeft + qAreaRight) * 0.5;
          // Up-projection wires from latent c_KV to all 8 Q heads
          for (let i = 0; i < 8; i++) {
            drawAnimatedWire(qCenters[i][0], qY + 18, cx, latentY - 22, '#F472B6', i * 0.12);
          }

          // Low-rank latent bottleneck diamond/crystal c_KV (the ONLY thing stored in KV cache!)
          ctx.save();
          ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
          ctx.strokeStyle = '#F472B6';
          ctx.lineWidth = 2.6;
          ctx.shadowColor = '#F472B6';
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.roundRect(cx - 88, latentY - 22, 176, 44, 22);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.fillStyle = '#FCE7F3';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('低秩潜向量 c_KV (极小缓存)', cx, latentY - 4);
          ctx.fillStyle = '#F472B6';
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.fillText('W^UK · c_KV → K,  W^UV · c_KV → V', cx, latentY + 11);
          ctx.restore();

          // Down-projection arrow from input hidden state h_t into c_KV
          const inY = kvY + 12;
          drawAnimatedWire(cx, latentY + 22, cx, inY - 16, '#9A72AC', 0.2);
          ctx.save();
          ctx.fillStyle = 'rgba(154, 114, 172, 0.2)';
          ctx.strokeStyle = '#9A72AC';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(cx - 72, inY - 15, 144, 30, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#E9D5FF';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('输入 h_t → 降维矩阵 W^DKV', cx, inY);
          ctx.restore();

          drawMathBadge(ctx, '只缓存低秩 c_KV：显存暴降 >93%，精度反超 MHA！', cx, kvY + 42, '#F472B6');
        }

        // Right Side: Animated KV Cache Memory Bar Chart (clickable!)
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(rightX, topSafe + 4, rightW, usableH - 8, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '700 12.5px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('KV Cache 显存占用对比 (70B · 32K)', rightX + rightW * 0.5, topSafe + 24);
        ctx.font = '500 10.5px "Noto Sans SC", sans-serif';
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('点击柱状图直接切换架构', rightX + rightW * 0.5, topSafe + 40);

        const arches: KvArchType[] = ['mha', 'gqa', 'mqa', 'mla'];
        const chartLeft = rightX + 18;
        const chartRight = rightX + rightW - 18;
        const chartBottom = topSafe + usableH - 46;
        const chartTop = topSafe + 66;
        const maxBarH = Math.max(60, chartBottom - chartTop);
        const barSlot = (chartRight - chartLeft) / arches.length;
        const barW = Math.min(44, barSlot - 14);

        const alpha = 1 - Math.exp(-8 * dtSec);

        arches.forEach((id, idx) => {
          const s = KV_ARCH_SPECS[id];
          const isSelected = id === kvArch;
          const targetH = s.kvRatio;
          smoothBarRef.current[id] += (targetH - smoothBarRef.current[id]) * alpha;

          const bx = chartLeft + barSlot * (idx + 0.5) - barW / 2;
          const bh = Math.max(12, smoothBarRef.current[id] * maxBarH);
          const by = chartBottom - bh;

          // Register click hit area
          hitRectsRef.current.push({
            x: bx - 6,
            y: chartTop,
            w: barW + 12,
            h: maxBarH + 34,
            action: () => onSelectKvArch?.(id),
          });

          ctx.save();
          if (isSelected) {
            ctx.shadowColor = s.color;
            ctx.shadowBlur = 16;
          }
          ctx.fillStyle = isSelected ? s.color : `${s.color}55`;
          ctx.strokeStyle = isSelected ? '#FFFFFF' : `${s.color}AA`;
          ctx.lineWidth = isSelected ? 2.2 : 1.2;
          ctx.beginPath();
          ctx.roundRect(bx, by, barW, bh, [7, 7, 2, 2]);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Value above bar
          ctx.fillStyle = isSelected ? '#FFFFFF' : '#CBD5E1';
          ctx.font = '700 10.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${s.memGB.toFixed(0)}G`, bx + barW / 2, by - 8);

          // Label below bar
          ctx.fillStyle = isSelected ? s.color : '#94A3B8';
          ctx.font = isSelected ? '700 11.5px "JetBrains Mono", monospace' : '600 11px "JetBrains Mono", monospace';
          ctx.fillText(s.label, bx + barW / 2, chartBottom + 14);

          const pct = Math.round(s.kvRatio * 100);
          ctx.fillStyle = '#64748B';
          ctx.font = '600 9.5px "JetBrains Mono", monospace';
          ctx.fillText(`${pct}%`, bx + barW / 2, chartBottom + 27);
          ctx.restore();
        });

        // Savings callout
        const savedPct = Math.round((1 - spec.kvRatio) * 100);
        const calloutText =
          savedPct === 0 ? '基准显存 100%（无压缩）' : `相比 MHA 节省 ${savedPct}% 显存！`;
        drawMathBadge(ctx, calloutText, rightX + rightW * 0.5, topSafe + usableH - 12, spec.color);
        ctx.restore();
        return;
      }

      // ================================================================
      // MODE 2: Sparse MoE 60fps Particle Routing
      // ================================================================
      if (mode === 'moe') {
        const tokenSpec = MOE_TOKEN_SPECS[moeTokenType];
        const probs = softmax(tokenSpec.logits, 0.9);
        const rankedIndices = probs
          .map((p, idx) => ({ p, idx }))
          .sort((a, b) => b.p - a.p);
        const activeSet = new Set(rankedIndices.slice(0, moeTopK).map((x) => x.idx));
        const activeProbSum = rankedIndices
          .slice(0, moeTopK)
          .reduce((acc, x) => acc + x.p, 0);

        const colTokenX = Math.max(76, width * 0.13);
        const colRouterX = width * 0.37;
        const colExpertX = width * 0.67;
        const colOutX = width - Math.max(66, width * 0.1);
        const centerY = topSafe + usableH * 0.52;

        // Top telemetry strip
        const activeRatio = Math.round((moeTopK / 8) * 100);
        const speedup = (8 / moeTopK).toFixed(1);
        ctx.save();
        ctx.font = '700 12.5px "Noto Sans SC", sans-serif';
        ctx.fillStyle = tokenSpec.color;
        ctx.textAlign = 'left';
        ctx.fillText(
          `Sparse MoE 稀疏路由：唤醒 Top-${moeTopK} / 8 专家 · 激活仅 ${activeRatio}% 参数 · FFN 算力加速 ${speedup}×`,
          22,
          topSafe + 12,
        );
        ctx.restore();

        // Column 1: 4 Clickable Token Type Cards
        const tokenIds: MoeTokenType[] = ['code', 'math', 'poetry', 'translate'];
        const cardW = Math.min(114, width * 0.16);
        const cardH = Math.min(46, (usableH - 60) / 4.6);
        const cardGap = 12;
        const totalCardsH = tokenIds.length * cardH + (tokenIds.length - 1) * cardGap;
        const startCardY = centerY - totalCardsH / 2;
        let activeCardY = centerY;

        tokenIds.forEach((tid, idx) => {
          const ts = MOE_TOKEN_SPECS[tid];
          const cy = startCardY + idx * (cardH + cardGap) + cardH / 2;
          const isSel = tid === moeTokenType;
          if (isSel) activeCardY = cy;

          hitRectsRef.current.push({
            x: colTokenX - cardW / 2,
            y: cy - cardH / 2,
            w: cardW,
            h: cardH,
            action: () => onSelectTokenType?.(tid),
          });

          ctx.save();
          if (isSel) {
            ctx.shadowColor = ts.color;
            ctx.shadowBlur = 14;
          }
          ctx.fillStyle = isSel ? `${ts.color}28` : 'rgba(15, 23, 42, 0.72)';
          ctx.strokeStyle = isSel ? ts.color : 'rgba(100, 116, 139, 0.4)';
          ctx.lineWidth = isSel ? 2.2 : 1.2;
          ctx.beginPath();
          ctx.roundRect(colTokenX - cardW / 2, cy - cardH / 2, cardW, cardH, 10);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.fillStyle = isSel ? '#FFFFFF' : '#94A3B8';
          ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ts.label, colTokenX, cy - 7);
          ctx.fillStyle = ts.color;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.fillText(ts.sample, colTokenX, cy + 9);
          ctx.restore();
        });

        // Stream pipe: Active Token -> Router
        const routerW = Math.min(136, width * 0.17);
        const routerH = Math.min(176, usableH * 0.62);
        const routerLeft = colRouterX - routerW / 2;
        const routerRight = colRouterX + routerW / 2;

        ctx.save();
        ctx.strokeStyle = `${tokenSpec.color}99`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(colTokenX + cardW / 2, activeCardY);
        ctx.bezierCurveTo(
          (colTokenX + routerLeft) * 0.5,
          activeCardY,
          (colTokenX + routerLeft) * 0.5,
          centerY,
          routerLeft,
          centerY,
        );
        ctx.stroke();

        // 5 continuous token particles entering router
        for (let p = 0; p < 5; p++) {
          const t = (timeSec * 0.85 + p * 0.2) % 1;
          const u = 1 - t;
          const x0 = colTokenX + cardW / 2;
          const x3 = routerLeft;
          const cxMid = (x0 + x3) * 0.5;
          const px = u * u * u * x0 + 3 * u * u * t * cxMid + 3 * u * t * t * cxMid + t * t * t * x3;
          const py =
            u * u * u * activeCardY +
            3 * u * u * t * activeCardY +
            3 * u * t * t * centerY +
            t * t * t * centerY;
          ctx.fillStyle = tokenSpec.color;
          ctx.shadowColor = tokenSpec.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(px, py, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Column 2: Router Box with live Softmax distribution bars
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = '#9A72AC';
        ctx.lineWidth = 2.2;
        ctx.shadowColor = '#9A72AC';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.roundRect(routerLeft, centerY - routerH / 2, routerW, routerH, 14);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#E9D5FF';
        ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('路由器 Router', colRouterX, centerY - routerH / 2 + 17);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillText(`Top-${moeTopK}(Softmax)`, colRouterX, centerY - routerH / 2 + 31);

        // Mini horizontal softmax bars for all 8 experts inside Router
        const barAreaTop = centerY - routerH / 2 + 44;
        const barRowH = (routerH - 54) / 8;
        probs.forEach((pr, idx) => {
          const isAct = activeSet.has(idx);
          const by = barAreaTop + idx * barRowH;
          const maxW = routerW - 42;
          ctx.fillStyle = isAct ? tokenSpec.color : 'rgba(100, 116, 139, 0.35)';
          ctx.fillRect(routerLeft + 26, by + 2, Math.max(3, pr * maxW * 1.45), Math.max(5, barRowH - 5));
          ctx.fillStyle = isAct ? '#FFFFFF' : '#64748B';
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(`E${idx + 1}`, routerLeft + 22, by + barRowH * 0.45);
        });
        ctx.restore();

        // Column 3: 8 Expert Blocks + Column 4: Weighted Sum Output
        const expW = Math.min(126, width * 0.165);
        const expGap = 6;
        const expH = Math.min(34, (usableH - 46 - expGap * 7) / 8);
        const totalExpH = 8 * expH + 7 * expGap;
        const startExpY = centerY - totalExpH / 2;

        const outBoxR = 26;

        for (let i = 0; i < 8; i++) {
          const ey = startExpY + i * (expH + expGap) + expH / 2;
          const isAct = activeSet.has(i);
          const normWeight = isAct ? probs[i] / Math.max(1e-6, activeProbSum) : 0;

          const expLeft = colExpertX - expW / 2;
          const expRight = colExpertX + expW / 2;

          // Bezier wire: Router -> Expert
          ctx.save();
          ctx.strokeStyle = isAct ? tokenSpec.color : 'rgba(71, 85, 105, 0.25)';
          ctx.lineWidth = isAct ? 1.8 + normWeight * 3.0 : 1;
          if (!isAct) ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(routerRight, centerY);
          ctx.bezierCurveTo(
            (routerRight + expLeft) * 0.5,
            centerY,
            (routerRight + expLeft) * 0.5,
            ey,
            expLeft,
            ey,
          );
          ctx.stroke();
          ctx.setLineDash([]);

          // Flowing glowing particles ONLY along Active Top-k expert paths!
          if (isAct) {
            for (let p = 0; p < 3; p++) {
              const t = (timeSec * 0.9 + p * 0.33 + i * 0.07) % 1;
              const u = 1 - t;
              const mid = (routerRight + expLeft) * 0.5;
              const px =
                u * u * u * routerRight +
                3 * u * u * t * mid +
                3 * u * t * t * mid +
                t * t * t * expLeft;
              const py =
                u * u * u * centerY +
                3 * u * u * t * centerY +
                3 * u * t * t * ey +
                t * t * t * ey;
              ctx.fillStyle = tokenSpec.color;
              ctx.shadowColor = tokenSpec.color;
              ctx.shadowBlur = 10;
              ctx.beginPath();
              ctx.arc(px, py, 3.6 + normWeight * 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.shadowBlur = 0;

            // Active wire: Expert -> Weighted Output Σ
            ctx.strokeStyle = `${tokenSpec.color}CC`;
            ctx.lineWidth = 1.6 + normWeight * 2.6;
            ctx.beginPath();
            ctx.moveTo(expRight, ey);
            ctx.bezierCurveTo(
              (expRight + colOutX) * 0.5,
              ey,
              (expRight + colOutX) * 0.5,
              centerY,
              colOutX - outBoxR,
              centerY,
            );
            ctx.stroke();

            // Output particle
            const t2 = (timeSec * 0.9 + 0.5 + i * 0.09) % 1;
            const u2 = 1 - t2;
            const m2 = (expRight + colOutX - outBoxR) * 0.5;
            const ox =
              u2 * u2 * u2 * expRight +
              3 * u2 * u2 * t2 * m2 +
              3 * u2 * t2 * t2 * m2 +
              t2 * t2 * t2 * (colOutX - outBoxR);
            const oy =
              u2 * u2 * u2 * ey +
              3 * u2 * u2 * t2 * ey +
              3 * u2 * t2 * t2 * centerY +
              t2 * t2 * t2 * centerY;
            ctx.fillStyle = '#F7D060';
            ctx.beginPath();
            ctx.arc(ox, oy, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Expert Box
          if (isAct) {
            ctx.shadowColor = tokenSpec.color;
            ctx.shadowBlur = 14;
          }
          ctx.fillStyle = isAct ? `${tokenSpec.color}26` : 'rgba(15, 23, 42, 0.45)';
          ctx.strokeStyle = isAct ? tokenSpec.color : 'rgba(71, 85, 105, 0.35)';
          ctx.lineWidth = isAct ? 2.1 : 1;
          ctx.beginPath();
          ctx.roundRect(expLeft, ey - expH / 2, expW, expH, 8);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.fillStyle = isAct ? '#FFFFFF' : '#475569';
          ctx.font = isAct ? '700 11px "Noto Sans SC", sans-serif' : '500 10.5px "Noto Sans SC", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(EXPERT_NAMES[i], expLeft + 8, ey);

          ctx.textAlign = 'right';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillStyle = isAct ? '#F7D060' : '#334155';
          ctx.fillText(isAct ? `${Math.round(normWeight * 100)}%` : '休眠', expRight - 7, ey);
          ctx.restore();
        }

        // Column 4: Weighted Output Σ hub
        ctx.save();
        ctx.fillStyle = 'rgba(247, 208, 96, 0.18)';
        ctx.strokeStyle = '#F7D060';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = '#F7D060';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(colOutX, centerY, outBoxR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#F7D060';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Σ', colOutX, centerY - 3);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 9px "Noto Sans SC", sans-serif';
        ctx.fillText('加权输出', colOutX, centerY + 13);
        ctx.restore();

        drawMathBadge(
          ctx,
          `DeepSeek-V3 实战类比：总参 671B → 每词仅激活 37B (5.5%)`,
          width * 0.5,
          topSafe + usableH - 10,
          '#9A72AC',
        );
        return;
      }

      // ================================================================
      // MODE 3: O(L^2) Transformer Attention Wall vs O(L) Mamba / SSM
      // ================================================================
      const halfW = width * 0.5;
      const chartH = Math.min(118, usableH * 0.3);
      const topPanelH = usableH - chartH - 18;
      const topPanelBottom = topSafe + topPanelH;

      // Vertical center divider between Transformer (Left) and SSM (Right)
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(halfW, topSafe + 6);
      ctx.lineTo(halfW, topPanelBottom);
      ctx.stroke();
      ctx.restore();

      // --- LEFT: Transformer O(L^2) Causal Attention Matrix ---
      const logNorm = Math.log2(Math.max(1, seqLenK)) / Math.log2(128); // 0..1 for 1K..128K
      const gridN = Math.round(4 + logNorm * 14); // 4x4 up to 18x18 visual matrix
      const maxGridPx = Math.min(halfW - 70, topPanelH - 66);
      const gridPx = maxGridPx * (0.44 + 0.56 * logNorm);
      const gx0 = halfW * 0.5 - gridPx * 0.5;
      const gy0 = topSafe + 34 + (topPanelH - 66 - gridPx) * 0.5;
      const cell = gridPx / gridN;
      const scanRow = Math.floor((timeSec * 5.5) % gridN);

      ctx.save();
      ctx.font = '700 13px "Noto Sans SC", sans-serif';
      ctx.fillStyle = '#FC6255';
      ctx.textAlign = 'center';
      ctx.fillText(`Transformer 全注意力：O(L²) 平方爆炸`, halfW * 0.5, topSafe + 16);

      // Draw causal lower-triangular L x L matrix
      for (let r = 0; r < gridN; r++) {
        for (let c = 0; c < gridN; c++) {
          const x = gx0 + c * cell;
          const y = gy0 + r * cell;
          if (c > r) {
            ctx.fillStyle = 'rgba(30, 41, 59, 0.35)';
          } else {
            const isScan = r === scanRow;
            const heat = 0.28 + 0.45 * (1 - (r - c) / Math.max(1, gridN));
            ctx.fillStyle = isScan
              ? 'rgba(252, 98, 85, 0.92)'
              : `rgba(252, 98, 85, ${clamp(heat, 0.22, 0.78)})`;
          }
          ctx.fillRect(x + 0.8, y + 0.8, Math.max(1, cell - 1.6), Math.max(1, cell - 1.6));
        }
      }

      // Glowing danger border as L grows
      ctx.strokeStyle = logNorm > 0.55 ? '#FC6255' : 'rgba(252, 98, 85, 0.65)';
      ctx.lineWidth = 1.8 + logNorm * 1.4;
      ctx.strokeRect(gx0, gy0, gridPx, gridPx);

      const opsL2 = seqLenK * seqLenK;
      drawMathBadge(
        ctx,
        `L = ${seqLenK}K → 两两交互 ${opsL2.toLocaleString()}× (1K 基准)`,
        halfW * 0.5,
        topPanelBottom - 10,
        '#FC6255',
      );
      ctx.restore();

      // --- RIGHT: Mamba / SSM O(L) Constant State Box ---
      const rightCx = halfW + halfW * 0.5;
      const boxCy = topSafe + topPanelH * 0.5;
      const boxW = Math.min(116, halfW * 0.34);
      const boxH = 68;

      ctx.save();
      ctx.font = '700 13px "Noto Sans SC", sans-serif';
      ctx.fillStyle = '#83C167';
      ctx.textAlign = 'center';
      ctx.fillText(`Mamba / 状态空间模型 (SSM)：O(L) 线性循环`, rightCx, topSafe + 16);

      // Streaming input tokens x_t flowing into the fixed state box from left
      const streamStart = halfW + 24;
      const boxLeft = rightCx - boxW / 2;
      const boxRight = rightCx + boxW / 2;

      ctx.strokeStyle = 'rgba(88, 196, 221, 0.7)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(streamStart, boxCy);
      ctx.lineTo(boxLeft - 6, boxCy);
      ctx.stroke();

      // Input arrow head
      ctx.fillStyle = '#58C4DD';
      ctx.beginPath();
      ctx.moveTo(boxLeft - 2, boxCy);
      ctx.lineTo(boxLeft - 11, boxCy - 5);
      ctx.lineTo(boxLeft - 11, boxCy + 5);
      ctx.closePath();
      ctx.fill();

      // Animated streaming token beads x_{t-2}, x_{t-1}, x_t
      for (let k = 0; k < 4; k++) {
        const t = (timeSec * 0.85 + k * 0.25) % 1;
        const tx = streamStart + (boxLeft - 10 - streamStart) * t;
        ctx.fillStyle = '#58C4DD';
        ctx.shadowColor = '#58C4DD';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(tx, boxCy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#58C4DD';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('B̄ · x_t', (streamStart + boxLeft) * 0.5, boxCy - 14);

      // Recurrent feedback loop Ā · h_{t-1} over top of state box
      const loopTop = boxCy - boxH * 0.5 - 30;
      ctx.strokeStyle = '#F7D060';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(rightCx + 22, boxCy - boxH / 2);
      ctx.bezierCurveTo(rightCx + 28, loopTop, rightCx - 28, loopTop, rightCx - 22, boxCy - boxH / 2);
      ctx.stroke();

      // Feedback loop particle
      const lt = (timeSec * 1.0) % 1;
      const lu = 1 - lt;
      const lx =
        lu * lu * lu * (rightCx + 22) +
        3 * lu * lu * lt * (rightCx + 28) +
        3 * lu * lt * lt * (rightCx - 28) +
        lt * lt * lt * (rightCx - 22);
      const ly =
        lu * lu * lu * (boxCy - boxH / 2) +
        3 * lu * lu * lt * loopTop +
        3 * lu * lt * lt * loopTop +
        lt * lt * lt * (boxCy - boxH / 2);
      ctx.fillStyle = '#F7D060';
      ctx.shadowColor = '#F7D060';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(lx, ly, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#F7D060';
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillText(`Ā·h_{t-1} (记忆保留 ${Math.round(ssmDecayA * 100)}%)`, rightCx, loopTop - 4);

      // Fixed-size glowing Hidden State Box h_t
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      ctx.fillStyle = 'rgba(131, 193, 103, 0.18)';
      ctx.strokeStyle = '#83C167';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#83C167';
      ctx.shadowBlur = 12 + pulse * 8;
      ctx.beginPath();
      ctx.roundRect(boxLeft, boxCy - boxH / 2, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#DCFCE7';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('隐状态 h_t', rightCx, boxCy - 10);
      ctx.fillStyle = '#83C167';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('恒定显存 O(1)', rightCx, boxCy + 8);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 9.5px "Noto Sans SC", sans-serif';
      ctx.fillText('历史信息持续压缩', rightCx, boxCy + 22);

      // Output stream C · h_t -> y_t
      const outEnd = width - 26;
      ctx.strokeStyle = '#5CD0B3';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(boxRight, boxCy);
      ctx.lineTo(outEnd - 6, boxCy);
      ctx.stroke();
      ctx.fillStyle = '#5CD0B3';
      ctx.beginPath();
      ctx.moveTo(outEnd, boxCy);
      ctx.lineTo(outEnd - 10, boxCy - 5);
      ctx.lineTo(outEnd - 10, boxCy + 5);
      ctx.closePath();
      ctx.fill();
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText('C·h_t → y_t', (boxRight + outEnd) * 0.5, boxCy - 14);

      drawMathBadge(
        ctx,
        `L = ${seqLenK}K → 线性算力 ${seqLenK}×（比 O(L²) 省 ${seqLenK} 倍！）`,
        rightCx,
        topPanelBottom - 10,
        '#83C167',
      );
      ctx.restore();

      // --- BOTTOM: Live Scaling Complexity Curve Comparison (1K .. 128K) ---
      const cLeft = 56;
      const cRight = width - 28;
      const cTop = topPanelBottom + 14;
      const cBottom = height - bottomSafe;
      const cW = cRight - cLeft;
      const cH = Math.max(48, cBottom - cTop);

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cLeft, cTop, cW, cH, 10);
      ctx.fill();
      ctx.stroke();

      const maxL = 128;
      const maxY = maxL * maxL; // 16384
      const toCX = (L: number) => cLeft + 14 + ((L - 1) / (maxL - 1)) * (cW - 28);
      // Use mild sqrt compression for visual readability while keeping quadratic curvature unmistakable
      const toCY = (val: number) => cBottom - 10 - (val / maxY) * (cH - 22);

      // O(L^2) curve (Coral Red)
      ctx.strokeStyle = '#FC6255';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const L = 1 + (i / 80) * (maxL - 1);
        const sx = toCX(L);
        const sy = toCY(L * L);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // O(L) curve (Emerald Green) — scaled visually slightly by 12x so line is crisp above floor
      ctx.strokeStyle = '#83C167';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const L = 1 + (i / 80) * (maxL - 1);
        const sx = toCX(L);
        const sy = toCY(L * 10);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Current seqLenK vertical cursor
      const curX = toCX(seqLenK);
      ctx.strokeStyle = '#F7D060';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(curX, cTop + 6);
      ctx.lineTo(curX, cBottom - 6);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#FC6255';
      ctx.beginPath();
      ctx.arc(curX, toCY(seqLenK * seqLenK), 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#83C167';
      ctx.beginPath();
      ctx.arc(curX, toCY(seqLenK * 10), 5, 0, Math.PI * 2);
      ctx.fill();

      // Curve labels
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FC6255';
      ctx.fillText('● Transformer O(L²)', cLeft + 16, cTop + 16);
      ctx.fillStyle = '#83C167';
      ctx.fillText('● Mamba / SSM O(L)', cLeft + 168, cTop + 16);
      ctx.fillStyle = '#F7D060';
      ctx.textAlign = 'right';
      ctx.fillText(`当前上下文 L = ${seqLenK}K`, cRight - 14, cTop + 16);
      ctx.restore();
    },
    [mode, kvArch, onSelectKvArch, moeTokenType, moeTopK, onSelectTokenType, seqLenK, ssmDecayA],
  );

  return (
    <CanvasStage2D
      onRender={onRender}
      animate
      cursor={mode === 'ssm' ? 'default' : 'pointer'}
      onPointerDown={({ x, y }) => {
        for (const r of hitRectsRef.current) {
          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
            r.action();
            break;
          }
        }
      }}
    />
  );
};
