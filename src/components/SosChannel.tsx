import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AidNode, Language } from '../types/schema';
import {
  COUNTRY_EMERGENCY_HOTLINES,
  EMERGENCY_RADIO_BANDS,
  SMS_NEED_PRESETS,
} from '../data/emergencyDirectory';
import {
  GO_BAG_ITEMS,
  ICRC_FAMILY_LINKS_URL,
  MULTILINGUAL_PHRASE_CARDS,
  SURVIVAL_GUIDES,
  UXO_VISUAL_IDENTIFICATION,
} from '../data/survivalContent';
import {
  RescuerAudioBeacon,
  buildCompactSosSmsPayload,
  buildSmsHref,
} from '../utils/civilianTools';
import { downloadOfflineSurvivalManual } from '../utils/offlineHandbook';
import { fetchWithOfflineFallback } from '../utils/offlineCache';
import { locateClientResilient } from '../utils/dataService';
import { fallbackZhEn } from '../i18n/multilingualPack';

interface SosChannelProps {
  lang: Language;
  onToggleLang: () => void;
  onExitSos: () => void;
}

const GOBAG_STORAGE_KEY = 'sp_gobag_checked_v1';

/**
 * 独立零依赖极简生存通道（/#/sos）
 * 严格约束：绝对不导入 MapLibre、world-atlas 或 framer-motion
 * 保持极小体积与高对比度黑底白字低带宽排版，提供 2G 短信求救编码、3.2kHz 电子哨、短波广播频表及单文件 HTML 导出
 */
