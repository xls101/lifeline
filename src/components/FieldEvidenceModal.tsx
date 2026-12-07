import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  Film,
  Languages,
  Orbit,
  RotateCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { FieldMediaItem, Language, VideoSubtitlesResponse } from '../types/schema';
import { SHELL_COPY, SUPPORTED_LANGUAGES } from '../i18n/multilingualPack';
import { fetchVideoSubtitles, translateDynamicTexts } from '../utils/dataService';

interface FieldEvidenceModalProps {
  lang: Language;
  graphicGuardDefault?: boolean;
  item: FieldMediaItem | null;
  isOrbiting: boolean;
  onStartOrbit3D: (item: FieldMediaItem) => void;
  onStopOrbit3D: () => void;
  onClose: () => void;
}

function Panorama360Canvas({
  src,
  fallbackSrc,
  sourceUrl,
  revealed,
  errorLabel,
  openOrigLabel,
}: {
  src: string;
  fallbackSrc?: string;
  sourceUrl: string;
  revealed: boolean;
  errorLabel: string;
  openOrigLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const fovRef = useRef(1.22);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setLoaded(false);
    setLoadErr(false);
    let cancelled = false;
    const tryLoad = (url: string, allowFallback: boolean) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        imgRef.current = img;
        setLoaded(true);
      };
      img.onerror = () => {
        if (cancelled) return;
        if (allowFallback && fallbackSrc && fallbackSrc !== url) {
          tryLoad(fallbackSrc, false);
        } else {
          setLoadErr(true);
        }
      };
      img.src = url;
    };
    tryLoad(src, true);
    return () => {
      cancelled = true;
      imgRef.current = null;
    };
  }, [src, fallbackSrc]);

  useEffect(() => {
    if (!loaded || !imgRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    let rafId = 0;

    // 优先使用 WebGL2 等距柱状球面逆映射着色器（支持 360° 水平旋转 + 上下俯仰 + FOV 缩放）
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (gl) {
      const vsSrc = `#version 300 es
        in vec2 a_pos;
        out vec2 v_uv;
        void main() {
          v_uv = a_pos;
          gl_Position = vec4(a_pos, 0.0, 1.0);
        }`;
      const fsSrc = `#version 300 es
        precision highp float;
        in vec2 v_uv;
        uniform sampler2D u_tex;
        uniform float u_yaw;
        uniform float u_pitch;
        uniform float u_fov;
        uniform float u_aspect;
        out vec4 outCol;
        const float PI = 3.141592653589793;
        void main() {
          float th = tan(u_fov * 0.5);
          vec3 dir = normalize(vec3(v_uv.x * u_aspect * th, v_uv.y * th, -1.0));
          float cp = cos(u_pitch); float sp = sin(u_pitch);
          vec3 p1 = vec3(dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp);
          float cy = cos(u_yaw); float sy = sin(u_yaw);
          vec3 d = vec3(p1.x * cy - p1.z * sy, p1.y, p1.x * sy + p1.z * cy);
          float lon = atan(d.x, -d.z);
          float lat = asin(clamp(d.y, -0.9999, 0.9999));
          vec2 texUv = vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI);
          outCol = texture(u_tex, texUv);
        }`;

      const compile = (type: number, code: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, code);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram()!;
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

      const uYaw = gl.getUniformLocation(prog, 'u_yaw');
      const uPitch = gl.getUniformLocation(prog, 'u_pitch');
      const uFov = gl.getUniformLocation(prog, 'u_fov');
      const uAspect = gl.getUniformLocation(prog, 'u_aspect');

      const renderGl = () => {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(prog);
        gl.uniform1f(uYaw, yawRef.current);
        gl.uniform1f(uPitch, pitchRef.current);
        gl.uniform1f(uFov, fovRef.current);
        gl.uniform1f(uAspect, canvas.width / Math.max(1, canvas.height));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (!dragRef.current.active) yawRef.current += 0.0022;
        rafId = requestAnimationFrame(renderGl);
      };
      rafId = requestAnimationFrame(renderGl);
      return () => {
        cancelAnimationFrame(rafId);
        gl.deleteTexture(tex);
        gl.deleteBuffer(vbo);
        gl.deleteProgram(prog);
      };
    }

    return () => cancelAnimationFrame(rafId);
  }, [loaded]);

  return (
    <div className="relative w-full h-64 sm:h-80 lf-card-inner overflow-hidden bg-black">
      <canvas
        ref={canvasRef}
        width={960}
        height={480}
        onWheel={(e) => {
          e.preventDefault();
          fovRef.current = Math.max(0.68, Math.min(1.85, fovRef.current + e.deltaY * 0.0012));
        }}
        onPointerDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current.lastX = e.clientX;
          dragRef.current.lastY = e.clientY;
          yawRef.current -= dx * 0.0045;
          pitchRef.current = Math.max(-1.28, Math.min(1.28, pitchRef.current + dy * 0.0045));
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerLeave={() => {
          dragRef.current.active = false;
        }}
        className={`w-full h-full object-cover cursor-grab active:cursor-grabbing transition duration-300 ${
          revealed ? '' : 'blur-xl brightness-50 scale-105'
        }`}
      />
      {!loaded && !loadErr && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
          Loading WebGL 360° Sphere...
        </div>
      )}
      {loadErr && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center bg-slate-950/90">
          <span className="text-xs text-slate-300">{errorLabel}</span>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="lf-ctrl bg-sky-500/20 border border-sky-400/40 px-3 py-1.5 text-[11px] font-semibold text-sky-200 inline-flex items-center gap-1"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{openOrigLabel}</span>
          </a>
        </div>
      )}
      {revealed && loaded && !loadErr && (
        <div className="pointer-events-none absolute bottom-2 left-2 lf-ctrl bg-black/75 border border-white/15 px-2.5 py-1 text-[10px] font-mono text-slate-200 flex items-center gap-1.5">
          <RotateCw className="h-3 w-3 text-purple-300" />
          <span>360° WebGL Sphere · Drag Yaw/Pitch · Wheel Zoom</span>
        </div>
      )}
    </div>
  );
}

