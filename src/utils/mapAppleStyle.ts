import type { ExpressionSpecification, Map as MapLibreEngine, MapOptions } from 'maplibre-gl';
import type { Language, MapBaseTheme } from '../types/schema';
import { getMapLanguageKey } from '../i18n/multilingualPack';

export function buildPlaceTextExpression(lang: Language): unknown[] {
  const primary = getMapLanguageKey(lang);
  if (lang === 'zh') {
    return ['coalesce', ['get', 'name:zh-Hans'], ['get', 'name:zh-CN'], ['get', 'name:zh'], ['get', 'name:en'], ['get', 'name']];
  }
  if (lang === 'zh-TW') {
    return ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name:zh-TW'], ['get', 'name:zh'], ['get', 'name:en'], ['get', 'name']];
  }
  if (lang === 'en') {
    return ['coalesce', ['get', 'name:en'], ['get', 'name']];
  }
  return ['coalesce', ['get', primary], ['get', 'name:en'], ['get', 'name']];
}

/**
 * 构建国际商业级 Apple Maps 精密制图矢量基底图层：
 * 1. 仅在广域全球视图（z <= 6）显示世界简图轮廓，进入国家/城市（z >= 6）100% 切换至高精度 OpenFreeMap 海岸线/水体，杜绝粗色块出界。
 * 2. 精细化水体护岸线、林地/草地/沙滩/湿地微分化地表、医院/校园/体育场边界、7 级路网边线护栏与铁轨纹理。
 * 3. 引入建筑物投影轮廓线（ofm-building-shadow + footprint）与温润渐层 3D 挤压建筑立面，彻底消除“浮动灰块”和边缘模糊。
 */
