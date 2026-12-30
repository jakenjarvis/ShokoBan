# Wave 6 詳細テスト設計書（サブアンカー・ローカル/BYO-AI OCR・PDF黒塗りプレビュー・二層Unicode透明OCR PDF・スクショ参考結合・限定共有添付＆権限実効）

> **位置づけ**: Wave 6 Phase 2 最終再監査（10 / 10 Pass）で確定・ロックされた 8 個別 IF 定義書（`D-05`, `B-08`, `B-09`, `B-10`, `D-29`, `B-14`, `O-04`, `O-06`）のみを SSOT とし、`docs/norms/TEST_GENERATION_GUIDE.md` の Step 1〜4 に基づいて Confirmation（仕様準拠）と Falsification（実装破壊）を分離設計した Phase 4 成果物である。
> **対象要件**: `REQ-030`, `REQ-038`, `REQ-039`, `REQ-040`, `REQ-070`, `REQ-071`, `REQ-077`（7 件）
> **次工程**: Phase 5（Red：失敗テストコード生成 ＆ 失敗実測）の唯一入力。

---

## Stage A（Phase 4: テスト設計）：Confirmation（仕様準拠の確認）

### 1. Context & Existing Tests Analysis（Step 1：既存テスト分析）
Wave 6 対象の 8 部品はいずれも既存テストファイルが存在し、Vitest・AAA パターン・`[Confirmation]` / `[Falsification #N]` プレフィックス・決定論 `CsprngPort`・固定 `ClockPort`・`vi.fn()` ポート注入パターンが確立している。既存ケース ID と重複しない連番で Wave 6 ケースを追記する。

| 部品ID | 既存テストファイル | 既存ケース ID 範囲 | Wave 6 追加ケース ID |
| :---: | :--- | :--- | :--- |
| **D-05** | `src/domain/identity/__tests__/unifiedIdAndBacklinkEngine.test.ts` | `D05-C01..C04`, `D05-F01..F04` | `D05-C05..C07`, `D05-F05..F07` |
| **B-08** | `src/adapters/ai/__tests__/b08ByoAiClient.test.ts` | `B08-C01`, `B08-F01..F02` | `B08-C02..C03`, `B08-F03..F04` |
| **B-09** | `src/adapters/media/__tests__/browserOcrAndPdfInspectAdapter.test.ts` | `B09-C01..C08`, `B09-F01..F08` | `B09-C09..C12`, `B09-F09..F12` |
| **B-10** | `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts` | `B10-C01..C07`, `B10-F01..F04` | `B10-C08..C09`, `B10-F05..F06` |
| **D-29** | `src/domain/share/__tests__/scopedSharePolicyEngine.test.ts` | `D29-C01..C04`, `D29-F01..F03` | `D29-C05..C06`, `D29-F04..F06` |
| **B-14** | `src/adapters/export/__tests__/b14OfflineShareHtmlBuilder.test.ts` | `B14-C01..C03`, `B14-F01..F03` | `B14-C04..C05`, `B14-F04..F05` |
| **O-04** | `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts` | `O04-C01..C08`, `O04-F01..F06` | `O04-C09..C11`, `O04-F07..F09` |
| **O-06** | `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts` | `O06-C01..C06`, `O06-F01..F04` | `O06-C07..C09`, `O06-F05..F07` |

