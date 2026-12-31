import type { ComponentType } from 'react';

export type EducationStage = 'middle' | 'high' | 'university' | 'llm';

export type MathDiscipline =
  | 'algebra-geometry'
  | 'analytic-geometry'
  | 'linear-algebra'
  | 'calculus'
  | 'probability'
  | 'llm-architecture'
  | 'computer-graphics';

export type VisualDimension = '2D' | '3D' | '2D + 3D';

export interface LessonBeat {
  id: string;
  title: string;
  subtitle: string; // Short 3Blue1Brown cinematic caption shown at bottom of stage
  narration: string; // Detailed explanation in prose
  formula?: string; // Primary KaTeX formula with Manim color macros
  keyInsight?: string; // Highlighted intuition callout
  durationMs?: number; // Auto-play duration for this beat (default 7500ms)
  sandboxHint?: string; // Hint telling user what they can drag/adjust on this beat
  symbols?: string[]; // Symbol IDs from src/data/mathSymbols.ts used in this beat
}

export interface LessonMeta {
  id: string;
  slug: string;
  title: string;
  englishTitle: string;
  stage: EducationStage;
  discipline: MathDiscipline;
  dimension: VisualDimension;
  accentColor: string;
  estimatedMinutes: number;
  summary: string;
  tags: string[];
  prerequisites: string[]; // lesson IDs for Knowledge Graph
  graphPosition: { x: number; y: number }; // Normalized 0..100 coordinates on Knowledge Graph
  featured?: boolean;
  comingSoon?: boolean;
  loader?: () => Promise<{ default: ComponentType }>;
}

export const STAGE_LABELS: Record<EducationStage, { zh: string; en: string; color: string }> = {
  middle: { zh: '初中数学', en: 'Middle School', color: '#83C167' },
  high: { zh: '高中数学', en: 'High School', color: '#F7D060' },
  university: { zh: '大学数学', en: 'University', color: '#58C4DD' },
  llm: { zh: 'LLM 与图形学', en: 'AI & Graphics', color: '#F472B6' },
};

export const DISCIPLINE_LABELS: Record<MathDiscipline, { zh: string; en: string; color: string }> = {
  'algebra-geometry': { zh: '代数与几何直观', en: 'Algebra & Geometry', color: '#83C167' },
  'analytic-geometry': { zh: '解析几何与空间', en: 'Analytic Geometry', color: '#F7D060' },
  'linear-algebra': { zh: '线性代数', en: 'Linear Algebra', color: '#58C4DD' },
  calculus: { zh: '高等数学 · 微积分', en: 'Calculus', color: '#FC6255' },
  probability: { zh: '概率论与数理统计', en: 'Probability & Stats', color: '#9A72AC' },
  'llm-architecture': { zh: '大模型架构数学', en: 'LLM & Transformers', color: '#F472B6' },
  'computer-graphics': { zh: '计算机图形学数学', en: 'Computer Graphics', color: '#5CD0B3' },
};

export const MANIM_COLORS = {
  bg: '#0B0E14',
  surface: '#111622',
  blue: '#58C4DD',
  blueDeep: '#236B8E',
  green: '#83C167',
  red: '#FC6255',
  yellow: '#F7D060',
  purple: '#9A72AC',
  teal: '#5CD0B3',
  orange: '#FF862F',
  pink: '#F472B6',
  gridMajor: 'rgba(148, 163, 184, 0.22)',
  gridMinor: 'rgba(148, 163, 184, 0.08)',
  axis: 'rgba(226, 232, 240, 0.72)',
  text: '#EEF2F8',
  muted: '#94A3B8',
} as const;
