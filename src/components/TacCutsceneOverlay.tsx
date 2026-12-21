import React, { useEffect, useRef } from 'react';
import type {
  EvaluatedTacHudStat,
  EvaluatedTacLensSmear,
  EvaluatedTacRadar,
  EvaluatedTacVoxMap,
  TacCalloutSize,
  TacFilterMode,
} from '../sim/tacDslCompiler';
import { renderVoxAutoMap } from '../sim/voxMaps';

export function getFlirFilterForMood(mood: string): string {
  switch (mood) {
    case 'night_tracer':
      return 'grayscale(1) contrast(1.38) brightness(1.02)';
    case 'golden_dusk':
      return 'grayscale(1) contrast(1.16) brightness(0.76)';
    case 'daylight_desert':
      return 'grayscale(1) contrast(1.14) brightness(0.68)';
    default:
      return 'grayscale(1) contrast(1.18) brightness(0.82)';
  }
}

export function getFilterCssForMode(
  filterMode: TacFilterMode | 'LEGACY_FLIR' | null,
  mood: string,
): string {
  switch (filterMode) {
    case 'NVG':
      return 'grayscale(1) sepia(1) hue-rotate(78deg) saturate(3.2) contrast(1.24) brightness(0.96)';
    case 'FLIR_WHITE':
    case 'LEGACY_FLIR':
      return getFlirFilterForMood(mood);
    case 'FLIR_BLACK':
      return `${getFlirFilterForMood(mood)} invert(1)`;
    case 'BODYCAM':
      return 'contrast(1.08) saturate(0.88)';
    default:
      return '';
  }
}

const CALLOUT_SIZE_STYLE: Record<
  TacCalloutSize,
  {
    fontPx: number;
    padX: number;
    height: number;
    maxW: number;
    leftBar: number;
    cls: string;
    textCls: string;
  }
> = {
  sm: {
    fontPx: 6.5,
    padX: 5,
    height: 13,
    maxW: 108,
    leftBar: 2,
    cls: 'max-w-[108px] border-l-[2px] px-[5px] py-[2px]',
    textCls: 'text-[6.5px]',
  },
  md: {
    fontPx: 7.5,
    padX: 6,
    height: 15,
    maxW: 126,
    leftBar: 2.2,
    cls: 'max-w-[126px] border-l-[2px] px-[6px] py-[2.5px]',
    textCls: 'text-[7.5px]',
  },
  lg: {
    fontPx: 10,
    padX: 8,
    height: 20,
    maxW: 168,
    leftBar: 3,
    cls: 'max-w-[168px] border-l-[3px] px-2 py-1',
    textCls: 'text-[10px]',
  },
};

export interface ProjectedTacCallout {
  id: string;
  text: string;
  xPct: number;
  yPct: number;
  opacity: number;
  size?: TacCalloutSize;
}

export interface ProjectedTacLockOn {
  id: string;
  targetId: string;
  xPct: number;
  yPct: number;
  opacity: number;
}

export interface ProjectedTacMapMarker {
  id: string;
  team: 'blue' | 'red' | 'prop';
  xPct: number;
  yPct: number;
  pulse: number;
}

export interface TacOverlaySnapshot {
  isFlir: boolean;
  flirGun: string;
  flirFilter?: string;
  filterMode?: Exclude<TacFilterMode, 'NONE'> | null;
  filterCss?: string;
  hudAlt?: number;
  hudRng?: number;
  isMapZoom?: boolean;
  mapMarkers?: ProjectedTacMapMarker[];
  xrayActive?: boolean;
  hudStat?: EvaluatedTacHudStat | null;
  radar: EvaluatedTacRadar | null;
  lensSmear: EvaluatedTacLensSmear | null;
  voxMap: EvaluatedTacVoxMap | null;
  callouts: ProjectedTacCallout[];
  locks: ProjectedTacLockOn[];
}

export const EMPTY_TAC_OVERLAY: TacOverlaySnapshot = {
  isFlir: false,
  flirGun: '105MM',
  flirFilter: '',
  filterMode: null,
  filterCss: '',
  hudAlt: 0,
  hudRng: 0,
  isMapZoom: false,
  mapMarkers: [],
  xrayActive: false,
  hudStat: null,
  radar: null,
  lensSmear: null,
  voxMap: null,
  callouts: [],
  locks: [],
};

interface TacCutsceneOverlayProps {
  snapshot: TacOverlaySnapshot;
}

