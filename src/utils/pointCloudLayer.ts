import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreEngine } from 'maplibre-gl';

export interface LocalPointCloudStats {
  radiusMeters: number;
  adult: number;
  children: number;
  elderly: number;
  missing: number;
  injured: number;
  totalKilled: number;
}

export interface PointCloudFilterState {
  visible: boolean;
  showInjured: boolean;
  minDayIdx: number;
  maxDayIdx: number;
  /** 动态渲染像素比（与 MapLibre canvas pixelRatio 保持一致，省电模式下自动降档为 1） */
  pixelRatio?: number;
  /** 整体显隐衰减倍率（实拍证据模式下保持至少 0.90 的高可辨度） */
  opacityScale?: number;
  /** 是否为浅色日光写实底图（自适应切换微分离外环与沉稳深色调） */
  isDayTheme?: boolean;
  /** 是否为高清卫星叠加模式 */
  isSatTheme?: boolean;
  /** 长度为 32 的事件激活掩膜（1=显示，0=筛选隐藏） */
  activeEventMask: Float32Array;
}

interface CompiledProgramEntry {
  program: WebGLProgram;
  vaoKilled: WebGLVertexArrayObject | null;
  vaoInjured: WebGLVertexArrayObject | null;
  locs: {
    uProjMatrix: WebGLUniformLocation | null;
    uProjFallback: WebGLUniformLocation | null;
    uTileMercCoords: WebGLUniformLocation | null;
    uClippingPlane: WebGLUniformLocation | null;
    uTileOrigin: WebGLUniformLocation | null;
    uTileOriginPos: WebGLUniformLocation | null;
    uTransition: WebGLUniformLocation | null;
    uMinDay: WebGLUniformLocation | null;
    uMaxDay: WebGLUniformLocation | null;
    uShowInjured: WebGLUniformLocation | null;
    uPointSize: WebGLUniformLocation | null;
    uMaxPtSize: WebGLUniformLocation | null;
    uZoom: WebGLUniformLocation | null;
    uIsDay: WebGLUniformLocation | null;
    uIsSat: WebGLUniformLocation | null;
    uOpacityScale: WebGLUniformLocation | null;
    uEventActive: WebGLUniformLocation | null;
  };
}

interface EventPointRun {
  evIdx: number;
  offset: number;
  count: number;
  minMx: number;
  maxMx: number;
  minMy: number;
  maxMy: number;
}

const IS_LITTLE_ENDIAN = (() => {
  const buf = new ArrayBuffer(2);
  new Uint8Array(buf)[0] = 1;
  return new Uint16Array(buf)[0] === 1;
})();

function latToMercY(lat: number): number {
  const clamped = Math.max(-85.0, Math.min(85.0, lat));
  const sinY = Math.sin((clamped * Math.PI) / 180.0);
  return 0.5 - Math.log((1.0 + sinY) / (1.0 - sinY)) / (4.0 * Math.PI);
}

/** 扫描 12B/点紧凑二进制流并构建按事件连续区间与 Mercator 外接矩形索引，支持视口帧级裁剪 */
function indexPointRuns(buf: ArrayBuffer | null): { vertexCount: number; runs: EventPointRun[] } {
  if (!buf || buf.byteLength < 12) return { vertexCount: 0, runs: [] };
  const n = Math.floor(buf.byteLength / 12);
  const runs: EventPointRun[] = [];
  let cur: EventPointRun | null = null;

  if (IS_LITTLE_ENDIAN && buf.byteLength % 4 === 0) {
    const f32 = new Float32Array(buf);
    const u32 = new Uint32Array(buf);
    for (let i = 0; i < n; i += 1) {
      const base = i * 3;
      const mx = f32[base];
      const my = f32[base + 1];
      const evIdx = (u32[base + 2] >>> 24) & 0xff;
      if (cur && cur.evIdx === evIdx) {
        cur.count += 1;
        if (mx < cur.minMx) cur.minMx = mx;
        if (mx > cur.maxMx) cur.maxMx = mx;
        if (my < cur.minMy) cur.minMy = my;
        if (my > cur.maxMy) cur.maxMy = my;
      } else {
        if (cur) runs.push(cur);
        cur = { evIdx, offset: i, count: 1, minMx: mx, maxMx: mx, minMy: my, maxMy: my };
      }
    }
  } else {
    const view = new DataView(buf);
    for (let i = 0; i < n; i += 1) {
      const off = i * 12;
      const mx = view.getFloat32(off, true);
      const my = view.getFloat32(off + 4, true);
      const evIdx = view.getUint8(off + 11);
      if (cur && cur.evIdx === evIdx) {
        cur.count += 1;
        if (mx < cur.minMx) cur.minMx = mx;
        if (mx > cur.maxMx) cur.maxMx = mx;
        if (my < cur.minMy) cur.minMy = my;
        if (my > cur.maxMy) cur.maxMy = my;
      } else {
        if (cur) runs.push(cur);
        cur = { evIdx, offset: i, count: 1, minMx: mx, maxMx: mx, minMy: my, maxMy: my };
      }
    }
  }
  if (cur) runs.push(cur);
  return { vertexCount: n, runs };
}

