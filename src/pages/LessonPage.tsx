import React, { Suspense, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getLessonBySlug } from '@/lessons/registry';

export const LessonPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const meta = slug ? getLessonBySlug(slug) : undefined;

  const LazyLesson = useMemo(() => {
    if (!meta?.loader) return null;
    return React.lazy(meta.loader);
  }, [meta]);

  if (!meta || !LazyLesson) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0B0E14] text-slate-200 px-6 text-center space-y-4">
        <div className="text-4xl font-mono font-bold text-[#FC6255]">404</div>
        <h1 className="text-xl font-bold text-white">未找到该数学可视化课程</h1>
        <p className="text-sm text-slate-400">该章节可能仍在开发中或链接地址有误。</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl bg-[#58C4DD] px-4 py-2.5 text-sm font-bold text-[#0B0E14]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回课程首页
        </Link>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#0B0E14] text-slate-300 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#58C4DD]" />
          <div className="text-sm font-medium">正在加载 2D/3D 数学剧场：{meta.title} ...</div>
        </div>
      }
    >
      <LazyLesson />
    </Suspense>
  );
};
