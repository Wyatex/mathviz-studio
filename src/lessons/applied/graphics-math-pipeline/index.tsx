import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Compass,
  Grid2x2,
  Play,
  Rotate3d,
  Sparkles,
  Sun,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { soundEngine } from '@/engine/audio/sound';
import { useDirector, useSmoothNumbers } from '@/engine/director/useDirector';
import { MathTex, ScrubNumber } from '@/engine/formula/MathTex';
import type { Vec2 } from '@/engine/math/core';
import { clamp, easeInOutCubic } from '@/engine/math/core';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { getLessonBySlug } from '@/lessons/registry';
import type { LessonBeat } from '@/types/lesson';
import {
  BarycentricCanvas2D,
  COLOR_A,
  COLOR_B,
  COLOR_C,
  computeBarycentric,
  type RasterVisualMode,
} from './BarycentricCanvas2D';
import {
  computeBlinnPhongReadout,
  LightingQuaternion3D,
  type LightingQuatSubMode,
  type RotationControlMode,
} from './LightingQuaternion3D';
import { MvpFrustum3D } from './MvpFrustum3D';

type StageTab = 'mvp' | 'raster' | 'lighting-quat';

const LESSON_META = getLessonBySlug('graphics-math-pipeline')!;

const BEATS: LessonBeat[] = [
  {
    id: 'homogeneous-coords',
    title: '齐次坐标 (x, y, z, w)：为什么 3D 要升到 4 维？',
    subtitle: '3×3 矩阵只能绕原点旋转与缩放，永远无法平移！多加第 4 维 w=1，平移也能优雅装进 4×4 矩阵。',
    narration:
      '打开任意一款 3D 游戏引擎源码，你会发现所有顶点坐标都不是 3 个数，而是 4 个数 (x, y, z, w)！为什么 3D 世界偏偏要用 4 维矩阵？\n\n原因极其朴素：线性变换的 3×3 矩阵永远把原点 (0,0,0) 映射到原点，所以它能旋转、能缩放，就是没法做“平移”！\n\n图形学先驱想出了一招天才升维：给空间中的“点”补上第 4 个分量 w = 1，把平移向量 (tₓ, tᵧ, t_z) 放进 4×4 矩阵的最右列。乘开瞬间，x′ = x + tₓ·1，旋转、缩放、平移从此全部统一为一次矩阵乘法！',
    formula:
      '\\begin{bmatrix} x\' \\\\ y\' \\\\ z\' \\\\ 1 \\end{bmatrix} = \\begin{bmatrix} {\\color{#83C167}R_{11}} & {\\color{#83C167}R_{12}} & {\\color{#83C167}R_{13}} & {\\color{#F7D060}t_x} \\\\ {\\color{#83C167}R_{21}} & {\\color{#83C167}R_{22}} & {\\color{#83C167}R_{23}} & {\\color{#F7D060}t_y} \\\\ {\\color{#83C167}R_{31}} & {\\color{#83C167}R_{32}} & {\\color{#83C167}R_{33}} & {\\color{#F7D060}t_z} \\\\ 0 & 0 & 0 & {\\color{#5CD0B3}1} \\end{bmatrix} \\begin{bmatrix} x \\\\ y \\\\ z \\\\ {\\color{#5CD0B3}1} \\end{bmatrix}',
    keyInsight:
      '顺带送你一个大礼包：如果把 w 设为 0（代表纯方向向量而非点），乘上平移矩阵时 tₓ·0 = 0，方向向量天然免疫平移！',
    durationMs: 9000,
    sandboxHint: '拖动右侧平移/旋转/缩放滑块，观察 4×4 齐次矩阵如何驱动 3D 房子',
    symbols: ['homogeneous-coord', 'matrix-A', 'vec-v'],
  },
  {
    id: 'mvp-frustum',
    title: 'MVP 流水线：从世界空间到透视视锥（Frustum）',
    subtitle: '“近大远小”的秘密：先用透视矩阵把梯台形视锥体挤压成长方体，再除以深度 z 映射到 [-1, 1]³！',
    narration:
      '显卡要把 3D 世界画到 2D 显示器上，每个顶点都要按顺序闯过三关（从右往左乘）：\n• Model（M）：把模型摆进世界坐标；\n• View（V）：把虚拟相机搬到原点并朝向 −Z 轴；\n• Projection（P）：在相机前张开一个梯台形“透视视锥体（Near → Far）”，把里面所有物体挤压进 [-1, 1]³ 标准正方体（NDC）！\n\n拖动右侧的“透视挤压进度 0% → 100%”，紧盯那两块现实中一样大的物体：由于透视除法要除以深度 |z|，远处的粉色方块被压得比近处房子小得多——这就是透视“近大远小”的数学真身！',
    formula:
      '{\\color{#58C4DD}\\vec{p}_{\\text{clip}}} = {\\color{#FC6255}M_{\\text{proj}}} \\, {\\color{#F7D060}M_{\\text{view}}} \\, {\\color{#83C167}M_{\\text{model}}} \\, \\vec{p}_{\\text{local}}, \\qquad \\vec{p}_{\\text{NDC}} = \\left(\\frac{x}{w}, \\frac{y}{w}, \\frac{z}{w}\\right)',
    keyInsight:
      '为什么近处大、远处小？因为透视投影矩阵把深度 −z 悄悄塞进了齐次坐标的 w 分量；最后硬件统一做一次“透视除法 (÷w)”，越远的物体分母越大，画面自然越小！',
    durationMs: 10000,
    sandboxHint: '拖动“透视挤压 0%→100%”滑块或点击播放，亲眼见证梯台压成 [-1,1]³ 立方体',
    symbols: ['mvp-matrix', 'homogeneous-coord'],
  },
  {
    id: 'cross-rasterization',
    title: '叉积（Cross Product）与光栅化：像素在三角形里吗？',
    subtitle: '把 3D 三角形拍扁到屏幕像素网格上：只需算 3 次有向边叉积，符号全一致就点亮该像素！',
    narration:
      '经过 MVP 投影后，3D 模型的每个三角面都落到了 2D 屏幕上。显卡现在面临最核心的问题（光栅化 Rasterization）：屏幕上几百万个像素小格子，哪些该被这个三角形点亮？\n\n答案只需用向量叉积（Cross Product）做三次左右手测试！沿着三角形逆时针边界依次走 AB → BC → CA，分别计算 (B−A)×(P−A)、(C−B)×(P−B)、(A−C)×(P−C)：\n• 如果三次结果全部同号（都在三条边的同一侧）→ 探针 P 在内部，点亮像素 ✓！\n• 只要有一个反号 → P 跑到某条边外面了，立刻剔除 ✗！',
    formula:
      '{\\color{#83C167}\\vec{AB} \\times \\vec{AP}},\\; {\\color{#83C167}\\vec{BC} \\times \\vec{BP}},\\; {\\color{#83C167}\\vec{CA} \\times \\vec{CP}} \\;\\text{同号} \\;\\Longleftrightarrow\\; P \\in \\triangle ABC',
    keyInsight:
      'GPU 里成千上万个核心可以同时对所有像素并行执行这 3 次极简单的减法与乘法——这正是现代显卡每秒能画数十亿三角形的底层秘密！',
    durationMs: 9500,
    sandboxHint: '直接拖拽黄色探针 P（或任意顶点 A/B/C）进出三角形，观察三条边叉积正负号跳变',
    symbols: ['cross-product', 'vec-v'],
  },
  {
    id: 'barycentric-coords',
    title: '重心坐标 (α, β, γ)：显卡如何丝滑渐变上色？',
    subtitle: '把点 P 连向三个顶点，切成 3 块子三角形！对面的面积占比就是顶点颜色的混合权重。',
    narration:
      '我们只给三角形的三个顶点 A(红)、B(绿)、C(蓝) 指定了颜色，为什么渲染出来的三角形内部能呈现出如丝般顺滑的彩虹渐变？\n\n这全靠“重心坐标 (α, β, γ)”！在三角形内把点 P 连向 A、B、C，正好把大三角形切成三块子三角形：\n• 红顶点 A 的权重 α = 对面子三角形 △PBC 的面积 ÷ 总面积 △ABC；\n• 绿顶点 B 的权重 β = △PCA 面积 ÷ 总面积；\n• 蓝顶点 C 的权重 γ = △PAB 面积 ÷ 总面积。\n\n三者之和永远满足 α + β + γ = 1！P 离哪个顶点越近，它“对面”那块子三角形就越大，那个顶点的颜色就越浓！',
    formula:
      '{\\color{#FC6255}\\alpha} = \\frac{S_{\\triangle PBC}}{S_{\\triangle ABC}},\\; {\\color{#83C167}\\beta} = \\frac{S_{\\triangle PCA}}{S_{\\triangle ABC}},\\; {\\color{#58C4DD}\\gamma} = \\frac{S_{\\triangle PAB}}{S_{\\triangle ABC}}, \\qquad \\vec{C}_P = {\\color{#FC6255}\\alpha}\\vec{C}_A + {\\color{#83C167}\\beta}\\vec{C}_B + {\\color{#58C4DD}\\gamma}\\vec{C}_C',
    keyInsight:
      '不仅颜色，3D 渲染中的纹理贴图 UV、深度值 z、表面法线向量 n，全都是显卡靠同一套重心坐标 (α, β, γ) 自动插值到每一个像素上的！',
    durationMs: 9500,
    sandboxHint: '拖拽探针 P 靠近红/绿/蓝顶点，观察三块子三角形面积比与右上角实时混色条',
    symbols: ['barycentric', 'cross-product'],
  },
  {
    id: 'blinn-phong-lighting',
    title: '点积光照（Blinn-Phong）：一个点积撑起 3D 质感',
    subtitle: '漫反射看“法线 n · 光线 l”，镜面高光看“法线 n · 半程向量 h”的 p 次方——全是点积！',
    narration:
      '有了几何形状，怎样让 3D 球体看起来像真实的金属或陶瓷，而不是平面的色块？经典 Blinn-Phong 光照模型用仅仅两个点积就抓住了物理光影的灵魂：\n\n1. 漫反射（Diffuse）：取决于表面法线 n（绿）与光照方向 l（黄）有多正对，亮度正比于 max(0, n · l)。正对太阳最亮，背对太阳点积为负被截断为纯阴影！\n2. 镜面高光（Specular）：取光线 l 与视线 v（蓝）的角平分线——半程向量 h（紫）。只要法线 n 越贴近 h，就会爆发出耀眼高光，高光聚光程度由反光度指数 p 控制！',
    formula:
      'I = {\\color{#58C4DD}k_a I_a} + {\\color{#FF862F}k_d I \\max(0, \\vec{n}\\cdot\\vec{l})} + {\\color{#C084FC}k_s I \\max(0, \\vec{n}\\cdot\\vec{h})^{p}}, \\qquad \\vec{h} = \\frac{\\vec{l}+\\vec{v}}{\\|\\vec{l}+\\vec{v}\\|}',
    keyInsight:
      '为什么高光要取 p 次方？因为当 0 < cosθ < 1 时，次方 p 越大（如 p=64），稍微偏离一点高光值就迅速衰减为 0，从而精准刻画出抛光金属的锐利高光点！',
    durationMs: 10000,
    sandboxHint: '拖动太阳方位角、仰角与反光度 p，观察球面高光与四个 3D 向量的实时联动',
    symbols: ['normal-lighting', 'dot-product', 'vec-v'],
  },
  {
    id: 'gimbal-vs-quaternion',
    title: '欧拉角万向节死锁 vs 四元数（Quaternion）旋转',
    subtitle: '把中环俯仰角 Pitch 旋到 90°，外环 Yaw 与内环 Roll 瞬间共面死锁！四元数用轴角一招破局。',
    narration:
      '直观上我们习惯用三个欧拉角（偏航 Yaw、俯仰 Pitch、滚转 Roll）控制 3D 飞船朝向，就像舞台上嵌套的三层机械陀螺环。\n\n但欧拉角藏着一个致命陷阱：点击右侧红色按钮“触发万向节死锁（Pitch = 90°）”！你会惊愕地看到，中环转过 90° 后，蓝色的内环 Roll 竟转到了与绿色外环 Yaw 完全重合的水平面内！此时无论你拨动 Yaw 还是 Roll，飞船都只绕同一根竖直轴打转——凭空丢失了一个旋转自由度！\n\n爱尔兰数学家哈密顿发明的四元数 q = cos(θ/2) + sin(θ/2)·û 彻底终结了死锁：它直接绕任意 3D 单位轴 û 一次旋转 θ 角，并用 SLERP 走出球面上最短、最丝滑的插值轨迹！',
    formula:
      '{\\color{#F472B6}q} = \\cos\\frac{{\\color{#F7D060}\\theta}}{2} + \\sin\\frac{{\\color{#F7D060}\\theta}}{2}\\,({\\color{#FC6255}u_x}\\mathbf{i} + {\\color{#83C167}u_y}\\mathbf{j} + {\\color{#58C4DD}u_z}\\mathbf{k}), \\qquad \\vec{v}\' = q\\,\\vec{v}\\,q^{-1}',
    keyInsight:
      'Unity、Unreal、Blender 与航天器姿态控制系统内部几乎全部用四元数存储 3D 旋转，只在界面上把欧拉角展示给人类看！',
    durationMs: 11000,
    sandboxHint: '一键点击“触发万向节死锁 (Pitch=90°)”再拨动 Yaw/Roll，然后切换四元数体验无死锁 SLERP',
    symbols: ['quaternion-q', 'theta-angle', 'sin-cos'],
  },
  {
    id: 'graphics-free-sandbox',
    title: '图形学数学自由沙盒：完整渲染流水线实验台',
    subtitle: '你已打通从 3D 顶点变换、2D 光栅化插值、点积实时光照到四元数旋转的完整渲染数学链路！',
    narration:
      '恭喜！你刚刚亲手走完了现代 3D 图形引擎（OpenGL / Vulkan / DirectX / Games101）最核心的四块数学基石：\n\n1. ① 3D MVP 视锥与投影：4×4 齐次矩阵 + 透视视锥挤压进 [-1, 1]³ NDC；\n2. ② 2D 光栅化与重心坐标：叉积内外判定 + (α, β, γ) 面积比无缝插值；\n3. ③ 3D 点积光照与四元数：Blinn-Phong 漫反射/高光点积 + 告别万向节死锁的四元数 SLERP！\n\n现在整个三合一实验台完全交给你，点击舞台左上角三个页签即可随时自由穿梭探索！',
    formula:
      '\\text{MVP } (4\\times 4) \\;\\longrightarrow\\; \\text{叉积光栅化 \\& 重心插值} \\;\\longrightarrow\\; \\text{Blinn-Phong 点积光照} \\;\\longrightarrow\\; \\text{Quaternion SLERP}',
    keyInsight:
      '看似酷炫复杂的 3A 游戏大作与电影级 CG 渲染器，剥开外壳后竟然全部由线性代数里的矩阵、点积、叉积与四元数这几件精巧工具优雅拼装而成。',
    durationMs: 10000,
    sandboxHint: '随时点击左上角三大页签自由切换：MVP 视锥 / 2D 光栅化 / 光照与四元数',
    symbols: ['mvp-matrix', 'barycentric', 'normal-lighting', 'quaternion-q'],
  },
];

