import type {
  ConflictType,
  CostConversionMode,
  CredibilityLevel,
  HumanitarianRedline,
  Language,
  MapCameraMode,
  PatrolStrategy,
} from '../types/schema';

export type { MapBaseTheme } from '../types/schema';
export { SHELL_COPY, SUPPORTED_LANGUAGES, getMapLanguageKey, pickText } from './multilingualPack';

export interface UIText {
  brandName: string;
  brandSub: string;
  slogan: string;
  cameraGlobe: string;
  cameraStreet3D: string;
  cameraFlat2D: string;
  baseDark: string;
  baseSatellite: string;
  baseStreet: string;
  zenModeEnter: string;
  zenModeExit: string;
  lowPowerLabel: string;
  searchPlaceholder: string;
  searchNoResults: string;
  sosMode: string;
  panicBtn: string;
  aidCenterBtn: string;
  evidenceModeBtn: string;
  evidenceModeExit: string;
  dataOfflineCached: string;
  expandIsland: string;
  collapseIsland: string;
  syncStatus: {
    livePartial: string;
    verifiedLive: string;
    demoBaseline: string;
  };
  stats: {
    civilianMin: string;
    injuredMin: string;
    displaced: string;
    warCostLabel: string;
    dailyEstimateHint: string;
    clickToSwitch: string;
    schoolsUnit: string;
    vaccinesUnit: string;
    grainUnit: string;
    costBreakdownTitle: string;
    activeSourcesTitle: string;
    redlineBreakdownTitle: string;
    liveTelemetryTitle: string;
    iodaAlertEmpty: string;
  };
  layers: {
    title: string;
    panelLayers: string;
    panelRanking: string;
    panelFilters: string;
    pointCloud: string;
    pointCloudInjured: string;
    pointCloudLegend: string;
    conflicts: string;
    heatmap: string;
    adminChoropleth: string;
    redlines: string;
    aidNodes: string;
    blackouts: string;
    silentCrisis: string;
    silentCrisisHint: string;
    baseStyleTitle: string;
  };
  filters: {
    conflictTypeTitle: string;
    credibilityTitle: string;
    theaterTitle: string;
    minTollTitle: string;
    resetFilters: string;
    activeBadge: string;
  };
  patrol: {
    start: string;
    pause: string;
    prev: string;
    next: string;
    strategyLabel: string;
    strategyLatest: string;
    strategySeverest: string;
    strategySilent: string;
    activeBanner: string;
    pausedNotice: string;
    viewDetails: string;
  };
  timeline: {
    title: string;
    w7d: string;
    w30d: string;
    w1y: string;
    wCustom: string;
    play: string;
    pause: string;
    dailyMode: string;
    cumMode: string;
    eventsCount: string;
    injuredAbbr: string;
    cumSuffix: string;
    startDate: string;
    endDate: string;
    dragHint: string;
  };
  blackoutHover: string;
  drawer: {
    close: string;
    prevEvent: string;
    nextEvent: string;
    recordsAtLocation: string;
    verifiedMinLabel: string;
    verifiedMinNote: string;
    primarySourcesTitle: string;
    casualtiesHeading: string;
    civilianLabel: string;
    injuredLabel: string;
    childrenSub: string;
    elderlySub: string;
    missingSub: string;
    combatantLabel: string;
    displacedLabel: string;
    dailyCostBadge: string;
    matrixTitle: string;
    matrixUnitPrefix: string;
    matrixClassroom: string;
    matrixStoryNotice: string;
    matrixClickPrompt: string;
    nightlightTitle: string;
    nightlightPre: string;
    nightlightPost: string;
    nightlightDrop: string;
    scaleTitle: string;
    scaleRadius: string;
    scaleRefCity: string;
    scaleOverlayToggle: string;
    scaleNoGeo: string;
    pricesTitle: string;
    waterLabel: string;
    flourLabel: string;
    medicineLabel: string;
    daysUnit: string;
    trendWorsening: string;
    trendStable: string;
    trendEasing: string;
    nearestAidTitle: string;
    distanceKm: string;
    withinCoverage: string;
    outOfCoverage: string;
    matchedAidTitle: string;
    visitAid: string;
    corridorStatus: string;
    exportCsv: string;
    exportJson: string;
  };
  aidModal: {
    title: string;
    subtitle: string;
    tabRouter: string;
    tabFieldKit: string;
    tabSurvival: string;
    tabFamily: string;
    tabGlimmer: string;
    tabOffline: string;
    filterAll: string;
    filterOrgAll: string;
    officialLink: string;
    suppliesLabel: string;
    transparencyLabel: string;
    exportHtmlBtn: string;
    openSosBtn: string;
    fullscreenFlashcard: string;
    speakBtn: string;
    stopSpeakBtn: string;
    exitFullscreen: string;
    familyBuilderTitle: string;
    familyBuilderDesc: string;
    familyFieldName: string;
    familyFieldBirth: string;
    familyFieldOrigin: string;
    familyFieldSafe: string;
    familyFieldNote: string;
    copyCardPayload: string;
    copiedTip: string;
    downloadCardSvg: string;
    cacheTitle: string;
    cacheEntries: string;
    cacheSize: string;
    cacheUpdated: string;
    precacheNow: string;
    clearCacheNow: string;
  };
  panic: {
    pageTitle: string;
    pageSubtitle: string;
    weatherLabel: string;
    vocabTitle: string;
    scratchpadTitle: string;
    defaultNote: string;
    restoreHint: string;
    restoreBtn: string;
  };
}

