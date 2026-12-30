# IF定義書: D-09 DocumentRevisionEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-09`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-document`
- **目標契約ファイル**: `src/domain/document/documentRevisionEngine.contract.ts`
- **選択理由**: 編集可能な作成文書（`DOC-`）の版履歴・Office チェックアウト/チェックイン整合・不変証跡（`E-`）への昇格ルールを外部 I/O なしで保証するため。
- **責務の要約**: 作成文書（`DOC-`）の版スナップショット履歴・巻き戻し、Word/Excel チェックアウト/チェックイン版整合、Google Docs/Sheets リンク保全、共通テンプレート（`TPL-`）⇄事案作成文書（`DOC-`）の双方向変換、および不変証跡（`E-`）への確定昇格パッケージ生成を遂行する。
- **非責務 (Non-Responsibilities)**:
  - Markdown 構造 Diff・ハンク単位マージ（`D-10` の責務）
  - 仮名化置換・残存 PII 検知（`D-19` の責務）
  - Office バイナリパース・ファイルダウンロード I/O（`B-13`, UI の責務）
  - 昇格先 `E-` および共通テンプレート `TPL-` の暗号化保存（`B-01`, `O-02` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type DocumentFormatKind = 'markdown-canvas' | 'office-docx' | 'office-xlsx' | 'google-docs-link' | 'google-sheets-link';

export type DocumentRevisionPayload =
  | { readonly kind: 'markdown'; readonly markdownBody: string }
  | { readonly kind: 'office-blob'; readonly blobRef: string }
  | { readonly kind: 'external-link'; readonly externalUrl: string };

export interface DocumentRevision {
  readonly version: number;
  readonly savedAtIso: string;
  readonly contentDigest: DualHashDigest;
  readonly summary: string;
  readonly payload: DocumentRevisionPayload;
}

export interface DocumentRecord {
  readonly documentId: string; // DOC-NNN
  readonly title: string;
  readonly format: DocumentFormatKind;
  readonly currentVersion: number;
  readonly checkedOutAtIso: string | null;
  readonly revisions: readonly DocumentRevision[];
}

export interface EvidencePromotionPackage {
  readonly sourceDocumentId: string;
  readonly sourceVersion: number;
  readonly allocatedEvidenceId: string;
  readonly promotedAtIso: string;
  readonly immutableDigest: DualHashDigest;
  readonly traceabilityNote: string;
}

export type ReusableTemplateKind = 'document-template' | 'ai-prompt';

export interface ReusableTemplateSpec {
  readonly templateId: string; // TPL-NNN
  readonly kind: ReusableTemplateKind;
  readonly title: string;
  readonly category: string;
  readonly body: string;
  readonly sourceDocumentId?: string;
  readonly sourceVersion?: number;
  readonly updatedAtIso: string;
}

export interface DocumentFromTemplateInput {
  readonly template: ReusableTemplateSpec;
  readonly allocatedDocumentId: string; // DOC-NNN
  readonly createdAtIso: string;
  readonly titleOverride?: string;
  readonly placeholderValues?: Readonly<Record<string, string>>;
}

export interface TemplateFromDocumentInput {
  readonly doc: DocumentRecord;
  readonly allocatedTemplateId: string; // TPL-NNN
  readonly category: string;
  readonly createdAtIso: string;
  readonly titleOverride?: string;
  readonly sanitizedMarkdownBody?: string; // 呼び出し元（O-02）で D-19 仮名化済本文を任意注入
}

export interface TemplateFromAiPromptInput {
  readonly allocatedTemplateId: string; // TPL-NNN
  readonly title: string;
  readonly category: string;
  readonly promptBody: string;
  readonly createdAtIso: string;
}

export interface ApplyAiPromptTemplateInput {
  readonly template: ReusableTemplateSpec; // kind === 'ai-prompt' 必須
  readonly placeholderValues?: Readonly<Record<string, string>>;
}

