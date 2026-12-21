/**
 * Local IndexedDB cache + GitHub Contents API uploader for user-picked .glb models.
 * Stores GitHub Sync settings (repo, branch, folder, password-masked PAT) strictly in
 * browser localStorage — never hardcoded, committed, or logged to the console.
 */

export const GITHUB_SYNC_STORAGE_KEY = 'director_studio_github_sync_v1';
export const MAX_GLB_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB cap

const IDB_NAME = 'director_studio_glb_cache';
const IDB_STORE = 'models';
const IDB_VERSION = 1;

export interface GithubSyncConfig {
  repo: string;
  branch: string;
  folder: string;
  pat: string;
}

export const DEFAULT_GITHUB_SYNC_CONFIG: GithubSyncConfig = {
  repo: 'neeladrisanphui1234-cpu/Director-studio',
  branch: 'ai-studio',
  folder: 'public/models',
  pat: '',
};

export interface CachedGlbRecord {
  key: string;
  fileName: string;
  size: number;
  bytes: ArrayBuffer;
  updatedAt: number;
}

export const LOCAL_MODELS_MANIFEST_KEY = 'director_studio_models_manifest_v1';

export interface GlbManifestEntry {
  fileName: string;
  yawOffset: number;
  targetMeters: number;
  axis: 'height' | 'length';
  category: 'infantry' | 'aircraft' | 'vehicle' | 'building' | 'default';
  updatedAt: number;
}

export interface ModelsManifestFile {
  version: 1;
  models: Record<string, GlbManifestEntry>;
}

/** Auto-sanitize any uploaded .glb filename into clean lowercase `snake_case.glb`. */
export function sanitizeGlbFilename(fileName: string): string {
  const base = (fileName.split(/[/\\]/).pop() ?? 'model.glb').trim();
  const stem = base.replace(/\.(glb|gltf)$/i, '');
  const snake = stem
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  return `${snake || 'model'}.glb`;
}

export function loadLocalModelsManifest(): ModelsManifestFile {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { version: 1, models: {} };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_MODELS_MANIFEST_KEY);
    if (!raw) return { version: 1, models: {} };
    const parsed = JSON.parse(raw) as Partial<ModelsManifestFile>;
    if (!parsed || typeof parsed.models !== 'object' || !parsed.models) {
      return { version: 1, models: {} };
    }
    return { version: 1, models: parsed.models };
  } catch {
    return { version: 1, models: {} };
  }
}

export function saveLocalModelsManifest(manifest: ModelsManifestFile): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_MODELS_MANIFEST_KEY, JSON.stringify(manifest));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertLocalModelsManifestEntry(key: string, entry: GlbManifestEntry): ModelsManifestFile {
  const cur = loadLocalModelsManifest();
  const normKey = key.replace(/\.glb$/i, '').toLowerCase();
  cur.models[normKey] = entry;
  saveLocalModelsManifest(cur);
  return cur;
}

export function loadGithubSyncConfig(): GithubSyncConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_GITHUB_SYNC_CONFIG };
  try {
    const raw = window.localStorage.getItem(GITHUB_SYNC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GITHUB_SYNC_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GithubSyncConfig>;
    return {
      repo:
        typeof parsed.repo === 'string' && parsed.repo.trim()
          ? parsed.repo.trim()
          : DEFAULT_GITHUB_SYNC_CONFIG.repo,
      branch:
        typeof parsed.branch === 'string' && parsed.branch.trim()
          ? parsed.branch.trim()
          : DEFAULT_GITHUB_SYNC_CONFIG.branch,
      folder:
        typeof parsed.folder === 'string' && parsed.folder.trim()
          ? parsed.folder.trim().replace(/^\/+|\/+$/g, '')
          : DEFAULT_GITHUB_SYNC_CONFIG.folder,
      pat: typeof parsed.pat === 'string' ? parsed.pat : '',
    };
  } catch {
    return { ...DEFAULT_GITHUB_SYNC_CONFIG };
  }
}