/**
 * 构建 60fps WebGL2 「1:1 真实聚落生命点云」MapLibre CustomLayer
 * 二进制布局（每点 12 字节）：
 * - offset 0:  Float32 mercX (0..1)
 * - offset 4:  Float32 mercY (0..1)
 * - offset 8:  Uint16  dayIdx (0..364)
 * - offset 10: Uint8   category (0=成人遇难, 1=儿童, 2=老人, 3=失联, 4=伤者)
 * - offset 11: Uint8   eventIdx (0..31)
 */
export class CasualtyPointCloudLayer implements CustomLayerInterface {
  readonly id = 'casualty-pointcloud-layer';
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;

  private mapRef: MapLibreEngine | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private killedVbo: WebGLBuffer | null = null;
  private injuredVbo: WebGLBuffer | null = null;
  private programs = new Map<string, CompiledProgramEntry>();

  private killedBuffer: ArrayBuffer | null = null;
  private injuredBuffer: ArrayBuffer | null = null;
  private killedRuns: EventPointRun[] = [];
  private injuredRuns: EventPointRun[] = [];
  private killedTotalVertices = 0;
  private injuredTotalVertices = 0;
  private killedDirty = false;
  private injuredDirty = false;
  private injuredUploaded = false;
  private maxHwPointSize = 64.0;

  private filterState: PointCloudFilterState = {
    visible: true,
    showInjured: false,
    minDayIdx: 0,
    maxDayIdx: 364,
    activeEventMask: new Float32Array(32).fill(1),
  };

  setDataBuffers(killed: ArrayBuffer | null, injured: ArrayBuffer | null): void {
    if (this.killedBuffer !== killed) {
      this.killedBuffer = killed;
      const idx = indexPointRuns(killed);
      this.killedRuns = idx.runs;
      this.killedTotalVertices = idx.vertexCount;
      this.killedDirty = true;
    }
    if (this.injuredBuffer !== injured) {
      this.injuredBuffer = injured;
      const idx = indexPointRuns(injured);
      this.injuredRuns = idx.runs;
      this.injuredTotalVertices = idx.vertexCount;
      this.injuredDirty = true;
      this.injuredUploaded = false;
    }
    this.mapRef?.triggerRepaint();
  }

  setFilterState(next: PointCloudFilterState): void {
    this.filterState = next;
    this.mapRef?.triggerRepaint();
  }

