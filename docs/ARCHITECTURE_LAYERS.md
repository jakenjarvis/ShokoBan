# アーキテクチャ層マッピング ＆ 意味的最小責務カタログ（SSOT）

本ドキュメントは、[`docs/norms/ENGINEERING_PRINCIPLES.md`](./norms/ENGINEERING_PRINCIPLES.md) における **「責務とは何か」** の定義および [`docs/RESPONSIBILITY_DESIGN.md`](./RESPONSIBILITY_DESIGN.md) に基づき、証拠番（ShokoBan）の全 91 責務部品（`A-01〜A-02`, `D-01〜D-37`, `B-01〜B-17`, `O-01〜O-07`, `U-01〜U-28`）を **意味的最小責務（Semantic Minimum Responsibility）** へ分割し、大枠 3 抽象層と内部サブ層へマッピングした正（SSOT）である。

> **共通型・エラー・ポート契約**: [`docs/interfaces/00-common-contracts.md`](./interfaces/00-common-contracts.md)

---

## 1. 責務の定義（本プロジェクトの設計基準）

> **責務とは：あるドメイン概念または技術的役割が、契約に基づいて完全に遂行すべき、意味的に一貫した仕事の集合である。**
> - 分割単位は「メソッド数」ではなく「**意味的責務の境界（同じドメイン上の意味・同じ契約・同じ変更理由・交換可能性）**」とする。
> - 「それ以上分割すると意味的完全性または契約の一貫性が失われる単位」を **意味的最小責務** とする。
> - すべての条件は **外部コンテキスト（Orchestrator が判定する事前条件）** と **内部不変条件（部品内部が検証・保証する条件）** へ二分する。

---

## 2. 3抽象層マッピング（大枠3抽象層＋各層内サブ層・依存方向規約）

本プロジェクトの 3 層は**大枠の抽象層**であり、**各抽象層の内部に複数のプロジェクト固有サブ層を設けることを認める**。すべてのプロジェクト層はいずれか 1 つの抽象層に所属し、抽象層間の依存は上位から下位への一方向のみ許可する。

```text
survival-arbiter (A-01〜A-02)
    └──▶ orchestrator (O-01〜O-07 / UI Containers & Hooks)
              ├──▶ pure-logic-boundary (Pure UI Components U-01〜U-16, U-28)
              │         ├──▶ pure-logic-boundary (UI Primitives Foundation U-17〜U-27)
              │         └──▶ pure-logic-boundary (Pure Domain Contracts D-01〜D-37)
              ├──▶ pure-logic-boundary (UI Primitives Foundation U-17〜U-27)
              └──▶ pure-logic-boundary (Boundary Adapters B-01〜B-17)
                        └──▶ pure-logic-boundary (Pure Domain & Policy D-01〜D-37)
```

