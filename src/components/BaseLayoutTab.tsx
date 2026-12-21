import React, { useMemo, useRef, useState } from 'react';
import { resolveRealWorldSizeSpec } from '../sim/glbHeroLoader';
import { isAirborneAssetName } from '../sim/tacDslCompiler';

export type CardinalDir = 'N' | 'E' | 'S' | 'W';
export type StampBrushAsset = 'chain_link_fence' | 'concrete_t_wall';

const STAMP_BRUSH_META: Record<
  StampBrushAsset,
  { label: string; prefix: string; spacingM: number; lengthM: number; widthM: number }
> = {
  chain_link_fence: {
    label: 'Chain Fence (4.0m)',
    prefix: 'FNC',
    spacingM: 4.0,
    lengthM: 4.0,
    widthM: 0.6,
  },
  concrete_t_wall: {
    label: 'T-Wall (3.5m)',
    prefix: 'TW',
    spacingM: 3.5,
    lengthM: 3.5,
    widthM: 1.0,
  },
};

export interface LayoutNode {
  key: string;
  kind: 'spawn' | 'fly_to' | 'stamped';
  lineIdx: number;
  actorId: string;
  asset: string;
  team: 'blue' | 'red' | 'prop';
  label: string;
  x: number;
  y: number;
  z: number;
  dir: CardinalDir;
  /** Real-world footprint along facing axis (length) and perpendicular axis (width) in meters */
  lengthM: number;
  widthM: number;
}

const DIR_ORDER: readonly CardinalDir[] = ['E', 'S', 'W', 'N'];

function normalizeCardinal(raw: string | undefined): CardinalDir {
  const up = (raw ?? 'E').trim().toUpperCase();
  if (up.startsWith('N')) return 'N';
  if (up.startsWith('S')) return 'S';
  if (up.startsWith('W')) return 'W';
  return 'E';
}

function getDefenseRangeSpec(actorId: string, asset: string): { radiusM: number; color: string; tag: string } | null {
  const combined = `${actorId} ${asset}`.toLowerCase();
  if (/\bs400\b|s-400/.test(combined)) {
    return { radiusM: 32, color: '#38bdf8', tag: '32m SAM' };
  }
  if (/\bpat1\b|patriot/.test(combined)) {
    return { radiusM: 26, color: '#60a5fa', tag: '26m SAM' };
  }
  if (/\bciws\d*\b|phalanx/.test(combined)) {
    return { radiusM: 14, color: '#f59e0b', tag: '14m CIWS' };
  }
  if (/\brad1\b|radar|satcom/.test(combined)) {
    return { radiusM: 28, color: '#34d399', tag: '28m RADAR' };
  }
  if (/watchtower_steel|watchtower/.test(combined)) {
    return { radiusM: 18, color: '#94a3b8', tag: '18m LOS' };
  }
  return null;
}

