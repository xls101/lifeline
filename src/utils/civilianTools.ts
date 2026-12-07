import type { AidNode, BlackoutZone, HumanitarianRedline, LocalizedText } from '../types/schema';
import { haversineDistanceKm } from './spatialUtils';

export interface SafeRoutePlan {
  targetAid: AidNode;
  directDistanceKm: number;
  routeDistanceKm: number;
  estimatedWalkMinutes: number;
  estimatedDriveMinutes?: number;
  usedRoadGraph?: boolean;
  bearingDeg: number;
  cardinal: LocalizedText;
  detourTriggered: boolean;
  avoidedZonesCount: number;
  waypoints: [number, number][]; // [lng, lat][]
}

const CARDINALS: Array<{ min: number; max: number; zh: string; en: string }> = [
  { min: 0, max: 22.5, zh: '正北', en: 'N' },
  { min: 22.5, max: 67.5, zh: '东北', en: 'NE' },
  { min: 67.5, max: 112.5, zh: '正东', en: 'E' },
  { min: 112.5, max: 157.5, zh: '东南', en: 'SE' },
  { min: 157.5, max: 202.5, zh: '正南', en: 'S' },
  { min: 202.5, max: 247.5, zh: '西南', en: 'SW' },
  { min: 247.5, max: 292.5, zh: '正西', en: 'W' },
  { min: 292.5, max: 337.5, zh: '西北', en: 'NW' },
  { min: 337.5, max: 360.1, zh: '正北', en: 'N' },
];

/** 计算起点到终点的初始正北顺时针罗盘方位角 (0..360°) */
export function computeCompassBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rad = Math.PI / 180;
  const p1 = lat1 * rad;
  const p2 = lat2 * rad;
  const dl = (lng2 - lng1) * rad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function formatCardinal(bearingDeg: number): LocalizedText {
  const hit = CARDINALS.find((c) => bearingDeg >= c.min && bearingDeg < c.max) ?? CARDINALS[0];
  return { zh: hit.zh, en: hit.en };
}

function pointToSegmentDistKm(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { distKm: number; projX: number; projY: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-10) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projX = ax + dx * t;
  const projY = ay + dy * t;
  return {
    distKm: haversineDistanceKm(py, px, projY, projX),
    projX,
    projY,
    t,
  };
}

/**
 * 纯本地零上报避险路径规划：
 * 围绕已知红线受损点与高危信息黑洞中心计算绕行折线，严禁向任何外部路由服务器发送用户坐标。
 */
