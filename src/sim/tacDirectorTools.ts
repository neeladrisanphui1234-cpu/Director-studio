import {
  type CompiledTacTimeline,
  TAC_ARENA_HALF_M,
  TAC_SKY_CEILING_M,
  type TacMood,
  type TacTerrain,
  buildTacSfxCuesJson,
  isAirDroppedBombWeapon,
  isAirborneAssetName,
  isBoatAssetName,
} from './tacDslCompiler';
import {
  checkGlbUrlAvailable,
  isGlbUrlLoaded,
  isGlbUrlMarkedMissing,
  isRuntimeGlbUrl,
  resolveGlbFetchUrl,
  resolveHeroGlbEntry,
  resolveRealWorldSizeSpec,
} from './glbHeroLoader';

// ============================================================================
// 1. Saved Scripts Library (localStorage)
// ============================================================================

export const SAVED_TAC_SCRIPTS_KEY = 'director_studio_saved_scripts_v1';

export interface SavedTacScript {
  id: string;
  name: string;
  script: string;
  updatedAt: number;
}

function safeMakeId(): string {
  return `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadSavedTacScripts(): SavedTacScript[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_TAC_SCRIPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedTacScript =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.script === 'string' &&
          typeof item.updatedAt === 'number',
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function persistSavedTacScripts(scripts: SavedTacScript[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVED_TAC_SCRIPTS_KEY, JSON.stringify(scripts));
  } catch {
    // Ignore storage quota errors cleanly on restricted mobile browsers
  }
}

export function createSavedScript(name: string, script: string): SavedTacScript {
  const cleanName = name.trim() || 'Untitled Reel';
  return {
    id: safeMakeId(),
    name: cleanName,
    script,
    updatedAt: Date.now(),
  };
}

export function duplicateSavedScript(entry: SavedTacScript): SavedTacScript {
  return {
    id: safeMakeId(),
    name: `${entry.name} (Copy)`,
    script: entry.script,
    updatedAt: Date.now(),
  };
}

// ============================================================================
// 2. Shot List Auto-Director (Hero + Threat + Terrain + Duration)
// ============================================================================

export type AutoDirectorDuration = 26 | 38 | 50;

export interface AutoDirectorOption {
  id: string;
  label: string;
  asset: string;
  kind: 'ground' | 'air' | 'sea' | 'orbital' | 'infantry';
  weapon: string;
  projSpeed: number;
  damage: number;
  calloutTag: string;
}

export const AUTO_DIRECTOR_HEROES: ReadonlyArray<AutoDirectorOption> = [
  {
    id: 's400',
    label: 'S-400 SAM',
    asset: 's400_tel',
    kind: 'ground',
    weapon: 'sam',
    projSpeed: 22,
    damage: 110,
    calloutTag: 'S-400 BATTERY',
  },
  {
    id: 't90',
    label: 'T-90 Tank',
    asset: 't90_tank',
    kind: 'ground',
    weapon: 'apfsds',
    projSpeed: 26,
    damage: 115,
    calloutTag: 'T-90M MBT',
  },
  {
    id: 'f16',
    label: 'F-16 Jet',
    asset: 'f16',
    kind: 'air',
    weapon: 'missile',
    projSpeed: 24,
    damage: 120,
    calloutTag: 'F-16 INTERCEPT',
  },
  {
    id: 'ac130',
    label: 'AC-130 Gunship',
    asset: 'ac130u_gunship',
    kind: 'air',
    weapon: 'shell',
    projSpeed: 22,
    damage: 125,
    calloutTag: 'AC-130 OVERWATCH',
  },
  {
    id: 'frigate',
    label: 'Frigate',
    asset: 'frigate_gorshkov',
    kind: 'sea',
    weapon: 'sam',
    projSpeed: 22,
    damage: 115,
    calloutTag: 'FRIGATE SALVO',
  },
  {
    id: 'submarine',
    label: 'Submarine',
    asset: 'submarine_typhoon',
    kind: 'sea',
    weapon: 'missile',
    projSpeed: 18,
    damage: 125,
    calloutTag: 'SILENT LAUNCH',
  },
  {
    id: 'orbital_rod',
    label: 'Orbital Rod',
    asset: 'orbital_kinetic_rod_sat',
    kind: 'orbital',
    weapon: 'kinetic_rod',
    projSpeed: 18,
    damage: 130,
    calloutTag: 'ORBITAL DROP',
  },
  {
    id: 'rifleman',
    label: 'CT Squad',
    asset: 'counter_strike_source_counter_terrorist',
    kind: 'infantry',
    weapon: 'shell',
    projSpeed: 26,
    damage: 100,
    calloutTag: 'BREACH TEAM',
  },
];

export const AUTO_DIRECTOR_THREATS: ReadonlyArray<AutoDirectorOption> = [
  {
    id: 'f16_red',
    label: 'F-16 Raider',
    asset: 'f16',
    kind: 'air',
    weapon: 'missile',
    projSpeed: 22,
    damage: 30,
    calloutTag: 'HOSTILE STRIKER',
  },
  {
    id: 't90_red',
    label: 'T-90 Armor',
    asset: 't90_tank',
    kind: 'ground',
    weapon: 'apfsds',
    projSpeed: 24,
    damage: 32,
    calloutTag: 'ARMOR COLUMN',
  },
  {
    id: 'drone_red',
    label: 'FPV Drone',
    asset: 'fpv_drone',
    kind: 'air',
    weapon: 'missile',
    projSpeed: 18,
    damage: 25,
    calloutTag: 'FPV SWARM',
  },
  {
    id: 'ac130_red',
    label: 'AC-130 Heavy',
    asset: 'ac130u_gunship',
    kind: 'air',
    weapon: 'shell',
    projSpeed: 20,
    damage: 35,
    calloutTag: 'HEAVY GUNSHIP',
  },
  {
    id: 'frigate_red',
    label: 'Red Frigate',
    asset: 'frigate_gorshkov',
    kind: 'sea',
    weapon: 'sam',
    projSpeed: 20,
    damage: 30,
    calloutTag: 'HOSTILE VESSEL',
  },
  {
    id: 'terrorist_red',
    label: 'OPFOR Unit',
    asset: 'css_terrorist',
    kind: 'infantry',
    weapon: 'shell',
    projSpeed: 24,
    damage: 20,
    calloutTag: 'OPFOR SIGHTED',
  },
  {
    id: 's400_red',
    label: 'Enemy SAM',
    asset: 's400_tel',
    kind: 'ground',
    weapon: 'sam',
    projSpeed: 21,
    damage: 30,
    calloutTag: 'SAM SITE',
  },
];

export const AUTO_DIRECTOR_TERRAINS: ReadonlyArray<{ id: TacTerrain; label: string; mood: TacMood }> = [
  { id: 'desert_dunes', label: 'Desert Dunes', mood: 'golden_dusk' },
  { id: 'runway_tarmac', label: 'Runway Tarmac', mood: 'golden_dusk' },
  { id: 'snow_ridges', label: 'Snow Ridges', mood: 'night_tracer' },
  { id: 'muddy_plains', label: 'Muddy Plains', mood: 'golden_dusk' },
  { id: 'ocean', label: 'Ocean', mood: 'night_tracer' },
  { id: 'beach_coast', label: 'Beach Coast', mood: 'golden_dusk' },
  { id: 'orbital_earth', label: 'Orbital Earth', mood: 'night_tracer' },
];

export interface AutoDirectorInput {
  heroId: string;
  threatId: string;
  terrain: TacTerrain;
  durationSec: AutoDirectorDuration;
}

function fmtT(sec: number): string {
  return sec.toFixed(1);
}

export function generateAutoDirectorScript(input: AutoDirectorInput): {
  name: string;
  script: string;
} {
  const hero =
    AUTO_DIRECTOR_HEROES.find((h) => h.id === input.heroId) ?? AUTO_DIRECTOR_HEROES[0];
  const threat =
    AUTO_DIRECTOR_THREATS.find((t) => t.id === input.threatId) ?? AUTO_DIRECTOR_THREATS[0];
  const terrainEntry =
    AUTO_DIRECTOR_TERRAINS.find((t) => t.id === input.terrain) ?? AUTO_DIRECTOR_TERRAINS[0];
  const dur = input.durationSec;

  // Use night_tracer / golden_dusk so thermal FLIR shots never wash out in daylight
  const mood: TacMood = terrainEntry.mood;
  const sceneSlug = `${hero.id}_vs_${threat.id}_${dur}s`;

  const heroY = hero.kind === 'orbital' ? 24 : hero.kind === 'air' ? 8.5 : 0;
  const threatY = threat.kind === 'air' ? 7.5 : 0;

  const heroSpawn =
    hero.kind === 'orbital'
      ? `0,${heroY},0`
      : hero.kind === 'sea'
        ? `-14,0,2.5`
        : hero.kind === 'air'
          ? `-20,${heroY},-3`
          : `-11,0,1.5`;

  const threatSpawn =
    threat.kind === 'sea'
      ? `18,0,-2.5`
      : threat.kind === 'air'
        ? `22,${threatY},-4`
        : `13,0,-1.5`;

  const s = (frac: number) => Math.max(0, Math.min(dur - 0.5, dur * frac));

  // Build non-overlapping FLY_TO / MOVE choreography inside locked ±400m perimeter
  const lines: string[] = [
    `# Auto-Director: ${hero.label} vs ${threat.label} (${dur}s)`,
    `SCENE ${sceneSlug} | DURATION ${dur} | MOOD ${mood} | TERRAIN ${terrainEntry.id}`,
    ``,
    `SPAWN H1 | ${hero.asset} | ${heroSpawn} | blue | E`,
    `SPAWN T1 | ${threat.asset} | ${threatSpawn} | red | W | at=${fmtT(s(0.14))}`,
  ];

  // Add subtle tactical wingman/prop on longer durations for richer 9:16 depth
  if (dur >= 38 && input.terrain !== 'ocean' && input.terrain !== 'orbital_earth') {
    lines.push(`SPAWN BASE | watchtower_steel | -18,0,-8 | blue | E`);
  }
  if (dur >= 50 && input.terrain !== 'ocean' && input.terrain !== 'orbital_earth') {
    lines.push(`SPAWN T2 | ${threat.asset} | 20,${threatY},6 | red | W | at=${fmtT(s(0.42))}`);
  }

  lines.push(``);
  // Beat 1: Locked establishing orbit on hero
  lines.push(`@0.0 CAM ORBIT_360 | H1 | fov=44 | speed=${dur === 26 ? 22 : 16}`);
  lines.push(`@${fmtT(s(0.04))} CALLOUT ${hero.calloutTag} | unit=H1 | dur=2.6 | size=md`);

  // Beat 2: Threat arrival + wide low perimeter establish
  const tThreatIn = s(0.14);
  if (threat.kind !== 'air' && input.terrain !== 'orbital_earth') {
    lines.push(`@${fmtT(tThreatIn)} T1 DROP_IN | height=34 | dur=0.6`);
  }
  lines.push(`@${fmtT(tThreatIn + 0.4)} CAM WIDE_LOW | H1->T1 | fov=46`);
  lines.push(`@${fmtT(s(0.19))} CALLOUT ${threat.calloutTag} | unit=T1 | dur=2.4 | size=md`);

  // Beat 3: Clean non-overlapping hero & threat motion
  const tMoveStart = s(0.24);
  if (hero.kind === 'air') {
    lines.push(`@${fmtT(tMoveStart)} H1 FLY_TO -2,${heroY},2 | speed=8 | roll=-14deg`);
  } else if (hero.kind === 'ground' || hero.kind === 'infantry') {
    lines.push(`@${fmtT(tMoveStart)} H1 MOVE -6,0,0.8 | speed=2.6`);
  }
  if (threat.kind === 'air') {
    lines.push(`@${fmtT(tMoveStart + 0.2)} T1 FLY_TO 6,${threatY},1.5 | speed=7 | roll=14deg`);
  } else if (threat.kind === 'ground' || threat.kind === 'infantry') {
    lines.push(`@${fmtT(tMoveStart + 0.2)} T1 MOVE 7,0,-0.6 | speed=2.4`);
  }

  // Beat 4: Lock + thermal recon beat (safe on golden_dusk / night_tracer)
  const tFilter = s(0.32);
  lines.push(`@${fmtT(tFilter)} FILTER FLIR_WHITE | dur=${fmtT(Math.min(4.0, dur * 0.12))}`);
  lines.push(`@${fmtT(tFilter + 0.3)} LOCK T1 | dur=2.6`);
  lines.push(`@${fmtT(tFilter + 0.5)} CAM OVER_SHOULDER | H1->T1 | fov=42`);
  lines.push(`@${fmtT(s(0.36))} CALLOUT TARGET LOCKED | unit=T1 | dur=2.2 | size=md`);
  lines.push(`@${fmtT(s(0.45))} FILTER NONE`);

  // Longer duration mid-act skirmish / second movement leg (non-overlapping!)
  if (dur >= 38) {
    const tMid = s(0.48);
    lines.push(`@${fmtT(tMid)} CAM FLYBY | T1 | fov=46`);
    if (threat.kind === 'air') {
      lines.push(`@${fmtT(tMid + 0.2)} T1 EVADE flare | roll=30deg`);
    }
    if (hero.kind === 'air') {
      lines.push(`@${fmtT(s(0.51))} H1 FLY_TO 8,${heroY - 0.5},-2.5 | speed=9 | roll=16deg`);
    }
    lines.push(`@${fmtT(s(0.53))} H1 AIM T1`);
    lines.push(`@${fmtT(s(0.55))} H1 FIRE T1 | weapon=${hero.weapon} | speed=${hero.projSpeed} | damage=35`);
    lines.push(`@${fmtT(s(0.56))} CAM CHASE | H1->T1 | fov=50`);
    lines.push(`@${fmtT(s(0.61))} CALLOUT FIRST HIT CONFIRMED | unit=T1 | dur=2.4 | size=md`);
  }

  // Optional 50s extra target strike
  if (dur >= 50 && input.terrain !== 'ocean' && input.terrain !== 'orbital_earth') {
    const tSec = s(0.64);
    lines.push(`@${fmtT(tSec)} H1 FIRE T2 | weapon=${hero.weapon} | speed=${hero.projSpeed} | damage=120`);
    lines.push(`@${fmtT(tSec + 0.2)} CAM CHASE | H1->T2 | fov=52`);
    lines.push(`@${fmtT(s(0.69))} CALLOUT FLANK NEUTRALIZED | unit=T2 | dur=2.2 | size=md`);
  }

  // Beat 5: Decisive kill salvo + MISSILE_CAM + XRAY + IMPACT_SHAKE
  const tFire = dur === 26 ? s(0.54) : dur === 38 ? s(0.68) : s(0.74);
  lines.push(`@${fmtT(Math.max(0.2, tFire - 0.4))} H1 AIM T1`);
  lines.push(`@${fmtT(tFire)} H1 FIRE T1 | weapon=${hero.weapon} | speed=${hero.projSpeed} | damage=${hero.damage}`);
  lines.push(`@${fmtT(tFire + 0.15)} CAM MISSILE_CAM | H1 | fov=48`);
  lines.push(`@${fmtT(tFire + 0.85)} XRAY T1 | dur=0.8 | slow=0.25`);
  lines.push(`@${fmtT(tFire + 1.9)} CAM IMPACT_SHAKE | H1->T1 | fov=36`);
  lines.push(`@${fmtT(tFire + 2.3)} CALLOUT TARGET DESTROYED | unit=T1 | dur=2.8 | size=lg`);

  // Beat 6: Clean debrief outro inside safe perimeter
  const tMap = Math.min(dur - 4.2, tFire + 4.4);
  lines.push(`@${fmtT(tMap)} CAM MAP_ZOOM | H1 | height=140`);
  lines.push(`@${fmtT(tMap + 0.4)} OVERLAY VOX_MAP | origin=H1 | dest=T1 | title=${hero.calloutTag} | dur=3.5`);

  return {
    name: `${hero.label} vs ${threat.label} (${dur}s)`,
    script: `${lines.join('\n')}\n`,
  };
}