function estimateFootprintM(asset: string): { lengthM: number; widthM: number } {
  const lc = asset.toLowerCase();
  if (lc.includes('chain_link_fence')) return { lengthM: 4.0, widthM: 0.6 };
  if (lc.includes('concrete_t_wall')) return { lengthM: 3.5, widthM: 1.0 };
  const spec = resolveRealWorldSizeSpec(asset);
  const size = spec.sizeM;

  if (/infantry|soldier|rifleman|trooper|counter_terrorist|terrorist|\bct\b|opfor/.test(lc)) {
    return { lengthM: 1.2, widthM: 1.2 };
  }
  if (/watchtower|tower/.test(lc)) {
    return { lengthM: 4.2, widthM: 4.2 };
  }
  if (/radome|satcom/.test(lc)) {
    return { lengthM: 6.0, widthM: 6.0 };
  }
  if (/shelter|hangar/.test(lc)) {
    return { lengthM: size, widthM: Number((size * 0.68).toFixed(1)) };
  }
  if (/ciws|phalanx/.test(lc)) {
    return { lengthM: 3.4, widthM: 3.2 };
  }
  if (/s400|s-400|patriot|himars/.test(lc)) {
    return { lengthM: size, widthM: Number((size * 0.28).toFixed(1)) };
  }
  if (/t90|t-90|abrams|leopard|sherman|tank|mbt/.test(lc)) {
    return { lengthM: size, widthM: Number((size * 0.4).toFixed(1)) };
  }
  if (/bradley|bmp|ifv|apc|radar|soc|command_van/.test(lc)) {
    return { lengthM: size, widthM: Number((size * 0.42).toFixed(1)) };
  }
  if (/frigate|ship|vessel|destroyer|sub/.test(lc)) {
    return { lengthM: Math.max(8, size), widthM: Math.max(2.6, Number((size * 0.22).toFixed(1))) };
  }
  if (/f16|f-16|su27|su-27|f22|f35|mig|jet|ac130|c130|biplane/.test(lc)) {
    return { lengthM: size, widthM: Number((size * 0.68).toFixed(1)) };
  }
  if (spec.axis === 'height') {
    const base = Math.max(2.0, Math.min(8.0, size * 0.48));
    return { lengthM: Number(base.toFixed(1)), widthM: Number(base.toFixed(1)) };
  }
  return { lengthM: Math.max(2.0, size), widthM: Math.max(2.0, Number((size * 0.48).toFixed(1))) };
}

function getWorldAabb(node: LayoutNode): { minX: number; maxX: number; minZ: number; maxZ: number } {
  // E/W runs along X; N/S runs along Z
  const halfX = node.dir === 'E' || node.dir === 'W' ? node.lengthM * 0.5 : node.widthM * 0.5;
  const halfZ = node.dir === 'E' || node.dir === 'W' ? node.widthM * 0.5 : node.lengthM * 0.5;
  return {
    minX: node.x - halfX,
    maxX: node.x + halfX,
    minZ: node.z - halfZ,
    maxZ: node.z + halfZ,
  };
}

function aabbsOverlap(
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean {
  return a.minX < b.maxX - 0.05 && a.maxX > b.minX + 0.05 && a.minZ < b.maxZ - 0.05 && a.maxZ > b.minZ + 0.05;
}

function parseVec3Simple(token: string): { x: number; y: number; z: number } | null {
  const parts = token.replace(/[()[\]]/g, '').trim().split(',').map((s) => Number(s.trim()));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return { x: parts[0], y: parts[1], z: parts[2] };
}

function snapHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

function fmtCoord(v: number): string {
  const s = snapHalf(v);
  return Number.isInteger(s) ? String(s) : s.toFixed(1);
}

function buildLineStampSegments(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  brush: StampBrushAsset,
  existingIds: Set<string>,
): LayoutNode[] {
  const meta = STAMP_BRUSH_META[brush];
  const dx = bx - ax;
  const dz = bz - az;
  const totalDist = Math.hypot(dx, dz);
  if (totalDist < 0.8) return [];
  const count = Math.max(1, Math.floor(totalDist / meta.spacingM) + 1);
  const ux = dx / totalDist;
  const uz = dz / totalDist;
  // Choose closest cardinal alignment along segment line
  const dir: CardinalDir =
    Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'E' : 'W') : dz >= 0 ? 'S' : 'N';

  const result: LayoutNode[] = [];
  let seq = 1;
  for (let i = 0; i < count; i++) {
    const dist = i * meta.spacingM;
    const x = snapHalf(ax + ux * dist);
    const z = snapHalf(az + uz * dist);
    let actorId = `${meta.prefix}${seq}`;
    while (existingIds.has(actorId)) {
      seq++;
      actorId = `${meta.prefix}${seq}`;
    }
    existingIds.add(actorId);
    seq++;
    result.push({
      key: `stamped_${actorId}_${Date.now()}_${i}`,
      kind: 'stamped',
      lineIdx: -1,
      actorId,
      asset: brush,
      team: 'prop',
      label: actorId,
      x,
      y: 0,
      z,
      dir,
      lengthM: meta.lengthM,
      widthM: meta.widthM,
    });
  }
  return result;
}

