import React, { useCallback, useMemo, useState } from 'react';
import {
  Box,
  Dice5,
  Eye,
  EyeOff,
  Flame,
  GitBranch,
  Layers,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { soundEngine } from '@/engine/audio/sound';
import { useDirector } from '@/engine/director/useDirector';
import { cosineSimilarity, scaledDotProductAttention, softmax } from '@/engine/math/core';
import { getLessonBySlug } from '@/lessons/registry';
import { AttentionFlow2D } from './AttentionFlow2D';
import type { AttentionFocusMode } from './AttentionFlow2D';
import {
  ATTENTION_HEADS,
  CANDIDATE_TOKENS,
  EMBEDDING_BY_ID,
  EMBEDDING_WORDS,
  LESSON_BEATS,
  SAMPLING_PROMPT,
  SENTENCE_TOKENS,
} from './data';
import type { AttentionHeadId, TransformerStageTab } from './data';
import { EmbeddingSpace3D } from './EmbeddingSpace3D';
import { computeEntropyBits, computeTopPMask, SamplingLab2D } from './SamplingLab2D';

const STAGE_TABS: Array<{
  id: TransformerStageTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
}> = [
  { id: 'embedding3d', label: '① 3D 词向量语义星空', shortLabel: '① 3D 星空', icon: Box, accent: '#F7D060' },
  { id: 'attention2d', label: '② 2D QKV 自注意力流水线', shortLabel: '② QKV 注意力', icon: GitBranch, accent: '#F472B6' },
  { id: 'sampling2d', label: '③ 温度 T 与自回归采样', shortLabel: '③ 温度采样', icon: Flame, accent: '#FF862F' },
];

const PAIR_PRESETS: Array<{ label: string; a: string; b: string }> = [
  { label: '国王 vs 王后', a: 'king', b: 'queen' },
  { label: '猫 vs 狗', a: 'cat', b: 'dog' },
  { label: '苹果 vs 香蕉', a: 'apple', b: 'banana' },
  { label: '猫 vs 矩阵', a: 'cat', b: 'matrix' },
];

const TransformerAttentionLesson: React.FC = () => {
  const meta = getLessonBySlug('transformer-attention')!;
  const { markCompleted } = useLearning();

  // Active stage tab (can be switched freely anytime)
  const [stageTab, setStageTab] = useState<TransformerStageTab>('embedding3d');

  // Stage 1: 3D Semantic Embedding Space state
  const [showParallelogram, setShowParallelogram] = useState(true);
  const [pairA, setPairA] = useState<string>('king');
  const [pairB, setPairB] = useState<string>('queen');
  const [autoRotate3D, setAutoRotate3D] = useState(true);
  const [cameraPresetKey, setCameraPresetKey] = useState(0);

  // Stage 2: 2D QKV Self-Attention state
  const [headId, setHeadId] = useState<AttentionHeadId>('coreference');
  const [selectedToken, setSelectedToken] = useState<number>(5); // Default "它"
  const [causalMask, setCausalMask] = useState<boolean>(true);
  const [showRawScores, setShowRawScores] = useState<boolean>(false);
  const [scaleTemp, setScaleTemp] = useState<number>(1.0);
  const [focusMode, setFocusMode] = useState<AttentionFocusMode>('aggregate');

  // Stage 3: Next-Token Temperature Sampling state
  const [temperature, setTemperature] = useState<number>(0.85);
  const [topP, setTopP] = useState<number>(0.9);
  const [rollTrigger, setRollTrigger] = useState<number>(0);
  const [sampledHistory, setSampledHistory] = useState<string[]>([]);

  // Choreograph beat transitions
  const handleBeatChange = useCallback((idx: number) => {
    switch (idx) {
      case 0: // Beat 1: 3D Embedding Space & Semantic Parallelogram
        setStageTab('embedding3d');
        setShowParallelogram(true);
        setPairA('king');
        setPairB('queen');
        setAutoRotate3D(true);
        setCameraPresetKey((k) => k + 1);
        break;
      case 1: // Beat 2: Q, K, V Projection
        setStageTab('attention2d');
        setFocusMode('qkv');
        setHeadId('coreference');
        setSelectedToken(5); // "它"
        setCausalMask(false);
        setShowRawScores(false);
        setScaleTemp(1.0);
        break;
      case 2: // Beat 3: Scaled Dot-Product QK^T / sqrt(d_k)
        setStageTab('attention2d');
        setFocusMode('scores');
        setHeadId('coreference');
        setSelectedToken(5); // "它"
        setCausalMask(false);
        setShowRawScores(true);
        setScaleTemp(1.0);
        break;
      case 3: // Beat 4: Causal Mask (-inf) + Softmax + Glowing Arcs
        setStageTab('attention2d');
        setFocusMode('mask-softmax');
        setHeadId('coreference');
        setSelectedToken(3); // "追逐" -> shows both glowing past arcs AND red -∞ masked future tokens!
        setCausalMask(true);
        setShowRawScores(false);
        setScaleTemp(1.0);
        break;
      case 4: // Beat 5: Weighted Value Aggregation + Multi-Head Attention
        setStageTab('attention2d');
        setFocusMode('aggregate');
        setHeadId('coreference');
        setSelectedToken(5); // "它" -> 68% "小猫" + 22% "疲惫"
        setCausalMask(true);
        setShowRawScores(false);
        setScaleTemp(1.0);
        break;
      case 5: // Beat 6: Temperature T & Top-p Autoregressive Sampling
        setStageTab('sampling2d');
        setTemperature(0.85);
        setTopP(0.9);
        break;
      case 6: // Beat 7: Free Exploration Sandbox
        setStageTab('attention2d');
        setFocusMode('aggregate');
        setHeadId('coreference');
        setSelectedToken(5);
        setCausalMask(true);
        setShowRawScores(false);
        setScaleTemp(1.0);
        break;
      default:
        break;
    }
  }, []);

  const director = useDirector(LESSON_BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(meta.id),
  });

  const handleResetSandbox = useCallback(() => {
    handleBeatChange(director.beatIndex);
    setSampledHistory([]);
  }, [director.beatIndex, handleBeatChange]);

  // Interactive 3D word selection: clicking a word cycles pairB (preserving pairA unless same)
  const handleSelectWord3D = useCallback(
    (wordId: string) => {
      soundEngine.playTick(720);
      if (wordId === pairB) return;
      if (wordId === pairA) {
        setPairA(pairB);
        setPairB(wordId);
      } else {
        setPairA(pairB);
        setPairB(wordId);
      }
    },
    [pairA, pairB],
  );

  // Derived readouts for Sandbox Controls
  const wordA = EMBEDDING_BY_ID[pairA] ?? EMBEDDING_WORDS[0];
  const wordB = EMBEDDING_BY_ID[pairB] ?? EMBEDDING_WORDS[1];
  const pairCos = useMemo(() => cosineSimilarity(wordA.vec, wordB.vec), [wordA, wordB]);

  const activeHead = useMemo(
    () => ATTENTION_HEADS.find((h) => h.id === headId) ?? ATTENTION_HEADS[0],
    [headId],
  );

  const attentionSummary = useMemo(() => {
    const res = scaledDotProductAttention(
      activeHead.queries,
      activeHead.keys,
      activeHead.values,
      { causal: causalMask, temperature: scaleTemp },
    );
    const row = res.weights[selectedToken] ?? [];
    return SENTENCE_TOKENS.map((t, i) => ({ token: t, weight: row[i] ?? 0 }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3);
  }, [activeHead, causalMask, scaleTemp, selectedToken]);

  const samplingSummary = useMemo(() => {
    const logits = CANDIDATE_TOKENS.map((t) => t.logit);
    const probs = softmax(logits, temperature);
    const nucleus = computeTopPMask(probs, topP);
    const hBits = computeEntropyBits(nucleus.renormalized);
    const keptCount = nucleus.included.filter(Boolean).length;
    return {
      probs,
      keptCount,
      entropy: hBits,
      perplexity: Math.pow(2, hBits),
    };
  }, [temperature, topP]);

  const handleSampledToken = useCallback((tokenId: string) => {
    setSampledHistory((prev) => [tokenId, ...prev].slice(0, 8));
  }, []);

  const triggerRoll = () => {
    soundEngine.playTick(680);
    setRollTrigger((n) => n + 1);
  };

  // Top-left 3-Stage Tab Switcher Overlay
  const stageTopOverlay = (
    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/75 bg-[#0B0E14]/88 p-1 backdrop-blur-md shadow-xl">
      {STAGE_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = stageTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              soundEngine.playTick(760);
              setStageTab(tab.id);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              active
                ? 'text-[#0B0E14] shadow-md'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
            style={active ? { backgroundColor: tab.accent } : undefined}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">{tab.label}</span>
            <span className="xl:hidden">{tab.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );

  // Active visual stage
  const stageNode =
    stageTab === 'embedding3d' ? (
      <EmbeddingSpace3D
        showParallelogram={showParallelogram}
        pairA={pairA}
        pairB={pairB}
        onSelectWord={handleSelectWord3D}
        autoRotate={autoRotate3D}
        cameraPresetKey={cameraPresetKey}
      />
    ) : stageTab === 'attention2d' ? (
      <AttentionFlow2D
        headId={headId}
        selectedToken={selectedToken}
        onSelectToken={setSelectedToken}
        causalMask={causalMask}
        showRawScores={showRawScores}
        scaleTemp={scaleTemp}
        focusMode={focusMode}
      />
    ) : (
      <SamplingLab2D
        temperature={temperature}
        topP={topP}
        rollTrigger={rollTrigger}
        lastSampledId={sampledHistory[0] ?? null}
        onSampledToken={handleSampledToken}
      />
    );

  // Context-Aware Sandbox Controls Panel
  const controlsNode = (
    <div className="space-y-3.5">
      {stageTab === 'embedding3d' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playTick(800);
                setShowParallelogram((v) => !v);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                showParallelogram
                  ? 'border-[#F472B6]/60 bg-[#F472B6]/15 text-[#F472B6]'
                  : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {showParallelogram ? '语义平行四边形：开' : '语义平行四边形：关'}
            </button>

            <button
              type="button"
              onClick={() => setAutoRotate3D((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                autoRotate3D
                  ? 'border-[#58C4DD]/50 bg-[#58C4DD]/15 text-[#58C4DD]'
                  : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
              title="切换星空自动公转"
            >
              <RotateCw className="w-3.5 h-3.5" />
              公转
            </button>
          </div>

          {/* Quick Semantic Pair Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">快速对比词对余弦相似度</div>
            <div className="grid grid-cols-2 gap-1.5">
              {PAIR_PRESETS.map((p) => {
                const active = pairA === p.a && pairB === p.b;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      soundEngine.playTick(720);
                      setPairA(p.a);
                      setPairB(p.b);
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#F7D060]/60 bg-[#F7D060]/15 text-[#F7D060]'
                        : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Word A / Word B selectors */}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">词向量 A</span>
              <select
                value={pairA}
                onChange={(e) => setPairA(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-[#58C4DD] focus:outline-none"
              >
                {EMBEDDING_WORDS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label} ({w.en})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">词向量 B</span>
              <select
                value={pairB}
                onChange={(e) => setPairB(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-[#58C4DD] focus:outline-none"
              >
                {EMBEDDING_WORDS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label} ({w.en})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Cosine similarity bar readout */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                cos({wordA.label}, {wordB.label})
              </span>
              <span
                className="font-mono font-bold"
                style={{
                  color: pairCos > 0.65 ? '#83C167' : pairCos > 0.15 ? '#F7D060' : '#FC6255',
                }}
              >
                {pairCos >= 0 ? `+${pairCos.toFixed(3)}` : pairCos.toFixed(3)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.round(((pairCos + 1) / 2) * 100)}%`,
                  backgroundColor:
                    pairCos > 0.65 ? '#83C167' : pairCos > 0.15 ? '#F7D060' : '#FC6255',
                }}
              />
            </div>
            <div className="text-[11px] text-slate-400">
              {pairCos > 0.75
                ? '夹角极小：两者位于同一语义星团，高度相似！'
                : pairCos > 0.2
                  ? '存在部分语义共享维度（中等相关）。'
                  : '几乎正交或反向：两者属于截然不同的语义领域。'}
            </div>
          </div>
        </>
      )}

      {stageTab === 'attention2d' && (
        <>
          {/* Multi-Head Switcher */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Layers className="w-3 h-3 text-[#F472B6]" />
                切换多头注意力（Multi-Head）
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {ATTENTION_HEADS.map((h) => {
                const active = headId === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playTick(740);
                      setHeadId(h.id);
                    }}
                    className={`text-left rounded-lg border px-2.5 py-2 text-xs transition-all ${
                      active
                        ? 'bg-slate-800/95 text-white font-semibold'
                        : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                    }`}
                    style={active ? { borderColor: `${h.accentColor}AA` } : undefined}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: h.accentColor }}
                      />
                      <span>{h.name}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              {activeHead.description}
            </p>
          </div>

          {/* Query Token Selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-400">选择当前查询词（Query Token）</div>
            <div className="grid grid-cols-6 gap-1">
              {SENTENCE_TOKENS.map((tok, idx) => {
                const active = selectedToken === idx;
                return (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playTick(620 + idx * 55);
                      setSelectedToken(idx);
                    }}
                    className={`rounded-lg border py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#F7D060] bg-[#F7D060]/20 text-[#F7D060]'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {tok.text}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Causal Mask & Matrix View toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playTick(causalMask ? 540 : 820);
                setCausalMask((v) => !v);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                causalMask
                  ? 'border-[#FC6255]/60 bg-[#FC6255]/15 text-[#FC6255]'
                  : 'border-slate-700 bg-slate-900/70 text-slate-300'
              }`}
            >
              {causalMask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {causalMask ? '因果掩码 −∞：开' : '双向可见（无掩码）'}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playTick(760);
                setShowRawScores((v) => !v);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                showRawScores
                  ? 'border-[#5CD0B3]/60 bg-[#5CD0B3]/15 text-[#5CD0B3]'
                  : 'border-[#F472B6]/50 bg-[#F472B6]/15 text-[#F472B6]'
              }`}
            >
              {showRawScores ? '显示：原始 QKᵀ/√d_k' : '显示：Softmax 概率'}
            </button>
          </div>

          {/* Right panel inspector mode selector */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'qkv', label: 'QKV 投影' },
                { id: 'scores', label: '点积拆解' },
                { id: 'aggregate', label: 'V 加权聚合' },
              ] as const
            ).map((m) => {
              const active =
                focusMode === m.id || (m.id === 'aggregate' && focusMode === 'mask-softmax');
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick(700);
                    setFocusMode(m.id);
                    if (m.id === 'scores') setShowRawScores(true);
                    if (m.id === 'aggregate') setShowRawScores(false);
                  }}
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#58C4DD]/60 bg-[#58C4DD]/15 text-[#58C4DD]'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* √d_k Scaling Strength Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">√d_k 缩放平滑度（越小越易饱和）</span>
              <span className="font-mono font-bold text-[#5CD0B3]">{scaleTemp.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.2}
              step={0.05}
              value={scaleTemp}
              onChange={(e) => setScaleTemp(parseFloat(e.target.value))}
              className="w-full accent-[#5CD0B3] cursor-pointer"
            />
          </div>

          {/* Live Top-3 Attention Targets Summary */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/80 p-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400 shrink-0">
              「{SENTENCE_TOKENS[selectedToken].text}」最关注：
            </span>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {attentionSummary
                .filter((x) => x.weight >= 0.02)
                .map(({ token, weight }) => (
                  <span
                    key={token.id}
                    className="rounded-md px-1.5 py-0.5 font-mono font-semibold"
                    style={{
                      backgroundColor: `${token.color}20`,
                      color: token.color,
                    }}
                  >
                    {token.text} {Math.round(weight * 100)}%
                  </span>
                ))}
            </div>
          </div>
        </>
      )}

      {stageTab === 'sampling2d' && (
        <>
          {/* Temperature T Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">采样温度 Temperature (T)</span>
              <span className="font-mono font-bold text-[#FF862F]">T = {temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={2.5}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="w-full accent-[#FF862F] cursor-pointer"
            />
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: '0.2 严谨代码', val: 0.2 },
                { label: '0.85 日常对话', val: 0.85 },
                { label: '1.9 创意写诗', val: 1.9 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick(740);
                    setTemperature(preset.val);
                  }}
                  className={`rounded-lg border py-1 text-[11px] font-medium transition-colors ${
                    Math.abs(temperature - preset.val) < 0.06
                      ? 'border-[#FF862F]/60 bg-[#FF862F]/15 text-[#FF862F]'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Top-p Nucleus Cutoff Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Top-p 核采样截断线</span>
              <span className="font-mono font-bold text-[#F7D060]">
                p = {topP.toFixed(2)}（保留 {samplingSummary.keptCount}/6 词）
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1.0}
              step={0.02}
              value={topP}
              onChange={(e) => setTopP(parseFloat(e.target.value))}
              className="w-full accent-[#F7D060] cursor-pointer"
            />
          </div>

          {/* One-click Animated Roulette Sample Button */}
          <button
            type="button"
            onClick={triggerRoll}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF862F] to-[#F472B6] px-4 py-2.5 text-sm font-bold text-[#0B0E14] shadow-lg hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Dice5 className="w-4 h-4" />
            掷骰子采样生成下一个词！
          </button>

          {/* Entropy & Perplexity Readout */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/80 p-2.5 text-center">
              <div className="text-[10px] text-slate-400">信息熵 H(P)</div>
              <div className="font-mono text-sm font-bold text-[#58C4DD]">
                {samplingSummary.entropy.toFixed(2)} bits
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/80 p-2.5 text-center">
              <div className="text-[10px] text-slate-400">困惑度 PPL = 2ᴴ</div>
              <div className="font-mono text-sm font-bold text-[#F7D060]">
                {samplingSummary.perplexity.toFixed(2)} 词
              </div>
            </div>
          </div>

          {/* Sampled Generation Preview Strip */}
          {sampledHistory.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/85 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>近期采样结果（对比不同 T 的发散度）</span>
                <button
                  type="button"
                  onClick={() => setSampledHistory([])}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-200 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  清空
                </button>
              </div>
              <div className="text-xs text-slate-200 font-medium">
                最新生成：「{SAMPLING_PROMPT}{' '}
                <span
                  className="font-bold underline decoration-dotted underline-offset-4"
                  style={{
                    color:
                      CANDIDATE_TOKENS.find((t) => t.id === sampledHistory[0])?.color ?? '#F7D060',
                  }}
                >
                  {CANDIDATE_TOKENS.find((t) => t.id === sampledHistory[0])?.text}
                </span>
                」
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sampledHistory.map((id, idx) => {
                  const tok = CANDIDATE_TOKENS.find((t) => t.id === id);
                  if (!tok) return null;
                  return (
                    <span
                      key={`${id}-${idx}`}
                      className="rounded-md px-2 py-0.5 text-[11px] font-semibold border"
                      style={{
                        borderColor: `${tok.color}55`,
                        backgroundColor: `${tok.color}18`,
                        color: tok.color,
                      }}
                    >
                      {tok.text}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <CinemaPlayer
      meta={meta}
      beats={LESSON_BEATS}
      director={director}
      stage={stageNode}
      stageTopOverlay={stageTopOverlay}
      controls={controlsNode}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default TransformerAttentionLesson;
