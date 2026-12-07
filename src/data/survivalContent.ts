import type { LocalizedText } from '../types/schema';

export interface SurvivalGuideSection {
  id: string;
  title: LocalizedText;
  steps: LocalizedText[];
}

export interface GoBagItem {
  id: string;
  category: 'water' | 'docs' | 'medical' | 'comms';
  label: LocalizedText;
}

export interface MultilingualPhraseCard {
  id: string;
  situation: LocalizedText;
  zh: string;
  en: string;
  ar: string;
  uk: string;
  my: string;
}

export interface UxoHazardItem {
  id: string;
  shapeKey: 'butterfly' | 'bomblet' | 'mortar_tail' | 'tripwire';
  name: LocalizedText;
  dimensions: LocalizedText;
  safetyRadiusM: number;
  actionNote: LocalizedText;
}

export interface FamilyLinkDemoRecord {
  id: string;
  referenceCode: string;
  lastKnownArea: LocalizedText;
  ageBracket: string;
  statusTag: LocalizedText;
  updatedDate: string;
}

export interface GlimmerEntry {
  id: string;
  region: LocalizedText;
  date: string;
  excerpt: LocalizedText;
  echoNote: LocalizedText;
}

export const SURVIVAL_GUIDES: SurvivalGuideSection[] = [
  {
    id: 'shelter-posture',
    title: {
      zh: '1. 空袭与炮击瞬间避难姿势（“两堵墙”原则）',
      en: '1. Immediate Sheltering During Shelling ("Two-Wall" Rule)',
    },
    steps: [
      {
        zh: '立即远离外墙、玻璃窗与阳台，退入建筑核心承重走廊、楼梯间或无窗浴室——确保你与外界之间至少隔着两堵墙。',
        en: 'Move away from exterior walls and glass immediately into an interior hallway, stairwell, or windowless bathroom—keep at least two solid walls between you and the outside.',
      },
      {
        zh: '伏低重心蹲下或侧卧，双手护住后颈与太阳穴，微张嘴唇以减轻冲击波造成的耳膜穿孔风险；切勿乘坐电梯。',
        en: 'Drop low, cover your neck and temples with your arms, and keep your mouth slightly open to equalize blast pressure. Never use elevators.',
      },
      {
        zh: '第一轮爆炸结束后等待至少 10 分钟再谨慎移动，警惕二次打击（Double Tap）与玻璃碎裂高空坠落。',
        en: 'Wait at least 10 minutes after an initial impact before relocating to guard against secondary strikes and falling shattered glass.',
      },
    ],
  },
  {
    id: 'water-warmth',
    title: {
      zh: '2. 断水断电应急净水、防寒与防 CO 中毒',
      en: '2. Offline Water Purification & Cold/CO Safety',
    },
    steps: [
      {
        zh: '净水三步：先用多层干净棉布或咖啡滤纸过滤泥沙；再剧烈沸腾 1–3 分钟，或按每升清水滴入 2 滴无香型家用漂白水（5–6% 次氯酸钠）静置 30 分钟。',
        en: 'Filter sediment through clean cloth first, then boil for 1–3 minutes—or add 2 drops of unscented household bleach (5–6% sodium hypochlorite) per liter and wait 30 minutes.',
      },
      {
        zh: '断暖防失温：在室内用毯子或桌椅搭设小型微气候保暖棚，地面铺硬纸板隔热；严禁在密闭室内烧炭或燃烧燃气取暖（谨防一氧化碳无声窒息）。',
        en: 'Create a small draped blanket micro-shelter and insulate floors with cardboard. Never burn charcoal or fuel indoors without active ventilation (fatal CO risk).',
      },
    ],
  },
  {
    id: 'trauma-obstetric',
    title: {
      zh: '3. 大出血止血与战区产科应急互助',
      en: '3. Severe Bleeding Control & Emergency Obstetric Aid',
    },
    steps: [
      {
        zh: '四肢喷射性大出血：立即在伤口近心端上方 5–7 厘米（避开关节）绑紧宽布带止血带或直接填塞无菌纱布持续重压 10 分钟，写明绑扎时间，不可擅自松开。',
        en: 'For arterial limb bleeding, pack firmly or apply an improvised wide-band tourniquet 5–7cm above the wound (avoiding joints), note exact application time, and hold continuous pressure.',
      },
      {
        zh: '应急分娩护婴：保持室内无风避寒，用清洁煮沸剪刀备好应急消毒包，婴儿出生后第一时间彻底擦干并紧贴母亲裸露胸腹皮肤保温（袋鼠式护理）。',
        en: 'For emergency field delivery offline: shield from drafts, dry newborn immediately, and maintain continuous skin-to-skin warmth on parent chest (Kangaroo Care) under clean blankets.',
      },
    ],
  },
  {
    id: 'mesh-comms',
    title: {
      zh: '4. 断网环境离线 Mesh 蓝牙通信（Briar / Bridgefy）',
      en: '4. Zero-Internet Mesh Messaging (Briar & Bridgefy)',
    },
    steps: [
      {
        zh: '原理：不依赖蜂窝基站，利用手机蓝牙（30–100m）或 Wi-Fi Direct 在邻近设备之间逐跳接力加密传递信息。',
        en: 'Bypasses cell towers via peer-to-peer Bluetooth (~30–100m) and Wi-Fi Direct encrypted hopping.',
      },
      {
        zh: '断网续航关键：先开启手机“飞行模式”停止蜂窝基站高频搜网耗电，再单独开启“蓝牙”，可将电池续航延长至数日。',
        en: 'Enable Airplane Mode first so the radio stops draining battery hunting dead cell towers, then turn Bluetooth back on alone.',
      },
    ],
  },
];

