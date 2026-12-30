# Wave 3 テスト設計書：金銭台帳・銀行明細一括取込・SVG / 日本語 PDF 出力（Phase 4 SSOT）

> **位置づけ**: 本書は Wave 3 Phase 2（IF再監査）10 / 10 項目 Pass で確定した個別 IF 定義書（`D-12`・`D-18`・`B-10`・`O-07`）のみを SSOT とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) の **Step 1〜4**（Confirmation / Falsification 2 ペルソナ分離）に従って作成した **Phase 4（テスト設計）** の詳細設計書である。
> **対象要件**: `REQ-054`（組織図・相関図 4 形式出力＆日本語 PDF）、`REQ-057`（契約 `AGR-` 条件拡張）、`REQ-058`（取引 `TX-` 支払/受取者・契約紐づけ）、`REQ-059`（銀行 CSV / PDF 明細取込→残高検算→`TX-` 一括登録）、`REQ-061`（支払計算書日本語 PDF）。
> **編集境界**: 本フェーズでは `*.test.ts` およびプロダクション実装コードを一切編集しない。

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析
- **既存テストファイル**:
  - `src/domain/finance/__tests__/contractPaymentLedgerEngine.test.ts`（既存 `D12-C01〜C04`, `D12-F01〜F04` — 特に `D12-C04` は `parsePassbookOcrText` 戻り値を 5 フィールド厳密 `.toEqual` で検証しているため後方互換維持必須）
  - `src/domain/graph/__tests__/orgAndRelationChartEngine.test.ts`（既存 `D18-C01〜C03`, `D18-F01〜F02`）
  - `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts`（既存 `B10-C01〜C04`, `B10-F01〜F03` — `MINIMAL_VALID_PNG` と `createCourtPdfExportAdapter({ textSheetRasterizer })` 注入パターン確立済）
  - `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`（既存 `O07-C01〜C07`, `O07-F01〜F04` — 実 `D-05` / `D-12` / `D-18` と固定 `ClockPort`・モック `B-01`/`O-03` 構成）
  - 備考: `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts` が `CourtPdfExportAdapter` モックを直接構築しているため、Phase 5（Red）着手時に `generatePaymentStatementPdf` スタブを型整合させる必要がある。

### 2. Step 2：仕様解析・ドメインモデル・状態遷移
- **`D-12 (ContractPaymentLedgerEngine)`**:
  - `PaymentAgreementSpec` に `scheduleType`（`'installment' | 'lump-sum' | 'monthly-recurring'`）・`maturityDateYmd`・`basisRef`・`terminationClauseRef`・`payerActorId`・`payeeActorId` を追加。全 `scheduleType` で月末クランプ月加算式を適用し、`'lump-sum'` は `installmentCount === 1` 固定、`maturityDateYmd` 指定時は `startDateYmd <= 全展開 dueDateYmd <= maturityDateYmd`。
  - `parsePassbookStatement`: 先頭 UTF-8 BOM 除去、RFC 4180 ダブルクォートセル（カンマ含有・`""` エスケープ復元）、全角/和暦正規化、正規化摘要 `memo` を含む `PassbookStatementRow[]` 返却。`parsePassbookOcrText` は 5 項目 `PassbookRow[]` のまま BOM/クォート対応。
  - `buildTransactionsFromPassbookRows`: `direction`（`'deposits-only' | 'withdrawals-only' | 'both'`）に従い 0 円を除外、双方正値行は入金→出金順で 2 件生成、`sourceEvidenceId` 指定時は `${sourceEvidenceId}#row${row.rowIndex}` を付与。結果 0 件は `INVALID_INPUT`。
- **`D-18 (OrgAndRelationChartEngine)`**:
  - `generateChartSvgMarkup`: 純粋文字列 SVG 構築（DOM/Canvas ゼロ）。`'org-hierarchy'` は親子深さ配置（循環安全訪問管理）、`'actor-network'` は存在端点の関係線を `relationId` 昇順描画（根拠なし破線 `stroke-dasharray="5,4"`＋`[要裏付け]`、未存在端点安全スキップ）。全出力文字列厳格 XML エスケープ、最小 `760×320`。
