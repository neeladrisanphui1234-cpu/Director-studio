import * as THREE from 'three';

export interface TacticalOverlayCallout {
  label: string;
  sub?: string;
  anchor: [number, number, number];
  color?: string;
  showFromSec?: number;
  showToSec?: number;
}

export interface TacticalOverlayRangeLine {
  from: [number, number, number];
  to: [number, number, number];
  label: string;
  color?: string;
}

export interface TacticalOverlaySpec {
  hookHeadline?: string;
  callouts?: TacticalOverlayCallout[];
  rangeLine?: TacticalOverlayRangeLine;
  radarInset?: boolean;
}

const INK_HEX = '#0b1117';
const DEFAULT_AMBER = '#f5b041';
const DEFAULT_CYAN = '#38bdf8';
const DEFAULT_RED = '#ef4444';

const _proj = new THREE.Vector3();
const _projA = new THREE.Vector3();
const _projB = new THREE.Vector3();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth01(v: number): number {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
}

function drawInkRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke = INK_HEX,
  lineWidth = 2.5,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function projectWorldToScreen(
  worldPos: [number, number, number],
  camera: THREE.Camera,
  width: number,
  height: number,
  out: THREE.Vector3,
): { x: number; y: number; visible: boolean } {
  out.set(worldPos[0], worldPos[1], worldPos[2]).project(camera);
  // Hide cleanly when behind camera or past far clip plane
  if (!Number.isFinite(out.x) || !Number.isFinite(out.y) || out.z > 1 || out.z < -1) {
    return { x: 0, y: 0, visible: false };
  }
  return {
    x: (out.x * 0.5 + 0.5) * width,
    y: (-out.y * 0.5 + 0.5) * height,
    visible: true,
  };
}

function formatTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

/**
 * Pure f(t) Canvas2D Tactical Storytelling Overlay Pack.
 * Renders hook slam banner (top 12-24% Shorts safe zone), 3D-to-2D leader-line callouts,
 * dashed range measurement bracket, and corner circular sweep radar cutaway.
 */