// ============================================================================
// 3. Pre-Flight Check Panel (off-map, FLY_TO overlap, GLBs, FLIR daylight)
// ============================================================================

export type PreFlightSeverity = 'error' | 'warn' | 'ok';

export type PreFlightCategory =
  | 'compile'
  | 'bounds'
  | 'fly_to'
  | 'glb'
  | 'flir'
  | 'tactical';

export interface PreFlightIssue {
  id: string;
  category: PreFlightCategory;
  severity: PreFlightSeverity;
  message: string;
  t?: number;
  line?: number;
}

export interface PreFlightReport {
  issues: PreFlightIssue[];
  errorCount: number;
  warnCount: number;
  ok: boolean;
  checkedGlbs: number;
}

const glbProbeCache = new Map<string, boolean>();

export async function probeGlbUrlExists(url: string): Promise<boolean> {
  if (!url) return false;
  const resolvedUrl = resolveGlbFetchUrl(url);
  if (isRuntimeGlbUrl(url) || isGlbUrlLoaded(url) || isGlbUrlLoaded(resolvedUrl)) {
    glbProbeCache.set(url, true);
    return true;
  }
  const cached = glbProbeCache.get(url);
  if (cached === true) return true;
  const valid = await checkGlbUrlAvailable(url);
  if (valid) {
    glbProbeCache.set(url, true);
    return true;
  }
  if (isGlbUrlMarkedMissing(url)) {
    glbProbeCache.set(url, false);
    return false;
  }
  glbProbeCache.set(url, false);
  return false;
}