export const SosChannel: React.FC<SosChannelProps> = ({ lang: rawLang, onToggleLang, onExitSos }) => {
  const lang = fallbackZhEn(rawLang);
  const [checkedBag, setCheckedBag] = useState<Record<string, boolean>>({});
  const [aidNodes, setAidNodes] = useState<AidNode[]>([]);
  const [smsPhone, setSmsPhone] = useState('');
  const [smsLandmark, setSmsLandmark] = useState('');
  const [smsPeople, setSmsPeople] = useState(2);
  const [smsBlood, setSmsBlood] = useState('');
  const [smsNeeds, setSmsNeeds] = useState<string[]>(['MED']);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [whistleOn, setWhistleOn] = useState(false);
  const [strobeOn, setStrobeOn] = useState(false);
  const [strobeLit, setStrobeLit] = useState(false);
  const [smsCopied, setSmsCopied] = useState(false);
  const beaconRef = useRef<RescuerAudioBeacon | null>(null);

  useEffect(() => {
    beaconRef.current = new RescuerAudioBeacon();
    try {
      const saved = localStorage.getItem(GOBAG_STORAGE_KEY);
      if (saved) setCheckedBag(JSON.parse(saved));
    } catch {
      // 忽略异常
    }

    fetchWithOfflineFallback<AidNode[]>('./data/aid_nodes.json', 'aid_nodes')
      .then((res) => setAidNodes(res.data))
      .catch(() => {
        // 离线极简模式下即使无 JSON 也保持完整生存指南可用
      });

    return () => {
      beaconRef.current?.stop();
    };
  }, []);

  // 严格按 SOS (... --- ...) 摩尔斯节律驱动屏幕纯白闪烁
  useEffect(() => {
    if (!strobeOn) {
      setStrobeLit(false);
      return;
    }
    const sequence = [
      220, 200, 220, 200, 220, 420,
      620, 200, 620, 200, 620, 420,
      220, 200, 220, 200, 220, 1200,
    ];
    let step = 0;
    let alive = true;
    let timer = 0;
    const tick = () => {
      if (!alive) return;
      const isLit = step % 2 === 0;
      setStrobeLit(isLit);
      const waitMs = sequence[step % sequence.length];
      step += 1;
      timer = window.setTimeout(tick, waitMs);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [strobeOn]);

  const smsPayload = useMemo(
    () =>
      buildCompactSosSmsPayload({
        lat: gpsCoords?.lat,
        lng: gpsCoords?.lng,
        landmark: smsLandmark,
        peopleCount: smsPeople,
        needs: smsNeeds,
        bloodType: smsBlood,
      }),
    [gpsCoords, smsLandmark, smsPeople, smsNeeds, smsBlood],
  );

  const toggleWhistle = () => {
    if (!beaconRef.current) return;
    if (whistleOn) {
      beaconRef.current.stop();
      setWhistleOn(false);
    } else {
      beaconRef.current.start();
      setWhistleOn(true);
    }
  };

  const handleReadLocalGps = async () => {
    setGpsStatus(lang === 'zh' ? '全球四重无盲区定位中（零外传）...' : 'Resolving local coordinates...');
    const fix = await locateClientResilient();
    setGpsCoords({ lat: fix.lat, lng: fix.lng });
    if (fix.method === 'browser_gps') {
      setGpsStatus(`GPS ±${fix.accuracyMeters ?? 15}m (${fix.lat.toFixed(4)}, ${fix.lng.toFixed(4)})`);
    } else {
      setGpsStatus(
        lang === 'zh'
          ? `同源离线定位 ${fix.city || fix.countryCode || ''} (${fix.lat.toFixed(4)}, ${fix.lng.toFixed(4)})`
          : `Offline GeoIP ${fix.city || fix.countryCode || ''} (${fix.lat.toFixed(4)}, ${fix.lng.toFixed(4)})`,
      );
    }
  };

  const toggleNeed = (code: string) => {
    setSmsNeeds((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const toggleBag = (id: string) => {
    setCheckedBag((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(GOBAG_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略存储异常
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-black text-white px-4 py-6 sm:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* 高对比度头部 */}
        <header className="border-b-2 border-emerald-500 pb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-emerald-400 uppercase tracking-wider">
              LIFELINE 生命线 · ZERO-DEPENDENCY SOS CHANNEL
            </div>
            <h1 className="text-xl sm:text-2xl font-bold mt-1">
              {lang === 'zh'
                ? '极简生存模式 · 平民低带宽应急指南'
                : 'Minimal Survival Mode · Low-Bandwidth Civilian Kit'}
            </h1>
            <p className="text-xs text-neutral-300 mt-1">
              {lang === 'zh'
                ? '零地图引擎 · 零统计跟踪 · 支持断网本地保存与单文件 HTML 蓝牙传阅'
                : 'Zero map chunks · Zero telemetry · Ready for offline cache & single-file Bluetooth transfer'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-3 py-1.5 border border-white text-xs font-mono hover:bg-white hover:text-black"
            >
              {lang === 'zh' ? 'EN' : '中文'}
            </button>
            <button
              type="button"
              onClick={onExitSos}
              className="px-3 py-1.5 border border-neutral-400 text-xs hover:bg-neutral-800"
            >
              {lang === 'zh' ? '返回完整观测站' : 'Full Observatory'}
            </button>
          </div>
        </header>

        {/* 一键导出离线单文件 HTML */}
        <section className="border border-emerald-400 bg-neutral-950 p-4 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-emerald-300">
              {lang === 'zh'
                ? '一键保存完整单文件离线生存手册 (.html)'
                : 'Export Standalone Single-File Survival Handbook (.html)'}
            </h2>
            <p className="text-xs text-neutral-300 mt-0.5">
              {lang === 'zh'
                ? '导出后可直接在手机浏览器离线打开，或通过蓝牙 / Nearby Share 发送给未联网亲友。'
                : 'Works 100% offline in any phone browser and can be shared over Bluetooth without internet.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadOfflineSurvivalManual(lang)}
            className="px-4 py-2 bg-emerald-500 text-black font-bold text-xs rounded hover:bg-emerald-400"
          >
            {lang === 'zh' ? '导出离线 .html 手册' : 'Download Offline .html'}
          </button>
        </section>

        {/* 全屏屏幕 SOS 摩斯频闪遮罩 */}
        {strobeOn && (
          <div
            onClick={() => setStrobeOn(false)}
            className={`fixed inset-0 z-50 flex flex-col items-center justify-center cursor-pointer transition-colors duration-75 ${
              strobeLit ? 'bg-white text-black' : 'bg-black text-white'
            }`}
          >
            <div className="text-5xl font-mono font-black tracking-widest">SOS</div>
            <div className="mt-4 text-sm font-bold px-4 py-2 border border-current rounded">
              {lang === 'zh' ? '轻触屏幕任意位置立即停止闪烁' : 'Tap anywhere on screen to stop SOS flash'}
            </div>
          </div>
        )}

        {/* 2G 超短 SMS 求救模板 + Web Audio 高频哨 + 声光信标 */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-amber-500/70 bg-neutral-950 p-4 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-amber-300">
                {lang === 'zh' ? '2G 极弱网 <120B 短信求救编码' : '2G Low-Signal <120B SMS SOS'}
              </h2>
              <span className="font-mono text-xs text-emerald-300">{smsPayload.length} / 120 B</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={smsPhone}
                onChange={(e) => setSmsPhone(e.target.value)}
                placeholder={lang === 'zh' ? '目标号码(可留空手选)' : 'Recipient tel (optional)'}
                className="bg-black border border-neutral-700 px-2.5 py-1.5 rounded text-white"
              />
              <input
                type="text"
                value={smsLandmark}
                onChange={(e) => setSmsLandmark(e.target.value)}
                placeholder={lang === 'zh' ? '街道路口/建筑地标(英文/数字)' : 'Street landmark (ASCII)'}
                className="bg-black border border-neutral-700 px-2.5 py-1.5 rounded text-white"
              />
              <input
                type="number"
                min={1}
                max={999}
                value={smsPeople}
                onChange={(e) => setSmsPeople(Number(e.target.value) || 1)}
                placeholder={lang === 'zh' ? '受困人数' : 'People count'}
                className="bg-black border border-neutral-700 px-2.5 py-1.5 rounded text-white"
              />
              <input
                type="text"
                value={smsBlood}
                onChange={(e) => setSmsBlood(e.target.value)}
                placeholder={lang === 'zh' ? '血型如 O+ (可选)' : 'Blood e.g. O+'}
                className="bg-black border border-neutral-700 px-2.5 py-1.5 rounded text-white"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SMS_NEED_PRESETS.map((n) => (
                <button
                  key={n.code}
                  type="button"
                  onClick={() => toggleNeed(n.code)}
                  className={`px-2 py-1 text-[11px] rounded border ${
                    smsNeeds.includes(n.code)
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                      : 'border-neutral-700 text-neutral-300'
                  }`}
                >
                  {n.code} · {n.label[lang]}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={handleReadLocalGps}
                className="px-2.5 py-1 border border-emerald-500/60 text-emerald-300 rounded hover:bg-emerald-950"
              >
                {lang === 'zh' ? '读取本机单次 GPS（零上报）' : 'Local GPS (Zero Upload)'}
              </button>
              {gpsStatus && <span className="font-mono text-neutral-300 truncate">{gpsStatus}</span>}
            </div>
            <pre className="bg-black border border-neutral-800 p-2 rounded text-[11px] font-mono text-emerald-300 whitespace-pre-wrap break-all">
              {smsPayload}
            </pre>
            <div className="flex flex-wrap gap-2">
              <a
                href={buildSmsHref(smsPhone, smsPayload)}
                className="px-3 py-1.5 bg-amber-500 text-black font-bold text-xs rounded hover:bg-amber-400"
              >
                {lang === 'zh' ? '调起原生短信发送' : 'Open Native SMS App'}
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(smsPayload).catch(() => {});
                  setSmsCopied(true);
                  setTimeout(() => setSmsCopied(false), 1800);
                }}
                className="px-3 py-1.5 border border-neutral-600 text-xs rounded hover:bg-neutral-800"
              >
                {smsCopied ? (lang === 'zh' ? '已复制' : 'Copied') : lang === 'zh' ? '复制编码报文' : 'Copy SMS'}
              </button>
            </div>
          </div>

          <div className="border border-rose-500/70 bg-neutral-950 p-4 rounded-lg flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-rose-300">
                {lang === 'zh' ? '废墟声光救生信标（3.2kHz 哨 + 屏幕 SOS）' : 'Audio 3.2kHz Whistle & SOS Strobe'}
              </h2>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {lang === 'zh'
                  ? '3.15–3.42 kHz 双音脉冲啸叫专为穿透砖石废墟设计且极致省电；屏幕频闪前请确认周围同行者无光敏性癫痫。'
                  : '3.15–3.42 kHz dual-tone pulse bursts penetrate debris while conserving battery. Check nearby people for photosensitivity before screen strobe.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleWhistle}
                className={`px-3.5 py-2 text-xs font-bold rounded ${
                  whistleOn
                    ? 'bg-rose-500 text-white'
                    : 'border border-rose-400 text-rose-200 hover:bg-rose-950'
                }`}
              >
                {whistleOn
                  ? lang === 'zh'
                    ? '■ 停止高频救生哨'
                    : '■ Stop 3.2kHz Whistle'
                  : lang === 'zh'
                    ? '▶ 开启 3.2kHz 脉冲求生哨'
                    : '▶ Start 3.2kHz Whistle'}
              </button>
              <button
                type="button"
                onClick={() => setStrobeOn(true)}
                className="px-3.5 py-2 text-xs font-bold border border-white text-white rounded hover:bg-white hover:text-black"
              >
                {lang === 'zh' ? '全屏白光 SOS 频闪' : 'Fullscreen SOS Strobe'}
              </button>
            </div>
            <div className="border-t border-neutral-800 pt-2 space-y-1 text-[11px]">
              <div className="font-bold text-sky-300">
                {lang === 'zh' ? '本地急诊直拨与应急广播速查：' : 'Quick Local Hotlines & Shortwave Radio:'}
              </div>
              {COUNTRY_EMERGENCY_HOTLINES.slice(0, 3).map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2 text-neutral-300">
                  <span className="truncate">{h.country[lang]}</span>
                  <span className="font-mono shrink-0">
                    <a href={`tel:${h.medicalTel}`} className="text-emerald-400 underline mr-2">
                      {lang === 'zh' ? '急救' : 'Med'}:{h.medicalTel}
                    </a>
                    <a href={`tel:${h.civilDefenseTel}`} className="text-amber-300 underline">
                      {lang === 'zh' ? '民防' : 'Res'}:{h.civilDefenseTel}
                    </a>
                  </span>
                </div>
              ))}
              {EMERGENCY_RADIO_BANDS.slice(0, 2).map((r) => (
                <div key={r.id} className="text-neutral-400 font-mono truncate">
                  {r.frequencies}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 避难、净水与 Mesh 通信指引 */}
        <section className="space-y-4">
          {SURVIVAL_GUIDES.map((sec) => (
            <div key={sec.id} className="border border-neutral-700 p-4 rounded-lg bg-neutral-950">
              <h2 className="text-base font-bold text-emerald-300 mb-2">{sec.title[lang]}</h2>
              <ol className="list-decimal pl-5 space-y-2 text-sm text-neutral-100 leading-relaxed">
                {sec.steps.map((step, i) => (
                  <li key={i}>{step[lang]}</li>
                ))}
              </ol>
            </div>
          ))}
        </section>

        {/* 应急 Go-Bag 本地清单 */}
        <section className="border border-neutral-700 p-4 rounded-lg bg-neutral-950">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-emerald-300">
              {lang === 'zh' ? 'Go-Bag 应急包检查清单（本地存储）' : 'Emergency Go-Bag Checklist'}
            </h2>
            <span className="font-mono text-xs text-emerald-300">
              {Object.values(checkedBag).filter(Boolean).length}/{GO_BAG_ITEMS.length}
            </span>
          </div>
          <ul className="space-y-2">
            {GO_BAG_ITEMS.map((item) => {
              const checked = Boolean(checkedBag[item.id]);
              return (
                <li key={item.id}>
                  <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBag(item.id)}
                      className="mt-1 w-4 h-4 accent-emerald-500"
                    />
                    <span className={checked ? 'line-through text-neutral-400' : 'text-white'}>
                      {item.label[lang]}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 多语种高频冲突区对照卡 */}
        <section className="border border-neutral-700 p-4 rounded-lg bg-neutral-950 space-y-3">
          <h2 className="text-base font-bold text-amber-300">
            {lang === 'zh'
              ? '战区多语种紧急沟通卡 (中 / EN / AR / UK / MY)'
              : 'Multilingual Emergency Phrase Cards'}
          </h2>
          {MULTILINGUAL_PHRASE_CARDS.map((p) => (
            <div key={p.id} className="border-t border-neutral-800 pt-3 text-sm space-y-1">
              <div className="font-bold text-rose-300">{p.situation[lang]}</div>
              <div><strong className="font-mono text-neutral-400">ZH:</strong> {p.zh}</div>
              <div><strong className="font-mono text-neutral-400">EN:</strong> {p.en}</div>
              <div dir="rtl" className="text-right text-amber-100">
                <strong className="font-mono text-neutral-400" dir="ltr">AR: </strong>
                {p.ar}
              </div>
              <div><strong className="font-mono text-neutral-400">UK:</strong> {p.uk}</div>
              <div><strong className="font-mono text-neutral-400">MY:</strong> {p.my}</div>
            </div>
          ))}
        </section>

        {/* 未爆弹（UXO）与地雷速查警报 */}
        <section className="border border-rose-500 p-4 rounded-lg bg-neutral-950 space-y-3">
          <h2 className="text-base font-bold text-rose-400">
            {lang === 'zh' ? '未爆弹药（UXO）与地雷辨识警报' : 'Unexploded Ordnance & Mine Hazard Recognition'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {UXO_VISUAL_IDENTIFICATION.map((uxo) => (
              <div key={uxo.id} className="border border-neutral-700 p-3 rounded bg-black space-y-1">
                <div className="font-bold text-rose-300">{uxo.name[lang]}</div>
                <div className="text-neutral-400">{uxo.dimensions[lang]}</div>
                <div className="font-mono text-amber-300">
                  {lang === 'zh' ? `安全撤离半径 ≥ ${uxo.safetyRadiusM} 米` : `Safe Distance ≥ ${uxo.safetyRadiusM}m`}
                </div>
                <div className="text-neutral-200 leading-relaxed">{uxo.actionNote[lang]}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 权威寻亲与 NGO 极简直链 */}
        <section className="border border-neutral-700 p-4 rounded-lg bg-neutral-950 space-y-2 text-sm">
          <h2 className="text-base font-bold text-emerald-300">
            {lang === 'zh' ? '官方人道救援与寻亲直链' : 'Official Aid & Family Links'}
          </h2>
          <p>
            ICRC Restoring Family Links:{' '}
            <a href={ICRC_FAMILY_LINKS_URL} target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">
              {ICRC_FAMILY_LINKS_URL}
            </a>
          </p>
          {aidNodes.length > 0 && (
            <ul className="space-y-1.5 pt-2 border-t border-neutral-800">
              {aidNodes.map((n) => (
                <li key={n.id}>
                  <span className="font-mono text-emerald-400">[{n.orgType}]</span>{' '}
                  {n.name[lang]} —{' '}
                  <a href={n.officialUrl} target="_blank" rel="noopener noreferrer" className="underline text-sky-300">
                    {n.officialUrl}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
