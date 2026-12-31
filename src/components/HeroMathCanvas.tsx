import React, { useCallback } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';

/**
 * Ambient 3Blue1Brown-inspired mathematical field animation for the HomePage hero.
 * Renders gently morphing harmonic parametric curves + subtly warped grid lines.
 */
export const HeroMathCanvas: React.FC = () => {
  const onRender = useCallback(({ ctx, width, height, timeSec }: CanvasRenderInfo) => {
    // Deep obsidian background
    const bg = ctx.createRadialGradient(
      width * 0.52,
      height * 0.42,
      40,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85,
    );
    bg.addColorStop(0, '#131b2c');
    bg.addColorStop(1, '#080b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const t = timeSec * 0.35;

    // Subtly breathing transformed grid lines
    const shear = Math.sin(t * 0.7) * 0.16;
    const spacing = 54;
    ctx.save();
    ctx.strokeStyle = 'rgba(88, 196, 221, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -width; x <= width * 2; x += spacing) {
      ctx.moveTo(x + shear * -height, 0);
      ctx.lineTo(x + shear * height, height);
    }
    for (let y = -height; y <= height * 2; y += spacing) {
      ctx.moveTo(0, y + Math.cos(t * 0.5) * 12);
      ctx.lineTo(width, y - Math.cos(t * 0.5) * 12);
    }
    ctx.stroke();

    // Flowing harmonic Fourier-style waves
    const waves = [
      { color: 'rgba(88, 196, 221, 0.36)', amp: 56, freq: 0.0055, phase: t * 1.4, width: 2.2 },
      { color: 'rgba(247, 208, 96, 0.28)', amp: 38, freq: 0.0085, phase: -t * 1.1 + 1.2, width: 1.8 },
      { color: 'rgba(131, 193, 103, 0.24)', amp: 28, freq: 0.0115, phase: t * 1.9 + 2.4, width: 1.5 },
    ];

    for (const w of waves) {
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.width;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 6) {
        const env = Math.sin((x / width) * Math.PI);
        const y =
          cy +
          (Math.sin(x * w.freq + w.phase) * w.amp +
            Math.cos(x * w.freq * 1.7 - w.phase * 0.8) * (w.amp * 0.35)) *
            (0.45 + 0.55 * env);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Floating Lissajous glowing attractor on right side
    const lx = width * 0.78;
    const ly = height * 0.5;
    const r = Math.min(width, height) * 0.26;
    ctx.strokeStyle = 'rgba(154, 114, 172, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 260; i++) {
      const a = (i / 260) * Math.PI * 2;
      const px = lx + Math.sin(3 * a + t) * r;
      const py = ly + Math.sin(2 * a + t * 0.6) * r * 0.75;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Orbiting bright point on the Lissajous curve
    const dotA = (timeSec * 0.9) % (Math.PI * 2);
    const dx = lx + Math.sin(3 * dotA + t) * r;
    const dy = ly + Math.sin(2 * dotA + t * 0.6) * r * 0.75;
    ctx.fillStyle = '#F7D060';
    ctx.shadowColor = '#F7D060';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(dx, dy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Subtle origin glow
    ctx.shadowBlur = 0;
    const originGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 180);
    originGlow.addColorStop(0, 'rgba(88, 196, 221, 0.12)');
    originGlow.addColorStop(1, 'rgba(88, 196, 221, 0)');
    ctx.fillStyle = originGlow;
    ctx.fillRect(cx - 180, cy - 180, 360, 360);

    ctx.restore();
  }, []);

  return <CanvasStage2D onRender={onRender} animate className="pointer-events-none" />;
};
