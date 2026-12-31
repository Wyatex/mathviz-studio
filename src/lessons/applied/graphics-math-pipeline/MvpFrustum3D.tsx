import React, { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { MathAxes3D, SpriteLabel3D, Stage3D } from '@/engine/stage3d/Stage3D';
import { lerp } from '@/engine/math/core';

export interface MvpFrustum3DProps {
  /** Model transform parameters (Beat 1 & Sandbox) */
  translateX: number;
  translateY: number;
  translateZ: number;
  rotYDeg: number;
  scale: number;
  /** 0 = View Space trapezoidal frustum, 1 = [-1, 1]^3 NDC cube */
  squeezeT: number;
  /** Show virtual camera & perspective frustum (true in Beat 2 & 7, optional subtle in Beat 1) */
  showFrustum: boolean;
  /** Show far companion cube to prove "far shrinks more than near" */
  showFarCompanion: boolean;
  cameraPreset: CameraPreset;
  presetKey: string | number;
}

const NEAR_DIST = 1.6;
const FAR_DIST = 5.6;
const FOV_Y_RAD = (50 * Math.PI) / 180;
const ASPECT = 1.32;
const TAN_HALF_FOV = Math.tan(FOV_Y_RAD / 2);
const CAM_Z_OFFSET = 3.1; // Shift view space so camera sits at z=+3.1 looking toward -Z
const NDC_DISPLAY_SCALE = 1.35; // Visual half-size of the [-1, 1]^3 NDC cube

type Pt3 = [number, number, number];

/**
 * Blends a View-Space point (x, y, z < 0 in front of camera) smoothly from
 * world/view coordinates (squeezeT = 0) to OpenGL NDC cube [-1, 1]^3 (squeezeT = 1).
 */
function projectBlendPoint(pView: Pt3, squeezeT: number): Pt3 {
  const [vx, vy, vz] = pView;
  const safeNegZ = Math.max(0.25, -vz);

  // Exact perspective division: x' = x / (-z * tan(fov/2) * aspect)
  const xNdc = vx / (safeNegZ * TAN_HALF_FOV * ASPECT);
  const yNdc = vy / (safeNegZ * TAN_HALF_FOV);
  // OpenGL z_ndc maps -near -> -1, -far -> +1; negate for display so Near stays toward +Z (camera side)
  const zNdcOpenGL =
    (-(FAR_DIST + NEAR_DIST) * vz - 2 * FAR_DIST * NEAR_DIST) /
    ((FAR_DIST - NEAR_DIST) * safeNegZ);
  const zNdcDisplay = -zNdcOpenGL;

  const viewWorld: Pt3 = [vx, vy, vz + CAM_Z_OFFSET];
  const ndcWorld: Pt3 = [
    xNdc * NDC_DISPLAY_SCALE,
    yNdc * NDC_DISPLAY_SCALE,
    zNdcDisplay * NDC_DISPLAY_SCALE,
  ];

  return [
    lerp(viewWorld[0], ndcWorld[0], squeezeT),
    lerp(viewWorld[1], ndcWorld[1], squeezeT),
    lerp(viewWorld[2], ndcWorld[2], squeezeT),
  ];
}

/**
 * Transform a local vertex by Model Matrix M = T * Ry * S into View Space.
 */
function applyModelToView(
  local: Pt3,
  tx: number,
  ty: number,
  tz: number,
  rotYRad: number,
  scale: number,
  baseViewZ: number,
): Pt3 {
  const sx = local[0] * scale;
  const sy = local[1] * scale;
  const sz = local[2] * scale;

  const c = Math.cos(rotYRad);
  const s = Math.sin(rotYRad);
  const rx = sx * c + sz * s;
  const ry = sy;
  const rz = -sx * s + sz * c;

  return [rx + tx, ry + ty, rz + tz + baseViewZ];
}

// Unit cube + roof pyramid = charming 3D House so orientation & perspective foreshortening are unmistakable
const HOUSE_LOCAL_VERTS: Pt3[] = [
  // Base cube (0..7)
  [-0.55, -0.5, 0.55], // 0: front-bottom-left
  [0.55, -0.5, 0.55],  // 1: front-bottom-right
  [0.55, 0.35, 0.55],  // 2: front-top-right
  [-0.55, 0.35, 0.55], // 3: front-top-left
  [-0.55, -0.5, -0.55], // 4: back-bottom-left
  [0.55, -0.5, -0.55],  // 5: back-bottom-right
  [0.55, 0.35, -0.55],  // 6: back-top-right
  [-0.55, 0.35, -0.55], // 7: back-top-left
  // Roof peak (8)
  [0, 0.92, 0],
];

const HOUSE_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0], // front face
  [4, 5], [5, 6], [6, 7], [7, 4], // back face
  [0, 4], [1, 5], [2, 6], [3, 7], // side connectors
  [3, 8], [2, 8], [6, 8], [7, 8], // roof edges
];

