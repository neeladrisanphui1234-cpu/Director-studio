/**
 * dioramaEpisodePlayer.ts
 * Cumulative multi-beat episode player + audio telemetry JSON exporter:
 * - Resolves any `globalT` cleanly to `{ beatIndex, beat, beatStartTime, beatEndTime, localT }`
 *   where `localT = Math.max(0, globalT - beatStartTime)`.
 * - Strictly disposes the previous beat's 3D scene and rebuilds the active beat scene
 *   on every beat transition (never stale Beat 0 closures).
 * - Exports cumulative episode `_events.json` shifting every beat's `getEvents()` timestamps
 *   to episode time and attaching per-event camera-distance telemetry (`camDist`, normalized
 *   `attenuation01` [0..1], `dopplerPitch`, `lowpassHz`) via `dioramaAudioTelemetry.ts`
 *   so FFmpeg foley scales loudness accurately by distance.
 *
 * Pure deterministic f(t) — zero Math.random(), zero React coupling.
 */

import type { Vec3 } from './dioramaCollisionAndPhysics';
import {
  type AudioTelemetryEnvelope,
  type TrackedAudioSource,
  buildAudioTelemetryEnvelope,
  computeDopplerPitch,
  computeLowpassHz,
  computeProximityGain,
} from './dioramaAudioTelemetry';

export interface EpisodeBeatEvent {
  /** Local timestamp within the beat (seconds, >= 0). */
  t: number;
  type: string;
  label?: string;
  intensity?: number;
  /** Optional world-space anchor of the sound/impact source inside this beat. */
  anchor?: Vec3;
  /** Optional override camera position at this event (takes precedence over beat/episode callback). */
  cameraPos?: Vec3;
  sfx?: string;
  data?: Record<string, unknown>;
}

export interface EpisodeBeatDescriptor {
  id: string;
  durationSec: number;
  actionPreset?: string;
  title?: string;
  events?: EpisodeBeatEvent[];
  /** Optional deterministic event provider (preferred for live procedural beats). */
  getEvents?: () => EpisodeBeatEvent[];
  /** Optional deterministic camera sampler for this beat's localT. */
  getCameraPos?: (localT: number) => Vec3;
  /** Optional default sound anchor for events that omit `event.anchor`. */
  defaultAnchor?: Vec3;
  /** Optional indoor/bunker occlusion hint for low-pass filtering. */
  isOccluded?: (localT: number) => boolean;
}

export interface ResolvedEpisodeFrame {
  beatIndex: number;
  beat: EpisodeBeatDescriptor;
  beatStartTime: number;
  beatEndTime: number;
  localT: number;
  totalDurationSec: number;
  beatChanged: boolean;
}

export interface CumulativeEpisodePlayer {
  seek: (globalT: number) => ResolvedEpisodeFrame | null;
  getActiveBeatIndex: () => number;
  getTotalDurationSec: () => number;
  getSchedule: () => Array<{ beatIndex: number; id: string; startSec: number; endSec: number; durationSec: number }>;
  dispose: () => void;
}

export interface EpisodeExportedEvent {
  /** Cumulative episode timestamp in seconds (beatStartTime + localEvent.t). */
  tGlobal: number;
  /** Local timestamp inside the originating beat. */
  tLocal: number;
  beatIndex: number;
  beatId: string;
  actionPreset?: string;
  type: string;
  label: string;
  intensity: number;
  sfx?: string;
  /** World-space event anchor used for proximity measurement. */
  anchor: Vec3;
  /** Active camera world-space position at event time. */
  cameraPos: Vec3;
  /** Euclidean world distance from active camera to event anchor. */
  camDist: number;
  /** Normalized 0..1 proximity attenuation factor (1.0 = close-up, decays with distance). */
  attenuation01: number;
  /** Suggested Doppler pitch multiplier [0.84 .. 1.18]. */
  dopplerPitch: number;
  /** Suggested low-pass cutoff Hz for air absorption / indoor muffling. */
  lowpassHz: number;
  occluded: boolean;
  data?: Record<string, unknown>;
}

export interface EpisodeEventsExportPayload {
  version: '1.0';
  title: string;
  fps: number;
  totalBeats: number;
  durationSec: number;
  audioMasterMode: 'silent_mp4_plus_external_foley';
  beats: Array<{
    beatIndex: number;
    id: string;
    actionPreset?: string;
    title?: string;
    startSec: number;
    endSec: number;
    durationSec: number;
  }>;
  events: EpisodeExportedEvent[];
  audioTelemetry: AudioTelemetryEnvelope;
}

const DEFAULT_CAM_POS: Vec3 = { x: 0, y: 8, z: 18 };
const DEFAULT_ANCHOR: Vec3 = { x: 0, y: 1, z: 0 };