export function buildAppleDetailBaseLayers() {
  return [
    {
      id: 'bg-space',
      type: 'background',
      paint: { 'background-color': '#131B29' },
    },
    /* 1:50M 世界矢量底图严格限幅至 z <= 6.2 并随缩放渐隐，避免近景海岸线粗糙出界 */
    {
      id: 'local-countries-fill',
      type: 'fill',
      source: 'local-countries',
      maxzoom: 6.4,
      paint: {
        'fill-color': '#121926',
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 0.96, 6.2, 0.0],
      },
    },
    {
      id: 'local-countries-line',
      type: 'line',
      source: 'local-countries',
      maxzoom: 6.4,
      paint: {
        'line-color': 'rgba(148, 163, 184, 0.28)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.7, 5, 1.1],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 1.0, 6.2, 0.0],
      },
    },
    {
      id: 'base-esri-satellite',
      type: 'raster',
      source: 'esri-satellite',
      layout: { visibility: 'none' },
      paint: {
        'raster-brightness-max': 0.96,
        'raster-contrast': 0.10,
        'raster-saturation': 0.0,
        'raster-fade-duration': 180,
      },
    },
    /* 高精度水体填充 + 锐利海岸/河岸线描边 */
    {
      id: 'ofm-water',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'water',
      layout: { visibility: 'visible' },
      paint: { 'fill-color': '#050C18' },
    },
    {
      id: 'ofm-water-shoreline',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'water',
      minzoom: 2,
      layout: { visibility: 'visible', 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['interpolate', ['linear'], ['zoom'], 2, 'rgba(56, 189, 248, 0.14)', 8, 'rgba(56, 189, 248, 0.24)'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.5, 6, 0.8, 13, 1.25],
      },
    },
    /* 自然地貌纹理（林地 / 草坪 / 沙地 / 农田 / 湿地），低对比高纯净 */
    {
      id: 'ofm-landcover-nature',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'landcover',
      minzoom: 6.5,
      layout: { visibility: 'visible' },
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          'wood',
          'rgba(17, 46, 36, 0.65)',
          'grass',
          'rgba(21, 52, 41, 0.52)',
          'sand',
          'rgba(46, 40, 32, 0.56)',
          'farmland',
          'rgba(22, 34, 34, 0.45)',
          'wetland',
          'rgba(14, 42, 54, 0.52)',
          'rgba(16, 23, 34, 0.25)',
        ],
      },
    },
    {
      id: 'ofm-park',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'park',
      minzoom: 8,
      layout: { visibility: 'visible' },
      paint: { 'fill-color': 'rgba(16, 185, 129, 0.14)' },
    },
    {
      id: 'ofm-park-outline',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'park',
      minzoom: 10.5,
      layout: { visibility: 'visible' },
      paint: {
        'line-color': 'rgba(52, 211, 153, 0.22)',
        'line-width': 0.8,
      },
    },
    {
      id: 'ofm-waterway',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'waterway',
      minzoom: 6,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#0D2946',
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 6, 0.6, 12, 2.1, 16, 5.2],
      },
    },
    /* 城市细分区（去除宽泛 residential 大面积灰粉底块，仅精准着色医院/学校/体育场/商业/工业区） */
    {
      id: 'ofm-landuse-urban',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'landuse',
      minzoom: 10,
      layout: { visibility: 'visible' },
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['hospital', 'school', 'university', 'commercial', 'industrial', 'stadium', 'cemetery', 'railway']],
      ],
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          'hospital',
          'rgba(244, 63, 94, 0.16)',
          ['school', 'university'],
          'rgba(245, 158, 11, 0.12)',
          'stadium',
          'rgba(16, 185, 129, 0.15)',
          'commercial',
          'rgba(30, 41, 59, 0.44)',
          'industrial',
          'rgba(23, 31, 45, 0.46)',
          'rgba(20, 28, 40, 0.35)',
        ],
      },
    },
    {
      id: 'ofm-landuse-outline',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'landuse',
      minzoom: 12,
      layout: { visibility: 'visible' },
      filter: ['in', ['get', 'class'], ['literal', ['hospital', 'school', 'university', 'stadium']]],
      paint: {
        'line-color': [
          'match',
          ['get', 'class'],
          'hospital',
          'rgba(251, 113, 133, 0.28)',
          ['school', 'university'],
          'rgba(251, 191, 36, 0.24)',
          'rgba(52, 211, 153, 0.26)',
        ],
        'line-width': 0.9,
      },
    },
    {
      id: 'ofm-aeroway',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'aeroway',
      minzoom: 9,
      layout: { visibility: 'visible', 'line-cap': 'square' },
      paint: {
        'line-color': 'rgba(148, 163, 184, 0.45)',
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 9, 1.5, 14, 9.5, 17, 22],
      },
    },
    /* Apple 级 7 阶清晰道路系统（行人步道 -> 支路路牙/车道 -> 铁路 -> 主干路牙/车道 -> 桥梁强调） */
    {
      id: 'ofm-roads-footway',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 13.5,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      filter: ['in', ['get', 'class'], ['literal', ['path', 'pedestrian', 'track']]],
      paint: {
        'line-color': 'rgba(148, 163, 184, 0.36)',
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13.5, 0.7, 17, 2.4],
        'line-dasharray': [2.2, 1.8],
      },
    },
    {
      id: 'ofm-roads-minor-casing',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 11,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'unclassified']]],
      paint: {
        'line-color': 'rgba(8, 12, 20, 0.88)',
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 1.6, 14, 4.8, 17, 11.5],
      },
    },
    {
      id: 'ofm-roads-minor',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 9.5,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'unclassified']]],
      paint: {
        'line-color': 'rgba(100, 116, 139, 0.56)',
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 9.5, 0.55, 14, 3.0, 17, 8.6],
      },
    },
    {
      id: 'ofm-rail',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 8.5,
      layout: { visibility: 'visible' },
      filter: ['==', ['get', 'class'], 'rail'],
      paint: {
        'line-color': 'rgba(148, 163, 184, 0.52)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8.5, 0.85, 15, 2.2],
        'line-dasharray': [4, 3],
      },
    },
    {
      id: 'ofm-roads-major-casing',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 6,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
      paint: {
        'line-color': 'rgba(7, 10, 17, 0.92)',
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 6, 1.5, 12, 5.0, 17, 15.0],
      },
    },
    {
      id: 'ofm-roads-major',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'transportation',
      minzoom: 4,
      layout: { visibility: 'visible', 'line-cap': 'round', 'line-join': 'round' },
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
      paint: {
        'line-color': [
          'match',
          ['get', 'class'],
          'motorway',
          '#D99B26',
          'trunk',
          '#C29336',
          'primary',
          'rgba(203, 213, 225, 0.72)',
          'rgba(148, 163, 184, 0.58)',
        ],
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 4, 0.65, 12, 3.2, 17, 11.4],
      },
    },
    {
      id: 'ofm-boundary-admin',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'boundary',
      layout: { visibility: 'visible' },
      paint: {
        'line-color': [
          'case',
          ['==', ['get', 'admin_level'], 2],
          'rgba(226, 232, 240, 0.52)',
          'rgba(148, 163, 184, 0.24)',
        ],
        'line-width': ['case', ['==', ['get', 'admin_level'], 2], 1.25, 0.75],
        'line-dasharray': [3, 2],
      },
    },
    /* Apple 建筑层次：建筑地面微投影 + 2D 精细边缘线 + 方向光照 3D 体块 */
    {
      id: 'ofm-building-shadow',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'building',
      minzoom: 12.2,
      paint: {
        'fill-color': 'rgba(2, 6, 14, 0.42)',
        'fill-translate': [2.2, 2.2],
        'fill-translate-anchor': 'viewport',
      },
    },
    {
      id: 'ofm-building-2d',
      type: 'fill',
      source: 'ofm-vector',
      'source-layer': 'building',
      minzoom: 11.2,
      maxzoom: 12.6,
      paint: {
        'fill-color': '#1D2737',
        'fill-outline-color': 'rgba(148, 163, 184, 0.34)',
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11.2, 0.35, 12.0, 0.85, 12.6, 0.0],
      },
    },
    {
      id: 'ofm-building-footprint',
      type: 'line',
      source: 'ofm-vector',
      'source-layer': 'building',
      minzoom: 13.0,
      paint: {
        'line-color': 'rgba(148, 163, 184, 0.24)',
        'line-width': 0.65,
      },
    },
    {
      id: 'ofm-building-3d',
      type: 'fill-extrusion',
      source: 'ofm-vector',
      'source-layer': 'building',
      minzoom: 12.2,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], 10],
          0,
          '#1E293B',
          22,
          '#29374E',
          55,
          '#374A67',
          110,
          '#4B6183',
        ],
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 12.2, 0.35, 13.8, 0.94],
      },
    },
  ] as MapOptions['style'] extends { layers: infer L } ? L : unknown[];
}