| 抽象層（大枠） | 内部サブ層（目標ディレクトリ） | 責務種別 | 許可されるインポート先 | 禁止事項 |
| :--- | :--- | :--- | :--- | :--- |
| **`survival-arbiter`** | `src/main.tsx`, `src/App.tsx`, `server.ts`, `server/app.ts`, `api/index.ts` | エントリポイント・トップレベル例外捕捉・無ログ HTTP 生存境界 | `orchestrator`, `pure-logic-boundary` | ドメイン計算の直接記述、ログへの機密出力 |
| **`orchestrator`** | 調停サブ層：`src/orchestrators/*`（`O-01〜O-07`） / ライブ構成・スライスサブ層：`src/store/runtime/*`, `src/store/slices/*`（7ドメインスライス）, `src/store/vaultStore.tsx`（500行未満の薄い合成 Provider）, `src/store/vaultStateHelpers.ts` / UI コンテナ・Hook サブ層：`src/hooks/**`, `src/components/**`（`src/components/pure/**`・`src/components/primitives/**` 除く） | 判断責務（実行条件・順序・部品選択・ライブ `O-01〜O-07` 組成・UI コンテナ配線とイベント委譲・確認モーダル制御） | `pure-logic-boundary`（Domain / Pure UI Components / UI Primitives Foundation / ※Boundary は `src/orchestrators/*` と `src/store/runtime/*` のみ許可し、`src/components/**` からの直接インポートを禁止） | 暗号詳細・金銭計算・API プロトコル詳細の混入、モノリシック Store 再肥大化、`src/components/**` からの `src/adapters/*` 直接依存、正本カタログ・色・z-index の直書きハードコーディング（`REQ-155`）、**基礎 UI 部品外での生 `<button>`/`<input>`/`<select>`/`<textarea>`・手書きダイアログ/タブ/ポップオーバー（`[UI/FOUNDATION-ONLY]`・`REQ-181`）** |
| **`pure-logic-boundary`（Pure UI Components サブ層）** | `src/components/pure/*`（`U-01〜U-16, U-28`：`*.contract.ts` + `*.tsx`） | 複合ドメイン純粋 UI 描画責務（Props 入力・コールバック出力のみ・Store/Adapter/暗黙時刻/乱数依存ゼロ・単体テスト完結） | `pure-logic-boundary`（UI Primitives Foundation `U-17〜U-27`・Domain 型契約・正本定数・純粋ロジックのみ）、同一サブ層内純粋 UI 部品 | `src/store/*`・`src/orchestrators/*`・`src/adapters/*`・`src/hooks/*` の参照、`Date.now()` / 引数なし `new Date()` / `Math.random()`、`window.alert`/`confirm`/`open`、正本列挙・色コード・z-index・生基礎 HTML コントロール直書き（`[UI/FOUNDATION-ONLY]`） |
| **`pure-logic-boundary`（UI Primitives Foundation サブ層）** | `src/components/primitives/*`（`U-17〜U-27`：`*.contract.ts` + `*.tsx` + `index.ts`） | **アプリ全体の共通 UI 基礎部品層（11 カテゴリ）**。生 HTML コントロール（`<button>`/`<input>`/`<select>`/`<textarea>`）および ARIA モーダル/ドロワー/タブ/ポップオーバー/シートタブバー/メッセージドック/カード/SVG クリップテキストを唯一記述できる単一正本基礎層 | `pure-logic-boundary`（Domain 型契約・`WORKSPACE_LAYER_Z_INDEX` 等正本定数のみ）、同一 `primitives/` サブ層内基礎部品 | `src/components/pure/*`（複合 UI）への逆流参照、`src/store/*`・`src/orchestrators/*`・`src/adapters/*`・`src/hooks/*` 参照、`window.`/`document.`・暗黙時刻/乱数・生 HEX/rgba・生 z-index・`rounded-full`・`border-l-4` |
| **`pure-logic-boundary`（Boundary サブ層）** | `src/adapters/{crypto,storage,firebase,egov,ai,media,export,backup}/*`（`src/adapters/firebase/browserFirebaseSdkPort.ts`、`src/adapters/export/browserDownload.ts` を含む）, `src/workers/*`（旧 `src/adapters/*.ts` 実装ファイル4本は完全廃止） | 境界変換責務（外部 I/O・例外・プロトコルを型安全な `Result<T, DomainError>` へ変換） | `pure-logic-boundary`（Domain） | 上位層（`orchestrator` / UI）への依存、複数外部プロバイダの混在、`src/adapters/` 直下への新規実装ファイル配置 |
| **`pure-logic-boundary`（Domain サブ層）** | `src/domain/{common,ai,crypto,migration,identity,search,evidence,document,chat,finance,timeline,graph,privacy,legal,output,sync,backup,share,config,security}/*`（共通純粋 Base64 変換 `src/domain/common/base64.{contract.ts,ts}`・公式操作ヘルプ構造化 KB `src/domain/ai/shokobanHelpKnowledgeBase.ts` を含む）, `src/domain/contracts.ts`（型契約のみ・旧 `src/domain/*.ts` 実装ファイル13本は完全廃止）, `src/store/services/*` | ドメイン遂行責務（外部 I/O ゼロ・時計/乱数注入・完全な内部不変条件検証） | 同一サブ層内の契約・純粋部品のみ | `fetch` / DOM / IndexedDB / Firestore / 暗黙 `Date.now()`・引数なし `new Date()`・`Math.random()`、`src/domain/` 直下への実装ファイル配置 |