- **`B-10 (CourtPdfExportAdapter)`**:
  - 3 段階描画優先順位：`unicodeFontProvider` ＞ `textSheetRasterizer`（`rasterizeTextSheetToPages` 優先、`maxLinesPerPage: 44`） ＞ ヘッドレス複数頁 Helvetica。
  - `generateChartPdf`: `textSheetRasterizer` 注入時は 1 頁目に縦横比保持 PNG、2 頁目以降に日本語ヘッダ＋全 `relationSummaryLines`（空配列時は `['（関連明細なし）']`）を複数頁分割描画。ヘッドレス時も無言行切捨てなし。
  - `generatePaymentStatementPdf`: ダミー画像不要。`[...summaryLines, ...(tableLines ? ['--- 明細一覧 ---', ...tableLines] : []), ...(disclaimerNote ? ['--- 注記 ---', disclaimerNote] : [])]` を 3 段階優先順位で A4 出力し全メタデータを物理クリア。
- **`O-07 (CaseAnalysisAndLedgerOrchestrator)`**:
  - `importPassbookStatementAndRecordTransactions`: 状態遷移 `解錠・事案ガード → snapshot 参照実在検証(AGR/ACT) → D-12解析 → D-12残高検算 → discrepancyPolicy 判定('reject' 時 INVARIANT_VIOLATION + details) → D-12候補生成 → D-05非衝突 TX- 採番 → B-01 CK 暗号化 → O-03 永続化 → snapshot(actualTransactions + actorLinkedEntities) 原子更新`。

### 3. Step 3：Confirmation テストマトリクス（仕様準拠）

| Case ID | 対象部品 | 検証シナリオ（Happy Path・全組合せ・不変条件充足） | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D12-C05** | `D-12` | `expandPaymentSchedule` に `scheduleType` 全 3 種（`'installment'` / `'lump-sum'` / `'monthly-recurring'`）、最終期日ちょうど `maturityDateYmd`、各正当 `basisRef`（`E-001#p2` / `MSG-20260425-0001` / `DOC-001`）、`terminationClauseRef`（`E-001#clause5` / `#clause12`）、異なる `payerActorId`/`payeeActorId` を指定 | 全件 `ok: true`・月末クランプ済予定 `TX-` を決定論展開 |
| **D12-C06** | `D-12` | `parsePassbookStatement` に UTF-8 BOM（`\uFEFF`）＋RFC 4180 クォートセル（`"50,000"`, `"振込, 山田 ""太郎"""`）CSV、4 列 CSV、および全角/和暦 OCR テキストを入力し、`parsePassbookOcrText` の 5 フィールド後方互換および `auditPassbookBalances` 連結検算を確認 | `memo` が正確に抽出・アンエスケープされ、整数円残高検算 `balanced: true`、`parsePassbookOcrText` は 5 項目維持 |
| **D12-C07** | `D-12` | `buildTransactionsFromPassbookRows` を 3 種 `direction`（`'deposits-only'` / `'withdrawals-only'` / `'both'`）で実行（0 円行・同一行入出金双方正値・`sourceEvidenceId: 'E-010'`・`agreementId`・`ACT-`・カスタム `kind` 含む） | 0 円スキップ・双方正値行は入金→出金順で 2 件・`E-010#rowN` 付与・全属性引き継ぎ |
| **D12-C08** | `D-12` | `reconcileMn` へ正当な `agreementId`・`payerActorId`・`payeeActorId`・`memo` 付 `ActualTransaction[]` を入力 | `ok: true`・`totalExpectedYen === totalPaidYen + totalUnpaidYen` |
| **D18-C04** | `D-18` | `generateChartSvgMarkup` を `'org-hierarchy'`（親子階層）と `'actor-network'`（根拠あり実線＋期間・根拠なし破線 `[要裏付け]`）の双方で実行 | `ok: true`・`xmlns="http://www.w3.org/2000/svg"`・`widthPx >= 760`・`heightPx >= 320`・モード別エッジとラベル完全一致 |
| **D18-C05** | `D-18` | `generateChartSvgMarkup` に親子循環（A→B→A）の `'org-hierarchy'` および未存在端点関係線を含む `'actor-network'` を入力 | 無限再帰・例外ゼロで `ok: true`・未存在端点のみ安全スキップした決定論 SVG 返却 |
| **B10-C05** | `B-10` | `createCourtPdfExportAdapter({ textSheetRasterizer })` の `generateChartPdf` に日本語タイトル・サブタイトル・60 行超 `relationSummaryLines`（および空配列ケース）を入力 | 1 頁目図表 PNG＋2 頁目以降 `rasterizeTextSheetToPages` 複数頁分割（全 60 行保持・`?` 置換なし・空配列時は `（関連明細なし）`）・メタデータ全空 |
| **B10-C06** | `B-10` | ヘッドレス `courtPdfExportAdapter.generateChartPdf` に 60 行超 `relationSummaryLines` を入力 | 1 頁上限で切捨てず 2 頁以上の `%PDF-` を生成しメタデータ全空 |
| **B10-C07** | `B-10` | `generatePaymentStatementPdf` を `textSheetRasterizer` 注入時（60 行超明細＋`disclaimerNote`）およびヘッドレス時で実行 | ダミー画像なしで `'--- 明細一覧 ---'`・`'--- 注記 ---'` 連結＋複数頁分割 `%PDF-` 生成・メタデータ全空 |
| **O07-C08** | `O-07` | `importPassbookStatementAndRecordTransactions` で BOM/クォート付銀行 CSV を解析→検算合格→既存予定/実績 `TX-` と非衝突な `TX-YYYYMMDD-NNNN` 採番→CK 暗号化保存→`actorLinkedEntities` 同時更新→`buildActorDossier` 照会 | `ok: true`・重複ゼロ採番・CK 永続化 1 回・`buildActorDossier` に新規 `TX-` 反映 |
| **O07-C09** | `O-07` | 残高不連続明細に対し `discrepancyPolicy: 'allow-with-user-confirmation'` を明示指定して実行 | `ok: true`・`audit.balanced === false`・`audit.discrepancyRowIndexes` 一致・`recordedTransactions` 登録済 |

