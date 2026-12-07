import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Compass,
  Copy,
  Database,
  Download,
  ExternalLink,
  HeartHandshake,
  LifeBuoy,
  MapPin,
  Maximize2,
  Navigation,
  PhoneCall,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type {
  AidNode,
  BlackoutZone,
  ConflictEvent,
  HumanitarianFundingPlan,
  HumanitarianRedline,
  Language,
} from '../types/schema';
import {
  CORRIDOR_STATUS_LABELS,
  THEATER_FILTER_OPTIONS,
  UI_COPY,
} from '../i18n/translations';
import {
  COUNTRY_EMERGENCY_HOTLINES,
  EMERGENCY_RADIO_BANDS,
  SMS_NEED_PRESETS,
} from '../data/emergencyDirectory';
import {
  GLIMMER_AND_POSTWAR_ECHOES,
  GO_BAG_ITEMS,
  ICRC_FAMILY_LINKS_URL,
  MULTILINGUAL_PHRASE_CARDS,
  SURVIVAL_GUIDES,
  UXO_VISUAL_IDENTIFICATION,
  type MultilingualPhraseCard,
  type UxoHazardItem,
} from '../data/survivalContent';
import {
  RescuerAudioBeacon,
  buildCompactSosSmsPayload,
  buildSmsHref,
  computeSafeBearingRoute,
  type SafeRoutePlan,
} from '../utils/civilianTools';
import { downloadOfflineSurvivalManual } from '../utils/offlineHandbook';
import {
  clearOfflineCache,
  getOfflineCacheStats,
  precacheAllObservatoryData,
  TOTAL_CORE_OFFLINE_ENTRIES,
  type OfflineCacheStats,
} from '../utils/offlineCache';
import {
  clearOfflineTilePacks,
  downloadRegionalTilePack,
  enumeratePackTiles,
  getOfflineTileSummary,
  REGIONAL_OFFLINE_PACKS,
  type OfflineTileSummary,
} from '../utils/offlineTiles';
import {
  fetchNearbyAidPois,
  fetchSafeStreetRoute,
  geocodeGlobalPlaces,
  locateClientResilient,
  type GeocodePlaceHit,
} from '../utils/dataService';
import type { NearbyOsmAidPoi } from '../types/schema';
import { fallbackZhEn, SHELL_COPY } from '../i18n/multilingualPack';
import { downloadTextFile, generateScannableQrSvgDataUrl } from '../utils/spatialUtils';

interface AidCenterModalProps {
  lang: Language;
  isOpen: boolean;
  initialTab?: 'router' | 'fieldkit' | 'survival' | 'family' | 'glimmer' | 'offline';
  pickedMapOrigin?: { lat: number; lng: number; nonce: number } | null;
  mapViewportCenter?: { lat: number; lng: number } | null;
  aidNodes: AidNode[];
  redlines: HumanitarianRedline[];
  blackouts: BlackoutZone[];
  humanitarianPlans?: HumanitarianFundingPlan[];
  selectedEvent: ConflictEvent | null;
  activeSafeRoute: SafeRoutePlan | null;
  onShowSafeRoute: (plan: SafeRoutePlan | null) => void;
  onRequestMapPinPick?: () => void;
  onClose: () => void;
  onOpenSos: () => void;
}

const ORG_FILTER_OPTIONS = ['ALL', 'MSF', 'ICRC', 'UNHCR', 'WCK', 'UNICEF'] as const;
const MODAL_GOBAG_KEY = 'sp_gobag_checked_v1';

function UxoSilhouetteGlyph({ shapeKey }: { shapeKey: UxoHazardItem['shapeKey'] }) {
  return (
    <svg viewBox="0 0 64 40" className="h-10 w-16 shrink-0 rounded bg-black/60 border border-rose-500/30 p-1">
      {shapeKey === 'butterfly' && (
        <g fill="#FB7185" stroke="#FECDD3" strokeWidth="1.2">
          <path d="M12,18 C16,7 28,9 32,18 C36,9 48,7 52,18 C47,29 36,27 32,22 C28,27 17,29 12,18 Z" />
          <rect x="29" y="13" width="6" height="14" rx="2" fill="#E11D48" />
        </g>
      )}
      {shapeKey === 'bomblet' && (
        <g>
          <circle cx="24" cy="22" r="9" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1.2" />
          <path d="M32,18 L54,8 M32,22 L56,22 M32,26 L53,33" stroke="#E2E8F0" strokeWidth="1.4" strokeDasharray="3 2" />
        </g>
      )}
      {shapeKey === 'mortar_tail' && (
        <g fill="#94A3B8" stroke="#F8FAFC" strokeWidth="1.1">
          <path d="M10,20 L38,14 L52,20 L38,26 Z" />
          <path d="M8,10 L18,16 M8,30 L18,24 M6,20 L16,20" stroke="#FB7185" strokeWidth="1.6" />
          <line x1="28" y1="32" x2="58" y2="32" stroke="#475569" strokeWidth="1.5" strokeDasharray="2 2" />
        </g>
      )}
      {shapeKey === 'tripwire' && (
        <g>
          <line x1="12" y1="10" x2="12" y2="34" stroke="#FB7185" strokeWidth="2.5" />
          <line x1="52" y1="10" x2="52" y2="34" stroke="#FB7185" strokeWidth="2.5" />
          <line x1="12" y1="22" x2="52" y2="22" stroke="#FDE047" strokeWidth="1.4" strokeDasharray="3 2" />
        </g>
      )}
    </svg>
  );
}