export const UXO_VISUAL_IDENTIFICATION: UxoHazardItem[] = [
  {
    id: 'uxo-butterfly',
    shapeKey: 'butterfly',
    name: { zh: 'PFM-1 “蝴蝶雷”（多为绿/棕塑料翼）', en: 'PFM-1 "Butterfly" Anti-Personnel Mine' },
    dimensions: { zh: '约 12 × 6 cm，双翼塑料玩具感外形，常散落草丛与废墟', en: '~12 × 6 cm, green/brown winged plastic shape in rubble/grass' },
    safetyRadiusM: 50,
    actionNote: {
      zh: '极易吸引儿童捡拾，轻触（约 5kg 压力）即引爆！切勿触碰或投石试探，至少退后 50 米并用显眼布条在远距处绕行标记。',
      en: 'Extremely hazardous to children; detonates under tiny pressure (~5kg). Never touch or throw stones; retreat 50m+ and mark from afar.',
    },
  },
  {
    id: 'uxo-bomblet',
    shapeKey: 'bomblet',
    name: { zh: '未爆集束弹药子母弹（金属球/柱体配尼龙飘带）', en: 'Cluster Submunition / Bomblet' },
    dimensions: { zh: '约罐头/网球大小，金属筒或球体带白色/橙色织物尾带', en: 'Soda-can or tennis-ball sized metal cylinder/sphere with fabric ribbon' },
    safetyRadiusM: 120,
    actionNote: {
      zh: '击发机构常处于极不稳定半击发状态，地面震动或日晒温差亦可能延迟引爆。保持 120 米安全距离并警示邻近行人绕道。',
      en: 'Unstable fuzes can detonate hours later from vibration or heat. Clear 120m+ perimeter and warn passing civilians.',
    },
  },
  {
    id: 'uxo-mortar',
    shapeKey: 'mortar_tail',
    name: { zh: '半埋尾翼迫击炮/火箭弹残留弹体', en: 'Half-Buried Finned Mortar / Rocket Shell' },
    dimensions: { zh: '可见金属辐射状尾翼或歪斜鼻锥露出泥土/柏油路面', en: 'Exposed metallic tail fins or slanted nose cone in asphalt/soil' },
    safetyRadiusM: 150,
    actionNote: {
      zh: '即使弹体严重变形也仍含高爆炸药或白磷残余。切勿踩踏周边松软土坑，切勿用手机闪光灯或明火近距拍摄。',
      en: 'Deformed casings remain live high-explosive or incendiary hazards. Keep away from disturbed earth and retreat 150m+.',
    },
  },
  {
    id: 'uxo-tripwire',
    shapeKey: 'tripwire',
    name: { zh: '伴随细丝/门窗绊发装置与反步兵雷桩', en: 'Tripwire & Stake Fragmentation Hazard' },
    dimensions: { zh: '草木或废墟门框间横拉反光/暗色细金属线、钓鱼线或金属桩', en: 'Thin wire/fishing line stretched across doorways, stairwells or brush' },
    safetyRadiusM: 80,
    actionNote: {
      zh: '绝不剪断或跨越拉紧的细线！若发现可能踏入雷区，立刻原地静止，严格沿来时清晰足印原路小心倒退。',
      en: 'Never cut or pull taut wires! If trapped in suspected mine area, freeze immediately and carefully retrace your own footprints.',
    },
  },
];