const HOUSE_TRIS: Array<[number, number, number, string]> = [
  // Front face (cyan)
  [0, 1, 2, '#58C4DD'], [0, 2, 3, '#58C4DD'],
  // Back face (deep blue)
  [5, 4, 7, '#236B8E'], [5, 7, 6, '#236B8E'],
  // Right face (teal)
  [1, 5, 6, '#5CD0B3'], [1, 6, 2, '#5CD0B3'],
  // Left face (green)
  [4, 0, 3, '#83C167'], [4, 3, 7, '#83C167'],
  // Bottom face
  [4, 5, 1, '#334155'], [4, 1, 0, '#334155'],
  // Roof faces (gold / coral)
  [3, 2, 8, '#F7D060'],
  [2, 6, 8, '#FF862F'],
  [6, 7, 8, '#FC6255'],
  [7, 3, 8, '#F7D060'],
];

const BOX_LOCAL_VERTS: Pt3[] = [
  [-0.5, -0.5, 0.5],
  [0.5, -0.5, 0.5],
  [0.5, 0.5, 0.5],
  [-0.5, 0.5, 0.5],
  [-0.5, -0.5, -0.5],
  [0.5, -0.5, -0.5],
  [0.5, 0.5, -0.5],
  [-0.5, 0.5, -0.5],
];

const BOX_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const BOX_TRIS: Array<[number, number, number]> = [
  [0, 1, 2], [0, 2, 3],
  [5, 4, 7], [5, 7, 6],
  [1, 5, 6], [1, 6, 2],
  [4, 0, 3], [4, 3, 7],
  [3, 2, 6], [3, 6, 7],
  [4, 5, 1], [4, 1, 0],
];

const DeformableColoredMesh: React.FC<{
  vertices: Pt3[];
  triangles: Array<[number, number, number, string]>;
  opacity?: number;
}> = ({ vertices, triangles, opacity = 0.72 }) => {
  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(triangles.length * 9);
    const colors = new Float32Array(triangles.length * 9);
    const tmpColor = new THREE.Color();

    triangles.forEach(([, , , hex], i) => {
      tmpColor.set(hex);
      for (let v = 0; v < 3; v++) {
        colors[i * 9 + v * 3] = tmpColor.r;
        colors[i * 9 + v * 3 + 1] = tmpColor.g;
        colors[i * 9 + v * 3 + 2] = tmpColor.b;
      }
    });

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geom;
  }, [triangles]);

  useEffect(() => {
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    triangles.forEach(([a, b, c], i) => {
      const va = vertices[a];
      const vb = vertices[b];
      const vc = vertices[c];
      arr[i * 9] = va[0];
      arr[i * 9 + 1] = va[1];
      arr[i * 9 + 2] = va[2];
      arr[i * 9 + 3] = vb[0];
      arr[i * 9 + 4] = vb[1];
      arr[i * 9 + 5] = vb[2];
      arr[i * 9 + 6] = vc[0];
      arr[i * 9 + 7] = vc[1];
      arr[i * 9 + 8] = vc[2];
    });
    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
  }, [geometry, vertices, triangles]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        vertexColors
        transparent
        opacity={opacity}
        roughness={0.35}
        metalness={0.12}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

const QuadPlane: React.FC<{
  corners: [Pt3, Pt3, Pt3, Pt3];
  color: string;
  opacity: number;
}> = ({ corners, color, opacity }) => {
  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
    return geom;
  }, []);

  useEffect(() => {
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const order = [corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]];
    order.forEach((p, idx) => {
      arr[idx * 3] = p[0];
      arr[idx * 3 + 1] = p[1];
      arr[idx * 3 + 2] = p[2];
    });
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }, [geometry, corners]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
};