### 2. Requirements & Domain Model（Step 2：仕様解析・ドメインモデル）
- **D-05 (`formatReference` / `parseReference` 強化)**: 全 7 種 `SubAnchorSpec`（`pdf-page`, `audio-range`, `passbook-row`, `clause`, `doc-version`, `law-article`, `heading`）を正規生成（`doc-version` は `#` なしの `DOC-001v2`、`audio-range` は `< 3600` 秒なら `@MM:SS-MM:SS`・`>= 3600` 秒なら `@HH:MM:SS-HH:MM:SS`、同秒可、`subAnchor` 省略時は `anchorOnly: ''`）し、`EntityKind` × `SubAnchorSpec` 許容マトリクス・枝番二重指定禁止・先頭ゼロ/範囲外拒否を強制しつつ `parseReference(formatReference(...).rawRef)` の完全往復不変条件を保証する。
- **B-08 (`complete` マルチモーダル `inlineImage` 拡張)**: `ByoAiInlineImageInput`（`image/png | image/jpeg | image/webp`、生 Base64、`1..2,621,440` バイト = 2.5 MiB）を検証し、OpenAI 互換 / Gemini / Anthropic / Ollama 各プロバイダのネイティブ画像フィールドへ変換し、エラー文へ `apiKey` と `inlineImage.base64Data` を一切露出しない。
- **B-09 (`renderPdfPagePreview` / `stitchImagesWithLayout` / `extractOcrText` 強化 / PDF 原本黒塗りラスタライズ)**: `PdfPageRendererPort` / `PdfTextExtractorPort` / `LocalImageOcrPort` / `ImageStitcherPort` の境界ポート経由で、①PDF ページプレビュー PNG 描画、②`FlateDecode`/CMap 対応 PDF テキスト抽出＋スキャン PDF 2 段階フォールバック（レンダラ＋ローカル画像 OCR → 未提供時は `text: '', confidence: 0, lowConfidence: true`）＋ローカル画像 OCR＋単調整数進捗 `0..100`、③PDF 原本ページの黒塗りラスタライズ焼き込み、④複数スクショ参考結合（`pageNumber === 1` 適用・警告ヘッダ・A4/A3・最大 32 枚上限）を実行する。
- **B-10 (`generateSubmissionPdf` 日本語 Unicode 透明 OCR 層＋`@pdf-lib/fontkit` 自動登録)**: `unicodeFontProvider` が有効な TTF/OTF バイト列を返した際に `@pdf-lib/fontkit` を自動登録して `{ subset: true }` で埋め込み、非黒塗り頁の `transparentOcrText` を `toWinAnsiSafe` で `?` 破壊せずに Unicode のまま `y >= 12` クランプで透明描画（空/空白は描画省略、黒塗り頁は引き続き下層テキストゼロ）。空 `Uint8Array(0)` または破損フォントは `EXTERNAL_IO_ERROR` で即拒否（`null`/未提供のみ Helvetica フォールバック）。
- **D-29 (`validateShareAttachments` / `resolvePermissionCapabilities`)**: 許可 5 MIME（`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`）・重複 `evidenceId` 拒否・`fileName` パストラバーサル/制御文字拒否・生 Base64 検証＋`decodedBytes > 0 && decodedBytes === byteSize`（サイズ詐称防止）・合計上限検証（`SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES = 358,400` / `SHARE_OFFLINE_MAX_ATTACHMENT_BYTES = 15,728,640`）と権限別ケイパビリティ一意解決を純粋検証する。
- **B-14 (`buildSelfContainedHtml` 添付プレビュー＆権限実効制御)**: 単体復号スクリプトが外部 CDN ゼロ・`innerHTML` ゼロ（`createElement` / `textContent` / Blob URL）のまま、認証済内側ペイロードの `permission` を最優先適用し、許可 5 MIME のみ安全描画（`<img>`, `<iframe>`＋`view-only` 時 `#toolbar=0&navpanes=0`, `<pre>.textContent`）、`'view-only'` でダウンロードボタン非生成＋透かしオーバーレイ（既定文言含む）＋`contextmenu`/`user-select` 抑止、`'download-allowed'` でサニタイズ済ファイル名ダウンロードを提供する。
- **O-04 (`runByoAiOcr`)**: 判別共用体 `ByoAiOcrSource`（`text-only` / `image-only` / `image-and-text`）を受け取り、金庫ロック・入力検証・事案存在・明示 `profileId` 不在（`NOT_FOUND`）vs 省略時未登録（`masked-prompt-fallback`）・外部クラウド AI 承認（`isExternalAiSendApproved(profile.profileId)`）・`D-31` SSRF 検証・`D-19` 往復仮名化・未黒塗り原本画像時の独立 `imagePrivacyWarnings` 返却・`O-05` 進捗報告を一貫調停する。
- **O-06 (`exportSubmissionPdf` PDF 黒塗り/スクショ参考結合 ＆ `createScopedShare` 証跡添付梱包/権限実効)**: ①PDF 原本の黒塗りページを `B-09.rasterizePageWithLayout` で焼込 PNG 化、②`combined-reference-with-warning` かつ同一非空 `groupKey` 連続画像群（または単独画像）を `B-09.stitchImagesWithLayout` で連結焼込＋重複なし `warnings` 記録、③`createScopedShare` で判別共用体 `ShareAttachmentSelection`（`none` / `all-safe` / `selected`）に従い、黒塗りレシピ付画像→`B-09.rasterizePageWithRedactions` 焼込 PNG・黒塗りレシピ付 PDF→`D-08`＋`B-09`＋`B-10.generateMintsExhibitPdf` 全頁焼込 PDF へ変換・`B-01.computeDualHashAsync` で変換後 SHA-256 整合・`D-29.validateShareAttachments`（`firestore-link` は `350 KiB`、`offline-html` は `15 MiB`）で検証したうえで認証済暗号ペイロードへ `permission`・`attachments` を格納する。

### 3. State Machine & Decision Table（状態遷移と判定表）