> **機械的検証**: 上記の層依存方向、純粋部品（Domain ＆ `src/components/pure/*` ＆ `src/components/primitives/*`）の I/O・Store/Adapter 依存・暗黙時刻・暗黙乱数禁止、`src/components/**` からの `src/adapters/*` 直接依存禁止（`REQ-156`）、**基礎 UI 部品外での生 HTML コントロール直書き禁止（`[UI/FOUNDATION-ONLY]`・`REQ-181`・段階移行許可リスト経由）**、ハードコーディング禁止（固定 HEX 色・非標準 z-index・重複カタログ定義・`REQ-155`）、禁止ブラウザ API（`window.alert`/`confirm`/`open`/`dangerouslySetInnerHTML`）、ゼロピル規律（`rounded-full`/`border-l-4`）、ユーザー向け UI および公式操作ヘルプ KB からの内部管理 ID・不適切語（「本体」）露出ゼロ（`REQ-117`）、旧二重構造ファイル廃止、およびライブ `O-01〜O-07` 接続＋`vaultStore.tsx` 肥大化抑止は、`scripts/check-architecture.mjs`（`npm run lint:arch` / `npm run lint` に組込）により機械的に自動検証される。

---

## 3. 全91意味的最小責務カタログ ＆ 個別IF定義書インデックス

### 3.1 生存調停層（`survival-arbiter`：2部品）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **A-01** | `ClientBootstrapAndErrorBoundary` | `src/app/clientBootstrap.contract.ts` | [`docs/interfaces/A01-client-bootstrap-error-boundary.md`](./interfaces/A01-client-bootstrap-error-boundary.md) |
| **A-02** | `ZeroLogHttpServerBoundary` | `server/zeroLogHttpServer.contract.ts` | [`docs/interfaces/A02-zero-log-http-server-boundary.md`](./interfaces/A02-zero-log-http-server-boundary.md) |