export function saveGithubSyncConfig(cfg: GithubSyncConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      GITHUB_SYNC_STORAGE_KEY,
      JSON.stringify({
        repo: cfg.repo.trim() || DEFAULT_GITHUB_SYNC_CONFIG.repo,
        branch: cfg.branch.trim() || DEFAULT_GITHUB_SYNC_CONFIG.branch,
        folder: cfg.folder.trim().replace(/^\/+|\/+$/g, '') || DEFAULT_GITHUB_SYNC_CONFIG.folder,
        pat: cfg.pat,
      }),
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function openGlbDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveGlbToIndexedDb(fileName: string, bytes: ArrayBuffer): Promise<void> {
  const db = await openGlbDb();
  if (!db) return;
  const safeName = sanitizeGlbFilename(fileName);
  const key = safeName.replace(/\.glb$/i, '').toLowerCase();
  const record: CachedGlbRecord = {
    key,
    fileName: safeName,
    size: bytes.byteLength,
    bytes: bytes.slice(0),
    updatedAt: Date.now(),
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listGlbsFromIndexedDb(): Promise<CachedGlbRecord[]> {
  const db = await openGlbDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as CachedGlbRecord[]) : [];
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    chunks.push(String.fromCharCode(...sub));
  }
  return btoa(chunks.join(''));
}

export interface GithubUploadResult {
  ok: boolean;
  message: string;
  path?: string;
}

/**
 * Upload a local .glb binary to GitHub via the Contents API.
 * Enforces a 20 MB cap, checks existing SHA for overwrites, and never logs the PAT.
 */
export async function uploadGlbToGithub(params: {
  config: GithubSyncConfig;
  fileName: string;
  bytes: ArrayBuffer;
}): Promise<GithubUploadResult> {
  const { config, fileName, bytes } = params;
  const repo = config.repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const branch = config.branch.trim() || DEFAULT_GITHUB_SYNC_CONFIG.branch;
  const folder = config.folder.trim().replace(/^\/+|\/+$/g, '') || DEFAULT_GITHUB_SYNC_CONFIG.folder;
  const pat = config.pat.trim();

  if (!pat) {
    return { ok: false, message: 'Save a fine-grained GitHub PAT first.' };
  }
  if (!repo || !repo.includes('/')) {
    return { ok: false, message: 'Repo must be in owner/name format.' };
  }
  if (bytes.byteLength > MAX_GLB_UPLOAD_BYTES) {
    const mb = (bytes.byteLength / (1024 * 1024)).toFixed(1);
    return { ok: false, message: `File is ${mb} MB — exceeds 20 MB GitHub upload limit.` };
  }

  const safeFilename = sanitizeGlbFilename(fileName);
  const targetPath = `${folder}/${safeFilename}`;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${targetPath}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  try {
    let existingSha: string | undefined;
    const headRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers,
    });
    if (headRes.ok) {
      const existing = (await headRes.json()) as { sha?: string };
      if (typeof existing.sha === 'string') existingSha = existing.sha;
    } else if (headRes.status !== 404) {
      return {
        ok: false,
        message: `GitHub check failed (HTTP ${headRes.status}). Verify repo, branch, and Contents permission.`,
      };
    }

    const content = arrayBufferToBase64(bytes);
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `Add/update GLB asset ${safeFilename}`,
        content,
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      let detail = `HTTP ${putRes.status}`;
      try {
        const errJson = (await putRes.json()) as { message?: string };
        if (errJson.message) detail = `${detail}: ${errJson.message}`;
      } catch {
        // ignore JSON parse error
      }
      return { ok: false, message: `Upload failed (${detail})` };
    }

    return {
      ok: true,
      path: targetPath,
      message: `${existingSha ? 'Updated' : 'Committed'} ${targetPath} on ${branch}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? `Network error: ${err.message}` : 'Upload failed.',
    };
  }
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length))));
  }
  return btoa(chunks.join(''));
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Merge verified `{ yawOffset, targetMeters, axis, category }` entries into
 * `<folder>/models_manifest.json` on GitHub so calibrations sync across devices.
 */
export async function commitGlbManifestToGithub(params: {
  config: GithubSyncConfig;
  entries: Record<string, GlbManifestEntry>;
}): Promise<GithubUploadResult> {
  const { config, entries } = params;
  const repo = config.repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const branch = config.branch.trim() || DEFAULT_GITHUB_SYNC_CONFIG.branch;
  const folder = config.folder.trim().replace(/^\/+|\/+$/g, '') || DEFAULT_GITHUB_SYNC_CONFIG.folder;
  const pat = config.pat.trim();

  if (!pat) return { ok: false, message: 'Save a fine-grained GitHub PAT first.' };
  if (!repo || !repo.includes('/')) return { ok: false, message: 'Repo must be in owner/name format.' };

  const targetPath = `${folder}/models_manifest.json`;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${targetPath}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  try {
    let existingSha: string | undefined;
    let merged: ModelsManifestFile = { version: 1, models: {} };
    const headRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers,
    });
    if (headRes.ok) {
      const existing = (await headRes.json()) as { sha?: string; content?: string };
      if (typeof existing.sha === 'string') existingSha = existing.sha;
      if (typeof existing.content === 'string') {
        try {
          const parsed = JSON.parse(base64ToUtf8(existing.content)) as Partial<ModelsManifestFile>;
          if (parsed && typeof parsed.models === 'object' && parsed.models) {
            merged = { version: 1, models: { ...parsed.models } };
          }
        } catch {
          // Overwrite malformed manifest cleanly
        }
      }
    } else if (headRes.status !== 404) {
      return { ok: false, message: `Manifest check failed (HTTP ${headRes.status}).` };
    }

    for (const [k, v] of Object.entries(entries)) {
      const normKey = k.replace(/\.glb$/i, '').toLowerCase();
      merged.models[normKey] = v;
    }

    const bodyText = `${JSON.stringify(merged, null, 2)}\n`;
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: 'Update models_manifest.json calibrations',
        content: utf8ToBase64(bodyText),
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      return { ok: false, message: `Manifest commit failed (HTTP ${putRes.status}).` };
    }
    return {
      ok: true,
      path: targetPath,
      message: `Synced ${Object.keys(entries).length} manifest calibration(s) to ${targetPath}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? `Manifest error: ${err.message}` : 'Manifest sync failed.',
    };
  }
}