### 4. Step 2 補足（明示した仮定）
- `B-10` のテスト環境には日本語 TrueType フォントバイナリを同梱していないため、日本語非文字化けの自動検証は `textSheetRasterizer` ポートへ渡される生日本語文字列・頁分割数・生成 PDF 頁数およびメタデータ全空を検証対象とする。
- 銀行 PDF からのテキスト抽出（`B-09.extractOcrText`）およびパスワード保護 PDF 検出（`B-09.inspectPdf`）は既存 `B09-C06`/`B09-F06`/`B09-F08` で網羅検証済であるため、Wave 3 では抽出後テキストを受け取る `D-12`・`O-07` の契約を独立検証する。

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊・境界攻撃

### 5. Step 4：11 項目エッジケースチェックリスト監査

| # | エッジケース分類 | Wave 3 対象検証ケース | 対応 Case ID |
| :-: | :--- | :--- | :--- |
| 1 | Null / Empty / Blank | 空文字列 `basisRef`/`terminationClauseRef`、空 `rows`、空 `actors`、空白 `title`、双方空 `summaryLines`/`tableLines` | `D12-F05`, `D12-F06`, `D18-F03`, `B10-F04`, `O07-F06` |
| 2 | 最小値 / 最大値 / 範囲外 | `lump-sum` で `installmentCount: 2`、展開最終期日が `maturityDateYmd` を 1 日超過、`#clause0`、60 行超複数頁境界 | `D12-F05`, `B10-C05`, `B10-C06`, `B10-C07` |
| 3 | フォーマット / 文字コード / TZ | UTF-8 BOM・RFC 4180 クォート内カンマ/二重引用符・全角/和暦・不正暦日 `2026-02-30`・小数/負数金額・不正統一 ID 形式 | `D12-C06`, `D12-F05`, `D12-F06`, `D12-F07`, `O07-F06` |
| 4 | 重複データ / 一意性制約違反 | 支払者＝受取者同一 `ACT-`、重複 `actorId`、既存予定/実績 `TX-` と同日連番衝突回避 | `D12-F05`, `D12-F06`, `D12-F07`, `D18-F03`, `O07-C08` |
| 5 | 競合状態 / 同時更新 | `O-07` バッチ採番内で同日複数行の連番競合ゼロ（`0001`→`0002`→`0003`） | `O07-C08` |
| 6 | リトライ / タイムアウト / 部分失敗 | `B-10` ラスタライザポート例外時の `EXTERNAL_IO_ERROR` 変換、`O-07` 永続化失敗時ロールバック | `B10-F04`, `O07-F06` |
| 7 | ロールバック / 整合性破綻 | 残高不連続明細の既定拒否（保存 0 回・スナップショット無改変）、親子循環 SVG 無限再帰防止 | `D18-C05`, `O07-F05`, `O07-F06` |
| 8 | 外部サービス障害 / 遅延 | `textSheetRasterizer` 拒否、`O-03.persistEncryptedEntity` 失敗伝播 | `B10-F04`, `O07-F06` |
| 9 | 権限エラー / 期限切れ / 論理削除 | 金庫ロック中 `AUTHORIZATION_DENIED`、未存在事案/契約/人物 `NOT_FOUND` | `O07-F06` |
| 10 | 大容量データ / メモリ枯渇 | 60 行超の組織図関係サマリ・支払計算書明細の複数頁自動分割（無言切捨てゼロ） | `B10-C05`, `B10-C06`, `B10-C07` |
| 11 | セキュリティ攻撃ベクトル | SVG への `<script>`・属性インジェクション（`" onload="..."`）完全 XML エスケープ、PDF メタデータ全項目物理クリア | `D18-F04`, `B10-C05`, `B10-C07` |

