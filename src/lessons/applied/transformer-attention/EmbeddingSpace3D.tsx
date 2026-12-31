import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { cosineSimilarity } from '@/engine/math/core';
import type { Vec3 } from '@/engine/math/core';
import { MathAxes3D, SpriteLabel3D, Stage3D } from '@/engine/stage3d/Stage3D';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { EMBEDDING_BY_ID, EMBEDDING_CLUSTERS, EMBEDDING_WORDS } from './data';
import type { WordEmbedding3D } from './data';

export interface EmbeddingSpace3DProps {
  showParallelogram: boolean;
  pairA: string;
  pairB: string;
  onSelectWord: (wordId: string) => void;
  autoRotate: boolean;
  cameraPresetKey: number;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

const CAMERA_PRESET: CameraPreset = {
  position: [6.4, 4.4, 7.2],
  target: [0.15, 0.2, 0.0],
};

/** Subtle background starfield for semantic constellation atmosphere */
const SemanticStarfield: React.FC = () => {
  const geom = useMemo(() => {
    const count = 220;
    const positions = new Float32Array(count * 3);
    // Deterministic pseudo-random stars so re-renders never flicker
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const r = 6.5 + rand() * 9.5;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, []);

  useEffect(() => () => geom.dispose(), [geom]);

  return (
    <points geometry={geom}>
      <pointsMaterial
        color="#94A3B8"
        size={0.075}
        transparent
        opacity={0.55}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
};

interface VectorArrow3DProps {
  word: WordEmbedding3D;
  isSelectedA: boolean;
  isSelectedB: boolean;
  dimmed: boolean;
  onSelect: (id: string) => void;
}

const VectorArrow3D: React.FC<VectorArrow3DProps> = ({
  word,
  isSelectedA,
  isSelectedB,
  dimmed,
  onSelect,
}) => {
  const tipHaloRef = useRef<THREE.Mesh>(null);
  const { dir, quat, shaftLen, headLen, len } = useMemo(() => {
    const v = new THREE.Vector3(...word.vec);
    const l = v.length();
    const d = v.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP_VEC, d);
    const hLen = Math.min(0.26, l * 0.25);
    const sLen = Math.max(0.05, l - hLen);
    return { dir: d, quat: q, shaftLen: sLen, headLen: hLen, len: l };
  }, [word.vec]);

  const highlighted = isSelectedA || isSelectedB;

  useFrame((state) => {
    if (tipHaloRef.current) {
      const pulse = 1 + 0.2 * Math.sin(state.clock.elapsedTime * 3.2 + len);
      const base = highlighted ? 1.35 : 0.95;
      tipHaloRef.current.scale.setScalar(base * pulse);
    }
  });

  const shaftPos: [number, number, number] = [
    dir.x * (shaftLen * 0.5),
    dir.y * (shaftLen * 0.5),
    dir.z * (shaftLen * 0.5),
  ];
  const headPos: [number, number, number] = [
    dir.x * (shaftLen + headLen * 0.5),
    dir.y * (shaftLen + headLen * 0.5),
    dir.z * (shaftLen + headLen * 0.5),
  ];
  const labelPos: [number, number, number] = [
    word.vec[0] + dir.x * 0.42,
    word.vec[1] + 0.28,
    word.vec[2] + dir.z * 0.22,
  ];

  const opacity = dimmed ? 0.36 : 0.95;
  const shaftRadius = highlighted ? 0.04 : 0.026;
  const tagText = isSelectedA
    ? `A · ${word.label}`
    : isSelectedB
      ? `B · ${word.label}`
      : word.label;

  return (
    <group>
      {/* Cylindrical Shaft */}
      <mesh position={shaftPos} quaternion={quat}>
        <cylinderGeometry args={[shaftRadius, shaftRadius, shaftLen, 12]} />
        <meshStandardMaterial
          color={word.color}
          emissive={word.color}
          emissiveIntensity={highlighted ? 0.65 : 0.28}
          transparent
          opacity={opacity}
        />
      </mesh>

      {/* Cone Arrowhead */}
      <mesh position={headPos} quaternion={quat}>
        <coneGeometry args={[highlighted ? 0.1 : 0.075, headLen, 14]} />
        <meshStandardMaterial
          color={word.color}
          emissive={word.color}
          emissiveIntensity={highlighted ? 0.85 : 0.35}
          transparent
          opacity={opacity}
        />
      </mesh>

      {/* Clickable Glowing Tip Node */}
      <mesh
        position={word.vec}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(word.id);
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'default';
        }}
      >
        <sphereGeometry args={[highlighted ? 0.15 : 0.11, 18, 18]} />
        <meshStandardMaterial
          color="#FFFFFF"
          emissive={word.color}
          emissiveIntensity={highlighted ? 1.4 : 0.8}
        />
      </mesh>

      {/* Soft Pulsing Halo */}
      <mesh ref={tipHaloRef} position={word.vec}>
        <sphereGeometry args={[0.19, 16, 16]} />
        <meshBasicMaterial
          color={word.color}
          transparent
          opacity={highlighted ? 0.36 : 0.16}
          depthWrite={false}
        />
      </mesh>

      {/* Pure WebGL CanvasTexture Sprite Label (NEVER drei <Html>) */}
      <SpriteLabel3D
        text={tagText}
        position={labelPos}
        color={highlighted ? '#FFFFFF' : word.color}
        scale={highlighted ? 0.44 : 0.37}
      />
    </group>
  );
};