export function buildAppleDetailLabelLayers(labelExpr: ExpressionSpecification) {
  return [
    {
      id: 'ofm-poi-labels',
      type: 'symbol',
      source: 'ofm-vector',
      'source-layer': 'poi',
      minzoom: 13.8,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['hospital', 'school', 'college', 'university', 'railway', 'park']],
      ],
      layout: {
        visibility: 'visible',
        'text-field': labelExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': 10.5,
        'text-max-width': 8.5,
        'text-padding': 8,
      },
      paint: {
        'text-color': [
          'match',
          ['get', 'class'],
          ['hospital', 'pharmacy'],
          '#FDA4AF',
          ['school', 'college', 'university'],
          '#FDE68A',
          '#CBD5E1',
        ],
        'text-halo-color': 'rgba(7, 9, 14, 0.94)',
        'text-halo-width': 1.5,
      },
    },
    {
      id: 'ofm-road-labels',
      type: 'symbol',
      source: 'ofm-vector',
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        visibility: 'visible',
        'symbol-placement': 'line',
        'text-field': labelExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 12],
        'text-letter-spacing': 0.03,
        'symbol-spacing': 260,
      },
      paint: {
        'text-color': 'rgba(241, 245, 249, 0.94)',
        'text-halo-color': 'rgba(7, 9, 14, 0.95)',
        'text-halo-width': 1.75,
      },
    },
    {
      id: 'ofm-place-labels',
      type: 'symbol',
      source: 'ofm-vector',
      'source-layer': 'place',
      minzoom: 2,
      layout: {
        visibility: 'visible',
        'text-field': labelExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['match', ['get', 'class'], 'country', 12.5, 'city', 12, 'town', 10.5, 9.5],
        'text-max-width': 8,
        'text-padding': 4,
      },
      paint: {
        'text-color': ['match', ['get', 'class'], 'country', '#E2E8F0', '#CBD5E1'],
        'text-halo-color': 'rgba(7, 9, 14, 0.96)',
        'text-halo-width': 1.8,
      },
    },
  ];
}