const MvpSceneContent: React.FC<Omit<MvpFrustum3DProps, 'cameraPreset' | 'presetKey'>> = ({
  translateX,
  translateY,
  translateZ,
  rotYDeg,
  scale,
  squeezeT,
  showFrustum,
  showFarCompanion,
}) => {
  const rotYRad = (rotYDeg * Math.PI) / 180;

  // Frustum corners in View Space (z = -near and z = -far)
  const { nearCorners, farCorners, ndcCorners } = useMemo(() => {
    const hn = NEAR_DIST * TAN_HALF_FOV;
    const wn = hn * ASPECT;
    const hf = FAR_DIST * TAN_HALF_FOV;
    const wf = hf * ASPECT;

    const nearView: [Pt3, Pt3, Pt3, Pt3] = [
      [-wn, -hn, -NEAR_DIST],
      [wn, -hn, -NEAR_DIST],
      [wn, hn, -NEAR_DIST],
      [-wn, hn, -NEAR_DIST],
    ];
    const farView: [Pt3, Pt3, Pt3, Pt3] = [
      [-wf, -hf, -FAR_DIST],
      [wf, -hf, -FAR_DIST],
      [wf, hf, -FAR_DIST],
      [-wf, hf, -FAR_DIST],
    ];

    const nearProj: [Pt3, Pt3, Pt3, Pt3] = [
      projectBlendPoint(nearView[0], squeezeT),
      projectBlendPoint(nearView[1], squeezeT),
      projectBlendPoint(nearView[2], squeezeT),
      projectBlendPoint(nearView[3], squeezeT),
    ];
    const farProj: [Pt3, Pt3, Pt3, Pt3] = [
      projectBlendPoint(farView[0], squeezeT),
      projectBlendPoint(farView[1], squeezeT),
      projectBlendPoint(farView[2], squeezeT),
      projectBlendPoint(farView[3], squeezeT),
    ];

    const s = NDC_DISPLAY_SCALE;
    const ndcRef: Pt3[] = [
      [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s],
      [-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s],
    ];

    return { nearCorners: nearProj, farCorners: farProj, ndcCorners: ndcRef };
  }, [squeezeT]);

  // Main 3D House vertices (placed near the front half of the frustum by default)
  const houseBaseViewZ = showFrustum ? -2.45 : -CAM_Z_OFFSET;
  const houseVerts = useMemo(() => {
    return HOUSE_LOCAL_VERTS.map((v) => {
      const pView = applyModelToView(
        v,
        translateX,
        translateY,
        translateZ,
        rotYRad,
        scale,
        houseBaseViewZ,
      );
      return showFrustum ? projectBlendPoint(pView, squeezeT) : ([pView[0], pView[1], pView[2] + CAM_Z_OFFSET] as Pt3);
    });
  }, [translateX, translateY, translateZ, rotYRad, scale, houseBaseViewZ, showFrustum, squeezeT]);

  const houseCenter = useMemo(() => {
    const pView = applyModelToView(
      [0, 0, 0],
      translateX,
      translateY,
      translateZ,
      rotYRad,
      scale,
      houseBaseViewZ,
    );
    return showFrustum ? projectBlendPoint(pView, squeezeT) : ([pView[0], pView[1], pView[2] + CAM_Z_OFFSET] as Pt3);
  }, [translateX, translateY, translateZ, rotYRad, scale, houseBaseViewZ, showFrustum, squeezeT]);

  // Far companion cube (exact same world size as a 1x1x1 cube, placed near Far Plane to demonstrate foreshortening!)
  const farCubeVerts = useMemo(() => {
    return BOX_LOCAL_VERTS.map((v) => {
      const pView: Pt3 = [v[0] * 0.95 + 1.05, v[1] * 0.95 - 0.1, v[2] * 0.95 - 4.55];
      return projectBlendPoint(pView, squeezeT);
    });
  }, [squeezeT]);

  const farCubeTriangles = useMemo(
    () => BOX_TRIS.map(([a, b, c]) => [a, b, c, '#F472B6'] as [number, number, number, string]),
    [],
  );

  const farCubeLabelPos = useMemo(() => {
    return projectBlendPoint([1.05, 0.72, -4.55], squeezeT);
  }, [squeezeT]);

  const camPos: Pt3 = [0, 0, CAM_Z_OFFSET];

  return (
    <group>
      <MathAxes3D length={3.6} labels={['X', 'Y', 'Z']} />

      {/* Virtual Camera Wireframe Model (fades gracefully as NDC squeeze approaches 100%) */}
      {showFrustum && squeezeT < 0.92 && (
        <group position={camPos}>
          {/* Camera body */}
          <mesh position={[0, 0, 0.28]}>
            <boxGeometry args={[0.56, 0.38, 0.48]} />
            <meshStandardMaterial
              color="#1E293B"
              emissive="#58C4DD"
              emissiveIntensity={0.22 * (1 - squeezeT)}
              transparent
              opacity={0.9 * (1 - squeezeT * 0.85)}
            />
          </mesh>
          {/* Camera lens cone */}
          <mesh position={[0, 0, -0.06]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.24, 0.32, 4]} />
            <meshStandardMaterial
              color="#58C4DD"
              wireframe
              transparent
              opacity={0.95 * (1 - squeezeT * 0.85)}
            />
          </mesh>
          <SpriteLabel3D
            text="虚拟相机 Eye (0,0,0)"
            position={[0, 0.56, 0.2]}
            color="#58C4DD"
            scale={0.34}
          />

          {/* Sight rays from camera eye to Near Plane corners */}
          {nearCorners.map((nc, idx) => (
            <Line
              key={`ray-${idx}`}
              points={[
                [0, 0, 0],
                [nc[0] - camPos[0], nc[1] - camPos[1], nc[2] - camPos[2]],
              ]}
              color="#58C4DD"
              lineWidth={1.1}
              dashed
              dashSize={0.14}
              gapSize={0.1}
              transparent
              opacity={0.42 * (1 - squeezeT)}
            />
          ))}
        </group>
      )}

      {/* Perspective Frustum morphing smoothly into [-1, 1]^3 NDC Cube */}
      {showFrustum && (
        <group>
          {/* Near Plane quad */}
          <QuadPlane corners={nearCorners} color="#58C4DD" opacity={0.14} />
          <Line
            points={[nearCorners[0], nearCorners[1], nearCorners[2], nearCorners[3], nearCorners[0]]}
            color="#58C4DD"
            lineWidth={2.4}
          />
          <SpriteLabel3D
            text={squeezeT > 0.85 ? 'NDC 前面 (z = -1)' : '近裁剪面 Near'}
            position={[nearCorners[3][0] + 0.35, nearCorners[3][1] + 0.32, nearCorners[3][2]]}
            color="#58C4DD"
            scale={0.32}
          />

          {/* Far Plane quad */}
          <QuadPlane corners={farCorners} color="#FC6255" opacity={0.1} />
          <Line
            points={[farCorners[0], farCorners[1], farCorners[2], farCorners[3], farCorners[0]]}
            color="#FC6255"
            lineWidth={2.2}
          />
          <SpriteLabel3D
            text={squeezeT > 0.85 ? 'NDC 后面 (z = +1)' : '远裁剪面 Far'}
            position={[farCorners[2][0] - 0.3, farCorners[2][1] + 0.36, farCorners[2][2]]}
            color="#FC6255"
            scale={0.32}
          />

          {/* 4 Side Frustum Edges connecting Near -> Far */}
          {[0, 1, 2, 3].map((i) => (
            <Line
              key={`frust-side-${i}`}
              points={[nearCorners[i], farCorners[i]]}
              color={squeezeT > 0.85 ? '#5CD0B3' : '#F7D060'}
              lineWidth={2.0}
              transparent
              opacity={0.85}
            />
          ))}

          {/* Target NDC [-1, 1]^3 dashed ghost reference cube when squeezing */}
          {squeezeT > 0.05 && squeezeT < 0.96 && (
            <group>
              {BOX_EDGES.map(([a, b], idx) => (
                <Line
                  key={`ndc-ghost-${idx}`}
                  points={[ndcCorners[a], ndcCorners[b]]}
                  color="#5CD0B3"
                  lineWidth={1.1}
                  dashed
                  dashSize={0.12}
                  gapSize={0.1}
                  transparent
                  opacity={0.35}
                />
              ))}
            </group>
          )}

          {/* NDC corner coordinate markers when squeezed */}
          {squeezeT > 0.72 && (
            <>
              <SpriteLabel3D
                text="(-1, -1, -1)"
                position={[-NDC_DISPLAY_SCALE - 0.45, -NDC_DISPLAY_SCALE - 0.15, NDC_DISPLAY_SCALE]}
                color="#5CD0B3"
                scale={0.28}
              />
              <SpriteLabel3D
                text="(+1, +1, +1)"
                position={[NDC_DISPLAY_SCALE + 0.45, NDC_DISPLAY_SCALE + 0.15, -NDC_DISPLAY_SCALE]}
                color="#5CD0B3"
                scale={0.28}
              />
            </>
          )}
        </group>
      )}

      {/* Main 3D Colorful House/Cube (subject to Model M + optional Perspective Squeeze) */}
      <group>
        <DeformableColoredMesh vertices={houseVerts} triangles={HOUSE_TRIS} opacity={0.78} />
        {HOUSE_EDGES.map(([a, b], idx) => (
          <Line
            key={`house-edge-${idx}`}
            points={[houseVerts[a], houseVerts[b]]}
            color="#EEF2F8"
            lineWidth={1.8}
          />
        ))}
        <SpriteLabel3D
          text={
            showFrustum
              ? squeezeT > 0.75
                ? '近处物体（NDC 较大）'
                : '近处物体 (Model)'
              : `Model 顶点 (w=1)`
          }
          position={[houseCenter[0], houseCenter[1] + 1.15 * scale * (1 - squeezeT * 0.25), houseCenter[2]]}
          color="#F7D060"
          scale={0.32}
        />

        {/* Origin-to-Model Translation Vector Arrow in Beat 1 */}
        {!showFrustum && Math.hypot(translateX, translateY, translateZ) > 0.12 && (
          <Line
            points={[
              [0, 0, 0],
              [houseCenter[0], houseCenter[1], houseCenter[2]],
            ]}
            color="#5CD0B3"
            lineWidth={2.5}
            dashed
            dashSize={0.14}
            gapSize={0.08}
          />
        )}
      </group>

      {/* Companion Far Cube: same real-world size as the front cube, shrinks dramatically under perspective! */}
      {showFrustum && showFarCompanion && (
        <group>
          <DeformableColoredMesh vertices={farCubeVerts} triangles={farCubeTriangles} opacity={0.62} />
          {BOX_EDGES.map(([a, b], idx) => (
            <Line
              key={`far-edge-${idx}`}
              points={[farCubeVerts[a], farCubeVerts[b]]}
              color="#F472B6"
              lineWidth={1.6}
            />
          ))}
          <SpriteLabel3D
            text={squeezeT > 0.7 ? '远处同尺寸物体（÷z 后变小!）' : '远处同尺寸物体'}
            position={farCubeLabelPos}
            color="#F472B6"
            scale={0.3}
          />
        </group>
      )}
    </group>
  );
};