export function clearGlbProbeCache(): void {
  glbProbeCache.clear();
}

export function runSyncPreFlightChecks(
  timeline: CompiledTacTimeline,
  glbStatuses?: Map<string, 'ok' | 'fallback' | 'missing' | 'procedural'>,
): PreFlightReport {
  const issues: PreFlightIssue[] = [];

  // 0) Compiler errors
  for (let i = 0; i < timeline.errors.length; i++) {
    const err = timeline.errors[i];
    issues.push({
      id: `compile_err_${i}`,
      category: 'compile',
      severity: 'error',
      line: err.line,
      message: `L${err.line}: ${err.message}`,
    });
  }

  // 1) Off-map clipped units (checks SPAWN + MOVE + FLY_TO against ±400m / 150m sky ceiling)
  if (timeline.terrain !== 'orbital_earth') {
    for (const sp of timeline.spawns) {
      const clippedXZ =
        Math.abs(sp.pos.x) > TAC_ARENA_HALF_M || Math.abs(sp.pos.z) > TAC_ARENA_HALF_M;
      const clippedY = sp.pos.y > TAC_SKY_CEILING_M || sp.pos.y < -20;
      if (clippedXZ || clippedY) {
        issues.push({
          id: `bounds_spawn_${sp.id}`,
          category: 'bounds',
          severity: 'error',
          line: sp.line,
          t: sp.spawnAt ?? 0,
          message: `Spawn ${sp.id} (${sp.pos.x},${sp.pos.y},${sp.pos.z}) is outside ±${TAC_ARENA_HALF_M}m / ${TAC_SKY_CEILING_M}m ceiling and will clip.`,
        });
      } else if (Math.abs(sp.pos.x) > 160 || Math.abs(sp.pos.z) > 160) {
        issues.push({
          id: `bounds_far_${sp.id}`,
          category: 'bounds',
          severity: 'warn',
          line: sp.line,
          t: sp.spawnAt ?? 0,
          message: `Spawn ${sp.id} is >160m from center (${sp.pos.x},${sp.pos.z}); verify 9:16 shadow & framing.`,
        });
      }
    }

    for (const ord of timeline.orders) {
      if ((ord.kind === 'MOVE' || ord.kind === 'FLY_TO') && ord.targetPos) {
        const p = ord.targetPos;
        if (
          Math.abs(p.x) > TAC_ARENA_HALF_M ||
          Math.abs(p.z) > TAC_ARENA_HALF_M ||
          p.y > TAC_SKY_CEILING_M
        ) {
          issues.push({
            id: `bounds_ord_${ord.id}`,
            category: 'bounds',
            severity: 'error',
            line: ord.line,
            t: ord.t,
            message: `${ord.actorId} ${ord.kind} target (${p.x},${p.y},${p.z}) exceeds arena bounds.`,
          });
        }
      }
    }
  }

  // 2) Overlapping FLY_TO timestamps on the same actor
  const actorFlyOrders = new Map<
    string,
    Array<{ line: number; tStart: number; tEnd: number; dest: { x: number; y: number; z: number } }>
  >();
  const actorLastPos = new Map<string, { x: number; y: number; z: number }>();
  for (const sp of timeline.spawns) {
    actorLastPos.set(sp.id, { ...sp.pos });
  }
  const sortedOrders = [...timeline.orders].sort((a, b) => a.t - b.t || a.seq - b.seq);
  for (const ord of sortedOrders) {
    if (ord.kind !== 'MOVE' && ord.kind !== 'FLY_TO') continue;
    if (!ord.targetPos) continue;
    const prevPos = actorLastPos.get(ord.actorId) ?? { x: 0, y: 0, z: 0 };
    const dx = ord.targetPos.x - prevPos.x;
    const dy = ord.targetPos.y - prevPos.y;
    const dz = ord.targetPos.z - prevPos.z;
    const dist = Math.hypot(dx, dy, dz);
    const spd = Math.max(0.2, ord.speed ?? (ord.kind === 'FLY_TO' ? 11 : 4.5));
    const estDur = Math.max(0.15, dist / spd);
    const tEnd = ord.t + estDur;
    actorLastPos.set(ord.actorId, { ...ord.targetPos });

    if (ord.kind === 'FLY_TO') {
      const list = actorFlyOrders.get(ord.actorId) ?? [];
      const prev = list[list.length - 1];
      if (prev && ord.t < prev.tEnd - 0.05) {
        issues.push({
          id: `fly_overlap_${ord.actorId}_${ord.line}`,
          category: 'fly_to',
          severity: 'warn',
          line: ord.line,
          t: ord.t,
          message: `${ord.actorId} FLY_TO at ${ord.t.toFixed(1)}s (L${ord.line}) overlaps previous FLY_TO ending ~${prev.tEnd.toFixed(1)}s (L${prev.line}).`,
        });
      }
      list.push({ line: ord.line, tStart: ord.t, tEnd, dest: ord.targetPos });
      actorFlyOrders.set(ord.actorId, list);
    }
  }

  // 3) Broken / missing GLBs
  const checkedAssets = new Set<string>();
  let checkedGlbs = 0;
  for (const sp of timeline.spawns) {
    const key = `${sp.asset}__${sp.team}`;
    if (checkedAssets.has(key)) continue;
    checkedAssets.add(key);

    const entry = resolveHeroGlbEntry(sp.asset, sp.team);
    if (!entry) {
      // Procedural asset (no GLB expected)
      continue;
    }
    checkedGlbs++;
    const primaryLoaded =
      isGlbUrlLoaded(entry.url) || isGlbUrlLoaded(resolveGlbFetchUrl(entry.url));
    const fallbackLoaded = Boolean(
      entry.fallbackUrl &&
        (isGlbUrlLoaded(entry.fallbackUrl) || isGlbUrlLoaded(resolveGlbFetchUrl(entry.fallbackUrl))),
    );
    const status = primaryLoaded ? 'ok' : glbStatuses?.get(key);
    if (
      !primaryLoaded &&
      !fallbackLoaded &&
      (status === 'missing' || (!status && isGlbUrlMarkedMissing(entry.url) && !entry.fallbackUrl))
    ) {
      issues.push({
        id: `glb_missing_${sp.id}`,
        category: 'glb',
        severity: 'error',
        line: sp.line,
        message: `GLB missing for ${sp.id} (${sp.asset}): ${entry.url} not found.`,
      });
    } else if (!primaryLoaded && (status === 'fallback' || fallbackLoaded)) {
      issues.push({
        id: `glb_fallback_${sp.id}`,
        category: 'glb',
        severity: 'warn',
        line: sp.line,
        message: `${sp.asset} primary GLB (${entry.url}) missing; using fallback ${entry.fallbackUrl}.`,
      });
    }
  }

  // 4) FLIR daylight exposure check
  const isDaylightMood = timeline.mood === 'daylight_desert';
  if (isDaylightMood) {
    for (const flt of timeline.filters) {
      if (flt.mode === 'FLIR_WHITE' || flt.mode === 'FLIR_BLACK') {
        issues.push({
          id: `flir_day_flt_${flt.id}`,
          category: 'flir',
          severity: 'warn',
          line: flt.line,
          t: flt.t,
          message: `${flt.mode} at ${flt.t.toFixed(1)}s on daylight_desert may look flat; switch MOOD to golden_dusk or night_tracer.`,
        });
      }
    }
    for (const cam of timeline.cameras) {
      if (cam.preset === 'FLIR') {
        issues.push({
          id: `flir_day_cam_${cam.id}`,
          category: 'flir',
          severity: 'warn',
          line: cam.line,
          t: cam.t,
          message: `CAM FLIR at ${cam.t.toFixed(1)}s on daylight_desert reduces thermal contrast; try golden_dusk or night_tracer.`,
        });
      }
    }
  }

  // 5) Soft Tactical Spacing & Standoff Warnings (non-blocking — intentional TAC-DSL overrides allowed)
  const unitRadiusM = (asset: string, fallbackR: number): number => {
    const spec = resolveRealWorldSizeSpec(asset);
    if (spec.axis === 'length') return Math.max(fallbackR, spec.sizeM * 0.45);
    return Math.max(fallbackR, spec.sizeM * 0.35);
  };
  const isInfantryUnit = (asset: string): boolean =>
    /(infantry|soldier|rifleman|trooper|terrorist|counter_terrorist|swat|marine|opfor)/i.test(asset || '');

  const groundedSpawns = timeline.spawns.filter(
    (sp) => !isAirborneAssetName(sp.asset) && !sp.asset.toLowerCase().includes('orbital_kinetic_rod'),
  );
  for (let i = 0; i < groundedSpawns.length; i++) {
    const a = groundedSpawns[i];
    const rA = unitRadiusM(a.asset, a.radius || 1.2);
    for (let j = i + 1; j < groundedSpawns.length; j++) {
      const b = groundedSpawns[j];
      if (a.team === 'prop' && b.team === 'prop') continue;
      const rB = unitRadiusM(b.asset, b.radius || 1.2);
      const minSpacing = rA + rB + 2.0;
      const distXZ = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
      if (distXZ < minSpacing) {
        issues.push({
          id: `tactical_cramped_${a.id}_${b.id}`,
          category: 'tactical',
          severity: 'warn',
          line: Math.max(a.line, b.line),
          t: Math.max(a.spawnAt ?? 0, b.spawnAt ?? 0),
          message: `Units ${a.id} & ${b.id} sit ${distXZ.toFixed(1)}m apart (recommended >= ${minSpacing.toFixed(1)}m spacing).`,
        });
      }
    }
  }

  for (const imp of timeline.derivedImpacts) {
    const att = timeline.spawnMap[imp.attackerId];
    const tgt = timeline.spawnMap[imp.targetId];
    if (!att || !tgt) continue;
    const attLc = att.asset.toLowerCase();
    const wepLc = imp.weapon.toLowerCase();
    const distXZ = Math.hypot(imp.impactPos.x - imp.launchPos.x, imp.impactPos.z - imp.launchPos.z);
    const dist3D = Math.hypot(
      imp.impactPos.x - imp.launchPos.x,
      imp.impactPos.y - imp.launchPos.y,
      imp.impactPos.z - imp.launchPos.z,
    );

    if (isAirDroppedBombWeapon(imp.weapon, att.asset) && distXZ < 25) {
      issues.push({
        id: `tactical_bomb_close_${imp.id}`,
        category: 'tactical',
        severity: 'warn',
        t: imp.tFire,
        message: `${att.id} drops ${imp.weapon} almost directly over ${tgt.id} (${distXZ.toFixed(1)}m offset; >=25m standoff recommended).`,
      });
    } else if (
      (attLc.includes('s400') || attLc.includes('s-400') || attLc.includes('patriot') || wepLc.includes('sam')) &&
      dist3D < 25
    ) {
      issues.push({
        id: `tactical_sam_min_${imp.id}`,
        category: 'tactical',
        severity: 'warn',
        t: imp.tFire,
        message: `${att.id} SAM fires at ${tgt.id} inside minimum range (${dist3D.toFixed(1)}m < 25m).`,
      });
    } else if (
      (wepLc.includes('artillery') || wepLc.includes('howitzer') || wepLc.includes('mortar') || attLc.includes('artillery') || attLc.includes('howitzer')) &&
      dist3D < 25
    ) {
      issues.push({
        id: `tactical_arty_min_${imp.id}`,
        category: 'tactical',
        severity: 'warn',
        t: imp.tFire,
        message: `${att.id} artillery fires at ${tgt.id} inside minimum range (${dist3D.toFixed(1)}m < 25m).`,
      });
    } else if (
      (attLc.includes('tank') || attLc.includes('t90') || attLc.includes('t-90') || attLc.includes('abrams') || attLc.includes('leopard') || wepLc.includes('apfsds')) &&
      dist3D < 15
    ) {
      issues.push({
        id: `tactical_tank_min_${imp.id}`,
        category: 'tactical',
        severity: 'warn',
        t: imp.tFire,
        message: `${att.id} tank cannon fires at ${tgt.id} very close (${dist3D.toFixed(1)}m < 15m).`,
      });
    } else if (isInfantryUnit(att.asset) && (dist3D < 4 || dist3D > 120)) {
      issues.push({
        id: `tactical_inf_rng_${imp.id}`,
        category: 'tactical',
        severity: 'warn',
        t: imp.tFire,
        message: `Infantry ${att.id} engages ${tgt.id} at ${dist3D.toFixed(1)}m (recommended 4m–120m).`,
      });
    }
  }

  void isBoatAssetName;

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warn').length;
  return {
    issues,
    errorCount,
    warnCount,
    ok: errorCount === 0,
    checkedGlbs,
  };
}

