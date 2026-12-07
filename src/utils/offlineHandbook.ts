import {
  COUNTRY_EMERGENCY_HOTLINES,
  EMERGENCY_RADIO_BANDS,
} from '../data/emergencyDirectory';
import {
  GO_BAG_ITEMS,
  ICRC_FAMILY_LINKS_URL,
  MULTILINGUAL_PHRASE_CARDS,
  SURVIVAL_GUIDES,
  UXO_VISUAL_IDENTIFICATION,
} from '../data/survivalContent';
import type { Language } from '../types/schema';
import { fallbackZhEn } from '../i18n/multilingualPack';

/**
 * 生成完全独立的单文件离线 HTML 生存手册
 * 特性：零外部 CSS/JS/字体依赖、高对比度极低带宽排版、适合手机保存或蓝牙直传
 */
export function buildStandaloneSurvivalHtml(lang: Language): string {
  const l = fallbackZhEn(lang);
  const title =
    l === 'zh'
      ? '生命线 · Lifeline 离线平民生存与互助速查手册'
      : 'Lifeline Offline Civilian Survival & Aid Handbook';

  const guidesHtml = SURVIVAL_GUIDES.map(
    (g) => `
    <section class="card">
      <h2>${escapeHtml(g.title[l])}</h2>
      <ol>
        ${g.steps.map((s) => `<li>${escapeHtml(s[l])}</li>`).join('')}
      </ol>
    </section>`,
  ).join('\n');

  const gobagHtml = GO_BAG_ITEMS.map(
    (item) => `<li><label><input type="checkbox" /> ${escapeHtml(item.label[l])}</label></li>`,
  ).join('\n');

  const phrasesHtml = MULTILINGUAL_PHRASE_CARDS.map(
    (p) => `
    <div class="phrase">
      <div class="situation">${escapeHtml(p.situation[l])}</div>
      <p><strong>ZH:</strong> ${escapeHtml(p.zh)}</p>
      <p><strong>EN:</strong> ${escapeHtml(p.en)}</p>
      <p dir="rtl"><strong>AR:</strong> ${escapeHtml(p.ar)}</p>
      <p><strong>UK:</strong> ${escapeHtml(p.uk)}</p>
      <p><strong>MY:</strong> ${escapeHtml(p.my)}</p>
    </div>`,
  ).join('\n');

  const uxoHtml = UXO_VISUAL_IDENTIFICATION.map(
    (u) => `
    <div class="phrase">
      <div class="situation">${escapeHtml(u.name[l])} (≥ ${u.safetyRadiusM}m)</div>
      <p>${escapeHtml(u.dimensions[l])}</p>
      <p>${escapeHtml(u.actionNote[l])}</p>
    </div>`,
  ).join('\n');

  const hotlinesHtml = COUNTRY_EMERGENCY_HOTLINES.map(
    (h) => `<li><strong>${escapeHtml(h.country[l])}</strong>: Medical <code>${escapeHtml(h.medicalTel)}</code> · Rescue <code>${escapeHtml(h.civilDefenseTel)}</code> · Desk <code>${escapeHtml(h.humanitarianTel)}</code> — ${escapeHtml(h.note[l])}</li>`,
  ).join('\n');

  const radioHtml = EMERGENCY_RADIO_BANDS.map(
    (r) => `<li><strong>${escapeHtml(r.region[l])}</strong> (${escapeHtml(r.station)}): <code>${escapeHtml(r.frequencies)}</code> · ${escapeHtml(r.scheduleUtc)}</li>`,
  ).join('\n');

  return `<!DOCTYPE html>
<html lang="${l === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  body { background: #000; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; max-width: 780px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 1.4rem; border-bottom: 2px solid #10b981; padding-bottom: 8px; }
  h2 { font-size: 1.1rem; color: #10b981; margin-top: 0; }
  .card { border: 1px solid #334155; border-radius: 8px; padding: 14px; margin-bottom: 14px; background: #0a0f18; }
  .phrase { border-top: 1px dashed #334155; padding: 10px 0; }
  .situation { font-weight: 700; color: #fb7185; margin-bottom: 4px; }
  ul, ol { padding-left: 20px; margin: 6px 0; }
  li { margin-bottom: 6px; }
  a { color: #34d399; }
  .meta { font-size: 0.85rem; color: #94a3b8; margin-bottom: 14px; }
  @media print { body { background: #fff; color: #000; } .card { border-color: #000; background: #fff; } h2, a { color: #000; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">Zero-Telemetry Offline Single-File Edition · Shareable via Bluetooth / Local Storage · Generated ${new Date().toISOString().slice(0, 10)}</p>
  ${guidesHtml}
  <section class="card">
    <h2>${l === 'zh' ? '应急撤离包 (Go-Bag) 清单' : 'Emergency Go-Bag Checklist'}</h2>
    <ul style="list-style:none;padding-left:4px;">${gobagHtml}</ul>
  </section>
  <section class="card">
    <h2>${l === 'zh' ? '战区多语种紧急求助对照卡 (中 / EN / AR / UK / MY)' : 'Multilingual Emergency Phrase Cards'}</h2>
    ${phrasesHtml}
  </section>
  <section class="card">
    <h2>${l === 'zh' ? '未爆弹药（UXO）与地雷辨识警报' : 'Unexploded Ordnance & Mine Hazard Recognition'}</h2>
    ${uxoHtml}
  </section>
  <section class="card">
    <h2>${l === 'zh' ? '当地紧急直拨短号与断网应急短波电台频率' : 'Local Emergency Shortcodes & Shortwave Radio Frequencies'}</h2>
    <ul>${hotlinesHtml}</ul>
    <hr style="border-color:#1e293b;margin:10px 0;" />
    <ul>${radioHtml}</ul>
  </section>
  <section class="card">
    <h2>${l === 'zh' ? '国际人道官方直链 (联网后访问)' : 'Verified International Humanitarian Portals'}</h2>
    <ul>
      <li>ICRC Restoring Family Links (寻亲): <a href="${ICRC_FAMILY_LINKS_URL}">${ICRC_FAMILY_LINKS_URL}</a></li>
      <li>MSF (无国界医生): <a href="https://www.msf.org">https://www.msf.org</a></li>
      <li>UNHCR (联合国难民署): <a href="https://www.unhcr.org">https://www.unhcr.org</a></li>
      <li>WCK (世界中央厨房): <a href="https://wck.org">https://wck.org</a></li>
      <li>UNICEF (联合国儿童基金会): <a href="https://www.unicef.org">https://www.unicef.org</a></li>
    </ul>
  </section>
</body>
</html>`;
}

export function downloadOfflineSurvivalManual(lang: Language): void {
  const html = buildStandaloneSurvivalHtml(lang);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lifeline-survival-manual-${lang}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
