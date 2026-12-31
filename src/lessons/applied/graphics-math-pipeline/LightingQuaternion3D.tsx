import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { MathAxes3D, SpriteLabel3D, Stage3D } from '@/engine/stage3d/Stage3D';
import { clamp } from '@/engine/math/core';

export type LightingQuatSubMode = 'lighting' | 'quaternion';
export type RotationControlMode = 'euler' | 'quaternion';

export interface LightingQuaternion3DProps {
  mode: LightingQuatSubMode;
  // Lighting mode props
  lightAzimuthDeg: number;
  lightElevationDeg: number;
  shininessP: number;
  showHalfway: boolean;
  // Quaternion / Gimbal mode props
  rotMode: RotationControlMode;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  quatAxis: [number, number, number];
  quatAngleDeg: number;
  slerpPlaying: boolean;
  slerpNonce: number;
  onSlerpComplete?: () => void;
  // Stage camera
  cameraPreset: CameraPreset;
  presetKey: string | number;
}

type Pt3 = [number, number, number];

/**
 * Reusable 3Blue1Brown-style 3D Vector Arrow (shaft + cone + SpriteLabel3D).
 */
const VectorArrow3D: React.FC<{
  origin: Pt3;
  direction: Pt3; // unit or non-unit vector
  length: number;
  color: string;
  label?: string;
  radius?: number;
}> = ({ origin, direction, length, color, label, radius = 0.036 }) => {
  const { mid, tip, labelPos, quat, shaftLen, headLen } = useMemo(() => {
    const dir = new THREE.Vector3(...direction);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();

    const hLen = Math.min(0.26, length * 0.35);
    const sLen = Math.max(0.05, length - hLen);
    const o = new THREE.Vector3(...origin);
    const midPt = o.clone().addScaledVector(dir, sLen * 0.5);
    const tipPt = o.clone().addScaledVector(dir, length - hLen * 0.5);
    const lblPt = o.clone().addScaledVector(dir, length + 0.24);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    return {
      mid: [midPt.x, midPt.y, midPt.z] as Pt3,
      tip: [tipPt.x, tipPt.y, tipPt.z] as Pt3,
      labelPos: [lblPt.x, lblPt.y, lblPt.z] as Pt3,
      quat: q,
      shaftLen: sLen,
      headLen: hLen,
    };
  }, [origin, direction, length]);

  return (
    <group>
      <mesh position={mid} quaternion={quat}>
        <cylinderGeometry args={[radius, radius, shaftLen, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} />
      </mesh>
      <mesh position={tip} quaternion={quat}>
        <coneGeometry args={[radius * 2.5, headLen, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.55} />
      </mesh>
      {label && <SpriteLabel3D text={label} position={labelPos} color={color} scale={0.33} />}
    </group>
  );
};

// =========================================================
// MODE A: Blinn-Phong Dot-Product Lighting Scene
// =========================================================

const SPHERE_RADIUS = 1.6;
// Fixed front-upper surface sample point P so user can orbit 3D freely while inspecting n, l, v, h
const SAMPLE_NORMAL = new THREE.Vector3(0.22, 0.56, 0.8).normalize();
const VIRTUAL_EYE_POS = new THREE.Vector3(0.45, 1.35, 4.35);

const BLINN_PHONG_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BLINN_PHONG_FRAG = /* glsl */ `
  uniform vec3 uLightPos;
  uniform vec3 uEyePos;
  uniform vec3 uBaseColor;
  uniform float uShininess;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uLightPos - vWorldPos);
    vec3 V = normalize(uEyePos - vWorldPos);
    vec3 H = normalize(L + V);

    float ndotl = max(dot(N, L), 0.0);
    float ndoth = max(dot(N, H), 0.0);
    float spec = ndotl > 0.0 ? pow(ndoth, uShininess) : 0.0;

    // Subtle procedural latitude/longitude wireframe shimmer so 3D curvature reads clearly
    float lat = abs(fract(asin(clamp(N.y, -1.0, 1.0)) * 3.82) - 0.5);
    float lon = abs(fract(atan(N.z, N.x) * 3.82) - 0.5);
    float gridLine = smoothstep(0.47, 0.495, max(lat, lon)) * 0.14;

    vec3 ambient = uBaseColor * 0.16;
    vec3 diffuse = uBaseColor * (0.76 * ndotl);
    vec3 specular = vec3(1.0, 0.96, 0.86) * (0.95 * spec);

    vec3 col = ambient + diffuse + specular + vec3(0.34, 0.77, 0.87) * gridLine;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function computeBlinnPhongReadout(
  lightAzimuthDeg: number,
  lightElevationDeg: number,
  shininessP: number,
): {
  nDotL: number;
  diffuse: number;
  nDotH: number;
  specular: number;
  totalIntensity: number;
  lightPos: Pt3;
} {
  const az = (lightAzimuthDeg * Math.PI) / 180;
  const el = (lightElevationDeg * Math.PI) / 180;
  const lightDist = 3.65;
  const lx = lightDist * Math.cos(el) * Math.sin(az);
  const ly = lightDist * Math.sin(el);
  const lz = lightDist * Math.cos(el) * Math.cos(az);

  const samplePos = SAMPLE_NORMAL.clone().multiplyScalar(SPHERE_RADIUS);
  const lightVec = new THREE.Vector3(lx, ly, lz).sub(samplePos).normalize();
  const viewVec = VIRTUAL_EYE_POS.clone().sub(samplePos).normalize();
  const halfVec = lightVec.clone().add(viewVec).normalize();

  const rawNDotL = SAMPLE_NORMAL.dot(lightVec);
  const diffuse = Math.max(0, rawNDotL);
  const rawNDotH = Math.max(0, SAMPLE_NORMAL.dot(halfVec));
  const specular = diffuse > 0 ? Math.pow(rawNDotH, shininessP) : 0;
  const totalIntensity = clamp(0.16 + 0.76 * diffuse + 0.95 * specular, 0, 1.8);

  return {
    nDotL: rawNDotL,
    diffuse,
    nDotH: rawNDotH,
    specular,
    totalIntensity,
    lightPos: [lx, ly, lz],
  };
}

const BlinnPhongSceneContent: React.FC<{
  lightAzimuthDeg: number;
  lightElevationDeg: number;
  shininessP: number;
  showHalfway: boolean;
}> = ({ lightAzimuthDeg, lightElevationDeg, shininessP, showHalfway }) => {
  const readout = useMemo(
    () => computeBlinnPhongReadout(lightAzimuthDeg, lightElevationDeg, shininessP),
    [lightAzimuthDeg, lightElevationDeg, shininessP],
  );

  const shaderMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: BLINN_PHONG_VERT,
      fragmentShader: BLINN_PHONG_FRAG,
      uniforms: {
        uLightPos: { value: new THREE.Vector3(...readout.lightPos) },
        uEyePos: { value: VIRTUAL_EYE_POS.clone() },
        uBaseColor: { value: new THREE.Color('#47A8C8') },
        uShininess: { value: shininessP },
      },
    });
  }, []);

  useEffect(() => {
    shaderMat.uniforms.uLightPos.value.set(...readout.lightPos);
    shaderMat.uniforms.uShininess.value = shininessP;
  }, [shaderMat, readout.lightPos, shininessP]);

  useEffect(() => {
    return () => shaderMat.dispose();
  }, [shaderMat]);

  const { samplePos, lDir, vDir, hDir, tangentQuat } = useMemo(() => {
    const p = SAMPLE_NORMAL.clone().multiplyScalar(SPHERE_RADIUS);
    const l = new THREE.Vector3(...readout.lightPos).sub(p).normalize();
    const v = VIRTUAL_EYE_POS.clone().sub(p).normalize();
    const h = l.clone().add(v).normalize();
    const tq = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      SAMPLE_NORMAL,
    );
    return {
      samplePos: [p.x, p.y, p.z] as Pt3,
      lDir: [l.x, l.y, l.z] as Pt3,
      vDir: [v.x, v.y, v.z] as Pt3,
      hDir: [h.x, h.y, h.z] as Pt3,
      tangentQuat: tq,
    };
  }, [readout.lightPos]);

  return (
    <group>
      <MathAxes3D length={3.2} labels={['X', 'Y', 'Z']} />

      {/* Blinn-Phong Lit Sphere */}
      <mesh material={shaderMat}>
        <sphereGeometry args={[SPHERE_RADIUS, 64, 64]} />
      </mesh>

      {/* Surface Sample Point P + Local Tangent Disk */}
      <mesh position={samplePos}>
        <sphereGeometry args={[0.075, 20, 20]} />
        <meshBasicMaterial color="#FFFFFF" />
      </mesh>
      <mesh position={samplePos} quaternion={tangentQuat}>
        <ringGeometry args={[0.08, 0.36, 32]} />
        <meshBasicMaterial color="#83C167" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>

      {/* 3D Vectors from Sample Point P */}
      <VectorArrow3D
        origin={samplePos}
        direction={[SAMPLE_NORMAL.x, SAMPLE_NORMAL.y, SAMPLE_NORMAL.z]}
        length={1.35}
        color="#83C167"
        label="n (法线)"
      />
      <VectorArrow3D
        origin={samplePos}
        direction={lDir}
        length={1.45}
        color="#F7D060"
        label="l (光照)"
      />
      <VectorArrow3D
        origin={samplePos}
        direction={vDir}
        length={1.35}
        color="#58C4DD"
        label="v (视线)"
      />
      {showHalfway && (
        <VectorArrow3D
          origin={samplePos}
          direction={hDir}
          length={1.4}
          color="#C084FC"
          label="h (半程)"
        />
      )}

      {/* Dashed light ray from sample point to Sun */}
      <Line
        points={[samplePos, readout.lightPos]}
        color="#F7D060"
        lineWidth={1.3}
        dashed
        dashSize={0.14}
        gapSize={0.1}
        transparent
        opacity={0.55}
      />

      {/* Glowing Sun Light Source */}
      <group position={readout.lightPos}>
        <mesh>
          <sphereGeometry args={[0.24, 24, 24]} />
          <meshBasicMaterial color="#FDE047" />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.38, 24, 24]} />
          <meshBasicMaterial color="#F7D060" transparent opacity={0.24} />
        </mesh>
        <SpriteLabel3D text="太阳光源 L" position={[0, 0.5, 0]} color="#F7D060" scale={0.33} />
      </group>

      {/* Virtual Eye marker at VIRTUAL_EYE_POS */}
      <group position={[VIRTUAL_EYE_POS.x, VIRTUAL_EYE_POS.y, VIRTUAL_EYE_POS.z]}>
        <mesh>
          <octahedronGeometry args={[0.16, 0]} />
          <meshStandardMaterial color="#58C4DD" emissive="#58C4DD" emissiveIntensity={0.45} wireframe />
        </mesh>
        <SpriteLabel3D text="观察眼 Eye" position={[0, 0.38, 0]} color="#58C4DD" scale={0.3} />
      </group>
      <Line
        points={[samplePos, [VIRTUAL_EYE_POS.x, VIRTUAL_EYE_POS.y, VIRTUAL_EYE_POS.z]]}
        color="#58C4DD"
        lineWidth={1.1}
        dashed
        dashSize={0.14}
        gapSize={0.1}
        transparent
        opacity={0.42}
      />
    </group>
  );
};

// =========================================================
// MODE B: Gimbal Lock vs Quaternion Axis-Angle / SLERP Scene
// =========================================================

/** Sleek glowing 3D spacecraft/arrow model whose Yaw/Pitch/Roll are crystal clear */
const SpacecraftModel: React.FC = () => {
  return (
    <group>
      {/* Fuselage pointing toward +Z */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.12, 0.19, 1.35, 16]} />
        <meshStandardMaterial color="#E2E8F0" metalness={0.35} roughness={0.25} />
      </mesh>
      {/* Glowing nose cone (+Z) */}
      <mesh position={[0, 0, 0.92]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.14, 0.52, 16]} />
        <meshStandardMaterial color="#F7D060" emissive="#F7D060" emissiveIntensity={0.55} />
      </mesh>
      {/* Cockpit canopy (+Y) */}
      <mesh position={[0, 0.14, 0.22]} scale={[0.9, 0.65, 1.8]}>
        <sphereGeometry args={[0.14, 16, 16]} />
        <meshStandardMaterial color="#58C4DD" emissive="#58C4DD" emissiveIntensity={0.5} />
      </mesh>
      {/* Delta wings (X axis: Red port tip, Green starboard tip) */}
      <mesh position={[0, -0.02, -0.05]}>
        <boxGeometry args={[1.65, 0.05, 0.44]} />
        <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.28} />
      </mesh>
      {/* Vertical tail fin (+Y) so Roll is unmistakable! */}
      <mesh position={[0, 0.26, -0.45]}>
        <boxGeometry args={[0.05, 0.46, 0.36]} />
        <meshStandardMaterial color="#F472B6" emissive="#F472B6" emissiveIntensity={0.45} />
      </mesh>
      {/* Thruster glow (-Z) */}
      <mesh position={[0, 0, -0.72]}>
        <sphereGeometry args={[0.12, 14, 14]} />
        <meshBasicMaterial color="#FF862F" />
      </mesh>
    </group>
  );
};

const GimbalQuaternionSceneContent: React.FC<{
  rotMode: RotationControlMode;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  quatAxis: [number, number, number];
  quatAngleDeg: number;
  slerpPlaying: boolean;
  slerpNonce: number;
  onSlerpComplete?: () => void;
}> = ({
  rotMode,
  yawDeg,
  pitchDeg,
  rollDeg,
  quatAxis,
  quatAngleDeg,
  slerpPlaying,
  slerpNonce,
  onSlerpComplete,
}) => {
  const craftGroupRef = useRef<THREE.Group>(null);
  const slerpProgressRef = useRef(0);
  const slerpActiveRef = useRef(false);

  const yawRad = (yawDeg * Math.PI) / 180;
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const rollRad = (rollDeg * Math.PI) / 180;
  const isGimbalLocked = rotMode === 'euler' && Math.abs(Math.abs(pitchDeg) - 90) < 3.5;

  // Normalized rotation axis u_hat for quaternion mode
  const unitAxis = useMemo(() => {
    const v = new THREE.Vector3(...quatAxis);
    if (v.lengthSq() < 1e-6) v.set(0, 1, 0);
    return v.normalize();
  }, [quatAxis]);

  const targetQuat = useMemo(() => {
    return new THREE.Quaternion().setFromAxisAngle(unitAxis, (quatAngleDeg * Math.PI) / 180);
  }, [unitAxis, quatAngleDeg]);

  // Start quaternion for SLERP demo (identity) -> Target quaternion
  const slerpStartQuat = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    if (slerpPlaying && rotMode === 'quaternion') {
      slerpProgressRef.current = 0;
      slerpActiveRef.current = true;
    } else {
      slerpActiveRef.current = false;
    }
  }, [slerpPlaying, slerpNonce, rotMode]);

  // Precompute nose-tip SLERP geodesic arc points in Quaternion mode!
  const slerpTrailPoints = useMemo(() => {
    if (rotMode !== 'quaternion') return [];
    const pts: Pt3[] = [];
    const qTmp = new THREE.Quaternion();
    const nose = new THREE.Vector3();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      qTmp.slerpQuaternions(slerpStartQuat, targetQuat, t);
      nose.set(0, 0, 1.32).applyQuaternion(qTmp);
      pts.push([nose.x, nose.y, nose.z]);
    }
    return pts;
  }, [rotMode, slerpStartQuat, targetQuat]);

  useFrame((_, delta) => {
    if (rotMode !== 'quaternion' || !craftGroupRef.current) return;
    if (slerpActiveRef.current) {
      slerpProgressRef.current = Math.min(1, slerpProgressRef.current + delta * 0.55);
      // Smoothstep easing for cinematic SLERP motion
      const t = slerpProgressRef.current;
      const eased = t * t * (3 - 2 * t);
      craftGroupRef.current.quaternion.slerpQuaternions(slerpStartQuat, targetQuat, eased);
      if (t >= 1) {
        slerpActiveRef.current = false;
        onSlerpComplete?.();
      }
    } else {
      craftGroupRef.current.quaternion.copy(targetQuat);
    }
  });

  // Ring perpendicular to unitAxis to visualize angle theta
  const axisPlaneQuat = useMemo(() => {
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), unitAxis);
  }, [unitAxis]);

  return (
    <group>
      <MathAxes3D length={3.2} labels={['X', 'Y', 'Z']} />

      {rotMode === 'euler' ? (
        /* Nested 3-Ring Gimbal Hierarchy: Outer Yaw (Y, Green) -> Middle Pitch (X, Red) -> Inner Roll (Z, Blue) */
        <group rotation={[0, yawRad, 0]}>
          {/* Outer Ring: Yaw around Y (torus lies in XZ plane) */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[2.35, 0.045, 16, 72]} />
            <meshStandardMaterial
              color={isGimbalLocked ? '#F7D060' : '#83C167'}
              emissive={isGimbalLocked ? '#F7D060' : '#83C167'}
              emissiveIntensity={isGimbalLocked ? 0.7 : 0.35}
            />
          </mesh>
          {/* Outer Y-axis pivot pins */}
          <mesh position={[0, 2.55, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.45, 12]} />
            <meshStandardMaterial color="#83C167" emissive="#83C167" emissiveIntensity={0.4} />
          </mesh>
          <SpriteLabel3D text="外环 Yaw (绕Y)" position={[0, 2.95, 0]} color="#83C167" scale={0.32} />

          {/* Middle Ring: Pitch around local X (torus lies in YZ plane) */}
          <group rotation={[pitchRad, 0, 0]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[1.95, 0.045, 16, 72]} />
              <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.38} />
            </mesh>
            {/* X-axis connector pins connecting Outer -> Middle */}
            <mesh position={[2.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.04, 0.04, 0.42, 12]} />
              <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.4} />
            </mesh>
            <mesh position={[-2.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.04, 0.04, 0.42, 12]} />
              <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.4} />
            </mesh>
            <SpriteLabel3D text="中环 Pitch (绕X)" position={[2.45, 0.35, 0]} color="#FC6255" scale={0.31} />

            {/* Inner Ring: Roll around local Z (torus lies in XY plane!)
                At Pitch = 90 deg, local Z aligns with World Y, so this ring snaps COPLANAR with Outer Green Ring! */}
            <group rotation={[0, 0, rollRad]}>
              <mesh>
                <torusGeometry args={[1.55, 0.048, 16, 72]} />
                <meshStandardMaterial
                  color={isGimbalLocked ? '#F7D060' : '#58C4DD'}
                  emissive={isGimbalLocked ? '#F7D060' : '#58C4DD'}
                  emissiveIntensity={isGimbalLocked ? 0.75 : 0.42}
                />
              </mesh>
              {/* Z-axis connector pins connecting Middle -> Inner */}
              <mesh position={[0, 0, 1.75]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 0.42, 12]} />
                <meshStandardMaterial color="#58C4DD" emissive="#58C4DD" emissiveIntensity={0.4} />
              </mesh>
              <SpriteLabel3D
                text={isGimbalLocked ? '内环 Roll (已与外环重合!)' : '内环 Roll (绕Z)'}
                position={[0, 0.35, 2.05]}
                color={isGimbalLocked ? '#F7D060' : '#58C4DD'}
                scale={0.31}
              />

              {/* Spacecraft mounted inside Inner Ring */}
              <SpacecraftModel />
            </group>
          </group>

          {isGimbalLocked && (
            <SpriteLabel3D
              text="⚠ 万向节死锁：绿环与蓝环共面，丢失 1 个自由度！"
              position={[0, -2.25, 0]}
              color="#FC6255"
              scale={0.36}
            />
          )}
        </group>
      ) : (
        /* Quaternion Axis-Angle & SLERP Mode */
        <group>
          {/* Faint unit sphere cage for 3D spatial reference */}
          <mesh>
            <sphereGeometry args={[2.1, 24, 16]} />
            <meshBasicMaterial color="#334155" wireframe transparent opacity={0.18} />
          </mesh>

          {/* Glowing Quaternion Rotation Axis u_hat */}
          <Line
            points={[
              [-unitAxis.x * 2.6, -unitAxis.y * 2.6, -unitAxis.z * 2.6],
              [unitAxis.x * 2.6, unitAxis.y * 2.6, unitAxis.z * 2.6],
            ]}
            color="#F472B6"
            lineWidth={2.2}
            dashed
            dashSize={0.16}
            gapSize={0.1}
          />
          <VectorArrow3D
            origin={[0, 0, 0]}
            direction={[unitAxis.x, unitAxis.y, unitAxis.z]}
            length={2.35}
            color="#F472B6"
            label={`û (${unitAxis.x.toFixed(2)}, ${unitAxis.y.toFixed(2)}, ${unitAxis.z.toFixed(2)})`}
            radius={0.042}
          />

          {/* Rotation plane ring perpendicular to u_hat */}
          <mesh quaternion={axisPlaneQuat}>
            <torusGeometry args={[1.65, 0.025, 12, 64]} />
            <meshBasicMaterial color="#F472B6" transparent opacity={0.55} />
          </mesh>

          {/* SLERP Shortest-Arc Geodesic Trail of the spacecraft's nose */}
          {slerpTrailPoints.length >= 2 && (
            <Line points={slerpTrailPoints} color="#5CD0B3" lineWidth={3.0} />
          )}

          {/* Smoothly quaternion-rotated spacecraft */}
          <group ref={craftGroupRef}>
            <SpacecraftModel />
          </group>
        </group>
      )}
    </group>
  );
};

export const LightingQuaternion3D: React.FC<LightingQuaternion3DProps> = (props) => {
  const {
    mode,
    lightAzimuthDeg,
    lightElevationDeg,
    shininessP,
    showHalfway,
    rotMode,
    yawDeg,
    pitchDeg,
    rollDeg,
    quatAxis,
    quatAngleDeg,
    slerpPlaying,
    slerpNonce,
    onSlerpComplete,
    cameraPreset,
    presetKey,
  } = props;

  const lightingReadout = useMemo(
    () => computeBlinnPhongReadout(lightAzimuthDeg, lightElevationDeg, shininessP),
    [lightAzimuthDeg, lightElevationDeg, shininessP],
  );

  // Live quaternion components q = (cos(theta/2), sin(theta/2) * u_hat)
  const quatComponents = useMemo(() => {
    const v = new THREE.Vector3(...quatAxis);
    if (v.lengthSq() < 1e-6) v.set(0, 1, 0);
    v.normalize();
    const halfRad = ((quatAngleDeg * Math.PI) / 180) * 0.5;
    const w = Math.cos(halfRad);
    const s = Math.sin(halfRad);
    const x = v.x * s;
    const y = v.y * s;
    const z = v.z * s;
    const norm = Math.sqrt(w * w + x * x + y * y + z * z);
    return { w, x, y, z, norm };
  }, [quatAxis, quatAngleDeg]);

  const isLocked = mode === 'quaternion' && rotMode === 'euler' && Math.abs(Math.abs(pitchDeg) - 90) < 3.5;

  return (
    <div className="relative w-full h-full">
      <Stage3D cameraPreset={cameraPreset} presetKey={presetKey} showFloorGrid>
        {mode === 'lighting' ? (
          <BlinnPhongSceneContent
            lightAzimuthDeg={lightAzimuthDeg}
            lightElevationDeg={lightElevationDeg}
            shininessP={shininessP}
            showHalfway={showHalfway}
          />
        ) : (
          <GimbalQuaternionSceneContent
            rotMode={rotMode}
            yawDeg={yawDeg}
            pitchDeg={pitchDeg}
            rollDeg={rollDeg}
            quatAxis={quatAxis}
            quatAngleDeg={quatAngleDeg}
            slerpPlaying={slerpPlaying}
            slerpNonce={slerpNonce}
            onSlerpComplete={onSlerpComplete}
          />
        )}
      </Stage3D>

      {/* Top-Right Compact Live Diagnostics Overlay */}
      {mode === 'lighting' ? (
        <div className="pointer-events-none absolute top-12 right-3 z-10 w-60 rounded-xl border border-slate-700/70 bg-[#0B0E14]/88 p-2.5 text-[11px] font-mono backdrop-blur-md shadow-xl space-y-2">
          <div className="text-slate-300 font-semibold font-sans flex items-center justify-between">
            <span>采样点 Blinn-Phong 实时亮度</span>
            <span className="text-[#F7D060] font-mono">p = {shininessP}</span>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-[#FF862F]">漫反射 max(0, n·l)</span>
              <span className="text-slate-200">{lightingReadout.diffuse.toFixed(2)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FF862F]"
                style={{ width: `${clamp(lightingReadout.diffuse, 0, 1) * 100}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-[#C084FC]">镜面高光 max(0, n·h)^p</span>
              <span className="text-slate-200">{lightingReadout.specular.toFixed(2)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#C084FC]"
                style={{ width: `${clamp(lightingReadout.specular, 0, 1) * 100}%` }}
              />
            </div>
          </div>

          <div className="flex justify-between text-[10px] pt-1 border-t border-slate-800 text-slate-400">
            <span>原始 n·l = {lightingReadout.nDotL.toFixed(2)}</span>
            <span className={lightingReadout.nDotL < 0 ? 'text-[#FC6255]' : 'text-[#83C167]'}>
              {lightingReadout.nDotL < 0 ? '背光阴影面' : '受光面'}
            </span>
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute top-12 right-3 z-10 w-64 rounded-xl border border-slate-700/70 bg-[#0B0E14]/88 p-2.5 text-[11px] font-mono backdrop-blur-md shadow-xl space-y-1.5">
          {rotMode === 'euler' ? (
            <>
              <div className="flex items-center justify-between font-sans font-semibold">
                <span className="text-slate-300">欧拉角陀螺仪 (Y→X→Z)</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    isLocked
                      ? 'bg-[#FC6255]/25 text-[#FC6255]'
                      : 'bg-[#83C167]/20 text-[#83C167]'
                  }`}
                >
                  {isLocked ? '⚠ 死锁!' : '3 自由度'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 text-center text-[10px]">
                <div className="rounded bg-slate-900 py-1 text-[#83C167]">Yaw {yawDeg.toFixed(0)}°</div>
                <div className="rounded bg-slate-900 py-1 text-[#FC6255]">Pitch {pitchDeg.toFixed(0)}°</div>
                <div className="rounded bg-slate-900 py-1 text-[#58C4DD]">Roll {rollDeg.toFixed(0)}°</div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between font-sans font-semibold">
                <span className="text-[#F472B6]">单位四元数 (无死锁)</span>
                <span className="text-[#5CD0B3] font-mono text-[10px]">|q| = {quatComponents.norm.toFixed(3)}</span>
              </div>
              <div className="text-[10px] text-slate-200 leading-relaxed">
                q = <span className="text-[#F7D060]">{quatComponents.w.toFixed(2)}</span>
                {quatComponents.x >= 0 ? ' + ' : ' − '}
                <span className="text-[#FC6255]">{Math.abs(quatComponents.x).toFixed(2)}i</span>
                {quatComponents.y >= 0 ? ' + ' : ' − '}
                <span className="text-[#83C167]">{Math.abs(quatComponents.y).toFixed(2)}j</span>
                {quatComponents.z >= 0 ? ' + ' : ' − '}
                <span className="text-[#58C4DD]">{Math.abs(quatComponents.z).toFixed(2)}k</span>
              </div>
              <div className="text-[10px] text-slate-400">
                半角公式: cos(θ/2) = {quatComponents.w.toFixed(2)}，θ = {quatAngleDeg.toFixed(0)}°
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
