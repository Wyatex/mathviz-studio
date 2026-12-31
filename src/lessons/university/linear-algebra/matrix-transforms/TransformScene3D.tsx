import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Mat3, Vec3 } from '@/engine/math/core';
import { det3, mulMat3Vec3 } from '@/engine/math/core';
import { SpriteLabel3D, Stage3D } from '@/engine/stage3d/Stage3D';
import { IDENTITY_3, lerpMat3, rankMat3 } from './presets';

export interface TransformScene3DProps {
  targetMatrix: Mat3;
  morphT: number;
  replayTick: number;
  presetLabel: string;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

// 8 corners of unit cube [0,1]^3
const UNIT_CORNERS: Vec3[] = [
  [0, 0, 0], // 0
  [1, 0, 0], // 1
  [1, 1, 0], // 2
  [0, 1, 0], // 3
  [0, 0, 1], // 4
  [1, 0, 1], // 5
  [1, 1, 1], // 6
  [0, 1, 1], // 7
];

// 12 triangles (6 faces, CCW outward winding)
const CUBE_FACE_INDICES: number[] = [
  // Front (z=1)
  4, 5, 6, 4, 6, 7,
  // Back (z=0)
  1, 0, 3, 1, 3, 2,
  // Right (x=1)
  5, 1, 2, 5, 2, 6,
  // Left (x=0)
  0, 4, 7, 0, 7, 3,
  // Top (y=1)
  7, 6, 2, 7, 2, 3,
  // Bottom (y=0)
  0, 1, 5, 0, 5, 4,
];

// 12 wireframe edges of unit cube
const CUBE_EDGE_PAIRS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

// Grid cage line endpoints in un-warped space: integer lattice i, j in [-1, 0, 1], span [-2, 2]
interface CageSegment {
  a: Vec3;
  b: Vec3;
  isAxis: boolean;
}

const CAGE_SEGMENTS: CageSegment[] = (() => {
  const segs: CageSegment[] = [];
  const coords = [-1, 0, 1];
  const span = 2;
  for (const u of coords) {
    for (const v of coords) {
      const isAxis = u === 0 && v === 0;
      segs.push({ a: [-span, u, v], b: [span, u, v], isAxis });
      segs.push({ a: [u, -span, v], b: [u, span, v], isAxis });
      segs.push({ a: [u, v, -span], b: [u, v, span], isAxis });
    }
  }
  return segs;
})();

const NON_AXIS_SEGMENTS = CAGE_SEGMENTS.filter((s) => !s.isAxis);
const AXIS_SEGMENTS = CAGE_SEGMENTS.filter((s) => s.isAxis);

interface ArrowRigRefs {
  group: THREE.Group | null;
  shaft: THREE.Mesh | null;
  head: THREE.Mesh | null;
  labelGroup: THREE.Group | null;
}

function updateArrow3D(refs: ArrowRigRefs, vec: Vec3, tmpDir: THREE.Vector3, tmpQuat: THREE.Quaternion): void {
  const len = Math.hypot(vec[0], vec[1], vec[2]);
  if (!refs.group || !refs.shaft || !refs.head || !refs.labelGroup) return;

  if (len < 0.04) {
    refs.group.visible = false;
    refs.labelGroup.position.set(0.15, 0.15, 0.15);
    return;
  }

  refs.group.visible = true;
  tmpDir.set(vec[0] / len, vec[1] / len, vec[2] / len);
  tmpQuat.setFromUnitVectors(UP_VEC, tmpDir);

  const headLen = Math.min(0.28, len * 0.38);
  const shaftLen = Math.max(0.01, len - headLen);

  refs.shaft.quaternion.copy(tmpQuat);
  refs.shaft.scale.set(1, shaftLen, 1);
  refs.shaft.position.copy(tmpDir).multiplyScalar(shaftLen * 0.5);

  refs.head.quaternion.copy(tmpQuat);
  refs.head.scale.set(1, headLen / 0.28, 1);
  refs.head.position.copy(tmpDir).multiplyScalar(shaftLen + headLen * 0.5);

  refs.labelGroup.position.copy(tmpDir).multiplyScalar(len + 0.28);
}

interface InnerScene3DProps {
  targetMatrix: Mat3;
  morphT: number;
  replayTick: number;
}

const LinearTransform3DContent: React.FC<InnerScene3DProps> = ({
  targetMatrix,
  morphT,
  replayTick,
}) => {
  const liveMatRef = useRef<Mat3>([
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]);

  // Reset live matrix to identity whenever user clicks replay
  const lastReplayRef = useRef(replayTick);
  useEffect(() => {
    if (replayTick !== lastReplayRef.current) {
      lastReplayRef.current = replayTick;
      liveMatRef.current = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
    }
  }, [replayTick]);

  // Dynamic geometries
  const { cubeFaceGeom, cubeEdgeGeom, refCubeEdgeGeom, cageGeom, axisCageGeom } = useMemo(() => {
    const faceG = new THREE.BufferGeometry();
    faceG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3));
    faceG.computeVertexNormals();

    const edgeG = new THREE.BufferGeometry();
    edgeG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));

    // Static reference unit cube wireframe [0,1]^3
    const refPositions = new Float32Array(24 * 3);
    CUBE_EDGE_PAIRS.forEach(([i0, i1], idx) => {
      const p0 = UNIT_CORNERS[i0];
      const p1 = UNIT_CORNERS[i1];
      refPositions[idx * 6 + 0] = p0[0];
      refPositions[idx * 6 + 1] = p0[1];
      refPositions[idx * 6 + 2] = p0[2];
      refPositions[idx * 6 + 3] = p1[0];
      refPositions[idx * 6 + 4] = p1[1];
      refPositions[idx * 6 + 5] = p1[2];
    });
    const refG = new THREE.BufferGeometry();
    refG.setAttribute('position', new THREE.BufferAttribute(refPositions, 3));

    const cageG = new THREE.BufferGeometry();
    cageG.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(NON_AXIS_SEGMENTS.length * 2 * 3), 3),
    );

    const axisG = new THREE.BufferGeometry();
    axisG.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(AXIS_SEGMENTS.length * 2 * 3), 3),
    );

    return {
      cubeFaceGeom: faceG,
      cubeEdgeGeom: edgeG,
      refCubeEdgeGeom: refG,
      cageGeom: cageG,
      axisCageGeom: axisG,
    };
  }, []);

  useEffect(() => {
    return () => {
      cubeFaceGeom.dispose();
      cubeEdgeGeom.dispose();
      refCubeEdgeGeom.dispose();
      cageGeom.dispose();
      axisCageGeom.dispose();
    };
  }, [cubeFaceGeom, cubeEdgeGeom, refCubeEdgeGeom, cageGeom, axisCageGeom]);

  const faceMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const edgeMatRef = useRef<THREE.LineBasicMaterial>(null);

  const iRefs = useRef<ArrowRigRefs>({ group: null, shaft: null, head: null, labelGroup: null });
  const jRefs = useRef<ArrowRigRefs>({ group: null, shaft: null, head: null, labelGroup: null });
  const kRefs = useRef<ArrowRigRefs>({ group: null, shaft: null, head: null, labelGroup: null });

  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const goldColor = useMemo(() => new THREE.Color('#F7D060'), []);
  const coralColor = useMemo(() => new THREE.Color('#FC6255'), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const goal = lerpMat3(IDENTITY_3, targetMatrix, morphT);
    const alpha = 1 - Math.exp(-7.5 * dt);

    const cur = liveMatRef.current;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        cur[r][c] += (goal[r][c] - cur[r][c]) * alpha;
      }
    }

    // 1. Update deformed unit cube corners
    const corners: Vec3[] = UNIT_CORNERS.map((pt) => mulMat3Vec3(cur, pt));

    const facePos = cubeFaceGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let idx = 0; idx < CUBE_FACE_INDICES.length; idx++) {
      const p = corners[CUBE_FACE_INDICES[idx]];
      facePos.setXYZ(idx, p[0], p[1], p[2]);
    }
    facePos.needsUpdate = true;
    cubeFaceGeom.computeVertexNormals();

    const edgePos = cubeEdgeGeom.getAttribute('position') as THREE.BufferAttribute;
    CUBE_EDGE_PAIRS.forEach(([i0, i1], idx) => {
      const p0 = corners[i0];
      const p1 = corners[i1];
      edgePos.setXYZ(idx * 2, p0[0], p0[1], p0[2]);
      edgePos.setXYZ(idx * 2 + 1, p1[0], p1[1], p1[2]);
    });
    edgePos.needsUpdate = true;

    // Color cube gold for det >= 0 and coral red for det < 0
    const d = det3(cur);
    const isNeg = d < -1e-4;
    if (faceMatRef.current) {
      faceMatRef.current.color.lerp(isNeg ? coralColor : goldColor, 0.2);
      faceMatRef.current.emissive.lerp(isNeg ? coralColor : goldColor, 0.2);
    }
    if (edgeMatRef.current) {
      edgeMatRef.current.color.lerp(isNeg ? coralColor : goldColor, 0.2);
    }

    // 2. Update transformed 3D grid cage
    const cagePos = cageGeom.getAttribute('position') as THREE.BufferAttribute;
    NON_AXIS_SEGMENTS.forEach((seg, idx) => {
      const pa = mulMat3Vec3(cur, seg.a);
      const pb = mulMat3Vec3(cur, seg.b);
      cagePos.setXYZ(idx * 2, pa[0], pa[1], pa[2]);
      cagePos.setXYZ(idx * 2 + 1, pb[0], pb[1], pb[2]);
    });
    cagePos.needsUpdate = true;

    const axisPos = axisCageGeom.getAttribute('position') as THREE.BufferAttribute;
    AXIS_SEGMENTS.forEach((seg, idx) => {
      const pa = mulMat3Vec3(cur, seg.a);
      const pb = mulMat3Vec3(cur, seg.b);
      axisPos.setXYZ(idx * 2, pa[0], pa[1], pa[2]);
      axisPos.setXYZ(idx * 2 + 1, pb[0], pb[1], pb[2]);
    });
    axisPos.needsUpdate = true;

    // 3. Update glowing basis arrows î (col 0), ĵ (col 1), k̂ (col 2)
    updateArrow3D(iRefs.current, [cur[0][0], cur[1][0], cur[2][0]], tmpDir, tmpQuat);
    updateArrow3D(jRefs.current, [cur[0][1], cur[1][1], cur[2][1]], tmpDir, tmpQuat);
    updateArrow3D(kRefs.current, [cur[0][2], cur[1][2], cur[2][2]], tmpDir, tmpQuat);
  });

  return (
    <group>
      {/* Origin glowing anchor */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.075, 16, 16]} />
        <meshStandardMaterial color="#EEF2F8" emissive="#58C4DD" emissiveIntensity={0.7} />
      </mesh>

      {/* Original reference unit cube [0,1]^3 (faint wireframe) */}
      <lineSegments geometry={refCubeEdgeGeom}>
        <lineBasicMaterial color="#94A3B8" transparent opacity={0.28} />
      </lineSegments>

      {/* Transformed 3D Grid Cage (outer lines) */}
      <lineSegments geometry={cageGeom}>
        <lineBasicMaterial color="#58C4DD" transparent opacity={0.26} />
      </lineSegments>

      {/* Transformed 3D Principal Axes inside cage */}
      <lineSegments geometry={axisCageGeom}>
        <lineBasicMaterial color="#58C4DD" transparent opacity={0.62} />
      </lineSegments>

      {/* Deformed Unit Parallelepiped (volume = |det(M3)|) */}
      <mesh geometry={cubeFaceGeom}>
        <meshStandardMaterial
          ref={faceMatRef}
          color="#F7D060"
          emissive="#F7D060"
          emissiveIntensity={0.22}
          transparent
          opacity={0.34}
          roughness={0.25}
          metalness={0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <lineSegments geometry={cubeEdgeGeom}>
        <lineBasicMaterial ref={edgeMatRef} color="#F7D060" transparent opacity={0.95} />
      </lineSegments>

      {/* Basis Vector î (Green) */}
      <group
        ref={(el) => {
          iRefs.current.group = el;
        }}
      >
        <mesh
          ref={(el) => {
            iRefs.current.shaft = el;
          }}
        >
          <cylinderGeometry args={[0.042, 0.042, 1, 14]} />
          <meshStandardMaterial color="#83C167" emissive="#83C167" emissiveIntensity={0.45} />
        </mesh>
        <mesh
          ref={(el) => {
            iRefs.current.head = el;
          }}
        >
          <coneGeometry args={[0.115, 0.28, 16]} />
          <meshStandardMaterial color="#83C167" emissive="#83C167" emissiveIntensity={0.55} />
        </mesh>
      </group>
      <group
        ref={(el) => {
          iRefs.current.labelGroup = el;
        }}
      >
        <SpriteLabel3D text="î'" color="#83C167" scale={0.38} />
      </group>

      {/* Basis Vector ĵ (Coral Red) */}
      <group
        ref={(el) => {
          jRefs.current.group = el;
        }}
      >
        <mesh
          ref={(el) => {
            jRefs.current.shaft = el;
          }}
        >
          <cylinderGeometry args={[0.042, 0.042, 1, 14]} />
          <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.45} />
        </mesh>
        <mesh
          ref={(el) => {
            jRefs.current.head = el;
          }}
        >
          <coneGeometry args={[0.115, 0.28, 16]} />
          <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.55} />
        </mesh>
      </group>
      <group
        ref={(el) => {
          jRefs.current.labelGroup = el;
        }}
      >
        <SpriteLabel3D text="ĵ'" color="#FC6255" scale={0.38} />
      </group>

      {/* Basis Vector k̂ (Manim Blue) */}
      <group
        ref={(el) => {
          kRefs.current.group = el;
        }}
      >
        <mesh
          ref={(el) => {
            kRefs.current.shaft = el;
          }}
        >
          <cylinderGeometry args={[0.042, 0.042, 1, 14]} />
          <meshStandardMaterial color="#58C4DD" emissive="#58C4DD" emissiveIntensity={0.45} />
        </mesh>
        <mesh
          ref={(el) => {
            kRefs.current.head = el;
          }}
        >
          <coneGeometry args={[0.115, 0.28, 16]} />
          <meshStandardMaterial color="#58C4DD" emissive="#58C4DD" emissiveIntensity={0.55} />
        </mesh>
      </group>
      <group
        ref={(el) => {
          kRefs.current.labelGroup = el;
        }}
      >
        <SpriteLabel3D text="k̂'" color="#58C4DD" scale={0.38} />
      </group>
    </group>
  );
};

