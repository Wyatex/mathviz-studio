import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Box,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ACTIVE_LESSONS, LESSONS } from '@/lessons/registry';
import { DISCIPLINE_LABELS, STAGE_LABELS, type EducationStage } from '@/types/lesson';
import { HeroMathCanvas } from '@/components/HeroMathCanvas';
import { KnowledgeGraph } from '@/components/KnowledgeGraph';
import { SymbolGlossaryModal } from '@/components/SymbolGlossaryModal';
import { useLearning } from '@/context/LearningContext';

type FilterTab = 'all' | EducationStage;

export const HomePage: React.FC = () => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const { completedIds, isCompleted, soundEnabled, toggleSound } = useLearning();

  const filteredActive =
    filter === 'all' ? ACTIVE_LESSONS : ACTIVE_LESSONS.filter((l) => l.stage === filter);

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100">
      {/* Top Navbar */}
      <nav className="sticky top-0 z-30 border-b border-slate-800/70 bg-[#0B0E14]/85 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#58C4DD] via-[#9A72AC] to-[#F7D060] p-[1.5px]">
              <div className="w-full h-full rounded-[6.5px] bg-[#0B0E14] flex items-center justify-center font-mono text-xs font-extrabold text-[#58C4DD]">
                ∫∑
              </div>
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-white">MathViz Studio</div>
              <div className="text-[10px] font-mono text-slate-400 leading-none">
                2D / 3D Interactive Math Cinema
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setGlossaryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F7D060]/40 bg-[#F7D060]/10 px-2.5 py-1.5 text-xs font-medium text-[#F7D060] hover:bg-[#F7D060]/20 transition-colors"
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>小白符号词典</span>
            </button>

            <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1 text-xs text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#83C167]" />
              <span>
                学习进度 <strong className="text-white">{completedIds.length}</strong> /{' '}
                {ACTIVE_LESSONS.length}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleSound}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                soundEnabled
                  ? 'border-[#58C4DD]/50 bg-[#58C4DD]/15 text-[#58C4DD]'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
              title="切换微音效"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{soundEnabled ? '音效开' : '静音'}</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section with Animated Mathematical Field */}
      <section className="relative overflow-hidden border-b border-slate-800/80">
        <div className="absolute inset-0">
          <HeroMathCanvas />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/92 via-[#0B0E14]/72 to-transparent pointer-events-none" />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 py-16 sm:py-22">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="max-w-2xl space-y-5"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#58C4DD]/35 bg-[#58C4DD]/10 px-3.5 py-1 text-xs font-medium text-[#58C4DD] backdrop-blur-sm">
              <Sparkles className="w-3.5 h-3.5" />
              3Blue1Brown 视觉美学 × 实时 2D/3D 交互沙盒
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.15]">
              不再背诵公式，
              <span className="bg-gradient-to-r from-[#58C4DD] via-[#F7D060] to-[#83C167] bg-clip-text text-transparent">
                亲眼看见数学的本质
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              横跨 <strong className="text-white">初中 · 高中 · 大学（线代 / 高数 / 概率论）· 现代 LLM 与图形学</strong>
              的沉浸式交互教材。像看电影一样步进分镜动画，每一步自带<strong className="text-[#F7D060]">小白数学符号解码</strong>，更能在任意一帧拖拽画布：扭曲空间网格、旋转 3D RoPE 位置编码、调度 MoE 专家或打亮 3D 光照球体！
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/lesson/transformer-attention"
                className="inline-flex items-center gap-2 rounded-xl bg-[#58C4DD] px-5 py-3 text-sm font-bold text-[#0B0E14] shadow-lg shadow-[#58C4DD]/20 hover:brightness-110 transition-all"
              >
                <Play className="w-4 h-4 fill-current" />
                体验：Transformer 自注意力 3D
              </Link>
              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#F7D060]/45 bg-[#F7D060]/10 px-4 py-3 text-sm font-semibold text-[#F7D060] hover:bg-[#F7D060]/20 transition-colors"
              >
                <BookMarked className="w-4 h-4" />
                先看数学符号词典
              </button>
              <a
                href="#curriculum"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/75 px-4 py-3 text-sm font-semibold text-slate-200 hover:border-[#58C4DD]/50 hover:text-white transition-colors"
              >
                <Compass className="w-4 h-4 text-[#58C4DD]" />
                全部 8 节旗舰课
              </a>
            </div>

            {/* Key Feature Pills */}
            <div className="grid grid-cols-3 gap-3 pt-4 max-w-xl">
              <div className="rounded-xl border border-slate-800/90 bg-[#0E131E]/85 px-3.5 py-2.5 backdrop-blur-sm">
                <div className="text-xs font-mono text-[#58C4DD] font-bold">2D + 3D</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Canvas + WebGL 实时渲染</div>
              </div>
              <div className="rounded-xl border border-slate-800/90 bg-[#0E131E]/85 px-3.5 py-2.5 backdrop-blur-sm">
                <div className="text-xs font-mono text-[#F7D060] font-bold">分镜导演</div>
                <div className="text-[11px] text-slate-400 mt-0.5">自动演示 + 随时拖拽接管</div>
              </div>
              <div className="rounded-xl border border-slate-800/90 bg-[#0E131E]/85 px-3.5 py-2.5 backdrop-blur-sm">
                <div className="text-xs font-mono text-[#83C167] font-bold">同色公式</div>
                <div className="text-[11px] text-slate-400 mt-0.5">KaTeX 配色与几何联动</div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-12 space-y-14">
        {/* Curriculum Cards Section */}
        <section id="curriculum" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#58C4DD] mb-1">
                Flagship Interactive Lessons
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                八大旗舰可视化教程（初中 → 大学 → LLM 与图形学）
              </h2>
            </div>

            {/* Stage Filter Tabs */}
            <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-[#111622] p-1">
              {(
                [
                  { id: 'all', label: '全部学段' },
                  { id: 'middle', label: '初中' },
                  { id: 'high', label: '高中' },
                  { id: 'university', label: '大学核心' },
                  { id: 'llm', label: 'LLM 与图形学' },
                ] as Array<{ id: FilterTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    filter === tab.id
                      ? 'bg-[#58C4DD] text-[#0B0E14]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredActive.map((lesson, idx) => {
              const stage = STAGE_LABELS[lesson.stage];
              const disc = DISCIPLINE_LABELS[lesson.discipline];
              const done = isCompleted(lesson.id);

              return (
                <motion.div
                  key={lesson.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.05 }}
                >
                  <Link
                    to={`/lesson/${lesson.slug}`}
                    className="group relative flex flex-col h-full rounded-2xl border border-slate-800/90 bg-[#111622] p-5 hover:border-slate-600 transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl"
                    style={{
                      boxShadow: `inset 0 1px 0 0 ${lesson.accentColor}30`,
                    }}
                  >
                    {/* Top accent bar */}
                    <div
                      className="absolute inset-x-6 top-0 h-[2px] rounded-full opacity-80 group-hover:opacity-100 transition-opacity"
                      style={{ backgroundColor: lesson.accentColor }}
                    />

                    {/* Badges row */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: `${stage.color}1C`,
                            color: stage.color,
                          }}
                        >
                          {stage.zh}
                        </span>
                        <span className="rounded-full bg-slate-800/90 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          {disc.zh}
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#0B0E14] px-2 py-0.5 text-[10px] font-mono text-slate-300">
                        {lesson.dimension.includes('3D') ? (
                          <Box className="w-3 h-3 text-[#F7D060]" />
                        ) : (
                          <Layers className="w-3 h-3 text-[#58C4DD]" />
                        )}
                        {lesson.dimension}
                      </span>
                    </div>

                    {/* Title */}
                    <h3 className="text-lg font-bold text-white group-hover:text-[#58C4DD] transition-colors flex items-center gap-2">
                      <span>{lesson.title}</span>
                      {done && <CheckCircle2 className="w-4 h-4 text-[#83C167] shrink-0" />}
                    </h3>
                    <div className="text-xs font-mono text-slate-500 mt-0.5 mb-3">
                      {lesson.englishTitle}
                    </div>

                    {/* Summary */}
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed flex-1">
                      {lesson.summary}
                    </p>

                    {/* Tags */}
                    <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-slate-800/70">
                      {lesson.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-slate-800/60 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    {/* Footer CTA */}
                    <div className="mt-4 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Clock className="w-3.5 h-3.5" />约 {lesson.estimatedMinutes} 分钟互动
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-semibold group-hover:translate-x-1 transition-transform"
                        style={{ color: lesson.accentColor }}
                      >
                        进入剧场 <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Cross-Stage Knowledge Graph */}
        <section className="space-y-4">
          <KnowledgeGraph lessons={LESSONS} />
        </section>

        {/* Pedagogical Design Philosophy */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="rounded-2xl border border-slate-800/80 bg-[#111622]/80 p-5 space-y-2">
            <BookOpen className="w-5 h-5 text-[#58C4DD]" />
            <h4 className="font-bold text-white text-sm">直觉先行，公式水到渠成</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              遵循 3Blue1Brown 的教学哲学：先通过连续的几何形变让你“看见”规律，再让精准的数学符号带着同色标记自然浮现。
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-[#111622]/80 p-5 space-y-2">
            <Box className="w-5 h-5 text-[#F7D060]" />
            <h4 className="font-bold text-white text-sm">2D 与 3D 无缝升维</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              从平面抛物线到 3D 双圆锥截切、从 2D 网格扭曲到 3D 线性空间变换与梯度曲面，打破黑板与纸面的维度限制。
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-[#111622]/80 p-5 space-y-2">
            <Sparkles className="w-5 h-5 text-[#83C167]" />
            <h4 className="font-bold text-white text-sm">纯静态架构，随处部署</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              基于 Vite 8 + React 19 + Three.js + KaTeX 构建，零后端依赖，一键静态托管至 Vercel 与 GitHub Pages。
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/70 py-8 text-center text-xs text-slate-500">
        MathViz Studio · Inspired by 3Blue1Brown &amp; Explorable Explanations · Built with Vite 8, React 19, Three.js &amp; KaTeX
      </footer>

      <SymbolGlossaryModal open={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
    </div>
  );
};