/** Compute cumulative start/end timestamps for an ordered list of episode beats. */
export function buildEpisodeSchedule(
  beats: readonly EpisodeBeatDescriptor[],
): Array<{ beatIndex: number; beat: EpisodeBeatDescriptor; startSec: number; endSec: number; durationSec: number }> {
  const out: Array<{ beatIndex: number; beat: EpisodeBeatDescriptor; startSec: number; endSec: number; durationSec: number }> = [];
  let cursor = 0;
  for (let i = 0; i < beats.length; i++) {
    const dur = Math.max(0.1, beats[i].durationSec);
    out.push({
      beatIndex: i,
      beat: beats[i],
      startSec: Number(cursor.toFixed(4)),
      endSec: Number((cursor + dur).toFixed(4)),
      durationSec: dur,
    });
    cursor += dur;
  }
  return out;
}

/**
 * Pure deterministic lookup mapping cumulative `globalT` into the active beat
 * with `localT = Math.max(0, globalT - beatStartTime)`.
 */
export function resolveEpisodeBeatAtGlobalTime(
  beats: readonly EpisodeBeatDescriptor[],
  globalT: number,
  prevBeatIndex = -1,
): ResolvedEpisodeFrame | null {
  if (beats.length === 0) return null;
  const schedule = buildEpisodeSchedule(beats);
  const totalDurationSec = schedule[schedule.length - 1].endSec;
  const clampedGlobal = Math.max(0, Math.min(totalDurationSec, globalT));

  let chosen = schedule[schedule.length - 1];
  for (let i = 0; i < schedule.length; i++) {
    const slot = schedule[i];
    if (clampedGlobal < slot.endSec || i === schedule.length - 1) {
      chosen = slot;
      break;
    }
  }

  const localT = Math.max(0, Number((clampedGlobal - chosen.startSec).toFixed(4)));
  return {
    beatIndex: chosen.beatIndex,
    beat: chosen.beat,
    beatStartTime: chosen.startSec,
    beatEndTime: chosen.endSec,
    localT: Math.min(chosen.durationSec, localT),
    totalDurationSec,
    beatChanged: chosen.beatIndex !== prevBeatIndex,
  };
}

/**
 * Stateful cumulative multi-beat episode player that guarantees clean teardown
 * (`onDisposeBeat()`) and fresh scene construction (`onBuildBeat()`) on every
 * beat transition — eliminating stale Beat 0 closures.
 */
export function createCumulativeEpisodePlayer(
  beats: readonly EpisodeBeatDescriptor[],
  callbacks: {
    onBuildBeat: (beat: EpisodeBeatDescriptor, beatIndex: number) => void;
    onDisposeBeat: (prevBeat: EpisodeBeatDescriptor, prevBeatIndex: number) => void;
    onStepBeat?: (frame: ResolvedEpisodeFrame) => void;
  },
): CumulativeEpisodePlayer {
  const schedule = buildEpisodeSchedule(beats);
  const totalDurationSec = schedule.length > 0 ? schedule[schedule.length - 1].endSec : 0;
  let activeBeatIndex = -1;
  let disposed = false;

  const disposeActive = () => {
    if (activeBeatIndex >= 0 && activeBeatIndex < beats.length) {
      callbacks.onDisposeBeat(beats[activeBeatIndex], activeBeatIndex);
    }
    activeBeatIndex = -1;
  };

  return {
    seek: (globalT: number) => {
      if (disposed || beats.length === 0) return null;
      const frame = resolveEpisodeBeatAtGlobalTime(beats, globalT, activeBeatIndex);
      if (!frame) return null;

      if (frame.beatChanged) {
        disposeActive();
        callbacks.onBuildBeat(frame.beat, frame.beatIndex);
        activeBeatIndex = frame.beatIndex;
      }

      callbacks.onStepBeat?.(frame);
      return frame;
    },
    getActiveBeatIndex: () => activeBeatIndex,
    getTotalDurationSec: () => totalDurationSec,
    getSchedule: () =>
      schedule.map((s) => ({
        beatIndex: s.beatIndex,
        id: s.beat.id,
        startSec: s.startSec,
        endSec: s.endSec,
        durationSec: s.durationSec,
      })),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      disposeActive();
    },
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number(v.toFixed(3))));
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Shift every beat's `getEvents()` timestamps into cumulative episode time and
 * attach per-event camera-distance telemetry + a 10 Hz `AudioTelemetryEnvelope`
 * ready for FFmpeg foley loudness mastering.
 */
