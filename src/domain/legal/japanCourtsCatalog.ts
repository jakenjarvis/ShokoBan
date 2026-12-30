/**
 * 全国裁判所法定マスターデータ（D-22 Rev.2）
 *
 * 下級裁判所の設立及び管轄区域に関する法律・地方裁判所及び家庭裁判所支部設置規則・
 * 高等裁判所支部設置規則に基づく全国705庁カタログ：
 * - 簡易裁判所 (summary): 438庁
 * - 地方裁判所本庁 (district-main): 50庁（北海道4庁＋他46都道府県各1庁）
 * - 地方裁判所支部 (district-branch): 203庁
 * - 高等裁判所本庁・支部 (high): 14庁（本庁8庁＋支部6庁；知財高裁は東京高裁特別支部のため二重計上しない）
 * - 合計: 705庁 / 全47都道府県（JIS X 0401順）/ 8高裁管内
 */
import type {
  CourtPreset,
  HighCourtJurisdictionRegion,
  JapaneseCourtKind,
} from './disputeProcedureGuideEngine.contract';

export const OFFICIAL_COURT_LOOKUP_URL = 'https://www.courts.go.jp/saiban/kankatu/index.html';

export const JIS_PREFECTURES: readonly string[] = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
];

const PREF_RANK: ReadonlyMap<string, number> = new Map(
  JIS_PREFECTURES.map((pref, idx) => [pref, idx]),
);

const HIGH_COURT_BY_PREFECTURE: Readonly<Record<string, HighCourtJurisdictionRegion>> = {
  北海道: '札幌',
  青森県: '仙台',
  岩手県: '仙台',
  宮城県: '仙台',
  秋田県: '仙台',
  山形県: '仙台',
  福島県: '仙台',
  茨城県: '東京',
  栃木県: '東京',
  群馬県: '東京',
  埼玉県: '東京',
  千葉県: '東京',
  東京都: '東京',
  神奈川県: '東京',
  新潟県: '東京',
  富山県: '名古屋',
  石川県: '名古屋',
  福井県: '名古屋',
  山梨県: '東京',
  長野県: '東京',
  岐阜県: '名古屋',
  静岡県: '東京',
  愛知県: '名古屋',
  三重県: '名古屋',
  滋賀県: '大阪',
  京都府: '大阪',
  大阪府: '大阪',
  兵庫県: '大阪',
  奈良県: '大阪',
  和歌山県: '大阪',
  鳥取県: '広島',
  島根県: '広島',
  岡山県: '広島',
  広島県: '広島',
  山口県: '広島',
  徳島県: '高松',
  香川県: '高松',
  愛媛県: '高松',
  高知県: '高松',
  福岡県: '福岡',
  佐賀県: '福岡',
  長崎県: '福岡',
  熊本県: '福岡',
  大分県: '福岡',
  宮崎県: '福岡',
  鹿児島県: '福岡',
  沖縄県: '福岡',
};

const KIND_SORT_RANK: Readonly<Record<JapaneseCourtKind, number>> = {
  high: 0,
  'district-main': 1,
  'district-branch': 2,
  summary: 3,
};

const DEFAULT_POSTAGE_YEN_BY_KIND: Readonly<Record<JapaneseCourtKind, number>> = {
  high: 6000,
  'district-main': 6000,
  'district-branch': 6000,
  summary: 6000,
};

function makePreset(
  name: string,
  kind: JapaneseCourtKind,
  prefecture: string,
  extraKeywords: readonly string[] = [],
  postageOverrideYen?: number,
): CourtPreset {
  const highCourtRegion = HIGH_COURT_BY_PREFECTURE[prefecture];
  if (!highCourtRegion) {
    throw new Error(`Unknown prefecture in court catalog: ${prefecture}`);
  }
  const baseKeyword = name.replace(/高等裁判所.*$|地方裁判所.*$|簡易裁判所$/, '').trim();
  const branchKeyword = name.includes('支部')
    ? name
        .replace(/^.*裁判所/, '')
        .replace(/支部$/, '')
        .trim()
    : '';
  const keywords = new Set<string>();
  if (baseKeyword.length > 0) keywords.add(baseKeyword);
  if (branchKeyword.length > 0) keywords.add(branchKeyword);
  for (const kw of extraKeywords) {
    if (kw.trim().length > 0) keywords.add(kw.trim());
  }
  if (keywords.size === 0) keywords.add(prefecture);

  const defaultPostage =
    prefecture === '東京都' && kind === 'summary' ? 6400 : DEFAULT_POSTAGE_YEN_BY_KIND[kind];

  return {
    name,
    kind,
    prefecture,
    highCourtRegion,
    municipalityKeywords: Array.from(keywords),
    postageHintYen: postageOverrideYen ?? defaultPostage,
    officialLookupUrl: OFFICIAL_COURT_LOOKUP_URL,
  };
}