### 6. Step 4：Falsification テストマトリクス（破壊的テスト）

※ 外部コンテキスト（例：`D-18` へ渡す前に `D-19` で仮名化済であること）の違反は下位部品のテスト対象から除外する。

| Case ID | 対象部品 | 攻撃・破壊シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D12-F05** | `D-12` | `expandPaymentSchedule` に不正契約条件（`lump-sum`＋`installmentCount: 2`、未知 `scheduleType`、`maturityDateYmd` 不正暦日 / `< startDateYmd` / 最終期日 1 日不足、空/不正 `basisRef`、`#clause0`・`clause5`、不正 `ACT-`、同一 `payerActorId === payeeActorId`）を `it.each` で投入 | 全件 `ok: false` + `INVALID_INPUT` |
| **D12-F06** | `D-12` | `buildTransactionsFromPassbookRows` に空配列、全行 0 円、フィルタ後 0 件（入金のみ行へ `'withdrawals-only'`）、未知 `direction`、不正 `sourceEvidenceId`/`agreementId`/`ACT-`、同一 `payerActorId === payeeActorId`、不正暦日/負数/小数金額行を `it.each` で投入 | 全件 `ok: false` + `INVALID_INPUT` |
| **D12-F07** | `D-12` | `reconcileMn` に不正形式 `agreementId` / `payerActorId` / `payeeActorId` または同一 `payerActorId === payeeActorId` を持つ `ActualTransaction` を投入 | 全件 `ok: false` + `INVALID_INPUT` |
| **D18-F03** | `D-18` | `generateChartSvgMarkup` に空 `actors` 配列、重複 `actorId`、空白 `displayName`、自己関係線（`fromActorId === toActorId`）を `it.each` で投入 | 全件 `ok: false` + `INVALID_INPUT` |
| **D18-F04** | `D-18` | `generateChartSvgMarkup` の `displayName`/`roleTitle`/`relationType`/`basisEntityIds` へ `<script>alert(1)</script>`・`" onload="evil()`・`&<>'` を投入 | `ok: true`・生 `<script` / 未エスケープ `" onload=` が SVG に含まれず XML 実体参照へ完全変換 |
| **B10-F04** | `B-10` | `generatePaymentStatementPdf` に空白 `title`・`summaryLines: []` かつ `tableLines: []` を投入し、さらに `textSheetRasterizer` が例外を投げるケースを検証 | 空入力は `INVALID_INPUT`（ポート呼出 0 回）、ポート例外は `EXTERNAL_IO_ERROR` |
| **O07-F05** | `O-07` | 残高不連続（2 行目改ざん）の銀行 CSV を `discrepancyPolicy` 省略および `'reject'` 明示で投入 | `ok: false` + `INVARIANT_VIOLATION`・`error.details` に `{ discrepancyRowIndexes: [2], parsedRowCount: 2 }`・永続化 0 回・スナップショット無改変 |
| **O07-F06** | `O-07` | ロック中、未存在事案、未存在 `agreementId`/`payerActorId`/`payeeActorId`、不正形式 `sourceEvidenceId`、および `O-03` 永続化失敗時の挙動を検証 | それぞれ `AUTHORIZATION_DENIED` / `NOT_FOUND` / `INVALID_INPUT` / `EXTERNAL_IO_ERROR`・永続化失敗時もスナップショット無改変 |

### 7. Mutation Testing 観点の自己レビュー
- **境界変異（`<=` ↔ `<`）**: `maturityDateYmd === lastDueDateYmd`（`D12-C05`）と 1 日不足（`D12-F05`）の双方を検証し境界反転ミュータントを殺傷。
- **条件省略変異（`discrepancyPolicy` 既定反転）**: `discrepancyPolicy` 省略と `'reject'` 明示の双方で拒否＋永続化 0 回を検証（`O07-F05`）。
- **サイレント切捨て変異（`break` 残存）**: `B-10` で 60 行（1 頁上限 44 行超）を渡し 2 頁以上生成および 60 行目の文字列到達を検証（`B10-C05`/`B10-C06`/`B10-C07`）。
- **XSS エスケープ欠落変異**: `D-18` でノード名・役職・関係名・根拠 ID 全箇所へ XML 特殊文字を投入し、`not.toContain('<script')` と `toContain('&lt;script&gt;')` の双方で殺傷（`D18-F04`）。