export const GO_BAG_ITEMS: GoBagItem[] = [
  { id: 'gb-water', category: 'water', label: { zh: '每人 3 天饮用水 + 净水氯片 / 滤水吸管', en: '3-day drinking water + purification tablets' } },
  { id: 'gb-food', category: 'water', label: { zh: '免煮高热量口粮（压缩饼干、花生酱、婴儿米粉）', en: 'No-cook high-calorie rations & infant food' } },
  { id: 'gb-docs', category: 'docs', label: { zh: '防水袋密封证件（护照/出生证明/血型卡 + 纸质联系人清单）', en: 'Waterproof pouch with IDs, blood type & written contacts' } },
  { id: 'gb-cash', category: 'docs', label: { zh: '小额现钞（断网断电时移动支付将完全失效）', en: 'Small-denomination cash (digital pay fails offline)' } },
  { id: 'gb-med', category: 'medical', label: { zh: '14 天慢性病急救药（胰岛素/降压药）+ 止血绷带/碘伏/ORS口服补液盐', en: '14-day chronic meds (insulin) + trauma gauze & ORS packets' } },
  { id: 'gb-mask', category: 'medical', label: { zh: 'N95 防尘口罩（防范废墟粉尘）+ 求生哨 + 保温铝箔毯', en: 'N95 dust masks + emergency whistle + mylar thermal blanket' } },
  { id: 'gb-power', category: 'comms', label: { zh: '满电充电宝 / 手摇发电手电 / 备用实体指针手表', en: 'Charged power bank / hand-crank flashlight / analog watch' } },
  { id: 'gb-radio', category: 'comms', label: { zh: '电池供电 AM/FM 短波收音机（断网后唯一广播接收通道）', en: 'Battery AM/FM shortwave radio for emergency broadcasts' } },
];

export const MULTILINGUAL_PHRASE_CARDS: MultilingualPhraseCard[] = [
  {
    id: 'phr-medical',
    situation: { zh: '紧急医疗求助', en: 'Urgent Medical Help' },
    zh: '请帮帮我们，这里有受伤平民 / 儿童需要医生！',
    en: 'Please help us, injured civilians / children need a doctor!',
    ar: 'النجدة! يوجد مدنيون وأطفال مصابون بحاجة لطبيب فوراً.',
    uk: 'Допоможіть! Тут поранені цивільні та діти, потрібен лікар!',
    my: 'ကူညီပါဦး၊ ဒဏ်ရာရ အရပ်သားနှင့် ကလေးများ ဆရာဝန် အရေးပေါ် လိုအပ်နေပါသည်။',
  },
  {
    id: 'phr-water',
    situation: { zh: '寻找清洁饮水与避难所', en: 'Clean Water & Shelter' },
    zh: '请问哪里有安全的饮用水、面包或防空避难所？',
    en: 'Where can we find safe drinking water, bread, or shelter?',
    ar: 'أين يمكننا العثور على مياه صالحة للشرب أو ملجأ آمن؟',
    uk: 'Де можна знайти чисту питну воду, їжу або безпечне укриття?',
    my: 'သန့်ရှင်းသော သောက်ရေ၊ အစားအစာနှင့် ဘေးကင်းရာ ခိုလှုံရာနေရာ ဘယ်မှာရှိပါသလဲ။',
  },
  {
    id: 'phr-civilian',
    situation: { zh: '声明平民身份与停火通行', en: 'Civilian Status & Safe Passage' },
    zh: '我们是手无寸铁的平民与家人，请求安全通行。',
    en: 'We are unarmed civilians and families requesting safe passage.',
    ar: 'نحن مدنيون عُزّل وعائلات، نطلب ممراً آمناً للمرور.',
    uk: 'Ми беззбройні цивільні з родинами, просимо безпечного проходу.',
    my: 'ကျွန်ုပ်တို့သည် လက်နက်မဲ့ အရပ်သား မိသားစုများ ဖြစ်ပါသည်၊ ဘေးကင်းစွာ ဖြတ်သန်းခွင့်ပြုပါ။',
  },
  {
    id: 'phr-uxo',
    situation: { zh: '未爆弹（UXO）警戒提醒', en: 'Unexploded Ordnance Warning' },
    zh: '危险！前方发现未爆弹药或地雷，请勿触碰并立即远离！',
    en: 'Danger! Unexploded ordnance / landmine ahead. Do not touch, step back!',
    ar: 'خطر! ذخائر غير منفجرة أمامكم، لا تلمسوها وابتعدوا فوراً!',
    uk: 'Небезпека! Нерозірваний боєприпас або міна — не торкайтесь, відійдіть!',
    my: 'အန္တရာယ်! မပေါက်ကွဲသေးသော ဗုံးသီး/မြေမြှုပ်မိုင်း ရှိသည်၊ မထိပါနှင့် ချက်ချင်း ဝေးဝေးရှောင်ပါ။',
  },
];