  /**
   * 从已加载的 1:1 内存点云流中实时统计给定坐标周边（默认 350m）各群体实数（纯本机演算，先做事件 BBOX 裁剪再扫描）
   */
  queryLocalBreakdown(lng: number, lat: number, radiusMeters = 350): LocalPointCloudStats {
    const out: LocalPointCloudStats = {
      radiusMeters,
      adult: 0,
      children: 0,
      elderly: 0,
      missing: 0,
      injured: 0,
      totalKilled: 0,
    };
    const mx0 = (lng + 180.0) / 360.0;
    const my0 = latToMercY(lat);
    const earthCircumM = 40075016.686 * Math.cos((lat * Math.PI) / 180.0);
    const mercRadius = radiusMeters / Math.max(1000.0, earthCircumM);
    const rSq = mercRadius * mercRadius;
    const { minDayIdx, maxDayIdx, activeEventMask, showInjured } = this.filterState;

    const tallyPoint = (cat: number, isInjured: boolean) => {
      if (isInjured || cat > 3) {
        out.injured += 1;
      } else if (cat === 1) {
        out.children += 1;
      } else if (cat === 2) {
        out.elderly += 1;
      } else if (cat === 3) {
        out.missing += 1;
      } else {
        out.adult += 1;
      }
    };

    const scanRuns = (buf: ArrayBuffer | null, runs: EventPointRun[], isInjured: boolean) => {
      if (!buf || runs.length === 0) return;
      const canFastRead = IS_LITTLE_ENDIAN && buf.byteLength % 4 === 0;
      const f32 = canFastRead ? new Float32Array(buf) : null;
      const u32 = canFastRead ? new Uint32Array(buf) : null;
      const view = canFastRead ? null : new DataView(buf);

      for (const run of runs) {
        if (run.evIdx < 32 && activeEventMask[run.evIdx] < 0.5) continue;
        if (
          run.maxMx < mx0 - mercRadius ||
          run.minMx > mx0 + mercRadius ||
          run.maxMy < my0 - mercRadius ||
          run.minMy > my0 + mercRadius
        ) {
          continue;
        }
        const end = run.offset + run.count;
        if (f32 && u32) {
          for (let i = run.offset; i < end; i += 1) {
            const base = i * 3;
            const dx = f32[base] - mx0;
            if (Math.abs(dx) > mercRadius) continue;
            const dy = f32[base + 1] - my0;
            if (dx * dx + dy * dy > rSq) continue;
            const packed = u32[base + 2];
            const day = packed & 0xffff;
            if (day < minDayIdx || day > maxDayIdx) continue;
            tallyPoint((packed >>> 16) & 0xff, isInjured);
          }
        } else if (view) {
          for (let i = run.offset; i < end; i += 1) {
            const off = i * 12;
            const dx = view.getFloat32(off, true) - mx0;
            if (Math.abs(dx) > mercRadius) continue;
            const dy = view.getFloat32(off + 4, true) - my0;
            if (dx * dx + dy * dy > rSq) continue;
            const day = view.getUint16(off + 8, true);
            if (day < minDayIdx || day > maxDayIdx) continue;
            tallyPoint(view.getUint8(off + 10), isInjured);
          }
        }
      }
    };

    scanRuns(this.killedBuffer, this.killedRuns, false);
    if (showInjured) {
      scanRuns(this.injuredBuffer, this.injuredRuns, true);
    }
    out.totalKilled = out.adult + out.children + out.elderly;
    return out;
  }

