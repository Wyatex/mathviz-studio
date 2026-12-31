import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Lock, Sparkles } from 'lucide-react';
import type { LessonMeta } from '@/types/lesson';
import { STAGE_LABELS } from '@/types/lesson';
import { useLearning } from '@/context/LearningContext';

interface KnowledgeGraphProps {
  lessons: LessonMeta[];
}

export const KnowledgeGraph: React.FC<KnowledgeGraphProps> = ({ lessons }) => {
  const navigate = useNavigate();
  const { isCompleted } = useLearning();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const byId = new Map(lessons.map((l) => [l.id, l]));

  // Determine connected highlight set (prerequisites + dependents)
  const highlightedIds = new Set<string>();
  if (hoveredId) {
    highlightedIds.add(hoveredId);
    const hovered = byId.get(hoveredId);
    hovered?.prerequisites.forEach((p) => highlightedIds.add(p));
    lessons.forEach((l) => {
      if (l.prerequisites.includes(hoveredId)) highlightedIds.add(l.id);
    });
  }

  return (
    <div className="relative w-full rounded-2xl border border-slate-800/90 bg-[#0E131E]/95 p-4 sm:p-6 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F7D060]" />
            跨学段数学知识演化图谱（初中 → 高中 → 大学 → 现代 LLM 与图形学）
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            悬停节点查看前置与进阶脉络，点击已上线旗舰课程直接进入 2D/3D 交互剧场
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#83C167]" /> 初中
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F7D060]" /> 高中
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58C4DD]" /> 大学核心
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F472B6]" /> LLM 与图形学
          </span>
        </div>
      </div>

      {/* Graph Canvas */}
      <div className="relative min-w-[920px] h-[395px] rounded-xl bg-[#090C12] border border-slate-800/70 overflow-hidden">
        {/* Stage vertical column guides */}
        <div className="absolute inset-0 grid grid-cols-4 pointer-events-none">
          <div className="border-r border-dashed border-slate-800/70 p-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#83C167]/75">
              Phase I · 初中直觉
            </span>
          </div>
          <div className="border-r border-dashed border-slate-800/70 p-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#F7D060]/75">
              Phase II · 高中升维
            </span>
          </div>
          <div className="border-r border-dashed border-slate-800/70 p-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#58C4DD]/75">
              Phase III · 大学三大核心
            </span>
          </div>
          <div className="p-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#F472B6]/85">
              Phase IV · LLM 与图形学
            </span>
          </div>
        </div>

        {/* SVG Directed Edges */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1000 395" preserveAspectRatio="none">
          <defs>
            <marker
              id="arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#58C4DD" />
            </marker>
            <marker
              id="arrow-dim"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="rgba(148,163,184,0.35)" />
            </marker>
          </defs>

          {lessons.flatMap((lesson) =>
            lesson.prerequisites.map((preId) => {
              const pre = byId.get(preId);
              if (!pre) return null;
              const x1 = pre.graphPosition.x * 10;
              const y1 = pre.graphPosition.y * 3.95;
              const x2 = lesson.graphPosition.x * 10;
              const y2 = lesson.graphPosition.y * 3.95;
              const midX = (x1 + x2) / 2;
              const isHighlighted =
                hoveredId !== null &&
                ((hoveredId === lesson.id && preId === pre.id) ||
                  (hoveredId === pre.id && lesson.prerequisites.includes(hoveredId)));

              return (
                <path
                  key={`${preId}->${lesson.id}`}
                  d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={isHighlighted ? '#58C4DD' : 'rgba(148, 163, 184, 0.25)'}
                  strokeWidth={isHighlighted ? 2.6 : 1.5}
                  strokeDasharray={lesson.comingSoon ? '5 5' : undefined}
                  markerEnd={isHighlighted ? 'url(#arrow-active)' : 'url(#arrow-dim)'}
                  style={{ transition: 'stroke 0.2s, stroke-width 0.2s' }}
                />
              );
            }),
          )}
        </svg>

        {/* Interactive Nodes */}
        {lessons.map((lesson) => {
          const isDimmed = hoveredId !== null && !highlightedIds.has(lesson.id);
          const isHovered = hoveredId === lesson.id;
          const completed = isCompleted(lesson.id);
          const stageColor = STAGE_LABELS[lesson.stage].color;

          return (
            <button
              key={lesson.id}
              type="button"
              onMouseEnter={() => setHoveredId(lesson.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => {
                if (!lesson.comingSoon) navigate(`/lesson/${lesson.slug}`);
              }}
              style={{
                left: `${lesson.graphPosition.x}%`,
                top: `${lesson.graphPosition.y}%`,
                borderColor: isHovered
                  ? lesson.accentColor
                  : lesson.comingSoon
                    ? 'rgba(148,163,184,0.2)'
                    : `${lesson.accentColor}66`,
                boxShadow: isHovered ? `0 0 24px ${lesson.accentColor}44` : undefined,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-3 py-2 text-left backdrop-blur-md transition-all duration-200 ${
                lesson.comingSoon
                  ? 'bg-[#111622]/70 cursor-default'
                  : 'bg-[#131926]/95 cursor-pointer hover:scale-105'
              } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: lesson.comingSoon ? '#64748B' : stageColor }}
                />
                <span className="text-[10px] font-mono text-slate-400">{lesson.dimension}</span>
                {completed && <CheckCircle2 className="w-3 h-3 text-[#83C167] ml-auto" />}
                {lesson.comingSoon && <Lock className="w-3 h-3 text-slate-500 ml-auto" />}
              </div>
              <div className="text-xs font-bold text-slate-100 whitespace-nowrap max-w-[165px] truncate">
                {lesson.title}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap max-w-[165px] truncate">
                {lesson.comingSoon ? '即将上线 · 规划中' : lesson.englishTitle}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
