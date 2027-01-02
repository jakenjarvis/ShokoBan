# 証拠番（ShokoBan）Phase 4：網羅的テスト設計書（SSOT）

> **位置づけ**: 本書は、IF策定ループの Phase 2（最終 IF 監査）で確定した **全 57 責務部品の個別 IF 定義書（`docs/interfaces/*.md`）** および [`security_spec.md`](../security_spec.md) を唯一の正（SSOT）とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](./norms/TEST_GENERATION_GUIDE.md) の **Step 1〜4** に従い作成した **Phase 4（テスト設計）のマスター文書** である。
> **次工程**: Phase 5（Red：失敗するテストコードの生成 ＆ 失敗観測）は、本書および配下のバッチ別詳細テスト設計書（[`docs/test-designs/`](./test-designs/batch1-crypto-config-security.md)）のみを入力として独立実行する。

---

## 1. Step 1：既存テストコンテキスト分析（設計着手前調査）

Phase 4 着手前にリポジトリ内の既存テスト資産（計 12 ファイル）およびツールチェーンを分析した結果は以下の通りである。

- **テストフレームワーク**: `Vitest 5.1.2`（`npm run test` → `vitest run`）。`package.json` に `biome`・`tsc --noEmit`・`eslint firestore.rules`・`scripts/check-architecture.mjs` の 4 層検証が整備済。
- **既存テスト配置と命名規約**:
  - 各ドメイン・アダプタ・オーケストレータの同階層 `__tests__/*.test.ts` へ配置し、ファイル先頭コメントに参照 IF 定義書・仮定・Confirmation/Falsification 観点を明記する。
  - `it('[Confirmation] ...')` / `it('[Falsification #N] ...')` のプレフィックスでペルソナ分離を可視化する。
- **確立済の DI・モック・決定論 Fixture パターン**:
  - **決定論的 CSPRNG**: `makeDeterministicRng(seed)`（LCG ベース `CsprngPort` 実装）により、暗号化・鍵生成・PKCE テストを 100% 再現可能に保つ。
  - **固定時計**: `ClockPort`（`nowIso()` / `nowEpochMs()` 固定値）を注入し、暗黙 `Date.now()` ゼロを担保する。
  - **境界ポート注入**: `fetchFn`（`vi.fn()`）・Worker ファクトリ・IndexedDB/Firebase ゲートウェイをコンストラクタまたはファクトリ引数で DI し、実ネットワーク通信ゼロで異常 HTTP ステータス・タイムアウト・CORS/例外変換を再現する。
- **旧テストとの差分（Phase 5 での移行方針）**:
  - 既存の 12 テストファイルは旧 29 部品（旧 `D-01〜D-13`, `B-01〜B-11`, `S-01〜S-04`）を基準としており、IF策定ループ確定の 54 部品（新規 `D-06`, `D-20`, `D-29`, `D-30`, `D-31`, `B-09`, `A-01`, `A-02`, `O-01〜O-07` および共通契約型・判別共用体化）が未カバーである。
  - Phase 5 以降は Batch 1 → Batch 5 の順に **1 責務部品 1 テストファイル（一部同領域グループ統合可）** へ刷新し、旧テストからの回帰ゼロを維持しつつ全 54 部品を 100% 網羅する。

---

## 2. Step 2〜4 共通設計規約（Confirmation / Falsification 分離）

1. **Confirmation 担当ペルソナ（仕様準拠）**:
   - 全公開メソッドの正常系（Happy Path）、仕様上の全入出力組合せ（`it.each` 活用）、正当な状態遷移パス、および業務不変条件（整数円・書記素・枝番・ハッシュ連鎖・AAD 結合等）の充足を検証する。
2. **Falsification 担当ペルソナ（実装破壊）**:
   - 「実装の欠陥を証明する」視点で、異常系・境界値・不正状態遷移・途中失敗時ロールバック/Zeroize・並行実行/タイムアウト・セキュリティ攻撃を設計する。
   - **厳格除外ルール**: 各個別 IF 定義書 **「3.1 外部コンテキスト（呼び出し元事前条件）」** の違反は下位部品の責務外であるためテスト対象から除外し、代わりに該当する上位オーケストレータ（`O-01〜O-07`）のガード句テストとして検証する。
3. **コーディング品質（Phase 5 適用基準）**:
   - AAA パターン（Arrange / Act / Assert）、1 テスト 1 責務、Fixture 最小化・テスト間完全独立、Google TypeScript Style Guide 準拠。

---

## 3. 全 57 責務部品 ＋ Firestore Rules トレーサビリティマップ

詳細マトリクス（Step 2 ドメインモデル/状態遷移/仮定・Step 3 Confirmation・Step 4 Falsification・Mutation Testing 自己監査）は、依存の下位から上位へ構成した **5 つのバッチ別テスト設計書** および **§6〜§24 の拡張テスト設計マトリクス** へ格納している。

### Batch 1：基盤・暗号・設定・SSRF・PWA/UI ポリシー・サーバ境界（10部品）
> 詳細テスト設計書: [`docs/test-designs/batch1-crypto-config-security.md`](./test-designs/batch1-crypto-config-security.md) および本書 §18・§19・§21〜§24

| 部品ID | 部品名 | 個別IF定義書（SSOT） | 目標テストファイル | 主な Confirmation / Falsification 焦点 |
| :--- | :--- | :--- | :--- | :--- |
| **D-01** | `CascadeAeadCipher` | [`D01`](./interfaces/D01-cascade-aead-cipher.md) | `src/domain/crypto/__tests__/cascadeAeadCipher.test.ts` | 二重 AEAD 往復・パディング境界・AAD 改ざん/1bit 改ざん拒否・`zeroize` |
| **D-02** | `DualHashDigestEngine` | [`D02`](./interfaces/D02-dual-hash-digest-engine.md) | `src/domain/crypto/__tests__/dualHashDigestEngine.test.ts` | SHA-256/512 NIST ベクタ一致・定数時間比較・片方不一致拒否・形式厳格検証 |
| **D-03** | `KeyHierarchyEngine` | [`D03`](./interfaces/D03-key-hierarchy-engine.md) | `src/domain/crypto/__tests__/keyHierarchyEngine.test.ts` | 3 層鍵初期化/解錠・MVK 再ラップ・24 語復元・**途中失敗時既復号鍵 Zeroize** |
| **D-04** | `CrossCaseMigrationPlanner` | [`D04`](./interfaces/D04-cross-case-migration-planner.md) | `src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts` | 4 フェーズ順序・他事案参照残存時 `REFERENCED_BY_OTHER_CASE`・前後ハッシュ不一致ロールバック |
| **D-30** | `VaultConfigPolicy` | [`D30`](./interfaces/D30-vault-config-policy.md) | `src/domain/config/__tests__/vaultConfigPolicy.test.ts` | `VaultRuntimeConfig` 判別共用体・Argon2id 下限(`32768KiB`/`iter>=3`)・BYO Firebase 検証 |
| **D-31** | `RelayUrlSecurityPolicy` | [`D31`](./interfaces/D31-relay-url-security-policy.md) | `src/domain/security/__tests__/relayUrlSecurityPolicy.test.ts` | 公開 HTTPS 許可・Local LLM ループバック許可・IPv4/IPv6/10進/8進/16進/メタデータ IP 全遮断 |
| **D-32** | `PwaInstallPolicy` | [`D32`](./interfaces/D32-pwa-install-policy.md) | `src/domain/config/__tests__/pwaInstallPolicy.test.ts` | Android/iOS/iPadOS/WebView 分類・`isStandalone` 最優先・`Windows Phone` 隔離（§18） |
| **D-33** | `WorkspaceFlowAndWindowPolicy` | [`D33`](./interfaces/D33-workspace-flow-and-window-policy.md) | `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts` | 3ページ自動遷移・全22種モーダレス窓・無限キャンバス横並び/リサイズ/拡大縮小・右ドラッグ移動・8種ボタングループ（§19・§21〜§24） |
| **B-01** | `CryptoWorkerClient` | [`B01`](./interfaces/B01-crypto-worker-client.md) | `src/adapters/crypto/__tests__/cryptoWorkerClient.test.ts` | Worker Argon2id/AEAD/ハッシュ・並行相関・タイムアウト強制終了・`onerror` 安全変換 |
| **A-02** | `ZeroLogHttpServerBoundary` | [`A02`](./interfaces/A02-zero-log-http-server-boundary.md) | `server/__tests__/zeroLogHttpServerBoundary.test.ts` | `/api/ai/relay` 転送・SSRF 遮断・サイズ超過・タイムアウト・**キー/本文ログ出力ゼロ検証** |

### Batch 2：ID・検索・証跡保全・加工・文書・Canvas・チャット・メディア（9部品）
> 詳細テスト設計書: [`docs/test-designs/batch2-identity-evidence-docs-chat.md`](./test-designs/batch2-identity-evidence-docs-chat.md)

| 部品ID | 部品名 | 個別IF定義書（SSOT） | 目標テストファイル | 主な Confirmation / Falsification 焦点 |
| :--- | :--- | :--- | :--- | :--- |
| **D-05** | `UnifiedIdAndBacklinkEngine` | [`D05`](./interfaces/D05-unified-id-and-backlink-engine.md) | `src/domain/identity/__tests__/unifiedIdAndBacklinkEngine.test.ts` | 全 10 種 ID・7 種サブアンカー・欠番再利用禁止・自己参照/上限超過拒否 |
| **D-06** | `VaultSearchIndexEngine` | [`D06`](./interfaces/D06-vault-search-index-engine.md) | `src/domain/search/__tests__/vaultSearchIndexEngine.test.ts` | `indexMode` 別独立インデックス・決定論ランキング・別 `caseId` 混入拒否 |
| **D-07** | `EvidenceIntegrityEngine` | [`D07`](./interfaces/D07-evidence-integrity-engine.md) | `src/domain/evidence/__tests__/evidenceIntegrityEngine.test.ts` | 重複検知・一括再検証・PW 保護 PDF 警告・ゴミ箱遷移時の原本ハッシュ不変性 |
| **D-08** | `RedactionRecipeEngine` | [`D08`](./interfaces/D08-redaction-recipe-engine.md) | `src/domain/evidence/__tests__/redactionRecipeEngine.test.ts` | 座標 `[0,1]` 境界・理由空文字拒否・**黒塗り1箇所以上＝焼込必須強制** |
| **D-09** | `DocumentRevisionEngine` | [`D09`](./interfaces/D09-document-revision-engine.md) | `src/domain/document/__tests__/documentRevisionEngine.test.ts` | `DocumentRevisionPayload` 判別共用体・非破壊巻戻し・`DOC→E` 双方向トレース・`javascript:` 拒否 |
| **D-10** | `MarkdownCanvasDiffEngine` | [`D10`](./interfaces/D10-markdown-canvas-diff-engine.md) | `src/domain/document/__tests__/markdownCanvasDiffEngine.test.ts` | 全承認/全却下往復恒等性・単一パス置換・未解決引用 ID の警告列挙 |
| **D-11** | `MultiChatDiffEngine` | [`D11`](./interfaces/D11-multi-chat-diff-engine.md) | `src/domain/chat/__tests__/multiChatDiffEngine.test.ts` | 7 媒体＋TZ 正規化・**同一秒連投保護**・改変/削除候補検知（範囲外誤検知ゼロ） |
| **B-09** | `BrowserOcrAndPdfInspectAdapter` | [`B09`](./interfaces/B09-browser-ocr-pdf-inspect-adapter.md) | `src/adapters/media/__tests__/browserOcrAndPdfInspectAdapter.test.ts` | `/Encrypt` 辞書検知・焼込 PNG テキスト層/EXIF 除去・ローカル完結 OCR・破損 PDF 変換 |
| **B-13** | `OfficePreviewAdapter` | [`B13`](./interfaces/B13-office-preview-adapter.md) | `src/adapters/export/__tests__/officePreviewAdapter.test.ts` | `OfficePreviewResult` 判別共用体・上限安全打切り・生 HTML 非返却（XSS 遮断） |

### Batch 3：金銭台帳・遅延損害金・時系列・監査履歴・期限・グラフ・多角視点投影・仮名漏洩ガード（10部品）
> 詳細テスト設計書: [`docs/test-designs/batch3-finance-timeline-graph-privacy.md`](./test-designs/batch3-finance-timeline-graph-privacy.md) および本書 §20

| 部品ID | 部品名 | 個別IF定義書（SSOT） | 目標テストファイル | 主な Confirmation / Falsification 焦点 |
| :--- | :--- | :--- | :--- | :--- |
| **D-12** | `ContractPaymentLedgerEngine` | [`D12`](./interfaces/D12-contract-payment-ledger-engine.md) | `src/domain/finance/__tests__/contractPaymentLedgerEngine.test.ts` | うるう年月末クランプ・通帳残高検算・M:N 突合・非整数/過剰充当拒否 |
| **D-13** | `StatutoryClaimCalculator` | [`D13`](./interfaces/D13-statutory-claim-calculator.md) | `src/domain/finance/__tests__/statutoryClaimCalculator.test.ts` | 整数円遅延損害金（1 円未満切捨て）・60 万円上限境界・民訴費用法印紙代 |
| **D-14** | `MultiScaleTimelineEngine` | [`D14`](./interfaces/D14-multi-scale-timeline-engine.md) | `src/domain/timeline/__tests__/multiScaleTimelineEngine.test.ts` | 6 段階精度・LexoRank 狭義単調性・異粒度経過レンジ表記・順序逆転拒否 |
| **D-15** | `ImmutableAuditTrailEngine` | [`D15`](./interfaces/D15-immutable-audit-trail-engine.md) | `src/domain/timeline/__tests__/immutableAuditTrailEngine.test.ts` | 追記専用ハッシュ連鎖・空理由/差分ゼロ拒否・中間改ざん/時刻逆転検知 |
| **D-16** | `LegalDeadlineEngine` | [`D16`](./interfaces/D16-legal-deadline-engine.md) | `src/domain/timeline/__tests__/legalDeadlineEngine.test.ts` | 5 段階緊急度境界（`-1/0/7/8/30/31/90/91` 日）・うるう年 5 年時効クランプ |
| **D-17** | `FactEvidenceGraphEngine` | [`D17`](./interfaces/D17-fact-evidence-graph-engine.md) | `src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts` | 孤立主張抽出・自己ループ/重複エッジ/不存在ノード拒否 |
| **D-18** | `OrgAndRelationChartEngine` | [`D18`](./interfaces/D18-org-and-relation-chart-engine.md) | `src/domain/graph/__tests__/orgAndRelationChartEngine.test.ts` | 親子循環検知・根拠なし要裏付け警告・Mermaid 構文注入エスケープ |
| **D-34** | `NodeMultiPerspectiveLayoutEngine` | [`D34`](./interfaces/D34-node-multi-perspective-layout-engine.md) | `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts` | 4 視点決定論投影・時系列無日付トレイ・アンカー強調・客観裏付け判定（§20） |
| **D-19** | `PseudonymMappingEngine` | [`D19`](./interfaces/D19-pseudonym-mapping-engine.md) | `src/domain/privacy/__tests__/pseudonymMappingEngine.test.ts` | 事案優先＋最長一致単一パス・AI 往復復元・正規表現メタ文字エスケープ・残存 PII 警告 |
| **D-20** | `LiveLeakGuardPolicy` | [`D20`](./interfaces/D20-live-leak-guard-policy.md) | `src/domain/privacy/__tests__/liveLeakGuardPolicy.test.ts` | 無条件中立タイトル・操作文言マスク・サムネイル保護判定・URL エンコード実名検知 |

### Batch 4：e-Gov・手続きガイド・提出出力・同期・共有・境界アダプタ群（20部品）
> 詳細テスト設計書: [`docs/test-designs/batch4-legal-output-sync-share.md`](./test-designs/batch4-legal-output-sync-share.md)

| 部品ID | 部品名 | 個別IF定義書（SSOT） | 目標テストファイル | 主な Confirmation / Falsification 焦点 |
| :--- | :--- | :--- | :--- | :--- |
| **D-21** | `EgovLawParser` | [`D21`](./interfaces/D21-egov-law-parser.md) | `src/domain/legal/__tests__/egovLawParser.test.ts` | JSON/XML 正規化統一・出典表記・XXE 宣言安全拒否 |
| **D-22** | `DisputeProcedureGuideEngine` | [`D22`](./interfaces/D22-dispute-procedure-guide-engine.md) | `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts` | 全事件類型チェック・年間 10 回上限境界・簡裁検索・弁護士法 72 条免責 |
| **D-23** | `ExhibitNumberingAndBriefEngine` | [`D23`](./interfaces/D23-exhibit-numbering-and-brief-engine.md) | `src/domain/output/__tests__/exhibitNumberingAndBriefEngine.test.ts` | 立場別枝番採番・`EvidenceDescriptionRow` 全項目維持・仮名未黒塗り警告 |
| **D-24** | `CertifiedMailFormatter` | [`D24`](./interfaces/D24-certified-mail-formatter.md) | `src/domain/output/__tests__/certifiedMailFormatter.test.ts` | 書記素 20×26 折返し・サロゲートペア保護・不許可文字警告 |
| **D-25** | `MintsSubmissionPlanner` | [`D25`](./interfaces/D25-mints-submission-planner.md) | `src/domain/output/__tests__/mintsSubmissionPlanner.test.ts` | 100 文字リネーム・200MB 分割・PW-PDF ブロック・CSV 数式インジェクション防御 |
| **D-26** | `MultiCloudStorageRouter` | [`D26`](./interfaces/D26-multi-cloud-storage-router.md) | `src/domain/sync/__tests__/multiCloudStorageRouter.test.ts` | 容量ルーティング/フェイルオーバー・孤立 Blob 抽出・全枯渇時 `QUOTA_EXCEEDED` |
| **D-27** | `SyncConflictResolver` | [`D27`](./interfaces/D27-sync-conflict-resolver.md) | `src/domain/sync/__tests__/syncConflictResolver.test.ts` | 3-way 判定（`noop`/`push`/`pull`/`preserve-conflict-copy`）・データ損失ゼロ |
| **D-28** | `VaultBackupSerializer` | [`D28`](./interfaces/D28-vault-backup-serializer.md) | `src/domain/backup/__tests__/vaultBackupSerializer.test.ts` | `.shokoban-vault` 往復・`manifestSha256` 改ざん検知・`__proto__` 汚染遮断 |
| **D-29** | `ScopedSharePolicyEngine` | [`D29`](./interfaces/D29-scoped-share-policy-engine.md) | `src/domain/share/__tests__/scopedSharePolicyEngine.test.ts` | `#key=` フラグメント限定・パスコード KDF・終端状態ロック（`TERMINAL_STATE_LOCKED`） |
| **B-02** | `IndexedDbVaultStore` | [`B02`](./interfaces/B02-indexeddb-vault-store.md) | `src/adapters/storage/__tests__/indexedDbVaultStore.test.ts` | チャンク/Blob 永続化・**公開法令キャッシュの物理分離**・`QUOTA_EXCEEDED` 変換 |
| **B-03** | `GoogleDriveClient` | [`B03`](./interfaces/B03-google-drive-client.md) | `src/adapters/storage/__tests__/storageClients.test.ts` | 容量クランプ・ETag 付送信・空入力通信前拒否・401/403/404/412 変換 |
| **B-04** | `DropboxClient` | [`B04`](./interfaces/B04-dropbox-client.md) | `src/adapters/storage/__tests__/storageClients.test.ts` | PKCE `S256`・非 HTTPS 拒否・`..` パストラバーサル通信前拒否・`rev` 競合 |
| **B-05** | `R2SigV4Client` | [`B05`](./interfaces/B05-r2-sigv4-client.md) | `src/adapters/storage/__tests__/storageClients.test.ts` | AWS4-HMAC-SHA256 決定論署名・CORS 検査・**秘密鍵エラー文非露出** |
| **B-06** | `FirebaseVaultGateway` | [`B06`](./interfaces/B06-firebase-vault-gateway.md) | `src/adapters/firebase/__tests__/firebaseVaultGateway.test.ts` | オーナーロック・`VaultChunkPath`・750KB 境界・`emailVerified`・終端共有 |
| **B-07** | `EgovLawApiClient` | [`B07`](./interfaces/B07-egov-law-api-client.md) | `src/adapters/egov/__tests__/egovLawApiClient.test.ts` | JSON 取得・**JSON 失敗→XML 自動フォールバック**・双方失敗 `UNSUPPORTED_FORMAT` |
| **B-08** | `ByoAiClient` | [`B08`](./interfaces/B08-byo-ai-client.md) | `src/adapters/ai/__tests__/byoAiClient.test.ts` | `ByoAiProfile` 判別共用体・`D-31` SSRF 遮断・401/429 変換・**API キー非露出** |
| **B-10** | `CourtPdfExportAdapter` | [`B10`](./interfaces/B10-court-pdf-export-adapter.md) | `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts` | 二層 PDF 生成・`EvidenceDescriptionRow` 描画・**黒塗りページ OCR 混入時即拒否** |
| **B-11** | `PaymentExcelExportAdapter` | [`B11`](./interfaces/B11-payment-excel-export-adapter.md) | `src/adapters/export/__tests__/paymentExcelExportAdapter.test.ts` | 支払経過＆遅延損害金 `.xlsx` バイナリ生成・非整数拒否 |
| **B-12** | `MintsZipExportAdapter` | [`B12`](./interfaces/B12-mints-zip-export-adapter.md) | `src/adapters/export/__tests__/mintsZipExportAdapter.test.ts` | 200MB 分割 ZIP・100 文字/トラバーサル拒否・バッチ上限超過 `SIZE_LIMIT_EXCEEDED` |
| **B-14** | `OfflineShareHtmlBuilder` | [`B14`](./interfaces/B14-offline-share-html-builder.md) | `src/adapters/export/__tests__/offlineShareHtmlBuilder.test.ts` | 自己完結 HTML・**`</script>` / `-->` XSS 完全エスケープ** |

### Batch 5：調停層（`O-01〜O-07`）・クライアント起動境界（`A-01`）・Firestore Security Rules
> 詳細テスト設計書: [`docs/test-designs/batch5-orchestrators-bootstrap-rules.md`](./test-designs/batch5-orchestrators-bootstrap-rules.md)

| 部品ID | 部品名 | 個別IF定義書（SSOT） | 目標テストファイル | 主な Confirmation / Falsification 焦点 |
| :--- | :--- | :--- | :--- | :--- |
| **O-01** | `VaultSessionOrchestrator` | [`O01`](./interfaces/O01-vault-session-orchestrator.md) | `src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts` | `VaultSessionState` 遷移・オーナーロック遮断・Mode A 通信ゼロ・自動ロック Zeroize |
| **O-02** | `CaseWorkspaceOrchestrator` | [`O02`](./interfaces/O02-case-workspace-orchestrator.md) | `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts` | 一次資料蓄積・移設失敗ロールバック・実名/仮名分離検索・ロック中ガード |
| **O-03** | `SyncAndPreservationOrchestrator` | [`O03`](./interfaces/O03-sync-and-preservation-orchestrator.md) | `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts` | `SyncLifecycleState` 排他・IDB 先行保存・非破壊競合保全・`dryRun` |
| **O-04** | `AiAndLegalGuidanceOrchestrator` | [`O04`](./interfaces/O04-ai-and-legal-guidance-orchestrator.md) | `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts` | オフライン法令キャッシュ・未登録フォールバック・**生実名外部送信ゼロ** |
| **O-05** | `WorkspaceUiFeedbackOrchestrator` | [`O05`](./interfaces/O05-workspace-ui-feedback-orchestrator.md) | `src/orchestrators/__tests__/workspaceUiFeedbackOrchestrator.test.ts` | 仮名進捗/エラー自動マスク・中立タブタイトル・サムネイル一時解除と自動リセット |
| **O-06** | `SubmissionAndShareOrchestrator` | [`O06`](./interfaces/O06-submission-and-share-orchestrator.md) | `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts` | 黒塗り焼込 PDF パイプライン・全 5 提出出力・Mode A/B オンライン共有ブロック |
| **O-07** | `CaseAnalysisAndLedgerOrchestrator` | [`O07`](./interfaces/O07-case-analysis-and-ledger-orchestrator.md) | `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts` | 監査履歴付出来事更新・年表/期限/グラフ/組織図統合・整数円台帳試算 |
| **A-01** | `ClientBootstrapAndErrorBoundary` | [`A01`](./interfaces/A01-client-bootstrap-error-boundary.md) | `src/app/__tests__/clientBootstrapAndErrorBoundary.test.ts` | `root` 欠損非墜落・Error Boundary 機密/鍵非露出復旧 |
| **Rules** | `firestore.rules` | [`security_spec.md`](../security_spec.md) | `tests/security/firestoreRules.test.ts` | 5 大データ不変条件 ＋ **Dirty Dozen 12 種攻撃全件 `PERMISSION_DENIED`** |

---

## 4. 見落としやすいエッジケース 11 項目カバレッジ監査（Step 4 チェックリスト）

| # | エッジケース分類 | 重点検証対象部品（代表 Case ID） | 検証状態 |
| :-: | :--- | :--- | :-: |
| 1 | Null / Empty / Blank | `D-01〜D-31`, `B-01〜B-14`, `A-01`（空文字・空白・0 バイト・`null` ルート要素） | 設計済 |
| 2 | 最小値 / 最大値 / 範囲外 | `D-01`（ブロック長）, `D-08`（座標 `[0,1]`）, `D-12/D-13`（整数円・60万円）, `D-16`（緊急度境界）, `D-25`（100字/200MB）, `D-29`（1..100回）, `D-30`（Argon2id 下限） | 設計済 |
| 3 | フォーマット / 文字コード / TZ / ロケール | `D-05`（10種ID）, `D-10`（CRLF/LF）, `D-11`（TZ/BOM）, `D-12/D-16`（うるう年/2月30日）, `D-19`（正規表現メタ文字）, `D-24`（書記素・サロゲートペア） | 設計済 |
| 4 | 重複データ / 一意性制約違反 | `D-03`（重複事案ID）, `D-05`（欠番非再利用）, `D-07`（SHA-256重複）, `D-17`（重複エッジ）, `D-23`（重複証跡ID）, `D-25`（重複ファイル名回避） | 設計済 |
| 5 | 競合状態（Race Condition） / 同時更新 | `B-01`（並行 Worker 相関）, `D-27`（3-way 競合コピー）, `O-03`（`synchronizeNow` 2重排他）, `B-03/B-04/B-05`（ETag/rev 412 競合） | 設計済 |
| 6 | リトライ / タイムアウト / 部分失敗 | `B-01`（Worker timeout→terminate）, `B-07`（JSON 失敗→XML フォールバック）, `A-02`/`B-08`（`AbortController` タイムアウト）, `O-05`（複数タスク片方失敗） | 設計済 |
| 7 | ロールバック / 整合性破綻 / Zeroize | `D-03`（途中アンラップ失敗時 Zeroize）, `D-04`/`O-02`（移設失敗時旧スコープ無傷）, `D-15`（ハッシュ連鎖改ざん）, `D-18`（親子循環） | 設計済 |
| 8 | 外部サービス障害 / 遅延 | `B-02`（IDB 中断/Quota）, `B-03〜B-08`（401/403/404/429/5xx/CORS/ネットワーク切断）, `O-03`（ローカル保全＋リモート失敗） | 設計済 |
| 9 | 権限エラー / 期限切れ / 論理削除 | `D-07`（ゴミ箱不変性）, `D-29`/`B-06`（終端状態ロック）, `O-01`（オーナーロック不一致）, `O-02`/`O-06`/`O-07`（ロック中/Mode A 遮断）, `firestore.rules` | 設計済 |
| 10 | 大容量データ / メモリ枯渇 | `D-06`（1,000件検索）, `D-13`（1億円整数演算）, `D-25`/`B-12`（200MB 超過）, `B-06`（750KB 上限）, `B-13`（`maxCells`/`maxChars` 打切り）, `A-02`（`maxBodyBytes`） | 設計済 |
| 11 | セキュリティ攻撃ベクトル | `D-01`（AAD/タグ改ざん）, `D-20`（URL エンコード実名漏洩）, `D-21`（XXE）, `D-25`（CSV 数式注入）, `D-28`（`__proto__` 汚染）, `D-31`/`A-02`（SSRF 難読化）, `B-10`（黒塗り下層 OCR 遮断）, `B-14`（`</script>` XSS）, `firestore.rules`（Dirty Dozen 12種） | 設計済 |

---

## 5. Mutation Testing 観点の自己レビュー ＆ Phase 5（Red）移行計画

### 5.1 重点ミューテーション殺傷確認
- **論理条件反転変異**: `D-02`（`&&`→`||`）・`D-08`（`>= 1`→`> 1`）・`D-16`（`<`→`<=`）・`D-29`（`viewCount >= maxViews`→`>`）に対し、境界ちょうど値（0 / 1 / 7 / 8 / 600,000 / 600,001 / maxViews）を `it.each` で網羅設計済。
- **副作用削除変異（サイレントスキップ）**: `D-03`（`finally` 内 Zeroize 削除）・`A-02`（ログへのキー混入）・`O-02`（移設失敗時の旧削除スキップ欠落）・`O-04`（トークン化失敗時の生送信抑止）に対し、スパイ呼出回数（`toHaveBeenCalledTimes(0)`）およびバッファ全 `0` 検証を必須化。

### 5.2 Phase 5（Red）〜Phase 8（検証）の実行バッチ順序
Phase 5 以降は依存の最下位から上位へ、**1 バッチ単位で Phase 5（Red）→ Phase 6（Green）→ Phase 7（Refactor）→ Phase 8（検証）** を統合せず 1 フェーズずつ完遂する。
1. **Batch 1**: `D-01〜D-04`, `D-30`, `D-31`, `B-01`, `A-02`（8 部品）
2. **Batch 2**: `D-05〜D-11`, `B-09`, `B-13`（9 部品）
3. **Batch 3**: `D-12〜D-20`（9 部品）
4. **Batch 4**: `D-21〜D-29`, `B-02〜B-08`, `B-10〜B-12`, `B-14`（20 部品）
5. **Batch 5**: `O-01〜O-07`, `A-01`, `firestore.rules`（8 部品 ＋ ルール検証）

---

## 6. 差し戻し改定分の追加テスト設計マトリクス（Confirmation / Falsification 分離）

Phase 2 差し戻し監査で確定した `A-02`・`B-09`・`D-29`・`O-06`・`S-04` の追加・強化契約について、Confirmation 担当・Falsification 担当の両ペルソナで設計した検証マトリクスを以下に定義する。

| Case ID | 対象部品 | ペルソナ | 検証シナリオ（契約・境界・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **A02-C02** | `A-02` | Confirmation | `parseAllowedOrigins` がカンマ区切り・前後空白・パス付 URL を正規 `.origin` 配列へ正規化・重複除去し、不正トークンを無視する | 正規 `.origin` の重複なし配列 |
| **A02-C03** | `A-02` | Confirmation | `evaluateRelayOrigin` が ① `originHeader` 未指定、② `Host` 一致同一オリジン、③ `allowedOrigins` 明示一致の3経路を許可する | `allowed: true` + 適切な `allowOriginHeader` |
| **A02-C04** | `A-02` | Confirmation | `mapErrorCodeToHttpStatus` が正規 `DomainErrorCode` 全主要値（`INVALID_INPUT`→400, `AUTHORIZATION_DENIED`/`SSRF_BLOCKED`→403, `NOT_FOUND`→404, `CONFLICT`→409, `SIZE_LIMIT_EXCEEDED`→413, `TIMEOUT`→504, その他→502）を決定論変換する | 各正規 HTTP ステータスコード |
| **A02-F06** | `A-02` | Falsification (#11) | `evaluateRelayOrigin` に未許可外部オリジン・大文字小文字混在偽装・`javascript:`・`file://`・不正 URL 文字列を渡す | `{ allowed: false, error.code: 'AUTHORIZATION_DENIED' }` |
| **B09-C04** | `B-09` | Confirmation | `rasterizePageWithRedactions` が `exhibitStampLabel` をトリムして `PageRasterizerPort` へ引き渡し、`rasterizeTextSheetToPng` が日本語 A4 テキストシート PNG（既定 DPI=150）を返す | `ok: true` + `RasterizedPngResult` |
| **B09-F04** | `B-09` | Falsification (#1/#2/#8) | `rasterizeTextSheetToPng` に空 `heading`・空白のみ `heading`・DPI 境界外（71 / 601 / NaN）、および `rasterizePageWithRedactions` に 81 文字超過 `exhibitStampLabel` を渡す；さらにポート例外発生時の変換 | `INVALID_INPUT`（入力違反）および `EXTERNAL_IO_ERROR`（ポート障害・無言握りつぶしゼロ） |
| **D29-C04** | `D-29` | Confirmation | `validateShareSpec` が 120 文字ちょうど `watermarkText` のトリムを許可し空白のみを `undefined` へ正規化。`buildPasscodeBindingSalt(shareId)` が 48byte 以上の決定論ソルトを返し `derivePasscodeBoundKey` と結合往復できる | `ok: true` + 決定論 32byte 結合鍵 |
| **D29-F03** | `D-29` | Falsification (#2/#3/#11) | `validateShareSpec` に 121 文字 `watermarkText` を渡し、`buildPasscodeBindingSalt` に短すぎる/記号混入 `shareId` を渡し、異なる `shareId` 同士で同一パスコードでも鍵が一致しないことを検証 | 121 文字・不正 `shareId` は `INVALID_INPUT`、別 `shareId` は別結合鍵 |
| **O06-C04** | `O-06` | Confirmation | `createScopedShare` に `passcode` と `watermarkText`（実名含む＋`displayMode: 'pseudonym'`）を指定した場合、① `D-29.buildPasscodeBindingSalt(shareId)` + `derivePasscodeBoundKey` で結合した鍵（生 `baseShareKey` と異なる）で暗号化し、② 復号ペイロードに仮名化済 `watermarkText` が含まれる | 結合鍵による暗号化・仮名化 `watermarkText` 格納・生鍵ゼロ消去 |
| **O06-F03** | `O-06` | Falsification (#2/#11) | `createScopedShare` に 121 文字超過 `watermarkText` を渡した場合、`B-01`/`B-06` を 1 回も呼ばずに `INVALID_INPUT` で拒否する | `INVALID_INPUT`・`cryptoWorker`/`firebaseGateway` 呼出 0 回 |
| **S04-C02** | `S-04` | Confirmation | `initializeKeyHierarchy` が D-03 規約の 24 語リカバリーフレーズを返し、`decodeRecoveryKeyWithLegacyFallback` が 24 語形式と旧 `SKB-...` 形式の双方を元 MVK 32byte へ完全復元する | 24 語・旧 `SKB-...` 双方で元 MVK とバイト一致 |
| **S04-F03** | `S-04` | Falsification (#1/#3/#11) | `decodeRecoveryKeyWithLegacyFallback` に空文字・23 語・1 語改ざん（チェックサム不一致）・壊れた `SKB-` 文字列を渡す | すべて `ok: false` + `CRYPTO_INVALID_KEY` |

---

## 7. 残課題 Batch 1 追加テスト設計マトリクス（Confirmation / Falsification 分離）

Phase 2 監査で確定した `B-02`（公開法令キャッシュ一覧・個別削除・専用クリア）・`B-09`（安全 SVG→PNG ラスタライズ）・`D-12`（通帳 OCR テキスト解析）の検証マトリクスを以下に定義する。

| Case ID | 対象部品 | ペルソナ | 検証シナリオ（契約・境界・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B02-C02** | `B-02` | Confirmation | `listPublicLawCache` が `lawId` 昇順でキャッシュ一覧を返し、`deletePublicLawCache` が指定法令のみ削除し、`clearPublicLawCache` が公開法令キャッシュのみ全消去して `encrypted_chunks` / `encrypted_blobs` を一切破損しない | 昇順一覧・個別削除・暗号化ストア完全保全 |
| **B02-F03** | `B-02` | Falsification (#1/#8) | `deletePublicLawCache` に空文字・空白のみを渡し、バックエンド例外時に `listPublicLawCache` / `clearPublicLawCache` が未捕捉例外を投げないことを検証 | 空入力は `INVALID_INPUT`、障害時は `EXTERNAL_IO_ERROR` |
| **B09-C05** | `B-09` | Confirmation | `rasterizeSvgToPng` が安全な `<svg>` マークアップと解像度（既定背景 `#FFFFFF`）を `SvgRasterizerPort` へ委譲し `RasterizedPngResult` を返す | `ok: true` + `backgroundHex: '#FFFFFF'` 委譲 |
| **B09-F05** | `B-09` | Falsification (#1/#2/#8/#11) | `rasterizeSvgToPng` に空 SVG・`<script>` 混入・`<foreignObject>` 混入・`onload=` イベントハンドラ・`javascript:`・外部 `href="https://..."`・解像度範囲外（63 / 4097）・不正 `#ZZZ` 背景色・ポート例外を渡す | 危険/不正入力はポート未呼出で `INVALID_INPUT`、ポート例外は `EXTERNAL_IO_ERROR` |
| **D12-C04** | `D-12` | Confirmation | `parsePassbookOcrText` が ① 5列/4列 CSV/TSV（ヘッダ行スキップ）、② 全角数字・和暦（`R8.4.25` / `令和8年4月25日`）・2数値/3数値自由形式通帳 OCR 行を正確に `PassbookRow[]` へ変換し、`auditPassbookBalances` とそのまま連結検算できる | 正確な `YYYY-MM-DD`・整数円・1始まり `rowIndex`・残高検算完全一致 |
| **D12-F04** | `D-12` | Falsification (#1/#2/#3) | `parsePassbookOcrText` に空文字・ヘッダ行のみ・不正暦日（`2026-02-30`）・小数金額（`5000.5`）・負数金額（`-1000`）を渡す | すべて `ok: false` + `INVALID_INPUT` |

---

## 8. 残課題 Batch 2 追加テスト設計マトリクス（Confirmation / Falsification 分離）

Phase 2 監査で確定した `D-19`（共通人物の事案別仮名・役割上書き解決 `resolveActorCaseOverride`）および `B-09`（外部通信ゼロの既定ブラウザローカル OCR ランナー `browserLocalOcrRunnerPort`）の検証マトリクスを以下に定義する。

| Case ID | 対象部品 | ペルソナ | 検証シナリオ（契約・境界・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D19-C04** | `D-19` | Confirmation | `resolveActorCaseOverride` が ① 仮名・役割双方上書き、② 仮名のみ上書き、③ 上書き未指定（共通値フォールバック）を正確にトリム解決し、`hasAliasOverride`/`hasRoleOverride` を返す | 事案側優先の実効値＋正確な上書きフラグ |
| **D19-F04** | `D-19` | Falsification (#1/#3) | `resolveActorCaseOverride` に空 `actorId`・空白のみ `realName`・空白のみ上書き文字列・共通値と同一文字列の上書きを渡す | 空 `actorId`/`realName` は `INVALID_INPUT`、空白/同一上書きは共通値維持かつ `hasOverride: false` |
| **B09-C06** | `B-09` | Confirmation | `defaultBrowserOcrAndPdfInspectAdapter.extractOcrText` が埋込テキスト層（`BT (...) Tj ET`）を含む PDF から外部通信ゼロでテキストブロックと進捗（`0..100`）を抽出する | `ok: true`・抽出本文一致・`lowConfidence: false`・外部 `fetch` 0 回 |
| **B09-F06** | `B-09` | Falsification (#1/#8/#11) | `defaultBrowserOcrAndPdfInspectAdapter.extractOcrText` に ① 埋込テキスト層なし PDF、② パスワード保護 `/Encrypt` PDF、③ `TextDetector` 未搭載環境の PNG 画像を渡す | ①③ は外部通信ゼロで `lowConfidence: true` 要確認ブロックを返却、② は `PASSWORD_PROTECTED_PDF` または安全拒否 |

---

## 9. 残課題 Batch 3 追加テスト設計マトリクス（Confirmation / Falsification 分離）

Phase 2 監査で確定した `B-03`（Google Drive BYO Client ID `drive.file` 固定 OAuth 認可 URL 生成 `buildByoOAuthAuthorizeUrl`）および `B-14`（単体ブラウザ完結 Cascade AEAD 復号 HTML およびオフライン ZIP パッケージ生成 `buildOfflineShareZip`）の検証マトリクスを以下に定義する。

| Case ID | 対象部品 | ペルソナ | 検証シナリオ（契約・境界・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B03-C04** | `B-03` | Confirmation | `buildByoOAuthAuthorizeUrl` に有効な BYO `clientId`・HTTPS / `http://localhost` `redirectUri`・CSRF `state` を渡す | `ok: true`・`scope=https://www.googleapis.com/auth/drive.file` 固定・`response_type=token`・指定パラメータ完全一致 |
| **B03-F04** | `B-03` | Falsification (#1/#11) | `buildByoOAuthAuthorizeUrl` に空 `clientId`・空 `state`・非 HTTPS 外部 URL（`http://evil.example/cb`）・`javascript:` URL を渡す | すべて `ok: false` + `INVALID_INPUT` |
| **B14-C02** | `B-14` | Confirmation | `buildSelfContainedHtml` に実 `cryptoPrimitives.encryptCascade` 暗号化エンベロープ（通常 SK ＆ パスコード結合 SK の双方）を渡し、HTML 内蔵の単体復号スクリプトを外部通信ゼロで実行する | `innerHTML` ゼロ・外部 CDN ゼロ・内蔵復号スクリプトが元 JSON ペイロードを 1 バイト違わず完全復号 |
| **B14-C03** | `B-14` | Confirmation | `buildOfflineShareZip` が `index.html`・`envelope.shokoban-share.json`・`README_HOW_TO_OPEN.txt` の 3 ファイルを同梱した有効 ZIP を生成する | `ok: true`・`JSZip.loadAsync` で全 3 ファイル抽出成功・平文/共有鍵非含有 |
| **B14-F03** | `B-14` | Falsification (#1/#11) | `buildOfflineShareZip` への空 `shareTitle`/空 `ciphertextBase64`/不正 `exportedAtIso` 入力、および HTML 内蔵単体復号スクリプトへの誤共有鍵・誤パスコード・改ざん暗号文入力 | `buildOfflineShareZip` は `INVALID_INPUT`、内蔵単体復号は認証タグ不一致で復号拒否 |

---

## 10. Wave 1 追加テスト設計マトリクス（セキュリティ・保全・提出出力強化）

> 詳細テスト設計書（Step 1〜4 全記録・判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave1-security-preservation-court-output.md`](./test-designs/wave1-security-preservation-court-output.md)

Wave 1 Phase 2 再監査（10 / 10 Pass）で確定した `D-08`・`D-23`・`D-28`・`S-02`・`B-09`・`B-10`・`O-03`・`O-04`・`O-06` の拡張契約（`REQ-016`, `REQ-036`, `REQ-066`, `REQ-069`〜`REQ-073`）に対する追加テストマトリクスを以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D08-C04** | `D-08` | Confirmation | `basisLawIds` 検証と必須 `redactionDetails`（0 件時は `[]`）生成 | `ok: true`・全黒塗り詳細または `[]` 返却 |
| **D08-F04** | `D-08` | Falsification (#1/#3) | `basisLawIds` に空文字・空白要素混入 | `INVALID_INPUT` |
| **D23-C04** | `D-23` | Confirmation | `ExhibitSourceItem.redactionDetails` → `EvidenceDescriptionRow.redactionDetails` の欠落なし転記 | 全フィールド完全一致 |
| **D23-F02** | `D-23` | Falsification (#1/#4) | `lastVerifiedAtIso: null` 保持（時刻捏造ゼロ）および存在しない ID の拒否 | `null` 維持 / `INVALID_INPUT` |
| **D28-C02** | `D-28` | Confirmation | v2 `encryptedBlobs` 往復（`manifestSha256` 全対象算出）および v1 後方互換復元（`encryptedBlobs: {}`） | v2/v1 双方 `ok: true` |
| **D28-F03** | `D-28` | Falsification (#1/#3/#11) | v2 `encryptedBlobs` 1 文字改ざん・`__proto__`/`constructor` 汚染・v2 必須欠落 | 改ざん `INVARIANT_VIOLATION`・汚染/欠落 `INVALID_INPUT` |
| **S02-C02** | `S-02` | Confirmation | Store v2 判別共用体組立て（`manifestSha256`・`encryptedBlobs` 必須）および v1 後方互換検証 | v2 出力・v1/v2 検証通過 |
| **S02-F02** | `S-02` | Falsification (#1/#3/#11) | Store v2 `encryptedBlobs` 1 文字改ざん・必須項目欠落・汚染キー混入 | 改ざん `CRYPTO_AUTH_FAILED`・不正 `PARSE_FAILED` |
| **B09-C07** | `B-09` | Confirmation | `rasterizeTextSheetToPages` による 120 行日本語シートの自動複数ページ分割（無言切捨てゼロ） | 3 ページ PNG 配列返却 |
| **B09-C08** | `B-09` | Confirmation | `rasterizePageWithLayout` の用紙サイズ優先順位解決と `a4-split` 縦長複数枚分割 | 決定論的 `paperSize` 委譲・複数 PNG 返却 |
| **B09-F07** | `B-09` | Falsification (#1/#2/#8) | 空白 `heading`・DPI/`maxLinesPerPage` 範囲外・ポート例外 | `INVALID_INPUT`（ポート未呼出）/ `EXTERNAL_IO_ERROR` |
| **B09-F08** | `B-09` | Falsification (#1/#2/#10/#11) | `/Encrypt` PDF 遮断・不正入力・`a4-split` 33 ページ超過 | `PASSWORD_PROTECTED_PDF` / `INVALID_INPUT` / `SIZE_LIMIT_EXCEEDED` |
| **B10-C02** | `B-10` | Confirmation | 日本語表紙（印紙代・予納切手内訳・持参原本チェック）＆ 60 行超証拠説明書（`redactionDetails`・`lastVerifiedAtIso`）の複数ページ描画 | `?` 文字化けなし・無言切捨てなし `%PDF-` 生成 |
| **B10-C03** | `B-10` | Confirmation | `application/pdf` 原本ページ埋込（`sourcePdfPageIndex` 明示/既定 `pageNumber - 1`）＋透明 OCR 層＋黒塗り焼込 PNG 混在 | 二層 PDF 正常生成 |
| **B10-C04** | `B-10` | Confirmation | `generateMintsExhibitPdf` による A4/A3 用紙統一・PDF メタデータ物理クリア | 指定寸法一致・メタデータ全空 |
| **B10-F03** | `B-10` | Falsification (#1/#2/#11) | `/Encrypt` PDF・範囲外 `sourcePdfPageIndex`・空入力・mints 焼込ページ OCR 混入 | `PASSWORD_PROTECTED_PDF` / `INVALID_INPUT` / `INVARIANT_VIOLATION` |
| **O03-C04** | `O-03` | Confirmation | 一括再検証時の `updateEvidenceLastVerifiedAt`（合格 ID のみ）およびフルバックアップの `encryptedBlobs` 出力/復元 | 合格 ID のみ永続更新・Blob 完全往復 |
| **O03-F03** | `O-03` | Falsification (#6/#7/#11) | 改ざん v2 バックアップ復元拒否（IDB/Blob 書込 0 回）および `updateEvidenceLastVerifiedAt` 失敗伝播 | `INVARIANT_VIOLATION`（無改変）/ `EXTERNAL_IO_ERROR`＋失敗通知 |
| **O04-C04** | `O-04` | Confirmation | `proposeCanvasDiffWithAi` の承認済外部 AI 仮名化往復・ローカル LLM 直行・`O-05` 進捗報告 | `ok: true`・生実名非送信・進捗開始/完了報告 |
| **O04-F03** | `O-04` | Falsification (#9/#11) | `proposeCanvasDiffWithAi` の未承認外部 AI 遮断および SSRF 遮断 | `AUTHORIZATION_DENIED` / `SSRF_BLOCKED`・`B-08` 呼出 0 回 |
| **O06-C05** | `O-06` | Confirmation | 紙 PDF への `D-13` 連動印紙代・表紙項目・`redactionDetails`・`B-09.rasterizePageWithLayout`・PDF 原本連携 | 全必須項目・二層処理の欠落なし連携 |
| **O06-C06** | `O-06` | Confirmation | mints ZIP の全証跡 A4/A3 黒塗り焼込＆メタデータ除去 PDF 化（生原本非格納）＋実当事者 CSV（仮名化対応） | 変換済 PDF のみ `B-12` 格納・実当事者 CSV 生成 |
| **O06-F04** | `O-06` | Falsification (#6/#8/#11) | mints 変換中の `B-09`/`B-10` 失敗時に生原本バイナリへフォールバックせず即中断 | エラー返却・`B-12` 呼出 0 回 |

---

## 11. Wave 2 追加テスト設計マトリクス（7 大チャット・時系列・主張 `CLM-`・人物ドシエ）

> 詳細テスト設計書（Step 1〜4 全記録・判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave2-chat-timeline-claims-graph.md`](./test-designs/wave2-chat-timeline-claims-graph.md)

Wave 2 Phase 2 再監査（10 / 10 Pass）で確定した `D-14`・`D-17`・`O-07`（および既存テスト済 `D-11` / `D-18` 接続）の拡張契約（`REQ-029`, `REQ-045`, `REQ-049`, `REQ-050`, `REQ-052`, `REQ-055`, `REQ-056`）に対する追加テストマトリクスを以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D14-C05** | `D-14` | Confirmation | `entityKind: 'relation'` (`REL`) を含む全 6 種混在と `MSG` 秒精度保持 | 全 6 種決定論ソート・既知日時 `estimatedRange: null` |
| **D14-C06** | `D-14` | Confirmation | 過去日付イベント後発追加（非単調 `lexoRank`）下での前後アンカー拘束 `unknown` 順序＆推定レンジ算出 | `[C, A, U1, U2, B]` 維持＋正確な `earliestBound`/`latestBound` |
| **D14-C07** | `D-14` | Confirmation | 片側アンカー（`anchorPrevId` のみ / `anchorNextId` のみ）の配置と推定レンジ算出 | 直後（`〜以降`）/ 直前（`〜以前`）配置 |
| **D14-F04** | `D-14` | Falsification (#1/#4/#7) | 自己アンカー指定（`anchorPrevId === id` / `anchorNextId === id`）および空白 `lexoRank` | `INVALID_INPUT` |
| **D14-F05** | `D-14` | Falsification (#2/#7) | アンカー逆転時（`prevIdx >= nextIdx`）の安全な `lexoRank` フォールバック | 例外ゼロ・フォールバック配置＋妥当推定レンジ |
| **D14-F06** | `D-14` | Falsification (#1/#9) | 未存在アンカー ID 指定時の安全な `lexoRank` フォールバック | 例外ゼロ・フォールバック配置 |
| **D17-C04** | `D-17` | Confirmation | `validateClaimRecord` による `CLM-` 形式・4 種認否・実在暦日/`null`・`linkedRefs` トリム重複除去 | `ok: true`・正規化 `ClaimRecord` 返却 |
| **D17-C05** | `D-17` | Confirmation | `summarizeClaimsAndAdmissions` の集計・`softDeleted` 除外・サブアンカー/グラフ間接裏付け判定・争点抽出 | 件数一致・`unbackedClaimIds`/`disputedClaimIds` 昇順一致 |
| **D17-F03** | `D-17` | Falsification (#1/#2/#3) | 非準拠 ID（`CLAIM-1`/`CLM-1`）・空文字・不正暦日（`2026-02-30`）・時刻逆転・空白 `linkedRefs` | 全件 `INVALID_INPUT` |
| **D17-F04** | `D-17` | Falsification (#4/#9/#11) | 作成文書 `DOC-` のみ参照を未裏付け判定・重複有効 `claimId` 拒否・無効有効レコード拒否 | `unbackedClaimIds` 抽出・`DUPLICATE_ENTITY`・`INVALID_INPUT` |
| **O07-C01** | `O-07` | Confirmation | （SSOT 整合）`buildUnifiedTimeline('case-1')` に `DL-001` を含む 4 件投影 | 4 件返却・`unknown` は A〜B 間の index 1 |
| **O07-C04** | `O-07` | Confirmation | 全 6 種（`EVT`/`MSG`秒精度/`AGR`/`TX`予定＆実績/`DDL`/`REL` 4 パターン）統合年表＆推定レンジ投影 | 全 6 種正確投影（期間なし `REL` 除外・秒精度保持） |
| **O07-C05** | `O-07` | Confirmation | 非単調 `lexoRank` 既知出来事間への `insertUnknownDateEvent` と過去日付後発追加後の順序維持 | 成功・`anchorPrevEventId`/`anchorNextEventId` 保持・順序維持 |
| **O07-C06** | `O-07` | Confirmation | `upsertClaim`（`CLM-` 自動採番・CK 暗号化・`FactGraphNode` 同期＆既存 `verificationFlags` 保持）と認否評価 | 採番・同期・フラグ保持・正確サマリ返却 |
| **O07-C07** | `O-07` | Confirmation | `buildActorDossier` による `EVT`/`MSG`/`E`/`AGR`/`TX`/`DOC`/`CLM` 横断集約（`D-18` 委譲） | 重複除去済 ID 一覧・正確な `linkedCounts` |
| **O07-F03** | `O-07` | Falsification (#1/#3/#9) | `upsertClaim` のロック中・未存在事案・未存在/`softDeleted` 主張更新・不正入力拒否 | `AUTHORIZATION_DENIED`/`NOT_FOUND`/`INVALID_INPUT`・保存 0 回 |
| **O07-F04** | `O-07` | Falsification (#4/#9) | `buildActorDossier` のロック中・未存在事案・未存在人物拒否・重複 ID 除去 | `AUTHORIZATION_DENIED`/`NOT_FOUND`・重複排除 |

---

## 12. Wave 3 追加テスト設計マトリクス（金銭台帳・銀行明細一括取込・SVG / 日本語 PDF 出力）

> 詳細テスト設計書（Step 1〜4 全記録・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave3-ledger-passbook-jp-pdf.md`](./test-designs/wave3-ledger-passbook-jp-pdf.md)

Wave 3 Phase 2 再監査（10 / 10 Pass）で確定した `D-12`・`D-18`・`B-10`・`O-07` の拡張契約（`REQ-054`, `REQ-057`, `REQ-058`, `REQ-059`, `REQ-061`）に対する追加テストマトリクスを以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D12-C05** | `D-12` | Confirmation | `expandPaymentSchedule` の 3 種 `scheduleType`・`maturityDateYmd`・`basisRef`・`terminationClauseRef`・支払/受取人検証 | 全件 `ok: true`・月末クランプ予定 `TX-` 展開 |
| **D12-C06** | `D-12` | Confirmation | `parsePassbookStatement` の UTF-8 BOM・RFC 4180 クォート CSV（カンマ金額/摘要）・和暦 OCR 摘要抽出＋既存 `parsePassbookOcrText` 互換 | 摘要付整数円明細返却・残高検算連結・後方互換維持 |
| **D12-C07** | `D-12` | Confirmation | `buildTransactionsFromPassbookRows` の 3 種 `direction`・0 円スキップ・双方正値行 2 件化・`${sourceEvidenceId}#rowN` 自動付与 | 決定論的 `PassbookTransactionCandidate[]` 返却 |
| **D12-C08** | `D-12` | Confirmation | `reconcileMn` の任意 `agreementId`/`ACT-`/`memo` 付実績取引突合 | `ok: true`・金額恒等式維持 |
| **D12-F05** | `D-12` | Falsification (#1/#2/#3) | `expandPaymentSchedule` の `lump-sum` 回数違反・満期日超過・不正 ID/`#clause0`・支払/受取人同一 | 全件 `INVALID_INPUT` |
| **D12-F06** | `D-12` | Falsification (#1/#2/#3/#4) | `buildTransactionsFromPassbookRows` の空配列・0 件結果・未知 `direction`・不正 ID/金額行 | 全件 `INVALID_INPUT` |
| **D12-F07** | `D-12` | Falsification (#3/#4) | `reconcileMn` の不正形式 `agreementId`/`ACT-`・支払/受取人同一 | 全件 `INVALID_INPUT` |
| **D18-C04** | `D-18` | Confirmation | `generateChartSvgMarkup` の `'org-hierarchy'` / `'actor-network'` 決定論 SVG（根拠なし破線 `[要裏付け]`） | 有効単体 SVG・`widthPx >= 760`, `heightPx >= 320` |
| **D18-C05** | `D-18` | Confirmation | 親子循環（A→B→A）および未存在端点関係線を含む入力での安全 SVG 生成 | 無限再帰・例外ゼロで決定論 SVG 返却 |
| **D18-F03** | `D-18` | Falsification (#1/#4) | 空 `actors`・重複 `actorId`・空白 `displayName`・自己関係線 | 全件 `INVALID_INPUT` |
| **D18-F04** | `D-18` | Falsification (#11) | ノード・関係ラベルへの `<script>` / `" onload=` / XML 特殊文字注入 | 完全 XML エスケープ（生タグ非含有） |
| **B10-C05** | `B-10` | Confirmation | `generateChartPdf` の `textSheetRasterizer` 連携（1 頁目 PNG＋2 頁目以降 60 行超日本語複数頁分割・空配列時フォールバック） | `?` 置換ゼロ・無言切捨てゼロ・メタデータ全空 |
| **B10-C06** | `B-10` | Confirmation | ヘッドレス `generateChartPdf` の 60 行超サマリ自動複数頁継続 | 2 頁以上生成・メタデータ全空 |
| **B10-C07** | `B-10` | Confirmation | `generatePaymentStatementPdf` のダミー画像なし日本語複数頁出力（サマリ＋明細＋注記） | 全行欠落なし A4 `%PDF-`・メタデータ全空 |
| **B10-F04** | `B-10` | Falsification (#1/#8) | `generatePaymentStatementPdf` の空白 `title`・双方空配列・ラスタライザ例外 | `INVALID_INPUT`（ポート未呼出）/ `EXTERNAL_IO_ERROR` |
| **O07-C08** | `O-07` | Confirmation | `importPassbookStatementAndRecordTransactions` の解析→検算→非衝突 `TX-` 採番→CK 保存→`actorLinkedEntities` 同期 | 重複ゼロ採番・`buildActorDossier` 即時反映 |
| **O07-C09** | `O-07` | Confirmation | 残高不連続明細に対する `discrepancyPolicy: 'allow-with-user-confirmation'` 明示登録 | `balanced: false`＋不連続行番号＋登録済 `TX-` 返却 |
| **O07-F05** | `O-07` | Falsification (#7/#9) | 残高不連続明細の既定/`'reject'` 拒否と `error.details` 返却・保存 0 回 | `INVARIANT_VIOLATION`＋`details`・スナップショット無改変 |
| **O07-F06** | `O-07` | Falsification (#1/#3/#9) | ロック中・未存在事案/契約/人物・不正 `sourceEvidenceId`・永続化失敗ロールバック | `AUTHORIZATION_DENIED`/`NOT_FOUND`/`INVALID_INPUT`/`EXTERNAL_IO_ERROR`・無改変 |

---

## 13. Wave 4 追加テスト設計マトリクス（クラウド双方向同期・実残量・事案別保存先・オフライン再送・仮名辞書＆テンプレート双方向移設）

> 詳細テスト設計書（Step 1〜4 全記録・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave4-sync-quota-migration-templates.md`](./test-designs/wave4-sync-quota-migration-templates.md)

Wave 4 Phase 2 再監査（10 / 10 Pass）で確定した `D-09`・`D-19`・`D-26`・`D-27`・`B-05`・`O-02`・`O-03` の拡張契約（`REQ-002`, `REQ-020`, `REQ-021`, `REQ-023`, `REQ-024`, `REQ-027`, `REQ-028`）に対する追加テストマトリクス（Confirmation 17 件・Falsification 16 件）を以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D09-C04** | `D-09` | Confirmation | `buildDocumentFromTemplate` の単一パス `{{key}}` 置換・未定義残置・非再置換・`D-02` ハッシュ | `currentVersion: 1`・ハッシュ一致・初回サマリ一致 |
| **D09-C05** | `D-09` | Confirmation | `buildTemplateFromDocument` の最新版雛形化（`sanitizedMarkdownBody` 指定/省略） | `sourceDocumentId`/`sourceVersion` 記録・元文書無改変 |
| **D09-F04** | `D-09` | Falsification (#1/#3/#11) | 不正 ID/空白 `titleOverride`・`{{__proto__}}` / `$&` 置換インジェクション検証 | 不正入力 `INVALID_INPUT`・プロトタイプ残置・リテラル展開 |
| **D09-F05** | `D-09` | Falsification (#1/#7) | 非 Markdown 文書・版 0 件・空白 `sanitizedMarkdownBody` の拒否 | `UNSUPPORTED_FORMAT` / `INVARIANT_VIOLATION` / `INVALID_INPUT` |
| **D19-C05** | `D-19` | Confirmation | `applyRuleScopeMigration` (`move`) の双方向移動と `scope` 正規化 | 移設元除去・移設先追加・入力非破壊 |
| **D19-C06** | `D-19` | Confirmation | `applyRuleScopeMigration` (`independent-copy`) の双方向独立複製 | 移設元無傷保持・`allocatedCopyRuleId` 追加 |
| **D19-F05** | `D-19` | Falsification (#1/#3) | 空 ID・未知 `direction`/`mode`・移設元不在・空本文ルール | `INVALID_INPUT` / `NOT_FOUND` |
| **D19-F06** | `D-19` | Falsification (#4) | 移設先 `sourceText.trim()` 重複・`'move'`/`'independent-copy'` ID 衝突 | 全件 `DUPLICATE_ENTITY`・入力無改変 |
| **D26-C03** | `D-26` | Confirmation | 実測 `totalBytes`/`usedBytes`/`measurementSource`（R2 `usedBytes` 単独含む）の正常ルーティング・移行計画 | `ok: true`・事案優先先選択 |
| **D26-C04** | `D-26` | Confirmation | 事案優先先の無効/残量不足/`unavailable` 時の自動フェイルオーバー＆`planMigration` の `feasible: false` | 次点決定論選択・`feasible: false` |
| **D26-F02** | `D-26` | Falsification (#2) | `selectRoute`/`planMigration` 双方での `totalBytes`/`usedBytes` 矛盾・負数・非有限・未知種別 | 双方全件 `INVALID_INPUT` |
| **D26-F03** | `D-26` | Falsification (#10) | 全有効プロバイダが `unavailable` のみのルーティング | `QUOTA_EXCEEDED` |
| **D27-C02** | `D-27` | Confirmation | `coalesceOfflineQueueEntry` の FIFO 追記・上位/同値置換・古い遅延リビジョン保持 | 入力非破壊・重複抑止・巻き戻り防止 |
| **D27-C03** | `D-27` | Confirmation | `planConflictResolution` の判別共用体（`'keep-local'` / `'adopt-remote'`）決定論生成 | `nextRevision = max+1`・`localBackupChunkId` 書式一致 |
| **D27-F02** | `D-27` | Falsification (#1/#2/#4) | キュー空キー・負リビジョン・同一 `chunkKey` の `scopeRef`/`chunkId` 矛盾・既存不正要素 | 全件 `INVALID_INPUT` |
| **D27-F03** | `D-27` | Falsification (#2/#7) | `hasRemoteEnvelope: false` での `'adopt-remote'` および不正引数 | `INVARIANT_VIOLATION` / `INVALID_INPUT` |
| **B05-C02** | `B-05` | Confirmation | `listObjects` の空/非空 `prefix` RFC 3986 SigV4 署名・XML エンティティ復元・`<ETag>` クォート除去・昇順 | `ok: true`・`objectKey` 昇順・実サイズ取得 |
| **B05-C03** | `B-05` | Confirmation | `<Contents>` 0 件の有効 `<ListBucketResult>` XML | `ok: true`・`[]` |
| **B05-F03** | `B-05` | Falsification (#1/#8/#11) | `prefix: '..'`・非 HTTPS・空バケット・HTTP 403 時 `secretAccessKey` 非露出 | 通信前 `INVALID_INPUT` / 403 `AUTHENTICATION_FAILED`（秘密鍵非露出） |
| **B05-F04** | `B-05` | Falsification (#2/#3/#8) | `<ListBucketResult>` 欠落 HTML・空 `<Key>`・不正/負 `<Size>` | 全件 `EXTERNAL_IO_ERROR` |
| **O02-C04** | `O-02` | Confirmation | `createDocumentFromTemplate` の `DOC-NNN` 採番・展開・`CK` 永続化・検索/逆引き反映 | `ok: true`・検索ヒット確認 |
| **O02-C05** | `O-02` | Confirmation | `convertDocumentToGlobalTemplate` のタイトル＆本文仮名化・残存 PII 警告・`TPL-NNN`・`GLK` 保存 | 元文書無改変・タイトル実名除去・`AadContext('global')` |
| **O02-C06** | `O-02` | Confirmation | `migratePseudonymRule` の双方向移動/独立コピー（`${ruleId}__copy_1`）・再暗号化・RAM 再構築 | `ok: true`・仮名検索反映 |
| **O02-F04** | `O-02` | Falsification (#9) | `createDocumentFromTemplate` のロック中・未存在 `templateId`・ポート未提供 | `AUTHORIZATION_DENIED` / `NOT_FOUND` |
| **O02-F05** | `O-02` | Falsification (#9/#11) | `convertDocumentToGlobalTemplate` の確認未承認・未存在文書・非 Markdown 文書 | `AUTHORIZATION_DENIED` / `NOT_FOUND` / `UNSUPPORTED_FORMAT` |
| **O02-F06** | `O-02` | Falsification (#4/#7/#9) | `migratePseudonymRule` の未承認・ポート欠落・他事案参照中・重複 | `AUTHORIZATION_DENIED` / `INVARIANT_VIOLATION` / `REFERENCED_BY_OTHER_CASE` / `DUPLICATE_ENTITY` |
| **O03-C05** | `O-03` | Confirmation | `refreshProviderQuotas` 実残量更新＆`persistEncryptedBlob` 事案別保存先優先＋フェイルオーバー | `providerQuotas` 更新・事案指定先優先 |
| **O03-C06** | `O-03` | Confirmation | Mode B `synchronizeNow` のローカル専有実プッシュ・リモートプル・退避チャンク送信除外 | `pushRemoteChunk` 実行・退避チャンク送信 0 回 |
| **O03-C07** | `O-03` | Confirmation | オフライン自動キュー積載（通信 0 回・コアレス）→ 復旧 `flushOfflineQueue` 順次再送＆進捗報告 | `pendingOfflineQueueCount` 増減・`flushedCount` 一致 |
| **O03-C08** | `O-03` | Confirmation | `listPendingConflicts` → `resolvePendingConflict`（`'keep-local'` / `'adopt-remote'` 非破壊退避＋再競合なし） | 双方非破壊・解決後 `lifecycle: 'idle'` |
| **O03-F04** | `O-03` | Falsification (#6/#8) | オンラインリトライ可能障害（キュー積載＋`err` 返却）vs 非リトライ障害（キュー非積載＋`err` 返却） | 既存契約維持＋再送キュー保証 |
| **O03-F05** | `O-03` | Falsification (#6/#8) | `flushOfflineQueue` のオフラインスキップおよびオンライン部分失敗（`retryCount+1`＆`lastErrorCode`） | `skippedOffline: true` / 部分成功＆失敗残置 |
| **O03-F06** | `O-03` | Falsification (#5/#7/#9) | 未存在 `conflictId`・複数競合中 1 件解決時 `'conflict-pending'` 維持・`refreshProviderQuotas` 失敗 | `NOT_FOUND`・正確なライフサイクル維持 |

---

## 14. Wave 5 追加テスト設計マトリクス（横断検索遷移・Canvas差分・全エンティティゴミ箱・組織図レイアウト・e-Gov階層/改正・BYO-AI 7大モード・全国簡裁）

> 詳細テスト設計書（Step 1〜4 全記録・状態遷移/判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave5-search-canvas-trash-org-egov-ai-court.md`](./test-designs/wave5-search-canvas-trash-org-egov-ai-court.md)

Wave 5 Phase 2 再監査（10 / 10 Pass）で確定した `D-06`・`D-10`・`D-18`・`D-21`・`B-07`・`D-22`・`O-02`・`O-04` の拡張契約（`REQ-034`, `REQ-042`, `REQ-044`, `REQ-053`, `REQ-063`, `REQ-065`, `REQ-074`）に対する追加テストマトリクス（Confirmation 21 件・Falsification 16 件）を以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D06-C04** | `D-06` | Confirmation | `resolveFocusRoute` の全 10 種 `EntityKind` 写像と `hit.id.trim()` | 全 10 種が閉ユニオン `{ section, subTab, entityId }` と完全一致 |
| **D06-C05** | `D-06` | Confirmation | `AGR`/`CLM`/`DDL` を含む全 10 種混在インデックス横断検索・ID 完全一致 | 10 種全ヒット・ID 完全一致最優先 |
| **D06-F05** | `D-06` | Falsification (#1/#3) | `resolveFocusRoute` への空/空白 `id`・未知 `entityKind` | 全件 `INVALID_INPUT` |
| **D10-C04** | `D-10` | Confirmation | `buildVisualDiffLines` の `context`/`removed`/`added` 判別共用体投影・未決定 `'pending'` | 削除先行・追加後続・未決定 `'pending'` 欠落ゼロ |
| **D10-C05** | `D-10` | Confirmation | 未ソートハンク整列投影および空原文＋空ハンク `('', [], [])` | 昇順決定論投影・`ok([])` |
| **D10-F04** | `D-10` | Falsification (#2/#4) | 範囲重複・負数/逆転/行数超過・`hunks` 内重複 `hunkId` | 全件 `INVALID_INPUT` |
| **D10-F05** | `D-10` | Falsification (#4) | `decisions` 内重複 `hunkId`・未知 `hunkId` | 全件 `INVALID_INPUT` |
| **D18-C06** | `D-18` | Confirmation | `computeChartLayout('org-hierarchy')` の階層深さ・同階層 `actorId` 昇順・`org:` エッジ | `y` 厳密増加・最小境界内包・決定論エッジ |
| **D18-C07** | `D-18` | Confirmation | `computeChartLayout('actor-network')` の円周配置・要裏付け破線・3 パターン＋省略 `periodLabel` | 階層系と別座標・4 パターン期間表記完全一致 |
| **D18-C08** | `D-18` | Confirmation | 孤立親・自己親・2 ノード循環に対する安全な `depth = 0` フォールバック | 無限再帰ゼロ・不要エッジなし |
| **D18-F05** | `D-18` | Falsification (#1/#3/#4) | 空 `actors`・重複 `actorId`・空白 `displayName`・自己関係線・未知 `mode` | 全件 `INVALID_INPUT` |
| **D18-F06** | `D-18` | Falsification (#1/#2) | 未存在端点関係線の除外および多ノード（12 件）のキャンバス境界内包 | 不正端点 0 件・全ノード境界内包 |
| **D21-C03** | `D-21` | Confirmation | JSON/XML 6 階層タグ（`Part..Article`）再帰 `structureTree` と `revisionHistory` | JSON/XML 同一階層ツリー・初期改正履歴抽出 |
| **D21-C04** | `D-21` | Confirmation | `parseRevisionsJson` の施行日降順（日付なし末尾）・`revisionId` 降順・空配列 | 決定論ソート・空配列 `ok([])` |
| **D21-C05** | `D-21` | Confirmation | `buildParagraphCitation` の枝番条・複数項・前後空白トリム | `#artN-pM` / `[LAW-NNN#artN-pM]` 正確生成 |
| **D21-F03** | `D-21` | Falsification (#1/#3) | `parseRevisionsJson` への非オブジェクト・`revisions` 非配列・`law_revision_id` 欠落 | 全件 `UNSUPPORTED_FORMAT` |
| **D21-F04** | `D-21` | Falsification (#1/#2/#3) | `buildParagraphCitation` への不正 `LAW-`/先頭ゼロ条番/非正整数項番 | 全件 `INVALID_INPUT` |
| **B07-C02** | `B-07` | Confirmation | `fetchLawRevisions` の公式エンドポイント GET・`D-21` 委譲ソート返却 | 固定 URL・API キー非送信・改正一覧返却 |
| **B07-F02** | `B-07` | Falsification (#1/#6/#8/#11) | 空白/`../` `lawId`・404・503・Timeout・破損 JSON | `INVALID_INPUT`/`NOT_FOUND`/`EXTERNAL_IO_ERROR`/`TIMEOUT`/`UNSUPPORTED_FORMAT` |
| **D22-C04** | `D-22` | Confirmation | 全国 47 都道府県（JIS コード順）網羅と市区町村/NFKC 全角検索 | 47 都道府県全網羅・順序維持・市区町村ヒット |
| **D22-C05** | `D-22` | Confirmation | `resolveSummaryCourtSelection('preset')` の既定・郵券上書き・`0` 円・メモトリム | 正規化設定＋公式 URL＋72 条免責 |
| **D22-C06** | `D-22` | Confirmation | `resolveSummaryCourtSelection('manual')` の手入力裁判所・都道府県・`0` 円・メモ | 正規化設定＋公式管轄 URL＋72 条免責 |
| **D22-F02** | `D-22` | Falsification (#1/#2) | `preset` 空白名・未存在プリセット・負数/小数/NaN 上書き郵券 | `NOT_FOUND` / `INVALID_INPUT` |
| **D22-F03** | `D-22` | Falsification (#1/#2/#3) | `manual` 空白裁判所名・不正郵券・未知 `mode` | 全件 `INVALID_INPUT` |
| **O02-C07** | `O-02` | Confirmation | `listTrashItems` の内部/外部重複統合・`backlinkCount`・`deletedAtIso` 降順（`null` 末尾） | 重複排除・決定論ソート・逆引き件数一致 |
| **O02-C08** | `O-02` | Confirmation | `transitionEntityTrashState` の多エンティティ論理削除→復元→承認付完全消去・冪等性・RAM 再構築 | 全遷移正常・冪等成功・検索反映 |
| **O02-C09** | `O-02` | Confirmation | `evidence` の外部フック未提供時単独動作および `permanently-delete-evidence` 承認互換 | 単独ライフサイクル完了 |
| **O02-F07** | `O-02` | Falsification (#9) | ロック中およびアクティブ事案未選択時のゴミ箱一覧・遷移 | `AUTHORIZATION_DENIED` / `INVARIANT_VIOLATION` |
| **O02-F08** | `O-02` | Falsification (#1/#3/#9) | 未知 `entityKind`/空白 ID/未知 `action`・非 `evidence` フック欠落・不在 ID | `INVALID_INPUT` / `INVARIANT_VIOLATION` / `NOT_FOUND` |
| **O02-F09** | `O-02` | Falsification (#7/#9) | アクティブ項目直接完全消去および未承認完全消去 | `INVARIANT_VIOLATION` / `AUTHORIZATION_DENIED`（削除 0 回） |
| **O04-C05** | `O-04` | Confirmation | `listCanonicalAiInsightModes` の 7 大モード①〜⑦完全準拠と全件非弁制約 | 7 件連番・全 ID 一致・全件免責含有 |
| **O04-C06** | `O-04` | Confirmation | `runByoAiAnalysis` の 7 大モード `systemPromptDirective` バインド（ライブ＋フォールバック） | 双方にモード指令反映・生実名非送信 |
| **O04-C07** | `O-04` | Confirmation | `fetchEgovLawRevisions` のオンライン・オフラインキャッシュ・障害フォールバック | 3 経路すべて期待どおり返却・進捗報告 |
| **O04-C08** | `O-04` | Confirmation | `proposeCanvasDiffWithAi` の履歴/指示/本文一括仮名化・`visualDiffLines`・不変履歴追記 | 生実名 0 件・入力非破壊・2 ターン追記 |
| **O04-F04** | `O-04` | Falsification (#1/#8) | `fetchEgovLawRevisions` の空白 ID・オフライン不在・ポート未実装かつキャッシュ不在 | `INVALID_INPUT` / `NOT_FOUND` / `INVARIANT_VIOLATION` |
| **O04-F05** | `O-04` | Falsification (#1/#3) | 空白 `sourceText`/未知 `taskKind`・空白 `instruction`/不正 `conversationHistory` | 全件 `INVALID_INPUT`（`B-08` 呼出 0 回） |
| **O04-F06** | `O-04` | Falsification (#7/#11) | 対話履歴内実名・電話番号の PII 警告検知と未承認外部 AI 遮断 | 生実名非送信・電話番号警告・未承認遮断 |

---

## 15. Wave 6 追加テスト設計マトリクス（サブアンカー・ローカル/BYO-AI OCR・PDF黒塗りプレビュー・二層Unicode透明OCR PDF・スクショ参考結合・限定共有添付＆権限実効）

> 詳細テスト設計書（Step 1〜4 全記録・状態遷移/判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave6-subanchor-ocr-pdf-redaction-share.md`](./test-designs/wave6-subanchor-ocr-pdf-redaction-share.md)

Wave 6 Phase 2 最終再監査（10 / 10 Pass）で確定した `D-05`・`B-08`・`B-09`・`B-10`・`D-29`・`B-14`・`O-04`・`O-06` の拡張契約（`REQ-030`, `REQ-038`, `REQ-039`, `REQ-040`, `REQ-070`, `REQ-071`, `REQ-077`）に対する追加テストマトリクス（Confirmation 21 件・Falsification 22 件・計 43 件）を以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D05-C05** | `D-05` | Confirmation | `formatReference` の全 7 種 `SubAnchorSpec`・`DOC-001v2`（`#` なし）・音声 1 時間超/同秒・`subAnchor` 省略 | 正規 `rawRef`/`bracketedRef`/`anchorOnly` 返却 |
| **D05-C06** | `D-05` | Confirmation | `formatReference` → `parseReference` の全 7 種往復不変条件 | 全 7 種で完全往復一致 |
| **D05-C07** | `D-05` | Confirmation | `parseReference` の `DOC-001v2` / 後方互換 `DOC-001#v2`・枝番条項・法令枝条・1 時間超音声解析 | 全件 `ok: true`・正規値一致 |
| **D05-F05** | `D-05` | Falsification (#1/#3/#4) | 既枝番への `branchNumber` 重複指定・非 `evidence` 枝番・`EntityKind` × `SubAnchorSpec` 不一致 | 全件 `INVALID_INPUT` |
| **D05-F06** | `D-05` | Falsification (#1/#2/#3) | ページ/行/版 `<= 0`・音声負数/逆転/360000 秒以上・不正 `clauseNumber`/`articleNum`/`headingSlug` | 全件 `INVALID_INPUT` |
| **D05-F07** | `D-05` | Falsification (#2/#3) | `parseReference` への先頭ゼロ（`v01`/`#p01` 等）・`MM/SS >= 60`・逆転音声・不正スラッグ | 全件 `INVALID_INPUT` |
| **B08-C02** | `B-08` | Confirmation | `inlineImage` の OpenAI 互換 / Gemini / Anthropic / Ollama 4 プロバイダ変換と応答正規化 | 全 4 プロバイダで契約どおり送信・正規化 |
| **B08-C03** | `B-08` | Confirmation | `inlineImage` デコード後サイズ境界ちょうど `2,621,440` バイト（2.5 MiB） | `ok: true`・正常送信 |
| **B08-F03** | `B-08` | Falsification (#1/#2/#3/#10) | 非対応 MIME・`data:` URI/空白/0バイト/不正 Base64・`2,621,441` バイト超過 | `INVALID_INPUT` / `SIZE_LIMIT_EXCEEDED`（`fetchFn` 0 回） |
| **B08-F04** | `B-08` | Falsification (#11) | `cloud-direct` SSRF 遮断（`validateRelayTargetUrl`）および HTTP 500 時の `apiKey`/`base64Data` 非露出 | `SSRF_BLOCKED`（`fetchFn` 0 回）/ 秘密非含有 |
| **B09-C09** | `B-09` | Confirmation | `renderPdfPagePreview` の非暗号化 PDF 頁検証・既定 DPI 150 委譲 | `ok: true`・プレビュー PNG 返却 |
| **B09-C10** | `B-09` | Confirmation | `extractOcrText` の PDF テキスト抽出・スキャン PDF 2 段階 OCR・未提供時空確定・画像 OCR・単調進捗 | 全 4 パス契約どおり・単調非減少整数 `0..100` |
| **B09-C11** | `B-09` | Confirmation | `application/pdf` 原本への `rasterizePageWithRedactions` / `rasterizePageWithLayout` 黒塗り焼込連鎖 | `pdfPageRenderer` → `rasterizer` 連鎖・原本無改変 |
| **B09-C12** | `B-09` | Confirmation | `stitchImagesWithLayout` の複数画像 `pageNumber === 1` 焼込・警告ヘッダ・A4/A3 委譲 | 連結 PNG 配列返却・既定/明示値委譲 |
| **B09-F09** | `B-09` | Falsification (#1/#2/#8/#11) | `renderPdfPagePreview` の空/破損/暗号化 PDF・範囲外頁/DPI・ポート例外 | `INVALID_INPUT`/`UNSUPPORTED_FORMAT`/`PASSWORD_PROTECTED_PDF`/`EXTERNAL_IO_ERROR` |
| **B09-F10** | `B-09` | Falsification (#1/#8/#11) | `extractOcrText` の暗号化 PDF・空/非対応 MIME・`pdfTextExtractor`/`localImageOcr` 例外 | 期待エラー返却・未捕捉例外ゼロ |
| **B09-F11** | `B-09` | Falsification (#1/#2/#10/#11) | `stitchImagesWithLayout` の空/33 件超 `items`・空警告・非許可 MIME・33 頁超過結果 | `INVALID_INPUT`（ポート 0 回）/ `SIZE_LIMIT_EXCEEDED` |
| **B09-F12** | `B-09` | Falsification (#8/#11) | PDF 黒塗りラスタライズ時の暗号化 PDF・ポート例外および `imageStitcher` 例外 | `PASSWORD_PROTECTED_PDF` / `EXTERNAL_IO_ERROR` |
| **B10-C08** | `B-10` | Confirmation | 有効 TTF `unicodeFontProvider` による `@pdf-lib/fontkit` 自動登録＋日本語 Unicode 透明 OCR 層（`?` 非置換） | 有効 `%PDF-`・TTF 埋込・メタデータ全空 |
| **B10-C09** | `B-10` | Confirmation | `unicodeFontProvider` `null`/未注入時の Helvetica フォールバックおよび空白 OCR 描画省略 | 有効 `%PDF-`・空白 OCR スキップ |
| **B10-F05** | `B-10` | Falsification (#1/#3/#8) | 空 `Uint8Array(0)`・破損フォント・プロバイダ reject 例外の黙殺禁止 | 全 3 件 `EXTERNAL_IO_ERROR` |
| **B10-F06** | `B-10` | Falsification (#10/#11) | 200 行超日本語透明 OCR の `y >= 12` クランプおよび黒塗り頁 OCR 混入の即拒否維持 | 長文安全収容・黒塗り混入 `INVARIANT_VIOLATION` |
| **D29-C05** | `D-29` | Confirmation | `validateShareAttachments` の許可 5 MIME・`byteSize` 実長一致・`358,400` バイト境界・空配列 | `ok: true`・整合配列返却 |
| **D29-C06** | `D-29` | Confirmation | `resolvePermissionCapabilities` の `'view-only'` / `'download-allowed'` 4 フラグ解決 | IF §3.2 と完全一致 |
| **D29-F04** | `D-29` | Falsification (#1/#3/#11) | 危険 MIME（`text/html`/`image/svg+xml`）・パストラバーサル `fileName`・不正 `sha256`・未知 `permission` | 全件 `INVALID_INPUT` |
| **D29-F05** | `D-29` | Falsification (#2/#3/#7) | 申告 `byteSize` 過小/過大詐称・不正 Base64・不正 `maxTotalBytes`（`0`/`-1`/`NaN`/`Infinity`） | 全件 `INVALID_INPUT` |
| **D29-F06** | `D-29` | Falsification (#2/#4/#10) | 重複 `evidenceId` および `358,400` バイト 1 バイト超過 | `DUPLICATE_ENTITY` / `SIZE_LIMIT_EXCEEDED` |
| **B14-C04** | `B-14` | Confirmation | 単体復号スクリプト `'view-only'` 時の 5 MIME 安全描画・PDF フラグメント・透かし・DL 0 件・`innerHTML` 0 件 | 全保護・安全描画一致 |
| **B14-C05** | `B-14` | Confirmation | 単体復号スクリプト `'download-allowed'` 時のファイル名サニタイズ DL および認証済内側 `permission` 最優先 | 安全名 DL 可・権限昇格遮断 |
| **B14-F04** | `B-14` | Falsification (#11) | 復号ペイロード内 `text/html` / `image/svg+xml` 添付の安全スキップ | 危険 DOM 生成 0 件・`innerHTML` ゼロ |
| **B14-F05** | `B-14` | Falsification (#1/#3) | `buildSelfContainedHtml` / `buildOfflineShareZip` への未知 `permission` | 全件 `INVALID_INPUT` |
| **O04-C09** | `O-04` | Confirmation | `runByoAiOcr` の 3 種 `ByoAiOcrSource` 実行（ローカル/承認済クラウド）・`D-19` 往復・`O-05` 進捗報告 | 全 3 種 `completed`・生実名非送信 |
| **O04-C10** | `O-04` | Confirmation | `unredacted-original` 時の独立 `imagePrivacyWarnings` 返却と `'redacted-burn-in'`/`'text-only'` 時の空配列 | 型分離・警告正確返却 |
| **O04-C11** | `O-04` | Confirmation | `profileId` 省略かつプロファイル未登録時の `masked-prompt-fallback` | 仮名化プロンプト返却・`B-08` 0 回 |
| **O04-F07** | `O-04` | Falsification (#1/#3/#9) | 金庫ロック中・空/不正入力・未存在事案・明示 `profileId` 不在（`NOT_FOUND`） | 期待エラー・`B-08` 0 回 |
| **O04-F08** | `O-04` | Falsification (#9/#11) | 外部クラウド AI 未承認（`AUTHORIZATION_DENIED`）および SSRF 遮断（`SSRF_BLOCKED`） | `B-08` 呼出 0 回 |
| **O04-F09** | `O-04` | Falsification (#6/#8) | `B-08.complete` 障害時の `O-05.failProgress` 通知とエラー伝播 | 元エラー返却・失敗通知確認 |
| **O06-C07** | `O-06` | Confirmation | PDF 原本黒塗り頁の `B-09.rasterizePageWithLayout` 連携と `combined-reference-with-warning` グループ連結 | PDF 焼込連携・`stitchImagesWithLayout` 集約・重複なし警告 |
| **O06-C08** | `O-06` | Confirmation | `createScopedShare` (`all-safe`) の黒塗り付画像/PDF 事前焼込・変換後 SHA-256 整合・非許可 MIME スキップ・認証済 `permission` 埋込 | 黒塗り済添付・ハッシュ一致・内側権限埋込 |
| **O06-C09** | `O-06` | Confirmation | `attachmentSelection` (`selected` / `none`) の動作と `firestore-link`(350 KiB) / `offline-html`(15 MiB) 上限適用 | 選択一致・`mode` 別上限適用 |
| **O06-F05** | `O-06` | Falsification (#1/#4/#9) | `selected` の空配列・重複 ID・未存在 ID | `INVALID_INPUT` / `DUPLICATE_ENTITY` / `NOT_FOUND`（暗号化 0 回） |
| **O06-F06** | `O-06` | Falsification (#2/#10/#11) | `firestore-link` で 350 KiB 1 バイト超過 | `SIZE_LIMIT_EXCEEDED`・暗号化/送信 0 回 |
| **O06-F07** | `O-06` | Falsification (#6/#7/#11) | 共有黒塗り変換失敗およびスクショ結合失敗時の生原本フォールバックゼロ中断 | エラー伝播・下流呼出 0 回 |

---

## 16. Wave 7 追加テスト設計マトリクス（Argon2idカスタマイズ・初回ウェルカム/自動ロック・3領域＆モバイル登録ドロワー・文字サイズ/タイポグラフィ・全非同期進捗）

> 詳細テスト設計書（Step 1〜4 全記録・状態遷移/判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave7-argon2-ux-feedback-zero-pill.md`](./test-designs/wave7-argon2-ux-feedback-zero-pill.md)

Wave 7 Phase 2 最終再監査（10 / 10 Pass）で確定した `D-30`・`O-01`・`O-05` の拡張契約（`REQ-010`, `REQ-078`, `REQ-079`, `REQ-080`, `REQ-081`, `REQ-082`, `REQ-083`）に対する追加テストマトリクス（Confirmation 9 件・Falsification 10 件・計 19 件）を以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D30-C04** | `D-30` | Confirmation | `listArgon2Presets` 決定論 3 プリセット・`uiStepKiB === 8192`・非倍数整数（`40000`）許容 | 3 件完全一致・`40000` 受理 |
| **D30-C05** | `D-30` | Confirmation | `resolveSafeArgon2Params` 3 階層と 3 プリセットの 1対1 一致および `classifyArgon2Preset` カスタム分類 | 全階層 1対1 一致・境界内任意値 `'custom'` |
| **D30-C06** | `D-30` | Confirmation | `validateAutoLockMinutes`（`1/15/60/120`）および `validateFontSizePreset`（`14/16/19`） | 全件 `ok: true`・正規値一致 |
| **D30-F04** | `D-30` | Falsification (#2/#3/#10) | `classifyArgon2Preset` への境界外・非整数・`NaN`/`Infinity` | 全件 `INVALID_INPUT` |
| **D30-F05** | `D-30` | Falsification (#2/#3) | `validateAutoLockMinutes` への `0`/`-1`/`121`/`15.5`/`NaN`/`Infinity` | 全件 `INVALID_INPUT`（`field: 'autoLockMinutes'`） |
| **D30-F06** | `D-30` | Falsification (#1/#3) | `validateFontSizePreset` への `null`/`undefined`/空/空白/末尾空白/数値/未知値 | 全件 `INVALID_INPUT`（`field: 'fontSize'`） |
| **O01-C04** | `O-01` | Confirmation | `initializeNewVault` カスタム `argon2Params`/`autoLockMinutes` 適用と `getActiveArgon2Params()` 同期参照 | `VaultInitResult` 一致・初期化前 `null`→後一致 |
| **O01-C05** | `O-01` | Confirmation | `updateArgon2Parameters` MVK のみ再ラップ・無関係チャンク不変・再ロック後解錠・`O-05` 進捗対 | 事案無改変・再解錠成功・進捗開閉一致 |
| **O01-C06** | `O-01` | Confirmation | `updateAutoLockMinutes` の状態反映と短縮後 `evaluateAutoLock` 即時発動 | 5 分経過で自動ロック発動 |
| **O01-F04** | `O-01` | Falsification (#2/#7) | `initializeNewVault` への不正 `autoLockMinutes`/弱 `argon2Params` の事前拒否 | `INVALID_INPUT`・Worker/IDB 呼出 0 回 |
| **O01-F05** | `O-01` | Falsification (#1/#2/#9/#10) | `updateArgon2Parameters` の未解錠・空/空白パスフレーズ・範囲外パラメータ | `AUTHORIZATION_DENIED` / `INVALID_INPUT`・Worker 0 回 |
| **O01-F06** | `O-01` | Falsification (#6/#7/#8/#11) | `updateArgon2Parameters` の誤パスフレーズ・IDB 保存失敗時の無改変＆失敗通知 | `AUTHENTICATION_FAILED` / 保存エラー・キャッシュ不変 |
| **O01-F07** | `O-01` | Falsification (#2/#9) | `updateAutoLockMinutes` の `owner-lock-blocked` 拒否および範囲外入力 | `OWNER_LOCK_MISMATCH` / `INVALID_INPUT`・値不変 |
| **O05-C04** | `O-05` | Confirmation | `initialFontSize` / `setFontSize` による `fontSize` と `rootFontPx`（`14/16/19`）完全同期 | 常に正規ピクセル値一致 |
| **O05-C05** | `O-05` | Confirmation | `runTrackedTask` 単調 `taskId`・進捗更新・完了/失敗（仮名マスク）および `dismissFinishedTasks` | 実行中保護・完了/失敗のみ除去 |
| **O05-C06** | `O-05` | Confirmation | `listQuickActions`（`D-06` 正規 6 項目）・ドロワー開閉・`triggerQuickAction`→`consumePendingQuickAction` | 6 項目一致・自動閉鎖・二重消費ゼロ |
| **O05-F03** | `O-05` | Falsification (#1/#3) | 不正 `initialFontSize` の `'medium-16'`/`16` フォールバック・不正 `setFontSize` の状態保護 | 安全フォールバック・既存値不変 |
| **O05-F04** | `O-05` | Falsification (#1/#6/#8/#11) | 仮名モード下 `runTrackedTask` 空ラベル＋予期せぬ例外時の双方マスク＆無限スピナー防止 | `'処理中'`・`EXTERNAL_IO_ERROR`・`errorSummary`/返却文双方マスク |
| **O05-F05** | `O-05` | Falsification (#1/#4/#5/#7) | 空文字例外既定文言・並行実行中 `dismissFinishedTasks` 保護・`consumePendingQuickAction` `null` 冪等性 | 既定文言・実行中維持・`null` 冪等 |

---

## 17. Wave 8 追加テスト設計マトリクス（3抽象層実稼働接続・ライブオーケストレータ組成・旧二重構造完全廃止）

> 詳細テスト設計書（Step 1〜4 全記録・判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）: [`docs/test-designs/wave8-live-architecture-wiring.md`](./test-designs/wave8-live-architecture-wiring.md)

Wave 8 Phase 2 再監査（10 / 10 Pass）で確定した `Base64Codec`・`D-01`（`decryptLegacyV1Envelope`）・`B-06`（認証購読・到達性・共通購読・事案一括削除・共有メタデータ）・`VaultOrchestratorRuntime`（`O-01〜O-07`＋`B-06` ライブ組成）・`REQ-086` 構造ガードに対する追加テストマトリクス（Confirmation 10 件・Falsification 9 件・計 19 件）を以下に総括する。

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B64-C01** | `Base64Codec` | Confirmation | `encodeBase64`/`decodeBase64` の空配列・パディング境界・全 256 バイト往復 | RFC 4648 一致・完全往復 |
| **B64-F01** | `Base64Codec` | Falsification (#1/#3) | 空・空白・非 4 倍数・不正文字・改行・不正パディング位置 | 全件 `INVALID_INPUT` |
| **D01-C06** | `D-01` | Confirmation | 旧 `LEGACY_V1_CIPHER_SUITE`・旧 HKDF info・7 要素旧 AAD エンベロープの読取専用復号 | 日本語/`global`/`case`/空配列すべて完全一致 |
| **D01-F08** | `D-01` | Falsification (#1/#2/#3/#11) | `decryptLegacyV1Envelope` 不正 `suite`/AAD/`version`/鍵長/`blockSize`/Base64/IV長＋`decryptCascade` 旧 suite 拒否維持 | 全件 `INVALID_INPUT`（`decryptCascade` 拒否維持） |
| **D01-F09** | `D-01` | Falsification (#7/#11) | 7 要素 AAD すり替え・1 bit 反転・誤鍵投入 | 全件 `CRYPTO_FAILURE`・入力鍵無改変 |
| **B06-C02** | `B-06` | Confirmation | `testConnection`・`subscribeAuthState`（判別共用体）・`signInWithGoogle({ requestDriveScope })`・`subscribeGlobalChunks`・`deleteCaseChunks` | 全 5 口正常動作・解除関数一致 |
| **B06-C03** | `B-06` | Confirmation | `fetchAndIncrementScopedShare` 連続取得時の `viewCount`（+1 後）・`remainingViewsAfterThis`・`maxViews`・`passcodeRequired`・`expiresAtIso` | 全フィールド厳密一致 |
| **B06-F03** | `B-06` | Falsification (#1/#2/#11) | `subscribeGlobalChunks`/`deleteCaseChunks` の空/`..`/`/`/129 文字 ID 拒否 | `INVALID_INPUT`・SDK 呼出 0 回 |
| **B06-F04** | `B-06` | Falsification (#6/#8/#9) | `testConnection` タイムアウト・`subscribeAuthState` 例外・`deleteCaseChunks` `permission-denied`/障害 | 正規 `DomainErrorCode` 変換・例外ゼロ |
| **RT-C01** | `Runtime` | Confirmation | DOM 非依存での全 7 オーケストレータ（`O-01〜O-07`）＋`B-06` ライブ組成と初期操作 | 全 8 ハンドル実体・ライブ遷移成功 |
| **RT-C02** | `Runtime` | Confirmation | `firebaseGateway > firebaseSdk > default` 解決優先順位 | 双方指定時 `firebaseGateway` 優先・SDK 単独時ラップ動作 |
| **RT-C03** | `Runtime` | Confirmation | `bindContextPorts` によるオーケストレータ再生成なしの最新コンテキスト差し替え | 参照同一＋最新状態反映 |
| **RT-C04** | `Runtime` | Confirmation | `dispose()` による即時 `o01Session.lockVaultImmediately()` Zeroize＋`cryptoWorker.terminateWorker()` | `'locked'` 遷移＋Worker 終了 |
| **RT-F01** | `Runtime` | Falsification (#5/#6/#7) | `terminateWorker()` 例外発生下での `dispose()` 多重呼び出し冪等性 | 例外ゼロ・確実に `'locked'` |
| **RT-F02** | `Runtime` | Falsification (#9) | `contextPorts` 省略（既定フォールバック）での下位呼出 | 安全な `Result` エラー返却・墜落ゼロ |
| **ARCH-C01** | `REQ-086` | Confirmation | `src/domain/`・`src/adapters/` 直下の旧実装ファイル 17 本完全廃止 | レガシー実装 0 件 |
| **ARCH-C02** | `REQ-086` | Confirmation | `vaultStore.tsx` 500 行未満＋`createVaultOrchestratorRuntime`・7 スライスライブ配線 | 行数上限・配線要件充足 |
| **ARCH-F01** | `REQ-086` | Falsification (#11) | 非テスト `src/` 全走査での旧 17 モジュールへの残存インポート検知 | 残存インポート 0 件 |
| **ARCH-F02** | `REQ-086` | Falsification (#2/#10) | `scripts/check-architecture.mjs` の全構造ガード通過検証 | 終了コード `0`・違反 0 件 |

---

## 18. PWA 両OS対応（Android・iOS/iPadOS）追加テスト設計マトリクス（`D-32 PwaInstallPolicy`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-32 PwaInstallPolicy`（[`docs/interfaces/D32-pwa-install-policy.md`](./interfaces/D32-pwa-install-policy.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 18.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D32-C01** | `D-32` | Confirmation | Android Chrome / Edge / Samsung Internet UA で `hasNativeInstallPrompt: true` の場合 | `status: 'native-prompt'`, `platform: 'android'`, `browser: 'chromium'`, 非空ラベル・2件以上のフォールバック手順 |
| **D32-C02** | `D-32` | Confirmation | Android Chrome（`hasNativeInstallPrompt: false`）・Android Firefox・Android WebView（`; wv)` / `Line/`）の 3 パターン | 全件 `status: 'manual-guide'`, `platform: 'android'`, 各ブラウザ固有手順（Chrome `⋮` / Firefox `⋮` / Chromeで開き直す案内） |
| **D32-C03** | `D-32` | Confirmation | 実機 iPhone Safari UA（`like Mac OS X`＋`maxTouchPoints: 5`）および iPhone Chrome (`CriOS`) / iPhone LINE WebView | 全件 `platform: 'ios'`（iPadOS へ誤分類されない）, `status: 'manual-guide'`, Safari 共有手順または Safari 誘導手順 |
| **D32-C04** | `D-32` | Confirmation | iPad 明示 UA および iPadOS 13+ デスクトップモード UA（`Macintosh; Intel Mac OS X`＋`maxTouchPoints: 5`） | 双方 `platform: 'ipados'`, `status: 'manual-guide'`, 非空手順（>= 2 件） |
| **D32-C05** | `D-32` | Confirmation | デスクトップ Chrome/Edge（`hasNativeInstallPrompt: true` vs `false`）および macOS Safari（`maxTouchPoints: 0`） | `true` 時は `status: 'native-prompt'`＋デスクトップフォールバック手順、`false` 時は `status: 'unavailable'`, `platform: 'desktop'` |
| **D32-C06** | `D-32` | Confirmation | 全主要プラットフォームで `isStandalone: true` の場合 | `status: 'installed'` かつ正確な `platform` |
| **D32-F01** | `D-32` | Falsification (#1/#2/#3) | `classifyEnvironment` への非文字列 `userAgent`・負数/小数/`NaN`/`Infinity` の `maxTouchPoints` | 全件 `ok: false`, `error.code: 'INVALID_INPUT'`, 該当 `field` |
| **D32-F02** | `D-32` | Falsification (#1/#3) | `resolveInstallGuidance` への `null`/非オブジェクト `snapshot`・非真偽値 `isStandalone`/`hasNativeInstallPrompt` | 全件 `ok: false`, `error.code: 'INVALID_INPUT'`, 該当 `field` |
| **D32-F03** | `D-32` | Falsification (#3/#11) | 互換トークン含有 `Windows Phone` UA（`Android`＋`like iPhone OS` 同時含有）・空文字 UA・空白 UA・`Macintosh`＋`maxTouchPoints: 1` 境界値 | `Windows Phone`/空/空白は `platform: 'unknown'`、`Macintosh`＋`maxTouchPoints: 1` は `platform: 'desktop'`（`> 1` 境界厳密検証） |
| **D32-F04** | `D-32` | Falsification (#2/#7) | `isStandalone: true` かつ `hasNativeInstallPrompt: true` の競合状態 | 最優先不変条件により必ず `status: 'installed'` を返し、`native-prompt` へ逸脱しない |
| **D32-F05** | `D-32` | Falsification (#3) | Android WebView `; wv;`（セミコロン終端）および iOS WKWebView（`AppleWebKit` 有・`Safari/` 無・`CriOS` 無） | 双方 `browser: 'in-app-webview'` と判定され、誤って `chromium` / `safari` にならない |

### 18.2 Mutation Testing 観点自己レビュー
- `maxTouchPoints > 1` → `>= 1` 変異は `D32-F03`（`Macintosh`＋`maxTouchPoints: 1`）で殺傷。
- `ios` 判定と `ipados` 判定の順序逆転変異は `D32-C03`（iPhone `like Mac OS X`＋`maxTouchPoints: 5`）で殺傷。
- `isStandalone` 優先分岐と `hasNativeInstallPrompt` 分岐の逆転変異は `D32-F04` で殺傷。
- `;\s*wv[;)]` の `;` 欠落変異は `D32-F05` で殺傷。

---

## 19. UI シナリオ動線・3ページ遷移・ノード主作業・モーダレスウィンドウテスト設計マトリクス（`D-33 WorkspaceFlowAndWindowPolicy` Rev.3）

Phase 2 再監査（10 / 10 Pass）で確定した `D-33 WorkspaceFlowAndWindowPolicy` Rev.3（[`docs/interfaces/D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 19.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C01** | `D-33` | Confirmation | `listNavigationDescriptors()` の全 4 タブ（`graph`/`payments`/`output`/`settings`）網羅・4 グループ分類・主操作エリア唯一性 | 重複なし全 4 タブ、正確に 1 件（`tab: 'graph'`, `group: 'organize'`）のみ `isPrimaryWorkspace: true` |
| **D33-C02** | `D-33` | Confirmation | `listUserScenarios()` の全 8 シナリオ網羅・決定論 4 タブ写像表一致 | 8 種 `UserScenarioId` を重複なく返却、全件有効 4 タブ配下かつ規定 `targetSubTab`/`quickModelessKind` に完全一致 |
| **D33-C03** | `D-33` | Confirmation | `recommendScenarios(metrics)` の決定論優先順（期限超過 > ノード0 > 裏付けなし主張 > 証跡0 > 主張0）および健全事案の通常補完 | 優先順どおり先頭に `high` が並び、重複なし最大 4 件。健全事案では `normal` で 1〜4 件返却 |
| **D33-C04** | `D-33` | Confirmation | `listNodeContextActions(context)` の全 10 種 `GraphNodeKind` および `'canvas-empty'`（ノード主軸モーダレス作業台直結） | 全 11 コンテキストが `ok: true`、各 2 件以上・モーダレス作業台対応一致・全 `navigate-detail` が有効 4 タブ内のみ |
| **D33-C05** | `D-33` | Confirmation | `openModelessWindow` の新規生成・既定寸法（460×520）・カスケード配置・`minimized: false`/`maximized: false`・`zIndex` 採番・入力非破壊 | 基準座標＆クランプ一致、初回 `zIndex === MODELESS_BASE_Z_INDEX`、`maximized: false`、入力 `current` 未変更 |
| **D33-C06** | `D-33` | Confirmation | `openModelessWindow` の同一 `dedupeKey` 再利用（最小化復元・最前面化・タイトル更新・縮小ビューポート再クランプ・4件満杯時非退避・`maximized` 維持） | 新規増えず length 維持（4件時も退避 0）、`minimized: false`・最大 `zIndex`・新 `title`・クランプ済 `bounds` |
| **D33-C07** | `D-33` | Confirmation | `openModelessWindow` の同時 4 件上限退避（最小化中最小 `zIndex` 優先退避／最小化なし時は全体最小 `zIndex` 退避） | 常に `length <= 4`、期待対象のみ退避され他 3 件と新規 1 件が残存 |
| **D33-C08** | `D-33` | Confirmation | `focusModelessWindow`・`moveModelessWindow`（正常移動・最大化中移動時の `maximized: false` 解除・境界クランプ）・`toggleMinimizeModelessWindow`（最小化時 `maximized: false`＆`zIndex` 維持／解除時最前面化）・`toggleMaximizeModelessWindow`（最大化・元寸法復元＋クランプ）・`closeModelessWindow` | 各遷移が仕様どおり不変配列で返却 |
| **D33-C09** | `D-33` | Confirmation | `resolveCanvasSurfaceVisibility` のノード選択有無 × 4 種ドロワー（`none`/`node-list`/`audit`/`checklist-ai`）組合せ | 常に `showNodeCanvas: true`, `showInlineCreationForms: false`、選択時のみ ActionBar/Inspector `true`、ドロワーは排他 |
| **D33-C10** | `D-33` | Confirmation | `listScreenWorkflowSpecs()` と `getScreenWorkflowSpec(surface)` の全 7 サーフェス（`landing`/`vault-gate`/`help`/`graph`/`payments`/`output`/`settings`）網羅・サブビュー定義 | 重複なし全 7 サーフェス、`graph` 4視点・`payments` 3分割・`output` 4分割・`settings` 4分割・`help` 4分割・`vault-gate` 3分割・`landing` 1分割が仕様テーブルと完全一致 |
| **D33-C11** | `D-33` | Confirmation | `resolveScreenFormDisclosure` の `when-empty` サブビューおよび `never` サブビュー、`graph` での常時インラインフォーム禁止 | `graph` は常に `showInlineForm: false`/`preferModelessLaunch: true`、全件 `showAdvancedDisclosure: false` |
| **D33-C12** | `D-33` | Confirmation | `resolveEntryPageRoute` の 3 ページ遷移表（未利用 LP 滞在、既利用者/解錠済 LP → `/app` 自動リダイレクト、`explicitStayOnLanding: true` 滞在、`/app` の `create-only`/`unlock-only`/`workspace`、`/help` の `returnToPage`） | 全組合せが判別共用体 `EntryPageRouteResolution` 契約と完全一致 |
| **D33-C13** | `D-33` | Confirmation | `resolveModeSettingsVisibility` の 4 運用モード（Mode A/B/C-1/C-2）× 設定済クラウド数（0 / 1 / 2） | Mode A で全クラウド UI 非表示、Mode B/C-1 は 2 プロバイダ以上で `showCaseCloudOverride: true`、Mode C-2 はオーナー認証のみ表示 |
| **D33-C14** | `D-33` | Confirmation | 全 20 種 `ModelessWindowKind`（新設 6 作業台含む）の `openModelessWindow` 正常生成 | 全 20 種とも `ok: true`、`graph` の `contextualModelessKinds` に全 20 種含有 |
| **D33-F01** | `D-33` | Falsification (#1/#2/#3) | `recommendScenarios` への非オブジェクト・負数・小数・`NaN`/`Infinity` メトリクス | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D33-F02** | `D-33` | Falsification (#1/#3) | `listNodeContextActions` への空文字・未知文字列・`null`/`undefined` | 全件 `ok: false`, `INVALID_INPUT`, `field: 'context'` |
| **D33-F03** | `D-33` | Falsification (#1/#2/#3) | `openModelessWindow` への空/空白 `id`/`dedupeKey`/`title`、未知 `kind`、0/負/`NaN` `viewport`・`preferredWidth`/`preferredHeight`、異 `dedupeKey` での重複 `id` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D33-F04** | `D-33` | Falsification (#2/#7) | 極小モバイルビューポート（`320×568`）での `openModelessWindow` / `toggleMaximizeModelessWindow` 解除・極端座標（`-9999, 99999`）での `moveModelessWindow` | 幅高さ・`x`/`y` がビューポート安全マージン・ヘッダ可視下限内へ厳密クランプ |
| **D33-F05** | `D-33` | Falsification (#1/#3/#5) | `focus`/`move`/`toggleMinimize`/`toggleMaximize`/`close` への空/空白 `windowId`（`INVALID_INPUT`）、不存在 `windowId`（`NOT_FOUND`）、`move` の `NaN`/`Infinity` 座標・不正 `viewport` | 仕様どおり `INVALID_INPUT` と `NOT_FOUND` を厳密区別 |
| **D33-F06** | `D-33` | Falsification (#1/#3) | `resolveCanvasSurfaceVisibility` への空白 `selectedNodeId`（非選択扱い）、非文字列数値 `selectedNodeId`、旧ドロワー名 `'ledger'`/`'scenarios'` 混入 | 空白文字列は `showNodeActionBar: false`、不正型・旧ドロワー名は `INVALID_INPUT` |
| **D33-F07** | `D-33` | Falsification (#1/#3) | `resolveEntryPageRoute` への非オブジェクト・未知 `requestedPage`・非 boolean `hasExistingVault`/`isUnlocked`/`explicitStayOnLanding` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D33-F08** | `D-33` | Falsification (#1/#2/#3) | `resolveModeSettingsVisibility` への非オブジェクト・未知 `operationMode`・負数/小数/`NaN` の `configuredCloudProviderCount` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D33-F09** | `D-33` | Falsification (#1/#2/#3) | `getScreenWorkflowSpec` / `resolveScreenFormDisclosure` への廃止旧サーフェス（`'evidence'`/`'timeline'`/`'law-ai'`）・クロス画面 `subViewId`・負数/小数 `existingRecordCount` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |

### 19.2 Mutation Testing 観点自己レビュー（`D-33`）
- `resolveEntryPageRoute` の `explicitStayOnLanding` 反転変異は `D33-C12` で殺傷。
- `configuredCloudProviderCount >= 2` → `>= 1` 変異は `D33-C13`（Mode B で 1 プロバイダ時 `showCaseCloudOverride: false`）で殺傷。
- `moveModelessWindow` 時に `maximized: true` を解除し忘れる変異は `D33-C08` で殺傷。
- `toggleMinimizeModelessWindow` で `maximized: false` へ戻し忘れる変異は `D33-C08` で殺傷。
- 旧タブ `'evidence'`/`'timeline'`/`'law-ai'` の残存変異は `D33-C01`/`D33-C04`/`D33-F09` で殺傷。

---

## 20. 多角視点ノードレイアウトエンジンテスト設計マトリクス（`D-34 NodeMultiPerspectiveLayoutEngine`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-34 NodeMultiPerspectiveLayoutEngine`（[`docs/interfaces/D34-node-multi-perspective-layout-engine.md`](./interfaces/D34-node-multi-perspective-layout-engine.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 20.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D34-C01** | `D-34` | Confirmation | `relation` 視点：自由座標 `(freeX, freeY)` 保持、`laneKey: 'free'`、空の `undatedRailItems`/`axisTicks`/`groupBands`、最小キャンバス寸法保証、入力非破壊 | 座標と順序が完全維持され、`canvasWidth >= 1100`・`canvasHeight >= 680`、入力未変更 |
| **D34-C02** | `D-34` | Confirmation | `timeline` 視点（`'day'` / `'month'` / `'year'` 3 粒度）：日付付ノードの `(canonicalDateYmd ASC, NODE_KIND_SORT_ORDER, id ASC)` 整列、バケット別 `axisTicks` 座標、同バケット内縦積み非重複、エッジ可視維持 | X 座標が `120 + bucketIndex * 260`、Y 座標が `110 + rowIndex * 116`、同一日付の種別優先順一致、両端点可視エッジが `visible: true` |
| **D34-C03** | `D-34` | Confirmation | `timeline` 視点の無日付関連トレイ（`undatedRailItems`）＆アンカー強調：無日付 `actor`/`law`/`claim` 分離、`connectedDatedNodeCount`（エッジ＋`actorIds` 重複排除集計）、`focusAnchorNodeId` による関連日付ノード強調と非関連ノード減光 | 無日付ノードがキャンバス本体から分離され、アンカー選択時に関連日付ノードのみ `highlighted: true, dimmed: false`、非関連は `dimmed: true` |
| **D34-C04** | `D-34` | Confirmation | `actor` 視点：`actor` ノード列配置（`id` 昇順）・`actorIds` または直接エッジ紐付け子ノード縦積み・未割当ノードの `unassigned` 最右列配置・`groupBands` 寸法式一致 | 各列の X/Y・`groupBand` 幅高さ・`accentKind`（`'actor'` / `'neutral'`）が仕様式と完全一致 |
| **D34-C05** | `D-34` | Confirmation | `claims` 視点：`claim` 列配置、直接／`fact` 経由客観裏付け（`evidence`/`message`/`transaction`/`agreement`/`law`）有無による `missingBacking` と `accentKind`（`'claim'` vs `'warning'`）、未接続資料の `unlinked-materials` 列配置、`summary.unbackedClaimCount` 集計 | 裏付けなし主張は `missingBacking: true` かつ `accentKind: 'warning'`、直接・1 ホップ子ノード配置と `unbackedClaimCount` が一致 |
| **D34-C06** | `D-34` | Confirmation | `filterKinds`・`searchQuery`（大文字小文字無視・`label`/`refId` 部分一致）・`timeline` における選択中無日付アンカー保持例外・`summary.urgentDeadlineCount` 集計 | 絞り込み結果と `summary` 全 5 項目が一致し、選択中無日付アンカーはトレイに残存して解除可能 |
| **D34-F01** | `D-34` | Falsification (#1/#3) | 非配列 `nodes`/`edges`、非オブジェクト `query`、未知 `perspective`/`timelineGranularity`/`kind`/`edge.kind`/`deadlineUrgency`、非文字列 `searchQuery` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D34-F02** | `D-34` | Falsification (#1/#2/#3) | 空/空白のノード `id`/`refId`/`label`、非有限 `freeX`/`freeY`（`NaN`/`Infinity`）、暦上不正 `canonicalDateYmd`（`'2026-02-30'`, `'2026/01/01'`, `''`）、空白要素含有 `actorIds`、空白 `focusAnchorNodeId` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D34-F03** | `D-34` | Falsification (#4) | ノード重複 `id`（トリム後重複含む）およびエッジ重複 `id` | 全件 `ok: false`, `DUPLICATE_ENTITY`, 該当 `field` 付 |
| **D34-F04** | `D-34` | Falsification (#1/#2/#7) | 空配列 `nodes: []`・`edges: []`、ダングリングエッジ（存在しない `fromId`/`toId`）、存在しない `focusAnchorNodeId`、非客観ノード（`document`/`actor`/`fact` のみ）接続主張 | 空入力は最小キャンバス＋空配列で正常返却、ダングリングエッジは `visible: false, dimmed: true`、不存在アンカーは全ノード非減光、`document`/`fact` のみ接続主張は `missingBacking: true` |
| **D34-F05** | `D-34` | Falsification (#2/#10) | 200 件ノード・複数年日付・同日複数種別ノード混在での座標非重複・有限数値・決定論再現性（2 回実行の完全一致） | 全配置座標が有限かつ同バケット内で座標衝突ゼロ、2 回実行結果が `toEqual` 完全一致 |

### 20.2 Mutation Testing 観点自己レビュー（`D-34`）
- `canonicalDateYmd` の暦日検証を単なる正規表現 `/^\d{4}-\d{2}-\d{2}$/` へ緩める変異は `D34-F02`（`'2026-02-30'`）で殺傷。
- `missingBacking` 判定で `document` を誤って客観裏付けに含める変異は `D34-F04` で殺傷。
- `timeline` で `focusAnchorNodeId` の無日付ノードを `filterKinds` により消してしまう変異は `D34-C06` で殺傷。
- `actorIds` 一致を `id` のみに限定し `refId`（`ACT-001`）を見落とす変異は `D34-C03`/`D34-C04` で殺傷。
- ダングリングエッジで例外送出または `visible: true` を返す変異は `D34-F04` で殺傷。

---

## 21. 全機能直接到達・ローカル金庫完全削除・文言統一テスト設計マトリクス（`D-33 Rev.4` / `B-02 Rev.2`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-33 Rev.4`（[`D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md)）および `B-02 Rev.2`（[`B02-indexeddb-vault-store.md`](./interfaces/B02-indexeddb-vault-store.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 21.1 Stage A（Confirmation）＆ Stage B（Falsification）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C15** | `D-33` | Confirmation | 全 22 種 `ModelessWindowKind`（新設 `'timeline-workbench'`・`'org-chart-workbench'` 含む）の `openModelessWindow` 正常生成および `graph` サーフェス `contextualModelessKinds` 全 22 種含有 | 全 22 種が `ok: true`、`graph.contextualModelessKinds` に全 22 種重複なく含有 |
| **D33-C16** | `D-33` | Confirmation | `listNodeContextActions('fact')` に `'timeline-workbench'` が含まれ、`listNodeContextActions('actor')` に `'org-chart-workbench'` が含まれる | 両ノード種別から各専門作業台へ 1 クリック起動できる契約を充足 |
| **D33-F10** | `D-33` | Falsification (#3) | `listNavigationDescriptors()`・`listScreenWorkflowSpecs()`・`listUserScenarios()`・全 11 種 `listNodeContextActions()` の全表示文字列に不適切な `"本体"` が 1 文字も含まれないことを検証 | `"本体"` 出現件数 0 件 |
| **B02-C03** | `B-02` | Confirmation | `indexedDbVaultStore.clearAll()` が模擬 IndexedDB の単一 `readwrite` トランザクション内で `kv_encrypted` と `encrypted_blobs` の両ストアを完全消去する | `{ ok: true, value: true }`・両ストアの `clear()` 実行済かつ再読込で空 |
| **B02-F04** | `B-02` | Falsification (#8) | `indexedDB` 未提供環境およびトランザクション失敗（`onerror` / `QuotaExceededError`）時の `indexedDbVaultStore.clearAll()` | 未捕捉例外ゼロで `{ ok: false, error.code: 'INVALID_INPUT' | 'NO_STORAGE_CAPACITY' }` を返却 |

### 21.2 Mutation Testing 観点自己レビュー
- `ALL_MODELESS_KINDS` から `'timeline-workbench'` または `'org-chart-workbench'` を漏らす変異は `D33-C15` で殺傷。
- `clearAll()` が `kv_encrypted` のみ消去して `encrypted_blobs` を残す変異は `B02-C03`（両ストア消去検証）で殺傷。
- `help` サーフェスの `alwaysVisibleItems` に旧 `"本体/トップへの戻り導線"` が残る変異は `D33-F10` で殺傷。

---

## 22. キャンバスドラッグ操作ポリシー・用途別ボタングループ視覚分類テスト設計マトリクス（`D-33 Rev.5`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-33 Rev.5`（[`D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 22.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C17** | `D-33` | Confirmation | `resolveCanvasInteractionPolicy` を全 4 視点（`'relation'` / `'timeline'` / `'actor'` / `'claims'`）で実行 | `'relation'` のみ `allowFreeNodeDrag: true`、他 3 視点は `allowFreeNodeDrag: false`、全 4 視点で `allowBackgroundPan: true`・`minNodeMarginPx: 16`・`dragThresholdPx: 3`・非空 `modeHint` |
| **D33-C18** | `D-33` | Confirmation | `computeDraggedNodePosition` で通常のドラッグ移動・フレーム内スクロール変化（`currentScrollLeft > startScrollLeft` 等）を伴う移動・小数丸め・左端/上端マージンクランプ（`minMarginPx` 既定 `16` および明示指定 `24`）・移動閾値境界（`delta = 3` は `moved: false`、`delta = 4` は `moved: true`）を検証 | ポインター差分＋スクロール差分が正確に加算され、整数丸め・マージンクランプ・閾値判定が仕様式と完全一致 |
| **D33-C19** | `D-33` | Confirmation | `listToolbarButtonGroups()` の全 8 種 `ToolbarButtonGroupRole` 網羅・重複ゼロ・各ロールの決定論的 `containerStyle` / `visualTone` / `maxPrimaryPerBar`（`primary-create` は `1`）および非空 `label`/`purposeSummary` 検証 | 全 8 ロールが重複なく返却され、決定論テーブルの全フィールドが仕様通り一致 |
| **D33-F11** | `D-33` | Falsification (#1/#3) | `resolveCanvasInteractionPolicy` への未知視点文字列（`'kanban'`, `''`, `null`, `undefined`, 数値）入力 | 全件 `ok: false`, `INVALID_INPUT`, `field: 'perspective'` |
| **D33-F12** | `D-33` | Falsification (#1/#2/#3) | `computeDraggedNodePosition` への非オブジェクト（`null`, `undefined`, 配列）、各数値フィールドへの `NaN` / `Infinity` / `-Infinity` / 文字列混入、負数 `minMarginPx: -1` や `minMarginPx: NaN` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field` 付 |
| **D33-F13** | `D-33` | Falsification (#2/#7) | `computeDraggedNodePosition` で大きく左上方向へドラッグした場合（`originX + deltaX = -500`）や負の `originX` かつ微動（`delta = 2`）時のクランプ・`moved` 整合性、および `listToolbarButtonGroups()` の返却値が不適切な `"本体"` を含まないこと | 座標は `minMarginPx`（`16`）未満にならず、`delta <= 3` では `moved: false`、返却文言に `"本体"` 0 件 |

### 22.2 Mutation Testing 観点自己レビュー（`D-33 Rev.5`）
- `computeDraggedNodePosition` でスクロール差分（`currentScrollLeft - startScrollLeft` / `currentScrollTop - startScrollTop`）を足し忘れるまたは符号反転する変異は `D33-C18` で殺傷。
- `moved` 閾値判定を `>` から `>=` へ変更する変異は `D33-C18`（`delta === 3` で `moved: false`、`delta === 4` で `moved: true`）で殺傷。
- `timeline` 視点で誤って `allowFreeNodeDrag: true` を返す変異は `D33-C17` で殺傷。
- `minMarginPx: 0`（境界値・許容）を誤って負数扱い拒否する変異、または `minMarginPx: -1` を通してしまう変異は `D33-C18` / `D33-F12` で殺傷。
- `listToolbarButtonGroups()` で `primary-create` の `maxPrimaryPerBar` を `null` にしたり `workbench-launch` を `slate-subtle` に戻す変異は `D33-C19` で殺傷。

---

## 23. 無限キャンバス・フローティング固定メニュー・コンパクトキャンバス上モーダレス窓テスト設計マトリクス（`D-33 Rev.6`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-33 Rev.6`（[`D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 23.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C20** | `D-33` | Confirmation | コンパクト既定寸法定数（`DEFAULT_MODELESS_WIDTH_PX = 340`, `DEFAULT_MODELESS_HEIGHT_PX = 380`, `COMPACT_WORKBENCH_WIDTH_PX = 420`, `COMPACT_WORKBENCH_HEIGHT_PX = 380`）および `WORKSPACE_LAYER_Z_INDEX` の厳密な単調増加階層（`canvas < viewportWindows < floatingHud < globalNav < modal`）検証 | 全定数が仕様値と一致し、無限キャンバスとキャンバス上ウィンドウが固定メニュー・グローバルナビより下位レイヤーであることを定数レベルで保証 |
| **D33-C21** | `D-33` | Confirmation | `openCanvasModelessWindow` でカメラ移動状態（`panX: -320, panY: -180`）の無限キャンバス上へ 3 枚のコンパクトウィンドウを順次開いた際の横並び比較配置（`col = 0, 1, 2`、間隔 `MODELESS_TILE_GAP_PX = 16`、`screenY = CANVAS_HUD_TOP_SAFE_PX` からカメラ補正した世界座標）および幅の狭いビューポート（`900px`）での 2 行目折り返し・重複キー再利用（世界座標維持・退避なし）・最大 4 件超時の退避 | 各ウィンドウが重ならずに可視領域内へ横並び世界座標で配置され、カメラオフセット（`-camera.panX`, `-camera.panY`）が正確に加算され、重複キー時は既存世界座標を維持して最前面化される |
| **D33-C22** | `D-33` | Confirmation | `moveCanvasModelessWindow` による負座標（`x: -640.4, y: -280.6`）および広大な正座標（`x: 3200, y: 1950`）への自由移動（ビューポートクランプなし・整数丸め・`maximized: true` からの解除・`width`/`height`/`zIndex`/`minimized` 維持）および `toggleMaximizeCanvasModelessWindow` による拡大→復元時の無限キャンバス世界座標（負座標含む）保持 | ノードと同じく 4 象限どこへでも自由移動でき、拡大→復元しても元の世界座標がビューポート端へ強制吸着されず維持される |
| **D33-C23** | `D-33` | Confirmation | `computeDraggedNodePosition` に `allowNegativeCoords: true` を渡した際の負座標移動（`originX: 40, deltaX: -240 → x: -200`）および `allowNegativeCoords: false` / 省略時の既存クランプ挙動維持 | `allowNegativeCoords: true` で負座標を丸め通り返却し、省略/`false` では従来通り `minMarginPx` でクランプされる |
| **D33-F14** | `D-33` | Falsification (#1/#2) | `openCanvasModelessWindow` への不正 `camera`（`null`, `undefined`, `{ panX: NaN, panY: 0 }`, `{ panX: 0, panY: Infinity }`）、不正 `viewport`、空/空白 `request` フィールド、異 `dedupeKey` での `id` 衝突 | 全件 `ok: false`, `INVALID_INPUT`（`camera` 異常時は `field: 'camera'`） |
| **D33-F15** | `D-33` | Falsification (#1/#2/#4) | `moveCanvasModelessWindow` および `toggleMaximizeCanvasModelessWindow` への空/空白 `windowId`・存在しない `windowId`・非有限 `nextX`/`nextY`（`NaN`, `Infinity`, `-Infinity`）、および `computeDraggedNodePosition` への非 boolean `allowNegativeCoords`・`allowNegativeCoords: true` と同時指定した不正負数 `minMarginPx: -1` | 空 `windowId` / 非有限座標 / 不正 `allowNegativeCoords` / 負 `minMarginPx` は `INVALID_INPUT`、未知 `windowId` は `NOT_FOUND`、かつ引数配列 `current` が一切破壊されないこと |

### 23.2 Mutation Testing 観点自己レビュー（`D-33 Rev.6`）
- `openCanvasModelessWindow` でカメラ補正符号を `screenX - camera.panX` から `screenX + camera.panX` へ反転する変異は `D33-C21`（非ゼロ `panX: -320, panY: -180`）で殺傷。
- `openCanvasModelessWindow` の重複キー再利用時に誤って `clampBoundsToViewport` を呼ぶ変異は `D33-C21`（負の世界座標へ移動済みウィンドウの再オープン時に世界座標維持を検証）で殺傷。
- `moveCanvasModelessWindow` がビューポート内へクランプしてしまう変異、または `maximized` を解除し忘れる変異は `D33-C22` で殺傷。
- `toggleMaximizeCanvasModelessWindow` が復元時に世界座標をクランプしてしまう変異は `D33-C22`（負の世界座標 `(-480, -260)` の拡大→復元検証）で殺傷。
- `computeDraggedNodePosition` が `allowNegativeCoords: true` のときに不正 `minMarginPx: -1` の検証をスキップしてしまう変異は `D33-F15` で殺傷。

---

## 24. キャンバス拡大縮小・右ドラッグ移動・破綻防止モーダレス寸法＆リサイズテスト設計マトリクス（`D-33 Rev.7`）

Phase 2 再監査（10 / 10 Pass）で確定した `D-33 Rev.7`（[`D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md)）に対する Confirmation / Falsification 2 ペルソナ分離テストマトリクスを以下に定義する。

### 24.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C24** | `D-33` | Confirmation | Rev.7 破綻防止既定寸法定数（`DEFAULT_MODELESS_WIDTH_PX = 420`, `DEFAULT_MODELESS_HEIGHT_PX = 480`, `COMPACT_WORKBENCH_WIDTH_PX = 540`, `COMPACT_WORKBENCH_HEIGHT_PX = 520`）、最小/最大リサイズ定数（`340..1400`, `260..1100`）、ズーム範囲定数（`0.25..2.0`, 既定 `1.0`, ステップ `0.15`）、および全 4 視点 `resolveCanvasInteractionPolicy` の `panTriggerButton: 'secondary'`・`allowCanvasZoom: true`・右ドラッグ＆拡大縮小案内文言検証 | 全定数が仕様値と完全一致し、全 4 視点で右ドラッグ移動と拡大縮小ポリシーが返却される |
| **D33-C25** | `D-33` | Confirmation | `zoomCanvasCamera` によるカーソルアンカー点保持ズーム（`scale: 1.0 → 1.5` および `1.5 → 0.5`）、下限クランプ（`0.05 → 0.25`）・上限クランプ（`5.0 → 2.0`）・小数第 3 位丸め、および `camera.scale` 省略時の `1.0` 扱い検証 | ズーム前後でアンカー点 `(anchorClientX, anchorClientY)` の世界座標が誤差 1px 以内で保持され、範囲外倍率は `[0.25, 2.0]` に安全クランプされる |
| **D33-C26** | `D-33` | Confirmation | `computeDraggedNodePosition` に `canvasScale`（`0.5` 縮小表示時は画面 50px ドラッグ＝世界 100px 移動、`2.0` 拡大表示時は画面 50px ドラッグ＝世界 25px 移動）を渡した際の倍率補正、および `moved` 閾値が物理画面ピクセル（`3px` 以下 `false`、`4px` 以上 `true`）で判定されること | ズーム倍率に反比例して世界移動量が厳密に補正され、縮小/拡大いずれでもクリック誤判定が起きない |
| **D33-C27** | `D-33` | Confirmation | `openCanvasModelessWindow` にズーム状態 `camera: { panX: -100, panY: 80, scale: 0.5 }` および `scale: 2.0` を渡した際の重なりゼロ横並び世界座標計算（`baseWorldX + col * (width + gap)`、`usableWorldWidth` による列数算出）検証 | `scale: 2.0` でも 2 枚目が 1 枚目と重ならず、`scale: 0.5` でも不要な巨大余白なく正確に `MODELESS_TILE_GAP_PX` 間隔で並ぶ |
| **D33-C28** | `D-33` | Confirmation | `resizeCanvasModelessWindow`（通常リサイズ・最小/最大境界クランプ・`maximized: true` 解除・`x`/`y`/`zIndex`/`minimized` 保持）および `resizeModelessWindow`（ビューポート内サイズクランプ・右端配置窓を拡大した際のビューポート内再クランプ・`maximized: true` 解除・入力非破壊）検証 | 両リサイズ関数とも境界クランプ・座標整合・状態保持・不変性をすべて満たす |
| **D33-F16** | `D-33` | Falsification (#1/#2/#3) | `zoomCanvasCamera` への非オブジェクト、不正 `camera`（`panX: NaN` / `scale: 0` / `scale: -0.5` / `scale: Infinity`）、不正 `nextScale`（`0` / `-1` / `NaN` / `Infinity`）、非有限 `anchorClientX`/`anchorClientY` | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field`（`'input'` / `'camera'` / `'nextScale'` / `'anchor'`） |
| **D33-F17** | `D-33` | Falsification (#1/#2/#3) | `computeDraggedNodePosition` への不正 `canvasScale`（`0`, `-1`, `NaN`, `Infinity`, 文字列）および `openCanvasModelessWindow` への不正 `camera.scale`（`0`, `-0.5`, `NaN`, `Infinity`） | 全件 `ok: false`, `INVALID_INPUT`（`field: 'canvasScale'` / `'camera'`） |
| **D33-F18** | `D-33` | Falsification (#1/#2/#4/#5) | `resizeModelessWindow` / `resizeCanvasModelessWindow` への空/空白 `windowId`（`INVALID_INPUT`）・不存在 `windowId`（`NOT_FOUND`）・`0`/負/`NaN`/`Infinity` の `nextWidth`/`nextHeight`（`INVALID_INPUT`, `field: 'size'`）・不正 `viewport`（`INVALID_INPUT`, `field: 'viewport'`）および入力配列非破壊 | すべての異常系が型安全な `Result` エラーで返却され、引数配列 `current` が破壊されない |

### 24.2 Mutation Testing 観点自己レビュー（`D-33 Rev.7`）
- `zoomCanvasCamera` で `worldX = (anchorClientX - panX) / currentScale` の符号を反転したり `panX` を更新せず固定にする変異は `D33-C25`（非ゼロ `panX`/`panY`・非ゼロ `anchorClientX`/`anchorClientY` でのアンカー不変性検証）で殺傷。
- `computeDraggedNodePosition` で `rawDeltaX / scale` の代わりに `rawDeltaX * scale` と誤乗算する変異は `D33-C26`（`canvasScale: 0.5` と `2.0` の双方検証）で殺傷。
- `openCanvasModelessWindow` で `col * (width + gap)` を `scale` で割ってしまう（F-01 の旧バグ）変異は `D33-C27`（`scale: 2.0` での 2 枚間非重複検証）で殺傷。
- `resizeModelessWindow` でリサイズ後の `x`/`y` 再クランプを忘れる変異は `D33-C28`（右端寄りの窓幅拡張テスト）で殺傷。
- `resizeCanvasModelessWindow` で最小/最大クランプや `maximized: false` 解除を忘れる変異は `D33-C28` で殺傷。

---

## 25. `D-33 Rev.8`（8 段階 Z-Index 階層・固定メニュー 2 種の独立収納/展開・動的キャンバス上部安全余白）テスト設計マトリクス

> **参照確定 IF（SSOT）**: `docs/interfaces/D33-workspace-flow-and-window-policy.md`（Rev.8・Phase 2 再監査 10/10 Pass 確定済） / `docs/SPECIFICATION.md`（v1.1 §3.1・§3.5）
> **対象テストファイル**: `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D33-C20` 8 段階改定および `D33-C29〜D33-C33`・`D33-F19〜D33-F21` 追加）

### 25.1 Confirmation / Falsification テストケース一覧

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C20 (Rev.8)** | `D-33` | Confirmation | `WORKSPACE_LAYER_Z_INDEX` の 8 段階完全一致（`canvas: 10`, `viewportWindows: 20`, `floatingHudSecondary: 28`, `floatingHud: 30`, `floatingPopover: 35`, `globalNav: 40`, `globalNavPopover: 45`, `modal: 50`）および厳密単調増加（`canvas < viewportWindows < floatingHudSecondary < floatingHud < floatingPopover < globalNav < globalNavPopover < modal`）検証 | 8 段階すべてが仕様値と完全一致し、固定メニュー 1 サブメニュー（`35`）＞固定メニュー 1（`30`）＞固定メニュー 2（`28`）、かつグローバルナビサブメニュー（`45`）＞グローバルナビ（`40`）＞展開中メニュー（`30`/`28`）＜モーダル（`50`）が成立する |
| **D33-C29** | `D-33` | Confirmation | `DEFAULT_CANVAS_HUD_DOCK_STATE`・3 種上部安全余白定数（`CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX = 104`, `CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX = 146`, `CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX = 196`）および `resolveInitialCanvasHudDockState()` の既定値（`{ toolbar: 'docked', filter: 'docked' }`）と新規オブジェクト返却（参照非共有）検証 | 既定は 2 メニューとも `'docked'` であり、返却オブジェクトを書き換えても次回呼び出し結果や定数へ影響しない |
| **D33-C30** | `D-33` | Confirmation | `setCanvasHudMenuDock` による独立制御：`toolbar` のみ `'floating'` にしても `filter` は `'docked'` のまま、`filter` のみ `'floating'` にしても `toolbar` は不変、冪等設定（`'docked' → 'docked'`）、および引数 `current` 非破壊検証 | 指定 `menuId` のみが対象 `mode` へ遷移し、他方メニューおよび入力オブジェクトは一切変化しない |
| **D33-C31** | `D-33` | Confirmation | `toggleCanvasHudMenuDock` による独立トグル：`docked/docked` → `toolbar` トグル（`floating/docked`）→ `filter` トグル（`floating/floating`）→ `toolbar` 再トグル（`docked/floating`）→ `filter` 再トグル（`docked/docked`）の全 4 状態遷移と入力非破壊検証 | 2 メニューが完全に独立して `'docked' ⇄ 'floating'` を往復し、入力オブジェクトが破壊されない |
| **D33-C32** | `D-33` | Confirmation | `computeCanvasHudTopSafePx` の全 4 組み合わせ検証：`docked/docked → 104`、`floating/docked → 146`、`docked/floating → 146`、`floating/floating → 196` | 4 パターンすべてが仕様通りの安全余白（px）を決定論的に返す |
| **D33-C33** | `D-33` | Confirmation | `openCanvasModelessWindow` への任意 `topSafePx` 指定（`104` および `196`、ズーム `scale: 1.0` / `0.5`）時の世界座標 `y` 原点反映、未指定時の `CANVAS_HUD_TOP_SAFE_PX (164)` 後方互換、および既存 `dedupeKey` 再オープン時の既存世界座標維持検証 | 指定 `topSafePx` が `baseWorldY = (topSafePx - panY) / scale` と最大高さ計算に厳密反映され、未指定時は `164` が使われる |
| **D33-F19** | `D-33` | Falsification (#1/#2/#3) | `setCanvasHudMenuDock` への不正 `current`（`null`, プリミティブ, `{ toolbar: 'hidden', filter: 'docked' }`, 欠損キー）、不正 `menuId`（`''`, `'search'`）、不正 `mode`（`''`, `'hidden'`） | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field`（`'dockState'` / `'menuId'` / `'mode'`） |
| **D33-F20** | `D-33` | Falsification (#1/#2/#3) | `toggleCanvasHudMenuDock` および `computeCanvasHudTopSafePx` への不正 `dockState`（`null`, `undefined`, 配列, 不正値プロパティ）および不正 `menuId`（`''`, `'unknown'`） | 全件 `ok: false`, `INVALID_INPUT`, 該当 `field`（`'dockState'` / `'menuId'`） |
| **D33-F21** | `D-33` | Falsification (#1/#2/#3/#4) | `openCanvasModelessWindow` への不正 `topSafePx`（`0`, `-10`, `NaN`, `Infinity`, `'104' as unknown as number`）を、新規オープン時だけでなく**既存 `dedupeKey` 再オープン時にも**渡した場合の先頭検証拒否 | 新規・既存いずれの場合も `ok: false`, `INVALID_INPUT`, `field: 'topSafePx'` を返す（F-01 の検証順序不変条件を担保） |

### 25.2 Mutation Testing 観点自己レビュー（`D-33 Rev.8`）
- `WORKSPACE_LAYER_Z_INDEX` で `floatingHudSecondary` と `floatingHud` を同値にする、あるいは `floatingPopover` を `floatingHudSecondary` 以下にする変異は `D33-C20 (Rev.8)` の全 8 段階厳密不等式で殺傷。
- `setCanvasHudMenuDock` / `toggleCanvasHudMenuDock` で両メニューを連動変更してしまう変異や、入力 `current` を直接書き換える変異は `D33-C30` / `D33-C31` で殺傷。
- `computeCanvasHudTopSafePx` で `floating/docked` と `docked/floating` の片方を誤判定する変異は `D33-C32` の全 4 パターン網羅で殺傷。
- `openCanvasModelessWindow` で `topSafePx` 検証を `dedupeKey` 早期返却より後へ置いてしまう変異、または `topSafePx` を無視して常に `CANVAS_HUD_TOP_SAFE_PX` を使う変異は `D33-C33` / `D33-F21` で殺傷。

---

## 26. v1.2（BYO-AI 接続テスト・対話型 AI 相談・MCP 型ツール連携・e-Gov 原本検索強化）テスト設計マトリクス

> **参照確定 IF（SSOT）**: Phase 2 再監査（10/10 Pass 確定）済の [`D21-egov-law-parser.md`](./interfaces/D21-egov-law-parser.md)（Rev.2）・[`D35-ai-consultant-tool-engine.md`](./interfaces/D35-ai-consultant-tool-engine.md)・[`B07-egov-law-api-client.md`](./interfaces/B07-egov-law-api-client.md)（Rev.2）・[`B08-byo-ai-client.md`](./interfaces/B08-byo-ai-client.md)（Rev.2）・[`O04-ai-and-legal-guidance-orchestrator.md`](./interfaces/O04-ai-and-legal-guidance-orchestrator.md)（Rev.2）および [`docs/SPECIFICATION.md`](./SPECIFICATION.md)（v1.2 §4.8 / `REQ-090〜095`）。
> **対象テストファイル（Phase 5 Red で生成・追記）**:
> - `src/domain/legal/__tests__/egovLawParser.test.ts`（`D-21 Rev.2` 追記）
> - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（`D-35` 新規）
> - `src/adapters/egov/__tests__/b07EgovLawApiClient.test.ts`（`B-07 Rev.2` 追記）
> - `src/adapters/ai/__tests__/b08ByoAiClient.test.ts`（`B-08 Rev.2` 追記）
> - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`（`O-04 Rev.2` 追記）

### 26.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

#### 26.1.1 `D-21 Rev.2`（`EgovLawParser`：廃止区分・本文キーワード検索・ピンポイント条文抽出）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D21-C05** | `D-21` | Confirmation | `parseSearchJson` が `revision_info.repeal_status`・`revision_info.current_revision_status`・`revision_info.law_revision_id` を現行法（`'None'` / `'CurrentEnforced'`）および廃止法令（`'Repeal'`）の双方で欠落なく保持する | 各ヒットに `revisionId` / `repealStatus` / `currentRevisionStatus` が正確格納される |
| **D21-C06** | `D-21` | Confirmation | `parseKeywordSearchJson` が e-Gov `/api/2/keyword` 応答から `lawId`・`lawNum`・`lawTitle`・`repealStatus`・`currentRevisionStatus`・`snippets[]` を抽出し、`<span>敷金</span> &amp; &lt;原状回復&gt; &quot;特約&quot; &#39;注&#39;` 等の HTML タグ除去・エンティティ復号を行う。`items: []` は `ok([])` | 全スニペットがタグなしプレーンテキストへ変換され、空配列は `ok([])` |
| **D21-C07** | `D-21` | Confirmation | `extractArticles` が条番号表記ゆれ（`"404"`, `"第404条"`, `"第６２２条の２"`, `"622-2"`, `"622の2"`, `"622_2"`）を正規化照合し、条文内 `keyword` 部分一致（見出し＋全項本文・大小文字非区別）、`articleNums` 優先＋未一致時 `keyword` 補完、および `maxArticles`（既定 `5`・指定 `2`・最大 `20`）出現順返却を満たす | 表記ゆれがすべて正確に該当条文へ一致し、指定件数上限・文書出現順が守られる |
| **D21-F05** | `D-21` | Falsification (#1/#3/#11) | `parseKeywordSearchJson` への非オブジェクト（`null`, 配列, プリミティブ）・`items` 配列欠落、`law_id`/法令名欠落要素混在、および `<script>alert(1)</script>`・多重ネストタグ混入スニペット | 非オブジェクト/`items` 欠落は `UNSUPPORTED_FORMAT`、欠落要素は安全スキップ、危険タグは完全除去 |
| **D21-F06** | `D-21` | Falsification (#1/#2/#3) | `extractArticles` への `articleNums`・`keyword` 双方未指定/空配列/空白のみ、`maxArticles` 境界外（`0`, `-1`, `21`, `1.5`, `NaN`）、および存在しない条番号指定（`"9999"`） | クエリ空・`maxArticles` 範囲外は `INVALID_INPUT`、未存在条番号は `ok([])` |

#### 26.1.2 `D-35`（`AiConsultantToolEngine`：MCP ツール定義・接続診断・システムプロンプト・提案検証・原本保護）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D35-C01** | `D-35` | Confirmation | `listToolDefinitions()` が読取 8 種（事案 4 種＋e-Gov 4 種）＋書込提案 3 種＝計 11 種を欠落なく返却し、原本証跡（`E-`）の改変・削除ツールを 1 件も公開しない。`listHearingPresets()` が 3 種プリセット（`initial-hearing`, `missing-evidence-audit`, `deep-dive-selected-node`）を非空文言で返却する | 計 11 ツール（read:8 / write-proposal:3）＋3 プリセットが仕様通り返却される |
| **D35-C02** | `D-35` | Confirmation | `normalizeOpenAiEndpointUrl` が末尾 `/`・`/chat/completions`・`/models` を除去して `normalizedBaseUrl`・`modelsUrl`・`chatCompletionsUrl` を決定論生成し、`http://localhost:11434` / `http://127.0.0.1:1234` / `http://localhost:8080` 等 `/v1` 欠落ローカル URL で `missingV1Likely: true`・`suggestedV1BaseUrl` を返し、`/v1` 付与済 URL では `missingV1Likely: false` を返す | 正規化 URL・モデル/チャット URL・`/v1` 補完候補がすべて仕様通り一致 |
| **D35-C03** | `D-35` | Confirmation | `diagnoseConnectionFailure` が全 8 原因（`mixed-content-blocked`［HTTPS→非 localhost LAN HTTP］、`timeout`、`auth-failed`［401/403］、`missing-v1-path`［404＋`missingV1Likely`］、`model-not-found`［404 または `modelNotFoundInList`］、`cors-blocked`［ローカル `networkError`：Ollama `OLLAMA_ORIGINS` / LM Studio CORS 手順含む］、`invalid-response`［`invalidJson`］、`network-unreachable`）を決定論優先順で分類し具体的日本語対処手順を返す | 全 8 原因が期待通り分類され、`remediationSteps` が 1 件以上返却される |
| **D35-C04** | `D-35` | Confirmation | `buildConsultantSystemPrompt` が ①弁護士法第 72 条非弁免責、②e-Gov 原本参照強制（事前学習記憶での条番号創作禁止・廃止法警告・出典明記）、③原本証跡（`E-`）改変禁止を必ず埋め込み、`presetId`・`selectedNodeSummary`・`pseudonymizedSession`・`toolMode === 'json-fallback'`（JSON プロトコル＋全 11 ツール名）を反映する | 必須 3 原則＋全オプション指示が欠落なく埋め込まれたプロンプト文字列を返す |
| **D35-C05** | `D-35` | Confirmation | `parseFallbackToolCalls` が通常テキスト＋```` ```json { "tool_calls": [...] } ``` ```` および単発 `{ "tool_call": { "name", "arguments" } }` から複数/単発ツール呼び出しを抽出し、コードブロック除去後の `visibleText` を返す | 抽出済 `toolCalls` 配列と整形済 `visibleText` が正確に返却される |
| **D35-C06** | `D-35` | Confirmation | `validateToolCallAndBuildProposal` が全 8 読取ツールを厳密型付 `ValidatedAiReadToolCall` へ正規化（`egov_search_*` 既定 `limit: 8`、`egov_get_law_articles` 既定 `maxArticles: 5`）し、書込 3 ツールを ① `create-node`（非法令 7 種）、② `create-law-node`（必須出典 4 項目 `lawId`/`lawNum`/`lawTitle`/`lawOfficialAttribution`）、③ `update-node`、④ `connect-edge` へ検証変換する | 読取 8 種・書込 4 分岐すべてが厳密型付で `ok: true` を返す |
| **D35-C07** | `D-35` | Confirmation | `computePanelWidth` が範囲内値（`400`, `500.6 → 501`）・下限未満（`200 → 340`）・上限超過（`900 → 680`）・非有限数（`NaN`, `Infinity`, `-Infinity` → `400`）を決定論処理する | すべて `[340, 680]` 整数 px（非有限は `400`）へ変換される |
| **D35-F01** | `D-35` | Falsification (#1/#3/#11) | `normalizeOpenAiEndpointUrl` への空文字・空白・`javascript:`・`file://`・`ftp://`・不正 URL 文字列、および `buildConsultantSystemPrompt` への空/空白 `caseTitle` | すべて `ok: false`, `INVALID_INPUT` |
| **D35-F02** | `D-35` | Falsification (#1/#3/#11) | `parseFallbackToolCalls` への破損 JSON ブロック・非配列 `tool_calls`・`name` 欠落要素・`__proto__` 含む JSON・ツールブロックなし通常テキスト | 例外を投げず `ok({ visibleText, toolCalls: [] })` へ安全フォールバック |
| **D35-F03** | `D-35` | Falsification (#11 原本不変) | `validateToolCallAndBuildProposal` に対する ① `propose_create_node` での `nodeKind: 'evidence'`、② `propose_update_node` での `targetRefId: 'E-001'` / `'e-12'` または `targetNodeId: 'node-e-001'` / `'E-001'` | すべて `ok: false`, `INVARIANT_VIOLATION` で即座に拒否される |
| **D35-F04** | `D-35` | Falsification (#1/#2/#3/#4) | `validateToolCallAndBuildProposal` への ①空 `callId`・未知ツール名、②読取必須引数欠落（空 `nodeOrRefId`/`query`/`keyword`、不正 `lawId`、範囲外 `limit` 0/21・`maxArticles` 0/21、`egov_get_law_articles` の `articleNums`/`keyword` 双方欠落）、③ `create-law-node` で `lawId`/`lawNum`/`lawTitle`/`lawOfficialAttribution` いずれか 1 項目欠落、④非整数/負 `amountYen`・不正 `edgeType`・自己ループ `fromNodeId === toNodeId`・空 `reason`・更新項目全空、⑤ `existingNodeIds` 指定時の未存在 `targetNodeId`/`fromNodeId`/`toNodeId`/`connectToNodeId` | ①〜④は `INVALID_INPUT`、⑤は `NOT_FOUND` を返す |

#### 26.1.3 `B-07 Rev.2`（`EgovLawApiClient`：条文本文キーワード検索 `/api/2/keyword`）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B07-C03** | `B-07` | Confirmation | `createB07EgovLawApiClient` が `searchLawKeyword` を常時実装し、`https://laws.e-gov.go.jp/api/2/keyword?keyword=...&limit=...` へ GET 送信（認証/個人ヘッダ非送信）、`D-21.parseKeywordSearchJson` で HTML タグ除去済の `EgovKeywordSearchHit[]`（`repealStatus` / `snippets` 付）を返却する | `ok: true`・URL/クエリ一致・HTML タグなしスニペット取得 |
| **B07-F03** | `B-07` | Falsification (#1/#2/#6/#8) | `searchLawKeyword` への空/空白 `keyword`・範囲外 `limit`（`0`, `51`, `1.5`, `NaN`）、HTTP 404、HTTP 500/ネットワーク障害、AbortError、不正 JSON（`items` 欠落） | 入力不正は `fetch` 0 回で `INVALID_INPUT`、404 は `NOT_FOUND`、500/通信失敗は `EXTERNAL_IO_ERROR`、Abort は `TIMEOUT`、不正 JSON は `UNSUPPORTED_FORMAT` |

#### 26.1.4 `B-08 Rev.2`（`ByoAiClient`：マルチターン＋ツール呼び出し・4 段階接続診断）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B08-C04** | `B-08` | Confirmation | `completeChat` が OpenAI 互換（ローカル直接・クラウド直接・`zero-log-relay`）へマルチターン `messages`＋OpenAI `tools` を送信し `text`＋`toolCalls`＋`nativeToolsSupported: true` を返す；`ollama-local` は指定 `endpointUrl` を保持し `stream: false` で送信；Anthropic / Gemini でも `messages` を安全直列化し `nativeToolsSupported: false` で応答する | 各プロバイダ/トランスポートで正規 `B08ByoAiChatResponse` が返却される |
| **B08-C05** | `B-08` | Confirmation | `completeChat` で `tools` 付き送信に対し HTTP 400 または 422 が返却された場合、`tools` を除外したフォールバック再送を 1 回のみ自動試行し、成功時に `nativeToolsSupported: false` で応答する | `fetch` 呼出 2 回（2 回目は `tools` なし）・`ok: true`・`nativeToolsSupported: false` |
| **B08-C06** | `B-08` | Confirmation | `testConnection` 4 段階プローブ：①ローカル OpenAI 互換成功（URL 正規化→`GET /models` でモデル一覧＆`configuredModelFound: true`→最小 `POST /chat/completions`＋注入 `ClockPort` 厳密 `latencyMs`→`toolsProbe: native-supported`、`overallStatus: 'ok'`）、②`zero-log-relay` 時は `/api/ai/relay` が POST 専用のため Stage 2 `GET /models` を安全スキップ（`configuredModelFound: null`）し POST リレー疎通のみで `overallStatus: 'ok'`、③`/models` に指定モデル不在時は `configuredModelFound: false`＋`availableModels` 返却 | 3 シナリオすべてで正確な 4 段階レポートと `latencyMs`・`toolsSupport` が返却される |
| **B08-F04** | `B-08` | Falsification (#1/#6/#8/#11) | `completeChat` への空 `messages`・空モデル名・空クラウド `apiKey`、SSRF メタデータ IP（`http://169.254.169.254/v1`）、401、429、AbortError、テキスト＋`toolCalls` 双方空応答、およびエラー文言への `apiKey` 非露出検証 | それぞれ `INVALID_INPUT` / `SSRF_BLOCKED`（`fetch` 0 回） / `AUTHENTICATION_FAILED` / `QUOTA_EXCEEDED` / `TIMEOUT` / `UNSUPPORTED_FORMAT`、かつ全エラー文言に `apiKey` 非含有 |
| **B08-F05** | `B-08` | Falsification (#6/#8/#11) | `testConnection` への SSRF URL・空モデル名（`Result.err`）、およびネットワーク障害（ローカル CORS 診断 / HTTPS→LAN HTTP Mixed Content 診断）・HTTP 401（`auth-failed`）・404＋`/v1` 欠落（`missing-v1-path`＋`suggestedV1BaseUrl`）・タイムアウト（`timeout`） | SSRF/入力不正は `Result.err`、通信/HTTP 障害は未捕捉例外ゼロで `ok(report)`（`overallStatus: 'failed'`・適切な `diagnostic.cause`・`apiKey` 非露出） |

#### 26.1.5 `O-04 Rev.2`（`AiAndLegalGuidanceOrchestrator`：法令本文検索・接続テスト・対話型 AI 相談オーケストレーション）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **O04-C08** | `O-04` | Confirmation | `searchEgovLawKeyword` がオンライン時に `O-05` 進捗報告（開始→完了）付きで `B-07.searchLawKeyword` を呼び出し `fromOfflineCache: false` で結果を返す | `ok: true`・進捗開始/完了記録・`hits` 一致 |
| **O04-C09** | `O-04` | Confirmation | `testByoAiProfileConnection` がアンロック状態で `O-05` 進捗報告付きで `B-08.testConnection` を実行し、`apiKey` を進捗ラベル・戻り値へ一切露出せず診断レポートを返す | `ok: true`・進捗報告あり・`apiKey` ゼロ露出 |
| **O04-C10** | `O-04` | Confirmation | `runAiConsultantTurn`（ネイティブツール連鎖）：弁護士法 72 条＋e-Gov 強制プロンプトを構築し、Round 1 で `case_get_summary`・`egov_search_law_keyword`・`egov_get_law_articles`（`B-02` キャッシュ併用＋`D-21.extractArticles` ピンポイント抽出）を自動実行して `egovVerifiedLawIds` を記録、Round 2 で `propose_create_node`（`fact`＋出典付 `law`）を `pendingProposals` へ収集し、`D-19.restoreAiTokens` で本文・提案文字列の実名を復元して `updatedHistory` と `O-05` 進捗完了を返す | ツールトレース・`egovVerifiedLawIds`・復元済 `assistantText`/`pendingProposals`・`updatedHistory` がすべて整合 |
| **O04-C11** | `O-04` | Confirmation | `runAiConsultantTurn`（JSON フォールバック＆ローカル任意仮名化 OFF）：`nativeToolsSupported: false` または `forceJsonFallback: true` 時に `D-35.parseFallbackToolCalls` 経由でツール連鎖し `usedFallbackProtocol: true` を返す；ローカル LLM で `pseudonymizeBeforeSend: false` 指定時のみ `pseudonymized: false` で送信できる | フォールバック経路完走・ローカル任意仮名化設定の正確な反映 |
| **O04-F08** | `O-04` | Falsification (#1/#8/#9) | `searchEgovLawKeyword` の空 `keyword`（`INVALID_INPUT`）・オフライン時（`EXTERNAL_IO_ERROR`）・`B-07.searchLawKeyword` 未実装時（`INVARIANT_VIOLATION`）；`testByoAiProfileConnection` の金庫ロック中（`AUTHORIZATION_DENIED`）・`B-08.testConnection` 未実装時（`INVARIANT_VIOLATION`） | すべて仕様通りの `Result.err`・不要な外部呼出 0 回 |
| **O04-F09** | `O-04` | Falsification (#9/#11 セキュリティ不変条件) | `runAiConsultantTurn` での ①金庫ロック中（`AUTHORIZATION_DENIED`）、②クラウド AI 未承認（`AUTHORIZATION_DENIED`, `B-08` 呼出 0 回）、③クラウド AI で `pseudonymizeBeforeSend: false` 指定しても**強制 `pseudonymized: true` となり生実名が `B-08` へ一切送信されない**、④AI が原本証跡 `E-001` 更新や出典欠落 `law` ノードを提案した際に `pendingProposals` へ格納せず `toolTrace` へ `status: 'rejected'` を記録、⑤ツール呼び出しが 5 ラウンド以上連続した場合に `MAX_CONSULTANT_TOOL_ROUNDS (4)` で安全打切りし無限ループしないこと | 全 5 防御境界が 100% 機能し、原本不変・実名保護・ループ暴走抑止が担保される |

### 26.2 11 項目エッジケースチェックリスト検証（v1.2）
- [x] **#1 Null / Empty / Blank**: 空 URL・空 `keyword`・空 `messages`・空 `caseTitle`・空 `callId`・空 `reason`・空 `articleNums`+`keyword`（`D21-F06`, `D35-F01`, `D35-F04`, `B07-F03`, `B08-F04`, `O04-F08`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `maxArticles` (`0`/`21`/`1.5`), `limit` (`0`/`21`/`51`), `computePanelWidth` (`200`/`340`/`680`/`900`/`NaN`), `MAX_CONSULTANT_TOOL_ROUNDS = 4`（`D21-F06`, `D35-C07`, `D35-F04`, `B07-F03`, `O04-F09`）
- [x] **#3 フォーマット / 文字コード / 表記ゆれ**: 全角条番号 `"第６２２条の２"`, `"622-2"`, `"622の2"`, HTML エンティティ復号, 破損 JSON フォールバック（`D21-C06`, `D21-C07`, `D35-F02`）
- [x] **#4 重複 / 参照整合性**: `existingNodeIds` 不在 `NOT_FOUND`、自己ループ `fromNodeId === toNodeId`、`egovVerifiedLawIds` 重複排除（`D35-F04`, `O04-C10`）
- [x] **#5 競合 / 不変性**: `updatedHistory` の入力配列非破壊（`O04-C10`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: `completeChat` 400/422 時の 1 回限定フォールバック再送、Abort タイムアウト、`testConnection` の部分失敗レポート（`B08-C05`, `B08-F05`, `B07-F03`）
- [x] **#7 整合性破綻**: `create-law-node` 出典 4 項目欠落拒否、原本 `E-` 改変拒否（`D35-F03`, `D35-F04`, `O04-F09`）
- [x] **#8 外部サービス障害**: 401/403/404/429/500/CORS/Mixed Content/オフライン（`D35-C03`, `B07-F03`, `B08-F04`, `B08-F05`, `O04-F08`）
- [x] **#9 権限エラー**: 金庫ロック中、外部クラウド AI 未承認、クラウド強制仮名化（`O04-F08`, `O04-F09`）
- [x] **#10 大容量・コンテキスト保護**: `extractArticles` の `maxArticles` 上限（20 条）によるローカル LLM コンテキスト圧迫防止（`D21-C07`, `D21-F06`）
- [x] **#11 セキュリティ攻撃ベクトル**: SSRF メタデータ IP 遮断、`<script>` HTML タグ除去、`__proto__` 安全解析、`apiKey` 無露出、原本 `E-` 改変遮断、クラウド生実名漏洩遮断（`D21-F05`, `D35-F02`, `D35-F03`, `B08-F04`, `B08-F05`, `O04-F09`）

### 26.3 Mutation Testing 観点自己レビュー（v1.2）
- `D-21.parseKeywordSearchJson` で HTML タグ除去正規表現を無効化する変異は `D21-C06` / `D21-F05` で殺傷。
- `D-21.extractArticles` で全角→半角または `の`→`_` 変換を落とす変異は `D21-C07`（`"第６２２条の２"`）で殺傷。
- `D-35.validateToolCallAndBuildProposal` で `nodeKind === 'evidence'` 拒否や `/^E-\d+/i` 拒否を削除・緩和する変異は `D35-F03` で殺傷；`create-law-node` の出典 4 項目のうち 1 つでも任意化する変異は `D35-F04`（4 項目個別の欠落 `it.each`）で殺傷。
- `B-08.testConnection` で `zero-log-relay` 時に誤って `GET /models` を送信してしまう変異（F-04 再発）は `B08-C06`（リレー時 `GET` 呼出 0 回アサーション）で殺傷。
- `B-08.completeChat` で 400/422 フォールバック再送が無限ループしたり `nativeToolsSupported: true` のまま返す変異は `B08-C05`（呼出回数 `2`＋`nativeToolsSupported: false` 検証）で殺傷。
- `O-04.runAiConsultantTurn` でクラウド AI 時に `pseudonymizeBeforeSend: false` を通してしまう変異、または `MAX_CONSULTANT_TOOL_ROUNDS` 上限チェックを外す変異は `O04-F09` で殺傷。
- `useAiLegalSlice`（`src/store/slices/__tests__/useAiLegalSlice.test.ts`・10 件）で `update-node` の各可変エンティティ（`fact`/`claim`/`actor`/`document`/`deadline`/`agreement`/`transaction`）反映・非破壊バージョン/監査履歴・1 クリック Undo 復元、および原本証跡 `E-` 拒否ガードの欠落変異を殺傷（Phase 9 検収済）。

---

## 27. v1.3 テスト設計（`REQ-096〜100`：非ボタン視覚分離・実行前ガード・パスワード保存抑制・AI即時反映＆全セッションE2EE/ログ確認/過去ログツール/Compaction）

> **SSOT 入力**: `docs/SPECIFICATION.md`（v1.3）、`docs/interfaces/D33-workspace-flow-and-window-policy.md`（Rev.9・Phase 2 再監査 10/10 Pass）、`docs/interfaces/D35-ai-consultant-tool-engine.md`（Rev.2・Phase 2 再監査 10/10 Pass）、`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`（Rev.3・Phase 2 再監査 10/10 Pass）、`src/store/contracts.ts`。
> **対象テストファイル（Phase 5 Red で更新・追記・新規作成）**:
> - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D-33 Rev.9` 更新＆追記）
> - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（`D-35 Rev.2` 更新＆追記）
> - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`（`O-04 Rev.3` 追記）
> - `src/store/slices/__tests__/useAiLegalSlice.test.ts`（セッション移行・即時反映/失敗再送・アーカイブ/Compaction・過去ログスナップショット連携追記）
> - `src/store/slices/__tests__/useSyncSlice.test.ts`（新規：`commitActiveCase` / `commitGlobalData` 同一クロージャ2段階連続非同期コミット整合性検証）
> - `src/components/ui/__tests__/buttonGroupStyles.test.ts`（新規：`REQ-096` 非ボタン視覚分離スタイル契約検証）
> - `src/components/ui/__tests__/MaskedSecretInput.test.tsx`（新規：`REQ-098` パスワード保存提案抑制属性・ベース枠線・44px高さ・ゼロピル規律検証）

### 27.1 Stage A（Confirmation：仕様準拠の確認）＆ Stage B（Falsification：実装の破壊）マトリクス

#### 27.1.1 `D-33 Rev.9`（`WorkspaceFlowAndWindowPolicy`：非ボタン視覚分離 9 ロール ＆ 全 10 種実行前ガード）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D33-C21** | `D-33` | Confirmation | `listToolbarButtonGroups()` が全 9 種ロール（`quiet-utility` 追加）を重複なく返し、非ボタン 5 種（`nav-segment`［`underline-tab` / `underline-tab-bar` / `underline-navy`］、`filter-toggle`［`inline-filter` / `inline-filter-strip`］、`panel-toggle` / `privacy-toggle`［`toggle-switch` / `switch-or-link`］、`quiet-utility`［`ghost-link`］）はすべて `isButtonShape: false`、実行 4 種（`primary-create` / `workbench-launch` / `export-utility` / `danger-action`）のみ `isButtonShape: true`（`presentation: 'action-button'`）かつ `nav-segment` が `navy-solid` を使用しないこと | 全 9 ロールが仕様通りの `presentation` / `isButtonShape` / `containerStyle` / `visualTone` / `maxPrimaryPerBar` を返す |
| **D33-C22** | `D-33` | Confirmation | `evaluateActionPreconditions`（AI 系 4 アクション正常＋ブロック）：① `ai-consultant`（解錠＋事案あり＋LLM 登録済 → `allowed: true`；LLM 未登録 → `allowed: false`＋`remediation: settings/ai-pseudo`）、② `byo-ai-ocr`（`text-only` テキストあり / `image-only` 画像 PDF あり / `image-and-text` 双方あり → `allowed: true`；各不足条件 → `allowed: false`）、③ `canvas-ai-diff`（文書選択＋LLM あり＋指示非空 → `allowed: true`；各不足 → `allowed: false`）、④ `law-ai-insight`（LLM あり＋テキスト非空 → `allowed: true`, `notice: undefined`；LLM 未登録＋`usesLocalRuleFallback: true`＋テキスト非空 → `allowed: true` かつローカル簡易動作 `notice`＋設定 `remediation` 返却；LLM 未登録＋`usesLocalRuleFallback: false` → `allowed: false`） | 全 4 AI アクションで事前判定と修復導線（`remediation` / `notice`）が正確に返る |
| **D33-C23** | `D-33` | Confirmation | `evaluateActionPreconditions`（提出・共有・クラウド・ノード系 6 アクション正常＋ブロック）：① `scoped-share-create`（Mode C-1/C-2 認証済＋上限内 → `allowed: true`；Mode A/B で `firestore-link` → `allowed: false`, `blockedOptionIds: ['firestore-link']`；未認証で `firestore-link` → `allowed: false`, `remediation: settings/sync`；`offline-html` は Mode A でも `allowed: true`；`selected` 0 件・容量超過 → `allowed: false`）、② `mints-zip-export`（パスワード保護 PDF なし＋対象 1 件以上 → `allowed: true`；保護 PDF `['E-001', 'E-004']` → `allowed: false` かつ `reason` に `E-001`, `E-004` 明記；対象 0 件 → `allowed: false`）、③ `r2-backup-upload`（4 項目充足 → `allowed: true`；一部未入力 → `allowed: false`＋`missingFields` 正確列挙）、④ `cloud-migration`（接続 2 以上＋異種接続済 → `allowed: true`；接続 1 以下・同一指定・未接続 → `allowed: false`）、⑤ `orphan-blob-dry-run`（接続済指定 → `allowed: true`；接続 0 件・未接続指定 → `allowed: false`）、⑥ `node-connect-form`（ノード 2 以上＋異種指定 → `allowed: true`；1 件以下・空・同一ノード → `allowed: false`） | 全 6 アクションの許可・抑止・`missingFields`・`blockedOptionIds`・対象 `E-` ID 明記が仕様通り一致 |
| **D33-F11** | `D-33` | Falsification (#1/#2/#3) | `evaluateActionPreconditions` への破壊入力：非オブジェクト（`null`, プリミティブ）、未知 `action`、負数/小数/`NaN` の件数・バイト数（`draftTextLength: -1`, `instructionLength: 1.5`, `totalAttachmentBytes: -10`, `maxAttachmentBytes: 0` / `-1`, `targetEvidenceCount: NaN`, `availableNodeCount: -1`）、規定外列挙値（`sourceKind`, `deliveryMode`, `operationMode`, `attachmentSelectionKind`）、非配列または非文字列要素を含む `passwordProtectedEvidenceIds` / `connectedProviders`、および空白のみ要素配列 `['   ']` の扱い | 型・範囲違反はすべて `ok: false`, `INVALID_INPUT`（該当 `field` 付）；空白のみ `passwordProtectedEvidenceIds: ['   ']` は空扱い（保護 PDF なし判定）で誤ブロックしない |
| **D33-F12** | `D-33` | Falsification (#2 境界値) | `scoped-share-create` のちょうど上限境界（`totalAttachmentBytes === maxAttachmentBytes` → `allowed: true`、`maxAttachmentBytes + 1` → `allowed: false`）、`attachmentSelectionKind === 'none'` 時は `totalAttachmentBytes > maxAttachmentBytes` でも添付なし扱いで `allowed: true`、`cloud-migration` で `connectedProviders: ['gdrive', 'gdrive']` の重複 2 要素が実質 1 プロバイダとして `allowed: false` になること | 境界値および重複プロバイダ誤通過を 100% 防止 |

#### 27.1.2 `D-35 Rev.2`（`AiConsultantToolEngine`：過去ログ 3 ツール・セッション長目安・Compaction・ログ検索/スライス/Markdown）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D35-C08** | `D-35` | Confirmation | `listToolDefinitions()` が全 14 ツール（読取 11 種：事案 4＋e-Gov 4＋過去ログ `chat_list_sessions`/`chat_search_logs`/`chat_get_session_messages` 3、書込提案 3 種）を返却し、原本証跡改変ツールは 0 件であること | 計 14 ツール（read:11 / write-proposal:3）が欠落なく返却される |
| **D35-C09** | `D-35` | Confirmation | `validateToolCallAndBuildProposal` が新設 3 読取ツールを正規化検証する：`chat_list_sessions`（`limit` 省略→`10`, 指定 `25`→`25`）、`chat_search_logs`（`query` トリム、`sessionId` 任意トリム、`limit` 省略→`10`）、`chat_get_session_messages`（`sessionId` 任意、`offset` 省略→`0`、`limit` 省略→`20`） | 厳密型付 `ValidatedAiReadToolCall` として `ok: true` を返す |
| **D35-C10** | `D-35` | Confirmation | `buildConsultantSystemPrompt` に `handoffSummary`（非空文字列）および `sessionLengthState: 'recommend-compaction'` を渡すと、①`【前セッションからの引き継ぎ要約】` ブロック、②回答末尾で Compaction による新セッション移行を案内する指示、③過去ログツール 3 種の利用案内、④`json-fallback` 時に全 14 ツール名が埋め込まれること | 既存 3 原則を維持しつつ全追加ブロックが欠落なく埋め込まれる |
| **D35-C11** | `D-35` | Confirmation | `evaluateSessionLengthStatus` の境界値確認：①空配列（`0` 件 / `0` 字 → `normal`）、②`23` メッセージ・`11,999` 文字（`shouldRecommendCompaction: false`, `state: 'normal'`, `recommendationText: undefined`）、③ちょうど `24` メッセージ（`exceedsMessageThreshold: true`, `state: 'recommend-compaction'`, 非空 `recommendationText`）、④メッセージ 2 件でも累計 `12,000` 文字（`exceedsCharThreshold: true`, `state: 'recommend-compaction'`）、⑤`deliveryStatus: 'failed'` 発言が件数・文字数カウントから除外されること | `23/24` 件・`11,999/12,000` 字の厳密境界および失敗発言除外が仕様通り動作 |
| **D35-C12** | `D-35` | Confirmation | `buildCompactionPrompt` および `buildDeterministicCompactionSummary` が `previousHandoffSummary`・ユーザー/AI 発言・`proposalSummaries`・`egovVerifiedLawIds` を反映し、必須 5 見出し（「相談の目的」「確認済みの事実」「未確認事項・課題」「作成・更新したノード／提案」「次に確認すべき質問」）および弁護士法 72 条非弁制約を含み、決定的要約は最大 2,400 文字以内に収まり `deliveryStatus: 'failed'` 発言を除外すること | 双方とも必須 5 見出し＋非弁制約を含み、決定的要約は長文入力でも `<= 2,400` 文字・失敗発言非含有 |
| **D35-C13** | `D-35` | Confirmation | `summarizeChatSessions`（`updatedAtIso` 降順ソート・`hasHandoffSummary`・`previewText`・`limit` 適用）、`searchChatSessionLogs`（大文字小文字非区別・本文/引き継ぎ要約/提案要約横断一致・`sessionId` 絞り込み・`limit` 適用）、`sliceChatSessionMessages`（`offset`/`limit` 切り出し・`hasMore` 算出・`handoffSummary` 添付）、`formatSessionLogsAsMarkdown`（`displayMode: 'real-name'` / `'pseudonym'` 双方でメタ・引き継ぎ要約・時系列・ツール・提案・e-Gov 法令 ID・免責文言を出力） | 4 メソッドすべてが決定論的・入力非破壊で仕様通り出力される |
| **D35-F05** | `D-35` | Falsification (#1/#2/#3) | 過去ログ 3 ツールの不正引数：`chat_list_sessions` 範囲外 `limit`（`0`, `51`, `1.5`, `NaN`）、`chat_search_logs` 空/空白 `query`・範囲外 `limit`（`0`, `31`）、`chat_get_session_messages` 負数/小数 `offset`（`-1`, `0.5`）・範囲外 `limit`（`0`, `51`） | すべて `ok: false`, `INVALID_INPUT` |
| **D35-F06** | `D-35` | Falsification (#1/#2/#10) | ① `evaluateSessionLengthStatus` への非配列・`content` 非文字列要素、② `buildCompactionPrompt` / `buildDeterministicCompactionSummary` への空 `caseTitle`・空 `messages`・全件 `deliveryStatus: 'failed'` の `messages`、③ `summarizeChatSessions` 非配列・範囲外 `limit`、④ `searchChatSessionLogs` 空/空白 `query`・範囲外 `limit`、⑤ `sliceChatSessionMessages` 負数 `offset`・`offset >= totalMessages`（空配列＋`hasMore: false` の安全返却）、⑥ `formatSessionLogsAsMarkdown` 空 `caseTitle`・不正 `displayMode`（`'raw'` 等） | 不正入力はすべて `INVALID_INPUT`、`offset >= totalMessages` は例外なく `ok({ messages: [], hasMore: false })`、超長文（50,000 文字）でも `buildDeterministicCompactionSummary` は `<= 2,400` 文字へ安全収束 |

#### 27.1.3 `O-04 Rev.3`（`AiAndLegalGuidanceOrchestrator`：過去ログ振り返り 3 ツール連鎖 ＆ `compactAiConsultantSession`）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **O04-C12** | `O-04` | Confirmation | `runAiConsultantTurn` が `handoffSummary`（実名含有）および `sessionLengthState: 'recommend-compaction'` を受け取り、クラウド AI 送信時に `handoffSummary` を `D-19` 仮名化してシステムプロンプトへ注入し、Round 1 で `chat_list_sessions` / `chat_search_logs` / `chat_get_session_messages` を自動実行し、各過去ログ読取結果も `D-19` 仮名化（生実名を `B-08` へ一切送信しない）＋残存 PII 警告収集を行ったうえで最終応答を `D-19.restoreAiTokens` で復元すること | 過去ログ 3 ツールが `status: 'executed'` で完走し、`B-08` 送信ペイロードに生実名が 0 件、`handoffSummary`・`sessionLengthState` が反映される |
| **O04-C13** | `O-04` | Confirmation | `compactAiConsultantSession`（LLM 成功経路）：ローカル LLM（および承認済クラウド AI）で `D-35.buildCompactionPrompt` → `D-19` 仮名化往復 → `O-05` 進捗開始/完了 → `B-08.completeChat` → `D-19.restoreAiTokens` を実行し、`method: 'llm'`・復元済 `summary`・`pseudonymized`・`residualPiiWarnings` を返す（クラウド時は `pseudonymizeBeforeSend: false` でも強制 `pseudonymized: true`） | `ok: true`, `method: 'llm'`、クラウド時は生実名送信ゼロ・復元正確・進捗報告完了 |
| **O04-C14** | `O-04` | Confirmation | `compactAiConsultantSession`（決定的フォールバック経路）：① `profileId` 省略かつ既定プロファイル未登録、②クラウドプロファイルかつオフライン（`isOnline() === false`）、③ `B-08.completeChat` が `EXTERNAL_IO_ERROR` / `TIMEOUT` または空応答を返した場合に、例外や `Result.err` で中断せず `method: 'deterministic-fallback'`・5 見出し付 `summary`・非空 `fallbackReason` を返す | 3 パターンすべてで `ok: true`, `method: 'deterministic-fallback'` かつ必須 5 見出し完備 |
| **O04-F10** | `O-04` | Falsification (#1/#8/#9/#11) | ① `runAiConsultantTurn` で `caseReadSnapshot` に過去ログコールバック未設定時に `chat_search_logs` が呼ばれてもクラッシュせず `toolTrace` に `status: 'rejected'` を記録して継続すること、② `compactAiConsultantSession` での金庫ロック中（`AUTHORIZATION_DENIED`）・空 `caseId`/空 `sessionTitle`/空 `messages`/全件 `failed`（`INVALID_INPUT`）・事案不在/明示 `profileId` 不在（`NOT_FOUND`）・外部クラウド未承認（`AUTHORIZATION_DENIED`, `B-08` 呼出 0 回）・SSRF URL（`SSRF_BLOCKED`, `B-08` 呼出 0 回） | すべてのセキュリティ・入力境界が 100% 維持され、未承認/SSRF 時は外部呼出 0 回 |

#### 27.1.4 `useAiLegalSlice` ＆ `buttonGroupStyles`（ストアセッション管理・即時反映/再送・非ボタン視覚分離）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **SLICE-C01** | `useAiLegalSlice` | Confirmation | レガシー `aiConsultantThread`（非空）を持ち `aiConsultantSessions` 未設定の事案に対し、初回セッション解決/操作時にレガシーログを欠損なく `aiConsultantSessions[0]` へ自動移行し `activeAiConsultantSessionId` を設定すること | 既存会話履歴が 1 件も失われず `aiConsultantSessions` へ移行される |
| **SLICE-C02** | `useAiLegalSlice` | Confirmation | `sendAiConsultantMessage` 実行時、AI 応答（Promise）が未解決の段階（待機中）で既にユーザー発言が現在セッション末尾へ `deliveryStatus: 'sending'` として追記されており、AI 応答成功後に `deliveryStatus: 'sent'`＋アシスタント応答が反映されること（`REQ-099`） | AI 完了を待たずにユーザー発言がセッション状態へ即時反映される |
| **SLICE-C03** | `useAiLegalSlice` | Confirmation | 「新しい相談を開始（アーカイブ）」で現在セッションを `archived: true` で全件保持したまま新規アクティブセッションを作成し、過去セッション切替（再開）および Compaction 引き継ぎ実行で旧セッション全ログ温存＋新セッションへ `handoffSummary`・`compactedFromSessionId` が付与されること。また `caseReadSnapshot` の `listChatSessions` / `searchChatLogs` / `getChatSessionMessages` が現在＋アーカイブ全セッションを参照できること（`REQ-100`） | 全セッション非破壊アーカイブ・再開・Compaction 引き継ぎ・過去ログツール連携が完全に動作 |
| **SLICE-F01** | `useAiLegalSlice` | Falsification (#6/#8) | AI 呼び出しが `err('EXTERNAL_IO_ERROR', ...)` または例外を返した場合、ユーザー発言が消滅せず `deliveryStatus: 'failed'` および `deliveryError` 付きで残存し、再送アクションで同一発言を再試行できること；個別セッション削除のみが対象セッションを削除し、アクティブセッション削除時は安全に他セッションまたは新規空セッションへフォールバックすること | 送信失敗時の発言消失ゼロ・エラー保持・再送復旧・削除時アクティブ整合性維持 |
| **SLICE-C02-ASYNC / SLICE-F01-ASYNC / SLICE-GLOBAL-ASYNC** | `useSyncSlice` | Confirmation / Falsification | 同一クロージャから `commitActiveCase` を 2 段階連続実行した際に `casesRef.current` を同期更新して古いクロージャ上書きを防ぎ、送信中ユーザー発言＋AI応答（または `deliveryStatus: 'failed'`）および連続 `commitGlobalData` 更新が消失しないこと（`REQ-099`・`REQ-100`） | 2段階連続コミット後も全発言・リビジョン・共通マスタ更新が欠落なく保持される |
| **UI-C01** | `buttonGroupStyles` | Confirmation | `navSegmentTrack` / `navSegmentItem` が角丸ボタン枠・`bg-[#1E3A5F]` 濃紺塗りを含まず下線タブ文法（`border-b-2`）を用いること、`filterStrip` / `filterToggleItem` がボタン枠を持たないインライン条件文法であること、`primaryCreate` のみが濃紺ソリッドボタンであること、および全スタイル文字列に禁止クラス `rounded-full` / `border-l-4` が含まれないこと（`REQ-096`） | メニュー・フィルタと実行ボタンの CSS クラス構造が明確に分離されゼロピル規律 100% 遵守 |
| **UI-C02 / UI-F02** | `MaskedSecretInput` | Confirmation / Falsification | `type="text"`・`[-webkit-text-security:disc]`・`autoComplete="off"`・`data-1p-ignore`/`data-lpignore`/`data-bwignore`、およびベース枠線・`rounded-lg`・`px-3`・`min-h-[44px]`・表示切替ボタン `type="button"`・ゼロピル規律を満たすこと（`REQ-098`） | ブラウザのパスワード保存提案を抑止しつつ全画面で均一な44px入力欄として描画される |

### 27.2 11 項目エッジケースチェックリスト検証（v1.3）
- [x] **#1 Null / Empty / Blank**: 空 `query`・空 `caseTitle`・空 `sessionTitle`・空 `messages`・空白のみ `passwordProtectedEvidenceIds`・未入力 R2 4 項目（`D33-F11`, `D35-F05`, `D35-F06`, `O04-F10`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `23/24` メッセージ、`11,999/12,000` 文字、`totalAttachmentBytes === maxAttachmentBytes` / `+1`、`limit`/`offset` 境界、`offset >= totalMessages`（`D33-F12`, `D35-C11`, `D35-F05`, `D35-F06`）
- [x] **#3 フォーマット / 文字コード / 表記ゆれ**: `searchChatSessionLogs` 大文字小文字非区別・日本語部分一致、`displayMode` 規定外値（`D35-C13`, `D35-F06`）
- [x] **#4 重複 / 参照整合性**: `cloud-migration` の重複 `connectedProviders`、`node-connect-form` 同一ノード接続、`mints-zip-export` パスワード保護 PDF 複数 ID（`D33-C23`, `D33-F12`）
- [x] **#5 競合 / 不変性**: 入力配列非破壊、送信中の即時ユーザー発言反映後の状態更新・連続非同期コミット整合性（`SLICE-C02`, `SLICE-C02-ASYNC`, `D35-C13`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: 送信失敗時の `deliveryStatus: 'failed'` 保持＆再送、Compaction LLM タイムアウト時の決定的フォールバック（`SLICE-F01`, `SLICE-F01-ASYNC`, `O04-C14`）
- [x] **#7 整合性破綻**: レガシー `aiConsultantThread` 無欠損移行、アーカイブ時のログ非消失、アクティブセッション削除時のフォールバック（`SLICE-C01`, `SLICE-C03`, `SLICE-F01`）
- [x] **#8 外部サービス障害**: オフライン時・LLM 障害時の Compaction 決定的フォールバック、過去ログコールバック未提供時の安全な `rejected` 記録（`O04-C14`, `O04-F10`）
- [x] **#9 権限エラー**: 金庫ロック中、外部クラウド未承認時の `compactAiConsultantSession` ブロック、Mode A/B・未認証時の `firestore-link` 実行前ガード（`D33-C23`, `O04-F10`）
- [x] **#10 大容量・コンテキスト保護**: 50,000 文字超セッションでの `buildDeterministicCompactionSummary` の `<= 2,400` 文字上限、セッション長しきい値検知（`D35-C11`, `D35-F06`）
- [x] **#11 セキュリティ攻撃ベクトル**: クラウド AI での `handoffSummary`・過去ログ 3 ツール結果・Compaction プロンプトすべての強制 `D-19` 仮名化＆残存 PII 収集、SSRF 遮断、非ボタン/ゼロピル不変条件（`O04-C12`, `O04-C13`, `O04-F10`, `UI-C01`, `UI-C02`）

### 27.3 Mutation Testing 観点自己レビュー（v1.3）
- `D-33.listToolbarButtonGroups` で `nav-segment` に誤って `isButtonShape: true` や `navy-solid` を戻す変異は `D33-C21` と `UI-C01` で確実に殺傷。
- `D-33.evaluateActionPreconditions` で `totalAttachmentBytes > maxAttachmentBytes` を `>=` にする変異、または `cloud-migration` で重複プロバイダを `Set` せず件数判定する変異は `D33-F12` で殺傷。
- `D-35.evaluateSessionLengthStatus` で `>= 24` を `> 24` にする変異、または `deliveryStatus === 'failed'` の除外を落とす変異は `D35-C11` で殺傷。
- `O-04.runAiConsultantTurn` で過去ログ 3 ツール結果または `handoffSummary` への `D-19` 仮名化適用を忘れる変異は `O04-C12`（`B-08` 送信メッセージに実名が一切含まれないアサーション）で殺傷。
- `O-04.compactAiConsultantSession` で未承認クラウド AI 時に誤って `deterministic-fallback` へ握りつぶす／または外部送信してしまう変異は `O04-F10` で殺傷；逆に LLM 障害時に `err` のまま失敗させる変異は `O04-C14` で殺傷。
- `useSyncSlice` / `useAiLegalSlice` で AI 応答完了までユーザー発言の追記を遅延させる変異または古いクロージャで上書きする変異（`REQ-099` 退行）は `SLICE-C02` および `SLICE-C02-ASYNC` / `SLICE-F01-ASYNC` で殺傷。

### 27.4 Phase 5〜9 実装・検収チェックリスト（`REQ-096〜100` 検収済）
- **Domain / Orchestrator**: `D-33`（`src/domain/config/workspaceFlowAndWindowPolicy.ts`）、`D-35`（`src/domain/ai/aiConsultantToolEngine.ts`）、`O-04`（`src/orchestrators/aiAndLegalGuidanceOrchestrator.ts`）。
- **Store**: `src/store/slices/useSyncSlice.ts`（`casesRef.current`/`globalDataRef.current`同期コミット）、`src/store/slices/useAiLegalSlice.ts` ＆ `src/store/vaultStore.tsx`（セッション移行・即時反映/再送・アーカイブ/切替/削除/Compaction・過去ログ 3 ツールスナップショット接続）。
- **UI Components（`REQ-096`〜`REQ-100`）**:
  - `src/components/ui/buttonGroupStyles.ts` ＆ 全ビュー 14 箇所の `role="tablist"`（`AppShell.tsx`, `NodeGraphView.tsx`, `OutputAndShareView.tsx`, `LibrarySettingsGuideView.tsx`, `PaymentsLedgerView.tsx`, `AiAndLawView.tsx`, `EvidenceWorkspaceView.tsx`, `TimelinePersonOrgView.tsx`, `HelpPage.tsx`, `BuiltInUserGuide.tsx`, `LandingPage.tsx`）の非ボタン視覚分離適用（`nav-segment` 下線タブ、`filter-toggle` インライン条件ストリップ、`panel-toggle`/`privacy-toggle` 非ピル矩形スイッチまたは枠なしリンク）。
  - `src/components/ui/MaskedSecretInput.tsx`（新規：`type="text"` + `[-webkit-text-security:disc]` + 表示切替 + `autoComplete="off"` + `data-1p-ignore`/`data-lpignore`/`data-bwignore` + ベース枠線・44px高さ、ネイティブ `<form onSubmit>` 回避）を BYO-AI API キー・Google Drive/Dropbox トークン・R2 Secret Access Key・限定共有パスコードへ適用（金庫マスターパスフレーズ画面は除外）。
  - 全 8 箇所（`D-33.evaluateActionPreconditions` 10 アクション）の実行前ガード表示＋操作抑止（`AiConsultantPanel`, `EvidenceWorkspaceView`, `AiAndLawView`, `OutputAndShareView`, `LibrarySettingsGuideView`, `ModelessWindowForms`）。
  - `src/components/AiConsultantPanel.tsx`（送信時即時クリア＋`requestAnimationFrame` 後 AI 実行、失敗発言の再送/入力復元、セッション長超過バナー＋Compaction ボタン、クラウド送信同意シート連携、ライブ仮名 `maskText` 保護）。
  - `src/components/AiConsultantLogViewer.tsx`（新規：全セッション一覧・横断検索・役割/提案フィルタ・ツールトレース/提案/e-Gov 法令閲覧・パネル再開・ライブ仮名表示＆Markdown 出力・確認経由の個別セッション削除）。

---

## 28. v1.4 テスト設計（`REQ-101` 全国裁判所プリセット完全網羅 705 庁・`REQ-102` e内容証明完全独立＆OOXML `.docx` 直接生成・`REQ-103` AI 読み書き権限 2 段階安全策拡大）

> **SSOT 基準**: `docs/SPECIFICATION.md`（v1.4）・`docs/interfaces/D22-dispute-procedure-guide-engine.md`（Rev.2）・`docs/interfaces/D24-certified-mail-formatter.md`（Rev.2）・`docs/interfaces/B15-e-certified-mail-docx-adapter.md`（Rev.1）・`docs/interfaces/D33-workspace-flow-and-window-policy.md`（Rev.10）・`docs/interfaces/D35-ai-consultant-tool-engine.md`（Rev.3）・`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`（Rev.4）・`docs/interfaces/O06-submission-and-share-orchestrator.md`（Rev.2）・`src/store/contracts.ts`（Phase 2 再監査 10/10 Pass 確定版）。

### 28.1 Stage A（Confirmation：契約充足・正常系・境界値）＆ Stage B（Falsification：反証・異常系・セキュリティ攻撃ベクトル）マトリクス

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`D22-C04`** | `D-22 Rev.2` (`src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts`) | Confirmation | **全国裁判所プリセット法定総数＆重複ゼロ検証（`REQ-101`）**: `listAllCourtPresets()` が **ちょうど 705 件** を返却し、`summary` = **438**、`district-main` = **50**（北海道 4 庁〔札幌・函館・旭川・釧路〕＋ 46 都府県）、`district-branch` = **203**、`high` = **14**（本庁 8 庁〔札幌・仙台・東京・名古屋・大阪・広島・高松・福岡〕＋ 支部 6 庁〔秋田・金沢・松江・岡山・宮崎・那覇〕）であることを厳密検証。全件で `id` 重複ゼロ・`name` 重複ゼロ・`prefecture` が 47 都道府県（JIS X 0401 順）を全網羅・`highCourtRegion` が 8 高裁管区のみ・各件に `name` / `prefecture` / `cityHint` / `officialLookupUrl`（`https://www.courts.go.jp/` 始点）/ `estimatedStampHint` / `kind` が非空文字列で存在することを確認。さらに 47 都道府県別の簡易裁判所・地裁本庁・地裁支部・高裁件数クロスチェック（例：北海道 33 簡裁・4 本庁・12 支部・1 高裁、東京都 23 簡裁・1 本庁・1 支部・1 高裁、大阪府 14 簡裁・1 本庁・2 支部・1 高裁、沖縄県 6 簡裁・1 本庁・4 支部・1 高裁支部〔那覇〕、総和 438 / 50 / 203 / 14）を実施し、漏れ・誤分類・重複をゼロ化する。 |
| **`D22-C05`** | `D-22 Rev.2` | Confirmation | **後方互換 `listSummaryCourtPresets` ＆ `searchSummaryCourts`**: `listSummaryCourtPresets()` が全 438 件の簡易裁判所のみを返し、`searchSummaryCourts('')` が 438 件、`searchSummaryCourts('東京')` が東京簡裁等を含む簡易裁判所のみを返すこと。`listCourtPrefectures()` が JIS X 0401 順のちょうど 47 都道府県を返すこと。 |
| **`D22-C06`** | `D-22 Rev.2` | Confirmation | **種別・都道府県・NFKC クエリ絞り込み（`searchCourts`）**: `{ kind: 'high' }` が 14 件、`{ kind: 'district-main', prefecture: '北海道' }` が 4 件、`{ prefecture: '沖縄県' }` が簡易 6 + 本庁 1 + 支部 4 + 高裁支部 1 = 12 件を返すこと。全角英数・大文字小文字・前後空白・複合スペース区切り（例：`'　東京　地方　'` / `'札幌　支部'`）で NFKC 正規化検索が一貫動作すること。 |
| **`D22-C07`** | `D-22 Rev.2` | Confirmation | **プリセット選択・手入力解決（`resolveSummaryCourtSelection`）**: 簡易・地裁本庁・地裁支部・高裁それぞれのプリセット `courtId` を渡すと `mode: 'preset'`・対応する `courtKind`・正式名称・`prefecture`・`officialLookupUrl` が解決されること。`mode: 'manual'` かつ有効 `customName`（前後空白トリム）で `courtId: null`・`courtKind` 保持（未指定時は `'summary'` フォールバック）で成功すること。 |
| **`D22-F04`** | `D-22 Rev.2` | Falsification | **未知種別・未存在 ID・空手入力・不正入力の反証**: `searchCourts({ kind: 'unknown' as never })` が例外を投げず空配列 `[]` を返すこと。`resolveSummaryCourtSelection` へ存在しない `courtId`・空 `customName`・`null`/`undefined` を渡した際に `Result` エラー（`INVALID_INPUT` / `NOT_FOUND`）を返し例外を送出しないこと。返却配列を変更しても内部カタログが不変（防御的コピー）であることを検証。 |
| **`D24-C04`** | `D-24 Rev.2` (`src/domain/output/__tests__/certifiedMailFormatter.test.ts`) | Confirmation | **e内容証明デフォルト設定＆正常フォーマット（`REQ-102`）**: `getDefaultECertifiedMailSettings('portrait-horizontal')` が A4 縦・横書き・`10.5pt`・上下左右余白（左/上/右 `20mm` かつ印字帯 `bottom: 75mm` など公式最小値 `15mm`/`70mm` 以上）を返し、`'landscape-vertical'` が A4 横・縦書き・`10.5pt`・右余白 `>= 70mm` 等を返すこと。`formatECertifiedMail` が必須項目すべて充足・1〜5 枚以内の入力に対し `compliant: true`、`issues: []`、決定的な `charsPerLine` / `linesPerPage` / `estimatedPages`（`1 <= estimatedPages <= 5`）、ページ分割済み `pages[]` を返却すること。 |
| **`D24-C05`** | `D-24 Rev.2` | Confirmation | **書面内容証明（`20字×26行`）非退行＆完全独立性検証**: 既存の `formatCertifiedMail`（書面 20 字×26 行・10 枚上限等）が v1.4 改修前後で 100% 同一出力を返すこと。`formatECertifiedMail` は書面用の 20 字×26 行制限を強制せず、A4 印刷可能領域と `fontSizePt` に基づく決定的な組版式で計算し、ちょうど 5 枚で `compliant: true`（境界値合格）となること。 |
| **`D24-F04`** | `D-24 Rev.2` | Falsification | **日本郵便 e内容証明公式制約 7 種すべての準拠違反検出**: 以下の各違反入力に対して `ok: true` かつ `compliant: false` と厳密な `issue.code` を返すことを全件検証：①`FONT_SIZE_OUT_OF_RANGE`（`10.4pt`・`145.1pt` で違反、`10.5pt`・`145pt` で合格）、②`MARGIN_TOO_NARROW`（通常余白 `0mm`・`14.9mm` で違反、`15mm` で合格）、③`STAMP_MARGIN_TOO_NARROW`（縦横書きの `bottom` または横縦書きの `right` が `69.9mm` で違反、`70mm` で合格）、④`PAGE_LIMIT_EXCEEDED`（本文長過多で `estimatedPages === 6` 以上）、⑤`MISSING_REQUIRED_PARTY_FIELD`（差出人氏名・差出人住所・受取人氏名・受取人住所・表題・本文のいずれか欠落または空白のみ）、⑥`DISALLOWED_CHARACTER`（絵文字・制御文字・JIS 非対応サロゲートペア混入）、⑦`FORBIDDEN_EMBEDDED_STRUCTURE`（Markdown 表・HTML `<img`/`<table`/`<svg` タグ・データ URI 等）。 |
| **`D24-F05`** | `D-24 Rev.2` | Falsification | **構造不正入力（`INVALID_INPUT`）の境界反証**: `draft === null`、`settings === null`、`documentDateText` が非文字列（数値/オブジェクト等）、負の余白（`-1mm`）、`NaN`/`Infinity` の `fontSizePt` や余白、印刷可能領域が `<= 0`（例：`top + bottom >= 297` や `left + right >= 210`）の入力に対し、`Result` の `err('INVALID_INPUT')` を返し例外を投げないこと。 |
| **`B15-C01`** | `B-15 Rev.1` (`src/adapters/export/__tests__/b15ECertifiedMailDocxAdapter.test.ts`) | Confirmation | **OOXML `.docx` 生成（A4 縦・横書き ＆ A4 横・縦書き）**: 準拠済み `ECertifiedMailPlan`（`compliant: true`）を `buildECertifiedMailDocx` へ渡し、`bytes` が ZIP マジックバイト `PK\x03\x04` で始まり、解凍すると最小 5 ファイル（`[Content_Types].xml`, `_rels/.rels`, `word/document.xml`, `word/styles.xml`, `word/settings.xml`）すべてを含むこと。`mimeType` が OOXML 正式 MIME、`fileName` が `.docx` 末尾。A4 縦・横書きでは `w:pgSz w:w="11906" w:h="16838"`・`w:pgMar` twips・`w:sz` half-points（`10.5pt → 21`）が正確に出力され、A4 横・縦書きでは `w:orient="landscape"`（`w:w="16838" w:h="11906"`）と `<w:textDirection w:val="tbRl"/>` が出力されること。 |
| **`B15-C02`** | `B-15 Rev.1` | Confirmation | **図表・画像ゼロ＆XML エスケープ＆ファイル名サニタイズ**: 生成された `word/document.xml` に `<w:drawing` / `<w:pict` / `<w:tbl` / `<v:shape` が一切含まれないこと。本文・表題・当事者氏名に `& < > " '` が含まれる場合に正しく XML エンティティ（`&amp;` 等）へエスケープされ、XML パース破壊が起きないこと。`fileNameBase` に `../../evil\\name:*.docx` を渡してもディレクトリトラバーサル・禁則文字が除去された安全な `.docx` ファイル名になること。 |
| **`B15-F01`** | `B-15 Rev.1` | Falsification | **非準拠計画の防御的拒否（`INVARIANT_VIOLATION`）**: `plan.compliant === false` または `plan.estimatedPages > 5`（改ざんされた `plan` を含む）を渡した場合、OOXML バイト列を一切生成せず `err('INVARIANT_VIOLATION')` を返すこと。 |
| **`B15-F02`** | `B-15 Rev.1` | Falsification | **構造不正入力（`INVALID_INPUT`）の拒否**: `plan === null`、空 `pages` 配列、不正な `fontSizePt`（`<= 0` / `NaN`）、負の余白（`< 0`）を渡した場合、`err('INVALID_INPUT')` を返し例外を投げないこと。 |
| **`D33-C24`** | `D-33 Rev.10` (`src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | **`output` ワークスペース 5 サブビュー＆ `e-certified` 独立検証**: `listWorkspaceSubViews('output')` がちょうど 5 件を返し、`e-certified`（`label: 'e内容証明'`、`shortcutHint` あり、`aiCapabilityPolicy: 'never'`）が `certified-mail`（書面内容証明郵便）と完全に独立したサブビューとして登録されていること。既存の 4 サブビュー（`pdf-report`, `certified-mail`, `court-guide`, `share-export`）の ID・順序・表示ラベルが破壊されていないこと。 |
| **`D35-C14`** | `D-35 Rev.3` (`src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`) | Confirmation | **21 ツール完全定義＆2段階 `safetyTier` 分離（`REQ-103`）**: `listAiConsultantTools()` が **ちょうど 21 ツール**（`read`: 13 種 + `write-proposal`: 8 種）を返すこと。`getToolSafetyTier` が既存グラフ系 3 提案（`propose_create_event`, `propose_update_event`, `propose_create_relation`）には `'standard-graph'` を返し、v1.4 新設 5 提案（`propose_update_case_meta`, `propose_select_court`, `propose_draft_certified_mail`, `propose_upsert_pseudonym_rule`, `propose_update_evidence_presentation_meta`）には **すべて `'explicit-approval-required'`** を返すこと。`AI_FORBIDDEN_SECURITY_DOMAINS`（6 ドメイン）がいかなるツール名・スキーマにも公開されていないこと。 |
| **`D35-C15`** | `D-35 Rev.3` | Confirmation | **新設 Read 2 ツールの検証**: `case_get_submission_and_settings` が引数 `{}` で有効検証を通過すること。`court_search_presets` が `{ query, kind, prefecture, limit }` の正規化を行い、上限超過の `limit`（例：`500`）を安全上限内へクランプして検証通過すること。 |
| **`D35-C16`** | `D-35 Rev.3` | Confirmation | **新設 Write 提案 3 種（事案メタ・裁判所・書面/e内容証明）の検証＆正規化**: ①`propose_update_case_meta`（`title`/`summary`/`jurisdiction`/`caseType`/`stance` の前後空白トリム＆部分更新パッチ）、②`propose_select_court`（`mode: 'preset'` での `D-22` 705 庁実在検証パススルー、`mode: 'manual'` での手入力確定）、③`propose_draft_certified_mail` が `channel: 'paper'` → `kind: 'draft-paper-certified-mail'`、`channel: 'e-certified'` → `kind: 'draft-e-certified-mail'` へ厳密に振り分け、さらに `D-24` 検証結果（準拠状態・推定枚数・警告）を付帯して返すこと。 |
| **`D35-C17`** | `D-35 Rev.3` | Confirmation | **新設 Write 提案 2 種（仮名ルール・証跡整理メタ）の検証**: ①`propose_upsert_pseudonym_rule` が `realName` と `pseudonym` のトリム・非空検証＋既存ルール上書き/新規追加提案を生成すること。②`propose_update_evidence_presentation_meta` が実在する `evidenceId` に対し非破壊 3 項目（`title`, `groupKey`, `branchIndex`）のみのパッチ提案を生成し、原本不変注記を保持すること。 |
| **`D35-F07`** | `D-35 Rev.3` | Falsification | **禁止 6 セキュリティ領域のハードブロック（`INVARIANT_VIOLATION`）**: 禁止 6 領域（BYO-AI プロバイダ/API キー、金庫パスフレーズ/復号鍵/暗号設定、クラウド同期/移行・Firebase ルール、原本 `E-*` ファイル/ハッシュ/赤塗り、ゴミ箱完全削除、限定共有リンク発行/失効/パスコード）を想起・直接指定するツール名（例：`update_ai_provider`, `read_api_key`, `change_vault_passphrase`, `delete_trash_permanently`, `create_share_link`, `modify_evidence_hash`, `cloud_sync_config` 等）を `validateAndBuildToolCall` へ渡すと、全件 `INVARIANT_VIOLATION` で厳格拒否されること。 |
| **`D35-F08`** | `D-35 Rev.3` | Falsification | **証跡原本 16 禁止キー・不正裁判所 ID・空パッチ・`realName === pseudonym` の反証**: ①`propose_update_evidence_presentation_meta` に 16 禁止キー（`id`, `evidenceNumber`, `sha256`, `sha512`, `byteLength`, `mimeType`, `originalFileName`, `blobRef`, `encryptedBlob`, `createdAt`, `recordedAt`, `redactionBoxes`, `ocrText`, `deletedAt`, `fileBytes`, `hash`）のいずれかが 1 つでも含まれた場合、即座に `INVARIANT_VIOLATION` で拒否されること。②`propose_select_court` に存在しない `courtId` を渡すと `INVALID_INPUT`/`NOT_FOUND` で拒否されること。③`propose_update_case_meta` に変更項目 0 件の空パッチを渡すと拒否されること。④`propose_upsert_pseudonym_rule` に `realName === pseudonym`（実名そのままの仮名化）や空文字を渡すと拒否されること。 |
| **`O04-C15`** | `O-04 Rev.4` (`src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **`case_get_submission_and_settings` の強制 `D-19` 仮名化＆ `court_search_presets` 接続**: クラウド AI 実行中にモデルが `case_get_submission_and_settings` を呼び出した際、返却される差出人/受取人氏名・住所・事案要約・仮名辞書ルール内の実名が `D-19` で漏れなく仮名トークンへ置換され、`B-08` 送信メッセージに実名および API キー/クラウドトークン等の機密文字列が **1 バイトも含まれない** こと。また `court_search_presets` 呼び出し時に注入された `D-22` 705 庁カタログから正確に検索結果を返すこと。 |
| **`O04-C16`** | `O-04 Rev.4` | Confirmation | **全 10 種提案の `D-19` トークン復元＋復元後 `D-24` 再計算**: クラウド AI が仮名トークン（例：`[当事者A]` 等）入りで `propose_update_case_meta` / `propose_select_court` / `propose_draft_certified_mail`（書面 & e内容証明両方）/ `propose_upsert_pseudonym_rule` / `propose_update_evidence_presentation_meta` を生成した際、`O-04` が `restoreAiTokens` で全テキストフィールドを実名へ安全復元し、さらに内容証明・e内容証明提案については **復元後の実名文字数で `D-24` 検証を再計算** して正確な `estimatedPages` / `compliant` / `issues` を返却すること。 |
| **`O04-F11`** | `O-04 Rev.4` | Falsification | **禁止領域ツール要求・不正証拠キー攻撃の安全遮断＆トレース記録**: LLM がレスポンス内で禁止セキュリティ領域ツール（例：`update_ai_provider` / `delete_trash_permanently`）や `sha256` 書き換えを含む `propose_update_evidence_presentation_meta` を要求した場合、`O-04` が副作用ゼロで即座に遮断し、`status: 'rejected'` のツール実行トレースを残して会話を安全継続すること。 |
| **`O06-C06`** | `O-06 Rev.2` (`src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts`) | Confirmation | **`exportECertifiedMailDocx` の実名/仮名両モード完全動作＋`O-05` 進捗管理**: ①`displayMode: 'real'` で `D-24` 検証 → `B-15` `.docx` 生成が成功し、`O-05` の `startTask` → `finishTask` が記録され、有効 ZIP バイト列が返ること。②`displayMode: 'pseudonym'` で `D-19` による強制仮名化が本文・表題・差出人/受取人氏名住所へ適用されたうえで `D-24` 検証＆ `B-15` `.docx` 生成が行われ、出力 `.docx` 内の `word/document.xml` に実名（`山田太郎` 等）が **一切含まれない（ゼロリーク）** こと。 |
| **`O06-F05`** | `O-06 Rev.2` | Falsification | **`exportECertifiedMailDocx` の異常系・不変条件ガード**: ①`D-24` が非準拠（例：6 枚超過・余白 10mm・絵文字混入）と判定した場合、`B-15` を **一度も呼ばず** `err('INVARIANT_VIOLATION')` を返し、`O-05.failTask` を記録すること。②金庫ロック中（`S-01` 未解除）は `err('AUTHORIZATION_DENIED')` を返すこと。③不正 `displayMode` または欠損 `draft` で `err('INVALID_INPUT')` を返すこと。 |
| **`SLICE-C04`** | `useAiLegalSlice` (`src/store/slices/__tests__/useAiLegalSlice.test.ts`) | Confirmation | **2段階安全策：ヘッダー自動反映 ON でも `explicit-approval-required` 5 種は絶対に自動適用されない**: `autoApply` を有効化した状態でターンを実行し、`standard-graph`（出来事作成等）のみ自動反映される一方、`explicit-approval-required` の 5 種（事案メタ・裁判所・書面/e内容証明・仮名ルール・証跡整理メタ）は **必ず `status: 'pending'` のまま保留** され、ストア状態が 1 ビットも変わらないことを厳密検証。 |
| **`SLICE-C05`** | `useAiLegalSlice` | Confirmation | **明示承認適用 ＆ Discriminated Union スナップショットによる 1 クリック Undo（全 6 ペイロード網羅）**: `applyAiConsultantProposal` → `undoAiConsultantProposal` を以下 6 パターンすべてで実行し、適用で狙い通り更新され、1 クリック Undo で **適用前の厳密スナップショットへ完全復元** されることを検証：①`update-case-meta`、②`select-court`（705 庁プリセット & 手入力）、③`draft-paper-certified-mail`（`certifiedMailDraft` のみ更新し `eCertifiedMailDraft` 非破壊）、④`draft-e-certified-mail`（`eCertifiedMailDraft` のみ更新し `certifiedMailDraft` 非破壊）、⑤`upsert-pseudonym-rule`（新規追加の削除復元＆既存ルール上書きの旧値復元）、⑥`update-evidence-presentation-meta`（`title`/`groupKey`/`branchIndex` のみ更新＆復元、原本 `sha256`/`sha512`/`byteLength`/`evidenceNumber`/`blobRef` が前後で完全不変）。 |
| **`SLICE-C06`** | `useAiLegalSlice` | Confirmation | **書面内容証明 ⇄ e内容証明の下書き完全分離 ＆ 読取スナップショット非機密保証**: `CaseRecord.certifiedMailDraft` と `CaseRecord.eCertifiedMailDraft` が独立して永続・更新でき、相互上書きしないこと。`getSubmissionAndSettings` スナップショットが裁判所・書面下書き・e内容証明下書き・仮名辞書・事案メタのみを返し、BYO-AI API キー・クラウド認証トークン・共有パスコード・金庫鍵を一切含まないこと。 |
| **`RUNTIME-C02`** | `VaultOrchestratorRuntime` (`src/store/runtime/__tests__/vaultOrchestratorRuntime.test.ts`) | Confirmation | **ランタイム結線検証（`B-15` → `O-06`、`D-24` → `O-04`、`D-22` 705 庁）**: `createVaultOrchestratorRuntime` が `B-15`（`ECertifiedMailDocxAdapter`）を `O-06` へ、`D-24`（`CertifiedMailFormatter`）および `D-22` を `O-04` へ正しく注入しており、ランタイム経由で `exportECertifiedMailDocx` および `court_search_presets` がエラーなく起動できること。 |

### 28.2 11項目エッジケースチェックリスト（v1.4）
- [x] **#1 境界値（0 / 最小 / 最大 / ±1）**: 705 庁厳密総数（438 / 50 / 203 / 14）、フォント `10.4 / 10.5 / 145 / 145.1pt`、通常余白 `0 / 14.9 / 15mm`、印字帯余白 `69.9 / 70mm`、ページ数 `5 / 6` 枚境界（`D22-C04`, `D24-C05`, `D24-F04`）
- [x] **#2 空・欠落・`null`/`undefined`**: 空クエリ・空手入力・差出人/受取人/表題/本文欠落・空パッチ・空 `pages`（`D22-F04`, `D24-F04`, `D24-F05`, `B15-F02`, `D35-F08`）
- [x] **#3 型・フォーマット不正**: 非文字列 `documentDateText`・`NaN`/`Infinity` 余白・負の余白・印刷可能領域 `<= 0`・未知 `courtKind`・不正 `displayMode`（`D22-F04`, `D24-F05`, `B15-F02`, `O06-F05`）
- [x] **#4 文字コード・日本語・特殊文字**: NFKC 全角/半角/空白正規化、JIS 非対応絵文字/制御文字検出、XML 5 特殊文字（`& < > " '`）エスケープ、ファイル名トラバーサル文字除去（`D22-C06`, `D24-F04`, `B15-C02`）
- [x] **#5 競合 / 不変性**: 705 庁カタログの防御的コピー、`certifiedMailDraft` と `eCertifiedMailDraft` の完全分離、原本 `E-*` の 16 フィールド絶対不変、1 クリック Undo による厳密スナップショット復元（`D22-F04`, `SLICE-C05`, `SLICE-C06`）
- [x] **#6 リトライ / 部分失敗**: 非準拠 e内容証明時の `B-15` 未呼出＋`O-05.failTask` 記録、禁止ツール要求時の `rejected` トレース記録と会話安全継続（`O06-F05`, `O04-F11`）
- [x] **#7 整合性破綻**: 仮名トークン復元後の文字数増減に伴う `D-24` 再計算（仮名時は 5 枚以内でも実名復元後に 6 枚超過となるケースの正確な再検知）（`O04-C16`）
- [x] **#8 外部依存分離**: `B-15` の純粋ブラウザ内 OOXML ZIP 生成（外部ネットワーク・Node `fs` 依存ゼロ）、`D-22` の完全ローカル 705 庁静的データ（`D22-C04`, `B15-C01`）
- [x] **#9 権限・承認境界**: 金庫ロック時の `exportECertifiedMailDocx` 拒否、`autoApply: true` 下での `explicit-approval-required` 5 種の絶対非自動適用（`O06-F05`, `SLICE-C04`）
- [x] **#10 大容量・上限ガード**: `court_search_presets` の `limit` 上限クランプ、e内容証明 5 枚超の長文に対する確実な `PAGE_LIMIT_EXCEEDED` 判定（`D35-C15`, `D24-F04`）
- [x] **#11 セキュリティ攻撃ベクトル**: 禁止 6 セキュリティ領域のハードブロック、原本 `E-*` 16 禁止キーのハードブロック、`case_get_submission_and_settings` クラウド送信時 `D-19` 仮名化＆機密ゼロ露出、`exportECertifiedMailDocx` 仮名モードでの実名ゼロリーク、XML 埋め込みタグ禁止（`D35-F07`, `D35-F08`, `O04-C15`, `O06-C06`, `B15-C02`）

### 28.3 Mutation Testing 観点自己レビュー（v1.4）
- `D-22` で簡易裁判所や地裁支部を 1 庁でも抜かす・重複させる・都道府県を取り違える変異は、`D22-C04` の法定総数（438 / 50 / 203 / 14 = 705）・重複ゼロ・47 都道府県別内訳クロスチェックで確実に殺傷。
- `D-24` で `fontSizePt < 10.5` を `<= 10.5` にする変異、`stampMargin < 70` を `< 15` と取り違える変異、`estimatedPages > 5` を `> 10`（書面用のまま）にする変異は、`D24-C05` と `D24-F04` で殺傷。
- `B-15` で `!plan.compliant` チェックを省く変異や `<w:textDirection w:val="tbRl"/>` を縦書きで落とす変異、XML エスケープを省く変異は、`B15-C01`, `B15-C02`, `B15-F01` で殺傷。
- `D-35` で新設 5 提案のいずれかを `'standard-graph'` に誤分類する変異、または 16 禁止証跡キーや 6 禁止セキュリティ領域の判定を緩める変異は、`D35-C14`, `D35-F07`, `D35-F08`, `SLICE-C04` で殺傷。
- `O-04` で `case_get_submission_and_settings` の `D-19` 仮名化を忘れる変異、または `restoreAiTokens` 後に `D-24` 再計算を忘れる変異は、`O04-C15` と `O04-C16` で殺傷。
- `O-06` で `displayMode === 'pseudonym'` のまま未仮名化下書きを `B-15` へ渡す変異や、非準拠時に `B-15` を呼んでしまう変異は、`O06-C06` と `O06-F05` で殺傷。

### 28.4 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-101`〜`REQ-103`）
- **新規・更新テストファイル（Phase 5 Red → Phase 6 Green）**:
  - `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts`（`D-22 Rev.2`）
  - `src/domain/output/__tests__/certifiedMailFormatter.test.ts`（`D-24 Rev.2`）
  - `src/adapters/export/__tests__/b15ECertifiedMailDocxAdapter.test.ts`（新規 `B-15 Rev.1`）
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D-33 Rev.10`）
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（`D-35 Rev.3`）
  - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`（`O-04 Rev.4`）
  - `src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts`（`O-06 Rev.2`）
  - `src/store/slices/__tests__/useAiLegalSlice.test.ts`（`useAiLegalSlice`）
  - `src/store/runtime/__tests__/vaultOrchestratorRuntime.test.ts`（`VaultOrchestratorRuntime`）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor）**:
  - **Domain**: `src/domain/legal/japanCourtsCatalog.ts`（新規・全 705 庁公式静的データ）、`src/domain/legal/disputeProcedureGuideEngine.ts`（`D-22 Rev.2`）、`src/domain/output/certifiedMailFormatter.ts`（`D-24 Rev.2`）、`src/domain/config/workspaceFlowAndWindowPolicy.ts`（`D-33 Rev.10`）、`src/domain/ai/aiConsultantToolEngine.ts`（`D-35 Rev.3`）
  - **Adapter**: `src/adapters/export/eCertifiedMailDocxAdapter.ts`（新規 `B-15 Rev.1`）
  - **Orchestrator**: `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts`（`O-04 Rev.4`）、`src/orchestrators/submissionAndShareOrchestrator.ts`（`O-06 Rev.2`）
  - **Store / Runtime**: `src/store/runtime/vaultOrchestratorRuntime.ts`、`src/store/slices/useAiLegalSlice.ts`、`src/store/vaultStore.tsx`（`eCertifiedMailDraft` 永続化・`exportECertifiedMailDocx`・2 段階安全承認＆6 種 Discriminated Union 1 クリック Undo）
  - **UI Components**: `src/components/OutputAndShareView.tsx`（全国 705 庁の種別/都道府県/キーワード検索＋独立 `e内容証明` サブビュー＋リアルタイム準拠チェック＆`.docx` 出力）、`src/components/AiConsultantPanel.tsx`（2 段階安全承認カード・変更プレビュー・1 クリック Undo・`autoApply` 例外明記）

---

## 29. v1.5 テスト設計（`REQ-104` 左階層サイドバー刷新・`REQ-105` 3 スコープ IA＆ワークスペース階層・`REQ-106` 非重複フレックスシェル・`REQ-107` 単一統合シェル・`REQ-108` ローカル LLM 対応 AI タイムアウト/詳細設定/中断・`REQ-109` AI 公式操作ヘルプ参照基盤・`REQ-110` 全ノード論理削除/ゴミ箱現物目視完全消去/ワンクリック再認証タイマー）

> **SSOT 基準**: `docs/SPECIFICATION.md`（v1.5）・`docs/REQUIREMENTS_CHECKLIST.md`（全 110 要件）・`docs/interfaces/D30-vault-config-policy.md`（Rev.2）・`docs/interfaces/D33-workspace-flow-and-window-policy.md`（Rev.11）・`docs/interfaces/D35-ai-consultant-tool-engine.md`（Rev.4）・`docs/interfaces/B08-byo-ai-client.md`（Rev.3）・`docs/interfaces/A02-zero-log-http-server-boundary.md`（Rev.2）・`docs/interfaces/O01-vault-session-orchestrator.md`（Rev.2）・`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`（Rev.5）・`src/store/contracts.ts`（Phase 2 最終再監査 10/10 Pass 確定版）。

### 29.1 Step 1（既存テスト構造・後方互換影響分析）
- **テスト基盤**: Vitest（Node 環境・ポート注入＆純粋単体テスト主体、AAA パターン・`it.each` 境界値網羅・外部 I/O モック注入）。
- **既存テストの契約更新点（Phase 5 Red で同期必須）**:
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`: `listToolDefinitions()` ツール総数 `21 → 25`（読取 `13 → 15`、書込提案 `8 → 10`）、`MAX_CONSULTANT_TOOL_ROUNDS` `4 → 5`。
  - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`: ツール上限ラウンド参照・`validateAiRuntimeSettings` 適用後の既定タイムアウト（ローカル `300_000ms` / クラウド `120_000ms`）。
  - `src/adapters/ai/__tests__/b08ByoAiClient.test.ts` / `byoAiClient.test.ts`: 既定タイムアウト（ローカル `300_000ms` / クラウド `120_000ms`）およびリレー送信ペイロードの `timeoutMs` フィールド。
  - `server/__tests__/zeroLogHttpServerBoundary.test.ts`: `RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS`（`120_000`）および `ABORTED → 499`（`options.upstreamTimeoutMs` 明示渡し時の既存ケースは 100% 後方互換）。
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`: `WORKSPACE_LAYER_Z_INDEX` の 8→12 キー拡張（既存 8 キーの数値と大小関係は 100% 後方互換維持）。

### 29.2 Stage A（Confirmation：契約充足・正常系・境界値）＆ Stage B（Falsification：反証・異常系・セキュリティ攻撃ベクトル）マトリクス

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`D30-C05`** | `D-30 Rev.2` (`src/domain/config/__tests__/vaultConfigPolicy.test.ts`) | Confirmation | **再認証タイムアウト 5 プリセット定義 ＆ 設定検証（`REQ-110`）**: `listReauthTimeoutPresets()` が厳密順 5 件（`always` [rank 0, ttlMs 0] / `5m` [rank 1, ttlMs 300_000] / `15m` [rank 2, ttlMs 900_000] / `30m` [rank 3, ttlMs 1_800_000] / `until-lock` [rank 4, ttlMs null]）を返却し、各項目が非空 `label` / `shortLabel` / `securitySummary` を持つこと。`validateReauthTimeoutPreset` が全 5 値を `ok` で返し、`validateRuntimeConfig` が `reauthTimeoutPreset` 未指定時および全 5 値指定時すべてで `ok` を返すこと。 |
| **`D30-C06`** | `D-30 Rev.2` | Confirmation | **`evaluateReauthSessionValid` 全有効/失効境界（時刻注入）**: ①`preset: 'always'` は `lastVerifiedAtMs === nowEpochMs` でも常に `{ valid: false, remainingMs: 0, requiresPassphraseNow: true }`。②`lastVerifiedAtMs: null` は `'until-lock'` を含め全プリセットで `{ valid: false, remainingMs: null, requiresPassphraseNow: true }`。③`'until-lock'` かつ確認済なら 24 時間経過後も `{ valid: true, remainingMs: null, requiresPassphraseNow: false }`。④`'5m'`/`'15m'`/`'30m'` の各々について `elapsed === ttl - 1` で `{ valid: true, remainingMs: 1, requiresPassphraseNow: false }`、`elapsed === ttl`（境界ちょうど）および `ttl + 1` で `{ valid: false, remainingMs: 0, requiresPassphraseNow: true }`。 |
| **`D30-C07`** | `D-30 Rev.2` | Confirmation | **`evaluateReauthPolicyTransition` 5×5 全 25 組マトリクス**: 全 25 ペアを `it.each` で検証：①`rank(next) === rank(current)` → `{ direction: 'unchanged', requiresPassphraseConfirmation: false, shouldClearExistingReauthSession: false }`、②`rank(next) < rank(current)`（厳格化：例 `'until-lock' → 'always'`, `'30m' → '5m'`）→ `{ direction: 'tightening', requiresPassphraseConfirmation: false, shouldClearExistingReauthSession: true }`、③`rank(next) > rank(current)`（緩和：例 `'always' → '5m'`, `'5m' → 'until-lock'`）→ `{ direction: 'relaxing', requiresPassphraseConfirmation: true, shouldClearExistingReauthSession: false }`。 |
| **`D30-F05`** | `D-30 Rev.2` | Falsification | **再認証ポリシー不正値・未来時刻（時計改ざん/逆転）の反証**: ①`validateReauthTimeoutPreset`・`validateRuntimeConfig` へ規定外値（`'1m'`, `'infinite'`, `''`, `null`, `300`, `{}`）を渡すと `err('INVALID_INPUT')`（`details.field === 'reauthTimeoutPreset'`）。②`evaluateReauthSessionValid` へ非オブジェクト（`field: 'input'`）、規定外 `preset`（`field: 'preset'`）、負数/`NaN`/`Infinity` の `nowEpochMs`（`field: 'nowEpochMs'`）、負数/`NaN`/`Infinity` または未来時刻 `lastVerifiedAtMs > nowEpochMs`（`field: 'lastVerifiedAtMs'`）を渡すと全件 `err('INVALID_INPUT')`。③`evaluateReauthPolicyTransition` へ規定外 `current`（`field: 'current'`）または規定外 `next`（`field: 'next'`）で `err('INVALID_INPUT')`。 |
| **`D33-C25`** | `D-33 Rev.11` (`src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | **左階層サイドバー 3 スコープ 12 画面 IA・非重複レイアウト定数 ＆ 12 キー Z-Index 順序（`REQ-104`〜`REQ-106`）**: `listUnifiedSidebarItems()` が重複ゼロのちょうど 12 項目（`workspace` 5 件：`graph`, `payments`, `output`, `workspace-settings`, `workspace-trash` / `global` 4 件：`global-library`, `global-ai`, `global-sync`, `global-vault` / `guide` 3 件：`overview`, `help`, `guest-share`）を規定順で返し、`workspace`/`global` 全 9 件は `requiresUnlockedVault: true, urlPath: '/app'`、`guide` 全 3 件は `requiresUnlockedVault: false`（`overview: '/'`, `help: '/help'`, `guest-share: '/app'`）、全ラベル/説明に「本体」を含まないこと。`UNIFIED_SHELL_LAYOUT`（`52/256/56/16`）と 12 キー `WORKSPACE_LAYER_Z_INDEX` の厳密単調順序（`canvas(10) < viewportWindows(20) < canvasInlineHud(25) < floatingHudSecondary(28) < floatingHud(30) < commandPopover(35) === floatingPopover(35) < globalNav(40) < mobileDrawer(42) < headerPopover(45) === globalNavPopover(45) < modal(50)`）を検証。 |
| **`D33-C26`** | `D-33 Rev.11` | Confirmation | **旧ターゲット→新 12 ビュー互換解決（`resolveUnifiedViewFromLegacyTarget`）**: `graph`→`'graph'`、`payments`→`'payments'`、`output`→`'output'`、および `settings` × `sync`→`'global-sync'` / `global-master`→`'global-library'` / `ai-pseudo`→`'global-ai'` / `security-trash`→`'global-vault'` / `workspace-settings`→`'workspace-settings'` / `workspace-trash`→`'workspace-trash'` / 未指定・`null`・未知サブタブ→`'global-sync'` を全件検証。 |
| **`D33-C27`** | `D-33 Rev.11` | Confirmation | **階層ブレッドクラム生成（`buildUnifiedBreadcrumb`）**: ①`workspace` スコープ＋解錠済＋非空 `activeCaseTitle`（前後空白トリム）→ `[事案名(targetViewId:'graph', isCurrent:false), 画面名(isCurrent:true)]`。②`workspace` スコープ＋未解錠または空/空白のみ `activeCaseTitle` → 先頭 `'現在のワークスペース'`。③`global` スコープ → 先頭 `'全ワークスペース共通'`、`guide` スコープ → 先頭 `'ガイド・概要'`。④非空 `subViewLabel` 指定時 → 3 セグメント構成かつ 2 番目に `targetViewId: item.viewId, isCurrent: false`・末尾のみ `isCurrent: true`・`fullText` が `' / '` 連結。⑤空白のみ `subViewLabel` は無視され 2 セグメントになること。 |
| **`D33-C28`** | `D-33 Rev.11` | Confirmation | **単一統合シェル初期ビュー解決（`resolveUnifiedShellInitialView`・`REQ-107`）**: ①`requestedPage: 'help'` は金庫状態にかかわらず `{ activeViewId: 'help', activeUrlPath: '/help', redirected: false, gateMode: null }`。②`requestedPage: 'landing'`＋既存金庫あり/解錠済＋`!explicitStayOnLanding` → `redirected: true, activeUrlPath: '/app'`（解錠済なら有効 `lastUnlockedViewId` 採用＋`gateMode: 'workspace'`、未解錠なら `'graph'`＋`gateMode: 'unlock-only'`）。③`explicitStayOnLanding: true` または未利用時は `{ activeViewId: 'overview', activeUrlPath: '/', redirected: false, gateMode: null }`。④`requestedPage: 'app'`＋解錠済時、`lastUnlockedViewId` が `requiresUnlockedVault: true` の 9 ビューならそのまま採用し、`guide` 3 ビュー（`'overview' | 'help' | 'guest-share'`）または `null` 指定時は `'graph'` へ正規化すること。 |
| **`D33-F13`** | `D-33 Rev.11` | Falsification | **統合シェル新設 4 関数の不正入力・防御的コピー反証**: `resolveUnifiedViewFromLegacyTarget` へ未知 `targetTab`（`field: 'targetTab'`）・非文字列 `targetSubTab`（`field: 'targetSubTab'`）、`buildUnifiedBreadcrumb` へ非オブジェクト（`field: 'input'`）・未知 `viewId`（`field: 'viewId'`）・非 boolean `isVaultUnlocked`・非文字列 `activeCaseTitle`/`subViewLabel`、`resolveUnifiedShellInitialView` へ非オブジェクト・未知 `requestedPage`・非 boolean フラグ・未知 `lastUnlockedViewId`（`field: 'lastUnlockedViewId'`）を渡した際にすべて `err('INVALID_INPUT')` を返すこと。`listUnifiedSidebarItems()` 戻り値の配列破壊が内部定義に影響しないこと。 |
| **`D35-C18`** | `D-35 Rev.4` (`src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`) | Confirmation | **25 ツール完全定義 ＆ 3 段階 `safetyTier` 分離（`REQ-109`・`REQ-110`）**: `listToolDefinitions()` がちょうど **25 ツール**（読取 15 種＋書込提案 10 種）を返し、新設 4 ツール（`app_search_help`, `app_get_help_topic`, `propose_soft_delete_node`, `propose_disconnect_edge`）を含むこと。`MAX_CONSULTANT_TOOL_ROUNDS === 5`、`AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN === 3`。`propose_soft_delete_node` / `propose_disconnect_edge` の両方が `safetyTier: 'destructive-soft-delete'` を返し、既存 3 種は `'standard-graph'`、v1.4 5 種は `'explicit-approval-required'` であることを検証。 |
| **`D35-C19`** | `D-35 Rev.4` | Confirmation | **可逆削除提案 2 種（Plan B）の正常検証 ＆ 正規化**: ①`propose_soft_delete_node` が原本証跡 `E-`（`targetRefId: 'E-001'`）を含む任意ノード ID に対し、`kind: 'soft-delete-node'`, `safetyTier: 'destructive-soft-delete'` かつトリム済み `targetNodeId`/`targetRefId`/`reason` の提案を返すこと（`existingNodeIds` 実在時通過）。②`propose_disconnect_edge` が `fromNodeId`/`toNodeId`/`edgeId?`/`edgeType?`（規定 6 種すべて）/`reason` を検証・正規化して `kind: 'disconnect-edge'`, `safetyTier: 'destructive-soft-delete'` 提案を返すこと。 |
| **`D35-C20`** | `D-35 Rev.4` | Confirmation | **AI 推論・タイムアウト設定検証（`validateAiRuntimeSettings`・`REQ-108`）**: ①既定値解決：`isLocalEndpoint: true` → `timeoutSeconds: 300, timeoutMs: 300_000`、`isLocalEndpoint: false` → `timeoutSeconds: 120, timeoutMs: 120_000`、`temperature: 0.2`、`maxTokens: null`、`toolCallMode: 'auto'`、`maxToolRounds: 5`、`contextWindowMessages: 20`、`customSystemNote: ''`。②全許容境界値：ローカル `timeoutSeconds: 15 / 1800`、クラウド `15 / 600`、`temperature: 0 / 2.0`、`maxTokens: 256 / 32768 / null`、`toolCallMode` 全 3 値、`maxToolRounds: 1 / 12`、`contextWindowMessages: 4 / 50`、`customSystemNote` トリム後ちょうど `1000` 文字がすべて `ok` になること。 |
| **`D35-C21`** | `D-35 Rev.4` | Confirmation | **公式操作ヘルプナレッジベース（`REQ-109`）**: ①`listShokobanHelpTopics()` が 10 カテゴリすべてを網羅する 12 件以上のトピックを重複なき `topicId` で返し、v1.5 刷新後の新 UI 用語（左階層サイドバー・ワークスペース切替・AI タイムアウト設定・ゴミ箱現物目視消去・再認証タイマー・全国 705 庁・e内容証明）を含み、廃止表現（「本体」等）を含まないこと。②`searchShokobanHelpTopics` が空白/読点区切りクエリ（例：`'ゴミ箱、完全消去 パスフレーズ'` / `'タイムアウト ローカル LLM'`）で関連トピックをスコア降順・`topicId` 昇順で返し、`category` 絞込、`limit` 既定 `5`・`limit: 50` の `20` クランプが正確であること。③`getShokobanHelpTopic` およびツール検証 `app_search_help` / `app_get_help_topic` が正常通過すること。 |
| **`D35-C22`** | `D-35 Rev.4` | Confirmation | **システムプロンプト強化 ＆ タイムアウト診断強化**: ①`buildConsultantSystemPrompt` に操作ヘルプハルシネーション抑止規律（`app_search_help` / `app_get_help_topic` 必須参照・未確認機能創作禁止）および可逆削除提案ルールが含まれ、`json-fallback` 時に全 25 ツール名が漏れなく列挙されること。②非空 `customSystemNote` が不変安全規約（弁護士法 72 条・e-Gov 原文・ヘルプ参照・6 禁止領域）の**インデックスより後ろ**に独立セクションとして付与されること。③`diagnoseConnectionFailure({ ..., timedOut: true, timeoutSeconds: 300 })` が設定秒数 `300` および「AI 設定・相談履歴」での延長・`contextWindowMessages` 削減・`json-fallback` 切替手順を含むこと。 |
| **`D35-F09`** | `D-35 Rev.4` | Falsification | **不可逆削除・禁止セキュリティ領域のハードブロック（`INVARIANT_VIOLATION`）**: ①`propose_soft_delete_node` 引数へ 7 禁止不可逆キー（`permanent`, `hardDelete`, `shred`, `bypassTrash`, `deleteForever`, `purge`, `irreversible` の各 truthy 値）または `mode: 'permanent'` を 1 つでも混入させた場合、全 8 パターンすべて即時 `err('INVARIANT_VIOLATION')` で拒否すること。②未許可破壊系・セキュリティ領域ツール名（`delete_node_permanently`, `purge_trash`, `shred_evidence`, `wipe_vault`, `destroy_case`, `remove_trash_item`, `change_reauth_timeout` 等）がすべて `err('INVARIANT_VIOLATION')` で拒否されること。 |
| **`D35-F10`** | `D-35 Rev.4` | Falsification | **v1.5 新設入力の境界外・型不正・不在反証**: ①`validateAiRuntimeSettings`: 非オブジェクト、非 boolean `isLocalEndpoint`、ローカル `timeoutSeconds` `14`/`1801`/`60.5`/`NaN`、クラウド `timeoutSeconds` `14`/`601`、`temperature` `-0.01`/`2.01`/`Infinity`、`maxTokens` `255`/`32769`/`512.5`、未知 `toolCallMode`、`maxToolRounds` `0`/`13`/`2.5`、`contextWindowMessages` `3`/`51`、`customSystemNote` `1001` 文字・非文字列がすべて `err('INVALID_INPUT')`。②`propose_soft_delete_node` の空 `targetNodeId`/空 `reason`/非文字列 `targetRefId`/不在 `existingNodeIds`（`NOT_FOUND`）。③`propose_disconnect_edge` の自己ループ（`fromNodeId === toNodeId`, `field: 'toNodeId'`）・規定外 `edgeType`・空 `edgeId`・不在 `existingNodeIds`（`NOT_FOUND`）。④`searchShokobanHelpTopics` ＆ `app_search_help` の空/空白 `query`・規定外 `category`・`limit` `0`/`-1`/`1.5`/`NaN`（`field: 'limit'`）。⑤`getShokobanHelpTopic` の空 `topicId`（`INVALID_INPUT`）・存在しない `topicId`（`NOT_FOUND`）。⑥`buildConsultantSystemPrompt` の `1001` 文字超 `customSystemNote`（`INVALID_INPUT`）。 |
| **`B08-C05`** | `B-08 Rev.3` (`src/adapters/ai/__tests__/b08ByoAiClient.test.ts`) | Confirmation | **実効タイムアウト優先順位・リレー `timeoutMs` 転送 ＆ `maxTokens` 4 プロバイダ反映（`REQ-108`）**: ①優先順位 `request.timeoutMs` > `profile.timeoutSeconds * 1000` > `deps.defaultTimeoutMs` > 既定（ローカル `300_000ms` / クラウド `120_000ms`）を偽タイマー等で厳密検証。②`zero-log-relay` 実行時、`/api/ai/relay` 送信 JSON ペイロードに実効 `timeoutMs` が含まれ、`600_000ms` 指定時も `300_000` へクランプ送信されること。③`maxTokens`（リクエストまたはプロファイル由来）が OpenAI 互換 `max_tokens`・Anthropic `max_tokens`・Gemini `generationConfig.maxOutputTokens`・Ollama `options.num_predict` へ正確に反映されること。 |
| **`B08-F05`** | `B-08 Rev.3` | Falsification | **`AbortSignal` 即時/途中中断（`ABORTED` vs `TIMEOUT` 厳密分離）＆ 不正 `timeoutMs`/`maxTokens` 反証**: ①呼び出し前から `signal.aborted === true` の場合、`fetch` を 0 回で即 `err('ABORTED')` を返すこと（`complete` / `completeChat` / `testConnection` 全 3 メソッド）。②通信待機中に `controller.abort()` した場合、`TIMEOUT` ではなく必ず `err('ABORTED')` を返し、完了後にリスナーが解放されること。③`timeoutMs` が `0`/`-100`/`NaN`/`Infinity` は `err('INVALID_INPUT')`（`field: 'timeoutMs'`）、`maxTokens` が `0`/`-1`/`256.5`/`NaN` は `err('INVALID_INPUT')`（`field: 'maxTokens'`）で `fetch` 未呼出のまま拒否すること。 |
| **`A02-C04`** | `A-02 Rev.2` (`server/__tests__/zeroLogHttpServerBoundary.test.ts`) | Confirmation | **リレー既定 120 秒・`resolveRelayTimeoutMs` 安全クランプ ＆ `ABORTED → 499`（`REQ-108`）**: ①`RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS === 120_000`、`MIN === 15_000`、`MAX === 300_000`。②`resolveRelayTimeoutMs(undefined)` → `120_000`、`resolveRelayTimeoutMs(10_000)` → `15_000`、`resolveRelayTimeoutMs(180_000)` → `180_000`、`resolveRelayTimeoutMs(900_000)` → `300_000`、`resolveRelayTimeoutMs(undefined, 200_000)` → `200_000`。③`handleAiRelay` に `payload.timeoutMs: 180_000` を渡すと上流タイマーへ `180_000` が適用され、`payload.timeoutMs` 未指定時は既存 `options.upstreamTimeoutMs`（例 `50ms`）がそのまま動作すること。④`mapErrorCodeToHttpStatus('ABORTED') === 499`。 |
| **`A02-F04`** | `A-02 Rev.2` | Falsification | **不正リレー `timeoutMs` / `fallbackTimeoutMs` の拒否 ＆ 無ログ不変条件**: ①`resolveRelayTimeoutMs` へ `'120000'`・`0`・`-1`・`15000.5`・`NaN`・`Infinity`・`{}` を渡すと全件 `err('INVALID_INPUT')`（`field: 'timeoutMs'`）。②`fallbackTimeoutMs` へ `0`/`-1`/`NaN`/`Infinity` を渡すと `err('INVALID_INPUT')`（`field: 'fallbackTimeoutMs'`）。③`handleAiRelay` へ不正 `payload.timeoutMs` を渡すと上流 `fetch` を 1 度も呼ばず `err('INVALID_INPUT')` を返し、機密ヘッダ/本文をログ出力しないこと。 |
| **`O01-C05`** | `O-01 Rev.2` (`src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`) | Confirmation | **`verifyMasterPassphrase` 正常本人確認・セッション非破壊・一時鍵 Zeroize・`O-05` 進捗（`REQ-110`）**: 金庫解錠済状態で正しいマスターパスフレーズを `verifyMasterPassphrase` へ渡すと、`B-01` Argon2id 鍵派生 → 保存ヘッダーの MVK アンラップ検証が成功して `ok(undefined)` を返し、既存の解錠済みセッション・鍵リングが破壊されないこと。さらに `O-05.startTask` → `finishTask` が呼ばれ、検証用一時鍵バッファ（`derivedKey`・`unwrappedMvk`）が `Zeroize`（全バイト `0`）されていることを検証。 |
| **`O01-F05`** | `O-01 Rev.2` | Falsification | **`verifyMasterPassphrase` 異常系・誤パスフレーズ時の即時 Zeroize**: ①金庫未作成・ロック中は `err('AUTHORIZATION_DENIED')`。②`owner-lock-blocked` 状態は `err('OWNER_LOCK_MISMATCH')`。③空または空白のみパスフレーズは Worker を呼ばず `err('INVALID_INPUT')`。④誤パスフレーズで MVK アンラップ失敗時は `err('AUTHENTICATION_FAILED')` を返しつつ、既存セッションはロックされず解錠維持、一時鍵は `finally` で確実に `Zeroize`（全バイト `0`）され、`O-05.failTask` が呼ばれること。 |
| **`O04-C17`** | `O-04 Rev.5` (`src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **プロファイル推論設定の全メソッド伝播・履歴スライス ＆ `toolCallMode` 3 分岐（`REQ-108`）**: ①プロファイル設定（`timeoutSeconds: 600`, `temperature: 0.4`, `maxTokens: 2048`, `contextWindowMessages: 6`, `maxToolRounds: 2`, `customSystemNote`）が `B-08` 呼び出し（`timeoutMs: 600_000`, `temperature: 0.4`, `maxTokens: 2048`）へ伝播し、20 件の `conversationHistory` から末尾 6 件のみが送信されること。②`toolCallMode: 'json-fallback'` 時は初回から `tools: undefined`・`usedFallbackProtocol: true`、`toolCallMode: 'native-tools'` 時は `tools` 付与のまま進行、`toolCallMode: 'auto'` 時は `nativeToolsSupported: false` 応答後に JSON フォールバックへ自動切替、`forceJsonFallback: true` が `'native-tools'` より優先されること。 |
| **`O04-C18`** | `O-04 Rev.5` | Confirmation | **公式操作ヘルプ 2 ツール直接実行 ＆ 可逆削除提案 2 種のトークン復元（`REQ-109`・`REQ-110`）**: ①モデルが `app_search_help` / `app_get_help_topic` を呼び出した際、`caseReadSnapshot` 未注入かつオフライン状態でも `O-04` が `D-35` から直接公式トピックを取得してモデルへ返し、`toolTrace` に `status: 'ok'` を記録すること。②クラウド AI が仮名トークン入りで `propose_soft_delete_node` / `propose_disconnect_edge` を返した際、`O-04` が `D-19.restoreAiTokens` で `reason` 等の文字列を実名へ復元した `destructive-soft-delete` 提案を返すこと。 |
| **`O04-F12`** | `O-04 Rev.5` | Falsification | **可逆削除提案 1 ターン上限 3 件ガード・`ABORTED` 非フォールバック＆進捗タスク完結・不正プロファイル拒否**: ①1 ターンで LLM が `propose_soft_delete_node` / `propose_disconnect_edge` を 4 件要求した場合、先頭 3 件のみ `pendingProposals` へ収容し、4 件目は `pendingProposals` へ入れず `toolTrace` へ `status: 'rejected'` を記録すること。②開始前または実行中の `signal.aborted === true` で全 6 メソッドが `err('ABORTED')` を返し、`compactAiConsultantSession` が決定的フォールバックへ握りつぶさず `err('ABORTED')` を返すこと、かつ `O-05` 進捗タスクが必ず終了状態へ閉じること。③不正推論設定プロファイル（例：`timeoutSeconds: 5`）で `B-08` を呼ばず `err('INVALID_INPUT')` を返すこと。 |
| **`SLICE-C07`** | `useAiLegalSlice` (`src/store/slices/__tests__/useAiLegalSlice.test.ts`) | Confirmation | **`destructive-soft-delete` の個別承認強制・一括承認除外・1 クリック Undo ＆ 実行中中断（`REQ-108`・`REQ-110`）**: ①`autoApply: true` 下でも `soft-delete-node` / `disconnect-edge` は必ず `status: 'pending'` 残留。②`applyAllPendingAiProposals` 実行時に `destructive-soft-delete` 提案は自動スキップされ一括適用されないこと（多層防御）。③個別承認で原本証跡 `E-` を含む全 10 ノード種別がゴミ箱へ論理削除（エッジ非破壊保持）され、1 クリック Undo でゴミ箱から完全復元されること。④進行中 AI 相談の中断操作（`cancelActiveAiRequest`）で `AbortController.abort()` が発火し、`ABORTED` が一般エラーではなく中断状態として安全終了すること。 |
| **`SLICE-C08`** | `useSessionSlice` (`src/store/slices/__tests__/useSessionSlice.test.ts` 新規) | Confirmation | **再認証タイムアウト切替の厳格化即時適用 vs 緩和パスフレーズ必須ゲート（`REQ-110`）**: ①厳格化（例：`'until-lock' → '5m'` / `'5m' → 'always'`）はパスフレーズ確認なしで即時反映され、同時に `lastReauthVerifiedAtMs` が `null` へクリアされること。②緩和（例：`'always' → '5m'` / `'5m' → 'until-lock'`）はパスフレーズ未提供・誤パスフレーズ（`O-01.verifyMasterPassphrase` 失敗）時に設定が一切変更されず拒否され、正パスフレーズ検証成功時のみ更新されること。③金庫ロック時に `lastReauthVerifiedAtMs` が必ず `null` へ破棄されること。 |
| **`SLICE-C09`** | `useWorkspaceSlice` (`src/store/slices/__tests__/useWorkspaceSlice.test.ts` 新規) | Confirmation | **全 10 ノード種別ゴミ箱移動・復元 ＆ パスフレーズ認証必須の完全消去（`REQ-110`）**: ①人間操作で全 10 ノード種別（`evidence` 原本 `E-`, `document`, `fact`, `claim`, `actor`, `message`, `agreement`, `transaction`, `deadline`, `law`）すべてを論理削除（ゴミ箱移動）でき、関連エッジが非破壊保持され、ゴミ箱から完全復元できること。②ゴミ箱からの完全消去（`permanentlyDeleteTrashItem`）は `O-01.verifyMasterPassphrase` が失敗した際に 1 バイトも削除せずエラーを返し、検証成功時のみ対象項目を完全削除すること。 |
| **`UI-C03`** | `src/components/ui/__tests__/unifiedShellDesignInvariants.test.ts`（新規） | Confirmation | **左階層サイドバー非ボタン規律・ゼロピル・`border-l-4` ゼロ ＆ 現物目視プレビューデータ構築契約（`REQ-104`・`REQ-110`）**: ①サイドバー項目スタイルヘルパが `rounded-full` および `border-l-4` を一切含まず、選択時 2px 左端インジケータ（`border-l-2`）＋ソフトティントであることを検証。②ゴミ箱完全消去モーダルの現物目視プレビュー生成ヘルパが、原本証跡 `E-` に対してファイル名・サイズ・SHA-256 先頭・OCR 抜粋・復号プレビュー種別を、他 9 エンティティに対して実本文/金額/日時/関連参照件数を欠落なく構築し、ライブ仮名モード時は `maskText` が漏れないことを検証。 |

### 29.3 11項目エッジケースチェックリスト（v1.5）
- [x] **#1 Null / Empty / Blank**: 空 `query` / 空 `topicId` / 空 `targetNodeId` / 空 `reason` / 空 `passphrase` / 空白のみ `activeCaseTitle`・`subViewLabel` / `lastVerifiedAtMs: null`（`D30-C06`, `D33-C27`, `D35-F10`, `O01-F05`）
- [x] **#2 最小値 / 最大値 / 範囲外**: ローカル `timeoutSeconds` `14/15/1800/1801`、クラウド `14/15/600/601`、リレー `10_000→15_000`/`900_000→300_000`、`temperature` `0/2/±0.01`、`maxTokens` `255/256/32768/32769`、`maxToolRounds` `0/1/12/13`、`contextWindowMessages` `3/4/50/51`、`customSystemNote` `1000/1001` 文字、`reauth` `elapsed === ttl - 1 / ttl`、可逆削除提案 `3/4` 件（`D30-C06`, `D35-C20`, `D35-F10`, `A02-C04`, `O04-F12`）
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**: 未来時刻 `lastVerifiedAtMs > nowEpochMs`（時計逆転）、非整数 `timeoutSeconds`/`maxTokens`/`limit`、読点・全角スペース区切り日本語ヘルプ検索（`D30-F05`, `D35-C21`, `D35-F10`, `A02-F04`）
- [x] **#4 重複データ / 一意性制約違反**: 12 サイドバー `viewId` 重複ゼロ、25 ツール名重複ゼロ、12+ ヘルプ `topicId` 重複ゼロ、自己ループエッジ `fromNodeId === toNodeId` 拒否（`D33-C25`, `D35-C18`, `D35-C21`, `D35-F10`）
- [x] **#5 競合状態 / 同時更新 / 不変性**: 厳格化切替時の既存再認証キャッシュ即時破棄、金庫ロック時のキャッシュ破棄、`verifyMasterPassphrase` 失敗時の既存セッション非破壊、ゴミ箱移動時の関連エッジ非破壊保持（`D30-C07`, `O01-F05`, `SLICE-C08`, `SLICE-C09`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: ローカル 300s / クラウド 120s 既定タイムアウト、タイムアウト診断メッセージへの設定秒数反映、事前/途中 `AbortSignal` による `ABORTED` 返却と `TIMEOUT` 厳密分離、`compactAiConsultantSession` の `ABORTED` 非フォールバック（`B08-C05`, `B08-F05`, `O04-F12`, `D35-C22`）
- [x] **#7 トランザクションロールバック / 整合性破綻**: `verifyMasterPassphrase` の成功/失敗双方での一時派生鍵・MVK `finally` 即時 `Zeroize`、`O-05` 進捗タスクの `ABORTED`/失敗時クローズ、1 クリック Undo での完全復元（`O01-C05`, `O01-F05`, `O04-F12`, `SLICE-C07`）
- [x] **#8 外部サービス障害 / オフライン**: オフライン状態・`caseReadSnapshot` 未注入でも `app_search_help` / `app_get_help_topic` が `D-35` から直接完結すること（`O04-C18`）
- [x] **#9 権限エラー / 期限切れ / 論理削除**: 金庫ロック中・`owner-lock-blocked` 時の `verifyMasterPassphrase` 拒否、再認証期限切れ判定、緩和時のパスフレーズ未確認拒否、`destructive-soft-delete` の自動反映/一括承認除外（`D30-C06`, `O01-F05`, `SLICE-C07`, `SLICE-C08`, `SLICE-C09`）
- [x] **#10 大容量データ / DoS 防止**: リレーサーバー `timeoutMs > 300_000` の強制的 300 秒上限クランプ（接続占有 DoS 防止）、`conversationHistory` の末尾 `contextWindowMessages` 件スライス、`searchShokobanHelpTopics` の `limit > 20` クランプ（`A02-C04`, `B08-C05`, `O04-C17`, `D35-C21`）
- [x] **#11 セキュリティ攻撃ベクトル**: 7 禁止不可逆キー＋`mode: 'permanent'` の `INVARIANT_VIOLATION` 遮断、未許可破壊ツール名遮断、`customSystemNote` による不変安全規約の上書き防止（末尾隔離）、リレー無ログ・`apiKey` 非露出、ゴミ箱現物目視プレビューのライブ仮名保護（`D35-C22`, `D35-F09`, `A02-F04`, `UI-C03`）

### 29.4 Mutation Testing 観点自己レビュー（v1.5）
- `D-30.evaluateReauthSessionValid` で `elapsed < ttl` を `<=` にする変異、または `lastVerifiedAtMs > nowEpochMs` チェックを省く変異、`preset === 'until-lock'` で `lastVerifiedAtMs === null` を有効扱いする変異は、`D30-C06` と `D30-F05` で確実に殺傷。
- `D-30.evaluateReauthPolicyTransition` で厳格化時の `shouldClearExistingReauthSession: true` を `false` にする変異や、緩和時の `requiresPassphraseConfirmation: true` を落とす変異は、`D30-C07` 全 25 組テストで確実に殺傷。
- `D-33.resolveUnifiedShellInitialView` で `lastUnlockedViewId: 'overview'` や `'help'` をそのまま解錠ビューへ採用してしまう変異は、`D33-C28` で殺傷。`buildUnifiedBreadcrumb` で空白のみ `subViewLabel` をセグメント化してしまう変異は、`D33-C27` で殺傷。
- `D-35.validateToolCallAndBuildProposal` で 7 禁止不可逆キーのうち 1 つ（例：`bypassTrash` や `irreversible`）の検査を落とす変異、または `propose_soft_delete_node` を `'explicit-approval-required'` へ誤分類する変異は、`D35-C18` と `D35-F09` で確実に殺傷。
- `D-35.buildConsultantSystemPrompt` で `customSystemNote` を安全規約より先頭へ置く変異は、`D35-C22` の出現位置インデックス比較で殺傷。
- `B-08` / `O-04` で外部 `AbortSignal` 発火時に `TIMEOUT` へ誤変換する変異や `compactAiConsultantSession` で `ABORTED` を決定的フォールバックへ握りつぶす変異は、`B08-F05` と `O04-F12` で確実に殺傷。
- `A-02.resolveRelayTimeoutMs` で `300_000` 上限クランプを外す変異や文字列 `'120000'` を暗黙 `Number()` 変換（サイレント補完）する変異は、`A02-C04` と `A02-F04` で殺傷。
- `O-01.verifyMasterPassphrase` で MVK アンラップ失敗時に `finally` の `Zeroize` を忘れる変異や、失敗時に誤って金庫をロックしてしまう変異は、`O01-F05` で確実に殺傷。
- `useAiLegalSlice` で `applyAllPendingAiProposals` から `destructive-soft-delete` を除外し忘れる変異、および `useWorkspaceSlice` でパスフレーズ検証結果を確認せずに完全削除してしまう変異は、`SLICE-C07` と `SLICE-C09` で確実に殺傷。

### 29.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-104`〜`REQ-110`）
- **新規・更新テストファイル（Phase 5 Red → Phase 6 Green）**:
  - `src/domain/config/__tests__/vaultConfigPolicy.test.ts`（`D-30 Rev.2`）
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D-33 Rev.11`）
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（`D-35 Rev.4`）
  - `src/adapters/ai/__tests__/b08ByoAiClient.test.ts`（`B-08 Rev.3`）
  - `server/__tests__/zeroLogHttpServerBoundary.test.ts`（`A-02 Rev.2`）
  - `src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`（`O-01 Rev.2`）
  - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`（`O-04 Rev.5`）
  - `src/store/slices/__tests__/useAiLegalSlice.test.ts`（`SLICE-C07`）
  - `src/store/slices/__tests__/useSessionSlice.test.ts`（新規 `SLICE-C08`）
  - `src/store/slices/__tests__/useWorkspaceSlice.test.ts`（新規 `SLICE-C09`）
  - `src/components/ui/__tests__/unifiedShellDesignInvariants.test.ts`（新規 `UI-C03`）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor）**:
  - **Domain**: `src/domain/config/vaultConfigPolicy.ts`（`D-30 Rev.2`）、`src/domain/config/workspaceFlowAndWindowPolicy.ts`（`D-33 Rev.11`）、`src/domain/ai/shokobanHelpKnowledgeBase.ts`（新規・公式操作ヘルプ KB 10 カテゴリ 12+ トピック）、`src/domain/ai/aiConsultantToolEngine.ts`（`D-35 Rev.4`）
  - **Adapter / Server**: `src/adapters/ai/byoAiClient.ts`（`B-08 Rev.3`）、`server/zeroLogHttpServerBoundary.ts`（`A-02 Rev.2`）、`server/app.ts`（既定 120s リレー＋`payload.timeoutMs` 連携＋`ABORTED → 499`）
  - **Orchestrator**: `src/orchestrators/vaultSessionOrchestrator.ts`（`O-01 Rev.2`：`verifyMasterPassphrase`）、`src/orchestrators/aiAndLegalGuidanceOrchestrator.ts`（`O-04 Rev.5`）
  - **Store**: `src/store/slices/vaultStoreTypes.ts`（`'ABORTED'` マッピング）、`src/store/slices/useSessionSlice.ts`（再認証タイムアウト状態・厳格化即時反映・緩和パスフレーズ確認）、`src/store/slices/useWorkspaceSlice.ts`（全 10 ノード種別ゴミ箱移動・復元・現物確認＋パスフレーズ必須完全消去）、`src/store/slices/useAiLegalSlice.ts`（`destructive-soft-delete` 個別承認＆1 クリック Undo・`AbortController` 中断・経過時間）、`src/store/vaultStore.tsx`
  - **UI Components（単一統合シェル＆新 UX 一式）**:
    - `src/App.tsx`（単一統合シェルルーティング・`/`・`/app`・`/help` シームレス維持）
    - `src/components/AppShell.tsx`（3 行×3 列非重複フレックスシェル・左階層サイドバー 256px/56px ＆ モバイルドロワー・最上部ワークスペーススイッチャー＆新規作成モーダル・52px 上部コンテキストヘッダー＋ブレッドクラム＋ワンクリック再認証タイマー切替）
    - `src/components/NodeGraphView.tsx`（通常フロー上部コマンドストリップ＋非重複 `flex-1` キャンバス・インスペクタからの全ノード論理削除ボタン＆影響プレビュー）
    - `src/components/LibrarySettingsGuideView.tsx`（6 単一目的ビューへ完全分離：`workspace-settings`, `workspace-trash`, `global-library`, `global-ai`, `global-sync`, `global-vault`＋AI 推論/タイムアウト詳細設定＋ゴミ箱「現物目視プレビュー＋マスターパスフレーズ入力」完全消去モーダル）
    - `src/components/TrashPermanentDeleteModal.tsx`（新規：現物目視プレビュー必須＋パスフレーズ確認モーダル＋`src/components/ui/unifiedShellStyles.ts`）
    - `src/components/AiConsultantPanel.tsx`（右端ドック並列配置・経過秒数タイマー＆中断ボタン・`destructive-soft-delete` 個別承認カード＆再認証連携・操作ヘルプ参照トレース表示）
    - `src/components/LandingPage.tsx` / `src/components/HelpPage.tsx` / `src/components/VaultGateScreen.tsx`（単一統合シェル内コンテンツ化・重複ヘッダー廃止・公式操作ヘルプ KB 共有）

---

## 30. v1.6 テスト設計（`REQ-111`〜`REQ-128`：窓最小化入力保持・全 9 系統分類拡充＆AI 自動分類・キャンバス 2 メニュー非重複・約 5 秒緩やか配色フェード・3 ゾーンヘッダー＆左 5 項目説明メニュー・再認証/実名復帰パス認証/一時カバー分離・UI 内部 ID 完全排除 CI・操作ガイド/FAQ フラット化・独立 TOP・共通⇄事案 5 領域横断管理ハブ＆事案間移設・初期計画抜け漏れ 6 領域完全補完）

> **SSOT 基準**: `docs/SPECIFICATION.md`（v1.6・全 128 要件）・`docs/REQUIREMENTS_CHECKLIST.md`・`docs/INTERFACE_SPEC.md`・`docs/RESPONSIBILITY_DESIGN.md`・18 改定個別 IF 定義書（`D-04 Rev.2`, `D-05 Rev.3`, `D-08 Rev.3`, `D-09 Rev.3`, `D-11 Rev.2`, `D-12 Rev.3`, `D-16 Rev.2`, `D-17 Rev.3`, `D-19 Rev.3`, `D-22 Rev.3`, `D-23 Rev.3`, `D-30 Rev.3`, `D-33 Rev.12`, `D-35 Rev.5`, `B-09 Rev.2`, `O-01 Rev.3`, `O-02 Rev.3`, `O-04 Rev.6`）・`src/store/contracts.ts`・`src/domain/contracts.ts`（Phase 2 最終再監査 10/10 Pass 確定版）。

### 30.1 Step 1（既存テスト構造・契約更新の影響分析）
- **テスト基盤**: Vitest（Node 環境＋純粋単体・契約・オーケストレータ・スライス・静的解析・UI 構造検証テスト）。AAA パターン・1 テスト 1 責務・`it.each` による境界/列挙網羅・外部 I/O ポート注入を徹底する。
- **既存テストの契約同期点（Phase 5 Red で必ず整合更新）**:
  - `src/domain/config/__tests__/vaultConfigPolicy.test.ts`: `evaluateReauthPolicyTransition` の緩和方向が `requiresPassphraseConfirmation: false`（v1.6 `REQ-116`：再認証タイマー切替は全方向パスフレーズ不要、厳格化/`always` 時は `shouldClearExistingReauthSession: true`）へ変更される点を同期。
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`: `listUnifiedSidebarItems()` が 3 スコープ 12 項目 → **4 スコープ 22 項目**（`workspace` 8 + `cross-scope` 5 + `global` 3 + `guide` 6）へ拡張、`GraphEdgeKind` が 12 種（`'involves'` 含む）へ統一。
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`: `propose_disconnect_edge` が規定 **12 種** `GraphEdgeKind` すべてを許容、`shokobanHelpKnowledgeBase.ts` が内部管理 ID（`REQ-*`・`D-*` 等）ゼロであることを追加検証。
  - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`: `listCanonicalAiInsightModes()` が **7 種 → 9 種**（`fact-vs-speculation`・`objective-rewrite` 復元）へ拡張。
  - `src/store/slices/__tests__/useSessionSlice.test.ts`: 再認証タイムアウト緩和時のパスフレーズ不要化＋仮名→実名切替のパスフレーズ必須化＋一時プライバシーカバー（鍵維持）vs 完全ロック（鍵即時破棄）の分離へ同期。

### 30.2 Stage A（Confirmation：仕様準拠・正常系・境界値）＆ Stage B（Falsification：反証・異常系・セキュリティ攻撃ベクトル）マトリクス

#### (A) 純粋ドメイン ＆ サービス部品（`D-04`, `D-05`, `D-08`, `D-09`, `D-11`, `D-12`, `D-16`, `D-17`, `D-19`, `D-22`, `D-23`, `D-30`, `D-33`, `D-35`, `S-01`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`D04-C04`** | `D-04 Rev.2` (`src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`) | Confirmation | **3 方向（`global-to-case` / `case-to-global` / `case-to-case`）2 フェーズ暗号移設・独立コピー計画（`REQ-120`・`REQ-128`）**: ①`direction: 'case-to-case'`＋`sourceCaseId: 'case-A'`＋`targetCaseId: 'case-B'`＋`mode: 'move'` で `sourceScope: { scope: 'case', caseId: 'case-A' }`、`targetScope: { scope: 'case', caseId: 'case-B' }`、`steps` が `reencrypt-under-target-key → verify-hash → delete-source` であり、共通参照ガードでブロックされないこと。②`mode: 'copy'` で `delete-source` を含まない独立コピー計画になること。③`global-to-case` / `case-to-global` の全 5 アセット種別（`actor`/`law`/`pseudonym-rule`/`evidence`/`document`/`template`）で正確な `sourceScope`/`targetScope` が返ること。 |
| **`D04-F04`** | `D-04 Rev.2` | Falsification | **`case-to-case` 同一事案・欠落 ID・共通他事案参照ガード反証**: ①`direction: 'case-to-case'` で `sourceCaseId === targetCaseId`（空白トリム後一致含む）、空 `sourceCaseId`、空 `targetCaseId` を渡すと `err('INVALID_INPUT')` を返すこと。②`direction: 'global-to-case'` かつ `mode: 'move'` で他事案参照が 1 件以上残存する場合は引き続き `err('REFERENCED_BY_OTHER_CASE')`（独立コピー誘導）を返すこと。 |
| **`D05-C05`** | `D-05 Rev.3` (`src/domain/identity/__tests__/unifiedIdAndBacklinkEngine.test.ts`) | Confirmation | **全 10 種エンティティ横断逆引きクエリ（`queryBacklinksForEntity`・`REQ-125`）**: 全 10 種 ID（`E-`, `DOC-`, `MSG-`, `AGR-`, `TX-`, `EVT-`, `CLM-`, `ACT-`, `LAW-`, `DDL-`）それぞれを対象に `queryBacklinksForEntity` を実行し、`incoming`（被参照一覧）と `outgoing`（参照先一覧）が重複ゼロ・決定論ソート・サブアンカー付き参照文字列を保持して返ること。未参照エンティティでは `{ incoming: [], outgoing: [], totalCount: 0 }` を返すこと。 |
| **`D05-F05`** | `D-05 Rev.3` | Falsification | **逆引きクエリの不正 ID・自己参照・論理削除レコード混入反証**: 空文字・規定外形式 ID（例 `'INVALID-1'`）・空白のみ ID を渡すと `err('INVALID_INPUT')`。自己参照エッジ/参照は除外または不変条件エラーとして循環無限ループを起こさないこと。入力グラフ非破壊であること。 |
| **`D08-C05`** | `D-08 Rev.3` (`src/domain/evidence/__tests__/redactionRecipeEngine.test.ts`) | Confirmation | **黒塗り根拠法令 `basisLawId`・矢印 `arrows[]`・テキスト注釈 `annotations[]` の検証＆サマリ（`REQ-126`）**: ①黒塗り矩形へ `basisLawId: 'LAW-001'` を付与した場合、`validateRedactionRecipe` が合格し `summarizeProcessingForBrief` の `redactionDetails` へ根拠法令が欠落なく転写されること。②正規化座標 `[0,1]` 内の `arrows`（`fromX/fromY/toX/toY`, `#RRGGBB`, 太さ）と `annotations`（1〜200 文字、`#RRGGBB`）が検証通過し、矢印/注釈のみ存在するページでも `planPageProcessingModes` が提出物反映可能な処理計画を返すこと。 |
| **`D08-F05`** | `D-08 Rev.3` | Falsification | **矢印・注釈・根拠法令の境界外・ゼロ長・不正色コード反証**: ①ゼロ長矢印（`fromX === toX && fromY === toY`）→ `err('INVALID_INPUT')`。②座標 `< 0` または `> 1` または `NaN` → `err('INVALID_INPUT')`。③注釈本文が空/空白のみまたは `201` 文字（`200` 文字ちょうどは `ok`）→ `err('INVALID_INPUT')`。④色コードが `#RRGGBB` 以外（`'red'`, `'#fff'`, `'#GGGGGG'`）→ `err('INVALID_INPUT')`。⑤`basisLawId` が空文字または不正 ID 形式 → `err('INVALID_INPUT')`。 |
| **`D09-C05`** | `D-09 Rev.3` (`src/domain/document/__tests__/documentRevisionEngine.test.ts`) | Confirmation | **AI 指示プロンプト集の雛形化⇄個別展開（`ReusableTemplateKind`・`REQ-120`・`REQ-128`）**: ①`buildTemplateFromAiPrompt` が `kind: 'ai-prompt'` の `ReusableTemplateSpec` を生成し、`buildTemplateFromDocument` が `kind: 'document-template'` を生成すること。②`applyAiPromptTemplate` が `{{caseTitle}}` 等のプレースホルダを安全置換して展開本文と未置換変数一覧を返すこと。 |
| **`D09-F05`** | `D-09 Rev.3` | Falsification | **テンプレート種別混同・空本文・不正入力反証**: ①`kind: 'document-template'` を `applyAiPromptTemplate` へ渡すと `err('INVALID_INPUT')` で拒否すること。②空タイトル・空プロンプト本文・非オブジェクト入力で `err('INVALID_INPUT')` を返すこと。 |
| **`D11-C04`** | `D-11 Rev.2` (`src/domain/chat/__tests__/multiChatDiffEngine.test.ts`) | Confirmation | **拡充 12 種チャット媒体（`unset`/`other`/Teams/Chatwork/X・Instagram DM 等）正規化パース（`REQ-112`）**: `it.each` で全 12 種 `ChatSourcePlatform` すべてを検証し、`'unset'` および `'other'` を含む全媒体でタイムゾーン明示正規化・同一秒連投保護・差分抽出が正常完了すること。 |
| **`D11-F04`** | `D-11 Rev.2` | Falsification | **規定外チャット媒体・空ログ・タイムゾーン欠落反証**: 12 種外の文字列を `platform` へ渡すと `err('INVALID_INPUT')` で拒否しサイレント補完しないこと。 |
| **`D12-C05`** | `D-12 Rev.3` (`src/domain/finance/__tests__/contractPaymentLedgerEngine.test.ts`) | Confirmation | **拡充 10 種支払方式（`AgreementScheduleType`）＆ 16 種取引種別（`TransactionKind`）（`REQ-112`）**: ①`it.each` で全 10 種支払方式（`lump-sum`, `monthly-installment`, `bimonthly`, `quarterly`, `semiannual`, `annual`, `milestone`, `usage-based`, `other`, `unset`）の展開・手動予定案内挙動を検証（周期型は月末クランプで厳密整数円展開、出来高/従量/その他/未分類は安全に `0` 件または明示スケジュールで整合）。②全 16 種 `TransactionKind`（`'unset'`・`'other'`・相殺・遅延損害金・実費・慰謝料等含む）が台帳集計・M:N 充当で正常処理されること。 |
| **`D12-F05`** | `D-12 Rev.3` | Falsification | **規定外支払方式・規定外取引種別・小数値金額の拒否**: 10 種外の `scheduleType`、16 種外の `transactionKind`、負数/小数円の金額を渡した際に全件 `err('INVALID_INPUT')` を返すこと。 |
| **`D16-C04`** | `D-16 Rev.2` (`src/domain/timeline/__tests__/legalDeadlineEngine.test.ts`) | Confirmation | **拡充 12 種法的期限カテゴリ（`LegalDeadlineCategory`・`REQ-112`）**: `it.each` で全 12 種（`unset`, `statute-of-limitations`, `court-date`, `appeal-deadline`, `brief-submission`, `payment-due`, `objection-deadline`, `mediation-settlement`, `certified-mail-response`, `administrative-appeal`, `preservation-execution`, `other`）すべてが満了日・残日数・緊急度判定を通過すること。 |
| **`D16-F04`** | `D-16 Rev.2` | Falsification | **規定外期限カテゴリ・不正暦日の拒否**: 12 種外のカテゴリ文字列や存在しない暦日（`'2025-02-30'`）で `err('INVALID_INPUT')` を返すこと。 |
| **`D17-C04`** | `D-17 Rev.3` (`src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts`) | Confirmation | **全 12 種 `FactGraphEdgeKind`（`'unset'`, `'involves'` 含む）統一整合（`REQ-112`）**: `it.each` で全 12 種すべてが `validateGraphEdge` / `buildFactGraph` を通過し、`D-33.GraphEdgeKind` および `src/domain/contracts.ts` `GraphEdgeType` の 12 値と 1 対 1 完全一致すること。 |
| **`D17-F04`** | `D-17 Rev.3` | Falsification | **規定外エッジ種別・自己ループ・不在端点の拒否**: 12 種外文字列・自己ループ・存在しない `fromNodeId`/`toNodeId` を渡すと `err('INVALID_INPUT')` / `err('NOT_FOUND')` で拒否すること。 |
| **`D19-C05`** | `D-19 Rev.3` (`src/domain/privacy/__tests__/pseudonymMappingEngine.test.ts`) | Confirmation | **事案間仮名ルール移設/独立コピー（`applyCaseToCaseRuleMigration`）＆ インライン編集（`updateRuleInList`）（`REQ-120`）**: ①`case-A → case-B` の `mode: 'move'` で `sourceRules` から対象が除去され `targetRules` へ重複なく追加されること。②`mode: 'copy'` で `sourceRules` が非破壊のまま `targetRules` へ新 ID で複製されること。③`updateRuleInList` が対象ルールのみを不変更新し、`realName`/`pseudonym` をトリム正規化すること。 |
| **`D19-F05`** | `D-19 Rev.3` | Falsification | **仮名ルール移設/編集の重複・実名一致・不在 ID 反証**: ①移設対象 ID 不在 → `err('NOT_FOUND')`。②`updateRuleInList` で空 `realName`/空 `pseudonym`/`realName === pseudonym`/同一 `realName` 重複 → `err('INVALID_INPUT')`。③入力配列が副作用で書き換わらないこと。 |
| **`D22-C08`** | `D-22 Rev.3` (`src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts`) | Confirmation | **拡充 12 種紛争類型（`DisputeCategory`・`REQ-112`）オフラインチェックリスト**: `it.each` で全 12 種（`unset`, `loan-repayment`, `security-deposit`, `accounts-receivable`, `unpaid-wages`, `traffic-accident`, `contract-outsourcing`, `consumer-contract`, `online-defamation`, `real-estate-lease`, `family-inheritance`, `other`）を検証し、各類型が非空チェックリスト・不足警告・弁護士法 72 条免責注記を返し、`unset` 時は汎用基本確認リスト＋類型選択ガイドを返すこと。 |
| **`D22-F05`** | `D-22 Rev.3` | Falsification | **規定外紛争類型の拒否**: 12 種外の文字列を `evaluateChecklist` へ渡した際に `err('INVALID_INPUT')` を返しサイレント補完しないこと。 |
| **`D23-C05`** | `D-23 Rev.3` (`src/domain/output/__tests__/exhibitNumberingAndBriefEngine.test.ts`) | Confirmation | **実 `CLM-` 認否連動の被告答弁書草案生成（`buildDefendantAnswerDraft`・`REQ-127`）**: 実 `CLM-` レコード群（`admit` / `deny` / `unknown` / `partial` 混在＋乙号証紐づけ）を渡すと、全件が順序通りに認否区分・反論理由・引用乙号証ラベル（`乙第1号証` 等）付きで草案化され、`unansweredCount`・仮名モード時の実名非露出・弁護士法 72 条免責注記が正確に生成されること。`claims: []` の空事案時はダミー例文を捏造せず明示的な未登録案内を返すこと。 |
| **`D23-F05`** | `D-23 Rev.3` | Falsification | **被告答弁書草案の不正入力反証**: `null` 入力、規定外 `stance`/`admissionStatus`、空の `caseTitle` に対して `err('INVALID_INPUT')` を返し例外を投げないこと。 |
| **`D30-C08`** | `D-30 Rev.3` (`src/domain/config/__tests__/vaultConfigPolicy.test.ts`) | Confirmation | **再認証切替パス不要化・保護操作別認証マトリクス・ロック 2 方式記述子・約 5 秒緩やか配色フェード（`REQ-114`・`REQ-116`）**: ①`evaluateReauthPolicyTransition` の 5×5 全 25 組すべてで `requiresPassphraseConfirmation === false` であり、厳格化（`rank(next) < rank(current)`）および `next === 'always'` 時のみ `shouldClearExistingReauthSession === true` であること。②`evaluateProtectedActionReauth` の 4 操作マトリクス：`permanent-delete` は猶予状態にかかわらず常に `requiresPassphrase: true`、`full-unlock` は常に `requiresPassphrase: true`、`reveal-real-names` と `dismiss-privacy-cover` は有効猶予内なら `false`・失効/`always`/未認証なら `true`。③`listLockModeDescriptors()` が `privacy-cover`（一時カバー・鍵維持・猶予適用）と `full-lock`（完全ロック・鍵即時 Zeroize・常時パス必須）の 2 件を返すこと。④`resolveThemeTransitionTiming(false)` → `{ durationMs: 4800, cleanupMs: 5100, reducedMotion: false }`、`resolveThemeTransitionTiming(true)` → `{ durationMs: 300, cleanupMs: 400, reducedMotion: true }`。 |
| **`D30-F06`** | `D-30 Rev.3` | Falsification | **`evaluateProtectedActionReauth` の不正アクション・未来時刻・非 boolean 反証**: 規定外 `action`（`field: 'action'`）、規定外 `preset`（`field: 'preset'`）、未来時刻 `lastVerifiedAtMs > nowEpochMs`（`field: 'lastVerifiedAtMs'`）、負数/`NaN` の `nowEpochMs` で全件 `err('INVALID_INPUT')` を返すこと。`resolveThemeTransitionTiming` への非破壊・決定論性を確認。 |
| **`D33-C29`** | `D-33 Rev.12` (`src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | **4 スコープ 22 画面フラット左サイドバー IA（`REQ-118`・`REQ-120`・`REQ-123`・`REQ-128`）**: `listUnifiedSidebarItems()` が重複ゼロのちょうど **22 項目**（`workspace` 8：`graph`, `evidence`, `timeline`, `payments`, `law-ai`, `output`, `workspace-settings`, `workspace-trash` / `cross-scope` 5：`cross-pseudonyms`, `cross-actors`, `cross-laws`, `cross-assets`, `cross-templates` / `global` 3：`global-ai`, `global-sync`, `global-vault` / `guide` 6：`help-guide`, `help-security`, `help-modes`, `help-faq`, `overview`, `guest-share`）を返し、全 22 項目のラベル・説明に内部 ID（`REQ-*`/`D-*` 等）および「本体」が含まれないこと。 |
| **`D33-C30`** | `D-33 Rev.12` | Confirmation | **独立未作成 TOP / 未解錠ゲート判定（`resolveShellPresentationMode`・`REQ-119`）**: ①`requestedGuestShare: true` → `'standalone-guest-share'`（`showWorkspaceSidebar: false, showWorkspaceHeader: false`）。②未作成（`hasExistingVault: false`）＋`requestedPage: 'landing'` → `'standalone-landing'`（`defaultViewId: 'overview'`、サイドバー/ヘッダー非表示）。③未作成＋`requestedPage: 'app'` → `'standalone-vault-gate'`（`gateMode: 'create-only'`、サイドバー/ヘッダー非表示）。④作成済・未解錠（`isUnlocked: false`）＋`requestedPage: 'app'` → `'standalone-vault-gate'`（`gateMode: 'unlock-only'`、サイドバー/ヘッダー非表示）。⑤未解錠＋`requestedPage: 'help'` → `'standalone-help'`（サイドバー/ヘッダー非表示）。⑥解錠済（`isUnlocked: true`）＋`requestedPage: 'app'` → `'unified-workspace-shell'`（`showWorkspaceSidebar: true, showWorkspaceHeader: true, gateMode: 'workspace'`）。 |
| **`D33-C31`** | `D-33 Rev.12` | Confirmation | **グローバルヘッダー左寄せ 5 項目（即時発動ゼロ・説明付きメニュー強制）＆ モバイル下部タブバー（`REQ-115`・`REQ-123`）**: ①`listGlobalHeaderLeftMenus()` が厳密順 5 件（1:`lock`［`iconOnly: true`］, 2:`name-display`［`iconOnly: true`］, 3:`reauth`［`iconOnly: true`］, 4:`workspace`［`iconOnly: false`］, 5:`current-menu`［`iconOnly: false`］）を返し、全 5 件が `triggersImmediateAction: false`・`opensExplanatoryMenu: true`・非空 `ariaLabel`/`title`/`description` を持つこと。②`listMobileBottomTabs()` が全項目 `minTouchTargetPx === 44`、クイック `+ 登録` アクション 1 件を含み、`UNIFIED_SHELL_LAYOUT.mobileBottomBarHeightPx === 64`・`mobileStickyMaxViewportRatio === 0.15`・`minTouchTargetPx === 44` を満たすこと。 |
| **`D33-F14`** | `D-33 Rev.12` | Falsification | **`resolveShellPresentationMode`・`buildUnifiedBreadcrumb`（22 画面）・`resolveUnifiedShellInitialView` 全 4 分岐反証**: ①非オブジェクト・未知 `requestedPage`・非 boolean フラグを `resolveShellPresentationMode` へ渡すと `err('INVALID_INPUT')`。②`buildUnifiedBreadcrumb` が `cross-scope` 5 画面・`guide` 6 画面すべてで正しい親ラベルとリンク規則（末尾のみ `isCurrent: true`）を返し、未知 `viewId` で `err('INVALID_INPUT')`。③`resolveUnifiedShellInitialView` で未解錠時・`guide` 6 画面指定時・`lastUnlockedViewId` 有効/無効時の全 4 分岐が期待通り解決し、不正 `lastUnlockedViewId` で `err('INVALID_INPUT')`。 |
| **`D35-C23`** | `D-35 Rev.5` (`src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`) | Confirmation | **未分類ノード AI 自動分類提案（全 9 系統分類＋12 種エッジ）＆ 公式ヘルプ KB 内部 ID ゼロ（`REQ-112`・`REQ-117`）**: ①`propose_create_node` / `propose_update_node` / `propose_update_evidence_presentation_meta` が拡充 9 系統の有効分類値（`actorKind`, `deadlineCategory`, `scheduleType`, `transactionKind`, `evidenceCategory`, `documentCategory`, `disputeType` 等）および 12 種 `GraphEdgeKind`（`'involves'` 含む）をすべて受理・正規化すること。②`listShokobanHelpTopics()` の全トピック（`title`, `summary`, `steps`, `keywords`, `relatedViewLabels` 等全文字列フィールド）に内部管理 ID 正規表現（`REQ-\d+`, `\b[DOBA]-\d{2}\b`, `Phase\s*\d`, `SSOT`, `Rev\.\d+`, `本体`）が **0 件** であり、v1.6 新機能（横断管理ハブ 5 領域・一時カバー/完全ロック・仮名→実名パス認証・約 5 秒配色フェード）を網羅していること。 |
| **`D35-F11`** | `D-35 Rev.5` | Falsification | **不正分類値・規定外エッジ種別・禁止キー混入反証**: `propose_create_node` / `propose_update_node` へ規定外の `actorKind`/`deadlineCategory`/`scheduleType`/`transactionKind`/`connectEdgeType` を渡した場合、`err('INVALID_INPUT')` で厳格拒否しサイレント補完しないこと。 |
| **`S01-C03`** | `S-01` (`src/store/services/__tests__/actorMigrationPlanner.test.ts`) | Confirmation | **人物マスタ独立コピー `'copied'` モード＆口座メモ `bankAccountMemo` 保持（`REQ-120`・`REQ-128`）**: ①`mode: 'copy'`（参照有無にかかわらず明示的独立コピー）で `outcome.mode === 'copied'` となり、移設元リスト無傷かつ移設先へ新 ID で複製されること。②`bankAccountMemo` が共通⇄事案・事案間移設および独立コピーを通じて 1 文字も欠落せず保持されること。 |

#### (B) 境界アダプタ・調停オーケストレータ（`B-09`, `O-01`, `O-02`, `O-04`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`B09-C05`** | `B-09 Rev.2` (`src/adapters/media/__tests__/b09BrowserOcrAndPdfInspectAdapter.test.ts`) | Confirmation | **黒塗り・赤枠・矢印・テキスト注釈の物理ラスタライズ焼き込み（`REQ-126`）**: Canvas 2D コンテキストモックへ `redactionBoxes`＋`highlightBoxes`＋`arrows`（矢印線＋先端ポリゴン）＋`annotations`（背景＋テキスト描画）を含む加工レシピを渡し、全要素がピクセル座標へ正確変換されて描画メソッドが呼び出され、有効な PNG バイト列が返ること。 |
| **`B09-F05`** | `B-09 Rev.2` | Falsification | **不正矢印/注釈レシピまたは Canvas 未対応環境時の防御的エラー**: ゼロ長矢印・範囲外座標・Canvas `getContext('2d') === null` 時に例外をリークさせず `err('INVALID_INPUT')` / `err('EXTERNAL_FAILURE')` を返すこと。 |
| **`O01-C06`** | `O-01 Rev.3` (`src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`) | Confirmation | **一時プライバシーカバー（鍵維持）vs 完全ロック（即時鍵 Zeroize）完全分離（`REQ-116`）**: ①`enterPrivacyCover()` 実行後、`session.status === 'privacy-covered'` かつ `MVK/GLK/CK` バッファが全バイト 0 化されず保持され、`dismissPrivacyCover()` が有効猶予内ならパスフレーズ不要・失効/`always` 時は `verifyMasterPassphrase` 成功後に即座に `'unlocked'` へ復帰すること。②`lockVault()`（完全ロック）実行後は `MVK/GLK/CK` が即座に全バイト `0`（Zeroize）され、猶予タイマーが `5m`/`until-lock` であっても `dismissPrivacyCover()` は拒否され完全解錠（パスフレーズ必須）が必要になること。 |
| **`O01-F06`** | `O-01 Rev.3` | Falsification | **一時カバー解除・誤パスフレーズ・未解錠状態遷移の反証**: ①未解錠状態で `enterPrivacyCover()` → `err('AUTHORIZATION_DENIED')`。②猶予失効中または `'always'` 設定時の `dismissPrivacyCover()` にパスフレーズ未提供・誤パスフレーズを渡すと `err('AUTHENTICATION_FAILED')`（または `err('AUTHORIZATION_DENIED')`）でカバー解除を拒否し、検証用一時鍵は `finally` で確実に Zeroize されること。 |
| **`O02-C06`** | `O-02 Rev.3` (`src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`) | Confirmation | **事案間移設（`O02MigrateMasterAssetInput` `case-to-case`）・事案間仮名ルール移設・AI プロンプト雛形双方向変換（`REQ-120`・`REQ-128`）**: ①`migrateMasterAsset({ direction: 'case-to-case', sourceCaseId: 'case-A', targetCaseId: 'case-B', ... })` が確認承認→`D-04` 計画→`CK_B`＋`AadContext(case-B)` 再暗号化→前後ハッシュ検証→永続化→RAM 検索インデックス再構築を一貫実行すること。②`migratePseudonymRuleBetweenCases` の `move`/`copy` 双方。③`convertAiPromptToGlobalTemplate`（仮名化適用＋残存 PII 警告付 `GLK` 保存）＆ `applyGlobalAiPromptTemplate` の往復整合。 |
| **`O02-F06`** | `O-02 Rev.3` | Falsification | **未承認・同一事案・種別不一致・再暗号化途中失敗時のロールバック反証**: ①確認モーダル未承認で全越境操作が `err('AUTHORIZATION_DENIED')`。②`sourceCaseId === targetCaseId` で `err('INVALID_INPUT')`。③`document-template` を `applyGlobalAiPromptTemplate` へ渡すと `err('INVALID_INPUT')`。④移設先書込失敗時に移設元 `case-A` データが 1 バイトも削除されないこと。 |
| **`O04-C19`** | `O-04 Rev.6` (`src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **BYO-AI 9 大気づき・検証モード復元（`fact-vs-speculation` / `objective-rewrite`・`REQ-127`）**: `listCanonicalAiInsightModes()` が順序 1〜9 のちょうど 9 モードを返し、⑧`fact-vs-speculation`（事実と推測/憶測の分離チェック）および⑨`objective-rewrite`（感情的表現の客観的リライト）それぞれで弁護士法 72 条非弁禁止指示が含まれ、クラウド実行時は `D-19` 仮名化＆トークン往復復元が一貫動作すること。 |
| **`O04-F13`** | `O-04 Rev.6` | Falsification | **未承認クラウド送信・未知モード ID の拒否**: `fact-vs-speculation` / `objective-rewrite` を外部クラウド未承認で実行すると `B-08` 未呼出で `err('AUTHORIZATION_DENIED')`、未知モード ID は `err('INVALID_INPUT')` を返すこと。 |

#### (C) ストア・UI コンポーネント・E2E 主要 6 シナリオ・恒久静的 CI ガード（`REQ-111`〜`REQ-128`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`SLICE-C10`** | `useSessionSlice` (`src/store/slices/__tests__/useSessionSlice.test.ts`) | Confirmation | **再認証パス不要切替・仮名→実名パス必須ゲート・一時カバー/完全ロック分離（`REQ-116`）**: ①再認証プリセット `'always' → 'until-lock'`（緩和）がパスフレーズ入力なしで即時反映されること、逆に `'until-lock' → '5m'`（厳格化）および `'5m' → 'always'` で即時反映＋`lastReauthVerifiedAtMs` が `null` クリアされること。②実名→仮名切替はパス不要で即時切替、仮名→実名復帰（通常ヘッダー・プレゼン画面・ストア直接呼び出し全経路）は有効猶予内なら通過・失効/`always`/未認証時はパスフレーズ未提供/誤入力で **絶対に `'real'` へ遷移せず拒否** されること。③一時カバー中は鍵保持＆猶予内復帰可、完全ロックは鍵破棄＆猶予クリア。 |
| **`SLICE-C11`** | `useAiLegalSlice` (`src/store/slices/__tests__/useAiLegalSlice.test.ts`) | Confirmation | **未分類ノード AI 自動分類提案の適用＆ 1 クリック Undo（`REQ-112`）**: `actorKind: 'unset'` / `transactionKind: 'unset'` / `deadlineCategory: 'unset'` / `scheduleType: 'unset'` の各ノードに対し AI 提案で具体分類へ更新したのち、`undoAiConsultantProposal` を実行すると `AiConsultantLegacyGraphUndoRef` の新 4 フィールドにより厳密に `'unset'` へ復元されること。 |
| **`SLICE-C12`** | `useWorkspaceSlice` (`src/store/slices/__tests__/useWorkspaceSlice.test.ts`) | Confirmation | **共通⇄事案 5 領域横断操作＆事案間（`case-A ⇄ case-B`）移設・独立コピー＆人物口座メモ永続化（`REQ-120`・`REQ-128`）**: 仮名ルール・人物/組織（`bankAccountMemo` 付）・保存法令・基礎証跡/文書・テンプレート/AI プロンプト集の全 5 領域で「共通→事案」「事案→共通」「事案 A→事案 B」の移設/独立コピーがストア状態へ正確に反映され、全事案の優先クラウド上書き設定が横断一覧で参照・更新できること。 |
| **`UI-C04`** | `src/components/modeless/__tests__/modelessDraftPreservation.test.ts`（新規） | Confirmation | **モーダレス窓・ノード編集フォームの最小化／最大化／画面幅切替時の入力状態完全保持＆単一マウント保証（`REQ-111`）**: ①`ModelessWindowFrame` の最小化時に子コンテンツがアンマウントされず CSS 視覚隠蔽（例：`hidden` / 非アンマウント）で DOM と React ローカル state（入力途中テキスト・未保存分類選択等）が 100% 保持され、復元後に 1 文字も消えていないこと。②最大化トグルおよびウィンドウ幅切替（PC ⇄ モバイル幅）で `ModelessWindowHost` が二重マウントを起こさず単一インスタンスを維持すること。 |
| **`UI-C05`** | `src/components/ui/__tests__/v16LayoutAndHeaderInvariants.test.ts`（新規） | Confirmation | **キャンバス 2 メニュー非重複・約 5 秒配色フェード CSS・3 ゾーンヘッダー＆左 5 項目説明メニュー・操作ガイド/FAQ フラット化・独立 TOP・初回金庫作成カスタマイズ UI（`REQ-113`・`REQ-114`・`REQ-115`・`REQ-118`・`REQ-119`・`REQ-124`）**: ①`NodeGraphView` 上部の 2 収納メニュー（`toolbar` / `filter`）が同時展開時に同一座標 `absolute`/`fixed` で重ならず通常フロー縦積み（`flex-col` 等）で配置される構造検証。②`index.css` に配色切替クラス（例 `theme-transitioning`）用の `4800ms` 緩速トランジションおよび `@media (prefers-reduced-motion: reduce)` 短縮規則が定義されていること。③`AppShell` ヘッダーが左（5 項目すべて説明付き選択メニュー・即時発動ボタンゼロ）・中央（検索）・右（AI 相談・設定）の 3 ゾーン構成であること。④`HelpPage` / `BuiltInUserGuide` に二重ネストタブや全トピック縦連結詰め込みが残存していないこと。⑤`VaultGateScreen` の初回金庫作成画面に運用モード・自動ロック時間・Argon2id プリセット/カスタム設定 UI が存在すること。 |
| **`UI-C06`** | `src/components/ui/__tests__/v16RegressionAndStaticGuards.test.ts`（新規） | Falsification | **UI・公式ヘルプ KB 内部管理 ID 露出ゼロ恒久ガード（`REQ-117`・`REQ-122`）**: ①`src/components/**`（テストファイル除く全 TSX/TS）のユーザー表示文字列および `src/domain/ai/shokobanHelpKnowledgeBase.ts` 全文を走査し、`REQ-\d+`・`\b[DOBA]-\d{2}\b`・`Phase\s*\d`・`\bSSOT\b`・`Rev\.\d+`・不適切語「本体」が **0 件** であることを厳密検証。②`scripts/check-architecture.mjs` 自体が上記の禁止パターンを違反検出した際に非 0 終了コードを返すことを合成入力で反証テストする。 |
| **`E2E-C01`** | `src/store/__tests__/v16UserJourneysE2E.test.ts`（新規） | Confirmation | **主要 6 利用者シナリオ・動線貫通テスト（`REQ-121`・`REQ-122`）**: ①**シナリオ 1（初回未作成→TOP→金庫作成カスタマイズ→初回事案作成）**: 独立 TOP（ワークスペースシェル非表示）→`VaultGateScreen` で運用モード/自動ロック/Argon2id 指定作成→解錠後統合シェル遷移。②**シナリオ 2（ノード追加→未分類保存→窓最小化/復元で入力保持→AI 自動分類提案承認→Undo）**: 入力値消失ゼロ＋未分類→分類→Undo で `'unset'` 復帰。③**シナリオ 3（仮名 ON→実名表示復帰パスフレーズ認証→一時カバー→猶予内復帰→完全ロック→鍵 Zeroize 確認）**: 再認証タイマー切替はパス不要・実名復帰はパス必須・完全ロック後は猶予無効。④**シナリオ 4（共通⇄事案 5 領域横断管理ハブ＋事案間 `case-A ⇄ case-B` 移設/独立コピー＋AI プロンプト雛形化）**: 5 領域すべてで往復整合・他事案参照ガード動作。⑤**シナリオ 5（原本 `E-` 登録→黒塗り根拠法令/矢印/注釈レシピ→全 10 種逆引き→提出物出力＆実 `CLM-` 連動被告答弁書＆BYO-AI 9 大モード）**: 原本ハッシュ不変＋根拠法令/矢印/注釈反映＋実 `CLM-` 認否連動。⑥**シナリオ 6（ゴミ箱論理削除→現物目視プレビュー＋パスフレーズ確認完全消去）**: 誤パスでは 1 バイトも削除されず、正パス時のみ完全消去。 |

### 30.3 11 項目エッジケースチェックリスト（v1.6）
- [x] **#1 Null / Empty / Blank**: 空 `sourceCaseId`/`targetCaseId`、空 `basisLawId`、空注釈本文、空 `realName`/`pseudonym`、空 `claims` 時の被告答弁書、空 `lastUnlockedViewId`（`D04-F04`, `D05-F05`, `D08-F05`, `D19-F05`, `D23-C05`, `D33-F14`）
- [x] **#2 最小値 / 最大値 / 範囲外**: 注釈文字数 `200`/`201`、座標 `[0, 1]` 境界外（`-0.01`/`1.01`）、ゼロ長矢印、配色フェード `4800ms/5100ms` vs `300ms/400ms`、モバイルタッチ領域 `44px`・固定バー高さ `64px`/`<=15%`、22 ビュー・5 左メニュー・9 AI モード・12 エッジ種（`D08-F05`, `D30-C08`, `D33-C29`, `D33-C31`, `O04-C19`）
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**: 不正色コード（`#fff`/`red`）、不正暦日（`2025-02-30`）、未来時刻 `lastVerifiedAtMs > nowEpochMs`、不正統一 ID 形式、全 9 系統規定外列挙値（`D05-F05`, `D08-F05`, `D11-F04`, `D12-F05`, `D16-F04`, `D17-F04`, `D22-F05`, `D30-F06`, `D35-F11`）
- [x] **#4 重複データ / 一意性制約違反**: 22 サイドバー `viewId` 重複ゼロ、`case-to-case` 同一事案（`sourceCaseId === targetCaseId`）拒否、仮名ルール同一 `realName` 重複・`realName === pseudonym` 拒否、自己ループエッジ拒否（`D04-F04`, `D17-F04`, `D19-F05`, `D33-C29`）
- [x] **#5 競合状態 / 同時更新 / 不変性**: 窓最小化・最大化・画面幅切替時の未保存入力 state 非消失＆単一マウント維持、厳格化切替時の再認証セッション即時クリア、入力グラフ/ルール配列非破壊、独立コピー時の移設元完全無傷（`UI-C04`, `SLICE-C10`, `D19-F05`, `S01-C03`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: 事案間移設時の移設先書込失敗における移設元無傷ロールバック、Canvas 未対応環境時の型安全 `err` 返却（`O02-F06`, `B09-F05`）
- [x] **#7 トランザクションロールバック / 整合性破綻**: 完全ロック時の `MVK/GLK/CK` 即時全バイト Zeroize、一時カバー解除失敗時の検証一時鍵 `finally` Zeroize、未分類 AI 自動分類の 1 クリック Undo で厳密 `'unset'` 復帰（`O01-C06`, `O01-F06`, `SLICE-C11`）
- [x] **#8 外部サービス障害 / オフライン**: 拡充 12 種紛争類型チェックリストの完全オフライン完結、実 `CLM-` 連動被告答弁書の完全ローカル生成（`D22-C08`, `D23-C05`）
- [x] **#9 権限エラー / 期限切れ / 論理削除**: 仮名→実名切替の全経路パスフレーズ必須ゲート、完全消去の猶予無視常時パス必須、確認モーダル未承認での全越境移設ブロック、外部クラウド未承認での 9 大 AI モードブロック（`D30-C08`, `O02-F06`, `O04-F13`, `SLICE-C10`）
- [x] **#10 大容量データ / レイアウト破綻防止**: 22 ビュー・5 横断ハブ・2 キャンバスメニュー同時展開時の非重複縦積みレイアウト、モバイル下部タブバー 15% 専有上限（`UI-C05`, `D33-C31`）
- [x] **#11 セキュリティ攻撃ベクトル**: 仮名→実名切替のバイパス阻止（ヘッダー・プレゼン・ストア全経路）、一時カバーと完全ロックの鍵ライフサイクル厳密分離、AI プロンプト雛形化時の仮名化＆残存 PII 検知、ユーザー向け UI・公式ヘルプ KB からの内部管理 ID 露出ゼロ恒久静的 CI ガード（`D30-C08`, `O01-C06`, `O02-C06`, `SLICE-C10`, `UI-C06`）

### 30.4 Mutation Testing 観点自己レビュー（v1.6）
- `ModelessWindowFrame` で最小化時に `{!win.minimized && children}` のように条件レンダリングへ戻す（アンマウントしてしまう）変異は、`UI-C04` の入力値残存アサーションで確実に殺傷。
- `D-30.evaluateReauthPolicyTransition` で緩和時に誤って `requiresPassphraseConfirmation: true` を残す変異、または `evaluateProtectedActionReauth` で `permanent-delete` に猶予を適用して `requiresPassphrase: false` にしてしまう変異は、`D30-C08` と `SLICE-C10` で確実に殺傷。
- `O-01` で一時プライバシーカバー時に鍵を Zeroize してしまう（復帰不能）変異、または完全ロック時に鍵 Zeroize を忘れる変異は、`O01-C06` のバッファバイト検査で確実に殺傷。
- `D-33.listGlobalHeaderLeftMenus` で左寄せ 5 項目のいずれかを `triggersImmediateAction: true` にする変異、または `resolveShellPresentationMode` で未作成時に `showWorkspaceSidebar: true` を返す変異は、`D33-C30` と `D33-C31` で確実に殺傷。
- `D-04` / `O-02` で `case-to-case` 移設時に誤って共通参照ガードをかけてブロックしてしまう変異、または `sourceCaseId === targetCaseId` を素通しする変異は、`D04-C04`・`D04-F04`・`O02-F06` で確実に殺傷。
- `D-08` / `B-09` でゼロ長矢印や `#fff` を黙って許容する変異、または `basisLawId` を証拠説明書サマリから落とし忘れる変異は、`D08-C05`・`D08-F05`・`B09-C05` で確実に殺傷。
- `D-23.buildDefendantAnswerDraft` で `claims` が空のときにダミー例文を捏造する変異、または `partial` 認否を落とす変異は、`D23-C05` で確実に殺傷。
- `src/components/**` や `shokobanHelpKnowledgeBase.ts` に `（REQ-115）` や `D-33` を 1 箇所でも混入させる変異は、`UI-C06` および `scripts/check-architecture.mjs`（`npm run lint:arch`）で確実に殺傷。

### 30.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-111`〜`REQ-128`）
- **新規・更新テストファイル（Phase 5 Red → Phase 6 Green）**:
  - Domain / Service: `crossCaseMigrationPlanner.test.ts`（`D-04`）、`unifiedIdAndBacklinkEngine.test.ts`（`D-05`）、`redactionRecipeEngine.test.ts`（`D-08`）、`documentRevisionEngine.test.ts`（`D-09`）、`multiChatDiffEngine.test.ts`（`D-11`）、`contractPaymentLedgerEngine.test.ts`（`D-12`）、`legalDeadlineEngine.test.ts`（`D-16`）、`factEvidenceGraphEngine.test.ts`（`D-17`）、`pseudonymMappingEngine.test.ts`（`D-19`）、`disputeProcedureGuideEngine.test.ts`（`D-22`）、`exhibitNumberingAndBriefEngine.test.ts`（`D-23`）、`vaultConfigPolicy.test.ts`（`D-30`）、`workspaceFlowAndWindowPolicy.test.ts`（`D-33`）、`aiConsultantToolEngine.test.ts`（`D-35`）、`actorMigrationPlanner.test.ts`（`S-01`）
  - Adapter / Orchestrator: `b09BrowserOcrAndPdfInspectAdapter.test.ts`（`B-09`）、`vaultSessionOrchestrator.test.ts`（`O-01`）、`caseWorkspaceOrchestrator.test.ts`（`O-02`）、`aiAndLegalGuidanceOrchestrator.test.ts`（`O-04`）
  - Store / UI / E2E / Static Guard: `useSessionSlice.test.ts`、`useAiLegalSlice.test.ts`、`useWorkspaceSlice.test.ts`、`src/components/modeless/__tests__/modelessDraftPreservation.test.ts`（新規）、`src/components/ui/__tests__/v16LayoutAndHeaderInvariants.test.ts`（新規）、`src/components/ui/__tests__/v16RegressionAndStaticGuards.test.ts`（新規）、`src/store/__tests__/v16UserJourneysE2E.test.ts`（新規）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor）**:
  - **Domain / Service**: `D-04`, `D-05`, `D-08`, `D-09`, `D-11`, `D-12`, `D-16`, `D-17`, `D-19`, `D-22`, `D-23`, `D-30`, `D-33`, `D-35`, `shokobanHelpKnowledgeBase.ts`, `actorMigrationPlanner.ts`
  - **Adapter / Orchestrator**: `B-09`, `O-01`, `O-02`, `O-04`
  - **Store**: `useSessionSlice.ts`, `useWorkspaceSlice.ts`, `useAiLegalSlice.ts`, `useSyncSlice.ts`, `vaultStore.tsx`
  - **UI Components & Styling & CI**: `App.tsx`, `AppShell.tsx`, `ModelessWindowFrame.tsx`, `ModelessWindowHost.tsx`, `ModelessWindowForms.tsx`, `NodeGraphView.tsx`, `EvidenceWorkspaceView.tsx`, `TimelinePersonOrgView.tsx`, `PaymentsLedgerView.tsx`, `AiAndLawView.tsx`, `OutputAndShareView.tsx`, `LibrarySettingsGuideView.tsx`, `CrossScopeManagementHub.tsx`（新規：全 5 領域 2 ペイン横断ハブ）, `BacklinkInspectorPanel.tsx`（新規：全 10 種逆引きパネル）, `LandingPage.tsx`, `VaultGateScreen.tsx`, `HelpPage.tsx`, `BuiltInUserGuide.tsx`, `src/index.css`, `scripts/check-architecture.mjs`

---

## 31. v1.7 テスト設計（`REQ-129`〜`REQ-136`：ヘッダー/サイドバー層制御是正・製品概要表示分離・自動ロック専用メニュー・不透明バイナリ暗号化コンテナ(`.shokoban-vault` SemVer `1.0.0`)＆全バージョン双方向互換維持層・ワークスペース完全コピー・AI 待機文言簡潔化＆リアルタイム簡易ツール通知・無日付ノード消失修正＆時系列前後関係インライン配置・AI チャット安全 Markdown＆プレビュー/ソース切替＆仮名保護コピー）

> **SSOT 基準**: `docs/SPECIFICATION.md`（v1.7・全 136 要件）・`docs/DATA_FORMAT_SPEC.md`（独立 SemVer `1.0.0`）・`docs/REQUIREMENTS_CHECKLIST.md`・`docs/INTERFACE_SPEC.md`・`docs/RESPONSIBILITY_DESIGN.md`・11 対象個別 IF 定義書（`D-04 Rev.3`, `D-28 Rev.2`, `D-30 Rev.4`, `D-33 Rev.13`, `D-34 Rev.2`, `D-35 Rev.6`, `D-36 Rev.1` 新規, `B-16 Rev.1` 新規, `O-02 Rev.3`, `O-03 Rev.2`, `O-04 Rev.7`）・`src/store/services/vaultBackupSerializer.contract.ts`（`S-02`）・`src/domain/common/contracts.ts`（Phase 2 最終再監査 10/10 Pass 確定版）。

### 31.1 Step 1（既存テスト構造・契約更新の影響分析）
- **テスト基盤**: Vitest（Node 環境＋純粋単体・契約・境界アダプタ・オーケストレータ・ストア/スライス・UI 構造検証・静的 CI ガードテスト）。AAA パターン・1 テスト 1 責務・`it.each` による列挙/境界網羅・暗号/圧縮/時刻/乱数ポート注入を徹底する。
- **既存テストの契約同期点（Phase 5 Red で必ず整合更新）**:
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`: ①`WORKSPACE_LAYER_Z_INDEX` が 12 キー→**13 キー・9 階層**（`sidebar: 36 < globalNav: 40 < mobileDrawer: 42 < headerPopover / globalNavPopover: 45`）へ改定される点、②`listGlobalHeaderLeftMenus()` が **5 項目 → 6 項目**（`reauth` の直後に `auto-lock` 追加：`lock → name-display → reauth → auto-lock → workspace → current-menu`）へ拡張される点、③`resolveOverviewPresentationMode` 新設を同期。
  - `src/domain/backup/__tests__/vaultBackupSerializer.test.ts` および `src/store/services/__tests__/vaultBackupSerializer.test.ts`（`S-02`）: 旧 `.shokoban-vault.json`（v1 / v2）互換テストを **廃止・拒否テストへ置換** し、`.shokoban-vault` バイナリフォーマット SemVer `1.0.0` 契約（`D-28 Rev.2`）へ完全移行。
  - `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`: 旧 JSON バックアップテストを `exportFullEncryptedBackup` / `restoreFullEncryptedBackup`（`B-16` バイナリコンテナ＋事前パスフレーズ検証＋未キャッシュ原本クラウド回収＋`missingBlobKeys` 明示開示＋Authenticate-then-Write）へ同期。
  - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`: `D-34 Rev.2` で全 12 種 `PerspectiveEdgeKind` 受理および時系列インライン相対無日付ノード配置へ拡張（既存「無アンカー無日付ノードは `undatedRailItems` へ入る」不変条件は完全維持）。
  - `src/components/ui/__tests__/v16LayoutAndHeaderInvariants.test.ts`: グローバルヘッダー左メニュー件数検証を 5 項目 → **6 項目**（`auto-lock` 追加・即時発動ゼロ）および `sidebar (36) < globalNav (40) < headerPopover (45)` 階層検証へ同期。

### 31.2 Stage A（Confirmation：仕様準拠・正常系・境界値）＆ Stage B（Falsification：反証・異常系・セキュリティ攻撃ベクトル）マトリクス

#### (A) 純粋ドメイン部品 ＆ サービス層（`D-33`, `D-30`, `D-28`, `S-02`, `D-04`, `D-35`, `D-34`, `D-36`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`D33-C32`** | `D-33 Rev.13` (`src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | **レイヤー階層 13 キー・9 階層＆製品概要 2 表示モード＆左 6 項目ヘッダー（`REQ-129`・`REQ-130`・`REQ-131`）**: ①`WORKSPACE_LAYER_Z_INDEX` がちょうど 13 キーを持ち、`floatingPopover(35) < sidebar(36) < globalNav(40) < mobileDrawer(42) < headerPopover(45) === globalNavPopover(45) < modal(50)` の狭義単調増加（ヘッダーポップオーバーがサイドバーより厳密上位）を満たすこと。②`resolveOverviewPresentationMode(false)` → `mode: 'standalone-landing-page'`, `showMarketingHero: true`, `showTopEntryCta: true`, `showStandaloneFooter: true`, `maxWidthClass: 'max-w-6xl'`；`resolveOverviewPresentationMode(true)` → `mode: 'embedded-guide-document'`, `showMarketingHero: false`, `showTopEntryCta: false`, `showStandaloneFooter: false`, `maxWidthClass: 'max-w-5xl'`。③`listGlobalHeaderLeftMenus()` が厳密順 6 件（`lock`, `name-display`, `reauth`, `auto-lock`, `workspace`, `current-menu`）を返し、`auto-lock` が `reauth` の直後・`iconOnly: true`・全 6 件が `triggersImmediateAction: false`・`opensExplanatoryMenu: true` かつ内部管理 ID ゼロであること。 |
| **`D33-F15`** | `D-33 Rev.13` | Falsification | **`resolveOverviewPresentationMode` 非 boolean 入力反証**: `undefined` / `null` / `'true'` / `1` を渡した場合、`err('INVALID_INPUT')` を返し暗黙 truthy 変換しないこと。 |
| **`D30-C09`** | `D-30 Rev.4` (`src/domain/config/__tests__/vaultConfigPolicy.test.ts`) | Confirmation | **自動ロック 5 プリセット一覧＆再認証タイマーとの役割対比説明（`REQ-131`）**: ①`listAutoLockPresets()` が `AUTO_LOCK_PRESET_MINUTES`（`[5, 15, 30, 60, 120]`）に一致する厳密 5 件を昇順で返し、全件に非空 `label`/`shortLabel`/`description` を持つこと。②`describeSecurityTimerRoles()` が 6 フィールド（`autoLockTitle`, `autoLockSummary`, `autoLockBehavior`, `reauthTitle`, `reauthSummary`, `reauthDifferenceNote`）すべて非空で、無操作ロック時の鍵即時 Zeroize と再認証猶予タイマーの違いを説明し、内部 ID（`REQ-*`/`D-*` 等）を含まないこと。 |
| **`D30-F07`** | `D-30 Rev.4` | Falsification | **自動ロック時間境界値・不変性反証**: `validateAutoLockMinutes` が `0` / `121` / `15.5` / `NaN` を `err('INVALID_INPUT')` で拒否し、最小 `1`・最大 `120`・5 プリセット全値（`5, 15, 30, 60, 120`）がすべて `ok` を返すこと。`listAutoLockPresets()` 返却値の変更が次回呼び出しへ影響しないこと。 |
| **`D28-C01`** | `D-28 Rev.2` (`src/domain/backup/__tests__/vaultBackupSerializer.test.ts`) | Confirmation | **SemVer 解析/整形・14B 共通プレフィックス・152B 外層ヘッダ Big-Endian 往復・64KiB パディング往復（`REQ-132`）**: ①`parseDataFormatSemVer('1.0.0')` → `{ major: 1, minor: 0, patch: 0 }`、`formatDataFormatSemVer` で `'1.0.0'` へ厳密復元。②`serializeOuterHeaderV1` が厳密 `152` バイトを生成し、先頭 8B が `SHKBVLT\0`、バイト `[8..13]` が Big-Endian SemVer、`[14..15]` 予約 2B が `0x0000`、`parseContainerVersionPrefix` が先頭 14B のみから `{ formatVersion: '1.0.0', versionTuple }` を抽出し、`parseOuterHeader` が全フィールド（Argon2id 3 パラメータ・32B salt・32B HKDF salt・12B IV・24B Nonce・uint64 `outerCiphertextLength`）を 1 ビットも違わず復元すること。③`padOuterPlaintext` / `unpadOuterPlaintext` が `0` バイト・`1` バイト・`65532` バイト（ちょうど境界）・`65533` バイト（次ブロック繰上）・`200000` バイトすべてで `blockSize` の厳密倍数化＆完全往復すること。 |
| **`D28-C02`** | `D-28 Rev.2` | Confirmation | **内層 52B ヘッダ＋生バイナリ Blob フレーム（Base64 膨張ゼロ）＋`manifestSha256` 検証＆参照 Blob 収集（`REQ-132`）**: ①複数原本 Blob（バイナリ非 UTF-8 バイト列含む）と複数事案を含む `CanonicalVaultBackupBundle` を `prepareInnerPayloadV1` → `assembleInnerPayloadV1` → `parseInnerHeaderV1` → `decodeAndVerifyInnerPayloadV1` で往復し、全 `header`/`encryptedGlobal`/`encryptedCases`/`encryptedBlobs` が完全一致すること。②`rawBlobFramesBytes` が Base64 ではなくデコード済み生バイナリ格納であり、JSON 内の `encryptedBlobs` へ生暗号文が重複格納されていないこと。③`collectReferencedBlobKeys` が `null`/`undefined`/空白を除外し重複排除＆決定論ソートで全参照キーを返すこと。 |
| **`D28-F01`** | `D-28 Rev.2` | Falsification | **旧 `.shokoban-vault.json` 拒否・不正マジック・未対応 SemVer・152B ヘッダ改ざん/余剰末尾バイト・パディング改ざん反証**: ①旧 `.shokoban-vault.json` UTF-8 バイト列（`{"formatVersion":1,...}` / `{"formatVersion":2,...}`）を `parseContainerVersionPrefix` / `parseOuterHeader` へ渡すと即 `err('INVALID_INPUT')` で拒否されること。②14B 未満・マジック不一致・予約バイト非 0・`outerCiphertextLength` と実バイト長不一致（欠損または 1 バイト余剰ゴミ）・不正 Argon2id パラメータ（範囲外 `memoryKiB`/`iterations`/`parallelism`）・不正 `paddingBlockSize`（`< 4096` / `> 1048576` / 非 2 の冪乗または非倍数）で全件 `err('INVALID_INPUT')`。③SemVer `'2.0.0'` や `'99.0.0'` は `parseContainerVersionPrefix` で認識されたうえで `parseOuterHeader`（V1 専用）で `err('UNSUPPORTED_FORMAT_VERSION')`。④`unpadOuterPlaintext` でパディング領域内の 1 バイトでも非 0 へ改ざん・`unpaddedLen > paddedBytes.length - 4` なら `err('INVALID_INPUT')`。 |
| **`D28-F02`** | `D-28 Rev.2` | Falsification | **内層 `manifestSha256` 改ざん・プロトタイプ汚染・サイズ上限超過・不正 SemVer 反証**: ①`decodeAndVerifyInnerPayloadV1` で `manifestSha256` 1 ビット改ざん・メタデータ JSON 1 バイト改ざん・生 Blob フレーム 1 バイト改ざん・フレーム数不一致・末尾ゴミバイトのいずれでも `err('AUTHENTICATION_FAILED')` または `err('INVALID_INPUT')` を返すこと。②`uncompressedMetaLen > 134_217_728`（128 MiB 超）で `err('SIZE_LIMIT_EXCEEDED')`。③JSON 内 `__proto__`/`constructor`/`prototype` キー混入・空文字列キー・不正 `BackupCascadeEnvelope` で `err('INVALID_INPUT')`。④`parseDataFormatSemVer` が `'01.0.0'`（先頭ゼロ）・`'1.0'`・`'1.0.0-alpha'`・`'65536.0.0'`（uint16 超過）を `err('INVALID_INPUT')` で拒否すること。 |
| **`S02-C01`** | `S-02` (`src/store/services/__tests__/vaultBackupSerializer.test.ts`) | Confirmation | **Store 層バックアップコンテナ橋渡し（`REQ-132`）**: `S-02` ヘルパが `CanonicalVaultBackupBundle` と現行ストア状態（`header`/`encryptedGlobal`/`encryptedCases`/`encryptedBlobs`）を正しく変換し、`.shokoban-vault` 拡張子・`application/octet-stream`・旧 JSON 廃止ポリシーに整合すること。 |
| **`D04-C05`** | `D-04 Rev.3` (`src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`) | Confirmation | **ワークスペース完全コピー計画（`planWorkspaceDeepCopy`・`REQ-133`）**: ①既定値検証：`includeTrash` 省略時 `false`（`isTrashed: true` の Blob を除外）、`includeAiChatHistory` 省略時 `true`、`resetSharePackages === true`、`phases` 厳密 4 段階、`rollbackPolicy === 'keep-source-untouched-and-discard-cloned-case-and-blobs'`。②`includeTrash: true` 指定時はゴミ箱内 Blob も `blobSteps` に含め、すべての `targetBlobKey` が `sourceBlobKey` と異なり `newCaseId` プレフィックスで衝突ゼロであること。③`evidenceFileCount`・`documentBlobCount`・`totalBlobCount`・`estimatedAddedBytes` が正確集計され、`storageGrowthWarning` にファイル件数・容量増大（全ファイル独立複製・約 2 倍）の説明が含まれ、内部管理 ID（`REQ-*`/`D-*` 等）が 0 件であること。 |
| **`D04-F05`** | `D-04 Rev.3` | Falsification | **ワークスペース完全コピー計画の境界・衝突・負数サイズ反証**: ①空 `sourceCaseId` / 空 `newCaseId` / 空 `newTitle` / `sourceCaseId === newCaseId` / `existingCaseIds` に `newCaseId` が既存 → すべて `err('INVALID_INPUT')` または `err('CONFLICT')`。②`blobs` 内に空 `blobKey`・重複 `blobKey`・負数または非整数の `byteLength`・不正 64/128 hex 桁ダイジェストが含まれる場合、`err('INVALID_INPUT')`。③`blobs: []`（0 ファイル事案）でも安全に `totalBlobCount: 0, estimatedAddedBytes: 0` の有効計画＋注意書きが返ること。 |
| **`D35-C24`** | `D-35 Rev.6` (`src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`) | Confirmation | **リアルタイム簡易ツール活動通知フォーマッタ（全 25 ツール＋3 フェーズ）＆ v1.7 ヘルプ KB（`REQ-134`・`REQ-136`）**: ①`it.each` で `listToolDefinitions()` の全 25 ツール×全 3 フェーズ（`started` / `completed` / `rejected`）を網羅呼び出しし、すべて例外なく `FormattedLiveToolActivity`（非空 `displayMessage`＋任意 `keyword`）を返すこと。②例：`search_egov_laws`＋`{ keyword: '民法 415条' }`＋`started` → `displayMessage` が「法令「民法 415条」を検索中...」等、`keyword: '民法 415条'` を返し、25 文字以上の長大キーワードは `AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS`（24 文字）＋`…` に安全丸めされること。③全出力に英語生ツール名（`search_egov_laws` 等）および内部 ID（`REQ-*`/`D-*` 等）が **0 件** であること。④`listShokobanHelpTopics()` に v1.7 新トピック（`.shokoban-vault` 完全バックアップ、ワークスペース完全コピー、自動ロックタイマー、無日付ノード前後関係配置、Markdown 切替/コピー）が含まれ、内部 ID 0 件であること。 |
| **`D35-F12`** | `D-35 Rev.6` | Falsification | **未定義ツール・壊れた引数・制御文字/改行入りキーワードの安全フォールバック**: `rawArguments` が `null` / プリミティブ / 循環参照風不正オブジェクト / 改行・タブ入り長大文字列・未登録ツール名（型キャスト経由）であっても例外を投げず、改行除去＆長さ丸め済みの安全な `FormattedLiveToolActivity`（生ツール名・内部 ID 非露出）を返す全域関数であること。 |
| **`D34-C05`** | `D-34 Rev.2` (`src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`) | Confirmation | **全 12 種 `PerspectiveEdgeKind` 受理＆無日付ノードの時系列インライン相対配置（`REQ-135`）**: ①`it.each` で全 12 種 `PerspectiveEdgeKind`（`unset`, `supports`, `contradicts`, `money-flow`, `legal-basis`, `hierarchy`, `causes`, `timeline-next`, `communication`, `affiliated`, `involves`, `relation`）すべてのエッジ接続で `computePerspectiveLayout` が `ok` を返し、ノード消失 0 件であること。②**両側挟み込み**（日付あり `A(2025-01-10) → 無日付 U → 日付あり B(2025-03-10)`：`timeline-next`/`causes` エッジまたは `afterNodeId`/`beforeNodeId` 指定）：`U` が `undatedRailItems` ではなく `positionedNodes` に配置され、`x(A) < x(U) < x(B)`、`isRelativeUndatedSlot === true`、非空 `inferredRangeLabel`（前後ラベルまたは日付区間）、接続エッジ `visible === true`、`summary.inlineRelativeUndatedCount === 1` となること。③**多段チェーン**（`A → U1 → U2 → B`）：`x(A) < x(U1) < x(U2) < x(B)` の厳密単調増加を維持すること。④**片側アンカー**（`A → U` で `x(A) < x(U)`、`U → B` で `x(U) < x(B)`）および**無日付同士チェーン**（`U1 → U2` で `x(U1) < x(U2)`）がいずれもキャンバス上にインライン配置されること。⑤真に無アンカーの無日付ノード `U_free` は従来通り `undatedRailItems` に格納され、`positionedNodes` へ混入しないこと。⑥インライン相対無日付ノードを `focusAnchorNodeId` に指定した場合、`highlighted === true`・隣接ノード強調・非隣接 `dimmed === true` が正常動作すること。 |
| **`D34-F05`** | `D-34 Rev.2` | Falsification | **循環グラフ・逆転日付アンカー・自己参照・ダングリング参照・規定外エッジ種別の安全処理**: ①無日付ノード同士の循環（`U1 → U2 → U1`）でも無限ループせず Kahn トポロジカル順位＋決定論タイブレーク（`lexoRank` → `id`）で有限座標へ収束すること。②逆転日付アンカー（`afterNodeId` が `2025-05-01`、`beforeNodeId` が `2025-01-01`）でも例外・負座標・消失を起こさず `after` 側直後の安全スロットへフォールバックすること。③自己参照（`afterNodeId === node.id`）および存在しない ID を指すダングリング `afterNodeId`/`beforeNodeId` は安全無視され、他アンカーがなければ `undatedRailItems` へ戻ること。④12 種外の不正 `edge.kind` は `err('INVALID_INPUT')` で厳格拒否すること。 |
| **`D36-C01`** | `D-36 Rev.1` (`src/domain/document/__tests__/safeMarkdownDocumentEngine.test.ts` 新規) | Confirmation | **安全 Markdown AST 全基本構文パース（`REQ-136`）**: 見出し（`h1`〜`h6`）、段落、太字（`**`）、斜体（`*`）、取り消し線（`~~`）、インラインコード（`` ` ``）、言語付きコードブロック（```` ```ts ````）、引用（`>`・ネスト引用）、箇条書き（`-`/`*`）＆番号付きリスト（`1.`・開始番号保持・ネストリスト）、GFM テーブル（左/中央/右揃え `alignments` 含む）、水平線（`---`）、改行、および安全な `https://`・`http://` リンク（`sanitizeLinkUrl` 通過）がすべて正確な `SafeMarkdownDocument` AST へ変換され、`neutralizedUnsafeLinkCount === 0` であること。空文字は `{ blocks: [], rawLength: 0, neutralizedUnsafeLinkCount: 0 }` を返すこと。 |
| **`D36-F01`** | `D-36 Rev.1` | Falsification | **XSS・危険 URL スキーム・生 HTML・深ネスト・長大入力・ReDoS 攻撃ベクトル反証**: ①`it.each` で `javascript:alert(1)`、`JaVaScRiPt:alert(1)`、`\tjava\nscript:alert(1)`、`vbscript:msgbox(1)`、`data:text/html,<script>alert(1)</script>`、`file:///etc/passwd`、`blob:https://example.com/x`、`//evil.example/phish`、制御文字混入 URL すべてを `sanitizeLinkUrl` が `null` 拒否し、`parseMarkdown` 内でリンク化せず通常テキストへ無害化しつつ `neutralizedUnsafeLinkCount` を正確加算すること。②生 HTML（`<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<iframe src="https://evil">`, `<svg onload=alert(1)>`）が HTML ノードを生成せずリテラルテキスト `text` ノードとしてのみ保持されること。③`> > > ...` や深いネストリスト（9 段超：`SAFE_MARKDOWN_MAX_NESTING_DEPTH = 8` 超過）がスタックオーバーフローせず安全にフラット段落/テキストへフォールバックすること。④`200_001` 文字（`SAFE_MARKDOWN_MAX_INPUT_CHARS` 超過）で `err('SIZE_LIMIT_EXCEEDED')`（ちょうど `200_000` 文字は `ok`）、非文字列入力で `err('INVALID_INPUT')`。⑤病的バックトラック誘導入力（例：`*`.repeat(10_000)、`[`.repeat(5_000) + `(`.repeat(5_000)）が線形時間（例 `< 200ms`）で完走すること。 |

#### (B) 境界アダプタ ＆ 調停オーケストレータ（`B-16`, `O-03`, `O-02`, `O-04`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`B16-C01`** | `B-16 Rev.1` (`src/adapters/backup/__tests__/vaultContainerCompatibilityCodec.test.ts` 新規) | Confirmation | **`.shokoban-vault` `1.0.0` 完全暗号化往復・ゼロメタデータ漏洩・ヘッダ事前検査（`REQ-132`）**: ①事案データ＋原本暗号化 Blob 複数個を含む `CanonicalVaultBackupBundle` を `encodeContainer` → `inspectContainerHeader` → `decodeContainer` で往復し、`detectedFormatVersion === '1.0.0'`・`bundledBlobCount` 一致・全データバイト完全一致を確認。②出力バイナリ全体を UTF-8/ASCII 走査し、事案名・`tenantUid`・`exportedAtIso`・ファイル名・Blob キー・JSON 断片が **1 バイトも平文露出しない** こと。③`getLatestFormatVersion() === '1.0.0'` および `listSupportedFormatVersions()` に `'1.0.0'` が登録されていること。 |
| **`B16-C02`** | `B-16 Rev.1` | Confirmation | **全バージョン双方向読み書き互換維持層の自動ディスパッチ証明（`REQ-132`）**: `additionalCodecs` 経由で仮想バージョン `'2.0.0'` の `VersionedVaultContainerCodec`（独自ヘッダ・独自レイアウト）を注入し、①`targetFormatVersion: '1.0.0'` 書出→自動読込（`detectedFormatVersion: '1.0.0'`）、②`targetFormatVersion: '2.0.0'` 書出→自動読込（`detectedFormatVersion: '2.0.0'`）、③`listSupportedFormatVersions()` に両バージョン含まれることを検証し、将来 `2.0.0` 追加時に `B-16` 骨格と `D-28.parseContainerVersionPrefix` が無改修で全バージョン双方向読み書きできることを証明する。 |
| **`B16-F01`** | `B-16 Rev.1` | Falsification | **152B 外層 AAD 改ざん・暗号文 1 ビット改ざん・誤パスフレーズ時の Authenticate-then-Decompress 保証＆Zeroize 保証**: ①出力コンテナの 152B 外層ヘッダ内任意 1 ビット（`paddingBlockSize` / `outerArgon2` / `outerHkdfSalt` 等）を反転、または暗号文任意 1 ビットを反転、または誤パスフレーズで `decodeContainer` を呼び出すと、すべて `err('AUTHENTICATION_FAILED')` を返し、**`deflateCodec.decompressRaw` スパイの呼出回数が厳密 `0` 回**であること（復号・認証前の解凍を物理禁止）。②成功時・失敗時（認証失敗・解凍失敗・書出失敗）のすべての経路で、`cryptoWorker` が導出した `outerKey32` バッファが `finally` で全バイト `0`（Zeroize）されていること。 |
| **`B16-F02`** | `B-16 Rev.1` | Falsification | **ZIP/DEFLATE 展開爆弾・未登録バージョン・旧 `.shokoban-vault.json`・空パスフレーズ反証**: ①`deflateCodec.decompressRaw` が `128 MiB`（`MAX_UNCOMPRESSED_META_BYTES`）超過で `err('SIZE_LIMIT_EXCEEDED')` を返した場合、`decodeContainer` が即座に `err('SIZE_LIMIT_EXCEEDED')` を伝播し OOM や後続パースへ進まないこと。②未登録バージョン（例 `'99.0.0'`）のヘッダで `inspectContainerHeader` / `decodeContainer` / `encodeContainer({ targetFormatVersion: '99.0.0' })` が全件 `err('UNSUPPORTED_FORMAT_VERSION')` を返すこと。③旧 `.shokoban-vault.json` バイト列で `err('INVALID_INPUT')`。④空/空白のみパスフレーズで KDF 呼出前に `err('INVALID_INPUT')`。 |
| **`O03-C07`** | `O-03 Rev.2` (`src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`) | Confirmation | **全アップロード原本同梱 `.shokoban-vault` エクスポート＆クラウド未キャッシュ原本自動回収＆安全リストア（`REQ-132`）**: ①`exportFullEncryptedBackup` が `verifyMasterPassphrase` 成功→ローカル `B-02` Blob 収集→ローカル未キャッシュ参照 Blob を `fetchRemoteEncryptedBlob` で自動回収→`B-16.encodeContainer` 実行→`.shokoban-vault` 拡張子ファイル名・`bundledBlobCount`・`missingBlobKeys: []` を返すこと。②一部クラウド原本がオフライン等で回収不能だった場合、サイレント欠落させず `missingBlobKeys` へ不足キー一覧を明示返却すること。③`restoreFullEncryptedBackup` が確認承認→`B-16.decodeContainer` 全検証完了後に初めて `applyRestoredVaultHeader` → `B-02` KV 書込 → `restoreEncryptedBlobs` の 3 段書込を実行すること。 |
| **`O03-F07`** | `O-03 Rev.2` | Falsification | **エクスポート本人認証失敗・必須金庫データ欠落・リストア改ざん時 Authenticate-then-Write ゼロ破壊反証**: ①`verifyMasterPassphrase` 失敗時は `B-16.encodeContainer` を 1 回も呼ばず `err('AUTHENTICATION_FAILED')`。②`getVaultKeyHeader() === null` または `encryptedGlobal` 欠落時は `err('INVARIANT_VIOLATION')`。③`restoreFullEncryptedBackup` で確認モーダル未承認 → `err('AUTHORIZATION_DENIED')`、誤パスフレーズ/改ざんコンテナ/旧 JSON ファイル時は `B-16.decodeContainer` が失敗し、**`applyRestoredVaultHeader`・`indexedDbStore.putKv`・`restoreEncryptedBlobs` の呼出回数が厳密 `0` 回**であること（既存ローカル金庫が 1 バイトも破壊されないこと）。 |
| **`O02-C07`** | `O-02 Rev.3` (`src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`) | Confirmation | **ワークスペース完全コピー（ディープコピー・非アクティブ事案含む・新 `CK_new` 隔離＆クラウド原本回収）（`REQ-133`）**: ①確認承認済みで非アクティブ事案 `sourceCaseId` に対して `deepCopyCaseWorkspace` を実行すると、`D-04.planWorkspaceDeepCopy` → `allocateAndWrapCaseKey(newCaseId)`（独立新 `CK_new`）→ ローカル未キャッシュ Blob の `fetchRemoteEncryptedBlob` フォールバック → 旧 `CK_old` 復号 → `SHA-256`/`SHA-512` 二重ハッシュ検証 → 新 `CK_new`＋`newCaseId` AAD 再暗号化 → 新 Blob 書込 → `commitDeepCopiedCase`（`shares: []` リセット・`copiedFromCaseId`/`copiedAtIso` 刻印）を一貫完走すること。②複製元事案のキー・データ・Blob が一切改変されず、複製完了後に一時 `rawCaseKey` および全平文 Blob バッファが全バイト `0`（Zeroize）されていること。 |
| **`O02-F07`** | `O-02 Rev.3` | Falsification | **ワークスペース完全コピーの未承認・不在事案・二重ハッシュ不一致/途中書込失敗ロールバック＆Zeroize 反証**: ①確認未承認 → `err('AUTHORIZATION_DENIED')`。②存在しない `sourceCaseId` → `err('NOT_FOUND')`。③2 個目の Blob で二重ハッシュ不一致（改ざん検出）または書込失敗が発生した場合、既に書込済みの 1 個目の新 Blob 削除＋`rollbackAllocatedCaseKey(newCaseId)` が実行され、**複製元事案が 100% 無傷**のままエラーが返り、かつ `rawCaseKey` と平文バッファが `finally` で確実に Zeroize されていること。 |
| **`O04-C20`** | `O-04 Rev.7` (`src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **リアルタイム簡易ツール活動通知（`onToolActivity`）＋仮名トークン復元＋事後 `toolTrace` 完全維持（`REQ-134`）**: ①複数ツール（例：`search_egov_laws`＋`get_node_detail`）が実行される AI ターンで `onToolActivity` が各ツールごとに `phase: 'started'` → `phase: 'completed'`（却下時は `'rejected'`）の厳密順序でリアルタイム発火し、既存の返却値 `outcome.toolTrace` も 1 件も欠落せず従来通り保持されること。②仮名化 ON かつ `rawArguments` に仮名トークン（`[人物A]` 等）が含まれる場合、利用者向け画面へ渡る `onToolActivity` の `displayMessage` と `keyword` の双方が `D-19.restoreAiTokens` で適切に復元され（実名表示時）、かつ UI 側の `maskText` 保護と両立すること。 |
| **`O04-F14`** | `O-04 Rev.7` | Falsification | **`onToolActivity` コールバック例外吸収・6 禁止領域ツール拒否時通知**: ①呼び出し元が渡した `onToolActivity` が同期例外を投げても AI ターン本体がクラッシュせず完走すること。②6 禁止領域ツールまたは不正引数ツールが拒否された場合、`phase: 'rejected'` で生エラー詳細や内部 ID を露出しない安全な簡易通知が送出され、書き込みは一切実行されないこと。 |

#### (C) ストア・UI コンポーネント・E2E・恒久静的 CI ガード（`REQ-129`〜`REQ-136`）

| テストID | 対象部品 / ファイル | ペルソナ | 観点・テストケース（入力 → 期待される検証項目） |
| :--- | :--- | :--- | :--- |
| **`UI-C07`** | `src/components/ui/__tests__/v17UiInvariantsAndSafeMarkdown.test.ts`（新規） | Confirmation | **ヘッダー/サイドバー層制御・製品概要 2 表示・自動ロック専用メニュー・待機文言＆リアルタイム通知＆安全 Markdown UI 構造検証（`REQ-129`〜`REQ-131`, `REQ-134`, `REQ-136`）**: ①`AppShell.tsx` がサイドバーに `WORKSPACE_LAYER_Z_INDEX.sidebar`（36）、ヘッダーに `globalNav`（40）、ヘッダードロップダウンに `headerPopover`（45）を適用し、デスクトップサイドバーがヘッダードロップダウンを覆わない構造であること。②`AppShell.tsx` グローバルヘッダー左メニューに再認証タイマー（`Clock`）と**別アイコン**（例：`Timer` / `ShieldAlert`）の「自動ロック（Zeroize）タイマー」ボタンが `reauth` の直後に配置され、クリックで即座に 5 プリセット（`5/15/30/60/120` 分）切替＋再認証タイマーとの違い説明＋`金庫・セキュリティ` 導線が表示されること。③`LandingPage.tsx` が `embeddedInUnifiedShell: true` 時にマーケティング Hero/CTA/独自フッターを出さずコンパクトなページ内ドキュメント（`max-w-5xl`）へ切り替わり、`false` 時は独立トップページ表示を維持すること。④`AiConsultantPanel.tsx` の待機表示が「`応答を生成中...`」へ簡潔化され、進行中の簡易ツール通知リストを表示しつつ、既存の折りたたみ `<details>`「ツール実行ログ（N件）」が残存していること。⑤`SafeMarkdownContent.tsx`（新規）と `AiConsultantPanel.tsx`・`AiConsultantLogViewer.tsx` の双方が `D-36` AST 経由の純粋 React レンダリング（**`dangerouslySetInnerHTML` ゼロ**）、発言単位「プレビュー ⇄ ソース」トグル（既定プレビュー）、および仮名モード時に `maskText(msg.content)` をコピーするクリップボードコピーボタンを備えること。 |
| **`UI-C08`** | `src/components/ui/__tests__/v17UiInvariantsAndSafeMarkdown.test.ts`（新規） | Confirmation | **ワークスペース完全コピー注意書きモーダル＆バイナリ `.shokoban-vault` UI 導線＆無日付ノード接続非消失（`REQ-132`, `REQ-133`, `REQ-135`）**: ①ワークスペース完全コピー UI（`WorkspaceDeepCopyModal` 等）に「すべてのファイル（写真・PDF・文書・暗号鍵）が独立複製され、データサイズがおおよそ 2 倍に膨らむ」旨の明示的注意書き・対象ファイル数・推定増加容量（MB）・`includeTrash`（既定 OFF）・`includeAiChatHistory`（既定 ON）チェックボックスが存在すること。②バックアップ画面の入出力拡張子が `.shokoban-vault`（旧 `.shokoban-vault.json` の案内・互換コードが残存していないこと）であり、出力前にマスターパスフレーズ確認を求めること。③`NodeGraphView.tsx` の時系列視点で `timeline-next` 等の接続時に無日付ノードが `D-34` 経由でインライン相対配置され消えないこと。 |
| **`UI-F01`** | `src/components/ui/__tests__/v17UiInvariantsAndSafeMarkdown.test.ts`（新規） | Falsification | **セキュリティ・静的ガード反証（`dangerouslySetInnerHTML` ゼロ・旧 JSON 廃止・内部 ID ゼロ）**: ①新規・変更する全コンポーネント（`SafeMarkdownContent.tsx` 含む）に `dangerouslySetInnerHTML`・`window.alert`・`window.confirm`・`window.open`・内部管理 ID（`REQ-\d+`, `[DOBA]-\d{2}` 等）が **0 件** であること。②`AiConsultantPanel` / `AiConsultantLogViewer` のクリップボードコピー処理がライブ仮名モード ON 時に生実名ではなく `maskText(...)` 後の文字列を渡すこと。 |
| **`E2E-C02`** | `src/store/__tests__/v17UserJourneysE2E.test.ts`（新規） | Confirmation | **v1.7 主要 4 ジャーニー貫通テスト（`REQ-132`〜`REQ-136`）**: ①**完全バックアップ往復ジャーニー**: 原本ファイル付き事案作成→マスターパスフレーズ検証→`.shokoban-vault`（`1.0.0`）エクスポート→金庫全削除→`.shokoban-vault` インポート→原本ファイルバイト＆二重ハッシュ＆全事案メタデータが 100% 復元されること。②**ワークスペース完全コピージャーニー**: 原本付き事案 A を完全コピー→事案 B 生成（新 `CK_new`・`shares: []`・`copiedFromCaseId` 記録）→事案 A のファイル削除/編集が事案 B に 1 バイトも影響しないこと（完全独立確認）。③**無日付ノード前後関係ジャーニー**: 日付ありノード A・B と無日付ノード U を作成し `A → U → B` を `timeline-next` で接続→時系列視点へ切替えても `U` が消失せず `x(A) < x(U) < x(B)` で表示されること。④**AI リアルタイム通知＆安全 Markdown ジャーニー**: AI ツール実行ターンでリアルタイム簡易通知（キーワード付き）＋事後 `toolTrace` 保持＋Markdown 応答（危険 `javascript:` リンク含む）が安全 AST としてパースされ、危険リンク無害化＆プレビュー/ソース両対応すること。 |

### 31.3 11 項目エッジケースチェックリスト（v1.7）
- [x] **#1 Null / Empty / Blank**: 空 `sourceCaseId`/`newCaseId`/`newTitle`、0 ファイル事案の完全コピー、空 Markdown 文字列、空/空白パスフレーズ、`rawArguments` が `null`/`undefined`（`D04-F05`, `D35-F12`, `D36-C01`, `B16-F02`）
- [x] **#2 最小値 / 最大値 / 範囲外**: 64KiB パディング境界（`0` / `1` / `65532` / `65533`B）、152B/52B 厳密ヘッダ長、128 MiB 解凍上限、自動ロック `1`〜`120` 分（5 プリセット）、キーワード 24 文字＋`…` 丸め、Markdown `200,000` / `200,001` 文字＆ネスト深さ `8` / `9` 段（`D28-C01`, `D28-F02`, `D30-F07`, `D35-C24`, `D36-F01`, `B16-F02`）
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**: 旧 `.shokoban-vault.json` 拒否、先頭ゼロ SemVer（`'01.0.0'`）・uint16 超過 SemVer、予約バイト非 0、余剰末尾ゴミバイト、非 UTF-8 バイナリ Blob フレーム往復、制御文字入り URL/キーワード（`D28-C02`, `D28-F01`, `D28-F02`, `D35-F12`, `D36-F01`）
- [x] **#4 重複データ / 一意性制約違反**: `newCaseId === sourceCaseId`・既存 `caseId` 重複・重複 `blobKey` 拒否、自己参照 `afterNodeId === node.id` 安全無視、6 ヘッダー左メニュー ID 一意性（`D04-F05`, `D33-C32`, `D34-F05`）
- [x] **#5 競合状態 / 同時更新 / 不変性**: ワークスペース完全コピー時の複製元 100% 非破壊（独立 `CK_new`）、`listAutoLockPresets()` / `D-34` 入力配列非破壊、プレビュー⇄ソース切替が元メッセージ本文を改変しないこと（`D30-F07`, `O02-C07`, `UI-C07`, `E2E-C02`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: クラウド未キャッシュ原本の一部取得失敗時 `missingBlobKeys` 明示開示、`onToolActivity` コールバック例外の安全吸収、非アクティブ事案コピー時のクラウドフォールバック（`O03-C07`, `O02-C07`, `O04-F14`）
- [x] **#7 トランザクションロールバック / 整合性破綻**: `O-02` 複製途中での二重ハッシュ不一致/書込失敗時の書込済新 Blob 削除＋`rollbackAllocatedCaseKey`＋複製元完全無傷、`O-03` リストア認証失敗時のローカル金庫書込 0 回保証（Authenticate-then-Write）、`B-16`/`O-02` 全経路での `finally` 鍵・平文 Zeroize（`B16-F01`, `O03-F07`, `O02-F07`）
- [x] **#8 外部サービス障害 / オフライン**: オフライン環境での `.shokoban-vault` ローカル完結バックアップ＆不足クラウド原本の明示開示、オフライン Markdown パース＆無日付ノードレイアウト完結（`O03-C07`, `D34-C05`, `D36-C01`）
- [x] **#9 権限エラー / 期限切れ / 論理削除**: バックアップ出力前のマスターパスフレーズ必須確認、リストア＆完全コピーの確認モーダル未承認拒否、完全コピー時の `includeTrash` 既定 `false` 除外および限定共有パッケージ `shares: []` 強制リセット（`D04-C05`, `O03-F07`, `O02-F07`）
- [x] **#10 大容量データ / レイアウト破綻防止**: Base64 膨張ゼロの生バイナリ Blob フレーム格納、128 MiB 解凍ストリーム上限、`200,000` 文字 Markdown 上限＆ReDoS 線形時間耐性、完全コピー前の容量 2 倍増加注意書き＆推定 MB 表示、ヘッダー(40/45) vs サイドバー(36) z-index 逆転防止（`D28-C02`, `B16-F02`, `D36-F01`, `D04-C05`, `D33-C32`）
- [x] **#11 セキュリティ攻撃ベクトル**: 外層 152B ヘッダ 1 ビット改ざん検知（AAD 結合）、Authenticate-then-Decompress（認証前解凍 0 回）、ゼロメタデータ平文漏洩、内層 `manifestSha256` 定数時間比較＆プロトタイプ汚染拒否、XSS（`<script>`/`<img onerror>`/`javascript:`/`data:`/`vbscript:`/`//evil`）物理遮断＆`dangerouslySetInnerHTML` ゼロ、仮名モード時クリップボードコピー実名漏洩防止、AI 通知＆UI からの内部管理 ID 露出ゼロ（`D28-F02`, `B16-C01`, `B16-F01`, `D36-F01`, `UI-F01`）

### 31.4 Mutation Testing 観点自己レビュー（v1.7）
- `WORKSPACE_LAYER_Z_INDEX` で `sidebar` を `40` 以上に戻す、または `headerPopover` を `sidebar` 以下にする変異は、`D33-C32` と `UI-C07` で確実に殺傷。
- `B-16` で外層 AEAD 認証より先に `decompressRaw` を呼んでしまう変異、または 152B ヘッダを AAD から外す変異、または `finally` での `outerKey32.fill(0)` を削除する変異は、`B16-F01` のスパイ呼出回数 0 回検証・1 ビット反転検証・バッファ全 0 検証で確実に殺傷。
- `D-28` / `B-16` で旧 `.shokoban-vault.json` を誤ってフォールバック受理してしまう変異、または `manifestSha256` 検証をスキップする変異は、`D28-F01`・`D28-F02`・`B16-F02` で確実に殺傷。
- `B-16` の `VersionedVaultContainerCodec` が V1 固有構造へ逆戻りし `2.0.0` を扱えなくなる変異は、`B16-C02` のモック `2.0.0` コーデック双方向テストで確実に殺傷。
- `O-02.deepCopyCaseWorkspace` で新 `CK_new` を発行せず旧 `CK_old` を使い回す変異、または `shares` をコピーしてしまう変異、または途中失敗時にロールバックを忘れる変異は、`D04-C05`・`O02-C07`・`O02-F07`・`E2E-C02` で確実に殺傷。
- `D-34` で `'unset'` や `'involves'` 等のエッジ種別を除外してノードを消してしまう変異、または両側挟み込み `A → U → B` の `U` を `undatedRailItems` へ落としてしまう変異、または循環グラフで無限ループする変異は、`D34-C05`・`D34-F05` で確実に殺傷。
- `D-36` で `javascript:` や `data:` を通してしまう変異、または `<script>` を生 HTML 解釈してしまう変異は、`D36-F01` で確実に殺傷。
- `O-04` で `onToolActivity` 追加時に既存 `toolTrace` を消してしまう変異、または `D-19.restoreAiTokens` を忘れる変異、または `AiConsultantPanel` のコピー機能が仮名モードで `maskText` を通し忘れる変異は、`O04-C20`・`UI-F01` で確実に殺傷。

### 31.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-129`〜`REQ-136`）
- **新規・更新テストファイル（Phase 5 Red → Phase 6 Green）**:
  - Domain / Service:
    - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D-33 Rev.13` 更新）
    - `src/domain/config/__tests__/vaultConfigPolicy.test.ts`（`D-30 Rev.4` 更新）
    - `src/domain/backup/__tests__/vaultBackupSerializer.test.ts`（`D-28 Rev.2` 全面刷新）
    - `src/store/services/__tests__/vaultBackupSerializer.test.ts`（`S-02` 刷新）
    - `src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`（`D-04 Rev.3` 更新）
    - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（`D-35 Rev.6` 更新）
    - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（`D-34 Rev.2` 更新）
    - `src/domain/document/__tests__/safeMarkdownDocumentEngine.test.ts`（**新規**: `D-36 Rev.1`）
  - Adapter / Orchestrator:
    - `src/adapters/backup/__tests__/vaultContainerCompatibilityCodec.test.ts`（**新規**: `B-16 Rev.1`）
    - `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`（`O-03 Rev.2` 更新）
    - `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`（`O-02 Rev.3` 更新）
    - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`（`O-04 Rev.7` 更新）
  - UI / E2E / Regression Guards:
    - `src/components/ui/__tests__/v16LayoutAndHeaderInvariants.test.ts`（左 6 項目ヘッダー・13 キー Z-Index 同期）
    - `src/components/ui/__tests__/v17UiInvariantsAndSafeMarkdown.test.ts`（**新規**: `REQ-129`〜`REQ-136` UI・XSS・仮名コピーガード）
    - `src/store/__tests__/v17UserJourneysE2E.test.ts`（**新規**: 4 大ジャーニー貫通テスト）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor）**:
  - Domain / Service:
    - `src/domain/config/workspaceFlowAndWindowPolicy.ts`（`D-33`）
    - `src/domain/config/vaultConfigPolicy.ts`（`D-30`）
    - `src/domain/backup/vaultBackupSerializer.ts`（`D-28` 全面刷新）
    - `src/store/services/vaultBackupSerializer.ts`（`S-02` 刷新）
    - `src/domain/migration/crossCaseMigrationPlanner.ts`（`D-04`）
    - `src/domain/ai/aiConsultantToolEngine.ts` ＆ `src/domain/ai/shokobanHelpKnowledgeBase.ts`（`D-35`）
    - `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts`（`D-34`）
    - `src/domain/document/safeMarkdownDocumentEngine.ts`（**新規**: `D-36`）
  - Adapter / Orchestrator / Composition Root:
    - `src/adapters/backup/vaultContainerCompatibilityCodec.ts`（**新規**: `B-16`）
    - `src/orchestrators/syncAndPreservationOrchestrator.ts`（`O-03`）
    - `src/orchestrators/caseWorkspaceOrchestrator.ts`（`O-02`）
    - `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts`（`O-04`）
    - `src/store/runtime/vaultOrchestratorRuntime.ts`（`B-16` 結線）
  - Store / Slices:
    - `src/store/slices/useSyncSlice.ts`（`.shokoban-vault` 出力/リストア）
    - `src/store/slices/useWorkspaceSlice.ts`（ワークスペース完全コピー）
    - `src/store/slices/useAiLegalSlice.ts`（リアルタイムツール活動状態管理）
    - `src/store/vaultStore.tsx`（公開アクション結線）
  - UI Components:
    - `src/components/ui/SafeMarkdownContent.tsx`（**新規**: `D-36` 純粋 React AST レンダラ）
    - `src/components/WorkspaceDeepCopyModal.tsx`（**新規**: 容量増加＆全複製注意書き付完全コピーモーダル）
    - `src/components/AppShell.tsx`（z-index 是正・自動ロック専用アイコン＆6 項目ヘッダー）
    - `src/components/LandingPage.tsx`（独立 TOP vs サイドメニュー内ドキュメント分離）
    - `src/components/LibrarySettingsGuideView.tsx`（`.shokoban-vault` バックアップ UI・ワークスペース完全コピー入口）
    - `src/components/NodeGraphView.tsx`（無日付ノード接続＆時系列インライン相対配置表示）
    - `src/components/AiConsultantPanel.tsx` ＆ `src/components/AiConsultantLogViewer.tsx`（待機文言簡潔化・リアルタイム簡易通知＋事後ツールログ維持・Markdown プレビュー/ソース切替・仮名保護コピー）

---

## 32. v1.8 テスト設計（`REQ-137`〜`REQ-142`：仕様対コード横断監査に伴う優先度 1〜3 修正・解錠後復元＆認証先行クリーン置換・Mode B/C 暗号化鍵ヘッダ自動同期・バックグラウンド自動ロック・記述整合＆44px 統一・実暗号/実DOM/全スライス網羅）

> **詳細テスト設計書（Step 1〜4 全記録・判定表・11 項目エッジケース監査・Mutation Testing 自己レビュー）**: [`docs/test-designs/v18-audit-remediation.md`](./test-designs/v18-audit-remediation.md)
> **SSOT 基準**: `docs/SPECIFICATION.md`（§4.13・全 142 要件）・`docs/REQUIREMENTS_CHECKLIST.md`・`docs/INTERFACE_SPEC.md`・`docs/RESPONSIBILITY_DESIGN.md`・改定 6 個別 IF 定義書（`D-04 Rev.4`, `D-27 Rev.2`, `D-30 Rev.5`, `O-01 Rev.4`, `O-02 Rev.4`, `O-03 Rev.3`）・Store 契約（`S-02`, `S-04`, `src/store/contracts.ts`）（Phase 2 最終再監査 10/10 Pass 確定版）。

### 32.1 Step 1 既存テスト分析＆検証方針要約
- **実稼働テスト基盤**: `Vitest 5.1.2`（Node 環境）＋ `react` 19 / `react-dom/server`（`renderToStaticMarkup`）。`package.json`（`L1`）は無改変のまま、①実暗号（`D-01`/`D-02`/`S-04`/`B-16`）＋仮想ストレージ結合テスト、②実 React 19 描画＋イベント/ハンドラ直接駆動テスト、③未カバー 3 状態管理スライス（`useAnalysisLedgerSlice`, `useSubmissionShareSlice`, `useUiFeedbackSlice`）の専用単体テストを新設する。
- **既存テスト同期対象**: `O-02 Rev.4` で `deepCopyCaseWorkspace` の Blob AAD が `'blob'` から `D-04` 確定契約（`'evidence-blob'` + `assetId` / `'office-doc'` + `blobKey`）へ是正されるため、`caseWorkspaceOrchestrator.test.ts` の旧 `'blob'` 前提アサーションを正規契約へ同期する。

### 32.2 テストマトリクス要約（Confirmation ＆ Falsification）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D04-C06`/`C07`/`F06`** | `D-04 Rev.4` | Confirmation / Falsification | `resolveBlobAadSpec`（`'evidence-blob'`/`'office-doc'`、`'blob'` ゼロ）・`planWorkspaceDeepCopy` 0B Office 許容＆不正値拒否・`filterGraphForWorkspaceDeepCopy`（ゴミ箱除外時のノード＋接続エッジ剪定・重複除去・順序維持） | 正規 AAD 一致・ゴミ箱ノード/エッジ完全除外・不正入力 `INVALID_INPUT` |
| **`D27-C05`/`F05`/`F06`** | `D-27 Rev.2` | Confirmation / Falsification | `VAULT_CONFIG_CHUNK_ID === 'vault-config'`・`planVaultKeyHeaderMerge` の no-op／相互新規事案／Tombstone-Wins（同一スナップショット重複含む）／他端末パスフレーズ変更（`kdfGeneration` 進捗または厳密 `>` タイムスタンプで `requiresRelockForCredentialChange: true, newRemoteCaseIdsToUnwrap: []`）・同値ローカル維持・異テナント `INVARIANT_VIOLATION`・`__proto__` 汚染拒否 | 決定論マージ完全一致・復活阻止・汚染/異テナント拒否 |
| **`D30-C10`/`F08`** | `D-30 Rev.5` | Confirmation / Falsification | `DEFAULT_BACKGROUND_LOCK_POLICY === '5m'`・4 ポリシー一覧（内部 ID ゼロ）・`evaluateBackgroundLock` のミリ秒境界（`0` / `59_999` vs `60_000` / `299_999` vs `300_000`）・未来時刻/負数/不正値 `INVALID_INPUT` | 厳密境界判定・配列不変性維持 |
| **`O01-C07`/`F07`** | `O-01 Rev.4` | Confirmation / Falsification | `updateBackgroundLockPolicy`（パス不要・`owner-lock-blocked` 拒否）・`handleVisibilityChange`（即時/遅延/無効・連続 `hidden` 非延長）・`evaluateBackgroundAutoLock`（逆行時計 fail-safe `false`）・`handlePageHide`（`'disabled'` 含め無条件即時 Zeroize） | 全ライフサイクル遷移・全鍵全バイト `0` 化 |
| **`O02-C08`/`F08`** | `O-02 Rev.4` | Confirmation / Falsification | `deepCopyCaseWorkspace` の `step.sourceAad`/`step.targetAad` 直接利用（`'blob'` 0 回）・原本＋Office 混在複製・途中失敗ロールバック＆`finally` Zeroize | 正規 AAD 呼出・複製元 100% 無傷・Zeroize |
| **`O03-C08`/`C09`/`F08`/`F09`** | `O-03 Rev.3` | Confirmation / Falsification | `restoreFullEncryptedBackup` の **Authenticate-then-Purge-then-Write** 厳密順序＆失敗時書込/消去 0 回；`pushEncryptedVaultKeyHeader` 全 6 トリガー（Mode A 無操作・Mode B/C `'vault-config'` 送信・オフライン/障害時キュー退避・不正入力拒否）；`reconcileRemoteVaultKeyHeader` 委譲 | 失敗時ローカル無傷・全 6 トリガー＆キュー退避一致 |
| **`S02-C03`/`S04-C03`** | `S-02` / `S-04` | Confirmation | `computeBackupBundlePreview` の `officeFileSizeBytes` 合算；`initializeKeyHierarchy` 初期値（`headerRevision: 1, kdfGeneration: 1, shreddedCaseIds: []`）＆`rewrapMvkWithNewKek` 世代/版インクリメント＋`MVK`/`GLK`/`shreddedCaseIds` 維持 | 容量合算一致・鍵世代ライフサイクル一致 |
| **`INT-C01`〜`INT-C03`** | `src/store/__tests__/v18CryptoAndStorageIntegration.test.ts`（新規） | Confirmation / Falsification | ①実暗号ディープコピー（原本 PDF＋Office `.docx` 実復号・鍵分離・ゴミ箱ノード/エッジ除外）、②実 `.shokoban-vault` 復元（誤パス/改ざん無傷→正パスクリーン置換）、③実 `GLK` 暗号化 `vault-config` 2 端末同期（新規事案自動アンラップ・シュレッディング伝播・他端末パスフレーズ変更時安全ロック＋Zeroize＋再解錠） | 全 3 結合シナリオ実暗号で完全貫通・平文漏洩 0B |
| **`DOM-C01`/`DOM-F01`** | `src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx`（新規） | Confirmation / Falsification | 実 React 19 描画＋操作検証：`SafeMarkdownContent` XSS 無害化、`WorkspaceDeepCopyModal` Office 容量合算＆注意書き＆`44px`、仮名マスク済クリップボードコピー、ヘッダー 6 項目＆バックグラウンド自動ロック 4 段階、解錠後 `.shokoban-vault` 復元 UI、旧名称/内部 ID/`< 44px` ゼロ | 実 HTML・実ハンドラ・セキュリティ不変条件全通過 |
| **`SLICE-C13`〜`C15`/`SLICE-F01`** | `useAnalysisLedgerSlice` / `useSubmissionShareSlice` / `useUiFeedbackSlice`（新規 3 ファイル）＋ `useWorkspaceSlice.test.ts` | Confirmation / Falsification | 未カバー 3 スライス単体テスト完備（年表/監査履歴/主張/グラフ/整数円台帳、限定共有/Mode A 遮断/e内容証明、ライブ仮名 5 大ガード/進捗/確認モーダル）＋`useWorkspaceSlice` 連続操作 `casesRef`/`headerRef` 即時同期＆Office ハッシュ検証 | 状態管理カバレッジ空白ゼロ・連続操作非消失 |
| **`HELP-C01`** | `D-35` (`aiConsultantToolEngine.test.ts`) | Confirmation | 公式ヘルプ KB の現行メニュー名（`同期・バックアップ` 等）完全一致・旧名称 0 件・内部管理 ID 0 件 | 記述完全整合・内部 ID 0 件 |

### 32.3 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-137`〜`REQ-142`）
- **新規・更新テストファイル（Phase 5 Red → Phase 6 Green）**:
  - 更新: `src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`, `src/domain/sync/__tests__/syncConflictResolver.test.ts`, `src/domain/config/__tests__/vaultConfigPolicy.test.ts`, `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`, `src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`, `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`, `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`, `src/store/services/__tests__/vaultServices.test.ts`, `src/store/slices/__tests__/useWorkspaceSlice.test.ts`
  - **新規（5 ファイル）**: `src/store/__tests__/v18CryptoAndStorageIntegration.test.ts`, `src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx`, `src/store/slices/__tests__/useAnalysisLedgerSlice.test.ts`, `src/store/slices/__tests__/useSubmissionShareSlice.test.ts`, `src/store/slices/__tests__/useUiFeedbackSlice.test.ts`
- **更新プロダクション・利用者文書（Phase 6 Green → Phase 7 Refactor）**:
  - Domain / Service: `src/domain/migration/crossCaseMigrationPlanner.ts`, `src/domain/sync/syncConflictResolver.ts`, `src/domain/config/vaultConfigPolicy.ts`, `src/domain/ai/shokobanHelpKnowledgeBase.ts`, `src/store/services/vaultBackupSerializer.ts`, `src/store/services/vaultKeyLifecycleService.ts`
  - Orchestrators: `src/orchestrators/vaultSessionOrchestrator.ts`, `src/orchestrators/caseWorkspaceOrchestrator.ts`, `src/orchestrators/syncAndPreservationOrchestrator.ts`
  - Store / Slices: `src/store/slices/useSessionSlice.ts`, `src/store/slices/useWorkspaceSlice.ts`, `src/store/slices/useSyncSlice.ts`, `src/store/vaultStore.tsx`
  - UI Components: `src/components/AppShell.tsx`, `src/components/LibrarySettingsGuideView.tsx`, `src/components/WorkspaceDeepCopyModal.tsx`, `src/components/AiConsultantPanel.tsx`, `src/components/BuiltInUserGuide.tsx`
  - User Docs (`G-11`・P6/P7/P9 更新可): `README.md`, `docs/USER_GUIDE.md`

---

## 33. v1.9 テスト設計（`REQ-143〜REQ-156`：重大バグ修正・21紛争類型・全11種編集・案A人物属性化・ノード上アイコン起動窓・複数本方向付関係線＆デュアルフィルタ・非ノード型3視点＆純粋UI部品共有・`CTX`新設＆AI27ツール/4系統オントロジー・金庫外グローバルe-Govキャッシュ・AI検索後最終統合ターン＆OpenAI互換耐性・4配置窓＆8段階Z-Index・ハードコーディング/テーマ無視根絶＆純粋UI11部品）

> **SSOT 基準**: `docs/SPECIFICATION.md`（v1.9 Phase 0 ユーザー承認済）・`docs/REQUIREMENTS_CHECKLIST.md`（全 156 要件）・`docs/INTERFACE_SPEC.md`（全 72 部品・v1.9 Phase 2 再監査 10/10 Pass 確定済）・改定 14 個別 IF 定義書（`D-01`/`D-05`/`D-06`/`D-10`/`D-16`/`D-17`/`D-18`/`D-22`/`D-33`/`D-34`/`D-35`/`B-02`/`B-07`/`B-08`/`O-02`/`O-04`/`O-07`）・新設純粋 UI 11 個別 IF 定義書（`U-01〜U-11`）および co-located `*.contract.ts`。
> **編集境界遵守**: 本セクションは **Phase 4（テスト設計）** の成果物であり、テストコード（`*.test.ts(x)`）およびプロダクションコードの一切の編集を行わずに確定する。

### 33.1 Stage A Step 1〜2: コンテキスト・既存テスト分析 ＆ 状態遷移・契約同期ポイント

1. **既存テスト基盤と命名規約**:
   - テストランナーは `Vitest 5.1.2`（Node 環境）＋ React 19 `renderToStaticMarkup`（DOM レス純粋コンポーネント描画＆ハンドラ/Props 検証）。
   - 既存 80+ テストスイートが `src/domain/**/__tests__/`, `src/adapters/**/__tests__/`, `src/orchestrators/__tests__/`, `src/store/**/__tests__/`, `src/components/ui/__tests__/` に配置されている。
   - v1.9 では新設純粋 UI 11 部品（`U-01〜U-11`）の独立単体テストを `src/components/pure/__tests__/` へ配置し、さらに横断結合・テーマ連動・静的規約ガード検証を `src/components/ui/__tests__/v19ThemeAndStaticGuards.test.tsx` および `src/store/__tests__/v19EndToEndJourneys.test.ts` へ新設する。
2. **v1.9 仕様変更に伴う既存テスト期待値の同期対象（Phase 5 Red で明示更新）**:
   - `D-01` / `O-02`: 鍵ラップの `blockSize` が `64`（拒否対象）から `KEY_WRAP_BLOCK_SIZE_BYTES = 256` へ是正（`REQ-143`）。
   - `D-05` / `D-06` / `D-10` / `D-18`: エンティティ種別が全 10 種から全 11 種（`'context'` / `CTX-NNN` 追加）へ拡張、`EVT-UNDATED-NNNN` 新設（`REQ-151`）。
   - `D-16`: 期限分類が正規 11 分類＋旧互換 2 エイリアス（計 13 値）へ拡張（`REQ-144`）。
   - `D-22`: 紛争類型が正規 21 類型＋旧互換 10 エイリアスへ拡張（`REQ-144`）。
   - `D-33`: `WORKSPACE_LAYER_Z_INDEX` が単調増加 8 段階（`10/20/30/35/40/48/55/60`）へ再編、窓種別 28 種、同時上限 6 窓、4 配置モード、`showNodeInspector: false` 固定（`REQ-147`, `REQ-154`, `REQ-155`）。
   - `D-35`: AI ツール数が 25 種 → 27 種（読取 16 種 `case_list_edges` 追加＋書込提案 11 種 `propose_update_edge` 追加）（`REQ-148`, `REQ-151`）。
3. **主要状態遷移モデル**:
   - **金庫外グローバル e-Gov キャッシュ（`B-02` × `B-07` × `O-04`）**: `Cache-First 照会` → (`!forceRefresh && fresh` → 即返却) / (`expired || miss` → `B-07` API 取得 → 成功時 `putEgovCacheEntry` + LRU 刈り込み / 失敗・オフライン時かつ期限切れキャッシュ残存 → `fromOfflineCache: true, isStale: true` フォールバック / 完全不在 → `Result.err`)。`clearAllLocalData` 時のみ暗号化領域と併せて消去（バックアップ/同期には絶対非混入）。
   - **AI ツール実行後・最終統合ターン（`D-35` × `B-08` × `O-04`）**: `Round 1..N ツール実行（結果 4,000 字トリム・verifiedLawContexts 蓄積）` → (`最終ラウンドで本文 text 空かつツール実行済` → `tools なし最終統合ターン 1 回` → 成功時は本文返却 / 再度空・エラー時は `D-35.buildDeterministicToolSynthesisFallback` で決定論的日本語要約返却）。
   - **モデルレス窓 4 配置遷移（`D-33` × `U-11`）**: `canvas`（世界座標） ⇄ `viewport`（画面固定） ⇄ `dock-left | dock-right | dock-bottom`（端ドッキング・幅/高さリサイズ可） ⇄ `maximized`（サイドバー・ヘッダー等インセット除外）。最小化時は入力ドラフトを保持したまま再展開で元の配置へ復帰。
   - **案A 人物属性化（`D-17` × `D-34` × `O-02`）**: デフォルト `showActorNodesOnCanvas: false`（`ACT` ノード非表示、関係人物は各ノードの `involvedActorIds` 属性タグへ非破壊射影）。旧事案の `ACT↔他ノード` エッジは `normalizeLegacyActorEdgesToAttributes` で `involvedActorIds` へ統合しつつ、`ACT↔ACT`（親子・雇用・指揮命令等）エッジは絶対に削除せず保護する。

---

### 33.2 Stage A（Confirmation：仕様準拠）＆ Stage B（Falsification：実装破壊）テストマトリクス

#### 33.2.1 重大バグ・暗号鍵ラップ・ID・検索・紛争類型・期限分類（`D-01`, `D-05`, `D-06`, `D-16`, `D-22`, `O-02`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D01-C07`** | `D-01 Rev.2` (`cascadeAeadCipher.test.ts`) | Confirmation | `KEY_WRAP_BLOCK_SIZE_BYTES === 256` であり、`encryptCascade`/`decryptCascade` が `blockSize: KEY_WRAP_BLOCK_SIZE_BYTES` で 32B 鍵（`CK`/`DEK`/`MVK`）を正常暗号化・復号できること（`REQ-143`） | 往復復号が 32B 鍵とバイト完全一致、`envelope.blockSize === 256` |
| **`D01-F07`** | `D-01 Rev.2` | Falsification (#2) | 最小許容値未満の `blockSize: 64`（旧バグ値）・`0`・`-256`・`128` を渡した場合、例外を投げず `err('INVALID_INPUT')` を返すこと | すべて `ok: false`, `code: 'INVALID_INPUT'` |
| **`O02-C09`** | `O-02 Rev.5` (`caseWorkspaceOrchestrator.test.ts`) | Confirmation | `createCase` および `deepCopyCaseWorkspace` が `D-01.KEY_WRAP_BLOCK_SIZE_BYTES`（`256`）で `CK` をラップし、実 `D-01`（モック非使用）結合でも新規ワークスペース作成が 100% 成功すること（`REQ-143`）；さらに `'context'` エンティティの論理削除→ゴミ箱一覧→復元・完全消去が全 11 種として貫通すること（`REQ-151`） | 新規事案作成・ディープコピーともに `ok: true`、`CK` 正常復号、`'context'` ゴミ箱全遷移一致 |
| **`O02-C10`** | `O-02 Rev.5` | Confirmation | `normalizeLegacyActorEdgesToAttributes` が旧 `ACT↔EVT/CLM/CTX` 接続を各エンティティの `involvedActorIds` へ非破壊追記・重複排除しつつ、`ACT↔ACT` エッジ（`hierarchy`/`affiliated`/`relation` 等）は 1 本も削除せず温存すること（`REQ-146`） | `ACT↔他ノード` は `involvedActorIds` へ完全移行、`ACT↔ACT` は全本数不変で保護 |
| **`O02-F09`** | `O-02 Rev.5` | Falsification (#1/#4/#7) | `createCase` の空事案名・ロック中実行（`AUTHORIZATION_DENIED`）・`normalizeLegacyActorEdgesToAttributes` の存在しない `caseId`（`NOT_FOUND`）および既に正規化済事案への再実行（冪等性：重複 `actorId` ゼロ・`ACT↔ACT` 非破壊） | 拒否ケースは規定エラー、再実行は 100% 冪等 |
| **`D05-C08`** | `D-05 Rev.4` (`unifiedIdAndBacklinkEngine.test.ts`) | Confirmation | 全 11 種 `EntityPrefix`（`'CTX'` 含む）の採番・解析・抽出・逆引き：`formatNextId('CTX', ['CTX-001']) → 'CTX-002'`、`formatNextId('EVT', ['EVT-UNDATED-0001'])`（`dateYmd` 省略時）→ `'EVT-UNDATED-0002'`、`parseRef('CTX-003')`・`parseRef('EVT-UNDATED-0001')`・旧互換 `parseRef('EVT-20261222-mxyhkwzd_0')` のすべてが `ok: true` となること（`REQ-151`） | 全 11 種＋`EVT-UNDATED-NNNN`＋旧 AI 乱数サフィックス互換が正常解析・逆引き構築 |
| **`D05-F08`** | `D-05 Rev.4` | Falsification (#1/#3) | 不正 `CTX` 書式（`'CTX-'`, `'CTX-0'`, `'CTX-abc'`）・不正 `EVT-UNDATED` 書式（`'EVT-UNDATED-'`, `'EVT-UNDATED-0000'`）・未知プレフィックス（`'FOO-001'`）を `parseRef` に渡した場合に `INVALID_INPUT`（または `INVALID_ID_FORMAT`）で拒否すること | 不正形式が 1 件も誤受理されない |
| **`D06-C05`** | `D-06 Rev.2` (`vaultSearchIndexEngine.test.ts`) | Confirmation | `kind: 'context'` レコードが実名/仮名インデックスへ格納・検索ヒットし、`resolveFocusRoute({ kind: 'context', id: 'CTX-001' })` が `{ workspaceTab: 'timeline', subTab: 'contexts', focusEntityId: 'CTX-001' }` を返すこと（`REQ-151`） | `'context'` が横断検索＆フォーカス遷移へ完全統合 |
| **`D06-F05`** | `D-06 Rev.2` | Falsification (#1/#3) | `resolveFocusRoute` へ未知 `kind`・空 `id` を渡した際の `INVALID_INPUT` 拒否 | 例外ゼロで `err('INVALID_INPUT')` |
| **`D16-C05`** | `D-16 Rev.3` (`legalDeadlineEngine.test.ts`) | Confirmation | `CANONICAL_DEADLINE_CATEGORY_CATALOG` が正規 11 分類（`'unset'`・`'other'` 含む）を重複なく返し、`normalizeDeadlineCategory` が旧互換 2 エイリアス（`'submission-due' → 'submission'`, `'court-hearing' → 'court-date'`）および正規 11 分類を正確に正規化すること（`REQ-144`） | 11 分類カタログ完全一致・旧 2 エイリアス双方向互換 |
| **`D16-F05`** | `D-16 Rev.3` | Falsification (#1/#3) | `normalizeDeadlineCategory` へ空文字・未知文字列・`null`/`undefined` を渡した場合の安全なフォールバック／検証エラー契約遵守（例外ゼロ） | 契約通りの安全な `'other'` または `INVALID_INPUT` 返却 |
| **`D22-C08`** | `D-22 Rev.4` (`disputeProcedureGuideEngine.test.ts`) | Confirmation | `listCanonicalDisputeTypes()` がちょうど **21 類型**（不動産賃貸借［管理・修繕］・敷金返還・不動産近隣/境界・建築瑕疵・売買契約不適合・売掛金・未払賃金・労働解雇/ハラスメント・消費者契約・詐欺/投資・交通事故・名誉毀損/SNS・離婚・相続・保証人/求償・契約不履行・医療/介護・知財・貸金・未選択・その他）を重複ゼロで返し、全 21 類型で `evaluateDisputeChecklist` が専用チェックリストを返し、`normalizeDisputeTypeKey` が旧互換 10 エイリアス（`'general'`, `'deposit'`, `'receivable'`, `'wage'`, `'traffic'`, `'consumer-contract'`, `'defamation-privacy'`, `'real-estate-lease'`, `'inheritance-family'`, `'loan-repayment'`）をすべて正規 21 類型へ一意写像すること（`REQ-144`） | 正規 21 類型＋旧 10 エイリアス 100% 網羅・`DisputeTypeCatalogEntry` 必須項目全充足 |
| **`D22-F05`** | `D-22 Rev.4` | Falsification (#1/#3) | `normalizeDisputeTypeKey` への空文字・未知文字列・プロトタイプ名（`'__proto__'`, `'constructor'`）および返却配列のミューテーション耐性検証 | 未知値は安全に `'other'`（または契約規定値）、内部カタログ不変 |

#### 33.2.2 複数本方向付関係線・案A・3値認否・全11種編集・非ノード型3視点（`D-17`, `D-34`, `O-07`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D17-C07`** | `D-17 Rev.4` (`factEvidenceGraphEngine.test.ts`) | Confirmation | 同一ノードペア `(A, B)` に対する①異種エッジの複数本共存（`timeline-next` + `causes`）、②同種でもラベルが異なる複数本共存、③逆方向ペア `(A→B)` と `(B→A)` の共存、④`updateEdge` によるラベル・種別・`direction`（`'directed' | 'bidirectional' | 'undirected'`）・`anchorMode`（`'auto' | 'border-port' | 'center-clipped'`）・`flipDirection: true`（`sourceId`⇄`targetId` 反転）がすべて正常動作すること（`REQ-148`） | 複数本・双方向・属性編集・方向反転が全件 `ok: true` |
| **`D17-C08`** | `D-17 Rev.4` | Confirmation | `projectAndNormalizeLegacyActorEdges` が人物ノード接続エッジを各エンティティの `involvedActorIds` タグへ非破壊射影し、`ACT↔ACT` エッジを完全保持すること；3 値 `ClaimSide`（`'self-claim' | 'opponent-allegation' | 'neutral'`）と `ClaimRecord.involvedActorIds` が維持され、`hasObjectiveBacking` が客観 5 種（`'evidence' | 'message' | 'transaction' | 'agreement' | 'law'`）のみを裏付け認定すること（`REQ-146`, `REQ-150`） | 案A 射影・`ACT↔ACT` 保護・3 値 `ClaimSide`・客観 5 種判定が 100% 一致 |
| **`D17-F07`** | `D-17 Rev.4` | Falsification (#1/#4) | ①自己ループ（`sourceId === targetId`）拒否、②完全 4 要素重複 `(sourceId, targetId, kind, normalizedLabel)` のみ `DUPLICATE_ID` / `INVALID_INPUT` 拒否（空白差異・大文字小文字正規化後の重複含む）、③`updateEdge` で存在しない `edgeId`（`NOT_FOUND`）または編集後に他エッジと完全重複となるケースの拒否、④`fact` や `context` のみリンクした `CLM-` は `hasObjectiveBacking: false` となること | 自己ループ・完全重複・偽客観裏付けを 100% 遮断 |
| **`D34-C08`** | `D-34 Rev.3` (`nodeMultiPerspectiveLayoutEngine.test.ts`) | Confirmation | `computeRoutedGraphEdges`：①同一ペア 1 本（直線/単一曲線）、②同一ペア 2 本・3 本・双方向 `(A→B, B→A)`・5 本以上並列扇状展開で全エッジの `parallelIndex` / `parallelCount` / 制御点 / ラベル中心座標 `(labelX, labelY)` が互いに重ならないこと、③`anchorMode: 'border-port'`（枠線上ポート分配）と `'center-clipped'`（中央起点＋外周クリップ）と `'auto'`（種別既定切替）の正確な座標算出、④`displayLabel` が 20 文字超で省略＋`fullLabel` 全文保持＋`computeEdgeLabelWidthPx` 算出、⑤`hitPathD` が 14px ヒット判定用パスとして出力されること（`REQ-148`） | 平行線・双方向線・5本並列でラベル/線重複 0 件、全アンカー方式・省略規則一致 |
| **`D34-C09`** | `D-34 Rev.3` | Confirmation | `filterCanvasNodesAndEdges`（デュアルフィルタ）：ノード種別・エッジ種別・エッジ方向・人物タグ（案A：`involvedActorIds` 優先＋旧エッジフォールバック）・テキスト検索の同時組合せ絞り込み、および「エッジ未接続ノード非表示」オプション、さらに `exportFilteredGraphMermaid` がフィルタ通過後の可視ノード/エッジのみを `direction` 別矢印（`-->` / `<-->` / `---`）で安全な Mermaid へ決定論出力すること（`REQ-149`） | デュアルフィルタ結果・可視件数・Mermaid 矢印記法が仕様通り一致 |
| **`D34-C10`** | `D-34 Rev.3` | Confirmation | 非ノード型 3 視点純粋射影（`REQ-150`）：①`projectTimelinePerspectiveViewModel`（年月日/時期不明インライン/関連人物タグ/根拠バッジ/経過日数・年表行グループ）、②`projectActorRelationPerspectiveViewModel`（組織ツリー階層 `orgTree`＋当事者間関係マトリクス `relationMatrix`＋各人物の関与件数・`ACT↔ACT` 関係のみを構造化）、③`projectClaimsMatrixPerspectiveViewModel`（3 値 `ClaimSide` 3 列分離＋`contradictionPairs`＋`opposingClaimIds`＋`backingRefs` 全表示と **客観 5 種厳密一致の `hasObjectiveBacking`**＋`unbackedClaimIds`） | 3 視点すべてがノード座標に依存しない構造化 ViewModel を決定論生成 |
| **`D34-F08`** | `D-34 Rev.3` | Falsification (#1/#2/#4/#10) | ①ゼロ距離ノード（同一座標 `(x, y)` の 2 ノード）に対する `computeRoutedGraphEdges` で `NaN` / `Infinity` ゼロ、②端点不在のダングリングエッジの安全スキップ、③循環 `hierarchy` 親子関係（`ACT-1 → ACT-2 → ACT-1`）での `projectActorRelationPerspectiveViewModel` 無限再帰ゼロ＋循環警告、④`fact` と `context` だけ紐づく主張が `projectClaimsMatrixPerspectiveViewModel` で `hasObjectiveBacking: false` かつ `unbackedClaimIds` へ入ること、⑤`exportFilteredGraphMermaid` でラベル内の `"` / `[` / `]` / `<script>` が安全サニタイズされること | `NaN`/無限ループ/XSS/偽客観裏付け 0 件 |
| **`O07-C08`** | `O-07 Rev.2` (`caseAnalysisAndLedgerOrchestrator.test.ts`) | Confirmation | ①`upsertContext` による `CTX-NNN` 新規採番・更新・監査/タイムスタンプ記録、②`updateFactGraphEdge` によるラベル/種別/方向/アンカー/反転更新、③`updateMessageMetadata` が `MSG-` の非破壊整理メタ（`title`/`memo`/`involvedActorIds`/`linkedRefs`）のみを更新し `{ messageId }` を返しつつ、原本不変 5 項目（`occurredAtIso`/`secondSeq`/`senderRaw`/`body`/`fingerprint`）を 1 バイトも変更しないこと（`REQ-145`, `REQ-148`, `REQ-151`） | 全 3 操作が `ok: true`、`MSG-` 原本 5 項目 100% 不変 |
| **`O07-F08`** | `O-07 Rev.2` | Falsification (#1/#4/#9/#11) | ①`upsertContext` の空タイトル・不正カテゴリ・存在しない `caseId`（`INVALID_INPUT`/`NOT_FOUND`）、②`updateMessageMetadata` で原本不変フィールドの改変入力が無視/拒否され論理削除済・存在しない `messageId` は `NOT_FOUND` となること、③`updateFactGraphEdge` のロック中拒否・重複エッジ拒否 | 原本改ざんゼロ・不正入力全拒否 |

#### 33.2.3 ウィンドウ4配置・8段階Z-Index・テーマSVGトークン・カタログ正本（`D-33 Rev.14`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D33-C30`** | `D-33 Rev.14` (`workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | ①`WORKSPACE_LAYER_Z_INDEX` の全 8 階層値が厳密単調増加（`canvasBase: 10 < canvasHostedWindow: 20 < dockedWindow: 30 < hudOverlay: 35 < globalHeaderAndSidebar: 40 < viewportFloatingWindow: 48 < modalDialog: 55 < privacyCurtainAndLock: 60`）、②全 28 窓種別・同時上限 6 窓・ノードクリック既定 `showNodeInspector: false`（常設右インスペクタ廃止・ノード上アイコン起動の `360×400` コンパクト窓）、③`setModelessWindowPlacement` による 4 配置切替（`canvas` / `viewport` / `dock-left` / `dock-right` / `dock-bottom` / `maximized`）と `resizeDockedModelessWindow`、④`computeMaximizedModelessBounds(viewport, insets)` がヘッダー・サイドバー・ドック領域を厳密除外した矩形を返すこと、⑤`resolveCanvasSvgThemeTokens('light' | 'dark')` がライト/ダーク双方のテーマ対応トークンを返し、全 10 種ドメインカタログ（紛争類型/期限/関係線種別/エッジ方向/アンカー方式/背景種別/主張立場/配置モード等）＆ストレージキー定数がハードコードなし正本として公開されていること（`REQ-147`, `REQ-154`, `REQ-155`） | Z-Index 単調性・28窓・6窓上限・4配置遷移・インセット除外最大化・ライト/ダーク SVG トークン・全カタログ完全一致 |
| **`D33-F18`** | `D-33 Rev.14` | Falsification (#2/#5) | ①7 窓目を開いた際に最古非アクティブ窓が安全退避され 6 窓上限を厳守すること、②`computeMaximizedModelessBounds` へ極小ビューポート（幅 `320px`）や過剰インセットを渡しても負の幅/高さにならない最小安全寸法クランプ、③`resizeDockedModelessWindow` への負数・`NaN`・過大値（ビューポート 80% 超）の安全クランプ／`INVALID_INPUT`、④`WORKSPACE_LAYER_Z_INDEX` で `globalHeaderAndSidebar < viewportFloatingWindow < modalDialog < privacyCurtainAndLock` の不等式破壊がないこと | 境界値クランプ・6窓上限・階層逆転ゼロ |

#### 33.2.4 金庫外グローバル e-Gov キャッシュ ＆ AI 27 ツール・4 系統オントロジー・最終統合ターン・OpenAI 互換耐性（`B-02`, `B-07`, `B-08`, `D-35`, `O-04`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`B02-C08`** | `B-02 Rev.3` (`b02IndexedDbVaultStore.test.ts`) | Confirmation | 金庫外独立ストア `public_law_cache` の全 4 種別（`title-search`［TTL 30日・上限 150件］/`keyword-search`［TTL 30日・上限 150件］/`law-data`［TTL 90日・上限 80件］/`law-revisions`［TTL 90日・上限 80件］）の保存・取得（`isExpired` 算出・`lastAccessedAtIso` 更新）・一覧・個別削除・全消去、および `clearAllLocalData`（金庫全消去）実行時に暗号化ストアとともに `public_law_cache` も確実に全消去されること、逆に `clearEgovCache` が暗号化ストア（`kv_encrypted`/`encrypted_blobs`）へ 1 バイトも干渉しないこと（`REQ-152`） | 全 4 種 TTL/LRU/CRUD 正常動作、暗号化領域との物理分離・金庫全消去連動が完全一致 |
| **`B02-F08`** | `B-02 Rev.3` | Falsification (#1/#2/#10) | ①種別上限超過時（`law-data` 81 件目、`title-search` 151 件目）に最古 `lastAccessedAtIso` エントリが LRU 自動刈り込みされること、②TTL ちょうど境界（`29d 23:59:59` → fresh vs `30d 00:00:01` → `isExpired: true` かつデータ自体は破棄されず stale 返却可能なこと）、③空 `cacheKey`・不正 `kind` への `INVALID_INPUT` 拒否 | LRU 刈り込み・厳密 TTL 境界・stale 温存・不正拒否が 100% 動作 |
| **`B07-C05`** | `B-07 Rev.3` (`b07EgovLawApiClient.test.ts`) | Confirmation | `EgovCacheKeyNormalizer` が全角/半角・大文字/小文字・連続空白・前後空白を NFKC 正規化し、同一意味クエリ（例：`'　民法　６０６条 '` と `'民法 606条'`）から完全に同一のキャッシュキー（`title-search:<norm>:<limit>` / `keyword-search:<norm>:<limit>` / `law-data:<lawId>` / `law-revisions:<lawId>`）を生成すること（`REQ-152`） | 表記ゆれ吸収後の決定論キー完全一致 |
| **`B07-F05`** | `B-07 Rev.3` | Falsification (#1/#3) | 空/空白のみクエリ・`limit <= 0`・不正 `lawId` に対する `INVALID_INPUT` 拒否 | 例外ゼロで `err('INVALID_INPUT')` |
| **`B08-C09`** | `B-08 Rev.4` (`b08ByoAiClient.test.ts`) | Confirmation | OpenAI 互換応答の堅牢抽出（`REQ-153`）：①`content: null` ＋非空 `tool_calls` をエラーにせず `ok({ text: '', toolCalls: [...] })` で返す、②`content` がマルチパート配列（`[{ type: 'text', text: '...' }, { type: 'output_text', text: '...' }]`）の連結抽出、③`reasoning_content` / `reasoning` フィールドを `reasoningText` へ構造化返却し、`text`・`toolCalls` ともに空でも `reasoningText` があれば `UNSUPPORTED_FORMAT` にせず `ok({ text: '', toolCalls: [], reasoningText, ... })` で返す、④`finish_reason: 'length'` 時に `truncatedByTokenLimit: true` を設定すること | 全 4 種の OpenAI 互換実運用レスポンスをエラー落ちせず正確に構造化抽出 |
| **`B08-F09`** | `B-08 Rev.4` | Falsification (#1/#3/#8) | `text`・`toolCalls`・`reasoningText` がすべて空/欠落した真の空応答・不正 JSON・`choices: []` は従来どおり `err('UNSUPPORTED_FORMAT')`（詳細 `finishReason` 等付）を返すこと、かつ `apiKey` が一切エラー文言へ漏洩しないこと | 真の空応答は正しく検出・API キー漏洩ゼロ |
| **`D35-C24`** | `D-35 Rev.7` (`aiConsultantToolEngine.test.ts`) | Confirmation | ①全 **27 ツール**（読取 16 種 `case_list_edges` 含む＋書込提案 11 種 `propose_update_edge` 含む）の定義検証、②`case_list_edges({ nodeId, edgeType, limit })` の検証＆既定/上限正規化、③`propose_update_edge` の編集項目（`label`/`edgeType`/`direction`/`anchorMode`/`flipDirection`）検証、④`buildConsultantSystemPrompt` に **4 系統オントロジー分離規範**（`fact`/`context`/`claim`/`actor`、1 出来事 1 事実、要約タイトル＋詳細説明分離、人物属性優先）および自然日本語法務表現・`verifiedLawContexts` が含まれること、⑤`trimToolResultForLlmContext`（`4_000` 文字上限切り詰め＋件数要約付記）および `buildDeterministicToolSynthesisFallback`（ツール実行済み結果からの決定的日本語要約＋次の案内）が仕様通り動作すること（`REQ-148`, `REQ-151`, `REQ-153`） | 27 ツール・4 系統プロンプト・4,000 字トリム・決定論フォールバック完全一致 |
| **`D35-F14`** | `D-35 Rev.7` | Falsification (#1/#2/#4/#10) | ①`STRUCTURAL_SINGLETON_EDGE_KINDS`（`timeline-next`/`hierarchy`/`affiliated` 等）の同一ノード間重複提案を `validateToolCallAndBuildProposal` が構造的重複として拒否すること（逆に非単一関係線の別ラベル複数提案は許可）、②`case_list_edges` の範囲外 `limit`（`0`/`201`/`1.5`）・不正 `edgeType` 拒否、③`propose_update_edge` の更新フィールド 0 個・存在しない `edgeId`（`NOT_FOUND`）拒否、④`trimToolResultForLlmContext` への 50,000 文字巨大法令結果入力が厳密に `<= 4_000` 文字（安全マージン含む契約上限）へ収束すること | 構造的重複・範囲外・巨大法令コンテキスト圧迫を 100% 防止 |
| **`O04-C20`** | `O-04 Rev.8` (`aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **金庫外グローバル e-Gov 全 4 種 Cache-First（`REQ-152`）**：`searchEgovLaws` / `searchEgovLawKeyword` / `fetchEgovLawDocument` / `fetchEgovLawRevisions` の全 4 API が①初回オンライン取得時に `B-02.putEgovCacheEntry` へ保存、②2 回目の同一/表記ゆれクエリでは `B-07` 外部 HTTP 呼出 **0 回** でキャッシュ返却（人間検索→別事案 AI 検索の横断共有含む）、③`forceRefresh: true` でキャッシュをバイパスし最新取得＆更新、④`listEgovCacheEntries`/`deleteEgovCacheEntry`/`clearEgovCache` が `B-02` へ正確委譲されること | 全 4 API で Cache-First 命中・外部 HTTP 削減・別事案共有・キャッシュ CRUD が完全貫通 |
| **`O04-C21`** | `O-04 Rev.8` | Confirmation | **AI 検索後の黙り込み根絶＆ターン跨ぎ検証済法令引き継ぎ（`REQ-153`）**：①Round 1 で e-Gov 法令検索ツールを実行し Round 2 で本文空/ツール終了となった際、自動で `tools` なしの **最終統合ターン（Final Synthesis Turn）** を 1 回実行して日本語解説を返すこと、②最終統合ターンも空応答・推論トークン枯渇（`truncatedByTokenLimit: true`）・通信失敗となった場合でも `err` で落とさず `D-35.buildDeterministicToolSynthesisFallback` による決定論的回答を `ok` 返却すること、③次ターン「関連する法令のノードを作成してください」で前ターン蓄積 `verifiedLawContexts` および `B-02` グローバルキャッシュから `lawId` 実在検証を通過し、本文未取得なら自動 `fetchEgovLawDocument`（Cache-First）補完して `create-law-node` 提案を成功させること | ユーザー報告の再現シナリオ 2 連ターンがエラー 0 件・沈黙 0 件で完全成功 |
| **`O04-F18`** | `O-04 Rev.8` | Falsification (#6/#8/#11) | ①オフラインまたは `B-07` `TIMEOUT`/`EXTERNAL_IO_ERROR` 時に期限切れキャッシュが存在すれば `ok({ ..., fromOfflineCache: true, isStale: true })` でフォールバック返却し、キャッシュ完全不在時のみ `err` を返すこと、②未検証の捏造 `lawId`（`verifiedLawContexts` にも `B-02` にも不在）に対する `create-law-node` 提案は従来通り `rejected` されること、③e-Gov 検索結果が `4_000` 文字を超える場合でも LLM 送信前に必ずトリムされること、④クラウド AI 時に `case_list_edges` 結果も `D-19` 仮名化され生実名が `B-08` へ 0 バイトも送られないこと | オフライン耐性・捏造法令防御・コンテキスト保護・実名保護の 4 防御境界が 100% 維持 |

#### 33.2.5 純粋 UI 11 部品（`U-01〜U-11`）・テーマ連動・CSS `@layer`・CI 静的規約ガード（`REQ-143〜REQ-156`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U01-C01`/`F01`** | `U-01` (`src/components/pure/__tests__/CreateWorkspaceModal.test.tsx`) | Confirmation / Falsification | 画面中央モーダル描画（固定幅 `max-w-xl` 等、画面外はみ出しゼロ）、全 **21 正規紛争類型** が `CANONICAL_DISPUTE_TYPE_CATALOG` Props から `.map()` 描画され、空タイトル送信抑止・44px タッチ領域・ゼロピル規律・`isSubmitting` 中二重送信防止（`REQ-143`, `REQ-144`） | 全 21 類型描画・中央配置・空入力抑止・ゼロピル |
| **`U02-C01`/`F01`** | `U-02` (`src/components/pure/__tests__/EntityFullEditorForm.test.tsx`) | Confirmation / Falsification | 全 **11 種 `EntityFullEditorDraft`**（`fact`/`context`/`evidence`/`document`/`claim`/`actor`/`message`/`agreement`/`transaction`/`law`/`deadline`）すべてを `it.each` で描画し、全編集可能属性（AI 生成文言・`involvedActorIds`・3 値 `ClaimSide`・正規カタログ選択肢等）が編集可能である一方、`E-` 原本ハッシュ/ファイル情報および `MSG-` 原本 5 項目は **必ず読取専用表示** となり変更コールバックに含まれないこと（`REQ-145`, `REQ-151`） | 全 11 種完全編集＋原本不変フィールドの物理ロック |
| **`U03-C01`/`F01`** | `U-03` (`src/components/pure/__tests__/GraphEdgeEditorForm.test.tsx`) | Confirmation / Falsification | 関係線の種別・ラベル・`direction`（3 値）・`anchorMode`（3 値）・方向反転ボタン・削除確認導線が正本カタログ経由で描画され、空ラベル/同一端点など不正状態での保存抑止（`REQ-148`） | 全エッジ属性編集・方向反転・不正抑止 |
| **`U04-C01`/`F01`** | `U-04` (`src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx`) | Confirmation / Falsification | ノードカード上の案A 関係人物タグ表示、およびノード上アイコン（接続関係確認/関連詳細のコンパクト窓 `360×400` 起動アイコン・編集アイコン）の視覚分離描画・44px 最小操作領域・選択時と非選択時の状態差分・実名保護マスク文字列そのまま描画（`REQ-146`, `REQ-147`） | 常設右インスペクタ不要でノード上アイコンから起動可能 |
| **`U05-C01`/`F01`** | `U-05` (`src/components/pure/__tests__/MultiEdgeSvgLayer.test.tsx`) | Confirmation / Falsification | 複数本・双方向エッジの SVG `<path>`、矢印マーカー（`directed`/`bidirectional`/`undirected`）、14px ヒット判定用透明パス、および **`themeTokens` 連動のラベル背景/文字色**（ライトモード・ダークモード双方で固定ダーク/ライト色ハードコードゼロ、20 文字省略＋`<title>` 全文ツールチップ）（`REQ-148`, `REQ-155`） | ライト/ダーク双方で高コントラスト視認・複数線非重複描画 |
| **`U06-C01`/`F01`** | `U-06` (`src/components/pure/__tests__/CanvasDualFilterBar.test.tsx`) | Confirmation / Falsification | ノード種別（全 11 種＋案A 人物ノード表示切替）× エッジ種別（全 12 種）× エッジ方向 × 人物フィルタ × テキスト検索のデュアルフィルタバーが、正本カタログ `.map()`・非ボタン視覚分離（`filter-toggle`）・リセット操作・該当件数表示を満たすこと（`REQ-149`） | ノード×関係線デュアルフィルタ全項目描画＆ゼロピル |
| **`U07-C01`/`F01`** | `U-07` (`src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`) | Confirmation / Falsification | ノードキャンバスとは完全に異なる **年表・縦タイムライン専用表現**（発生日精度バッジ・無日付インライン・人物タグ・根拠バッジ・編集/詳細起動）を描画し、キャンバス内「時系列」視点と左サイドバー「年表」画面の双方から同一純粋部品として共有描画でき、0 件時の空状態案内も破綻しないこと（`REQ-150`, `REQ-156`） | 非ノード型年表専用 UI・2 箇所共有描画・空状態安全 |
| **`U08-C01`/`F01`** | `U-08` (`src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx`) | Confirmation / Falsification | ノードとは別表現の **組織階層ツリー＋当事者間関係マトリクス切替 UI** を描画し、人物一覧・関与件数・`ACT↔ACT` 関係・循環警告バナー・0 件空状態を正確に描画すること（`REQ-150`, `REQ-156`） | 非ノード型組織/相関専用 UI・マトリクス/ツリー切替正常 |
| **`U09-C01`/`F01`** | `U-09` (`src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx`) | Confirmation / Falsification | ノードとは別表現の **3 列争点認否マトリクス**（自分側主張 / 相手方主張 / 中立・整理中）および対立ペア強調・裏付け参照一覧・客観裏付け欠落警告バッジ（`hasObjectiveBacking === false`）・0 件空状態を正確に描画すること（`REQ-150`, `REQ-156`） | 非ノード型 3 列認否マトリクス・客観裏付け警告一致 |
| **`U10-C01`/`F01`** | `U-10` (`src/components/pure/__tests__/EgovCachedLawsPanel.test.tsx`) | Confirmation / Falsification | 金庫外グローバル e-Gov キャッシュ一覧パネル（4 種別バッジ・取得日時・期限切れ/stale 表示・再取得/個別削除/全消去ボタン・公開情報非暗号化注記・0 件空状態）が `adapters/` 依存ゼロ・Props のみで描画されること（`REQ-152`, `REQ-156`） | 純粋 UI でキャッシュ一覧/管理 UI 完全描画 |
| **`U11-C01`/`F01`** | `U-11` (`src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx`) | Confirmation / Falsification | 4 配置モード（`canvas`/`viewport`/`dock-left`/`dock-right`/`dock-bottom`/`maximized`）の切替コントロール、最小化（入力保持）、最大化、閉じる、および配置別 `WORKSPACE_LAYER_Z_INDEX` 適用・44px ヘッダ操作・ゼロピル規律がすべて Props 駆動で描画されること（`REQ-154`, `REQ-156`） | 全 4 配置 UI 切替と 8 段階 Z-Index 適用が完全一致 |
| **`THEME-C01`/`F01`** | `src/components/ui/__tests__/v19ThemeAndStaticGuards.test.tsx`（新規） | Confirmation / Falsification | ①**Privacy Curtain（「画面を一時目隠し中」）**・**プレゼン画面**・**`<pre>` 出力**がライトモード時に固定ダーク背景（`bg-slate-900`/`bg-slate-950`/`text-white` 直書き等）を使わずセマンティックテーマトークンで描画されること、②`src/index.css` の `.pb-safe` が `@layer utilities` 内に定義されていること（`REQ-143`, `REQ-155`）、③`src/components/pure/**` が `src/store/*`・`src/adapters/*`・`src/orchestrators/*`・暗黙 `Date.now()`/`new Date()`/`Math.random()` を 0 件しか含まないこと、④新規・改定 UI コンポーネントに手書き `<option value="...">`・ハードコード Hex 色・マジック `z-[...]` 数値・`adapters/` 直接インポートが 0 件であること（`REQ-155`, `REQ-156`） | テーマ無視ゼロ・`@layer utilities` 遵守・純粋 UI 隔離 100%・ハードコードゼロ |
| **`E2E-V19-01`〜`03`** | `src/store/__tests__/v19EndToEndJourneys.test.ts`（新規） | Confirmation / Falsification | ①実 `D-01`（`blockSize: 256`）を用いた新規ワークスペース作成（正規 21 紛争類型指定）→全 11 種（`CTX-001`・`EVT-UNDATED-0001` 含む）作成＆全属性編集→`MSG-` 原本不変確認、②案A 人物属性化＋複数平行/双方向エッジ作成＆編集＆デュアルフィルタ＋非ノード型 3 視点射影貫通、③AI 相談 2 連ターン（「大家の責務を法令調査」→金庫外グローバル e-Gov キャッシュ格納＆最終統合ターンで黙り込みなし回答→「関連法令ノードを作成」→別事案からも再利用可能なキャッシュ＋`verifiedLawContexts` で `LAW-001` 作成成功） | ユーザー報告の全バグ・全要望が E2E 実稼働結合で 100% 解決 |

---

### 33.3 11 項目エッジケースチェックリスト検証（v1.9）

- [x] **#1 Null / Empty / Blank**: 空事案名・空 `CTX` タイトル・空 `cacheKey`・空 e-Gov クエリ・空エッジラベル・空 AI 応答（`D01-F07`, `O02-F09`, `D05-F08`, `D06-F05`, `D17-F07`, `O07-F08`, `B02-F08`, `B07-F05`, `B08-F09`, `D35-F14`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `blockSize: 64` 拒否 vs `256` 許可、6 窓上限超過、ビューポート極小クランプ、`limit` 境界（`0`/`201`）、TTL ちょうど 30 日/90 日境界、LRU 150/80 件境界、ラベル 20 文字境界、`4_000` 文字トリム上限（`D01-F07`, `D33-F18`, `B02-F08`, `D34-C08`, `D35-F14`）
- [x] **#3 フォーマット / 文字コード / 表記ゆれ**: e-Gov キャッシュキー NFKC 全角半角・空白正規化、旧互換 10 紛争類型エイリアス・2 期限エイリアス・旧 AI 乱数 `EVT` ID 互換、OpenAI 互換 `content: null`/マルチパート/`reasoning_content`（`B07-C05`, `D22-C08`, `D16-C05`, `D05-C08`, `B08-C09`）
- [x] **#4 重複 / 一意性制約違反**: 同一ペア複数エッジの完全 4 要素重複のみ拒否 vs 異種/異ラベル/逆方向許可、自己ループ拒否、`STRUCTURAL_SINGLETON_EDGE_KINDS` 重複拒否、`normalizeLegacyActorEdgesToAttributes` 重複排除冪等性（`D17-C07`, `D17-F07`, `D35-F14`, `O02-F09`）
- [x] **#5 競合 / 不変性**: 21 類型・11 期限カタログの防御的コピー不変性、最小化中ドラフト保持、6 窓退避時の非破壊整合性、`ACT↔ACT` エッジ非破壊保護（`D22-F05`, `D33-F18`, `O02-C10`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: e-Gov タイムアウト時の期限切れ stale キャッシュ返却、AI ツール完走後空応答時の最終統合ターン 1 回実行→再失敗時の決定論的フォールバック（`O04-C21`, `O04-F18`）
- [x] **#7 整合性破綻**: `MSG-` 原本 5 項目不変保証、`clearAllLocalData` 時の金庫外キャッシュ連動消去＆`clearEgovCache` 時の暗号化ストア無干渉、循環組織ツリーでの無限再帰防止（`O07-C08`, `O07-F08`, `B02-C08`, `D34-F08`）
- [x] **#8 外部サービス障害**: オフライン時 e-Gov 全 4 API の stale フォールバック vs キャッシュ完全不在エラー、OpenAI 互換 `finish_reason: 'length'` 推論トークン枯渇ハンドリング（`O04-F18`, `B08-C09`, `O04-C21`）
- [x] **#9 権限エラー / 期限切れ / 論理削除**: ロック中操作拒否、論理削除済 `MSG-` 更新拒否、期限切れキャッシュの `isStale: true` 明示（`O02-F09`, `O07-F08`, `B02-F08`, `O04-F18`）
- [x] **#10 大容量 / コンテキスト保護**: 50,000 文字法令結果の `4_000` 文字トリム、5 本以上平行線の扇状展開、ゼロ距離ノード `NaN` 防止、キャッシュ LRU 上限による IndexedDB 肥大化防止（`D35-F14`, `D34-C08`, `D34-F08`, `B02-F08`）
- [x] **#11 セキュリティ攻撃ベクトル**: 未検証捏造 `lawId` 遮断、クラウド AI への `case_list_edges` 結果強制仮名化、Mermaid ラベルインジェクションサニタイズ、API キー非露出、`__proto__` 汚染拒否、金庫外キャッシュへの暗号化/バックアップ非混入（`O04-F18`, `D34-F08`, `B08-F09`, `D22-F05`, `B02-C08`）

---

### 33.4 Mutation Testing 観点自己レビュー（v1.9）

- `O-02.createCase` / `deepCopyCaseWorkspace` で `blockSize: 64` が再混入する変異は、実 `D-01` 結合の `O02-C09` および `E2E-V19-01` で確実に殺傷。
- `D-34.projectClaimsMatrixPerspectiveViewModel` で `'fact'` や `'context'` を誤って `hasObjectiveBacking: true` としてしまう変異（初回監査 F-01 再発）は `D34-F08` と `D17-F07` で確実に殺傷。
- `O-02.normalizeLegacyActorEdgesToAttributes` で誤って `ACT↔ACT` エッジまで削除してしまう変異は `O02-C10` で殺傷。
- `O-04` の e-Gov 4 API でキャッシュ参照を飛ばして毎回 `B-07` を呼ぶ変異、あるいは `clearAllLocalData` で `public_law_cache` を消し忘れる変異は `O04-C20` と `B02-C08` で殺傷。
- `O-04.runAiConsultantTurn` でツール完走後に最終統合ターンを実行せず黙り込む変異、または `B-08` が `content: null`＋`tool_calls` を `UNSUPPORTED_FORMAT` に倒す変異は `O04-C21` と `B08-C09` で確実に殺傷。
- Privacy Curtain に `bg-slate-900` / `text-white` を直書きする変異や、`src/index.css` の `.pb-safe` を `@layer utilities` 外へ戻す変異、純粋 UI `U-01〜U-11` に `src/store/*`・`src/adapters/*` をインポートする変異は `THEME-C01`/`F01` および CI 静的ガードで確実に殺傷。

---

### 33.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-143〜REQ-156`）

- **新規テストファイル（Phase 5 Red・13 ファイル）**:
  - `src/components/pure/__tests__/CreateWorkspaceModal.test.tsx` (`U-01`)
  - `src/components/pure/__tests__/EntityFullEditorForm.test.tsx` (`U-02`)
  - `src/components/pure/__tests__/GraphEdgeEditorForm.test.tsx` (`U-03`)
  - `src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx` (`U-04`)
  - `src/components/pure/__tests__/MultiEdgeSvgLayer.test.tsx` (`U-05`)
  - `src/components/pure/__tests__/CanvasDualFilterBar.test.tsx` (`U-06`)
  - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` (`U-07`)
  - `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx` (`U-08`)
  - `src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx` (`U-09`)
  - `src/components/pure/__tests__/EgovCachedLawsPanel.test.tsx` (`U-10`)
  - `src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx` (`U-11`)
  - `src/components/ui/__tests__/v19ThemeAndStaticGuards.test.tsx`（テーマ連動・`@layer utilities`・純粋 UI 隔離・ハードコード検知）
  - `src/store/__tests__/v19EndToEndJourneys.test.ts`（実暗号新規作成・案A・複数線・AI 2 連ターン＆グローバルキャッシュ E2E）
- **更新テストファイル（Phase 5 Red・13 ファイル）**:
  - `src/domain/crypto/__tests__/cascadeAeadCipher.test.ts` (`D-01`)
  - `src/domain/identity/__tests__/unifiedIdAndBacklinkEngine.test.ts` (`D-05`)
  - `src/domain/search/__tests__/vaultSearchIndexEngine.test.ts` (`D-06`)
  - `src/domain/timeline/__tests__/legalDeadlineEngine.test.ts` (`D-16`)
  - `src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts` (`D-17`)
  - `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts` (`D-22`)
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts` (`D-33`)
  - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts` (`D-34`)
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts` (`D-35`)
  - `src/adapters/storage/__tests__/b02IndexedDbVaultStore.test.ts` (`B-02`)
  - `src/adapters/egov/__tests__/b07EgovLawApiClient.test.ts` (`B-07`)
  - `src/adapters/ai/__tests__/b08ByoAiClient.test.ts` (`B-08`)
  - `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts` (`O-02`) / `aiAndLegalGuidanceOrchestrator.test.ts` (`O-04`) / `caseAnalysisAndLedgerOrchestrator.test.ts` (`O-07`)
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor）**:
  - Domain: `D-01`, `D-05`, `D-06`, `D-10`, `D-16`, `D-17`, `D-18`, `D-22`, `D-33`, `D-34`, `D-35` 各実装ファイル
  - Adapters: `B-02`, `B-07`, `B-08` 各実装ファイル
  - Orchestrators: `O-02`, `O-04`, `O-07` 各実装ファイル
  - Store / Slices: `src/store/vaultStore.tsx` および関連スライス（`useWorkspaceSlice`, `useAnalysisLedgerSlice`, `useAiLegalSlice`, `useUiFeedbackSlice`, `vaultStateHelpers`）
  - Pure UI（新規 11 ファイル）: `src/components/pure/CreateWorkspaceModal.tsx`〜`UnifiedModelessWindowFrame.tsx`
  - UI Containers & CSS: `src/index.css`（`.pb-safe` `@layer utilities`）、`AppShell.tsx`（Privacy Curtain テーマ連動・4 配置・8 段階 Z-Index）、`NodeGraphView.tsx`（常設右インスペクタ撤去・ノード上アイコン・複数線・デュアルフィルタ・非ノード型 3 視点）、`TimelinePersonOrgView.tsx`（`U-07`/`U-08` 共有）、`ModelessWindowHost.tsx` / `ModelessWindowForms.tsx`（`U-02`/`U-03`/`U-11`）、`AiAndLawView.tsx`（`U-10`）、`PresentationView` 等のハードコード＆テーマ無視一掃
  - **⚠️ `L1` ガバナンス対象（編集前に必ずユーザー差分承認を取得すること）**: `scripts/check-architecture.mjs`（`REQ-155`/`REQ-156` の CI 静的規約ガード `[HARDCODE/*]` / `[THEME/DARK-LOCKED]` / `[UI/ADAPTER-IMPORT]` / `[UI/PURE-COMPONENT]` / `[CSS/UNLAYERED-UTILITY]` 追加）

---

## 34. v2.0 全画面スクロール修正・グラフィカル時系列/人物組織図・AI/MCP 完全リファレンス＆登録エンジン修正・大量提案チャット UX 刷新（REQ-157〜REQ-162）テスト設計

> **入力 SSOT（Phase 0 補完承認済・Phase 2 最終再監査 全 10 ゲート Pass 確定済）**:
> - [`docs/SPECIFICATION.md`](./SPECIFICATION.md) §4 項目 15〜20（`REQ-157`〜`REQ-162`）
> - [`docs/interfaces/00-common-contracts.md`](./interfaces/00-common-contracts.md)（`PartySide` 4 値共通型含む）
> - [`docs/interfaces/D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md) (`D-33 Rev.15`・7 ストレージキー)
> - [`docs/interfaces/D34-node-multi-perspective-layout-engine.md`](./interfaces/D34-node-multi-perspective-layout-engine.md) (`D-34 Rev.4`・4 値 `partySide`)
> - [`docs/interfaces/D35-ai-consultant-tool-engine.md`](./interfaces/D35-ai-consultant-tool-engine.md) (`D-35 Rev.8`・27 ツール完全リファレンス・`case_list_nodes`/`case_search` 上限定数・`AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT = 5`)
> - [`docs/interfaces/B08-byo-ai-client.md`](./interfaces/B08-byo-ai-client.md) (`B-08 Rev.5`)
> - [`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`](./interfaces/O04-ai-and-legal-guidance-orchestrator.md) (`O-04 Rev.9`・実ラウンド判定・読取ページング)
> - [`docs/interfaces/U07-timeline-perspective-view.md`](./interfaces/U07-timeline-perspective-view.md) (`U-07 Rev.3`・`Shift+ホイール` 横スクロール・レーン分類永続化)
> - [`docs/interfaces/U08-actor-relation-perspective-view.md`](./interfaces/U08-actor-relation-perspective-view.md) (`U-08 Rev.3`・旧重複カード統合・4 形式共通書出)
> - [`docs/interfaces/U11-unified-modeless-window-frame.md`](./interfaces/U11-unified-modeless-window-frame.md) (`U-11 Rev.3`・全配置常時 `data-modeless-window="true"`)
> - [`docs/interfaces/U12-ai-proposal-batch-queue-view.md`](./interfaces/U12-ai-proposal-batch-queue-view.md) (`U-12 Rev.1`・メッセージ単位バッチ Undo `onUndoBatch?` 追加)
> - [`docs/interfaces/U13-ai-composer-settings-bar.md`](./interfaces/U13-ai-composer-settings-bar.md) (`U-13 Rev.1`・キーボード `±24px` 調整)
> - **既存回帰制約（必読）**: `src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx` により、`src/components/AiConsultantPanel.tsx` 内に `min-h-[36px]` / `min-h-[32px]` リテラルを残すこと、および `src/components/AppShell.tsx` 内に `min-h-[36px]` / `min-h-[34px]` リテラルを残すことは禁止（純粋部品 `U-12`/`U-13` 側で `min-h-[44px] lg:min-h-8` 等を使用する）。

### 34.1 ペルソナ分離方針（Confirmation vs Falsification）

- **Stage A（Confirmation ペルソナ）**: 6 つのユーザー要望＋自己監査補完（①全画面ホイール/スクロール正常化＆全モーダル `max-h-[90dvh] overflow-y-auto overscroll-contain`＆`U-11` 常時 `data-modeless-window="true"`、②時系列の本格 3 モード・グラフィカル描画＆`TIMELINE_SWIMLANE_GROUP_BY` 永続化＆`Shift+ホイール` 横スクロール、③人物/組織図の本格 4 モード・グラフィカル描画＆`TimelinePersonOrgView` 旧重複カード一本化＆4 モード共通 4 形式書出、④AI/MCP 27 ツール完全リファレンス＆3 段階記述基準・1 ノード 1 原子要素［15〜25 件/ラウンド×20 ラウンド分割指針］・複数日付基準・`propose_create_node`/`propose_update_node` 補完項目・正規 21 紛争類型同期、⑤`tempId` 同一ターン一括登録＆バグ/隠れ上限 6 点修正［`deadlineCategory`/`scheduleType`/`transactionKind`/`involvedActorIds`・`existingEdges`・非 OpenAI 自動 `json-fallback`・`executedRounds >= maxToolRounds` 実ラウンド判定・`case_list_nodes`/`case_search` ページング＆上限拡張］＆単一暗号化トランザクション一括承認/却下/バッチ逆順 Undo、⑥60〜200 件大量提案キュー＆まとめて Undo `U-12`・実行中ツール進捗 5 件圧縮・下部 1 行独立設定バー＆上辺リサイズ `U-13`）が確定 IF 契約および UI 結合で 100% 意図通りに動作することを検証する。
- **Stage B（Falsification ペルソナ）**:
  - スクロール死活：視点切替往復後のホイールイベント誤奪取・モデルレス窓上でのズーム暴発・全モーダル（`AppShell` / `TrashPermanentDeleteModal` / `WorkspaceDeepCopyModal` / `PwaInstallControl`）の小画面オーバーフロー到達不能・不正 `deltaY`/`perspective` 注入。
  - グラフィカル描画破綻：0 件空データ・100 年超巨大日付幅・不正 `zoomRange`・循環組織ツリー・負/ゼロ幅ビューポートでの `NaN`/`Infinity`/無限ループ・暗黙 `Date.now()` 混入・`TimelinePersonOrgView` への旧重複組織図カード残存。
  - AI ツール＆一括登録破壊：27 ツール中 1 パラメータでも `description` 欠落・1 ラウンド 60 並列ツール呼出での `reachedMaxToolRounds` 誤判定（旧 `toolTrace.length >= maxToolRounds` バグ再発）・`case_list_nodes`/`case_search` の不正 `offset`/`limit` または旧 120/25 件ハード切り捨て再発・不正 `tempId` 文字/重複 `tempId` 同一ターン登録・循環参照・`D-19.restoreAiTokens` による `tempId`/日付/列挙識別子破損・非 OpenAI でのネイティブツール誤送信・`deadlineCategory`/`scheduleType`/`transactionKind` ハードコード上書き再発・`involvedActorIds`/`endDateYmd`/`partySide`/`dueDateYmd`/`amountYen`/`roleLabel` 欠落または Undo 復元欠損・一括処理で `commitActiveCase` が N 回呼ばれる N+1 暗号化再発・`explicit-approval-required` / `destructive-soft-delete` の一括承認誤混入。
  - チャット UI 安全性：クラウドプロファイルでの仮名化強制解除試行・ローカル仮名化 OFF 時の `window.confirm` 混入・60 件並列実行中 `liveToolActivities` の無制限縦伸び・リサイズ高さの `NaN`/画面外クランプ逸脱・既存 `v18RealUiRenderingAndInteractions.test.tsx` 静的制約破壊。

---

### 34.2 テストマトリクス（v2.0 `REQ-157〜REQ-162`）

#### 34.2.1 全画面マウスホイール・スクロールルーティング・グラフィカル SVG テーマトークン・新カタログ（`D-33 Rev.15`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D33-C31`** | `D-33 Rev.15` (`workspaceFlowAndWindowPolicy.test.ts`) | Confirmation | `evaluateCanvasWheelRouting` の 6 段階優先分岐を全経路検証：①`perspective !== 'relation'`（`'timeline'`/`'actor'`/`'claims'`）は常に `allow-native-scroll`、②`perspective === 'relation'` でも `isInsideModelessWindow: true` → `allow-native-scroll`、③`isInsideOverlayOrHud: true` → `allow-native-scroll`、④`isInsideScrollableChild: true` → `allow-native-scroll`、⑤`deltaY === 0` → `allow-native-scroll`、⑥`perspective === 'relation'` かつ全フラグ `false` で `deltaY < 0` → `zoom-canvas`（`zoomFactor: 1.1`）／`deltaY > 0` → `zoom-canvas`（`zoomFactor: 0.9`）（`REQ-157`） | 全 6 経路の `action`・`zoomFactor`・`reason` が IF 契約と 100% 一致 |
| **`D33-C32`** | `D-33 Rev.15` | Confirmation | `resolvePerspectiveSvgThemeTokens(false)`（ライト）と `resolvePerspectiveSvgThemeTokens(true)`（ダーク）が双方とも全必須フィールドを非空文字列で返し、ライト/ダーク間で背景・文字・枠線・ヒートマップ色が明確に分化していること；`heatmapScale.length === 5`、`nodeKindAccent` が全 11 種ノード種別キーを網羅、`edgeStrokeByKind` が全 12 種エッジ種別キーを網羅すること（`REQ-158`, `REQ-159`） | ライト/ダーク SVG トークン全キー網羅・コントラスト分化 100% 一致 |
| **`D33-C33`** | `D-33 Rev.15` | Confirmation | ①`TIMELINE_DISPLAY_MODE_CATALOG`（3 件：`swimlane-gantt` / `vertical-split` / `compact-list`）、②`TIMELINE_SWIMLANE_GROUP_BY_CATALOG`（2 件：`actor` / `kind`）、③`ACTOR_DISPLAY_MODE_CATALOG`（4 件：`org-chart-svg` / `sociogram-svg` / `ego-network-svg` / `heatmap-matrix`）の各 `value` 一意性・日本語ラベル非空・内部 ID 露出ゼロ、④`WORKSPACE_PREF_STORAGE_KEYS` に全 **7 キー**（`SHOW_ACTOR_NODES_ON_MAP` / `DEFAULT_EDGE_ANCHOR_MODE` / `HUD_DOCK_STATE` / `TIMELINE_DISPLAY_MODE` / `TIMELINE_SWIMLANE_GROUP_BY` / `ACTOR_DISPLAY_MODE` / `AI_COMPOSER_HEIGHT_PX`）が一意に定義されていること（`REQ-158`, `REQ-159`, `REQ-162`） | 全 3 カタログ＆7 ストレージキー定数が正本契約と完全一致 |
| **`D33-F19`** | `D-33 Rev.15` | Falsification (#1/#2/#3) | `evaluateCanvasWheelRouting` へ①`null`/非オブジェクト、②未知の `perspective`（`'invalid'`・誤記 `'actors'`）、③`deltaY: NaN` / `Infinity` / `-Infinity`、④`isInsideModelessWindow` / `isInsideOverlayOrHud` / `isInsideScrollableChild` に非 boolean 値（`'true'`/`1`/`undefined`）を渡した場合、例外送出ゼロで `err('INVALID_INPUT')` かつ正確な `field` 名を返すこと | 不正入力 4 種すべてが `INVALID_INPUT`＋正確な `field` で遮断 |
| **`D33-F20`** | `D-33 Rev.15` | Falsification (#5) | `resolvePerspectiveSvgThemeTokens` の返却オブジェクトや `TIMELINE_DISPLAY_MODE_CATALOG` / `ACTOR_DISPLAY_MODE_CATALOG` が暗黙のグローバル状態や DOM (`document`/`window`) に依存せず、連続呼出で決定論的かつ独立した値を返すこと | 外部 DOM/グローバル状態依存ゼロ・決定論 100% |

#### 34.2.2 グラフィカル時系列（スイムレーン×ガント・左右分割）＆人物/組織図（4 モード）純粋レイアウトエンジン（`D-34 Rev.4`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D34-C11`** | `D-34 Rev.4` (`nodeMultiPerspectiveLayoutEngine.test.ts`) | Confirmation | `computeGraphicalTimelineLayout`（`swimlaneGroupBy: 'actor'` および `'kind'`）：①比例時間軸 `axisTicks` 算出、②`gapCompressThresholdDays`（既定 90 日）以上の空白期間に対する `gapBreaks` 圧縮（`elapsedLabel` 生成＋座標圧縮確認）、③`todayYmd` 基準線および `deadline` ノード由来 `referenceLines` 生成（`todayYmd` 未指定時は今日基準線を出力せず暗黙 `Date.now()` 非使用を証明）、④`CTX`（`periodNote` 期間表記）および `endDateYmd` 付きノードの `ganttSpans`（進行中 `ongoingEnd: true` 含む）算出、⑤同レーン近接イベントの `staggerRow` 重複回避段組み、⑥`crossLaneArrows` の有限 SVG 3 次ベジェパス生成、⑦24 ビン `densityBins`（`normalizedHeight ∈ [0, 1]`）および `zoomRange` 指定時の X 軸拡大スケーリング、⑧未所属人物レーン（`actor` 分類時）および `NODE_KIND_SORT_ORDER` 順（`kind` 分類時）の安定整列（`REQ-158`） | 全 8 構成要素が有限数値・仕様通り決定論生成 |
| **`D34-C12`** | `D-34 Rev.4` | Confirmation | `computeGraphicalTimelineLayout` の `verticalSplitEntries`：①4 値 `partySide` の正確な左右振分け（`'self'` → `'left'`、`'opponent'` → `'right'`、`'third-party'` → `'left'`［第三者・中立側として左/中央規約に準拠］、`'neutral'` / 未指定 → `'center'`）、②連続エントリ間の `elapsedGapDays`・`elapsedGapLabel` および 90 日超時の `isLongGap: true` 判定、③無日付ノードの `undatedNodes` 独立格納および `pinnedContextNodes` 抽出（`REQ-158`） | 4 値 `partySide` 分類・経過日数区切り・無日付/前提分離が完全一致 |
| **`D34-C13`** | `D-34 Rev.4` | Confirmation | `computeGraphicalActorRelationLayout` の①`orgChart`（`organization`/`department`/`public-agency` の階層包含ボックス `enclosures`・直交エルボー実線 `hierarchy`/`affiliated` vs 破線 `relation`・`collapsedBranchIds` 指定時の子孫非表示＆`descendantCount` 正確算出）、②`sociogram`（`self`/`opponent`/`third-party` の 3 陣営 `factionZones` 配置・4 値 `partySide` 反映・多重曲線ファンアウト・エッジ太さ `strokeWidthPx ∈ [1.5, 5]`）、③`egoNetwork`（`focusActorId` 中心 `ring: 0`・1 ホップ `ring: 1`・2 ホップ `ring: 2`・他者間エッジ `isAlterAlterTie: true` 識別）、④`heatmapMatrix`（`intensityLevel ∈ {0..4}` および最頻関係 `dominantKind`・`summaryTooltip`）（`REQ-159`） | 4 モードすべての幾何座標・エッジ・強度が仕様通り生成 |
| **`D34-C14`** | `D-34 Rev.4` | Confirmation | 既存関数との共存保証：`computeGraphicalTimelineLayout` / `computeGraphicalActorRelationLayout` 追加後も `projectTimelinePerspectiveViewModel`・`projectActorRelationPerspectiveViewModel`・`computeRoutedGraphEdges` の出力および挙動に回帰がないこと | 既存 8 関数の非デグレ 100% 維持 |
| **`D34-F09`** | `D-34 Rev.4` | Falsification (#1/#2/#3/#10) | `computeGraphicalTimelineLayout` 破壊検証：①有日付ノード 0 件（全無日付または完全空配列）でも `err` にせず `ok` で有限最小幅/高さ・`minDateYmd: null`・`maxDateYmd: null`・`NaN` ゼロを返すこと、②不正 `todayYmd`（`'2026-13-40'`/`'abc'`）・不正 `zoomRange`（`start < 0`, `end > 1`, `start >= end`, `NaN`）・`viewportWidthPx <= 0`・`gapCompressThresholdDays <= 0`・不正 `swimlaneGroupBy` に対して `err('INVALID_INPUT')`＋正確な `field` を返すこと、③100 年超スパンや同一日 20 件集中でも全座標が有限数値で `staggerRow` が破綻しないこと | 空データ安全・不正パラメータ全遮断・極端スパン/集中耐性 100% |
| **`D34-F10`** | `D-34 Rev.4` | Falsification (#1/#2/#7/#10) | `computeGraphicalActorRelationLayout` 破壊検証：①人物ノード 0 件でも `ok` で有限最小寸法・`centerActorId: null`・`NaN` ゼロを返すこと、②循環 `hierarchy`（`A → B → C → A`）や自己参照で無限ループせず `cycleWarnings` を出力しつつ全ノード配置を完了すること、③`viewportWidthPx <= 0` / `NaN` や非配列/非文字列を含む `collapsedBranchIds` に対して `err('INVALID_INPUT')`＋正確な `field` を返すこと、④存在しない `focusActorId` を渡してもクラッシュせず自動中心選択または空安全フォールバックすること | 0 件安全・循環停止保証・不正入力全拒否 |

#### 34.2.3 AI/MCP 27 ツール完全リファレンス・3 段階記述基準・`tempId`＆トポロジカル一括順序・プロバイダ別モード解決・読取ページング・実ラウンド判定（`D-35 Rev.8` & `B-08 Rev.5` & `O-04 Rev.9`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D35-C25`** | `D-35 Rev.8` (`aiConsultantToolEngine.test.ts`) | Confirmation | **27 ツール単一ソース完全定義検証（`REQ-160`）**：`listToolDefinitions()` が全 27 ツール（読取 16＋書込提案 11）を返し、①全 27 ツールが非空の `category`・`whenToCall`・`usageNotes` を保持、②全 27 ツールの `parameters.properties` に含まれる**すべてのパラメータキー**が非空の `description` を保持（1 項目も欠落ゼロ）、③`propose_create_node` が `tempId`/`endDateYmd`/`partySide` を定義、`propose_update_node` が `occurredAt`/`endDateYmd`/`partySide`/`dueDateYmd`/`amountYen`/`roleLabel` を定義、`case_list_nodes` が `offset`/`limit` を定義、`case_search` が `limit` を定義、`propose_update_case_meta` の `disputeType` enum が `CANONICAL_DISPUTE_TYPE_CATALOG` の全 **21 紛争類型**と完全一致すること | 27 ツール × 全パラメータ・補完スキーマ・21 紛争類型カバレッジ 100% |
| **`D35-C26`** | `D-35 Rev.8` | Confirmation | **`buildConsultantSystemPrompt` 7 大指針＋分割指針網羅検証（`REQ-160`）**：生成プロンプトが①3 段階記述基準（**レベル A: 100% 原文維持**／**レベル B: 簡潔要約 `title` 15〜30 字・`label` 4〜12 字**／**レベル C: 構造化 5W1H 概要 `description`・推測不可時は `[未確認／要確認]`**）、②**1 ノード＝1 原子要素**・件数自己上限の禁止＆**1 ラウンド 15〜25 件×複数ラウンド（最大 20 ラウンド）分割出力指針**・過密ノード分割手順、③**複数日付の登録基準マトリクス**（出来事/連絡/取引/合意/期限/背景・日付捏造厳禁）、④**9 ノード種別 × 項目マトリクス**＆**12 エッジ方向ガイド**＆**案 A `involvedActorIds` 規則**、⑤**全 27 ツール名一覧＆詳細マニュアル**（`listToolDefinitions()` 単一ソース動的生成、`json-fallback` 時は全パラメータ仕様展開）、⑥**Good / Bad 対比 Few-Shot 登録例**（`tempId` 並列登録例含む）をすべて含むこと | 全 7 セクション・分割登録指針・全 27 ツール名がプロンプトへ漏れなく含まれる |
| **`D35-C27`** | `D-35 Rev.8` | Confirmation | **`tempId` 受理＆同一ターン先行参照検証（`REQ-161`）**：`validateToolCallAndBuildProposal` が①`propose_create_node` / `propose_create_law_node` で有効な `tempId`（例：`tmp-actor-1`, `tmp_fact.01:a`）を受理し `proposal.payload.tempId` へ保持、②`pendingTempIds` に含まれる `tempId` を `connectToNodeId` / `fromNodeId` / `toNodeId` として指定した場合に `NOT_FOUND` にせず受理、③`pendingTempActorIds` に含まれる `tempId` を `involvedActorIds` へ指定した場合に受理すること | 同一ターン内 `tempId` 発行・エッジ接続・人物紐付けが全件 `ok: true` |
| **`D35-C28`** | `D-35 Rev.8` | Confirmation | **`planProposalBatchExecutionOrder` トポロジカル順序＆安全ティア分離（`REQ-161`）**：混在する提案配列（エッジ接続・更新・通常ノード・人物ノード・明示承認必須・論理削除）を入力した際、①`orderedProposalIds` が **`actor` 新規作成 → 非 `actor` 新規作成（`fact`/`context`/`claim`/`law`/`deadline`/`agreement`/`transaction`）→ 既存ノード更新 → エッジ接続/更新 → その他** の決定論的順序で並ぶこと、②`tempIdCreators` マップが全 `tempId → proposalId` を正確に保持すること、③`standardProposalIds`・`explicitApprovalProposalIds`・`destructiveProposalIds` が互いに排他かつ完全分割されること | 依存順序・`tempId` 索引・3 ティア完全分離が 100% 一致 |
| **`D35-C29`** | `D-35 Rev.8` | Confirmation | **`resolveEffectiveToolCallMode` 全組合せ網羅（`REQ-161`）**：4 プロバイダ（`openai-compatible` / `ollama-local` / `anthropic` / `gemini`）× 3 設定モード（`auto` / `native-tools` / `json-fallback`）× `forceJsonFallback`（`false` / `true`）の全 24 組合せを `it.each` 検証。`openai-compatible` かつ `forceJsonFallback: false` で `auto`/`native-tools` のときのみ `'native-tools'`、その他の全組合せ（`ollama-local` / `anthropic` / `gemini` は `auto`/`native-tools` でも常時）で `'json-fallback'` を返すこと | 全 24 組合せが仕様通り 100% 一致 |
| **`D35-C30`** | `D-35 Rev.8` | Confirmation | **`validateAiRuntimeSettings` 上限引き上げ＆定数確認（`REQ-161`, `REQ-162`）**：`maxToolRounds` の既定値が **`8`**、最小 `1`・最大 **`20`** まで受理されること；`AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT === 5`、`AI_CASE_LIST_NODES_LIMIT_BOUNDS`（`{ min: 1, max: 500, defaultValue: 200 }`）、`AI_CASE_SEARCH_LIMIT_BOUNDS`（`{ min: 1, max: 200, defaultValue: 50 }`）が契約値と一致すること | 既定 8・許容 `[1, 20]`・各種上限/圧縮定数完全一致 |
| **`D35-C31`** | `D-35 Rev.8` | Confirmation | **`computeComposerHeightPx` リサイズクランプ（`REQ-162`）**：範囲内（`120`）はそのまま返却、最小未満（`20`）は `60`、最大超過（`900`）は `420`、`maxViewportHeightPx: 600` 指定時は `min(420, floor(600 * 0.55)) = 330` へクランプされること | 下限 60・上限 420・画面高 55% クランプ完全一致 |
| **`D35-C32`** | `D-35 Rev.8` | Confirmation | **補完スキーマ検証（`REQ-160`, `REQ-161`）**：①`propose_create_node` が `partySide` 全 4 値（`'self'`/`'opponent'`/`'third-party'`/`'neutral'`）および `endDateYmd`（`'2026-06-30'`）を受理・保持、②`propose_update_node` が `occurredAt`・`endDateYmd`・`partySide`・`dueDateYmd`・`amountYen`（非負整数円）・`roleLabel` の各単一フィールド更新でも「更新項目 0 件」とせず受理、③`propose_update_case_meta` が正規全 21 紛争類型（例：`'real-estate-lease-management'`, `'labor-dismissal-harassment'`, `'medical-care'` 等）をすべて受理、④`case_list_nodes` が `offset`（既定 0）・`limit`（既定 200・最大 500）を、`case_search` が `limit`（既定 50・最大 200）を正規化返却すること | 補完 4 領域の正規入力が全件 `ok: true` |
| **`D35-F15`** | `D-35 Rev.8` | Falsification (#1/#2/#3) | `validateToolCallAndBuildProposal` への不正 `tempId`（空文字・空白のみ・65 文字超・空白/日本語/記号含む `'tmp 1'`/`'tmp/1'`/`'一時1'`）はすべて `err('INVALID_INPUT')`（`field: 'tempId'`）で拒否；`pendingTempIds` にも既存ノードにも存在しない `fromNodeId`/`toNodeId`/`connectToNodeId` は `err('NOT_FOUND')` で拒否 | 不正 `tempId` ＆未定義参照を 100% 遮断 |
| **`D35-F16`** | `D-35 Rev.8` | Falsification (#1/#4) | `planProposalBatchExecutionOrder` への①非配列 `proposals` → `err('INVALID_INPUT', field: 'proposals')`、②重複 `proposalId` → `err('DUPLICATE_ENTITY', field: 'proposalId')`、③複数作成提案での重複 `tempId` → `err('DUPLICATE_ENTITY', field: 'tempId')`、④空配列 `[]` → 空計画の `ok` 返却 | 不正配列・重複 ID・重複 `tempId` を正確なエラーコード/フィールドで遮断 |
| **`D35-F17`** | `D-35 Rev.8` | Falsification (#2) | `validateAiRuntimeSettings` で `maxToolRounds: 0` / `-1` / `21` / `1.5` / `NaN` がすべて `err('INVALID_INPUT')` で拒否されること | 範囲外・非整数 `maxToolRounds` 全拒否 |
| **`D35-F18`** | `D-35 Rev.8` | Falsification (#1/#2) | `computeComposerHeightPx` へ `NaN` / `Infinity` / `-Infinity` / 負数や極小 `maxViewportHeightPx`（例：`80` → 下限 `60` より小さくならない安全保証）を渡しても有限安全値（既定 `72` または `60`）を返すこと | `NaN`/`Infinity`/極小ビューポートで UI 崩壊ゼロ |
| **`D35-F19`** | `D-35 Rev.8` | Falsification (#1/#2/#3/#11) | ①`propose_create_node` に空 `title`・不正 `partySide`・不正 `endDateYmd`（`'2026/05/01'`/`'2026-02-30'`）・不正 `deadlineCategory`/`scheduleType`/`transactionKind` を渡した際に黙って丸め込まず `INVALID_INPUT` 拒否、②`propose_update_node` に負数/小数 `amountYen`（`-100`/`12.5`）・不正 `dueDateYmd`/`endDateYmd`/`partySide` を渡した際に `INVALID_INPUT` 拒否、③`case_list_nodes` の `offset: -1` / `limit: 0` / `limit: 501` / 非整数、および `case_search` の `limit: 0` / `limit: 201` / 非整数が `err('INVALID_INPUT')` で拒否されること | 不正値すり抜け・範囲外ページング・暗黙丸め込みゼロ |
| **`B08-C10`** | `B-08 Rev.5` (`b08ByoAiClient.test.ts`) | Confirmation | `supportsNativeToolCalling('openai-compatible') === true`、かつ `'ollama-local' | 'anthropic' | 'gemini'` すべて `false` を返すこと；`completeChat` で非 `openai-compatible` プロバイダ（`gemini`/`anthropic`/`ollama-local`）実行時は常に `nativeToolsSupported: false` が設定されること（`REQ-161`） | プロバイダ別ネイティブツール判定と応答フラグ完全一致 |
| **`B08-F10`** | `B-08 Rev.5` | Falsification (#1/#3) | 未知のプロバイダ文字列や空文字を `supportsNativeToolCalling` へ渡しても例外を投げず安全に `false` を返すこと | 未知プロバイダの安全フォールバック |
| **`O04-C22`** | `O-04 Rev.9` (`aiAndLegalGuidanceOrchestrator.test.ts`) | Confirmation | **非 `openai-compatible` プロバイダ自動 JSON フォールバック（`REQ-161`）**：`gemini` / `anthropic` / `ollama-local` に対し `toolCallMode: 'auto'` または `'native-tools'` で `runAiConsultantTurn` を実行した際、Round 1 から自動で `effectiveToolMode: 'json-fallback'` が選ばれ、`B-08.completeChat` へ `tools` 引数が渡されず（空または未指定）、戻り値に `effectiveToolMode: 'json-fallback'`・`usedFallbackProtocol: true` が記録されること | 非 OpenAI 3 プロバイダでネイティブツール不発・空振り 0 件 |
| **`O04-C23`** | `O-04 Rev.9` | Confirmation | **`existingEdges` 接続＆構造的重複エッジ遮断（`REQ-161`）**：`caseReadSnapshot.existingEdges` が `D-35.validateToolCallAndBuildProposal` へ確実に渡され、既存 `timeline-next` 等の構造的単一エッジや完全重複エッジの再提案が `toolTrace` 上で `rejected` となること | `existingEdges` バイパス欠陥の完全解消 |
| **`O04-C24`** | `O-04 Rev.9` | Confirmation | **同一ターン並列 `tempId` 先行スキャン＆バッチ解決貫通（`REQ-161`）**：1 ラウンド内で並列返却された①`propose_create_node(kind:'actor', tempId:'tmp-a1')`、②`propose_create_node(kind:'fact', tempId:'tmp-f1', involvedActorIds:['tmp-a1'])`、③`propose_connect_edge(fromNodeId:'tmp-f1', toNodeId:'existing-node-1')` が全件 `proposed` として受理され、返却 `proposals` へ正確に格納されること；かつクラウド AI 仮名化有効時に `D-19.restoreAiTokens` が自然言語項目を復元しつつ `tempId`・`fromNodeId`・`toNodeId`・`connectToNodeId`・`involvedActorIds`・日付（`occurredAt`/`endDateYmd`/`dueDateYmd`）・列挙値（`partySide`/`deadlineCategory`/`scheduleType`/`transactionKind`）を 1 文字も改変しないこと | 同一ターン内の人物→事実→関係線一括提案＆識別子/日付/列挙保全が 100% 動作 |
| **`O04-C25`** | `O-04 Rev.9` | Confirmation | **`reachedMaxToolRounds` 実ラウンド判定＆読取ページングメタ返却（`REQ-161`）**：①`maxToolRounds: 8` の設定で Round 1 に **60 件の並列ツール呼び出し**を実行して Round 2 で自然終了した場合、`executedRounds === 1 < 8` なので `reachedMaxToolRounds: false` と判定され誤った「最大ツール実行回数に達しました」文言が出ないこと、②実際に `executedRounds === maxToolRounds`（例：2 ラウンド上限で 2 ラウンド連続ツール呼出）に到達したときのみ `reachedMaxToolRounds: true` となること、③`case_list_nodes({ offset: 50, limit: 100 })` が `{ nodes, totalCount, offset: 50, limit: 100, truncated }` を返し、`case_search({ query, limit: 80 })` が `{ hits, totalCount, limit: 80, truncated }` を返すこと（既存テストの後方互換モック `(nodeKind) => [...]` とも両立） | 60 件並列 1 ラウンドでの誤上限発火ゼロ・ページング＆`truncated` 通知完全一致 |
| **`O04-F19`** | `O-04 Rev.9` | Falsification (#4/#11) | 同一ターン内で重複する `tempId: 'tmp-dup'` を 2 つの `propose_create_node` が発行した場合、1 件目は受理・2 件目は `DUPLICATE_ENTITY` 相当で `toolTrace` が `rejected` となり、後続提案へ不正登録されないこと；また不正フォーマットの `tempId` は先行スキャン対象に含めず `rejected` すること | 同一ターン重複/不正 `tempId` 注入を 100% 遮断 |
| **`O04-F20`** | `O-04 Rev.9` | Falsification (#11) | クラウド AI（`isLocalProvider: false`）で仮名化 ON のまま大量（60 件規模）提案が返却されても、送信プロンプトおよび `existingEdges`・ページング後の `case_list_nodes`/`case_search` 結果に生実名が 0 バイトも漏洩しないこと | 大量提案＆読取結果送信時の実名漏洩 0 バイト |

#### 34.2.4 純粋 UI 部品刷新・新設（`U-07 Rev.3`, `U-08 Rev.3`, `U-11 Rev.3`, `U-12 Rev.1`, `U-13 Rev.1`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U07-C02`** | `U-07 Rev.3` (`src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`) | Confirmation | 表示モード切替タブ（`swimlane-gantt`［既定］/`vertical-split`/`compact-list`）が `displayModeOptions`（`TIMELINE_DISPLAY_MODE_CATALOG`）から描画され、切替クリックで `onChangeDisplayMode` が正確発火すること；`swimlane-gantt` で SVG スイムレーン・ガント帯・期間省略波線（`gapBreaks`）・基準線・密度ミニマップが描画され、グルーピング切替（`actor`/`kind`）で `onChangeSwimlaneGroupBy` が発火し、`Shift+ホイール` 横スクロール対応コンテナ（`overflow-x-auto`）を備えること（`REQ-157`, `REQ-158`） | 3 モード切替・本格スイムレーン×ガント SVG・横スクロールコンテナ完全一致 |
| **`U07-C03`** | `U-07 Rev.3` | Confirmation | `vertical-split` モードで左右 2 陣営配置と長期空白区切りラベルが描かれ、`compact-list` モードで従来の高密度年表リストが欠落なく描画されること；最上部に常時ピン留め背景・前提（`CTX`）帯、下部に無日付トレイが表示され、ノードクリックで `onSelectItem`・編集ボタンで `onEditItem` が発火すること（`REQ-158`） | 全 3 モード・`CTX` ピン留め・無日付トレイ・操作コールバック一致 |
| **`U07-C04`** | `U-07 Rev.3` | Confirmation | ライト/ダーク両方の `themeTokens` Props に完全連動して SVG `fill`/`stroke` が描画され、ハードコード Hex 色・`rounded-full` が 0 件であること（`REQ-158`） | テーマ完全追従・ゼロピル・ハードコードゼロ |
| **`U07-F02`** | `U-07 Rev.3` | Falsification (#1/#2) | 有日付ノード 0 件・無日付 0 件・`CTX` 0 件の完全空状態でも SVG 例外や `NaN` 属性を出さず空状態 CTA（`onAddEvent`）を安全表示すること；ズーム操作範囲外でも破綻しないこと | 空状態・極端データでの描画クラッシュゼロ |
| **`U08-C02`** | `U-08 Rev.3` (`src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx`) | Confirmation | 4 モード切替タブ（`org-chart-svg`［既定］/`sociogram-svg`/`ego-network-svg`/`heatmap-matrix`）が `displayModeOptions`（`ACTOR_DISPLAY_MODE_CATALOG`）から描画され、`onChangeDisplayMode` が発火すること；`org-chart-svg` で組織包含ボックス・直交エルボー・枝折りたたみボタン（`onToggleBranchCollapse`）が動作すること（`REQ-159`） | 4 モード切替＆組織包含 SVG・枝折りたたみ完全一致 |
| **`U08-C03`** | `U-08 Rev.3` | Confirmation | `sociogram-svg`（3 陣営ゾーン＋曲線矢印）、`ego-network-svg`（中心/1 ホップ/2 ホップ同心円＋人物クリックで `onSelectActor` 中心切替）、`heatmap-matrix`（濃淡セル＋クリック詳細表示）がそれぞれ正確描画され、右ペイン人物詳細ドシエと同期すること（`REQ-159`） | ソシオグラム・エゴネット・ヒートマップ全 3 視点とドシエ同期一致 |
| **`U08-C04`** | `U-08 Rev.3` | Confirmation | 4 モードすべてで共通の 4 形式エクスポート（`'svg' | 'png' | 'pdf' | 'mermaid'`）ボタンが `onExportOrgChart(format)` を正確発火し、循環警告 `cycleWarnings` がある場合に警告バナーが表示されること（`REQ-159`） | 4 モード共通 4 形式エクスポート導線＆循環警告一致 |
| **`U08-C05`** | `U-08 Rev.3` | Confirmation | `themeTokens`（ライト/ダーク）完全連動、ゼロピル（`rounded-full` ゼロ）、44px 最小操作領域準拠（`REQ-159`） | テーマ連動＆UX 規律 100% |
| **`U08-F02`** | `U-08 Rev.3` | Falsification (#1) | 人物 0 件・関係線 0 件でも空状態 CTA（`onAddActor`）を表示し、SVG に `NaN` 座標を 1 つも出力しないこと | 空状態描画安全 100% |
| **`U11-C02`** | `U-11 Rev.3` (`src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx`) | Confirmation | ルート要素に必ず **`data-modeless-window="true"`** 属性が付与され、本文スクロール領域に `min-h-0`・`overflow-y-auto`・`overscroll-contain` が適用されていること；`placement: 'canvas'` 時は `instance.bounds`（`x`/`y`/`width`/`height`）で配置されること（`REQ-157`） | モデルレス窓ホイール隔離属性・独立スクロール・座標契約 100% 一致 |
| **`U11-F02`** | `U-11 Rev.3` | Falsification (#1/#2) | `placement` 全 5 値（`canvas`/`viewport`/`dock-left`/`dock-right`/`dock-bottom`）＋`maximized: true`＋`minimized: true` のすべてで `data-modeless-window="true"` が欠落せず、スクロール領域の高さ制約が崩れないこと | 全配置・最大化・最小化での属性欠落ゼロ |
| **`U12-C01`** | `U-12 Rev.1` (`src/components/pure/__tests__/AiProposalBatchQueueView.test.tsx`［新規］) | Confirmation | **大量提案（60〜100 件）スリム 1 行キュー＆自動グルーピング（`REQ-162`）**：1 メッセージ内 60 件の提案を 1 行コンパクト行で破綻なく描画し、`>= 6` 件時にノード種別/操作種別アコーディオン自動グループ化されること；行クリックで個別詳細アコーディオンが展開/折りたたみでき、`CTX` ノード提案に専用バッジが表示されること | 60 件規模の視認性・種別グルーピング・展開操作が完全動作 |
| **`U12-C02`** | `U-12 Rev.1` | Confirmation | **キュー内部スクロール＆上下 Sticky 操作バー＆メッセージ単位まとめて Undo（`REQ-162`）**：提案リスト本体が `max-h-[340px]`・`overflow-y-auto`・`overscroll-contain` の独立スクロール領域を持ち、上部に Sticky サマリー/一括選択・**適用済かつ `canUndo: true` が 2 件以上時に「この応答の反映をまとめて取り消す（N件）」ボタン（`onUndoBatch` 発火）**、下部に Sticky「選択中を反映（N件）」「すべて反映（通常N件）」バーを備え、最上部へスクロールせず一括承認/まとめて Undo できること | 内部スクロール隔離＆下部 Sticky 一括操作＆バッチ Undo 完全動作 |
| **`U12-C03`** | `U-12 Rev.1` | Confirmation | **`AiPendingProposalsStickyBar`（パネル下部常設バー）（`REQ-162`）**：チャット全体の未承認提案が `>= 1` 件のときに常設表示され、合計件数（通常件数・要個別確認件数・種別内訳）と「未承認をすべて反映（通常N件）」「一覧へ移動（`onJumpToLatestQueue`）」「すべて却下（インライン 2 段階確認、`window.confirm` 不使用）」が動作すること；0 件時は `null` で非表示 | 常設バーの表示/非表示・インライン 2 段階却下・全操作一致 |
| **`U12-C04`** | `U-12 Rev.1` | Confirmation | ゼロピル規律（`rounded-full` 0 件）、44px モバイルタッチ領域＋デスクトップコンパクト密度（`min-h-[44px] lg:min-h-8` 等）、`isBatchApplying` 中の二重送信防止 | UX 規律・連打抑止 100% |
| **`U12-F01`** | `U-12 Rev.1` | Falsification (#9/#11) | **安全ティア厳格隔離（最重要）**：`safetyTier === 'explicit-approval-required'` および `'destructive-soft-delete'` の提案は、①「すべて選択」チェックボックスで一切選択されないこと、②「選択中を反映（`onApproveBatch`）」および「未承認をすべて反映（`onApproveAllStandard`）」へ渡される ID 配列へ **1 件も混入しない** こと、③個別の明示承認ボタン（`onApproveOne`）でのみ承認可能であること | 危険/要明示承認提案の一括誤承認 0% |
| **`U12-F02`** | `U-12 Rev.1` | Falsification (#1/#10) | 100 件一括描画・全件適用済/却下済リスト・適用済 1 件のみ時に `onUndoBatch` ボタン非表示・長大タイトル（300 文字）でもレイアウト溢れや例外ゼロ；`window.confirm` / `window.alert` 呼出 0 件 | 大量/異常テキスト耐性・禁止 API ゼロ |
| **`U13-C01`** | `U-13 Rev.1` (`src/components/pure/__tests__/AiComposerSettingsBar.test.tsx`［新規］) | Confirmation | **コンポーザー下部 1 行コンパクト設定バー（`REQ-162`）**：①モデル選択トリガー（現在モデル名短縮表示）クリックで**上方向展開ポップオーバー**（`bottom-full`）が開き、プロファイル切替で `onSelectProfile`・「AI 設定を開く」で `onOpenAiSettings` が発火、②仮名化トグル（`pseudonymizeBeforeSend`）、③自動反映トグル（`onChangeAutoApply`）が 1 行にコンパクト配置されること | 上部巨大設定帯の撤去後、下部 1 行で全設定が完結 |
| **`U13-C02`** | `U-13 Rev.1` | Confirmation | **上方向ドラッグリサイズハンドル `AiComposerResizeHandle`（`REQ-162`）**：①`role="separator"`・`aria-orientation="horizontal"`・`aria-valuenow`/`aria-valuemin`/`aria-valuemax` を保持、②ポインタダウン後に上方向へ 60px ドラッグ（`startY - currentY = +60`）すると `onResizeHeight(currentHeightPx + 60)` が発火、③キーボード `ArrowUp`（**`+24px`**）・`ArrowDown`（**`-24px`**）・`Home`（最小）・`End`（最大）およびダブルクリックで `onResetHeight` が発火すること | ポインタ上方向ドラッグ・キーボード `±24px`・ダブルクリック初期化完全一致 |
| **`U13-C03`** | `U-13 Rev.1` | Confirmation | **ローカル AI 仮名化 OFF 時のインライン 2 段階上方向確認ポップオーバー（`REQ-162`）**：`isCloudProfile: false` かつ `pseudonymizeBeforeSend: true` の状態で仮名化トグルを OFF にすると即座に `onChangePseudonymize(false)` を呼ばず、上方向確認ポップオーバーを表示し、確認ボタン押下時のみ `onChangePseudonymize(false)` が発火すること（`window.confirm` 不使用） | 安全なインライン平文確認ポップオーバー動作 |
| **`U13-C04`** | `U-13 Rev.1` | Confirmation | `disabled: true` 時の操作ガード、ゼロピル規律（`rounded-full` 0 件）、プロファイル 0 件時の「AI 未設定 → 設定を開く」導線 | ビジー制御・未設定導線・ゼロピル 100% |
| **`U13-F01`** | `U-13 Rev.1` | Falsification (#9/#11) | **クラウドプロファイル仮名化強制ロック（最重要）**：`isCloudProfile: true` のとき仮名化トグルは常に ON 固定・`disabled` 状態となり、クリックしても `onChangePseudonymize(false)` が **絶対に発火せず**、確認ポップオーバーも開かないこと | クラウド AI への実名平文誤送信ルート完全封鎖 |
| **`U13-F02`** | `U-13 Rev.1` | Falsification (#2) | `AiComposerResizeHandle` で画面外への極端ドラッグ（+2000px / -2000px）を行っても `minHeightPx`（60）〜`maxHeightPx`（420）へ安全クランプされ、ポインタキャンセル/解放後にドラッグ状態が残留しないこと | リサイズ暴走・イベント残留ゼロ |

#### 34.2.5 Store スライスバグ修正 6 点・単一トランザクションバッチ一括処理＆逆順 Undo・全画面スクロール＆UI 結合・回帰ガード（`useAiLegalSlice` & UI Containers）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`SLICE-AI-C01`** | `useAiLegalSlice` (`src/store/__tests__/v20AiBatchApplyAndBugFixes.test.ts`［新規］) | Confirmation | **AI 登録適用バグ修正＆補完項目永続化・ロスレス Undo（`REQ-161`）**：①`create-node` で `deadlineCategory: 'statute-of-limitations'`（`'other'` 固定上書き廃止）・`scheduleType: 'lump-sum'`（`'monthly'` 固定上書き廃止）・`transactionKind: 'actual-payment'`（`'scheduled'` 固定上書き廃止）がそのまま永続化されること、②`create-node` / `update-node` で `involvedActorIds: ['ACT-001', 'ACT-002']`・`occurredAt`・`endDateYmd`・`dueDateYmd`・`amountYen`・`roleLabel`・`partySide` が全対応エンティティへ保存されること、③`update-node` Undo 時に `previousInvolvedActorIds`・`previousOccurredAt`・`previousEndDateYmd`・`previousDueDateYmd`・`previousAmountYen`・`previousRoleLabel`・`previousPartySide`・`previousPeriodNote`・`previousClaimSide` がロスレス復元されること | ハードコード上書き消滅・全補完項目保存＆Undo 完全復元 |
| **`SLICE-AI-C02`** | `useAiLegalSlice` | Confirmation | **単一トランザクション `applyAiProposalsBatch`（トポロジカル順序＋`tempId` 実 ID 置換貫通）（`REQ-161`）**：1 メッセージ内の複数提案（順番意図的に逆順：`connect-edge(from:'tmp-f1', to:'tmp-c1')` → `create-node(fact, tempId:'tmp-f1', involvedActorIds:['tmp-a1'])` → `create-node(claim, tempId:'tmp-c1', connectToNodeId:'tmp-f1')` → `create-node(actor, tempId:'tmp-a1')`）を `applyAiProposalsBatch` で一括適用した際、①`D-35.planProposalBatchExecutionOrder` 順で実行され全件成功、②作成された実 `ACT-NNN` / `EVT-NNN` / `CLM-NNN` ID へ `involvedActorIds`・`connectToNodeId`・`fromNodeId`・`toNodeId` が完全置換されてグラフ保存、③**`commitActiveCase` の呼出回数が厳密に 1 回のみ**（N+1 暗号化ゼロ）、④各 `AiProposalUndoRecord` に `resolvedTempId` が記録されること | 逆順入力でも依存解決・実 ID 置換・単一トランザクション 1 回保存が 100% 成功 |
| **`SLICE-AI-C03`** | `useAiLegalSlice` | Confirmation | **単一トランザクション一括却下・全件承認/却下・逆順バッチ Undo（`REQ-161`, `REQ-162`）**：①`rejectAiProposalsBatch`・`applyAllPendingStandardAiProposals`・`rejectAllPendingAiProposals`・`undoAiProposalsBatch` がいずれも **`commitActiveCase` 1 回のみ**で一括永続化されること、②`undoAiProposalsBatch` が適用順の逆順（エッジ削除 → 更新ロールバック → 非 `actor` ノード削除 → `actor` ノード削除）でクリーンに取り消し、ダングリングエッジや残骸を残さないこと、③`autoApplyLowRiskProposals: true` 時もバッチ一括適用エンジン経由で `tempId` 解決付き自動反映され、`explicit-approval-required` と `destructive-soft-delete` は未承認キューへ残留すること | 全一括操作が単一トランザクション 1 回保存・逆順バッチ Undo 整合 100% |
| **`SLICE-AI-C04`** | `useAiLegalSlice` | Confirmation | **`buildCaseReadSnapshot` 隠れ上限解消（`REQ-161`）**：250 件のノードおよび 80 件の検索ヒットを持つ事案に対し、`listNodes(undefined, { offset: 0, limit: 250 })` が 120 件で切り捨てず全 250 件返却でき、`searchCase('契約', 80)` が 25 件で切り捨てず全 80 件返却でき、さらに `existingEdges` 配列が全エッジ分正しく構築されること | 旧 120/25 件ハード切り捨て撤廃＆`existingEdges` 完全供給 |
| **`SLICE-AI-F01`** | `useAiLegalSlice` | Falsification (#4/#9/#11) | `applyAiProposalsBatch` / `applyAllPendingStandardAiProposals` へ意図的に `explicit-approval-required` または `destructive-soft-delete` 提案 ID を混ぜて渡しても、それらは**絶対に一括適用されずスキップ（`skippedCount` 計上）**されること；また途中で一部提案が失敗しても成功済提案の記録とエラー集約が整合すること | バッチ適用での安全ティア迂回 0%・部分失敗耐性 100% |
| **`SLICE-AI-F02`** | `useAiLegalSlice` | Falsification (#1/#7) | 未定義の `tempId` を参照するエッジ提案が単独で適用された場合、壊れたダングリングエッジを作らずエラーとして安全拒否すること；また `undoAiProposalsBatch` で一部 Undo 不可提案が混在してもクラッシュせず可能分のみ安全に巻き戻すこと | 不正 `tempId` エッジによるグラフ破損ゼロ |
| **`UI-V20-C01`** | `AppShell` / `NodeGraphView` (`src/components/ui/__tests__/v20ScrollGraphicalAndChatUiIntegration.test.tsx`［新規］) | Confirmation | **全画面スクロール＆ホイールルーティング＆`dvh` 統一結合（`REQ-157`）**：①`src/components/AppShell.tsx` が `h-dvh` かつ各 flex スクロール親が `min-h-0` を保持、`AiConsultantPanel.tsx` / `AiConsultantLogViewer.tsx` / `NodeGraphView.tsx` / `TrashPermanentDeleteModal.tsx` に `100vh`/`h-screen` の旧固定高さ漏れがないこと、②`src/components/NodeGraphView.tsx` で `relation` 視点時の空白キャンバス上ホイールはズーム (`preventDefault` 呼出)、③`relation` 視点でも `[data-modeless-window="true"]` 内部やスクロール可能子要素上のホイールは `preventDefault` を呼ばずネイティブスクロール許可、④`relation → timeline → relation` 往復切替後も `timeline` ではネイティブスクロール許可・`relation` 復帰後はズーム機能が復活すること（リスナーリーク＆再登録漏れゼロ） | 全画面スクロール復活＆`dvh` 統一＆視点往復後のリスナー完全動作 |
| **`UI-V20-C02`** | `NodeGraphView` & `TimelinePersonOrgView` | Confirmation | **グラフィカル `U-07` / `U-08` 2 画面共有＆旧重複カード一本化＆永続化（`REQ-158`, `REQ-159`）**：①`src/components/NodeGraphView.tsx` の「時系列」タブと `src/components/TimelinePersonOrgView.tsx` の年表ビュー双方が `U-07`（3 モード切替＋スイムレーン×ガント既定）を描画、②`NodeGraphView.tsx` の「人物・組織」タブと `TimelinePersonOrgView.tsx` の人物/組織ビュー双方が `U-08`（4 モード切替＋組織図 SVG 既定＋4 形式共通出力）を描画し、**`TimelinePersonOrgView.tsx` に旧重複組織図カード（二重表示）が存在しないこと**、③`localStorage` へ `WORKSPACE_PREF_STORAGE_KEYS`（`TIMELINE_DISPLAY_MODE`・`TIMELINE_SWIMLANE_GROUP_BY`・`ACTOR_DISPLAY_MODE`）経由で表示モードおよびレーン分類が永続化されること | 2 画面完全共通化・旧重複撤去・3 種設定永続化一致 |
| **`UI-V20-C03`** | 全モーダル群（`AppShell` / `TrashPermanentDeleteModal` / `WorkspaceDeepCopyModal` / `PwaInstallControl`） | Confirmation | 全モーダルのダイアログコンテナが `max-h-[90dvh] overflow-y-auto overscroll-contain` を備え、小画面・長文時にも下部ボタンへスクロール到達可能かつ背面へスクロール連鎖しないこと（`REQ-157`） | 全モーダルスクロール到達性・背景非連鎖 100% |
| **`UI-V20-C04`** | `AiConsultantPanel`（`U-12` + `U-13` + 進捗圧縮統合） | Confirmation | **チャット UX 全面刷新結合（`REQ-162`）**：①旧上部大型グレー設定ボックスが撤去され、②コンポーザー上辺に `AiComposerResizeHandle`（上方向ドラッグリサイズ＋`AI_COMPOSER_HEIGHT_PX` 永続化）が配置され、③コンポーザー直下に 1 行 `AiComposerSettingsBar`（モデル選択・仮名化・自動反映）が配置され、④60 件の提案を含むメッセージで `AiProposalBatchQueueView`（`onUndoBatch` 含む）とパネル下部 `AiPendingProposalsStickyBar` が同時動作し、⑤実行中ツール進捗 `liveToolActivities` が 60 件規模のときに **サマリー件数＋直近 5 件（`AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT`）へ圧縮表示**され展開トグルで全件閲覧できること | チャット欄 5 大 UX 改善の実画面結合 100% |
| **`UI-V20-C05`** | 既存回帰＆CI 規約静的ガード | Confirmation | ①`src/components/AiConsultantPanel.tsx` に `min-h-[36px]` / `min-h-[32px]` リテラルが 0 件、`src/components/AppShell.tsx` に `min-h-[36px]` / `min-h-[34px]` リテラルが 0 件（`v18RealUiRenderingAndInteractions.test.tsx` 完全通過）、②新規純粋 UI `AiProposalBatchQueueView.tsx` (`U-12`)・`AiComposerSettingsBar.tsx` (`U-13`) が `src/store/*`・`src/adapters/*`・`src/orchestrators/*`・暗黙 `Date.now()`/`new Date()`/`Math.random()`・ハードコード Hex・`rounded-full`・`window.confirm` を 0 件しか含まないこと、③`src/components/NodeGraphView.tsx` の `wheel` リスナーが `D-33.evaluateCanvasWheelRouting` 経由で制御されていること | 既存テスト非デグレ＆全アーキテクチャ規約 100% 適合 |
| **`UI-V20-F01`** | `NodeGraphView` / `ModelessWindowHost` | Falsification (#6/#7) | `relation` 視点でモデルレス窓を開いた状態で窓内テキストをホイールスクロールしても、背後のキャンバス倍率（`zoom`）が 1% も変動せず `preventDefault` も呼ばれないこと | モデルレス窓上でのホイール誤奪取ゼロ |
| **`UI-V20-F02`** | `AiConsultantPanel` | Falsification (#11) | クラウドプロファイル選択中の `AiConsultantPanel` で、ユーザー操作によって仮名化 OFF へ遷移できないこと、および危険提案（論理削除等）がパネル下部 `AiPendingProposalsStickyBar` の「すべて反映」で実行されないこと | 実画面統合レベルでの実名保護＆危険提案隔離 100% |

---

### 34.3 11 項目エッジケースチェックリスト検証（v2.0）

- [x] **#1 Null / Empty / Blank**: 0 件時系列・0 件人物図・空提案配列・空 `tempId`・非オブジェクトホイール入力・未登録 AI プロファイル（`D33-F19`, `D34-F09`, `D34-F10`, `D35-F15`, `D35-F16`, `U07-F02`, `U08-F02`, `U13-C04`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `deltaY = 0/NaN/Infinity`、`zoomRange` 境界（`0`/`1`/`start>=end`）、`gapCompressThresholdDays <= 0`、`tempId` 1 文字/64 文字/65 文字、`maxToolRounds` `0`/`1`/`20`/`21`、`case_list_nodes` `offset < 0`・`limit` `0`/`500`/`501`、`case_search` `limit` `0`/`200`/`201`、コンポーザー高さ `60px`/`420px`/画面高 `55%`（`D33-F19`, `D34-F09`, `D35-C30`, `D35-C31`, `D35-C32`, `D35-F15`, `D35-F17`, `D35-F18`, `D35-F19`, `U13-F02`）
- [x] **#3 フォーマット / 文字コード / 表記ゆれ**: `tempId` 正規表現（`/^[A-Za-z0-9_.:-]+$/`）・不正 `todayYmd`/`endDateYmd`/`dueDateYmd`・未知プロバイダ名・`perspective: 'actors'` 誤記拒否・`periodNote` 進行中表記（`D33-F19`, `D34-C11`, `D34-F09`, `D35-F15`, `D35-F19`, `B08-F10`）
- [x] **#4 重複 / 一意性制約違反**: 重複 `proposalId`・重複 `tempId`（`D-35` 単体＆`O-04` 同一ターン先行スキャン）・既存エッジ重複（`existingEdges` 接続）・7 ストレージキー＆カタログ値一意性（`D33-C33`, `D35-F16`, `O04-C23`, `O04-F19`）
- [x] **#5 競合 / 不変性**: SVG テーマトークン・カタログの純粋性、`D-19.restoreAiTokens` 時の識別子/日付/列挙不変性、最小化/配置切替時の `data-modeless-window="true"` 属性不変性（`D33-F20`, `O04-C24`, `U11-F02`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: `applyAiProposalsBatch` での一部提案失敗時の継続＆結果集約、視点往復切替時のリスナー再登録整合、1 ラウンド 60 並列ツール呼出時の `reachedMaxToolRounds: false` 正確判定（`O04-C25`, `SLICE-AI-F01`, `UI-V20-C01`）
- [x] **#7 整合性破綻**: 循環 `hierarchy` 組織ツリーでの無限再帰停止、逆順提案のトポロジカル依存解決、単一トランザクション 1 回保存、Undo 時の全 `previous*` / `resolvedTempId` 復元および逆順バッチ Undo、未解決 `tempId` エッジのダングリング防止（`D34-F10`, `D35-C28`, `SLICE-AI-C01`, `SLICE-AI-C02`, `SLICE-AI-C03`, `SLICE-AI-F02`）
- [x] **#8 外部サービス障害**: 非 OpenAI プロバイダ（`gemini`/`anthropic`/`ollama-local`）のネイティブツール未対応に対する Round 1 からの自動 `json-fallback` 切替（`B08-C10`, `D35-C29`, `O04-C22`）
- [x] **#9 権限エラー / 期限切れ / 論理削除**: `explicit-approval-required` と `destructive-soft-delete` の一括選択/一括承認/自動反映からの完全除外（`D35-C28`, `U12-F01`, `SLICE-AI-C03`, `SLICE-AI-F01`, `UI-V20-F02`）
- [x] **#10 大容量 / コンテキスト保護**: 1 メッセージ 60〜100 件提案のスリムキュー＆自動グルーピング＆`max-h-[340px]` 内部スクロール、60 件並列実行中 `liveToolActivities` の 5 件圧縮表示、250 件ノードページング読取、100 年超タイムラインの期間圧縮＆24 ビン密度ミニマップ、同日 20 件集中時の段組み（`D34-F09`, `O04-C25`, `SLICE-AI-C04`, `U12-C01`, `U12-C02`, `U12-F02`, `UI-V20-C04`）
- [x] **#11 セキュリティ攻撃ベクトル**: クラウドプロファイル仮名化強制ロック、ローカル仮名化 OFF 時のインライン確認（`window.confirm` ゼロ）、`existingEdges` ＆ページング読取結果含む大量送信時の生実名 0 バイト漏洩、`U-12`/`U-13` 純粋 UI 隔離（`O04-F20`, `U12-F01`, `U13-F01`, `UI-V20-C05`, `UI-V20-F02`）

---

### 34.4 Mutation Testing 観点自己レビュー（v2.0）

- `NodeGraphView` で `perspective` 依存配列が漏れて `relation → timeline → relation` 往復後にホイールズームが壊れる変異、または `[data-modeless-window="true"]` 判定を外す変異は `D33-C31`・`U11-C02`・`UI-V20-C01`・`UI-V20-F01` で確実に殺傷。
- `D-34.computeGraphicalTimelineLayout` 内に暗黙の `new Date()` / `Date.now()` を混入する変異や、0 件入力で `minDate === Infinity` → `NaN` 座標を出す変異は `D34-C11`・`D34-F09`・`D34-F10` で殺傷。
- `D-35.listToolDefinitions` の 27 ツール中どれか 1 パラメータの `description` を書き忘れる変異、または `propose_update_case_meta` の `disputeType` enum が 21 類型から漏れる変異は `D35-C25` で確実に殺傷。
- `O-04` で旧バグ `toolTrace.length >= runtime.maxToolRounds` が残る変異（1 ラウンド 60 並列ツールで上限誤判定）、または `gemini`/`anthropic`/`ollama-local` に `tools` を渡してネイティブツール呼出が空振りする変異、`existingEdges` を `D-35` へ渡し忘れる変異は `O04-C22`・`O04-C23`・`O04-C25` で確実に殺傷。
- `useAiLegalSlice` で `deadlineCategory: 'other'` / `scheduleType: 'monthly'` / `transactionKind: 'scheduled'` のハードコード上書きが残る変異、`involvedActorIds`/`endDateYmd`/`partySide`/`dueDateYmd`/`amountYen`/`roleLabel` の保存または Undo 復元漏れ、あるいはバッチ処理で `commitActiveCase` を N 回呼ぶ N+1 暗号化変異、120/25 件ハード切り捨て変異は `SLICE-AI-C01`〜`C04` で確実に殺傷。
- `U-12` または `useAiLegalSlice.applyAiProposalsBatch` で `destructive-soft-delete` / `explicit-approval-required` を誤って一括承認配列へ含めてしまう変異は `D35-C28`・`U12-F01`・`SLICE-AI-F01`・`UI-V20-F02` の 4 重防御で確実に殺傷。
- `U-13` で `isCloudProfile: true` なのに仮名化 OFF を通してしまう変異、`AiConsultantPanel.tsx` へ `min-h-[36px]` / `min-h-[32px]` を書いて既存 `v18RealUiRenderingAndInteractions.test.tsx` を壊す変異、`TimelinePersonOrgView.tsx` に旧重複組織図カードを残す変異は `U13-F01`・`UI-V20-C02`・`UI-V20-C05` で確実に殺傷。

---

### 34.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-157〜REQ-162`）

- **新規テストファイル（Phase 5 Red・4 ファイル）**:
  - `src/components/pure/__tests__/AiProposalBatchQueueView.test.tsx` (`U-12`)
  - `src/components/pure/__tests__/AiComposerSettingsBar.test.tsx` (`U-13`)
  - `src/store/__tests__/v20AiBatchApplyAndBugFixes.test.ts`（`useAiLegalSlice` バグ 6 点修正・単一トランザクション `applyAiProposalsBatch`/`rejectAiProposalsBatch`/`applyAllPendingStandardAiProposals`/`rejectAllPendingAiProposals`/`undoAiProposalsBatch`・`tempId` トポロジカル解決・安全ティア隔離・ロスレス Undo・120/25 上限解消）
  - `src/components/ui/__tests__/v20ScrollGraphicalAndChatUiIntegration.test.tsx`（全画面スクロール＆ホイールルーティング＆`dvh` 統一・`U-07`/`U-08` 2 画面共有＆旧重複カード撤去・全モーダルスクロール・`AiConsultantPanel` 統合＆進捗 5 件圧縮・`v18` 既存回帰ガード）
- **更新テストファイル（Phase 5 Red・8 ファイル）**:
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts` (`D-33`)
  - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts` (`D-34`)
  - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts` (`D-35`)
  - `src/adapters/ai/__tests__/b08ByoAiClient.test.ts` (`B-08`)
  - `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts` (`O-04`)
  - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` (`U-07`)
  - `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx` (`U-08`)
  - `src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx` (`U-11`)
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor・21 ファイル）**:
  - Domain: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33`), `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34`), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35`)
  - Adapters: `src/adapters/ai/b08ByoAiClient.ts` (`B-08`)
  - Orchestrators: `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04`)
  - Store / Slices: `src/store/slices/useAiLegalSlice.ts`, `src/store/vaultStore.tsx`（バッチ操作公開配線）
  - Pure UI（新規 2 ファイル＋改定 3 ファイル）:
    - 新規: `src/components/pure/AiProposalBatchQueueView.tsx` (`U-12`), `src/components/pure/AiComposerSettingsBar.tsx` (`U-13`)
    - 改定: `src/components/pure/TimelinePerspectiveView.tsx` (`U-07`), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08`), `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11`)
  - UI Containers（すべてフラット `src/components/` 配下、`ModelessWindowHost` のみ `src/components/modeless/`）:
    - `src/components/AppShell.tsx`（`h-dvh`・`min-h-0`・全モーダル `max-h-[90dvh] overflow-y-auto overscroll-contain`・既存 `min-h-[36px]`/`min-h-[34px]` 禁止維持）
    - `src/components/NodeGraphView.tsx`（`D-33.evaluateCanvasWheelRouting` 適用・`perspective` 依存配列修正・`U-07`/`U-08` グラフィカル接続＆`TIMELINE_DISPLAY_MODE`/`TIMELINE_SWIMLANE_GROUP_BY`/`ACTOR_DISPLAY_MODE` 永続化・4 値 `partySide`＆`endDateYmd` 連携）
    - `src/components/TimelinePersonOrgView.tsx`（`U-07`/`U-08` グラフィカル接続・旧重複組織図カード完全撤去・4 モード共通 4 形式出力・設定永続化）
    - `src/components/modeless/ModelessWindowHost.tsx`（`U-11` 全配置常時 `data-modeless-window="true"`・スクロール隔離確認）
    - `src/components/TrashPermanentDeleteModal.tsx` / `src/components/WorkspaceDeepCopyModal.tsx` / `src/components/PwaInstallControl.tsx`（`max-h-[90dvh] overflow-y-auto overscroll-contain` 統一）
    - `src/components/AiConsultantLogViewer.tsx`（`dvh` 統一・スクロール整理）
    - `src/components/AiConsultantPanel.tsx`（上部大型設定ボックス撤去・`U-12`＋`U-13` 統合・バッチ一括承認/却下/まとめて Undo 配線・`liveToolActivities` 5 件圧縮表示・`dvh` 統一・既存 `min-h-[36px]`/`min-h-[32px]` 禁止維持）

---

## 35. v2.1 全画面＆時系列/人物相関スクロール根治・グラフィカル 3 画面共通純粋操作部品 `U-14` 新設・関係マップ機能向上（REQ-163〜REQ-165）テスト設計

> **入力 SSOT（Phase 0 承認済・Phase 2 最終再監査 全 10 ゲート Pass 確定済）**:
> - [`docs/SPECIFICATION.md`](./SPECIFICATION.md) §4 項目 21〜23（`REQ-163`〜`REQ-165`）
> - [`docs/interfaces/D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md) (`D-33 Rev.16`・ズーム `0.2..3.0`・`computeFitBoundsCamera`・`evaluateInteractiveViewportWheel`・全 14 カタログ・全 7 ストレージキー)
> - [`docs/interfaces/U14-unified-interactive-canvas-viewport.md`](./interfaces/U14-unified-interactive-canvas-viewport.md) (`U-14 Rev.1`・新規：グラフィカル 3 画面共通 純粋インタラクティブ操作ビューポート)
> - [`docs/interfaces/U07-timeline-perspective-view.md`](./interfaces/U07-timeline-perspective-view.md) (`U-07 Rev.4`・ルート入れ子スクロール撤去・`swimlane-gantt` `U-14` 統合・密度ミニマップ「全期間表示」復帰)
> - [`docs/interfaces/U08-actor-relation-perspective-view.md`](./interfaces/U08-actor-relation-perspective-view.md) (`U-08 Rev.4`・ルート入れ子スクロール撤去・3 ペイン `minmax(0,1fr)`＋`min-w-0` 右ペイン保護・3 種 SVG `U-14` 統合・`heatmap-matrix` `sticky` 行列固定)
> - **既存テスト仕様同期対象（Phase 5 Red で v2.1 確定契約へ整合更新）**:
>   1. `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D33-C24` / `D33-C25`：`CANVAS_MIN_ZOOM: 0.2`, `CANVAS_MAX_ZOOM: 3.0`, `panTriggerButton: 'primary-or-secondary'` ほか新フラグへ整合）
>   2. `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（旧 v2.0 の `overflow-x-auto` 単体検証を `U-14` インタラクティブビューポート＆統一操作バー＆「全期間表示」ボタン検証へ整合）
>   3. `src/components/ui/__tests__/v20ScrollGraphicalAndChatUiIntegration.test.tsx`（`UI-V20-C01` の `NodeGraphView` ホイール制御参照先を `UnifiedInteractiveCanvasViewport` 統合検証へ整合。`D-33.evaluateCanvasWheelRouting` 自体は後方互換契約として `D-33` テストで引き続き全経路検証）

### 35.1 ペルソナ分離方針（Confirmation vs Falsification）

- **Stage A（Confirmation ペルソナ）**:
  - `REQ-163`（スクロール＆レイアウト根治）：`U-07`/`U-08` ルートの入れ子縦スクロール・`overscroll-contain` 撤去、`U-08` 3 ペイン `lg:grid-cols-[220px_minmax(0,1fr)_280px]`＋全列 `min-w-0` による右ペイン詳細カルテ保護、`U-08` `heatmap-matrix` の有界スクロール＋`sticky top-0`/`sticky left-0`＋`WORKSPACE_LAYER_Z_INDEX`（`canvasWorld`/`canvasAuxHud`）固定、`AppShell` `timeline-actors` フル幅化、`NodeGraphView` 非関係視点の動的 `D-33.computeCanvasHudTopSafePx` 上部余白。
  - `REQ-164`（共通純粋操作部品 `U-14`）：制御/非制御カメラ、左ドラッグ（`anywhere` vs `background-only`）・中ドラッグ・右ドラッグ互換・`Space+左ドラッグ`・手のひらモード・タッチ 1 本指パン＆2 本指ピンチズーム、要素ローカル座標 0px ズレカーソルズーム（`20%〜300%`）、`Shift+ホイール` 水平パン、ホイール動作切替（`zoom` ⇄ `scroll-unless-modifier`＋`Ctrl/Cmd+ホイール`）、`D-33.computeFitBoundsCamera` 全体表示＆初回/キー変化自動フィット、統一操作バー（最小 `44px`・`top-bar` vs `floating-bottom-right`）、フォーカス時キーボード操作（`+`/`=`/`-`/`0`/`F`/`Space`/矢印キー）、パン/ズーム追従ドットグリッド、および `U-07` 密度ミニマップ「全期間表示」リセット。
  - `REQ-165`（関係マップ `NodeGraphView` 統合・機能向上）：関係マップの `U-14` 全面統合により、空き領域左ドラッグパン・中ドラッグ・`Space+左ドラッグ`・右ドラッグ互換・手のひらモード・2 本指ピンチ・0px ズレズーム・全可視ノード「全体表示（フィット）」（`fitInsets.topPx` 連動）・統一キーボード・`20%〜300%` 拡張をノード左ドラッグ・背景クリック選択解除・`U-11` キャンバス上モーダレス窓と完全共存させること。
- **Stage B（Falsification ペルソナ）**:
  - 純粋計算破壊：`computeFitBoundsCamera` への非オブジェクト・0/負/非有限 `contentBounds`/`viewport`・負 `paddingPx`/`insets`・非正 `minScale`/`maxScale`・逆転/範囲外 `scaleRange`（`minScale > maxScale`, `minScale > 3.0`, `maxScale < 0.2`）・極小余白下での `usableWidth/usableHeight >= 1` 保証；`evaluateInteractiveViewportWheel` への不正 `wheelBehavior`・`NaN`/`Infinity` `deltaX`/`deltaY`・非 boolean フラグ・`Ctrl/Cmd+Shift+ホイール` 時のズーム優先・`deltaX === 0 && deltaY === 0` の `zero-delta`。
  - イベント誤奪取＆クリック破壊：`U-14` で `[data-modeless-window="true"]` / `[data-canvas-overlay="true"]`（右下操作ドック自身含む）上のポインター/ホイール操作がパン・ズームを誤発火しないこと；`background-only` モードで `[data-canvas-node="true"]`/`[data-canvas-interactive="true"]`/`button`/`input` 上の左ドラッグがパンを横取りしないこと；`<= 3px` クリックは子要素・`onBackgroundClick` へ通し、`> 3px` ドラッグ直後の合成 `click` は 1 回だけ抑止すること；`input`/`textarea`/`select`/`contentEditable` 内のキーボード入力でショートカットが誤発火しないこと；無関係な再描画で `autoFitKey` がユーザー手動パン/ズームを上書きリセットしないこと；`contentBounds: null` 時フォールバック安全；`Space` 押下後の `blur` で一時手のひらモードが確実に解除されること。
  - 構造・CI 規約違反：`U-14` / `U-07` / `U-08` への `window.` / `document.` / `store/` / `adapters/` / `orchestrators/` / `Date.now()` / `Math.random()` / 生 Hex / `rgba(` / 生 Tailwind `z-10`〜`z-50` / `WORKSPACE_LAYER_Z_INDEX` 算術演算 / `rounded-full` / 内部 ID（`REQ-*`/`D-*`/`U-*` 等）混入ゼロ。

---

### 35.2 テストマトリクス（v2.1 `REQ-163〜REQ-165`）

#### 35.2.1 カメラ定数・操作ポリシー・全体表示フィット・3 画面共通ホイール判定（`D-33 Rev.16`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D33-C34`** | `D-33 Rev.16` (`src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`・併せて既存 `D33-C24`/`D33-C25` を Rev.16 値へ同期) | Confirmation | **新ズーム範囲・操作ポリシー・定数・全 14 カタログ検証（`REQ-164`, `REQ-165`）**：①`CANVAS_MIN_ZOOM === 0.2`・`CANVAS_MAX_ZOOM === 3.0`・`CANVAS_DEFAULT_ZOOM === 1.0`・`CANVAS_ZOOM_STEP === 0.15`・`CANVAS_FIT_DEFAULT_PADDING_PX === 24`・`CANVAS_FIT_DEFAULT_MAX_SCALE === 1.0`・`CANVAS_KEYBOARD_PAN_STEP_PX === 64`・`CANVAS_SHIFT_WHEEL_PAN_FACTOR === 1.0`、②全 4 視点の `resolveCanvasInteractionPolicy` が `allowPrimaryBackgroundPan: true` / `allowMiddleDragPan: true` / `allowSpaceDragPan: true` / `allowPinchZoom: true` / `panTriggerButton: 'primary-or-secondary'` / `minZoom: 0.2` / `maxZoom: 3.0`・非空 `modeHint` を返し、`relation` のみ `allowFreeNodeDrag: true`、③`zoomCanvasCamera` が `[0.2, 3.0]` に正確にクランプ、④`INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG` が 2 値（`'zoom'`, `'scroll-unless-modifier'`）重複ゼロ・内部 ID ゼロ、⑤`WORKSPACE_PREF_STORAGE_KEYS` が 7 キー一意維持 | 全定数・操作ポリシー・ズーム境界 `[0.2, 3.0]`・全 14 カタログ＆7 キー完全一致 |
| **`D33-C35`** | `D-33 Rev.16` | Confirmation | **`computeFitBoundsCamera` 正常・負座標・インセット・倍率上限検証（`REQ-164`, `REQ-165`）**：①標準矩形（`{ minX: 0, minY: 0, width: 1600, height: 800 }`, `viewport: 960×520`, 既定 `pad: 24`）で `scale = Math.min(912/1600, 472/800) = 0.57`・中央揃え `panX`/`panY` が算出されること、②負座標矩形（`minX: -400, minY: -200, width: 800, height: 400`）で中心 `(0, 0)` がビューポート中央へ正確配置されること、③`insets: { topPx: 104, leftPx: 16, rightPx: 16, bottomPx: 16 }` 指定時に利用可能領域が縮小しコンテンツ中心が上部 HUD 下側中央へ配置されること、④小型図（`200×100`）に対し既定 `maxScale = 1.0` で過大拡大せず `scale === 1.0` に抑えられ、明示 `maxScale: 2.5` 指定時は拡大されること、⑤超広大図（`20000×10000`）で `CANVAS_MIN_ZOOM (0.2)` へ安全クランプされること | 全 5 ケースの `scale`・`panX`・`panY` が決定論式と 1px 誤差ゼロで一致 |
| **`D33-C36`** | `D-33 Rev.16` | Confirmation | **`evaluateInteractiveViewportWheel` 全 7 段階優先順位決定論検証（`REQ-164`）**：①`isInsideModelessWindow: true`（`shiftKey`/`ctrlOrMetaKey` 併用でも最優先）→ `allow-native-scroll` (`inside-modeless-window`)、②`isInsideOverlayOrHud: true` → `allow-native-scroll` (`inside-overlay-or-hud`)、③`isInsideScrollableChild: true` → `allow-native-scroll` (`inside-scrollable-child`)、④`shiftKey: true && ctrlOrMetaKey: false` で `deltaX: 80, deltaY: 0` → `pan` (`deltaPanX: -80, deltaPanY: 0`)、`deltaX: 0, deltaY: 120` → `pan` (`deltaPanX: -120, deltaPanY: 0`)、`deltaX: 0, deltaY: 0` → `allow-native-scroll` (`zero-delta`)、⑤`shiftKey: true && ctrlOrMetaKey: true && deltaY: -100` → トラックパッドピンチ互換で **`zoom`** (`zoomFactor: 1.1`)、⑥`wheelBehavior: 'scroll-unless-modifier' && ctrlOrMetaKey: false` → `allow-native-scroll` (`scroll-mode-without-modifier`)、⑦`wheelBehavior: 'scroll-unless-modifier' && ctrlOrMetaKey: true && deltaY: 100` → `zoom` (`zoomFactor: 0.9`)、⑧`wheelBehavior: 'zoom' && deltaY: 0` → `allow-native-scroll` (`zero-delta`)、⑨`wheelBehavior: 'zoom' && deltaY < 0` → `zoom` (`1.1`) / `deltaY > 0` → `zoom` (`0.9`) | 全 9 経路の `action`・`shouldPreventDefault`・`zoomFactor`/`deltaPanX`/`reason` が IF 契約と 100% 一致 |
| **`D33-F21`** | `D-33 Rev.16` | Falsification (#1/#2/#3) | **`computeFitBoundsCamera` 破壊入力＆極小余白検証**：①非オブジェクト（`null`/数値）→ `INVALID_INPUT (field: 'input')`、②`contentBounds` 欠落・非有限 `minX`/`minY`・`width <= 0`・`height <= 0` → `INVALID_INPUT (field: 'contentBounds')`、③`viewport` 欠落・`width <= 0`・`height <= 0`・`NaN` → `INVALID_INPUT (field: 'viewport')`、④`paddingPx < 0` / `NaN` → `INVALID_INPUT (field: 'paddingPx')`、⑤`insets` 非オブジェクトまたはいずれかの辺が負数/`NaN` → `INVALID_INPUT (field: 'insets')`、⑥`minScale <= 0` / `maxScale <= 0` / `NaN` → `INVALID_INPUT`（該当 `field`）、⑦`minScale: 1.5, maxScale: 0.8` およびクランプ後逆転（`minScale: 4.0`［`> 3.0`］や `maxScale: 0.1`［`< 0.2`］）→ `INVALID_INPUT (field: 'scaleRange')`、⑧`insets`＋`paddingPx * 2` が `viewport` を上回る極端ケースでも `usableWidth`/`usableHeight` が `1px` 下限へ安全フォールバックし `NaN`/`Infinity` を出さないこと | 不正入力 7 種すべて正確な `field` で遮断、極小余白でも有限値返却 |
| **`D33-F22`** | `D-33 Rev.16` | Falsification (#1/#2/#3) | **`evaluateInteractiveViewportWheel` 破壊入力検証**：①非オブジェクト → `INVALID_INPUT (field: 'input')`、②不正 `wheelBehavior`（`'pan'`/`''`/数値）→ `INVALID_INPUT (field: 'wheelBehavior')`、③非有限 `deltaX`（`NaN`/`Infinity`）→ `INVALID_INPUT (field: 'deltaX')`、④非有限 `deltaY`（`NaN`/`-Infinity`）→ `INVALID_INPUT (field: 'deltaY')`、⑤`ctrlOrMetaKey` / `shiftKey` / `isInsideModelessWindow` / `isInsideScrollableChild` / `isInsideOverlayOrHud` の各項目へ非 boolean 値を渡した場合 → それぞれ対応する `field` 名で `INVALID_INPUT` | 全不正入力を例外ゼロで `INVALID_INPUT`＋正確 `field` 返却 |

#### 35.2.2 3 画面共通 純粋インタラクティブ操作ビューポート（`U-14 Rev.1`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U14-C01`** | `U-14 Rev.1` (`src/components/pure/__tests__/UnifiedInteractiveCanvasViewport.test.tsx`［新規］) | Confirmation | **制御（Controlled）＆非制御（Uncontrolled）カメラとワールド変換＆ドットグリッド追従（`REQ-164`）**：①非制御モードで `defaultCamera={{ panX: 40, panY: -20, scale: 1.5 }}` を渡すとワールド層に `translate3d(40px, -20px, 0) scale(1.5)` と `transformOrigin: '0 0'`、ドットグリッド背景に `backgroundSize: 36px`（`Math.max(12, Math.round(24 * 1.5))`）・`backgroundPosition: 40px -20px` が適用されること、②制御モードで `camera`＋`onCameraChange` を渡すと操作時に新カメラが `onCameraChange` へ通知され親更新値へ追従すること、③`showDotGrid={false}` でドットグリッド非描画 | 制御/非制御双方でワールド変換・ドットグリッド追従が 100% 一致 |
| **`U14-C02`** | `U-14 Rev.1` | Confirmation | **左ドラッグパン＆クリック分離（`panSurfaceMode: 'anywhere'` vs `'background-only'`）（`REQ-164`, `REQ-165`）**：①`'anywhere'` モードで子要素上を `3px` 以内（例：`dx=2, dy=1`）で押下→解放した場合はパン不発火かつ子要素 `onClick` が通常発火すること、②`'anywhere'` モードで `20px` ドラッグした場合はパン発火（`panX + 20`）かつ直後の合成 `click` が `onClickCapture` で抑止され子要素 `onClick` が誤発火しないこと、③`'background-only'` モードで空き領域 `20px` 左ドラッグはパン発火、空き領域 `2px` クリックは `onBackgroundClick` 発火、`[data-canvas-node="true"]` 上の左ドラッグはパン不発火（ノード移動へ委譲） | ドラッグ/クリック分離と 2 モード切替が仕様通り 100% 動作 |
| **`U14-C03`** | `U-14 Rev.1` | Confirmation | **中ボタンドラッグ・右ドラッグ互換・`Space + 左ドラッグ`・手のひらモード（`REQ-164`, `REQ-165`）**：`'background-only'` モードにおいて `[data-canvas-node="true"]` 上からでも、①中ボタン（`button: 1`）ドラッグ、②右ボタン（`button: 2`）ドラッグ（＋`contextmenu` イベント `preventDefault` 抑止）、③ステージフォーカス時の `Space` 長押し＋左ドラッグ、④操作バー「手のひら」ボタン ON 時の左ドラッグの 4 経路すべてでパンが動作すること | 4 種パン操作すべてがノード上からでも確実に動作し右クリックメニュー誤表示ゼロ |
| **`U14-C04`** | `U-14 Rev.1` | Confirmation | **タッチ 1 本指パン ＆ タッチ 2 本指ピンチズーム（`REQ-164`, `REQ-165`）**：ステージへ `touch-none` が付与され、①`pointerType: 'touch'` 1 本指ドラッグでパン移動、②2 本指（`pointerId: 1, 2`）の距離を `100px → 200px` へ広げると中点アンカー固定で倍率が約 `2.0x` へズームし、`pointerup` で片指離脱後に破綻なく収束すること | マルチタッチ 1 本指パン＆2 本指ピンチズームが正確に動作 |
| **`U14-C05`** | `U-14 Rev.1` | Confirmation | **要素ローカル座標 0px ズレカーソルホイールズーム・`Shift+ホイール` 水平パン・ホイール動作切替（`REQ-164`, `REQ-165`）**：`getBoundingClientRect()` を `{ left: 256, top: 88, width: 1000, height: 600 }` にモックした状態で、`clientX: 756, clientY: 388`（ローカル `(500, 300)`）上でホイール `deltaY: -100` を発火すると、`preventDefault` が呼ばれ、ズーム前後のローカル `(500, 300)` に対応する世界座標 `(500 - panX) / scale` が **0px ズレ（丸め誤差 `<= 1px`）** で固定されること；`Shift + wheel`（`deltaY: 120`）で `panX` が `-120` 水平移動すること；`allowWheelBehaviorToggle` ボタンで `'scroll-unless-modifier'` へ切替えると通常ホイールは `preventDefault` されず、`Ctrl + wheel` のみズームすること | サイドバー/ヘッダーオフセット環境でもカーソル直下 0px ズレズーム・横パン・切替が完全動作 |
| **`U14-C06`** | `U-14 Rev.1` | Confirmation | **統一操作バー（中央アンカー `＋`/`−`/`100%`・`全体表示`・`初期位置`・高さ切替・2 配置）（`REQ-164`, `REQ-165`）**：①`＋`/`−`/`100%` ボタンがビューポート実寸中央 `(width/2, height/2)` アンカーで `zoomCanvasCamera` を適用、②`全体表示` ボタンが `contentBounds`＋`fitInsets` から `computeFitBoundsCamera` で全体フィット、③`showResetOriginButton` で `{ panX: 0, panY: 0, scale: 1 }` 復帰、④`allowHeightExpand` ボタンで `standardHeightClassName ⇄ expandedHeightClassName` 切替、⑤`controlsPlacement: 'top-bar'` と `'floating-bottom-right'` 双方の描画・全ボタン最小タッチ領域 `min-h-[44px]` 遵守 | 全統一操作バー機能・2 配置・44px タッチ領域が完全一致 |
| **`U14-C07`** | `U-14 Rev.1` | Confirmation | **初回/モード切替 `autoFitKey` 自動フィット ＆ フォーカス時キーボード操作（`REQ-164`, `REQ-165`）**：①`autoFitKey="mode-a"`＋有効 `contentBounds` 指定時に初回マウントで自動フィット、`autoFitKey="mode-b"` 変更時に再フィット、②ステージへフォーカスし `+`/`=`（拡大）・`-`（縮小）・`0`（100%）・`F`（全体表示）・矢印キー（`±64px` パン）がすべて動作すること | 自動フィットと 6 種キーボードショートカットが完全動作 |
| **`U14-F01`** | `U-14 Rev.1` | Falsification (#6/#7) | **モーダレス窓・オーバーレイ・右下操作ドックのポインター＆ホイール完全保護**：`[data-modeless-window="true"]` 内、`overlay` 内の `[data-canvas-overlay="true"]` 内、および `controlsPlacement="floating-bottom-right"` の操作ドック自身（`data-canvas-overlay="true"`＋`style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasAuxHud }}` 必須検証）上でポインタードラッグ・ホイールを行っても、キャンバスの `pan`/`scale` が 1px/1% も変化せず `preventDefault` も呼ばれないこと | オーバーレイ・モーダレス窓・操作ドック上での誤パン/誤ズーム 0 件 |
| **`U14-F02`** | `U-14 Rev.1` | Falsification (#5/#7) | **無関係な再描画での手動カメラ非リセット ＆ `contentBounds: null` 安全フォールバック**：`autoFitKey="same"` のままユーザーが手動でパン/ズームしたあとに親コンポーネントが再描画（別 Prop 変化）しても、自動フィットが再発動して手動カメラを潰さないこと；また `contentBounds={null}` の状態で「全体表示」や `F` キーを押しても例外ゼロで `{ panX: 0, panY: 0, scale: 1 }` へ安全フォールバックすること | 手動操作の上書きリセットゼロ・空境界クラッシュゼロ |
| **`U14-F03`** | `U-14 Rev.1` | Falsification (#6/#11) | **入力欄キーボード保護 ＆ `Space` `blur` 解放 ＆ フォーム要素上パン抑止**：①子要素内の `<input>` / `<textarea>` / `<select>` / `contentEditable` 上で `+`/`-`/`0`/`F`/`Space`/矢印キーを押してもショートカットが一切発火せず、②`Space` 押下中にステージが `blur` すると一時手のひらモードが確実に解除され、③`'background-only'` モードで `[data-canvas-interactive="true"]` / `<button>` / `<input>` 上からの左ドラッグがパンを横取りしないこと | テキスト入力・フォーム操作への干渉ゼロ、`Space` 固着ゼロ |
| **`U14-F04`** | `U-14 Rev.1` | Falsification (#1/#2) | **ゼロ寸法ビューポート安全フォールバック ＆ 倍率クランプ極端値**：`getBoundingClientRect()` が `{ width: 0, height: 0, left: 0, top: 0 }` を返す jsdom / 非レイアウト環境でも `INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX (960) × INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX (520)` を用いて `NaN` を出さずフィット・ズームできること；連続 50 回拡大/縮小しても `[0.2, 3.0]` に収まること | 0px 計測環境・極端連打での `NaN`/暴走ゼロ |
| **`U14-F05`** | `U-14 Rev.1` | Falsification (#11 静的規約ガード) | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` に `window.`・`document.`・`localStorage`・`src/store/`・`src/adapters/`・`src/orchestrators/`・`Date.now()`・`Math.random()`・生 HEX 色・`rgba(`・生 Tailwind `z-10`〜`z-50`・`WORKSPACE_LAYER_Z_INDEX` 算術・`rounded-full`・内部 ID（`REQ-*`/`D-*`/`U-*` 等）が 0 件であること | 純粋 UI 部品規約 100% 適合 |

#### 35.2.3 時系列（`U-07 Rev.4`）＆ 人物・組織相関（`U-08 Rev.4`）純粋 UI 部品改定

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U07-C05`** | `U-07 Rev.4` (`src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`) | Confirmation | **ルート入れ子スクロール撤去・`swimlane-gantt` `U-14` 統合・ミニマップ「全期間表示」復帰（`REQ-163`, `REQ-164`）**：①ルート要素クラスに `overflow-y-auto` / `overscroll-contain` が存在しないこと、②`swimlane-gantt` モードで `U-14` 統一操作バー（`全体表示`・`手のひら`・ホイール動作切替・表示高さ切替・`−`/`100%`/`＋`）が描画され、ドラッグパン・ホイールズーム・全体表示フィットが動作し、かつイベント項目クリックで `onSelectItem`/`onEditItem` が維持されること、③概要密度ミニマップ領域に最小 `44px` の `全期間表示` ボタンが表示され、クリックで `onChangeZoomRange({ startRatio: 0, endRatio: 1 })` が発火すること | 入れ子縦スクロール根絶・`U-14` 統合・ミニマップ全期間復帰 100% 一致 |
| **`U07-F03`** | `U-07 Rev.4` | Falsification (#6/#7) | `swimlane-gantt` 上でイベントカードを `25px` ドラッグしてパン移動した際、直後の合成クリックが抑止されて `onEditItem` / `onSelectItem` が誤発火しないこと；また 0 件空状態でも `U-14` クラッシュや `NaN` 変換が起きないこと | パン移動時の誤選択/誤編集 0 件・空状態安全 |
| **`U08-C06`** | `U-08 Rev.4` (`src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx`) | Confirmation | **ルート入れ子スクロール撤去・3 ペイン `minmax(0,1fr)`＋`min-w-0` 右ペイン保護・3 種 SVG `U-14` 統合（`REQ-163`, `REQ-164`）**：①ルート要素に `overflow-y-auto` / `overscroll-contain` が存在しないこと、②3 ペイン Grid が `lg:grid-cols-[220px_minmax(0,1fr)_280px]` を持ち左・中央・右の 3 ペインすべてに `min-w-0` が付与され、横幅 `2400px` 級の巨大 SVG 描画時でも右ペイン詳細カルテが DOM・レイアウト上押し出されず操作可能であること、③`org-chart-svg`・`sociogram-svg`・`ego-network-svg` の全 3 モードが `U-14` 内で描画され統一操作バー・パン/ズーム/全体表示・人物クリック選択・枝折りたたみ・関係編集がすべて動作すること | 3 ペイン非崩壊・右ペイン常時可視・3 種 SVG `U-14` 統一操作 100% 一致 |
| **`U08-C07`** | `U-08 Rev.4` | Confirmation | **`heatmap-matrix` 有界スクロール ＆ `sticky` 先頭行/列/角セル固定（`REQ-163`）**：`heatmap-matrix` モードでスクロール枠に `max-h-[68dvh]`・`overflow-auto` が付与され、先頭行ヘッダーに `sticky top-0`（`zIndex: WORKSPACE_LAYER_Z_INDEX.canvasWorld`）、先頭列ヘッダーに `sticky left-0`（`zIndex: WORKSPACE_LAYER_Z_INDEX.canvasWorld`）、左上角セルに `sticky top-0 left-0`（`zIndex: WORKSPACE_LAYER_Z_INDEX.canvasAuxHud`）が適用され、生 z-index・算術演算ゼロであること | ヒートマップ行列の有界スクロール＆行列ヘッダー固定が完全一致 |
| **`U08-F03`** | `U-08 Rev.4` | Falsification (#5/#6) | `org-chart-svg` / `sociogram-svg` / `ego-network-svg` 上で人物カードを `25px` ドラッグパンした際に `onSelectActor` が誤発火しないこと；また `ego-network-svg` で別人物をクリック選択して `selectedActorId` が変化した際に `autoFitKey` 連動で安全に再フィットすること（`U-08` ソース内に `WORKSPACE_LAYER_Z_INDEX` 算術・`window.`・`document.` 0 件） | パン時誤選択ゼロ・エゴ中心変更連動・純粋規約 100% |

#### 35.2.4 関係マップ `U-14` 統合・`AppShell` フル幅化・動的 HUD 安全余白結合（`NodeGraphView`, `AppShell`, `TimelinePersonOrgView`）

| Case ID | 対象部品 / スイート | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`UI-V21-C01`** | `NodeGraphView` (`src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`［新規］) | Confirmation | **関係マップ `U-14` 統合による機能向上（`REQ-165`）**：①`NodeGraphView`（`perspective === 'relation'`）が `UnifiedInteractiveCanvasViewport`（`panSurfaceMode="background-only"`, `controlsPlacement="floating-bottom-right"`, `fullBleed={true}`, `showResetOriginButton={true}`）を通じて描画されること、②空き領域左ドラッグでパン・空き領域短クリックで選択解除、③中ドラッグ・右ドラッグ互換・`Space+左ドラッグ`・手のひらモードでパン、④ノードカード（`[data-canvas-node="true"]`）左ドラッグは従来通りノード移動へ委譲、⑤サイドバー/ヘッダーオフセットをモックした環境でのホイールズームがローカル座標 0px ズレで動作、⑥`全体表示` ボタンで全可視ノード外接矩形＋`fitInsets.topPx = computeCanvasHudTopSafePx(hudDockState)` による全体フィットが動作すること | 関係マップの 6 大機能向上と既存ノード操作の完全両立 |
| **`UI-V21-C02`** | `NodeGraphView` & `AppShell` | Confirmation | **非関係視点 HUD 動的余白 ＆ `AppShell` `timeline-actors` フル幅化（`REQ-163`）**：①`NodeGraphView` 非関係視点（`timeline` / `actor` / `claims`）に固定 `pt-24` による上部被り・二重余白がなく、`D-33.computeCanvasHudTopSafePx(hudDockState)` に連動した動的 `paddingTop` が適用されること、②`AppShell` の `timeline-actors` 画面ラッパーに `max-w-6xl` 制限がなく横幅いっぱいへ展開され、単一親縦スクロールでページ最下部まで滑らかにスクロールできること | 非関係視点 HUD 被り解消・サイドバー画面フル幅化 100% 一致 |
| **`UI-V21-C03`** | `NodeGraphView` & `TimelinePersonOrgView` | Confirmation | **グラフィカル 3 画面すべてでの操作感統一クロスチェック（`REQ-164`, `REQ-165`）**：関係マップ（`NodeGraphView`）・時系列（`U-07`）・人物相関（`U-08`）の 3 画面すべてが共通部品 `UnifiedInteractiveCanvasViewport` をインポート・利用しており、統一倍率範囲（`20%〜300%`）・全体表示・手のひら・キーボード操作を同一仕様で提供すること | 3 画面の完全単一実装共有・操作乖離 0 件 |
| **`UI-V21-F01`** | `NodeGraphView` + `U-11` | Falsification (#6/#7) | **関係マップ上 `U-11` キャンバス配置モーダレス窓の完全非干渉**：`NodeGraphView` 上に `[data-modeless-window="true"]` 窓を開いた状態で窓内ドラッグ・ホイールスクロールを行っても、背後の `U-14` キャンバスがパン・ズームせず、`preventDefault` も呼ばれないこと | キャンバス配置モーダレス窓のスクロール/操作非干渉 100% |
| **`UI-V21-F02`** | `NodeGraphView` / `U-07` / `U-08` / `U-14` | Falsification (#11 静的規約ガード) | ①`U-07`/`U-08` ルートに `overscroll-contain` 縦スクロールトラップが存在しないこと、②`NodeGraphView` から旧 `pt-24` ハードコードおよび旧ローカル非オフセットズーム計算（`event.clientX` 直接渡し）が完全撤去されていること、③`U-14`/`U-07`/`U-08` に禁止 API・ハードコード色/Z-Index・内部 ID が 0 件であること | 旧バグ・ハードコード再侵入 0 件 |

---

### 35.3 11 項目エッジケースチェックリスト検証（v2.1）

- [x] **#1 Null / Empty / Blank**: `contentBounds: null`、0 件時系列・0 件人物図・0 件ノードキャンバス、非オブジェクト `computeFitBoundsCamera` / `evaluateInteractiveViewportWheel` 入力（`D33-F21`, `D33-F22`, `U14-F02`, `U07-F03`）
- [x] **#2 最小値 / 最大値 / 範囲外**: ズーム `[0.2, 3.0]` 連続連打クランプ、`paddingPx < 0`・`insets < 0`・`viewport <= 0`・`scaleRange` 逆転/範囲外（`minScale > maxScale`, `minScale > 3.0`, `maxScale < 0.2`）、0px ビューポートフォールバック（`960×520`）、極小 `usableWidth/usableHeight >= 1`（`D33-C34`, `D33-C35`, `D33-F21`, `U14-F04`）
- [x] **#3 フォーマット / 文字コード / 表記ゆれ**: 不正 `wheelBehavior`、非有限 `deltaX`/`deltaY`、非 boolean フラグ、`+`/`=` キー双方対応（`D33-F22`, `U14-C07`）
- [x] **#4 重複 / 一意性制約違反**: `INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG`（2 件・重複 0）・`WORKSPACE_PREF_STORAGE_KEYS`（7 件・重複 0）（`D33-C34`）
- [x] **#5 競合 / 不変性**: 無関係な再描画で `autoFitKey` が手動パン/ズームを上書きしないこと、制御/非制御モードの独立整合（`U14-C01`, `U14-F02`）
- [x] **#6 リトライ / タイムアウト / 部分失敗 / イベント干渉**: `> 3px` パン直後の合成クリック 1 回抑止 vs `<= 3px` クリック通過、`Space` 押下後 `blur` 解放、2 本指ピンチ片指離脱、`[data-modeless-window="true"]`/`[data-canvas-overlay="true"]` 保護（`U14-C02`, `U14-C04`, `U14-F01`, `U14-F03`, `UI-V21-F01`）
- [x] **#7 整合性破綻**: `U-08` 巨大 SVG 描画時の右ペイン詳細カルテ非消失（`minmax(0,1fr)`＋`min-w-0`）、`U-07` ミニマップ「全期間表示」復帰、`NodeGraphView` 動的 HUD 上部余白（`U07-C05`, `U08-C06`, `UI-V21-C02`）
- [x] **#8 外部依存隔離**: `U-14` / `U-07` / `U-08` で `window.` / `document.` / Store / Adapter ゼロ（`U14-F05`, `U08-F03`）
- [x] **#9 入力制御保護**: フォーム要素（`INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`）上のキーボードショートカット抑止、`background-only` 時のノード/ボタン上パン抑止（`U14-F03`）
- [x] **#10 大容量 / 広大図耐性**: `20000×10000` 超広大図での `0.2` 下限フィット、`2400px` SVG での 3 ペイン維持、多人数 `heatmap-matrix` の `max-h-[68dvh]`＋`sticky` 行列固定（`D33-C35`, `U08-C06`, `U08-C07`）
- [x] **#11 セキュリティ / 規約不変条件**: ゼロピル（`rounded-full` 0 件）、44px 最小タッチ領域、内部管理 ID（`REQ-*`/`D-*`/`U-*` 等）露出ゼロ、生 HEX/生 Z-Index/`WORKSPACE_LAYER_Z_INDEX` 算術ゼロ、`window.alert`/`confirm`/`open` ゼロ（`D33-C34`, `U14-C06`, `U14-F05`, `U08-C07`, `UI-V21-F02`）

---

### 35.4 Mutation Testing 観点自己レビュー（v2.1）

- `D-33.computeFitBoundsCamera` で `lowerBound > upperBound` 検証（`minScale > 3.0` / `maxScale < 0.2`）または負座標の `contentBounds.minX` 加算を落とす変異は `D33-C35`・`D33-F21` で確実に殺傷。
- `D-33.evaluateInteractiveViewportWheel` で Priority 4 を `shiftKey === true` だけにして `Ctrl/Cmd+Shift+ホイール` を誤って横パンへ奪う変異は `D33-C36` で確実に殺傷。
- `U-14` でホイールズームに `e.clientX` をそのまま渡す（`rect.left`/`rect.top` 減算漏れ）旧バグ再発変異は、`left: 256, top: 88` をモックした `U14-C05` と `UI-V21-C01` で確実に殺傷。
- `U-14` で `floating-bottom-right` 操作ドックに `data-canvas-overlay="true"` を付け忘れる変異、または `onClickCapture` のドラッグ後クリック抑止を外す変異、または無関係再描画で `autoFitKey` を毎回再適用する変異は `U14-C02`・`U14-F01`・`U14-F02` で確実に殺傷。
- `U-08` で 3 ペイン Grid を旧 `lg:grid-cols-[220px_1fr_280px]` に戻す／`min-w-0` を落とす変異、または `U-07`/`U-08` ルートへ `overscroll-contain` を残す変異、または `NodeGraphView` に固定 `pt-24` を残す変異は `U07-C05`・`U08-C06`・`UI-V21-C02`・`UI-V21-F02` で確実に殺傷。

---

### 35.5 Phase 5〜9 実装・テスト対象ファイル一覧（`REQ-163〜REQ-165`）

- **新規テストファイル（Phase 5 Red・2 ファイル）**:
  - `src/components/pure/__tests__/UnifiedInteractiveCanvasViewport.test.tsx` (`U-14`)
  - `src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`（`NodeGraphView` `U-14` 統合・動的 HUD 安全余白・`AppShell` フル幅化・3 画面操作統一・`U-11` 非干渉・静的規約ガード）
- **更新テストファイル（Phase 5 Red・4 ファイル）**:
  - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts` (`D-33 Rev.16`：`D33-C24`/`C25` 同期＋`D33-C34`〜`C36`/`F21`〜`F22` 追加)
  - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` (`U-07 Rev.4`：ルート入れ子スクロール撤去・`U-14` 統合・ミニマップ「全期間表示」復帰)
  - `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx` (`U-08 Rev.4`：ルート入れ子スクロール撤去・3 ペイン `minmax(0,1fr)`＋`min-w-0`・3 種 SVG `U-14` 統合・`heatmap-matrix` `sticky` 行列固定)
  - `src/components/ui/__tests__/v20ScrollGraphicalAndChatUiIntegration.test.tsx`（`UI-V20-C01` を `NodeGraphView` の `UnifiedInteractiveCanvasViewport` 統合へ整合）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor・6 ファイル）**:
  - Domain: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.16`)
  - Pure UI（新規 1 ファイル＋改定 2 ファイル）:
    - 新規: `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14 Rev.1`)
    - 改定: `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.4`), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08 Rev.4`)
  - UI Containers（改定 2〜3 ファイル）:
    - `src/components/NodeGraphView.tsx`（関係マップ `U-14` 全面統合・全可視ノード `contentBounds`＋`fitInsets.topPx` 算出・非関係視点動的 `computeCanvasHudTopSafePx` 上部余白・旧右ドラッグ専用/オフセットズレ計算撤去）
    - `src/components/AppShell.tsx`（`timeline-actors` 画面ラッパー `max-w-6xl` 撤去・フル幅単一親縦スクロール）
    - `src/components/TimelinePersonOrgView.tsx`（必要に応じて `U-07`/`U-08` `defaultWheelBehavior` 等 Props 確認・整合）

---

## 36. v2.1 追補（時系列キャンバス空白描画・右端カード見切れ根本原因 5 点是正）テスト設計

> **SSOT 根拠**: `docs/SPECIFICATION.md`, `docs/interfaces/U07-timeline-perspective-view.md` (Rev.4 追補), `docs/interfaces/D34-node-multi-perspective-layout-engine.md` (Rev.4 追補), `docs/INTERFACE_SPEC.md`（Phase 2 再監査 10/10 Pass 確定済）。
> **設計方針（v2.1 教訓適用）**: ソース文字列検査のみに依存せず、①`nodeGraphViewMappers` の実データ投影・拡張日付正規化・`D-34` 貫通、②`D-34.computeGraphicalTimelineLayout` の幾何境界アサーション、③`U-07` の実 React レンダリング（SSR ＋ jsdom `autoFitKey` 再フィット動作検証）、④`NodeGraphView` / `TimelinePersonOrgView` の未配置レコード編集・相対順序解決の実結合検証で構成する。

### 36.1 Step 1–2: コンテキスト分析 ＆ 対象 5 根本原因マッピング

1. **既存テスト構造**:
   - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（`D-34`：Vitest 純粋ドメイン単体テスト、現在 `D34-C01〜C12` / `D34-F01〜F10`）。
   - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（`U-07`：Vitest＋`renderToStaticMarkup` および jsdom テスト、現在 `U07-C02〜C05` / `U07-F02〜F03`）。
   - `src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`（v2.1 UI 結合テスト、現在 `UI-V21-C01〜C03` / `UI-V21-F01〜F02`）。
   - `src/components/graph/nodeGraphViewMappers.ts` はこれまで専用単体テストが存在しなかったため、`src/components/graph/__tests__/nodeGraphViewMappers.test.ts` を新設する。
2. **根本原因 5 点と契約境界**:
   - **原因① 未配置レコード投影漏れ**: `buildPerspectiveInputsFromCase` が `params.nodes`（配置済 `GraphNode`）しか投影せず、未配置の有効事案レコード（9 系統）が時系列から欠落（さらに `endDateYmd` / `partySide` も未射影）。関係マップ（配置済ノードのみ）とは分離して時系列投影を行う必要がある。
   - **原因② 日付正規化欠落**: `normalizeToValidYmd` が厳格 ISO 4 形式のみ受理し、`YYYY-MM-DD HH:mm(:ss)`・`YYYY/M/D`・`YYYY.M.D`・`YYYY年M月D日`/`YYYY年M月`/`YYYY年`・`~`/`約` 接頭辞・全角数字をすべて `null` として無日付落ちさせていた。
   - **原因③ 有日付 0 件時の空白 SVG**: `undatedItems` / `pinnedContexts` のみ存在し有日付項目が 0 件のとき、`hasAnyItems === true` となり空の `<svg>` や空の中央縦線が描画されていた。
   - **原因④ `autoFitKey` 追従漏れ**: `U-07` の `autoFitKey` が `svgWidth`・`svgHeight`・`granularity`・有日付件数/期間範囲を含まないため、データ読込・フィルタ/粒度変化によるレイアウト寸法変化時に `U-14` が自動再フィットされなかった。
   - **原因⑤ 右端カード見切れ**: `D-34.computeGraphicalTimelineLayout` で `maxDay` 配置カードの右端が `laneLabelWidthPx + plotWidth - 24 + 168` となり、`svgWidth`（`laneLabelWidthPx + plotWidth + 48`）を `96px` 超過していた。

---

### 36.2 Step 3–4: Confirmation ＆ Falsification テストマトリクス

#### 36.2.1 コンテナ投影マッパー（`src/components/graph/__tests__/nodeGraphViewMappers.test.ts`［新規］）

| Case ID | 対象関数 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`MAP-C01`** | `normalizeToValidYmd` | Confirmation | Parameterized (`it.each`) で厳格 ISO（`2026-01-15`, `2026-01-15T09:30:00Z`, `2026-01`, `2026`）、空白区切り日時（`2026-01-15 09:30`, `2026-01-15 09:30:45`）、スラッシュ/ドット/非ゼロ埋めハイフン（`2026/1/5`, `2026/01/05`, `2026/1`, `2026.1.5`, `2026.01`, `2026-1-5`, `2026-1`）、和文表記（`2026年1月5日`, `2026年1月`, `2026年`）、概算接頭辞（`~2026-01`, `〜2026年1月5日`, `約2026/3/10`）、全角数字（`２０２６年１月５日`, `２０２６／０１／０５`）を検証 | 全パターンが正規 `YYYY-MM-DD`（月/年のみは `-01` / `-01-01` 補完）へ決定論変換 |
| **`MAP-C02`** | `buildPerspectiveInputsFromCase` | Confirmation | ①既定（`includeUnplacedRecords` 省略/`false`）は配置済 `GraphNode` のみ返却し関係マップを汚染しないこと、②`includeUnplacedRecords: true` で未配置かつ `softDeleted !== true` の全 9 系統（`timelineEvents`, `contexts`, `deadlines`, `transactions`, `agreements`, `claims`, `evidences`, `documents`, `messages`）が一意 ID で投影され配置済 `refId` は重複しないこと、③`endDateYmd`（`EVT`/`CTX`/`AGR.maturityDateYmd`）と `partySide`（`EVT`/`CTX`/`CLM.side` マッピング）および `maskText` が射影されること、④結果を `D-34.projectTimelinePerspectiveViewModel`→`computeGraphicalTimelineLayout` へ貫通させ `ok: true` かつ `swimlanes.length > 0` となること | 関係マップ分離・全 9 系統投影・仮名マスク適用・`D-34` 貫通描画 100% 一致 |
| **`MAP-F01`** | `normalizeToValidYmd` / `buildPerspectiveInputsFromCase` | Falsification (#1/#3) | `null` / `undefined` / `''` / `'   '` / 無効暦日（`2026-02-30`, `2026-13-01`, `2026/00/10`, `2025年2月29日`［非うるう年］, `2026-04-31`） / 非日付文字列（`'時期不明'`, `'abc'`）がすべて `null` を返すこと（一方うるう年 `'2024年2月29日'` は `'2024-02-29'` 受理）；`TimelineEvent.precision === 'unknown'` は `occurredAt` に文字列があっても `canonicalDateYmd: null` となること | 不正暦日・不明精度の誤配置ゼロ・例外ゼロ |
| **`MAP-F02`** | `buildPerspectiveInputsFromCase` | Falsification (#4/#9) | ①`softDeleted: true` の未配置レコード（全 9 系統）が `includeUnplacedRecords: true` でも 0 件投影であること、②配置済 `GraphNode.id` と合成 ID が衝突せず `D-34` で `DUPLICATE_ENTITY` にならないこと、③未配置 `EVT` の `anchorPrevEventId`/`anchorNextEventId` が存在する他イベント（配置済/未配置問わず）のノード ID へ解決され、削除済・不在アンカーは `null` へ安全フォールバックすること | 論理削除漏洩ゼロ・ID 衝突ゼロ・ダングリング参照安全 |

#### 36.2.2 ドメイン `D-34`（`src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts` 更新）

| Case ID | 対象メソッド | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D34-C13`** | `computeGraphicalTimelineLayout` | Confirmation | ①複数日付レンジ、②単日のみ（`minDay === maxDay`）、③ズーム拡大（`zoomStartRatio: 0.2, zoomEndRatio: 0.6`）、④狭幅ビューポート（`viewportWidthPx: 600`）、⑤継続中ガントバー（`ongoingEnd: true`）および `maxDay` 開始ガントバーの全 5 パターンで、全 `swimlanes[].events[]` が `ev.xPx >= laneLabelWidthPx && ev.xPx + ev.widthPx <= svgWidth`、全 `ganttSpans[]` が `span.startX >= laneLabelWidthPx && span.startX + span.widthPx <= svgWidth`、全 `axisTicks`/`referenceLines` が `laneLabelWidthPx <= xPx <= svgWidth` を満たすこと | 全イベントカード・ガント期間バー・基準線が SVG `viewBox` 内に完全収容（右端見切れ 0px） |
| **`D34-F11`** | `computeGraphicalTimelineLayout` | Falsification (#2/#10) | `maxDay` に同一レーン 3 件のカードが重複集中しても全段（`staggerRow = 0, 1, 2`）が `ev.xPx + ev.widthPx <= svgWidth` を満たし、全座標・幅・高さが有限かつ非負であること | 最大日付重複集中時の右端はみ出し・`NaN` ゼロ |

#### 36.2.3 純粋 UI `U-07`（`src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` 更新）

| Case ID | 対象部品 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U07-C06`** | `U-07 Rev.4 追補` | Confirmation | ①**有日付 0 件・無日付/背景のみ存在時の非空白案内**：`datedBuckets: []` かつ `undatedItems` または `pinnedContexts` 非空の状態で `swimlane-gantt` / `vertical-split` / `compact-list` の 3 モードすべてを描画し、案内メッセージ・最小 `44px` クイック追加 CTA・下段の時期不明トレイ（および上段背景帯）が正しく表示されること。②**`autoFitKey` 寸法/粒度/期間連動 ＆ 実再フィット動作（jsdom）**：`TimelinePerspectiveView` を jsdom 上にマウントし、`displayMode`/`swimlaneGroupBy`/`zoomRange` を固定したまま `graphicalLayout`（`svgWidth`/`svgHeight`/`minDateYmd`/`maxDateYmd`）や `granularity` が変化した際に `U-14` のカメラ `transform` が自動再フィットへ追従すること | 有日付 0 件時の空白画面根絶・データ/寸法変化時の自動再フィット完全追従 |
| **`U07-F04`** | `U-07 Rev.4 追補` | Falsification (#1/#11) | 有日付 0 件・無日付 1 件のみで `swimlane-gantt` を描画した際、空のタイムライン `<svg role="img">` が描画されないこと（空白キャンバス抑止）、および案内パネル内に `rounded-full`・生 HEX 色・`NaN` が 0 件であること | 空 SVG 描画ゼロ・純粋 UI 規約 100% 適合 |

#### 36.2.4 UI コンテナ結合（`src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx` 更新）

| Case ID | 対象画面 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`UI-V21-C04`** | `NodeGraphView` & `TimelinePersonOrgView` | Confirmation | ①両コンテナが時系列投影に `includeUnplacedRecords: true`（または専用時系列投影入力）を供給し、関係マップ（`NodeGraphView` `relation`）は配置済 `GraphNode` のみに分離していること、②未配置レコード由来の時系列項目 ID に対して `onEditItem` が `editingEntityKind`＋`editingEntityRefId`＋`originRefId` 付きでモーダレス編集窓を開けること、③未配置 `EVT` の `onSetRelativeOrder` が `refId` 基準で `editTimelineEvent` を呼び出せること | 両画面での未配置レコード可視化・編集/相対順序動作・関係マップ非汚染 100% 一致 |

---

### 36.3 11 項目エッジケースチェックリスト検証（v2.1 追補）

- [x] **#1 Null / Empty / Blank**: `normalizeToValidYmd(null | undefined | '' | '   ')`、有日付 0 件＋無日付 1 件、完全 0 件（`MAP-F01`, `U07-C06`, `U07-F04`）
- [x] **#2 最小値 / 最大値 / 範囲外**: 単日（`minDay === maxDay`）、`maxDay` 配置カード＆ガントバー、狭幅 `viewportWidthPx: 600`、ズーム拡大（`D34-C13`, `D34-F11`）
- [x] **#3 フォーマット / 文字コード / ロケール**: 空白区切り日時・スラッシュ・ドット・和文年月日・概算接頭辞（`~`/`〜`/`約`）・全角数字・うるう年/非うるう年・存在しない日付（`2026-02-30`）（`MAP-C01`, `MAP-F01`）
- [x] **#4 重複 / 一意性制約違反**: 配置済 `GraphNode` と未配置レコードの `refId` 重複排除、合成 ID と既存 `node.id` の非衝突（`MAP-C02`, `MAP-F02`）
- [x] **#5 競合 / 状態追従**: 遅延読込・フィルタ/粒度変化に伴う `svgWidth`/`svgHeight`/`minDateYmd`/`maxDateYmd` 変更時の `autoFitKey` 再フィット追従（`U07-C06`）
- [x] **#6 部分失敗 / ダングリング参照**: 存在しない・論理削除済み `anchorPrevEventId`/`anchorNextEventId` の安全 `null` フォールバック（`MAP-F02`）
- [x] **#7 整合性破綻**: 関係マップ（配置済ノードのみ）と時系列（配置済＋未配置レコード）の集合分離、未配置レコード編集時の `editingEntityKind`/`editingEntityRefId` 解決（`MAP-C02`, `UI-V21-C04`）
- [x] **#8 外部依存隔離**: `D-34` / `U-07` の純粋性維持（未配置投影と日付正規化を外部コンテナマッパーへ隔離）（`MAP-C02`, `U07-F04`）
- [x] **#9 論理削除データ**: 全 9 系統の `softDeleted: true` レコードが未配置投影へ一切混入しないこと（`MAP-F02`）
- [x] **#10 大容量 / 集中配置**: `maxDay` 同一レーン 3 件重複集中時の段組み＋水平内包維持（`D34-F11`）
- [x] **#11 セキュリティ / 規約不変条件**: 未配置レコードへの `maskText` 仮名適用、ゼロピル・44px タッチ領域・生 HEX 禁止（`MAP-C02`, `U07-C06`, `U07-F04`）

---

### 36.4 Mutation Testing 観点自己レビュー（v2.1 追補）

- `normalizeToValidYmd` で和文・スラッシュ・空白区切り・全角数字のいずれかを落とす変異、または `Date.UTC` 暦日検証を外して `2026-02-30` を通す変異は `MAP-C01`・`MAP-F01` で確実に殺傷。
- `buildPerspectiveInputsFromCase` で `includeUnplacedRecords` 既定値を誤って `true` にして関係マップへ未配置レコードを混入させる変異、または 9 系統のうち 1 系統でも投影を落とす／`softDeleted` 除外を落とす／`maskText` を落とす変異は `MAP-C02`・`MAP-F02` で確実に殺傷。
- `D-34.computeGraphicalTimelineLayout` で `rightPadPx` または `mapDayToX` 右端計算を旧式（`cardWidthPx` 未考慮）に戻す変異は、`maxDay` で `ev.xPx + ev.widthPx <= svgWidth` を検証する `D34-C13`・`D34-F11` で確実に殺傷。
- `U-07` で `hasDatedItems` 判定を外して無日付のみ時に空 `<svg>` を描画する変異、または `autoFitKey` から `safeWidth`/`safeHeight`/`granularity` を削る変異は `U07-C06`・`U07-F04` で確実に殺傷。
- `NodeGraphView` / `TimelinePersonOrgView` で未配置レコードの `onEditItem` を `nodeById.get(nodeId)` のみに戻す変異は `UI-V21-C04` で確実に殺傷。

---

### 36.5 Phase 5〜9 実装・テスト対象ファイル一覧（v2.1 追補）

- **新規テストファイル（Phase 5 Red・1 ファイル）**:
  - `src/components/graph/__tests__/nodeGraphViewMappers.test.ts`（`MAP-C01`, `MAP-C02`, `MAP-F01`, `MAP-F02`）
- **更新テストファイル（Phase 5 Red・3 ファイル）**:
  - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（`D34-C13`, `D34-F11`）
  - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（`U07-C06`, `U07-F04`）
  - `src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`（`UI-V21-C04`）
- **更新プロダクションコード（Phase 6 Green → Phase 7 Refactor・5 ファイル、推定変更規模 約 150〜230 行）**:
  - `src/components/graph/nodeGraphViewMappers.ts`（拡張 `normalizeToValidYmd`・`includeUnplacedRecords` による全 9 系統未配置レコード投影・`endDateYmd`/`partySide` 射影・未配置アンカー解決）
  - `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts`（`computeGraphicalTimelineLayout` の右端カード／ガント期間バー SVG 水平内包保証）
  - `src/components/pure/TimelinePerspectiveView.tsx`（有日付 0 件時の非空白案内パネル＋CTA・`autoFitKey` の寸法/粒度/期間範囲連動）
  - `src/components/NodeGraphView.tsx`（時系列視点用 `includeUnplacedRecords: true` 投影分離・未配置レコードの `onEditItem`/`onSetRelativeOrder`/`onJumpToMap` 解決）
  - `src/components/TimelinePersonOrgView.tsx`（時系列タブ用 `includeUnplacedRecords: true` 投影・未配置レコードの `onEditItem`/`onSetRelativeOrder`/`onJumpToMap` 解決）

---

## 37. v2.2 テスト設計（`REQ-166` 時系列 5 点根治・`REQ-167` 全 UI 無反応/未配線/不整合ボタン 14 項目一掃・`REQ-168` 実 UI 結線テスト拡充）

### 37.1 設計前提・対象 SSOT・テスト実装規律（Phase 4 確定）

- **参照 SSOT（Phase 0 承認・Phase 2 再監査 10/10 Pass 確定版）**:
  - `docs/SPECIFICATION.md`（§24 `REQ-166` 時系列キャンバス 5 点根治、§25 `REQ-167` 全 UI 画面の無反応・未配線・不整合ボタン 14 項目＋統一未配置ジャンプ原則＋「AI解説／条文AI解説」用語統一、§26 `REQ-168` 再発防止テスト拡充）
  - `docs/REQUIREMENTS_CHECKLIST.md`（`REQ-166`・`REQ-167`・`REQ-168`）
  - `docs/interfaces/D17-fact-evidence-graph-engine.md`（`Rev.4`）
  - `docs/interfaces/D34-node-multi-perspective-layout-engine.md`（`Rev.5`）
  - `docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md`（`Rev.5`）
  - `docs/interfaces/U02-entity-full-editor-form.md`（`Rev.3`）
  - `docs/interfaces/U03-graph-edge-editor-form.md`（`Rev.2`）
  - `docs/interfaces/U04-canvas-node-card-and-on-node-menu.md`（`Rev.3`）
  - `docs/interfaces/U07-timeline-perspective-view.md`（`Rev.5`）
  - `docs/interfaces/U08-actor-relation-perspective-view.md`（`Rev.5`）
  - `docs/interfaces/U09-claims-matrix-perspective-view.md`（`Rev.3`）
  - `docs/RESPONSIBILITY_DESIGN.md` / `docs/INTERFACE_SPEC.md`（v2.2 同期済）
- **重要規律（実 DOM 結線テスト原則・`HYBRID_WORKFLOW_LOG.md` §1.5 #5 再発防止）**:
  - `REQ-167` の全 14 項目および `REQ-166` の UI 振る舞いは、`fs.readFileSync` によるソース文字列検査のみで代替してはならない。**jsdom 上で対象 React コンポーネントを実際にマウントし、ボタンクリック・選択操作・状態更新・コールバック引数・表示メッセージ（および `disabled` 理由表示）を DOM レベルで観測する実テスト**を各項目につき最低 1 件以上必須とする（`REQ-168`）。
  - 既存の `§36`（v2.1 追補）テスト設計ケース（`MAP-C01/C02/F01/F02`, `D34-C13/F11`, `U07-C06/F04`, `UI-V21-C04`）を基盤とし、本 §37 で v2.2 固有契約（`displayDateLabel` 部分精度保全・`partySide`・非 `fact` 無日付編集ボタン・`D-17` `knownActorIds`/`periodLabel`/`basisRefs`・`O-07` `registerLegalDeadline`/`toggleNodeAiFlagResolved`/`updateFactGraphEdge`・`U-02/U-03/U-04/U-08/U-09`・14 項目全 UI 結線・安全クリップボード共通ヘルパー）を網羅設計する。
  - **用語統一検証**: UI ラベル・テスト期待値・通知文言において旧表記「AI平易解説」「条文平易解説」の残存を 0 件とし、「**AI解説**」「**条文AI解説**」へ統一する。

---

### 37.2 テストマトリクス（Confirmation / Falsification ペルソナ分離）

#### 37.2.1 `REQ-166` 時系列キャンバス 5 点根治（v2.2 拡張分：`nodeGraphViewMappers.ts`・`D-34 Rev.5`・`U-07 Rev.5`）

| Case ID | 対象責務 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`V22-TL-C01`** | `nodeGraphViewMappers.ts`（日付正規化＋部分精度保全） | Confirmation | ①12 書式（`YYYY-MM-DD`, ISO-T, 空白区切り `YYYY-MM-DD HH:mm`, `YYYY/MM/DD`, `YYYY/M/D`, `YYYY-M-D`, `YYYY年M月D日`, `YYYY-MM`, `YYYY/MM`, `YYYY年M月`, `YYYY`, `YYYY年`・全角数字/概算接頭辞含む）を入力した際、暦上妥当な全書式が座標用 `canonicalDateYmd`（`YYYY-MM-DD`）へ正規化されること。②部分精度（`2026-03`・`2026年3月`・`2026`・`2026年`）では軸計算用に月初/年初（`2026-03-01` / `2026-01-01`）を算出しつつ、表示用 `displayDateLabel` に元の精度（例: `2026-03` / `2026年3月` / `2026年`）をそのまま保持し、入力元の `TimelineEvent.occurredAt` 等を 1 バイトも書き換えない（`REQ-160` 非破壊）こと | 12 書式すべて座標化・部分精度 `displayDateLabel` 保全・元データ非破壊 100% 一致 |
| **`V22-TL-C02`** | `nodeGraphViewMappers.ts`（9 系統未配置投影・`endDateYmd`・`partySide`・統合アンカー） | Confirmation | 配置済 `GraphNode` 0 件かつ 9 系統（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`）＋`ACT`/`LAW` を含む事案で `includeUnplacedRecords: true` 投影を実行し、①9 系統すべてが決定論的仮想 ID `unplaced:${refId}` で投影され `ACT`/`LAW` は除外されること、②`EVT.endDateYmd`・`AGR.maturityDateYmd`・`CTX.startDateYmd/endDateYmd` が期間入力へ射影されること、③`EVT.partySide` および `CLM.side`（`self`/`opponent`/`neutral`）が `PerspectiveNodeInput.partySide` へ射影されること、④未配置 `EVT` 同士の `anchorPrevEventId`/`anchorNextEventId` が配置済＋未配置の統合マップ上で正しく解決されること | 9 系統全投影・`ACT`/`LAW` 除外・期間/立場射影・統合アンカー解決すべて成立 |
| **`V22-TL-C03`** | `D-34 Rev.5`（`displayDateLabel` 透過＋右端カード/ガントバー水平内包） | Confirmation | ①`displayDateLabel: '2026年3月'` を持つ `PerspectiveNodeInput` を `buildTimelinePerspective` および `computeGraphicalTimelineLayout` へ渡した際、`TimelineBucketItem.displayDateLabel` および `GraphicalTimelineEventNode.displayDateLabel` が欠落せず伝播すること。②単日（`minDay === maxDay`）および `maxDay` 端に配置されたイベントカード・`maxDay` 終端ガントバーすべてについて `ev.xPx + ev.widthPx <= layout.svgWidth` および `span.startX + span.widthPx <= layout.svgWidth` が成立すること | `displayDateLabel` 透過 100%・右端見切れ 0 px |
| **`V22-TL-C04`** | `U-07 Rev.5`（有日付 0 件非空白案内＋非 `fact` 無日付編集ボタン＋`displayDateLabel` 描画） | Confirmation | ①有日付 0 件・無日付 2 件（`fact` 1 件＋`document` 1 件）の状態で `swimlane-gantt` / `vertical-split` / `compact-list` の 3 モードすべてを jsdom で描画し、空 `<svg>` ではなく案内パネル＋クイック追加 CTA（`min-h-[44px]`）が出ること。②無日付トレイ上で `fact` 項目には相対順序ボタン（`onSetRelativeOrder`）が表示され、非 `fact`（`document`/`evidence`/`claim` 等）には無反応な相対順序ボタンの代わりに「**日時を設定（編集）**」ボタンが表示されクリック時に `onEditItem(item.nodeId)` が呼ばれること。③有日付項目で `displayDateLabel` が指定されていれば `occurredAt` の代わりに `displayDateLabel` が描画されること | 3 モード非空白案内・非 `fact` 日時設定 CTA 実クリック発火・`displayDateLabel` 優先描画 |
| **`V22-TL-C05`** | `U-07 Rev.5`（拡張 `autoFitKey` の全次元追従） | Confirmation | jsdom 上で `TimelinePerspectiveView` をマウントし、`displayMode`/`swimlaneGroupBy`/`zoomRange` を固定したまま、①`granularity`、②`graphicalLayout.svgWidth` / `svgHeight`、③有日付件数、④`minDateYmd..maxDateYmd` 期間、⑤レーン数/レーン構造のいずれかを単独変更した際、それぞれで `U-14` 自動再フィットが再トリガされること | 全 5 次元の変化すべてで自動再フィット追従 |
| **`V22-TL-F01`** | `nodeGraphViewMappers.ts`（暦上不正日付・論理削除・関係マップ非汚染） | Falsification (#1/#3/#9) | ①`2026-02-30`・`2025-02-29`・`2026-13-01`・`2026-00-10`・`不明`・`''`・`null` がすべて `null` 扱いとなり `Invalid Date` / `NaN` を生成しないこと。②9 系統すべてで `softDeleted: true` のレコードが 1 件も投影されないこと。③`includeUnplacedRecords` 省略（既定 `false`）時は未配置レコードが一切混入せず関係マップを汚染しないこと | 不正日付全拒否・論理削除除外 100%・関係マップ非汚染 |
| **`V22-TL-F02`** | `D-34 Rev.5`（極端狭幅＋`maxDay` 集中配置の右端/NaN 防護） | Falsification (#2/#10) | `viewportWidthPx: 480`・`zoomRange: '1m'`・`maxDay` 同一レーン 4 件集中・不正 `endDateYmd < startDateYmd` を投入しても、全座標が有限数（`Number.isFinite`）かつ全要素で `xPx + widthPx <= svgWidth`、最小 `widthPx >= 1` が破綻しないこと | 右端超過 0 件・`NaN`/`Infinity` 0 件 |
| **`V22-TL-F03`** | `U-07 Rev.5`（非 `fact` 無日付に対する相対順序ボタン抑止＋規約検査） | Falsification (#7/#11) | 非 `fact`（`claim`/`deadline`/`agreement`/`evidence`/`document`/`message`/`transaction`）の無日付項目行に「〜より前/後」相対順序ボタンが描画されず、`onSetRelativeOrder` が誤発火しないこと。また案内パネルと無日付トレイ内に `rounded-full`・生 HEX 色が 0 件であること | 非 `fact` 無反応ボタン 0 件・ゼロピル/トークン規約適合 |

#### 37.2.2 `D-17 Rev.4`・`O-07 Rev.5`・ストア層契約テスト

| Case ID | 対象責務 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`D17-C14`** | `D-17 Rev.4`（`knownActorIds` 対応 `ACT-↔ACT-` エッジ追加・更新・監査） | Confirmation | ①`validateAndAddEdge` に `options: { knownActorIds: ['ACT-1', 'ACT-2'] }` を渡して `ACT-1 → ACT-2`（`periodLabel: '2024年〜2026年'`, `basisRefs: ['E-1']`）を追加した際、成功 `Result` が返り `periodLabel`・`basisRefs` が保持されること。②`auditFactGraph` に `knownActorIds` を渡した場合、有効 `ACT-1 ↔ ACT-2` エッジが `danglingEdgeIds` へ誤検知されないこと。③`updateEdge` で `fromId`/`toId`/`kind`/`label`/`periodLabel`/`basisRefs`/`isDisputed` を更新でき、重複チェックが `(fromId, toId, kind, normalizedLabel)` 4 要素で評価されること（同端点・同種別でも正規化ラベルが異なれば許容） | `ACT-` エッジ完全追加/更新・`danglingEdgeIds` 誤検知ゼロ・4 要素重複判定準拠 |
| **`D17-F10`** | `D-17 Rev.4`（未登録/論理削除 `ACT-`・自己ループ・4 要素重複・不正 `basisRefs` 拒否） | Falsification (#4/#6/#9) | ①`knownActorIds` に含まれない未登録 `ACT-999` や論理削除済 `ACT-DEL` を端点とするエッジ追加・更新は `NOT_FOUND` または `INVALID_INPUT` で拒否され、`auditFactGraph` では確実に `danglingEdgeIds` として検出されること。②更新後に `fromId === toId` となる自己ループは `CONFLICT` / `INVALID_INPUT` で拒否されること。③`(fromId, toId, kind, normalizedLabel)` が既存別エッジと一致する追加・更新は `CONFLICT` で拒否されること。④`basisRefs` に空文字・空白のみ・未定義参照形式が混入した場合に正規化/検証エラーで拒否されること | 不正/削除 `ACT-`・自己ループ・4 要素重複すべて確定エラー |
| **`O07-C12`** | `O-07 Rev.5`（`registerLegalDeadline` 実 ID 返却契約） | Confirmation | `registerLegalDeadline` に有効な期日入力を渡した際、`Promise<Result<LegalDeadline>>` が `ok: true` で返り、採番された実 ID（例: `DDL-xxxx`）が事案台帳 `deadlines[]` へ永続化されたレコードの `id` と完全一致すること | 実 ID 返却＆台帳レコード完全一致 |
| **`O07-C13`** | `O-07 Rev.5`（`toggleNodeAiFlagResolved` 永続トグル＋レガシーフォールバック） | Confirmation | ①`id` を持つ `GraphNode.aiFlags[]` に対し `toggleNodeAiFlagResolved(nodeId, flagId)` を 2 回呼び出すと `resolved` が `false → true → false` と切り替わり E2EE 永続化コールバックへ保存され、`unresolvedCount` が同期更新されること。②`id` 未付与のレガシー `aiFlags` 項目に対してインデックスフォールバック ID（例: `legacy-0` または `flagId`）で安全に解決状態をトグル永続化できること | AI フラグ解決状態の永続往復＆未解決件数同期＆レガシー互換成立 |
| **`O07-C14`** | `O-07 Rev.5`（`updateFactGraphEdge` 拡張フィールド永続化） | Confirmation | `updateFactGraphEdge` で `fromId`/`toId`/`kind`/`label`/`periodLabel`/`basisRefs`/`isDisputed` を更新し、有効 `ACT-` 一覧（論理削除除外）を `D-17` `knownActorIds` へ渡したうえで台帳 `graphEdges[]` へ E2EE 永続化されること | `ACT-` エッジの全属性更新＆永続化成立 |
| **`O07-F07`** | `O-07 Rev.5`（`registerLegalDeadline`・`toggleNodeAiFlagResolved`・`updateFactGraphEdge` のエラー境界） | Falsification (#1/#6/#7) | ①ロック状態（`!activeCase` / 未解錠）では `AUTHORIZATION_DENIED`、②存在しない `nodeId`/`flagId`/`edgeId` では `NOT_FOUND`、③空タイトル/不正日付/自己ループ端点では `INVALID_INPUT` または `CONFLICT` を `Result` で返却し、未処理例外を投げず既存台帳を破壊しないこと | 例外送出ゼロ・全想定エラーの型安全 `Result` 返却 |

#### 37.2.3 純粋 UI 部品テスト（`U-02 Rev.3`・`U-03 Rev.2`・`U-04 Rev.3`・`U-08 Rev.5`・`U-09 Rev.3`）

| Case ID | 対象責務 | ペルソナ | 主な検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`U02-C04`** | `U-02 Rev.3`（未配置レコード「マップへ配置」＋対象外 `actor` 非表示） | Confirmation | ①`isPlacedOnMap: false` かつ `entityKind !== 'actor'` かつ `onPlaceOnMap` 提供時に「マップへ配置」ボタンが表示され、クリックで `onPlaceOnMap()` が 1 回呼ばれること。②`isPlacedOnMap: true` 時は同ボタンが非表示（または配置済状態）となり、`entityKind === 'actor'` 時は Plan A（`REQ-146`）に従い配置ボタンを表示しないこと。③編集中の未保存ドラフト値がある状態で無関係な親再描画（同一 `entityRefId`）が起きても入力値・チェック状態が初期化されないこと | 明示的マップ配置ボタン表示/発火・`actor` 非表示・編集中ドラフト保全 |
| **`U02-F03`** | `U-02 Rev.3`（対称削除確認＆境界防御） | Falsification (#1/#7/#11) | `onPlaceOnMap` 未指定時に無反応ボタンを出さないこと、`softDeleteEntity` 相当の削除操作がインライン確認（`window.confirm` 禁止）を経て発火すること、ゼロピル・44px 規約に違反しないこと | 無反応ボタン 0 件・ブラウザダイアログ禁止遵守 |
| **`U03-C03`** | `U-03 Rev.2`（`ACT-` エッジ `fromId`/`toId`/`periodLabel`/`basisRefsText` 編集＆削除） | Confirmation | `GraphEdgeEditorForm` に `ACT-1 → ACT-2` の既存エッジ（`periodLabel`, `basisRefs` 付き）を渡して描画し、`fromId`/`toId`/`periodLabel`/`basisRefsText`/`label` を変更して保存すると更新値すべてが `onSave` へ渡され、削除確認クリックで `onDelete(edge.id)` が呼ばれること | `ACT-` エッジ全項目編集・削除コールバック完全一致 |
| **`U03-F02`** | `U-03 Rev.2`（自己ループ/空入力ガード） | Falsification (#1/#4) | `fromId === toId` を選択した場合に保存ボタンが抑止またはインライン検証エラーを表示し、不正な自己ループで `onSave` が呼ばれないこと | 自己ループ送信 0 件 |
| **`U04-C03`** | `U-04 Rev.3`（ノードカード未解決 AI フラグ数バッジ＆オンノード 3 パネル結線） | Confirmation | ①`CanvasNodeCard` に `aiFlags`（未解決 2 件・解決済 1 件）を渡すと未解決バッジが `2` と表示され、解決へ更新された再描画で `1` へ即同期されること。②ノード詳細/接続/フラグ各ボタン（相談パネルへ渡す・逆引き/接続先ジャンプ・フラグトグル）がそれぞれ対応コールバックへ正しい `nodeId`/`flagId`/`targetId` を渡すこと | 未解決バッジ実同期＆3 パネル全コールバック結線成立 |
| **`U04-F02`** | `U-04 Rev.3`（コールバック未指定/0 件時の無反応ボタン抑止） | Falsification (#1/#11) | `aiFlags` 空配列時は未解決バッジを出さず、`onSendToAiConsultant` 未指定時は無反応ボタンを描画しないこと | 空状態異常表示・無反応ボタン 0 件 |
| **`U08-C06`** | `U-08 Rev.5`（人物・組織相関図：出力 0 件ガード＋「関係を追加」＋ドシエ活動ジャンプ） | Confirmation | ①人物 2 名以上時、SVG/PNG/PDF/Mermaid 出力ボタンが有効でクリックにより `onExport('svg'|'png'|'pdf'|'mermaid')` がそれぞれ 1 回のみ呼ばれること。②「関係を追加」ボタンクリックで `onAddRelation(selectedActorId)` が呼ばれること。③ドシエ内の関与イベント/証跡クリックで `onJumpToEntity(refId)` が呼ばれること | 4 形式出力 1 回発火・関係追加・ドシエジャンプ全結線 |
| **`U08-F03`** | `U-08 Rev.5`（人物 0 件時の出力全 `disabled`＋理由明示） | Falsification (#1/#11) | `actors: []` のとき SVG/PNG/PDF/Mermaid の 4 出力ボタンがすべて `disabled` となり理由ヒント（例: 人物を 1 名以上登録すると出力可能）が表示され、クリックしても `onExport` が 0 回であること | 0 人物時出力完全抑止＋理由表示 |
| **`U09-C02`** | `U-09 Rev.3`（争点認否マトリクス：裏付け開く・裏付け紐づけ・任意選択式対立関係追加） | Confirmation | ①裏付け参照チップクリックで `onOpenBackingRef(refId)` が呼ばれること。②「裏付けを紐づけ」操作で対象 `claimId` と選択 `refId` が `onLinkBackingRef(claimId, refId)` へ渡されること。③自方主張 2 件・相手方主張 2 件ある状態で「対立関係を追加」を開くと、先頭 `[0]` 固定ではなく任意の自方主張（例: 2 件目）と相手方主張（例: 2 件目）を選択でき、確定で `onAddContradiction(selfClaimId, opponentClaimId)` が選択ペアそのままの ID で呼ばれること | 裏付けオープン/紐づけ・任意主張ペア対立登録すべて成立 |
| **`U09-F02`** | `U-09 Rev.3`（片側主張 0 件時の「対立関係を追加」`disabled`＋理由表示） | Falsification (#1/#11) | 自方主張 0 件または相手方主張 0 件のとき、「対立関係を追加」ボタンが `disabled` となり理由メッセージが表示され、`onAddContradiction` が発火しないこと | 片側 0 件時の無反応/誤動作完全抑止 |

#### 37.2.4 `REQ-167` 全 14 項目 実 UI 結線・クリック検証テスト（jsdom 実レンダリング・`REQ-168` 必須網羅）

> 各テスト ID `V22-UI-01`〜`V22-UI-14` は `docs/SPECIFICATION.md` §25 の 14 項目と **1 対 1** に対応し、すべて実 DOM 操作（`click` / `change` / `submit`）で応答・状態遷移・視覚フィードバックを検証する。

| Case ID | 対象項目（§25 番号） | 対象画面/モジュール | ペルソナ | 主な実 DOM 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`V22-UI-01`** | **項目 1**：ノード詳細「相談パネルへ渡す」 | `NodeGraphView` / `AiConsultantPanel` / `AppShell` | Confirmation | ①ノード詳細の「相談パネルへ渡す」クリックで AI 相談パネルが自動展開（デスクトップドック／モバイルシート）されること。②既存入力が空なら挿入、既存テキストがある場合は改行区切りで**追記**され既存ドラフトを破壊しないこと。③ライブ仮名モード ON 時はノード名・要約へ `maskText` が適用された文字列のみ渡されること。④AI プロファイル未設定時でもドラフトを保持したまま「AI 設定を開く」導線バナーが表示されること | 自動展開・追記保全・仮名マスク・未設定時ドラフト保持＆設定バナー全成立 |
| **`V22-UI-02`** | **項目 2**：ノード接続相手ボタン＆「逆引き参照」統一ジャンプ＋フィルタ自動解除 | `NodeGraphView` | Confirmation | ①接続パネルの相手ノードクリック、およびノード詳細の `D-05` 逆引き参照クリックの双方で、配置済対象は選択＋カメラ移動すること。②対象が現在のデュアルフィルタ（視点/種別/検索等）で非表示中の場合、遮蔽フィルタを自動解除し「フィルタを解除して対象を表示しました」等の通知を表示して対象へ移動すること。③未配置対象（`ACT-` は人物相関、`ACT-` 以外は `entity-full-editor`）が統一未配置ジャンプ原則で開くこと | `graphEdges`・`D-05` 逆引き両対応・フィルタ自動解除通知・統一未配置遷移 |
| **`V22-UI-03`** | **項目 3**：クイック登録対称性（`DDL` / `AGR` / `DOC`） | `DeadlineQuickRecordForm` / `AgreementQuickRegisterForm` / `DocQuickCreateForm` / `NodeGraphView` | Confirmation | `DDL`（期日）・`AGR`（契約）・`DOC`（文書）の各クイック登録フォームを送信した際、それぞれ実採番 ID（`DDL-`/`AGR-`/`DOC-`）で台帳登録された直後に同一 `refId` の `GraphNode` が起点隣接座標へ配置され、起点ノードがある場合は `autoConnectEdge` で自動接続されること（`DDL` は `addLegalDeadline` 戻り値の `Result<LegalDeadline>` 実 ID を使用） | 3 系統すべてで台帳 ID ＝ ノード `refId` 完全一致・マップ配置・自動接続成立 |
| **`V22-UI-04`** | **項目 4**：ノードフラグ永続トグル＆カードバッジ同期 | `NodeGraphView` / `CanvasNodeCard` | Confirmation | ノード詳細の AI フラグ解決ボタンをクリックすると `toggleNodeAiFlagResolved` が呼ばれ、永続ストア上の `GraphNode.aiFlags[].resolved` が反転し、キャンバス上 `CanvasNodeCard` の未解決フラグ件数バッジおよび詳細側ステータスが即時同期し、再マウント後も解決状態が維持されること | 永続反転・カードバッジ即時同期・再読込耐性 |
| **`V22-UI-05`** | **項目 5**：全 8 モーダレス作業台＋下部 AI/法令ドロワー `onJumpToGraph` 配線＆最大化窓自動最小化 | `ModelessWindowBody` / `AiAndLawView` / `NodeGraphView` | Confirmation | ①全 8 種のモーダレス作業台（証跡・文書・出来事・人物・主張・メッセージ・取引・期日/契約等）および下部ドロワー `AiAndLawView` すべてに `onJumpToGraph` が配線されていること。②最大化状態のモーダレス作業台から配置済ノードへジャンプした際、当該最大化ウィンドウのみ自動最小化されて関係マップが視認可能になること（通常浮動ウィンドウは閉じない）。③未配置 `ACT-` へのジャンプは自動配置せず `actor` 視点へ切替、その他未配置レコードは自動配置せず `entity-full-editor` を直接開くこと | 全 8 作業台＋下部ドロワー完全結線・最大化窓のみ自動最小化・統一未配置原則遵守 |
| **`V22-UI-06`** | **項目 6**：ノード一覧ドロワー逆引き全 11 種別対応 | `NodeGraphView`（ノード一覧ドロワー） | Confirmation | ノード一覧ドロワー内のバックリンク参照クリックについて、全 11 種別（`E`/`DOC`/`MSG`/`EVT`/`CTX`/`CLM`/`ACT`/`LAW`/`DDL`/`AGR`/`TX`）の配置済・未配置それぞれが統一ジャンプ原則（配置済は選択移動、`ACT-` は人物相関、未配置は `entity-full-editor`）で反応し無反応種別が 0 件であること | 全 11 種別 100% 反応・無反応ゼロ |
| **`V22-UI-07`** | **項目 7**：時系列未配置 9 系統編集・未配置 `EVT` 相対順序・非 `EVT` 日時設定 | `NodeGraphView` / `TimelinePersonOrgView` | Confirmation | ①未配置 9 系統（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`）のいずれを時系列上でクリック/編集しても `entity-full-editor` が正しい `editingEntityKind`＋`editingEntityRefId` で開くこと。②未配置 `EVT` の相対順序操作が `refId` 基準で `editTimelineEvent` を呼ぶこと。③非 `EVT` 無日付行の「日時を設定（編集）」クリックで `entity-full-editor` が開くこと | 未配置 9 系統全編集可・未配置 `EVT` 相対順序動作・非 `EVT` 日時設定導線動作 |
| **`V22-UI-08`** | **項目 8**：争点認否マトリクス（未配置裏付けオープン・裏付け紐づけ・選択式対立関係） | `NodeGraphView` / `ClaimsMatrixPerspectiveView` | Confirmation | ①未配置の裏付け参照クリックで `entity-full-editor` が開くこと。②「裏付けを紐づけ」実行で `claim.linkedRefs` へ追加され、双方配置済なら `supports` エッジも同期追加されること。③「対立関係を追加」で任意の自方/相手方主張ペアを選択・確定した際、双方配置済なら `contradicts` エッジ追加、片側または双方未配置なら相互 `linkedRefs` 紐づけ（または明示的配置導線）が永続反映されること | 裏付け未配置編集・`linkedRefs`＋`supports` 同期・任意ペア対立永続化 |
| **`V22-UI-09`** | **項目 9**：人物・組織相関図（`ACT-` エッジ完全編集/削除・両画面「関係を追加」統一・ドシエ統一ジャンプ・4 形式直接出力非重複） | `NodeGraphView` / `TimelinePersonOrgView` / `EdgeEditorPanel` | Confirmation | ①`ACT-↔ACT-` エッジ選択時に `EdgeEditorPanel` が開き、`fromId`/`toId`/`periodLabel`/`basisRefs` 更新と削除が永続反映されること。②`NodeGraphView`・`TimelinePersonOrgView` 両画面の「関係を追加」ボタンがともに `org-relation-record` を選択中人物プリフィル付きで開くこと。③ドシエ活動項目クリックが統一ジャンプ原則で遷移すること。④SVG/PNG/PDF/Mermaid の各出力ボタンクリックで直接エクスポートが **1 回のみ** 実行され、`useEffect` 二重ダウンロードが発生しないこと | `ACT-` エッジ完全 CRUD・両画面統一フォーム・ドシエ統一ジャンプ・4 形式 1 回出力 |
| **`V22-UI-10`** | **項目 10**：AI・法令画面「**AI解説**」「**条文AI解説**」用語統一・未設定ガード・エラー表示 | `AiAndLawView` | Confirmation | ①画面内のラベルが「**AI解説**」「**条文AI解説**」であり「AI平易解説」「条文平易解説」が存在しないこと。②`!hasUsableLlmProfile`（AI 未設定）時は両ボタンが `disabled` となり理由説明＋「AI 設定を開く」ボタン（`onOpenAiSettings` 発火）が表示されること。③AI 呼び出しが `ok: false` を返した場合、`lawStatus` 領域に具体的エラー文言が表示され無反応にならないこと | 用語統一 100%・未設定ガード（`REQ-097`）＋設定導線・失敗時エラー明示 |
| **`V22-UI-11`** | **項目 11**：解錠後トップ「バックアップから復元」→ 復元パネル自動スクロール＆ハイライト | `LandingPage` / `AppShell` / `SyncView`（`global-sync`） | Confirmation | 金庫解錠状態のランディング画面で「バックアップから復元」ボタンをクリックすると、`global-sync` 画面へ遷移し、復元セクション（`restore-panel` 等）へ `scrollIntoView` と一時ハイライトクラスが付与されること（`REQ-138` 準拠） | `global-sync` 遷移・復元パネル自動スクロール＆一時ハイライト発火 |
| **`V22-UI-12`** | **項目 12**：設定 → AI 相談ログ「パネルで再開」結線＆ `!activeCase` ガード | `AppShell` / `LibrarySettingsGuideView` | Confirmation | ①事案選択時に設定画面の相談ログビューアで「パネルで再開」をクリックすると、対象セッションが読み込まれ `onOpenAiConsultant` 経由で AI 相談パネルが開くこと。②`!activeCase` 時は「相談ログ一覧」ボタンが `disabled` となり理由ヒントが表示されること | 相談ログ再開実動作・`!activeCase` 時 `disabled`＋理由表示 |
| **`V22-UI-13`** | **項目 13**：共通マスタ＆`CrossScopeManagementHub` の `!activeCase` / 0 件事案ガード | `CrossScopeManagementHub` / 共通マスタビュー | Confirmation | `activeCase === null` または登録事案 0 件の状態で、事案依存アクション（事案へ引用・紐づけ・作成等）ボタンが `disabled` となり「先に事案を作成・選択してください」等の明確な案内が表示され、クリックしてもサイレント失敗しないこと | 0 件/未選択時の全事案依存ボタン `disabled`＋案内表示 |
| **`V22-UI-14`** | **項目 14**：共通安全クリップボードヘルパー＆全 11 箇所コピー完了/失敗フィードバック | 共通 `safeCopyToClipboard` ヘルパー＋全 11 コピー UI 箇所 | Confirmation | ①共通ヘルパーが `navigator.clipboard.writeText` 成功時に `{ ok: true }`、例外/未サポート時に `{ ok: false, error }` を返し未処理 Promise 拒否を起こさないこと。②代表 UI 画面（AI 出力・法令引用・ハッシュ値・ハブ/設定・証跡詳細・共有/出力など全 11 箇所の統一配線確認＋主要画面での実 DOM クリック）で、成功時にインライン「コピー済み」フィードバックが表示され、失敗（`writeText` reject）時にエラー通知が表示されること | 未処理拒否ゼロ・成功「コピー済み」＆失敗エラー通知の両立 |
| **`V22-UI-F01`** | 項目 1・10 Falsification（仮名漏れ・AI 未設定時無断送信・旧用語残存） | `NodeGraphView` / `AiAndLawView` | Falsification (#1/#11) | ①ライブ仮名モード ON でノード詳細「相談パネルへ渡す」を押した際、実名（例: `山田太郎`）が相談入力欄へ 1 文字も漏れず仮名へ置換されること。②AI 未設定時に `AiAndLawView` の「AI解説」を強制クリックしても AI API 呼び出し関数が 0 回であること。③`src/components/**` 全体で旧文言「AI平易解説」「条文平易解説」の残存が 0 件であること | 実名漏洩 0 件・未設定時 API 呼出 0 回・旧用語 0 件 |
| **`V22-UI-F02`** | 項目 2・5・6 Falsification（未配置ジャンプによる E2EE 金庫無断変更禁止） | `NodeGraphView` / `ModelessWindowBody` | Falsification (#7/#11) | 未配置の `ACT-` または `E-`/`EVT-` 等へジャンプした際、`addGraphNode` 等のマップ自動配置 mutation が 0 回であり、E2EE 金庫のノード配列が勝手に変更されないこと | 未配置ジャンプ時のサイレント金庫書換 0 回 |
| **`V22-UI-F03`** | 項目 3・4 Falsification（登録失敗時ノード孤立防止・レガシーフラグ空 ID 耐性） | Quick Forms / `NodeGraphView` | Falsification (#6/#7) | ①`addLegalDeadline` 等が `ok: false` を返した場合、存在しない仮 ID で `GraphNode` が誤配置されないこと。②`id` 欠損レガシー `aiFlags` をクリックしても例外でクラッシュせず解決トグルできること | 失敗時ダングリングノード生成 0 件・レガシークラッシュ 0 件 |
| **`V22-UI-F04`** | 項目 8・9 Falsification（出力二重実行・片側 0 件・0 人物エッジ誤操作） | `ClaimsMatrixPerspectiveView` / `ActorRelationPerspectiveView` / `TimelinePersonOrgView` | Falsification (#1/#5) | ①人物相関図の SVG/PNG/PDF/Mermaid 出力クリック後に親再描画が走っても 2 回目のダウンロードが走らないこと。②主張片側 0 件・人物 0 件時に各操作ボタンが `disabled` でありコールバック呼出回数が 0 回であること | 二重ダウンロード 0 件・0 件状態誤発火 0 回 |
| **`V22-UI-F05`** | 項目 11・12・13 Falsification（ロック中/事案未選択時の不正遷移抑止） | `LandingPage` / `LibrarySettingsGuideView` / `CrossScopeManagementHub` | Falsification (#1/#7) | 未選択事案（`!activeCase`）で相談ログボタンや事案紐づけボタンを押しても未処理エラー・無反応遷移が発生せず `disabled` 状態が維持されること | 不正状態での例外・無反応遷移 0 件 |
| **`V22-UI-F06`** | 項目 14 Falsification（`navigator.clipboard` 未定義/権限拒否環境） | 共通クリップボードヘルパー＋UI 呼出元 | Falsification (#6/#8) | `navigator.clipboard` が `undefined` または `writeText` が `DOMException('NotAllowedError')` を reject する環境でコピーボタンを押しても未処理例外にならず、インラインのエラー案内が表示され `window.alert` が呼ばれないこと | 未処理例外 0 件・`window.alert` 呼出 0 回 |

---

### 37.3 11 項目エッジケースチェックリスト検証（v2.2）

- [x] **#1 Null / Empty / Blank**: 空日付・`null`・有日付 0 件・人物 0 件・片側主張 0 件・`!activeCase`・`!hasUsableLlmProfile`・空 `basisRefs`（`V22-TL-F01`, `U08-F03`, `U09-F02`, `V22-UI-10`, `V22-UI-12`, `V22-UI-13`, `V22-UI-F04`, `V22-UI-F05`）
- [x] **#2 最小値 / 最大値 / 範囲外**: 単日（`minDay === maxDay`）・`maxDay` 端配置・狭幅 `480px`・最小タッチ領域 `44px`（`V22-TL-C03`, `V22-TL-C04`, `V22-TL-F02`）
- [x] **#3 フォーマット / 文字コード / ロケール**: 12 種日付書式（和文・スラッシュ・ハイフン・空白区切り・年/年月部分精度・全角数字・概算接頭辞）・`displayDateLabel` 保全・暦上不正日拒否（`V22-TL-C01`, `V22-TL-F01`）
- [x] **#4 重複 / 一意性制約違反**: 配置済＋未配置 `refId` 重複排除、`D-17` 4 要素 `(fromId, toId, kind, normalizedLabel)` 重複拒否・自己ループ拒否（`V22-TL-C02`, `D17-C14`, `D17-F10`, `U03-F02`）
- [x] **#5 競合 / 非同期・再描画追従**: `autoFitKey` 5 次元追従、人物相関出力の `useEffect` 二重ダウンロード排除、編集中 `U-02` ドラフトの再描画耐性（`V22-TL-C05`, `U02-C04`, `V22-UI-09`, `V22-UI-F04`）
- [x] **#6 部分失敗 / ダングリング参照 / 権限拒否**: クイック登録失敗時ノード非生成、未登録/削除 `ACT-` ダングリング検出、`navigator.clipboard` 拒否/未定義環境、AI API `ok: false` 応答（`D17-F10`, `O07-F07`, `V22-UI-10`, `V22-UI-F03`, `V22-UI-F06`）
- [x] **#7 整合性破綻 / 状態不変条件**: 未配置ジャンプ時のサイレント金庫変更禁止、関係マップ非汚染、非 `fact` 無日付の相対順序ボタン抑止、`DDL` 採番 ID と `GraphNode.refId` の完全一致（`V22-TL-F01`, `V22-TL-F03`, `V22-UI-03`, `V22-UI-F02`）
- [x] **#8 外部依存隔離**: `D-17`/`D-34`/`U-02`〜`U-09` の外部 I/O ゼロ純粋性維持、クリップボード API の共通ヘルパー隔離（`V22-TL-C03`, `V22-UI-14`, `V22-UI-F06`）
- [x] **#9 論理削除データ**: 9 系統 `softDeleted: true` の未配置投影除外、論理削除 `ACT-` の `knownActorIds` 除外＆ダングリング検知（`V22-TL-F01`, `D17-F10`）
- [x] **#10 大容量 / 集中配置**: `maxDay` 同一レーン 4 件集中配置時の水平内包維持、多主張ペアからの任意選択（`V22-TL-F02`, `U09-C02`）
- [x] **#11 セキュリティ / 規約不変条件**: ライブ仮名 `maskText` の未配置投影および「相談パネルへ渡す」適用、AI 未設定時実行ガード（`REQ-097`）、ゼロピル・生 HEX 禁止・`window.alert/confirm` 禁止・用語「AI解説」統一（`V22-TL-F03`, `U02-F03`, `V22-UI-01`, `V22-UI-10`, `V22-UI-F01`, `V22-UI-F06`）

---

### 37.4 Mutation Testing 観点自己レビュー（v2.2）

- **日付部分精度の破壊変異**: `normalizeToValidYmd` で部分精度入力（`2026-03`）を `2026-03-01` で元 `occurredAt` や `displayDateLabel` まで上書きする変異は `V22-TL-C01`・`V22-TL-C03`・`V22-TL-C04` で確実に殺傷。
- **`partySide` / `endDateYmd` 射影漏れ変異**: `nodeGraphViewMappers.ts` で `EVT.partySide`/`CLM.side` や `AGR.maturityDateYmd` のマッピングを削る変異は `V22-TL-C02` で確実に殺傷。
- **`D-17` `knownActorIds` 無視または過剰許可変異**: `auditFactGraph` で `ACT-` を一律スルーする変異は `D17-F10`（未登録/削除 `ACT-` 検知）で殺傷、逆に `knownActorIds` を見ずに全 `ACT-` をダングリング扱いに戻す変異は `D17-C14` で殺傷。
- **`O-07` `registerLegalDeadline` 仮 ID / `void` 戻し変異**: `O07-C12`・`V22-UI-03`・`V22-UI-F03` で確実に殺傷。
- **`U-04` / `O-07` フラグ永続化外し（ローカル `useState` 戻し）変異**: 再マウント後の状態維持および永続保存コールバック呼出を検証する `O07-C13`・`V22-UI-04` で確実に殺傷。
- **未配置ジャンプの自動ノード配置混入（または無反応戻し）変異**: 自動配置混入は `V22-UI-F02` で殺傷、無反応戻しは `V22-UI-02`・`V22-UI-05`・`V22-UI-06` で殺傷。
- **対立関係追加の `[0]` ハードコード戻し変異**: 2 件目同士の任意ペア選択を検証する `U09-C02`・`V22-UI-08` で確実に殺傷。
- **人物相関図の `useEffect` 二重ダウンロード戻し変異**: 呼出回数 `toHaveBeenCalledTimes(1)`＋再描画後不変を検証する `U08-C06`・`V22-UI-09`・`V22-UI-F04` で確実に殺傷。
- **用語「AI平易解説」残存または未設定時ガード外し変異**: `V22-UI-10`・`V22-UI-F01` で確実に殺傷。
- **クリップボード `writeText` 裸呼び出し（未 catch / フィードバック無し）変異**: `V22-UI-14`・`V22-UI-F06` で確実に殺傷。

---

### 37.5 Phase 5〜9 対象ファイル一覧（v2.2）

- **新規・更新テストファイル（Phase 5 Red）**:
  - `src/components/graph/__tests__/nodeGraphViewMappers.test.ts`（`V22-TL-C01`, `V22-TL-C02`, `V22-TL-F01`）
  - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（`V22-TL-C03`, `V22-TL-F02`）
  - `src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts`（`D17-C14`, `D17-F10`）
  - `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`（`O07-C12〜C14`, `O07-F07`）
  - `src/components/pure/__tests__/EntityFullEditorForm.test.tsx`（`U02-C04`, `U02-F03`）
  - `src/components/pure/__tests__/GraphEdgeEditorForm.test.tsx`（`U03-C03`, `U03-F02`）
  - `src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx`（`U04-C03`, `U04-F02`）
  - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（`V22-TL-C04`, `V22-TL-C05`, `V22-TL-F03`）
  - `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx`（`U08-C06`, `U08-F03`）
  - `src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx`（`U09-C02`, `U09-F02`）
  - `src/components/ui/__tests__/v22UiActionWiringIntegration.test.tsx`（新規：`V22-UI-01`〜`V22-UI-14`・`V22-UI-F01`〜`V22-UI-F06` 全 14 項目の jsdom 実 DOM クリック/結線テスト＋安全クリップボードヘルパー検証）
- **新規・更新プロダクションコード（Phase 6 Green → Phase 7 Refactor・推定約 18〜22 ファイル、約 900〜1,300 行）**:
  - ドメイン・オーケストレータ・ストア層:
    - `src/domain/graph/factEvidenceGraphEngine.ts`（`D-17 Rev.4`）
    - `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts`（`D-34 Rev.5`）
    - `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts`（`O-07 Rev.5`）
    - `src/store/useCaseStore.ts` および関連スライス（`addLegalDeadline` `Result<LegalDeadline>` 返却・`toggleNodeAiFlagResolved`・`updateFactGraphEdge` 拡張）
    - `src/utils/clipboard.ts`（新規：共通安全クリップボードヘルパー）
  - 純粋 UI 部品（`U-02` / `U-03` / `U-04` / `U-07` / `U-08` / `U-09`）:
    - `src/components/pure/EntityFullEditorForm.tsx`
    - `src/components/pure/GraphEdgeEditorForm.tsx`
    - `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx`
    - `src/components/pure/TimelinePerspectiveView.tsx`
    - `src/components/pure/ActorRelationPerspectiveView.tsx`
    - `src/components/pure/ClaimsMatrixPerspectiveView.tsx`
  - 画面コンテナ・結線層:
    - `src/components/graph/nodeGraphViewMappers.ts`
    - `src/components/NodeGraphView.tsx`（および関連パネル/クイックフォーム群）
    - `src/components/TimelinePersonOrgView.tsx`
    - `src/components/graph/ModelessWindowBody.tsx`
    - `src/components/AiAndLawView.tsx`
    - `src/components/AppShell.tsx`
    - `src/components/LandingPage.tsx` / `src/components/SyncView.tsx`
    - `src/components/LibrarySettingsGuideView.tsx`
    - `src/components/CrossScopeManagementHub.tsx`（および共通マスタ画面・クリップボード利用 11 箇所）

---

### 38. v2.3 時系列最上位原則・統一日時表現（相対/範囲）・双方向同期・タイトル最優先 UI（`REQ-169〜174`）

- **詳細テスト設計書（Stage A Confirmation + Stage B Black-Box Falsification + Stage C White-Box Falsification 全量）**: [`docs/test-designs/v23-timeline-temporal-and-title-first.md`](./test-designs/v23-timeline-temporal-and-title-first.md)
- **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.3-timeline-relative-temporal-expression.md`](./changes/CHANGE-v2.3-timeline-relative-temporal-expression.md)（`AC-1〜AC-7`・Phase 11 原本統合＆アーカイブ済）
- **対象 SSOT（Phase 10 検収 Pass 確定）**: `00-common-contracts`, `D-14 Rev.2`, `D-33 Rev.17`, `D-34 Rev.6`, `D-35 Rev.9`, `O-07 Rev.6`, `U-02 Rev.4`, `U-03 Rev.3`, `U-04 Rev.4`, `U-07 Rev.6`, `U-08 Rev.6`, `U-09 Rev.4`
- **3 層テスト実績（Phase 4A + 4B + 7）**:
  - **Phase 4A（Confirmation）**: 59 ケース（`D14-C01〜C12`, `D33-C01〜C04`, `D34-C01〜C10`, `D35-C01〜C04`, `O07-C01〜C06`, `U02-C01〜C04`, `U03-C01〜C02`, `U04-C01〜C02`, `U07-C01〜C06`, `U08-C01`, `U09-C01`, `V23-INT-C01〜C07`）
  - **Phase 4B（Black-Box Falsification）**: 37 ケース（`D14-F01〜F08`, `D33-F01〜F02`, `D34-F01〜F07`, `D35-F01〜F03`, `O07-F01〜F04`, `U02-F01〜F02`, `U03-F01`, `U04-F01`, `U07-F01〜F03`, `U08-F01`, `U09-F01`, `V23-INT-F01〜F04`）— 11 項目エッジケースチェックリスト全項目網羅＋Mutation Testing 11 主要欠陥ミュータント殺傷確認済。
  - **Phase 7（White-Box Falsification）**: 8 ケース（`D14-WF01`, `D14-WF02`, `D34-WF01`, `D34-WF02`, `D35-WF01`, `O07-WF01`, `U02-WF01`, `U07-WF01`）— 実装コード精読に基づくエッジ種別遷移・過密バンド境界・全 9 種同期・UI モード往復・キーボード連動検証。
- **最終検証・検収ステータス**: **検収済（Phase 9 全 4 ゲート通過・全 115 テストファイル / 1,825 テスト 100% 合格・Phase 10 検収 Pass・Phase 11 統合完了）**

---

### 39. v2.4 既存 UI 不具合修復・操作性最適化・共通純粋 UI 部品（`U-15` / `U-16` / `U-06` / `U-07` / `U-02` / `U-04` / `U-09`）（`REQ-175〜180`）

- **詳細テスト設計書（Stage A Confirmation → Stage B Black-Box Falsification → Stage B-2 UX/UI 4 層＆44 行チェックリスト）**: [`docs/test-designs/v24-ui-remediation-and-pure-components.md`](./test-designs/v24-ui-remediation-and-pure-components.md)
- **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components.md`](./changes/CHANGE-v2.4-ui-remediation-and-pure-components.md)（`AC-01〜AC-14`） / [`docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md`](./changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md)（`UXJ-01〜UXJ-06`・全 42+2 画面影響インベントリ）
- **対象 SSOT（Phase 2 最終再監査 11/11 Pass・全 77 部品確定ロック）**: `00-common-contracts`, `U-15 Rev.1`, `U-16 Rev.1`, `U-02 Rev.5`, `U-04 Rev.5`, `U-06 Rev.3`, `U-07 Rev.7`, `U-09 Rev.5`
- **4 層＋White-Box テスト実績（Phase 4A + 4B + 4C + 7）**:
  - **Phase 4A（Confirmation テスト設計・完了）**: 34 ケース（`U15-C01〜04`, `U16-C01〜07`, `U06-C01〜05`, `U07-C01〜03`, `U02-C01〜03`, `U04-C01`, `U09-C01〜02`, `V24-C01〜09`）— `AC-01〜AC-14` を 1 対 1 で全網羅、Missing Requirements 0 件。
  - **Phase 4B（Black-Box Falsification テスト設計・完了）**: 26 ケース（`U15-F01〜03`, `U16-F01〜06`, `U06-F01〜04`, `U07-F01〜02`, `U02-F01〜02`, `U04-F01`, `U09-F01`, `V24-F01〜07`）— 11 項目エッジケースチェックリスト全項目網羅＋Mutation Testing 12 主要欠陥ミュータント殺傷確認済。
  - **Phase 4C（UX/UI 検証テスト＆チェックリスト設計・完了）**: 4 層自動 UX/UI マトリクス（層 1: 純粋 `U-xx` 7 部品×8 状態 `UXL1-01〜07` / 層 2: 対象 17 親コンテナ全数 `UXL2-01〜17` / 層 3: 全 6 UX ジャーニー `UXL3-01〜06` / 層 4: 8 種横断 `grep` 仕様 `UXL4-01〜08`）＋ Phase 0C 全 44 行 1 対 1 検収チェックリスト＋横断品質 10 項目（`UXQ-01〜10`）確定済。
  - **Phase 7（White-Box Falsification・完了）**: 8 ケース（`WB-01〜WB-08`）— `WB-02` により `UnifiedTemporalExpressionPicker.tsx` の `titleByRefId` 重複 `refId` 後勝ち上書き実不具合を検出し、Phase 6 正規差戻にて `eligibleAnchors` 基準へ根治・全件 Green 確認済。
- **最終検証・検収ステータス**: **検収済（Phase 9 全 4 ゲート通過・全 118 テストファイル / 1,886 テスト 100% 合格・横断 grep 0 件・Phase 10 全 44 行検収 Pass・Phase 11 統合完了）**

---

### 40. v2.5 3 層空間シェル基盤 ＋ Excel/draw.io 型マルチシート（12 種＋閉じられる専門ページタブ） ＋ 基礎 UI 11 カテゴリ ＆ `[UI/FOUNDATION-ONLY]`（`REQ-181〜188`）

- **詳細テスト設計書（Stage A Confirmation → Stage B Black-Box Falsification → Stage B-2 UX/UI 4 層＆55 行チェックリスト）**: [`docs/test-designs/v25-spatial-shell-multisheet-and-primitives.md`](./test-designs/v25-spatial-shell-multisheet-and-primitives.md)
- **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel.md`](./changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel.md)（`AC-01〜AC-17`・案 2 採用・L1 改定許可済） / [`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md`](./changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md)（`UXJ-01〜UXJ-10`・全 55 件影響インベントリ）
- **対象 SSOT（Phase 2 最終再監査 11/11 Pass・全 89 部品確定ロック）**: `00-common-contracts`, `D-37 Rev.1`, `D-33 Rev.18`, `D-34 Rev.7`, `U-17〜U-27 Rev.1`, `U-04 Rev.6`, `U-06 Rev.4`, `U-07 Rev.8`, `U-08 Rev.7`, `U-09 Rev.6`, `U-11 Rev.4`, `U-14 Rev.2`, `U-15 Rev.2`
- **テスト設計進捗**:
  - **Phase 4A（Confirmation テスト設計・完了）**: 62 ケース（`D37-C01〜C14`, `D33-C01〜C06`, `D34-C01〜C02`, `U17-C01〜C02`..`U27-C01〜C03`, `U04/06/07/08/09/11/14/15-C*`, `V25-C01〜C09`）— `AC-01〜AC-17` を 1 対 1 で全網羅、Missing Requirements 0 件。
  - **Phase 4B（Black-Box Falsification テスト設計・完了）**: 45 ケース（`D37-F01〜F12`, `D33-F01〜F05`, `U17-F01〜U27-F03`, `U04/06/07/14/15-F*`, `V25-F01〜F09`）— 11 項目エッジケース全数監査＋`security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃非回帰（`V25-F09`）＋外部コンテキスト除外原則明記＋Mutation Testing 14 主要欠陥ミュータント殺傷確認済。
  - **Phase 4C（UX/UI 検証テスト＆チェックリスト設計・完了）**: 4 層自動 UX/UI マトリクス（層 1: 19 部品×8 状態 `UXL1-01〜19` / 層 2: 移行対象全 25 親コンテナ `UXL2-01〜25` / 層 3: 全 10 UX ジャーニー `UXL3-01〜10` / 層 4: `[UI/FOUNDATION-ONLY]` 含む 10 種機械監査 `UXL4-01〜10`）＋ Phase 0C 全 55 行（新 11＋移行 25＋v2.6 台帳 17＋対象外 2）7 列構造化 1 対 1 検収チェックリスト＋横断品質 12 項目（`UXQ-01〜12`）＋対象テスト計 23 ファイル確定済。

---

### 41. v2.6 既知不具合 3 件修正・画面/PDF/テスト `BIZ UDPGothic` 統一・実ブラウザ視覚品質検証スイート全面拡充・README ギャラリー導線（`REQ-189〜REQ-193`）

- **詳細テスト設計書（Stage A Confirmation → Stage B Black-Box Falsification → Stage B-2 UX/UI 5 層＆56 行検収チェックリスト）**: [`docs/test-designs/v26-visual-verify-and-defect-remediation.md`](./test-designs/v26-visual-verify-and-defect-remediation.md)
- **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.6-visual-verify-and-defect-remediation.md`](./changes/CHANGE-v2.6-visual-verify-and-defect-remediation.md)（`AC-01〜AC-08`） / [`docs/changes/CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md`](./changes/CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md)（`UXJ-01〜UXJ-07`・全 56 件影響インベントリ・4 カテゴリ 28 実ブラウザシナリオ・7 大機械指標）
- **対象 SSOT（Phase 2 第 2 回再監査 11/11 Pass・全 91 部品確定ロック）**: `00-common-contracts`, `D-30 Rev.6`, `B-17 Rev.1`, `B-10 Rev.2`, `U-28 Rev.1`
- **テスト設計進捗**:
  - **Phase 4A（Confirmation テスト設計・完了）**: 26 ケース（`D30-V26-C01〜C07`, `B17-C01〜C05`, `B10-V26-C01〜C04`, `U28-C01〜C05`, `V26-INT-C01〜C05`）— 既存テスト分析・状態遷移表・`AC-01〜AC-08` トレーサビリティ確定・Missing Requirements 0 件。
  - **Phase 4B（Black-Box Falsification テスト設計・完了）**: 23 ケース（`D30-V26-F01〜F06`, `B17-F01〜F06`, `B10-V26-F01〜F04`, `U28-F01〜F04`, `V26-INT-F01〜F03`）— 11 項目エッジケース全数監査・外部コンテキスト除外境界明記・`__proto__`/SSRF/PII 0 出力/`security_spec.md` 非回帰・Mutation Testing 10 主要欠陥ミュータント殺傷確認済。
  - **Phase 4C（UX/UI 検証テスト＆チェックリスト設計・完了）**: 5 層自動 UX/UI マトリクス（層 1: `U-28` 8 状態 `UXL1-01` / 層 2: 対象全 5 親コンテナ実配線 `UXL2-01〜05` / 層 3: 全 7 UX ジャーニー `UXL3-01〜07` / 層 4: 8 種機械 `grep` 監査 `UXL4-01〜08` / 層 5: 100% 合成データ限定 Playwright 全 28 実ブラウザシナリオ `UXL5-01〜28`×7 大機械品質アサーション `M-01〜M-07`＋`@axe-core/playwright`＋`schemaVersion: 2` 公開ギャラリー仕様）＋ Phase 0C 全 56 行 1 対 1 検収チェックリスト＋横断品質 10 項目（`UXQ-01〜10`）＋対象テスト 9 ファイル確定済。
  - **Phase 7（White-Box Falsification・完了）**: 17 ケース（`WB-V26-01〜WB-V26-17`）— 初回 11 ケースに加え、実ブラウザ検証および実 PNG 全数目視検収の差戻ループを通じて、`StandaloneTopBar` 短縮ボタン `min-w-[44px]`・`createNewVault` `globalDataRef` 同期・`LandingPage`/`AppShell` 44px＆375px 横溢れ・WCAG コントラスト＆`nested-interactive`＆`label-content-name-mismatch`・`CanvasNodeCardAndOnNodeMenu` 外側 `max-w-full` 幅潰れ・`UiGlobalMessageDock` モバイル 19px 折り返し＆`AppShell` 非重複余白・`qualityMetrics.ts` 非ズーム依存 `offsetWidth` ノードカード潰れ検知をすべて検出・根治。
- **最終検証・検収ステータス**: **検収済（ローカル全 4 ゲート通過・全 134 テストファイル / 2,080 テスト 100% 合格・統合 `ShokoBan CI` commit `5ef7b6dbc9a787aeaf7f726de62e90a89033a13c` / Run `53278620928` 全 3 ジョブ `success`・Playwright 28/28 全 Pass・全視覚/A11y/仮名漏洩/通信エラー 0 違反・AI 実 PNG 目視確認 0 崩れ・Phase 10 全 56 行検収 Pass・Phase 11 原本仕様書統合完了）**

---

### 42. v2.7 全ポップアップ・メニュー・シート・ノード操作・モーダル実ブラウザ網羅検証（`M-08`）＆ 共通オーバーレイ表示構造根治（`REQ-194〜REQ-197`）

- **詳細テスト設計書**: [`docs/test-designs/v27-popup-sweep-and-overlay-remediation.md`](./test-designs/v27-popup-sweep-and-overlay-remediation.md)
- **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation.md`](./changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation.md)（`AC-01〜AC-08`） / [`docs/changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md`](./changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md)（5 領域 UX ジャーニー・全 56 件影響インベントリ・7 カテゴリ全 60 実ブラウザシナリオ・新設 `M-08` メトリクス）
- **対象 SSOT（Phase 2 再監査 11/11 Pass・全 91 部品確定ロック）**: `D-33 Rev.19`, `U-18 Rev.2`, `U-22 Rev.2`, `U-24 Rev.2`, `U-11 Rev.5`
- **テスト設計進捗**:
  - **Phase 4A（Confirmation テスト設計・完了）**: 28 ケース（`D33-V27-C01〜C08`, `U18-V27-C01〜C07`, `U22-V27-C01〜C04`, `U24-V27-C01〜C03`, `U11-V27-C01〜C03`, `V27-E2E-C01〜C03`）— 既存テスト分析・状態遷移表・`AC-01〜AC-08` トレーサビリティ確定・Missing Requirements 0 件。
  - **Phase 4B（Black-Box Falsification テスト設計・完了）**: 22 ケース（`D33-V27-F01〜F05`, `U18-V27-F01〜F05`, `U22-V27-F01〜F03`, `U24-V27-F01`, `U11-V27-F01〜F03`, `V27-E2E-F01〜F05`）— 11 項目エッジケース全数監査・外部コンテキスト除外境界明記・`M-08a〜e` 違反検知・`security_spec.md` 非回帰・Mutation Testing 10 主要欠陥ミュータント殺傷確認済。
  - **Phase 4C（UX/UI 検証テスト＆チェックリスト設計・完了）**: 5 層自動 UX/UI マトリクス（層 1: 純粋 UI 5 部品 `U-18`/`U-22`/`U-24`/`U-25`/`U-11`×8 状態 `UXL1-01〜05` / 層 2: 対象全親コンテナ・モーダレス・モーダル 100% 実配線 `UXL2-01〜10` / 層 3: 全 5 領域 UX ジャーニー `UXL3-01〜05` / 層 4: `[UI/PURE-COMPONENT]`・`[HARDCODE/Z-INDEX]`・`UiDrawerPanel` 必須 `layer` 全 6 箇所含む 8 種機械 `grep` 監査 `UXL4-01〜08` / 層 5: 100% 合成データ限定 Playwright 全 60 シナリオ［既存 28＋新規 32：`popup` 12 / `sheet` 5 / `node-overlay` 15］`UXL5-01〜60`×新設 **`M-08`（Popup/Overlay Visibility & Anti-Clipping Guard：`M-08a` 実在＆非潰れ `>= 80×40px`、`M-08b` 祖先 `overflow` 交差可視率 `>= 0.98`、`M-08c` ビューポート 4 辺収容、`M-08d` `elementFromPoint` 非遮蔽ヒットテスト、`M-08e` 閉鎖後消失＆残骸ゼロ＋ノードアクションバー ⇄ ズーム HUD 非重複）**＋7 カテゴリ 60 件統合 `schemaVersion: 2` 公開ギャラリー仕様）＋ Phase 0C 全 56 行 1 対 1 検収チェックリスト＋新規 32 シナリオ実 PNG 目視確認表＋横断品質 10 項目（`UXQ-01〜10`）＋対象テスト 10 ファイル確定済。



