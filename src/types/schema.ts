/**
 * 生命线 · Lifeline 全量数据契约 v5
 * 支持 9 国语言（含 RTL）、简约/专业双工作模式、Apple 级精细地图主题、真实街道避险与全时空实证视频双语字幕。
 */

export type Language = 'zh' | 'zh-TW' | 'en' | 'ar' | 'uk' | 'ru' | 'fr' | 'es' | 'my';

export type AppMode = 'lite' | 'pro';

export type MapBaseTheme = 'dark_apple' | 'day_apple' | 'satellite_hybrid';

export interface LocalizedText {
  zh: string;
  en: string;
  [lang: string]: string | undefined;
}

export interface AppSettings {
  appMode: AppMode;
  lang: Language;
  baseTheme: MapBaseTheme;
  cameraMode: MapCameraMode;
  alwaysShowEvidence: boolean;
  graphicGuardDefault: boolean;
  highContrastRoute: boolean;
  lowPowerMode: boolean;
  onboardingDone: boolean;
}

export type ConflictType =
  | 'airstrike'
  | 'ground_battle'
  | 'border_skirmish'
  | 'humanitarian_crisis';

export type CredibilityLevel =
  | 'satellite_confirmed'
  | 'multi_source_verified'
  | 'single_source_pending'
  | 'blackout_underestimate';

export interface SourceReference {
  label: string;
  url: string;
  reportRef: string;
}

export interface CivilianStoryModel {
  id: string;
  role: LocalizedText;
  ageGroup: LocalizedText;
  quote: LocalizedText;
  isCompositeModel: true;
}

export interface EssentialPrices {
  waterMultiplier: number;
  flourMultiplier: number;
  medicineShortageDays: number;
  trend?: 'worsening' | 'stable' | 'easing';
}

export interface CasualtyMetrics {
  civilianVerifiedMin: number;
  civilianInjuredMin: number;
  childrenEstimated: number;
  elderlyEstimated: number;
  missingEstimated: number;
  combatantVerifiedMin: number;
  displacedCount: number;
}

export interface SourceFeedStatus {
  id: string;
  name: string;
  status: 'live' | 'pending_key' | 'lagging';
  lastUpdatedAt: string;
  note: LocalizedText;
}

export interface DatasetMeta {
  dataMode: 'demo_placeholder' | 'verified_live';
  syncStatus?: 'live_partial' | 'verified_live' | 'demo_baseline';
  lastSyncedAt: string;
  cumulativeReferencePeriod?: LocalizedText;
  methodologyNote: LocalizedText;
  disclaimer: LocalizedText;
  sourceFeeds?: SourceFeedStatus[];
}

export interface ConflictEvent {
  id: string;
  regionName: LocalizedText;
  theaterKey: string;
  districtName: LocalizedText;
  country: LocalizedText;
  adm0Iso3: string;
  adminRegionName: string;
  lat: number;
  lng: number;
  type: ConflictType;
  intensity: number;
  date: string;
  casualties: CasualtyMetrics;
  estimatedDailyCostUSD: number;
  credibility: CredibilityLevel;
  sources: string[];
  sourceUrls?: SourceReference[];
  nightLightDropPercent: number;
  impactRadiusKm: number;
  mediaAttentionScore: number;
  essentialPrices: EssentialPrices;
  summary: LocalizedText;
  civilianStories: CivilianStoryModel[];
  matchedAidIds: string[];
}

export interface AidNode {
  id: string;
  name: LocalizedText;
  orgType: 'MSF' | 'ICRC' | 'UNHCR' | 'WCK' | 'UNICEF';
  theaterKey: string;
  region: LocalizedText;
  lat: number;
  lng: number;
  coverageRadiusKm: number;
  verifiedStatus: 'verified_active' | 'restricted_access' | 'corridor_pending';
  supplies: LocalizedText[];
  transparencyNote: LocalizedText;
  officialUrl: string;
  activeCorridorStatus: 'open' | 'intermittent' | 'blocked';
}

export interface BlackoutZone {
  id: string;
  regionName: LocalizedText;
  lat: number;
  lng: number;
  radiusKm: number;
  severity: 'total_blackout' | 'severe_throttling' | 'intermittent_cut';
  startedAt: string;
  affectedPopulationEst: number;
  note: LocalizedText;
  sourceUrl?: string;
}

export interface HumanitarianRedline {
  id: string;
  facilityType: 'hospital' | 'school' | 'water_plant' | 'power_grid' | 'corridor';
  name: LocalizedText;
  region: LocalizedText;
  lat: number;
  lng: number;
  date: string;
  status: 'damaged' | 'destroyed' | 'non_functional' | 'open_guarded' | 'suspended';
  source: string;
  sourceUrl?: string;
  note: LocalizedText;
}

export interface DailyTrendPoint {
  date: string;
  killedDaily: number;
  injuredDaily: number;
  killedCumulative: number;
  displacedCumulative: number;
}