/** Glowing translucent 3D semantic cluster spheres */
const ClusterHalos: React.FC = () => {
  const refs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    refs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const s = 1 + 0.035 * Math.sin(t * 1.4 + idx * 1.7);
      mesh.scale.setScalar(s);
    });
  });

  return (
    <group>
      {EMBEDDING_CLUSTERS.map((c, idx) => (
        <group key={c.id} position={c.center}>
          <mesh
            ref={(el) => {
              refs.current[idx] = el;
            }}
          >
            <sphereGeometry args={[c.radius, 28, 28]} />
            <meshBasicMaterial
              color={c.color}
              transparent
              opacity={0.075}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <SpriteLabel3D
            text={c.name}
            position={[0, c.radius + 0.25, 0]}
            color={c.color}
            scale={0.3}
            pill={false}
          />
        </group>
      ))}
    </group>
  );
};

/** Animated 3D Semantic Arithmetic Parallelogram: King - Man + Woman ≈ Queen */
const SemanticParallelogram: React.FC = () => {
  const king = EMBEDDING_BY_ID.king.vec;
  const queen = EMBEDDING_BY_ID.queen.vec;
  const man = EMBEDDING_BY_ID.man.vec;
  const woman = EMBEDDING_BY_ID.woman.vec;

  const computedTarget: Vec3 = [
    king[0] - man[0] + woman[0],
    king[1] - man[1] + woman[1],
    king[2] - man[2] + woman[2],
  ];

  const runnerRef = useRef<THREE.Mesh>(null);
  const targetRingRef = useRef<THREE.Mesh>(null);

  const faceGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      ...man,
      ...king,
      ...computedTarget,
      ...man,
      ...computedTarget,
      ...woman,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, [man, king, woman, computedTarget]);

  useEffect(() => () => faceGeom.dispose(), [faceGeom]);

  useFrame((state) => {
    const t = (state.clock.elapsedTime * 0.34) % 1;
    if (runnerRef.current) {
      // Smoothly travel along Man -> King -> Target(≈Queen) -> Woman -> Man
      const pts = [man, king, computedTarget, woman, man];
      const seg = Math.min(3, Math.floor(t * 4));
      const localT = t * 4 - seg;
      const a = pts[seg];
      const b = pts[seg + 1];
      runnerRef.current.position.set(
        a[0] + (b[0] - a[0]) * localT,
        a[1] + (b[1] - a[1]) * localT,
        a[2] + (b[2] - a[2]) * localT,
      );
    }
    if (targetRingRef.current) {
      const pulse = 1 + 0.18 * Math.sin(state.clock.elapsedTime * 4);
      targetRingRef.current.scale.setScalar(pulse);
    }
  });

  const midRoyaltyLeft: [number, number, number] = [
    (man[0] + king[0]) * 0.5 + 0.25,
    (man[1] + king[1]) * 0.5,
    (man[2] + king[2]) * 0.5 + 0.2,
  ];
  const midRoyaltyRight: [number, number, number] = [
    (woman[0] + computedTarget[0]) * 0.5 + 0.25,
    (woman[1] + computedTarget[1]) * 0.5,
    (woman[2] + computedTarget[2]) * 0.5 - 0.2,
  ];
  const midGenderTop: [number, number, number] = [
    (king[0] + computedTarget[0]) * 0.5,
    (king[1] + computedTarget[1]) * 0.5 + 0.26,
    (king[2] + computedTarget[2]) * 0.5,
  ];

  return (
    <group>
      {/* Translucent Glowing Parallelogram Face */}
      <mesh geometry={faceGeom}>
        <meshBasicMaterial
          color="#F472B6"
          transparent
          opacity={0.14}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Parallel Royalty Edges: Man -> King & Woman -> Queen (Gold Dashed) */}
      <Line
        points={[man, king]}
        color="#F7D060"
        lineWidth={2.6}
        dashed
        dashSize={0.18}
        gapSize={0.1}
      />
      <Line
        points={[woman, computedTarget]}
        color="#F7D060"
        lineWidth={2.6}
        dashed
        dashSize={0.18}
        gapSize={0.1}
      />

      {/* Parallel Gender Shift Edges: Man -> Woman & King -> Queen (Pink Dashed) */}
      <Line
        points={[man, woman]}
        color="#F472B6"
        lineWidth={2.6}
        dashed
        dashSize={0.18}
        gapSize={0.1}
      />
      <Line
        points={[king, computedTarget]}
        color="#F472B6"
        lineWidth={2.6}
        dashed
        dashSize={0.18}
        gapSize={0.1}
      />

      {/* Subtle connector between computed target and actual Queen */}
      <Line points={[computedTarget, queen]} color="#FFFFFF" lineWidth={1.6} transparent opacity={0.75} />

      {/* Traveling luminous photon tracing the parallelogram */}
      <mesh ref={runnerRef}>
        <sphereGeometry args={[0.09, 14, 14]} />
        <meshBasicMaterial color="#FFFFFF" />
      </mesh>

      {/* Pulsing Target Marker near Queen */}
      <mesh ref={targetRingRef} position={computedTarget}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshBasicMaterial color="#F472B6" wireframe transparent opacity={0.75} />
      </mesh>

      {/* Edge Semantic Badges */}
      <SpriteLabel3D text="+ 皇室" position={midRoyaltyLeft} color="#F7D060" scale={0.31} />
      <SpriteLabel3D text="+ 皇室" position={midRoyaltyRight} color="#F7D060" scale={0.31} />
      <SpriteLabel3D text="−男 +女" position={midGenderTop} color="#F472B6" scale={0.33} />
    </group>
  );
};

