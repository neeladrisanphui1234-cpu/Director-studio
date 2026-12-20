import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ShotCue } from '../capture/ProductionRenderer';
import {
  createDioramaActionScene,
  type ActionSceneController,
  type DioramaActionBeatSpec,
} from '../sim/dioramaActionComposer';
import {
  ACTION_REGISTRY,
  BACKDROP_REGISTRY,
  CAMO_REGISTRY,
  TERRAIN_REGISTRY,
  type ActionCameraMode,
  type ActionCameraSpec,
  type ActionPresetId,
  type RegisteredBackdropId,
  type RegisteredTerrainId,
} from '../sim/dioramaRegistry';
import type { CamoPresetId } from '../sim/dioramaSeaAssets';
import {
  clampDioramaSpeed,
  configureShadowKeyLight,
  LIGHTING_MOOD_PRESETS,
  normalizeDioramaCameraMode,
  resolveLightingMood,
} from '../sim/dioramaLightingPresets';
import { WORLD_TERRAIN_ATMOSPHERE, type WorldAtmospherePreset } from '../sim/dioramaWorldAssets';
import {
  applyStyleLayerTint,
  createEnhancedBeatScene,
  resolveStyleLayer,
  type EnhancedBeatSceneHandle,
} from '../sim/dioramaBeatEnhancer';
import type { DioramaStyleLayer } from '../sim/dioramaEraPacks';

export interface DioramaBeatCanvasProps {
  beat: ShotCue;
  beatIndex: number;
  beatStartTime: number;
  globalTimeRef: React.MutableRefObject<number>;
  className?: string;
}

export interface DioramaBeatCanvasHandle {
  renderAt: (
    globalT: number,
    overrideBeat?: ShotCue,
    overrideIndex?: number,
    overrideStartTime?: number,
  ) => void;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const info = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(info)) return true;
    }
    const str = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return false;
  }
}