const BASE_UI_COPY: Record<'zh' | 'en', UIText> = {
  zh: {
    brandName: '生命线 · Lifeline',
    brandSub: '反战平民见证与离线避险生命线',
    slogan: '看见代价，传递微光',
    cameraGlobe: '3D 地球',
    cameraStreet3D: '3D 街区',
    cameraFlat2D: '2D 平面',
    baseDark: '深空矢量',
    baseSatellite: '实景卫星',
    baseStreet: '详细街道',
    zenModeEnter: '禅意全屏',
    zenModeExit: '恢复面板',
    lowPowerLabel: '省电低耗',
    searchPlaceholder: '搜索城市、省州、医院或黑洞区…',
    searchNoResults: '未找到匹配的观测区域或设施',
    sosMode: '极简生存 (/sos)',
    panicBtn: '伪装 (Esc)',
    aidCenterBtn: '平民互助与救援中心',
    evidenceModeBtn: '实拍现场证据',
    evidenceModeExit: '退回伤亡点云',
    dataOfflineCached: 'IndexedDB 离线兜底',
    expandIsland: '展开代价与数据源详情',
    collapseIsland: '收起顶部面板',
    syncStatus: {
      livePartial: '实时混合同步 · HDX/IODA 在线',
      verifiedLive: '实时信源同步中',
      demoBaseline: '基线核验模式',
    },
    stats: {
      civilianMin: '已核实最低平民遇难',
      injuredMin: '已核实平民受伤',
      displaced: '波及流离失所人数',
      warCostLabel: '窗口期冲突代价换算',
      dailyEstimateHint: '基于公开防务支出基准模型估算（点击切换换算维度）',
      clickToSwitch: '切换维度',
      schoolsUnit: '所乡村小学',
      vaccinesUnit: '剂儿童疫苗',
      grainUnit: '吨小麦口粮',
      costBreakdownTitle: '分战区日均耗费与占比估算',
      activeSourcesTitle: '后端数据源实时状态',
      redlineBreakdownTitle: '受波及民用生命线设施分布',
      liveTelemetryTitle: 'IODA 实时断网监控与 HDX 公开目录动态',
      iodaAlertEmpty: '最近 72h 重点战区暂未检测到新增跨境断网告警',
    },
    layers: {
      title: '空间观测控制台',
      panelLayers: '图层',
      panelRanking: '受灾排行',
      panelFilters: '多维筛选',
      pointCloud: '1:1 真实聚落生命点云（每点 1 逝者/失联）',
      pointCloudInjured: '叠加 1:1 伤者点云（+29.3 万）',
      pointCloudLegend: '红/橙=成年遇难 · 粉白=儿童 · 紫=高龄 · 灰蓝=失联 · 淡琥珀=伤者',
      conflicts: '区域汇总中心标点',
      heatmap: '平民受难密度热力层',
      adminChoropleth: 'Admin-1 省州轮廓与受灾区',
      redlines: '人道红线（真实坐标医院/水源）',
      aidNodes: '希望与核验救援站',
      blackouts: '信息黑洞预警区（IODA 监测）',
      silentCrisis: 'Silent Crisis 被遗忘危机',
      silentCrisisHint: '聚焦伤亡/流离失所规模极高但媒体关注度最低的省区',
      baseStyleTitle: '高细节实景底图切换（零 403 开源）',
    },
    filters: {
      conflictTypeTitle: '冲突类型',
      credibilityTitle: '核验可信度',
      theaterTitle: '战区范围',
      minTollTitle: '最低平民遇难门槛',
      resetFilters: '重置筛选',
      activeBadge: '已筛选',
    },
    patrol: {
      start: '自动巡航',
      pause: '暂停巡航',
      prev: '上一处',
      next: '下一处',
      strategyLabel: '巡航策略',
      strategyLatest: '最新动态',
      strategySeverest: '伤亡最重',
      strategySilent: '被遗忘危机',
      activeBanner: '巡航观测中 · 点击或拖拽地图立即交还控制权',
      pausedNotice: '手动控制中',
      viewDetails: '查看深度档案',
    },
    timeline: {
      title: '流行病学演化趋势（365 天日均与累计曲线）',
      w7d: '近 7 天',
      w30d: '近 30 天',
      w1y: '近 1 年',
      wCustom: '自定义区间',
      play: '演化回放',
      pause: '暂停回放',
      dailyMode: '每日新增',
      cumMode: '累计遇难',
      eventsCount: '处活跃战区',
      injuredAbbr: '伤',
      cumSuffix: '累计遇难',
      startDate: '起始',
      endDate: '截止',
      dragHint: '支持直接在折线图上划选或点击定位日期',
    },
    blackoutHover: '通信已中断，当前伤亡统计可能严重低估，平民正处于孤立无援状态',
    drawer: {
      close: '关闭档案',
      prevEvent: '上一事件',
      nextEvent: '下一事件',
      recordsAtLocation: '同省/坐标档案',
      verifiedMinLabel: '已核实最低估算（Verified Minimum Estimate）',
      verifiedMinNote: '仅计入经 UN/WHO/OHCHR/IOM 及卫星监测核验的下限数据，非全部实际损失；1:1 点云仅反映城镇居民区权重分布，不指向私人住址。',
      primarySourcesTitle: '原始机构报告直链（点击可查证）',
      casualtiesHeading: '多维伤亡拆分与共情尺度',
      civilianLabel: '平民遇难（核实下限）',
      injuredLabel: '平民受伤（核实）',
      childrenSub: '儿童受波及',
      elderlySub: '60+ 老人受波及',
      missingSub: '废墟/失联待寻',
      combatantLabel: '武装人员伤亡（核实）',
      displacedLabel: '被迫流离失所',
      dailyCostBadge: '日均战损估算',
      matrixTitle: '生命比例点阵（每个微光点均代表真实比例下失去的平民生命）',
      matrixUnitPrefix: '等比比例尺：每 1 点 ≈',
      matrixClassroom: '名平民逝去 — 约相当于',
      matrixStoryNotice: '基于人道统计特征的匿名示意模型（非实名个案）',
      matrixClickPrompt: '点击任意微光点查看匿名生命切片',
      nightlightTitle: '战前 vs 战后城市夜间灯光熄灭模拟对比',
      nightlightPre: '战前基础照明 (100%)',
      nightlightPost: '当前残余供电照明',
      nightlightDrop: '城市夜间灯光熄灭',
      scaleTitle: '地理同尺度城市叠加投影（绝不读取个人位置）',
      scaleRadius: '冲击 / 断电半径',
      scaleRefCity: '参照城市尺度',
      scaleOverlayToggle: '在地图上叠加实景同心圆尺度环',
      scaleNoGeo: '所有半径投影完全在本地矢量几何演算，绝不触发浏览器定位请求。',
      pricesTitle: '生存物价晴雨表（Bread & Insulin Index）',
      waterLabel: '清洁饮水涨幅',
      flourLabel: '面粉/主粮涨幅',
      medicineLabel: '救命药断供时长',
      daysUnit: '天',
      trendWorsening: '持续恶化',
      trendStable: '高位僵持',
      trendEasing: '略微缓解',
      nearestAidTitle: '最近核验人道救援距离测算（Haversine 球面距）',
      distanceKm: '公里',
      withinCoverage: '位于覆盖半径内',
      outOfCoverage: '超出常规覆盖圈，需外线接应',
      matchedAidTitle: '关联核验救援通道',
      visitAid: '前往官方捐赠与援助指引',
      corridorStatus: '走廊状态',
      exportCsv: '导出 CSV',
      exportJson: '导出 JSON',
    },
    aidModal: {
      title: '平民实用互助与反战行动中心',
      subtitle: '零跟踪本地避险导航 · 2G短信/高频救生哨 · 分战区离线街道包 · UN资金缺口',
      tabRouter: '走廊直通与资金缺口',
      tabFieldKit: '实战避险与求生工具',
      tabSurvival: '生存指南与 UXO 识别',
      tabFamily: '离线寻亲报平安',
      tabGlimmer: '微光呼吸急救',
      tabOffline: '离线仓与街道瓦片包',
      filterAll: '全部战区',
      filterOrgAll: '全部机构',
      officialLink: '直达机构官网（无跟踪新标签）',
      suppliesLabel: '核心紧缺物资',
      transparencyLabel: '资金与中立透明度',
      exportHtmlBtn: '导出单文件离线手册 (.html)',
      openSosBtn: '打开零依赖极简通道 (/#/sos)',
      fullscreenFlashcard: '全屏高对比急救求助大字卡',
      speakBtn: '语音播报短语',
      stopSpeakBtn: '停止播报',
      exitFullscreen: '退出全屏闪卡',
      familyBuilderTitle: '离线家庭寻亲与报平安编码卡生成器',
      familyBuilderDesc: '全流程 100% 本地浏览器演算，不上传任何个人身份或位置信息至服务器。支持生成标准核对二维码与文本备份。',
      familyFieldName: '姓名 / 常用称呼',
      familyFieldBirth: '出生年份',
      familyFieldOrigin: '原住城市 / 街区',
      familyFieldSafe: '当前暂避方位或集合约定点',
      familyFieldNote: '关键医疗需求 / 紧急留言',
      copyCardPayload: '复制标准寻亲文本',
      copiedTip: '已复制到剪贴板',
      downloadCardSvg: '下载便携二维码卡 (.svg)',
      cacheTitle: 'IndexedDB 大容量离线数据仓库管理器',
      cacheEntries: '已缓存离线数据与点云包',
      cacheSize: 'IndexedDB 占用空间',
      cacheUpdated: '最近同步时间',
      precacheNow: '一键下载全套离线包（含 1:1 点云）',
      clearCacheNow: '清空本地离线缓存',
    },
    panic: {
      pageTitle: '气象与双语词汇手记 · Local Study Notes',
      pageSubtitle: '本地离线缓存 · 最后更新：今日清晨 · 零外部请求',
      weatherLabel: '16°C · 多云转晴 · 微风 2 级',
      vocabTitle: '核心学术词汇复习卡 · Vocabulary List',
      scratchpadTitle: '个人学习备忘（仅保存在本机浏览器）· Scratchpad',
      defaultNote: '1. 夜间降温注意保暖。\n2. 复习 5 个英文学术词汇，整理下周阅读清单。\n3. 保持饮水与规律作息。',
      restoreHint: '按 Esc 键或点击右下角恢复按钮返回原视图',
      restoreBtn: '返回观测站',
    },
  },
  en: {
    brandName: 'Lifeline · 生命线',
    brandSub: 'Global Anti-War Witness & Civilian Survival Map',
    slogan: 'Witness the Cost, Deliver the Light',
    cameraGlobe: '3D Globe',
    cameraStreet3D: '3D Street',
    cameraFlat2D: '2D Flat',
    baseDark: 'Dark Vector',
    baseSatellite: 'Satellite',
    baseStreet: 'Street Map',
    zenModeEnter: 'Zen View',
    zenModeExit: 'Show HUD',
    lowPowerLabel: 'Low Power',
    searchPlaceholder: 'Search city, Admin-1 province, hospital or blackout…',
    searchNoResults: 'No matching observatory regions or facilities found',
    sosMode: 'Minimal SOS (/sos)',
    panicBtn: 'Camouflage (Esc)',
    aidCenterBtn: 'Civilian Aid & Action Hub',
    evidenceModeBtn: 'Field Evidence',
    evidenceModeExit: 'Casualty View',
    dataOfflineCached: 'IndexedDB Offline Fallback',
    expandIsland: 'Expand opportunity cost & live telemetry',
    collapseIsland: 'Collapse top capsule',
    syncStatus: {
      livePartial: 'Live Hybrid Sync · HDX/IODA Active',
      verifiedLive: 'Live Verified Feed',
      demoBaseline: 'Verified Baseline Mode',
    },
    stats: {
      civilianMin: 'Verified Min. Civilian Killed',
      injuredMin: 'Verified Civilian Injured',
      displaced: 'Forcibly Displaced Civilians',
      warCostLabel: 'Conflict Opportunity Cost',
      dailyEstimateHint: 'Modeled from public defense baselines (click to switch unit)',
      clickToSwitch: 'Switch unit',
      schoolsUnit: 'Rural Schools',
      vaccinesUnit: 'Child Vaccine Doses',
      grainUnit: 'Tons of Wheat',
      costBreakdownTitle: 'Daily Conflict Cost Breakdown by Theater',
      activeSourcesTitle: 'Live Data Pipeline Feed Telemetry',
      redlineBreakdownTitle: 'Affected Humanitarian Infrastructure Breakdown',
      liveTelemetryTitle: 'Live IODA Outage Stream & UN HDX Updates',
      iodaAlertEmpty: 'No new target-country severe IODA alerts in last 72h',
    },
    layers: {
      title: 'Spatial Controls',
      panelLayers: 'Layers',
      panelRanking: 'Admin-1 Rank',
      panelFilters: 'Filters',
      pointCloud: '1:1 Settlement Life Point Cloud (165k+ Fatalities/Missing)',
      pointCloudInjured: 'Include 1:1 Civilian Injuries (+293k)',
      pointCloudLegend: 'Red/Orange=Adult · Rose=Children · Violet=Elderly · Slate=Missing · Amber=Injured',
      conflicts: 'Cluster Summary Nodes',
      heatmap: 'Epidemic Density Heatmap',
      adminChoropleth: 'Admin-1 Provincial Boundaries & Tiers',
      redlines: 'Humanitarian Redlines (Real Coords)',
      aidNodes: 'Verified Aid & Hope Nodes',
      blackouts: 'Comm Blackout Zones (IODA)',
      silentCrisis: 'Silent Crisis Highlight',
      silentCrisisHint: 'Surface severe crises receiving minimal international press coverage',
      baseStyleTitle: 'High-Detail Basemap Theme (Keyless / Zero-403)',
    },
    filters: {
      conflictTypeTitle: 'Incident Category',
      credibilityTitle: 'Verification Grade',
      theaterTitle: 'Theater Scope',
      minTollTitle: 'Min. Civilian Toll Threshold',
      resetFilters: 'Reset Filters',
      activeBadge: 'Filtered',
    },
    patrol: {
      start: 'Auto-Patrol',
      pause: 'Pause Patrol',
      prev: 'Prev',
      next: 'Next',
      strategyLabel: 'Strategy',
      strategyLatest: 'Most Recent',
      strategySeverest: 'Highest Toll',
      strategySilent: 'Silent Crises',
      activeBanner: 'Auto-Patrol active · Click or drag map to pause immediately',
      pausedNotice: 'Manual control active',
      viewDetails: 'Open Dossier',
    },
    timeline: {
      title: 'Epidemiological Trend Curve (365-Day Daily & Cumulative)',
      w7d: '7D',
      w30d: '30D',
      w1y: '1Y',
      wCustom: 'Custom',
      play: 'Evolve',
      pause: 'Pause',
      dailyMode: 'Daily',
      cumMode: 'Cum. Killed',
      eventsCount: 'active zones',
      injuredAbbr: 'inj',
      cumSuffix: 'cum. killed',
      startDate: 'From',
      endDate: 'To',
      dragHint: 'Click or scrub across chart to inspect/slice dates',
    },
    blackoutHover: 'Communications severed. Current casualty counts are likely severely underreported; civilians are isolated.',
    drawer: {
      close: 'Close Dossier',
      prevEvent: 'Prev Event',
      nextEvent: 'Next Event',
      recordsAtLocation: 'Location History',
      verifiedMinLabel: 'Verified Minimum Estimate',
      verifiedMinNote: 'Corroborated by UN/WHO/OHCHR/IOM logs and satellite telemetry. 1:1 point cloud models urban settlement density (never private home addresses).',
      primarySourcesTitle: 'Primary Agency Reports (Click to Verify)',
      casualtiesHeading: 'Multidimensional Toll & Scale Empathy',
      civilianLabel: 'Civilians Killed (Min.)',
      injuredLabel: 'Civilians Injured',
      childrenSub: 'Est. Children Affected',
      elderlySub: 'Elderly (60+) Affected',
      missingSub: 'Missing / Under Rubble',
      combatantLabel: 'Combatants (Verified)',
      displacedLabel: 'Forcibly Displaced',
      dailyCostBadge: 'Est. Daily War Cost',
      matrixTitle: 'Proportional Life Matrix (Each point honors lost civilian lives to scale)',
      matrixUnitPrefix: 'Proportional Scale: 1 dot ≈',
      matrixClassroom: 'civilians lost — roughly',
      matrixStoryNotice: 'Anonymized composite model based on humanitarian statistics (non-identifying)',
      matrixClickPrompt: 'Select any luminous dot for an anonymized composite vignette',
      nightlightTitle: 'Pre-War vs Post-War Urban Nightlight Extinction',
      nightlightPre: 'Pre-War Baseline Grid (100%)',
      nightlightPost: 'Remaining Illumination',
      nightlightDrop: 'Urban Nightlight Lost',
      scaleTitle: 'Geodesic City Scale Overlay (Zero Location Tracking)',
      scaleRadius: 'Impact / Blackout Radius',
      scaleRefCity: 'Reference City Scale',
      scaleOverlayToggle: 'Overlay Scale Ring on Live Map',
      scaleNoGeo: 'All radius comparisons run locally on geodesic math without accessing your GPS.',
      pricesTitle: 'Bread & Insulin Survival Barometer',
      waterLabel: 'Clean Water Price',
      flourLabel: 'Staple Flour Price',
      medicineLabel: 'Essential Med Shortage',
      daysUnit: 'days',
      trendWorsening: 'Worsening',
      trendStable: 'Elevated',
      trendEasing: 'Easing',
      nearestAidTitle: 'Nearest Verified Aid Stations (Haversine Distance)',
      distanceKm: 'km',
      withinCoverage: 'Inside service radius',
      outOfCoverage: 'Outside nominal reach',
      matchedAidTitle: 'Direct Aid Corridors Serving This Zone',
      visitAid: 'Open Official Aid Portal',
      corridorStatus: 'Corridor',
      exportCsv: 'Export CSV',
      exportJson: 'Export JSON',
    },
    aidModal: {
      title: 'Civilian Mutual-Aid & Action Center',
      subtitle: 'Local Safe Routing · 2G SMS & 3.2kHz Whistle · Offline Street Packs · UN FTS Gaps',
      tabRouter: 'Aid Hubs & UN Gaps',
      tabFieldKit: 'Field Survival Tools',
      tabSurvival: 'Survival & UXO Guide',
      tabFamily: 'Offline Family Tracing',
      tabGlimmer: 'Glimmer & Calm Aid',
      tabOffline: 'Offline Packs & Cache',
      filterAll: 'All Theaters',
      filterOrgAll: 'All Organizations',
      officialLink: 'Official Portal (New Tab)',
      suppliesLabel: 'Priority Supplies',
      transparencyLabel: 'Accountability & Neutrality',
      exportHtmlBtn: 'Download Standalone Offline Manual (.html)',
      openSosBtn: 'Open Zero-Dep SOS Channel (/#/sos)',
      fullscreenFlashcard: 'Fullscreen High-Contrast Emergency Flashcard',
      speakBtn: 'Read Aloud (TTS)',
      stopSpeakBtn: 'Stop Speech',
      exitFullscreen: 'Exit Flashcard',
      familyBuilderTitle: 'Offline Family Reunion & Safe-Check Card Generator',
      familyBuilderDesc: '100% client-side computation — zero personal or location data ever leaves your device.',
      familyFieldName: 'Full Name / Common Name',
      familyFieldBirth: 'Year of Birth',
      familyFieldOrigin: 'Home City / Neighborhood',
      familyFieldSafe: 'Temporary Safe Point / Rally Plan',
      familyFieldNote: 'Critical Medical Needs / Message',
      copyCardPayload: 'Copy Safe-Check Text',
      copiedTip: 'Copied to clipboard',
      downloadCardSvg: 'Download QR Card (.svg)',
      cacheTitle: 'IndexedDB Offline Data & Binary Pointcloud Manager',
      cacheEntries: 'Cached Datasets & Binaries',
      cacheSize: 'IndexedDB Footprint',
      cacheUpdated: 'Last Cached Timestamp',
      precacheNow: 'Download All Offline Packs (incl. 1:1 Pointcloud)',
      clearCacheNow: 'Clear Local Offline Cache',
    },
    panic: {
      pageTitle: 'Daily Weather & Bilingual Study Notes',
      pageSubtitle: 'Local Offline Cache · Updated This Morning · Zero Network Traffic',
      weatherLabel: '16°C · Partly Cloudy · Light Breeze 2Bft',
      vocabTitle: 'Academic Vocabulary Review · Vocabulary List',
      scratchpadTitle: 'Personal Study Notes (Stored Locally Only)',
      defaultNote: '1. Cool temperature tonight; pack warm layers.\n2. Review 5 academic vocabulary words.\n3. Keep hydrated and track sleep hours.',
      restoreHint: 'Press Esc or click restore at bottom-right to return',
      restoreBtn: 'Restore View',
    },
  },
};

