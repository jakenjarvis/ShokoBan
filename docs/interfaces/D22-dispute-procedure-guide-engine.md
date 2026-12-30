# IF定義書: D-22 DisputeProcedureGuideEngine (Rev.4)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-22`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-legal`
- **目標契約ファイル**: `src/domain/legal/disputeProcedureGuideEngine.contract.ts`
- **選択理由**: AI 未登録・完全オフライン環境でも実用完結する「事件類型別必要証拠チェックリスト（正規21類型＋旧互換10エイリアス）」「少額訴訟年間10回上限案内」「全国 705 庁の公式裁判所プリセット検索」を、外部 API や AI 通信から完全に独立させて提供・検証するため。
- **責務の要約**: オフライン完結で、正規 21 紛争類型（未選択・貸金返還/立替金・不動産賃貸借［管理・修繕］・敷金返還/原状回復・不動産売買/明渡/近隣/境界/騒音・建築/リフォーム瑕疵・売買/中古車/EC/契約不適合・売掛金/請負報酬未払・未払賃金/残業代・労働［解雇・ハラスメント・労災］・消費者契約/返金・詐欺/投資/副業/情報商材・交通事故・名誉毀損/SNS/ネット誹謗中傷・離婚/不貞/親権/男女トラブル・相続/遺産分割・保証人/連帯保証/求償・契約不履行/一般損害賠償・医療/介護・知的財産/著作権/不正競争・その他）の単一正本カタログ・旧互換 10 エイリアス正規化・必要証拠チェックリスト不足警告、少額訴訟年間10回上限案内、および全国 705 庁の裁判所プリセット検索・手入力補正・予納郵券目安を提供する。
- **非責務 (Non-Responsibilities)**:
  - e-Gov 法令 API 通信・XML/JSON パース（`B-07`, `D-21` の責務）
  - BYO-AI による個別事件への法的判断・助言（弁護士法72条禁止）
  - 事案データへの裁判所設定の永続保存・AI 提案カード承認（`vaultStore` / `O-04` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type CanonicalDisputeTypeKey =
  | 'unset'
  | 'loan'
  | 'real-estate-lease-management'
  | 'security-deposit'
  | 'real-estate-neighbor'
  | 'construction-defect'
  | 'sales-contract-defect'
  | 'unpaid-invoice'
  | 'unpaid-wages'
  | 'labor-dismissal-harassment'
  | 'consumer-refund'
  | 'fraud-investment-scam'
  | 'traffic-accident'
  | 'defamation-internet'
  | 'divorce-relationship'
  | 'family-inheritance'
  | 'guarantor-reimbursement'
  | 'contract-breach-damages'
  | 'medical-care-trouble'
  | 'ip-copyright-unfair'
  | 'other';

export type LegacyDisputeTypeKeyAlias =
  | 'general'
  | 'deposit'
  | 'receivable'
  | 'wage'
  | 'traffic'
  | 'consumer-contract'
  | 'defamation-privacy'
  | 'real-estate-lease'
  | 'inheritance-family'
  | 'loan-repayment';

export type DisputeTypeKey = CanonicalDisputeTypeKey | LegacyDisputeTypeKeyAlias;

export interface DisputeTypeCatalogEntry {
  readonly value: CanonicalDisputeTypeKey;
  readonly label: string;
  readonly categoryGroup: string;
}

export const CANONICAL_DISPUTE_TYPE_CATALOG: readonly DisputeTypeCatalogEntry[]; // 正規 21 類型単一正本カタログ（'unset' 含む全 21 種）
export const LEGACY_DISPUTE_TYPE_ALIAS_MAP: Readonly<Record<LegacyDisputeTypeKeyAlias, CanonicalDisputeTypeKey>>; // 旧互換・誤記 10 エイリアス写像

export type JapaneseCourtKind =
  | 'summary'
  | 'district-main'
  | 'district-branch'
  | 'high';

export type ResolvedCourtKind = JapaneseCourtKind | 'other';

export type HighCourtJurisdictionRegion =
  | '札幌'
  | '仙台'
  | '東京'
  | '名古屋'
  | '大阪'
  | '広島'
  | '高松'
  | '福岡';

