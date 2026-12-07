import { addProtocol } from 'maplibre-gl';
import type { LocalizedText } from '../types/schema';

const TILE_DB_NAME = 'sp_offline_tiles_v4';
const TILE_STORE = 'tiles';
const TEMPLATE_STORAGE_KEY = 'sp_ofm_tile_template_v5';
const UPSTREAM_OFM_ORIGIN = 'https://tiles.openfreemap.org';

export function isStaticShowcaseHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return (
    h.endsWith('.github.io') ||
    h.endsWith('.pages.dev') ||
    h.endsWith('.netlify.app') ||
    h.endsWith('.vercel.app')
  );
}

function resolveTileProxyOrigin(): string {
  if (typeof window !== 'undefined' && window.location.port !== '5173' && !isStaticShowcaseHost()) {
    return `${window.location.origin}/ofm-tiles`;
  }
  return UPSTREAM_OFM_ORIGIN;
}

export interface RegionalTilePackSpec {
  id: string;
  title: LocalizedText;
  coverageNote: LocalizedText;
  bboxes: Array<{ minLat: number; minLng: number; maxLat: number; maxLng: number; zooms: number[] }>;
}

export const REGIONAL_OFFLINE_PACKS: RegionalTilePackSpec[] = [
  {
    id: 'gaza',
    title: { zh: '加沙地带全境街道与建筑离线包', en: 'Gaza Strip Full Street & Building Pack' },
    coverageNote: { zh: '覆盖加沙城/贾巴利亚/汗尤尼斯/拉法 z9–z14 全细节街区与建筑', en: 'Full z9–z14 streets & buildings across Gaza City to Rafah' },
    bboxes: [
      { minLat: 31.22, minLng: 34.21, maxLat: 31.6, maxLng: 34.57, zooms: [9, 10, 11, 12, 13] },
      { minLat: 31.46, minLng: 34.39, maxLat: 31.56, maxLng: 34.52, zooms: [14] },
      { minLat: 31.27, minLng: 34.22, maxLat: 31.38, maxLng: 34.35, zooms: [14] },
    ],
  },
  {
    id: 'ukraine_east',
    title: { zh: '乌东主要救护走廊离线包（哈尔科夫/第聂伯/扎波罗热）', en: 'Eastern Ukraine Relief Corridor Pack' },
    coverageNote: { zh: '覆盖主要避险铁路/公路走廊与城区 z9–z14 矢量街区', en: 'Core relief rail/highway corridors z9–z14 across Kharkiv/Dnipro' },
    bboxes: [
      { minLat: 49.94, minLng: 36.15, maxLat: 50.05, maxLng: 36.32, zooms: [10, 11, 12, 13, 14] },
      { minLat: 48.35, minLng: 34.85, maxLat: 48.56, maxLng: 35.22, zooms: [10, 11, 12, 13] },
      { minLat: 47.72, minLng: 35.02, maxLat: 47.92, maxLng: 35.32, zooms: [10, 11, 12] },
      { minLat: 48.18, minLng: 37.05, maxLat: 48.80, maxLng: 37.85, zooms: [9, 10, 11] },
    ],
  },
  {
    id: 'sudan',
    title: { zh: '苏丹喀土穆三镇与达尔富尔法希尔离线包', en: 'Sudan Khartoum Tri-City & El Fasher Pack' },
    coverageNote: { zh: '覆盖恩图曼/喀土穆水陆通道与法希尔枢纽 z10–z14 路网', en: 'Khartoum-Omdurman & El Fasher z10–z14 road & district vectors' },
    bboxes: [
      { minLat: 15.46, minLng: 32.48, maxLat: 15.68, maxLng: 32.64, zooms: [10, 11, 12, 13, 14] },
      { minLat: 13.56, minLng: 25.28, maxLat: 13.70, maxLng: 25.42, zooms: [10, 11, 12, 13] },
    ],
  },
  {
    id: 'levant_north',
    title: { zh: '黎巴嫩南部与叙利亚伊德利卜离线包', en: 'South Lebanon & NW Syria Idlib Pack' },
    coverageNote: { zh: '覆盖提尔/纳巴蒂耶/伊德利卜/阿特梅救护站周边 z10–z13', en: 'Tyre, Nabatieh & Idlib-Atmeh clinic corridors z10–z13' },
    bboxes: [
      { minLat: 33.18, minLng: 35.16, maxLat: 33.42, maxLng: 35.56, zooms: [10, 11, 12, 13] },
      { minLat: 35.84, minLng: 36.56, maxLat: 36.22, maxLng: 36.78, zooms: [10, 11, 12, 13] },
    ],
  },
  {
    id: 'myanmar',
    title: { zh: '缅甸曼德勒—实皆盆地离线街道包', en: 'Myanmar Mandalay–Sagaing Corridor Pack' },
    coverageNote: { zh: '覆盖伊洛瓦底江渡口与曼德勒城区 z10–z13 路网', en: 'Ayeyarwady river crossings & Mandalay z10–z13 street vectors' },
    bboxes: [{ minLat: 21.82, minLng: 95.88, maxLat: 22.08, maxLng: 96.22, zooms: [10, 11, 12, 13] }],
  },
];