/** 高等裁判所（本庁8庁＋支部6庁＝14庁） */
const HIGH_COURTS: readonly CourtPreset[] = [
  makePreset('札幌高等裁判所', 'high', '北海道', ['札幌市', '北海道']),
  makePreset('仙台高等裁判所', 'high', '宮城県', ['仙台市', '宮城県']),
  makePreset('仙台高等裁判所秋田支部', 'high', '秋田県', ['秋田市', '秋田県', '秋田支部']),
  makePreset('東京高等裁判所', 'high', '東京都', ['千代田区', '東京', '東京都']),
  makePreset('名古屋高等裁判所', 'high', '愛知県', ['名古屋市', '愛知県']),
  makePreset('名古屋高等裁判所金沢支部', 'high', '石川県', ['金沢市', '石川県', '金沢支部']),
  makePreset('大阪高等裁判所', 'high', '大阪府', ['大阪市', '大阪府']),
  makePreset('広島高等裁判所', 'high', '広島県', ['広島市', '広島県']),
  makePreset('広島高等裁判所岡山支部', 'high', '岡山県', ['岡山市', '岡山県', '岡山支部']),
  makePreset('広島高等裁判所松江支部', 'high', '島根県', ['松江市', '島根県', '松江支部']),
  makePreset('高松高等裁判所', 'high', '香川県', ['高松市', '香川県']),
  makePreset('福岡高等裁判所', 'high', '福岡県', ['福岡市', '福岡県']),
  makePreset('福岡高等裁判所宮崎支部', 'high', '宮崎県', ['宮崎市', '宮崎県', '宮崎支部']),
  makePreset('福岡高等裁判所那覇支部', 'high', '沖縄県', ['那覇市', '沖縄県', '那覇支部']),
];

interface DistrictEntry {
  readonly main: string;
  readonly prefecture: string;
  readonly branches: readonly string[];
}

