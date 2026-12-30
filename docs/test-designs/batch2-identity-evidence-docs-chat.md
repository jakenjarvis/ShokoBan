# Phase 3 テスト設計書 — Batch 2：ID・検索・証跡保全・加工・文書・Canvas・チャット・メディア

> **マスター設計書**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) / **規範**: [`TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md)
> **対象部品（9部品）**: `D-05`, `D-06`, `D-07`, `D-08`, `D-09`, `D-10`, `D-11`, `B-09`, `B-13`

---

## D-05: `UnifiedIdAndBacklinkEngine`
- **SSOT**: [`docs/interfaces/D05-unified-id-and-backlink-engine.md`](../interfaces/D05-unified-id-and-backlink-engine.md)
- **目標テストファイル**: `src/domain/identity/__tests__/unifiedIdAndBacklinkEngine.test.ts`
- **Step 2**: 全 10 種統一 ID（`E-`, `DOC-`, `MSG-`, `AGR-`, `TX-`, `EVT-`, `CLM-`, `ACT-`, `LAW-`, `DDL-`）＋枝番（`-1,-2`）＋7 種サブアンカー。欠番再利用禁止（最大値 + 1 単調増加）。
- **§3.1 対象外**: 論理削除を実行するかのユーザー確認、対象事案の選択。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D05-C01` | `validateEntityId` | 全 10 種正規 ID ＋ 枝番付 `E-001-2`（`it.each`） | 各 `entityKind` / `baseId` / `branchNumber` を正確に返却 |
| `D05-C02` | `parseReference` | 全 7 種サブアンカー（`E-001@01:10-01:45`, `E-002#p3`, `E-003#row12`, `AGR-001#clause4`, `DOC-001#heading`, `DOC-001#v2`, `LAW-001#art415-p2`） | `kind` と `normalizedValue` を正確に分解 |
| `D05-C03` | `allocateNextId` | 欠番あり既存配列 `['E-001', 'E-005']` および日付付 `MSG`/`TX`/`EVT`/`DDL` | 欠番 `E-002` を再利用せず `E-006`、`DDL-20260401-001` 等を採番 |
| `D05-C04` | `buildBacklinkGraph` / `evaluateSoftDeleteImpact` | 複数ソースから同一ターゲットへの参照（重複エッジ含む） | 決定論的ソート・重複排除済逆引きマップと正確な `impactedCount` / `requiresWarning` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D05-F01` | `#1/#3 フォーマット` | 空文字、`E-01`（2桁）、小文字 `e-001`、未知プレフィックス `X-001`、不正日付 `MSG-20260230-0001`（`it.each`） | `INVALID_INPUT` |
| `D05-F02` | `#2 境界値` | 音声区間逆転 `@02:00-01:00`、`#p0`、`#row-1`、`#clause0`、`#art0-p1` | `INVALID_INPUT` |
| `D05-F03` | `#2/#7 上限・自己参照` | 自己参照リンク（`E-001 -> E-001`）、連番上限超過（`MSG-...-9999` の次、`DDL-...-999` の次） | `INVARIANT_VIOLATION` |
| `D05-F04` | `#1` | 日付必須種別（`MSG`/`TX`/`EVT`/`DDL`）で `dateYmd` 欠落 | `INVALID_INPUT` |
- **Mutation 監査**: 欠番再利用（`existingIds.length + 1` の誤実装）を `D05-C03` で確実に殺す。

---

## D-06: `VaultSearchIndexEngine`
- **SSOT**: [`docs/interfaces/D06-vault-search-index-engine.md`](../interfaces/D06-vault-search-index-engine.md)
- **目標テストファイル**: `src/domain/search/__tests__/vaultSearchIndexEngine.test.ts`
- **Step 2**: `indexMode: NameDisplayMode`（`'real-name'` / `'pseudonym'`）をタグ付けした独立検索インデックス。同一クエリに対し決定論的ランキング（ID 完全一致 > タイトル一致 > 本文一致）。
- **§3.1 対象外**: どちらの表示モード用インデックスを選ぶかの判断（`O-02`）、金庫解錠チェック。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D06-C01` | `buildSearchIndex` / `querySearchIndex` | 全角/半角・大文字/小文字混在クエリ、ID 検索（`E-001`）、サブアンカー検索 | 正規化一致・決定論的スコア順でヒット返却、`index.indexMode` 保持 |
| `D06-C02` | `querySearchIndex` | `entityKinds` フィルタ指定（例：`['evidence', 'document']`）および `limit` 指定 | 指定種別のみ・`limit` 件以内で返却 |
| `D06-C03` | `buildSearchIndex` / `querySearchIndex` | 仮名化済ドキュメントから構築した `indexMode: 'pseudonym'` インデックスへ仮名検索 | 仮名ヒットのみ返却し、元の実名文字列は構造上インデックス内に存在しない |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D06-F01` | `#1/#2` | 空 `caseId`、`limit <= 0`、`limit = 201`（`it.each`） | `INVALID_INPUT` |
| `D06-F02` | `#11 事案隔離` | `case_a` のインデックス構築時に `case_b` のドキュメントが 1 件混入 | `INVALID_INPUT`（クロス事案検索漏洩を構造拒否） |
| `D06-F03` | `#1 空クエリ` | `query: "   "`（空白のみ） | 例外なく空配列 `[]` を `ok: true` で返却 |
| `D06-F04` | `#10 大量件数` | 1,000 件ドキュメント投入 + `limit = 50` | 全件スキャン決定論的上位 50 件で安定終了 |

---

## D-07: `EvidenceIntegrityEngine`
- **SSOT**: [`docs/interfaces/D07-evidence-integrity-engine.md`](../interfaces/D07-evidence-integrity-engine.md)
- **目標テストファイル**: `src/domain/evidence/__tests__/evidenceIntegrityEngine.test.ts`
- **Step 2**: 状態遷移 `Active(softDeleted: false) <-> Trashed(softDeleted: true)`。原本ハッシュは全遷移で不変。
- **§3.1 対象外**: ゴミ箱操作の確認モーダル承認、クラウドからの Blob 取得。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D07-C01` | `detectDuplicateBySha256` | 既存リストに同一 SHA-256 あり／なし | あり時 `isDuplicate: true`＋該当 `matchedEvidenceIds`、なし時 `false` |
| `D07-C02` | `evaluateBatchReverification` | 全件一致／一部改ざん／一部 Blob 欠損の 3 パターン | 全一致時のみ `allIntact: true`、改ざん・欠損時は各配列へ厳密分類 |
| `D07-C03` | `assessPasswordProtectedPdf` | `isEncryptedPdf: true` / `false` | `true` 時は `blockedForMints: true`＋提出前パスワード解除案内メッセージ |
| `D07-C04` | `transitionTrashState` | `false -> true`（ゴミ箱移動）および `true -> false`（復元） | `originalHashes` 不変のまま `softDeleted` と履歴時刻のみ更新 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D07-F01` | `#1/#3` | 不正 SHA-256（長さ不足/大文字）、空 `verifiedAtIso`、空 `evidenceId` | `INVALID_INPUT` |
| `D07-F02` | `#7 不変性` | 原本ハッシュと異なる値で上書き試行するレコード検証 | `INVARIANT_VIOLATION` |
| `D07-F03` | `#9 論理削除` | 既に `softDeleted: true` のレコードへ再度 `targetSoftDeleted: true`（冪等性検証） | 原本不変のまま安全に処理（または規定エラー）しデータ破損ゼロ |
| `D07-F04` | `#1 空配列` | `evaluateBatchReverification([], nowIso)` | `checkedCount: 0, allIntact: true, corruptedIds: [], missingIds: []` |

---

## D-08: `RedactionRecipeEngine`
- **SSOT**: [`docs/interfaces/D08-redaction-recipe-engine.md`](../interfaces/D08-redaction-recipe-engine.md)
- **目標テストファイル**: `src/domain/evidence/__tests__/redactionRecipeEngine.test.ts`
- **Step 2**: 正規化座標 `[0,1]`。黒塗り 1 箇所以上＝`rasterize-burn-in-no-text-layer`、0 箇所＝`preserve-with-transparent-ocr-layer`。
- **§3.1 対象外**: 総ページ数の取得（`B-09`）、提出出力実行有無。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D08-C01` | `validateRecipe` | 座標 `[0,1]` 内・理由非空の黒塗り＋赤枠レシピ | `ok: true` |
| `D08-C02` | `planPageProcessingModes` | 3 ページ PDF で P2 のみ黒塗りあり | P1=`preserve-with-transparent-ocr-layer`, P2=`rasterize-burn-in-no-text-layer`, P3=`preserve-with-transparent-ocr-layer` |
| `D08-C03` | `summarizeProcessingForBrief` | 黒塗り・EXIF 除去・複数スクショ `combined-reference-with-warning` | 加工理由サマリ＋無加工 A4 連続配置推奨警告文を必ず出力 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ（`it.each`） | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D08-F01` | `#2 境界値` | `x < 0`, `y < 0`, `width <= 0`, `height <= 0`, `x + width > 1.0001`, `y + height > 1.0001`, `NaN`, `Infinity` | `INVALID_INPUT` |
| `D08-F02` | `#1/#2` | `pageNumber = 0`, `pageNumber = totalPages + 1`, `totalPages <= 0` | `INVALID_INPUT` |
| `D08-F03` | `#1 空白` | 黒塗り矩形の `reason` が `""` または `"   "` | `INVALID_INPUT`（理由なき黒塗り禁止） |
- **Mutation 監査**: 黒塗り判定で `redactions.length > 1` として 1 箇所を見落とす変異を `D08-C02`（1 箇所のみ）で確実に殺す。

---

## D-09: `DocumentRevisionEngine`
- **SSOT**: [`docs/interfaces/D09-document-revision-engine.md`](../interfaces/D09-document-revision-engine.md)
- **目標テストファイル**: `src/domain/document/__tests__/documentRevisionEngine.test.ts`
- **Step 2**: 判別共用体 `DocumentRevisionPayload`（`markdown` / `office-blob` / `external-link`）。巻き戻しは過去版を消さず新版を追記。状態遷移 `Idle -> CheckedOut -> CheckedIn(NewRevision)`。
- **§3.1 対象外**: `E-` ID の採番（`D-05`）、ハッシュ算出（`D-02`）、確認承認。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D09-C01` | `appendRevision` | `markdown-canvas` に `kind: 'markdown'`、`office-docx` に `office-blob`、`google-docs-link` に `https://docs.google.com/...` | `version` が `1 -> 2 -> 3` と単調増加し過去版不変 |
| `D09-C02` | `rollbackToVersion` | 3 版存在する文書の v1 へ巻き戻し | v1〜v3 を維持したまま v4 として v1 内容を追記 |
| `D09-C03` | `markOfficeCheckedOut` / `buildPromotionToEvidencePlan` | Office 文書チェックアウト後チェックイン、および `DOC -> E-001` 確定昇格 | 双方向トレース（`documentId`, `sourceVersion`, `contentDigest`）完備パッケージ生成 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D09-F01` | `#3 型不整合` | `office-docx` へ `kind: 'markdown'` ペイロード指定、`markdown-canvas` へ `markOfficeCheckedOut` | `INVALID_INPUT` |
| `D09-F02` | `#11 URL` | `external-link` へ `javascript:alert(1)` または `http://` 非 HTTPS リンク | `INVALID_INPUT` |
| `D09-F03` | `#2/#7` | 存在しない `targetVersion`（0 または 99）へ巻き戻し、空サマリ、版リスト空での昇格試行 | `NOT_FOUND` / `INVALID_INPUT` / `INVARIANT_VIOLATION` |

---

## D-10: `MarkdownCanvasDiffEngine`
- **SSOT**: [`docs/interfaces/D10-markdown-canvas-diff-engine.md`](../interfaces/D10-markdown-canvas-diff-engine.md)
- **目標テストファイル**: `src/domain/document/__tests__/markdownCanvasDiffEngine.test.ts`
- **Step 2**: 行単位構造 Diff とハンク部分適用。往復恒等性（全 `accept` ＝ `proposed`、全 `reject` ＝ `base`）。
- **§3.1 対象外**: どのハンクを承認するか（ユーザー選択）、出力用置換マップの生成（`D-23`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D10-C01` | `computeHunks` / `applyHunkDecisions` | 3 箇所変更のある Markdown に対し、全 `accept`・全 `reject`・部分承認（1 のみ `accept`） | 全 `accept`=`proposed`、全 `reject`=`base`、部分承認は該当箇所のみ反映 |
| `D10-C02` | `validateCitations` | 本文中の `[E-001#p2]`, `[LAW-001#art415-p1]` と `knownEntityIds` | 解決済・未解決を正確分離 |
| `D10-C03` | `replaceCitationsForOutput` | `{ 'E-001': '甲第1号証', '甲第1号証': '誤再置換' }` を含む置換マップ | 単一パスで置換し二重置換を起こさない |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D10-F01` | `#2/#7` | 行範囲が重複するハンク、原文行数を超過するハンク、未知 `hunkId` の決定指定 | `INVALID_INPUT` |
| `D10-F02` | `#3 改行/文字コード` | CRLF (`\r\n`)・LF (`\n`) 混在、空 Markdown 同士、日本語絵文字・サロゲートペア | 例外なく決定論的 Diff 生成 |
| `D10-F03` | `#1` | 存在しない ID `[E-999]` を含む本文の `validateCitations` | `unresolvedRawRefs` に `E-999` を必ず列挙（黙殺禁止） |

---

## D-11: `MultiChatDiffEngine`
- **SSOT**: [`docs/interfaces/D11-multi-chat-diff-engine.md`](../interfaces/D11-multi-chat-diff-engine.md)
- **目標テストファイル**: `src/domain/chat/__tests__/multiChatDiffEngine.test.ts`
- **Step 2**: 7 媒体パース＋タイムゾーン明示 UTC 化＋同一秒連投保護（`sameSecondOrdinal`）＋差分分類（`newMessages` / `tamperedCandidates` / `deletedCandidates`）。
- **§3.1 対象外**: 対象媒体・タイムゾーンの選択、改変候補の画面提示。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D11-C01` | `parseTranscript` | LINE / SMS / Google Chat / Slack / Discord / Email / CSV の各正常ログ（`it.each`）＋ JST(`+540`) | UTC ISO へ正規化、話者・本文・`sameSecondOrdinal` 抽出 |
| `D11-C02` | `diffMessages` | 同一秒に同一話者が「はい」「はい」と 2 連投した既存＋追記ログ | 2 件とも重複誤削除せず、新規追記分のみ `newMessages` へ抽出 |
| `D11-C03` | `diffMessages` | 範囲内既存発言の本文書き換え・消去がある再取込ログ | `tamperedCandidates` / `deletedCandidates` として検知し既存原本を非破壊保持 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D11-F01` | `#1/#2 タイムゾーン` | 空テキスト、`sourceTimeZoneOffsetMinutes = -721, 841`（範囲外） | `INVALID_INPUT` |
| `D11-F02` | `#3 フォーマット` | 媒体構文に 1 件も一致しない壊れたログ、BOM 付 UTF-8、複数行発言 | 解釈不能時は `UNSUPPORTED_FORMAT`、BOM/複数行は欠落なく処理 |
| `D11-F03` | `#4 範囲外発言` | 新ログ時間範囲より前の既存発言を `deletedCandidates` と誤認しないこと | 時間範囲外の既存発言は `deletedCandidates` に含めない |

---

## B-09: `BrowserOcrAndPdfInspectAdapter`
- **SSOT**: [`docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md`](../interfaces/B09-browser-ocr-pdf-inspect-adapter.md)
- **目標テストファイル**: `src/adapters/media/__tests__/browserOcrAndPdfInspectAdapter.test.ts`
- **Step 2**: PDF 暗号化辞書（`/Encrypt`）検査、ローカル OCR 抽出、黒塗り領域の PNG 物理焼き込み（テキスト層・EXIF 完全除去）。仮定：Canvas/OCR ランタイムポートを DI で差し替え可能。
- **§3.1 対象外**: 黒塗りレシピの妥当性検証（`D-08`）、進捗バー表示（`O-05`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B09-C01` | `inspectPdf` | 通常 PDF バイナリおよび `/Encrypt` 辞書付パスワード保護 PDF | 通常＝`isPasswordProtected: false`、保護済＝`isPasswordProtected: true` |
| `B09-C02` | `rasterizePageWithRedactions` | 有効 PDF/画像＋黒塗り矩形 | PNG バイト列を返却し、EXIF・元テキスト層を含まない |
| `B09-C03` | `extractOcrText` | PNG/JPEG バイト列＋`onProgress` | 外部ネットワーク通信ゼロで `OcrExtractedBlock[]` 返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B09-F01` | `#1/#2` | 空 `Uint8Array(0)`、`pageNumber = 0`、非対応 MIME（`application/x-msdownload`） | `INVALID_INPUT` |
| `B09-F02` | `#11 パスワード保護` | `/Encrypt` 付 PDF への `rasterizePageWithRedactions` | `PASSWORD_PROTECTED_PDF` |
| `B09-F03` | `#3/#8` | 先頭 `%PDF-` 欠落の破損バイナリ、ランタイム例外送出 | 例外捕捉し `UNSUPPORTED_FORMAT` / `EXTERNAL_IO_ERROR` |

---

## B-13: `OfficePreviewAdapter`
- **SSOT**: [`docs/interfaces/B13-office-preview-adapter.md`](../interfaces/B13-office-preview-adapter.md)
- **目標テストファイル**: `src/adapters/export/__tests__/officePreviewAdapter.test.ts`
- **Step 2**: 判別共用体 `OfficePreviewResult`（`kind: 'docx'` / `kind: 'xlsx'`）。プレーンテキスト／セル配列のみ返却（HTML 非返却）。
- **§3.1 対象外**: 復号処理、ライブ仮名置換（`D-19`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B13-C01` | `extractReadOnlyPreview` | 正常な `.xlsx`（複数シート・日本語セル）および `.docx` バイナリ | `kind: 'xlsx'`（`sheets[]`）/ `kind: 'docx'`（`plainText`）、`truncated: false` |
| `B13-C02` | `extractReadOnlyPreview` | `maxCells` / `maxChars` 上限超過の大きめブック／文書 | 安全に打ち切り `truncated: true` で `ok: true` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B13-F01` | `#1/#10` | 0 バイトバッファ、50MB 超バイト列 | `INVALID_INPUT` |
| `B13-F02` | `#3/#11` | 破損 ZIP/OOXML バイナリ、`<script>alert(1)</script>` を含むセル（生 HTML として展開されずプレーン文字列保持） | 破損は `UNSUPPORTED_FORMAT`、スクリプト文字列は単なるテキストセルとして安全保持 |