  onAdd(map: MapLibreEngine, gl: WebGLRenderingContext): void {
    this.mapRef = map;
    this.gl = gl as WebGL2RenderingContext;
    try {
      const rng = this.gl.getParameter(this.gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | number[] | null;
      if (rng && rng[1]) {
        this.maxHwPointSize = Math.max(32.0, Math.min(256.0, Number(rng[1])));
      }
    } catch {
      this.maxHwPointSize = 64.0;
    }
    this.killedVbo = this.gl.createBuffer();
    this.injuredVbo = this.gl.createBuffer();
    this.killedDirty = true;
    this.injuredDirty = Boolean(this.injuredBuffer);
    this.injuredUploaded = false;
  }

  onRemove(_map: MapLibreEngine, gl: WebGLRenderingContext): void {
    const gl2 = gl as WebGL2RenderingContext;
    for (const entry of this.programs.values()) {
      if (entry.vaoKilled) gl2.deleteVertexArray(entry.vaoKilled);
      if (entry.vaoInjured) gl2.deleteVertexArray(entry.vaoInjured);
      gl2.deleteProgram(entry.program);
    }
    this.programs.clear();
    if (this.killedVbo) {
      gl2.deleteBuffer(this.killedVbo);
      this.killedVbo = null;
    }
    if (this.injuredVbo) {
      gl2.deleteBuffer(this.injuredVbo);
      this.injuredVbo = null;
    }
    this.mapRef = null;
    this.gl = null;
  }

  private uploadVerticesIfDirty(gl: WebGL2RenderingContext): void {
    if (this.killedDirty && this.killedVbo) {
      this.killedDirty = false;
      if (this.killedBuffer && this.killedBuffer.byteLength > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.killedVbo);
        gl.bufferData(gl.ARRAY_BUFFER, this.killedBuffer, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      }
    }
    if (this.filterState.showInjured && this.injuredDirty && this.injuredVbo) {
      this.injuredDirty = false;
      if (this.injuredBuffer && this.injuredBuffer.byteLength > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.injuredVbo);
        gl.bufferData(gl.ARRAY_BUFFER, this.injuredBuffer, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        this.injuredUploaded = true;
      }
    }
  }

  private getOrCompileProgram(
    gl: WebGL2RenderingContext,
    shaderData: CustomRenderMethodInput['shaderData'],
  ): CompiledProgramEntry | null {
    const key = shaderData.variantName || 'default';
    const cached = this.programs.get(key);
    if (cached) return cached;

    const vertexSource = `#version 300 es
${shaderData.vertexShaderPrelude}
${shaderData.define}

in vec2 a_mercator;
in float a_day;
in float a_cat;
in float a_eventIdx;

uniform float u_min_day;
uniform float u_max_day;
uniform float u_show_injured;
uniform float u_point_size;
uniform float u_max_pt_size;
uniform float u_zoom;
uniform float u_is_day;
uniform float u_is_sat;
uniform float u_opacity_scale;
uniform float u_event_active[32];

out float v_cat;
out float v_alpha;
out float v_zoom;
out float v_is_day;
out float v_is_sat;
out float v_point_px;

void main() {
  int evIdx = int(a_eventIdx + 0.5);
  float evOn = (evIdx >= 0 && evIdx < 32) ? u_event_active[evIdx] : 1.0;

  if (
    evOn < 0.5 ||
    a_day < u_min_day ||
    a_day > u_max_day ||
    (a_cat > 3.5 && u_show_injured < 0.5)
  ) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_alpha = 0.0;
    v_cat = a_cat;
    v_zoom = u_zoom;
    v_is_day = u_is_day;
    v_is_sat = u_is_sat;
    v_point_px = 0.0;
    return;
  }

  #ifdef GLOBE
  if (u_projection_transition > 0.12) {
    vec3 sp = projectToSphereOffset(a_mercator);
    float horizonDot = dot(sp, u_projection_clipping_plane.xyz) + u_projection_clipping_plane.w;
    if (horizonDot < -0.015) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_alpha = 0.0;
      v_cat = a_cat;
      v_zoom = u_zoom;
      v_is_day = u_is_day;
      v_is_sat = u_is_sat;
      v_point_px = 0.0;
      return;
    }
  }
  #endif

  gl_Position = projectTile(a_mercator);
  float scaleFactor = a_cat > 3.5 ? 0.78 : (a_cat > 0.5 && a_cat < 1.5 ? 1.12 : 1.0);
  float ptPx = clamp(u_point_size * scaleFactor, 1.4, u_max_pt_size);
  gl_PointSize = ptPx;
  v_cat = a_cat;
  v_zoom = u_zoom;
  v_is_day = u_is_day;
  v_is_sat = u_is_sat;
  v_point_px = ptPx;

  // 时间轴回放时保留前景窗口锐度，历史沉淀自然略暗而不消失；街道超大缩放略降叠透明度以区分单人密度
  float recencyBoost = (u_max_day < 363.5 && a_day < (u_max_day - 5.0)) ? 0.68 : 1.0;
  float zoomAlphaBoost = clamp((u_zoom - 9.0) * 0.032, 0.0, 0.18);
  float baseAlpha = a_cat > 3.5 ? (0.48 + zoomAlphaBoost * 0.55) : (0.78 + zoomAlphaBoost);
  v_alpha = clamp(baseAlpha, 0.0, 0.94) * recencyBoost * u_opacity_scale;
}
`;

    const fragmentSource = `#version 300 es
precision highp float;

in float v_cat;
in float v_alpha;
in float v_zoom;
in float v_is_day;
in float v_is_sat;
in float v_point_px;
out vec4 fragColor;

void main() {
  if (v_alpha <= 0.001) discard;
  vec2 c = gl_PointCoord - vec2(0.5);
  float dist = length(c);
  if (dist > 0.495) discard;

  vec3 col;
  if (v_is_day > 0.5) {
    // 浅色 Apple 日光图：采用高纯度沉稳纪实色调，保证街区白底上有明确可读反差
    if (v_cat < 0.5) {
      col = vec3(0.76, 0.08, 0.22); // 成人遇难：深绯红
    } else if (v_cat < 1.5) {
      col = vec3(0.90, 0.16, 0.42); // 儿童：醒目玫红
    } else if (v_cat < 2.5) {
      col = vec3(0.46, 0.22, 0.70); // 老人：沉稳深紫
    } else if (v_cat < 3.5) {
      col = vec3(0.22, 0.36, 0.56); // 失踪：钢青灰蓝
    } else {
      col = vec3(0.78, 0.42, 0.06); // 伤者：沉稳琥珀棕
    }
  } else {
    // 精密暗夜 / 卫星模式：高对比纪实色系（克制光晕防污染）
    if (v_cat < 0.5) {
      col = vec3(0.92, 0.20, 0.32);
    } else if (v_cat < 1.5) {
      col = vec3(0.98, 0.60, 0.68);
    } else if (v_cat < 2.5) {
      col = vec3(0.72, 0.48, 0.90);
    } else if (v_cat < 3.5) {
      col = vec3(0.48, 0.68, 0.88);
    } else {
      col = vec3(0.90, 0.54, 0.16);
    }
  }

  // 随实体直径自适应定宽细描边环（即使放大至 28px+ 仍保持 1.6px 精细边界与微微珠光中心质感，绝无糊边）
  float px = max(3.0, v_point_px);
  float aaEdge = clamp(1.3 / px, 0.02, 0.10);
  float rimPxRatio = clamp(2.1 / px, 0.055, 0.16);
  float ringMix = smoothstep(9.8, 12.2, v_zoom);
  float edgeMask = 1.0 - smoothstep(0.49 - aaEdge, 0.495, dist);
  float rimStart = max(0.22, 0.49 - aaEdge - rimPxRatio);
  float rimFactor = ringMix * smoothstep(rimStart, 0.49 - aaEdge, dist);
  vec3 rimColor = (v_is_day > 0.5 || v_is_sat > 0.5) ? vec3(0.99, 0.98, 0.97) : vec3(0.05, 0.08, 0.13);
  float jewelLift = smoothstep(12.2, 16.5, v_zoom) * (1.0 - smoothstep(0.0, 0.34, dist)) * 0.18;
  vec3 sculptedCol = clamp(col + vec3(jewelLift), 0.0, 1.0);
  vec3 finalCol = mix(sculptedCol, rimColor, rimFactor * (v_is_sat > 0.5 ? 0.86 : 0.78));
  float alpha = edgeMask * v_alpha;

  fragColor = vec4(finalCol * alpha, alpha);
}
`;

    const compileShader = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        // console.warn('PointCloud shader compile error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compileShader(gl.VERTEX_SHADER, vertexSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }

    const aMerc = gl.getAttribLocation(prog, 'a_mercator');
    const aDay = gl.getAttribLocation(prog, 'a_day');
    const aCat = gl.getAttribLocation(prog, 'a_cat');
    const aEv = gl.getAttribLocation(prog, 'a_eventIdx');

    const bindAttribLayout = (vbo: WebGLBuffer | null): WebGLVertexArrayObject | null => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      if (aMerc >= 0) {
        gl.enableVertexAttribArray(aMerc);
        gl.vertexAttribPointer(aMerc, 2, gl.FLOAT, false, 12, 0);
      }
      if (aDay >= 0) {
        gl.enableVertexAttribArray(aDay);
        gl.vertexAttribPointer(aDay, 1, gl.UNSIGNED_SHORT, false, 12, 8);
      }
      if (aCat >= 0) {
        gl.enableVertexAttribArray(aCat);
        gl.vertexAttribPointer(aCat, 1, gl.UNSIGNED_BYTE, false, 12, 10);
      }
      if (aEv >= 0) {
        gl.enableVertexAttribArray(aEv);
        gl.vertexAttribPointer(aEv, 1, gl.UNSIGNED_BYTE, false, 12, 11);
      }
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return vao;
    };

    const entry: CompiledProgramEntry = {
      program: prog,
      vaoKilled: bindAttribLayout(this.killedVbo),
      vaoInjured: bindAttribLayout(this.injuredVbo),
      locs: {
        uProjMatrix: gl.getUniformLocation(prog, 'u_projection_matrix'),
        uProjFallback: gl.getUniformLocation(prog, 'u_projection_fallback_matrix'),
        uTileMercCoords: gl.getUniformLocation(prog, 'u_projection_tile_mercator_coords'),
        uClippingPlane: gl.getUniformLocation(prog, 'u_projection_clipping_plane'),
        uTileOrigin: gl.getUniformLocation(prog, 'u_projection_tile_origin'),
        uTileOriginPos: gl.getUniformLocation(prog, 'u_projection_tile_origin_position'),
        uTransition: gl.getUniformLocation(prog, 'u_projection_transition'),
        uMinDay: gl.getUniformLocation(prog, 'u_min_day'),
        uMaxDay: gl.getUniformLocation(prog, 'u_max_day'),
        uShowInjured: gl.getUniformLocation(prog, 'u_show_injured'),
        uPointSize: gl.getUniformLocation(prog, 'u_point_size'),
        uMaxPtSize: gl.getUniformLocation(prog, 'u_max_pt_size'),
        uZoom: gl.getUniformLocation(prog, 'u_zoom'),
        uIsDay: gl.getUniformLocation(prog, 'u_is_day'),
        uIsSat: gl.getUniformLocation(prog, 'u_is_sat'),
        uOpacityScale: gl.getUniformLocation(prog, 'u_opacity_scale'),
        uEventActive: gl.getUniformLocation(prog, 'u_event_active'),
      },
    };
    this.programs.set(key, entry);
    return entry;
  }