export function resolveBeatActionPreset(beat: Pick<ShotCue, 'actionPreset' | 'sceneId'>) {
  const normalize = (v?: string) => (v ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const rawActionPreset = normalize(beat.actionPreset);
  const rawSceneId = normalize(beat.sceneId);
  const primaryId = rawActionPreset || rawSceneId;

  const entryByAction = rawActionPreset ? ACTION_REGISTRY[rawActionPreset] : undefined;
  const entryByScene = rawSceneId ? ACTION_REGISTRY[rawSceneId] : undefined;
  const matched = entryByAction ?? entryByScene;
  const fallbackEntry = Object.values(ACTION_REGISTRY)[0];

  return {
    entry: matched ?? fallbackEntry,
    missingPreset: matched ? null : primaryId || null,
  };
}

function resolveBeatToDioramaSpec(beat: ShotCue): {
  spec: DioramaActionBeatSpec;
  missingPreset: string | null;
} {
  const { entry, missingPreset } = resolveBeatActionPreset(beat);
  const defs = entry.defaults;

  const terrainRaw = beat.world?.terrain;
  const terrain: RegisteredTerrainId =
    terrainRaw && TERRAIN_REGISTRY[terrainRaw as RegisteredTerrainId]
      ? (terrainRaw as RegisteredTerrainId)
      : defs.world.terrain;

  const backdropRaw = beat.world?.backdrop;
  const backdrop: RegisteredBackdropId =
    backdropRaw && BACKDROP_REGISTRY[backdropRaw as RegisteredBackdropId]
      ? (backdropRaw as RegisteredBackdropId)
      : defs.world.backdrop;

  const camoA: CamoPresetId =
    beat.camoA && CAMO_REGISTRY[beat.camoA as CamoPresetId]
      ? (beat.camoA as CamoPresetId)
      : defs.camoA;
  const camoB: CamoPresetId =
    beat.camoB && CAMO_REGISTRY[beat.camoB as CamoPresetId]
      ? (beat.camoB as CamoPresetId)
      : defs.camoB;

  const validCamModes = new Set<ActionCameraMode>([
    'auto',
    'orbit',
    'chase',
    'flyby',
    'topdown',
    'low_angle',
    'manual',
    'spline',
  ]);
  const keyframes =
    Array.isArray(beat.camera?.keyframes) && beat.camera!.keyframes!.length > 0
      ? beat.camera!.keyframes!
      : defs.camera?.keyframes;
  const normalizedMode = beat.camera?.mode
    ? normalizeDioramaCameraMode(beat.camera.mode, defs.camera?.mode ?? 'auto')
    : undefined;
  const mode: ActionCameraMode =
    normalizedMode && validCamModes.has(normalizedMode)
      ? normalizedMode
      : keyframes && keyframes.length > 0
        ? 'spline'
        : (defs.camera?.mode ?? 'auto');

  const camera: ActionCameraSpec = {
    mode,
    ...(beat.camera?.pos ? { pos: beat.camera.pos } : defs.camera?.pos ? { pos: defs.camera.pos } : {}),
    ...(beat.camera?.target
      ? { target: beat.camera.target }
      : defs.camera?.target
        ? { target: defs.camera.target }
        : {}),
    ...(typeof beat.camera?.fov === 'number'
      ? { fov: beat.camera.fov }
      : typeof defs.camera?.fov === 'number'
        ? { fov: defs.camera.fov }
        : {}),
    ...(beat.camera?.offsetMode === 'relative' || beat.camera?.offsetMode === 'world'
      ? { offsetMode: beat.camera.offsetMode }
      : defs.camera?.offsetMode
        ? { offsetMode: defs.camera.offsetMode }
        : {}),
    ...(keyframes && keyframes.length > 0 ? { keyframes } : {}),
  };

  return {
    spec: {
      actionPreset: entry.id as ActionPresetId,
      duration: beat.durationSec ?? defs.duration,
      world: {
        terrain,
        backdrop,
        fireMode:
          typeof beat.world?.fireMode === 'boolean' ? beat.world.fireMode : defs.world.fireMode,
      },
      camera,
      camoA,
      camoB,
      flagA: beat.flagA ?? defs.flagA,
      flagB: beat.flagB ?? defs.flagB,
      seed: typeof beat.seed === 'number' ? beat.seed : defs.seed,
    },
    missingPreset,
  };
}

function makeBuildKey(beatIndex: number, beat: ShotCue): string {
  return JSON.stringify({
    beatIndex,
    actionPreset: beat.actionPreset,
    durationSec: beat.durationSec,
    world: beat.world,
    camoA: beat.camoA,
    camoB: beat.camoB,
    flagA: beat.flagA,
    flagB: beat.flagB,
    camera: beat.camera,
    seed: beat.seed,
    mood: beat.mood ?? '',
    speed: clampDioramaSpeed(beat.speed),
    sceneId: beat.sceneId ?? '',
    catalogAssetId: beat.catalogAssetId ?? '',
    catalogScale: beat.catalogScale ?? 1,
    styleLayer: beat.styleLayer ?? '',
    lowAngleTilt: Boolean(beat.lowAngleTilt),
    stageRunner: beat.stageRunner ?? null,
  });
}

export const DioramaBeatCanvas = forwardRef<DioramaBeatCanvasHandle, DioramaBeatCanvasProps>(
  ({ beat, beatIndex, beatStartTime, globalTimeRef, className }, ref) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [missingPresetWarning, setMissingPresetWarning] = useState<string | null>(null);
    const lastWarningRef = useRef<string | null>(null);

    const setWarningSafe = useCallback((next: string | null) => {
      if (lastWarningRef.current === next) return;
      lastWarningRef.current = next;
      setMissingPresetWarning(next);
    }, []);

    const latestBeatRef = useRef(beat);
    latestBeatRef.current = beat;
    const latestBeatIndexRef = useRef(beatIndex);
    latestBeatIndexRef.current = beatIndex;
    const latestBeatStartRef = useRef(beatStartTime);
    latestBeatStartRef.current = beatStartTime;

    const runtimeRef = useRef<{
      renderAt: (
        globalT: number,
        overrideBeat?: ShotCue,
        overrideIndex?: number,
        overrideStartTime?: number,
      ) => void;
    } | null>(null);

    const renderAt = useCallback(
      (
        globalT: number,
        overrideBeat?: ShotCue,
        overrideIndex?: number,
        overrideStartTime?: number,
      ) => {
        runtimeRef.current?.renderAt(globalT, overrideBeat, overrideIndex, overrideStartTime);
      },
      [],
    );

    useImperativeHandle(ref, () => ({ renderAt }), [renderAt]);

    // Single persistent WebGLRenderer lifecycle (created once, disposed cleanly on unmount)
    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
          alpha: true,
        });
      } catch {
        return;
      }

      const isSoftwareGl = detectSoftwareWebGL(renderer);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const canvas = renderer.domElement;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      mount.innerHTML = '';
      mount.appendChild(canvas);

      const scene = new THREE.Scene();
      const initAtm = WORLD_TERRAIN_ATMOSPHERE.ocean;
      const initMood = LIGHTING_MOOD_PRESETS.night_tracer;
      scene.background = new THREE.Color(initMood.skyHorizonHex);
      scene.fog = new THREE.FogExp2(initMood.fogHex, initMood.fogDensity);

      let pmrem: THREE.PMREMGenerator | null = null;
      let envRT: THREE.WebGLRenderTarget | null = null;
      try {
        pmrem = new THREE.PMREMGenerator(renderer);
        envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.38;
      } catch {
        // Degrade gracefully without IBL if PMREM fails on constrained WebGL contexts
        try {
          envRT?.dispose();
          pmrem?.dispose();
        } catch {
          // ignore
        }
        pmrem = null;
        envRT = null;
      }

      const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.2, 500);

      const hemi = new THREE.HemisphereLight(
        initMood.hemiSkyHex,
        initMood.hemiGroundHex,
        initMood.hemiIntensity,
      );
      scene.add(hemi);

      const key = new THREE.DirectionalLight(initMood.keyHex, initMood.keyIntensity);
      key.position.set(initMood.keyPos[0], initMood.keyPos[1], initMood.keyPos[2]);
      configureShadowKeyLight(key, 28, isSoftwareGl ? 512 : 1024);
      scene.add(key);

      const rim = new THREE.DirectionalLight(initMood.rimHex, initMood.rimIntensity);
      rim.position.set(initMood.rimPos[0], initMood.rimPos[1], initMood.rimPos[2]);
      scene.add(rim);

      const skyGeo = new THREE.SphereGeometry(260, 32, 20);
      const skyUniforms = {
        uTopColor: { value: new THREE.Color(initMood.skyTopHex) },
        uMidColor: { value: new THREE.Color(initMood.skyMidHex) },
        uHorizonColor: { value: new THREE.Color(initMood.skyHorizonHex) },
        uGlowColor: { value: new THREE.Color(initMood.horizonGlowHex ?? initMood.skyHorizonHex) },
      };
      const skyMat = new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uGlowColor;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.25, h));
            col = mix(col, uTopColor, smoothstep(0.22, 0.7, h));
            float rimBand = pow(1.0 - smoothstep(0.0, 0.16, h), 1.85);
            col = mix(col, uGlowColor, rimBand * 0.42);
            if (vDir.y < 0.0) {
              col = mix(uHorizonColor * 0.68, uTopColor * 0.75, clamp(-vDir.y * 2.4, 0.0, 1.0));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
      const skyDome = new THREE.Mesh(skyGeo, skyMat);
      scene.add(skyDome);

      const focusSphere = new THREE.Sphere();
      let activeScene: ActionSceneController | null = null;
      let activeEnhanced: EnhancedBeatSceneHandle | null = null;
      let activeBuildKey = '';
      let lastRenderedSig = '';

      const applyAtmosphere = (
        atm: WorldAtmospherePreset,
        focusDist: number,
        moodId?: string,
        styleLayer?: DioramaStyleLayer | null,
      ) => {
        const mood = resolveLightingMood(moodId, atm);
        const skyTop = styleLayer ? styleLayer.skyTopHex : mood.skyTopHex;
        const skyMid = styleLayer ? styleLayer.fogHex : mood.skyMidHex;
        const skyHorizon = styleLayer ? styleLayer.skyHorizonHex : mood.skyHorizonHex;
        const skyGlow = styleLayer ? styleLayer.accentHex : (mood.horizonGlowHex ?? mood.skyHorizonHex);
        // Keep distance Fog strictly matched to the sky dome horizon color
        const fogHex = skyHorizon;
        const fogDensity = styleLayer ? styleLayer.fogDensity : mood.fogDensity;

        skyUniforms.uTopColor.value.setHex(skyTop);
        skyUniforms.uMidColor.value.setHex(skyMid);
        skyUniforms.uHorizonColor.value.setHex(skyHorizon);
        skyUniforms.uGlowColor.value.setHex(skyGlow);
        renderer.setClearColor(fogHex, 1);
        renderer.toneMappingExposure = mood.exposure;
        scene.background = new THREE.Color(fogHex);
        scene.fog = new THREE.FogExp2(
          fogHex,
          Math.min(fogDensity, 0.62 / Math.max(30, focusDist)),
        );
        hemi.color.setHex(mood.hemiSkyHex);
        hemi.groundColor.setHex(mood.hemiGroundHex);
        hemi.intensity = Math.max(1.1, mood.hemiIntensity);
        key.color.setHex(mood.keyHex);
        key.intensity = mood.keyIntensity;
        key.position.set(mood.keyPos[0], mood.keyPos[1], mood.keyPos[2]);
        rim.color.setHex(styleLayer ? styleLayer.accentAltHex : mood.rimHex);
        rim.intensity = Math.max(0.9, mood.rimIntensity);
        rim.position.set(mood.rimPos[0], mood.rimPos[1], mood.rimPos[2]);
      };

      const syncViewportSize = (): { w: number; h: number; aspect: number } => {
        const rect = mount.getBoundingClientRect();
        const w = Math.max(120, Math.floor(rect.width) || 270);
        const h = Math.max(120, Math.floor(rect.height) || 480);
        const scale = isSoftwareGl ? 0.8 : 1;
        const targetW = Math.floor(w * scale);
        const targetH = Math.floor(h * scale);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          renderer.setSize(targetW, targetH, false);
        }
        const aspect = w / h;
        if (Math.abs(camera.aspect - aspect) > 0.001) {
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
        }
        return { w, h, aspect };
      };

      const clearActiveScene = () => {
        if (activeScene) {
          scene.remove(activeScene.sceneRoot);
          activeScene.dispose();
          activeScene = null;
        }
        if (activeEnhanced) {
          scene.remove(activeEnhanced.root);
          activeEnhanced.dispose();
          activeEnhanced = null;
        }
      };

      const ensureBeatScene = (targetIdx: number, targetBeat: ShotCue) => {
        const nextKey = makeBuildKey(targetIdx, targetBeat);
        if ((activeScene || activeEnhanced) && activeBuildKey === nextKey) return;

        clearActiveScene();

        const styleLayer = resolveStyleLayer(targetBeat.styleLayer);
        const enhanced = createEnhancedBeatScene({
          actionPreset: targetBeat.actionPreset,
          catalogAssetId: targetBeat.catalogAssetId,
          catalogScale: targetBeat.catalogScale,
          styleLayer: targetBeat.styleLayer,
          lowAngleTilt: targetBeat.lowAngleTilt,
          stageRunner: targetBeat.stageRunner,
        });

        if (enhanced) {
          setWarningSafe(null);
          scene.add(enhanced.root);
          enhanced.getFocusSphere(focusSphere);
          applyAtmosphere(
            initAtm,
            Math.max(24, focusSphere.radius * 2.4),
            targetBeat.mood,
            enhanced.styleLayer,
          );
          activeEnhanced = enhanced;
          activeBuildKey = nextKey;
          lastRenderedSig = '';
          return;
        }

        const { spec, missingPreset } = resolveBeatToDioramaSpec(targetBeat);
        setWarningSafe(missingPreset);
        const ctrl = createDioramaActionScene(spec);
        if (styleLayer) {
          applyStyleLayerTint(ctrl.sceneRoot, styleLayer);
        }
        scene.add(ctrl.sceneRoot);
        ctrl.getCameraFocusSphere(focusSphere);
        applyAtmosphere(
          ctrl.getAtmosphere(),
          Math.max(24, focusSphere.radius * 2.4),
          targetBeat.mood,
          styleLayer,
        );

        activeScene = ctrl;
        activeBuildKey = nextKey;
        lastRenderedSig = '';
      };

      const doRenderAt = (
        globalT: number,
        overrideBeat?: ShotCue,
        overrideIndex?: number,
        overrideStartTime?: number,
      ) => {
        const beatToUse = overrideBeat ?? latestBeatRef.current;
        const idxToUse = overrideIndex ?? latestBeatIndexRef.current;
        const startToUse = overrideStartTime ?? latestBeatStartRef.current;
        if (overrideBeat) latestBeatRef.current = overrideBeat;
        if (overrideIndex !== undefined) latestBeatIndexRef.current = overrideIndex;
        if (overrideStartTime !== undefined) latestBeatStartRef.current = overrideStartTime;

        if (
          !beatToUse?.actionPreset &&
          !beatToUse?.sceneId &&
          !beatToUse?.catalogAssetId &&
          !beatToUse?.stageRunner
        ) {
          return;
        }

        ensureBeatScene(idxToUse, beatToUse);
        if (!activeScene && !activeEnhanced) return;

        const { aspect } = syncViewportSize();
        const speed = clampDioramaSpeed(beatToUse.speed);
        const localT = Math.max(0, globalT - startToUse) * speed;
        const sig = `${activeBuildKey}|${localT.toFixed(4)}|${aspect.toFixed(4)}`;
        if (sig === lastRenderedSig) return;
        lastRenderedSig = sig;

        if (activeEnhanced) {
          activeEnhanced.update(localT);
          activeEnhanced.evaluateCamera(camera, localT, aspect);
        } else if (activeScene) {
          activeScene.update(localT);
          const spec = activeScene.getSpec();
          activeScene.evaluateActionCamera(camera, localT, aspect, spec.camera);
        }
        renderer.render(scene, camera);
      };

      runtimeRef.current = { renderAt: doRenderAt };

      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => {
              lastRenderedSig = '';
              doRenderAt(globalTimeRef.current);
            })
          : null;
      resizeObserver?.observe(mount);

      // Initial synchronous render so first frame is never blank
      doRenderAt(globalTimeRef.current);

      let cancelled = false;
      let rafId = 0;
      const watchTick = () => {
        if (cancelled) return;
        doRenderAt(globalTimeRef.current);
        rafId = window.requestAnimationFrame(watchTick);
      };
      rafId = window.requestAnimationFrame(watchTick);

      return () => {
        cancelled = true;
        window.cancelAnimationFrame(rafId);
        resizeObserver?.disconnect();
        runtimeRef.current = null;
        clearActiveScene();
        skyGeo.dispose();
        skyMat.dispose();
        envRT?.dispose();
        pmrem?.dispose();
        renderer.dispose();
        if (canvas.parentElement === mount) {
          mount.removeChild(canvas);
        }
      };
    }, [globalTimeRef]);

    // Trigger immediate rebuild & render whenever beat index or beat spec props change
    useEffect(() => {
      runtimeRef.current?.renderAt(globalTimeRef.current, beat, beatIndex, beatStartTime);
    }, [beat, beatIndex, beatStartTime, globalTimeRef]);

    return (
      <div className={`relative ${className ?? ''}`}>
        <div
          ref={mountRef}
          aria-label={`3D Diorama Preview: ${beat.catalogAssetId ?? beat.actionPreset ?? beat.sceneId ?? (beat.stageRunner ? 'Stage Runner' : '')}`}
          className="h-full w-full"
        />
        {missingPresetWarning && (
          <div
            role="alert"
            className="pointer-events-none absolute top-2 left-2 z-20 rounded border border-amber-400/70 bg-amber-950/90 px-2 py-1 font-mono text-[10px] font-semibold text-amber-200 shadow-lg"
          >
            ⚠ Preset not found: {missingPresetWarning} (fallback)
          </div>
        )}
      </div>
    );
  },
);

DioramaBeatCanvas.displayName = 'DioramaBeatCanvas';