export interface PointCloudEventEntry {
  idx: number;
  id: string;
  date: string;
  dayIdx: number;
  theaterKey: string;
  adm0Iso3: string;
  adminRegionName: string;
  lat: number;
  lng: number;
  killedCount: number;
  injuredCount: number;
}

export interface PointCloudMeta {
  version: number;
  generatedAt: string;
  trendStartDate: string;
  trendDays: number;
  killedTotal: number;
  injuredTotal: number;
  bytesPerPoint: number;
  events: PointCloudEventEntry[];
}

export interface LiveOutageAlertItem {
  id: string;
  countryIso2: string;
  entityCode: string;
  entityName: string;
  level: string;
  datasource: string;
  timeUtc: string;
  value: number | null;
  historyValue: number | null;
}

export interface LiveHdxUpdateItem {
  id: string;
  title: string;
  organization: string;
  modifiedAt: string;
  url: string;
}

export interface HumanitarianFundingPlan {
  planId: number;
  iso3: string;
  planName: string;
  requirementsUsd: number;
  fundedUsd: number;
  coveragePct: number;
  flowCount: number;
  urgentSuppliesZh: string[];
  urgentSuppliesEn: string[];
  ftsUrl: string;
}

export interface LiveTelemetrySnapshot {
  updatedAt: string;
  iodaAlerts: LiveOutageAlertItem[];
  hdxDatasets: LiveHdxUpdateItem[];
  humanitarianPlans?: HumanitarianFundingPlan[];
}

export interface LayerVisibility {
  pointCloud: boolean;
  pointCloudInjured: boolean;
  conflicts: boolean;
  heatmap: boolean;
  adminChoropleth: boolean;
  redlines: boolean;
  aidNodes: boolean;
  blackouts: boolean;
  silentCrisisOnly: boolean;
}

export type TimeWindow = '7d' | '30d' | '1y' | 'all' | 'custom';

export type CostConversionMode = 'schools' | 'vaccines' | 'grain_tons';

export type MapCameraMode = 'globe_3d' | 'street_3d' | 'flat_2d';

export type PatrolStrategy = 'latest' | 'severest' | 'silent_crisis';

export interface MultiFilterState {
  conflictTypes: ConflictType[];
  credibilities: CredibilityLevel[];
  theaterKey: string;
  minCivilianToll: number;
}

export interface AdminSeverityStat {
  featureKey: string;
  adm0Iso3: string;
  shapeName: string;
  countryName: LocalizedText;
  tier: 1 | 2 | 3 | 4;
  score: number;
  killed: number;
  injured: number;
  missing: number;
  displaced: number;
  lat: number;
  lng: number;
}

export type MediaEvidenceKind = 'photo' | 'video' | 'pano_360';

export type VerificationTier =
  | 'un_satellite_verified'
  | 'osint_geolocated'
  | 'humanitarian_archive'
  | 'pending_review';

export interface MediaSubtitleTrackMeta {
  lang: string;
  label: string;
  isOriginal: boolean;
  vttUrl?: string;
}

export interface VideoSubtitleCue {
  startSec: number;
  endSec: number;
  origText: string;
  translatedText: string;
}

export interface VideoSubtitlesResponse {
  mediaId: string;
  targetLang: string;
  hasSpeechAsr?: boolean;
  tracks: MediaSubtitleTrackMeta[];
  cues: VideoSubtitleCue[];
}

export interface NearbyOsmAidPoi {
  id: string;
  orgType: string;
  nameZh: string;
  nameEn: string;
  lat: number;
  lng: number;
  distanceKm: number;
  source: string;
}

export interface FieldMediaItem {
  id: string;
  adm0Iso3: string;
  conflictEventId: string | null;
  mediaType: MediaEvidenceKind;
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  summaryEn: string;
  localizedTitle?: string;
  localizedSummary?: string;
  lat: number;
  lng: number;
  capturedAt: string;
  sourceName: string;
  sourceUrl: string;
  license: string;
  thumbUrl: string;
  microThumbUrl?: string;
  mediaUrl: string;
  mp4FallbackUrl?: string | null;
  panoProxyUrl?: string | null;
  prewarCompareUrl?: string | null;
  verificationTier: VerificationTier;
  graphicWarning: boolean;
  isActiveShelterRedacted: boolean;
  damageGrade?: string | null;
  subtitles?: MediaSubtitleTrackMeta[];
}

export interface MediaClusterBucket {
  clusterId: string;
  lat: number;
  lng: number;
  count: number;
  photoCount: number;
  videoCount: number;
  panoCount: number;
  orbitCount: number;
  topTitleZh: string;
  topTitleEn: string;
  topThumbUrl?: string;
  latestDate?: string;
}

export interface MediaViewportResponse {
  mode: 'clusters' | 'points';
  totalInViewport: number;
  totalCatalogCount: number;
  clusters: MediaClusterBucket[];
  items: FieldMediaItem[];
}