/** 地方裁判所本庁50庁（北海道4庁＋他46都道府県各1庁）および支部203庁 */
const DISTRICT_COURT_SPECS: readonly DistrictEntry[] = [
  // 01 北海道 (4本庁 + 16支部)
  {
    main: '札幌',
    prefecture: '北海道',
    branches: ['岩見沢', '滝川', '室蘭', '苫小牧', '浦河', '小樽', '岩内'],
  },
  { main: '函館', prefecture: '北海道', branches: ['江差'] },
  { main: '旭川', prefecture: '北海道', branches: ['名寄', '紋別', '留萌', '稚内'] },
  { main: '釧路', prefecture: '北海道', branches: ['帯広', '網走', '北見', '根室'] },
  // 02〜07 東北
  { main: '青森', prefecture: '青森県', branches: ['弘前', '八戸', '五所川原', '十和田'] },
  {
    main: '盛岡',
    prefecture: '岩手県',
    branches: ['花巻', '二戸', '遠野', '宮古', '一関', '水沢'],
  },
  { main: '仙台', prefecture: '宮城県', branches: ['大河原', '古川', '石巻', '登米', '気仙沼'] },
  { main: '秋田', prefecture: '秋田県', branches: ['能代', '本荘', '大館', '横手', '大曲'] },
  { main: '山形', prefecture: '山形県', branches: ['新庄', '米沢', '鶴岡', '酒田'] },
  { main: '福島', prefecture: '福島県', branches: ['相馬', '郡山', '白河', '会津若松', 'いわき'] },
  // 08〜14 関東
  { main: '水戸', prefecture: '茨城県', branches: ['日立', '土浦', '龍ケ崎', '麻生', '下妻'] },
  { main: '宇都宮', prefecture: '栃木県', branches: ['真岡', '大田原', '栃木', '足利'] },
  { main: '前橋', prefecture: '群馬県', branches: ['高崎', '桐生', '太田', '沼田'] },
  { main: 'さいたま', prefecture: '埼玉県', branches: ['越谷', '川越', '熊谷', '秩父'] },
  {
    main: '千葉',
    prefecture: '千葉県',
    branches: ['佐倉', '一宮', '松戸', '木更津', '館山', '八日市場', '佐原'],
  },
  { main: '東京', prefecture: '東京都', branches: ['立川'] },
  { main: '横浜', prefecture: '神奈川県', branches: ['川崎', '相模原', '横須賀', '小田原'] },
  // 15〜24 中部
  { main: '新潟', prefecture: '新潟県', branches: ['三条', '新発田', '長岡', '高田', '佐渡'] },
  { main: '富山', prefecture: '富山県', branches: ['魚津', '高岡'] },
  { main: '金沢', prefecture: '石川県', branches: ['小松', '七尾', '輪島'] },
  { main: '福井', prefecture: '福井県', branches: ['武生', '敦賀'] },
  { main: '甲府', prefecture: '山梨県', branches: ['都留'] },
  {
    main: '長野',
    prefecture: '長野県',
    branches: ['上田', '佐久', '松本', '諏訪', '飯田', '伊那'],
  },
  { main: '岐阜', prefecture: '岐阜県', branches: ['大垣', '多治見', '御嵩', '高山'] },
  { main: '静岡', prefecture: '静岡県', branches: ['沼津', '富士', '浜松', '掛川', '下田'] },
  { main: '名古屋', prefecture: '愛知県', branches: ['一宮', '半田', '岡崎', '豊橋'] },
  { main: '津', prefecture: '三重県', branches: ['松阪', '伊賀', '四日市', '伊勢', '熊野'] },
  // 25〜30 近畿
  { main: '大津', prefecture: '滋賀県', branches: ['彦根', '長浜'] },
  { main: '京都', prefecture: '京都府', branches: ['園部', '宮津', '舞鶴', '福知山'] },
  { main: '大阪', prefecture: '大阪府', branches: ['堺', '岸和田'] },
  {
    main: '神戸',
    prefecture: '兵庫県',
    branches: ['伊丹', '尼崎', '明石', '柏原', '姫路', '社', '龍野', '豊岡', '洲本'],
  },
  { main: '奈良', prefecture: '奈良県', branches: ['葛城', '五條'] },
  { main: '和歌山', prefecture: '和歌山県', branches: ['田辺', '御坊', '新宮'] },
  // 31〜35 中国
  { main: '鳥取', prefecture: '鳥取県', branches: ['倉吉', '米子'] },
  { main: '松江', prefecture: '島根県', branches: ['出雲', '浜田', '益田', '西郷'] },
  { main: '岡山', prefecture: '岡山県', branches: ['倉敷', '新見', '津山'] },
  { main: '広島', prefecture: '広島県', branches: ['呉', '尾道', '福山', '三次'] },
  { main: '山口', prefecture: '山口県', branches: ['周南', '萩', '岩国', '下関', '宇部'] },
  // 36〜39 四国
  { main: '徳島', prefecture: '徳島県', branches: ['阿南', '美馬'] },
  { main: '高松', prefecture: '香川県', branches: ['丸亀', '観音寺'] },
  { main: '松山', prefecture: '愛媛県', branches: ['大洲', '西条', '今治', '宇和島'] },
  { main: '高知', prefecture: '高知県', branches: ['須崎', '安芸', '中村'] },
  // 40〜47 九州・沖縄
  {
    main: '福岡',
    prefecture: '福岡県',
    branches: ['飯塚', '直方', '久留米', '柳川', '大牟田', '八女', '小倉', '行橋', '田川'],
  },
  { main: '佐賀', prefecture: '佐賀県', branches: ['武雄', '唐津'] },
  {
    main: '長崎',
    prefecture: '長崎県',
    branches: ['大村', '島原', '佐世保', '平戸', '壱岐', '五島', '厳原'],
  },
  {
    main: '熊本',
    prefecture: '熊本県',
    branches: ['玉名', '山鹿', '阿蘇', '八代', '人吉', '天草'],
  },
  { main: '大分', prefecture: '大分県', branches: ['杵築', '佐伯', '竹田', '中津', '日田'] },
  { main: '宮崎', prefecture: '宮崎県', branches: ['日南', '都城', '延岡'] },
  { main: '鹿児島', prefecture: '鹿児島県', branches: ['名瀬', '加治木', '知覧', '川内', '鹿屋'] },
  { main: '那覇', prefecture: '沖縄県', branches: ['沖縄', '名護', '平良', '石垣'] },
];