export const FieldEvidenceModal: React.FC<FieldEvidenceModalProps> = ({
  lang,
  graphicGuardDefault = true,
  item,
  isOrbiting,
  onStartOrbit3D,
  onStopOrbit3D,
  onClose,
}) => {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [showPrewar, setShowPrewar] = useState(false);
  const [subLang, setSubLang] = useState<Language>(lang);
  const [subData, setSubData] = useState<VideoSubtitlesResponse | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [dynText, setDynText] = useState<{ title?: string; summary?: string }>({});
  const [photoSrcIdx, setPhotoSrcIdx] = useState(0);
  const [photoFailed, setPhotoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const subReqSeqRef = useRef(0);

  useEffect(() => {
    setSubLang(lang);
  }, [lang]);

  useEffect(() => {
    setShowPrewar(false);
    setVideoTimeSec(0);
    setSubData(null);
    setDynText({});
    setPhotoSrcIdx(0);
    setPhotoFailed(false);
  }, [item?.id]);

  // 加载视频多国语言实时双语字幕轨（带序号竞态防闪烁：切换语言期间保留当前列表，禁止闪回加载文字）
  useEffect(() => {
    if (!item || item.mediaType !== 'video') return;
    const seq = ++subReqSeqRef.current;
    let alive = true;
    setSubLoading(true);
    fetchVideoSubtitles(item.id, subLang)
      .then((res) => {
        if (!alive || seq !== subReqSeqRef.current) return;
        if (res) setSubData(res);
      })
      .finally(() => {
        if (alive && seq === subReqSeqRef.current) setSubLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [item?.id, item?.mediaType, subLang]);

  // 对多国语言（以及保留英文原描述的简中条目）实时按需翻译标题与摘要并持久化缓存
  useEffect(() => {
    setDynText({});
    if (!item || lang === 'en') return;
    const zhHasFullBody =
      lang === 'zh' &&
      /[\u4e00-\u9fff]{6,}/.test(item.titleZh) &&
      !/[A-Za-z]{4,}\s+[A-Za-z]{4,}/.test(item.summaryZh);
    if (zhHasFullBody) return;

    let alive = true;
    translateDynamicTexts(lang, [
      { key: `${item.id}_title`, text: item.titleEn },
      { key: `${item.id}_sum`, text: item.summaryEn },
    ]).then((res) => {
      if (!alive) return;
      setDynText({
        title: res[`${item.id}_title`],
        summary: res[`${item.id}_sum`],
      });
    });
    return () => {
      alive = false;
    };
  }, [item, lang]);

  if (!item) return null;

  const shell = SHELL_COPY[lang] ?? SHELL_COPY.en;
  const isZh = lang === 'zh' || lang === 'zh-TW';
  const isRevealed = !graphicGuardDefault || !item.graphicWarning || Boolean(revealedIds[item.id]);
  const title = dynText.title || item.localizedTitle || (isZh ? item.titleZh : item.titleEn);
  const summary = dynText.summary || item.localizedSummary || (isZh ? item.summaryZh : item.summaryEn);

  const tierLabel =
    item.verificationTier === 'un_satellite_verified'
      ? shell.tierSatVerified
      : item.verificationTier === 'osint_geolocated'
        ? shell.tierOsintGeolocated
        : shell.tierArchive;

  const activeCue =
    subData?.cues?.find((c) => videoTimeSec >= c.startSec && videoTimeSec <= c.endSec) ??
    subData?.cues?.[0] ??
    null;

  if (isOrbiting) {
    return (
      <div className="fixed bottom-28 right-4 z-40 w-[340px] max-w-[92vw] lf-panel-outer p-3.5 text-xs space-y-2 border border-amber-500/35">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
              <Orbit className="h-3.5 w-3.5 animate-spin" />
              <span>{shell.orbit3dBtn}</span>
            </div>
            <div className="font-semibold text-slate-100 truncate mt-0.5">{title}</div>
          </div>
          <button
            type="button"
            onClick={onStopOrbit3D}
            className="shrink-0 lf-ctrl bg-amber-500 text-slate-950 font-semibold px-3 py-1 text-[11px]"
          >
            {shell.stopBtn}
          </button>
        </div>
        <div className="text-[10px] text-slate-400 font-mono">
          {item.lat.toFixed(5)}, {item.lng.toFixed(5)} · {item.capturedAt}
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-md"
    >
      <div className="lf-panel-outer w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-xs">
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/50 px-2.5 py-0.5 text-[10px] text-emerald-300 font-medium">
                <CheckCircle2 className="h-3 w-3" />
                {tierLabel}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
                {item.capturedAt}
              </span>
              {item.damageGrade && (
                <span className="rounded-full border border-rose-500/35 bg-rose-950/50 px-2.5 py-0.5 text-[10px] text-rose-200">
                  {item.damageGrade}
                </span>
              )}
              {item.isActiveShelterRedacted && (
                <span className="rounded-full border border-amber-500/40 bg-amber-950/50 px-2.5 py-0.5 text-[10px] text-amber-200">
                  OPSEC ≥550m
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-100 leading-snug">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 lf-ctrl bg-white/10 hover:bg-white/20 p-2 text-slate-200 transition"
            aria-label="Close evidence"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3.5">
          {item.mediaType === 'pano_360' && (item.panoProxyUrl || item.mediaUrl) && (
            <div className="relative">
              <Panorama360Canvas
                src={item.panoProxyUrl || item.mediaUrl}
                fallbackSrc={item.mediaUrl}
                sourceUrl={item.sourceUrl}
                revealed={isRevealed}
                errorLabel={shell.panoLoadError}
                openOrigLabel={shell.openOriginalSource}
              />
              {!isRevealed && (
                <GraphicShieldOverlay
                  lang={lang}
                  onReveal={() => setRevealedIds((p) => ({ ...p, [item.id]: true }))}
                />
              )}
            </div>
          )}

          {item.mediaType === 'video' && item.mediaUrl && (
            <div className="space-y-3">
              <div className="relative lf-card-inner overflow-hidden bg-black">
                {isRevealed ? (
                  <>
                    <video
                      ref={videoRef}
                      controls
                      playsInline
                      preload="metadata"
                      poster={item.microThumbUrl || item.thumbUrl || undefined}
                      onTimeUpdate={(e) => setVideoTimeSec(e.currentTarget.currentTime)}
                      className="w-full max-h-72 bg-black"
                    >
                      {item.mp4FallbackUrl && <source src={item.mp4FallbackUrl} type="video/mp4" />}
                      <source src={item.mediaUrl} type="video/webm" />
                      {subData?.tracks?.map((tr) => (
                        <track
                          key={tr.lang}
                          kind="subtitles"
                          srcLang={tr.lang}
                          label={tr.label}
                          src={tr.vttUrl}
                          default={tr.lang === subLang}
                        />
                      ))}
                    </video>

                    {/* 实时同步双语字幕叠加栏 */}
                    {activeCue && (
                      <div className="bg-black/88 border-t border-white/10 px-3.5 py-2.5 space-y-1 text-center">
                        <div className="text-xs sm:text-[13px] font-semibold text-emerald-200 leading-snug">
                          {activeCue.translatedText}
                        </div>
                        {activeCue.origText !== activeCue.translatedText && (
                          <div className="text-[10.5px] text-slate-400 leading-snug">{activeCue.origText}</div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="relative h-64 flex items-center justify-center bg-slate-950">
                    {item.thumbUrl && (
                      <img
                        src={item.thumbUrl}
                        alt={title}
                        className="absolute inset-0 w-full h-full object-cover blur-xl brightness-50"
                      />
                    )}
                    <GraphicShieldOverlay
                      lang={lang}
                      onReveal={() => setRevealedIds((p) => ({ ...p, [item.id]: true }))}
                    />
                  </div>
                )}
              </div>

              {/* 互动式多语字幕切换与点击跳转台词面板 */}
              <div className="lf-card-inner p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5">
                      <Languages className="h-3.5 w-3.5" />
                      <span>{shell.videoBilingualTitle}</span>
                    </span>
                    {subData && (
                      <div
                        className={`text-[10px] font-mono ${
                          subData.hasSpeechAsr ? 'text-emerald-300' : 'text-amber-300/90'
                        }`}
                      >
                        {subData.hasSpeechAsr ? shell.asrRealBadge : shell.asrAmbientBadge}
                      </div>
                    )}
                  </div>
                  <select
                    value={subLang}
                    onChange={(e) => setSubLang(e.target.value as Language)}
                    className="lf-ctrl bg-slate-900 border border-white/15 px-2.5 py-1 text-[11px] text-slate-100"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeLabel}
                      </option>
                    ))}
                  </select>
                </div>

                {subLoading && !subData ? (
                  <div className="text-[11px] text-slate-400 py-2">{shell.videoTranslateLoading}</div>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {(subData?.cues ?? []).map((cue, idx) => {
                      const active = videoTimeSec >= cue.startSec && videoTimeSec <= cue.endSec;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (videoRef.current) {
                              videoRef.current.currentTime = cue.startSec;
                              videoRef.current.play().catch(() => {});
                            }
                          }}
                          className={`lf-ctrl w-full text-left px-2.5 py-2 border transition ${
                            active
                              ? 'border-emerald-400/50 bg-emerald-500/15'
                              : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] text-slate-100 font-medium">{cue.translatedText}</span>
                            <span className="font-mono text-[9.5px] text-slate-400 shrink-0">
                              {cue.startSec.toFixed(1)}s
                            </span>
                          </div>
                          {cue.origText !== cue.translatedText && (
                            <div className="text-[10px] text-slate-400 mt-0.5">{cue.origText}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {item.mediaType === 'photo' && (item.thumbUrl || item.mediaUrl) && (
            <div className="relative lf-card-inner overflow-hidden bg-black">
              {photoFailed ? (
                <div className="h-56 flex flex-col items-center justify-center gap-2.5 p-4 text-center bg-slate-950">
                  <span className="text-xs text-slate-300">{shell.panoLoadError}</span>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lf-ctrl bg-sky-500/20 border border-sky-400/40 px-3 py-1.5 text-[11px] font-semibold text-sky-200 inline-flex items-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{shell.openOriginalSource}</span>
                  </a>
                </div>
              ) : (
                <img
                  src={
                    showPrewar && item.prewarCompareUrl
                      ? item.prewarCompareUrl
                      : photoSrcIdx === 0
                        ? item.thumbUrl || item.mediaUrl
                        : item.mediaUrl
                  }
                  alt={title}
                  onError={() => {
                    if (photoSrcIdx === 0 && item.mediaUrl && item.mediaUrl !== item.thumbUrl) {
                      setPhotoSrcIdx(1);
                    } else {
                      setPhotoFailed(true);
                    }
                  }}
                  className={`w-full max-h-80 object-contain mx-auto transition duration-300 ${
                    isRevealed ? '' : 'blur-2xl brightness-40 scale-105'
                  }`}
                />
              )}
              {!isRevealed && (
                <GraphicShieldOverlay
                  lang={lang}
                  onReveal={() => setRevealedIds((p) => ({ ...p, [item.id]: true }))}
                />
              )}
              {isRevealed && item.prewarCompareUrl && (
                <button
                  type="button"
                  onClick={() => setShowPrewar((v) => !v)}
                  className="absolute bottom-2.5 right-2.5 lf-ctrl bg-black/80 border border-white/20 px-3 py-1 text-[10.5px] text-slate-100"
                >
                  {showPrewar ? shell.comparePostwarBtn : shell.comparePrewarBtn}
                </button>
              )}
            </div>
          )}

          <p className="lf-card-inner p-3.5 text-xs text-slate-200 leading-relaxed">{summary}</p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="text-[10.5px] text-slate-400 space-y-0.5">
              <div>
                <span className="text-slate-300 font-semibold">{item.sourceName}</span> · {item.license}
              </div>
              <div className="font-mono">
                {item.lat.toFixed(5)}, {item.lng.toFixed(5)} · {item.adm0Iso3}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onStartOrbit3D(item)}
                className="lf-ctrl inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-medium text-amber-200 transition"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{shell.orbit3dBtn}</span>
              </button>
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="lf-ctrl inline-flex items-center gap-1.5 border border-white/15 bg-white/[0.05] hover:bg-white/15 px-3 py-1.5 text-xs text-slate-100 transition"
              >
                <span>{shell.sourceOriginalBtn}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function GraphicShieldOverlay({ lang, onReveal }: { lang: Language; onReveal: () => void }) {
  const sh = SHELL_COPY[lang] ?? SHELL_COPY.en;
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center bg-black/55 backdrop-blur-sm gap-2.5">
      <ShieldAlert className="h-6 w-6 text-rose-400" />
      <div className="text-xs font-semibold text-slate-100 max-w-xs">{sh.graphicGuardPrompt}</div>
      <button
        type="button"
        onClick={onReveal}
        className="lf-ctrl inline-flex items-center gap-1.5 border border-white/25 bg-black/85 hover:bg-white hover:text-black px-3.5 py-1.5 text-xs font-semibold text-white transition"
      >
        <Eye className="h-3.5 w-3.5" />
        <span>{sh.graphicGuardRevealBtn}</span>
      </button>
    </div>
  );
}

export function getMediaTypeBadgeIcon(kind: FieldMediaItem['mediaType']) {
  if (kind === 'video') return Film;
  if (kind === 'pano_360') return RotateCw;
  return Camera;
}