export interface ChecklistItemEvaluation {
  readonly itemKey: string;
  readonly label: string;
  readonly required: boolean;
  readonly satisfied: boolean;
  readonly matchedEvidenceIds: readonly string[];
  readonly guidanceNote: string;
}

export interface CourtPreset {
  readonly name: string;
  readonly kind: JapaneseCourtKind;
  readonly prefecture: string;
  readonly highCourtRegion: HighCourtJurisdictionRegion;
  readonly municipalityKeywords: readonly string[];
  readonly postageHintYen: number;
  readonly officialLookupUrl: string;
}

export type SummaryCourtPreset = CourtPreset;

export interface CourtSearchFilter {
  readonly query?: string;
  readonly kind?: JapaneseCourtKind | 'all';
  readonly prefecture?: string;
}

export interface CourtCatalogStats {
  readonly summaryCount: number;
  readonly districtMainCount: number;
  readonly districtBranchCount: number;
  readonly highCount: number;
  readonly totalCount: number;
  readonly prefectureCount: number;
}

export const EXPECTED_JAPAN_COURT_COUNTS = {
  summaryCount: 438,
  districtMainCount: 50,
  districtBranchCount: 203,
  highCount: 14,
  totalCount: 705,
  prefectureCount: 47,
} as const;

export type SummaryCourtSelectionInput =
  | {
      readonly mode: 'preset';
      readonly presetName: string;
      readonly postageOverrideYen?: number;
      readonly jurisdictionMemo?: string;
    }
  | {
      readonly mode: 'manual';
      readonly courtName: string;
      readonly courtKind?: ResolvedCourtKind;
      readonly prefecture?: string;
      readonly postageHintYen: number;
      readonly jurisdictionMemo?: string;
    };

export interface ResolvedSummaryCourtSpec {
  readonly mode: 'preset' | 'manual';
  readonly courtName: string;
  readonly courtKind: ResolvedCourtKind;
  readonly prefecture: string;
  readonly postageHintYen: number;
  readonly jurisdictionMemo: string;
  readonly officialLookupUrl: string;
  readonly disclaimer: string;
}