### 3.2 純粋ドメイン・ポリシー部品サブ層（`pure-logic-boundary` / Domain：37部品）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **D-01** | `CascadeAeadCipher` | `src/domain/crypto/cascadeAeadCipher.contract.ts` | [`docs/interfaces/D01-cascade-aead-cipher.md`](./interfaces/D01-cascade-aead-cipher.md) |
| **D-02** | `DualHashDigestEngine` | `src/domain/crypto/dualHashDigestEngine.contract.ts` | [`docs/interfaces/D02-dual-hash-digest-engine.md`](./interfaces/D02-dual-hash-digest-engine.md) |
| **D-03** | `KeyHierarchyEngine` | `src/domain/crypto/keyHierarchyEngine.contract.ts` | [`docs/interfaces/D03-key-hierarchy-engine.md`](./interfaces/D03-key-hierarchy-engine.md) |
| **D-04** | `CrossCaseMigrationPlanner` | `src/domain/migration/crossCaseMigrationPlanner.contract.ts` | [`docs/interfaces/D04-cross-case-migration-planner.md`](./interfaces/D04-cross-case-migration-planner.md) |
| **D-05** | `UnifiedIdAndBacklinkEngine` | `src/domain/identity/unifiedIdAndBacklinkEngine.contract.ts` | [`docs/interfaces/D05-unified-id-and-backlink-engine.md`](./interfaces/D05-unified-id-and-backlink-engine.md) |
| **D-06** | `VaultSearchIndexEngine` | `src/domain/search/vaultSearchIndexEngine.contract.ts` | [`docs/interfaces/D06-vault-search-index-engine.md`](./interfaces/D06-vault-search-index-engine.md) |
| **D-07** | `EvidenceIntegrityEngine` | `src/domain/evidence/evidenceIntegrityEngine.contract.ts` | [`docs/interfaces/D07-evidence-integrity-engine.md`](./interfaces/D07-evidence-integrity-engine.md) |
| **D-08** | `RedactionRecipeEngine` | `src/domain/evidence/redactionRecipeEngine.contract.ts` | [`docs/interfaces/D08-redaction-recipe-engine.md`](./interfaces/D08-redaction-recipe-engine.md) |
| **D-09** | `DocumentRevisionEngine` | `src/domain/document/documentRevisionEngine.contract.ts` | [`docs/interfaces/D09-document-revision-engine.md`](./interfaces/D09-document-revision-engine.md) |
| **D-10** | `MarkdownCanvasDiffEngine` | `src/domain/document/markdownCanvasDiffEngine.contract.ts` | [`docs/interfaces/D10-markdown-canvas-diff-engine.md`](./interfaces/D10-markdown-canvas-diff-engine.md) |
| **D-11** | `MultiChatDiffEngine` | `src/domain/chat/multiChatDiffEngine.contract.ts` | [`docs/interfaces/D11-multi-chat-diff-engine.md`](./interfaces/D11-multi-chat-diff-engine.md) |
| **D-12** | `ContractPaymentLedgerEngine` | `src/domain/finance/contractPaymentLedgerEngine.contract.ts` | [`docs/interfaces/D12-contract-payment-ledger-engine.md`](./interfaces/D12-contract-payment-ledger-engine.md) |
| **D-13** | `StatutoryClaimCalculator` | `src/domain/finance/statutoryClaimCalculator.contract.ts` | [`docs/interfaces/D13-statutory-claim-calculator.md`](./interfaces/D13-statutory-claim-calculator.md) |
| **D-14** | `MultiScaleTimelineEngine` | `src/domain/timeline/multiScaleTimelineEngine.contract.ts` | [`docs/interfaces/D14-multi-scale-timeline-engine.md`](./interfaces/D14-multi-scale-timeline-engine.md) |
| **D-15** | `ImmutableAuditTrailEngine` | `src/domain/timeline/immutableAuditTrailEngine.contract.ts` | [`docs/interfaces/D15-immutable-audit-trail-engine.md`](./interfaces/D15-immutable-audit-trail-engine.md) |
| **D-16** | `LegalDeadlineEngine` | `src/domain/timeline/legalDeadlineEngine.contract.ts` | [`docs/interfaces/D16-legal-deadline-engine.md`](./interfaces/D16-legal-deadline-engine.md) |
| **D-17** | `FactEvidenceGraphEngine` | `src/domain/graph/factEvidenceGraphEngine.contract.ts` | [`docs/interfaces/D17-fact-evidence-graph-engine.md`](./interfaces/D17-fact-evidence-graph-engine.md) |
| **D-18** | `OrgAndRelationChartEngine` | `src/domain/graph/orgAndRelationChartEngine.contract.ts` | [`docs/interfaces/D18-org-and-relation-chart-engine.md`](./interfaces/D18-org-and-relation-chart-engine.md) |
| **D-19** | `PseudonymMappingEngine` | `src/domain/privacy/pseudonymMappingEngine.contract.ts` | [`docs/interfaces/D19-pseudonym-mapping-engine.md`](./interfaces/D19-pseudonym-mapping-engine.md) |
| **D-20** | `LiveLeakGuardPolicy` | `src/domain/privacy/liveLeakGuardPolicy.contract.ts` | [`docs/interfaces/D20-live-leak-guard-policy.md`](./interfaces/D20-live-leak-guard-policy.md) |
| **D-21** | `EgovLawParser` | `src/domain/legal/egovLawParser.contract.ts` | [`docs/interfaces/D21-egov-law-parser.md`](./interfaces/D21-egov-law-parser.md) |
| **D-22** | `DisputeProcedureGuideEngine` | `src/domain/legal/disputeProcedureGuideEngine.contract.ts` | [`docs/interfaces/D22-dispute-procedure-guide-engine.md`](./interfaces/D22-dispute-procedure-guide-engine.md) |
| **D-23** | `ExhibitNumberingAndBriefEngine` | `src/domain/output/exhibitNumberingAndBriefEngine.contract.ts` | [`docs/interfaces/D23-exhibit-numbering-and-brief-engine.md`](./interfaces/D23-exhibit-numbering-and-brief-engine.md) |
| **D-24** | `CertifiedMailFormatter` | `src/domain/output/certifiedMailFormatter.contract.ts` | [`docs/interfaces/D24-certified-mail-formatter.md`](./interfaces/D24-certified-mail-formatter.md) |
| **D-25** | `MintsSubmissionPlanner` | `src/domain/output/mintsSubmissionPlanner.contract.ts` | [`docs/interfaces/D25-mints-submission-planner.md`](./interfaces/D25-mints-submission-planner.md) |
| **D-26** | `MultiCloudStorageRouter` | `src/domain/sync/multiCloudStorageRouter.contract.ts` | [`docs/interfaces/D26-multi-cloud-storage-router.md`](./interfaces/D26-multi-cloud-storage-router.md) |
| **D-27** | `SyncConflictResolver` | `src/domain/sync/syncConflictResolver.contract.ts` | [`docs/interfaces/D27-sync-conflict-resolver.md`](./interfaces/D27-sync-conflict-resolver.md) |
| **D-28** | `VaultBackupSerializer` | `src/domain/backup/vaultBackupSerializer.contract.ts` | [`docs/interfaces/D28-vault-backup-serializer.md`](./interfaces/D28-vault-backup-serializer.md) |
| **D-29** | `ScopedSharePolicyEngine` | `src/domain/share/scopedSharePolicyEngine.contract.ts` | [`docs/interfaces/D29-scoped-share-policy-engine.md`](./interfaces/D29-scoped-share-policy-engine.md) |
| **D-30** | `VaultConfigPolicy` | `src/domain/config/vaultConfigPolicy.contract.ts` | [`docs/interfaces/D30-vault-config-policy.md`](./interfaces/D30-vault-config-policy.md) |
| **D-31** | `RelayUrlSecurityPolicy` | `src/domain/security/relayUrlSecurityPolicy.contract.ts` | [`docs/interfaces/D31-relay-url-security-policy.md`](./interfaces/D31-relay-url-security-policy.md) |
| **D-32** | `PwaInstallPolicy` | `src/domain/config/pwaInstallPolicy.contract.ts` | [`docs/interfaces/D32-pwa-install-policy.md`](./interfaces/D32-pwa-install-policy.md) |
| **D-33** | `WorkspaceFlowAndWindowPolicy` | `src/domain/config/workspaceFlowAndWindowPolicy.contract.ts` | [`docs/interfaces/D33-workspace-flow-and-window-policy.md`](./interfaces/D33-workspace-flow-and-window-policy.md) |
| **D-34** | `NodeMultiPerspectiveLayoutEngine` | `src/domain/graph/nodeMultiPerspectiveLayoutEngine.contract.ts` | [`docs/interfaces/D34-node-multi-perspective-layout-engine.md`](./interfaces/D34-node-multi-perspective-layout-engine.md) |
| **D-35** | `AiConsultantToolEngine` | `src/domain/ai/aiConsultantToolEngine.contract.ts` | [`docs/interfaces/D35-ai-consultant-tool-engine.md`](./interfaces/D35-ai-consultant-tool-engine.md) |
| **D-36** | `SafeMarkdownDocumentEngine` | `src/domain/document/safeMarkdownDocumentEngine.contract.ts` | [`docs/interfaces/D36-safe-markdown-document-engine.md`](./interfaces/D36-safe-markdown-document-engine.md) |
| **D-37** | `WorkspaceSheetEngine` | `src/domain/graph/workspaceSheetEngine.contract.ts` | [`docs/interfaces/D37-workspace-sheet-engine.md`](./interfaces/D37-workspace-sheet-engine.md) |