const EXTRA_KEYWORDS_BY_DISTRICT_BRANCH: Readonly<Record<string, readonly string[]>> = {
  津地方裁判所伊賀支部: ['上野', '伊賀市'],
  千葉地方裁判所一宮支部: ['千葉一宮', '長生郡一宮町'],
};

const EXTRA_KEYWORDS_BY_SUMMARY_COURT: Readonly<Record<string, readonly string[]>> = {
  札幌簡易裁判所: [
    '札幌市',
    '中央区',
    '北区',
    '東区',
    '白石区',
    '豊平区',
    '江別市',
    '千歳市',
    '恵庭市',
  ],
  仙台簡易裁判所: ['仙台市', '青葉区', '宮城野区', '若林区', '太白区', '泉区', '名取市', '塩竈市'],
  さいたま簡易裁判所: [
    'さいたま市',
    '浦和区',
    '大宮区',
    '中央区',
    '南区',
    '川口市',
    '蕨市',
    '戸田市',
  ],
  千葉簡易裁判所: ['千葉市', '中央区', '花見川区', '稲毛区', '若葉区', '緑区', '美浜区', '市原市'],
  東京簡易裁判所: [
    '東京',
    '千代田区',
    '中央区',
    '港区',
    '新宿区',
    '文京区',
    '台東区',
    '墨田区',
    '江東区',
    '品川区',
    '目黒区',
    '大田区',
    '世田谷区',
    '渋谷区',
    '中野区',
    '杉並区',
    '豊島区',
    '北区',
    '荒川区',
    '板橋区',
    '練馬区',
    '足立区',
    '葛飾区',
    '江戸川区',
  ],
  立川簡易裁判所: [
    '立川市',
    '昭島市',
    '国分寺市',
    '国立市',
    '東大和市',
    '武蔵村山市',
    '府中市',
    '調布市',
  ],
  八王子簡易裁判所: ['八王子市', '日野市', '多摩市', '稲城市'],
  横浜簡易裁判所: ['横浜市', '中区', '西区', '南区', '港北区', '青葉区', '都筑区', '戸塚区'],
  川崎簡易裁判所: ['川崎市', '川崎区', '幸区', '中原区', '高津区', '多摩区', '宮前区', '麻生区'],
  相模原簡易裁判所: ['相模原市', '緑区', '中央区', '南区'],
  名古屋簡易裁判所: [
    '名古屋市',
    '中区',
    '中村区',
    '東区',
    '千種区',
    '北区',
    '西区',
    '昭和区',
    '名東区',
  ],
  京都簡易裁判所: ['京都市', '中京区', '下京区', '左京区', '右京区', '上京区', '伏見区', '宇治市'],
  大阪簡易裁判所: [
    '大阪市',
    '北区',
    '中央区',
    '西区',
    '天王寺区',
    '浪速区',
    '淀川区',
    '福島区',
    '阿倍野区',
  ],
  堺簡易裁判所: ['堺市', '堺区', '中区', '東区', '西区', '南区', '北区', '美原区', '高石市'],
  神戸簡易裁判所: ['神戸市', '中央区', '灘区', '東灘区', '兵庫区', '長田区', '須磨区', '垂水区'],
  広島簡易裁判所: [
    '広島市',
    '中区',
    '東区',
    '南区',
    '西区',
    '安佐南区',
    '安佐北区',
    '安芸区',
    '佐伯区',
  ],
  福岡簡易裁判所: [
    '福岡市',
    '中央区',
    '博多区',
    '東区',
    '南区',
    '西区',
    '城南区',
    '早良区',
    '春日市',
  ],
  小倉簡易裁判所: ['北九州市', '小倉北区', '小倉南区', '門司区', '戸畑区', '八幡東区', '八幡西区'],
  那覇簡易裁判所: ['那覇市', '浦添市', '豊見城市', '糸満市', '南城市'],
};

