/**
 * 基于 IndexedDB + Service Worker 安全注册的真离线仓储工具 v3
 * - 彻底摆脱 localStorage 5MB 配额限制，原生存储十万级二进制点云（.bin）与高精度省界 JSON
 * - HTTPS / localhost 安全上下文下注册 Workbox SW；HTTP IP 下静默跳过 SW 并由 IndexedDB 独立完成离线兜底
 */

const IDB_NAME = 'sp_offline_idb_v3';
const IDB_STORE = 'blobs';
const LEGACY_LS_PREFIXES = ['sp_offline_cache_v1_', 'sp_offline_cache_v2_'];

export const TOTAL_CORE_OFFLINE_ENTRIES = 11;

const CORE_JSON_ENTRIES: Array<{ key: string; url: string }> = [
  { key: 'meta', url: './data/meta.json' },
  { key: 'conflicts', url: './data/conflicts.json' },
  { key: 'aid_nodes', url: './data/aid_nodes.json' },
  { key: 'blackouts', url: './data/blackouts.json' },
  { key: 'redlines', url: './data/redlines.json' },
  { key: 'daily_trends', url: './data/daily_trends.json' },
  { key: 'admin_regions', url: './data/admin_regions.json' },
  { key: 'pointcloud_meta', url: './data/pointcloud_meta.json' },
  { key: 'live_telemetry', url: './data/live_telemetry.json' },
];

const CORE_BIN_ENTRIES: Array<{ key: string; url: string }> = [
  { key: 'casualty_killed_bin', url: './data/casualty_killed.bin' },
  { key: 'casualty_injured_bin', url: './data/casualty_injured.bin' },
];

interface StoredRecord {
  key: string;
  kind: 'json' | 'bin';
  bytes: number;
  cachedAt: string;
  versionTag?: string;
  payload: unknown;
}

export interface OfflineCacheStats {
  entryCount: number;
  totalEntriesExpected: number;
  totalBytes: number;
  lastCachedAt: string | null;
  keys: string[];
}

export interface OfflineFetchOptions {
  /** 当在线已拉取的最新数据集版本戳（如 meta.lastSyncedAt）与本地匹配时直接毫秒级复用 IndexedDB */
  versionTag?: string;
}

let sharedDbPromise: Promise<IDBDatabase> | null = null;
let activeDatasetVersion: string | undefined;

export function setActiveDatasetVersion(versionTag?: string): void {
  if (versionTag) activeDatasetVersion = versionTag;
}

function purgeLegacyLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const rm: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && LEGACY_LS_PREFIXES.some((p) => k.startsWith(p))) {
        rm.push(k);
      }
    }
    rm.forEach((k) => localStorage.removeItem(k));
  } catch {
    // 忽略无痕模式或配额受限访问异常
  }
}

function openIdb(): Promise<IDBDatabase> {
  if (sharedDbPromise) return sharedDbPromise;
  sharedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      sharedDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        sharedDbPromise = null;
      };
      db.onclose = () => {
        sharedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      sharedDbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return sharedDbPromise;
}

async function idbPut(record: StoredRecord): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet(key: string): Promise<StoredRecord | undefined> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result as StoredRecord | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAllMeta(): Promise<OfflineCacheStats> {
  try {
    const db = await openIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredRecord[]) ?? [];
        let totalBytes = 0;
        let lastCachedAt: string | null = null;
        const keys: string[] = [];
        for (const r of rows) {
          keys.push(r.key);
          totalBytes += r.bytes || 0;
          if (r.cachedAt && (!lastCachedAt || r.cachedAt > lastCachedAt)) {
            lastCachedAt = r.cachedAt;
          }
        }
        resolve({
          entryCount: rows.length,
          totalEntriesExpected: TOTAL_CORE_OFFLINE_ENTRIES,
          totalBytes,
          lastCachedAt,
          keys,
        });
      };
      req.onerror = () => {
        resolve({
          entryCount: 0,
          totalEntriesExpected: TOTAL_CORE_OFFLINE_ENTRIES,
          totalBytes: 0,
          lastCachedAt: null,
          keys: [],
        });
      };
    });
  } catch {
    return {
      entryCount: 0,
      totalEntriesExpected: TOTAL_CORE_OFFLINE_ENTRIES,
      totalBytes: 0,
      lastCachedAt: null,
      keys: [],
    };
  }
}

async function idbClearAll(): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // 忽略受限存储异常
  }
}

/** 安全注册 Service Worker（仅限安全上下文，HTTP IP 下静默跳过） */
export function registerOfflineSupport(): void {
  purgeLegacyLocalStorage();
  if (typeof window === 'undefined') return;
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 静默忽略非致命 SW 注册失败，依赖 IndexedDB 离线仓兜底
    });
  }
}