### 3.3 境界防壁アダプタサブ層（`pure-logic-boundary` / Boundary：17部品）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **B-01** | `CryptoWorkerClient` | `src/adapters/crypto/cryptoWorkerClient.contract.ts` | [`docs/interfaces/B01-crypto-worker-client.md`](./interfaces/B01-crypto-worker-client.md) |
| **B-02** | `IndexedDbVaultStore` | `src/adapters/storage/indexedDbVaultStore.contract.ts` | [`docs/interfaces/B02-indexeddb-vault-store.md`](./interfaces/B02-indexeddb-vault-store.md) |
| **B-03** | `GoogleDriveClient` | `src/adapters/storage/googleDriveClient.contract.ts` | [`docs/interfaces/B03-google-drive-client.md`](./interfaces/B03-google-drive-client.md) |
| **B-04** | `DropboxClient` | `src/adapters/storage/dropboxClient.contract.ts` | [`docs/interfaces/B04-dropbox-client.md`](./interfaces/B04-dropbox-client.md) |
| **B-05** | `R2SigV4Client` | `src/adapters/storage/r2SigV4Client.contract.ts` | [`docs/interfaces/B05-r2-sigv4-client.md`](./interfaces/B05-r2-sigv4-client.md) |
| **B-06** | `FirebaseVaultGateway` | `src/adapters/firebase/firebaseVaultGateway.contract.ts` | [`docs/interfaces/B06-firebase-vault-gateway.md`](./interfaces/B06-firebase-vault-gateway.md) |
| **B-07** | `EgovLawApiClient` | `src/adapters/egov/egovLawApiClient.contract.ts` | [`docs/interfaces/B07-egov-law-api-client.md`](./interfaces/B07-egov-law-api-client.md) |
| **B-08** | `ByoAiClient` | `src/adapters/ai/byoAiClient.contract.ts` | [`docs/interfaces/B08-byo-ai-client.md`](./interfaces/B08-byo-ai-client.md) |
| **B-09** | `BrowserOcrAndPdfInspectAdapter` | `src/adapters/media/browserOcrAndPdfInspectAdapter.contract.ts` | [`docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md`](./interfaces/B09-browser-ocr-pdf-inspect-adapter.md) |
| **B-10** | `CourtPdfExportAdapter` | `src/adapters/export/courtPdfExportAdapter.contract.ts` | [`docs/interfaces/B10-court-pdf-export-adapter.md`](./interfaces/B10-court-pdf-export-adapter.md) |
| **B-11** | `PaymentExcelExportAdapter` | `src/adapters/export/paymentExcelExportAdapter.contract.ts` | [`docs/interfaces/B11-payment-excel-export-adapter.md`](./interfaces/B11-payment-excel-export-adapter.md) |
| **B-12** | `MintsZipExportAdapter` | `src/adapters/export/mintsZipExportAdapter.contract.ts` | [`docs/interfaces/B12-mints-zip-export-adapter.md`](./interfaces/B12-mints-zip-export-adapter.md) |
| **B-13** | `OfficePreviewAdapter` | `src/adapters/export/officePreviewAdapter.contract.ts` | [`docs/interfaces/B13-office-preview-adapter.md`](./interfaces/B13-office-preview-adapter.md) |
| **B-14** | `OfflineShareHtmlBuilder` | `src/adapters/export/offlineShareHtmlBuilder.contract.ts` | [`docs/interfaces/B14-offline-share-html-builder.md`](./interfaces/B14-offline-share-html-builder.md) |
| **B-15** | `ECertifiedMailDocxAdapter` | `src/adapters/export/eCertifiedMailDocxAdapter.contract.ts` | [`docs/interfaces/B15-e-certified-mail-docx-adapter.md`](./interfaces/B15-e-certified-mail-docx-adapter.md) |
| **B-16** | `VaultContainerCompatibilityCodec` | `src/adapters/backup/vaultContainerCompatibilityCodec.contract.ts` | [`docs/interfaces/B16-vault-container-compatibility-codec.md`](./interfaces/B16-vault-container-compatibility-codec.md) |
| **B-17** | `BrowserDisplayPreferenceStore` | `src/adapters/storage/browserDisplayPreferenceStore.contract.ts` | [`docs/interfaces/B17-browser-display-preference-store.md`](./interfaces/B17-browser-display-preference-store.md) |