  render(glRaw: WebGLRenderingContext, options: CustomRenderMethodInput): void {
    if (!this.filterState.visible) return;
    const gl = glRaw as WebGL2RenderingContext;

    this.uploadVerticesIfDirty(gl);
    if (this.killedTotalVertices === 0 && (!this.filterState.showInjured || this.injuredTotalVertices === 0)) return;

    const progEntry = this.getOrCompileProgram(gl, options.shaderData);
    if (!progEntry) return;

    gl.useProgram(progEntry.program);

    const pData = options.defaultProjectionData as {
      mainMatrix: Float32Array | number[];
      fallbackMatrix: Float32Array | number[];
      tileMercatorCoords: [number, number, number, number];
      clippingPlane: [number, number, number, number];
      tileOrigin?: [number, number, number, number];
      tileOriginPosition?: [number, number];
      projectionTransition: number;
    };

    const { locs } = progEntry;
    if (locs.uProjMatrix) gl.uniformMatrix4fv(locs.uProjMatrix, false, pData.mainMatrix);
    if (locs.uProjFallback) gl.uniformMatrix4fv(locs.uProjFallback, false, pData.fallbackMatrix);
    if (locs.uTileMercCoords) gl.uniform4fv(locs.uTileMercCoords, pData.tileMercatorCoords);
    if (locs.uClippingPlane) gl.uniform4fv(locs.uClippingPlane, pData.clippingPlane);
    if (locs.uTileOrigin) gl.uniform4fv(locs.uTileOrigin, pData.tileOrigin ?? [0, 0, 0, 0]);
    if (locs.uTileOriginPos) gl.uniform2fv(locs.uTileOriginPos, pData.tileOriginPosition ?? [0, 0]);
    if (locs.uTransition) gl.uniform1f(locs.uTransition, pData.projectionTransition ?? 0);

    const zoom = this.mapRef ? this.mapRef.getZoom() : 2.5;
    const defaultDpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const dpr = this.filterState.pixelRatio ?? defaultDpr;
    // 强感官大跨度尺度映射：全球克制颗粒(1.45px) -> 区域显现(4~8px) -> 街道近景大幅成长至(14~27px CSS)
    const basePx =
      zoom < 4.5
        ? 1.45 + Math.max(0.0, zoom - 1.5) * 0.16
        : zoom < 9.5
          ? 1.93 + (zoom - 4.5) * 0.42
          : zoom < 13.0
            ? 4.03 + (zoom - 9.5) * 1.38
            : 8.86 * Math.pow(1.25, Math.min(5.5, zoom - 13.0));

    if (locs.uMinDay) gl.uniform1f(locs.uMinDay, this.filterState.minDayIdx);
    if (locs.uMaxDay) gl.uniform1f(locs.uMaxDay, this.filterState.maxDayIdx);
    if (locs.uShowInjured) gl.uniform1f(locs.uShowInjured, this.filterState.showInjured ? 1.0 : 0.0);
    if (locs.uPointSize) gl.uniform1f(locs.uPointSize, basePx * dpr);
    if (locs.uMaxPtSize) gl.uniform1f(locs.uMaxPtSize, this.maxHwPointSize);
    if (locs.uZoom) gl.uniform1f(locs.uZoom, zoom);
    if (locs.uIsDay) gl.uniform1f(locs.uIsDay, this.filterState.isDayTheme ? 1.0 : 0.0);
    if (locs.uIsSat) gl.uniform1f(locs.uIsSat, this.filterState.isSatTheme ? 1.0 : 0.0);
    if (locs.uOpacityScale) gl.uniform1f(locs.uOpacityScale, this.filterState.opacityScale ?? 1.0);
    if (locs.uEventActive) gl.uniform1fv(locs.uEventActive, this.filterState.activeEventMask);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);