export function parseLayoutNodesFromScript(script: string): LayoutNode[] {
  const lines = script.split(/\r?\n/);
  const nodes: LayoutNode[] = [];
  const spawnInfo = new Map<string, { asset: string; team: 'blue' | 'red' | 'prop' }>();

  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].replace(/(?:^|\s)#.*$/, '').trim();
    if (!clean) continue;

    if (/^SPAWN\s+/i.test(clean)) {
      const segs = clean.split('|').map((s) => s.trim());
      if (segs.length < 3) continue;
      const actorId = segs[0].replace(/^SPAWN\s+/i, '').trim();
      const asset = segs[1];
      const vec = parseVec3Simple(segs[2]);
      if (!actorId || !vec) continue;
      const teamRaw = (segs[3] ?? 'blue').toLowerCase();
      const team: 'blue' | 'red' | 'prop' =
        teamRaw === 'red' ? 'red' : teamRaw === 'prop' ? 'prop' : 'blue';
      spawnInfo.set(actorId, { asset, team });

      // Include all ground spawns (exclude high-altitude aircraft/orbital > 1.5m)
      if (Math.abs(vec.y) > 1.5 && isAirborneAssetName(asset)) continue;
      if (vec.y > 4.0) continue;

      const dir = normalizeCardinal(segs[4]);
      const fp = estimateFootprintM(asset);
      nodes.push({
        key: `spawn_${i}_${actorId}`,
        kind: 'spawn',
        lineIdx: i,
        actorId,
        asset,
        team,
        label: actorId,
        x: snapHalf(vec.x),
        y: vec.y,
        z: snapHalf(vec.z),
        dir,
        lengthM: fp.lengthM,
        widthM: fp.widthM,
      });
    } else if (/^@[\d.]+\s+\S+\s+FLY_TO\s+/i.test(clean)) {
      const segs = clean.split('|').map((s) => s.trim());
      const match = segs[0].match(/^@([\d.]+)\s+(\S+)\s+FLY_TO\s+(\S+)/i);
      if (!match) continue;
      const tStr = match[1];
      const actorId = match[2];
      const vec = parseVec3Simple(match[3]);
      if (!vec || Math.abs(vec.y) > 1.5) continue;
      const info = spawnInfo.get(actorId);
      const asset = info?.asset ?? 'f16';
      const team = info?.team ?? 'blue';
      const fp = estimateFootprintM(asset);
      nodes.push({
        key: `fly_${i}_${actorId}`,
        kind: 'fly_to',
        lineIdx: i,
        actorId,
        asset,
        team,
        label: `${actorId}@${tStr}s`,
        x: snapHalf(vec.x),
        y: vec.y,
        z: snapHalf(vec.z),
        dir: 'E',
        lengthM: fp.lengthM,
        widthM: fp.widthM,
      });
    }
  }

  return nodes;
}