/** 簡易裁判所（全国438庁：旧字・通称・同名回避検索キーワード） */
const EXTRA_KEYWORDS_DISAMBIGUATED: Readonly<Record<string, readonly string[]>> = {
  福島富岡簡易裁判所: ['富岡', '富岡簡易裁判所', '双葉郡富岡町'],
  群馬富岡簡易裁判所: ['富岡', '富岡簡易裁判所', '富岡市'],
  佐野簡易裁判所: ['泉佐野', '泉佐野市', '大阪佐野', '佐野市'],
  千葉一宮簡易裁判所: ['一宮', '千葉一宮', '長生郡一宮町'],
  一宮簡易裁判所: ['一宮', '一宮市'],
  大阪池田簡易裁判所: ['池田', '池田市'],
  徳島池田簡易裁判所: ['池田', '三好市', '三好郡池田町'],
  府中簡易裁判所: ['府中市', '広島県府中市'],
  南魚沼簡易裁判所: ['六日町', '南魚沼市'],
  伊賀簡易裁判所: ['上野', '伊賀市'],
  郡上簡易裁判所: ['八幡', '郡上市'],
  保土ケ谷簡易裁判所: ['保土ヶ谷', '横浜市保土ケ谷区'],
  木曽福島簡易裁判所: ['木曾福島', '木曽町'],
  亀岡簡易裁判所: ['龜岡', '亀岡市'],
  丸亀簡易裁判所: ['丸龜', '丸亀市'],
  鰺ヶ沢簡易裁判所: ['鰺ケ沢', '鯵ヶ沢', '鯵ケ沢'],
};