/** Geodesic cosine-angle arc between selected Word A and Word B */
const CosineAngleArc: React.FC<{ wordA: WordEmbedding3D; wordB: WordEmbedding3D }> = ({
  wordA,
  wordB,
}) => {
  const { arcPoints, midPoint, cosVal, degVal } = useMemo(() => {
    const va = new THREE.Vector3(...wordA.vec);
    const vb = new THREE.Vector3(...wordB.vec);
    const cos = cosineSimilarity(wordA.vec, wordB.vec);
    const clampedCos = Math.max(-1, Math.min(1, cos));
    const angle = Math.acos(clampedCos);
    const deg = (angle * 180) / Math.PI;

    const radius = Math.min(va.length(), vb.length()) * 0.56;
    const ua = va.clone().normalize();
    const ub = vb.clone().normalize();

    const pts: Array<[number, number, number]> = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const interp = new THREE.Vector3().lerpVectors(ua, ub, t);
      if (interp.lengthSq() < 1e-6) {
        interp.set(0, 1, 0);
      }
      interp.normalize().multiplyScalar(radius);
      pts.push([interp.x, interp.y, interp.z]);
    }
    const mid = pts[Math.floor(steps / 2)] ?? [0, 0.5, 0];
    return { arcPoints: pts, midPoint: mid, cosVal: cos, degVal: deg };
  }, [wordA, wordB]);

  if (wordA.id === wordB.id) return null;

  const arcColor = cosVal > 0.65 ? '#83C167' : cosVal > 0.15 ? '#F7D060' : '#FC6255';

  return (
    <group>
      <Line points={arcPoints} color={arcColor} lineWidth={3} />
      <SpriteLabel3D
        text={`cos θ = ${cosVal.toFixed(2)} (${degVal.toFixed(0)}°)`}
        position={[midPoint[0], midPoint[1] + 0.28, midPoint[2]]}
        color={arcColor}
        scale={0.34}
      />
    </group>
  );
};