const CAMERA_PRESETS: Record<string, CameraPreset> = {
  mvpModel: { position: [5.4, 3.8, 6.2], target: [0.4, 0.2, 0] },
  mvpFrustum: { position: [6.4, 3.7, 5.2], target: [0, 0, -0.3] },
  lighting: { position: [4.7, 2.7, 5.2], target: [0, 0.1, 0] },
  quaternion: { position: [5.0, 3.6, 5.6], target: [0, 0, 0] },
};

const QUAT_AXIS_PRESETS: Array<{ id: string; label: string; axis: [number, number, number] }> = [
  { id: 'diag', label: '斜轴 (1, 1, 1)', axis: [1, 1, 1] },
  { id: 'pitch-yaw', label: '偏航俯仰 (1, 0.6, 0.3)', axis: [1, 0.6, 0.3] },
  { id: 'y-axis', label: '纯竖直 Y 轴', axis: [0, 1, 0] },
  { id: 'x-axis', label: '纯俯仰 X 轴', axis: [1, 0, 0] },
];

const GraphicsMathPipelineLesson: React.FC = () => {
  const { markCompleted } = useLearning();

  // Active Visual Stage Tab (switchable anytime via top overlay)
  const [activeTab, setActiveTab] = useState<StageTab>('mvp');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(CAMERA_PRESETS.mvpModel);
  const [cameraPresetKey, setCameraPresetKey] = useState<number>(0);

  // Stage 1: MVP & Frustum state
  const [translateX, setTranslateX] = useState<number>(0.8);
  const [translateY, setTranslateY] = useState<number>(0.3);
  const [translateZ, setTranslateZ] = useState<number>(0.0);
  const [rotYDeg, setRotYDeg] = useState<number>(28);
  const [modelScale, setModelScale] = useState<number>(1.0);
  const [squeezeT, setSqueezeT] = useState<number>(0);
  const [showFrustum, setShowFrustum] = useState<boolean>(false);
  const [showFarCompanion, setShowFarCompanion] = useState<boolean>(true);
  const squeezeRafRef = useRef<number | null>(null);

  // Stage 2: 2D Rasterization & Barycentric state
  const [triA, setTriA] = useState<Vec2>([-3.1, -1.75]);
  const [triB, setTriB] = useState<Vec2>([3.1, -1.55]);
  const [triC, setTriC] = useState<Vec2>([0.15, 2.3]);
  const [probeP, setProbeP] = useState<Vec2>([0.1, -0.25]);
  const [rasterMode, setRasterMode] = useState<RasterVisualMode>('cross-raster');
  const [pixelSize, setPixelSize] = useState<number>(0.34);
  const [showPixelGrid, setShowPixelGrid] = useState<boolean>(true);

  // Stage 3: Blinn-Phong Lighting & Gimbal/Quaternion state
  const [stage3SubMode, setStage3SubMode] = useState<LightingQuatSubMode>('lighting');
  const [lightAzimuthDeg, setLightAzimuthDeg] = useState<number>(34);
  const [lightElevationDeg, setLightElevationDeg] = useState<number>(36);
  const [shininessP, setShininessP] = useState<number>(32);
  const [showHalfway, setShowHalfway] = useState<boolean>(true);

  const [rotMode, setRotMode] = useState<RotationControlMode>('euler');
  const [yawDeg, setYawDeg] = useState<number>(25);
  const [pitchDeg, setPitchDeg] = useState<number>(20);
  const [rollDeg, setRollDeg] = useState<number>(15);
  const [quatAxis, setQuatAxis] = useState<[number, number, number]>([1, 1, 1]);
  const [quatAngleDeg, setQuatAngleDeg] = useState<number>(135);
  const [slerpPlaying, setSlerpPlaying] = useState<boolean>(false);
  const [slerpNonce, setSlerpNonce] = useState<number>(0);

  const cancelSqueezeAnim = useCallback(() => {
    if (squeezeRafRef.current !== null) {
      cancelAnimationFrame(squeezeRafRef.current);
      squeezeRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelSqueezeAnim();
  }, [cancelSqueezeAnim]);

  const playSqueezeAnimation = useCallback(
    (fromVal = 0, toVal = 1, durationMs = 1900) => {
      cancelSqueezeAnim();
      setShowFrustum(true);
      const start = performance.now();
      const tick = (now: number) => {
        const raw = clamp((now - start) / durationMs, 0, 1);
        const eased = easeInOutCubic(raw);
        setSqueezeT(fromVal + (toVal - fromVal) * eased);
        if (raw < 1) {
          squeezeRafRef.current = requestAnimationFrame(tick);
        } else {
          squeezeRafRef.current = null;
        }
      };
      squeezeRafRef.current = requestAnimationFrame(tick);
    },
    [cancelSqueezeAnim],
  );

  // Choreograph beat transitions across all 7 narrative beats
  const handleBeatChange = useCallback(
    (idx: number) => {
      cancelSqueezeAnim();
      setSlerpPlaying(false);

      switch (idx) {
        case 0: // Beat 1: Homogeneous coordinates & Model Matrix
          setActiveTab('mvp');
          setShowFrustum(false);
          setSqueezeT(0);
          setTranslateX(1.1);
          setTranslateY(0.45);
          setTranslateZ(-0.2);
          setRotYDeg(32);
          setModelScale(1.05);
          setCameraPreset(CAMERA_PRESETS.mvpModel);
          setCameraPresetKey((k) => k + 1);
          break;
        case 1: // Beat 2: MVP Perspective Frustum -> NDC Squeeze
          setActiveTab('mvp');
          setShowFrustum(true);
          setShowFarCompanion(true);
          setTranslateX(-0.45);
          setTranslateY(0.05);
          setTranslateZ(0.0);
          setRotYDeg(22);
          setModelScale(0.85);
          setSqueezeT(0);
          setCameraPreset(CAMERA_PRESETS.mvpFrustum);
          setCameraPresetKey((k) => k + 1);
          // Smoothly showcase frustum squeezing partway so user sees immediate motion
          playSqueezeAnimation(0, 0.72, 2200);
          break;
        case 2: // Beat 3: Cross product & 2D Rasterization
          setActiveTab('raster');
          setRasterMode('cross-raster');
          setShowPixelGrid(true);
          setPixelSize(0.36);
          setTriA([-3.1, -1.75]);
          setTriB([3.1, -1.55]);
          setTriC([0.15, 2.3]);
          setProbeP([0.35, -0.15]);
          break;
        case 3: // Beat 4: Barycentric coordinates & smooth color interpolation
          setActiveTab('raster');
          setRasterMode('barycentric');
          setShowPixelGrid(true);
          setPixelSize(0.28);
          setTriA([-3.1, -1.75]);
          setTriB([3.1, -1.55]);
          setTriC([0.15, 2.3]);
          setProbeP([-0.55, 0.25]);
          break;
        case 4: // Beat 5: Blinn-Phong Dot-Product Lighting
          setActiveTab('lighting-quat');
          setStage3SubMode('lighting');
          setLightAzimuthDeg(26);
          setLightElevationDeg(38);
          setShininessP(32);
          setShowHalfway(true);
          setCameraPreset(CAMERA_PRESETS.lighting);
          setCameraPresetKey((k) => k + 1);
          break;
        case 5: // Beat 6: Euler Gimbal Lock vs Quaternion
          setActiveTab('lighting-quat');
          setStage3SubMode('quaternion');
          setRotMode('euler');
          setYawDeg(24);
          setPitchDeg(35);
          setRollDeg(18);
          setCameraPreset(CAMERA_PRESETS.quaternion);
          setCameraPresetKey((k) => k + 1);
          break;
        case 6: // Beat 7: Free Graphics Math Sandbox
          setActiveTab('mvp');
          setShowFrustum(true);
          setShowFarCompanion(true);
          setSqueezeT(0.45);
          setCameraPreset(CAMERA_PRESETS.mvpFrustum);
          setCameraPresetKey((k) => k + 1);
          break;
        default:
          break;
      }
    },
    [cancelSqueezeAnim, playSqueezeAnimation],
  );

  const director = useDirector(BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(LESSON_META.id),
  });

  const handleResetSandbox = useCallback(() => {
    handleBeatChange(director.beatIndex);
  }, [director.beatIndex, handleBeatChange]);

  // Smooth 60fps interpolated 3D parameters for silky transitions
  const smooth = useSmoothNumbers(
    {
      translateX,
      translateY,
      translateZ,
      rotYDeg,
      modelScale,
      lightAzimuthDeg,
      lightElevationDeg,
      yawDeg,
      pitchDeg,
      rollDeg,
      quatAngleDeg,
    },
    8.5,
  );

  const handleSwitchStageTab = useCallback(
    (tab: StageTab) => {
      director.pause();
      soundEngine.playTick(tab === 'mvp' ? 620 : tab === 'raster' ? 760 : 880);
      setActiveTab(tab);
      if (tab === 'mvp') {
        setCameraPreset(showFrustum ? CAMERA_PRESETS.mvpFrustum : CAMERA_PRESETS.mvpModel);
        setCameraPresetKey((k) => k + 1);
      } else if (tab === 'lighting-quat') {
        setCameraPreset(
          stage3SubMode === 'lighting' ? CAMERA_PRESETS.lighting : CAMERA_PRESETS.quaternion,
        );
        setCameraPresetKey((k) => k + 1);
      }
    },
    [director, showFrustum, stage3SubMode],
  );

  // Live diagnostics for control panels
  const baryLive = useMemo(
    () => computeBarycentric(triA, triB, triC, probeP),
    [triA, triB, triC, probeP],
  );

  const lightingLive = useMemo(
    () => computeBlinnPhongReadout(smooth.lightAzimuthDeg, smooth.lightElevationDeg, shininessP),
    [smooth.lightAzimuthDeg, smooth.lightElevationDeg, shininessP],
  );

  const isGimbalLocked = rotMode === 'euler' && Math.abs(Math.abs(pitchDeg) - 90) < 3.5;

  // =========================================================
  // Top Stage Overlay: 3 Always-Accessible Interactive Tabs
  // =========================================================
  const stageTopOverlay = (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0B0E14]/90 p-1 backdrop-blur-md shadow-xl">
      <button
        type="button"
        onClick={() => handleSwitchStageTab('mvp')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
          activeTab === 'mvp'
            ? 'bg-[#5CD0B3] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Box className="w-3.5 h-3.5" />
        ① 3D MVP 视锥与投影
      </button>
      <button
        type="button"
        onClick={() => handleSwitchStageTab('raster')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
          activeTab === 'raster'
            ? 'bg-[#F7D060] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Grid2x2 className="w-3.5 h-3.5" />
        ② 2D 光栅化与重心坐标
      </button>
      <button
        type="button"
        onClick={() => handleSwitchStageTab('lighting-quat')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
          activeTab === 'lighting-quat'
            ? 'bg-[#F472B6] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Rotate3d className="w-3.5 h-3.5" />
        ③ 3D 点积光照与四元数
      </button>
    </div>
  );

  // =========================================================
  // Visual Stage Renderer
  // =========================================================
  const stageNode =
    activeTab === 'mvp' ? (
      <MvpFrustum3D
        translateX={smooth.translateX}
        translateY={smooth.translateY}
        translateZ={smooth.translateZ}
        rotYDeg={smooth.rotYDeg}
        scale={smooth.modelScale}
        squeezeT={squeezeT}
        showFrustum={showFrustum}
        showFarCompanion={showFarCompanion}
        cameraPreset={cameraPreset}
        presetKey={`mvp-${cameraPresetKey}`}
      />
    ) : activeTab === 'raster' ? (
      <BarycentricCanvas2D
        vA={triA}
        vB={triB}
        vC={triC}
        probeP={probeP}
        onChangeVertices={({ A, B, C, P }) => {
          director.pause();
          setTriA(A);
          setTriB(B);
          setTriC(C);
          setProbeP(P);
        }}
        visualMode={rasterMode}
        pixelSize={pixelSize}
        showPixelGrid={showPixelGrid}
      />
    ) : (
      <LightingQuaternion3D
        mode={stage3SubMode}
        lightAzimuthDeg={smooth.lightAzimuthDeg}
        lightElevationDeg={smooth.lightElevationDeg}
        shininessP={shininessP}
        showHalfway={showHalfway}
        rotMode={rotMode}
        yawDeg={smooth.yawDeg}
        pitchDeg={smooth.pitchDeg}
        rollDeg={smooth.rollDeg}
        quatAxis={quatAxis}
        quatAngleDeg={smooth.quatAngleDeg}
        slerpPlaying={slerpPlaying}
        slerpNonce={slerpNonce}
        onSlerpComplete={() => setSlerpPlaying(false)}
        cameraPreset={cameraPreset}
        presetKey={`lq-${stage3SubMode}-${cameraPresetKey}`}
      />
    );

  // =========================================================
  // Interactive Right-Panel Sandbox Controls (Contextual per Stage)
  // =========================================================
  const controlsNode = (
    <div className="space-y-4">
      {activeTab === 'mvp' && (
        <>
          {/* MVP Stage Sub-toggle: Homogeneous Model vs Perspective Frustum */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                director.pause();
                cancelSqueezeAnim();
                setShowFrustum(false);
                setSqueezeT(0);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                !showFrustum
                  ? 'bg-[#5CD0B3]/20 text-[#5CD0B3] border border-[#5CD0B3]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              4×4 齐次 Model 变换
            </button>
            <button
              type="button"
              onClick={() => {
                director.pause();
                setShowFrustum(true);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                showFrustum
                  ? 'bg-[#58C4DD]/20 text-[#58C4DD] border border-[#58C4DD]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              透视视锥 → NDC 挤压
            </button>
          </div>

          {showFrustum && (
            <div className="rounded-xl border border-[#58C4DD]/35 bg-[#58C4DD]/8 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#58C4DD]">
                  透视挤压进度（Frustum → [-1,1]³ NDC）
                </span>
                <span className="font-mono font-bold text-[#F7D060]">
                  {Math.round(squeezeT * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={squeezeT}
                onChange={(e) => {
                  director.pause();
                  cancelSqueezeAnim();
                  setSqueezeT(Number(e.target.value));
                }}
                className="w-full accent-[#58C4DD] cursor-pointer"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    director.pause();
                    soundEngine.playTick(800);
                    playSqueezeAnimation(squeezeT, squeezeT > 0.85 ? 0 : 1, 1600);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F7D060]/50 bg-[#F7D060]/15 px-2.5 py-1.5 text-xs font-semibold text-[#F7D060] hover:bg-[#F7D060]/25 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {squeezeT > 0.85 ? '还原回透视视锥 (0%)' : '一键挤压至 NDC (100%)'}
                </button>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showFarCompanion}
                    onChange={(e) => setShowFarCompanion(e.target.checked)}
                    className="accent-[#F472B6]"
                  />
                  远处参照方块
                </label>
              </div>
            </div>
          )}

          {/* Model Matrix Sliders */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">平移 tₓ</span>
                  <ScrubNumber
                    value={translateX}
                    onChange={(v) => {
                      director.pause();
                      setTranslateX(v);
                    }}
                    min={-1.8}
                    max={1.8}
                    step={0.1}
                    precision={1}
                    color="#83C167"
                  />
                </div>
                <input
                  type="range"
                  min={-1.8}
                  max={1.8}
                  step={0.1}
                  value={translateX}
                  onChange={(e) => {
                    director.pause();
                    setTranslateX(Number(e.target.value));
                  }}
                  className="w-full accent-[#83C167] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">平移 tᵧ</span>
                  <ScrubNumber
                    value={translateY}
                    onChange={(v) => {
                      director.pause();
                      setTranslateY(v);
                    }}
                    min={-1.2}
                    max={1.4}
                    step={0.1}
                    precision={1}
                    color="#F7D060"
                  />
                </div>
                <input
                  type="range"
                  min={-1.2}
                  max={1.4}
                  step={0.1}
                  value={translateY}
                  onChange={(e) => {
                    director.pause();
                    setTranslateY(Number(e.target.value));
                  }}
                  className="w-full accent-[#F7D060] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">深度 t_z</span>
                  <ScrubNumber
                    value={translateZ}
                    onChange={(v) => {
                      director.pause();
                      setTranslateZ(v);
                    }}
                    min={-1.5}
                    max={0.6}
                    step={0.1}
                    precision={1}
                    color="#FC6255"
                  />
                </div>
                <input
                  type="range"
                  min={-1.5}
                  max={0.6}
                  step={0.1}
                  value={translateZ}
                  onChange={(e) => {
                    director.pause();
                    setTranslateZ(Number(e.target.value));
                  }}
                  className="w-full accent-[#FC6255] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">绕 Y 轴旋转</span>
                  <span className="font-mono text-[#58C4DD]">{rotYDeg.toFixed(0)}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={2}
                  value={rotYDeg}
                  onChange={(e) => {
                    director.pause();
                    setRotYDeg(Number(e.target.value));
                  }}
                  className="w-full accent-[#58C4DD] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">均匀缩放 Scale</span>
                  <span className="font-mono text-[#5CD0B3]">{modelScale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={modelScale}
                  onChange={(e) => {
                    director.pause();
                    setModelScale(Number(e.target.value));
                  }}
                  className="w-full accent-[#5CD0B3] cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Live 4x4 Homogeneous Matrix Preview */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/90 p-2.5 text-center overflow-x-auto">
            <div className="text-[10px] font-mono text-slate-400 mb-1">
              实时 4×4 齐次 Model 矩阵（右列高亮平移，末行锁定 w=1）
            </div>
            <MathTex
              tex={`M = \\begin{bmatrix} ${(Math.cos((rotYDeg * Math.PI) / 180) * modelScale).toFixed(2)} & 0 & ${(Math.sin((rotYDeg * Math.PI) / 180) * modelScale).toFixed(2)} & {\\color{#F7D060}${translateX.toFixed(1)}} \\\\ 0 & ${modelScale.toFixed(2)} & 0 & {\\color{#F7D060}${translateY.toFixed(1)}} \\\\ ${(-Math.sin((rotYDeg * Math.PI) / 180) * modelScale).toFixed(2)} & 0 & ${(Math.cos((rotYDeg * Math.PI) / 180) * modelScale).toFixed(2)} & {\\color{#F7D060}${translateZ.toFixed(1)}} \\\\ 0 & 0 & 0 & {\\color{#5CD0B3}1} \\end{bmatrix}`}
            />
          </div>
        </>
      )}

      {activeTab === 'raster' && (
        <>
          {/* Mode Switch: Cross-Product Raster vs Barycentric Areas */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                director.pause();
                setRasterMode('cross-raster');
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                rasterMode === 'cross-raster'
                  ? 'bg-[#83C167]/20 text-[#83C167] border border-[#83C167]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              叉积内外判定
            </button>
            <button
              type="button"
              onClick={() => {
                director.pause();
                setRasterMode('barycentric');
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                rasterMode === 'barycentric'
                  ? 'bg-[#F7D060]/20 text-[#F7D060] border border-[#F7D060]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              重心坐标面积插值
            </button>
          </div>

          {/* Live Barycentric Color Mixing Card */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">实时重心插值颜色</span>
              <span
                className="inline-flex items-center gap-1.5 font-mono text-[11px]"
                style={{ color: baryLive.inside ? '#83C167' : '#FC6255' }}
              >
                <span
                  className="inline-block w-3.5 h-3.5 rounded border border-white/30"
                  style={{
                    backgroundColor: baryLive.inside
                      ? `rgb(${baryLive.mixedRgb[0]},${baryLive.mixedRgb[1]},${baryLive.mixedRgb[2]})`
                      : '#1E293B',
                  }}
                />
                {baryLive.inside ? '在三角形内部' : '在三角形外部'}
              </span>
            </div>

            <div className="h-3 w-full rounded-full overflow-hidden bg-slate-800 flex">
              <div
                style={{
                  width: `${clamp(baryLive.alpha, 0, 1) * 100}%`,
                  backgroundColor: COLOR_A,
                }}
              />
              <div
                style={{
                  width: `${clamp(baryLive.beta, 0, 1) * 100}%`,
                  backgroundColor: COLOR_B,
                }}
              />
              <div
                style={{
                  width: `${clamp(baryLive.gamma, 0, 1) * 100}%`,
                  backgroundColor: COLOR_C,
                }}
              />
            </div>

            <div className="text-center text-xs">
              <MathTex
                tex={`\\vec{C}_P = {\\color{#FC6255}${baryLive.alpha.toFixed(2)}}\\vec{C}_A + {\\color{#83C167}${baryLive.beta.toFixed(2)}}\\vec{C}_B + {\\color{#58C4DD}${baryLive.gamma.toFixed(2)}}\\vec{C}_C`}
              />
            </div>
          </div>

          {/* Quick Probe Placement Presets */}
          <div>
            <div className="text-[11px] font-semibold text-slate-400 mb-1.5">一键放置探针 P</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  director.pause();
                  soundEngine.playTick(760);
                  setProbeP([
                    (triA[0] + triB[0] + triC[0]) / 3,
                    (triA[1] + triB[1] + triC[1]) / 3,
                  ]);
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200 hover:border-[#F7D060]/60 cursor-pointer"
              >
                正重心 (1/3, 1/3, 1/3)
              </button>
              <button
                type="button"
                onClick={() => {
                  director.pause();
                  soundEngine.playTick(680);
                  setProbeP([
                    triA[0] * 0.78 + triB[0] * 0.11 + triC[0] * 0.11,
                    triA[1] * 0.78 + triB[1] * 0.11 + triC[1] * 0.11,
                  ]);
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs text-[#FC6255] hover:border-[#FC6255]/60 cursor-pointer"
              >
                贴近红顶点 A (α≈78%)
              </button>
              <button
                type="button"
                onClick={() => {
                  director.pause();
                  soundEngine.playTick(640);
                  setProbeP([
                    (triA[0] + triB[0]) * 0.5,
                    (triA[1] + triB[1]) * 0.5,
                  ]);
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs text-[#5CD0B3] hover:border-[#5CD0B3]/60 cursor-pointer"
              >
                AB 边中点 (γ = 0)
              </button>
              <button
                type="button"
                onClick={() => {
                  director.pause();
                  soundEngine.playTick(440);
                  setProbeP([2.8, 1.4]);
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 hover:border-[#FC6255]/60 cursor-pointer"
              >
                移至外部 (观察负叉积)
              </button>
            </div>
          </div>

          {/* Pixel Grid Resolution */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">光栅化像素格子大小（越小越细腻）</span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPixelGrid}
                  onChange={(e) => setShowPixelGrid(e.target.checked)}
                  className="accent-[#F7D060]"
                />
                显示像素网
              </label>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.55}
              step={0.02}
              value={pixelSize}
              onChange={(e) => setPixelSize(Number(e.target.value))}
              className="w-full accent-[#F7D060] cursor-pointer"
            />
          </div>
        </>
      )}

      {activeTab === 'lighting-quat' && (
        <>
          {/* Sub-mode switcher: Lighting vs Quaternion */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                director.pause();
                soundEngine.playTick(720);
                setStage3SubMode('lighting');
                setCameraPreset(CAMERA_PRESETS.lighting);
                setCameraPresetKey((k) => k + 1);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                stage3SubMode === 'lighting'
                  ? 'bg-[#FF862F]/20 text-[#FF862F] border border-[#FF862F]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              点积光照
            </button>
            <button
              type="button"
              onClick={() => {
                director.pause();
                soundEngine.playTick(840);
                setStage3SubMode('quaternion');
                setCameraPreset(CAMERA_PRESETS.quaternion);
                setCameraPresetKey((k) => k + 1);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                stage3SubMode === 'quaternion'
                  ? 'bg-[#F472B6]/20 text-[#F472B6] border border-[#F472B6]/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              死锁 vs 四元数
            </button>
          </div>

          {stage3SubMode === 'lighting' ? (
            <div className="space-y-3">
              {/* Live Diffuse & Specular Bars */}
              <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/90 p-3 space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#FF862F] font-medium">漫反射 max(0, n · l)</span>
                    <span className="font-mono text-white">
                      {lightingLive.diffuse.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FF862F] transition-all duration-75"
                      style={{ width: `${clamp(lightingLive.diffuse, 0, 1) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#C084FC] font-medium">
                      镜面高光 max(0, n · h)^{shininessP}
                    </span>
                    <span className="font-mono text-white">
                      {lightingLive.specular.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#C084FC] transition-all duration-75"
                      style={{ width: `${clamp(lightingLive.specular, 0, 1) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Light Azimuth & Elevation */}
              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">太阳方位角（左右绕球旋转）</span>
                    <span className="font-mono text-[#F7D060]">{lightAzimuthDeg.toFixed(0)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={2}
                    value={lightAzimuthDeg}
                    onChange={(e) => {
                      director.pause();
                      setLightAzimuthDeg(Number(e.target.value));
                    }}
                    className="w-full accent-[#F7D060] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">太阳仰角（高低调节）</span>
                    <span className="font-mono text-[#FF862F]">{lightElevationDeg.toFixed(0)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={80}
                    step={2}
                    value={lightElevationDeg}
                    onChange={(e) => {
                      director.pause();
                      setLightElevationDeg(Number(e.target.value));
                    }}
                    className="w-full accent-[#FF862F] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">材质反光度指数 p（越小越粗糙，越大越像金属）</span>
                    <span className="font-mono text-[#C084FC]">p = {shininessP}</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={128}
                    step={2}
                    value={shininessP}
                    onChange={(e) => {
                      director.pause();
                      setShininessP(Number(e.target.value));
                    }}
                    className="w-full accent-[#C084FC] cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showHalfway}
                    onChange={(e) => setShowHalfway(e.target.checked)}
                    className="accent-[#C084FC]"
                  />
                  显示半程向量 h
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      director.pause();
                      setLightAzimuthDeg(18);
                      setLightElevationDeg(42);
                      setShininessP(64);
                    }}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-[#F7D060] hover:border-[#F7D060]/60 cursor-pointer"
                  >
                    正对高光
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      director.pause();
                      setLightAzimuthDeg(-130);
                      setLightElevationDeg(10);
                    }}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
                  >
                    背光阴影
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Euler vs Quaternion Mode Toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    director.pause();
                    setSlerpPlaying(false);
                    setRotMode('euler');
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    rotMode === 'euler'
                      ? 'border-[#FC6255]/70 bg-[#FC6255]/18 text-[#FC6255]'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  欧拉角三环陀螺
                </button>
                <button
                  type="button"
                  onClick={() => {
                    director.pause();
                    setRotMode('quaternion');
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    rotMode === 'quaternion'
                      ? 'border-[#F472B6]/70 bg-[#F472B6]/18 text-[#F472B6]'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  四元数轴角模式
                </button>
              </div>

              {rotMode === 'euler' ? (
                <div className="space-y-2.5">
                  {/* Prominent One-Click Gimbal Lock Trigger! */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        director.pause();
                        soundEngine.playTick(420);
                        setPitchDeg(90);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                        isGimbalLocked
                          ? 'border-[#FC6255] bg-[#FC6255]/25 text-white shadow-lg shadow-[#FC6255]/20'
                          : 'border-[#FC6255]/60 bg-[#FC6255]/15 text-[#FC6255] hover:bg-[#FC6255]/25'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      触发万向节死锁 (Pitch = 90°)
                    </button>
                    {isGimbalLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          director.pause();
                          setPitchDeg(25);
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
                      >
                        解锁
                      </button>
                    )}
                  </div>

                  {isGimbalLocked && (
                    <div className="rounded-lg border border-[#FC6255]/45 bg-[#FC6255]/12 px-2.5 py-2 text-[11px] text-rose-200 leading-relaxed">
                      <strong>死锁已触发！</strong>现在分别拖动下面的{' '}
                      <span className="text-[#83C167] font-semibold">Yaw</span> 与{' '}
                      <span className="text-[#58C4DD] font-semibold">Roll</span>：你会发现两者效果完全相同（都在绕世界 Y 轴打转）！
                    </div>
                  )}

                  {/* Yaw / Pitch / Roll Sliders */}
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#83C167] font-medium">外环 Yaw（绕 Y 轴）</span>
                        <span className="font-mono text-slate-200">{yawDeg.toFixed(0)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={2}
                        value={yawDeg}
                        onChange={(e) => {
                          director.pause();
                          setYawDeg(Number(e.target.value));
                        }}
                        className="w-full accent-[#83C167] cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#FC6255] font-medium">中环 Pitch（绕 X 轴，90° 死锁）</span>
                        <span className="font-mono text-slate-200">{pitchDeg.toFixed(0)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        step={1}
                        value={pitchDeg}
                        onChange={(e) => {
                          director.pause();
                          const val = Number(e.target.value);
                          setPitchDeg(Math.abs(val - 90) < 3 ? 90 : val);
                        }}
                        className="w-full accent-[#FC6255] cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#58C4DD] font-medium">内环 Roll（绕 Z 轴）</span>
                        <span className="font-mono text-slate-200">{rollDeg.toFixed(0)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={2}
                        value={rollDeg}
                        onChange={(e) => {
                          director.pause();
                          setRollDeg(Number(e.target.value));
                        }}
                        className="w-full accent-[#58C4DD] cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Quaternion Axis Presets */}
                  <div>
                    <div className="text-[11px] text-slate-400 mb-1.5">选择任意 3D 旋转轴 û</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {QUAT_AXIS_PRESETS.map((p) => {
                        const active =
                          quatAxis[0] === p.axis[0] &&
                          quatAxis[1] === p.axis[1] &&
                          quatAxis[2] === p.axis[2];
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              director.pause();
                              setSlerpPlaying(false);
                              setQuatAxis(p.axis);
                            }}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-[#F472B6]/80 bg-[#F472B6]/18 text-[#F472B6]'
                                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rotation Angle Theta Slider */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">绕轴 û 旋转角度 θ（全程零死锁）</span>
                      <span className="font-mono text-[#F472B6] font-bold">
                        {quatAngleDeg.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={360}
                      step={2}
                      value={quatAngleDeg}
                      onChange={(e) => {
                        director.pause();
                        setSlerpPlaying(false);
                        setQuatAngleDeg(Number(e.target.value));
                      }}
                      className="w-full accent-[#F472B6] cursor-pointer"
                    />
                  </div>

                  {/* Smooth SLERP Animation Trigger */}
                  <button
                    type="button"
                    onClick={() => {
                      director.pause();
                      soundEngine.playTick(880);
                      setSlerpNonce((n) => n + 1);
                      setSlerpPlaying(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#5CD0B3]/60 bg-[#5CD0B3]/16 px-3 py-2 text-xs font-semibold text-[#5CD0B3] hover:bg-[#5CD0B3]/25 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    播放 SLERP 球面最短路径插值（0° → {quatAngleDeg.toFixed(0)}°）
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <CinemaPlayer
      meta={LESSON_META}
      beats={BEATS}
      director={director}
      stage={stageNode}
      controls={controlsNode}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default GraphicsMathPipelineLesson;