export const MvpFrustum3D: React.FC<MvpFrustum3DProps> = (props) => {
  const { cameraPreset, presetKey, squeezeT, showFrustum, translateX, translateY, translateZ } = props;

  return (
    <div className="relative w-full h-full">
      <Stage3D cameraPreset={cameraPreset} presetKey={presetKey} showFloorGrid>
        <MvpSceneContent {...props} />
      </Stage3D>

      {/* Top-Right Compact Live Matrix / Space HUD */}
      <div className="pointer-events-none absolute top-12 right-3 z-10 hidden sm:flex flex-col gap-1 rounded-xl border border-slate-700/65 bg-[#0B0E14]/84 px-3 py-2 text-[11px] font-mono backdrop-blur-md shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-400">当前空间</span>
          <span className="font-bold text-[#5CD0B3]">
            {!showFrustum
              ? 'World Space (4×4 齐次)'
              : squeezeT < 0.05
                ? 'View Space 透视视锥'
                : squeezeT > 0.95
                  ? 'NDC 标准立方体 [-1,1]³'
                  : `透视挤压中 ${Math.round(squeezeT * 100)}%`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 text-slate-300">
          <span className="text-slate-400">平移向量 t</span>
          <span>
            ({translateX.toFixed(1)}, {translateY.toFixed(1)}, {translateZ.toFixed(1)},{' '}
            <strong className="text-[#F7D060]">1</strong>)
          </span>
        </div>
      </div>
    </div>
  );
};