function deterministicBlipAngle(index: number, label: string): number {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) | 0;
  }
  const base = ((Math.abs(hash) % 360) * Math.PI) / 180;
  return base + index * 1.15;
}

function deterministicBlipRadius(index: number, total: number, label: string): number {
  let hash = 17;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 19 + label.charCodeAt(i)) | 0;
  }
  const spread = 0.28 + ((Math.abs(hash) % 46) / 100);
  if (total <= 1) return Math.min(0.68, spread);
  return Math.min(0.76, Math.max(0.24, spread + (index % 2 === 0 ? -0.05 : 0.08)));
}

/** Shared deterministic GMTI green-phosphor radar sweep drawer (used by live HUD & MP4 compositor). */
function drawRadarToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  radar: EvaluatedTacRadar,
): void {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  const r = size * 0.44;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, radar.opacity));

  // Disc
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4, 22, 12, 0.9)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, size * 0.01);
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
  ctx.stroke();
  ctx.clip();

  // Range rings
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.28)';
  ctx.lineWidth = Math.max(0.8, size * 0.0055);
  for (const frac of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crosshairs
  ctx.beginPath();
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();

  // Rotating phosphor sweep cone synced to t
  const sweepAng = radar.sweepAngleRad;
  const coneSpan = 0.72;
  const steps = 18;
  for (let i = 0; i < steps; i++) {
    const a0 = sweepAng - (i / steps) * coneSpan;
    const a1 = sweepAng - ((i + 1) / steps) * coneSpan;
    const alpha = (1 - i / steps) * 0.36;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a1, a0);
    ctx.closePath();
    ctx.fillStyle = `rgba(52, 211, 120, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  // Leading sweep line
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAng) * r, cy + Math.sin(sweepAng) * r);
  ctx.strokeStyle = 'rgba(134, 239, 172, 0.95)';
  ctx.lineWidth = Math.max(1.2, size * 0.0095);
  ctx.stroke();

  // Deterministic blips brightening when swept
  const fontSize = Math.max(8, size * 0.056);
  ctx.font = `bold ${fontSize.toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textBaseline = 'middle';
  const blips = radar.blips;
  for (let i = 0; i < blips.length; i++) {
    const label = blips[i];
    const ang = deterministicBlipAngle(i, label);
    const rad = deterministicBlipRadius(i, blips.length, label) * r;
    const bx = cx + Math.cos(ang) * rad;
    const by = cy + Math.sin(ang) * rad;

    const delta = ((sweepAng - ang) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const ping = Math.max(0.32, Math.exp(-delta * 1.1));

    ctx.beginPath();
    ctx.arc(bx, by, (2.6 + ping * 1.4) * (size / 160), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(187, 247, 208, ${(0.45 + ping * 0.55).toFixed(3)})`;
    ctx.fill();

    ctx.fillStyle = `rgba(134, 239, 172, ${(0.55 + ping * 0.45).toFixed(3)})`;
    const pad = size * 0.038;
    const tx = bx > cx + pad ? bx - pad : bx + pad;
    ctx.textAlign = bx > cx + pad ? 'right' : 'left';
    ctx.fillText(label.toUpperCase().slice(0, 10), tx, by);
  }

  ctx.restore();
}

/** Shared deterministic wet brown (#5c3818) + blue (#0088ff) lens smear drips (live HUD & MP4 compositor). */
function drawLensSmearToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  smear: EvaluatedTacLensSmear,
): void {
  const alpha = Math.max(0, Math.min(1, smear.opacity));
  if (alpha <= 0.01) return;
  const drip = Math.max(0, Math.min(1, smear.dripProgress));

  ctx.save();
  ctx.globalAlpha = alpha;

  const splats: ReadonlyArray<{
    x: number;
    y: number;
    rx: number;
    ry: number;
    dripLen: number;
    blue: boolean;
  }> = [
    { x: 0.24, y: 0.22, rx: 0.14, ry: 0.08, dripLen: 0.28, blue: false },
    { x: 0.62, y: 0.18, rx: 0.12, ry: 0.065, dripLen: 0.24, blue: true },
    { x: 0.44, y: 0.36, rx: 0.18, ry: 0.095, dripLen: 0.36, blue: false },
    { x: 0.76, y: 0.41, rx: 0.11, ry: 0.075, dripLen: 0.3, blue: true },
    { x: 0.18, y: 0.52, rx: 0.095, ry: 0.06, dripLen: 0.22, blue: true },
    { x: 0.56, y: 0.58, rx: 0.13, ry: 0.07, dripLen: 0.26, blue: false },
    { x: 0.35, y: 0.68, rx: 0.085, ry: 0.055, dripLen: 0.19, blue: false },
    { x: 0.68, y: 0.72, rx: 0.09, ry: 0.05, dripLen: 0.18, blue: true },
  ];

  for (let i = 0; i < splats.length; i++) {
    const s = splats[i];
    const cx = s.x * width;
    const cy = s.y * height + drip * height * 0.06;
    const rx = s.rx * width;
    const ry = s.ry * height;

    const grad = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, Math.max(rx, ry) * 1.15);
    if (s.blue) {
      grad.addColorStop(0.0, 'rgba(0, 136, 255, 0.78)');
      grad.addColorStop(0.55, 'rgba(0, 112, 224, 0.54)');
      grad.addColorStop(1.0, 'rgba(0, 96, 200, 0.0)');
    } else {
      grad.addColorStop(0.0, 'rgba(92, 56, 24, 0.88)');
      grad.addColorStop(0.55, 'rgba(72, 42, 16, 0.64)');
      grad.addColorStop(1.0, 'rgba(60, 34, 12, 0.0)');
    }

    // Main irregular wet smear blob
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (i % 2 === 0 ? 1 : -1) * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Vertical gravity drip streaks running down the glass
    const runCount = 3;
    for (let d = 0; d < runCount; d++) {
      const dx = cx + (d - 1) * rx * 0.42;
      const runLen = s.dripLen * height * (0.28 + drip * 0.72) * (d === 1 ? 1.18 : 0.72);
      const dw = Math.max(4, rx * (d === 1 ? 0.24 : 0.16));
      ctx.fillStyle = s.blue ? 'rgba(0, 136, 255, 0.58)' : 'rgba(92, 56, 24, 0.72)';
      ctx.beginPath();
      ctx.roundRect(dx - dw * 0.5, cy, dw, runLen, dw * 0.5);
      ctx.fill();

      // Wet bead tip
      ctx.beginPath();
      ctx.arc(dx, cy + runLen, dw * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tiny glossy wet highlight arc
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.25, cy - ry * 0.28, rx * 0.22, ry * 0.14, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Bake ALL Command Console overlays (FLIR reticle/telemetry, GMTI radar sweep,
 * amber-bar callout pills, opt-in LOCK brackets, and LENS_SMEAR wet splats)
 * directly onto a composite 2D canvas BEFORE MP4/WebM encoding.
 */
export function drawTacOverlaysToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: TacOverlaySnapshot,
): void {
  const {
    isFlir,
    flirGun,
    filterMode,
    hudAlt = 0,
    hudRng = 0,
    isMapZoom,
    mapMarkers = [],
    hudStat = null,
    radar,
    lensSmear,
    voxMap,
    callouts,
    locks,
  } = snapshot;
  const s = width / 360; // scale cleanly from 9:16 design base to 720x1280 or any resolution
  const isThermalHud = isFlir || filterMode === 'FLIR_WHITE' || filterMode === 'FLIR_BLACK';
  const thermalBlack = filterMode === 'FLIR_BLACK';

  // 0) Optional editorial VOX_MAP tactical route overlay
  if (voxMap && voxMap.opacity > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, voxMap.opacity));
    renderVoxAutoMap(ctx, width, height, voxMap.spec, voxMap.age, voxMap.dur);
    ctx.restore();
  }

  // 0b) NVG phosphor-green bloom, circular vignette, and subtle deterministic grain
  if (filterMode === 'NVG') {
    ctx.save();
    const nvVig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.24,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.58,
    );
    nvVig.addColorStop(0.0, 'rgba(74, 222, 128, 0.12)');
    nvVig.addColorStop(0.65, 'rgba(16, 185, 129, 0.05)');
    nvVig.addColorStop(1.0, 'rgba(0, 12, 4, 0.88)');
    ctx.fillStyle = nvVig;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(187, 247, 208, 0.08)';
    for (let i = 0; i < 90; i++) {
      const gx = (((Math.sin(i * 12.9898 + hudRng * 0.37) * 43758.5453) % 1) + 1) % 1;
      const gy = (((Math.sin(i * 78.233 + hudAlt * 0.53) * 24634.6345) % 1) + 1) % 1;
      ctx.fillRect(gx * width, gy * height, 1.8 * s, 1.8 * s);
    }
    ctx.restore();
  }

  // 0c) BODYCAM subtle edge chromatic aberration + wide soft vignette
  if (filterMode === 'BODYCAM') {
    ctx.save();
    const leftFringe = ctx.createLinearGradient(0, 0, width * 0.07, 0);
    leftFringe.addColorStop(0, 'rgba(239, 68, 68, 0.22)');
    leftFringe.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = leftFringe;
    ctx.fillRect(0, 0, width * 0.07, height);

    const rightFringe = ctx.createLinearGradient(width * 0.93, 0, width, 0);
    rightFringe.addColorStop(0, 'rgba(34, 211, 238, 0)');
    rightFringe.addColorStop(1, 'rgba(34, 211, 238, 0.22)');
    ctx.fillStyle = rightFringe;
    ctx.fillRect(width * 0.93, 0, width * 0.07, height);

    const bcVig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.36,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    bcVig.addColorStop(0, 'rgba(0,0,0,0)');
    bcVig.addColorStop(1, 'rgba(0,0,0,0.44)');
    ctx.fillStyle = bcVig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 1) FLIR / EO-IR Thermal HUD overlay (supports FLIR, FLIR_WHITE, FLIR_BLACK)
  if (isThermalHud) {
    ctx.save();
    // Vignette edge frame
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.68,
    );
    vig.addColorStop(0.0, 'rgba(0,0,0,0)');
    vig.addColorStop(1.0, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    ctx.font = `bold ${(11 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 4 * s;
    ctx.shadowOffsetY = 1 * s;

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = thermalBlack ? 'rgba(20, 20, 20, 0.92)' : 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(
      thermalBlack ? 'IR BLK / FOV NAR' : 'IR WHT / FOV NAR',
      12 * s,
      12 * s,
    );

    ctx.textAlign = 'right';
    ctx.fillText('TRK AREA', width - 12 * s, 12 * s);

    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(
      filterMode === 'FLIR_WHITE' || filterMode === 'FLIR_BLACK'
        ? `ALT ${Math.round(hudAlt)}M  RNG ${Math.round(hudRng)}M`
        : `GUN ${flirGun}`,
      12 * s,
      height - 12 * s,
    );

    // Center targeting reticle brackets + crosshair
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const rw = 96 * s;
    const br = 20 * s;
    const rx0 = (width - rw) * 0.5;
    const ry0 = (height - rw) * 0.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.beginPath();
    // TL
    ctx.moveTo(rx0, ry0 + br); ctx.lineTo(rx0, ry0); ctx.lineTo(rx0 + br, ry0);
    // TR
    ctx.moveTo(rx0 + rw - br, ry0); ctx.lineTo(rx0 + rw, ry0); ctx.lineTo(rx0 + rw, ry0 + br);
    // BL
    ctx.moveTo(rx0, ry0 + rw - br); ctx.lineTo(rx0, ry0 + rw); ctx.lineTo(rx0 + br, ry0 + rw);
    // BR
    ctx.moveTo(rx0 + rw - br, ry0 + rw); ctx.lineTo(rx0 + rw, ry0 + rw); ctx.lineTo(rx0 + rw, ry0 + rw - br);
    // Center cross
    const ch = 8 * s;
    ctx.moveTo(width * 0.5 - ch, height * 0.5); ctx.lineTo(width * 0.5 + ch, height * 0.5);
    ctx.moveTo(width * 0.5, height * 0.5 - ch); ctx.lineTo(width * 0.5, height * 0.5 + ch);
    ctx.stroke();
    ctx.restore();
  }

  // 2) GMTI Radar 2D Sweep Overlay
  if (radar) {
    const rSize = 144 * s;
    const rx = width - rSize - 10 * s;
    const ry = 54 * s;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, radar.opacity));
    const title = radar.title.toUpperCase();
    ctx.font = `bold ${(9 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const tw = ctx.measureText(title).width + 12 * s;
    const th = 16 * s;
    const tx = rx + (rSize - tw) * 0.5;
    const ty = ry - th - 4 * s;
    ctx.fillStyle = 'rgba(2, 44, 34, 0.9)';
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = Math.max(1, 1 * s);
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, th, 3 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6ee7b7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, tx + tw * 0.5, ty + th * 0.5);
    ctx.restore();

    drawRadarToCanvas(ctx, rx, ry, rSize, radar);
  }

  // 3) Amber-Bar Callout Pills
  for (let i = 0; i < callouts.length; i++) {
    const co = callouts[i];
    const sz = CALLOUT_SIZE_STYLE[co.size ?? 'md'];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, co.opacity));
    const label = co.text.toUpperCase();
    ctx.font = `800 ${(sz.fontPx * s).toFixed(1)}px ui-sans-serif, system-ui, sans-serif`;
    const padX = sz.padX * s;
    const barW = sz.leftBar * s;
    const maxW = sz.maxW * s;
    const pw = Math.min(maxW, ctx.measureText(label).width + padX * 2 + barW);
    const ph = sz.height * s;
    const px = (co.xPct / 100) * width;
    const py = (co.yPct / 100) * height - ph * 0.5;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, 1 * s);
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(px, py, barW, ph);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + barW + padX, py + ph * 0.5, pw - padX * 2 - barW);
    ctx.restore();
  }

  // 4) Opt-In Timed LOCK Corner Brackets
  for (let i = 0; i < locks.length; i++) {
    const lk = locks[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, lk.opacity));
    const bw = 64 * s;
    const br = 14 * s;
    const x0 = (lk.xPct / 100) * width - bw * 0.5;
    const y0 = (lk.yPct / 100) * height - bw * 0.5;

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.beginPath();
    ctx.moveTo(x0, y0 + br); ctx.lineTo(x0, y0); ctx.lineTo(x0 + br, y0);
    ctx.moveTo(x0 + bw - br, y0); ctx.lineTo(x0 + bw, y0); ctx.lineTo(x0 + bw, y0 + br);
    ctx.moveTo(x0, y0 + bw - br); ctx.lineTo(x0, y0 + bw); ctx.lineTo(x0 + br, y0 + bw);
    ctx.moveTo(x0 + bw - br, y0 + bw); ctx.lineTo(x0 + bw, y0 + bw); ctx.lineTo(x0 + bw, y0 + bw - br);
    ctx.stroke();

    const lbl = `LOCK ${lk.targetId.toUpperCase()}`;
    ctx.font = `bold ${(9 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const lw = ctx.measureText(lbl).width + 8 * s;
    const lh = 14 * s;
    const lx = x0 + (bw - lw) * 0.5;
    const ly = y0 - lh - 4 * s;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = Math.max(1, 1 * s);
    ctx.strokeRect(lx, ly, lw, lh);
    ctx.fillStyle = '#fcd34d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, lx + lw * 0.5, ly + lh * 0.5);
    ctx.restore();
  }

  // 4b) Pulsing Blue/Red MAP_ZOOM Tactical Markers
  if (isMapZoom && mapMarkers.length > 0) {
    for (let i = 0; i < mapMarkers.length; i++) {
      const mk = mapMarkers[i];
      const mx = (mk.xPct / 100) * width;
      const my = (mk.yPct / 100) * height;
      const color = mk.team === 'red' ? '#ef4444' : mk.team === 'blue' ? '#38bdf8' : '#cbd5e1';
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35 + (1 - mk.pulse) * 0.45;
      ctx.lineWidth = Math.max(1.2, 1.5 * s);
      ctx.beginPath();
      ctx.arc(mx, my, (6 + mk.pulse * 12) * s, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.96;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 4.2 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `bold ${(8.5 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(mk.id.toUpperCase(), mx + 8 * s, my);
      ctx.restore();
    }
  }

  // 4c) Compact HUD_STAT Live Counter Badge (top-left 9:16 safe zone)
  if (hudStat) {
    const valStr = `${hudStat.prefix}${Math.round(hudStat.displayValue).toLocaleString()}${hudStat.suffix}`;
    const bx = Math.round(width * 0.055);
    const by = Math.round(height * 0.095);
    const padX = Math.max(8, 9 * s);
    const padY = Math.max(5, 5.5 * s);
    ctx.save();
    ctx.font = `bold ${(7.5 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const lblW = ctx.measureText(hudStat.label.toUpperCase()).width;
    ctx.font = `bold ${(14 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const valW = ctx.measureText(valStr).width;
    const bw = Math.max(lblW, valW) + padX * 2 + 4 * s;
    const bh = 27 * s + padY * 1.4;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, by, Math.max(2, 3 * s), bh);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = Math.max(1, s);
    ctx.strokeRect(bx, by, bw, bh);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `bold ${(7.5 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(hudStat.label.toUpperCase(), bx + padX + 3 * s, by + padY);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${(14 * s).toFixed(1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(valStr, bx + padX + 3 * s, by + padY + 10.5 * s);
    ctx.restore();
  }

  // 5) Dripping brown + blue wet LENS_SMEAR splatters
  if (lensSmear) {
    drawLensSmearToCanvas(ctx, width, height, lensSmear);
  }
}

export const TacCutsceneOverlay: React.FC<TacCutsceneOverlayProps> = ({ snapshot }) => {
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const smearCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const voxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const {
    isFlir,
    flirGun,
    filterMode,
    hudAlt = 0,
    hudRng = 0,
    isMapZoom,
    mapMarkers = [],
    hudStat = null,
    radar,
    lensSmear,
    voxMap,
    callouts,
    locks,
  } = snapshot;
  const isThermalHud = isFlir || filterMode === 'FLIR_WHITE' || filterMode === 'FLIR_BLACK';
  const thermalBlack = filterMode === 'FLIR_BLACK';

  // Live GMTI radar canvas
  useEffect(() => {
    const canvas = radarCanvasRef.current;
    if (!canvas || !radar) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 160;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawRadarToCanvas(ctx, 0, 0, size, radar);
  }, [radar]);

  // Live dripping brown + blue LENS_SMEAR canvas
  useEffect(() => {
    const canvas = smearCanvasRef.current;
    if (!canvas || !lensSmear) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 360;
    const h = 640;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    drawLensSmearToCanvas(ctx, w, h, lensSmear);
  }, [lensSmear]);

  // Live VOX_MAP editorial route canvas
  useEffect(() => {
    const canvas = voxCanvasRef.current;
    if (!canvas || !voxMap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 360;
    const h = 640;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    renderVoxAutoMap(ctx, w, h, voxMap.spec, voxMap.age, voxMap.dur);
  }, [voxMap]);

  if (
    !isThermalHud &&
    filterMode !== 'NVG' &&
    filterMode !== 'BODYCAM' &&
    !(isMapZoom && mapMarkers.length > 0) &&
    !radar &&
    !lensSmear &&
    !voxMap &&
    callouts.length === 0 &&
    locks.length === 0
  ) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* 0) Optional editorial VOX_MAP tactical route overlay */}
      {voxMap && (
        <canvas
          ref={voxCanvasRef}
          className="absolute inset-0 w-full h-full"
          style={{ opacity: voxMap.opacity }}
        />
      )}
      {/* 0b) NVG phosphor-green bloom & circular vignette */}
      {filterMode === 'NVG' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(74,222,128,0.12) 0%, rgba(16,185,129,0.06) 55%, rgba(0,12,4,0.88) 100%)',
          }}
        />
      )}
      {/* 0c) BODYCAM subtle edge chromatic aberration + wide soft vignette */}
      {filterMode === 'BODYCAM' && (
        <div
          className="absolute inset-0"
          style={{
            boxShadow:
              'inset 14px 0 22px rgba(239,68,68,0.18), inset -14px 0 22px rgba(34,211,238,0.18), inset 0 0 64px rgba(0,0,0,0.45)',
          }}
        />
      )}
      {/* 1) FLIR / EO-IR Thermal HUD Overlay */}
      {isThermalHud && (
        <div
          className={`absolute inset-0 font-mono select-none ${
            thermalBlack ? 'text-slate-900/90' : 'text-white/90'
          }`}
        >
          <div className="absolute inset-0 shadow-[inset_0_0_52px_rgba(0,0,0,0.65)]" />
          <div className="absolute top-3 left-3 text-[11px] font-bold tracking-widest drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {thermalBlack ? 'IR BLK / FOV NAR' : 'IR WHT / FOV NAR'}
          </div>
          <div className="absolute top-3 right-3 text-[11px] font-bold tracking-widest drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            TRK AREA
          </div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24">
            <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/90" />
            <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/90" />
            <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/90" />
            <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/90" />
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-[1.5px] bg-white/85" />
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-4 w-[1.5px] bg-white/85" />
          </div>
          <div className="absolute bottom-3 left-3 text-[11px] font-bold tracking-widest drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {filterMode === 'FLIR_WHITE' || filterMode === 'FLIR_BLACK'
              ? `ALT ${Math.round(hudAlt)}M  RNG ${Math.round(hudRng)}M`
              : `GUN ${flirGun}`}
          </div>
        </div>
      )}

      {/* 2) GMTI Radar 2D Sweep Overlay */}
      {radar && (
        <div
          className="absolute top-10 right-2.5 flex flex-col items-center gap-1"
          style={{ opacity: radar.opacity }}
        >
          <span className="rounded bg-emerald-950/90 border border-emerald-400/50 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-emerald-300 uppercase">
            {radar.title}
          </span>
          <canvas
            ref={radarCanvasRef}
            className="w-[144px] h-[144px] drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]"
          />
        </div>
      )}

      {/* 3) Amber-Bar Callout Pill System */}
      {callouts.map((co) => {
        const sz = CALLOUT_SIZE_STYLE[co.size ?? 'md'];
        return (
          <div
            key={co.id}
            className={`absolute -translate-y-1/2 bg-slate-950/85 border border-white/15 border-l-[#f5b82e] shadow-lg ${sz.cls}`}
            style={{
              left: `${co.xPct.toFixed(1)}%`,
              top: `${co.yPct.toFixed(1)}%`,
              opacity: co.opacity,
            }}
          >
            <span className={`block truncate font-sans font-extrabold tracking-wider text-white uppercase leading-tight ${sz.textCls}`}>
              {co.text}
            </span>
          </div>
        );
      })}

      {/* 4) Opt-In Timed LOCK Reticle */}
      {locks.map((lk) => (
        <div
          key={lk.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-16 h-16 font-mono select-none"
          style={{
            left: `${lk.xPct.toFixed(1)}%`,
            top: `${lk.yPct.toFixed(1)}%`,
            opacity: lk.opacity,
          }}
        >
          <span className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-amber-400" />
          <span className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-amber-400" />
          <span className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-amber-400" />
          <span className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-amber-400" />
          <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-950/85 border border-amber-400/70 px-1 py-0.5 text-[9px] font-bold tracking-widest text-amber-300 uppercase leading-none">
            LOCK {lk.targetId}
          </span>
        </div>
      ))}

      {/* 4b) Pulsing Blue/Red MAP_ZOOM Tactical Markers */}
      {isMapZoom &&
        mapMarkers.map((mk) => {
          const isRed = mk.team === 'red';
          const isBlue = mk.team === 'blue';
          const dotCls = isRed
            ? 'bg-red-500 border-red-200'
            : isBlue
              ? 'bg-sky-400 border-sky-100'
              : 'bg-slate-300 border-white';
          return (
            <div
              key={mk.id}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 select-none"
              style={{ left: `${mk.xPct.toFixed(1)}%`, top: `${mk.yPct.toFixed(1)}%` }}
            >
              <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                <span
                  className={`absolute inline-flex rounded-full border ${dotCls}`}
                  style={{
                    width: `${(10 + mk.pulse * 14).toFixed(1)}px`,
                    height: `${(10 + mk.pulse * 14).toFixed(1)}px`,
                    opacity: Math.max(0, 0.75 - mk.pulse * 0.7),
                  }}
                />
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full border ${dotCls}`} />
              </span>
              <span className="px-1 py-0.5 rounded bg-slate-950/80 font-mono text-[8.5px] font-bold text-slate-100 uppercase leading-none">
                {mk.id}
              </span>
            </div>
          );
        })}

      {/* 4c) Compact HUD_STAT Live Counter Badge (9:16 top-left safe zone) */}
      {hudStat && (
        <div
          className="absolute left-[5.5%] top-[9.5%] border-l-[3px] border-sky-400 bg-slate-950/85 border border-sky-400/40 px-2.5 py-1.5 font-mono shadow-lg select-none"
        >
          <div className="text-[7.5px] font-bold tracking-widest text-slate-400 uppercase leading-none">
            {hudStat.label}
          </div>
          <div className="mt-0.5 text-[15px] font-bold text-slate-50 tabular-nums leading-none">
            {`${hudStat.prefix}${Math.round(hudStat.displayValue).toLocaleString()}${hudStat.suffix}`}
          </div>
        </div>
      )}

      {/* 5) Wet brown + blue LENS_SMEAR glass splatters */}
      {lensSmear && (
        <canvas ref={smearCanvasRef} className="absolute inset-0 w-full h-full" />
      )}
    </div>
  );
};

export default TacCutsceneOverlay;