### 3.4 調停オーケストレータサブ層（`orchestrator`：7部品）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **O-01** | `VaultSessionOrchestrator` | `src/orchestrators/vaultSessionOrchestrator.contract.ts` | [`docs/interfaces/O01-vault-session-orchestrator.md`](./interfaces/O01-vault-session-orchestrator.md) |
| **O-02** | `CaseWorkspaceOrchestrator` | `src/orchestrators/caseWorkspaceOrchestrator.contract.ts` | [`docs/interfaces/O02-case-workspace-orchestrator.md`](./interfaces/O02-case-workspace-orchestrator.md) |
| **O-03** | `SyncAndPreservationOrchestrator` | `src/orchestrators/syncAndPreservationOrchestrator.contract.ts` | [`docs/interfaces/O03-sync-and-preservation-orchestrator.md`](./interfaces/O03-sync-and-preservation-orchestrator.md) |
| **O-04** | `AiAndLegalGuidanceOrchestrator` | `src/orchestrators/aiAndLegalGuidanceOrchestrator.contract.ts` | [`docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md`](./interfaces/O04-ai-and-legal-guidance-orchestrator.md) |
| **O-05** | `WorkspaceUiFeedbackOrchestrator` | `src/orchestrators/workspaceUiFeedbackOrchestrator.contract.ts` | [`docs/interfaces/O05-workspace-ui-feedback-orchestrator.md`](./interfaces/O05-workspace-ui-feedback-orchestrator.md) |
| **O-06** | `SubmissionAndShareOrchestrator` | `src/orchestrators/submissionAndShareOrchestrator.contract.ts` | [`docs/interfaces/O06-submission-and-share-orchestrator.md`](./interfaces/O06-submission-and-share-orchestrator.md) |
| **O-07** | `CaseAnalysisAndLedgerOrchestrator` | `src/orchestrators/caseAnalysisAndLedgerOrchestrator.contract.ts` | [`docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md`](./interfaces/O07-case-analysis-and-ledger-orchestrator.md) |

