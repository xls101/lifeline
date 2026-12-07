-- Silent Pulse（静默脉搏）PostgreSQL 17 数据管道与人工核验表结构 v2
-- 仅用于独立数据库 silent_pulse，严禁与现存业务库混用
-- 支持对已初始化库的无损幂等增量迁移（CREATE IF NOT EXISTS + ALTER ADD COLUMN IF NOT EXISTS）

CREATE TABLE IF NOT EXISTS dataset_meta (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    data_mode TEXT NOT NULL DEFAULT 'verified_live' CHECK (data_mode IN ('demo_placeholder', 'verified_live')),
    sync_status TEXT NOT NULL DEFAULT 'live_partial' CHECK (sync_status IN ('live_partial', 'verified_live', 'demo_baseline')),
    last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cumulative_ref_zh TEXT NOT NULL DEFAULT '2023–2026 持续活跃战区 UN/WHO/OHCHR/IOM 公开汇总基线 + 实时遥测增量',
    cumulative_ref_en TEXT NOT NULL DEFAULT '2023–2026 Active Crisis UN/WHO/OHCHR/IOM Cumulative Baselines + Live Telemetry',
    methodology_zh TEXT NOT NULL,
    methodology_en TEXT NOT NULL,
    disclaimer_zh TEXT NOT NULL,
    disclaimer_en TEXT NOT NULL,
    source_feeds JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE dataset_meta ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'live_partial';
ALTER TABLE dataset_meta ADD COLUMN IF NOT EXISTS cumulative_ref_zh TEXT NOT NULL DEFAULT '';
ALTER TABLE dataset_meta ADD COLUMN IF NOT EXISTS cumulative_ref_en TEXT NOT NULL DEFAULT '';
ALTER TABLE dataset_meta ADD COLUMN IF NOT EXISTS source_feeds JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 原始多源采集暂存表（未经过交叉印证前绝不直接覆盖人工发布数字）
CREATE TABLE IF NOT EXISTS raw_source_events (
    id BIGSERIAL PRIMARY KEY,
    source_name TEXT NOT NULL,              -- ioda | hdx_ckan | reliefweb | hdx_hapi | acled | nasa_firms | ucdp
    external_id TEXT NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_date DATE,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    raw_payload JSONB NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'pending_review'
        CHECK (verification_status IN ('pending_review', 'verified', 'rejected', 'needs_redaction')),
    reviewer_note TEXT,
    reviewed_at TIMESTAMPTZ,
    UNIQUE (source_name, external_id)
);

-- 经过核验的可发布冲突热点事件表（与 src/types/schema.ts ConflictEvent 严格对齐）
CREATE TABLE IF NOT EXISTS conflict_events (
    id TEXT PRIMARY KEY,
    region_name_zh TEXT NOT NULL,
    region_name_en TEXT NOT NULL,
    theater_key TEXT NOT NULL DEFAULT 'other',
    district_name_zh TEXT NOT NULL DEFAULT '',
    district_name_en TEXT NOT NULL DEFAULT '',
    country_zh TEXT NOT NULL,
    country_en TEXT NOT NULL,
    adm0_iso3 TEXT NOT NULL DEFAULT '',
    admin_region_name TEXT NOT NULL DEFAULT '',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('airstrike', 'ground_battle', 'border_skirmish', 'humanitarian_crisis')),
    intensity SMALLINT NOT NULL CHECK (intensity BETWEEN 1 AND 10),
    event_date DATE NOT NULL,
    civilian_verified_min INTEGER NOT NULL DEFAULT 0,
    civilian_injured_min INTEGER NOT NULL DEFAULT 0,
    children_estimated INTEGER NOT NULL DEFAULT 0,
    elderly_estimated INTEGER NOT NULL DEFAULT 0,
    missing_estimated INTEGER NOT NULL DEFAULT 0,
    combatant_verified_min INTEGER NOT NULL DEFAULT 0,
    displaced_count INTEGER NOT NULL DEFAULT 0,
    estimated_daily_cost_usd BIGINT NOT NULL DEFAULT 0,
    credibility TEXT NOT NULL CHECK (credibility IN ('satellite_confirmed', 'multi_source_verified', 'single_source_pending', 'blackout_underestimate')),
    sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
    night_light_drop_percent SMALLINT NOT NULL DEFAULT 0 CHECK (night_light_drop_percent BETWEEN 0 AND 100),
    impact_radius_km INTEGER NOT NULL DEFAULT 10,
    media_attention_score SMALLINT NOT NULL DEFAULT 50 CHECK (media_attention_score BETWEEN 1 AND 100),
    essential_prices JSONB NOT NULL,
    summary_zh TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    civilian_stories JSONB NOT NULL DEFAULT '[]'::jsonb,
    matched_aid_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE conflict_events ADD COLUMN IF NOT EXISTS adm0_iso3 TEXT NOT NULL DEFAULT '';
ALTER TABLE conflict_events ADD COLUMN IF NOT EXISTS admin_region_name TEXT NOT NULL DEFAULT '';
ALTER TABLE conflict_events ADD COLUMN IF NOT EXISTS source_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 核验过的人道救援站点表
CREATE TABLE IF NOT EXISTS aid_nodes (
    id TEXT PRIMARY KEY,
    name_zh TEXT NOT NULL,
    name_en TEXT NOT NULL,
    org_type TEXT NOT NULL CHECK (org_type IN ('MSF', 'ICRC', 'UNHCR', 'WCK', 'UNICEF')),
    theater_key TEXT NOT NULL DEFAULT 'other',
    region_zh TEXT NOT NULL,
    region_en TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    coverage_radius_km INTEGER NOT NULL,
    verified_status TEXT NOT NULL CHECK (verified_status IN ('verified_active', 'restricted_access', 'corridor_pending')),
    supplies JSONB NOT NULL DEFAULT '[]'::jsonb,
    transparency_zh TEXT NOT NULL,
    transparency_en TEXT NOT NULL,
    official_url TEXT NOT NULL,
    active_corridor_status TEXT NOT NULL CHECK (active_corridor_status IN ('open', 'intermittent', 'blocked')),
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 通信中断 / 信息黑洞预警区表
CREATE TABLE IF NOT EXISTS blackout_zones (
    id TEXT PRIMARY KEY,
    region_name_zh TEXT NOT NULL,
    region_name_en TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    radius_km INTEGER NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('total_blackout', 'severe_throttling', 'intermittent_cut')),
    started_at DATE NOT NULL,
    affected_population_est INTEGER NOT NULL DEFAULT 0,
    note_zh TEXT NOT NULL,
    note_en TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE blackout_zones ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT '';

-- 人道红线受袭或临界事件表（日内瓦公约保护设施）
CREATE TABLE IF NOT EXISTS humanitarian_redlines (
    id TEXT PRIMARY KEY,
    facility_type TEXT NOT NULL CHECK (facility_type IN ('hospital', 'school', 'water_plant', 'power_grid', 'corridor')),
    name_zh TEXT NOT NULL,
    name_en TEXT NOT NULL,
    region_zh TEXT NOT NULL,
    region_en TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    event_date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('damaged', 'destroyed', 'non_functional', 'open_guarded', 'suspended')),
    source TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    note_zh TEXT NOT NULL,
    note_en TEXT NOT NULL,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE humanitarian_redlines ADD COLUMN IF NOT EXISTS source_url TEXT NOT NULL DEFAULT '';

-- 流行病学每日趋势曲线表（365 天日均与累计值）
CREATE TABLE IF NOT EXISTS daily_trends (
    trend_date DATE PRIMARY KEY,
    killed_daily INTEGER NOT NULL DEFAULT 0,
    injured_daily INTEGER NOT NULL DEFAULT 0,
    killed_cumulative INTEGER NOT NULL DEFAULT 0,
    displaced_cumulative BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Admin-1 省州受灾评估物化统计表
CREATE TABLE IF NOT EXISTS admin_severity_stats (
    feature_key TEXT PRIMARY KEY,
    adm0_iso3 TEXT NOT NULL,
    shape_name TEXT NOT NULL,
    tier SMALLINT NOT NULL CHECK (tier BETWEEN 0 AND 4),
    killed INTEGER NOT NULL DEFAULT 0,
    injured INTEGER NOT NULL DEFAULT 0,
    missing INTEGER NOT NULL DEFAULT 0,
    displaced BIGINT NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 静态 JSON 发布快照审计记录表
CREATE TABLE IF NOT EXISTS publish_snapshots (
    id BIGSERIAL PRIMARY KEY,
    exported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data_mode TEXT NOT NULL,
    conflicts_count INTEGER NOT NULL DEFAULT 0,
    aid_nodes_count INTEGER NOT NULL DEFAULT 0,
    blackouts_count INTEGER NOT NULL DEFAULT 0,
    redlines_count INTEGER NOT NULL DEFAULT 0,
    output_dir TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ok'
);

CREATE INDEX IF NOT EXISTS idx_raw_source_status ON raw_source_events (verification_status, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_conflict_date ON conflict_events (event_date DESC) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_conflict_admin ON conflict_events (adm0_iso3, admin_region_name) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_redline_date ON humanitarian_redlines (event_date DESC) WHERE is_published = TRUE;

-- 实拍现场证据空间索引表 (v4 支撑万级/十万级 BBOX 按需懒加载与反伪造核验)
CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS earthdistance;

CREATE TABLE IF NOT EXISTS media_evidence (
    id TEXT PRIMARY KEY,
    adm0_iso3 TEXT NOT NULL,
    conflict_event_id TEXT,
    media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video', 'pano_360', 'orbit_3d')),
    title_zh TEXT NOT NULL,
    title_en TEXT NOT NULL,
    summary_zh TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    captured_at DATE NOT NULL DEFAULT CURRENT_DATE,
    source_name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license TEXT NOT NULL DEFAULT 'Public / Institutional',
    thumb_url TEXT NOT NULL DEFAULT '',
    media_url TEXT NOT NULL DEFAULT '',
    prewar_compare_url TEXT,
    phash TEXT,
    verification_tier TEXT NOT NULL DEFAULT 'humanitarian_archive'
        CHECK (verification_tier IN ('un_satellite_verified', 'osint_geolocated', 'humanitarian_archive', 'pending_review')),
    graphic_warning BOOLEAN NOT NULL DEFAULT TRUE,
    is_active_shelter_redacted BOOLEAN NOT NULL DEFAULT FALSE,
    damage_grade TEXT,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_bbox ON media_evidence (lat, lng) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_media_type ON media_evidence (media_type, captured_at DESC) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_media_country ON media_evidence (adm0_iso3) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_media_phash ON media_evidence (phash) WHERE phash IS NOT NULL;

-- v5 扩展：多国语言实时翻译缓存与视频多语双语 WebVTT 字幕轨
ALTER TABLE media_evidence ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE media_evidence ADD COLUMN IF NOT EXISTS subtitles JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_media_spacetime ON media_evidence (captured_at, lat, lng) WHERE is_published = TRUE;

CREATE TABLE IF NOT EXISTS media_subtitles (
    media_id TEXT NOT NULL,
    lang_code TEXT NOT NULL,
    label TEXT NOT NULL,
    is_original BOOLEAN NOT NULL DEFAULT FALSE,
    vtt_text TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (media_id, lang_code)
);

CREATE TABLE IF NOT EXISTS dynamic_translations_cache (
    text_hash TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    translated_text TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (text_hash, target_lang)
);

-- 写入默认元数据基线
INSERT INTO dataset_meta (
    id, data_mode, sync_status, methodology_zh, methodology_en, disclaimer_zh, disclaimer_en
) VALUES (
    1,
    'verified_live',
    'live_partial',
    '数据严格区分“省州级（Admin-1）官方核验累计量级”与“精确经纬度的真实医院/水电设施/通信黑洞坐标”。',
    'Strictly separates verified Admin-1 provincial cumulative UN/NGO baselines from real-coordinate facility and outage telemetry.',
    '混合核验口径（UN 公开报告基线 + 服务器直连 HDX CKAN / IODA 遥测）：所有数值附可点击原始机构外链。',
    'Verified Hybrid Feed (UN/NGO Public Baselines + Live HDX CKAN & IODA Server Sync): Primary source links inside dossiers.'
)
ON CONFLICT (id) DO NOTHING;
