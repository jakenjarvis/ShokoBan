# IF定義書: O-06 SubmissionAndShareOrchestrator (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-06`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/submissionAndShareOrchestrator.contract.ts`
- **選択理由**: 裁判所・調停・弁護士・相手方への各種提出出力（紙 PDF・Excel・mints ZIP・書面内容証明・e内容証明 `.docx`・組織図/相関図・スライドプレゼン）および限定 E2EE 共有（オンラインリンク／オフライン HTML）の立場別・実名/仮名別・焼き込みラスタライズ手順を一元調停するため。
- **責務の要約**: 立場別（中立/原告/被告）かつ表示モード別（実名/仮名）の提出 PDF（黒塗り物理除去付）・金銭一覧 Excel・mints ZIP・書面内容証明・e内容証明 `.docx`・組織図/関係図・プレゼン資料生成、および限定 E2EE 共有の発行/失効を調停する。
- **非責務 (Non-Responsibilities)**:
  - 黒塗り計画・号証採番・内容証明/e内容証明規格検証・mints 分割計画・共有ポリシー検証の純粋計算（`D-08`, `D-12`, `D-13`, `D-18`, `D-19`, `D-23`, `D-24`, `D-25`, `D-29` へ委譲）
  - PDF/Excel/ZIP/HTML/`.docx` バイナリ生成・ラスタライズ・暗号化・クラウド通信（`B-01`, `B-02`, `B-06`, `B-09`, `B-10`, `B-11`, `B-12`, `B-14`, `B-15` へ委譲）
  - BYO-AI 推論・e-Gov 法令検索（`O-04` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type ScopedShareCreatedResult =
  | {
      readonly mode: 'firestore-link';
      readonly shareId: string;
      readonly shareUrlWithFragment: string;
      readonly oneTimeKeyWords: readonly string[];
    }
  | {
      readonly mode: 'offline-html';
      readonly shareId: string;
      readonly fileName: string;
      readonly offlineHtml: string;
      readonly oneTimeKeyWords: readonly string[];
    };

export interface SubmissionCaseDataset {
  readonly caseId: string;
  readonly caseTitle: string;
  readonly exhibits: readonly SubmissionEvidenceBundleItem[];
  readonly documentsById: Readonly<
    Record<string, { readonly title: string; readonly text: string }>
  >;
  readonly scheduledTransactions: readonly ScheduledTransaction[];
  readonly actualTransactions: readonly ActualTransaction[];
  readonly allocations: readonly MnAllocation[];
  readonly annualInterestRateBps: number;
  readonly actors: readonly ActorNodeRecord[];
  readonly relations: readonly ActorRelationRecord[];
  readonly pseudonymRules: readonly PseudonymRule[];
  readonly mintsCandidates?: readonly MintsCandidateFile[];
  readonly courtName?: string;
  readonly postageHintYen?: number;
  readonly postageBreakdownNote?: string;
  readonly originalChecklistItems?: readonly string[];
  readonly multiPartyRows?: readonly MultiPartyCsvRow[];
}

export type ShareAttachmentSelection =
  | { readonly mode: 'none' }
  | { readonly mode: 'all-safe' }
  | { readonly mode: 'selected'; readonly evidenceIds: readonly string[] };