function mergeUiCopy(
  base: UIText,
  patch: Partial<{
    brandName: string;
    brandSub: string;
    cameraGlobe: string;
    cameraStreet3D: string;
    cameraFlat2D: string;
    aidCenterBtn: string;
    blackoutHover: string;
    stats: Partial<UIText['stats']>;
    layers: Partial<UIText['layers']>;
    filters: Partial<UIText['filters']>;
    patrol: Partial<UIText['patrol']>;
    timeline: Partial<UIText['timeline']>;
    drawer: Partial<UIText['drawer']>;
    aidModal: Partial<UIText['aidModal']>;
    panic: Partial<UIText['panic']>;
  }>,
): UIText {
  return {
    ...base,
    ...patch,
    stats: { ...base.stats, ...patch.stats },
    layers: { ...base.layers, ...patch.layers },
    filters: { ...base.filters, ...patch.filters },
    patrol: { ...base.patrol, ...patch.patrol },
    timeline: { ...base.timeline, ...patch.timeline },
    drawer: { ...base.drawer, ...patch.drawer },
    aidModal: { ...base.aidModal, ...patch.aidModal },
    panic: { ...base.panic, ...patch.panic },
  };
}

export const UI_COPY: Record<Language, UIText> = {
  zh: BASE_UI_COPY.zh,
  'zh-TW': mergeUiCopy(BASE_UI_COPY.zh, {
    brandName: '生命線 · Lifeline',
    brandSub: '反戰平民見證與離線避險生命線',
    aidCenterBtn: '平民實戰互助與救援中心',
    timeline: {
      w7d: '近 7 天',
      w30d: '近 30 天',
      w1y: '近 1 年',
      wCustom: '自訂區間',
      play: '演化回放',
      pause: '暫停回放',
      dailyMode: '每日新增',
      cumMode: '累計傷亡',
      eventsCount: '處活躍戰區',
    },
    aidModal: {
      title: '平民實用互助與反戰行動中心',
      tabRouter: '走廊直通與資金缺口',
      tabFieldKit: '實戰避險與求生工具',
      tabSurvival: '生存指南與 UXO 識別',
      tabFamily: '離線尋親報平安',
      tabGlimmer: '微光呼吸急救',
      tabOffline: '離線倉與街道瓦片包',
    },
  }),
  en: BASE_UI_COPY.en,
  ar: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · شريان الحياة',
    brandSub: 'مرصد الشهادة المدنية وخريطة النجاة دون إنترنت',
    cameraGlobe: 'كرة 3D',
    cameraStreet3D: 'شوارع 3D',
    cameraFlat2D: 'خريطة 2D',
    aidCenterBtn: 'مركز النجاة والمساعدة المدنية',
    blackoutHover: 'انقطاع اتصالات شامل: يُرجى الحذر من نقص الإحصاء الميداني وعزلة المدنيين',
    stats: {
      civilianMin: 'ضحايا مدنيون موثقون (الحد الأدنى)',
      injuredMin: 'إصابات مدنية موثقة',
      displaced: 'النازحون قسراً',
      warCostLabel: 'مقابل كلفة الحرب في المدة',
      schoolsUnit: 'مدرسة ريفية',
      vaccinesUnit: 'جرعة لقاح أطفال',
      grainUnit: 'طن قمح إغاثي',
    },
    layers: {
      title: 'وحدة التحكم المكانية',
      pointCloud: 'سحابة الضحايا 1:1 على المباني الحقيقية',
      pointCloudInjured: 'طبقة المصابين 1:1 (+293 ألف)',
      conflicts: 'نقاط بؤر النزاع',
      heatmap: 'خريطة الكثافة الحرارية',
      adminChoropleth: 'حدود الأقاليم والمناطق المتضررة',
      redlines: 'المستشفيات والمياه المحمية دولياً',
      aidNodes: 'مراكز الإغاثة الموثقة',
      blackouts: 'مناطق انقطاع الاتصالات (IODA)',
      silentCrisis: 'الأزمات الصامتة المنسية',
    },
    timeline: {
      w7d: '7 أيام',
      w30d: '30 يوماً',
      w1y: 'سنة كاملة',
      wCustom: 'نطاق مخصص',
      play: 'تشغيل التطور',
      pause: 'إيقاف',
      dailyMode: 'يومي',
      cumMode: 'تراكمي',
      eventsCount: 'منطقة نشطة',
    },
    drawer: {
      close: 'إغلاق الملف',
      prevEvent: 'السابق',
      nextEvent: 'التالي',
      casualtiesHeading: 'تفصيل الخسائر المدنية الموثقة',
      civilianLabel: 'شهداء/ضحايا مدنيون (الحد الأدنى)',
      injuredLabel: 'مصابون مدنيون',
      displacedLabel: 'نازحون قسراً',
      nearestAidTitle: 'أقرب نقاط الإغاثة والطوارئ',
      visitAid: 'فتح الموقع الرسمي للمنظمة',
    },
    aidModal: {
      title: 'مركز النجاة والطوارئ والتضامن المدني',
      subtitle: 'مسارات هروب على خرائط الشوارع OSM · رسائل طوارئ <120B · صافرة 3.2kHz · خرائط أوفلاين',
      tabRouter: 'الممرات والفجوات التمويلية',
      tabFieldKit: 'مسار الهروب وأدوات النجاة',
      tabSurvival: 'دليل البقاء والمخلفات الحربية',
      tabFamily: 'بطاقة لمّ الشمل أوفلاين',
      tabGlimmer: 'تهدئة الصدمة والتنفس',
      tabOffline: 'التخزين المحلي وحزم الأوفلاين',
      filterAll: 'جميع الساحات',
      filterOrgAll: 'جميع المنظمات',
      officialLink: 'الموقع الرسمي (دون تتبع)',
      exportHtmlBtn: 'تنزيل دليل طوارئ (.html)',
      openSosBtn: 'فتح وضع SOS فائق الخفة',
    },
    panic: {
      pageTitle: 'مفكرة الطقس ومفردات الدراسة اليومية',
      pageSubtitle: 'نسخة محلية دون شبكة · صفر حركة بيانات',
      restoreBtn: 'العودة للمرصد',
    },
  }),
  uk: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · Лінія життя',
    brandSub: 'Архів цивільних свідчень та офлайн-порятунок',
    cameraGlobe: '3D Глобус',
    cameraStreet3D: '3D Вулиці',
    cameraFlat2D: '2D План',
    aidCenterBtn: 'Центр порятунку та маршрутів',
    blackoutHover: 'Повний блекаут зв’язку: дані про втрати можуть бути суттєво занижені',
    stats: {
      civilianMin: 'Підтверджені загиблі цивільні (мін.)',
      injuredMin: 'Поранені цивільні',
      displaced: 'Вимушені переселенці',
      warCostLabel: 'Еквівалент витрат на війну',
      schoolsUnit: 'сільських шкіл',
      vaccinesUnit: 'дитячих вакцин',
      grainUnit: 'тонн зерна',
    },
    layers: {
      title: 'Керування шарами мапи',
      pointCloud: '1:1 Хмара цивільних втрат по будівлях',
      pointCloudInjured: 'Шар поранених 1:1 (+293 тис.)',
      redlines: 'Лікарні та водогони (червоні лінії)',
      aidNodes: 'Перевірені гуманітарні центри',
      blackouts: 'Зони блекаутів (IODA)',
    },
    timeline: {
      w7d: '7 днів',
      w30d: '30 днів',
      w1y: '1 рік',
      wCustom: 'Власний інтервал',
      play: 'Відтворити',
      pause: 'Пауза',
      dailyMode: 'Щодня',
      cumMode: 'Накопичено',
      eventsCount: 'активних регіонів',
    },
    drawer: {
      close: 'Закрити досьє',
      prevEvent: 'Попередня',
      nextEvent: 'Наступна',
      nearestAidTitle: 'Найближчі пункти допомоги',
      visitAid: 'Перейти на офіційний ресурс',
    },
    aidModal: {
      title: 'Центр безпечної евакуації та допомоги цивільним',
      subtitle: 'Реальні маршрути вулицями OSM · SMS SOS <120B · Сирена 3.2kHz · Офлайн-пакети',
      tabRouter: 'Коридори й дефіцит фондів',
      tabFieldKit: 'Маршрут евакуації та SOS',
      tabSurvival: 'Виживання та мінна безпека',
      tabFamily: 'Пошук рідних (QR офлайн)',
      tabGlimmer: 'Дихальна стабілізація',
      tabOffline: 'Офлайн-сховище та мапи',
      filterAll: 'Усі регіони',
      filterOrgAll: 'Усі організації',
      officialLink: 'Офіційний сайт (без стеження)',
      exportHtmlBtn: 'Зберегти офлайн-довідник (.html)',
      openSosBtn: 'Легкий режим SOS (/#/sos)',
    },
    panic: {
      pageTitle: 'Щоденна погода та навчальні нотатки',
      pageSubtitle: 'Локальний кеш · Нуль мережевого трафіку',
      restoreBtn: 'Повернутися',
    },
  }),
  ru: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · Линия жизни',
    brandSub: 'Хроника гражданских свидетельств и офлайн-спасение',
    cameraGlobe: '3D Глобус',
    cameraStreet3D: '3D Улицы',
    cameraFlat2D: '2D План',
    aidCenterBtn: 'Центр эвакуации и помощи',
    blackoutHover: 'Отключение связи: реальные потери среди мирных жителей могут быть существенно выше',
    stats: {
      civilianMin: 'Подтверждённые жертвы среди мирных (мин.)',
      injuredMin: 'Раненые мирные жители',
      displaced: 'Вынужденно перемещённые',
      warCostLabel: 'Эквивалент цены войны',
      schoolsUnit: 'сельских школ',
      vaccinesUnit: 'доз детских вакцин',
      grainUnit: 'тонн пшеницы',
    },
    layers: {
      title: 'Слои и пространственный анализ',
      pointCloud: '1:1 Облако потерь по зданиям и улицам',
      pointCloudInjured: 'Слой раненых 1:1 (+293 тыс.)',
      redlines: 'Больницы и водозаборы (красные линии)',
      aidNodes: 'Проверенные гуманитарные хабы',
      blackouts: 'Зоны блэкаутов (IODA)',
    },
    timeline: {
      w7d: '7 дней',
      w30d: '30 дней',
      w1y: '1 год',
      wCustom: 'Свой период',
      play: 'Воспроизвести',
      pause: 'Пауза',
      dailyMode: 'За день',
      cumMode: 'Нарастающим',
      eventsCount: 'активных зон',
    },
    drawer: {
      close: 'Закрыть',
      prevEvent: 'Предыдущее',
      nextEvent: 'Следующее',
      nearestAidTitle: 'Ближайшие точки помощи',
      visitAid: 'Перейти на официальный сайт',
    },
    aidModal: {
      title: 'Центр гражданской эвакуации и взаимопомощи',
      subtitle: 'Маршруты по улицам OSM · SMS <120B · Маяк 3.2kHz · Офлайн-карты',
      tabRouter: 'Коридоры и фонды ООН',
      tabFieldKit: 'Маршрут и SOS-набор',
      tabSurvival: 'Выживание и минная угроза',
      tabFamily: 'Поиск семьи (QR офлайн)',
      tabGlimmer: 'Дыхательная помощь',
      tabOffline: 'Офлайн-пакеты и кеш',
      filterAll: 'Все регионы',
      filterOrgAll: 'Все организации',
      officialLink: 'Официальный ресурс',
      exportHtmlBtn: 'Скачать офлайн-памятку (.html)',
      openSosBtn: 'Открыть режим SOS (/#/sos)',
    },
    panic: {
      pageTitle: 'Погода и учебный блокнот',
      pageSubtitle: 'Локальный режим без сети',
      restoreBtn: 'Вернуться к карте',
    },
  }),
  fr: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · Ligne de vie',
    brandSub: 'Témoignage civil & survie hors ligne',
    cameraGlobe: 'Globe 3D',
    cameraStreet3D: 'Rues 3D',
    cameraFlat2D: 'Plan 2D',
    aidCenterBtn: 'Itinéraire sûr & Secours',
    stats: {
      civilianMin: 'Pertes civiles vérifiées (min.)',
      injuredMin: 'Civils blessés vérifiés',
      displaced: 'Personnes déplacées',
      warCostLabel: 'Coût humain équivalent',
      schoolsUnit: 'écoles rurales',
      vaccinesUnit: 'vaccins pédiatriques',
      grainUnit: 'tonnes de blé',
    },
    timeline: {
      w7d: '7 j',
      w30d: '30 j',
      w1y: '1 an',
      wCustom: 'Plage',
      play: 'Lire',
      pause: 'Pause',
      dailyMode: 'Quotidien',
      cumMode: 'Cumul',
      eventsCount: 'zones actives',
    },
    aidModal: {
      title: 'Centre d’aide et d’évacuation civile',
      tabRouter: 'Corridors & Financements',
      tabFieldKit: 'Routage sûr & Kit SOS',
      tabSurvival: 'Survie & Munitions (UXO)',
      tabFamily: 'Retrouvailles hors ligne',
      tabGlimmer: 'Respiration d’urgence',
      tabOffline: 'Dépôt & Tuiles hors ligne',
      officialLink: 'Site officiel (sans traçage)',
      exportHtmlBtn: 'Exporter manuel (.html)',
      openSosBtn: 'Mode ultra-léger (/#/sos)',
    },
  }),
  es: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · Línea de Vida',
    brandSub: 'Testimonio Civil y Ruta de Supervivencia',
    cameraGlobe: 'Globo 3D',
    cameraStreet3D: 'Calles 3D',
    cameraFlat2D: 'Plano 2D',
    aidCenterBtn: 'Ruta segura y ayuda',
    stats: {
      civilianMin: 'Víctimas civiles verificadas (mín.)',
      injuredMin: 'Heridos civiles verificados',
      displaced: 'Personas desplazadas',
      warCostLabel: 'Equivalente del gasto bélico',
      schoolsUnit: 'escuelas rurales',
      vaccinesUnit: 'vacunas infantiles',
      grainUnit: 'toneladas de trigo',
    },
    timeline: {
      w7d: '7 d',
      w30d: '30 d',
      w1y: '1 año',
      wCustom: 'Rango',
      play: 'Reproducir',
      pause: 'Pausar',
      dailyMode: 'Diario',
      cumMode: 'Acumulado',
      eventsCount: 'zonas activas',
    },
    aidModal: {
      title: 'Centro de Rutas Seguras y Ayuda Civil',
      tabRouter: 'Corredores y Brecha ONU',
      tabFieldKit: 'Ruta Segura y Kit SOS',
      tabSurvival: 'Supervivencia y Explosivos',
      tabFamily: 'Localización Familiar Offline',
      tabGlimmer: 'Calma Respiratoria',
      tabOffline: 'Almacén y Mapas Offline',
      officialLink: 'Enlace oficial sin rastreo',
      exportHtmlBtn: 'Descargar guía (.html)',
      openSosBtn: 'Canal mínimo SOS (/#/sos)',
    },
  }),
  my: mergeUiCopy(BASE_UI_COPY.en, {
    brandName: 'Lifeline · အသက်သွေးကြော',
    brandSub: 'အရပ်သားသက်သေနှင့် အော့ဖ်လိုင်းကယ်ဆယ်ရေး',
    cameraGlobe: '3D ကမ္ဘာလုံး',
    cameraStreet3D: '3D လမ်းမ',
    cameraFlat2D: '2D မြေပုံ',
    aidCenterBtn: 'ဘေးကင်းလမ်းနှင့်အကူအညီ',
    stats: {
      civilianMin: 'အတည်ပြု အရပ်သားသေဆုံးမှု (အနည်းဆုံး)',
      injuredMin: 'အရပ်သားဒဏ်ရာရမှု',
      displaced: 'စစ်ဘေးရှောင်ဦးရေ',
      warCostLabel: 'စစ်စရိတ်နှိုင်းယှဉ်တန်ဖိုး',
      schoolsUnit: 'ကျေးလက်စာသင်ကျောင်း',
      vaccinesUnit: 'ကလေးကာကွယ်ဆေး',
      grainUnit: 'တန်ချိန်ဂျုံစပါး',
    },
    timeline: {
      w7d: '၇ ရက်',
      w30d: '၃၀ ရက်',
      w1y: '၁ နှစ်',
      wCustom: 'စိတ်ကြိုက်',
      play: 'ပြန်ဖွင့်',
      pause: 'ရပ်',
      eventsCount: 'စစ်မက်ဇုန်',
    },
    aidModal: {
      title: 'အရပ်သားဘေးကင်းလမ်းညွှန်နှင့် ကူညီရေးဗဟို',
      tabRouter: 'လမ်းကြောင်းနှင့် UN ရန်ပုံငွေ',
      tabFieldKit: 'လမ်းကြောင်းရှာ & SOS ကိရိယာ',
      tabSurvival: 'အသက်ရှင်သန်ရေး & UXO',
      tabFamily: 'မိသားစုရှာဖွေရေး QR',
      tabGlimmer: 'စိတ်ငြိမ်အသက်ရှူနည်း',
      tabOffline: 'အော့ဖ်လိုင်းမြေပုံသိမ်းဆည်းမှု',
      officialLink: 'တရားဝင်ဝဘ်ဆိုက်ဖွင့်ရန်',
      exportHtmlBtn: 'အော့ဖ်လိုင်းလမ်းညွှန် (.html)',
      openSosBtn: 'အမြန် SOS စာမျက်နှာ',
    },
  }),
};

