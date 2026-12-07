import React, { useEffect, useState } from 'react';
import { Cloud, BookOpen, ArrowUpRight } from 'lucide-react';
import type { Language } from '../types/schema';
import { UI_COPY } from '../i18n/translations';

interface PanicScreenProps {
  lang: Language;
  onRestore: () => void;
}

const PANIC_NOTE_KEY = 'sp_panic_scratchpad_v1';

const VOCAB_ITEMS = [
  { word: 'Equanimity', phonetic: '/ˌekwəˈnɪmɪti/', zh: '镇定；沉着；平静的心境', en: 'Calmness and composure under stress' },
  { word: 'Sanctuary', phonetic: '/ˈsæŋktʃueri/', zh: '庇护所；避难处；安全地带', en: 'A safe place of refuge and protection' },
  { word: 'Solidarity', phonetic: '/ˌsɒlɪˈdærəti/', zh: '团结；守望相助', en: 'Mutual support and shared humanity' },
  { word: 'Resilience', phonetic: '/rɪˈzɪliəns/', zh: '韧性；复原力', en: 'Capacity to recover from hardship' },
  { word: 'Truce', phonetic: '/truːs/', zh: '休战；临时停火协议', en: 'Temporary pause in hostilities' },
];

/**
 * 一键伪装屏（Panic Switch）
 * 全量双语无外网请求 · 草稿本机持久化，确保迅速且真切隐蔽切换
 */
export const PanicScreen: React.FC<PanicScreenProps> = ({ lang, onRestore }) => {
  const t = UI_COPY[lang].panic;
  const [note, setNote] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PANIC_NOTE_KEY);
      if (saved !== null) return saved;
    } catch {
      // 忽略私密访问受限
    }
    return t.defaultNote;
  });

  useEffect(() => {
    try {
      if (!localStorage.getItem(PANIC_NOTE_KEY)) {
        setNote(t.defaultNote);
      }
    } catch {
      setNote(t.defaultNote);
    }
  }, [t.defaultNote]);

  const handleNoteChange = (val: string) => {
    setNote(val);
    try {
      localStorage.setItem(PANIC_NOTE_KEY, val);
    } catch {
      // 忽略异常
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 px-4 py-8 sm:px-8">
      <div className="max-w-3xl mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 mb-6">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-slate-600" />
              {t.pageTitle}
            </h1>
            <p className="text-xs text-slate-500 mt-1">{t.pageSubtitle}</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-100 px-3 py-1.5 rounded-md border border-slate-200">
            <Cloud className="w-4 h-4 text-sky-600" />
            <span>{t.weatherLabel}</span>
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-700 mb-3">{t.vocabTitle}</h2>
            <ul className="divide-y divide-slate-100">
              {VOCAB_ITEMS.map((item) => (
                <li key={item.word} className="py-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium text-slate-900">{item.word}</span>
                    <span className="font-mono text-xs text-slate-400">{item.phonetic}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{item[lang === 'zh' || lang === 'zh-TW' ? 'zh' : 'en']}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm flex flex-col">
            <h2 className="text-sm font-semibold text-slate-700 mb-3">{t.scratchpadTitle}</h2>
            <textarea
              value={note}
              onChange={(e) => handleNoteChange(e.target.value)}
              rows={8}
              className="w-full flex-1 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded p-3 focus:outline-none focus:ring-1 focus:ring-slate-400"
              aria-label={t.scratchpadTitle}
            />
            <p className="text-[11px] text-slate-400 mt-2">{t.restoreHint}</p>
          </section>
        </div>

        <button
          type="button"
          onClick={onRestore}
          className="fixed bottom-4 right-4 text-xs text-slate-500 hover:text-slate-900 bg-white/90 border border-slate-300 rounded-md px-3 py-1.5 shadow-sm inline-flex items-center gap-1 transition-colors"
        >
          {t.restoreBtn}
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