### 3.5 純粋 UI 部品サブ層（`pure-logic-boundary` / UI Components：17部品）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **U-01** | `CreateWorkspaceModal` | `src/components/pure/createWorkspaceModal.contract.ts` | [`docs/interfaces/U01-create-workspace-modal.md`](./interfaces/U01-create-workspace-modal.md) |
| **U-02** | `EntityFullEditorForm` | `src/components/pure/entityFullEditorForm.contract.ts` | [`docs/interfaces/U02-entity-full-editor-form.md`](./interfaces/U02-entity-full-editor-form.md) |
| **U-03** | `GraphEdgeEditorForm` | `src/components/pure/graphEdgeEditorForm.contract.ts` | [`docs/interfaces/U03-graph-edge-editor-form.md`](./interfaces/U03-graph-edge-editor-form.md) |
| **U-04** | `CanvasNodeCardAndOnNodeMenu` | `src/components/pure/canvasNodeCardAndOnNodeMenu.contract.ts` | [`docs/interfaces/U04-canvas-node-card-and-on-node-menu.md`](./interfaces/U04-canvas-node-card-and-on-node-menu.md) |
| **U-05** | `MultiEdgeSvgLayer` | `src/components/pure/multiEdgeSvgLayer.contract.ts` | [`docs/interfaces/U05-multi-edge-svg-layer.md`](./interfaces/U05-multi-edge-svg-layer.md) |
| **U-06** | `CanvasDualFilterBar` | `src/components/pure/canvasDualFilterBar.contract.ts` | [`docs/interfaces/U06-canvas-dual-filter-bar.md`](./interfaces/U06-canvas-dual-filter-bar.md) |
| **U-07** | `TimelinePerspectiveView` | `src/components/pure/timelinePerspectiveView.contract.ts` | [`docs/interfaces/U07-timeline-perspective-view.md`](./interfaces/U07-timeline-perspective-view.md) |
| **U-08** | `ActorRelationPerspectiveView` | `src/components/pure/actorRelationPerspectiveView.contract.ts` | [`docs/interfaces/U08-actor-relation-perspective-view.md`](./interfaces/U08-actor-relation-perspective-view.md) |
| **U-09** | `ClaimsMatrixPerspectiveView` | `src/components/pure/claimsMatrixPerspectiveView.contract.ts` | [`docs/interfaces/U09-claims-matrix-perspective-view.md`](./interfaces/U09-claims-matrix-perspective-view.md) |
| **U-10** | `EgovCachedLawsPanel` | `src/components/pure/egovCachedLawsPanel.contract.ts` | [`docs/interfaces/U10-egov-cached-laws-panel.md`](./interfaces/U10-egov-cached-laws-panel.md) |
| **U-11** | `UnifiedModelessWindowFrame` | `src/components/pure/unifiedModelessWindowFrame.contract.ts` | [`docs/interfaces/U11-unified-modeless-window-frame.md`](./interfaces/U11-unified-modeless-window-frame.md) |
| **U-12** | `AiProposalBatchQueueView` | `src/components/pure/aiProposalBatchQueueView.contract.ts` | [`docs/interfaces/U12-ai-proposal-batch-queue-view.md`](./interfaces/U12-ai-proposal-batch-queue-view.md) |
| **U-13** | `AiComposerSettingsBar` | `src/components/pure/aiComposerSettingsBar.contract.ts` | [`docs/interfaces/U13-ai-composer-settings-bar.md`](./interfaces/U13-ai-composer-settings-bar.md) |
| **U-14** | `UnifiedInteractiveCanvasViewport` | `src/components/pure/unifiedInteractiveCanvasViewport.contract.ts` | [`docs/interfaces/U14-unified-interactive-canvas-viewport.md`](./interfaces/U14-unified-interactive-canvas-viewport.md) |
| **U-15** | `HumanFirstEntityTitle` | `src/components/pure/humanFirstEntityTitle.contract.ts` | [`docs/interfaces/U15-human-first-entity-title.md`](./interfaces/U15-human-first-entity-title.md) |
| **U-16** | `UnifiedTemporalExpressionPicker` | `src/components/pure/unifiedTemporalExpressionPicker.contract.ts` | [`docs/interfaces/U16-unified-temporal-expression-picker.md`](./interfaces/U16-unified-temporal-expression-picker.md) |
| **U-28** | `StandaloneTopBar` | `src/components/pure/standaloneTopBar.contract.ts` | [`docs/interfaces/U28-standalone-top-bar.md`](./interfaces/U28-standalone-top-bar.md) |