#### 3.1 `O-04.runByoAiOcr` 判定表
| 金庫解錠 | `profileId` 指定 | 解決プロファイル | `transport` | 送信承認 | `imageRedactionState` | 期待結果 |
| :---: | :--- | :--- | :--- | :---: | :--- | :--- |
| `false` | 任意 | — | — | — | — | `err('AUTHORIZATION_DENIED')` |
| `true` | 明示（非空） | `null` | — | — | — | `err('NOT_FOUND')` |
| `true` | 省略 | `null` | — | — | `'unredacted-original'` | `ok({ kind: 'masked-prompt-fallback', imagePrivacyWarnings: [警告] })` |
| `true` | 任意 | あり | `'browser-direct-local'` | 不要 | `'redacted-burn-in'` | `B-08` 直行・復元テキスト・`imagePrivacyWarnings: []` |
| `true` | 任意 | あり | `'cloud-direct'`/`'zero-log-relay'` | `false` | 任意 | `err('AUTHORIZATION_DENIED')`（`B-08` 呼出 0 回） |
| `true` | 任意 | あり | `'cloud-direct'`/`'zero-log-relay'` | `true` | `'unredacted-original'` | `D-31`＋`D-19` 往復・`ok({ kind: 'completed', imagePrivacyWarnings: [警告] })` |

#### 3.2 `O-06.createScopedShare` 添付選択・事前黒塗り・サイズ上限判定表
| `attachmentSelection` | 黒塗りレシピ有無 | 対象 MIME | 事前変換 | `mode` 別上限（`D-29`） |
| :--- | :---: | :--- | :--- | :--- |
| 未指定 / `{ mode: 'none' }` | — | — | なし（`attachments: []`） | — |
| `{ mode: 'all-safe' }` | なし | 許可 5 MIME | 原本バイトそのまま（`redactedForShare: false`） | `firestore-link`: 350 KiB / `offline-html`: 15 MiB |
| `{ mode: 'all-safe' }` | あり | `image/*` | `B-09.rasterizePageWithRedactions` → `image/png`（`redactedForShare: true`） | 同上 |
| `{ mode: 'all-safe' }` | あり | `application/pdf` | `D-08`＋`B-09`＋`B-10.generateMintsExhibitPdf` → 全頁焼込 PDF（`redactedForShare: true`） | 同上 |
| `{ mode: 'all-safe' }` | 任意 | 非許可 MIME（例 `audio/mpeg`） | 安全スキップ（添付対象外） | 同上 |
| `{ mode: 'selected', evidenceIds }` | 任意 | 非存在 ID / 空配列 / 重複 ID | 即拒否（`NOT_FOUND` / `INVALID_INPUT` / `DUPLICATE_ENTITY`） | 暗号化・通信 0 回 |

### 4. Confirmation Test Matrix（Step 3：仕様準拠テストマトリクス）