export const CONFLICT_TYPE_LABELS: Record<ConflictType, { zh: string; en: string; color: string }> = {
  airstrike: { zh: '空袭 / 炮击', en: 'Airstrike / Shelling', color: '#E11D48' },
  ground_battle: { zh: '地面交火 / 围城', en: 'Ground Battle / Siege', color: '#F59E0B' },
  border_skirmish: { zh: '边境摩擦 / 局部冲突', en: 'Border Skirmish', color: '#A855F7' },
  humanitarian_crisis: { zh: '复合人道危机', en: 'Humanitarian Crisis', color: '#FB7185' },
};

export const CREDIBILITY_LABELS: Record<CredibilityLevel, { zh: string; en: string; toneClass: string }> = {
  satellite_confirmed: {
    zh: '卫星火点监测确认',
    en: 'Satellite Thermal Confirmed',
    toneClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  multi_source_verified: {
    zh: '多方信源核实',
    en: 'Multi-Source Verified',
    toneClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  single_source_pending: {
    zh: '单方通报·待核实',
    en: 'Single-Source · Pending',
    toneClass: 'border-purple-400/40 bg-purple-500/15 text-purple-200',
  },
  blackout_underestimate: {
    zh: '通信中断·低估预警',
    en: 'Blackout · Undercount Risk',
    toneClass: 'border-slate-400/50 bg-slate-500/20 text-slate-200',
  },
};

export const REDLINE_FACILITY_LABELS: Record<HumanitarianRedline['facilityType'], { zh: string; en: string }> = {
  hospital: { zh: '医疗与产科设施', en: 'Hospital / Maternity' },
  school: { zh: '校园与避难校舍', en: 'School / Shelter' },
  water_plant: { zh: '供水与淡化站', en: 'Water Supply Plant' },
  power_grid: { zh: '民用供暖与电网', en: 'Civilian Power / Heating' },
  corridor: { zh: '人道救援走廊', en: 'Humanitarian Corridor' },
};

export const CORRIDOR_STATUS_LABELS: Record<'open' | 'intermittent' | 'blocked', { zh: string; en: string; cls: string }> = {
  open: { zh: '通道相对畅通', en: 'Corridor Open', cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' },
  intermittent: { zh: '间歇性受限通行', en: 'Intermittent Access', cls: 'text-amber-300 border-amber-500/40 bg-amber-500/10' },
  blocked: { zh: '当前受阻中断', en: 'Blocked / Halted', cls: 'text-rose-300 border-rose-500/40 bg-rose-500/10' },
};

export function convertCostToHumanitarian(
  totalDailyUsd: number,
  windowDays: number,
  mode: CostConversionMode,
): { value: number; unitCostNote: { zh: string; en: string } } {
  // 采用真实波动衰减加权等效天数与国际标准基础设施造价基准，避免把单日峰值军费机械乘满全年
  const effectiveDays =
    windowDays <= 30 ? windowDays : 30 + (windowDays - 30) * 0.32;
  const totalBudget = totalDailyUsd * effectiveDays;
  if (mode === 'schools') {
    return {
      value: Math.floor(totalBudget / 450000),
      unitCostNote: {
        zh: `按 ${windowDays} 日窗口强度等效（${Math.round(effectiveDays)} 峰值日）及单所标准乡村抗震小学 $450,000 推算`,
        en: `Modeled over ${windowDays}d intensity-weighted window (~${Math.round(effectiveDays)} peak-eq days) at $450,000 per resilient school`,
      },
    };
  }
  if (mode === 'vaccines') {
    return {
      value: Math.floor(totalBudget / 3.2),
      unitCostNote: {
        zh: `按 ${windowDays} 日窗口等效耗费及冷链儿童基础免疫全套 $3.20/剂推算`,
        en: `Modeled over ${windowDays}d weighted window at $3.20 per cold-chain pediatric dose`,
      },
    };
  }
  return {
    value: Math.floor(totalBudget / 360),
    unitCostNote: {
      zh: `按 ${windowDays} 日窗口等效耗费及国际人道应急粮食调运小麦 $360/吨推算`,
      en: `Modeled over ${windowDays}d weighted window at $360 per metric ton of humanitarian wheat`,
    },
  };
}

export const THEATER_FILTER_OPTIONS = [
  { key: 'ALL', label: { zh: '全部战区', en: 'All Theaters' } },
  { key: 'eastern_europe', label: { zh: '东欧', en: 'E. Europe' } },
  { key: 'middle_east', label: { zh: '中东 / 叙也加黎', en: 'Middle East' } },
  { key: 'sudan_east_africa', label: { zh: '苏丹 / 东非之角', en: 'Sudan & Horn' } },
  { key: 'myanmar', label: { zh: '缅甸 / 东南亚', en: 'Myanmar' } },
  { key: 'sahel', label: { zh: '萨赫勒', en: 'Sahel' } },
  { key: 'drc', label: { zh: '刚果(金)', en: 'DR Congo' } },
  { key: 'haiti', label: { zh: '海地', en: 'Haiti' } },
] as const;

export const REFERENCE_CITIES = [
  { id: 'shanghai', name: { zh: '上海中心城区参考尺度', en: 'Shanghai Urban Core' }, coreRadiusKm: 18 },
  { id: 'tokyo', name: { zh: '东京 23 区参考尺度', en: 'Tokyo 23 Wards' }, coreRadiusKm: 14 },
  { id: 'london', name: { zh: '大伦敦内环参考尺度', en: 'Inner London' }, coreRadiusKm: 12 },
  { id: 'nyc', name: { zh: '纽约五区参考尺度', en: 'New York City' }, coreRadiusKm: 20 },
  { id: 'paris', name: { zh: '巴黎小皇冠参考尺度', en: 'Paris Metro Core' }, coreRadiusKm: 10 },
  { id: 'seoul', name: { zh: '首尔特别市参考尺度', en: 'Seoul Special City' }, coreRadiusKm: 15 },
  { id: 'singapore', name: { zh: '新加坡全岛参考尺度', en: 'Singapore Island' }, coreRadiusKm: 21 },
  { id: 'berlin', name: { zh: '柏林 A/B 区参考尺度', en: 'Berlin AB Ring' }, coreRadiusKm: 17 },
  { id: 'beijing', name: { zh: '北京五环内参考尺度', en: 'Beijing 5th Ring' }, coreRadiusKm: 22 },
  { id: 'cairo', name: { zh: '大开罗核心圈尺度', en: 'Greater Cairo Core' }, coreRadiusKm: 19 },
] as const;

export const CAMERA_MODE_LIST: MapCameraMode[] = ['globe_3d', 'street_3d', 'flat_2d'];
export const PATROL_STRATEGY_LIST: PatrolStrategy[] = ['latest', 'severest', 'silent_crisis'];