export const TransformScene3D: React.FC<TransformScene3DProps> = ({
  targetMatrix,
  morphT,
  replayTick,
  presetLabel,
}) => {
  const effectiveMat = useMemo(
    () => lerpMat3(IDENTITY_3, targetMatrix, morphT),
    [targetMatrix, morphT],
  );
  const detVal = det3(effectiveMat);
  const rank = rankMat3(effectiveMat);
  const absVol = Math.abs(detVal);
  const isZero = Math.abs(detVal) < 1e-3;
  const isNeg = detVal < -1e-3;

  return (
    <div className="relative w-full h-full">
      <Stage3D
        cameraPreset={{ position: [4.8, 3.8, 5.4], target: [0.4, 0.4, 0.4] }}
        presetKey="matrix-3d-home"
        showFloorGrid
      >
        <LinearTransform3DContent
          targetMatrix={targetMatrix}
          morphT={morphT}
          replayTick={replayTick}
        />
      </Stage3D>

      {/* Live 3D Volume / Determinant HUD Badge */}
      <div className="pointer-events-none absolute bottom-14 right-3 z-10 flex flex-col items-end gap-1.5">
        <div
          className={`rounded-xl border px-3.5 py-2 backdrop-blur-md shadow-xl text-xs font-mono ${
            isZero
              ? 'border-[#FC6255]/70 bg-[#FC6255]/15 text-red-100'
              : isNeg
                ? 'border-[#FC6255]/60 bg-[#0B0E14]/85 text-[#FC6255]'
                : 'border-[#F7D060]/50 bg-[#0B0E14]/85 text-[#F7D060]'
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] text-slate-300 mb-0.5">
            <span>3D 预设：{presetLabel}</span>
            <span className="text-slate-600">·</span>
            <span>Rank = {rank}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold">
              det(A₃ₓ₃) = {detVal >= 0 ? '+' : ''}
              {detVal.toFixed(2)}
            </span>
            <span className="text-[11px] text-slate-300">
              {isZero
                ? '体积归零 · 降维压扁!'
                : isNeg
                  ? `体积 ${absVol.toFixed(2)}× · 手性翻转`
                  : `体积缩放 ${absVol.toFixed(2)}×`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