/** 从静态端点加载 JSON（支持基于 versionTag 毫秒级直读 IndexedDB，断网自动回退） */
export async function fetchWithOfflineFallback<T>(
  url: string,
  cacheKey: string,
  options?: OfflineFetchOptions,
): Promise<{ data: T; fromCache: boolean }> {
  const targetVer = options?.versionTag ?? activeDatasetVersion;
  if (cacheKey !== 'meta' && targetVer) {
    try {
      const fastHit = await idbGet(cacheKey);
      if (fastHit && fastHit.versionTag === targetVer && fastHit.payload !== undefined) {
        return { data: fastHit.payload as T, fromCache: false };
      }
    } catch {
      // 忽略 IDB 访问失败，继续走网络请求
    }
  }

  try {
    const response = await fetch(url, { cache: cacheKey === 'meta' ? 'no-cache' : 'default' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const rawText = await response.text();
    const data = JSON.parse(rawText) as T;
    const savedVer =
      cacheKey === 'meta' && data && typeof data === 'object' && 'lastSyncedAt' in data
        ? String((data as { lastSyncedAt?: string }).lastSyncedAt ?? '') || undefined
        : targetVer;
    if (cacheKey === 'meta' && savedVer) {
      activeDatasetVersion = savedVer;
    }
    idbPut({
      key: cacheKey,
      kind: 'json',
      bytes: rawText.length,
      cachedAt: new Date().toISOString(),
      versionTag: savedVer,
      payload: data,
    }).catch(() => {
      // 忽略私密浏览无 IndexedDB 权限的场景
    });
    return { data, fromCache: false };
  } catch {
    try {
      const hit = await idbGet(cacheKey);
      if (hit) {
        return { data: hit.payload as T, fromCache: true };
      }
    } catch {
      // 忽略读取异常
    }
    throw new Error(`Unable to fetch ${url} and no IndexedDB cache is available.`);
  }
}

/** 从静态端点加载二进制点云（.bin ArrayBuffer，支持 versionTag 瞬时命中 IndexedDB） */
export async function fetchBinaryWithOfflineFallback(
  url: string,
  cacheKey: string,
  options?: OfflineFetchOptions,
): Promise<{ buffer: ArrayBuffer; fromCache: boolean }> {
  const targetVer = options?.versionTag ?? activeDatasetVersion;
  if (targetVer) {
    try {
      const fastHit = await idbGet(cacheKey);
      if (fastHit && fastHit.versionTag === targetVer && fastHit.payload instanceof ArrayBuffer) {
        return { buffer: fastHit.payload, fromCache: false };
      }
    } catch {
      // 忽略异常，继续网络拉取
    }
  }

  try {
    const response = await fetch(url, { cache: 'default' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    idbPut({
      key: cacheKey,
      kind: 'bin',
      bytes: buffer.byteLength,
      cachedAt: new Date().toISOString(),
      versionTag: targetVer,
      payload: buffer,
    }).catch(() => {
      // 忽略存储配额限制
    });
    return { buffer, fromCache: false };
  } catch {
    try {
      const hit = await idbGet(cacheKey);
      if (hit && hit.payload instanceof ArrayBuffer) {
        return { buffer: hit.payload, fromCache: true };
      }
    } catch {
      // 忽略异常
    }
    throw new Error(`Unable to fetch binary ${url}`);
  }
}

/** 异步查询当前 IndexedDB 离线缓存统计 */
export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  return idbGetAllMeta();
}

/** 一键下载并完整保存全量 9 份 JSON + 2 份二进制 1:1 生命点云至 IndexedDB */
export async function precacheAllObservatoryData(): Promise<OfflineCacheStats> {
  for (const item of CORE_JSON_ENTRIES) {
    try {
      await fetchWithOfflineFallback<unknown>(item.url, item.key);
    } catch {
      // 继续缓存其余文件
    }
  }
  for (const binItem of CORE_BIN_ENTRIES) {
    try {
      await fetchBinaryWithOfflineFallback(binItem.url, binItem.key);
    } catch {
      // 继续缓存其余二进制流
    }
  }
  return idbGetAllMeta();
}

/** 清理全部离线缓存（IndexedDB + 遗留 localStorage + CacheStorage） */
export async function clearOfflineCache(): Promise<void> {
  purgeLegacyLocalStorage();
  await idbClearAll();
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      await caches.delete('lifeline-data-cache');
      await caches.delete('silent-pulse-data-cache');
    } catch {
      // 忽略异常
    }
  }
}

/** WebGL 运行能力检测（优先检测 webgl2，兼容 webgl） */
export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}
