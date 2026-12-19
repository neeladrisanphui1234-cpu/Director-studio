import {
  geoGraticule,
  geoInterpolate,
  geoMercator,
  geoPath,
  type GeoPermissibleObjects,
} from 'd3-geo';
import { feature } from 'topojson-client';
import worldAtlas50m from 'world-atlas/countries-50m.json';

export interface VoxMapCountrySpec {
  name: string;
  color?: string;
  highlight?: boolean;
}

export interface VoxMapRouteSpec {
  from: [number, number]; // [lon, lat]
  to: [number, number]; // [lon, lat]
  label?: string;
  color?: string;
  dashed?: boolean;
  showFromSec?: number;
}

export interface VoxMapSpec {
  countries: VoxMapCountrySpec[];
  routes: VoxMapRouteSpec[];
  center?: [number, number]; // [lon, lat]
  zoom?: number;
  title?: string;
  subtitle?: string;
}

interface AtlasFeature {
  type: 'Feature';
  id?: string | number;
  properties?: { name?: string };
  geometry: unknown;
}

interface AtlasFeatureCollection {
  type: 'FeatureCollection';
  features: AtlasFeature[];
}

const OCEAN_HEX = '#0a1520';
const INK_HEX = '#0b1117';
const NEIGHBOR_FILL = '#162433';
const NEIGHBOR_STROKE = '#263a4f';
const HIGHLIGHT_DEFAULT = '#f5b041';
const SECONDARY_HIGHLIGHT = '#38bdf8';
const ROUTE_DEFAULT = '#ef4444';

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'united states of america',
  us: 'united states of america',
  'united states': 'united states of america',
  america: 'united states of america',
  uk: 'united kingdom',
  britain: 'united kingdom',
  'great britain': 'united kingdom',
  england: 'united kingdom',
  russia: 'russia',
  'russian federation': 'russia',
  uae: 'united arab emirates',
  'south korea': 'south korea',
  'republic of korea': 'south korea',
  rok: 'south korea',
  'north korea': 'north korea',
  dprk: 'north korea',
  iran: 'iran',
  'islamic republic of iran': 'iran',
  syria: 'syria',
  vietnam: 'vietnam',
  'viet nam': 'vietnam',
  taiwan: 'taiwan',
  laos: 'laos',
  venezuela: 'venezuela',
  bolivia: 'bolivia',
  tanzania: 'tanzania',
  moldova: 'moldova',
  brunei: 'brunei',
  czechia: 'czechia',
  'czech republic': 'czechia',
  turkey: 'turkey',
  turkiye: 'turkey',
  'türkiye': 'turkey',
  'dr congo': 'dem. rep. congo',
  drc: 'dem. rep. congo',
  'bosnia': 'bosnia and herz.',
  'central african republic': 'central african rep.',
  'south sudan': 's. sudan',
  'dominican republic': 'dominican rep.',
};

let cachedCountriesFC: AtlasFeatureCollection | null = null;
let cachedByName: Map<string, AtlasFeature> | null = null;
let cachedGraticule: GeoPermissibleObjects | null = null;

function getCountriesData(): { fc: AtlasFeatureCollection; byName: Map<string, AtlasFeature>; graticule: GeoPermissibleObjects } {
  if (cachedCountriesFC && cachedByName && cachedGraticule) {
    return { fc: cachedCountriesFC, byName: cachedByName, graticule: cachedGraticule };
  }
  const atlasObj = worldAtlas50m as unknown as {
    objects: { countries: Parameters<typeof feature>[1] };
  };
  const fc = feature(
    worldAtlas50m as unknown as Parameters<typeof feature>[0],
    atlasObj.objects.countries,
  ) as unknown as AtlasFeatureCollection;

  const byName = new Map<string, AtlasFeature>();
  for (const f of fc.features) {
    const rawName = String(f.properties?.name ?? '').trim().toLowerCase();
    if (rawName) byName.set(rawName, f);
  }
  const graticule = geoGraticule().step([15, 15])();
  cachedCountriesFC = fc;
  cachedByName = byName;
  cachedGraticule = graticule;
  return { fc, byName, graticule };
}