### 3.6 UI 基礎部品サブ層（`pure-logic-boundary` / UI Primitives Foundation：11部品・`REQ-181`）
| ID | 責務部品名 | 目標契約ファイル | 個別IF定義書（SSOT） |
| :--- | :--- | :--- | :--- |
| **U-17** | `UiButton` / `UiIconButton` | `src/components/primitives/uiButton.contract.ts` | [`docs/interfaces/U17-ui-button.md`](./interfaces/U17-ui-button.md) |
| **U-18** | `UiDropdownMenu` / `UiPopoverPanel` | `src/components/primitives/uiDropdownMenu.contract.ts` | [`docs/interfaces/U18-ui-dropdown-menu.md`](./interfaces/U18-ui-dropdown-menu.md) |
| **U-19** | `UiSegmentedTabs` | `src/components/primitives/uiSegmentedTabs.contract.ts` | [`docs/interfaces/U19-ui-segmented-tabs.md`](./interfaces/U19-ui-segmented-tabs.md) |
| **U-20** | `UiCommandBar` | `src/components/primitives/uiCommandBar.contract.ts` | [`docs/interfaces/U20-ui-command-bar.md`](./interfaces/U20-ui-command-bar.md) |
| **U-21** | `UiTextField` / `UiTextArea` / `UiSelect` / `UiToggle` | `src/components/primitives/uiFormControls.contract.ts` | [`docs/interfaces/U21-ui-form-controls.md`](./interfaces/U21-ui-form-controls.md) |
| **U-22** | `UiModalDialog` / `UiDrawerPanel` | `src/components/primitives/uiOverlayContainers.contract.ts` | [`docs/interfaces/U22-ui-overlay-containers.md`](./interfaces/U22-ui-overlay-containers.md) |
| **U-23** | `UiGlobalMessageDock` | `src/components/primitives/uiGlobalMessageDock.contract.ts` | [`docs/interfaces/U23-ui-global-message-dock.md`](./interfaces/U23-ui-global-message-dock.md) |
| **U-24** | `UiSheetTabBar` | `src/components/primitives/uiSheetTabBar.contract.ts` | [`docs/interfaces/U24-ui-sheet-tab-bar.md`](./interfaces/U24-ui-sheet-tab-bar.md) |
| **U-25** | `UiHelpPopover` / `UiEmptyState` / `UiNoticeBanner` | `src/components/primitives/uiFeedbackPrimitives.contract.ts` | [`docs/interfaces/U25-ui-feedback-primitives.md`](./interfaces/U25-ui-feedback-primitives.md) |
| **U-26** | `UiSurfaceCard` / `UiListRow` | `src/components/primitives/uiSurfaceCard.contract.ts` | [`docs/interfaces/U26-ui-surface-card.md`](./interfaces/U26-ui-surface-card.md) |
| **U-27** | `UiBadge` / `UiSvgClippedText` | `src/components/primitives/uiBadgeAndSvgText.contract.ts` | [`docs/interfaces/U27-ui-badge-and-svg-text.md`](./interfaces/U27-ui-badge-and-svg-text.md) |
