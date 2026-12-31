import React, { useMemo, useState } from 'react';
import { BookMarked, ChevronDown, ChevronUp, HelpCircle, Search, X } from 'lucide-react';
import { MATH_SYMBOLS, getSymbolsByIds, type MathSymbolEntry } from '@/data/mathSymbols';
import { MathTex } from '@/engine/formula/MathTex';
import { STAGE_LABELS, type EducationStage } from '@/types/lesson';

interface BeatSymbolsCardProps {
  symbolIds?: string[];
  onOpenGlossary?: () => void;
}

/**
 * Contextual beginner-friendly symbol decoder displayed directly beneath a beat's formula.
 */
export const BeatSymbolsCard: React.FC<BeatSymbolsCardProps> = ({
  symbolIds,
  onOpenGlossary,
}) => {
  const symbols = useMemo(() => getSymbolsByIds(symbolIds), [symbolIds]);
  const [expanded, setExpanded] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);

  if (symbols.length === 0) return null;

  const selected = symbols.find((s) => s.id === activeId) ?? null;

  return (
    <div className="rounded-xl border border-slate-700/65 bg-[#0D121D] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/70">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-[#58C4DD] transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-[#58C4DD]" />
          <span>小白符号解码（本镜用到 {symbols.length} 个符号）</span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {onOpenGlossary && (
          <button
            type="button"
            onClick={onOpenGlossary}
            className="text-[11px] font-medium text-[#58C4DD] hover:underline"
          >
            全部符号词典 →
          </button>
        )}
      </div>

      {expanded && (
        <div className="p-2.5 space-y-2">
          {/* Quick interactive symbol chips */}
          <div className="flex flex-wrap gap-1.5">
            {symbols.map((sym) => {
              const isSelected = selected?.id === sym.id;
              return (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() => setActiveId(isSelected ? null : sym.id)}
                  style={{
                    borderColor: isSelected ? sym.color : `${sym.color}44`,
                    backgroundColor: isSelected ? `${sym.color}20` : 'rgba(15, 23, 42, 0.7)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-all hover:scale-[1.02]"
                >
                  <span style={{ color: sym.color }} className="font-semibold">
                    <MathTex tex={sym.tex} />
                  </span>
                  <span className="text-[11px] text-slate-300">{sym.name}</span>
                </button>
              );
            })}
          </div>

          {/* Detail view for clicked chip, or compact list of all symbols */}
          {selected ? (
            <div
              className="rounded-lg border p-2.5 text-xs space-y-1 bg-[#090C12]/90"
              style={{ borderColor: `${selected.color}55` }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span style={{ color: selected.color }} className="text-sm font-bold">
                    <MathTex tex={selected.tex} />
                  </span>
                  <span className="font-bold text-white">{selected.name}</span>
                  <span className="text-[11px] text-slate-400">({selected.pronunciation})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="text-slate-500 hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-slate-200 leading-relaxed">{selected.plainMeaning}</p>
              <div className="text-[11px] text-slate-400 font-mono pt-0.5">
                例：{selected.example}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {symbols.map((sym) => (
                <div
                  key={sym.id}
                  onClick={() => setActiveId(sym.id)}
                  className="flex items-start gap-2 rounded-lg bg-[#090C12]/70 px-2.5 py-1.5 text-[11px] leading-relaxed cursor-pointer hover:bg-slate-800/50 transition-colors"
                >
                  <span
                    className="shrink-0 min-w-[3.2rem] text-center font-semibold pt-0.5"
                    style={{ color: sym.color }}
                  >
                    <MathTex tex={sym.tex} />
                  </span>
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-100">{sym.name}</span>
                    <span className="text-slate-500 mx-1">·</span>
                    <span className="text-slate-300">{sym.plainMeaning}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface SymbolGlossaryModalProps {
  open: boolean;
  onClose: () => void;
  initialStage?: EducationStage | 'all';
}

export const SymbolGlossaryModal: React.FC<SymbolGlossaryModalProps> = ({
  open,
  onClose,
  initialStage = 'all',
}) => {
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<EducationStage | 'all'>(initialStage);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MATH_SYMBOLS.filter((item: MathSymbolEntry) => {
      if (stageFilter !== 'all' && item.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.pronunciation.toLowerCase().includes(q) ||
        item.plainMeaning.toLowerCase().includes(q) ||
        item.tex.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q)
      );
    });
  }, [query, stageFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl border border-slate-700/80 bg-[#0E131E] text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 bg-[#111622]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#58C4DD]/15 border border-[#58C4DD]/40 flex items-center justify-center">
              <BookMarked className="w-4 h-4 text-[#58C4DD]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                数学符号小白百科词典（共 {MATH_SYMBOLS.length} 个高频符号）
              </h2>
              <p className="text-xs text-slate-400">
                涵盖初中 → 高中 → 大学（线代/高数/概率）→ 现代 LLM &amp; Transformer，附读音与大白话直觉
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700/80 bg-slate-900 p-1.5 text-slate-400 hover:text-white transition-colors"
            title="关闭词典"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Stage Filter Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 px-5 py-3 border-b border-slate-800/80 bg-[#0B0E14]/70">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索符号含义、中文名或读音（如：梯度、Delta、Softmax、RoPE、偏导…）"
              className="w-full rounded-lg border border-slate-700/80 bg-[#111622] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#58C4DD] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'middle', label: '初中' },
                { id: 'high', label: '高中' },
                { id: 'university', label: '大学' },
                { id: 'llm', label: 'LLM / AI' },
              ] as Array<{ id: EducationStage | 'all'; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStageFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  stageFilter === tab.id
                    ? 'bg-[#58C4DD] text-[#0B0E14]'
                    : 'bg-slate-800/70 text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Symbol Cards Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              未找到匹配的数学符号，试试其他关键词。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filtered.map((sym) => {
                const st = STAGE_LABELS[sym.stage];
                return (
                  <div
                    key={sym.id}
                    className="rounded-xl border border-slate-800/90 bg-[#111622] p-3.5 space-y-2 hover:border-slate-600 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="min-w-[3.4rem] h-10 px-2 rounded-lg flex items-center justify-center border bg-[#090C12]"
                          style={{
                            borderColor: `${sym.color}55`,
                            color: sym.color,
                          }}
                        >
                          <MathTex tex={sym.tex} />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white">{sym.name}</div>
                          <div className="text-[11px] text-slate-400">{sym.pronunciation}</div>
                        </div>
                      </div>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0"
                        style={{ backgroundColor: `${st.color}1E`, color: st.color }}
                      >
                        {st.zh}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">{sym.plainMeaning}</p>

                    <div className="rounded-lg bg-[#090C12]/80 px-2.5 py-1.5 text-[11px] font-mono text-slate-400">
                      <span className="text-[#F7D060] mr-1">例子:</span>
                      {sym.example}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