export interface DisputeProcedureGuideEngine {
  evaluateChecklist(
    disputeType: DisputeTypeKey,
    evidences: readonly { readonly id: string; readonly title: string; readonly category: string; readonly tags: readonly string[] }[],
  ): Result<{ readonly items: readonly ChecklistItemEvaluation[]; readonly missingRequiredCount: number; readonly disclaimer: string }>;
  evaluateSmallClaimsAnnualLimit(
    priorFilingsThisYearAtSameCourt: number,
  ): Result<{ readonly maxPerYear: 10; readonly remainingCount: number; readonly limitReached: boolean; readonly guidanceNote: string }>;
  searchSummaryCourts(query: string): readonly SummaryCourtPreset[];
  searchCourts(filter?: CourtSearchFilter): readonly CourtPreset[];
  listPrefectures(): readonly string[];
  getCourtCatalogStats(): CourtCatalogStats;
  resolveSummaryCourtSelection(input: SummaryCourtSelectionInput): Result<ResolvedSummaryCourtSpec>;
  listCanonicalDisputeTypes(): readonly DisputeTypeCatalogEntry[];
  normalizeDisputeTypeKey(raw: string): CanonicalDisputeTypeKey;
  isCanonicalDisputeTypeKey(raw: string): raw is CanonicalDisputeTypeKey;
}
```
- **入力 (Inputs)**: 紛争類型キー、保有証跡の要約一覧、同一簡裁での本年少額訴訟利用回数、裁判所検索フィルタ（`query` / `kind` / `prefecture`）、または裁判所プリセット／手入力補正選択（`SummaryCourtSelectionInput`）。
- **出力 (Outputs)**: 不足警告付チェックリスト評価、年間10回上限判定、全国簡易裁判所 438 庁一覧（`searchSummaryCourts`）、全国 705 庁裁判所一覧（`searchCourts`）、JIS X 0401 順 47 都道府県一覧（`listPrefectures`）、カタログ統計（`getCourtCatalogStats`）、または正規化済裁判所設定（`ResolvedSummaryCourtSpec`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 未定義 `disputeType`、`priorFilingsThisYearAtSameCourt < 0` または非整数、未知の `mode`、空の `courtName`/`presetName`、規定外の `courtKind`（`manual` 時）、負数・非整数・非有限の `postageHintYen`/`postageOverrideYen`。
  - `NOT_FOUND`: `mode === 'preset'` で指定 `presetName` が全国 705 庁プリセット一覧に存在しない場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象事案に設定された紛争類型および未削除の証跡一覧が供給されること。
- 裁判所をプリセット選択するか手入力補正するか、またどの種別・都道府県で絞り込むかの利用者（または AI ツール）指定が入力として渡されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 法人相手方時の「登記事項証明書（資格証明書）」や催告時の「内容証明・配達証明書」など実務必須書類の不足を自動警告する。
- 少額訴訟年間上限（同一簡裁で年10回：民訴法368条1項ただし書）を `>= 10` で確実に `limitReached === true` と判定する。
- **全国 705 庁完全網羅・重複ゼロ不変条件（`REQ-101`）**:
  - 下級裁判所の設立及び管轄区域に関する法律・地方裁判所及び家庭裁判所支部設置規則・高等裁判所支部設置規則および裁判所公式サイト（`courts.go.jp`）に基づき、全国 **705 庁**を重複なく決定論的に収録する：
    - 簡易裁判所（`summary`）: **438 庁**
    - 地方裁判所本庁（`district-main`）: **50 庁**（北海道 4 庁［札幌・函館・旭川・釧路］＋残り 46 都府県各 1 庁）
    - 地方裁判所支部（`district-branch`）: **203 庁**
    - 高等裁判所（`high`）: **14 庁**（本庁 8 庁［札幌・仙台・東京・名古屋・大阪・広島・高松・福岡］＋支部 6 庁［秋田・金沢・岡山・松江・宮崎・那覇］。知的財産高等裁判所は東京高裁の特別支部であり 8 本庁 6 支部の法定 14 庁へ重複計上しない）
  - すべての `CourtPreset.name` は全国一意（重複 0 件）であり、全 47 都道府県および全 8 高裁管内（`札幌`/`仙台`/`東京`/`名古屋`/`大阪`/`広島`/`高松`/`福岡`）を漏れなくカバーする。
  - `getCourtCatalogStats()` は実行時カタログから実集計した値を返し、常に `EXPECTED_JAPAN_COURT_COUNTS`（`438 / 50 / 203 / 14 / 705 / 47`）と厳密一致する。
  - `listPrefectures()` は JIS X 0401 都道府県コード順（`北海道` → `沖縄県`）の全 47 都道府県を重複なく返す。
- **検索・整列の決定論性**:
  - `searchCourts(filter?)` は全 705 庁を JIS 都道府県コード順 → 種別順（`high` → `district-main` → `district-branch` → `summary`）→ カタログ登録順で整列して返す。
  - `filter.kind` が指定され `'all'` 以外の場合、該当 `kind` のみへ絞り込む（未定義の種別文字列が渡された場合は例外を投げず空配列 `[]` を返す）。
  - `filter.prefecture` がトリム後非空の場合、完全一致する都道府県のみへ絞り込む。
  - `filter.query` がトリム後非空の場合、NFKC 小文字正規化により `name`・`prefecture`・`highCourtRegion`・`municipalityKeywords` のいずれかに部分一致する庁のみ返す。
  - `searchSummaryCourts(query)` は後方互換のため `kind === 'summary'`（全 438 庁）のみを対象に `searchCourts({ kind: 'summary', query })` と同等の検索結果を返す。
- **`resolveSummaryCourtSelection` の厳密検証規則**:
  - 未知の `mode` は `INVALID_INPUT` で拒否する。
  - `mode === 'preset'`：`presetName.trim()` が空なら `INVALID_INPUT`、全国 705 庁プリセットとの完全一致がなければ `NOT_FOUND`。`postageOverrideYen` 指定時は非負整数（`Number.isInteger(v) && v >= 0`、`0` 円は有効、負数・小数・`NaN`・`Infinity` は `INVALID_INPUT`）を検証し、未指定時は `preset.postageHintYen` を採用する。`courtKind` は `preset.kind`、`prefecture` は `preset.prefecture`、`jurisdictionMemo` は `input.jurisdictionMemo?.trim() ?? ''`、`officialLookupUrl` は `preset.officialLookupUrl` を返す。
  - `mode === 'manual'`：`courtName.trim()` が空なら `INVALID_INPUT`。`courtKind` 指定時は `'summary' | 'district-main' | 'district-branch' | 'high' | 'other'` のみ許可（規定外は `INVALID_INPUT`、`field: 'courtKind'`、未指定時は `'other'`）。`postageHintYen` は非負整数（`0` 円有効、負数・小数・`NaN`・`Infinity` は `INVALID_INPUT`）を検証する。`prefecture` は `input.prefecture?.trim() ?? ''`、`jurisdictionMemo` は `input.jurisdictionMemo?.trim() ?? ''`、`officialLookupUrl` は裁判所公式管轄一覧 URL（`https://www.courts.go.jp/saiban/kankatu/index.html`）を設定する。
