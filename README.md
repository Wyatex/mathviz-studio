# MathViz Studio — 3Blue1Brown 风格 2D/3D 交互式数学可视化教材

一套覆盖 **初中 · 高中 · 大学（线性代数 / 高等数学 / 概率论）· 现代 LLM 架构与计算机图形学** 的纯前端交互式数学动画教材，灵感源自 3Blue1Brown（Manim）与 Explorable Explanations。

## 核心特性

- **电影分镜叙事 + 随时沙盒接管**：支持自动播放、时间轴跳转、键盘快捷键（`Space` / `←` / `→` / `R`），且任意一镜都可直接拖拽画布控制点或调整公式数值。
- **小白友好数学符号百科**：内置 **49 个**跨阶段高频符号的读音、大白话释义与实例；每节课每个分镜公式下方自动配备「本镜符号解码卡」，顶部随时可检索全局「小白符号词典」。
- **2D Canvas + 3D WebGL 实时渲染**：高分屏 Canvas 2D 网格扭曲、物理高尔顿板、光学反射、光栅化与 MoE 粒子路由，以及 Three.js / React Three Fiber 3D 双圆锥截切、3D 线性变换、3D 梯度曲面、3D 语义星空、3D RoPE 螺旋旋转、3D MVP 视锥与 Blinn-Phong / 四元数。
- **四阶段跨学段知识图谱**：直观串联初中 → 高中 → 大学三大核心 → 现代 LLM 与计算机图形学的完整数学演化脉络。

## 八大旗舰可视化课程

1. **【初中】二次函数与抛物线之美**：顶点与开口手柄实时拖拽、判别式 $\Delta$ 根的分合、配方法几何面积拼图动画。
2. **【高中 · 2D+3D】圆锥曲线的真身**：3D 倾斜截平面实时切出圆/椭圆/抛物线/双曲线 + 2D 激光光子焦点反射验证。
3. **【大学 · 线性代数 · 2D+3D】矩阵的本质**：3B1B 经典网格扭曲、基向量 $\hat{\imath},\hat{\jmath}$ 拖拽、行列式面积缩放与翻转、特征向量脊柱高亮、3D 空间变换。
4. **【大学 · 高等数学 · 2D+3D】微积分直觉**：导数变焦放大镜、泰勒展开逐阶贴合、3D 地形偏导切平面与梯度粒子最速爬坡。
5. **【大学 · 概率论】偶然中的必然**：60fps 高尔顿板物理模拟、4 种非正态总体中心极限定理采样实验室、3B1B 贝叶斯矩形面积重塑。
6. **【LLM · 2D+3D】Transformer 与自注意力机制的数学本质**：3D 词向量语义星空（`国王−男人+女人≈王后`）、2D QKV 相似度矩阵、因果掩码 $-\infty$、Softmax 发光注意力流、多头注意力与温度 $T$ 采样。
7. **【现代 LLM · 2D+3D】现代 LLM 架构数学演进**：3D RoPE 旋转位置编码与相对距离不变性、RMSNorm 稳压与 SwiGLU 门控、MHA→GQA→MLA 显存压缩、Sparse MoE 稀疏专家路由与 $O(L^2)$ vs Mamba/SSM $O(L)$。
8. **【图形学 · 2D+3D】计算机图形学数学前置**：齐次坐标 $4\times 4$、3D MVP 透视视锥挤压、2D 叉积光栅化与重心坐标插值、3D GLSL Blinn-Phong 点积光照以及欧拉角万向节死锁对比四元数 SLERP。

## 本地开发与测试

```bash
cd math
pnpm install
pnpm dev        # 启动 Vite 8 开发服务器
pnpm test       # 运行数学内核单元测试 (Vitest)
pnpm build      # 生产构建 (输出至 dist/)
```

## 部署指南

### Vercel（零配置）
已内置 `vercel.json`。若整个仓库以 `learn` 为根目录，只需在 Vercel 项目设置中将 **Root Directory** 设为 `math`，即可自动使用 `pnpm build` 构建上线。

### GitHub Pages（自动化工作流）
已内置 `.github/workflows/deploy-pages.yml`（作为独立仓库时开箱即用；若放在 monorepo 子目录 `math/`，把 workflow 移至仓库根目录并添加 `working-directory: math` 即可）。
