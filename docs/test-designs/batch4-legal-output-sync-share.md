# Phase 3 テスト設計書 — Batch 4：e-Gov・手続きガイド・提出出力・同期・共有・境界アダプタ群

> **マスター設計書**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) / **規範**: [`TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md)
> **対象部品（20部品）**: `D-21〜D-29`, `B-02〜B-08`, `B-10〜B-12`, `B-14`

---

## D-21: `EgovLawParser`
- **SSOT**: [`docs/interfaces/D21-egov-law-parser.md`](../interfaces/D21-egov-law-parser.md)
- **目標テストファイル**: `src/domain/legal/__tests__/egovLawParser.test.ts`
- **Step 2**: e-Gov 法令 API v2 JSON／XML → 正規化法令ツリー＋条文アンカー（`#artN-pM`）＋公式出典表記。
- **§3.1 対象外**: HTTP 取得（`B-07`）・キャッシュ判断（`O-04`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D21-C01` | `parseSearchJson` | e-Gov v2 検索 JSON 応答（複数法令） | `EgovLawSearchHit[]` 抽出 |
| `D21-C02` | `parseLawDataJson` / `parseLawDataXml` | 民法 415 条を含む JSON / XML ペイロード＋`fetchedAtIso` | 同一構造の `NormalizedLawDocument`・`#art415-p1` アンカー・デジタル庁 e-Gov 出典表記を生成 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D21-F01` | `#1/#3` | 空 XML、不正 `fetchedAtIso`、`lawId`/`lawTitle` 欠落、壊れた XML タグ、JSON に配列でなく文字列 | `INVALID_INPUT` / `UNSUPPORTED_FORMAT` |
| `D21-F02` | `#11 XXE/制御文字` | XML 内に `<!DOCTYPE ... <!ENTITY ...>>` 宣言を含むペイロード | 外部実体展開を一切行わず安全拒否（`UNSUPPORTED_FORMAT` または無害化） |

---

## D-22: `DisputeProcedureGuideEngine`
- **SSOT**: [`docs/interfaces/D22-dispute-procedure-guide-engine.md`](../interfaces/D22-dispute-procedure-guide-engine.md)
- **目標テストファイル**: `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts`
- **Step 2**: オフライン定型事件類型チェック・少額訴訟年間 10 回上限・簡易裁判所検索・弁護士法 72 条免責同梱。
- **§3.1 対象外**: 対象事案の選択、AI 分析呼出。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D22-C01` | `evaluateChecklist` | 全事件類型（貸金・敷金・売掛金・未払賃金・交通事故等）× 証跡 0 件／完備 | 不足必須項目件数と弁護士法 72 条免責注記を正確に返却 |
| `D22-C02` | `evaluateSmallClaimsAnnualLimit` | `priorFilingsThisYearAtSameCourt = 0, 9, 10, 11`（`it.each`） | `0..9` は利用可、`10` 以上は上限到達警告 |
| `D22-C03` | `searchSummaryCourts` | `"東京"`, `"渋谷"`, `"大阪"`, 全角半角混在 | 該当主要簡裁プリセットと予納郵券目安を返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D22-F01` | `#1/#2` | 未定義 `disputeType`、`priorFilings = -1` / `1.5` | `INVALID_INPUT` |

---

## D-23: `ExhibitNumberingAndBriefEngine`
- **SSOT**: [`docs/interfaces/D23-exhibit-numbering-and-brief-engine.md`](../interfaces/D23-exhibit-numbering-and-brief-engine.md)
- **目標テストファイル**: `src/domain/output/__tests__/exhibitNumberingAndBriefEngine.test.ts`
- **Step 2**: `OutputPosition` × `NameDisplayMode` による枝番号証採番・共通契約型 `EvidenceDescriptionRow`（`basisLawIds`・`auditHistorySummary` 必須保持）・認否表・プレゼンモデル。
- **§3.1 対象外**: PDF 書出（`B-10`）、原本書換。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D23-C01` | `assignExhibits` | `neutral`/`plaintiff`/`defendant` × 枝番グループ付証跡（`it.each`） | `資料1-1` / `甲第1号証の1` / `乙第1号証の1` を連番付与 |
| `D23-C02` | `assignExhibits` | `displayMode: 'pseudonym'` × 未黒塗り画像証跡 | 実名映り込み警告フラグ/メッセージを必ず付与 |
| `D23-C03` | `buildEvidenceDescriptionRows` / `buildAdmissionDenialTable` / `buildPresentationDeckModel` | `basisLawIds` と `auditHistorySummaryByEvidenceId` を持つ証跡群 | `EvidenceDescriptionRow` に `sha256`・`lastVerifiedAtIso`・`basisLawIds`・`auditHistorySummary` が欠落ゼロで転記される |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D23-F01` | `#1/#2/#4` | 重複 `evidenceId`、`branchIndex = 0, -1`、空 `caseTitle` | `INVALID_INPUT` |

---

## D-24: `CertifiedMailFormatter`
- **SSOT**: [`docs/interfaces/D24-certified-mail-formatter.md`](../interfaces/D24-certified-mail-formatter.md)
- **目標テストファイル**: `src/domain/output/__tests__/certifiedMailFormatter.test.ts`
- **Step 2**: 書記素（`Intl.Segmenter`）単位の厳密 20 字 × 26 行折返し・改ページ、不許可文字・記号検知。
- **§3.1 対象外**: ファイル書出、仮名化。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D24-C01` | `formatCertifiedMail` | 20 字ちょうど・21 字・26 行・27 行（2 ページ目）・サロゲートペア漢字（𩸽 等） | 書記素分断なしで 20 字折返し・26 行改ページ、総文字数/枚数一致 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D24-F01` | `#1/#2` | 空文字・空白のみ、`maxCharsPerLine <= 0`、`maxLinesPerPage <= 0` | `INVALID_INPUT` |
| `D24-F02` | `#3 不許可文字` | 絵文字・環境依存記号・制御文字混入本文 | 不許可文字警告配列へ漏れなく列挙 |

---

## D-25: `MintsSubmissionPlanner`
- **SSOT**: [`docs/interfaces/D25-mints-submission-planner.md`](../interfaces/D25-mints-submission-planner.md)
- **目標テストファイル**: `src/domain/output/__tests__/mintsSubmissionPlanner.test.ts`
- **Step 2**: 拡張子込み厳密 100 文字以内リネーム、200MB バッチ分割、400/10,000 字貼付検査、多数当事者 CSV（数式インジェクション防御）。
- **§3.1 対象外**: ZIP バイナリ生成（`B-12`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D25-C01` | `sanitizeFileName` | 120 文字超日本語名＋禁止記号 `/:*?"<>|`＋重複名衝突 | 拡張子込み ≦ 100 文字・禁止文字除去・重複回避連番付 |
| `D25-C02` | `planBatchSubmission` | 120MB × 2 ファイル（合計 240MB） | 2 バッチ（各 ≦ 200MB）へ分割計画 |
| `D25-C03` | `validatePasteText` / `buildMultiPartyCsv` | 400 / 401 字、10,000 / 10,001 字、複数当事者行 | 上限超過フラグ正確、UTF-8 CSV 出力 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D25-F01` | `#2/#10` | 単一ファイル `200MB + 1 byte`、負の `sizeBytes`、空拡張子 | `SIZE_LIMIT_EXCEEDED` / `INVALID_INPUT` |
| `D25-F02` | `#11 PW保護PDF` | `isPasswordProtectedPdf: true` を含む提出候補 | `PASSWORD_PROTECTED_PDF` |
| `D25-F03` | `#11 CSVインジェクション` | 当事者名・住所が `=CMD()`, `+1+1`, `-2+3`, `@SUM(A1)` で開始 | 先頭エスケープ（`'` 付与等）で数式実行を無害化 |

---

## D-26: `MultiCloudStorageRouter`
- **SSOT**: [`docs/interfaces/D26-multi-cloud-storage-router.md`](../interfaces/D26-multi-cloud-storage-router.md)
- **目標テストファイル**: `src/domain/sync/__tests__/multiCloudStorageRouter.test.ts`
- **Step 2**: 安全マージン控除後残容量・優先プロバイダ・フェイルオーバー・移行計画・孤立 Blob 抽出。
- **§3.1 対象外**: OAuth 認証・HTTP 実行。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D26-C01` | `selectRoute` | 優先プロバイダ余裕あり／不足時フェイルオーバー | 最適プロバイダ選択とフォールバック理由返却 |
| `D26-C02` | `planMigration` / `detectOrphanBlobs` | 移行元→移行先容量内、リモート 5 件中 2 件未参照 | 移行対象一覧と孤立 Blob 2 件を厳密抽出 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D26-F01` | `#2/#10` | 負の `payloadSizeBytes`、`source === target`、全プロバイダ残量不足（または安全マージン境界ちょうど） | `INVALID_INPUT` / `QUOTA_EXCEEDED` |

---

## D-27: `SyncConflictResolver`
- **SSOT**: [`docs/interfaces/D27-sync-conflict-resolver.md`](../interfaces/D27-sync-conflict-resolver.md)
- **目標テストファイル**: `src/domain/sync/__tests__/syncConflictResolver.test.ts`
- **Step 2**: 3-way（`base`, `local`, `remote`）判定：`noop` / `push-local` / `pull-remote` / `preserve-conflict-copy`。データ上書き損失ゼロ。
- **§3.1 対象外**: ネットワーク同期実行、UI ダイアログ表示。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D27-C01` | `evaluateSyncState` | ①双方一致、②ローカルのみ更新、③リモートのみ更新、④双方独立更新（競合） | 順に `noop` / `push-local` / `pull-remote` / `preserve-conflict-copy`（非破壊コピー ID 付） |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D27-F01` | `#1/#2/#7` | `revision = -1` / `1.5`、異なる `chunkId` 間の比較、空 `etagOrHash` | `INVALID_INPUT` |

---

## D-28: `VaultBackupSerializer`
- **SSOT**: [`docs/interfaces/D28-vault-backup-serializer.md`](../interfaces/D28-vault-backup-serializer.md)
- **目標テストファイル**: `src/domain/backup/__tests__/vaultBackupSerializer.test.ts`
- **Step 2**: `.shokoban-vault` JSON シリアライズ＋`manifestSha256` 検証＋プロトタイプ汚染遮断。
- **§3.1 対象外**: ダウンロード/ファイル読込、復号処理。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D28-C01` | `serializeArchive` / `parseAndValidateArchive` | 複数事案・グローバルチャンク・`wrappedKeys` を含むアーカイブ | 完全往復し `manifestSha256` 一致 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D28-F01` | `#3/#11 汚染/破損` | 不正 JSON、未対応 `version: 99`、空 `tenantUid`、`{"__proto__":{"polluted":true}}` 混入 | `INVALID_INPUT`（`Object.prototype` 非汚染確認） |
| `D28-F02` | `#11 改ざん` | 暗号文の 1 文字のみ改ざんしたバックアップ JSON | `INVARIANT_VIOLATION`（`manifestSha256` 不一致） |

---

## D-29: `ScopedSharePolicyEngine`
- **SSOT**: [`docs/interfaces/D29-scoped-share-policy-engine.md`](../interfaces/D29-scoped-share-policy-engine.md)
- **目標テストファイル**: `src/domain/share/__tests__/scopedSharePolicyEngine.test.ts`
- **Step 2**: 状態遷移 `Active -> Revoked | Exhausted(viewCount >= maxViews) | Expired`（終端状態ロック）。鍵は `#key=` フラグメント限定。
- **§3.1 対象外**: Firestore 保存（`B-06`）、HTML 構築（`B-14`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D29-C01` | `validateShareSpec` / `buildShareUrlWithFragment` / `parseShareFragmentKey` | `maxViews = 1, 100`、未来日 `expiresAtIso`、有効 `shareId` | `https://.../?share=ID#key=...` 生成（クエリに鍵非含有）＆フラグメント鍵往復一致 |
| `D29-C02` | `derivePasscodeBoundKey` | 32B 共有鍵＋パスコード＋16B Salt | 決定的 32B 導出鍵（別パスコードで別鍵） |
| `D29-C03` | `evaluateAccessState` | `revoked: false`, `viewCount < maxViews`, `nowIso < expiresAtIso` | `accessible: true` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D29-F01` | `#2/#3/#11` | `maxViews = 0, 101`、`expiresAtIso <= nowIso`、`shareId` 短すぎ/記号不正、URL クエリに `?key=` 混入 | `INVALID_INPUT` |
| `D29-F02` | `#9 終端状態ロック` | `revoked: true` / `viewCount === maxViews` / `nowIso >= expiresAtIso` の各アクセス評価 | `TERMINAL_STATE_LOCKED` |

---

## B-02〜B-06: 永続化・マルチクラウド・Firebase 境界アダプタ群（5部品）
- **SSOT**: `B02`〜`B06` 各個別 IF 定義書
- **目標テストファイル**:
  - `src/adapters/storage/__tests__/indexedDbVaultStore.test.ts`（`B-02`）
  - `src/adapters/storage/__tests__/storageClients.test.ts`（`B-03`, `B-04`, `B-05`）
  - `src/adapters/firebase/__tests__/firebaseVaultGateway.test.ts`（`B-06`）
- **Step 2**: 各アダプタは HTTP/SDK/IDB ポートを DI 注入し、外部例外をすべて `Result<T, DomainError>` へ変換する。

### Step 3 (Confirmation) ＆ Step 4 (Falsification) 要約マトリクス
| 部品 | Confirmation 代表ケース | Falsification 代表ケース（11項目網羅） |
| :--- | :--- | :--- |
| **B-02** `IndexedDbVaultStore` | `putChunk`/`getChunk`/`listKeysByPrefix`/`deleteChunk`、`putEncryptedBlob`/`getEncryptedBlob`/`deleteEncryptedBlob`、**暗号化金庫ストアと物理分離された `putPublicLawCache`/`getPublicLawCache`**、`estimateStorageQuota`、`clearAllLocalData` | 空キー/空 `blobId`/空 `ciphertextBase64`/空 `lawId` → `INVALID_INPUT`；IDB `QuotaExceededError` → `QUOTA_EXCEEDED`；トランザクション中断 → `EXTERNAL_IO_ERROR`；**公開法令キャッシュ保存が暗号化チャンク一覧へ混入しないこと** |
| **B-03** `GoogleDriveClient` | `getQuota`（`usage > limit` 時 `freeBytes === 0` クランプ）、`uploadEncryptedFile`（`If-Match` ETag 付）、`downloadEncryptedFile`、`listAppFiles`、`deleteFile` | 空トークン/空名/空配列 → 通信前 `INVALID_INPUT`；HTTP 401 → `AUTHENTICATION_FAILED`；403 → `AUTHORIZATION_DENIED`；404 → `NOT_FOUND`；412 → `CONFLICT`；タイムアウト → `TIMEOUT` |
| **B-04** `DropboxClient` | `buildPkceAuthorizeUrl`（`S256`）、`exchangePkceCode`、`getSpaceUsage`、`uploadEncryptedFile`/`downloadEncryptedFile`/`listFolderFiles`/`deleteFile` | `codeVerifier` 長範囲外、非 HTTPS redirectUri、`/` 開始欠落、`..` パストラバーサル → 通信前 `INVALID_INPUT`；`rev` 競合 → `CONFLICT`；401 → `AUTHENTICATION_FAILED` |
| **B-05** `R2SigV4Client` | `putEncryptedObject`（`AWS4-HMAC-SHA256` 決定論的署名＋注入 `signingDateIso`）、`getEncryptedObject`、`deleteObject`、`checkCorsReachability` | 非 HTTPS `endpointUrl`、空バケット/空キー、`..` トラバーサル → 通信前 `INVALID_INPUT`；403 → `AUTHENTICATION_FAILED`；412 → `CONFLICT`；CORS 障害 → `EXTERNAL_IO_ERROR`；**エラー文に `secretAccessKey` 非露出** |
| **B-06** `FirebaseVaultGateway` | `connectDefaultOrByo`（標準/BYO 動的接続）、`signInWithGoogle`/`signOut`、`readOrClaimOwnerLock`（初回オーナー自動登録＆再ログイン一致）、`VaultChunkPath` による `writeEncryptedChunk`/`readEncryptedChunk`/`subscribeEncryptedChunks`、限定共有 CRUD＆`+1` 単調増加 | ID 正規表現違反・`ciphertextBase64 > 750000` → 通信前 `INVALID_INPUT`；`emailVerified: false` → `AUTHENTICATION_FAILED`；非オーナーアクセス → `OWNER_LOCK_MISMATCH`；Firestore `permission-denied` → `AUTHORIZATION_DENIED`；失効/上限到達共有 → `TERMINAL_STATE_LOCKED` |

---

## B-07, B-08: 外部 API 境界アダプタ群（2部品）
- **目標テストファイル**:
  - `src/adapters/egov/__tests__/egovLawApiClient.test.ts`（`B-07`）
  - `src/adapters/ai/__tests__/byoAiClient.test.ts`（`B-08`）

| 部品 | Confirmation 代表ケース | Falsification 代表ケース（11項目網羅） |
| :--- | :--- | :--- |
| **B-07** `EgovLawApiClient` | `searchLaws` 正常取得、`fetchLawDocument` JSON 正常取得、**JSON 500/パース失敗時の XML 自動フォールバック成功** | 空キーワード・不正 `lawId` → 通信前 `INVALID_INPUT`；404 → `NOT_FOUND`；JSON・XML 双方破損 → `UNSUPPORTED_FORMAT`；`timeoutMs` 超過 → `TIMEOUT` |
| **B-08** `ByoAiClient` | `LocalLlmProfile`（`localhost` 直接呼出）および `CloudByoAiProfile`（直接 / ゼロログリレー経由）の `complete` 正常応答 | 空プロンプト・空モデル・空 `apiKey` → 通信前 `INVALID_INPUT`；内部 IP/メタデータ IP → `D-31` 経由 `SSRF_BLOCKED`；401/403 → `AUTHENTICATION_FAILED`；429 → `QUOTA_EXCEEDED`；**エラー文に `apiKey` 非露出** |

---

## B-10, B-11, B-12, B-14: 出力・オフライン共有境界アダプタ群（4部品）
- **目標テストファイル**:
  - `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts`（`B-10`）
  - `src/adapters/export/__tests__/paymentExcelExportAdapter.test.ts`（`B-11`）
  - `src/adapters/export/__tests__/mintsZipExportAdapter.test.ts`（`B-12`）
  - `src/adapters/export/__tests__/offlineShareHtmlBuilder.test.ts`（`B-14`）

| 部品 | Confirmation 代表ケース | Falsification 代表ケース（11項目網羅） |
| :--- | :--- | :--- |
| **B-10** `CourtPdfExportAdapter` | `generateSubmissionPdf`（`EvidenceDescriptionRow` 全項目＋`CopyKind` スタンプ＋通常ページ透明 OCR 層＋黒塗りページ焼込 PNG 混在）、`generateChartPdf` | 空 `caseTitle`・空画像・`pageNumber < 1` → `INVALID_INPUT`；**実行時境界キャストで黒塗りページに `transparentOcrText` が混入した場合 → `INVARIANT_VIOLATION` で即拒否（下層テキスト残存ゼロ保証）** |
| **B-11** `PaymentExcelExportAdapter` | `generateWorkbookBytes`（支払経過シート＋遅延損害金集計シートの `.xlsx` バイナリ生成・再パース検算一致） | 空 `caseTitle`・非整数金額 → `INVALID_INPUT` |
| **B-12** `MintsZipExportAdapter` | `generateBatchZips`（複数バッチ `batch_1.zip`, `batch_2.zip`、マニフェスト＆多数当事者 CSV 同梱、ZIP 再解凍で全エントリ一致） | 空エントリ・`safeFileName` 100 文字超・`/` や `..` パストラバーサル → `INVALID_INPUT`；生成 ZIP が `maxBatchBytes` 超過 → `SIZE_LIMIT_EXCEEDED` |
| **B-14** `OfflineShareHtmlBuilder` | `buildSelfContainedHtml`（完全自己完結・外部 CDN ゼロ・暗号文エンベロープ埋込 HTML 生成） | 空 `shareTitle`・空 `ciphertextBase64`・不正 `exportedAtIso` → `INVALID_INPUT`；**タイトル/ペイロードへの `</script><script>alert(1)</script>`・`-->` XSS 注入の完全エスケープ検証** |
