import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DirectorState } from '@/engine/director/useDirector';
import type { LessonBeat, LessonMeta } from '@/types/lesson';
import { DISCIPLINE_LABELS, STAGE_LABELS } from '@/types/lesson';
import { MathTex } from '@/engine/formula/MathTex';
import { useLearning } from '@/context/LearningContext';
import { BeatSymbolsCard, SymbolGlossaryModal } from '@/components/SymbolGlossaryModal';

interface CinemaPlayerProps {
  meta: LessonMeta;
  beats: LessonBeat[];
  director: DirectorState;
  stage: React.ReactNode;
  controls?: React.ReactNode;
  stageTopOverlay?: React.ReactNode;
  onResetSandbox?: () => void;
}

export const CinemaPlayer: React.FC<CinemaPlayerProps> = ({
  meta,
  beats,
  director,
  stage,
  controls,
  stageTopOverlay,
  onResetSandbox,
}) => {
  const [cinemaMode, setCinemaMode] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const { soundEnabled, toggleSound, isCompleted } = useLearning();
  const stageInfo = STAGE_LABELS[meta.stage];
  const discInfo = DISCIPLINE_LABELS[meta.discipline];
  const completed = isCompleted(meta.id);
  const beat = director.currentBeat;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-100">
      {/* Top Cinema Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0B0E14]/90 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#58C4DD]/50 hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回课程表
          </Link>

          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: `${stageInfo.color}1F`,
                color: stageInfo.color,
              }}
            >
              {stageInfo.zh}
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium border"
              style={{
                borderColor: `${discInfo.color}44`,
                color: discInfo.color,
              }}
            >
              {discInfo.zh}
            </span>
            <span className="rounded-full bg-slate-800/90 px-2 py-0.5 text-[11px] font-mono text-slate-300">
              {meta.dimension}
            </span>
          </div>

          <div className="min-w-0">
            <h1 className="truncate text-sm sm:text-base font-bold tracking-tight text-white flex items-center gap-2">
              <span className="truncate">{meta.title}</span>
              {completed && (
                <CheckCircle2 className="w-4 h-4 text-[#83C167] shrink-0" aria-label="已完成" />
              )}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setGlossaryOpen(true)}
            title="打开数学符号小白词典"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F7D060]/40 bg-[#F7D060]/10 px-2.5 py-1.5 text-xs font-medium text-[#F7D060] hover:bg-[#F7D060]/20 transition-colors"
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">符号词典</span>
          </button>

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? '关闭微音效' : '开启交互微音效'}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
              soundEnabled
                ? 'border-[#58C4DD]/50 bg-[#58C4DD]/15 text-[#58C4DD]'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{soundEnabled ? '音效开' : '静音'}</span>
          </button>

          {onResetSandbox && (
            <button
              type="button"
              onClick={onResetSandbox}
              title="重置当前沙盒参数"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">重置参数</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCinemaMode((v) => !v)}
            title={cinemaMode ? '退出全屏剧场' : '全屏剧场模式'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 hover:border-[#58C4DD]/50 hover:text-white transition-colors"
          >
            {cinemaMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{cinemaMode ? '分屏讲义' : '剧场模式'}</span>
          </button>
        </div>
      </header>

      {/* Main Split Stage + Narrative */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Visual Stage + Timeline Transport */}
        <section
          className={`flex flex-col min-w-0 ${
            cinemaMode ? 'w-full h-[calc(100vh-53px)]' : 'lg:flex-1 h-[58vh] lg:h-[calc(100vh-53px)]'
          }`}
        >
          {/* Canvas / 3D Viewport */}
          <div className="relative flex-1 min-h-0 stage-glow overflow-hidden border-b border-slate-800/80">
            {stage}

            {/* Top-left overlay: interactive hint & custom mode switchers */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 max-w-[75%]">
              {stageTopOverlay && (
                <div className="pointer-events-auto">{stageTopOverlay}</div>
              )}
              {beat.sandboxHint && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#58C4DD]/35 bg-[#0B0E14]/82 px-3 py-1 text-xs text-[#58C4DD] backdrop-blur-md shadow-lg">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{beat.sandboxHint}</span>
                </div>
              )}
            </div>

            {/* Bottom 3Blue1Brown Subtitle Caption */}
            <div className="pointer-events-none absolute bottom-3 inset-x-4 z-10 flex justify-center">
              <AnimatePresence mode="wait">
                <motion.div
                  key={beat.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                  className="max-w-3xl rounded-xl border border-slate-700/60 bg-[#0B0E14]/86 px-4 py-2 text-center text-xs sm:text-sm text-slate-100 shadow-2xl backdrop-blur-md"
                >
                  <span className="mr-2 font-mono text-[11px] font-bold text-[#F7D060]">
                    [{director.beatIndex + 1}/{director.totalBeats}]
                  </span>
                  {beat.subtitle}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom Timeline & Transport Bar */}
          <div className="shrink-0 bg-[#101521] px-4 py-3 border-t border-slate-800/70">
            {/* Segmented Beat Progress Timeline */}
            <div className="flex items-center gap-1.5 mb-2.5">
              {beats.map((b, idx) => {
                const isPast = idx < director.beatIndex;
                const isCurrent = idx === director.beatIndex;
                const fillPct = isPast
                  ? 100
                  : isCurrent
                    ? Math.max(12, director.beatProgress * 100)
                    : 0;

                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      director.pause();
                      director.goTo(idx);
                    }}
                    title={`分镜 ${idx + 1}: ${b.title}`}
                    className="group relative flex-1 h-2 rounded-full bg-slate-800 overflow-hidden cursor-pointer hover:h-2.5 transition-all"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{
                        width: `${fillPct}%`,
                        backgroundColor: isCurrent ? meta.accentColor : '#58C4DD99',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    director.pause();
                    director.prev();
                  }}
                  disabled={director.beatIndex === 0}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700/80 bg-slate-900 text-slate-200 hover:border-[#58C4DD]/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  title="上一分镜 (←)"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={director.togglePlay}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3.5 h-8 text-xs font-semibold text-[#0B0E14] shadow-md transition-transform active:scale-95"
                  style={{ backgroundColor: meta.accentColor }}
                  title="播放/暂停分镜演示 (Space)"
                >
                  {director.isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      暂停演示
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {director.beatIndex === director.totalBeats - 1 ? '重头播放' : '自动演示'}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    director.pause();
                    director.next();
                  }}
                  disabled={director.beatIndex === director.totalBeats - 1}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700/80 bg-slate-900 text-slate-200 hover:border-[#58C4DD]/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  title="下一分镜 (→)"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={director.reset}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white transition-colors"
                  title="回到第 1 镜 (R)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                <span>
                  分镜 <strong className="text-slate-100">{director.beatIndex + 1}</strong> / {director.totalBeats}
                </span>
                <span className="text-slate-600">|</span>
                <span>Space 播放 · ←/→ 切镜</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Narrative Prose + Interactive Formula + Sandbox Controls */}
        {!cinemaMode && (
          <aside className="w-full lg:w-[410px] xl:w-[445px] shrink-0 border-l border-slate-800/80 bg-[#111622] lg:h-[calc(100vh-53px)] overflow-y-auto">
            <div className="p-5 space-y-5">
              {/* Active Beat Story Card */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={beat.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">
                      <span
                        className="inline-block w-2 h-2 rounded-full"
                        style={{ backgroundColor: meta.accentColor }}
                      />
                      Scene {director.beatIndex + 1} of {director.totalBeats}
                    </div>
                    <h2 className="text-lg font-bold text-white leading-snug">{beat.title}</h2>
                  </div>

                  <p className="text-sm leading-7 text-slate-300 whitespace-pre-line">
                    {beat.narration}
                  </p>

                  {beat.formula && (
                    <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/90 px-4 py-3 text-center shadow-inner">
                      <MathTex tex={beat.formula} display />
                    </div>
                  )}

                  {beat.symbols && beat.symbols.length > 0 && (
                    <BeatSymbolsCard
                      symbolIds={beat.symbols}
                      onOpenGlossary={() => setGlossaryOpen(true)}
                    />
                  )}

                  {beat.keyInsight && (
                    <div className="rounded-xl border border-[#F7D060]/30 bg-[#F7D060]/8 p-3.5 text-xs leading-relaxed text-amber-100/95 flex gap-2.5">
                      <Lightbulb className="w-4 h-4 text-[#F7D060] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-[#F7D060] mb-0.5">直觉核心</div>
                        <div>{beat.keyInsight}</div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              {/* Sandbox Controls Slot */}
              {controls && (
                <div className="rounded-2xl border border-slate-700/60 bg-[#0E131E] p-4 space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#58C4DD]">
                    <Sliders className="w-3.5 h-3.5" />
                    自由交互沙盒（随时接管参数）
                  </div>
                  {controls}
                </div>
              )}

              {/* Beat Index Outline */}
              <div className="pt-2 border-t border-slate-800/80">
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5">
                  本课分镜脚本目录
                </div>
                <div className="space-y-1">
                  {beats.map((b, idx) => {
                    const active = idx === director.beatIndex;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          director.pause();
                          director.goTo(idx);
                        }}
                        className={`w-full text-left flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                          active
                            ? 'bg-slate-800/90 text-white font-semibold border border-slate-700/80'
                            : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-md flex items-center justify-center font-mono text-[11px] shrink-0"
                          style={{
                            backgroundColor: active ? `${meta.accentColor}26` : 'rgba(30,41,59,0.7)',
                            color: active ? meta.accentColor : '#94A3B8',
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate">{b.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      <SymbolGlossaryModal
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        initialStage={meta.stage}
      />
    </div>
  );
};