/** 簡易裁判所（全国438庁：下級裁判所の設立及び管轄区域に関する法律 別表第四表・第五表準拠） */
const SUMMARY_COURT_NAMES_BY_PREFECTURE: Readonly<Record<string, readonly string[]>> = {
  北海道: [
    '札幌',
    '岩見沢',
    '夕張',
    '滝川',
    '室蘭',
    '伊達',
    '苫小牧',
    '浦河',
    '静内',
    '小樽',
    '岩内',
    '函館',
    '松前',
    '八雲',
    '江差',
    '寿都',
    '旭川',
    '深川',
    '富良野',
    '名寄',
    '紋別',
    '中頓別',
    '留萌',
    '稚内',
    '天塩',
    '釧路',
    '帯広',
    '本別',
    '網走',
    '北見',
    '遠軽',
    '根室',
    '標津',
  ],
  青森県: ['青森', 'むつ', '野辺地', '五所川原', '弘前', '鰺ヶ沢', '八戸', '十和田'],
  岩手県: ['盛岡', '花巻', '二戸', '久慈', '遠野', '釜石', '大船渡', '宮古', '一関', '水沢'],
  宮城県: ['仙台', '大河原', '古川', '築館', '石巻', '登米', '気仙沼'],
  秋田県: ['秋田', '男鹿', '能代', '本荘', '大館', '鹿角', '横手', '湯沢', '大曲', '角館'],
  山形県: ['山形', '新庄', '米沢', '赤湯', '長井', '鶴岡', '酒田'],
  福島県: ['福島', '郡山', '白河', '棚倉', '会津若松', '田島', 'いわき', '福島富岡', '相馬'],
  茨城県: [
    '水戸',
    '笠間',
    '日立',
    '常陸太田',
    '土浦',
    '石岡',
    '龍ケ崎',
    '取手',
    '麻生',
    '下妻',
    '下館',
    '古河',
  ],
  栃木県: ['宇都宮', '真岡', '大田原', '栃木', '小山', '足利'],
  群馬県: ['前橋', '高崎', '太田', '館林', '伊勢崎', '桐生', '沼田', '中之条', '藤岡', '群馬富岡'],
  埼玉県: [
    'さいたま',
    '川口',
    '大宮',
    '久喜',
    '越谷',
    '川越',
    '飯能',
    '所沢',
    '熊谷',
    '本庄',
    '秩父',
  ],
  千葉県: [
    '千葉',
    '佐倉',
    '千葉一宮',
    '松戸',
    '市川',
    '木更津',
    '館山',
    '銚子',
    '東金',
    '八日市場',
    '佐原',
  ],
  東京都: ['東京', '八丈島', '伊豆大島', '新島', '八王子', '立川', '武蔵野', '青梅', '町田'],
  神奈川県: [
    '横浜',
    '神奈川',
    '保土ケ谷',
    '川崎',
    '鎌倉',
    '藤沢',
    '相模原',
    '横須賀',
    '平塚',
    '小田原',
    '厚木',
  ],
  新潟県: [
    '新潟',
    '新津',
    '三条',
    '新発田',
    '村上',
    '長岡',
    '十日町',
    '柏崎',
    '南魚沼',
    '高田',
    '糸魚川',
    '佐渡',
  ],
  富山県: ['富山', '魚津', '高岡', '砺波'],
  石川県: ['金沢', '小松', '七尾', '輪島', '珠洲'],
  福井県: ['福井', '武生', '大野', '敦賀', '小浜'],
  山梨県: ['甲府', '鰍沢', '都留', '富士吉田'],
  長野県: [
    '長野',
    '飯山',
    '上田',
    '佐久',
    '松本',
    '木曽福島',
    '大町',
    '諏訪',
    '岡谷',
    '飯田',
    '伊那',
  ],
  岐阜県: ['岐阜', '郡上', '大垣', '御嵩', '多治見', '中津川', '高山'],
  静岡県: ['静岡', '清水', '熱海', '三島', '沼津', '下田', '富士', '島田', '掛川', '浜松'],
  愛知県: [
    '名古屋',
    '春日井',
    '瀬戸',
    '津島',
    '一宮',
    '犬山',
    '半田',
    '岡崎',
    '安城',
    '豊田',
    '豊橋',
    '新城',
  ],
  三重県: ['津', '鈴鹿', '松阪', '伊賀', '四日市', '桑名', '伊勢', '熊野', '尾鷲'],
  滋賀県: ['大津', '高島', '甲賀', '彦根', '東近江', '長浜'],
  京都府: [
    '京都',
    '伏見',
    '右京',
    '向日町',
    '木津',
    '宇治',
    '園部',
    '亀岡',
    '宮津',
    '京丹後',
    '舞鶴',
    '福知山',
  ],
  大阪府: [
    '大阪',
    '大阪池田',
    '豊中',
    '吹田',
    '茨木',
    '東大阪',
    '枚方',
    '堺',
    '富田林',
    '羽曳野',
    '岸和田',
    '佐野',
  ],
  兵庫県: [
    '神戸',
    '西宮',
    '伊丹',
    '尼崎',
    '明石',
    '篠山',
    '柏原',
    '姫路',
    '加古川',
    '社',
    '龍野',
    '豊岡',
    '浜坂',
    '洲本',
  ],
  奈良県: ['奈良', '葛城', '宇陀', '五條', '吉野'],
  和歌山県: ['和歌山', '湯浅', '妙寺', '橋本', '田辺', '串本', '御坊', '新宮'],
  鳥取県: ['鳥取', '倉吉', '米子'],
  島根県: ['松江', '雲南', '出雲', '浜田', '益田', '川本', '西郷'],
  岡山県: ['岡山', '玉野', '児島', '玉島', '倉敷', '笠岡', '高梁', '新見', '津山', '勝山'],
  広島県: ['広島', '東広島', '可部', '大竹', '呉', '竹原', '尾道', '福山', '府中', '三次', '庄原'],
  山口県: ['山口', '防府', '周南', '萩', '長門', '岩国', '柳井', '下関', '船木', '宇部'],
  徳島県: ['徳島', '鳴門', '阿南', '牟岐', '美馬', '徳島池田', '吉野川'],
  香川県: ['高松', '土庄', '丸亀', '善通寺', '観音寺'],
  愛媛県: ['松山', '大洲', '八幡浜', '西条', '新居浜', '四国中央', '今治', '宇和島', '愛南'],
  高知県: ['高知', '須崎', '安芸', '中村'],
  福岡県: [
    '福岡',
    '宗像',
    '甘木',
    '飯塚',
    '直方',
    '小倉',
    '折尾',
    '久留米',
    'うきは',
    '柳川',
    '大牟田',
    '八女',
    '行橋',
    '田川',
  ],
  佐賀県: ['佐賀', '鳥栖', '武雄', '鹿島', '伊万里', '唐津'],
  長崎県: [
    '長崎',
    '大村',
    '諫早',
    '島原',
    '佐世保',
    '平戸',
    '壱岐',
    '五島',
    '新上五島',
    '厳原',
    '上県',
  ],
  熊本県: [
    '熊本',
    '宇城',
    '荒尾',
    '玉名',
    '山鹿',
    '阿蘇',
    '高森',
    '御船',
    '八代',
    '水俣',
    '人吉',
    '天草',
    '牛深',
  ],
  大分県: ['大分', '別府', '杵築', '中津', '豊後高田', '日田', '竹田', '佐伯', '臼杵'],
  宮崎県: ['宮崎', '西都', '日南', '都城', '小林', '延岡', '日向', '高千穂'],
  鹿児島県: [
    '鹿児島',
    '伊集院',
    '種子島',
    '屋久島',
    '名瀬',
    '徳之島',
    '加治木',
    '大口',
    '大隅',
    '知覧',
    '加世田',
    '指宿',
    '川内',
    '出水',
    '甑島',
    '鹿屋',
  ],
  沖縄県: ['那覇', '沖縄', '名護', '平良', '石垣'],
};