export interface SubmissionAndShareOrchestrator {
  exportSubmissionPdf(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly copyKind: CopyKind;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array; readonly warnings: readonly string[] }>>;
  exportPaymentExcel(input: {
    readonly caseId: string;
    readonly asOfDateYmd: string;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>>;
  exportMintsZipBatches(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<readonly MintsZipBatchOutput[]>>;
  exportCertifiedMail(input: {
    readonly caseId: string;
    readonly documentId: string;
    readonly options: CertifiedMailFormatOptions;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly formatted: CertifiedMailFormattedResult; readonly fileName: string; readonly textUtf8: string }>>;
  exportECertifiedMailDocx(input: {
    readonly caseId: string;
    readonly draft: ECertifiedMailDraftInput;
    readonly displayMode: NameDisplayMode;
    readonly fileNameBase?: string;
  }): Promise<Result<{ readonly plan: ECertifiedMailDocumentPlan; readonly docx: ECertifiedMailDocxOutput }>>;
  exportOrgOrRelationChart(input: {
    readonly caseId: string;
    readonly format: 'svg' | 'png';
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>>;
  buildPresentationDeck(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly slideMarkdown: string }>>;
  createScopedShare(input: {
    readonly caseId: string;
    readonly title: string;
    readonly mode: ShareDeliveryMode;
    readonly permission: SharePermissionMode;
    readonly maxViews: number;
    readonly expiresInDays: number;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly passcode?: string;
    readonly watermarkText?: string;
    readonly attachmentSelection?: ShareAttachmentSelection; // 既定: { mode: 'none' }
  }): Promise<Result<ScopedShareCreatedResult>>;
  revokeScopedShare(shareId: string): Promise<Result<void>>;
}
```
- **入力 (Inputs)**: 対象事案 ID、出力立場（`OutputPosition`）、実名/仮名切替（`NameDisplayMode`）、正本/副本（`CopyKind`）、書面内容証明フォーマット設定、e内容証明下書き・書式設定（`ECertifiedMailDraftInput`）・任意ファイル名ベース、共有設定（判別共用体 `ShareAttachmentSelection` 含む）。
- **出力 (Outputs)**: PDF/Excel/ZIP/画像バイナリ、書面内容証明整形結果、e内容証明規格評価結果＋`.docx` バイナリ（`{ plan, docx }`）、プレゼン資料 Markdown、判別共用体 `ScopedShareCreatedResult`（オンライン共有 URL またはオフライン HTML＋使い捨て共有鍵）。
- **想定内エラー (Result Errors)**:
  - `AUTHORIZATION_DENIED`: Mode A/B でのオンライン共有リンク作成試行（オフライン HTML を案内）、金庫ロック中操作、共有作成確認モーダル未承認。
  - `NOT_FOUND`: 対象事案不在、対象文書不在、または `attachmentSelection.mode === 'selected'` で存在しない `evidenceId` が指定された場合。
  - `INVARIANT_VIOLATION`: e内容証明 `.docx` 書出時に `plan.compliant !== true`（5 枚超過・余白/フォント/必須項目/禁止構造違反）または `eCertifiedMailDocxExport`（`B-15`）未接続の場合、あるいは mints ZIP 生成時にサニタイズ済 PDF が欠落している場合。
  - `PASSWORD_PROTECTED_PDF` / `SIZE_LIMIT_EXCEEDED` / `INVALID_INPUT` / `DUPLICATE_ENTITY` / `EXTERNAL_IO_ERROR`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 現在の運用モード（Mode A/B では `firestore-link` をブロックし `offline-html` へ安全誘導）。
- 出力対象立場（`neutral` / `plaintiff` / `defendant`）と `NameDisplayMode`（`real-name` / `pseudonym`）。
- 外部共有作成または実名出力時の確認モーダル承認。

### 3.2 内部不変条件（連携で保証する条件）
- 紙 PDF 生成時（`exportSubmissionPdf`）は画像原本・PDF 原本（`application/pdf`）の双方を対象とし、`D-08.planPageProcessingModes` に従ってページ単位で厳密分岐する：
  - 黒塗り対象ページ（画像および PDF 原本の双方）：必ず `B-09.rasterizePageWithLayout`（黒塗り物理焼き込み・EXIF 除去・レイアウト反映）経由で `processingMode: 'rasterize-burn-in-no-text-layer'` として `B-10` へ渡し、テキスト層を物理除去する。
  - 複数スクショ参考結合（`layoutMode === 'combined-reference-with-warning'`）の決定論グループ化規則：同一 `groupKey`（非空）を持ち連続配置された画像証跡群（または単独の `combined-reference-with-warning` 指定画像証跡）を 1 結合グループとしてまとめ、`B-09.stitchImagesWithLayout` で `D-08` 準拠の参考結合警告ヘッダ付連結 PNG 群を生成して `processingMode: 'rasterize-burn-in-no-text-layer'` として `B-10` へ渡し、`warnings` へ参考結合警告を重複なく記録する。
  - 非黒塗り通常ページ：`processingMode: 'preserve-with-transparent-ocr-layer'` とし、原本画像/PDF ページと検索可能な日本語透明 OCR テキスト（`transparentOcrText`）を `B-10` へ渡す。
- 提出用表紙には算出連動の印紙代（`D-13`）・裁判所別予納切手目安/内訳・持参原本チェックリストを渡し、証拠説明書行は `D-23` が生成する正規化済 `EvidenceDescriptionRow`（実記録の `lastVerifiedAtIso`・個別黒塗り理由＆根拠法令 `redactionDetails`・`basisLawIds`・`auditHistorySummary` を欠落させない）をそのまま `B-10` へ引き渡す。
- mints / TreeeS ZIP 生成時（`exportMintsZipBatches`）は **未加工・未黒塗り・EXIF 残存の原本バイナリをそのまま ZIP 格納することを厳禁** とする。全証跡を `D-08`＋`B-09`＋`B-10.generateMintsExhibitPdf` により A4/A3 サイズ統一・黒塗り焼き込み・EXIF/PDF メタデータ物理除去済 PDF へ変換したうえで `D-25`（100 文字リネーム・200MB 分割・実当事者区分/郵便番号/住所を用いた多数当事者 CSV）および `B-12` へ引き渡す。
- 仮名出力時（`displayMode === 'pseudonym'`）は `D-19` マスク適用済テキストのみを出力アダプタへ渡す。
- 限定 E2EE 共有（`createScopedShare`）の証跡添付・権限実効保護：
  - オンライン共有リンクの復号鍵は必ず `#key=` URL フラグメントにのみ格納し、サーバ/Firestore へは `D-29` ポリシー検証済の暗号文と閲覧制御メタデータのみを送信する。`passcode` が指定された場合は必ず `D-29.buildPasscodeBindingSalt(shareId)` と `D-29.derivePasscodeBoundKey` で結合した鍵で暗号化し、`watermarkText`・`permission`・`attachments` は認証済暗号ペイロード内へ格納する。
  - `attachmentSelection`（未指定時は `{ mode: 'none' }`）の決定論処理：
    - `mode === 'none'`: 添付なし（`attachments: []`）。
    - `mode === 'selected'`: 空配列や重複 ID は `INVALID_INPUT` / `DUPLICATE_ENTITY`、事案内に存在しない `evidenceId` は `NOT_FOUND` で拒否する。
    - `mode === 'all-safe'`: 許可 5 MIME タイプ（`D-29.AllowedShareAttachmentMimeType`）に該当する全証跡を対象とする（非対象 MIME の原本はスキップ）。
  - 添付対象の事前黒塗り焼込（未黒塗り漏洩防止）：黒塗りレシピが 1 件以上存在する証跡は、①画像（`image/*`）なら `B-09.rasterizePageWithRedactions` で黒塗り物理焼込済 `image/png` へ変換し、②PDF（`application/pdf`）なら全頁を `D-08`＋`B-09`＋`B-10.generateMintsExhibitPdf` で黒塗り物理焼込・メタデータ除去済 `application/pdf` へ変換したうえで、`redactedForShare: true` として添付する（`sha256`・`byteSize`・`contentBase64` は変換後バイト列で整合させる）。
  - サイズ上限検証：すべての梱包済添付を `D-29.validateShareAttachments(attachments, maxTotalBytes)` へ通す。`maxTotalBytes` は **`mode === 'firestore-link'` で `SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES`（`358,400` バイト = 350 KiB：二重 Base64＋AEAD＋メタ込みで `firestore.rules` 750,000 バイト上限未満を保証）**、**`mode === 'offline-html'` で `SHARE_OFFLINE_MAX_ATTACHMENT_BYTES`（`15,728,640` バイト = 15 MiB）** を厳密適用する。
- **e内容証明 Word（`.docx`）出力 (`exportECertifiedMailDocx`・Rev.2・`REQ-102`)**:
  - 事前検証：①金庫ロック中は `AUTHORIZATION_DENIED`、②トリム後空の `caseId`・規定外 `displayMode`（`'real-name' | 'pseudonym'` 以外）・非オブジェクト `draft` は `INVALID_INPUT`、③対象事案不在は `NOT_FOUND`、④`eCertifiedMailDocxExport` アダプタ未提供時は `INVARIANT_VIOLATION`（ライブ組成ルート `VaultOrchestratorRuntime` では `B-15` を標準バインド）。
  - 仮名出力時（`displayMode === 'pseudonym'`）は `D-19.applyPseudonyms` を表題・日付（指定時）・差出人氏名/住所・受取人氏名/住所・本文の全文字列へ適用したうえで `D-24.evaluateECertifiedMail` へ引き渡す（非文字列フィールドがある場合は変換せず `D-24` の `INVALID_INPUT` 検証へ委ねる）。
  - `D-24.evaluateECertifiedMail` が `err` を返した場合はそのまま返却し、`plan.compliant !== true` の場合は `.docx` を生成せず `INVARIANT_VIOLATION`（`details: { issues: plan.issues, estimatedPages: plan.estimatedPages }`）を返却する。
  - 規格適合時のみ `O-05` 進捗報告付きで `B-15.generateDocx({ plan, fileNameBase })` を呼び出し、`{ plan, docx }` を返す。
- 全長時間出力処理（PDF/Excel/ZIP/e内容証明 `.docx`/共有暗号化）で必ず `O-05` 進捗バーへリアルタイム報告する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-08`, `D-12`, `D-13`, `D-18`, `D-19`, `D-23`, `D-24`, `D-25`, `D-29`, `B-01`, `B-02`, `B-06`, `B-09`, `B-10`, `B-11`, `B-12`, `B-14`, `B-15`, `O-05`。
- **交換境界**: 将来的に新たな裁判所電子提出規格（mints 改訂版）や電子署名付き電子内容証明へ対応する場合に、出力調停を AI/法令ガイド（`O-04`）と独立して拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: Phase 1 の `O-04 AiAndOutputOrchestrator` に提出出力と AI/法令ガイドを同居させていた案（さらに内容証明 `D-24`・組織図出力 `D-18`・プレゼン資料 `D-23` の呼び出し口が欠落していた）。Wave 6 Phase 1 初版の `includeAttachments?` / `attachmentEvidenceIds?` 並列オプショナルおよび `firestore-link` 500 KiB 上限案（二重 Base64 で Firestore 750,000B 上限を超過する欠陥）。v1.4 において `B-15` を UI（`OutputAndShareView`）から直接呼出して `O-06` 調停層を迂回する案。
- **棄却理由**: Phase 2 監査で AI/法令ガイドと提出出力/限定共有を分離し、欠落していた `exportCertifiedMail`・`exportOrgOrRelationChart`・`buildPresentationDeck` を明示契約化、さらに `createScopedShare` の戻り値を判別共用体 `ScopedShareCreatedResult` へ引き締めた。差し戻し見直しにて `watermarkText` と `D-29.buildPasscodeBindingSalt` + `derivePasscodeBoundKey` による決定論的パスコード結合鍵暗号化の不変条件を確定した。v1.4（`REQ-102`）では `B-15` を `O-06.exportECertifiedMailDocx` へ接続することで、仮名化適用・規格適合ゲート・`O-05` 進捗報告を一貫保証し、孤立アダプタ（Gate [7] 違反）を防止した。
- **Wave 1 改定記録（REQ-069〜073）**: 紙 PDF の二層処理厳密化・mints ZIP のサニタイズ PDF 化・`SubmissionCaseDataset` の表紙/当事者フィールドを確定。
- **Wave 6 Phase 1 改定記録（REQ-070, REQ-071, REQ-077）**: PDF 原本黒塗りラスタライズ・複数スクショ参考結合（`B-09.stitchImagesWithLayout`）・限定共有への黒塗り済証跡添付梱包＆認証済 `permission` 埋込を `O-06` 契約へ起草。
- **Wave 6 Phase 3 リファクタリング記録（F-08 解消）**: `firestore-link` 添付上限を二重 Base64 膨張に耐える `350 KiB`（`SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES`）へ是正し、添付選択を判別共用体 `ShareAttachmentSelection` へ正規化、黒塗り付 PDF 添付の全頁サニタイズ PDF 化および `combined-reference-with-warning` グループ化規則を確定した。
- **v1.4 Rev.2 改定記録（REQ-102 / Phase 3 F-02 反映）**: 書面内容証明（`exportCertifiedMail`）と完全分離した `exportECertifiedMailDocx`（`D-19`＋`D-24`＋`B-15`＋`O-05`）を追加し、§2.1 `INVARIANT_VIOLATION` および `displayMode` / `draft` 検証境界を厳密化。

## 6. ステータス（v1.4 Rev.2）
- **現在フェーズ**: v1.4 Rev.2 Phase 3（IFリファクタリング・F-02 反映済・Phase 2 再監査対象）。