export function buildEpisodeEventsExportJson(params: {
  title: string;
  beats: readonly EpisodeBeatDescriptor[];
  fps?: number;
  sampleRateHz?: number;
  sampleCameraPos?: (globalT: number, beat: EpisodeBeatDescriptor, localT: number) => Vec3;
}): EpisodeEventsExportPayload {
  const fps = params.fps ?? 60;
  const schedule = buildEpisodeSchedule(params.beats);
  const totalDurationSec = schedule.length > 0 ? schedule[schedule.length - 1].endSec : 0;

  const resolveCam = (globalT: number, beat: EpisodeBeatDescriptor, localT: number): Vec3 => {
    if (beat.getCameraPos) return beat.getCameraPos(localT);
    if (params.sampleCameraPos) return params.sampleCameraPos(globalT, beat, localT);
    return DEFAULT_CAM_POS;
  };

  const events: EpisodeExportedEvent[] = [];
  const trackedSources: TrackedAudioSource[] = [];

  for (const slot of schedule) {
    const rawEvents = slot.beat.getEvents ? slot.beat.getEvents() : (slot.beat.events ?? []);
    for (let i = 0; i < rawEvents.length; i++) {
      const evt = rawEvents[i];
      const tLocal = Math.max(0, Math.min(slot.durationSec, evt.t));
      const tGlobal = Number((slot.startSec + tLocal).toFixed(3));
      const anchor: Vec3 = evt.anchor ?? slot.beat.defaultAnchor ?? DEFAULT_ANCHOR;
      const camPos: Vec3 = evt.cameraPos ?? resolveCam(tGlobal, slot.beat, tLocal);
      const tPrevLocal = Math.max(0, tLocal - 0.05);
      const prevCamPos = evt.cameraPos ?? resolveCam(Math.max(0, tGlobal - 0.05), slot.beat, tPrevLocal);

      const camDist = Number(dist3(camPos, anchor).toFixed(2));
      const prevDist = dist3(prevCamPos, anchor);
      const dt = Math.max(0.01, tLocal - tPrevLocal);
      const closingSpeed = (prevDist - camDist) / dt;
      const occluded = slot.beat.isOccluded ? slot.beat.isOccluded(tLocal) : false;
      // Normalized 0..1 proximity gain via dioramaAudioTelemetry softened inverse-square curve
      const attenuation01 = clamp01(computeProximityGain(camDist, 8.0, 0.14));

      events.push({
        tGlobal,
        tLocal: Number(tLocal.toFixed(3)),
        beatIndex: slot.beatIndex,
        beatId: slot.beat.id,
        actionPreset: slot.beat.actionPreset,
        type: evt.type,
        label: evt.label ?? evt.type.toUpperCase(),
        intensity: clamp01(evt.intensity ?? 1),
        sfx: evt.sfx,
        anchor,
        cameraPos: {
          x: Number(camPos.x.toFixed(2)),
          y: Number(camPos.y.toFixed(2)),
          z: Number(camPos.z.toFixed(2)),
        },
        camDist,
        attenuation01,
        dopplerPitch: computeDopplerPitch(closingSpeed),
        lowpassHz: computeLowpassHz(camDist, occluded),
        occluded,
        data: evt.data,
      });

      trackedSources.push({
        id: `${slot.beat.id}_${evt.type}_${i}`,
        getPos: () => anchor,
        weight: Math.max(0.25, evt.intensity ?? 1),
      });
    }
  }

  events.sort((a, b) => a.tGlobal - b.tGlobal);

  const audioTelemetry = buildAudioTelemetryEnvelope({
    durationSec: totalDurationSec,
    sampleRateHz: params.sampleRateHz ?? 10,
    getCameraPos: (globalT) => {
      const frame = resolveEpisodeBeatAtGlobalTime(params.beats, globalT);
      if (!frame) return DEFAULT_CAM_POS;
      return resolveCam(globalT, frame.beat, frame.localT);
    },
    sources:
      trackedSources.length > 0
        ? trackedSources
        : [{ id: 'episode_center', getPos: () => DEFAULT_ANCHOR, weight: 1 }],
    isOccluded: (globalT) => {
      const frame = resolveEpisodeBeatAtGlobalTime(params.beats, globalT);
      return frame?.beat.isOccluded ? frame.beat.isOccluded(frame.localT) : false;
    },
  });

  return {
    version: '1.0',
    title: params.title,
    fps,
    totalBeats: params.beats.length,
    durationSec: Number(totalDurationSec.toFixed(3)),
    audioMasterMode: 'silent_mp4_plus_external_foley',
    beats: schedule.map((s) => ({
      beatIndex: s.beatIndex,
      id: s.beat.id,
      actionPreset: s.beat.actionPreset,
      title: s.beat.title,
      startSec: s.startSec,
      endSec: s.endSec,
      durationSec: s.durationSec,
    })),
    events,
    audioTelemetry,
  };
}