export interface DocumentRevisionEngine {
  appendRevision(
    doc: DocumentRecord,
    next: { readonly contentDigest: DualHashDigest; readonly summary: string; readonly savedAtIso: string; readonly payload: DocumentRevisionPayload },
  ): Result<DocumentRecord>;
  rollbackToVersion(doc: DocumentRecord, targetVersion: number, rolledBackAtIso: string): Result<DocumentRecord>;
  markOfficeCheckedOut(doc: DocumentRecord, checkedOutAtIso: string): Result<DocumentRecord>;
  validateAndApplyOfficeCheckin(
    doc: DocumentRecord,
    checkin: { readonly newDigest: DualHashDigest; readonly newBlobRef: string; readonly summary: string; readonly checkedInAtIso: string },
  ): Result<{ readonly nextDoc: DocumentRecord; readonly changedFromPrevious: boolean }>;
  buildPromotionToEvidencePlan(
    doc: DocumentRecord,
    allocatedEvidenceId: string,
    promotedAtIso: string,
  ): Result<EvidencePromotionPackage>;
  buildDocumentFromTemplate(input: DocumentFromTemplateInput): Result<DocumentRecord>;
  buildTemplateFromDocument(input: TemplateFromDocumentInput): Result<ReusableTemplateSpec>;
  buildTemplateFromAiPrompt(input: TemplateFromAiPromptInput): Result<ReusableTemplateSpec>;
  applyAiPromptTemplate(input: ApplyAiPromptTemplateInput): Result<{ readonly title: string; readonly category: string; readonly body: string }>;
}
```
- **入力 (Inputs)**: 対象文書レコード、判別共用体ペイロード付新版データ、巻き戻し対象版番号、Office チェックイン情報、採番済昇格先 `E-` ID、共通テンプレート仕様およびプレースホルダ値、雛形化対象文書および採番済 `TPL-` ID、注入時刻。
- **出力 (Outputs)**: 更新後 `DocumentRecord`、`EvidencePromotionPackage`、テンプレートから初期化した `DocumentRecord`、または文書から雛形化した `ReusableTemplateSpec`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `doc.format` と `payload.kind` の不一致（例：`office-docx` へ `markdown` ペイロード指定）、非 Office 文書へのチェックアウト/チェックイン試行、不正 URL（`https:` 以外の Google Docs リンク）、空サマリ、不正な `templateId`（`^TPL-\d{3,}$` 違反）/ `allocatedDocumentId`（`^DOC-\d{3,}$` 違反）、空または空白のみのタイトル・`titleOverride`・カテゴリ・本文・`sanitizedMarkdownBody`、不正な ISO 日時。
  - `UNSUPPORTED_FORMAT`: `buildTemplateFromDocument` へ `'markdown-canvas'` 以外の形式（Office バイナリ / 外部リンク）が渡された場合。
  - `NOT_FOUND`: 存在しない `targetVersion` への巻き戻し。
  - `INVARIANT_VIOLATION`: 未チェックアウト状態でのチェックイン、既存版リスト空（または `currentVersion === 0`）での昇格・テンプレート雛形化試行、最新版ペイロードが `'markdown'` でない状態での雛形化試行。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- `E-` への昇格や `DOC-` → `TPL-` 共通テンプレート化がユーザー確認承認済みであり、`D-05` / テンプレート採番で新規 ID が採番済みであること。
- `DOC-` → `TPL-` 雛形化時に事案固有実名を仮名化するか否かの判断および `D-19` 実行（本文・タイトル双方）は呼び出し元（`O-02`）が担い、必要に応じて仮名化済の `titleOverride`・`sanitizedMarkdownBody` を渡すこと。
- チェックインファイルのハッシュが `D-02` で算出済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 版番号は厳密に単調増加し、巻き戻し時も過去版を上書き削除せず「復元版」として新版を追記する（履歴不変性）。
- `DOC → E` 昇格パッケージは必ず昇格元 `documentId`・`sourceVersion`・不変ダイジェストを保持し、原本と作成文書の境界を明確化する。
- `buildDocumentFromTemplate` は `{{key}}` 形式のプレースホルダを `/\{\{([^{}]+)\}\}/g` による単一パス決定論的置換（`Object.prototype.hasOwnProperty` による固有プロパティ一致のみ置換し、未定義キーは `{{key}}` のまま無改変残置。置換後文字列の再置換や正規表現インジェクションを禁止）で展開する。`titleOverride` 指定時は空白のみを `INVALID_INPUT` で拒否し、省略時は `template.title.trim()` を採用する。展開済本文（トリム後非空必須）の UTF-8 バイト列から `D-02` 二重ハッシュを算出し、`currentVersion: 1`・`checkedOutAtIso: null`・初回版サマリ `テンプレート ${template.templateId} から作成` の `DocumentRecord` を初期化する。
- `buildTemplateFromDocument` は `'markdown-canvas'` かつ最新版の `payload.kind === 'markdown'` のみを許可し、`sanitizedMarkdownBody` 指定時は空白のみを `INVALID_INPUT` で拒否（未指定時は最新版 `markdownBody` を採用し空白のみ拒否）、`titleOverride` 指定時は空白のみを `INVALID_INPUT` で拒否（未指定時は `doc.title.trim()` を採用）する。元の `DocumentRecord` を一切改変せず、`sourceDocumentId`・`sourceVersion` を追跡可能に記録した `ReusableTemplateSpec`（`kind: 'document-template'`）を生成する。
- **AI 指示集テンプレートの双方向変換不変条件（Rev.2・`REQ-120`, `REQ-128`）**:
  - `buildTemplateFromAiPrompt` は `allocatedTemplateId`（`^TPL-\d{3,}$`）・`title`・`category`・`promptBody`・`createdAtIso` を検証し、`kind: 'ai-prompt'` の `ReusableTemplateSpec` を生成する（空白のみ入力は `INVALID_INPUT`）。
  - `applyAiPromptTemplate` は `template.kind === 'ai-prompt'` を検証（`'document-template'` 等は `INVALID_INPUT`、`field: 'template.kind'`）し、`buildDocumentFromTemplate` と同一の単一パス `{{key}}` 置換規則で展開した `{ title, category, body }` を返却する。
  - `buildDocumentFromTemplate` も `template.kind === 'document-template'` を検証する（`'ai-prompt'` の誤投入を `INVALID_INPUT` で拒否）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（ダイジェスト算出・形式検証）、`D-05`（ID 検証）。
- **交換境界**: 外部クラウド文書連携形式や高度なテンプレート構文エンジンを追加する場合に拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `D-11` のように Markdown Diff と文書版管理・Office チェックアウト・`E-` 昇格を混在させる案。② Phase 1 初版のオプショナル 3 フィールド並列案。③ `DOC → TPL` および `AI指示 ⇄ TPL` の変換文字列処理を UI コンポーネントへ直書きする案。
- **棄却理由**: テンプレート雛形化⇄個別化の単一パスプレースホルダ展開・ID検証は書面テンプレートと AI 指示集で同一のドメイン不変条件を共有するため、`D-09`（Rev.2）へ統合した。

- **v1.6 Rev.2 Phase 3 リファクタリング記録（F-01 解消）**: §2.1 の `ReusableTemplateSpec.kind` を契約ファイルと完全一致する `ReusableTemplateKind = 'document-template' | 'ai-prompt'` へ同期した。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