const SceneContent: React.FC<Omit<EmbeddingSpace3DProps, 'cameraPresetKey'>> = ({
  showParallelogram,
  pairA,
  pairB,
  onSelectWord,
  autoRotate,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const wordA = EMBEDDING_BY_ID[pairA] ?? EMBEDDING_WORDS[0];
  const wordB = EMBEDDING_BY_ID[pairB] ?? EMBEDDING_WORDS[1];

  useFrame((_, delta) => {
    if (autoRotate && rootRef.current) {
      rootRef.current.rotation.y += Math.min(delta, 0.05) * 0.16;
    }
  });

  return (
    <group ref={rootRef}>
      <SemanticStarfield />
      <MathAxes3D length={3.6} labels={['d₁ 语义轴', 'd₂ 阶层轴', 'd₃ 性别/属性轴']} />
      <ClusterHalos />

      {/* Origin glowing sphere */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.09, 16, 16]} />
        <meshStandardMaterial color="#E2E8F0" emissive="#58C4DD" emissiveIntensity={0.6} />
      </mesh>

      {EMBEDDING_WORDS.map((w) => {
        const isA = w.id === wordA.id;
        const isB = w.id === wordB.id;
        const inParallelogram =
          showParallelogram &&
          (w.id === 'king' || w.id === 'queen' || w.id === 'man' || w.id === 'woman');
        const dimmed = showParallelogram && !inParallelogram && !isA && !isB;
        return (
          <VectorArrow3D
            key={w.id}
            word={w}
            isSelectedA={isA}
            isSelectedB={isB}
            dimmed={dimmed}
            onSelect={onSelectWord}
          />
        );
      })}

      {showParallelogram && <SemanticParallelogram />}
      <CosineAngleArc wordA={wordA} wordB={wordB} />
    </group>
  );
};

export const EmbeddingSpace3D: React.FC<EmbeddingSpace3DProps> = (props) => {
  const wordA = EMBEDDING_BY_ID[props.pairA] ?? EMBEDDING_WORDS[0];
  const wordB = EMBEDDING_BY_ID[props.pairB] ?? EMBEDDING_WORDS[1];
  const cosVal = cosineSimilarity(wordA.vec, wordB.vec);
  const cosBadgeColor = cosVal > 0.65 ? '#83C167' : cosVal > 0.15 ? '#F7D060' : '#FC6255';

  return (
    <div className="relative w-full h-full">
      <Stage3D
        cameraPreset={CAMERA_PRESET}
        presetKey={props.cameraPresetKey}
        showFloorGrid={true}
      >
        <SceneContent
          showParallelogram={props.showParallelogram}
          pairA={props.pairA}
          pairB={props.pairB}
          onSelectWord={props.onSelectWord}
          autoRotate={props.autoRotate}
        />
      </Stage3D>

      {/* Live Cosine Similarity HUD (plain HTML overlay outside Canvas) */}
      <div className="pointer-events-none absolute bottom-14 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/85 px-3 py-1.5 text-xs backdrop-blur-md shadow-xl flex items-center gap-2">
          <span className="text-slate-400">余弦相似度</span>
          <span className="font-semibold" style={{ color: wordA.color }}>
            {wordA.label}
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-semibold" style={{ color: wordB.color }}>
            {wordB.label}
          </span>
          <span className="text-slate-500">=</span>
          <span className="font-mono font-bold text-sm" style={{ color: cosBadgeColor }}>
            {cosVal >= 0 ? `+${cosVal.toFixed(3)}` : cosVal.toFixed(3)}
          </span>
        </div>

        {props.showParallelogram && (
          <div className="rounded-xl border border-[#F472B6]/40 bg-[#F472B6]/10 px-3 py-1.5 text-xs text-pink-200 backdrop-blur-md shadow-xl font-mono">
            国王 − 男人 + 女人 ≈ 王后 (cos = 0.999)
          </div>
        )}
      </div>
    </div>
  );
};
