import type { LocalizedText } from '../types/schema';

export interface CountryHotlineEntry {
  id: string;
  country: LocalizedText;
  theaterKey: string;
  medicalTel: string;
  civilDefenseTel: string;
  humanitarianDesk: LocalizedText;
  humanitarianTel: string;
  note: LocalizedText;
}

export interface EmergencyRadioBand {
  id: string;
  region: LocalizedText;
  station: string;
  frequencies: string;
  scheduleUtc: string;
  languageNote: LocalizedText;
}

/**
 * 冲突区经核验公开本地急救短号与 UN/红十字人道求助台（支持移动端一键 tel: 拨号）
 */
export const COUNTRY_EMERGENCY_HOTLINES: CountryHotlineEntry[] = [
  {
    id: 'hl-pse',
    country: { zh: '巴勒斯坦（加沙 / 西岸）', en: 'Palestine (Gaza & West Bank)' },
    theaterKey: 'middle_east',
    medicalTel: '101',
    civilDefenseTel: '102',
    humanitarianDesk: { zh: '巴勒斯坦红新月 / UNRWA 寻亲调度', en: 'PRCS / UNRWA Humanitarian Helpdesk' },
    humanitarianTel: '+97022978520',
    note: { zh: '101 为红新月救护，102 为民防救援；本地基站恢复瞬时可拨', en: '101 PRCS ambulance, 102 Civil Defense; works when local GSM tower links' },
  },
  {
    id: 'hl-ukr',
    country: { zh: '乌克兰', en: 'Ukraine' },
    theaterKey: 'europe',
    medicalTel: '103',
    civilDefenseTel: '101',
    humanitarianDesk: { zh: '乌克兰统一应急热线 / 排雷报警', en: 'Ukraine 112 Unified Emergency / Demining' },
    humanitarianTel: '112',
    note: { zh: '112 支持跨网漫游无信号提示时优先接入本地任一可用基站', en: '112 routes across any surviving carrier network regardless of SIM' },
  },
  {
    id: 'hl-lbn',
    country: { zh: '黎巴嫩', en: 'Lebanon' },
    theaterKey: 'middle_east',
    medicalTel: '140',
    civilDefenseTel: '125',
    humanitarianDesk: { zh: '黎巴嫩红十字会 24h 急救专线', en: 'Lebanese Red Cross 24h Dispatch' },
    humanitarianTel: '140',
    note: { zh: '140 红十字救护，125 民防灭火与废墟救援', en: '140 Red Cross ambulance, 125 Civil Defense rescue' },
  },
  {
    id: 'hl-sdn',
    country: { zh: '苏丹', en: 'Sudan' },
    theaterKey: 'africa',
    medicalTel: '999',
    civilDefenseTel: '998',
    humanitarianDesk: { zh: 'ICRC 喀土穆/边境家庭重聚联系点', en: 'ICRC Sudan Family Links Portal' },
    humanitarianTel: '+249183476464',
    note: { zh: '苏丹境内基站中断频发，跨省移动请优先结合短波广播获取走廊通告', en: 'Frequent telecom outages; cross-verify corridor status via shortwave radio' },
  },
  {
    id: 'hl-syr',
    country: { zh: '叙利亚', en: 'Syria' },
    theaterKey: 'middle_east',
    medicalTel: '110',
    civilDefenseTel: '113',
    humanitarianDesk: { zh: 'UNHCR 叙利亚紧急难民协助台', en: 'UNHCR Syria Assistance Line' },
    humanitarianTel: '+963112181111',
    note: { zh: '西北部伊德利卜/阿勒颇社区请留意当地民防与 MSF 流动点公告', en: 'In NW Syria confirm active mobile clinic windows with MSF & local civil defense' },
  },
  {
    id: 'hl-mmr',
    country: { zh: '缅甸', en: 'Myanmar' },
    theaterKey: 'asia',
    medicalTel: '192',
    civilDefenseTel: '191',
    humanitarianDesk: { zh: 'ICRC 仰光/曼德勒办事处', en: 'ICRC Myanmar Delegation Desk' },
    humanitarianTel: '+951662613',
    note: { zh: '夜间断网高发，建议提前保存线下诊所与宗教场所临时安置点', en: 'Store offline clinic maps ahead of recurrent nighttime internet shutdowns' },
  },
];