export const AidCenterModal: React.FC<AidCenterModalProps> = ({
  lang: rawLang,
  isOpen,
  initialTab,
  pickedMapOrigin,
  mapViewportCenter,
  aidNodes,
  redlines,
  blackouts,
  humanitarianPlans = [],
  selectedEvent,
  activeSafeRoute,
  onShowSafeRoute,
  onRequestMapPinPick,
  onClose,
  onOpenSos,
}) => {
  const lang = fallbackZhEn(rawLang);
  const shell = SHELL_COPY[rawLang] ?? SHELL_COPY.en;
  const copy = UI_COPY[rawLang] ?? UI_COPY[lang];
  const [activeTab, setActiveTab] = useState<'router' | 'fieldkit' | 'survival' | 'family' | 'glimmer' | 'offline'>(
    initialTab ?? 'fieldkit',
  );
  const [theaterFilter, setTheaterFilter] = useState('ALL');
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [checkedBag, setCheckedBag] = useState<Record<string, boolean>>({});
  const [breathPhase, setBreathPhase] = useState<'idle' | 'inhale' | 'hold' | 'exhale'>('idle');

  const [flashcard, setFlashcard] = useState<MultilingualPhraseCard | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [famName, setFamName] = useState('');
  const [famBirth, setFamBirth] = useState('');
  const [famOrigin, setFamOrigin] = useState('');
  const [famSafe, setFamSafe] = useState('');
  const [famNote, setFamNote] = useState('');
  const [copiedPayload, setCopiedPayload] = useState(false);

  // 本地零上报避险路由与 2G SMS / 声光信标状态
  const [originLat, setOriginLat] = useState<string>(() => String(selectedEvent?.lat ?? 31.5017));
  const [originLng, setOriginLng] = useState<string>(() => String(selectedEvent?.lng ?? 34.4668));
  const [gpsNotice, setGpsNotice] = useState('');
  const [locatingNow, setLocatingNow] = useState(false);
  const [placeSearch, setPlaceSearch] = useState('');
  const [placeHits, setPlaceHits] = useState<GeocodePlaceHit[]>([]);
  const [nearbyPois, setNearbyPois] = useState<NearbyOsmAidPoi[]>([]);
  const [roadEnriched, setRoadEnriched] = useState<Record<string, { waypoints: [number, number][]; km: number; mins: number; usedRoadGraph: boolean }>>({});
  const [preferredAidId, setPreferredAidId] = useState<string | undefined>(undefined);
  const [smsPhone, setSmsPhone] = useState('');
  const [smsLandmark, setSmsLandmark] = useState('');
  const [smsPeople, setSmsPeople] = useState(2);
  const [smsBlood, setSmsBlood] = useState('');
  const [smsNeeds, setSmsNeeds] = useState<string[]>(['MED']);
  const [smsCopied, setSmsCopied] = useState(false);
  const [whistleOn, setWhistleOn] = useState(false);
  const [strobeOn, setStrobeOn] = useState(false);
  const [strobeLit, setStrobeLit] = useState(false);
  const audioBeaconRef = useRef<RescuerAudioBeacon | null>(null);

  const [cacheStats, setCacheStats] = useState<OfflineCacheStats>({
    entryCount: 0,
    totalEntriesExpected: TOTAL_CORE_OFFLINE_ENTRIES,
    totalBytes: 0,
    lastCachedAt: null,
    keys: [],
  });
  const [tileStats, setTileStats] = useState<OfflineTileSummary>({
    totalTiles: 0,
    totalBytes: 0,
    packCounts: {},
  });
  const [downloadingPackId, setDownloadingPackId] = useState<string | null>(null);
  const [packProgress, setPackProgress] = useState<string>('');
  const [cacheBusy, setCacheBusy] = useState(false);

  useEffect(() => {
    audioBeaconRef.current = new RescuerAudioBeacon();
    try {
      const saved = localStorage.getItem(MODAL_GOBAG_KEY);
      if (saved) setCheckedBag(JSON.parse(saved));
    } catch {
      // ignore
    }
    return () => {
      audioBeaconRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (pickedMapOrigin) {
      setOriginLat(pickedMapOrigin.lat.toFixed(5));
      setOriginLng(pickedMapOrigin.lng.toFixed(5));
      setActiveTab('fieldkit');
      setGpsNotice(
        lang === 'zh'
          ? `已从地图直选锁定起点：${pickedMapOrigin.lat.toFixed(5)}, ${pickedMapOrigin.lng.toFixed(5)}`
          : `Map pin origin set: ${pickedMapOrigin.lat.toFixed(5)}, ${pickedMapOrigin.lng.toFixed(5)}`,
      );
    }
  }, [pickedMapOrigin?.nonce, lang]);

  // 全球任意地点搜索（GeoNames 离线 + Photon OSM 街道解析）
  useEffect(() => {
    const q = placeSearch.trim();
    if (q.length < 2) {
      setPlaceHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      geocodeGlobalPlaces(q, rawLang).then(setPlaceHits).catch(() => {});
    }, 280);
    return () => window.clearTimeout(timer);
  }, [placeSearch, rawLang]);

  useEffect(() => {
    if (selectedEvent && !pickedMapOrigin) {
      setOriginLat(selectedEvent.lat.toFixed(4));
      setOriginLng(selectedEvent.lng.toFixed(4));
    }
  }, [selectedEvent?.id]);

  useEffect(() => {
    if (!strobeOn) {
      setStrobeLit(false);
      return;
    }
    const seq = [220, 200, 220, 200, 220, 420, 620, 200, 620, 200, 620, 420, 220, 200, 220, 200, 220, 1200];
    let step = 0;
    let alive = true;
    let t = 0;
    const nextFlash = () => {
      if (!alive) return;
      setStrobeLit(step % 2 === 0);
      const ms = seq[step % seq.length];
      step += 1;
      t = window.setTimeout(nextFlash, ms);
    };
    nextFlash();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [strobeOn]);

  useEffect(() => {
    if (isOpen && activeTab === 'offline') {
      getOfflineCacheStats().then(setCacheStats).catch(() => {});
      getOfflineTileSummary().then(setTileStats).catch(() => {});
    }
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (breathPhase === 'idle') return;
    const ms = breathPhase === 'inhale' ? 4000 : breathPhase === 'hold' ? 7000 : 8000;
    const nextMap = {
      inhale: 'hold',
      hold: 'exhale',
      exhale: 'inhale',
    } as const;
    const timer = window.setTimeout(() => {
      setBreathPhase(nextMap[breathPhase]);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [breathPhase]);

  const filteredAid = useMemo(() => {
    return aidNodes.filter((n) => {
      if (theaterFilter !== 'ALL' && n.theaterKey !== theaterFilter) return false;
      if (orgFilter !== 'ALL' && n.orgType !== orgFilter) return false;
      return true;
    });
  }, [aidNodes, theaterFilter, orgFilter]);

  const familyPayload = useMemo(() => {
    const clean = (s: string) => s.trim() || 'N/A';
    return [
      'LIFELINE-RFL-v1',
      `NAME:${clean(famName)}`,
      `YOB:${clean(famBirth)}`,
      `ORIGIN:${clean(famOrigin)}`,
      `SAFE_PT:${clean(famSafe)}`,
      `MED_NOTE:${clean(famNote)}`,
      `TS:${new Date().toISOString().slice(0, 16)}Z`,
    ].join(' | ');
  }, [famName, famBirth, famOrigin, famSafe, famNote]);

  const familyQrUrl = useMemo(() => generateScannableQrSvgDataUrl(familyPayload), [familyPayload]);

  const mergedRouteCandidates = useMemo<AidNode[]>(() => {
    const dynNodes: AidNode[] = nearbyPois.map((p) => ({
      id: p.id,
      name: { zh: `[OSM ${p.orgType}] ${p.nameZh}`, en: `[OSM ${p.orgType}] ${p.nameEn}` },
      orgType: 'MSF',
      theaterKey: 'dynamic_local',
      region: { zh: `OSM 实景设施 (${p.distanceKm} km)`, en: `Local OSM POI (${p.distanceKm} km)` },
      lat: p.lat,
      lng: p.lng,
      coverageRadiusKm: 15,
      verifiedStatus: 'verified_active',
      supplies: [{ zh: '急救医疗/水电/避险', en: 'Local Medical / Shelter' }],
      transparencyNote: { zh: '直接源自 OpenStreetMap 离线本地矢量层提取', en: 'Extracted directly from local cached OSM z14 vector tiles' },
      officialUrl: 'https://www.openstreetmap.org',
      activeCorridorStatus: 'open',
    }));
    return [...dynNodes, ...aidNodes];
  }, [nearbyPois, aidNodes]);

  const safeRoutes = useMemo(() => {
    const lat = Number(originLat);
    const lng = Number(originLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const base = computeSafeBearingRoute(lat, lng, mergedRouteCandidates, redlines, blackouts, preferredAidId);
    return base.map((r) => {
      const enr = roadEnriched[r.targetAid.id];
      if (!enr) return r;
      return {
        ...r,
        waypoints: enr.waypoints,
        routeDistanceKm: enr.km,
        estimatedWalkMinutes: enr.mins,
        usedRoadGraph: enr.usedRoadGraph,
        estimatedDriveMinutes: Math.max(1, Math.round((enr.km / 38) * 60)),
      };
    });
  }, [originLat, originLng, mergedRouteCandidates, redlines, blackouts, preferredAidId, roadEnriched]);

  // 自动拉取起点周围真实 OSM 医院/诊所/避难POI，并为最近 4 个目标演算沿真实街道绕行的安全路线
  useEffect(() => {
    if (!isOpen || activeTab !== 'fieldkit') return;
    const oLat = Number(originLat);
    const oLng = Number(originLng);
    if (!Number.isFinite(oLat) || !Number.isFinite(oLng)) return;

    let alive = true;
    fetchNearbyAidPois(oLat, oLng, 12).then((pois) => {
      if (alive) setNearbyPois(pois);
    });
    return () => {
      alive = false;
    };
  }, [isOpen, activeTab, originLat, originLng]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'fieldkit') return;
    const oLat = Number(originLat);
    const oLng = Number(originLng);
    if (!Number.isFinite(oLat) || !Number.isFinite(oLng)) return;

    const hazards = [
      ...redlines
        .filter((r) => r.status === 'destroyed' || r.status === 'damaged' || r.status === 'suspended')
        .map((r) => ({ lat: r.lat, lng: r.lng, bufferKm: 1.6 })),
      ...blackouts
        .filter((b) => b.severity === 'total_blackout')
        .map((b) => ({ lat: b.lat, lng: b.lng, bufferKm: Math.min(14, Math.max(2.5, b.radiusKm * 0.14)) })),
    ];

    const targets = (preferredAidId ? mergedRouteCandidates.filter((a) => a.id === preferredAidId) : mergedRouteCandidates)
      .map((node) => ({
        node,
        d: Math.hypot(node.lat - oLat, node.lng - oLng),
      }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);

    let alive = true;
    for (const { node } of targets) {
      fetchSafeStreetRoute({
        originLat: oLat,
        originLng: oLng,
        destLat: node.lat,
        destLng: node.lng,
        hazards,
      }).then((res) => {
        if (!alive || !res || !res.waypoints || res.waypoints.length < 2) return;
        setRoadEnriched((prev) => ({
          ...prev,
          [node.id]: {
            waypoints: res.waypoints,
            km: res.routeDistanceKm,
            mins: res.estimatedWalkMinutes,
            usedRoadGraph: res.usedRoadGraph,
          },
        }));
      });
    }
    return () => {
      alive = false;
    };
  }, [isOpen, activeTab, originLat, originLng, mergedRouteCandidates, redlines, blackouts, preferredAidId]);

  const smsPayload = useMemo(() => {
    const lat = Number(originLat);
    const lng = Number(originLng);
    return buildCompactSosSmsPayload({
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      landmark: smsLandmark,
      peopleCount: smsPeople,
      needs: smsNeeds,
      bloodType: smsBlood,
    });
  }, [originLat, originLng, smsLandmark, smsPeople, smsNeeds, smsBlood]);

  if (!isOpen) return null;

  const handleLocateLocal = async () => {
    setLocatingNow(true);
    setRoadEnriched({});
    setGpsNotice(
      lang === 'zh'
        ? '全球四重定位解析中（优先本机 GPS，遇限制自动切换本机同源离线 GeoIP）...'
        : 'Resolving location (GPS with instant offline GeoIP fallback)...',
    );
    const fix = await locateClientResilient();
    setLocatingNow(false);
    setOriginLat(fix.lat.toFixed(5));
    setOriginLng(fix.lng.toFixed(5));
    if (fix.method === 'browser_gps') {
      setGpsNotice(
        lang === 'zh'
          ? `已锁定高精度本机 GPS (±${fix.accuracyMeters ?? 15}m) · 零坐标外传`
          : `Live GPS locked (±${fix.accuracyMeters ?? 15}m) · Zero-upload`,
      );
    } else if (fix.method === 'geoip_offline') {
      setGpsNotice(
        lang === 'zh'
          ? `已通过本机离线 GeoIP 定位：${fix.city || fix.countryCode || ''} (约±${fix.accuracyKm ?? 12}km · 可用下方街道搜索或“地图点选”精修至路口)`
          : `Localized via Zero-Upload GeoIP: ${fix.city || fix.countryCode || ''} (refine by street search or map pin below)`,
      );
    } else {
      setGpsNotice(
        lang === 'zh'
          ? `已切换默认战区安全中心坐标，您可通过下方全球街道搜索或直接在地图点选任何国家/城市`
          : `Defaulted to regional hub; search any global street or pin on map below.`,
      );
    }
  };

  const toggleWhistle = () => {
    if (!audioBeaconRef.current) return;
    if (whistleOn) {
      audioBeaconRef.current.stop();
      setWhistleOn(false);
    } else {
      audioBeaconRef.current.start();
      setWhistleOn(true);
    }
  };

  const handleDownloadTilePack = async (packId: string) => {
    setDownloadingPackId(packId);
    setPackProgress('0%');
    try {
      const next = await downloadRegionalTilePack(packId, (done, total) => {
        setPackProgress(`${done}/${total}`);
      });
      setTileStats(next);
    } finally {
      setDownloadingPackId(null);
      setPackProgress('');
    }
  };

  const toggleBag = (id: string) => {
    setCheckedBag((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(MODAL_GOBAG_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const speakPhrase = (text: string, bcp47: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = bcp47;
    utter.rate = 0.88;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(familyPayload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadQrSvg = () => {
    if (!familyQrUrl) return;
    const rawSvg = decodeURIComponent(familyQrUrl.replace('data:image/svg+xml;charset=utf-8,', ''));
    downloadTextFile('lifeline-family-qr.svg', rawSvg, 'image/svg+xml;charset=utf-8');
  };

  const handlePrecacheAll = async () => {
    setCacheBusy(true);
    const stats = await precacheAllObservatoryData();
    setCacheStats(stats);
    setCacheBusy(false);
  };

  const handleClearCache = async () => {
    setCacheBusy(true);
    await clearOfflineCache();
    const stats = await getOfflineCacheStats();
    setCacheStats(stats);
    setCacheBusy(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.aidModal.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-md"
    >
      {/* 全屏高对比大字多语言急救求助闪卡 */}
      {flashcard && (
        <div className="fixed inset-0 z-[60] bg-black text-white flex flex-col justify-between p-5 sm:p-10 overflow-y-auto">
          <div className="flex items-center justify-between gap-3 border-b border-white/20 pb-4">
            <h2 className="text-xl sm:text-2xl font-bold text-rose-400">
              {flashcard.situation[lang]}
            </h2>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setFlashcard(null);
              }}
              className="rounded-xl bg-white/15 hover:bg-white/25 px-4 py-2 text-sm font-semibold flex items-center gap-2"
            >
              <X className="h-4 w-4" />
              <span>{copy.aidModal.exitFullscreen}</span>
            </button>
          </div>

          <div className="my-auto py-6 space-y-5 max-w-4xl mx-auto w-full">
            {(
              [
                ['ZH', flashcard.zh, 'zh-CN', false],
                ['EN', flashcard.en, 'en-US', false],
                ['AR', flashcard.ar, 'ar-SA', true],
                ['UK', flashcard.uk, 'uk-UA', false],
                ['MY', flashcard.my, 'my-MM', false],
              ] as const
            ).map(([code, txt, speechLang, isRtl]) => (
              <div
                key={code}
                dir={isRtl ? 'rtl' : 'ltr'}
                className="rounded-2xl border-2 border-white/25 bg-zinc-950 p-4 sm:p-5 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <span className="inline-block rounded bg-emerald-500 text-black font-mono font-bold px-2 py-0.5 text-xs">
                    {code}
                  </span>
                  <div className="text-2xl sm:text-3xl font-bold leading-snug tracking-tight">
                    {txt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => (isSpeaking ? stopSpeech() : speakPhrase(txt, speechLang))}
                  className="shrink-0 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 p-3 text-emerald-300"
                  title={isSpeaking ? copy.aidModal.stopSpeakBtn : copy.aidModal.speakBtn}
                >
                  {isSpeaking ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 主中心模态框 */}
      <div className="lf-panel-outer w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        <div className="shrink-0 px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3 bg-black/30">
          <div>
            <div className="flex items-center gap-2">
              <HeartHandshake className="h-5 w-5 text-emerald-400" />
              <h2 className="text-base sm:text-lg font-bold text-slate-50">{copy.aidModal.title}</h2>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">{copy.aidModal.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-slate-200 transition"
            aria-label="Close Hub"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shrink-0 px-5 py-2.5 border-b border-white/10 flex flex-wrap items-center gap-1.5 bg-black/20">
          {(
            [
              ['router', copy.aidModal.tabRouter],
              ['fieldkit', copy.aidModal.tabFieldKit],
              ['survival', copy.aidModal.tabSurvival],
              ['family', copy.aidModal.tabFamily],
              ['glimmer', copy.aidModal.tabGlimmer],
              ['offline', copy.aidModal.tabOffline],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                activeTab === tab
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'bg-white/[0.04] text-slate-300 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* 全屏屏幕 SOS 频闪遮罩 */}
        {strobeOn && (
          <div
            onClick={() => setStrobeOn(false)}
            className={`fixed inset-0 z-[70] flex flex-col items-center justify-center cursor-pointer transition-colors duration-75 ${
              strobeLit ? 'bg-white text-black' : 'bg-black text-white'
            }`}
          >
            <div className="text-5xl font-mono font-black tracking-widest">SOS</div>
            <div className="mt-4 text-sm font-bold px-4 py-2 border border-current rounded-lg">
              {lang === 'zh' ? '轻触屏幕任意处立即停止频闪' : 'Tap anywhere to stop SOS strobe'}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'router' && (
            <div className="space-y-4">
              {/* UN OCHA FTS 2026 实时战区资金缺口与急需物资 */}
              {humanitarianPlans.length > 0 && (
                <div className="rounded-2xl border border-amber-500/25 bg-black/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-200">
                      {lang === 'zh'
                        ? 'UN OCHA 2026 人道募捐资金实时缺口（FTS 免 Key 直连）'
                        : 'Live UN OCHA 2026 Humanitarian Appeal Funding Gaps (FTS)'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {lang === 'zh' ? '按缺口紧迫度排序' : 'Sorted by widest funding gap'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
                    {humanitarianPlans.slice(0, 4).map((p) => {
                      const gapPct = Math.max(0, 100 - p.coveragePct).toFixed(1);
                      const supplies = lang === 'zh' ? p.urgentSuppliesZh : p.urgentSuppliesEn;
                      return (
                        <a
                          key={p.planId}
                          href={p.ftsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl border border-white/10 bg-white/[0.02] hover:border-amber-400/40 p-2.5 space-y-1.5 transition"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="font-bold text-slate-100">{p.iso3}</span>
                            <span className="text-rose-300 font-semibold">
                              {lang === 'zh' ? `缺口 ${gapPct}%` : `${gapPct}% Unmet`}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500/80"
                              style={{ width: `${Math.min(100, Math.max(4, p.coveragePct))}%` }}
                            />
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            ${(p.fundedUsd / 1e9).toFixed(2)}B / ${(p.requirementsUsd / 1e9).toFixed(2)}B
                          </div>
                          <div className="text-[10px] text-emerald-200/85 truncate">
                            {supplies.slice(0, 2).join(' · ')}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={theaterFilter}
                    onChange={(e) => setTheaterFilter(e.target.value)}
                    className="rounded-xl bg-slate-900 border border-white/15 px-3 py-1.5 text-xs text-slate-100"
                  >
                    {THEATER_FILTER_OPTIONS.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label[lang]}
                      </option>
                    ))}
                  </select>

                  <div className="flex flex-wrap gap-1">
                    {ORG_FILTER_OPTIONS.map((org) => (
                      <button
                        key={org}
                        type="button"
                        onClick={() => setOrgFilter(org)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border transition ${
                          orgFilter === org
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                            : 'border-white/10 bg-white/[0.04] text-slate-300'
                        }`}
                      >
                        {org === 'ALL' ? copy.aidModal.filterOrgAll : org}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadOfflineSurvivalManual(lang)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-[11px] font-medium text-emerald-200 transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{copy.aidModal.exportHtmlBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSos}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/15 px-3 py-1.5 text-[11px] font-medium text-slate-100 transition"
                  >
                    <LifeBuoy className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{copy.aidModal.openSosBtn}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredAid.map((node) => {
                  const corr = CORRIDOR_STATUS_LABELS[node.activeCorridorStatus];
                  return (
                    <div
                      key={node.id}
                      className="rounded-2xl border border-white/10 bg-black/35 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-mono text-emerald-300 font-bold">
                              {node.orgType} · {node.region[lang]}
                            </div>
                            <h3 className="text-sm font-bold text-slate-100 mt-0.5">{node.name[lang]}</h3>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${corr.cls}`}>
                            {corr[lang]}
                          </span>
                        </div>

                        <div>
                          <div className="text-[10px] text-slate-400 mb-1">{copy.aidModal.suppliesLabel}:</div>
                          <div className="flex flex-wrap gap-1">
                            {node.supplies.map((s, idx) => (
                              <span
                                key={idx}
                                className="rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] text-emerald-200"
                              >
                                {s[lang]}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5 text-[11px] text-slate-300 leading-relaxed">
                          <span className="text-slate-400 font-medium">{copy.aidModal.transparencyLabel}: </span>
                          {node.transparencyNote[lang]}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={node.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 px-3 text-xs transition"
                        >
                          <span>{copy.aidModal.officialLink}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setPreferredAidId(node.id);
                            setActiveTab('fieldkit');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 text-slate-100 font-medium py-2 px-3 text-xs transition"
                        >
                          <Navigation className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{shell.safeRouteBtn}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'fieldkit' && (
            <div className="space-y-4">
              {/* 1. 全球全天候四层安全定位 + 真实 OSM 街道绕行路线规划 */}
              <div className="lf-card-inner border border-emerald-500/30 bg-black/40 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                      <Compass className="h-4 w-4" />
                      <span>{shell.locateGlobalTitle}</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {lang === 'zh'
                        ? '支持 本机 GPS / 同源离线 GeoIP / 全球 7 万+ 城市与街道检索 / 地图直选，任何国家任何时间 100% 可定位。'
                        : 'GPS + Offline GeoIP + Global OSM Street Search + Map Tap-to-Pin.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={locatingNow}
                      onClick={handleLocateLocal}
                      className="lf-ctrl inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3.5 py-1.5 text-xs transition"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{locatingNow ? '...' : shell.locateAnytimeBtn}</span>
                    </button>
                    {mapViewportCenter && (
                      <button
                        type="button"
                        onClick={() => {
                          setRoadEnriched({});
                          setPreferredAidId(undefined);
                          setOriginLat(mapViewportCenter.lat.toFixed(5));
                          setOriginLng(mapViewportCenter.lng.toFixed(5));
                          setGpsNotice(
                            `${shell.locateMapCenterBtn}: ${mapViewportCenter.lat.toFixed(5)}, ${mapViewportCenter.lng.toFixed(5)}`,
                          );
                        }}
                        className="lf-ctrl inline-flex items-center gap-1.5 border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-semibold px-3 py-1.5 text-xs transition"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        <span>{shell.locateMapCenterBtn}</span>
                      </button>
                    )}
                    {onRequestMapPinPick && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestMapPinPick();
                        }}
                        className="lf-ctrl inline-flex items-center gap-1.5 border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-semibold px-3 py-1.5 text-xs transition"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>{shell.locatePinMapBtn}</span>
                      </button>
                    )}
                    {activeSafeRoute && (
                      <button
                        type="button"
                        onClick={() => onShowSafeRoute(null)}
                        className="lf-ctrl border border-white/15 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
                      >
                        {shell.clearRouteBtn}
                      </button>
                    )}
                  </div>
                </div>

                {/* 全球任意语言地名/街道/医院实时搜索框 */}
                <div className="relative">
                  <input
                    type="text"
                    value={placeSearch}
                    onChange={(e) => setPlaceSearch(e.target.value)}
                    placeholder={shell.locateSearchPlaceholder}
                    className="lf-ctrl w-full bg-black/55 border border-white/15 focus:border-emerald-400/60 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                  {placeHits.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 lf-panel-outer rounded-[16px] p-1.5 max-h-52 overflow-y-auto space-y-1">
                      {placeHits.map((ph) => (
                        <button
                          key={ph.id}
                          type="button"
                          onClick={() => {
                            setRoadEnriched({});
                            setOriginLat(ph.lat.toFixed(5));
                            setOriginLng(ph.lng.toFixed(5));
                            setPlaceSearch('');
                            setPlaceHits([]);
                            setGpsNotice(
                              lang === 'zh'
                                ? `已锁定搜索地标：${ph.name} (${ph.lat.toFixed(4)}, ${ph.lng.toFixed(4)})`
                                : `Origin pinned: ${ph.name} (${ph.lat.toFixed(4)}, ${ph.lng.toFixed(4)})`,
                            );
                          }}
                          className="lf-ctrl w-full text-left px-3 py-1.5 hover:bg-white/10 flex items-center justify-between gap-2 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">{ph.name}</div>
                            <div className="text-[10px] text-slate-400 truncate">{ph.subtitle}</div>
                          </div>
                          <span className="text-[9.5px] font-mono text-emerald-300 shrink-0">
                            {ph.countryCode || ph.source}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="text-[11px] text-slate-300 space-y-1">
                    <span>{shell.latLabel}</span>
                    <input
                      type="text"
                      value={originLat}
                      onChange={(e) => {
                        setPreferredAidId(undefined);
                        setRoadEnriched({});
                        setOriginLat(e.target.value);
                      }}
                      className="lf-ctrl w-full bg-black/60 border border-white/15 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                  </label>
                  <label className="text-[11px] text-slate-300 space-y-1">
                    <span>{shell.lngLabel}</span>
                    <input
                      type="text"
                      value={originLng}
                      onChange={(e) => {
                        setPreferredAidId(undefined);
                        setRoadEnriched({});
                        setOriginLng(e.target.value);
                      }}
                      className="lf-ctrl w-full bg-black/60 border border-white/15 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                  </label>
                  <label className="text-[11px] text-slate-300 space-y-1">
                    <span>{shell.targetFocusLabel}</span>
                    <select
                      value={preferredAidId ?? ''}
                      onChange={(e) => setPreferredAidId(e.target.value || undefined)}
                      className="lf-ctrl w-full bg-slate-900 border border-white/15 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">{shell.autoNearestLabel}</option>
                      {aidNodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          [{n.orgType}] {n.name[lang]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {gpsNotice && <div className="text-[11px] font-mono text-emerald-300">{gpsNotice}</div>}
                {nearbyPois.length > 0 && (
                  <div className="text-[10.5px] font-mono text-sky-300 flex items-center gap-1.5">
                    <span>✓ {shell.nearbyAidPoisTitle} ({nearbyPois.length})</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {safeRoutes.slice(0, 4).map((r) => {
                    const ext = r as SafeRoutePlan & { usedRoadGraph?: boolean };
                    return (
                      <div
                        key={r.targetAid.id}
                        className="lf-card-inner border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-bold text-slate-100 truncate flex items-center gap-1.5">
                            <span className="truncate">[{r.targetAid.orgType}] {r.targetAid.name[lang]}</span>
                            {ext.usedRoadGraph && (
                              <span className="shrink-0 lf-ctrl bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] text-emerald-200">
                                {shell.realStreetRouteTag}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-300">
                            {r.cardinal[lang]} {Math.round(r.bearingDeg)}° · {r.routeDistanceKm.toFixed(1)} km (
                            {lang === 'zh' ? `约徒步 ${r.estimatedWalkMinutes} 分` : `~${r.estimatedWalkMinutes} min walk`})
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {r.detourTriggered
                              ? lang === 'zh'
                                ? `已规避 ${r.avoidedZonesCount} 处高危毁伤/断网区`
                                : `Detoured around ${r.avoidedZonesCount} hazard/blackout zone(s)`
                              : ext.usedRoadGraph
                                ? lang === 'zh'
                                  ? '已贴合 OSM 真实街道路网演算'
                                  : 'Snapped to real OSM street network'
                                : lang === 'zh'
                                  ? '沿测地走廊无直接阻断缓冲'
                                  : 'Clear corridor along direct azimuth'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            let finalRoute = ext;
                            const oLat = Number(originLat);
                            const oLng = Number(originLng);
                            if (!ext.usedRoadGraph && r.directDistanceKm <= 120 && Number.isFinite(oLat) && Number.isFinite(oLng)) {
                              const hazards = [
                                ...redlines
                                  .filter((item) => item.status === 'destroyed' || item.status === 'damaged' || item.status === 'suspended')
                                  .map((item) => ({ lat: item.lat, lng: item.lng, bufferKm: 1.6 })),
                                ...blackouts
                                  .filter((b) => b.severity === 'total_blackout')
                                  .map((b) => ({ lat: b.lat, lng: b.lng, bufferKm: Math.min(14, Math.max(2.5, b.radiusKm * 0.14)) })),
                              ];
                              const street = await fetchSafeStreetRoute({
                                originLat: oLat,
                                originLng: oLng,
                                destLat: r.targetAid.lat,
                                destLng: r.targetAid.lng,
                                hazards,
                              });
                              if (street && street.waypoints.length >= 2) {
                                finalRoute = {
                                  ...r,
                                  waypoints: street.waypoints,
                                  routeDistanceKm: street.routeDistanceKm,
                                  estimatedWalkMinutes: street.estimatedWalkMinutes,
                                  usedRoadGraph: street.usedRoadGraph,
                                };
                              }
                            }
                            onShowSafeRoute(finalRoute);
                            onClose();
                          }}
                          className="shrink-0 lf-ctrl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-[11px] font-semibold text-emerald-200"
                        >
                          {lang === 'zh' ? '地图画线' : 'Draw Path'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. 2G 极限 <120B 短信求救 + 3.2kHz 电子哨 + 屏幕 SOS 频闪 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-amber-500/30 bg-black/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-amber-300">
                      {lang === 'zh' ? '2G 极限微弱信号 <120B 短信求救编码' : '2G Low-Signal <120B SMS SOS'}
                    </h3>
                    <span className="font-mono text-xs text-emerald-300">{smsPayload.length} / 120 B</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={smsPhone}
                      onChange={(e) => setSmsPhone(e.target.value)}
                      placeholder={lang === 'zh' ? '接收号码(可空)' : 'Recipient tel'}
                      className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      value={smsLandmark}
                      onChange={(e) => setSmsLandmark(e.target.value)}
                      placeholder={lang === 'zh' ? '街道路口(ASCII/拼音)' : 'Landmark (ASCII)'}
                      className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={smsPeople}
                      onChange={(e) => setSmsPeople(Number(e.target.value) || 1)}
                      className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      value={smsBlood}
                      onChange={(e) => setSmsBlood(e.target.value)}
                      placeholder={lang === 'zh' ? '血型 如 O+' : 'Blood e.g. O+'}
                      className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SMS_NEED_PRESETS.map((p) => {
                      const on = smsNeeds.includes(p.code);
                      return (
                        <button
                          key={p.code}
                          type="button"
                          onClick={() =>
                            setSmsNeeds((prev) =>
                              on ? prev.filter((c) => c !== p.code) : [...prev, p.code],
                            )
                          }
                          className={`rounded-lg px-2 py-1 text-[10px] border ${
                            on
                              ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 font-semibold'
                              : 'border-white/10 text-slate-300'
                          }`}
                        >
                          {p.code} · {p.label[lang]}
                        </button>
                      );
                    })}
                  </div>
                  <pre className="rounded-xl bg-black/70 border border-white/10 p-2.5 font-mono text-[11px] text-emerald-300 whitespace-pre-wrap break-all">
                    {smsPayload}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={buildSmsHref(smsPhone, smsPayload)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-3 py-1.5 text-xs"
                    >
                      <span>{lang === 'zh' ? '拉起手机原生短信发送 (sms:)' : 'Open Native SMS'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(smsPayload).catch(() => {});
                        setSmsCopied(true);
                        setTimeout(() => setSmsCopied(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-slate-200"
                    >
                      {smsCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{smsCopied ? copy.aidModal.copiedTip : (lang === 'zh' ? '复制' : 'Copy')}</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-rose-500/30 bg-black/40 p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-rose-300">
                      {lang === 'zh'
                        ? '废墟高穿透声光救生信标 + 本地热线与短波电台'
                        : '3.2kHz Whistle, SOS Strobe, Hotlines & Shortwave Radio'}
                    </h3>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {lang === 'zh'
                        ? '利用纯前端 Web Audio 合成 3.15–3.42 kHz 周期脉冲哨声（省电穿透废墟），不占麦克风或网络流量；屏幕频闪启用前请确认无光敏癫痫同伴。'
                        : 'Synthesizes 3.15–3.42 kHz pulse whistle locally with zero mic/network usage. Confirm no photosensitive epilepsy before strobe.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={toggleWhistle}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                          whistleOn
                            ? 'bg-rose-500 text-white'
                            : 'border border-rose-400/50 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                        }`}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>
                          {whistleOn
                            ? lang === 'zh'
                              ? '■ 停止 3.2kHz 电子哨'
                              : '■ Stop 3.2kHz Whistle'
                            : lang === 'zh'
                              ? '▶ 启动 3.2kHz 求生哨'
                              : '▶ Start 3.2kHz Whistle'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStrobeOn(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        <span>{lang === 'zh' ? '全屏白光 SOS 频闪' : 'Fullscreen SOS Flash'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-white/10 pt-2.5 space-y-2 max-h-48 overflow-y-auto pr-1">
                    {COUNTRY_EMERGENCY_HOTLINES.map((hl) => (
                      <div key={hl.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white/[0.03] rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold text-slate-200">{hl.country[lang]}</span>
                        <div className="flex items-center gap-2 font-mono">
                          <a href={`tel:${hl.medicalTel}`} className="inline-flex items-center gap-1 text-emerald-300 underline">
                            <PhoneCall className="h-3 w-3" /> {hl.medicalTel}
                          </a>
                          <a href={`tel:${hl.civilDefenseTel}`} className="text-amber-300 underline">
                            {lang === 'zh' ? '民防' : 'Res'}:{hl.civilDefenseTel}
                          </a>
                          <a href={`tel:${hl.humanitarianTel}`} className="text-sky-300 underline">
                            RFL/UN
                          </a>
                        </div>
                      </div>
                    ))}
                    {EMERGENCY_RADIO_BANDS.map((rd) => (
                      <div key={rd.id} className="rounded-lg bg-white/[0.02] border border-white/[0.06] px-2.5 py-1.5 text-[10px] space-y-0.5">
                        <div className="flex items-center gap-1.5 text-sky-300 font-semibold">
                          <Radio className="h-3 w-3" />
                          <span>{rd.region[lang]} · {rd.station}</span>
                        </div>
                        <div className="font-mono text-slate-200">{rd.frequencies}</div>
                        <div className="text-slate-400">{rd.scheduleUtc} — {rd.languageNote[lang]}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'survival' && (
            <div className="space-y-5">
              {/* Go-Bag 清单 */}
              <div className="rounded-2xl border border-white/10 bg-black/35 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-emerald-300">
                    {lang === 'zh' ? '应急撤离包 (Go-Bag) 本地记忆清单' : 'Emergency Go-Bag Checklist'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => downloadOfflineSurvivalManual(lang)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-[11px] font-medium text-emerald-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{copy.aidModal.exportHtmlBtn}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {GO_BAG_ITEMS.map((item) => {
                    const checked = Boolean(checkedBag[item.id]);
                    return (
                      <label
                        key={item.id}
                        className={`flex items-start gap-2.5 rounded-xl border p-2.5 cursor-pointer transition ${
                          checked
                            ? 'border-emerald-500/40 bg-emerald-950/30 text-slate-300 line-through'
                            : 'border-white/10 bg-white/[0.03] text-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBag(item.id)}
                          className="mt-0.5 accent-emerald-400"
                        />
                        <span className="text-xs leading-snug">{item.label[lang]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 未爆弹（UXO）与地雷图文识别安全警示卡 */}
              <div className="rounded-2xl border border-rose-500/35 bg-rose-950/15 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-300">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>
                    {lang === 'zh'
                      ? '未爆弹药（UXO）/ 蝴蝶雷图文识别与警戒半径指引'
                      : 'Unexploded Ordnance (UXO) & Landmine Visual Recognition'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {UXO_VISUAL_IDENTIFICATION.map((uxo) => (
                    <div
                      key={uxo.id}
                      className="rounded-xl border border-white/10 bg-black/45 p-3 flex items-start gap-3"
                    >
                      <UxoSilhouetteGlyph shapeKey={uxo.shapeKey} />
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-rose-200">{uxo.name[lang]}</span>
                          <span className="shrink-0 font-mono text-[10px] rounded bg-rose-500/20 text-rose-200 px-1.5 py-0.5">
                            ≥ {uxo.safetyRadiusM}m
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">{uxo.dimensions[lang]}</div>
                        <p className="text-[11px] text-slate-200 leading-relaxed">{uxo.actionNote[lang]}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 多语言应急求助与全屏大字卡 + TTS 朗读 */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-rose-300">
                  {lang === 'zh'
                    ? '高危区多语种应急求助卡（支持全屏放大闪卡与语音播报）'
                    : 'Multilingual Emergency Phrase Cards (Fullscreen Flashcard + TTS)'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {MULTILINGUAL_PHRASE_CARDS.map((card) => (
                    <div
                      key={card.id}
                      className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-rose-300">{card.situation[lang]}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const ttsLangMap: Record<string, { txt: string; bcp: string }> = {
                                zh: { txt: card.zh, bcp: 'zh-CN' },
                                'zh-TW': { txt: card.zh, bcp: 'zh-TW' },
                                en: { txt: card.en, bcp: 'en-US' },
                                ar: { txt: card.ar, bcp: 'ar-EG' },
                                uk: { txt: card.uk, bcp: 'uk-UA' },
                                ru: { txt: card.en, bcp: 'en-US' },
                                fr: { txt: card.en, bcp: 'en-US' },
                                es: { txt: card.en, bcp: 'en-US' },
                                my: { txt: card.my, bcp: 'my-MM' },
                              };
                              const picked = ttsLangMap[rawLang] ?? ttsLangMap[lang];
                              speakPhrase(picked.txt, picked.bcp);
                            }}
                            className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-emerald-300"
                            title={copy.aidModal.speakBtn}
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlashcard(card)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 px-2 py-1 text-[10px] font-medium text-rose-100"
                          >
                            <Maximize2 className="h-3 w-3" />
                            <span>{copy.aidModal.fullscreenFlashcard}</span>
                          </button>
                        </div>
                      </div>
                      <p className="text-slate-100"><strong>ZH:</strong> {card.zh}</p>
                      <p className="text-slate-200"><strong>EN:</strong> {card.en}</p>
                      <p dir="rtl" className="text-emerald-200 text-right"><strong>AR:</strong> {card.ar}</p>
                      <p className="text-sky-200"><strong>UK:</strong> {card.uk}</p>
                      <p className="text-amber-200"><strong>MY:</strong> {card.my}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 避险、止血与产科急救指南 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {SURVIVAL_GUIDES.map((g) => (
                  <div key={g.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                    <h4 className="text-xs font-bold text-emerald-300">{g.title[lang]}</h4>
                    <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                      {g.steps.map((s, i) => (
                        <li key={i}>{s[lang]}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'family' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4 space-y-3">
                <div className="flex items-start gap-2">
                  <QrCode className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-50">{copy.aidModal.familyBuilderTitle}</h3>
                    <p className="text-[11px] text-slate-300 mt-0.5">{copy.aidModal.familyBuilderDesc}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={famName}
                    onChange={(e) => setFamName(e.target.value)}
                    placeholder={copy.aidModal.familyFieldName}
                    className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={famBirth}
                    onChange={(e) => setFamBirth(e.target.value)}
                    placeholder={copy.aidModal.familyFieldBirth}
                    className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={famOrigin}
                    onChange={(e) => setFamOrigin(e.target.value)}
                    placeholder={copy.aidModal.familyFieldOrigin}
                    className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-100 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={famSafe}
                    onChange={(e) => setFamSafe(e.target.value)}
                    placeholder={copy.aidModal.familyFieldSafe}
                    className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-100 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={famNote}
                    onChange={(e) => setFamNote(e.target.value)}
                    placeholder={copy.aidModal.familyFieldNote}
                    className="rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-100 sm:col-span-2"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 rounded-xl bg-black/40 border border-white/10 p-3">
                  {familyQrUrl && (
                    <img
                      src={familyQrUrl}
                      alt="Offline Family Tracing QR Code"
                      className="h-28 w-28 rounded-lg bg-white p-1 shrink-0"
                    />
                  )}
                  <div className="space-y-2 min-w-0 flex-1 w-full">
                    <div className="rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-emerald-200 break-all border border-white/10">
                      {familyPayload}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopyPayload}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium text-slate-100"
                      >
                        {copiedPayload ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedPayload ? copy.aidModal.copiedTip : copy.aidModal.copyCardPayload}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadQrSvg}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-2.5 py-1.5 text-[11px]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{copy.aidModal.downloadCardSvg}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/35 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">
                      ICRC Restoring Family Links
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {lang === 'zh'
                        ? '若涉及跨国或长期失联，请直接通过红十字国际委员会官方加密平台登记寻亲：'
                        : 'For cross-border reunification, submit official tracing cases via ICRC Restoring Family Links:'}
                    </p>
                  </div>
                  <a
                    href={ICRC_FAMILY_LINKS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-200"
                  >
                    <span>ICRC Portal</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div className="space-y-2.5 text-[11px] text-slate-300 leading-relaxed pt-1 border-t border-white/10">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-300">
                      {lang === 'zh' ? '官方跨国寻亲机制与隐私承诺' : 'Verified Cross-Border Tracing & Privacy'}
                    </div>
                    <p>
                      {lang === 'zh'
                        ? '本观测站严格不收集、不存储或展示任何私人失踪人口姓名数据库。左侧生成的离线寻亲二维码仅在您的设备本地编码，可通过蓝牙、线下打印或红十字会登记点当面出示。'
                        : 'Lifeline never collects, stores, or displays personal missing-person records on public servers. Offline QR identity cards are encoded locally for in-person ICRC tracing.'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-100">
                        {lang === 'zh' ? '联合国儿童基金会 / UNHCR 流离协助通道' : 'UNHCR & UNICEF Family Assistance Desks'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {lang === 'zh' ? '含紧急监护、未成年人离散团聚与临时庇护登记' : 'Emergency child protection & displaced family reunification'}
                      </div>
                    </div>
                    <a
                      href="https://help.unhcr.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] font-medium text-sky-200"
                    >
                      <span>UNHCR Help</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'glimmer' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-sky-400/30 bg-sky-950/20 p-5 flex flex-col items-center justify-center text-center space-y-4">
                <Wind className="h-8 w-8 text-sky-300" />
                <div>
                  <h3 className="text-base font-bold text-slate-50">
                    {lang === 'zh' ? '4-7-8 急性恐慌心理稳态呼吸法' : '4-7-8 Grounding Breathing Protocol'}
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-1">
                    {lang === 'zh'
                      ? '在空袭间隙或持续信息过载时，稳定副交感神经节奏。'
                      : 'Regulates autonomic heart rate during high-stress emergency pauses.'}
                  </p>
                </div>

                <div
                  className={`h-28 w-28 rounded-full border-2 flex items-center justify-center transition-all duration-1000 font-semibold text-sm ${
                    breathPhase === 'inhale'
                      ? 'scale-125 border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : breathPhase === 'hold'
                        ? 'scale-125 border-sky-400 bg-sky-500/20 text-sky-100'
                        : breathPhase === 'exhale'
                          ? 'scale-95 border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-white/20 bg-white/[0.05] text-slate-300'
                  }`}
                >
                  {breathPhase === 'idle' && (lang === 'zh' ? '准备' : 'Ready')}
                  {breathPhase === 'inhale' && (lang === 'zh' ? '吸气 4s' : 'Inhale 4s')}
                  {breathPhase === 'hold' && (lang === 'zh' ? '屏息 7s' : 'Hold 7s')}
                  {breathPhase === 'exhale' && (lang === 'zh' ? '缓呼 8s' : 'Exhale 8s')}
                </div>

                <button
                  type="button"
                  onClick={() => setBreathPhase((p) => (p === 'idle' ? 'inhale' : 'idle'))}
                  className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold px-4 py-2 text-xs transition"
                >
                  {breathPhase === 'idle'
                    ? lang === 'zh'
                      ? '开始 4-7-8 引导'
                      : 'Start 4-7-8 Pace'
                    : lang === 'zh'
                      ? '结束引导'
                      : 'Stop'}
                </button>
              </div>

              <div className="space-y-3">
                {GLIMMER_AND_POSTWAR_ECHOES.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-amber-400/25 bg-amber-950/15 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-200 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{entry.region[lang]}</span>
                      </span>
                      <span className="font-mono text-slate-400">{entry.date}</span>
                    </div>
                    <p className="text-xs text-slate-100 leading-relaxed italic">{entry.excerpt[lang]}</p>
                    <div className="text-[11px] text-slate-400">{entry.echoNote[lang]}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'offline' && (
            <div className="rounded-2xl border border-white/10 bg-black/35 p-5 space-y-4">
              <div className="flex items-start gap-2.5">
                <Database className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-slate-50">{copy.aidModal.cacheTitle}</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === 'zh'
                      ? '采用大容量 IndexedDB 仓储（突破传统 5MB 限制），支持一次性完整离线缓存 9 份观测数据集及 1:1 遇难/受伤二进制点云数据包（约 5.8 MB）。'
                      : 'Backed by IndexedDB (bypassing 5MB localStorage limits) to store all 9 JSON datasets and full 1:1 fatality/injury binary point clouds (~5.8 MB total).'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[10px] text-slate-400">{copy.aidModal.cacheEntries}</div>
                  <div className="text-lg font-bold text-emerald-300 mt-0.5">
                    {cacheStats.entryCount} / {cacheStats.totalEntriesExpected}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[10px] text-slate-400">{copy.aidModal.cacheSize}</div>
                  <div className="text-lg font-bold text-sky-300 mt-0.5">
                    {(cacheStats.totalBytes / 1024 / 1024).toFixed(2)} MB
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[10px] text-slate-400">{copy.aidModal.cacheUpdated}</div>
                  <div className="text-xs font-semibold text-slate-200 mt-1.5 truncate">
                    {cacheStats.lastCachedAt
                      ? cacheStats.lastCachedAt.replace('T', ' ').slice(0, 19)
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={cacheBusy}
                  onClick={handlePrecacheAll}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold px-4 py-2 text-xs transition"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${cacheBusy ? 'animate-spin' : ''}`} />
                  <span>{copy.aidModal.precacheNow}</span>
                </button>
                <button
                  type="button"
                  disabled={cacheBusy}
                  onClick={handleClearCache}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-50 text-rose-200 font-medium px-4 py-2 text-xs transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{copy.aidModal.clearCacheNow}</span>
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Zero-Telemetry · IndexedDB Offline Ready</span>
                </span>
              </div>

              {/* 分战区街道与建筑离线矢量瓦片包（彻底断网时仍保留真实街道） */}
              <div className="border-t border-white/10 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-emerald-300">
                      {lang === 'zh'
                        ? '分战区街道/建筑矢量离线地图包（IndexedDB 瓦片级真离线）'
                        : 'Regional Offline Street & Building Vector Tile Packs'}
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      {lang === 'zh'
                        ? `已本地存储 ${tileStats.totalTiles} 块街道瓦片（${(tileStats.totalBytes / 1024 / 1024).toFixed(2)} MB），断网后直接由 spofm:// 离线协议无缝加载。`
                        : `${tileStats.totalTiles} tiles cached (${(tileStats.totalBytes / 1024 / 1024).toFixed(2)} MB) served offline via spofm:// protocol.`}
                    </p>
                  </div>
                  {tileStats.totalTiles > 0 && (
                    <button
                      type="button"
                      onClick={() => clearOfflineTilePacks().then(() => getOfflineTileSummary().then(setTileStats))}
                      className="rounded-lg border border-rose-500/35 px-2.5 py-1 text-[10px] text-rose-200 hover:bg-rose-950/40"
                    >
                      {lang === 'zh' ? '清空街道瓦片缓存' : 'Clear Tile Packs'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {REGIONAL_OFFLINE_PACKS.map((pk) => {
                    const expected = enumeratePackTiles(pk).length;
                    const cached = tileStats.packCounts[pk.id] || 0;
                    const busy = downloadingPackId === pk.id;
                    return (
                      <div
                        key={pk.id}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-100 truncate">{pk.title[lang]}</div>
                          <div className="text-[10px] text-slate-400 leading-snug">{pk.coverageNote[lang]}</div>
                          <div className="text-[10px] font-mono text-emerald-300">
                            {cached} / {expected} tiles {busy ? `(${packProgress})` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(downloadingPackId)}
                          onClick={() => handleDownloadTilePack(pk.id)}
                          className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 px-3 py-1.5 text-[11px] font-medium text-emerald-200"
                        >
                          {busy
                            ? lang === 'zh'
                              ? '下载中...'
                              : 'Downloading...'
                            : cached >= expected
                              ? lang === 'zh'
                                ? '✓ 已离线'
                                : '✓ Cached'
                              : lang === 'zh'
                                ? '下载街道包'
                                : 'Cache Pack'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