- 全出力（チェックリスト・裁判所設定）に弁護士法72条に基づく一般情報提供の免責注記を付与する。
- **紛争類型 21 種網羅＆旧互換 10 エイリアス正規化不変条件（v1.9 Rev.4・`REQ-144`, `REQ-155`）**: 正規 21 種（`CANONICAL_DISPUTE_TYPE_CATALOG`：既存 13 キー互換維持＋新規 8 類型 `'real-estate-lease-management'` / `'construction-defect'` / `'sales-contract-defect'` / `'fraud-investment-scam'` / `'divorce-relationship'` / `'guarantor-reimbursement'` / `'medical-care-trouble'` / `'ip-copyright-unfair'`）すべてに実務チェックリストを定義し、`normalizeDisputeTypeKey` は `LEGACY_DISPUTE_TYPE_ALIAS_MAP` の 10 エイリアス（`'general' -> 'other'`, `'deposit' -> 'security-deposit'`, `'receivable' -> 'unpaid-invoice'`, `'wage' -> 'unpaid-wages'`, `'traffic' -> 'traffic-accident'`, `'consumer-contract' -> 'consumer-refund'`, `'defamation-privacy' -> 'defamation-internet'`, `'real-estate-lease' -> 'real-estate-lease-management'`, `'inheritance-family' -> 'family-inheritance'`, `'loan-repayment' -> 'loan'`）を対応正規キーへ、未知値を `'unset'` へ決定論的に正規化する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（静的公式裁判所カタログ・紛争類型カタログ定数のみ）。
- **交換境界**: 裁判所管轄区域の法改正・支部統廃合・予納郵券テーブル改定・紛争類型追加時に本部品およびカタログデータモジュールのみ更新する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 不足証拠チェックを BYO-AI 依存のみとする案。② 主要簡易裁判所のみ（約 70 庁）に留め、地方裁判所本庁・支部・高等裁判所や残余簡易裁判所を手入力頼みにする案。③ 裁判所プリセット検索を AI ツール側（`D-35`）で別カタログとして二重管理する案。④ 新規ワークスペース作成モーダル等の UI 側で 6 種類のみの紛争類型をハードコードする旧構成（賃貸管理・建築瑕疵・売買不適合・詐欺投資・離婚男女・保証求償・医療・知財が選べず不整合を招いた原因）。
- **棄却理由**: v1.9 Rev.4（`REQ-144`, `REQ-155`）では全 UI・Store・AI が `D-22` の `CANONICAL_DISPUTE_TYPE_CATALOG`（正規 21 類型）および `normalizeDisputeTypeKey`（旧互換 10 エイリアス対応）を単一参照することでハードコード乖離と紛争類型不足を根本解消した。

- **v1.9 Rev.4 Phase 3 リファクタリング記録（F-06 解消）**: `DisputeTypeCatalogEntry` インターフェース定義を §2.1 へ追記し、§1 要約文の紛争類型列挙を正規 21 類型と完全一致させた。

## 6. ステータス（v1.9 Rev.4）
- **現在フェーズ**: v1.9 Rev.4 Phase 3 リファクタリング完了（Phase 2 再監査待ち）。