export function computeSafeBearingRoute(
  originLat: number,
  originLng: number,
  aidNodes: AidNode[],
  redlines: HumanitarianRedline[],
  blackouts: BlackoutZone[],
  preferredAidId?: string,
): SafeRoutePlan[] {
  const candidates = (preferredAidId
    ? aidNodes.filter((a) => a.id === preferredAidId)
    : aidNodes
  )
    .map((node) => ({
      node,
      directKm: haversineDistanceKm(originLat, originLng, node.lat, node.lng),
    }))
    .sort((a, b) => a.directKm - b.directKm)
    .slice(0, 4);

  // 构建高危避让中心（毁伤基础设施核心 ~1.2km + 全断网黑洞中心缓冲 ~12%半径）
  const hazards: Array<{ lng: number; lat: number; bufferKm: number }> = [
    ...redlines
      .filter((r) => r.status === 'destroyed' || r.status === 'damaged' || r.status === 'suspended')
      .map((r) => ({ lng: r.lng, lat: r.lat, bufferKm: 1.6 })),
    ...blackouts
      .filter((b) => b.severity === 'total_blackout')
      .map((b) => ({ lng: b.lng, lat: b.lat, bufferKm: Math.min(14, Math.max(2.5, b.radiusKm * 0.14)) })),
  ];

  return candidates.map(({ node, directKm }) => {
    const waypoints: [number, number][] = [
      [originLng, originLat],
      [node.lng, node.lat],
    ];
    let avoidedZonesCount = 0;

    // 仅在 0..1 内部线段段检测是否穿过高危缓冲，并沿切向侧移绕开
    if (directKm > 0.3 && directKm < 600) {
      const inserted: Array<{ t: number; pt: [number, number] }> = [];
      for (const hz of hazards) {
        const hit = pointToSegmentDistKm(hz.lng, hz.lat, originLng, originLat, node.lng, node.lat);
        if (hit.t > 0.08 && hit.t < 0.92 && hit.distKm < hz.bufferKm) {
          avoidedZonesCount += 1;
          // 按线段正交法向量将航路点推离危险缓冲边缘
          const segDx = node.lng - originLng;
          const segDy = node.lat - originLat;
          const segLen = Math.hypot(segDx, segDy) || 1;
          const nx = -segDy / segLen;
          const ny = segDx / segLen;
          const sideSign =
            (hit.projX - hz.lng) * nx + (hit.projY - hz.lat) * ny >= 0 ? 1 : -1;
          const pushDeg = (hz.bufferKm * 1.35) / 111.0;
          const wx = hz.lng + sideSign * nx * pushDeg;
          const wy = Math.max(-85, Math.min(85, hz.lat + sideSign * ny * pushDeg));
          inserted.push({ t: hit.t, pt: [wx, wy] });
        }
      }
      if (inserted.length > 0) {
        inserted.sort((a, b) => a.t - b.t);
        waypoints.splice(1, 0, ...inserted.slice(0, 3).map((i) => i.pt));
      }
    }

    let routeDistanceKm = 0;
    for (let i = 0; i < waypoints.length - 1; i += 1) {
      routeDistanceKm += haversineDistanceKm(
        waypoints[i][1],
        waypoints[i][0],
        waypoints[i + 1][1],
        waypoints[i + 1][0],
      );
    }

    const firstTarget = waypoints[1];
    const bearingDeg = computeCompassBearingDeg(
      originLat,
      originLng,
      firstTarget[1],
      firstTarget[0],
    );

    return {
      targetAid: node,
      directDistanceKm: directKm,
      routeDistanceKm,
      estimatedWalkMinutes: Math.max(2, Math.round((routeDistanceKm / 4.2) * 60)),
      bearingDeg,
      cardinal: formatCardinal(bearingDeg),
      detourTriggered: avoidedZonesCount > 0,
      avoidedZonesCount,
      waypoints,
    };
  });
}

export interface CompactSmsOptions {
  lat?: number | null;
  lng?: number | null;
  landmark?: string;
  peopleCount: number;
  needs: string[];
  bloodType?: string;
}

/**
 * 构建 2G 单条短信可达（严格 <= 120 字节纯 ASCII）超短求救编码载荷
 */
export function buildCompactSosSmsPayload(opts: CompactSmsOptions): string {
  const locPart =
    typeof opts.lat === 'number' && typeof opts.lng === 'number'
      ? `@${opts.lat.toFixed(4)},${opts.lng.toFixed(4)}`
      : `@${(opts.landmark || 'UNKNOWN').replace(/[^\x20-\x7E]/g, '').slice(0, 22) || 'LOC'}`;
  const needPart = opts.needs.length > 0 ? opts.needs.slice(0, 3).join(',') : 'SOS';
  const bloodPart = opts.bloodType ? ` B:${opts.bloodType.slice(0, 4)}` : '';
  const raw = `LF-SOS ${locPart} P:${Math.max(1, Math.min(999, opts.peopleCount))} NEED:${needPart}${bloodPart} NO-NET`;
  return raw.slice(0, 120);
}

export function buildSmsHref(phone: string, body: string): string {
  const cleanPhone = phone.replace(/[^\d+*#]/g, '');
  return `sms:${cleanPhone}?body=${encodeURIComponent(body)}`;
}

/**
 * 纯前端 Web Audio API 高穿透脉冲求生电子哨 (3.15kHz + 3.42kHz 双音节律)
 * 不使用任何麦克风权限、不产生任何网络流量。
 */
export class RescuerAudioBeacon {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private running = false;

  isActive(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.running = true;

    const triggerPulse = () => {
      if (!this.ctx || !this.running) return;
      const now = this.ctx.currentTime;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.32, now + 0.03);
      gain.gain.setValueAtTime(0.32, now + 0.48);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      gain.connect(this.ctx.destination);

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(3150, now);
      osc2.frequency.setValueAtTime(3420, now);
      osc1.connect(gain);
      osc2.connect(gain);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.58);
      osc2.stop(now + 0.58);
    };

    triggerPulse();
    this.timer = window.setInterval(triggerPulse, 950);
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