export function applyLayoutNodesToScript(script: string, nodes: LayoutNode[]): string {
  const lines = script.split(/\r?\n/);
  const stampedSpawns: string[] = [];
  const stampedFlyTos: string[] = [];

  for (const node of nodes) {
    if (node.kind === 'stamped') {
      const coord = `${fmtCoord(node.x)},0,${fmtCoord(node.z)}`;
      stampedSpawns.push(`SPAWN ${node.actorId} | ${node.asset} | ${coord} | prop | ${node.dir}`);
      stampedFlyTos.push(`@0.0 ${node.actorId} FLY_TO ${coord} | speed=24`);
      continue;
    }

    const rawLine = lines[node.lineIdx];
    if (rawLine === undefined) continue;
    const commentMatch = rawLine.match(/(\s#.*)$/);
    const commentSuffix = commentMatch ? commentMatch[1] : '';
    const body = commentMatch ? rawLine.slice(0, commentMatch.index) : rawLine;

    if (node.kind === 'spawn') {
      const segs = body.split('|');
      if (segs.length >= 3) {
        segs[2] = ` ${fmtCoord(node.x)},${node.y},${fmtCoord(node.z)} `;
        if (segs.length >= 5) {
          segs[4] = ` ${node.dir}${segs.length > 5 ? ' ' : ''}`;
        } else {
          segs.push(` ${node.dir}`);
        }
        lines[node.lineIdx] = `${segs.join('|').trimEnd()}${commentSuffix}`;
      }
    } else if (node.kind === 'fly_to') {
      const updated = body.replace(
        /(FLY_TO\s+)([^\s|]+)/i,
        `$1${fmtCoord(node.x)},${node.y},${fmtCoord(node.z)}`,
      );
      lines[node.lineIdx] = `${updated}${commentSuffix}`;
    }
  }

  if (stampedSpawns.length > 0) {
    // Insert new SPAWN lines cleanly right after the last existing SPAWN line
    let lastSpawnIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*SPAWN\s+/i.test(lines[i])) lastSpawnIdx = i;
    }
    const insertAt = lastSpawnIdx >= 0 ? lastSpawnIdx + 1 : 0;
    lines.splice(insertAt, 0, ...stampedSpawns);
    lines.push(...stampedFlyTos);
  }

  return lines.join('\n');
}

interface BaseLayoutTabProps {
  scriptText: string;
  onApplyScript: (nextScript: string) => void;
}