export const ICRC_FAMILY_LINKS_URL = 'https://familylinks.icrc.org';

/** 严格脱敏的示范寻亲索引（仅用于展示架构，非真实个人隐私数据） */
export const FAMILY_LINKS_DEMO_RECORDS: FamilyLinkDemoRecord[] = [
  {
    id: 'fl-demo-1',
    referenceCode: 'DEMO-RFL-SDN-0412',
    lastKnownArea: { zh: '苏丹喀土穆—阿特巴拉疏散线（示范条目）', en: 'Khartoum–Atbara Route, Sudan (Demo Entry)' },
    ageBracket: '65+ / M',
    statusTag: { zh: '已抵达阿德雷临时站（示范）', en: 'Arrived at Adré Hub (Demo)' },
    updatedDate: '2026-11-29',
  },
  {
    id: 'fl-demo-2',
    referenceCode: 'DEMO-RFL-UKR-1184',
    lastKnownArea: { zh: '乌克兰哈尔科夫东区车站（示范条目）', en: 'Eastern Kharkiv Rail Depot (Demo Entry)' },
    ageBracket: '10–14 / F',
    statusTag: { zh: '随校方转移至第聂伯罗安全点（示范）', en: 'Relocated to Dnipro Shelter (Demo)' },
    updatedDate: '2026-11-28',
  },
  {
    id: 'fl-demo-3',
    referenceCode: 'DEMO-RFL-MMR-0793',
    lastKnownArea: { zh: '缅甸实皆省中部渡口（示范条目）', en: 'Central Sagaing Ferry Crossing (Demo Entry)' },
    ageBracket: '30–35 / F',
    statusTag: { zh: '待通过卫星寻亲登记核对（示范）', en: 'Pending RFL Satellite Match (Demo)' },
    updatedDate: '2026-11-21',
  },
];

export const GLIMMER_AND_POSTWAR_ECHOES: GlimmerEntry[] = [
  {
    id: 'glm-1',
    region: { zh: '苏丹恩图曼社区厨房', en: 'Omdurman Neighborhood Kitchen' },
    date: '2026-11-25',
    excerpt: {
      zh: '“停电第 18 天，街区面包师和大学生一起拆下坏掉的旧冰箱做隔热箱，每天清晨依然烤出 400 张免费高粱饼。”',
      en: '"Day 18 of blackout: bakers and students repurposed broken fridge shells as thermal boxes and still baked 400 free sorghum flatbreads at dawn."',
    },
    echoNote: {
      zh: '微光互助：草根社区在极端匮乏中的自组织生存网络。',
      en: 'Glimmer: Grassroots civilian mutual aid holding communities together.',
    },
  },
  {
    id: 'glm-2',
    region: { zh: '波黑 / 黎巴嫩 / 柬埔寨战后排雷回响', en: 'Post-War Echoes: UXO & Minefield Clearance' },
    date: '2026-11-10',
    excerpt: {
      zh: '“停火签字之后，战争并没有结束。每平方公里的未爆子母弹需要排雷队耗时数年俯身清理，才能让孩子重新赤脚踩进田野。”',
      en: '"A ceasefire never ends a war overnight. Every square kilometer of unexploded cluster munitions takes deminers years of painstaking labor before children can walk fields again."',
    },
    echoNote: {
      zh: '战后回响提醒：重建水网、排雷与创伤心理康复往往需要跨越整整一代人。',
      en: 'Post-War Echo: Mine clearance, water restoration, and trauma healing span generations.',
    },
  },
];
