# Wave 1 詳細テスト設計書（セキュリティ・保全・提出出力強化）

> **フェーズ**: Phase 4（テスト設計 — テストコード未着手）
> **SSOT（Phase 2 再監査 10/10 確定済）**:
> - [`00-common-contracts.md`](../interfaces/00-common-contracts.md)
> - [`D08`](../interfaces/D08-redaction-recipe-engine.md) / [`D23`](../interfaces/D23-exhibit-numbering-and-brief-engine.md) / [`D28`](../interfaces/D28-vault-backup-serializer.md) / Store `S-02`（`src/store/services/vaultBackupSerializer.contract.ts`, `src/store/contracts.ts`）
> - [`B09`](../interfaces/B09-browser-ocr-pdf-inspect-adapter.md) / [`B10`](../interfaces/B10-court-pdf-export-adapter.md)
> - [`O03`](../interfaces/O03-sync-and-preservation-orchestrator.md) / [`O04`](../interfaces/O04-ai-and-legal-guidance-orchestrator.md) / [`O06`](../interfaces/O06-submission-and-share-orchestrator.md)
> **対象要件**: `REQ-016`, `REQ-036`, `REQ-066`, `REQ-069`, `REQ-070`, `REQ-071`, `REQ-072`, `REQ-073`（[`docs/REQUIREMENTS_CHECKLIST.md`](../REQUIREMENTS_CHECKLIST.md)）
> **準拠規範**: [`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md)（Step 1〜4・Confirmation / Falsification 2ペルソナ分離・11項目チェックリスト・Mutation Testing 自己レビュー）

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析（設計着手前調査）

既存テスト資産（計 9 ファイル）を事前調査した結果、以下の構造・規約・未カバー差分を確認した。

| 対象部品 | 既存テストファイル | 既カバー範囲 | Wave 1 未カバー領域（本設計対象） |
| :--- | :--- | :--- | :--- |
| `D-08` | `src/domain/evidence/__tests__/redactionRecipeEngine.test.ts` | `D08-C01..C03`, `D08-F01..F03` | `RedactionBox.basisLawIds` 検証、必須 `redactionDetails` 出力（0件時 `[]`） |
| `D-23` | `src/domain/output/__tests__/exhibitNumberingAndBriefEngine.test.ts` | `D23-C01..C03`, `D23-F01` | `ExhibitSourceItem.redactionDetails` → `EvidenceDescriptionRow.redactionDetails` 欠落なし転記 |
| `D-28` | `src/domain/backup/__tests__/vaultBackupSerializer.test.ts` | `D28-C01`, `D28-F01..F02` | v2 `encryptedBlobs` 含有・`manifestSha256` 範囲拡張・v1 後方互換・Blob 汚染/改ざん拒否 |
| `S-02` | `src/store/services/__tests__/vaultServices.test.ts` | `S-02` v1 基礎 1 ケース | v2 判別共用体（`manifestSha256`・`encryptedBlobs` 必須）・v1 後方互換・改ざん `CRYPTO_AUTH_FAILED`・汚染 `PARSE_FAILED` |
| `B-09` | `src/adapters/media/__tests__/browserOcrAndPdfInspectAdapter.test.ts` | `B09-C01..C06`, `B09-F01..F06` | `rasterizeTextSheetToPages` 複数ページ分割、`rasterizePageWithLayout`（用紙サイズ優先順位・`a4-split` 閾値 `> 1.485`・32頁上限・PDF ラスタライズ） |
| `B-10` | `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts` | `B10-C01`, `B10-F01..F02` | `CourtPdfExportAdapterDeps` による日本語文字化け/52行切捨て解消、PDF 原本ページ埋込、`generateMintsExhibitPdf`（A4/A3 統一・メタデータ物理除去）、`PASSWORD_PROTECTED_PDF` |
| `O-03` | `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts` | `O03-C01..C03`, `O03-F01..F02` | `updateEvidenceLastVerifiedAt` 永続化、`exportAllEncryptedBlobs` / `restoreEncryptedBlobs` 連携、破損バックアップ時ロールバック |
| `O-04` | `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts` | `O04-C01..C03`, `O04-F01..F02` | `proposeCanvasDiffWithAi` における外部 AI 送信前承認・SSRF 遮断・ローカル LLM 直行・`O-05` 進捗報告 |
| `O-06` | `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts` | `O06-C01..C04`, `O06-F01..F03` | 紙 PDF の `redactionDetails`/表紙項目/`B-09.rasterizePageWithLayout`/PDF 原本連携、mints ZIP の未加工原本直接格納禁止・A4/A3 PDF 化・実当事者 CSV |

- **踏襲するテスト規約**: `Vitest`・`AAA` パターン・`1 テスト 1 責務`・決定論 Fixture（固定 `ClockPort` / `CsprngPort`）・ポート DI モック（`vi.fn()`）・テスト名プレフィックス `[Confirmation]` / `[Falsification #N]`。

---

### 2. Step 2：仕様解析・ドメインモデル・状態遷移・仮定

#### 2.1 主要不変条件と判定表
1. **バックアップスキーマ判定表（`D-28` / `S-02` / `O-03`）**:
   - 出力時: 常に v2（`D-28`: `version: 2` / `S-02`: `format: 'shokoban-vault-backup-v2'`）。`encryptedBlobs` 未指定時は `{}` で正規化し、`manifestSha256` は全チャンク＋`encryptedBlobs` から決定論的に算出。
   - 読込時:
     - v1（後方互換）: `encryptedBlobs` なしを許可し、`D-28` では `encryptedBlobs: {}` へ正規化。
     - v2: `manifestSha256` と `encryptedBlobs` を必須とし、1 文字でも改ざんされていれば復元前拒否（`D-28`: `INVARIANT_VIOLATION` / `S-02`: `CRYPTO_AUTH_FAILED`）。
2. **`B-09.rasterizePageWithLayout` 用紙サイズ・`a4-split` 判定表**:
   - 有効 `paperSize`: 明示 `paperSize` > (`layoutMode === 'a3-merge'` → `'A3'`) > (`layoutMode === 'a4-split' | 'a4-sequential-recommended'` → `'A4'`) > `'original'`。
   - `a4-split` 縦長判定: `height / width > 1.485` のときのみ A4 縦比率で上端から重なりなくスライス分割（最大 32 枚、33 枚以上は `SIZE_LIMIT_EXCEEDED`）。
3. **`B-10` 二層 PDF ＆ mints PDF 判定表**:
   - `rasterize-burn-in-no-text-layer`: PNG 画像のみ描画、テキスト描画命令 0 回、`transparentOcrText` 実行時混入は即 `INVARIANT_VIOLATION`。
   - `preserve-with-transparent-ocr-layer`: PNG / JPEG / `application/pdf` をそのまま埋込（PDF の `sourcePdfPageIndex` 省略時は `pageNumber - 1`、暗号化 PDF は `PASSWORD_PROTECTED_PDF`）、`transparentOcrText` あり時のみ透明テキスト層（opacity 0）を付与。
   - `generateMintsExhibitPdf`: 全ページを `A4` または `A3` へ統一し、PDF メタデータ（Title/Author/Subject/Keywords/Producer/Creator）を物理クリア。
4. **`O-04.proposeCanvasDiffWithAi` 送信承認ゲート判定表**:
   - `transport === 'cloud-direct' | 'cloud-relay'`: `D-31` SSRF 検証 Pass ＆ `context.isExternalAiSendApproved(profileId) === true` 必須（未承認は `AUTHORIZATION_DENIED`、SSRF 違反は `SSRF_BLOCKED` で `B-08` 呼出 0 回）。
   - `transport === 'local-llm'`: 外部通信なしのため承認ゲート不要で進行し、トークン化・引用検証・`O-05` 進捗報告を実行。
5. **明示した仮定（Missing Requirements の確定事項）**:
   - Node.js（Vitest）環境ではブラウザ `OffscreenCanvas` / `HTMLCanvasElement` が存在しないため、`B-09` のポート内部描画詳細のうち実 Canvas 2D コンテキストを要する部分は DI ポート（`PageRasterizerPort` / `TextSheetRasterizerPort`）経由で検証し、純粋計算（用紙サイズ優先順位・`a4-split` 枚数計算・ページ分割・`/Encrypt` 検出・入力境界検証）はアダプタ本体で直接検証する。
   - `B-10` の PDF バイナリ検証は `pdf-lib`（`PDFDocument.load`）を用いて生成 PDF のページ数・ページ寸法（A4/A3 ポイント値）・メタデータ（`getTitle()` 等が空であること）を客観検証する。

---

### 3. Step 3：Confirmation テストマトリクス（仕様準拠）

| Case ID | 対象部品 | 対象要件 | 検証シナリオ（Arrange / Act / Assert 概要） | 期待結果 |
| :--- | :---: | :---: | :--- | :--- |
| **D08-C04** | `D-08` | `REQ-072` | ① 複数 `basisLawIds` 付黒塗りレシピを `validateRecipe`・`summarizeForEvidenceDescription` へ渡す。② 黒塗り 0 件レシピを `summarizeForEvidenceDescription` へ渡す | ① `ok: true`、`redactionDetails` に各ページ番号・理由・根拠法令配列が欠落なく格納。② `redactionDetails` が `[]`（非 `undefined`） |
| **D23-C04** | `D-23` | `REQ-072` | `redactionDetails`（複数黒塗り詳細）と実 `lastVerifiedAtIso` を持つ `ExhibitSourceItem[]` で `buildEvidenceDescriptionRows` を実行 | 返却 `EvidenceDescriptionRow.redactionDetails` が元配列と完全一致し、`lastVerifiedAtIso`・`sha256`・`basisLawIds`・`auditHistorySummary` を欠落なく保持 |
| **D28-C02** | `D-28` | `REQ-016` | ① `encryptedBlobs` 付で `serializeArchive` → `parseAndValidateArchive` を往復（v2）。② 旧 v1 形式 JSON を `parseAndValidateArchive` で読込 | ① `header.version === 2`、`encryptedBlobs` 完全復元、`manifestSha256` 一致。② v1 が `ok: true` かつ `encryptedBlobs: {}` で正規化復元 |
| **S02-C02** | `S-02` | `REQ-016` | ① `encryptedBlobs` あり/省略の双方で `assembleBackup` → `validateBackupStructure` を実行。② 旧 `format: 'shokoban-vault-backup-v1'` を `validateBackupStructure` へ渡す | ① `format: 'shokoban-vault-backup-v2'`・64桁 hex `manifestSha256`・`encryptedBlobs`（省略時 `{}`）を返却し検証通過。② v1 も後方互換で `ok: true` |
| **B09-C07** | `B-09` | `REQ-069` | `lines` が 120 行・`maxLinesPerPage: 48` の日本語シートを `rasterizeTextSheetToPages` へ渡す（① 専用ポート実装あり、② `rasterizeTextSheetToPng` のみ実装のフォールバック双方） | 無言切り捨てゼロで全 120 行が 3 ページ（48 / 48 / 24 行）へ自動分割され、`RasterizedPngResult[]` 長さ 3 を返却 |
| **B09-C08** | `B-09` | `REQ-071`, `REQ-073` | `rasterizePageWithLayout` に `layoutMode`（`a3-merge` / `a4-split` / `a4-sequential-recommended` / `original`）と明示 `paperSize` の組合せを `it.each` で渡し、有効用紙サイズ解決と縦長画像の複数枚 A4 分割を検証 | 明示 `paperSize` 最優先、未指定時は `a3-merge → A3`・`a4-* → A4`・その他 `original` がポートへ正確に委譲され、複数枚 PNG 配列を返却 |
| **B10-C02** | `B-10` | `REQ-069`, `REQ-072` | `createCourtPdfExportAdapter({ textSheetRasterizer })` へ日本語 `caseTitle`/`courtName`/`postageBreakdownNote`/`originalChecklistItems` および 60 行超の `evidenceDescriptionRows`（`redactionDetails`・`lastVerifiedAtIso` 付）を渡して `generateSubmissionPdf` を実行 | `rasterizeTextSheetToPages` が呼び出され、表紙必須項目・個別黒塗り理由・根拠法令・検証日時が全行渡され、有効 `%PDF-` 複数ページ PDF を生成 |
| **B10-C03** | `B-10` | `REQ-070`, `REQ-071` | `pdf-lib` で作成した 2 ページ実 PDF バイト列を `sourceMimeType: 'application/pdf'`（`sourcePdfPageIndex` 省略時 `pageNumber - 1` と明示指定の双方）＋ `transparentOcrText` で渡し、黒塗り焼込 PNG ページと混在させて `generateSubmissionPdf` を実行 | 有効な `%PDF-` が生成され、原本 PDF ページと黒塗り焼込 PNG ページが正しい総ページ数で組み込まれる |
| **B10-C04** | `B-10` | `REQ-073` | `generateMintsExhibitPdf` を `paperSize: 'A4'` および `'A3'` で実行し、生成バイナリを `PDFDocument.load` で再読込して寸法とメタデータを検証 | 各ページ寸法が A4（595×842pt 近傍）または A3（842×1191pt 近傍）へ統一され、`Title`/`Author`/`Subject`/`Keywords`/`Producer`/`Creator` がすべて未設定/空 |
| **O03-C04** | `O-03` | `REQ-016`, `REQ-036` | ① 正常証跡 `E-001` と破損証跡 `E-002` の混在事案で `runBatchOriginalHashReverification` を実行。② `exportAllEncryptedBlobs` 付きコンテキストで `exportFullEncryptedBackup` → `restoreFullEncryptedBackup` を実行 | ① `updateEvidenceLastVerifiedAt('case-1', verifiedAtIso, ['E-001'])` のみ呼出（破損 `E-002` は更新しない）。② バックアップ JSON に `encryptedBlobs` が含まれ、復元時に `restoreEncryptedBlobs` へ同一 Blob 群が渡される |
| **O04-C04** | `O-04` | `REQ-066` | ① 承認済外部クラウドプロファイルで `proposeCanvasDiffWithAi` を実行。② `transport: 'local-llm'` かつ `isExternalAiSendApproved = () => false` で `proposeCanvasDiffWithAi` を実行 | ①② 双方で `ok: true`、送信プロンプトに生実名なし、引用整合検証実行、`uiFeedback.beginTask` / `finishTask` 呼出済 |
| **O06-C05** | `O-06` | `REQ-070`, `REQ-071`, `REQ-072` | `courtName`/`postageHintYen`/`postageBreakdownNote`/`originalChecklistItems` および `basisLawIds` 付黒塗り＋非黒塗り PDF ページを含む事案で `exportSubmissionPdf` を実行 | `D-13` 算出連動 `stampFeeYen`・表紙必須項目・`redactionDetails` が `B-10` へ欠落なく渡され、黒塗りページは `B-09.rasterizePageWithLayout` 経由、非黒塗り PDF ページは `sourceMimeType: 'application/pdf'`＋`transparentOcrText` で渡される |
| **O06-C06** | `O-06` | `REQ-073` | `multiPartyRows` と黒塗りレシピ付原本を持つ事案で `exportMintsZipBatches`（`displayMode: 'pseudonym'`）を実行 | 全証跡が `B-09.rasterizePageWithLayout` → `B-10.generateMintsExhibitPdf` を経由して変換後バイト列のみ `B-12` へ渡され（生 `fileBytes` 非格納）、`multiPartyCsvText` に仮名化済の実当事者区分・郵便番号・住所が出力される |

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊検証

### 4. Step 4：エッジケース 11 項目チェックリスト ＆ 破壊シナリオ

※ 各 IF 定義書 §3.1 の「外部コンテキスト（呼び出し元事前条件）」違反は対象外とし、内部不変条件および上位オーケストレータのガードのみを対象とする。

| # | エッジケース分類 | Wave 1 適用破壊シナリオ（Case ID） |
| :-: | :--- | :--- |
| 1 | Null / Empty / Blank | `D08-F04`（空白 `basisLawIds`）、`B09-F07`（空白 `heading`）、`B10-F03`（空 `exhibitLabel` / 空 `pages`）、`S02-F02`（v2 必須項目欠落） |
| 2 | 最小値 / 最大値 / 範囲外 | `B09-F07`（`maxLinesPerPage` = `9 / 81 / 0 / NaN`、`dpi` = `71 / 601`）、`B09-F08`（`exhibitStampLabel` 81 文字、`pageNumber = 0`）、`B10-F03`（`sourcePdfPageIndex = -1` / ページ数超過） |
| 3 | フォーマット / 文字コード / ロケール | `D28-F03` / `S02-F02`（不正エンベロープ構造・未対応バージョン）、`B09-F08`（非対応 MIME）、`B10-C02`（日本語マルチバイト文字化け防止） |
| 4 | 重複データ / 一意性制約 | `D23-F02`（`assigned` と `sources` の ID 不整合） |
| 5 | 競合状態 / 同時更新 | 既存 `O03-F01` でカバー済（Wave 1 追加なし） |
| 6 | リトライ / タイムアウト / 部分失敗 | `O03-F03`（`updateEvidenceLastVerifiedAt` 永続化失敗時のエラー伝播・タスク失敗通知）、`O06-F04`（変換途中失敗時の即中断） |
| 7 | ロールバック / 整合性破綻 | `O03-F03`（破損 v2 バックアップ復元拒否時に既存チャンク/Blob 書込 0 回） |
| 8 | 外部サービス / ランタイム障害 | `B09-F07`（`TextSheetRasterizerPort` 例外 → `EXTERNAL_IO_ERROR`）、`O06-F04`（`B-09`/`B-10` 障害時に生バイナリへフォールバックせず中断） |
| 9 | 権限エラー / 承認未完了 | `O04-F03`（`proposeCanvasDiffWithAi` 外部 AI 未承認 → `AUTHORIZATION_DENIED`・`B-08` 呼出 0 回） |
| 10 | 大容量データ / 上限超過 | `B09-F08`（`a4-split` 33 ページ超過 → `SIZE_LIMIT_EXCEEDED`）、`B09-C07` / `B10-C02`（120 行超テキストシートの複数ページ化） |
| 11 | セキュリティ攻撃ベクトル | `D28-F03` / `S02-F02`（`encryptedBlobs` 1 文字改ざん・`__proto__`/`constructor`/`prototype` 汚染）、`B09-F08` / `B10-F03`（暗号化 `/Encrypt` PDF 遮断）、`B10-F03`（`generateMintsExhibitPdf` 黒塗りページ `transparentOcrText` 実行時混入 → `INVARIANT_VIOLATION`）、`O04-F03`（Canvas AI SSRF 遮断）、`O06-F04`（mints ZIP 生原本漏洩遮断） |

---

### 5. Step 4：Falsification テストマトリクス（実装の破壊）

| Case ID | 対象部品 | チェック項目 | 破壊シナリオ（異常・境界・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :---: | :--- | :--- |
| **D08-F04** | `D-08` | #1 / #3 | `RedactionBox.basisLawIds` に空文字 `""` または空白 `"   "` を含めて `validateRecipe` および `summarizeForEvidenceDescription` を呼出 | 双方とも `ok: false` + `INVALID_INPUT` |
| **D23-F02** | `D-23` | #1 / #4 | ① `lastVerifiedAtIso: null`・`redactionDetails` 未指定で `buildEvidenceDescriptionRows` を実行。② `assigned` に `sources` へ存在しない `evidenceId` を含める | ① `lastVerifiedAtIso` が `null` のまま維持（時刻捏造なし）。② `ok: false` + `INVALID_INPUT` |
| **D28-F03** | `D-28` | #1 / #3 / #11 | ① v2 アーカイブの `encryptedBlobs` 内暗号文を 1 文字改ざん。② `encryptedBlobs` に `__proto__` / `constructor` キー混入。③ v2 で `encryptedBlobs` 欠落または不正エンベロープ値 | ① `INVARIANT_VIOLATION`（`manifestSha256` 不一致）。②③ `INVALID_INPUT`（`Object.prototype` 無汚染） |
| **S02-F02** | `S-02` | #1 / #3 / #11 | ① `assembleBackup` で生成した v2 オブジェクトの `encryptedBlobs` 内 `ciphertextBase64` を 1 文字改ざん。② v2 で `manifestSha256` または `encryptedBlobs` 欠落。③ `encryptedBlobs` に `constructor` / `__proto__` キーまたは不正スイート混入 | ① `ok: false` + `CRYPTO_AUTH_FAILED`。②③ `ok: false` + `PARSE_FAILED` |
| **B09-F07** | `B-09` | #1 / #2 / #8 | `rasterizeTextSheetToPages` へ空白 `heading`、`dpi: 71 / 601 / NaN`、`maxLinesPerPage: 9 / 81 / 0 / NaN` を渡す；さらに正常入力時のポート例外を発生させる | 境界違反はポート未呼出で `INVALID_INPUT`、ポート例外は `EXTERNAL_IO_ERROR` |
| **B09-F08** | `B-09` | #1 / #2 / #10 / #11 | `rasterizePageWithLayout` へ ① `/Encrypt` PDF、② 非対応 MIME・`pageNumber: 0`・81 文字超過スタンプ・範囲外 DPI、③ `a4-split` で 33 枚超過を返す超縦長画像を渡す | ① ポート未呼出で `PASSWORD_PROTECTED_PDF`。② `INVALID_INPUT`。③ `SIZE_LIMIT_EXCEEDED` |
| **B10-F03** | `B-10` | #1 / #2 / #11 | ① `generateSubmissionPdf` へ `/Encrypt` 暗号化 PDF バイト列または範囲外 `sourcePdfPageIndex`（`-1` / `99`）を渡す。② `generateMintsExhibitPdf` へ空 `exhibitLabel` / 空 `pages` / 実行時キャストで `transparentOcrText` を混入した焼込ページを渡す | 暗号化 PDF は `PASSWORD_PROTECTED_PDF`、範囲外 index・空入力は `INVALID_INPUT`、焼込ページ OCR 混入は `INVARIANT_VIOLATION` |
| **O03-F03** | `O-03` | #6 / #7 / #11 | ① `restoreFullEncryptedBackup` へ `encryptedBlobs` 1 文字改ざん v2 JSON を渡す。② `runBatchOriginalHashReverification` 中に `context.updateEvidenceLastVerifiedAt` が `EXTERNAL_IO_ERROR` を返す | ① `INVARIANT_VIOLATION`・`indexedDbStore.putChunk` と `restoreEncryptedBlobs` の呼出 0 回。② `EXTERNAL_IO_ERROR` を返却し `uiFeedback.finishTask(..., { ok: false })` 通知 |
| **O04-F03** | `O-04` | #9 / #11 | `proposeCanvasDiffWithAi` へ ① `isExternalAiSendApproved = () => false` の外部クラウドプロファイル、② `https://169.254.169.254/...` の SSRF プロファイルを渡す | ① `AUTHORIZATION_DENIED`、② `SSRF_BLOCKED`、双方とも `byoAiClient.complete` 呼出 0 回 |
| **O06-F04** | `O-06` | #6 / #8 / #11 | `exportMintsZipBatches` 実行中に `B-09.rasterizePageWithLayout` または `B-10.generateMintsExhibitPdf` がエラー（`PASSWORD_PROTECTED_PDF` / `SIZE_LIMIT_EXCEEDED`）を返す | 生 `fileBytes` へのフォールバックを行わず即エラー返却、`mintsZipExport.generateBatchZips` 呼出 0 回 |

---

### 6. Mutation Testing 観点によるテスト漏れ自己レビュー

Wave 1 で想定される代表的な欠陥ミューテーションが本設計で確実に殺傷されることを検証した。

1. **ハッシュ対象欠落ミューテーション**: `D-28` / `S-02` で `manifestSha256` 算出から `encryptedBlobs` を除外する変異 → **`D28-F03`・`S02-F02`（`encryptedBlobs` 1 文字改ざん）** で即殺傷。
2. **検証日時捏造ミューテーション**: `O-03` で `updateEvidenceLastVerifiedAt` を呼び忘れる、または破損証跡 ID まで更新してしまう変異 → **`O03-C04`（`passedIds` のみ引数一致検証）** で即殺傷。
3. **52 行無言切り捨て残存ミューテーション**: `B-09.rasterizeTextSheetToPages` / `B-10` で 52 行以降を切り捨てる変異 → **`B09-C07`（120 行 → 3 ページ検証）・`B10-C02`（60 行超渡却検証）** で即殺傷。
4. **mints 生原本スルーミューテーション**: `O-06.exportMintsZipBatches` で変換失敗時または通常時に未加工 `fileBytes` をそのまま `B-12` へ渡す変異 → **`O06-C06`（変換後バイト一致＋生バイト不一致検証）・`O06-F04`（`B-12` 呼出 0 回検証）** で即殺傷。
5. **Canvas AI 無承認送信ミューテーション**: `O-04.proposeCanvasDiffWithAi` で `isExternalAiSendApproved` 判定を欠落させる変異 → **`O04-F03`（未承認時 `AUTHORIZATION_DENIED` ＋ `B-08` 呼出 0 回）** で即殺傷。
6. **黒塗りページ下層 OCR 混入ミューテーション**: `B-10.generateMintsExhibitPdf` で `transparentOcrText` 実行時チェックを欠落させる変異 → **`B10-F03`（`INVARIANT_VIOLATION`）** で即殺傷。
7. **境界 off-by-one ミューテーション**: `maxLinesPerPage`（9/10/80/81）、`a4-split` 上限（32/33 枚）、`sourcePdfPageIndex`（`-1` / `0` / `pageCount`）→ **`B09-F07`・`B09-F08`・`B10-F03`** の境界テストで即殺傷。

---

## Phase 4 完了ゲート
- Step 1（既存テストコンテキスト分析）完了
- Step 2（確定 IF 仕様解析・判定表・仮定明示）完了
- Step 3（Confirmation 担当マトリクス：13 ケース）完了
- Step 4（Falsification 担当マトリクス：10 ケース ＋ 11 項目チェック ＋ Mutation Testing 自己レビュー）完了
- `*.test.ts` およびプロダクションコード：未編集（Phase 4 編集境界厳守）