/**
 * 断网环境下 AM / FM / 短波 (SW) 人道应急参考广播频率表
 * 注：战区短波传播随电离层昼夜变化，实际收听请围绕对应波段 ±100 kHz 微调。
 */
export const EMERGENCY_RADIO_BANDS: EmergencyRadioBand[] = [
  {
    id: 'rad-me-1',
    region: { zh: '中东 / 加沙 / 黎巴嫩 / 叙利亚', en: 'Middle East / Gaza / Lebanon / Syria' },
    station: 'BBC World Service / UN Humanitarian Relay (AM & SW)',
    frequencies: 'AM 1323 kHz (Cyprus Relay) · SW 5975 / 9915 / 11760 kHz',
    scheduleUtc: '18:00–04:00 UTC (夜间重点覆盖)',
    languageNote: { zh: '阿拉伯语与英语人道动态及撤离通告', en: 'Arabic & English humanitarian & corridor bulletins' },
  },
  {
    id: 'rad-ukr-1',
    region: { zh: '乌克兰东部 / 南部前线走廊', en: 'Ukraine Eastern & Southern Corridors' },
    station: 'Ukrainian Radio (UR-1) / BBC Ukrainian Service',
    frequencies: 'AM 549 / 657 / 1278 kHz · FM 95.6–105.0 MHz · SW 5875 kHz',
    scheduleUtc: '24 小时连续 / 夜间 MW·SW 跨省覆盖',
    languageNote: { zh: '乌克兰语防空警报、供电调度与人道列车车次播报', en: 'Ukrainian air-raid notices, shelter & evacuation rail updates' },
  },
  {
    id: 'rad-af-1',
    region: { zh: '苏丹 / 乍得边境 / 萨赫勒 / 东非', en: 'Sudan / Chad Border / Sahel / Horn' },
    station: 'Radio Dabanga / BBC World Service Africa (SW)',
    frequencies: 'SW 9505 / 11650 / 13800 / 15510 kHz',
    scheduleUtc: '04:30–06:30 & 15:30–19:30 UTC',
    languageNote: { zh: '阿拉伯语（苏丹方言）、富尔语及法语人道供水安全通告', en: 'Sudanese Arabic & French humanitarian water & corridor updates' },
  },
  {
    id: 'rad-as-1',
    region: { zh: '缅甸实皆省 / 若开邦 / 泰国边境', en: 'Myanmar (Sagaing / Rakhine / Border)' },
    station: 'DVB / RFA / BBC Burmese Shortwave Network',
    frequencies: 'SW 9325 / 11945 / 15380 / 17790 kHz',
    scheduleUtc: '00:00–01:30 & 13:00–15:30 UTC',
    languageNote: { zh: '缅甸语民防预警、空袭动向与边境医疗援助窗口信息', en: 'Burmese civilian shelter notices & border clinic windows' },
  },
];

export const SMS_NEED_PRESETS: Array<{ code: string; label: LocalizedText }> = [
  { code: 'MED', label: { zh: '急需医生/急救', en: 'Need Doctor/Med' } },
  { code: 'TRAPPED', label: { zh: '人员被困废墟', en: 'Trapped in Rubble' } },
  { code: 'H2O', label: { zh: '急需饮水粮食', en: 'Need Water/Food' } },
  { code: 'EVAC', label: { zh: '请求安全撤离', en: 'Request Evac' } },
  { code: 'INSULIN', label: { zh: '急缺慢性急救药', en: 'Critical Insulin/Meds' } },
];
