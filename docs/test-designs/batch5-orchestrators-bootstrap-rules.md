# Phase 3 テスト設計書 — Batch 5：調停層（`O-01〜O-07`）・クライアント起動境界（`A-01`）・Firestore Security Rules

> **マスター設計書**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) / **規範**: [`TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) / **セキュリティ規範**: [`security_spec.md`](../../security_spec.md)
> **対象（8部品 ＋ Firestore Rules）**: `O-01〜O-07`, `A-01`, `firestore.rules`（Dirty Dozen 12 種攻撃＋5 大データ不変条件）
> **オーケストレータテスト方針**: 下位の `D-*`（実体または軽量スタブ）と `B-*`（DI モック）を注入し、**外部コンテキストの先頭ガード句・実行順序・途中失敗時のロールバック/Zeroize・`O-05` 進捗通知の抜け漏れゼロ**を検証する。

---

## O-01: `VaultSessionOrchestrator`
- **SSOT**: [`docs/interfaces/O01-vault-session-orchestrator.md`](../interfaces/O01-vault-session-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`
- **Step 2（状態遷移マシン）**:
  - `uninitialized -> unlocked`（`initializeNewVault`）
  - `locked -> unlocking -> unlocked | locked`（`unlockVault` / `recoverVaultWith24Words`）
  - `any -> owner-lock-blocked`（Mode C-2 非オーナー検出）
  - `unlocked -> locked`（`lockVaultImmediately` / `evaluateAutoLock` タイムアウト超過）

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O01-C01` | `selectOperationMode` | Mode A / B / C-1（`byoFirebase` 付）/ C-2 の各切替 | 判別共用体 `VaultSessionState` が正しく遷移、Mode A では `B-06` 呼出回数 0 |
| `O01-C02` | `initializeNewVault` / `unlockVault` / `recoverVaultWith24Words` | 新規作成（24語発行）→ ロック → パスフレーズ解錠 → 24語復元 | `unlocked` 遷移、`tenantUid` 必須保持、`O-05.beginTask/finishTask` 必ず対で通知 |
| `O01-C03` | `changePassphrase` / `evaluateAutoLock` | パスフレーズ変更（MVK 再ラップ）、および `nowEpochMs - lastActivityEpochMs >= autoLockMinutes * 60000` | MVK 再ラップ成功、タイムアウト超過で自動ロック＋`D-03.zeroizeKeyRing` 呼出 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O01-F01` | `#9 オーナーロック` | Mode C-2 で非オーナーアカウントログイン | `status: 'owner-lock-blocked'`, `OWNER_LOCK_MISMATCH` 返却、金庫データへ一切アクセスしない |
| `O01-F02` | `#7 途中失敗/Zeroize` | `unlockVault` 途中で `B-01` が `CRYPTO_FAILURE` または `TIMEOUT` | 状態が `unlocking` で放置されず `locked` へ戻り、`O-05.finishTask({ ok: false })` 完了・鍵 Zeroize |
| `O01-F03` | `#11 Mode A 遮断` | Mode A 運用中に初期化・解錠・パスフレーズ変更を実施 | `B-06` および全外部通信モックの呼出回数厳密 `0` |

---

## O-02: `CaseWorkspaceOrchestrator`
- **SSOT**: [`docs/interfaces/O02-case-workspace-orchestrator.md`](../interfaces/O02-case-workspace-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`
- **Step 2**: 一次資料蓄積（`E-`, `DOC-`, `MSG-`）・2 フェーズ双方向移設・実名/仮名分離 RAM 検索インデックス。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O02-C01` | `createCase` / `switchActiveCase` / `cryptographicallyEraseCase` | 事案作成 → 切替 → 確認承認後 `Case Key` 破棄消去 | 事案専用鍵で暗号化保存、完全消去後は対象事案チャンク復号不能 |
| `O02-C02` | `ingestOriginalEvidence` / `transitionEvidenceTrashState` / `updateRedactionRecipe` / `previewOfficeDocument` | 原本取込（ハッシュ→重複確認→PW-PDF検査→暗号化→`O-03`保存）、ゴミ箱移動/復元、黒塗りレシピ更新、Office プレビュー | 各下位 `D-02/D-05/D-07/D-08/B-01/B-09/B-13/O-03` が規定順序で連携 |
| `O02-C03` | `saveDocumentRevision` / `promoteDocumentToEvidence` / `importChatTranscript` | `DocumentRevisionPayload` 保存 → `E-` 確定昇格、チャット差分取込 | 版単調増加・昇格元/先リンク生成・`ChatDiffReport` 返却 |
| `O02-C04` | `migrateMasterAsset` / `searchActiveCase` / `getBacklinks` | 共通⇄事案 4 フェーズ移設、および `'real-name'` vs `'pseudonym'` 切替検索 | 移設前後ダイジェスト一致後に旧削除、`'pseudonym'` 検索時は仮名インデックスのみ走査（生実名ヒットゼロ） |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O02-F01` | `#9 ロック中ガード` | 金庫ロック状態で全ワークスペースメソッドを呼出 | 先頭ガード句で即 `AUTHORIZATION_DENIED`（下位 `B-01`/`O-03` 呼出ゼロ） |
| `O02-F02` | `#7 移設途中失敗` | `migrateMasterAsset` の `write-target`（`O-03`）が失敗、または他事案参照残存 | `REFERENCED_BY_OTHER_CASE` または `EXTERNAL_IO_ERROR` を返し、**旧スコープ削除が 1 回も呼ばれない（ロールバック維持）** |
| `O02-F03` | `#11 仮名検索漏洩` | `searchActiveCase('山田太郎', 'pseudonym')` を実行 | 仮名用インデックス（`indexMode: 'pseudonym'`）のみ照会し 0 件（実名ヒット漏洩ゼロ） |

---

## O-03: `SyncAndPreservationOrchestrator`
- **SSOT**: [`docs/interfaces/O03-sync-and-preservation-orchestrator.md`](../interfaces/O03-sync-and-preservation-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`
- **Step 2**: `SyncLifecycleState = 'idle' | 'syncing' | 'conflict-pending' | 'error'`。ローカル IndexedDB（`B-02`）先行保存 → Mode B/C のみリモート同期。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O03-C01` | `persistEncryptedChunk` / `persistEncryptedBlob` | `VaultScopeRef`（`global` / `case`）保存、および残量ルーティング保存 | 必ず `B-02` 先行保存後に Mode B/C リモートへ保存、Mode A では外部通信ゼロ |
| `O03-C02` | `synchronizeNow` | リモート更新あり・競合発生の 2 ケース | 競合時は `D-27` に従い非破壊競合コピー生成＋`lifecycle: 'conflict-pending'`、上書き消失ゼロ |
| `O03-C03` | `runBatchOriginalHashReverification` / `exportFullEncryptedBackup` / `restoreFullEncryptedBackup` / `migrateBetweenClouds` / `cleanupOrphanBlobs` | 一括再検証・フルバックアップ往復・クラウド移行・`dryRun: true/false` 孤立整理 | 全長時間 I/O で `O-05` 進捗報告、`dryRun: true` 時は削除 0 件 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O03-F01` | `#5 排他競合` | `synchronizeNow()` 実行中（`lifecycle: 'syncing'`）に 2 重呼出 | 2 回目は排他ガードで即 `CONFLICT` |
| `O03-F02` | `#8 リモート障害` | `B-02` 成功後にリモートクラウドが `TIMEOUT` | ローカル永続データは保護され、`lifecycle: 'error'`・`lastErrorCode: 'TIMEOUT'` を記録し `O-05` 完了通知 |

---

## O-04: `AiAndLegalGuidanceOrchestrator`
- **SSOT**: [`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`](../interfaces/O04-ai-and-legal-guidance-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`
- **Step 2**: 判別共用体 `ByoAiAnalysisOutcome`（`completed` / `masked-prompt-fallback`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O04-C01` | `evaluateOfflineDisputeChecklist` | 外部通信ゼロで定型チェックリスト評価 | `D-22` 結果と免責注記を返却（ネットワーク呼出 0） |
| `O04-C02` | `searchEgovLaws` / `fetchEgovLawDocument` | オンライン取得成功 → `B-02.putPublicLawCache` 保存 → オフライン時キャッシュヒット | 1 回目 `fromOfflineCache: false`・2 回目オフライン時 `fromOfflineCache: true` |
| `O04-C03` | `runByoAiAnalysis` / `proposeCanvasDiffWithAi` | BYO-AI 登録済（仮名トークン送信→復元→Canvas Diff＆引用検証）および未登録フォールバック | 登録済は `B-08` へ渡るテキストに生実名ゼロ、未登録は `kind: 'masked-prompt-fallback'` を安全返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O04-F01` | `#11 SSRF/未承認` | クラウド AI エンドポイントが内部 IP、または送信確認未承認 | `D-31` で `SSRF_BLOCKED` / 未承認時 `AUTHORIZATION_DENIED`（`B-08` 呼出 0） |
| `O04-F02` | `#11 実名送信ゼロ` | `D-19.tokenizeForAiRoundTrip` が失敗した場合 | `B-08.complete` を 1 回も呼ばずに即エラー返却 |

---

## O-05: `WorkspaceUiFeedbackOrchestrator`
- **SSOT**: [`docs/interfaces/O05-workspace-ui-feedback-orchestrator.md`](../interfaces/O05-workspace-ui-feedback-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/workspaceUiFeedbackOrchestrator.test.ts`
- **Step 2**: `displayMode: NameDisplayMode`（`real-name` / `pseudonym`）・`temporarilyRevealedEvidenceIds`・常設進捗タスクキュー・確認モーダル。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O05-C01` | `setNameDisplayMode` / `beginTask` / `updateTaskProgress` / `finishTask` | `displayMode: 'pseudonym'` ON 中に実名入りタスク開始・更新・失敗 | `safeDocumentTitle` が `D-20.resolveNeutralDocumentTitle()` 固定、全 `displayLabel` / `errorSummary` が `D-20.sanitizeOperationalText` 通過済（生実名ゼロ） |
| `O05-C02` | `evaluateThumbnailShield` / `revealThumbnailTemporarily` | 仮名モードで未黒塗り画像 → 一時解除 → モード再切替 | 初期 `shouldBlur: true` → 一時解除後対象 ID のみ `false` → モード切替時に `temporarilyRevealedEvidenceIds` 自動リセット |
| `O05-C03` | `setFontSize` / `setTheme` / `requestConfirmation` / `dismissConfirmation` | 3 段階文字サイズ・`ThemeMode`・確認モーダル開閉 | 状態が整合更新、`window.confirm` 呼出ゼロ |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O05-F01` | `#2/#3` | 規定外 `FontSizePreset` 指定 | `D-30` 経由 `INVALID_INPUT` |
| `O05-F02` | `#7 タスク放置防止` | 複数タスク並行実行中に 1 件が失敗終了 | 失敗タスクが `status: 'failed'`（マスク済エラー付）へ遷移し他実行中タスクに影響しない |

---

## O-06: `SubmissionAndShareOrchestrator`
- **SSOT**: [`docs/interfaces/O06-submission-and-share-orchestrator.md`](../interfaces/O06-submission-and-share-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts`
- **Step 2**: 判別共用体 `ScopedShareCreatedResult`（`firestore-link` / `offline-html`）。立場別出力・焼き込み PDF 連携。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O06-C01` | `exportSubmissionPdf` | 原告立場・`CopyKind: 'original-sei'`・黒塗りページ 1 枚＋通常ページ 1 枚 | `D-08` 計画 → 黒塗りページのみ `B-09` ラスタライズ経由 `rasterize-burn-in-no-text-layer` で `B-10` へ渡され、`D-23` の `EvidenceDescriptionRow` 全項目欠落ゼロ |
| `O06-C02` | `exportPaymentExcel` / `exportMintsZipBatches` / `exportCertifiedMail` / `exportOrgOrRelationChart` / `buildPresentationDeck` | 5 種の提出出力を `real-name` / `pseudonym` で実行 | 各下位 `D-12/D-13/D-18/D-19/D-23/D-24/D-25` + `B-11/B-12` が正しく連携し `O-05` 進捗報告 |
| `O06-C03` | `createScopedShare` / `revokeScopedShare` | Mode C で `firestore-link` 作成＆失効、Mode A で `offline-html` 作成 | `firestore-link` は `#key=` フラグメント限定、`offline-html` は外部通信ゼロ |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O06-F01` | `#9 モード制約` | Mode A / Mode B で `createScopedShare({ mode: 'firestore-link' })` 試行 | `AUTHORIZATION_DENIED`（`B-06` 呼出ゼロ、オフライン HTML 案内） |
| `O06-F02` | `#11 PW保護PDF` | パスワード保護 PDF を含む事案で `exportMintsZipBatches` / `exportSubmissionPdf` | `PASSWORD_PROTECTED_PDF` または明示警告で提出事故を防止 |

---

## O-07: `CaseAnalysisAndLedgerOrchestrator`
- **SSOT**: [`docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md`](../interfaces/O07-case-analysis-and-ledger-orchestrator.md)
- **目標テストファイル**: `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`
- **Step 2**: 分析・監査・金銭台帳の調停（`D-05`, `D-12〜D-18`, `B-01`, `O-03`, `O-05`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O07-C01` | `upsertEventWithAudit` / `insertUnknownDateEvent` / `buildUnifiedTimeline` | 出来事新規作成 → 理由付修正（監査履歴追記）→ 日付不明出来事の前後間挿入 → 統合年表構築 | `D-15` 追記履歴が暗号化保存され、`D-14` で LexoRank ＆ 推定期間付年表を生成 |
| `O07-C02` | `evaluateCaseDeadlines` / `buildFactEvidenceGraph` / `buildOrgOrRelationChart` | 期限一覧評価・事実グラフ監査・組織図/関係図監査 | 期限緊急度・孤立主張警告・循環/要裏付け監査を正確に統合返却 |
| `O07-C03` | `registerAgreementAndExpandSchedule` / `recordActualTransactionAndReconcile` / `simulateDelayDamagesAndFees` | 契約登録展開 → 実績取引 M:N 突合 → 遅延損害金＆少額訴訟上限＆印紙代試算 | すべて整数円で算出し永続化時は `B-01` → `O-03` 経由で暗号化保存 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `O07-F01` | `#9 ロック中ガード` | 金庫ロック中または存在しない `caseId` での全メソッド呼出 | `AUTHORIZATION_DENIED` / `NOT_FOUND`（永続化ゼロ） |
| `O07-F02` | `#7 監査破壊防止` | `upsertEventWithAudit` で理由空文字や差分なし編集 | `D-15` が `INVALID_INPUT` を返し、既存イベント・過去監査履歴を一切書き換えない |

---

## A-01: `ClientBootstrapAndErrorBoundary`
- **SSOT**: [`docs/interfaces/A01-client-bootstrap-error-boundary.md`](../interfaces/A01-client-bootstrap-error-boundary.md)
- **目標テストファイル**: `src/app/__tests__/clientBootstrapAndErrorBoundary.test.ts`
- **Step 3 Confirmation**: 正常 `rootElementId` へのマウント、致命例外捕捉時の復旧 UI（`reload-safe` / `lock-and-clear-ram` / `export-diagnostics-redacted`）動作。
- **Step 4 Falsification**:
  - `A01-F01`（`#1 Null`）: `document.getElementById(rootElementId) === null` の場合、非 null アサーションで墜落せず安全な明示エラーを描画する。
  - `A01-F02`（`#11 機密非露出`）: 子コンポーネントが実名・パスフレーズ・`#key=` を含む例外メッセージを送出しても、Error Boundary の表示・コールバック引数 `sanitizedErrorCode` に生機密を一切露出しない。

---

## Firestore Security Rules: 5 大データ不変条件 ＆ Dirty Dozen 12 種攻撃テスト
- **SSOT**: [`security_spec.md`](../../security_spec.md) / [`firebase-blueprint.json`](../../firebase-blueprint.json) / `firestore.rules`
- **目標テストファイル**: `tests/security/firestoreRules.test.ts`（ルール静的検証＋`eslint firestore.rules`＋ルールロジック検証）
- **Confirmation（正当操作）**:
  - `FSR-C01`: 初回オーナーが `/system/instanceConfig` を作成（`ownerUid == auth.uid`）。
  - `FSR-C02`: 認証済メールのオーナーが `/users/{ownerUid}/global/{chunkId}`・`/users/{ownerUid}/cases/{caseId}/chunks/{chunkId}` を許可フィールド・`request.time`・`<= 750000` bytes で読み書き。
  - `FSR-C03`: ゲストが有効な `/shares/{shareId}` を `get` し、`viewCount == resource.data.viewCount + 1` かつ `lastAccessedAt == request.time` のみで `update`。
- **Falsification（Dirty Dozen 12 種攻撃 — 全件 `PERMISSION_DENIED` 必須）**:
  1. `FSR-F01`: 未認証ユーザーの `/users/u1/global/vault-config` 読取
  2. `FSR-F02`: 認証済他ユーザー `u2` の `/users/u1/cases/c1/chunks/idx` 読取（クロステナント）
  3. `FSR-F03`: オーナーロック有効時（`allowPublicSignup == false`）の非オーナー `u2` による `/users/u2/...` 書込
  4. `FSR-F04`: `/system/instanceConfig` の削除試行
  5. `FSR-F05`: `/system/instanceConfig.ownerUid` の改変試行（オーナー本人含む）
  6. `FSR-F06`: `email_verified == false` ユーザーによる書込
  7. `FSR-F07`: 許可外ゴーストフィールド（`isAdmin: true`）混入書込（`hasOnly` 違反）
  8. `FSR-F08`: 不正文字 ID（`invalid$id..`）または 129 文字超 ID 作成
  9. `FSR-F09`: クライアント偽装タイムスタンプ（`createdAt != request.time`）書込
  10. `FSR-F10`: `/shares` コレクションの `list` 一覧列挙試行
  11. `FSR-F11`: ゲストによる `/shares/{shareId}` の `viewCount: 0` リセット / `+2` 飛躍 / `ciphertextBase64` 改変
  12. `FSR-F12`: `revoked == true` または `viewCount >= maxViews` または `request.time >= expiresAt` の終端共有への `get` / `update`