export function renderTacticalOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: THREE.Camera,
  t: number,
  spec: TacticalOverlaySpec | undefined,
): void {
  if (!spec || width <= 0 || height <= 0) return;
  const s = Math.max(0.55, Math.min(2.2, Math.min(width, height) / 540));

  camera.updateMatrixWorld();

  ctx.save();
  try {
    // 1. Dashed 3D-to-2D Range Line Bracket
    if (spec.rangeLine) {
      const rl = spec.rangeLine;
      const pA = projectWorldToScreen(rl.from, camera, width, height, _projA);
      const pB = projectWorldToScreen(rl.to, camera, width, height, _projB);
      if (pA.visible && pB.visible) {
        const col = rl.color ?? DEFAULT_CYAN;
        const dx = pB.x - pA.x;
        const dy = pB.y - pA.y;
        const len = Math.hypot(dx, dy);
        if (len > 14) {
          const nx = -dy / len;
          const ny = dx / len;
          const tick = 8 * s;

          // Ink backing stroke
          ctx.lineCap = 'round';
          ctx.setLineDash([8 * s, 5 * s]);
          ctx.strokeStyle = INK_HEX;
          ctx.lineWidth = 4.6 * s;
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();

          ctx.strokeStyle = col;
          ctx.lineWidth = 2.1 * s;
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // End ticks
          ctx.lineWidth = 2.5 * s;
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(pA.x - nx * tick, pA.y - ny * tick);
          ctx.lineTo(pA.x + nx * tick, pA.y + ny * tick);
          ctx.moveTo(pB.x - nx * tick, pB.y - ny * tick);
          ctx.lineTo(pB.x + nx * tick, pB.y + ny * tick);
          ctx.stroke();

          // Centered bracket label pill
          const mx = (pA.x + pB.x) * 0.5 + nx * 14 * s;
          const my = (pA.y + pB.y) * 0.5 + ny * 14 * s;
          const fontSize = Math.round(11 * s);
          ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          const worldDist = Math.hypot(
            rl.to[0] - rl.from[0],
            rl.to[1] - rl.from[1],
            rl.to[2] - rl.from[2],
          );
          const text = `${rl.label} · ${Math.round(worldDist)}u`;
          const tw = ctx.measureText(text).width;
          const pw = tw + 14 * s;
          const ph = 20 * s;
          const px = Math.max(8, Math.min(width - pw - 8, mx - pw * 0.5));
          const py = Math.max(8, Math.min(height - ph - 8, my - ph * 0.5));
          drawInkRect(ctx, px, py, pw, ph, 4 * s, 'rgba(11, 17, 23, 0.9)', INK_HEX, 2.2 * s);
          ctx.fillStyle = col;
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';
          ctx.fillText(text, px + pw * 0.5, py + ph * 0.5 + 0.5 * s);
        }
      }
    }

    // 2. 3D-to-2D Projected Callout Pills with Angled Leader Lines
    if (Array.isArray(spec.callouts) && spec.callouts.length > 0) {
      for (let i = 0; i < spec.callouts.length; i++) {
        const c = spec.callouts[i];
        const fromT = c.showFromSec ?? 0;
        const toT = c.showToSec ?? Number.POSITIVE_INFINITY;
        if (t < fromT || t > toT) continue;

        const proj = projectWorldToScreen(c.anchor, camera, width, height, _proj);
        if (!proj.visible) continue;

        const fadeIn = smooth01((t - fromT) / 0.22);
        const fadeOut = Number.isFinite(toT) ? 1 - smooth01((t - (toT - 0.2)) / 0.2) : 1;
        const alpha = fadeIn * fadeOut;
        if (alpha <= 0.02) continue;

        const col = c.color ?? (i % 3 === 0 ? DEFAULT_AMBER : i % 3 === 1 ? DEFAULT_CYAN : DEFAULT_RED);
        const dirSign = proj.x < width * 0.52 ? 1 : -1;
        const elbowX = proj.x + dirSign * 26 * s;
        const elbowY = proj.y - 30 * s;

        const labelSize = Math.round(11.5 * s);
        const subSize = Math.round(9.5 * s);
        ctx.font = `800 ${labelSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const lw = ctx.measureText(c.label).width;
        let sw = 0;
        if (c.sub) {
          ctx.font = `600 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          sw = ctx.measureText(c.sub).width;
        }
        const pw = Math.max(lw, sw) + 18 * s;
        const ph = (c.sub ? 34 : 22) * s;

        const desiredX = dirSign > 0 ? elbowX + 10 * s : elbowX - 10 * s - pw;
        const px = Math.max(8, Math.min(width - pw - 8, desiredX));
        const py = Math.max(height * 0.08, Math.min(height - ph - 8, elbowY - ph * 0.5));
        const attachX = dirSign > 0 ? px : px + pw;
        const attachY = py + ph * 0.5;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Leader line (thick ink casing + accent core)
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = INK_HEX;
        ctx.lineWidth = 4.4 * s;
        ctx.beginPath();
        ctx.moveTo(proj.x, proj.y);
        ctx.lineTo(elbowX, attachY);
        ctx.lineTo(attachX, attachY);
        ctx.stroke();

        ctx.strokeStyle = col;
        ctx.lineWidth = 1.9 * s;
        ctx.beginPath();
        ctx.moveTo(proj.x, proj.y);
        ctx.lineTo(elbowX, attachY);
        ctx.lineTo(attachX, attachY);
        ctx.stroke();

        // Target anchor pip
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, 4.4 * s, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 2 * s;
        ctx.strokeStyle = INK_HEX;
        ctx.stroke();

        // Crisp pill box
        drawInkRect(ctx, px, py, pw, ph, 4 * s, 'rgba(11, 17, 23, 0.92)', col, 2.0 * s);
        ctx.fillStyle = col;
        ctx.fillRect(px + 2 * s, py + 2 * s, 4 * s, ph - 4 * s);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${labelSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(c.label, px + 10 * s, py + (c.sub ? 12.5 * s : ph * 0.5 + 0.5 * s));

        if (c.sub) {
          ctx.font = `600 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillStyle = col;
          ctx.fillText(c.sub, px + 10 * s, py + 25 * s);
        }

        ctx.restore();
      }
    }

    // 3. Corner Circular Sweep Radar Cutaway Card (top-left below header)
    if (spec.radarInset) {
      const r = 34 * s;
      const pad = 12 * s;
      const cx = pad + r + 4 * s;
      const cy = Math.max(height * 0.085, 42 * s) + r;

      ctx.save();
      // Backplate circle
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3 * s, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 17, 23, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2.6 * s;
      ctx.strokeStyle = INK_HEX;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7, 24, 34, 0.94)';
      ctx.fill();
      ctx.lineWidth = 1.6 * s;
      ctx.strokeStyle = DEFAULT_CYAN;
      ctx.stroke();

      // Concentric range rings & crosshairs
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
      ctx.arc(cx, cy, r * 0.33, 0, Math.PI * 2);
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.stroke();

      // Rotating sweep wedge synced to pure f(t)
      const angle = (t * 2.15) % (Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 1 * s, angle - 0.55, angle);
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * (r - 1 * s), cy + Math.sin(angle) * (r - 1 * s));
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.8 * s;
      ctx.stroke();

      // Deterministic blips brightening when sweep passes
      const blips: Array<[number, number, string]> = [
        [0.48, -0.35, DEFAULT_AMBER],
        [-0.36, 0.42, DEFAULT_RED],
        [0.18, 0.58, DEFAULT_CYAN],
      ];
      for (const [bx, by, bCol] of blips) {
        const px = cx + bx * r;
        const py = cy + by * r;
        const bAng = (Math.atan2(by, bx) + Math.PI * 2) % (Math.PI * 2);
        const diff = (angle - bAng + Math.PI * 2) % (Math.PI * 2);
        const ping = diff < 1.2 ? 1 - diff / 1.2 : 0.25;
        ctx.globalAlpha = 0.35 + ping * 0.65;
        ctx.beginPath();
        ctx.arc(px, py, (2.2 + ping * 1.4) * s, 0, Math.PI * 2);
        ctx.fillStyle = bCol;
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Hook Slam Banner (strictly inside top 12-24% Shorts safe zone, 00:00.0 - 00:02.4)
    if (spec.hookHeadline && spec.hookHeadline.trim().length > 0 && t >= 0 && t <= 2.45) {
      const enter = smooth01(t / 0.22);
      const exit = 1 - smooth01((t - 2.05) / 0.38);
      const alpha = enter * exit;
      if (alpha > 0.02) {
        const headline = spec.hookHeadline.trim().toUpperCase();
        const tagText = formatTimestamp(t);
        const maxBannerW = width * 0.88;
        const headlineFont = Math.round(Math.min(20 * s, (maxBannerW * 0.78) / Math.max(8, headline.length * 0.56)));
        const tagFont = Math.round(10.5 * s);

        ctx.save();
        ctx.globalAlpha = alpha;
        const slamScale = 1.18 - enter * 0.18;
        const centerY = height * 0.17;

        ctx.translate(width * 0.5, centerY);
        ctx.scale(slamScale, slamScale);

        ctx.font = `900 ${headlineFont}px ui-sans-serif, system-ui, sans-serif`;
        const htw = ctx.measureText(headline).width;
        const bw = Math.min(maxBannerW, htw + 28 * s);
        const bh = 36 * s;

        // Crisp offset cel shadow
        ctx.fillStyle = INK_HEX;
        ctx.fillRect(-bw * 0.5 + 4 * s, -bh * 0.5 + 4 * s, bw, bh);

        drawInkRect(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 4 * s, DEFAULT_AMBER, INK_HEX, 3 * s);

        // Timestamp pill riding top-left edge
        ctx.font = `800 ${tagFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const ttw = ctx.measureText(tagText).width;
        const tw = ttw + 14 * s;
        const th = 16 * s;
        drawInkRect(ctx, -bw * 0.5 + 6 * s, -bh * 0.5 - th + 3 * s, tw, th, 3 * s, DEFAULT_RED, INK_HEX, 2 * s);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, -bw * 0.5 + 6 * s + tw * 0.5, -bh * 0.5 - th * 0.5 + 3.5 * s);

        // Headline text
        ctx.font = `900 ${headlineFont}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = INK_HEX;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(headline, 0, 1 * s, bw - 16 * s);

        ctx.restore();
      }
    }
  } finally {
    ctx.restore();
  }
}

/** Sample overlay preset generator for live Action Studio previewing. */
export function buildSampleOverlaySpec(presetId: string): TacticalOverlaySpec {
  const id = presetId.toUpperCase();
  if (id.includes('NAVAL') || id.includes('SUB_') || id.includes('HARBOR') || id.includes('MINE')) {
    return {
      hookHeadline: '15m SEA-SKIM STRIKE',
      radarInset: true,
      rangeLine: {
        from: [-6.5, 0.9, 0.5],
        to: [6.5, 1.4, -0.5],
        label: 'LOCK VECTOR',
        color: DEFAULT_CYAN,
      },
      callouts: [
        { label: 'P-15 STYX', sub: '15m SEA-SKIM', anchor: [-2.0, 1.8, 0.2], color: DEFAULT_AMBER, showFromSec: 0.2, showToSec: 4.5 },
        { label: 'TARGET LOCK', sub: '28 KM', anchor: [6.4, 2.2, -0.2], color: DEFAULT_RED, showFromSec: 0.8 },
      ],
    };
  }
  if (id.includes('PARATROOP') || id.includes('CARGO')) {
    return {
      hookHeadline: 'AIRBORNE NIGHT DROP',
      radarInset: true,
      rangeLine: {
        from: [0, 8.2, -0.4],
        to: [0, 0.2, -0.4],
        label: 'DROP ALT',
        color: DEFAULT_CYAN,
      },
      callouts: [
        { label: 'C-130 DROP', sub: 'STICK OF 7', anchor: [-2.5, 8.5, -0.4], color: DEFAULT_AMBER, showFromSec: 0.2 },
        { label: 'DZ PERIMETER', sub: 'RUNWAY 09', anchor: [2.8, 1.1, 1.0], color: DEFAULT_CYAN, showFromSec: 1.5 },
      ],
    };
  }
  if (id.includes('ORBITAL') || id.includes('KESSLER') || id.includes('ASAT')) {
    return {
      hookHeadline: 'ORBITAL INTERCEPT',
      radarInset: true,
      rangeLine: {
        from: [-5.5, 1.8, 0],
        to: [5.5, 2.2, 0],
        label: 'LEO TRACK',
        color: DEFAULT_CYAN,
      },
      callouts: [
        { label: 'SAT-ALPHA', sub: '7.6 KM/S', anchor: [-2.5, 2.2, 0], color: DEFAULT_AMBER, showFromSec: 0.2 },
        { label: 'DEBRIS CONE', sub: 'HIGH RISK', anchor: [3.2, 1.8, 0.4], color: DEFAULT_RED, showFromSec: 1.2 },
      ],
    };
  }
  if (id.includes('TRENCH') || id.includes('MARCH') || id.includes('URBAN')) {
    return {
      hookHeadline: 'BREACH & ASSAULT',
      radarInset: true,
      rangeLine: {
        from: [-5.5, 1.0, 0.4],
        to: [5.8, 1.0, -0.2],
        label: 'ASSAULT LANE',
        color: DEFAULT_AMBER,
      },
      callouts: [
        { label: 'SQUAD ALPHA', sub: 'SUPPRESSING', anchor: [-3.2, 1.8, 1.8], color: DEFAULT_CYAN, showFromSec: 0.2 },
        { label: 'STRONGPOINT', sub: 'COVER FIRE', anchor: [5.8, 1.9, -0.2], color: DEFAULT_RED, showFromSec: 0.6 },
      ],
    };
  }
  return {
    hookHeadline: '10 MINUTES TO IMPACT',
    radarInset: true,
    rangeLine: {
      from: [-5.5, 1.2, 0.2],
      to: [5.5, 1.5, -0.2],
      label: 'ENGAGE RNG',
      color: DEFAULT_CYAN,
    },
    callouts: [
      { label: 'UNIT A', sub: 'LIVE TRACK', anchor: [-3.0, 2.0, 0.2], color: DEFAULT_AMBER, showFromSec: 0.2 },
      { label: 'UNIT B', sub: 'HOSTILE', anchor: [4.2, 2.1, -0.3], color: DEFAULT_RED, showFromSec: 0.5 },
    ],
  };
}