export const BaseLayoutTab: React.FC<BaseLayoutTabProps> = ({
  scriptText,
  onApplyScript,
}) => {
  const initialNodes = useMemo(() => parseLayoutNodesFromScript(scriptText), [scriptText]);
  const [nodes, setNodes] = useState<LayoutNode[]>(initialNodes);
  const [selectedKey, setSelectedKey] = useState<string | null>(initialNodes[0]?.key ?? null);
  const [dirty, setDirty] = useState(false);

  // 1) Range rings toggle
  const [showRangeRings, setShowRangeRings] = useState<boolean>(true);

  // 2) Line-stamp brush mode
  const [stampMode, setStampMode] = useState<boolean>(false);
  const [stampBrush, setStampBrush] = useState<StampBrushAsset>('chain_link_fence');
  const [stampDraft, setStampDraft] = useState<{
    ax: number;
    az: number;
    bx: number;
    bz: number;
  } | null>(null);

  // Sync if underlying script changes externally
  const lastScriptRef = useRef(scriptText);
  if (lastScriptRef.current !== scriptText) {
    lastScriptRef.current = scriptText;
    setNodes(initialNodes);
    setSelectedKey(initialNodes[0]?.key ?? null);
    setDirty(false);
    setStampDraft(null);
  }

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    key: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origZ: number;
    moved: boolean;
  } | null>(null);

  // Auto-fit world view box with generous padding so everything fits nicely on mobile & desktop
  const view = useMemo(() => {
    let minX = -26;
    let maxX = 26;
    let minZ = -20;
    let maxZ = 20;
    for (const n of nodes) {
      const b = getWorldAabb(n);
      minX = Math.min(minX, b.minX - 8);
      maxX = Math.max(maxX, b.maxX + 8);
      minZ = Math.min(minZ, b.minZ - 8);
      maxZ = Math.max(maxZ, b.maxZ + 8);
    }
    const w = Math.max(44, maxX - minX);
    const h = Math.max(32, maxZ - minZ);
    return { minX, minZ, w, h };
  }, [nodes]);

  const overlapKeys = useMemo(() => {
    const overlapping = new Set<string>();
    const boxes = nodes.map((n) => ({ key: n.key, box: getWorldAabb(n) }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (aabbsOverlap(boxes[i].box, boxes[j].box)) {
          overlapping.add(boxes[i].key);
          overlapping.add(boxes[j].key);
        }
      }
    }
    return overlapping;
  }, [nodes]);

  const previewStampNodes = useMemo(() => {
    if (!stampDraft) return [];
    const existing = new Set(nodes.map((n) => n.actorId));
    return buildLineStampSegments(
      stampDraft.ax,
      stampDraft.az,
      stampDraft.bx,
      stampDraft.bz,
      stampBrush,
      existing,
    );
  }, [stampDraft, stampBrush, nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.key === selectedKey) ?? null,
    [nodes, selectedKey],
  );

  const clientToWorld = (clientX: number, clientY: number): { x: number; z: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, z: 0 };
    const mapped = pt.matrixTransform(ctm.inverse());
    return { x: mapped.x, z: mapped.y };
  };

  const handlePointerDownSvg = (e: React.PointerEvent) => {
    if (!stampMode) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const pt = clientToWorld(e.clientX, e.clientY);
    const ax = snapHalf(pt.x);
    const az = snapHalf(pt.z);
    setStampDraft({ ax, az, bx: ax, bz: az });
  };

  const handlePointerDownNode = (e: React.PointerEvent, node: LayoutNode) => {
    if (stampMode) return; // let pointer hit SVG to stamp lines smoothly across terrain
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const worldStart = clientToWorld(e.clientX, e.clientY);
    dragRef.current = {
      key: node.key,
      startClientX: worldStart.x,
      startClientY: worldStart.z,
      origX: node.x,
      origZ: node.z,
      moved: false,
    };
    setSelectedKey(node.key);
  };

  const handlePointerMoveSvg = (e: React.PointerEvent) => {
    if (stampMode && stampDraft) {
      const curr = clientToWorld(e.clientX, e.clientY);
      setStampDraft({
        ...stampDraft,
        bx: snapHalf(curr.x),
        bz: snapHalf(curr.z),
      });
      return;
    }

    const d = dragRef.current;
    if (!d) return;
    const curr = clientToWorld(e.clientX, e.clientY);
    const dx = curr.x - d.startClientX;
    const dz = curr.z - d.startClientY;
    if (Math.hypot(dx, dz) > 0.35) {
      d.moved = true;
    }
    const nx = snapHalf(d.origX + dx);
    const nz = snapHalf(d.origZ + dz);
    setNodes((prev) =>
      prev.map((n) => (n.key === d.key ? { ...n, x: nx, z: nz } : n)),
    );
    setDirty(true);
  };

  const handlePointerUpSvg = () => {
    if (stampMode && stampDraft) {
      const existing = new Set(nodes.map((n) => n.actorId));
      const added = buildLineStampSegments(
        stampDraft.ax,
        stampDraft.az,
        stampDraft.bx,
        stampDraft.bz,
        stampBrush,
        existing,
      );
      setStampDraft(null);
      if (added.length > 0) {
        setNodes((prev) => [...prev, ...added]);
        setSelectedKey(added[added.length - 1].key);
        setDirty(true);
      }
      return;
    }

    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    if (!d.moved) {
      // Tap on a spawn/stamped unit rotates N/E/S/W
      const target = nodes.find((n) => n.key === d.key);
      if (target && (target.kind === 'spawn' || target.kind === 'stamped')) {
        const nextDir = DIR_ORDER[(DIR_ORDER.indexOf(target.dir) + 1) % DIR_ORDER.length];
        setNodes((prev) =>
          prev.map((n) => (n.key === target.key ? { ...n, dir: nextDir } : n)),
        );
        setDirty(true);
      }
    }
  };

  const setNodeDir = (key: string, dir: CardinalDir) => {
    setNodes((prev) => prev.map((n) => (n.key === key ? { ...n, dir } : n)));
    setDirty(true);
  };

  const handleRemoveSelectedStamped = () => {
    if (!selectedNode || selectedNode.kind !== 'stamped') return;
    setNodes((prev) => prev.filter((n) => n.key !== selectedNode.key));
    setSelectedKey(null);
    setDirty(true);
  };

  const handleApply = () => {
    const nextScript = applyLayoutNodesToScript(scriptText, nodes);
    onApplyScript(nextScript);
    setDirty(false);
  };

  const gridLines = useMemo(() => {
    const lines: React.ReactElement[] = [];
    const step = view.w > 90 ? 5 : view.w > 45 ? 2 : 1;
    const xStart = Math.floor(view.minX / step) * step;
    const xEnd = Math.ceil((view.minX + view.w) / step) * step;
    const zStart = Math.floor(view.minZ / step) * step;
    const zEnd = Math.ceil((view.minZ + view.h) / step) * step;

    for (let x = xStart; x <= xEnd; x += step) {
      const major = x % (step * 5) === 0 || x === 0;
      lines.push(
        <line
          key={`gx_${x}`}
          x1={x}
          y1={view.minZ}
          x2={x}
          y2={view.minZ + view.h}
          stroke={x === 0 ? '#334155' : major ? '#1e293b' : '#111827'}
          strokeWidth={x === 0 ? 0.25 : 0.12}
        />,
      );
    }
    for (let z = zStart; z <= zEnd; z += step) {
      const major = z % (step * 5) === 0 || z === 0;
      lines.push(
        <line
          key={`gz_${z}`}
          x1={view.minX}
          y1={z}
          x2={view.minX + view.w}
          y2={z}
          stroke={z === 0 ? '#334155' : major ? '#1e293b' : '#111827'}
          strokeWidth={z === 0 ? 0.25 : 0.12}
        />,
      );
    }
    return lines;
  }, [view]);

  const stampedCount = nodes.filter((n) => n.kind === 'stamped').length;

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#060d14] text-slate-100">
      {/* Compact Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800 bg-slate-950/90 shrink-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold tracking-wide text-slate-200">
            Base Layout (0.5m snap)
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            {nodes.length} unit{nodes.length === 1 ? '' : 's'}
            {stampedCount > 0 ? ` (+${stampedCount} stamped)` : ''}
          </span>
          {overlapKeys.size > 0 ? (
            <span className="px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-500 text-rose-200 text-[10px] font-bold">
              {overlapKeys.size} OVERLAPPING
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/60 text-emerald-200 text-[10px] font-semibold">
              Clear
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 1) Range Rings Toggle */}
          <button
            type="button"
            onClick={() => setShowRangeRings((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
              showRangeRings
                ? 'bg-sky-900/70 text-sky-100 border-sky-400/70'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          >
            Range Rings
          </button>

          {/* 2) Line-Stamp Brush Controls */}
          <button
            type="button"
            onClick={() => {
              setStampMode((v) => !v);
              setStampDraft(null);
            }}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
              stampMode
                ? 'bg-amber-600 text-white border-amber-300'
                : 'bg-slate-900 text-amber-200 border-amber-500/50 hover:bg-slate-800'
            }`}
          >
            {stampMode ? 'Stamp Line: ON' : 'Stamp Line'}
          </button>
          {stampMode && (
            <select
              value={stampBrush}
              onChange={(e) => setStampBrush(e.target.value as StampBrushAsset)}
              aria-label="Line stamp wall type"
              className="px-1.5 py-1 rounded bg-slate-950 border border-amber-500/60 text-[11px] text-amber-100"
            >
              <option value="chain_link_fence">{STAMP_BRUSH_META.chain_link_fence.label}</option>
              <option value="concrete_t_wall">{STAMP_BRUSH_META.concrete_t_wall.label}</option>
            </select>
          )}

          {selectedNode && (selectedNode.kind === 'spawn' || selectedNode.kind === 'stamped') && (
            <div className="inline-flex rounded border border-slate-700 overflow-hidden text-[11px] font-mono">
              {DIR_ORDER.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setNodeDir(selectedNode.key, d)}
                  className={`px-2 py-1 font-semibold transition ${
                    selectedNode.dir === d
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
          {selectedNode && selectedNode.kind === 'stamped' && (
            <button
              type="button"
              onClick={handleRemoveSelectedStamped}
              className="px-2 py-1 rounded text-[11px] font-semibold border border-rose-700 bg-rose-950/80 text-rose-200 hover:bg-rose-900"
            >
              Remove
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const parsed = parseLayoutNodesFromScript(scriptText);
              setNodes(parsed);
              setDirty(false);
              setStampDraft(null);
            }}
            className="px-2.5 py-1 rounded text-xs font-semibold border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleApply}
            className={`px-3 py-1 rounded text-xs font-semibold border transition ${
              dirty
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                : 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700'
            }`}
          >
            Apply to Script
          </button>
        </div>
      </div>

      {/* Interactive 2D Top-Down SVG Grid */}
      <div className="relative flex-1 min-h-[280px] overflow-hidden touch-none select-none">
        {nodes.length === 0 && !stampMode ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No ground SPAWN or low FLY_TO x,0,z units in the active script.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`${view.minX} ${view.minZ} ${view.w} ${view.h}`}
            preserveAspectRatio="xMidYMid meet"
            onPointerDown={handlePointerDownSvg}
            onPointerMove={handlePointerMoveSvg}
            onPointerUp={handlePointerUpSvg}
            onPointerCancel={handlePointerUpSvg}
            className={`w-full h-full bg-[#07111b] ${stampMode ? 'cursor-cell' : 'cursor-crosshair'}`}
          >
            {gridLines}

            {/* 1) Faint Dashed Defensive & Sensor Range Rings */}
            {showRangeRings &&
              nodes.map((node) => {
                const rng = getDefenseRangeSpec(node.actorId, node.asset);
                if (!rng) return null;
                return (
                  <g key={`rng_${node.key}`} pointerEvents="none">
                    <circle
                      cx={node.x}
                      cy={node.z}
                      r={rng.radiusM}
                      fill={rng.color}
                      fillOpacity={0.04}
                      stroke={rng.color}
                      strokeOpacity={0.34}
                      strokeWidth={0.22}
                      strokeDasharray="1.4 1.1"
                    />
                    <text
                      x={node.x}
                      y={node.z - rng.radiusM + 1.4}
                      textAnchor="middle"
                      fontSize={1.05}
                      fill={rng.color}
                      fillOpacity={0.7}
                      fontFamily="monospace"
                    >
                      {`${node.actorId} ${rng.tag}`}
                    </text>
                  </g>
                );
              })}

            {/* Cardinal compass labels */}
            <text
              x={view.minX + view.w * 0.5}
              y={view.minZ + 2.2}
              textAnchor="middle"
              fontSize={1.6}
              fill="#64748b"
              fontFamily="monospace"
            >
              N (-Z)
            </text>
            <text
              x={view.minX + view.w - 3.2}
              y={view.minZ + view.h * 0.5}
              textAnchor="end"
              fontSize={1.6}
              fill="#64748b"
              fontFamily="monospace"
            >
              E (+X)
            </text>

            {/* Existing + Stamped Unit Footprints */}
            {nodes.map((node) => {
              const box = getWorldAabb(node);
              const w = box.maxX - box.minX;
              const h = box.maxZ - box.minZ;
              const isSelected = node.key === selectedKey;
              const isOverlap = overlapKeys.has(node.key);

              const fill = isOverlap
                ? 'rgba(239, 68, 68, 0.35)'
                : node.kind === 'stamped'
                  ? 'rgba(251, 191, 36, 0.28)'
                  : node.kind === 'fly_to'
                    ? 'rgba(245, 158, 11, 0.25)'
                    : node.team === 'red'
                      ? 'rgba(244, 63, 94, 0.25)'
                      : node.team === 'prop'
                        ? 'rgba(148, 163, 184, 0.28)'
                        : 'rgba(56, 189, 248, 0.26)';
              const stroke = isOverlap
                ? '#ef4444'
                : isSelected
                  ? '#fde047'
                  : node.kind === 'stamped'
                    ? '#fbbf24'
                    : node.kind === 'fly_to'
                      ? '#f59e0b'
                      : node.team === 'red'
                        ? '#fb7185'
                        : '#38bdf8';

              // Direction arrow tip
              const arrowLen = Math.max(0.7, Math.min(w, h) * 0.42);
              let ax = node.x;
              let ay = node.z;
              if (node.dir === 'E') ax += arrowLen;
              else if (node.dir === 'W') ax -= arrowLen;
              else if (node.dir === 'N') ay -= arrowLen;
              else ay += arrowLen;

              return (
                <g
                  key={node.key}
                  onPointerDown={(e) => handlePointerDownNode(e, node)}
                  style={{ cursor: stampMode ? 'cell' : 'grab' }}
                >
                  <rect
                    x={box.minX}
                    y={box.minZ}
                    width={w}
                    height={h}
                    rx={0.28}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected || isOverlap ? 0.4 : 0.24}
                    strokeDasharray={node.kind === 'fly_to' ? '0.8 0.5' : undefined}
                  />
                  {(node.kind === 'spawn' || node.kind === 'stamped') && (
                    <line
                      x1={node.x}
                      y1={node.z}
                      x2={ax}
                      y2={ay}
                      stroke={stroke}
                      strokeWidth={0.3}
                      strokeLinecap="round"
                    />
                  )}
                  <text
                    x={node.x}
                    y={node.z - 0.1}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={Math.max(0.85, Math.min(1.65, Math.min(w, h) * 0.36))}
                    fill="#f8fafc"
                    fontWeight="bold"
                    fontFamily="monospace"
                    pointerEvents="none"
                  >
                    {node.label}
                  </text>
                  {node.kind !== 'stamped' && (
                    <text
                      x={node.x}
                      y={box.maxZ + 1.25}
                      textAnchor="middle"
                      fontSize={0.95}
                      fill="#94a3b8"
                      fontFamily="monospace"
                      pointerEvents="none"
                    >
                      {`${fmtCoord(node.x)},${fmtCoord(node.z)} (${w.toFixed(1)}×${h.toFixed(1)}m)`}
                    </text>
                  )}
                </g>
              );
            })}

            {/* 2) Live Line-Stamp Preview */}
            {stampDraft && (
              <g pointerEvents="none">
                <line
                  x1={stampDraft.ax}
                  y1={stampDraft.az}
                  x2={stampDraft.bx}
                  y2={stampDraft.bz}
                  stroke="#fbbf24"
                  strokeWidth={0.35}
                  strokeDasharray="1.1 0.7"
                />
                {previewStampNodes.map((pn) => {
                  const box = getWorldAabb(pn);
                  return (
                    <rect
                      key={`pv_${pn.key}`}
                      x={box.minX}
                      y={box.minZ}
                      width={box.maxX - box.minX}
                      height={box.maxZ - box.minZ}
                      rx={0.22}
                      fill="rgba(251, 191, 36, 0.32)"
                      stroke="#fde047"
                      strokeWidth={0.3}
                    />
                  );
                })}
                <text
                  x={(stampDraft.ax + stampDraft.bx) * 0.5}
                  y={Math.min(stampDraft.az, stampDraft.bz) - 1.6}
                  textAnchor="middle"
                  fontSize={1.2}
                  fill="#fde68a"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  {`${previewStampNodes.length} × ${stampBrush} (${STAMP_BRUSH_META[stampBrush].spacingM}m)`}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Selected Unit Footnote Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-slate-800 bg-slate-950 text-[11px] font-mono text-slate-400 shrink-0">
        <span>
          {stampMode
            ? `Stamp Line active: drag A → B to place ${stampBrush} every ${STAMP_BRUSH_META[stampBrush].spacingM}m`
            : 'Drag to move (0.5m snap) · Tap unit to rotate N/E/S/W · Red = overlapping footprint'}
        </span>
        {selectedNode && (
          <span className="text-cyan-300">
            {selectedNode.label}: ({fmtCoord(selectedNode.x)}, {selectedNode.y}, {fmtCoord(selectedNode.z)}) [{selectedNode.dir}]
          </span>
        )}
      </div>
    </div>
  );
};