/** 根据主题（精密暗夜 / Apple 日光写实 / 实景卫星3D）实时切换底图色调、海岸线边框、阴影与太阳光照，并在省电模式下自动裁减重度 3D 渲染 */
export function applyAppleBaseThemeToMap(
  map: MapLibreEngine,
  theme: MapBaseTheme,
  lowPowerMode: boolean,
): void {
  const vectorBaseIds = [
    'ofm-water',
    'ofm-water-shoreline',
    'ofm-landcover-nature',
    'ofm-park',
    'ofm-park-outline',
    'ofm-waterway',
    'ofm-landuse-urban',
    'ofm-landuse-outline',
    'ofm-aeroway',
    'ofm-roads-footway',
    'ofm-roads-minor-casing',
    'ofm-roads-minor',
    'ofm-rail',
    'ofm-roads-major-casing',
    'ofm-roads-major',
    'ofm-boundary-admin',
    'ofm-building-shadow',
    'ofm-building-footprint',
    'ofm-building-2d',
  ];

  const isSat = theme === 'satellite_hybrid';
  const isDay = theme === 'day_apple';

  for (const id of vectorBaseIds) {
    if (map.getLayer(id)) {
      const hideInSat =
        isSat && !id.includes('roads') && id !== 'ofm-boundary-admin' && id !== 'ofm-building-footprint';
      const hideInLowPower = lowPowerMode && id === 'ofm-building-shadow';
      if (hideInSat || hideInLowPower) {
        map.setLayoutProperty(id, 'visibility', 'none');
      } else {
        map.setLayoutProperty(id, 'visibility', 'visible');
      }
    }
  }

  // 卫星影像或省电模式下关闭笨重的半透明 3D 灰块遮挡（保留精致屋顶轮廓线）
  if (map.getLayer('ofm-building-3d')) {
    map.setLayoutProperty('ofm-building-3d', 'visibility', isSat || lowPowerMode ? 'none' : 'visible');
  }

  // 日光 / 暗夜 / 卫星天际线实时匹配，杜绝浅色地图配黑夜雾边撕裂感
  try {
    if (isDay) {
      map.setSky({
        'sky-color': '#CBE2F6',
        'sky-horizon-blend': 0.52,
        'horizon-color': '#F2EFE9',
        'horizon-fog-blend': 0.36,
        'fog-color': '#EAE6DC',
        'fog-ground-blend': 0.14,
      });
    } else {
      map.setSky({
        'sky-color': '#060911',
        'sky-horizon-blend': 0.45,
        'horizon-color': '#111C33',
        'horizon-fog-blend': 0.5,
        'fog-color': '#07090E',
        'fog-ground-blend': 0.16,
      });
    }
  } catch {
    // 兼容部分未启用 sky 的旧投影状态
  }

  if (map.getLayer('base-esri-satellite')) {
    map.setLayoutProperty('base-esri-satellite', 'visibility', isSat ? 'visible' : 'none');
  }

  const safePaint = (id: string, prop: string, val: unknown) => {
    if (map.getLayer(id)) {
      (map.setPaintProperty as unknown as (layer: string, name: string, value: unknown) => void)(id, prop, val);
    }
  };

  if (isDay) {
    // 正宗 Apple Maps 日光写实调色板：温润象牙白大地 + 薄荷公园 + 澄澈碧水护岸 + 白车道石色路牙
    safePaint('bg-space', 'background-color', '#F2EFE9');
    safePaint('local-countries-fill', 'fill-color', '#F2EFE9');
    safePaint('local-countries-line', 'line-color', 'rgba(100, 116, 139, 0.34)');
    safePaint('ofm-water', 'fill-color', '#9BD0EC');
    safePaint('ofm-water-shoreline', 'line-color', '#78B7DC');
    safePaint('ofm-waterway', 'line-color', '#86C2E4');
    safePaint('ofm-park', 'fill-color', '#CBE8B4');
    safePaint('ofm-park-outline', 'line-color', '#A7D38B');
    safePaint('ofm-landcover-nature', 'fill-color', [
      'match',
      ['get', 'class'],
      'wood',
      '#BBE0A4',
      'grass',
      '#D6EBC3',
      'sand',
      '#F2E6C4',
      'farmland',
      '#E6ECD3',
      'wetland',
      '#C2DFE4',
      '#F2EFE9',
    ]);
    safePaint('ofm-landuse-urban', 'fill-color', [
      'match',
      ['get', 'class'],
      'hospital',
      '#FCE0E4',
      ['school', 'university'],
      '#FAF0D2',
      'stadium',
      '#C5E6B1',
      'commercial',
      '#EBE7DF',
      'industrial',
      '#E6E2DA',
      '#EFECE6',
    ]);
    safePaint('ofm-landuse-outline', 'line-color', [
      'match',
      ['get', 'class'],
      'hospital',
      'rgba(225, 29, 72, 0.24)',
      ['school', 'university'],
      'rgba(217, 119, 6, 0.24)',
      'rgba(22, 163, 74, 0.28)',
    ]);
    safePaint('ofm-roads-footway', 'line-color', '#CEC9BE');
    safePaint('ofm-roads-minor-casing', 'line-color', '#D7D2C9');
    safePaint('ofm-roads-minor', 'line-color', '#FFFFFF');
    safePaint('ofm-roads-major-casing', 'line-color', '#C5BFB3');
    safePaint('ofm-roads-major', 'line-color', [
      'match',
      ['get', 'class'],
      'motorway',
      '#F5B731',
      'trunk',
      '#FAD05A',
      'primary',
      '#FFFFFF',
      '#FCFCFA',
    ]);
    safePaint('ofm-building-shadow', 'fill-color', 'rgba(87, 79, 68, 0.34)');
    safePaint('ofm-building-footprint', 'line-color', 'rgba(130, 121, 108, 0.56)');
    safePaint('ofm-building-2d', 'fill-color', '#DFDAD0');
    safePaint('ofm-building-3d', 'fill-extrusion-color', [
      'interpolate',
      ['linear'],
      ['coalesce', ['get', 'render_height'], 10],
      0,
      '#E8E2D7',
      24,
      '#DDD5C7',
      60,
      '#CEC5B6',
      110,
      '#BFB5A5',
    ]);
    safePaint('ofm-building-3d', 'fill-extrusion-opacity', ['interpolate', ['linear'], ['zoom'], 12.2, 0.52, 13.8, 0.94]);
    safePaint('ofm-poi-labels', 'text-halo-color', 'rgba(255, 255, 255, 0.96)');
    safePaint('ofm-road-labels', 'text-color', '#1E293B');
    safePaint('ofm-road-labels', 'text-halo-color', 'rgba(255, 255, 255, 0.96)');
    safePaint('ofm-place-labels', 'text-color', '#0F172A');
    safePaint('ofm-place-labels', 'text-halo-color', 'rgba(255, 255, 255, 0.96)');
    map.setLight({ anchor: 'viewport', color: '#FFFDF7', intensity: 0.54, position: [1.35, 195, 44] });
  } else {
    // 精密 Apple Dark / 实景卫星混合 3D（鲜明海陆层次与克制海岸轮廓）
    safePaint('bg-space', 'background-color', '#131B29');
    safePaint('local-countries-fill', 'fill-color', '#152033');
    safePaint('local-countries-line', 'line-color', 'rgba(148, 163, 184, 0.30)');
    safePaint('ofm-water', 'fill-color', '#050C18');
    safePaint('ofm-water-shoreline', 'line-color', [
      'interpolate',
      ['linear'],
      ['zoom'],
      2,
      'rgba(56, 189, 248, 0.14)',
      8,
      'rgba(56, 189, 248, 0.24)',
    ]);
    safePaint('ofm-waterway', 'line-color', '#0D2946');
    safePaint('ofm-park', 'fill-color', 'rgba(16, 185, 129, 0.14)');
    safePaint('ofm-park-outline', 'line-color', 'rgba(52, 211, 153, 0.22)');
    safePaint('ofm-landcover-nature', 'fill-color', [
      'match',
      ['get', 'class'],
      'wood',
      'rgba(17, 46, 36, 0.65)',
      'grass',
      'rgba(21, 52, 41, 0.52)',
      'sand',
      'rgba(46, 40, 32, 0.56)',
      'farmland',
      'rgba(22, 34, 34, 0.45)',
      'wetland',
      'rgba(14, 42, 54, 0.52)',
      'rgba(16, 23, 34, 0.25)',
    ]);
    safePaint('ofm-landuse-urban', 'fill-color', [
      'match',
      ['get', 'class'],
      'hospital',
      'rgba(244, 63, 94, 0.16)',
      ['school', 'university'],
      'rgba(245, 158, 11, 0.12)',
      'stadium',
      'rgba(16, 185, 129, 0.15)',
      'commercial',
      'rgba(30, 41, 59, 0.44)',
      'industrial',
      'rgba(23, 31, 45, 0.46)',
      'rgba(20, 28, 40, 0.35)',
    ]);
    safePaint('ofm-roads-footway', 'line-color', isSat ? 'rgba(226, 232, 240, 0.34)' : 'rgba(148, 163, 184, 0.36)');
    safePaint('ofm-roads-minor-casing', 'line-color', isSat ? 'rgba(4, 7, 14, 0.72)' : 'rgba(8, 12, 20, 0.88)');
    safePaint('ofm-roads-minor', 'line-color', isSat ? 'rgba(241, 245, 249, 0.56)' : 'rgba(100, 116, 139, 0.56)');
    safePaint('ofm-roads-major-casing', 'line-color', 'rgba(7, 10, 17, 0.92)');
    safePaint('ofm-roads-major', 'line-color', [
      'match',
      ['get', 'class'],
      'motorway',
      isSat ? '#F59E0B' : '#D99B26',
      'trunk',
      isSat ? '#FBBF24' : '#C29336',
      'primary',
      isSat ? 'rgba(248, 250, 252, 0.86)' : 'rgba(203, 213, 225, 0.72)',
      isSat ? 'rgba(226, 232, 240, 0.68)' : 'rgba(148, 163, 184, 0.58)',
    ]);
    safePaint('ofm-building-shadow', 'fill-color', 'rgba(2, 6, 14, 0.42)');
    safePaint('ofm-building-footprint', 'line-color', isSat ? 'rgba(248, 250, 252, 0.24)' : 'rgba(148, 163, 184, 0.24)');
    safePaint('ofm-building-2d', 'fill-color', '#1D2737');
    safePaint('ofm-building-3d', 'fill-extrusion-color', [
      'interpolate',
      ['linear'],
      ['coalesce', ['get', 'render_height'], 10],
      0,
      '#1E293B',
      22,
      '#29374E',
      55,
      '#374A67',
      110,
      '#4B6183',
    ]);
    safePaint(
      'ofm-building-3d',
      'fill-extrusion-opacity',
      isSat ? ['interpolate', ['linear'], ['zoom'], 12.2, 0.16, 13.8, 0.48] : ['interpolate', ['linear'], ['zoom'], 12.2, 0.35, 13.8, 0.94],
    );
    safePaint('ofm-poi-labels', 'text-halo-color', 'rgba(7, 9, 14, 0.94)');
    safePaint('ofm-road-labels', 'text-color', 'rgba(241, 245, 249, 0.94)');
    safePaint('ofm-road-labels', 'text-halo-color', 'rgba(7, 9, 14, 0.95)');
    safePaint('ofm-place-labels', 'text-color', ['match', ['get', 'class'], 'country', '#E2E8F0', '#CBD5E1']);
    safePaint('ofm-place-labels', 'text-halo-color', 'rgba(7, 9, 14, 0.96)');
    map.setLight({ anchor: 'viewport', color: '#E2E8F0', intensity: 0.48, position: [1.3, 200, 46] });
  }
}