function normalizeCountryKey(name: string): string {
  const cleaned = name.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return COUNTRY_ALIASES[cleaned] ?? cleaned;
}

function findCountryFeature(name: string, byName: Map<string, AtlasFeature>, all: AtlasFeature[]): AtlasFeature | null {
  const norm = normalizeCountryKey(name);
  const exact = byName.get(norm);
  if (exact) return exact;
  for (const f of all) {
    const fn = String(f.properties?.name ?? '').trim().toLowerCase();
    if (!fn) continue;
    if (fn === norm || fn.includes(norm) || (norm.length >= 4 && norm.includes(fn))) {
      return f;
    }
  }
  return null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth01(v: number): number {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
}

function easeOutBack(v: number): number {
  const x = clamp01(v);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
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
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.trim().replace('#', '');
  if (h.length === 3) {
    const r = parseInt(h[0] + h[0], 16);
    const g = parseInt(h[1] + h[1], 16);
    const b = parseInt(h[2] + h[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (h.length >= 6) {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(245, 176, 65, ${alpha})`;
}

/**
 * Default Vox auto map spec used when VOX_AUTO_MAP is invoked without an explicit manifest spec.
 */
export function buildDefaultVoxMapSpec(origin = 'India', destination = 'Pakistan'): VoxMapSpec {
  return {
    title: 'STRATEGIC CORRIDOR',
    subtitle: `${origin.toUpperCase()} → ${destination.toUpperCase()}`,
    countries: [
      { name: origin, color: '#38bdf8', highlight: true },
      { name: destination, color: '#ef4444', highlight: true },
    ],
    routes: [
      {
        from: [72.8777, 19.076],
        to: [67.0011, 24.8607],
        label: 'ARABIAN SEA VECTOR',
        color: '#f5b041',
        dashed: true,
        showFromSec: 0.25,
      },
    ],
    center: [69.5, 22.8],
    zoom: 1.0,
  };
}

/**
 * Pure f(t) native Natural Earth 50m multi-country Vox-style animated map renderer.
 * Draws crisp naval-slate ocean (#0a1520), subtle lat/lon graticule, muted neighbors,
 * bold highlighted countries with cel-ink (#0b1117) stroke, animated curved great-circle
 * dashed arcs, pulsing endpoint rings, and Shorts safe-zone clamped route labels.
 */
export function renderVoxAutoMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: VoxMapSpec,
  localT: number,
  duration = 5.0,
): void {
  if (width <= 0 || height <= 0) return;

  const { fc, byName, graticule } = getCountriesData();
  const s = Math.max(0.5, Math.min(2.4, Math.min(width, height) / 600));
  const t = Math.max(0, localT);
  const dur = Math.max(1.0, duration);
  const u = clamp01(t / dur);

  // Shorts safe zone vertical margins: top 10%, bottom 22%
  const safeTop = height * 0.1;
  const safeBottom = height * 0.78;
  const safeH = Math.max(100, safeBottom - safeTop);
  const safeLeft = width * 0.06;
  const safeRight = width * 0.94;
  const safeW = Math.max(100, safeRight - safeLeft);

  // Resolve requested country features
  const resolvedCountries: Array<{ spec: VoxMapCountrySpec; feature: AtlasFeature }> = [];
  const highlightedIds = new Set<AtlasFeature>();
  for (const cSpec of spec.countries ?? []) {
    const feat = findCountryFeature(cSpec.name, byName, fc.features);
    if (feat) {
      resolvedCountries.push({ spec: cSpec, feature: feat });
      highlightedIds.add(feat);
    }
  }

  // Build framing geometry (highlighted countries + route endpoints)
  const focusFeatures: unknown[] = resolvedCountries
    .filter((rc) => rc.spec.highlight !== false)
    .map((rc) => rc.feature);
  const routeCoords: Array<[number, number]> = [];
  for (const r of spec.routes ?? []) {
    if (Array.isArray(r.from) && r.from.length >= 2) routeCoords.push([r.from[0], r.from[1]]);
    if (Array.isArray(r.to) && r.to.length >= 2) routeCoords.push([r.to[0], r.to[1]]);
  }
  if (routeCoords.length > 0) {
    focusFeatures.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiPoint',
        coordinates: routeCoords,
      },
    });
  }

  const zoomMult = Math.max(0.45, Math.min(4.0, spec.zoom ?? 1.0));
  const subtlePush = 1.0 + smooth01(u) * 0.065; // Gentle Vox documentary push-in

  const projection = geoMercator();
  if (spec.center && Array.isArray(spec.center) && spec.center.length >= 2) {
    const baseScale = Math.min(safeW, safeH) * 1.45;
    projection
      .center([spec.center[0], spec.center[1]])
      .scale(baseScale * zoomMult * subtlePush)
      .translate([width * 0.5, safeTop + safeH * 0.52]);
  } else if (focusFeatures.length > 0) {
    const fitCol: GeoPermissibleObjects = {
      type: 'FeatureCollection',
      features: focusFeatures as Array<{ type: 'Feature'; properties: null; geometry: never }>,
    };
    const padX = safeW * 0.14;
    const padY = safeH * 0.18;
    projection.fitExtent(
      [
        [safeLeft + padX, safeTop + padY],
        [safeRight - padX, safeBottom - padY],
      ],
      fitCol,
    );
    const fittedScale = Math.min(Math.max(projection.scale(), Math.min(width, height) * 0.25), Math.min(width, height) * 6.5);
    const fittedCenter = projection.translate();
    projection
      .scale(fittedScale * zoomMult * subtlePush)
      .translate([fittedCenter[0], fittedCenter[1]]);
  } else {
    projection
      .center([45, 25])
      .scale(Math.min(width, height) * 0.9 * zoomMult * subtlePush)
      .translate([width * 0.5, safeTop + safeH * 0.52]);
  }

  const path = geoPath(projection, ctx);

  ctx.save();
  try {
    // 1. Dark naval-slate ocean (#0a1520) with subtle radial depth gradient
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      safeTop + safeH * 0.48,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
    );
    bgGrad.addColorStop(0, '#0f2131');
    bgGrad.addColorStop(0.62, OCEAN_HEX);
    bgGrad.addColorStop(1, '#060d14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Subtle lat/lon graticule
    ctx.beginPath();
    path(graticule);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1.0 * s;
    ctx.stroke();

    // 3. Muted neighbor countries (Natural Earth 50m)
    ctx.beginPath();
    for (const f of fc.features) {
      if (highlightedIds.has(f)) continue;
      path(f as unknown as GeoPermissibleObjects);
    }
    ctx.fillStyle = NEIGHBOR_FILL;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.1 * s;
    ctx.strokeStyle = NEIGHBOR_STROKE;
    ctx.stroke();

    // 4. Bold highlighted target/origin countries with cel-ink #0b1117 stroke & lifted cutout shadow
    const popK = easeOutBack(Math.min(1, t / 0.55));
    for (let i = 0; i < resolvedCountries.length; i++) {
      const { spec: cSpec, feature: feat } = resolvedCountries[i];
      const isHighlighted = cSpec.highlight !== false;
      const baseColor = cSpec.color ?? (i === 0 ? SECONDARY_HIGHLIGHT : i === 1 ? ROUTE_DEFAULT : HIGHLIGHT_DEFAULT);

      if (isHighlighted) {
        // Drop shadow cutout underneath lifted nation
        ctx.save();
        ctx.translate(4.5 * s * Math.min(1, popK), 6.5 * s * Math.min(1, popK));
        ctx.beginPath();
        path(feat as unknown as GeoPermissibleObjects);
        ctx.fillStyle = 'rgba(3, 7, 12, 0.72)';
        ctx.fill();
        ctx.restore();
      }

      // Main nation fill
      ctx.save();
      ctx.beginPath();
      path(feat as unknown as GeoPermissibleObjects);
      ctx.fillStyle = isHighlighted ? hexToRgba(baseColor, 0.78) : hexToRgba(baseColor, 0.32);
      ctx.fill();

      // Subtle Vox diagonal editorial hatch inside highlighted country
      if (isHighlighted) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 2.0 * s;
        const step = 13 * s;
        for (let hx = -height; hx < width + height; hx += step) {
          ctx.beginPath();
          ctx.moveTo(hx, 0);
          ctx.lineTo(hx + height * 0.45, height);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Crisp cel-ink #0b1117 outer edge stroke + thin accent rim
      ctx.lineJoin = 'round';
      ctx.lineWidth = (isHighlighted ? 3.2 : 1.8) * s;
      ctx.strokeStyle = INK_HEX;
      ctx.stroke();

      if (isHighlighted) {
        ctx.lineWidth = 1.4 * s;
        ctx.strokeStyle = hexToRgba(baseColor, 0.95);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Curved great-circle dashed routes + pulsing endpoint rings + Shorts-safe route labels
    const routes = spec.routes ?? [];
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i];
      const startSec = r.showFromSec ?? i * 0.3;
      const routeAge = t - startSec;
      if (routeAge < 0) continue;

      const drawDur = Math.max(0.85, Math.min(2.2, dur * 0.46));
      const progress = smooth01(routeAge / drawDur);
      const col = r.color ?? (i % 2 === 0 ? HIGHLIGHT_DEFAULT : ROUTE_DEFAULT);
      const useDash = r.dashed !== false;

      const fromXY = projection(r.from);
      const toXY = projection(r.to);
      if (!fromXY || !toXY) continue;

      const interp = geoInterpolate(r.from, r.to);
      const chordPx = Math.hypot(toXY[0] - fromXY[0], toXY[1] - fromXY[1]);
      const liftAmp = Math.min(height * 0.14, Math.max(24 * s, chordPx * 0.24));

      const segs = 44;
      const pts: Array<[number, number]> = [];
      for (let k = 0; k <= segs; k++) {
        const f = (k / segs) * progress;
        const lonLat = interp(f);
        const xy = projection(lonLat);
        if (!xy) continue;
        const lift = Math.sin(f * Math.PI) * liftAmp;
        pts.push([xy[0], xy[1] - lift]);
      }

      if (pts.length >= 2) {
        // Ink casing under arc
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (useDash) {
          ctx.setLineDash([12 * s, 8 * s]);
          ctx.lineDashOffset = -t * 42 * s;
        }
        ctx.strokeStyle = INK_HEX;
        ctx.lineWidth = 5.4 * s;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.stroke();

        // Bright colored arc core
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.8 * s;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.stroke();
        ctx.restore();

        // Traveling arrow / pip at active tip
        const head = pts[pts.length - 1];
        const prev = pts[Math.max(0, pts.length - 3)];
        const ang = Math.atan2(head[1] - prev[1], head[0] - prev[0]);
        ctx.save();
        ctx.translate(head[0], head[1]);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(9 * s, 0);
        ctx.lineTo(-6 * s, -5.5 * s);
        ctx.lineTo(-3 * s, 0);
        ctx.lineTo(-6 * s, 5.5 * s);
        ctx.closePath();
        ctx.fillStyle = '#fefce8';
        ctx.fill();
        ctx.lineWidth = 2 * s;
        ctx.strokeStyle = INK_HEX;
        ctx.stroke();
        ctx.restore();
      }

      // Pulsing origin & destination rings synced purely to f(t)
      const endpoints: Array<{ xy: [number, number]; isTarget: boolean }> = [
        { xy: fromXY, isTarget: false },
        ...(progress > 0.12 ? [{ xy: toXY, isTarget: true }] : []),
      ];
      for (const ep of endpoints) {
        const ringColor = ep.isTarget ? ROUTE_DEFAULT : col;
        for (let ri = 0; ri < 2; ri++) {
          const p = (t * 0.95 + ri * 0.5 + i * 0.2) % 1;
          ctx.beginPath();
          ctx.arc(ep.xy[0], ep.xy[1], (7 + p * 26) * s, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(ringColor, (1 - p) * (ep.isTarget ? 0.9 : 0.7));
          ctx.lineWidth = 2.2 * s;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(ep.xy[0], ep.xy[1], 5.8 * s, 0, Math.PI * 2);
        ctx.fillStyle = ringColor;
        ctx.fill();
        ctx.lineWidth = 2.4 * s;
        ctx.strokeStyle = INK_HEX;
        ctx.stroke();
      }

      // Optional route label pill clamped strictly inside Shorts safe zone
      if (r.label && progress > 0.35) {
        const labelAlpha = smooth01((progress - 0.35) / 0.28);
        const midLonLat = interp(0.5);
        const midXY = projection(midLonLat) ?? [
          (fromXY[0] + toXY[0]) * 0.5,
          (fromXY[1] + toXY[1]) * 0.5,
        ];
        const fontSize = Math.round(12 * s);
        ctx.save();
        ctx.globalAlpha = labelAlpha;
        ctx.font = `800 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const text = r.label.trim().toUpperCase();
        const tw = ctx.measureText(text).width;
        const pw = tw + 18 * s;
        const ph = 24 * s;
        const px = Math.max(safeLeft, Math.min(safeRight - pw, midXY[0] - pw * 0.5));
        const py = Math.max(safeTop + 8 * s, Math.min(safeBottom - ph - 8 * s, midXY[1] - liftAmp - ph * 0.85));

        drawRoundedRect(ctx, px, py, pw, ph, 5 * s);
        ctx.fillStyle = 'rgba(11, 17, 23, 0.92)';
        ctx.fill();
        ctx.lineWidth = 2.2 * s;
        ctx.strokeStyle = col;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, px + pw * 0.5, py + ph * 0.5 + 0.5 * s);
        ctx.restore();
      }
    }

    // 6. Optional title / subtitle banner inside top Shorts safe zone (top 10%..20%)
    if ((spec.title && spec.title.trim()) || (spec.subtitle && spec.subtitle.trim())) {
      const enter = smooth01(t / 0.35);
      const tx = safeLeft;
      const ty = safeTop + 6 * s;
      const titleText = spec.title?.trim().toUpperCase() ?? '';
      const subText = spec.subtitle?.trim().toUpperCase() ?? '';
      const titleSize = Math.round(16 * s);
      const subSize = Math.round(10.5 * s);

      ctx.font = `900 ${titleSize}px ui-sans-serif, system-ui, sans-serif`;
      const wTitle = titleText ? ctx.measureText(titleText).width : 0;
      ctx.font = `700 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const wSub = subText ? ctx.measureText(subText).width : 0;

      const cardW = Math.min(safeW, Math.max(wTitle, wSub) + 28 * s);
      const cardH = (titleText && subText ? 46 : 30) * s;

      ctx.save();
      ctx.globalAlpha = enter;
      ctx.fillStyle = INK_HEX;
      ctx.fillRect(tx + 3.5 * s, ty + 3.5 * s, cardW, cardH);

      drawRoundedRect(ctx, tx, ty, cardW, cardH, 4 * s);
      ctx.fillStyle = 'rgba(11, 17, 23, 0.94)';
      ctx.fill();
      ctx.lineWidth = 2.5 * s;
      ctx.strokeStyle = HIGHLIGHT_DEFAULT;
      ctx.stroke();

      ctx.fillStyle = HIGHLIGHT_DEFAULT;
      ctx.fillRect(tx + 2 * s, ty + 2 * s, 4 * s, cardH - 4 * s);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      if (titleText) {
        ctx.font = `900 ${titleSize}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(titleText, tx + 13 * s, ty + (subText ? 16.5 * s : cardH * 0.5 + 0.5 * s), cardW - 22 * s);
      }
      if (subText) {
        ctx.font = `700 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(subText, tx + 13 * s, ty + (titleText ? 34.5 * s : cardH * 0.5 + 0.5 * s), cardW - 22 * s);
      }
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }
}