    // 缩放或进入区域视角时根据屏幕 Mercator 边界框裁剪，跳过视口外的战区，降低顶点着色器负载
    let vpMinMx = 0;
    let vpMaxMx = 1;
    let vpMinMy = 0;
    let vpMaxMy = 1;
    let cullByVp = false;
    if (this.mapRef && zoom >= 3.8 && (pData.projectionTransition ?? 0) < 0.15) {
      try {
        const b = this.mapRef.getBounds();
        const west = b.getWest();
        const east = b.getEast();
        const lngSpan = east - west;
        if (west <= east && lngSpan > 0 && lngSpan < 160) {
          const mxW = (Math.max(-180, west) + 180) / 360;
          const mxE = (Math.min(180, east) + 180) / 360;
          const myN = latToMercY(b.getNorth());
          const myS = latToMercY(b.getSouth());
          const padX = Math.max(0.002, (mxE - mxW) * 0.18);
          const padY = Math.max(0.002, (myS - myN) * 0.18);
          vpMinMx = mxW - padX;
          vpMaxMx = mxE + padX;
          vpMinMy = myN - padY;
          vpMaxMy = myS + padY;
          cullByVp = true;
        }
      } catch {
        cullByVp = false;
      }
    }

    const mask = this.filterState.activeEventMask;
    const drawRuns = (vao: WebGLVertexArrayObject | null, runs: EventPointRun[]) => {
      if (!vao || runs.length === 0) return;
      gl.bindVertexArray(vao);
      for (const run of runs) {
        if (run.evIdx < 32 && mask[run.evIdx] < 0.5) continue;
        if (
          cullByVp &&
          (run.maxMx < vpMinMx || run.minMx > vpMaxMx || run.maxMy < vpMinMy || run.minMy > vpMaxMy)
        ) {
          continue;
        }
        gl.drawArrays(gl.POINTS, run.offset, run.count);
      }
    };

    if (this.killedTotalVertices > 0) {
      drawRuns(progEntry.vaoKilled, this.killedRuns);
    }
    if (this.filterState.showInjured && this.injuredUploaded && this.injuredTotalVertices > 0) {
      drawRuns(progEntry.vaoInjured, this.injuredRuns);
    }

    gl.bindVertexArray(null);
  }
}