let protocolRegistered = false;
let resolvedTileTemplate: string | null = null;

function deg2tile(lat: number, lng: number, zoom: number): [number, number] {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return [x, y];
}

export function enumeratePackTiles(spec: RegionalTilePackSpec): Array<{ z: number; x: number; y: number }> {
  const seen = new Set<string>();
  const out: Array<{ z: number; x: number; y: number }> = [];
  for (const box of spec.bboxes) {
    for (const z of box.zooms) {
      const [x0, y1] = deg2tile(box.minLat, box.minLng, z);
      const [x1, y0] = deg2tile(box.maxLat, box.maxLng, z);
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) {
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 1) {
          const k = `${z}/${x}/${y}`;
          if (!seen.has(k)) {
            seen.add(k);
            out.push({ z, x, y });
          }
        }
      }
    }
  }
  return out;
}

let sharedDbPromise: Promise<IDBDatabase> | null = null;
let knownOfflineKeys: Set<string> | null = null;
let keysHydratePromise: Promise<Set<string>> | null = null;

function openTileDb(): Promise<IDBDatabase> {
  if (sharedDbPromise) return sharedDbPromise;
  sharedDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      sharedDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(TILE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TILE_STORE)) {
        db.createObjectStore(TILE_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      sharedDbPromise = null;
      reject(req.error);
    };
  });
  return sharedDbPromise;
}

/** 启动后一次性把已下载的离线瓦片键索引加载到内存，避免日常在线缩放每块瓦片触发磁盘 IO */
async function ensureKnownKeys(): Promise<Set<string>> {
  if (knownOfflineKeys) return knownOfflineKeys;
  if (keysHydratePromise) return keysHydratePromise;
  keysHydratePromise = (async () => {
    try {
      const db = await openTileDb();
      return await new Promise<Set<string>>((resolve) => {
        const tx = db.transaction(TILE_STORE, 'readonly');
        const req = tx.objectStore(TILE_STORE).getAllKeys();
        req.onsuccess = () => {
          const s = new Set<string>((req.result as string[]) ?? []);
          knownOfflineKeys = s;
          resolve(s);
        };
        req.onerror = () => {
          const s = new Set<string>();
          knownOfflineKeys = s;
          resolve(s);
        };
      });
    } catch {
      const s = new Set<string>();
      knownOfflineKeys = s;
      return s;
    }
  })();
  return keysHydratePromise;
}

