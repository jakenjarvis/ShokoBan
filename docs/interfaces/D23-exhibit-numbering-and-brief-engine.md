# IF定義書: D-23 ExhibitNumberingAndBriefEngine (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-23`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-output`
- **目標契約ファイル**: `src/domain/output/exhibitNumberingAndBriefEngine.contract.ts`
- **選択理由**: 金庫内データを中立保持したまま、出力の瞬間だけ立場（中立/原告/被告）×実名/仮名・枝番体系・証拠説明書・認否一覧・被告向け答弁書/反論整理ドラフト・対面プレゼンモデルへ決定論的に変換するため。
- **責務の要約**: 出力立場（中立/原告/被告）×実名/仮名に基づき、枝番付号証採番（`資料1-1` / `甲第1号証の1` / `乙第1号証の1`）、証拠説明書構造、認否一覧、主張・争点（`CLM-`）連動の答弁書/反論整理ドラフト（Markdown）、および対面プレゼン用表示モデルを生成する。
- **非責務 (Non-Responsibilities)**:
  - PDF/Excel/ZIP のバイナリ生成・ダウンロード I/O（`B-10〜B-12` の責務）
  - 内容証明 20×26 整形（`D-24` の責務）・mints 100文字/200MB 計画（`D-25` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface ExhibitSourceItem {
  readonly evidenceId: string;
  readonly title: string;
  readonly groupKey?: string;
  readonly branchIndex?: number;
  readonly sha256: string;
  readonly lastVerifiedAtIso: string | null;
  readonly processingSummary: string;
  readonly basisLawIds: readonly string[];
  readonly hasUnredactedImage: boolean;
  readonly redactionDetails?: readonly EvidenceRedactionSummaryItem[];
}

export interface AssignedExhibitItem {
  readonly evidenceId: string;
  readonly mainNumber: number;
  readonly branchNumber: number | null;
  readonly displayLabel: string; // 例: "甲第1号証の1", "乙第2号証", "資料1-1"
  readonly pseudonymImageWarning: string | null;
}

export type AdmissionDenialStance =
  | 'admit'
  | 'deny'
  | 'unknown'
  | 'pending'
  | 'dispute-partially';

export interface AdmissionDenialRow {
  readonly claimId: string;
  readonly summary: string;
  readonly stance: AdmissionDenialStance;
  readonly counterBasisIds: readonly string[];
  readonly rebuttalNote?: string;
}

export interface ContextSummaryInput {
  readonly contextId: string;
  readonly title: string;
  readonly description: string;
  readonly periodNote?: string;
}

export interface DefendantAnswerDraftInput {
  readonly caseTitle: string;
  readonly displayMode: NameDisplayMode;
  readonly claims: readonly AdmissionDenialRow[];
  readonly contexts?: readonly ContextSummaryInput[];
  readonly exhibitLabelByEvidenceId?: Readonly<Record<string, string>>;
}

export interface DefendantAnswerDraftResult {
  readonly markdown: string;
  readonly totalClaimCount: number;
  readonly pendingCount: number;
  readonly disclaimer: string;
}