export interface BatchGlbUploadItem {
  fileName: string;
  bytes: ArrayBuffer;
  manifestEntry: GlbManifestEntry;
}

/** Upload multiple .glb models sequentially (skipping >20 MB) and commit updated models_manifest.json. */
export async function uploadGlbBatchToGithub(params: {
  config: GithubSyncConfig;
  items: BatchGlbUploadItem[];
  onProgress?: (idx: number, total: number, fileName: string) => void;
}): Promise<{
  ok: boolean;
  uploaded: string[];
  failed: Array<{ fileName: string; error: string }>;
  manifestResult?: GithubUploadResult;
  message: string;
}> {
  const { config, items, onProgress } = params;
  const uploaded: string[] = [];
  const failed: Array<{ fileName: string; error: string }> = [];
  const manifestEntries: Record<string, GlbManifestEntry> = {};

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    onProgress?.(i + 1, items.length, it.fileName);
    const res = await uploadGlbToGithub({
      config,
      fileName: it.fileName,
      bytes: it.bytes,
    });
    if (res.ok) {
      uploaded.push(it.fileName);
      manifestEntries[it.fileName] = it.manifestEntry;
    } else {
      failed.push({ fileName: it.fileName, error: res.message });
    }
  }

  let manifestResult: GithubUploadResult | undefined;
  if (Object.keys(manifestEntries).length > 0) {
    manifestResult = await commitGlbManifestToGithub({ config, entries: manifestEntries });
  }

  const ok = uploaded.length > 0 && failed.length === 0 && (manifestResult?.ok ?? true);
  const parts: string[] = [];
  if (uploaded.length > 0) parts.push(`Synced ${uploaded.length} GLB${uploaded.length === 1 ? '' : 's'} + manifest`);
  if (failed.length > 0) parts.push(`${failed.length} failed (${failed[0].fileName}: ${failed[0].error})`);
  if (manifestResult && !manifestResult.ok) parts.push(manifestResult.message);

  return {
    ok,
    uploaded,
    failed,
    manifestResult,
    message: parts.join(' • ') || 'Nothing to upload.',
  };
}