| Case ID | 対象 | 検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D05-C05** | `D-05` | `formatReference` を全 7 種 `SubAnchorSpec`（`pdf-page`, `audio-range` 短時間＆1時間超＆同秒, `passbook-row`, `clause` 枝番含, `doc-version`, `law-article` 項あり/省略・枝条, `heading` スラッグあり/省略）と `subAnchor` 省略時および `E-001-2` 枝番付で `it.each` 検証する | `doc-version` は `#` なしの `DOC-001v2`、`subAnchor` 省略は `anchorOnly: ''`、全件が正規 `rawRef`/`bracketedRef`/`anchorOnly` を返却 |
| **D05-C06** | `D-05` | `formatReference` が生成した全 7 種 `rawRef` を `parseReference` へ投入し、往復不変条件（同一 `baseId`・`branchNumber`・`subAnchor.kind`）を検証する | 全 7 種で往復 `ok: true` かつ主要属性完全一致 |
| **D05-C07** | `D-05` | `parseReference` が仕様準拠の `DOC-001v2`（`#` なし）と後方互換 `DOC-001#v2`、さらに枝番条項 `AGR-001#clause4-2`・法令枝条 `LAW-001#art404_2-p2`・1時間超音声 `E-001@01:02:03-01:05:00` を正確に解析する | 全件 `ok: true` かつ `DOC-001v2`/`DOC-001#v2` 双方で `kind: 'doc-version', normalizedValue: 'v2'` |
| **B08-C02** | `B-08` | `complete` に `inlineImage`（`image/png` / `image/jpeg` / `image/webp`）を渡し、OpenAI 互換・Gemini・Anthropic・Ollama の 4 プロバイダそれぞれの送信 JSON 構造（`image_url` / `inlineData` / `source.base64` / `images`）と応答正規化を検証する | 全 4 プロバイダで契約どおりのマルチモーダル JSON を送信し応答テキストを返却 |
| **B08-C03** | `B-08` | `complete` へ `MAX_BYO_AI_INLINE_IMAGE_BYTES`（`2,621,440` バイトちょうど）の正当な `inlineImage` を渡し、境界値が許可されることを確認する | `ok: true`・正常送信 |
| **B09-C09** | `B-09` | `renderPdfPagePreview` が非暗号化 PDF の `pageNumber` 検証（`1..totalPages`）と既定 DPI `150` 解決を行い、`pdfPageRenderer` へ委譲して PNG を返す | `ok: true`・`RasterizedPngResult` 返却・`dpi: 150` 委譲 |
| **B09-C10** | `B-09` | `extractOcrText` の新境界ポート動作：①PDF を `pdfTextExtractor` でページ別抽出、②埋込テキスト空頁を `pdfPageRenderer`＋`localImageOcr` で 2 段階スキャン OCR、③未提供時は `text: '', confidence: 0, lowConfidence: true`、④画像に `localImageOcr` を実行し `onProgress` が `0..100` 単調非減少整数で通知される | 全 4 パスが契約どおりに動作し進捗値が単調非減少の `0..100` 整数 |
| **B09-C11** | `B-09` | `rasterizePageWithRedactions` および `rasterizePageWithLayout` へ `application/pdf` 原本を渡した際、`pdfPageRenderer` で対象頁 PNG 化→`rasterizer` で黒塗り/赤枠物理焼込して PNG（配列）を返す | `pdfPageRenderer`→`rasterizer` 連鎖実行・元 PDF バイト無改変 |
| **B09-C12** | `B-09` | `stitchImagesWithLayout` が複数画像（PNG/JPEG/WebP）の `pageNumber === 1` 黒塗り・赤枠、トリム済 `warningHeaderText`・`exhibitStampLabel`、既定 `paperSize: 'A4'` / `dpi: 150` および `'A3'` 指定を `imageStitcher` へ委譲して連結 PNG 配列を返す | `ok: true`・連結 PNG 配列返却・正しい既定/明示パラメータ委譲 |
| **B10-C08** | `B-10` | `unicodeFontProvider` が有効な TTF フォントバイトを返した際、`generateSubmissionPdf` が `@pdf-lib/fontkit` 自動登録＋サブセット埋込を行い、非黒塗り頁の日本語 `transparentOcrText`（複数行・長文含む）を `toWinAnsiSafe` の `?` 置換なしで埋め込み、表紙・証拠説明書・メタデータ全空を保つ | `ok: true`・有効 `%PDF-`・TTF フォント埋込確認・`?` 置換なし・メタデータ全空 |
| **B10-C09** | `B-10` | `unicodeFontProvider` が `null` を返却または未注入の場合は Helvetica＋`toWinAnsiSafe` へ安全フォールバックし、さらに `transparentOcrText` が空白のみの場合は透明 OCR 描画をスキップする | `ok: true`・有効 `%PDF-` 生成・空白 OCR スキップ |
| **D29-C05** | `D-29` | `validateShareAttachments` が許可 5 MIME すべて・デコード後実バイト長と完全一致する `byteSize`・合計上限ちょうど（`358,400` バイト境界および空配列 `[]`）を受理する | `ok: true`・入力と整合する検証済配列返却 |
| **D29-C06** | `D-29` | `resolvePermissionCapabilities` が `'view-only'` と `'download-allowed'` の双方に対して契約どおりの 4 フラグ（`canPreviewAttachments`, `canDownloadAttachments`, `canPrintOrSaveRaw`, `requireWatermarkOverlay`）を返す | 双方の 4 フラグが IF §3.2 と完全一致 |
| **B14-C04** | `B-14` | `buildSelfContainedHtml` が生成したオフライン HTML 内蔵単体スクリプトを DOM モック環境で実行し、実 `CascadeEnvelope` 復号後の `'view-only'` 権限で 5 種許可 MIME の安全描画（`<img>` / `<iframe src="...#toolbar=0&navpanes=0">` / `<pre>.textContent`）・透かしオーバーレイ（指定文言＆未指定時既定文言）・ダウンロードボタン 0 件・`contextmenu`/`user-select` 抑止・`innerHTML` 0 件を検証する | 5 MIME 安全描画・透かし表示・ダウンロードボタン 0 件・`innerHTML` ゼロ |
| **B14-C05** | `B-14` | 同内蔵単体スクリプトの `'download-allowed'` 権限実行で、個別ダウンロードボタン生成・ファイル名サニタイズ（`../secret/a.png` → 安全名）および **認証済内側ペイロード `permission: 'view-only'` が外側改ざん `'download-allowed'` より優先** されることを検証する | `'download-allowed'` で安全名ダウンロード可・内側 `'view-only'` 優先で権限昇格不可 |
| **O04-C09** | `O-04` | `runByoAiOcr` の全 3 種 `ByoAiOcrSource`（`text-only`, `image-only`, `image-and-text`）をローカル LLM および承認済クラウド AI で実行し、`D-19` 往復仮名化（生実名非送信）・`B-08` への `inlineImage` 委譲・`O-05` 進捗報告（開始/完了）を検証する | 3 ソース全件 `kind: 'completed'`・復元テキスト一致・生実名送信ゼロ・進捗報告確認 |
| **O04-C10** | `O-04` | `runByoAiOcr` で `imageRedactionState: 'unredacted-original'` 指定時は `imagePrivacyWarnings` に未黒塗りリスク警告が独立返却され（`residualPiiWarnings` へ混載されない）、`'redacted-burn-in'` および `'text-only'` では `imagePrivacyWarnings: []` となることを検証する | `imagePrivacyWarnings` の正確な分離・型整合 |
| **O04-C11** | `O-04` | `runByoAiOcr` で `profileId` 省略かつ既定プロファイル未登録時、`kind: 'masked-prompt-fallback'` を仮名化プロンプト・`residualPiiWarnings`・`imagePrivacyWarnings` 付で返し、`B-08` を 1 回も呼ばない | `kind: 'masked-prompt-fallback'`・生実名ゼロ・`B-08` 呼出 0 回 |
| **O06-C07** | `O-06` | `exportSubmissionPdf` で ①黒塗り付 PDF 原本ページが `B-09.rasterizePageWithLayout` 経由で `rasterize-burn-in-no-text-layer` として `B-10` へ渡され、②同一 `groupKey` の連続 `combined-reference-with-warning` 画像証跡群が `B-09.stitchImagesWithLayout` で 1 グループ連結焼込されて重複なし `warnings` が返ることを検証する | PDF 黒塗り焼込連携・`stitchImagesWithLayout` 1 回集約・重複なし警告 |
| **O06-C08** | `O-06` | `createScopedShare` で `attachmentSelection: { mode: 'all-safe' }`（画像＋黒塗り付画像＋黒塗り付 PDF＋非許可 MIME 音声混在）を指定し、黒塗り付画像→`B-09` 焼込 PNG、黒塗り付 PDF→`B-10.generateMintsExhibitPdf` 全頁焼込 PDF、変換後 `B-01.computeDualHashAsync` 整合、非許可音声スキップ、認証済ペイロードへの `permission`＆`attachments` 格納を検証する | 黒塗り焼込済添付・変換後 SHA-256 一致・音声スキップ・`permission` 内側格納 |
| **O06-C09** | `O-06` | `createScopedShare` で `attachmentSelection: { mode: 'selected', evidenceIds: ['E-001'] }` および `{ mode: 'none' }`（既定）が期待どおり選択添付のみ・添付 0 件で動作し、`offline-html` は 15 MiB 上限・`firestore-link` は 350 KiB 上限で `D-29.validateShareAttachments` を呼び出す | 選択添付一致・`mode` 別上限適用確認 |