export interface ExhibitNumberingAndBriefEngine {
  assignExhibits(
    position: OutputPosition,
    displayMode: NameDisplayMode,
    items: readonly ExhibitSourceItem[],
  ): Result<readonly AssignedExhibitItem[]>;
  buildEvidenceDescriptionRows(
    assigned: readonly AssignedExhibitItem[],
    sources: readonly ExhibitSourceItem[],
    auditHistorySummaryByEvidenceId?: Readonly<Record<string, string>>,
  ): Result<readonly EvidenceDescriptionRow[]>;
  buildAdmissionDenialTable(
    position: OutputPosition,
    claims: readonly AdmissionDenialRow[],
  ): Result<readonly AdmissionDenialRow[]>;
  buildDefendantAnswerDraft(
    input: DefendantAnswerDraftInput,
  ): Result<DefendantAnswerDraftResult>;
  buildPresentationDeckModel(input: {
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly caseTitle: string;
    readonly exhibits: readonly AssignedExhibitItem[];
    readonly timelineSummaryLines: readonly string[];
    readonly contexts?: readonly ContextSummaryInput[];
  }): Result<{ readonly headerLabel: string; readonly warnings: readonly string[]; readonly slides: readonly { readonly title: string; readonly bullets: readonly string[] }[] }>;
}
```
- **入力 (Inputs)**: 出力立場（`OutputPosition`）、実名/仮名表示モード（`NameDisplayMode`）、対象証跡メタデータ一覧（個別黒塗り詳細 `redactionDetails` 含む）、主張認否一覧（`pending`・`rebuttalNote` 含む）、答弁書/反論ドラフト入力（`DefendantAnswerDraftInput`）、任意監査履歴サマリマップ。
- **出力 (Outputs)**: 枝番付採番済号証一覧、共通契約型 `EvidenceDescriptionRow[]`、認否一覧、答弁書/反論整理ドラフト（Markdown・総主張件数・未整理件数・弁護士法72条免責注記）、対面プレゼン表示モデル。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 重複 `evidenceId`、不正な `branchIndex <= 0`、空 `caseTitle`、空 `claimId`/`summary`、未知の `stance`、重複 `claimId`（`buildDefendantAnswerDraft` 時）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーが出力センターで立場（中立/原告/被告）と表示モード（`real-name` / `pseudonym`）を選択したこと。
- `displayMode === 'pseudonym'` 時は `title` / `caseTitle` / `summary` / `rebuttalNote` テキストへ `D-19` が適用済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 同一 `groupKey` に属する複数証跡は自動的に同一本番号＋枝番連番（`甲第N号証の1, 2` / `乙第N号証の1, 2` / `資料N-1, N-2`）へ体系化する。
- `displayMode === 'pseudonym' && hasUnredactedImage === true` の証跡には必ず「未黒塗り画像の実名映り込み警告」を付与する。
- 証拠説明書行（`EvidenceDescriptionRow`）には原本ハッシュ・最終再検証日時・加工理由・根拠法令（`basisLawIds`）・個別黒塗り詳細（`redactionDetails`）・監査履歴サマリを欠落なく含める。
- `buildDefendantAnswerDraft(input)` は `caseTitle.trim()` 空文字・未知 `stance`・重複 `claimId` を `INVALID_INPUT` で拒否し、全 `claims` を「第1 相手方主張に対する認否」「第2 反論・反証メモ（乙号証参照変換済）」の Markdown 構成へ決定論的に整形する。`exhibitLabelByEvidenceId` に一致する `counterBasisIds` は乙号証ラベル（例：`乙第1号証 (E-001)`）へ併記し、`stance === 'pending'` 件数を `pendingCount` として正確に集計し、必ず弁護士法72条の一般免責注記を含める。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型 `00-common-contracts.md`）。
- **交換境界**: 調停・労働審判・家事審判向けの別号証体系（例：「疎甲」「疎乙」）を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧 `D-12 (outputFormatting)` へ内容証明(20×26)と mints(100文字/200MB)を同居させる案。また答弁書ドラフト生成を出力画面 UI 内で文字列結合する案。
- **棄却理由**: 裁判書面の号証・立場変換と、日本郵便の内容証明規格・mints 電子提出技術仕様は完全に独立した外部仕様であるため、`D-23`/`D-24`/`D-25` へ分離した。v1.6 Rev.2（REQ-127）では被告側答弁書・反論整理ドラフト生成を `D-23` へ集約し、乙号証ラベル解決・未整理件数カウント・免責注記を純粋関数で検証可能にした。
- **Phase 2 リファクタリング記録**: `pseudonymized: boolean` を共通型 `NameDisplayMode` へ置換し、`B-10` との間で `basisLawIds` 欠落を引き起こしていたインライン戻り値型を共通型 `EvidenceDescriptionRow` へ統一した。
- **Wave 1 Phase 3 リファクタリング記録（F-01 解消）**: `D-08 → D-23 → B-10` の貫通経路で個別黒塗り理由・根拠法令が欠落しないよう、`ExhibitSourceItem.redactionDetails` を追加し `buildEvidenceDescriptionRows` での欠落なき引き渡しを契約化した。
- **v1.6 Rev.2 Phase 3 リファクタリング記録（F-07 解消）**: `SPECIFICATION.md` との要件番号トレースを `REQ-127` へ正規化した。

- **v1.9 Rev.3 Phase 1 改定（REQ-151）**: `ContextRecord` (`CTX-`) 新設に伴い、答弁書ドラフトおよびプレゼンモデル入力へ任意の `contexts?: readonly ContextSummaryInput[]`（「前提事実・背景事情」節）を追加。

## 6. ステータス（v1.9 Rev.3）
- **現在フェーズ**: v1.9 Rev.3 Phase 1（IF設計完了・Phase 2 監査待ち）。