export async function runAsyncGlbProbeForTimeline(
  timeline: CompiledTacTimeline,
): Promise<Map<string, 'ok' | 'fallback' | 'missing' | 'procedural'>> {
  const result = new Map<string, 'ok' | 'fallback' | 'missing' | 'procedural'>();
  const tasks: Array<Promise<void>> = [];
  const seen = new Set<string>();

  for (const sp of timeline.spawns) {
    const key = `${sp.asset}__${sp.team}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const entry = resolveHeroGlbEntry(sp.asset, sp.team);
    if (!entry) {
      result.set(key, 'procedural');
      continue;
    }

    tasks.push(
      (async () => {
        const primaryOk = await probeGlbUrlExists(entry.url);
        if (primaryOk) {
          result.set(key, 'ok');
          return;
        }
        if (entry.fallbackUrl) {
          const fallbackOk = await probeGlbUrlExists(entry.fallbackUrl);
          result.set(key, fallbackOk ? 'fallback' : 'missing');
          return;
        }
        result.set(key, 'missing');
      })(),
    );
  }

  await Promise.all(tasks);
  return result;
}

// ============================================================================
// 4. Clean Audio Cue Export (.json + .srt caption starter from CALLOUTs)
// ============================================================================

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildTacCalloutsSrt(timeline: CompiledTacTimeline): {
  srt: string;
  count: number;
  usedFallbackBeats: boolean;
} {
  const rawCues: Array<{ start: number; end: number; text: string }> = [];

  if (timeline.callouts.length > 0) {
    const sorted = [...timeline.callouts].sort((a, b) => a.t - b.t || a.seq - b.seq);
    for (let i = 0; i < sorted.length; i++) {
      const co = sorted[i];
      const next = sorted[i + 1];
      const start = Math.max(0, co.t);
      const rawEnd = start + Math.max(0.6, co.dur || 2.4);
      const cappedEnd = next
        ? Math.max(start + 0.35, Math.min(rawEnd, next.t - 0.05))
        : Math.min(Math.max(start + 0.35, timeline.durationSec), rawEnd);
      rawCues.push({
        start,
        end: cappedEnd,
        text: co.text.trim() || `[${co.unitId}]`,
      });
    }
  } else {
    // Helpful starter caption beats if no explicit CALLOUT commands exist yet
    for (const imp of timeline.derivedImpacts) {
      rawCues.push({
        start: imp.tFire,
        end: Math.min(timeline.durationSec, imp.tFire + 1.2),
        text: `[FIRE] ${imp.attackerId} -> ${imp.targetId} (${imp.weapon})`,
      });
      rawCues.push({
        start: imp.tImpact,
        end: Math.min(timeline.durationSec, imp.tImpact + 1.2),
        text: `[IMPACT] ${imp.targetId}`,
      });
    }
    if (rawCues.length === 0) {
      rawCues.push({
        start: 0,
        end: Math.min(timeline.durationSec, 2.5),
        text: timeline.sceneId.replace(/_/g, ' ').toUpperCase(),
      });
    }
    rawCues.sort((a, b) => a.start - b.start);
  }

  const blocks = rawCues.map(
    (c, idx) =>
      `${idx + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${c.text}`,
  );
  return {
    srt: `${blocks.join('\n\n')}\n`,
    count: rawCues.length,
    usedFallbackBeats: timeline.callouts.length === 0,
  };
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function downloadTacAudioCuesBundle(timeline: CompiledTacTimeline): {
  slug: string;
  srtCount: number;
  usedFallbackBeats: boolean;
} {
  const slug =
    (timeline.sceneId || 'tac_scene')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'tac_scene';

  const json = buildTacSfxCuesJson(timeline);
  const { srt, count, usedFallbackBeats } = buildTacCalloutsSrt(timeline);

  triggerFileDownload(json, `${slug}_cues.json`, 'application/json');
  window.setTimeout(() => {
    triggerFileDownload(srt, `${slug}_captions.srt`, 'application/x-subrip;charset=utf-8');
  }, 150);

  return { slug, srtCount: count, usedFallbackBeats };
}