async function getTileFromIdb(key: string): Promise<ArrayBuffer | null> {
  try {
    const keySet = await ensureKnownKeys();
    if (!keySet.has(key)) return null;
    const db = await openTileDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(TILE_STORE, 'readonly');
      const req = tx.objectStore(TILE_STORE).get(key);
      req.onsuccess = () => {
        const rec = req.result as { buffer?: ArrayBuffer } | undefined;
        resolve(rec?.buffer ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function putTileInIdb(key: string, packId: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TILE_STORE, 'readwrite');
    tx.objectStore(TILE_STORE).put({ key, packId, bytes: buffer.byteLength, buffer });
    tx.oncomplete = () => {
      if (knownOfflineKeys) knownOfflineKeys.add(key);
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

let templatePromise: Promise<string> | null = null;

async function fetchPlanetTemplateJson(signal?: AbortSignal): Promise<string | null> {
  const proxyOrigin = resolveTileProxyOrigin();
  const candidates = proxyOrigin === UPSTREAM_OFM_ORIGIN
    ? [`${UPSTREAM_OFM_ORIGIN}/planet`]
    : [`${proxyOrigin}/planet`, `${UPSTREAM_OFM_ORIGIN}/planet`];

  for (const url of candidates) {
    try {
      const res = await fetch(url, { signal: signal ?? AbortSignal.timeout(4000) });
      if (res.ok) {
        const tj = (await res.json()) as { tiles?: string[] };
        if (tj.tiles?.[0]) {
          // 同源反代优先：将第三方域名重写至本地 /ofm-tiles 加速缓存，保护用户隐私且秒加载
          return tj.tiles[0].startsWith(UPSTREAM_OFM_ORIGIN) && proxyOrigin !== UPSTREAM_OFM_ORIGIN
            ? tj.tiles[0].replace(UPSTREAM_OFM_ORIGIN, proxyOrigin)
            : tj.tiles[0];
        }
      }
    } catch {
      // 回退上游或离线缓存
    }
  }
  return null;
}

async function resolveOfmTileTemplate(): Promise<string> {
  if (resolvedTileTemplate) return resolvedTileTemplate;
  if (typeof localStorage !== 'undefined') {
    const cached = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (cached && cached.includes('{z}/{x}/{y}')) {
      resolvedTileTemplate = cached;
      void (async () => {
        const latest = await fetchPlanetTemplateJson();
        if (latest) {
          resolvedTileTemplate = latest;
          try {
            localStorage.setItem(TEMPLATE_STORAGE_KEY, latest);
          } catch {
            // ignore
          }
        }
      })();
      return resolvedTileTemplate;
    }
  }
  if (!templatePromise) {
    templatePromise = (async () => {
      const latest = await fetchPlanetTemplateJson();
      if (latest) {
        resolvedTileTemplate = latest;
        try {
          localStorage.setItem(TEMPLATE_STORAGE_KEY, latest);
        } catch {
          // ignore
        }
      }
      return resolvedTileTemplate ?? `${resolveTileProxyOrigin()}/planet/20260225_001001_pt/{z}/{x}/{y}.pbf`;
    })();
  }
  return templatePromise;
}

/**
 * 向 MapLibre 注册极速 spofm:// 离线优先协议：
 * 在线浏览优先命中同源 Nginx /ofm-tiles/ 磁盘代理加速；下载离线瓦片包后毫秒级回落 IndexedDB 断网渲染。
 */
export function registerOfflineTileProtocol(): void {
  if (protocolRegistered) return;
  protocolRegistered = true;
  void ensureKnownKeys();
  void resolveOfmTileTemplate();

  addProtocol('spofm', async (params, abortController) => {
    if (params.url === 'spofm://planet') {
      const cachedTpl =
        resolvedTileTemplate ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem(TEMPLATE_STORAGE_KEY) : null);
      if (cachedTpl) {
        return {
          data: {
            tilejson: '3.0.0',
            name: 'OpenFreeMap Fast Cache',
            tiles: ['spofm://tile/{z}/{x}/{y}.pbf'],
            minzoom: 0,
            maxzoom: 14,
          },
        };
      }
      const fetched = await fetchPlanetTemplateJson(abortController.signal);
      if (fetched) {
        resolvedTileTemplate = fetched;
        try {
          localStorage.setItem(TEMPLATE_STORAGE_KEY, fetched);
        } catch {
          // ignore
        }
      }
      return {
        data: {
          tilejson: '3.0.0',
          name: 'OpenFreeMap Offline Cache',
          tiles: ['spofm://tile/{z}/{x}/{y}.pbf'],
          minzoom: 0,
          maxzoom: 14,
        },
      };
    }

    if (params.url.startsWith('spofm://fonts/')) {
      const fontRel = params.url.slice('spofm://fonts/'.length);
      const localFont = await getTileFromIdb(`font/${fontRel}`);
      if (localFont) {
        return { data: localFont };
      }
      const proxyUrl = `${resolveTileProxyOrigin()}/fonts/${fontRel}`;
      try {
        const resp = await fetch(proxyUrl, { signal: abortController.signal });
        if (resp.ok) {
          return { data: await resp.arrayBuffer() };
        }
      } catch {
        // 回退上游官方字体
      }
      if (proxyUrl.startsWith(UPSTREAM_OFM_ORIGIN)) {
        return { data: new ArrayBuffer(0) };
      }
      try {
        const upResp = await fetch(`${UPSTREAM_OFM_ORIGIN}/fonts/${fontRel}`, { signal: abortController.signal });
        if (upResp.ok) {
          return { data: await upResp.arrayBuffer() };
        }
      } catch {
        // 离线兜底
      }
      return { data: new ArrayBuffer(0) };
    }

    const match = params.url.match(/spofm:\/\/tile\/(\d+)\/(\d+)\/(\d+)\.pbf/);
    if (!match) {
      return { data: new ArrayBuffer(0) };
    }
    const key = `${match[1]}/${match[2]}/${match[3]}`;
    const localBuf = await getTileFromIdb(key);
    if (localBuf) {
      return { data: localBuf };
    }

    const tpl = await resolveOfmTileTemplate();
    const targetUrl = tpl
      .replace('{z}', match[1])
      .replace('{x}', match[2])
      .replace('{y}', match[3]);

    try {
      let resp = await fetch(targetUrl, { signal: abortController.signal });
      if (!resp.ok && targetUrl.includes('/ofm-tiles/')) {
        const upUrl = targetUrl.replace(`${window.location.origin}/ofm-tiles`, UPSTREAM_OFM_ORIGIN);
        resp = await fetch(upUrl, { signal: abortController.signal });
      }
      if (!resp.ok) {
        return { data: new ArrayBuffer(0) };
      }
      return { data: await resp.arrayBuffer() };
    } catch {
      return { data: new ArrayBuffer(0) };
    }
  });
}

export interface OfflineTileSummary {
  totalTiles: number;
  totalBytes: number;
  packCounts: Record<string, number>;
}

export async function getOfflineTileSummary(): Promise<OfflineTileSummary> {
  try {
    const db = await openTileDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(TILE_STORE, 'readonly');
      const req = tx.objectStore(TILE_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as Array<{ packId: string; bytes: number }>) ?? [];
        const packCounts: Record<string, number> = {};
        let totalBytes = 0;
        for (const r of rows) {
          totalBytes += r.bytes || 0;
          packCounts[r.packId] = (packCounts[r.packId] || 0) + 1;
        }
        resolve({ totalTiles: rows.length, totalBytes, packCounts });
      };
      req.onerror = () => {
        resolve({ totalTiles: 0, totalBytes: 0, packCounts: {} });
      };
    });
  } catch {
    return { totalTiles: 0, totalBytes: 0, packCounts: {} };
  }
}

export async function downloadRegionalTilePack(
  packId: string,
  onProgress?: (done: number, total: number) => void,
): Promise<OfflineTileSummary> {
  const spec = REGIONAL_OFFLINE_PACKS.find((p) => p.id === packId);
  if (!spec) throw new Error(`Unknown offline tile pack: ${packId}`);

  const tpl = await resolveOfmTileTemplate();
  const tiles = enumeratePackTiles(spec);
  let done = 0;

  // 分批并发拉取 6 路，避免触发公网并发限流
  const batchSize = 6;
  for (let i = 0; i < tiles.length; i += batchSize) {
    const batch = tiles.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (t) => {
        const key = `${t.z}/${t.x}/${t.y}`;
        const existing = await getTileFromIdb(key);
        if (!existing) {
          const url = tpl
            .replace('{z}', String(t.z))
            .replace('{x}', String(t.x))
            .replace('{y}', String(t.y));
          try {
            const resp = await fetch(url);
            if (resp.ok) {
              const buf = await resp.arrayBuffer();
              await putTileInIdb(key, packId, buf);
            }
          } catch {
            // 忽略单个瓦片错误
          }
        }
        done += 1;
        onProgress?.(done, tiles.length);
      }),
    );
  }

  // 随战区离线包同步缓存基础多语字形区间（拉丁/阿拉伯语/乌克兰西里尔/缅甸语），断网时街道名与医院标记不消失
  const fontOrigin = resolveTileProxyOrigin();
  const coreGlyphs = [
    'Noto%20Sans%20Regular/0-255.pbf',
    'Noto%20Sans%20Regular/1024-1279.pbf',
    'Noto%20Sans%20Regular/1536-1791.pbf',
    'Noto%20Sans%20Regular/4096-4351.pbf',
    'Noto%20Sans%20Bold/0-255.pbf',
    'Noto%20Sans%20Bold/1024-1279.pbf',
    'Noto%20Sans%20Bold/1536-1791.pbf',
  ];
  await Promise.all(
    coreGlyphs.map(async (rel) => {
      const fKey = `font/${rel}`;
      if (await getTileFromIdb(fKey)) return;
      try {
        const resp = await fetch(`${fontOrigin}/fonts/${rel}`);
        if (resp.ok) {
          await putTileInIdb(fKey, packId, await resp.arrayBuffer());
        }
      } catch {
        // 忽略单个字形块
      }
    }),
  );

  return getOfflineTileSummary();
}

export async function clearOfflineTilePacks(): Promise<void> {
  try {
    const db = await openTileDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(TILE_STORE, 'readwrite');
      tx.objectStore(TILE_STORE).clear();
      tx.oncomplete = () => {
        if (knownOfflineKeys) knownOfflineKeys.clear();
        resolve();
      };
      tx.onerror = () => {
        resolve();
      };
    });
  } catch {
    // 忽略
  }
}