### 5. Missing Requirements（仮定の明示）
- 仮定なし（Wave 6 Phase 2 最終再監査で `F-01`〜`F-08` を全解消し、IF 定義書と `*.contract.ts` で全型・全上限・全エラーコードが一意確定済み）。

---

## Stage B（Phase 4: テスト設計）：Falsification（実装の破壊）

### 6. Edge Cases & Failure Scenarios（11 項目チェックリスト監査）
1. **Null / Empty / Blank**: `D-05` 空 `baseId`/空 `clauseNumber`/空 `articleNum`/空 `headingSlug`、`B-08` 空/0バイト `inlineImage.base64Data`、`B-09` 空 `pdfBytes`/空 `warningHeaderText`/空 `items`/要素空バイト、`B-10` 空 `Uint8Array(0)` フォント、`D-29` 空 `evidenceId`/空 `title`/空 `fileName`/空 `contentBase64`、`O-04` 空 `caseId`/空 `evidenceId`/空 `localDraftText`、`O-06` 空 `evidenceIds`。
2. **Min / Max / Out-of-bounds**: `D-05` `pageNumber <= 0`・`rowNumber <= 0`・`version <= 0`・`audio-range` 負数/逆転/`360000` 秒以上/`MM >= 60`/`SS >= 60`・`headingSlug` 65 文字超過、`B-08` `2,621,441` バイト超過（`SIZE_LIMIT_EXCEEDED`）、`B-09` `pageNumber: 0`/総頁超過/DPI `71`/`601`/`NaN`/`items` 33 件超過/連結結果 33 頁超過、`D-29` `maxTotalBytes` `0`/`-1`/`NaN`/`Infinity`/合計上限 1 バイト超過、`O-06` `firestore-link` 350 KiB 1 バイト超過。
3. **Format / Charset / Locale**: `D-05` 先頭ゼロ表記（`DOC-001v01`, `E-001#p01`, `E-001#row01`, `AGR-001#clause01`, `LAW-001#art01`）・不正 `headingSlug` 記号、`B-08` `data:image/png;base64,...` 混入・空白/改行混入・非 4 倍数 Base64・非対応 `image/gif`、`B-10` 破損フォントバイナリ、`D-29` 不正 `sha256`・不正 Base64・未知 `permission`。
4. **Duplicate / Uniqueness**: `D-05` 既枝番 `E-001-1` への `branchNumber` 二重指定、`D-29` 重複 `evidenceId`（`DUPLICATE_ENTITY`）、`O-06` `selected.evidenceIds` 重複（`DUPLICATE_ENTITY`）。
5. **Race / Concurrent**: 該当なし（純粋計算・単一非同期フロー）。
6. **Retry / Timeout / Partial Failure**: `B-09` ポート例外→`EXTERNAL_IO_ERROR`（未捕捉ゼロ）、`O-04` `B-08` 障害時の `O-05` 失敗通知とエラー伝播、`O-06` 共有添付の黒塗り変換失敗時に未黒塗り原本へフォールバックせず即中断。
7. **Rollback / Invariant Break**: `D-29` 申告 `byteSize` を `10` と偽り実デコード長が大きい場合の詐称検知（`INVALID_INPUT`）、`B-10` 黒塗り焼込頁へ `transparentOcrText` 混入時の即拒否維持、`O-06` 共有変換失敗時に暗号化・Firestore 送信 0 回。
8. **External Service Failure**: `B-09` `pdfPageRenderer`/`pdfTextExtractor`/`localImageOcr`/`imageStitcher` 例外変換、`B-10` `unicodeFontProvider` 例外変換。
9. **Auth / Soft-Deleted**: `O-04` 金庫ロック中・外部クラウド AI 未承認（`AUTHORIZATION_DENIED`）・明示 `profileId` 不在（`NOT_FOUND`）、`O-06` 未存在 `evidenceId` 選択（`NOT_FOUND`）。
10. **Large Data**: `B-08` 2.5 MiB 超過拒否（`A-02` 4 MiB リレー上限保護）、`B-09` 32 頁超過拒否、`B-10` 200 行超透明 OCR テキストの `y >= 12` クランプ収容、`O-06` `firestore-link` 350 KiB 超過拒否（`firestore.rules` 750,000B 保護）。
11. **Security Attack Vectors**: `B-08` エラー文への `apiKey` / `inlineImage.base64Data` 非露出・`cloud-direct` への `validateRelayTargetUrl` SSRF 遮断、`D-29` XSS 危険 MIME（`text/html`, `image/svg+xml`, `application/javascript`）拒否・`fileName` パストラバーサル（`../`, `/`, `\`, NUL）拒否、`B-14` 改ざんペイロード内の `text/html`/`image/svg+xml` 添付描画拒否・外側 `permission` 改ざんによる権限昇格遮断、`O-04` SSRF 遮断＋生実名非送信。

### 7. Falsification Test Matrix（Step 4：破壊的テストマトリクス）

| Case ID | 対象 | チェック項目 | 破壊シナリオ | 期待結果 |
| :--- | :---: | :---: | :--- | :--- |
| **D05-F05** | `D-05` | #1/#3/#4 | `formatReference` へ既枝番 `E-001-1`＋`branchNumber: 2` 重複指定、非 `evidence` への `branchNumber` 指定、および種別不一致組合せ（`E-001`×`doc-version`, `DOC-001`×`clause`, `E-001`×`law-article`, `AGR-001`×`pdf-page`, `ACT-001`×`heading`）を `it.each` で渡す | 全件 `INVALID_INPUT` |
| **D05-F06** | `D-05` | #1/#2/#3 | `formatReference` へ負数/0/非整数（`pageNumber: 0`, `rowNumber: 1.5`, `version: -1`, `startSeconds: -1`, `endSeconds < startSeconds`, `endSeconds: 360000`）、不正 `clauseNumber`（`'01'`, `'1-'`, `''`）・不正 `articleNum`（`'0415'`, `'415_'`）・不正 `headingSlug`（`''`, `'   '`, `'bad slug!'`, 65 文字）を渡す | 全件 `INVALID_INPUT` |
| **D05-F07** | `D-05` | #2/#3 | `parseReference` へ先頭ゼロ・範囲外表記（`DOC-001v0`, `DOC-001v01`, `E-001#p01`, `E-001#row01`, `AGR-001#clause01`, `LAW-001#art01`, `E-001@00:60-01:00`, `E-001@01:00-00:59`, `DOC-001#heading-bad!slug`）を渡す | 全件 `INVALID_INPUT` |
| **B08-F03** | `B-08` | #1/#2/#3/#10 | `complete` へ不正 `inlineImage`（`image/gif`, `data:image/png;base64,AAAA`, 空白/改行混入, 空/0バイト, 不正長 Base64）および `2,621,441` バイト超過（2.5 MiB + 1B）を渡す | 不正形式は `INVALID_INPUT`、上限超過は `SIZE_LIMIT_EXCEEDED`（いずれも `fetchFn` 呼出 0 回） |
| **B08-F04** | `B-08` | #11 | `cloud-direct` へのループバック/内部 IP 指定が `validateRelayTargetUrl` で `SSRF_BLOCKED` になること、および HTTP 500 障害時にエラー文へ `apiKey` と `inlineImage.base64Data` が一切露出しないことを検証する | SSRF は `SSRF_BLOCKED`（`fetchFn` 0 回）、500 エラー文に鍵・画像 Base64 非含有 |
| **B09-F09** | `B-09` | #1/#2/#8/#11 | `renderPdfPagePreview` へ空バイト・非 PDF バイト・`/Encrypt` PDF・`pageNumber: 0`・総頁超過 `pageNumber`・DPI `71`/`601`/`NaN`・`pdfPageRenderer` 例外を渡す | `/Encrypt` は `PASSWORD_PROTECTED_PDF`、破損は `UNSUPPORTED_FORMAT`、範囲外は `INVALID_INPUT`、例外は `EXTERNAL_IO_ERROR` |
| **B09-F10** | `B-09` | #1/#8/#11 | `extractOcrText` へ暗号化 PDF（`PASSWORD_PROTECTED_PDF`）、空バイト/非対応 MIME（`INVALID_INPUT`）、`pdfTextExtractor` 例外および `localImageOcr` 例外（`EXTERNAL_IO_ERROR`）を渡す | 各期待エラーコード返却・未捕捉例外ゼロ |
| **B09-F11** | `B-09` | #1/#2/#10/#11 | `stitchImagesWithLayout` へ空 `items`・33 件超過 `items`・空白 `warningHeaderText`・81 文字超 `exhibitStampLabel`・非許可 MIME（`application/pdf`）・要素空バイト・DPI 範囲外・33 頁超過結果を渡す | 入力違反は `INVALID_INPUT`（ポート未呼出）、33 頁超過は `SIZE_LIMIT_EXCEEDED` |
| **B09-F12** | `B-09` | #8/#11 | `rasterizePageWithRedactions` へ `application/pdf` の暗号化 PDF および `pdfPageRenderer` 例外を渡し、`stitchImagesWithLayout` へ `imageStitcher` 例外を渡す | 暗号化 PDF は `PASSWORD_PROTECTED_PDF`、ポート例外は `EXTERNAL_IO_ERROR` |
| **B10-F05** | `B-10` | #1/#3/#8 | `unicodeFontProvider` が ①空 `Uint8Array(0)`、②破損バイト列（非 TTF）、③Promise reject 例外を返した場合、黙って Helvetica へフォールバックせず必ず `EXTERNAL_IO_ERROR` を返す | 全 3 パターンで `ok: false` + `EXTERNAL_IO_ERROR` |
| **B10-F06** | `B-10` | #10/#11 | 200 行超の日本語長文 `transparentOcrText` が `y < 0` へ逸脱せず PDF 生成成功すること、および黒塗り焼込頁（`rasterize-burn-in-no-text-layer`）へ `transparentOcrText` 実行時混入時は Unicode フォント有効時でも必ず `INVARIANT_VIOLATION` で即拒否されることを検証する | 長文は正常生成（ページ外逸脱なし）、黒塗り OCR 混入は `INVARIANT_VIOLATION` |
| **D29-F04** | `D-29` | #1/#3/#11 | `validateShareAttachments` へ危険 MIME（`text/html`, `image/svg+xml`, `application/javascript`）、パストラバーサル/制御文字 `fileName`（`../a.png`, `a/b.png`, `a\\b.png`, `a\0.png`, 181 文字）、不正 `sha256`、空 `evidenceId`/`title`、未知 `permission`（`resolvePermissionCapabilities`）を渡す | 全件 `INVALID_INPUT` |
| **D29-F05** | `D-29` | #2/#3/#7 | `validateShareAttachments` へ ①申告 `byteSize` を実デコード長より小さく/大きく偽装した添付、②`data:` プレフィックス/空白/不正パディングの `contentBase64`、③`byteSize: 0` / `-1` / `1.5`、④`maxTotalBytes` `0` / `-1` / `NaN` / `Infinity` を渡す | 全件 `INVALID_INPUT`（`byteSize` 詐称による上限すり抜け完全遮断） |
| **D29-F06** | `D-29` | #2/#4/#10 | `validateShareAttachments` へ ①重複 `evidenceId`（`DUPLICATE_ENTITY`）、②複数添付合計が `358,400` バイト（Firestore 上限）を 1 バイト超過（`SIZE_LIMIT_EXCEEDED`）を渡す | 重複は `DUPLICATE_ENTITY`、上限超過は `SIZE_LIMIT_EXCEEDED` |
| **B14-F04** | `B-14` | #11 | 単体復号スクリプトへ改ざん/悪性添付（`text/html`・`image/svg+xml` を含むペイロード）を復号表示させた場合、`<iframe>` / `<img>` / `<script>` のいずれも描画されず安全スキップされることを検証する | 危険 MIME の DOM 生成 0 件・`innerHTML` ゼロ |
| **B14-F05** | `B-14` | #1/#3 | `buildSelfContainedHtml` および `buildOfflineShareZip` へ未知 `permission`（`'admin'` 等）を渡す | 全件 `INVALID_INPUT` |
| **O04-F07** | `O-04` | #1/#3/#9 | `runByoAiOcr` を ①金庫ロック中（`AUTHORIZATION_DENIED`）、②空 `caseId`/空 `evidenceId`/空白 `localDraftText`/未知 `sourceKind`/未知 `imageRedactionState`（`INVALID_INPUT`）、③未存在事案・明示指定 `profileId` 不在（`NOT_FOUND`）で呼び出す | 各期待エラーコード返却・`B-08` 呼出 0 回 |
| **O04-F08** | `O-04` | #9/#11 | `runByoAiOcr` で外部クラウド AI 送信未承認（`isExternalAiSendApproved === false`）または SSRF プライベート IP エンドポイント指定時に `B-08` を 1 回も呼ばずに遮断する | `AUTHORIZATION_DENIED` / `SSRF_BLOCKED`・`B-08` 呼出 0 回 |
| **O04-F09** | `O-04` | #6/#8 | `runByoAiOcr` で `B-08.complete` がエラー（`TIMEOUT` / `SIZE_LIMIT_EXCEEDED` / `EXTERNAL_IO_ERROR`）を返した際、`O-05.failProgress` へ通知して元エラーを正確に伝播する | 元エラーコード返却・`O-05.failProgress` 呼出確認 |
| **O06-F05** | `O-06` | #1/#4/#9 | `createScopedShare` の `attachmentSelection: { mode: 'selected', evidenceIds }` へ ①空配列（`INVALID_INPUT`）、②重複 ID（`DUPLICATE_ENTITY`）、③未存在 ID（`NOT_FOUND`）を渡す | 各期待エラー返却・暗号化/Firestore 呼出 0 回 |
| **O06-F06** | `O-06` | #2/#10/#11 | `createScopedShare` (`mode: 'firestore-link'`) で梱包済添付合計が `SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES`（`358,400` バイト）を 1 バイト超過した場合、`SIZE_LIMIT_EXCEEDED` で拒否し `B-01.encryptBytesAsync` / `B-06` を 1 回も呼ばない | `SIZE_LIMIT_EXCEEDED`・暗号化/送信 0 回 |
| **O06-F07** | `O-06` | #6/#7/#11 | ①`createScopedShare` で黒塗り付証跡の焼込変換（`B-09` または `B-10`）が失敗した際に未黒塗り原本へフォールバックせず即中断（暗号化/送信 0 回）、②`exportSubmissionPdf` で `stitchImagesWithLayout` が失敗した際に生画像へフォールバックせず即中断（`B-10` 呼出 0 回）することを検証する | フォールバックゼロ・エラー伝播・下流呼出 0 回 |