const COURT_LIST_INTERNAL: CourtPreset[] = [];

// 1. 高等裁判所 (14)
for (const hc of HIGH_COURTS) {
  COURT_LIST_INTERNAL.push(hc);
}

// 2. 地方裁判所本庁 (50) & 支部 (203)
for (const spec of DISTRICT_COURT_SPECS) {
  COURT_LIST_INTERNAL.push(
    makePreset(`${spec.main}地方裁判所`, 'district-main', spec.prefecture, [
      spec.main,
      `${spec.main}市`,
    ]),
  );
  for (const branch of spec.branches) {
    const branchCourtName = `${spec.main}地方裁判所${branch}支部`;
    COURT_LIST_INTERNAL.push(
      makePreset(branchCourtName, 'district-branch', spec.prefecture, [
        spec.main,
        branch,
        `${branch}支部`,
        ...(EXTRA_KEYWORDS_BY_DISTRICT_BRANCH[branchCourtName] ?? []),
      ]),
    );
  }
}

// 3. 簡易裁判所 (438)
for (const [prefecture, names] of Object.entries(SUMMARY_COURT_NAMES_BY_PREFECTURE)) {
  for (const rawName of names) {
    const courtName = rawName.endsWith('簡易裁判所') ? rawName : `${rawName}簡易裁判所`;
    const extraKw = [
      ...(EXTRA_KEYWORDS_BY_SUMMARY_COURT[courtName] ?? []),
      ...(EXTRA_KEYWORDS_DISAMBIGUATED[courtName] ?? []),
    ];
    COURT_LIST_INTERNAL.push(makePreset(courtName, 'summary', prefecture, extraKw));
  }
}

// Stable sort: JIS prefecture -> kind (high > district-main > district-branch > summary) -> statutory insertion order
export const JAPAN_COURTS_CATALOG: readonly CourtPreset[] = COURT_LIST_INTERNAL.map(
  (court, index) => ({ court, index }),
)
  .sort((a, b) => {
    const prefDiff =
      (PREF_RANK.get(a.court.prefecture) ?? 99) - (PREF_RANK.get(b.court.prefecture) ?? 99);
    if (prefDiff !== 0) return prefDiff;
    const kindDiff = KIND_SORT_RANK[a.court.kind] - KIND_SORT_RANK[b.court.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.index - b.index;
  })
  .map((entry) => entry.court);