### 8. Risk Assessment（Mutation Testing 観点の自己レビュー）
- **境界変異（`<` vs `<=`、`0` vs `1`、`+1` 超過）**:
  - `D-05`: `endSeconds === startSeconds`（許可）vs `< startSeconds`（拒否）、`359999` vs `360000`、`3599`（`MM:SS`）vs `3600`（`HH:MM:SS`）、`headingSlug` 64 文字 vs 65 文字。
  - `B-08`: `2,621,440` バイトちょうど（`B08-C03`）vs `2,621,441` バイト（`B08-F03`）。
  - `D-29` / `O-06`: `358,400` バイトちょうど（`D29-C05`）vs `358,401` バイト（`D29-F06` / `O06-F06`）、および `decodedBytes === byteSize` の `!==` 変異を `D29-F05` で殺傷。
- **サイレントフォールバック／セキュリティ削除変異**:
  - `B-10`: `Uint8Array(0)` や破損フォント時に黙って Helvetica へ落とす変異を `B10-F05` で殺傷。
  - `B-14`: 外側 `permission` 改ざん優先変異・`text/html` 描画スキップ削除変異を `B14-C05` / `B14-F04` で殺傷。
  - `O-04`: `profileId` 明示不在時に黙って `masked-prompt-fallback` へ落とす変異を `O04-F07` で、`isExternalAiSendApproved` 削除変異を `O04-F08` で殺傷。
  - `O-06`: 黒塗り添付変換失敗時に未黒塗り原本を添付してしまう致命的変異を `O06-F07` で殺傷。
- **外部コンテキスト境界遵守**: 下位部品（`D-05`, `B-08`, `B-09`, `B-10`, `D-29`, `B-14`）へ金庫ロック・UI 承認・モード分岐を持ち込まず、すべて `O-04` / `O-06` 側テストで検証している。
