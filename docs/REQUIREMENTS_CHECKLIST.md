# 証拠番（ShokoBan）要件実装・実稼働監査チェックリスト（再抽出・厳格版）

> **上位正本（SSOT）**: [`docs/SPECIFICATION.md`](./SPECIFICATION.md)（最上位プロダクト・機能・UI 正本）／初期抽出元 [`docs/reference/implementation_plan.md`](./reference/implementation_plan.md)（全 300 行）
> **監査方針**:
> 1. 粗い大項目で複数の要件を丸めず、機能・暗号・同期・UI・出力・法務・アクセシビリティの個別要件へ細分化して全抽出した。
> 2. **「ドメイン部品単体や型定義が存在するだけ」「UI から未接続」「固定値スタブ」「日本語文字化け」「実データ未反映」はすべて未完了 `[ ]` と判定**し、実稼働 UI・ストア・アダプタ・サーバー・ルールまで一気通貫で成立しているもののみ `[x]` とした。
> 3. 今後の仕様追加・変更・改修は [`AGENTS.md`](../AGENTS.md) の **SDD＋TDD 10 独立フェーズ（Phase 0: 仕様策定 → Phase 1 → Phase 2［監査専用］⇄ Phase 3 → Phase 2 合格 → Phase 4 → Phase 5 → Phase 6 → Phase 7 → Phase 8 自動検証 → Phase 9 検収）** をフェーズ統合なしで順守して進める。

---

## 総合進捗サマリー（厳格再監査結果）

| カテゴリ | 項目数 | 完了 `[x]` | 未達・要修正 `[ ]` | 達成率 |
| :--- | :---: | :---: | :---: | :---: |
| **A. 運用モード・開発者コストゼロ・リレー基盤** | 8 | 8 | 0 | 100.0% |
| **B. 超高強度ゼロナレッジ E2EE・鍵階層・バックアップ** | 10 | 10 | 0 | 100.0% |
| **C. スコープ分離・双方向移設・マルチクラウド同期** | 16 | 16 | 0 | 100.0% |
| **D. 統一 ID・サブアンカー・仮名化・横断検索** | 6 | 6 | 0 | 100.0% |
| **E. 原本証跡・黒塗り・OCR・作成文書・Markdown Canvas・ゴミ箱** | 10 | 10 | 0 | 100.0% |
| **F. チャット差分・時系列・監査・期限・人物別・組織図・主張/ノード** | 29 | 29 | 0 | 100.0% |
| **G. 契約・取引・通帳検算・法定計算・Excel/PDF 出力** | 5 | 5 | 0 | 100.0% |
| **H. e-Gov 法令検索・事件類型ガイド・BYO-AI 7 大モード・対話型AI相談＆MCPツール** | 24 | 24 | 0 | 100.0% |
| **I. 提出 PDF 二層処理・mints ZIP・全国裁判所・書面/e内容証明・限定共有** | 13 | 13 | 0 | 100.0% |
| **J. UI/UX・デザインシステム・44px・進捗バー・PWA・ガイド・認証UX・横断管理・初期計画補完** | 59 | 59 | 0 | 100.0% |
| **K. 3 抽象層実稼働接続・Firestore 規則・ドキュメント・CI・品質検証** | 13 | 13 | 0 | 100.0% |
| **合計** | **193** | **193** | **0** | **100.0%** |

---

## A. 運用モード・開発者コストゼロ・リレー基盤（8 項目）

- [x] **REQ-001** Mode A（完全ローカル完結）：クラウド未接続・オフラインのみで全証跡保全・整理・検索・出力が動作（IndexedDB + PWA）
  - 根拠: `src/adapters/storage/indexedDbVaultStore.ts`, `src/store/vaultStore.tsx`, `vite.config.ts`
- [x] **REQ-002** Mode B（BYO クラウド直結・Firebase 不使用）：ユーザー自身の Google Drive / Dropbox / R2 に暗号化チャンクを端末間で自動双方向同期（push/pull）・競合解決
  - 根拠: `src/domain/sync/syncConflictResolver.ts` (`D-27`), `src/adapters/storage/b05R2SigV4Client.ts` (`B-05` `listObjects`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03`), `src/store/vaultStore.tsx`（`persistGlobalEncrypted` / `persistCaseEncrypted` での Mode B 暗号化チャンク自動 push、`runCloudEtagSyncCheck` での双方向 push/pull・リモート暗号化エンベロープ保持・非破壊競合解決を完全実装）
- [x] **REQ-003** Mode C-1（BYO Firebase）：ユーザー自身の `firebaseConfig` を設定画面から投入しリアルタイム同期へ切替可能
  - 根拠: `src/components/LibrarySettingsGuideView.tsx`, `src/adapters/firebaseAdapter.ts` (`switchToByoFirebase`), `src/store/vaultStore.tsx`（L4902–）
- [x] **REQ-004** Mode C-2（オーナー限定ホスト Firebase）：`/system/instanceConfig.ownerUid` による単一オーナーロック＆第三者ログイン時アクセス遮断＋Mode A/B/C-1 案内
  - 根拠: `firestore.rules`, `src/adapters/firebaseAdapter.ts` (`checkAndEnsureOwnerLock`), `src/components/VaultGateScreen.tsx`
- [x] **REQ-005** 完全クライアント側バイナリ処理＆サーバー無保持：全ファイル暗号化・PDF/ZIP/Excel 生成・解析をブラウザ内完結しサーバーへ原本・平文を送信しない
  - 根拠: `server/app.ts`, `src/adapters/crypto/cryptoWorkerClient.ts`, `src/adapters/export/*`
- [x] **REQ-006** 開発者 API キー第三者共有禁止（BYO-AI 原則）：開発者キー不使用・ブラウザ内蔵ルールベース既定・ユーザー自身のローカル LLM / クラウド AI キーのみ金庫内 E2EE 保存
  - 根拠: `src/components/LibrarySettingsGuideView.tsx`（L1393–1492）, `src/adapters/egovAiExportAdapter.ts`
- [x] **REQ-007** ゼロログ CORS リレー（`/api/ai/relay`）＋ SSRF / Origin / 4MiB 上限防御：ヘッダ・API キー・本文の非ログ出力、HTTPS 限定、プライベート IP 遮断、Origin 検証
  - 根拠: `server/app.ts`, `server/zeroLogHttpServerBoundary.ts`, `src/domain/security/relayUrlSecurityPolicy.ts`
- [x] **REQ-008** Vercel 等サーバーレス構成対応：`api/index.ts`＋`vercel.json` によるデプロイ構成
  - 根拠: `api/index.ts`, `vercel.json`

---

## B. 超高強度ゼロナレッジ E2EE・鍵階層・バックアップ（10 項目）

- [x] **REQ-009** Web Worker 隔離 Argon2id 鍵導出（既定 64MiB / 3 反復 / 1 並列・UI スレッド非ブロック）
  - 根拠: `src/adapters/crypto/cryptoWorker.ts`, `src/adapters/crypto/cryptoWorkerClient.ts`
- [x] **REQ-010** Argon2id パラメータ（メモリ・反復数）の環境に応じたユーザーカスタマイズ設定 UI
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30` 安全下限 32 MiB〜256 MiB / 3〜16 反復 / 1〜4 並列・3 プリセット＋カスタム検証), `src/orchestrators/vaultSessionOrchestrator.ts` (`O-01` `initializeNewVault`・`updateArgon2Parameters`), `src/store/vaultStore.tsx` (`createNewVault`・`updateVaultArgon2Params` MVK 再ラップ＆即時 Zeroize), `src/components/VaultGateScreen.tsx`（初回作成時プリセット＆カスタム設定 UI）, `src/components/LibrarySettingsGuideView.tsx`（解錠後セキュリティ設定での Argon2id 再設定・MVK 再ラップ UI）
- [x] **REQ-011** 3 層鍵階層（`MVK → GLK / CK / SK → データ単位独立 DEK`）＆高速パスフレーズ変更（MVK 再ラップのみ）
  - 根拠: `src/domain/keyHierarchy.ts`, `src/domain/crypto/keyHierarchyEngine.ts`, `src/store/vaultStore.tsx`（L1638–1691）
- [x] **REQ-012** HKDF-SHA-512 独立 2 鍵二重カスケード AEAD（`AES-256-GCM × XChaCha20-Poly1305`）＋パディング＋全コンテキスト結合 AAD
  - 根拠: `src/domain/cryptoPrimitives.ts`, `src/domain/crypto/cascadeAeadCipher.ts`
- [x] **REQ-013** 256bit 緊急リカバリーキー発行・検証・復旧フロー
  - 根拠: `src/components/VaultGateScreen.tsx`, `src/store/vaultStore.tsx`
- [x] **REQ-014** 即時 Zeroize（手動ロック・無操作自動ロックタイマー・バックグラウンド時鍵消去）
  - 根拠: `src/store/vaultStore.tsx`, `src/components/LibrarySettingsGuideView.tsx`（L1603–1622）
- [x] **REQ-015** 事案単位の暗号学的シュレッディング（Case Key 破棄による復元不能化）
  - 根拠: `src/store/vaultStore.tsx`, `src/components/LibrarySettingsGuideView.tsx`（L1661–1691）
- [x] **REQ-016** 全暗号化データの完全バックアップエクスポート＆新端末復元（原本バイナリ Blob 含む・`REQ-132` により `.shokoban-vault` 不透明バイナリ形式へ刷新済）
  - 根拠: `docs/DATA_FORMAT_SPEC.md`, `src/domain/backup/vaultBackupSerializer.ts` (`D-28 Rev.2`), `src/store/services/vaultBackupSerializer.ts` (`S-02 Rev.2`), `src/adapters/backup/vaultContainerCompatibilityCodec.ts` (`B-16`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03 Rev.2`), `src/store/slices/useSyncSlice.ts`
- [x] **REQ-132** 全アップロード原本バイナリ同梱・超高強度不透明バイナリ暗号化コンテナ（`.shokoban-vault`・独立データフォーマット SSOT `docs/DATA_FORMAT_SPEC.md` セマンティックバージョン `1.0.0`・外層二重カスケード AEAD＋64KiB パディング＋認証後 DEFLATE 解凍＋Base64 膨張ゼロ＋クラウド未キャッシュ原本補完＆欠損明示・**全バージョン読み書き互換維持層**・旧 `.shokoban-vault.json` v1/v2 廃止・フォーマット版＆同梱内訳の事前可視化）
  - 根拠: `docs/DATA_FORMAT_SPEC.md` (`1.0.0`), `src/domain/backup/vaultBackupSerializer.ts` (`D-28 Rev.2`), `src/store/services/vaultBackupSerializer.ts` (`S-02 Rev.2`), `src/adapters/backup/vaultContainerCompatibilityCodec.ts` (`B-16 Rev.1` 全バージョン双方向読み書き互換維持層・152B外層AAD・Authenticate-then-Decompress・finally Zeroize), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03 Rev.2`), `src/store/slices/useSyncSlice.ts`, `src/components/LibrarySettingsGuideView.tsx`, `src/components/VaultGateScreen.tsx`, `src/components/BuiltInUserGuide.tsx`（旧 `.shokoban-vault.json` 完全廃止・Phase 9 検収済）
- [x] **REQ-138** 解錠後「同期・バックアップ」画面からの `.shokoban-vault` 暗号化バックアップ上書き復元 UI ＆ 認証先行・原子クリーン置換（Authenticate-then-Purge-then-Write：全認証成功後のみ旧データ消去、認証失敗時は既存データ無傷保証）
  - 根拠: `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03 Rev.3` Authenticate-then-Purge-then-Write 3段置換), `src/store/slices/useSyncSlice.ts` (`importFullEncryptedBackup` 認証後全消去→復元書込), `src/components/LibrarySettingsGuideView.tsx`（「同期・バックアップ」画面上書き復元パネル＆「完全に上書き」注意書き＆確認モーダル）, `src/store/__tests__/v18CryptoAndStorageIntegration.test.ts`（IT-02 認証失敗非破壊＋正復元クリーン置換検証・Phase 9 検収済）

---

## C. スコープ分離・双方向移設・マルチクラウド同期（16 項目）

- [x] **REQ-017** 全事案共通マスタ（GLK 暗号）管理：人物・組織（`ACT`）、基礎証跡（`E`）、基礎文書（`DOC`）、書面テンプレート＆AI 指示集（`TPL`）、保存法令（`LAW`）、共通仮名辞書、クラウド/BYO-AI 設定の GLK 保管
  - 根拠: `src/components/LibrarySettingsGuideView.tsx`（L1059–1567）, `src/store/vaultStore.tsx`
- [x] **REQ-018** 人物・組織（`ACT`）の事案別プロファイル上書き（仮名・役割の事案単位オーバーライド）
  - 根拠: `src/store/vaultStore.tsx` (`setActorCaseOverride`), `src/components/TimelinePersonOrgView.tsx`（人物一覧・人物別ドシエ・組織図/人物関連図ノード＆エッジすべてに事案別仮名・役割上書きを統一適用）
- [x] **REQ-019** 証跡（`E`）・作成文書（`DOC`）・人物（`ACT`）・法令（`LAW`）の 2 フェーズ双方向移設（`GLK ⇄ CK` / `CK_A ⇄ CK_B`）＆他事案参照ガード（独立コピー自動切替）
  - 根拠: `src/store/vaultStore.tsx`（L3071–3498, L3776–3849）, `src/components/LibrarySettingsGuideView.tsx`
- [x] **REQ-020** 非人物 PII 仮名辞書（住所・電話番号・口座番号等）の項目単位双方向移設（`GLK ⇄ CK`）
  - 根拠: `src/domain/privacy/pseudonymMappingEngine.ts` (`D-19` `applyRuleScopeMigration`), `src/domain/migration/crossCaseMigrationPlanner.ts` (`D-04` 他事案参照ガード), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02` `migratePseudonymRule`), `src/store/vaultStore.tsx` (`migratePseudonymRuleBidirectional`), `src/components/LibrarySettingsGuideView.tsx`（移動/独立コピーの `GLK ⇄ CK` 双方向移設 UI 接続済）
- [x] **REQ-021** 共通テンプレート ⇄ 事案作成文書の双方向変換（テンプレートから新規文書生成＋事案文書 `DOC-` を共通テンプレートへ雛形化）
  - 根拠: `src/domain/document/documentRevisionEngine.ts` (`D-09` `buildDocumentFromTemplate`・`buildTemplateFromDocument`), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02`), `src/store/vaultStore.tsx` (`createDocumentFromGlobalTemplate`・`convertWorkingDocToGlobalTemplate`), `src/components/LibrarySettingsGuideView.tsx`, `src/components/EvidenceWorkspaceView.tsx`（仮名化適用トグル・残存 PII 警告・出典 `sourceDocumentId`/`sourceVersion` 表示まで双方向接続済）
- [x] **REQ-022** マルチクラウドプロバイダ連携（Google Drive `drive.file` / Dropbox App Folder PKCE / Cloudflare R2・S3 SigV4 / IndexedDB）
  - 根拠: `src/adapters/storage/b03GoogleDriveClient.ts`, `b04DropboxClient.ts`, `b05R2SigV4Client.ts`, `indexedDbVaultStore.ts`
- [x] **REQ-023** 各クラウドプロバイダの実残量取得・動的表示（Google Drive / Dropbox `get_space_usage` / R2 / IndexedDB `storage.estimate`）＆残量不足時の自動フェイルオーバー
  - 根拠: `src/domain/sync/multiCloudStorageRouter.ts` (`D-26`), `src/adapters/storage/b05R2SigV4Client.ts` (`B-05` `listObjects`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03`), `src/store/vaultStore.tsx` (`refreshProviderQuotas` による Drive / Dropbox / R2 実測合算 / IndexedDB `storage.estimate` 動的取得・固定値スタブ廃止), `src/components/LibrarySettingsGuideView.tsx`, `src/components/AppShell.tsx`（左サイドバー残量表示・自動フェイルオーバー接続済）
- [x] **REQ-024** 事案単位の「既定クラウド保存先のみ任意上書き」設定
  - 根拠: `src/store/contracts.ts` (`CaseRecord.preferredStorageProvider`), `src/domain/sync/multiCloudStorageRouter.ts` (`D-26` `casePreferredProvider`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03`), `src/store/vaultStore.tsx` (`setCasePreferredStorageProvider`), `src/components/EvidenceWorkspaceView.tsx`（事案別クラウド保存先上書きセレクタ接続済）
- [x] **REQ-025** クラウド間の暗号化バイナリ一括移行（ローカル再暗号化不要・リファレンス更新）
  - 根拠: `src/store/vaultStore.tsx`（L5311–5449）, `src/components/LibrarySettingsGuideView.tsx`
- [x] **REQ-026** 孤立 Blob（Orphan）の Dry-run 検出＆確認付き安全削除
  - 根拠: `src/components/LibrarySettingsGuideView.tsx`（L965–1020）, `src/store/vaultStore.tsx`
- [x] **REQ-027** オフライン自動キューイング＆回線復旧時の自動再送・進捗可視化
  - 根拠: `src/domain/sync/syncConflictResolver.ts` (`D-27` `coalesceOfflineQueueEntry`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03` `flushOfflineQueue`), `src/store/vaultStore.tsx`（IndexedDB 永続 `offlineSyncQueue`・`online`/`offline` イベント自動再送・`runTrackedTask` 進捗連動）, `src/components/AppShell.tsx`, `src/components/LibrarySettingsGuideView.tsx`
- [x] **REQ-028** 同期競合時の非破壊保全（双方保持）＆ローカル維持 / リモート採用の完全解決
  - 根拠: `src/domain/sync/syncConflictResolver.ts` (`D-27` `planConflictResolution`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03` `resolvePendingConflict`), `src/store/vaultStore.tsx`（Mode B / Mode C 双方でリモート暗号化エンベロープを非破壊保全し、`keep-local` / `adopt-remote` 時のローカル退避と解決適用を完全実装）
- [x] **REQ-133** ワークスペースの完全コピー（ディープコピー）機能（独立新 `caseId`＋新 `CK` 発行・全アップロード原本ファイルの復号→ハッシュ検証→新鍵/新 AAD 再暗号化複製・即時 Zeroize・全エンティティ引き継ぎ＆共有リンク安全リセット・容量増加＆全複製注意書き必須表示・3 導線 UI＋進捗表示・シャローコピーは恒久見送り）
  - 根拠: `src/domain/migration/crossCaseMigrationPlanner.ts` (`D-04 Rev.3` `planWorkspaceDeepCopy`), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02 Rev.3` `deepCopyCaseWorkspace` 二重ハッシュ検証・ロールバック・Zeroize), `src/store/slices/useWorkspaceSlice.ts` (`deepCopyCaseWorkspace`＋`runTrackedTask`), `src/components/WorkspaceDeepCopyModal.tsx`（容量増加必須注意書き・ファイル件数/MB事前表示・オプション）, `src/components/AppShell.tsx`（①左サイドバー切替＋②上部ヘッダーメニュー導線）, `src/components/LibrarySettingsGuideView.tsx`（③ワークスペース設定導線・全3導線完備・Phase 9 検収済）
- [x] **REQ-137** ワークスペース完全コピーの暗号認証（AAD）整合修正（原本証跡・Office 作成文書双方の復号／ハッシュ監査／チェックアウト完全動作）・ゴミ箱除外時のグラフノード／エッジ連動除外・コピー直後の連続操作整合・Office 文書容量の事前可視化反映・事案別 AI 指示の重複領域一本化
  - 根拠: `src/domain/migration/crossCaseMigrationPlanner.ts` (`D-04 Rev.4` `resolveBlobAadSpec` / `filterGraphForWorkspaceDeepCopy`), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02 Rev.4` `step.sourceAad`/`targetAad` 直接消費・旧 `'blob'` 全廃), `src/store/slices/useWorkspaceSlice.ts`（正規AAD再暗号化・実 `officeFileHash`/`officeFileSizeBytes` 連携・ゴミ箱グラフ剪定・`headerRef`/`casesRef` 即時同期）, `src/store/services/vaultBackupSerializer.ts` (`S-02`), `src/components/WorkspaceDeepCopyModal.tsx`（Office 容量合算事前表示・Phase 9 検収済）
- [x] **REQ-139** Mode B（Drive / Dropbox / R2）＆ Mode C（Firebase）間の `GLK` 暗号化鍵ヘッダ（`chunkId: 'vault-config'`, `chunkType: 'vault-config'`・`firestore.rules` 非緩和）自動同期 ＆ 既存端末間での新規／複製事案自動復号・シュレッディング伝播・他端末パスフレーズ変更検知時の安全ロック＆再解錠案内（初回新規端末導入は `.shokoban-vault` 復元／初期設定前提）
  - 根拠: `src/domain/sync/syncConflictResolver.ts` (`D-27 Rev.2` `VAULT_CONFIG_CHUNK_ID` / `planVaultKeyHeaderMerge`), `src/store/services/vaultKeyLifecycleService.ts` (`S-04` `headerRevision`/`kdfGeneration`/`shreddedCaseIds`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03 Rev.3`), `src/store/slices/useSyncSlice.ts`・`useSessionSlice.ts`・`useWorkspaceSlice.ts`（全6トリガ自動push・オフラインキュー・Mode B/C 自動pull/マージ・Tombstone-Wins・パスフレーズ変更時自動ロック＆Zeroize＆再解錠案内・`firestore.rules` 無変更・Phase 9 検収済）
- [x] **REQ-143** 新規ワークスペース作成＆完全コピーの暗号ラップ不具合修正（鍵ラップ `blockSize >= 256` 統一・既存復号互換維持）・作成/複製失敗時のモーダル内エラー明示・モーダルサイズおよび `.pb-safe` 下部余白崩れ修正
  - 根拠: `src/domain/crypto/cascadeAeadCipher.ts` (`D-01`), `src/domain/crypto/keyHierarchyEngine.ts` (`D-03`), `src/components/pure/CreateWorkspaceModal.tsx` (`U-01`), `src/components/AppShell.tsx`, `src/index.css` (`@layer utilities`), `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）

---

## D. 統一 ID・サブアンカー・仮名化・横断検索（6 項目）

- [x] **REQ-029** 全 10 種エンティティ統一 ID 体系（`CASE`/`E`/`DOC`/`EVT`/`MSG`/`AGR`/`TX`/`ACT`/`CLM`/`DDL`/`LAW`）と `[ID]` 双方向バックリンク
  - 根拠: `src/domain/identity/unifiedIdAndBacklinkEngine.ts` (`D-05`), `src/store/contracts.ts` (`CaseRecord.claims`), `src/components/EvidenceWorkspaceView.tsx`（実 `claims` 参照へ切替）, `src/components/NodeGraphView.tsx`（`D-05.allocateNextId` 統一・`CLAIM-1` 廃止）
- [x] **REQ-030** サブアンカー仕様（`#pN`, `@mm:ss-mm:ss`, `#rowN`, `#clauseN`, `vN`, `#artN-pM`, `#heading`）の正確生成＆参照解決
  - 根拠: `src/domain/identity/unifiedIdAndBacklinkEngine.ts` (`D-05` `formatReference`・`parseReference` により `vN` の `#` なし形式を含む全 7 種サブアンカーを厳密検証・正規化), `src/components/EvidenceWorkspaceView.tsx`（`D-05` 検証連動・音声再生開始/終了時刻取得による `@mm:ss-mm:ss` 自動生成・PDF 現在頁 `#pN`・通帳行 `#rowN`・条項 `#clauseN` 補助ボタン実装済）, `src/components/AiAndLawView.tsx`（`#artN-pM` ピッカー）
- [x] **REQ-031** ライブ仮名化モードのワンクリック切替（全画面一括マスク・実名/仮名対応表・画面共有プレゼン対応）
  - 根拠: `src/components/AppShell.tsx`, `src/components/OutputAndShareView.tsx`, `src/domain/pseudonymEngine.ts`
- [x] **REQ-032** 5 大実名漏洩ガード（①タブタイトル中立固定、②進捗・エラー文言マスク、③未黒塗りサムネイル保護、④URL 実名非含有、⑤残存 PII 警告）
  - 根拠: `src/components/AppShell.tsx`, `src/components/EvidenceWorkspaceView.tsx`, `src/domain/privacy/liveLeakGuardPolicy.ts`
- [x] **REQ-033** 収集時の立場ニュートラル（原告/被告を固定せず事実ベース保全、提出時のみ立場切替）
  - 根拠: `src/store/contracts.ts`, `src/components/OutputAndShareView.tsx`
- [x] **REQ-034** `Cmd/Ctrl+K` 横断検索（全エンティティ対象＋検索結果クリックで該当アイテムへ直接フォーカス遷移）
  - 根拠: `src/domain/search/vaultSearchIndexEngine.ts` (`D-06` 全 10 種 `E`/`DOC`/`MSG`/`AGR`/`TX`/`EVT`/`CLM`/`ACT`/`LAW`/`DDL` 索引・`resolveFocusRoute`), `src/components/AppShell.tsx` (`Cmd/Ctrl+K` 検索モーダル), `src/App.tsx` (`focusRequest` 伝播), `src/components/EvidenceWorkspaceView.tsx`・`TimelinePersonOrgView.tsx`・`PaymentsLedgerView.tsx`・`NodeGraphView.tsx`・`AiAndLawView.tsx`（タブ・サブタブ自動切替＆該当レコード直接選択・スクロールフォーカス遷移を完全実装）

---

## E. 原本証跡・黒塗り・OCR・作成文書・Markdown Canvas・ゴミ箱（10 項目）

- [x] **REQ-035** 原本不変（1 バイト非改変）＆登録時 SHA-256 / SHA-512 二重ハッシュ自動算出・保全
  - 根拠: `src/store/vaultStore.tsx`, `src/adapters/crypto/cryptoWorkerClient.ts`, `src/domain/evidenceIntegrity.ts`
- [x] **REQ-036** 原本完全性一括監査（全原本復号・ハッシュ再検証）＆最終再検証日時（`lastVerifiedAtIso`）の原本レコード永続化
  - 根拠: `src/store/contracts.ts` (`EvidenceRecord.lastVerifiedAtIso`), `src/orchestrators/syncAndPreservationOrchestrator.ts` (`O-03`), `src/store/vaultStore.tsx` (`runIntegrityAudit`), `src/components/OutputAndShareView.tsx`（検証成功原本へ `lastVerifiedAtIso` を永続化し、証拠説明書へ実検証日時を出力）
- [x] **REQ-037** 非破壊加工レシピ（黒塗り矩形＋個別理由・根拠法令・赤枠・矢印・注釈・A3 結合/A4 分割/スクショ連結指定）の保存
  - 根拠: `src/components/EvidenceWorkspaceView.tsx`, `src/store/contracts.ts`（実 PDF/ZIP 出力への反映未達は `REQ-070`〜`REQ-073` で追跡）
- [x] **REQ-038** 画像・PDF 両方に対応したビジュアル黒塗り/赤枠ドラッグエディタ（PDF ページ切替・座標指定・プレビュー）
  - 根拠: `src/adapters/media/browserLocalOcrRunner.ts` (`browserPdfPageRendererPort` via `pdfjs-dist`), `src/adapters/media/browserOcrAndPdfInspectAdapter.ts` (`B-09` `renderPdfPagePreview`), `src/components/EvidenceWorkspaceView.tsx`（PDF 頁切替 `◀ 前頁 / p.N/M / 次頁 ▶`・ラスタライズ PNG 上での画像共通ポインタドラッグ黒塗り/赤枠座標配置＆オーバーレイプレビューを完全実装）
- [x] **REQ-039** ブラウザ内ローカル OCR の実稼働（一般ブラウザ対応の画像文字認識＋FlateDecode 圧縮含む実務 PDF テキスト抽出）
  - 根拠: `src/adapters/media/browserLocalOcrRunner.ts` (`browserPdfTextExtractorPort` via `pdfjs-dist` による FlateDecode・日本語 CMap 抽出、`browserLocalImageOcrPort` via `tesseract.js`＋`TextDetector` フォールバック), `src/adapters/media/browserOcrAndPdfInspectAdapter.ts` (`B-09` `extractOcrText` スキャン PDF 2 段階フォールバック＆単調増加進捗報告)
- [x] **REQ-040** 2 画面並列 OCR ＆ 音声/PDF/通帳サブアンカー確認エディタ（左：原本/音声区間・PDF ページ・通帳行の視覚選択／右：ローカル OCR と BYO-AI OCR の切替実行＋全文修正）
  - 根拠: `src/adapters/ai/b08ByoAiClient.ts` (`B-08` マルチモーダル `inlineImage` 対応), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04` `runByoAiOcr` 仮名化往復復元＆未黒塗り画像警告), `src/components/EvidenceWorkspaceView.tsx`（左ペイン原本/PDF 頁/音声区間キャプチャ・右ペインローカル OCR ＆ BYO-AI OCR［テキストのみ/画像＋テキスト/画像のみ・黒塗り焼込画像送信・クラウド送信前確認モーダル］＋全文編集・暗号化保存を完全実装）
- [x] **REQ-041** 作成文書（`DOC-`）の原本分離＆自動版管理（`v1, v2...`）・版間差分表示・旧版復元
  - 根拠: `src/components/EvidenceWorkspaceView.tsx`, `src/domain/document/documentRevisionEngine.ts`
- [x] **REQ-042** Google Canvas 風 2 ペイン Markdown AI 協働エディタ（左：全文エディタ／右：マルチターン AI 対話履歴・追加緑 `#059669` ＆ 削除赤 `#DC2626` ビジュアル差分・ブロック単位採用/却下・クラウド AI 送信前確認＆進捗バー連動）
  - 根拠: `src/domain/document/markdownCanvasDiffEngine.ts` (`D-10` `computeHunks`・`buildVisualDiffLines` 判別共用体), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04` `proposeCanvasDiffWithAi` 3 要素一括仮名化＆不変対話履歴追記), `src/components/EvidenceWorkspaceView.tsx`（2 ペイン構成・マルチターン対話履歴ペイン・削除赤 `#DC2626` ＆ 追加緑 `#059669` ビジュアル差分・ハンク単位採用/却下・外部クラウド送信前確認モーダル＆進捗バー連動を完全実装）
- [x] **REQ-043** Office 文書（Word / Excel / PowerPoint）の E2EE 保管・簡易プレビュー（mammoth / SheetJS）・チェックアウト＆再暗号化チェックイン
  - 根拠: `src/adapters/export/officePreviewAdapter.ts`, `src/components/EvidenceWorkspaceView.tsx`, `src/store/vaultStore.tsx`（L2491–2751）
- [x] **REQ-044** ゴミ箱（ソフトデリート一覧・復元・個別完全消去）の全主要エンティティ対応
  - 根拠: `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02` `listTrashItems`・`transitionEntityTrashState`), `src/store/contracts.ts`（主要 9 エンティティ `softDeleted`/`softDeletedAtIso` 統一）, `src/store/vaultStore.tsx`（`listCaseTrashItems`・`softDeleteEntity`・`restoreEntity`・`permanentlyDeleteEntity`）, `src/components/EvidenceWorkspaceView.tsx`（`E`/`DOC`/`EVT`/`ACT`/`AGR`/`TX`/`CLM`/`DDL`/`LAW` 全 9 種の一覧・種別フィルタ・復元・確認モーダル付個別完全消去 UI を完全実装）

---

## F. チャット差分・時系列・監査・期限・人物別・組織図・主張/ノード（24 項目）

- [x] **REQ-045** 7 大チャット形式（LINE / SMS / Google Chat / Slack / Discord / Email / 汎用 CSV・テキスト）パーサーの実稼働＆同秒連投保護
  - 根拠: `src/domain/chat/multiChatDiffEngine.ts` (`D-11`), `src/store/vaultStore.tsx` (`importChatLog` へ `D-11`＋`D-05` 接続・`aliasSuggestions` 返却), `src/components/EvidenceWorkspaceView.tsx`（`generic-csv` 対応・秒精度/同秒連番表示・名寄せ候補提示）
- [x] **REQ-046** チャット増分再アップロード時の重複スキップ・改変検知（`edited`）・削除/欠落検知（`missing-in-latest`）
  - 根拠: `src/domain/chat/multiChatDiffEngine.ts` (`D-11`), `src/store/vaultStore.tsx`, `src/components/EvidenceWorkspaceView.tsx`（`aliasSuggestions` による自動 `ACT-` 名寄せ提案も接続済）
- [x] **REQ-047** 多粒度時間軸・期間バー（秒/分/日/月/年/不明・単発点/期間バー・`~YYYY-MM`・`durationText`）の登録＆自動計算
  - 根拠: `src/domain/timelineDuration.ts`, `src/components/TimelinePersonOrgView.tsx`
- [x] **REQ-048** 出来事（`EVT`）の編集差分監査履歴（`auditHistory[]` — 変更前後スナップショット・理由・日時）記録＆閲覧
  - 根拠: `src/store/vaultStore.tsx`, `src/components/TimelinePersonOrgView.tsx`
- [x] **REQ-049** 時期不明（`unknown`）出来事の A〜B 間 LexoRank 挿入・順序反映＆前後既知日時からの推定レンジ自動算出表示
  - 根拠: `src/domain/timeline/multiScaleTimelineEngine.ts` (`D-14` `projectUnifiedTimelineWithRanges`・5段階アンカー拘束・逆転フォールバック), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07`), `src/store/vaultStore.tsx` (`addTimelineEvent`), `src/components/TimelinePersonOrgView.tsx`
- [x] **REQ-050** 統合時系列ビューへの全時系列エンティティ統合（`EVT` / `MSG` 秒精度 / `AGR` / `TX` 実績＆予定 / `DDL` / `REL` 役職・所属期間変遷）
  - 根拠: `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07` 全6種統合投影), `src/domain/timeline/multiScaleTimelineEngine.ts` (`D-14`), `src/components/TimelinePersonOrgView.tsx`（`EVT`/`MSG`秒精度/`AGR`/`TX`予定＋実績/`DDL`/`REL`4パターン統合表示）
- [x] **REQ-051** 消滅時効・除斥期間・控訴/異議申立・契約解除期限の自動計算＆アラート（`DDL-`）
  - 根拠: `src/domain/timelineDuration.ts`, `src/components/TimelinePersonOrgView.tsx`
- [x] **REQ-052** 人物・組織別ビュー（`ACT` 単位での関連 `EVT`/`MSG`/`E`/`AGR`/`TX`/`DOC` 集約・発言/証跡一覧）
  - 根拠: `src/domain/graph/orgAndRelationChartEngine.ts` (`D-18` `aggregateActorDossier`), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07` `buildActorDossier`), `src/components/TimelinePersonOrgView.tsx`（`EVT`/`MSG`/`E`/`AGR`/`TX`/`DOC`/`CLM` 横断集約＆一覧表示）
- [x] **REQ-053** 組織図・人物関連図エディタ（階層型ツリー ⇄ ネットワーク型相関図のレイアウト実切替・役職期間変遷・事案別仮名上書き適用）
  - 根拠: `src/domain/graph/orgAndRelationChartEngine.ts` (`D-18` `computeChartLayout` 階層トップダウン配置 ⇄ 円周ネットワーク配置・期間 3 パターン整形・`generateChartSvgMarkup`), `src/components/TimelinePersonOrgView.tsx`（`resolvedActorMap` による事案別仮名・役割上書き全面適用、SVG 座標ベース実レイアウト切替・セマンティックボタン操作・役職期間変遷表示を完全実装）
- [x] **REQ-054** 組織図・人物関連図の 4 形式出力（PNG / SVG / PDF / Mermaid）＆日本語 PDF 正常描画
  - 根拠: `src/domain/graph/orgAndRelationChartEngine.ts` (`D-18` `generateChartSvgMarkup`・`generateChartExports`), `src/adapters/export/courtPdfExportAdapter.ts` (`B-10` `generateChartPdf` 3段階描画・複数頁日本語対応), `src/components/TimelinePersonOrgView.tsx`（PNG / SVG / 日本語 PDF / Mermaid の4形式出力ボタンと `browserTextSheetRasterizerPort` 連携を完全実装）
- [x] **REQ-055** 主張・争点（`CLM-001`）実体管理・相手方主張に対する認否一覧（認・否・不知）・基準日管理
  - 根拠: `src/domain/graph/factEvidenceGraphEngine.ts` (`D-17` `validateClaimRecord`・`summarizeClaimsAndAdmissions`), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07` `upsertClaim`・`evaluateClaimsAndAdmissions`), `src/store/contracts.ts` (`CaseRecord.claims`), `src/store/vaultStore.tsx` (`upsertClaim`・`deleteClaim`), `src/components/NodeGraphView.tsx`
- [x] **REQ-056** 事実・証拠・主張ノードグラフ（双方向リンク可視化・未立証主張アラート・`CLM-` 統一 ID 準拠・PNG/Mermaid 出力）
  - 根拠: `src/domain/graph/factEvidenceGraphEngine.ts` (`D-17`), `src/domain/identity/unifiedIdAndBacklinkEngine.ts` (`D-05`), `src/store/vaultStore.tsx` (`projectCaseGraphForD17`・`CLM-` ノード同期), `src/components/NodeGraphView.tsx`（統一 ID 準拠・実 `CLM-` 同期・未立証アラート・PNG/Mermaid 出力）
- [x] **REQ-135** 無日付ノード接続時の消失バグ修正（`D-34` 全 12 種エッジ完全受理）＆ 時系列視点での「ノード A とノード B の間」相対前後関係インライン配置・推定範囲表示・接続エッジ可視化維持
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.2` 全 12 種 `PerspectiveEdgeKind` 受理・循環安全 Kahn 相対配置・`isRelativeUndatedSlot`・`inferredRangeLabel`), `src/components/NodeGraphView.tsx`（`afterNodeId`/`beforeNodeId`/`timelineOrder` 連携・破線インライン無日付ノード＆推定範囲ラベル表示）, `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（Phase 9 検収済）
- [x] **REQ-145** 全 11 種ノードのダブルクリック完全編集対応（`EVT`/`CTX`/`CLM`/`ACT`/`DDL`/`AGR`/`TX`/`LAW`/`DOC` 全可変属性および AI 生成文言の完全編集＋原本 `E-`・`MSG-` の改変禁止領域不変維持での非破壊メタ編集）
  - 根拠: `src/components/pure/EntityDetailEditorForm.tsx` (`U-02`), `src/components/modeless/ModelessWindowForms.tsx`, `src/components/modeless/entityDraftMappers.ts`, `src/orchestrators/analysisAndLedgerOrchestrator.ts` (`O-07`), `src/store/slices/useAnalysisLedgerSlice.ts`, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-146** 案 A「人物（`ACT-`）の関与者属性化」（既定の関係マップへ人物ノードを乱立させず各ノードの `involvedActorIds` 関与者タグとして表示・専用人物編集モーダレス・1 クリック正規化時の `ACT↔ACT` 組織/相関エッジ保護・論理削除人物の安全表示・任意トグル＆Mermaid 連動）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34`), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02`), `src/store/slices/useWorkspaceSlice.ts`, `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04`), `src/components/NodeGraphView.tsx`, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-148** ノード間の複数本（平行・双方向・多数時ポートクランプ/曲線展開・自己ループ禁止・極近接 `NaN` 回避）関係線の非重複並列描画・方向矢印（`→` / `↔` / `—`・Mermaid 出力対応）・スマート起点使い分け（`border-port` ⇄ `center-clipped`・全体既定永続化）・ダークモード対応動的幅ラベル・2 本目追加導線・ユーザー＆AI（`propose_update_edge` 含む）双方によるエッジ完全編集
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34` `computeRoutedGraphEdges`), `src/domain/graph/factEvidenceGraphEngine.ts` (`D-17`), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35` `propose_update_edge`), `src/components/pure/MultiEdgeSvgLayer.tsx` (`U-05`), `src/components/pure/EdgeDetailEditorForm.tsx` (`U-03`), `src/components/NodeGraphView.tsx`, `src/store/slices/useAnalysisLedgerSlice.ts`（Phase 9 検収済）
- [x] **REQ-149** ノードキャンバスの「ノード種別（全 11 種：`DOC`/`MSG`/`CTX` 含む）＋関係線種別（全 12 種）」デュアルフィルタ（正本カタログ駆動・全表示/全非表示/リセット・案 A トグル優先整合・Mermaid 出力連動・収納/展開両モード対応）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34` `filterCanvasNodesAndEdges`), `src/components/pure/CanvasDualFilterBar.tsx` (`U-06`), `src/components/NodeGraphView.tsx`, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-150** 3 視点画面の「非ノード・目的特化型」抜本再設計＆サイドバー画面との同一純粋 UI 部品共有（`時系列`：マルチスケール年表・`CTX-` 帯・無日付トレイ / `人物・相関`：関係者ディレクトリ＋詳細カルテ＋専用組織階層ツリー/相関マトリクス＋横断アクティビティ年表 / `争点・認否`：3 値 `ClaimSide`［当方/相手方/中立整理］対照マトリクス・インライン認否切替・客観裏付けチェックリスト）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34`), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07`), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08`), `src/components/pure/ClaimsMatrixPerspectiveView.tsx` (`U-09`), `src/components/NodeGraphView.tsx`, `src/components/TimelinePersonOrgView.tsx`（同一純粋 UI 部品共有・Phase 9 検収済）
- [x] **REQ-151** ノード種別オントロジー拡充（新エンティティ「背景・前提事情・状況」`context` / `CTX-` 新設・全横断統合）・1 ノード 1 事実の原子分解・要約タイトル／詳細概要分離・無日付出来事 ID 是正（既存ランダム ID 互換）・AI 読取拡充（`case_list_edges`・`involvedActorIds`・全 11 種詳細）・4 区分分類基準＆構造重複エッジ抑止ガード
  - 根拠: `src/domain/identity/unifiedIdAndBacklinkEngine.ts` (`D-05`), `src/domain/search/vaultSearchIndexEngine.ts` (`D-06`), `src/domain/output/exhibitNumberingAndBriefEngine.ts` (`D-23` `contexts` 出力), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35`), `src/store/slices/useAiLegalSlice.ts`（`buildCaseReadSnapshot`・`CTX-`・`EVT-UNDATED-NNNN`・`neutral`）, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-158** 時系列ビュー（`U-07` 共有純粋 UI 部品）の本格グラフィカル表現刷新（スイムレーン＋期間バー［ガント］時間比例 SVG タイムライン＆概要密度ミニマップ・レーン分類永続化・横スクロール ⇄ 中央軸・左右対比垂直 SVG タイムライン［経過間隔表示］⇄ 補助コンパクト一覧切替・既存フィルタ/`CTX-`/無日付相対配置/編集/仮名/テーマ両対応完全維持）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.4` `computeGraphicalTimelineLayout`), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.3` スイムレーンガント＆Shift+ホイール・左右対比中央節目・無日付相対順序操作・空状態CTA・44px保証), `src/components/NodeGraphView.tsx`, `src/components/TimelinePersonOrgView.tsx`, `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（Phase 9 検収済）
- [x] **REQ-159** 人物・組織相関ビュー（`U-08` 共有純粋 UI 部品）の本格グラフィカル表現刷新＆旧重複カード完全統合（直交エルボーコネクタ＋法人/部署包含コンテナ本格階層型組織図 SVG ⇄ 陣営クラスタ型ソシオグラム SVG ⇄ エゴネットワーク同心円放射図 SVG ⇄ ヒートマップ型ソシオマトリクス切替・詳細カルテ/横断年表/4 モード共通 4 形式出力［SVG/PNG/PDF/Mermaid］/仮名/テーマ両対応完全維持）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.4` `computeGraphicalActorRelationLayout`), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08 Rev.3` 3ペイン構成・関係者ディレクトリ検索＆孤立警告・ソシオグラムホバー強調・ヒートマップ空セル追加・44px保証), `src/components/TimelinePersonOrgView.tsx`（旧重複カード＆重複4形式出力帯撤去・`requestedFormat` 一本化）, `src/components/NodeGraphView.tsx`, `src/components/modeless/ModelessWindowContext.tsx`・`ModelessWindowForms.tsx`, `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx`（Phase 9 検収済）
- [x] **REQ-164** グラフィカル 3 画面（関係マップ・時系列 `U-07`・人物/組織相関 `U-08`）共通の純粋インタラクティブ操作部品 `U-14`（`UnifiedInteractiveCanvasViewport`）新設＆同一操作体系の標準化（左/中/右/`Space+左`/手のひらモード/タッチ 1 本指パン＆2 本指ピンチズーム・ローカル座標カーソル基準ズーム `20%〜300%`・`Shift+ホイール` 水平パン・埋め込み図ホイール動作切替［既定ズーム⇄ページスクロール］・`D-33` `computeFitBoundsCamera` 全体表示フィット＆初回/モード切替自動フィット・統一キーボード操作・ドットグリッド追従・時系列ミニマップ「全期間表示」復帰）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.16` `computeFitBoundsCamera`・`evaluateInteractiveViewportWheel`・`CANVAS_MIN_ZOOM=0.2`/`CANVAS_MAX_ZOOM=3.0`), `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14` `Element` 基準判定・Capture フェーズ手のひら/Space パン・2 本指ピンチ終了クリーンアップ・カーソルローカル座標 0px ズーム・`Shift+ホイール` 水平パン・統一キーボード操作), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.4` `U-14` 統合＆ミニマップ表示範囲＋「全期間表示」常設), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08 Rev.4` 3 種 SVG `U-14` 統合＆`ego-network-svg` 中心連動 `autoFitKey`), `src/components/pure/__tests__/UnifiedInteractiveCanvasViewport.test.tsx`・`TimelinePerspectiveView.test.tsx`・`ActorRelationPerspectiveView.test.tsx`（全 112 ファイル・1,714 テスト 100% 合格・Phase 9 検収済）
- [x] **REQ-165** 無限ノードキャンバス（関係マップ）の共通操作部品 `U-14` 統合と機能向上（空き領域左ドラッグパン標準化・中ドラッグ・`Space+左ドラッグ`・右ドラッグ互換・手のひらモード・タッチ 2 本指ピンチ・ホイール/ボタンズームのキャンバスローカル座標アンカー補正・`D-33` `computeFitBoundsCamera` による「全体表示」ボタン常設・統一キーボード操作・ズーム `20%〜300%` 拡張）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.16`), `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14` `panSurfaceMode="background-only"`・Capture フェーズ手のひら/Space パン・全体表示フィット), `src/components/NodeGraphView.tsx` (`U-14` 制御統合・`Element` 基準ノードドラッグ判定・`20%〜300%` ズーム＆全体表示フィット・既存モデルレス窓/ノード編集完全維持), `src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-166** 時系列キャンバス（`U-07` / `D-34`）の空白描画・右端カード見切れ不具合の 5 点根治（全 9 種未配置レコード投影補完＋`endDateYmd`/`partySide` 配線・多形式日付正規化［元精度表示維持］・有日付 0 件時の空白 SVG 抑止［※v2.3 `REQ-169` で `axisMode: 'relative-order'` 描画へ発展改定］・データ/期間変化時 `autoFitKey` 追従・右端カード幅反映 `svgWidth`）
  - 根拠: `src/components/graph/nodeGraphViewMappers.ts`（`normalizeToValidYmd` 12形式以上＆`displayDateLabel` 非破壊保持・`includeUnplacedRecords: true` による 9 系統 `unplaced:${refId}` 投影）, `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.5` `displayDateLabel` 伝播・SVG 右端カード水平内包クランプ), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.5` `autoFitKey` 拡充), `src/components/NodeGraphView.tsx`, `src/components/TimelinePersonOrgView.tsx`（Phase 9 検収済）
- [x] **REQ-169** 時系列最上位不変原則（「時系列とは時間がなくても並ぶものである」・暦日 0 件でも相対日時表現または `timeline-next`/`causes` エッジが 1 件以上あれば `axisMode: 'relative-order'` として全 3 モード正常描画・完全孤立時のみ `empty` 案内）
  - 根拠: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.6` `axisMode: 'calendar' | 'relative-order' | 'empty'`・Kahn 相対順序軸), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.6` 相対順序軸ステップ目盛＆全 3 モード描画), `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`, `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`, `src/components/ui/__tests__/v23TimelineTemporalAndTitleFirst.test.tsx`（Phase 10 検収済）
- [x] **REQ-170** 統一日時表現モデル `TemporalExpression`（全 10 種：暦日 5 種＋`between`/`after`/`before`/`around`＋`unknown`・日時/記録混在 `TemporalBound`・全 9 種対象＆アンカー・原本 `E-`/`MSG-` 非破壊保全＆`.shokoban-vault 1.0.0` 後方互換・自己参照/同一点/逆転/非実在暦日 `INVALID_INPUT` 拒否・循環/事後逆転/欠損アンカー時の消失ゼロ＆衝突警告）
  - 根拠: `src/domain/common/contracts.ts` (`00-common-contracts`), `src/domain/timeline/multiScaleTimelineEngine.ts` (`D-14 Rev.2` `validateTemporalExpression`/`normalizeLegacyTemporalToExpression`/`formatTemporalExpressionLabel`), `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.6` 循環/逆転/欠損安全処理), `src/domain/timeline/__tests__/multiScaleTimelineEngine.test.ts`（Phase 10 検収済）
- [x] **REQ-171** 関係マップ時系列関連 2 種エッジ（`timeline-next` / `causes`）限定単一トランザクション双方向同期 ＆ 他 10 種非時系列エッジ・確定暦日・未配置ノード無断配置・`causes` 自動削除の完全保護
  - 根拠: `src/domain/timeline/multiScaleTimelineEngine.ts` (`D-14 Rev.2` `TEMPORAL_SYNC_EDGE_KINDS`/`planTemporalToEdgeSync`/`planEdgeToTemporalSync`), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07 Rev.6` `updateEntityTemporalExpression`/`updateFactGraphEdge` 単一トランザクション同期), `src/store/slices/useAnalysisLedgerSlice.ts`, `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`（Phase 10 検収済）
- [x] **REQ-172** 時系列 3 モード刷新（「A と B の間」に大量の他出来事がある前提での誠実な存在可能範囲表現：スイムレーン内破線 `uncertaintyBands` 水平内包・左右対比 `verticalSplitRangeEntries` ＆ `coveredEntryIds` 一括連動ハイライト・コンパクト独立範囲セクション・完全孤立のみ下段トレイ）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.17` 6 種 `uncertainty*` テーマトークン), `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.6` `rangeItems`/`uncertaintyBands`/`verticalSplitRangeEntries`・`N=30` 過密区間保証), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.6` 3 モード範囲描画＆ホバー/フォーカス連動), `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（Phase 10 検収済）
- [x] **REQ-173** 全 9 種統一編集フォーム（`U-02`）・トレイ相対設定（`U-07`・旧 `REQ-167` #7 改定）・AI ツール `temporalExpression` 対応＆`tempId` トポロジカル解決（`D-35`）・テキスト年表誠実表示（`D-14`）
  - 根拠: `src/components/pure/EntityFullEditorForm.tsx` (`U-02 Rev.4`), `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.6` 全 9 種トレイクイック相対設定), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.9` スキーマ/検証/プロンプト/`tempId` 順序), `src/store/slices/useAiLegalSlice.ts`, `src/components/modeless/ModelessWindowForms.tsx`, `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（Phase 10 検収済）

---

## G. 契約・取引・通帳検算・法定計算・Excel/PDF 出力（5 項目）

- [x] **REQ-057** 契約・支払合意（`AGR-`）管理（根拠証跡 `E-`/`MSG-`・満期日・解除条項 `#clauseN`・分割/一括/月額条件）
  - 根拠: `src/domain/finance/contractPaymentLedgerEngine.ts` (`D-12` `expandPaymentSchedule` 支払形態/満期日/根拠証跡/`#clauseN`/支払・受取者厳密検証), `src/store/vaultStore.tsx` (`addAgreementAndExpand`), `src/components/PaymentsLedgerView.tsx`
- [x] **REQ-058** 取引・入金履歴（`TX-`）管理（実績/予定・支払者/受取者 `ACT-`・契約 `AGR-` 紐づけ・証跡紐づけ）
  - 根拠: `src/domain/finance/contractPaymentLedgerEngine.ts` (`D-12` `reconcileMn`), `src/store/vaultStore.tsx` (`addFinancialTransaction`), `src/components/PaymentsLedgerView.tsx`（契約 `AGR-`・支払/受取者 `ACT-`・証跡/メッセージ紐づけUI完備）
- [x] **REQ-059** 銀行 CSV / PDF 明細ファイルの直接取込→解析→`TX-` 一括登録＆通帳残高連続性検算（抜粋抜け・改ざん検知）
  - 根拠: `src/domain/finance/contractPaymentLedgerEngine.ts` (`D-12` `parsePassbookStatement`・`auditPassbookBalances`・`buildTransactionsFromPassbookRows`), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07` `importPassbookStatementAndRecordTransactions`), `src/store/vaultStore.tsx` (`addFinancialTransactionsBulk`), `src/components/PaymentsLedgerView.tsx`（CSV/TSV/PDF ファイル直接読込・残高不連続時確認モーダル・一括 `TX-` 登録を完全実装）
- [x] **REQ-060** 弁済充当（民法 488〜491 条：費用→利息→元本）・法定遅延損害金（民法 404 条・整数円・閏年日割）・訴訟印紙代自動計算
  - 根拠: `src/domain/financialLedger.ts`, `src/domain/finance/statutoryClaimCalculator.ts`, `src/components/PaymentsLedgerView.tsx`
- [x] **REQ-061** Excel（`.xlsx` 数式入り支払計算書）出力＆支払計算書 PDF（日本語正常描画）出力
  - 根拠: `src/adapters/export/paymentExcelExportAdapter.ts` (`B-11`), `src/adapters/export/courtPdfExportAdapter.ts` (`B-10` `generatePaymentStatementPdf` ダミー画像廃止・3段階日本語複数頁描画), `src/components/PaymentsLedgerView.tsx`（`browserTextSheetRasterizerPort` 注入による日本語支払計算書 PDF 出力を実装済）

---

## H. e-Gov 法令検索・事件類型ガイド・BYO-AI 7 大モード・対話型AI相談＆MCPツール（24 項目）

- [x] **REQ-062** e-Gov 法令 API v2 検索・条文取得・暗号化スナップショット保存（`LAW-`）＆オフライン参照
  - 根拠: `src/adapters/egovAiExportAdapter.ts`, `src/components/AiAndLawView.tsx`
- [x] **REQ-063** e-Gov 法令ツリー構造・改正履歴表示＆条・項単位ピッカー（`#artN-pM` 正確選択・コピー）
  - 根拠: `src/domain/legal/egovLawParser.ts` (`D-21` `structureTree`・`parseRevisionsJson`・`buildParagraphCitation`), `src/adapters/egov/b07EgovLawApiClient.ts` (`B-07` `fetchLawRevisions`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04` `fetchEgovLawRevisions` キャッシュフォールバック), `src/components/AiAndLawView.tsx`（編・章・節・条階層ツリー表示、改正履歴一覧表示、条・項単位ピッカーによる正確な `[LAW-NNN#artN-pM]` 選択・コピーを完全実装）
- [x] **REQ-064** 主要 6 事件類型（少額訴訟・支払督促・賃金未払/残業代・賃貸敷金/原状回復・交通事故・請負/業務委託報酬）ガイド＆手続フロー＆チェックリスト
  - 根拠: `src/domain/egovAndGuide.ts`, `src/components/AiAndLawView.tsx`
- [x] **REQ-065** BYO-AI 7 大気づき・検証モードの仕様準拠実装（①時系列・証跡矛盾、②立証不足、③契約特約リスク、④未回収/時効リスク、⑤相手方訴状の争点＆認否候補抽出、⑥音声反訳ドラフト、⑦整理方針・弁護士相談質問リスト）
  - 根拠: `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04` `listCanonicalAiInsightModes`・`runByoAiAnalysis` の `systemInstruction` ＆フォールバックバインド), `src/components/AiAndLawView.tsx`（仕様準拠の 7 大モード選択 UI・専用プロンプト指示・弁護士法 72 条非弁禁止制約を完全実装）
- [x] **REQ-066** 外部クラウド AI 送信前の強制確認モーダル（送信前仮名化プレビュー・送信先明示・残存 PII 警告）の全 AI 導線適用
  - 根拠: `src/components/AiAndLawView.tsx`, `src/components/EvidenceWorkspaceView.tsx`（Canvas AI 実行時の外部 API 送信前確認モーダル・送信先/モデル表示・残存 PII 警告・`runTrackedTask` 進捗連動を完全実装）, `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04`)
- [x] **REQ-067** 弁護士法 72 条免責表示（法的助言・勝敗予測・代理行為でない旨の明示）
  - 根拠: `src/components/AiAndLawView.tsx`, `src/components/BuiltInUserGuide.tsx`, `README.md`
- [x] **REQ-090** BYO-AI（OpenAI 互換ローカル LLM / クラウド AI）プロファイル編集＆4段階接続テスト（URL `/v1` 正規化診断・`/models` 取得＆モデル照合/選択・`/chat/completions` 疎通＆遅延計測・`tools` 対応可否判定・CORS/Mixed Content/401/404 原因別ガイド・既存 `cloud-openai-compat` 種別不整合修正）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35` `normalizeOpenAiCompatibleBaseUrl`・`diagnoseConnectionFailure`), `src/adapters/ai/b08ByoAiClient.ts` (`B-08 Rev.2` `testConnection`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.2` `testByoAiProfileConnection`), `src/store/slices/useAiLegalSlice.ts` (`testAiProfileConnection`＋`runTrackedTask`連動), `src/components/LibrarySettingsGuideView.tsx`（編集・4段階診断・テスト対象編集ロード付ワンクリックURL/モデル適用・`cloud-openai`統一済）
- [x] **REQ-091** 右端ドック型 AI 相談サイドパネル（グローバルナビ常設トグル・ビューポート固定 `z-28`・幅リサイズ・閉時 0px・タブ横断維持・ヒアリング開始プリセット・E2EE 事案別会話履歴保存・仮名化トグル＆弁護士法 72 条免責）
  - 根拠: `src/components/AppShell.tsx`（グローバルナビ `AI相談` トグル＆`selectedNodeId`中継）, `src/App.tsx`・`src/components/NodeGraphView.tsx`（選択中ノード同期＆事案切替クリア）, `src/components/AiConsultantPanel.tsx`（`z-28` 右端ドック・`340..680px` ドラッグ/キーボードリサイズ・3プリセット・クラウド強制仮名化/ローカル任意トグル・弁護士法72条免責）, `src/store/contracts.ts`（`CaseRecord.aiConsultantThread` 事案鍵 E2EE 永続化）
- [x] **REQ-092** AI 向け MCP 型読取ツール群（事案サマリ・ノード一覧・ノード詳細・横断検索）＋ ネイティブ OpenAI `tools` ＆ 構造化 JSON フォールバック両対応
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35` ツールカタログ・`parseFallbackToolCalls`), `src/adapters/ai/b08ByoAiClient.ts` (`B-08 Rev.2` `completeChat`＋400/422自動再送フォールバック), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.2` `runAiConsultantTurn` 最大4ラウンド＆出力仮名マスク), `src/store/slices/useAiLegalSlice.ts` (`buildCaseReadSnapshot`)
- [x] **REQ-093** AI 向け e-Gov 法令 API v2 原本検索ツール群（法令名検索・条文本文 `/api/2/keyword` 横断検索・特定条文ピンポイント抽出・改正履歴/廃止状態確認）＆ ハルシネーション抑止規律（廃止法令引用防止・出典強制）
  - 根拠: `src/domain/legal/egovLawParser.ts` (`D-21 Rev.2` `parseKeywordSearchJson`・`extractArticles`), `src/adapters/egov/b07EgovLawApiClient.ts` (`B-07 Rev.2` `searchLawKeyword`), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35` 4種e-Govツール・システム指示・`create-law-node`出典4項目必須検証), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.2` `egovVerifiedLawIds`記録・`B-02`キャッシュ併用)
- [x] **REQ-094** AI 向け MCP 型書込ツール群（ノード追加［`fact`/`claim`/`actor`/`deadline`/`agreement`/`transaction`/`document`/`law`］・ノード更新・エッジ接続）の提案カード承認方式（個別/一括承認・却下）＋ 任意自動反映トグル＆Undo ＋ 原本証跡（`E-`）改変/削除禁止ガード
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35` `validateToolCallAndBuildProposal` 原本`E-`改変拒否), `src/store/slices/useAiLegalSlice.ts`（`applyProposalToCaseRecord`・`undoProposalOnCaseRecord` 全7種可変エンティティ更新＆非破壊バージョン/監査履歴追記＆1クリックUndo＋`E-`ガード）, `src/store/slices/__tests__/useAiLegalSlice.test.ts`（10件テスト通過）, `src/components/AiConsultantPanel.tsx`（個別/一括承認・却下・自動反映トグル・Undo UI）
- [x] **REQ-095** e-Gov 法令ワークベンチ（`AiAndLawView`）での条文本文キーワード検索（`/api/2/keyword`）UI 対応＆ヒット条文からの法令本文表示/保存遷移
  - 根拠: `src/adapters/egov/b07EgovLawApiClient.ts` (`B-07 Rev.2`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.2` `searchEgovLawKeyword`), `src/store/slices/useAiLegalSlice.ts` (`searchEgovLawKeyword`＋`runTrackedTask`連動), `src/components/AiAndLawView.tsx`（法令名検索／条文本文キーワード検索切替・無害化スニペット＆廃止バッジ・本文/改正履歴取得＆保存遷移）
- [x] **REQ-099** AI 相談チャット送信時の即時反映＆入力欄クリア（描画後 AI 実行・失敗時エラー記録＆ワンクリック再送/復元）
  - 根拠: `src/components/AiConsultantPanel.tsx`（即時入力クリア＋`requestAnimationFrame`後実行・`sending`/`failed`表示・再送信/入力復元・クラウド送信同意シート連携）, `src/store/slices/useAiLegalSlice.ts`（`appendPendingUserMessageToSession`/`resolveAiConsultantTurnInSession`/`retryFailedAiConsultantMessage`）, `src/store/slices/useSyncSlice.ts`（`casesRef.current`同期更新による連続非同期コミット整合性保証）, `src/store/slices/__tests__/useSyncSlice.test.ts`（3件回帰テスト通過）
- [x] **REQ-100** AI 相談ログ全セッション E2EE 永続保管（アーカイブ方式＋旧スレッド自動移行）・利用者向け「AI相談ログ確認画面」（一覧・横断検索・詳細・再開・Markdown書出）・AI 過去ログ振り返り read ツール 3 種（`chat_list_sessions` / `chat_search_logs` / `chat_get_session_messages`）・セッション長目安検知（24メッセージ or 12,000文字）＆ UI/AI 移行案内 ＆ Compaction 引き継ぎ（LLM要約＋決定的フォールバック）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.2`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.3`), `src/store/contracts.ts`, `src/store/slices/useAiLegalSlice.ts`, `src/components/AiConsultantPanel.tsx`（ライブ仮名`maskText`適用・クラウドCompaction/再送同意連携）, `src/components/AiConsultantLogViewer.tsx`（全セッション一覧・検索・フィルタ・詳細・再開・ライブ仮名表示＆Markdown書出・確認付削除）
- [x] **REQ-103** AI 読み書き権限の段階的拡大・2段階安全策（提出設定＆全国裁判所検索 read ツール 2 種＋事案メタ・裁判所・書面/e内容証明下書き・事案別仮名ルール・非破壊証跡整理メタの明示承認＆1クリック Undo 付 write 提案ツール 5 種＋BYO-AI・セキュリティ・クラウド・原本 `E-`・ゴミ箱完全削除・限定共有の厳格ハードブロック）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.3` 21ツール定義・`safetyTier` 2段階分類・セキュリティ禁止領域21系統ハードブロック・厳密入力検証), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.4` `case_get_submission_and_settings` / `court_search_presets` 自動実行), `src/store/slices/useAiLegalSlice.ts`（`filterBatchApplicableProposalIds` 多層防御ガード・5種write提案適用＆1クリックUndo・`groupKey`解除正規化）, `src/components/AiConsultantPanel.tsx`（2段階承認UI・`maskText`保護・個別承認＆Undo）, `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（59件）・`src/store/slices/__tests__/useAiLegalSlice.test.ts`（18件）通過
- [x] **REQ-108** ローカル LLM 対応 AI タイムアウト大幅延長＆詳細推論設定（既定ローカル 300 秒［15〜1,800 秒設定可］／クラウド 120 秒［15〜600 秒］・サーバー `/api/ai/relay` 安全上限 300 秒クランプ・プロファイル別 `temperature`/`maxTokens`/`toolCallMode`/`maxToolRounds`/`contextWindowMessages`/`customSystemNote` 設定・待機経過秒数表示＆`AbortSignal` 即時中断）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.4` `validateAiRuntimeSettings`), `src/adapters/ai/b08ByoAiClient.ts` (`B-08 Rev.3` 動的タイムアウト＆`AbortSignal`→`ABORTED`), `server/zeroLogHttpServerBoundary.ts`・`server/app.ts` (`A-02 Rev.2` リレータイムアウトクランプ), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.5` 推論設定適用＆`toolCallMode` 3分岐＆中断伝播), `src/components/LibrarySettingsGuideView.tsx`（ローカル/クラウド別プリセット＆詳細推論フォーム・保存前テスト連動）, `src/components/AiConsultantPanel.tsx`（経過秒数表示＆即時中断ボタン）
- [x] **REQ-109** AI 向け「証拠番」公式操作ヘルプ参照基盤＆操作ハルシネーション抑止（構造化操作ヘルプナレッジベース内蔵＋`app_search_help` / `app_get_help_topic` 読取ツール 2 種＋操作質問時の公式ヘルプ必読＆未対応創作禁止規律）
  - 根拠: `src/domain/ai/shokobanHelpKnowledgeBase.ts`（全 10 カテゴリ・15 トピック構造化 KB・v1.5 UI 同期・「本体」ゼロ）, `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.4` `searchShokobanHelpTopics`・`getShokobanHelpTopic`・システムプロンプト公式ヘルプ必読指示), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.5` 自動読取実行), `src/components/HelpPage.tsx`（検索連動表示）
- [x] **REQ-134** AI 相談の待機メッセージ簡潔化（「応答を生成中...」）・既存の折りたたみ事後「ツール実行ログ」の維持・ツール使用時のキーワード付きリアルタイム簡易日本語通知（例：`法令「〇〇」について検索中...`・仮名保護＆内部 ID 非露出）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.6` `formatLiveToolActivityMessage`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.7` `onToolActivity`), `src/store/slices/useAiLegalSlice.ts`（`liveToolActivities` 逐次状態管理）, `src/components/AiConsultantPanel.tsx`（「応答を生成中...」簡潔化・リアルタイム仮名マスク済通知・折りたたみ `<details>` ツール実行ログ維持・Phase 9 検収済）
- [x] **REQ-136** AI チャット発言の安全な Markdown レンダリング（`dangerouslySetInnerHTML` 不使用・見出し/リスト/表/コード/安全リンク対応）＆ 発言単位の「プレビュー ⇄ ソース」切替 ＆ ライブ仮名保護付きクリップボードコピー（`AiConsultantPanel` ＆ `AiConsultantLogViewer` 両対応）
  - 根拠: `src/domain/document/safeMarkdownDocumentEngine.ts` (`D-36 Rev.1` 純粋 XSS 耐性 Markdown AST パーサ), `src/components/ui/SafeMarkdownContent.tsx`（React 要素直接射影・`rel="noopener noreferrer"`・生 HTML/危険 URL 無効化）, `src/components/AiConsultantPanel.tsx`, `src/components/AiConsultantLogViewer.tsx`（両画面でのプレビュー⇄ソース切替＆`maskText` 経由クリップボードコピー・Phase 9 検収済）
- [x] **REQ-152** 金庫外・独立グローバル e-Gov 法令キャッシュ機構（全 4 種 API 応答を AI/手動・事案横断で非暗号化独立 IndexedDB へ永続保存・長め TTL［検索 30 日/本文・改正 90 日］・クエリ正規化・LRU 上限・金庫非同梱＆完全削除連動消去・オフラインフォールバック・ワンクリック `LAW-` ノード化 UI）
  - 根拠: `src/adapters/storage/indexedDbVaultStore.ts` (`B-02` 独立 e-Gov キャッシュ), `src/adapters/egov/egovLawApiClient.ts` (`B-07`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04`), `src/store/slices/useAiLegalSlice.ts`, `src/components/pure/GlobalEgovCachePanel.tsx` (`U-10`), `src/components/AiAndLawView.tsx`, `src/components/LibrarySettingsGuideView.tsx`（Phase 9 検収済）
- [x] **REQ-153** AI 相談のツール実行後「黙り込み」解消（ツール上限到達・空応答時の `tools` 除外最終回答生成強制）・ツール結果 LLM 向け上限トリミング・ターン横断の法令文脈＆`verifiedLawIds` 引き継ぎ（検索のみ次ターン時のキャッシュ/条文取得連携）・OpenAI 互換解析耐性強化（`tool_calls` 付き履歴 `content: null`・`content` 配列・`reasoning_content`/`finish_reason: 'length'` 診断）
  - 根拠: `src/adapters/ai/byoAiClient.ts` (`B-08`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04`), `src/store/slices/useAiLegalSlice.ts`（`verifiedLawContexts` 永続化＆最終統合ターン）, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-160** AI / MCP システムメッセージ＆全 27 ツール完全リファレンス抜本策定（単一正本 `TOOL_DEFINITIONS` からの全パラメータ `description`・`propose_update_node` 日付/金額/肩書＆`partySide`/`endDateYmd` 補完・正規 21 紛争類型同期・ツール一覧/個別詳細・3 段階記述基準・1 ノード 1 原子要素＆出力分割指針・複数日付基準・9 ノード種別＆12 エッジ向きガイド・Few-Shot Good/Bad 例の一貫生成）
  - 根拠: `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.8` 単一正本27ツールリファレンス・3段階記述基準・1ノード1原子要素・複数日付基準・Few-Shot Good/Bad・`partySide`/`endDateYmd`補完), `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`（Phase 9 検収済）
- [x] **REQ-161** AI 登録実行エンジン刷新 ＆ バグ・隠れ上限 6 点修正 ＆ 単一トランザクション一括処理（同一ターン仮 ID `tempId` トポロジカル適用・`deadlineCategory`/`scheduleType`/`transactionKind`/`involvedActorIds`・`existingEdges`・非 OpenAI 自動 `json-fallback`・`reachedMaxToolRounds` 実ラウンド判定・`case_list_nodes`/`case_search` 隠れ上限解消・単一暗号化トランザクション一括承認/却下/バッチ逆順 Undo・`maxToolRounds` 既定 8 / 上限 20）
  - 根拠: `src/adapters/ai/byoAiClient.ts` (`B-08 Rev.5`), `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.9` `TEMP_ID_PATTERN` 統一・法令ノード `tempId` 先行スキャン・`nodes`/`hits`/`truncated`/`totalCount` 契約返却・`periodNote`/`roleLabel` 仮名復元), `src/store/slices/useAiLegalSlice.ts`（単一トランザクション一括適用・逆トポロジカルバッチ Undo・順次承認 `tempId` 解決・`agreement.maturityDateYmd`＆`document.involvedActorIds` 作成/更新/Undo）, `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts`, `src/store/__tests__/v20AiBatchApplyAndBugFixes.test.ts`（Phase 9 検収済）
- [x] **REQ-162** AI 相談チャット欄の抜本 UX 刷新（60〜200 件大量提案前提の高密度 1 行アコーディオン＋種別グループ折りたたみ＋内部スクロール＆常設一括操作＆まとめて Undo `U-12`、実行中ツール進捗圧縮、上部肥大設定帯を撤去したコンポーザー下部独立コンパクト設定バー `U-13`［モデル選択・仮名化・自動反映］、入力欄上辺ドラッグによる上方向リサイズ）
  - 根拠: `src/components/pure/AiProposalBatchQueueView.tsx` (`U-12 Rev.1` フィルタ・全選択/展開・グループ選択・選択中却下・2段階全却下確認・安全ティア隔離), `src/components/pure/AiComposerSettingsBar.tsx` (`U-13 Rev.1` 1行設定バー・ローカル仮名化OFF 2段階上向き確認・`±24px` キー＆上辺リサイズ), `src/components/AiConsultantPanel.tsx`（進捗5件圧縮・動的 `declaredTempIds` 判定）, `src/components/pure/__tests__/AiProposalBatchQueueView.test.tsx`, `src/components/pure/__tests__/AiComposerSettingsBar.test.tsx`（Phase 9 検収済）

---

## I. 提出 PDF 二層処理・mints ZIP・全国裁判所・書面/e内容証明・限定共有（12 項目）

- [x] **REQ-068** 立場別（原告＝甲号証 / 被告＝乙号証）自動採番・枝番管理・証拠説明書・主張整理ドラフト生成
  - 根拠: `src/components/OutputAndShareView.tsx`, `src/domain/outputFormatting.ts`
- [x] **REQ-069** 提出用 PDF の日本語フォント正常描画（表紙・証拠説明書・右上甲/乙スタンプ・52 行超の複数ページ自動分割）
  - 根拠: `src/adapters/media/browserCanvasRasterizer.ts` (`rasterizeTextSheetToPages`), `src/adapters/media/browserOcrAndPdfInspectAdapter.ts` (`B-09`), `src/adapters/export/courtPdfExportAdapter.ts` (`B-10` `createCourtPdfExportAdapter`), `src/components/OutputAndShareView.tsx`（52 行切り捨て撤廃・日本語複数頁完全描画を実装済）
- [x] **REQ-070** 提出用 PDF 二層処理（黒塗りページ＝ラスタライズ焼き込み・テキスト層完全抹消／非黒塗り通常ページ＝原本維持＋検索可能な日本語透明 OCR テキスト層埋め込み）
  - 根拠: `src/adapters/export/courtPdfExportAdapter.ts` (`B-10` `@pdf-lib/fontkit` ＋ オフライン日本語 TrueType フォント `/public/fonts/unifont_jp.ttf` サブセット埋込 `drawTransparentOcrLayer`・`useObjectStreams: false`・黒塗り頁のテキスト層物理除外), `src/components/OutputAndShareView.tsx` (`createBrowserJapaneseFontProvider()` 注入済)
- [x] **REQ-071** PDF 原本（`application/pdf`）の提出用 PDF 組込・PDF ページ単位黒塗りラスタライズ焼き込み・レイアウト指定（A3 結合/A4 分割/スクショ連結）の実出力反映
  - 根拠: `src/adapters/media/browserLocalOcrRunner.ts` (`browserPdfPageRendererPort`), `src/adapters/media/browserCanvasRasterizer.ts` (`browserImageStitcherPort`), `src/adapters/media/browserOcrAndPdfInspectAdapter.ts` (`B-09` PDF 頁ラスタライズ焼込・`stitchImagesWithLayout`), `src/orchestrators/submissionAndShareOrchestrator.ts` (`O-06` `combined-reference-with-warning` グループ連結), `src/components/OutputAndShareView.tsx`（提出 PDF・mints ZIP 双方へ PDF 頁単位黒塗り焼込・A3/A4/参考連結レイアウトを実出力反映済）
- [x] **REQ-072** 提出用 PDF 表紙・証拠説明書への必須記載（算出連動の印紙代・全国簡裁別予納切手・持参原本チェックリスト・原本ハッシュ・最終ハッシュ再検証日時・黒塗り個別の加工理由＆根拠法令）
  - 根拠: `src/domain/evidence/redactionRecipeEngine.ts` (`D-08`), `src/domain/output/exhibitNumberingAndBriefEngine.ts` (`D-23`), `src/adapters/export/courtPdfExportAdapter.ts` (`B-10`), `src/orchestrators/submissionAndShareOrchestrator.ts` (`O-06`), `src/components/OutputAndShareView.tsx`（動的印紙代・予納郵券内訳注記・持参原本リスト・実 `lastVerifiedAtIso`・黒塗り理由＆根拠法令を完全出力）
- [x] **REQ-073** mints / TreeeS 準拠 ZIP 出力（A4/A3 サイズ統一・黒塗り焼き込み適用・EXIF/メタデータ物理除去・正確な当事者 CSV）
  - 根拠: `src/adapters/export/courtPdfExportAdapter.ts` (`B-10` `generateMintsExhibitPdf`：A4/A3 統一・`updateMetadata: false` メタデータ物理クリア), `src/orchestrators/submissionAndShareOrchestrator.ts` (`O-06`), `src/components/OutputAndShareView.tsx`（生バイナリ直接混入を廃止し変換済サニタイズ PDF のみ格納＆実 `litigationRole`/`postalCode`/`address` の当事者 CSV 出力を実装済。PDF 原本の黒塗り描画基盤のみ `REQ-071` で継続追跡）
- [x] **REQ-074** 主要簡易裁判所プリセット検索（市区町村対応）＆手入力補正（印紙代・予納郵券・管轄確認）
  - 根拠: `src/domain/legal/disputeProcedureGuideEngine.ts` (`D-22` 全国 47 都道府県・政令指定都市・主要市町村対応プリセット・`searchSummaryCourts`・`resolveSummaryCourtSelection`), `src/store/vaultStore.tsx` (`setCaseSummaryCourtSelection`), `src/components/OutputAndShareView.tsx`（都道府県・市区町村キーワード検索、プリセット選択＋予納郵券上書き、裁判所名・都道府県・郵券・管轄メモの手入力補正フォーム、公式管轄一覧リンク＆表紙 PDF 反映を完全実装）
- [x] **REQ-075** 内容証明郵便フォーマッタ（20 字×26 行等・字数/句読点チェック・印刷プレビュー）
  - 根拠: `src/domain/outputFormatting.ts`, `src/components/OutputAndShareView.tsx`
- [x] **REQ-076** 限定 E2EE 共有パッケージ（オンライン URL `#key=` フラグメント復号＋オフライン完結 HTML 生成＋閲覧回数/有効期限/即時失効）
  - 根拠: `src/store/vaultStore.tsx`（L4138–4376）, `src/adapters/export/b14OfflineShareHtmlBuilder.ts`, `src/components/ShareGuestViewer.tsx`
- [x] **REQ-077** 限定 E2EE 共有における証跡添付プレビューおよび `view-only` / `download-allowed` 権限制御の実効実装
  - 根拠: `src/domain/share/scopedSharePolicyEngine.ts` (`D-29` `validateShareAttachments`・`resolvePermissionCapabilities`・350 KiB / 15 MiB 上限), `src/adapters/export/b14OfflineShareHtmlBuilder.ts` (`B-14` オフライン単体復号 HTML 内 5 MIME 安全プレビュー＆権限別 DL 制御・透かし), `src/orchestrators/submissionAndShareOrchestrator.ts` (`O-06` 事前黒塗り焼込＋認証済内側 `permission` 埋込), `src/store/vaultStore.tsx` (`createScopedSharePackage` 添付選択・事前黒塗り焼込), `src/components/OutputAndShareView.tsx`（添付選択＆容量バジェット UI）, `src/components/ShareGuestViewer.tsx`（認証済内側 `permission` 最優先・安全 5 MIME プレビュー・`view-only` 右クリック/選択抑止＆透かし・`download-allowed` 個別 DL 実装済）
- [x] **REQ-101** 全国裁判所プリセット完全網羅（全 705 庁：簡易裁判所 438 庁＋地方裁判所本庁 50 庁＋地方裁判所支部 203 庁＋高等裁判所 14 庁・裁判所種別/都道府県/市区町村キーワード検索・重複 0 ＆法定庁数自動検証・公式管轄リンク・手入力補正維持）
  - 根拠: `src/domain/legal/japanCourtsCatalog.ts`（e-Gov 法令 API v2 `322AC0000000063` 別表・`courts.go.jp` 突合済の全国705庁完全カタログ＋旧字/通称検索キーワード両対応）, `src/domain/legal/disputeProcedureGuideEngine.ts` (`D-22 Rev.2` `searchCourts`・`resolveCourtSelection`・`verifyNationalCourtCatalogIntegrity`), `src/components/OutputAndShareView.tsx`（種別/都道府県/市区町村検索・手入力補正維持）, `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts`（47都道府県別法定簡裁数・実在/廃止庁検証含む23件通過）
- [x] **REQ-102** e内容証明（日本郵便 電子内容証明サービス）の完全独立モード対応（書面内容証明 20字×26行と独立したタブ＆事案 E2EE 永続下書き、5 枚上限・余白 1.5cm/7cm・10.5〜145pt・A4縦横・差出人/受取人検証・図表/禁止文字検知・`.docx` 直接書出・公式提出前チェックリスト）
  - 根拠: `src/domain/output/certifiedMailFormatter.ts` (`D-24 Rev.2` 5枚上限・1.5cm/7cm余白・10.5〜145pt・`LINE_HEIGHT_RATIO=1.4`・図表/`<object>`/`<iframe>`/JIS外文字検知), `src/adapters/export/eCertifiedMailDocxAdapter.ts` (`B-15` OOXML `.docx` 生成・全角「ＭＳ 明朝」指定・制御文字除去・寸法検証・`EXTERNAL_IO_ERROR`変換), `src/orchestrators/submissionAndShareOrchestrator.ts` (`O-06 Rev.2` `exportECertifiedMailDocx` 仮名化適用・`details`付規格違反拒否), `src/components/OutputAndShareView.tsx`（書面と独立した e内容証明タブ・永続下書き・タブ内仮名出力切替・制御textarea同期・`maskText`保護）, `src/adapters/export/__tests__/b15ECertifiedMailDocxAdapter.test.ts`・`src/domain/output/__tests__/certifiedMailFormatter.test.ts`・`src/orchestrators/__tests__/submissionAndShareOrchestrator.test.ts` 全通過
- [x] **REQ-191** 画面・本番オフライン PDF 出力・自動テストの日本語フォント完全統一（Google Fonts 公式 `BIZ UDPGothic` SIL OFL 1.1・`public/fonts/BIZUDPGothic-Regular.ttf` 同梱・旧 `public/fonts/unifont_jp.ttf` およびテスト内 OS 固有パス参照の完全廃止）
  - 根拠: `public/fonts/BIZUDPGothic-Regular.ttf`, `public/fonts/OFL-BIZ-UDPGothic.txt`, `index.html`, `src/index.css`, `src/adapters/export/courtPdfExportAdapter.contract.ts` (`B-10 Rev.2` `BIZ_UDP_GOTHIC_PUBLIC_FONT_URL` / `BIZ_UDP_GOTHIC_FONT_FAMILY`), `src/adapters/export/courtPdfExportAdapter.ts`, `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts`（ローカル＆GitHub Actions `ubuntu-latest` 全通過・Phase 10 検収済）

---

## J. UI/UX・デザインシステム・44px・進捗バー・PWA・ガイド・認証UX・横断管理・初期計画補完（50 項目）

- [x] **REQ-078** 初回ウェルカム画面（データ保存の仕組み解説・金庫作成前に内蔵説明ページを閲覧できる導線・初期自動ロック時間設定）
  - 根拠: `src/components/VaultGateScreen.tsx`（データ保存・暗号化の仕組み概要表示、未解錠状態から閲覧可能な `<BuiltInUserGuide />` モーダル導線、初回金庫作成時の自動ロック時間 `5/15/30/60/120` 分セレクタ）, `src/domain/config/vaultConfigPolicy.ts` (`D-30` `validateAutoLockMinutes`), `src/orchestrators/vaultSessionOrchestrator.ts` (`O-01`)
- [x] **REQ-079** デスクトップ 3 領域構成（左サイドバーに事案切替＋マルチクラウド残量表示／トップバーに文字サイズ［小/中/大］＋1 主要 CTA＋仮名切替）
  - 根拠: `src/orchestrators/workspaceUiFeedbackOrchestrator.ts` (`O-05` `listQuickActions`・`setFontSize`・クイック登録ドロワー制御), `src/components/AppShell.tsx`（左サイドバー事案切替＋マルチクラウド実残量、トップバー `<fieldset>` 文字サイズ［小/中/大］切替・1 主要 CTA `+ 登録・追加`・ライブ仮名切替）
- [x] **REQ-080** モバイル最適化（固定 UI 15% 以内・ボトムナビ 4 タブ＋ボトムシート登録ドロワー・全操作ボタン 44×44px 以上確保）
  - 根拠: `src/components/AppShell.tsx`（モバイル 4 タブ下部ナビ［証跡/時系列/金銭/出力］＋中央 `+ 登録` ボトムシート登録ドロワー・`設定・ガイド` サブ導線・固定 UI 15% 以内）, `src/components/*.tsx`（`VaultGateScreen`, `AppShell`, `EvidenceWorkspaceView`, `TimelinePersonOrgView`, `PaymentsLedgerView`, `NodeGraphView`, `AiAndLawView` を含む全操作ボタン 44×44px 以上確保）
- [x] **REQ-081** タイポグラフィ規約（`Plus Jakarta Sans` / `Public Sans` / `Noto Sans JP` / `IBM Plex Mono`・見出し `text-wrap: balance`・本文 `line-height: 1.65`・3 段階フォントサイズ 14/16/19px・`tabular-nums`）
  - 根拠: `src/index.css`（`--font-sans` / `--font-mono: "IBM Plex Mono"`・見出し `text-wrap: balance`・本文 `line-height: 1.65`・`small-14`/`medium-16`/`large-19` の 14/16/19px スケーリング・`tabular-nums`）, `src/domain/config/vaultConfigPolicy.ts` (`D-30` `FONT_SIZE_PRESET_PX`・`validateFontSizePreset`)
- [x] **REQ-082** ゼロピル規律（`rounded-full` 禁止）・`border-l-4` 禁止・`window.alert/confirm/open` 禁止・`dangerouslySetInnerHTML` 禁止・`prefers-reduced-motion` 対応
  - 根拠: `src/components/AppShell.tsx`, `src/components/VaultGateScreen.tsx`（残存 `rounded-full` 全 6 箇所撤去済）, `scripts/check-architecture.mjs`（`rounded-full`・`border-l-4`・禁止ブラウザ API・`dangerouslySetInnerHTML` の静的 CI ガード実装済）, `src/index.css`（`prefers-reduced-motion` 対応）
- [x] **REQ-083** 全非同期処理の常設進捗インジケーター（`runTrackedTask`）完全連動（Argon2id・Worker 暗号化・移設・ハッシュ監査・マルチクラウド・同期・Office・チャット差分・通帳検算・e-Gov・AI/Canvas・PDF/ZIP/Excel）
  - 根拠: `src/orchestrators/workspaceUiFeedbackOrchestrator.ts` (`O-05` `runTrackedTask`・仮名マスク＆例外安全保証), `src/store/vaultStore.tsx`（Argon2id 作成/解錠/再設定・認証/オーナーロック・BYO Firebase・限定共有失効・Dropbox PKCE・競合解決・孤立 Blob 監査/削除・同期・移設・ハッシュ監査・チャット差分・バックアップ）, `src/components/PaymentsLedgerView.tsx`（通帳検算・Excel/PDF 出力）, `src/components/AiAndLawView.tsx`（e-Gov 検索/取得/改正履歴・BYO-AI 分析）, `src/components/EvidenceWorkspaceView.tsx`（OCR・Canvas AI・Office）, `src/components/OutputAndShareView.tsx`（提出 PDF・mints ZIP）
- [x] **REQ-084** PWA 対応（Web App Manifest・Service Worker オフラインキャッシュ・アプリアイコン群）
  - 根拠: `vite.config.ts`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`, `public/icon.svg`
- [x] **REQ-085** 日本語内蔵ユーザーガイド（4 モード解説・暗号方式・裁判実務ルール・BYO-AI・クラウド設定・免責）
  - 根拠: `src/components/BuiltInUserGuide.tsx`（未解錠画面からの事前閲覧導線は `REQ-078` で追跡）
- [x] **REQ-096** メニュー／サブメニュー・フィルタ・状態トグルと実行ボタンの視覚表現を全画面で構造分離（メニューは枠なし下線タブバー、フィルタはインライン条件ストリップ、トグルはスイッチ／アイコンリンク、ボタンは実行・作成・保存専用）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.9`), `src/components/ui/buttonGroupStyles.ts`＋`src/components/ui/__tests__/buttonGroupStyles.test.ts`, 全14箇所の`role="tablist"`（`AppShell.tsx`, `NodeGraphView.tsx`, `OutputAndShareView.tsx`, `PaymentsLedgerView.tsx`, `LibrarySettingsGuideView.tsx`, `AiAndLawView.tsx`, `EvidenceWorkspaceView.tsx`, `TimelinePersonOrgView.tsx`, `HelpPage.tsx`, `BuiltInUserGuide.tsx`, `LandingPage.tsx`）の下線タブ統一＆インラインフィルタ分離
- [x] **REQ-097** 全画面 8 箇所の実行前ガード（Pre-Execution Guard：前提条件未達で必ずエラーになる操作を事前理由表示＋設定導線＋操作抑制で防止）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.9` `evaluateActionPreconditions` 10アクション), `src/components/AiConsultantPanel.tsx`, `src/components/EvidenceWorkspaceView.tsx`, `src/components/AiAndLawView.tsx`（未登録時ローカル簡易動作の常時事前案内）, `src/components/OutputAndShareView.tsx`（`firestore-link`利用不可時の選択肢無効化＆注記）, `src/components/LibrarySettingsGuideView.tsx`, `src/components/modeless/ModelessWindowForms.tsx`
- [x] **REQ-098** BYO-AI API キー・外部クラウドトークン・共有パスコード入力欄のブラウザパスワード保存提案抑制（CSS伏字＋表示切替・非ネイティブ `<form>` 送信・`autoComplete="off"`・パスワード管理拡張抑止属性）
  - 根拠: `src/components/ui/MaskedSecretInput.tsx`（ベース枠線・44px高さ・CSS伏字・表示切替・抑止属性）＋`src/components/ui/__tests__/MaskedSecretInput.test.tsx`, `src/components/LibrarySettingsGuideView.tsx`（BYO-AI・Google Drive・Dropbox・R2の4箇所適用＆BYO-AI非`<form>`化）, `src/components/OutputAndShareView.tsx`（限定共有パスコード適用＆非`<form>`化）
- [x] **REQ-104** メニュー UI の抜本刷新（横並びボタン列の完全撤廃 → 折りたたみ式左階層サイドバー［256px/56px レール・モバイルドロワー］＋上部ブレッドクラム型コンテキストヘッダー＋非ボタン階層項目スタイル）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.11` `listUnifiedSidebarItems`・`buildUnifiedBreadcrumb`), `src/components/ui/unifiedShellStyles.ts`（ゼロピル・`border-l-2`＋ソフトティント・`border-l-4`禁止）＋`src/components/ui/__tests__/unifiedShellDesignInvariants.test.ts`, `src/components/AppShell.tsx`（256px/56px 折りたたみ永続化＋モバイルドロワー＋52px 上部ブレッドクラムヘッダー）
- [x] **REQ-105** 目的・スコープ別の情報設計（IA）再編とワークスペース階層表現（サイドバー最上部のワークスペーススイッチャー［切替・`+ 新規ワークスペースを作成`・事案設定直行］＋事案別 5 項目［キャンバス／金銭精算／提出共有／ワークスペース設定／事案ゴミ箱・消去］と全ワークスペース共通 4 項目［共通ライブラリ／AI設定・相談履歴／同期・バックアップ／金庫・セキュリティ］およびガイド・概要の明確分離）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.11` 3 スコープ・12 専用ビュー), `src/components/AppShell.tsx`（ワークスペーススイッチャー＆新規作成モーダル＆事案設定直行）, `src/components/LibrarySettingsGuideView.tsx`（目的別 6 独立ビュー分離・機能削減ゼロ）
- [x] **REQ-106** レイアウトフロー主導の非重複シェル＆レイヤー設計（`fixed` 座標衝突の全廃・3 行×3 列ビューポート固定フレックスシェル・バナー自動押下げ・キャンバスコマンドストリップ通常フロー配置・右ドック AI 相談パネル横並び配置・12 段階非重複 Z-Index 契約）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.11` 12 キー `WORKSPACE_LAYER_Z_INDEX`), `src/components/AppShell.tsx`（3 行×3 列フレックスシェル・通常フローバナー・`#shokoban-canvas-dock-slot`）, `src/components/NodeGraphView.tsx`（`relative h-full w-full` 内部 `absolute` 閉じ込め）, `src/components/AiConsultantPanel.tsx`（`lg+` 横並び Col 3 配置）
- [x] **REQ-107** トップ（`/`）・ワークスペース（`/app`）・ヘルプ（`/help`）の単一永続統合シェル（同一ナビゲーション維持・解錠セッション＆AI 会話文脈の非破棄・URL 同期＆PII 非含有維持）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.11` `resolveUnifiedShellInitialView`・`resolveRouteForUnifiedView`), `src/App.tsx`（単一統合シェルルーティング＆中立ゼロ PII URL）, `src/components/LandingPage.tsx`・`src/components/HelpPage.tsx`・`src/components/VaultGateScreen.tsx`（`embeddedInUnifiedShell` 統合対応）
- [x] **REQ-110** 人間＆AI の全ノード論理削除（ゴミ箱移動・エッジ保全復元・AI 案 B 全ノード個別承認＆1 ターン最大 3 件＆Undo）、ゴミ箱完全消去時の現物目視確認プレビュー＋マスターパスフレーズ確認必須、およびマスターパスフレーズ再認証有効時間（毎回/5/15/30分/ロックまで無期限・緩和方向 1 回認証）の設定＆上部ヘッダー常設ワンクリック切替
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.2` 再認証 5 プリセット＆厳格/緩和遷移検証), `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.4` `propose_soft_delete_node`/`propose_disconnect_edge`・`destructive-soft-delete`・7 禁止不可逆キー), `src/orchestrators/vaultSessionOrchestrator.ts` (`O-01 Rev.2` `verifyMasterPassphrase` 即時 Zeroize), `src/store/slices/useSessionSlice.ts`・`useWorkspaceSlice.ts`・`useAiLegalSlice.ts`（全 10 種論理削除/復元/パスフレーズ必須完全消去・再認証状態管理）, `src/components/TrashPermanentDeleteModal.tsx`（復号画像/PDF・メタ・SHA-256・OCR 抜粋目視確認＋仮名ぼかし＋パスフレーズ確認）, `src/components/AppShell.tsx`（ヘッダー常設ワンクリック切替）・`NodeGraphView.tsx`（全 10 種ゴミ箱移動）・`LibrarySettingsGuideView.tsx`（統合 10 種ゴミ箱＆金庫セキュリティ再認証設定）・`AiConsultantPanel.tsx`（個別承認＆再認証連携）

- [x] **REQ-111** モーダレス窓・ノード編集フォームの入力状態完全保持（最小化・最大化・画面幅切替・視点切替時の入力値非消失、二重マウント廃止、他画面折りたたみ/タブ切替時の入力保持点検）
  - 根拠: `src/components/modeless/ModelessWindowFrame.tsx`（最小化時 `hidden` CSS 非表示による子フォーム非アンマウント保持）, `src/components/modeless/ModelessWindowHost.tsx`（単一マウント維持・二重描画廃止）, `src/components/modeless/ModelessWindowContext.tsx`（ドラフト状態保持）
- [x] **REQ-112** 全 9 系統の分類・種別カテゴリ全面拡充（実務選択肢追加・`その他` 必須化・`未分類［unset］` 許容・既存型/選択肢不整合修正・未分類時の AI 自動分類提案連携）
  - 根拠: `src/domain/contracts.ts`, `src/store/contracts.ts`, `src/domain/ai/aiConsultantToolEngine.ts` (`D-35 Rev.5` 未分類自動分類提案), `src/components/modeless/ModelessWindowForms.tsx`, `src/components/TimelinePersonOrgView.tsx`（人物 8 種・期限 11 種 `ACTOR_KIND_OPTIONS` / `DEADLINE_CATEGORY_OPTIONS` 完備）, `src/components/EvidenceWorkspaceView.tsx`, `src/components/PaymentsLedgerView.tsx`, `src/components/AiAndLawView.tsx`
- [x] **REQ-113** ノードキャンバス上部 2 収納メニュー（操作バー・検索/フィルタ）の縦積み通常フロー非重複レイアウト刷新（ハードコード座標廃止・多行折り返し時の重なりゼロ保証）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.12`), `src/components/NodeGraphView.tsx`（縦積み通常フロー・ハードコード `top-[...]` 撤廃）
- [x] **REQ-114** ダーク／ライト配色テーマの約 5 秒緩やか相互トランジション（一時 `.theme-transitioning` クラス方式・通常操作非干渉・`prefers-reduced-motion` 対応）
  - 根拠: `src/index.css`（`html.theme-transitioning` 4.8s ease-in-out ＆ `prefers-reduced-motion` 即時化）, `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.3` `resolveThemeTransitionTiming`), `src/store/slices/useUiFeedbackSlice.ts`（全画面共通 `darkMode` 変化検知→5100ms 自動付与/解除）, `src/components/AppShell.tsx`, `src/components/LandingPage.tsx`, `src/components/VaultGateScreen.tsx`
- [x] **REQ-115** グローバルヘッダーの 3 ゾーン刷新（左：ロック［アイコン］／実名表示［アイコン］／再認証［アイコン］／ワークスペース名／選択メニュー名の全 5 項目へ説明付き選択メニュー統一・即発動禁止、中央：幅連動検索バー／アイコン、右：AI 相談／設定）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.12`), `src/components/AppShell.tsx`（左 5 項目すべて説明付きポップオーバーメニュー統一・中央レスポンシブ検索・右 AI相談/設定）
- [x] **REQ-116** ロック・一時プライバシーカバー・自動ロック・再認証有効時間の概念整理と認証境界刷新（再認証時間切替のパスフレーズ不要化・仮名→実名表示切替時のパスフレーズ認証必須化［全導線統一］・一時プライバシーカバーと完全ロックの明示分離）
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.3`), `src/orchestrators/vaultSessionOrchestrator.ts` (`O-01 Rev.3`), `src/store/slices/useSessionSlice.ts`（`requestRealNameDisplay` / `activatePrivacyCover` / `dismissPrivacyCover` / パスフレーズ不要な再認証時間変更）, `src/components/AppShell.tsx`（一時目隠しオーバーレイ＋完全ロック分離）, `src/components/OutputAndShareView.tsx`（対面プレゼン仮名→実名切替の再認証統一）, `src/components/LibrarySettingsGuideView.tsx`
- [x] **REQ-118** 左階層サイドバー展開による操作ガイド・FAQ・内蔵ヘルプおよび全画面の階層フラット化（二重ネストタブ・縦詰め込みの完全撤廃）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.12` ヘルプ独立メニュー群), `src/components/AppShell.tsx`, `src/components/HelpPage.tsx`, `src/components/BuiltInUserGuide.tsx`
- [x] **REQ-119** 金庫未作成時の独立 TOP 画面（製品概要・始め方）および未解錠導線の刷新（未作成時のワークスペース用サイドバー／ヘッダー非表示・クリーンな初回 TOP ＆ 解錠ゲート）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.12` `resolveShellPresentationMode`), `src/App.tsx`（`standalone-landing` / `standalone-gate` 分岐＆独立テーマ切替配線）, `src/components/LandingPage.tsx`, `src/components/VaultGateScreen.tsx`
- [x] **REQ-120** 共通 ⇄ ワークスペース横断管理ハブ（`implementation_plan.md` 双方向管理マトリクス全 5 領域：仮名ルール／人物・組織／保存法令／基礎証跡・文書／テンプレート＆AI指示集 の各専用 2 ペイン並列画面＋双方向変換［移動・独立コピー・雛形化⇄個別化］＋リアルタイム仮名変換テスト＋全事案優先クラウド上書き横断一覧）
  - 根拠: `src/components/CrossScopeManagementHub.tsx`（全 5 領域 2 ペイン並列管理・リアルタイム仮名置換テスト・共通⇄事案＆事案間移設/コピー・雛形化⇄個別化・全事案クラウド優先上書き一覧）, `src/store/slices/useWorkspaceSlice.ts`, `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02 Rev.3`)
- [x] **REQ-121** 全画面・全パーツ横断の同等不具合一掃 ＆ 主要 6 利用者シナリオ・操作動線の再検証（対面プレゼン認証統一・操作ヘルプ KB v1.6 同期・ドラフト保持点検）
  - 根拠: `src/domain/ai/shokobanHelpKnowledgeBase.ts`（v1.6 操作体系へ全面同期）, `src/components/OutputAndShareView.tsx`（対面プレゼン再認証統一）, `src/components/ui/__tests__/v16Phase9RemandUiWiring.test.ts`（全 7 箇所 UI 横断結線回帰検証済）
- [x] **REQ-123** 初期承認計画の主要 7 コアモジュール左サイドバー直結（`証跡・文書・チャット`・`時系列・人物・組織図`・`法令・類型チェック・AI分析` の直接配置）＆ モバイル固定下部タブバー（64px）／ボトムシート登録ドロワー復元
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.12`), `src/components/AppShell.tsx`（左サイドバー 7 コアモジュール直結・モバイル下部バー＋`data-mobile-quick-drawer="true"` 8種クイック登録ボトムシート）, `src/App.tsx`
- [x] **REQ-124** 初回金庫作成画面（`VaultGateScreen`）の運用モード 4 択・自動ロック時間・Argon2id 強度設定 UI 復元
  - 根拠: `src/components/VaultGateScreen.tsx`（初回作成時 Mode A/B/C-1/C-2 選択・自動ロック時間・Argon2id メモリ/反復プリセット選択＆セッション反映）
- [x] **REQ-125** 全 10 種ユニーク ID 横断「逆引きパネル（Backlinks Hub）」の実装（ノードグラフ右インスペクタ＆各詳細画面からの参照元 1 クリック追跡）
  - 根拠: `src/domain/identity/unifiedIdAndBacklinkEngine.ts` (`D-05 Rev.3`), `src/components/BacklinkInspectorPanel.tsx`（新規汎用逆引きパネル）, `src/components/NodeGraphView.tsx`, `src/components/EvidenceWorkspaceView.tsx`, `src/components/TimelinePersonOrgView.tsx`, `src/components/PaymentsLedgerView.tsx`, `src/components/AiAndLawView.tsx`
- [x] **REQ-126** 非破壊加工エディタの「黒塗り個別根拠法令入力」＆「矢印（`arrow`）・テキスト注釈（`annotation`）」追加 ＆ 提出 PDF／証拠説明書への実反映
  - 根拠: `src/domain/evidence/redactionRecipeEngine.ts` (`D-08 Rev.3`), `src/adapters/media/browserOcrAndPdfInspectAdapter.ts` (`B-09 Rev.2` 矢印・注釈ラスタライズ焼込), `src/components/EvidenceWorkspaceView.tsx`（根拠法令選択/自由入力・矢印/注釈追加・一覧・削除 UI）, `src/components/OutputAndShareView.tsx`（提出 PDF・mints ZIP・証拠説明書へ完全伝達）
- [x] **REQ-127** BYO-AI 気づきモード欠落 2 種（`事実と憶測の混在チェック`・`客観リライト`）の UI 復元（全 9 モード網羅）＆ 被告答弁書・認否一覧への実主張（`CLM-`）データ実反映
  - 根拠: `src/orchestrators/aiAndLegalGuidanceOrchestrator.ts` (`O-04 Rev.6` 全 9 モード), `src/domain/output/exhibitNumberingAndBriefEngine.ts` (`D-23 Rev.3` `buildDefendantAnswerDraft`), `src/components/AiAndLawView.tsx`（全 9 モード UI）, `src/components/OutputAndShareView.tsx`（実 `activeCase.claims` 認否・反論メモ・乙号証連動出力）
- [x] **REQ-128** 全 5 領域（仮名ルール・`ACT`・`LAW`・`E`・`DOC`）の事案間（`CK_A ⇄ CK_B`）＆ 共通⇄事案双方向移設・テンプレート/AI指示集の雛形化⇄個別化変換エンジン統一 ＆ 人物・組織マスタ（`ACT`）口座情報メモフィールド追加
  - 根拠: `src/domain/crypto/keyHierarchyAndMigrationPlanner.ts` (`D-04 Rev.2`), `src/orchestrators/caseWorkspaceOrchestrator.ts` (`O-02 Rev.3`), `src/store/slices/useWorkspaceSlice.ts`, `src/components/CrossScopeManagementHub.tsx`, `src/components/TimelinePersonOrgView.tsx`（`bankAccountMemo` 入力・保存・ドシエ表示）
- [x] **REQ-129** グローバルヘッダー・ドロップダウンの左サイドバー背面潜り込み解消（`WORKSPACE_LAYER_Z_INDEX.sidebar (36) < globalNav (40) < headerPopover (45)` のスタッキングコンテキスト分離＆構造回帰テスト）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.contract.ts`・`workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.13` `sidebar: 36`), `src/components/AppShell.tsx`（サイドバー `zIndex: 36`・ヘッダー `zIndex: 40`・ポップオーバー `zIndex: 45`＋ヘッダーメニュー⇄サイドバーワークスペース一覧相互排他）, `src/components/ui/__tests__/v17UiInvariantsAndSafeMarkdown.test.ts`（Phase 9 検収済）
- [x] **REQ-130** 「製品概要・始め方」のトップページ表示（独立 LP）とサイドメニュー選択時表示（操作ガイド統一のページ内ドキュメント構成）の明確分離
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.13` `resolveOverviewPresentationMode`), `src/components/LandingPage.tsx`（`standalone-landing-page` 対 `embedded-guide-document` `max-w-5xl` ページ内ドキュメント切替・Phase 9 検収済）
- [x] **REQ-131** グローバルヘッダー左メニューへの「自動ロック（Zeroize）タイマー」専用アイコン追加（再認証タイマーの横・分かりやすい機能解説＋再認証との対比＋プリセット即時切替）
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.4` `listAutoLockPresets`・`describeSecurityTimerRoles`), `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.13` 左 6 項目メニュー), `src/components/AppShell.tsx`（`data-header-menu-id="auto-lock"` 専用 `Timer` アイコン・5プリセット即時切替・自動ロック/再認証双方向対比解説・`金庫・セキュリティ`直行リンク・Phase 9 検収済）
- [x] **REQ-140** バックグラウンド時自動ロック（`visibilitychange` / `pagehide`・`REQ-014` 完全化）の設定可能ポリシー（`無効 / 即時 / 1分 / 5分`・既定 `5分`・`pagehide` 即時 Zeroize）＆ ヘッダー自動ロックメニュー／金庫セキュリティ設定 UI 連携
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.5` 4段階ポリシー検証＆経過判定), `src/orchestrators/vaultSessionOrchestrator.ts` (`O-01 Rev.4` `visibilitychange`/`pagehide` 制御), `src/store/slices/useSessionSlice.ts`, `src/components/AppShell.tsx`（ヘッダー自動ロックポップオーバー4段階パス不要切替）, `src/components/LibrarySettingsGuideView.tsx`（「金庫・セキュリティ」4段階設定UI・Phase 9 検収済）
- [x] **REQ-141** アプリ内ヘルプ知識ベース・内蔵ガイド・利用者向け文書（`README.md`・`docs/USER_GUIDE.md`）・正本仕様書の旧メニュー名／旧手順一掃 ＆ 残存 `< 44px` 操作要素（シェル・AI 相談パネル・ワークスペース完全コピーモーダル）の 44px タッチ領域統一（`REQ-080`）
  - 根拠: `src/domain/ai/shokobanHelpKnowledgeBase.ts` (`D-35`), `src/components/BuiltInUserGuide.tsx`, `README.md`, `docs/USER_GUIDE.md`（旧メニュー名「バックアップ・クラウド同期」0件・v1.8全機能反映・内部管理ID非露出）, `src/components/AppShell.tsx`・`AiConsultantPanel.tsx`・`WorkspaceDeepCopyModal.tsx`・`LibrarySettingsGuideView.tsx`（残存 `<44px` 要素すべて `min-h-[44px]` へ統一・Phase 9 検収済）
- [x] **REQ-144** 紛争類型マスタの大幅拡充（全 21 類型［既存 13 キー＋新規 8 類型］・単一正本一元化・旧キー自動正規化・新規作成/ワークスペース設定/チェックリスト/AI 全画面同期）＆ 法的期限（`DDL-`）カテゴリ不整合（`submission-due`/`submission`・7 種丸め込み）の完全解消
  - 根拠: `src/domain/guidance/disputeChecklistAndCourtEngine.ts` (`D-22` `CANONICAL_DISPUTE_TYPE_CATALOG` 全 21 類型), `src/domain/timeline/legalDeadlineEngine.ts` (`D-16`), `src/components/AppShell.tsx`, `src/components/LibrarySettingsGuideView.tsx`, `src/components/AiAndLawView.tsx`, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-147** ノードクリック時の常時展開右インスペクタ（320px）の廃止 → 案 A 人物タグと視覚分離したノード上アイコン群（接続関係・詳細/逆引き/編集・要確認フラグ）クリック時のみ対象ノード脇へ専用コンパクトモーダレス窓（既定：キャンバス上配置でズーム・パン連動、画面固定/ドッキング任意切替可）を起動する方式へ刷新
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33`), `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04`), `src/components/NodeGraphView.tsx`, `src/components/modeless/ModelessWindowForms.tsx`, `src/components/BacklinkInspectorPanel.tsx`（Phase 9 検収済）
- [x] **REQ-154** キャンバス上配置窓（ズーム/パン連動）の完全維持＋全ウィンドウ 4 配置状態（キャンバス上配置 ⇄ 画面固定浮動 ⇄ 左/右/下ドッキング ⇄ AI パネル非遮蔽メイン領域最大化）の 1 クリック任意切替＋キャンバス外レイヤー・収納メニュー・最小化ドックバー・モーダルの 8 段階単調 Z-Index 階層抜本再設計
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33` 4配置切替＆8段階 Z-Index 階層), `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11`), `src/components/modeless/ModelessWindowContext.tsx`, `src/components/modeless/ModelessWindowHost.tsx`, `src/components/NodeGraphView.tsx`（Phase 9 検収済）
- [x] **REQ-157** 全画面マウスホイール・縦横スクロール全面正常化（`NodeGraphView` 視点往復後ホイールズーム失活根治・`D-33` 6段階ルーティング［HUD/ドロップダウン/スクロール子要素/モデルレス窓非阻害］・`AppShell`/`AiConsultantPanel`/`AiConsultantLogViewer`/全モーダル `dvh`＆`min-h-0`/`overscroll-contain`/`max-h-[90dvh]` 統一・`U-11` 常時 `data-modeless-window`・非関係視点ワイド横スクロール）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.15` `evaluateCanvasWheelRouting`), `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11 Rev.3`), `src/components/NodeGraphView.tsx`（`Boolean(activeCase)` 依存ホイール再接続・`dvh`統一・`max-w-6xl`撤廃）, `src/components/AppShell.tsx`（`h-dvh`・`<nav>` `min-h-0 overscroll-contain`・横断検索モーダル `max-h-[90dvh] overflow-y-auto overscroll-contain`）, `src/components/ui/__tests__/v20ScrollGraphicalAndChatUiIntegration.test.tsx`（全110ファイル・1,689テスト100%合格・Phase 9 検収済）
- [x] **REQ-163** 全画面＆非関係視点（特に時系列・人物相関）の縦横スクロール構造の抜本根治（`U-07`/`U-08` 入れ子スクロール＆`overscroll-contain` 縦スクロール遮断撤去・人物相関 3 ペイン `minmax(0,1fr)`＋`min-w-0` 右ペイン消失バグ修正・ヒートマップ有界スクロール＆`sticky` 行列ヘッダー・サイドバー `timeline-actors` フル幅化・非関係視点 HUD 上部余白動的同期）
  - 根拠: `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.4` 入れ子縦スクロール・`overscroll-contain` 撤去), `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08 Rev.4` `lg:grid-cols-[220px_minmax(0,1fr)_280px]`＋`min-w-0`・ヒートマップ有界スクロール＆`sticky` 行列固定), `src/components/AppShell.tsx` (`timeline` ビュー `w-full px-4 sm:px-6 py-4 pb-20 lg:pb-12` フル幅化＆余白確保), `src/components/NodeGraphView.tsx` (非関係視点 HUD 上部余白動的同期), `src/components/ui/__tests__/v21UnifiedCanvasViewportAndScrollIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-167** 全 UI 画面の無反応・未配線・不整合ボタン 14 項目の全面修正＆操作レスポンス保証（統一未配置ジャンプポリシー［案 A 厳守・フィルタ自動解除＋通知・最大化作業台自動最小化］・ノード詳細「相談パネルへ渡す」・接続/逆引きフォーカス・`DDL`/`AGR`/`DOC` クイック登録 ID 整合＆自動接続対称化・ノードフラグ解決状態の金庫永続化・モーダレス作業台 8 種＆ドロワー `onJumpToGraph` 配線・ノード一覧バックリンク未配置対応・時系列［※#7 相対順序対象は v2.3 `REQ-173` で全 9 種へ拡張］/争点認否/人物相関の未配置＆`D-17` `ACT-` 関係線監査/編集整合＆組織図関係追加＆直接 4 形式出力・「AI解説」用語統一＆事前ガード/エラー通知・解錠後ランディング復元自動スクロール遷移・設定ログビューア「パネルで再開」＆事案未選択ガード・共通マスタ/横断ハブ事案未選択ガード・全 11 箇所クリップボード共通安全ヘルパー統一）
  - 根拠: `src/components/ui/safeClipboard.ts`（共通安全クリップボードヘルパー）, `src/domain/graph/factEvidenceGraphEngine.ts` (`D-17 Rev.4` `knownActorIds`/`periodLabel`/`basisRefs`), `src/orchestrators/caseAnalysisAndLedgerOrchestrator.ts` (`O-07 Rev.5` `registerLegalDeadline`/`toggleNodeAiFlagResolved`), `src/store/slices/useAnalysisLedgerSlice.ts`, `src/components/pure/{EntityFullEditorForm,GraphEdgeEditorForm,CanvasNodeCardAndOnNodeMenu,ActorRelationPerspectiveView,ClaimsMatrixPerspectiveView}.tsx` (`U-02`/`U-03`/`U-04`/`U-08`/`U-09`), `src/components/modeless/{ModelessWindowContext,ModelessWindowForms}.tsx`, `src/components/{NodeGraphView,TimelinePersonOrgView,AppShell,AiConsultantPanel,AiAndLawView,LibrarySettingsGuideView,AiConsultantLogViewer,CrossScopeManagementHub,OutputAndShareView,BuiltInUserGuide,LandingPage}.tsx`, `src/App.tsx`（全 14 項目結線・旧「AI平易解説」「条文平易解説」0 件・裸 `clipboard.writeText` 0 件・Phase 9 検収済）
- [x] **REQ-174** 全画面「タイトル最優先・ID 控えめ表示」UI 原則の全面適用（`formatHumanFirstEntityLabel` 統一・人間向け画面からの `[EVT-...]` / `DDL-...:` 先頭 ID 連結および太字ブランド色 ID 強調の全廃・AI/検索/引用/ハッシュ監査/法廷号証/仮名マスクの機械・法務 ID 用途完全維持）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.17` `formatHumanFirstEntityLabel`), `src/components/pure/{EntityFullEditorForm,GraphEdgeEditorForm,CanvasNodeCardAndOnNodeMenu,TimelinePerspectiveView,ActorRelationPerspectiveView,ClaimsMatrixPerspectiveView}.tsx` (`U-02`/`U-03`/`U-04`/`U-07`/`U-08`/`U-09`), `src/components/{NodeGraphView,TimelinePersonOrgView,EvidenceWorkspaceView,PaymentsLedgerView,AiAndLawView,OutputAndShareView,BacklinkInspectorPanel}.tsx`, `src/components/ui/__tests__/v23TimelineTemporalAndTitleFirst.test.tsx`（全 115 ファイル / 1,825 テスト 100% 合格・Phase 10 検収済）
- [x] **REQ-175** P0 重大 UI 不具合 5 件の根治 ＆ `U-07` 必須 5 Props 型レベル再発防止（サイドバー時系列未配置全 9 種編集 `payload` 正常化・`U-07` 必須 Props 化＆未マップ編集フォールバック・`BacklinkInspectorPanel` `CTX-` 収集追加・`ModelessWindowContext` 旧 `'ai-pseudo'` 排除→`'cross-pseudonyms'`）
  - 根拠: `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.7`), `src/components/TimelinePersonOrgView.tsx`, `src/components/BacklinkInspectorPanel.tsx`, `src/components/modeless/ModelessWindowContext.tsx`, `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`（Phase 10 検収済）
- [x] **REQ-176** 関係マップ ドッキング／フロート両対応フィルタ統合（`U-06` 必須 `layoutMode` 導入・全 11 ノード×全 12 エッジ展開パネル・案 A 実効選択件数・44px 統一・`FILTER_NODE_KIND_OPTIONS` 全廃）
  - 根拠: `src/components/pure/CanvasDualFilterBar.tsx` (`U-06 Rev.3`), `src/components/NodeGraphView.tsx`, `src/components/pure/__tests__/CanvasDualFilterBar.test.tsx`（Phase 10 検収済）
- [x] **REQ-177** サイドバー時系列・人物・組織画面（`TimelinePersonOrgView`）の重複レガシー UI 撤廃・`U-07` 単一正本化（法的期限専用管理・人物ドシエ＆口座メモ・組織図 `U-08` 4 形式出力 100% 維持）
  - 根拠: `src/components/TimelinePersonOrgView.tsx`, `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`（Phase 10 検収済）
- [x] **REQ-178** 共通純粋 UI 部品 `U-16`（`UnifiedTemporalExpressionPicker`＋`evaluateTemporalExpressionPickerValidation`）新規抽出 ＆ `U-02`・全 8 クイック登録フォームの統一時期入力 CRUD 対称性回復
  - 根拠: `src/components/pure/UnifiedTemporalExpressionPicker.tsx` (`U-16 Rev.1`), `src/components/pure/EntityFullEditorForm.tsx` (`U-02 Rev.5`), `src/components/modeless/ModelessWindowForms.tsx`（全 8 クイックフォーム）, `src/components/pure/__tests__/UnifiedTemporalExpressionPicker.test.tsx`（Phase 7 `WB-02` 検出バグ根治含・Phase 10 検収済）
- [x] **REQ-179** 共通純粋 UI 部品 `U-15`（`HumanFirstEntityTitle`）新規抽出 ＆ 全対象 13 画面 `REQ-174` 残存ゼロ・旧仕様コピー（「全 10 種」「6 粒度」「7 大気づき」）機械検証 0 件一掃
  - 根拠: `src/components/pure/HumanFirstEntityTitle.tsx` (`U-15 Rev.1`), `src/components/pure/{EntityFullEditorForm,CanvasNodeCardAndOnNodeMenu,TimelinePerspectiveView,ClaimsMatrixPerspectiveView}.tsx`, `src/components/{AppShell,NodeGraphView,TimelinePersonOrgView,EvidenceWorkspaceView,PaymentsLedgerView,AiAndLawView,OutputAndShareView,CrossScopeManagementHub,LibrarySettingsGuideView,ShareGuestViewer,BacklinkInspectorPanel,BuiltInUserGuide,HelpPage}.tsx`, `src/components/pure/__tests__/HumanFirstEntityTitle.test.tsx`（Phase 10 検収済）
- [x] **REQ-180** 横断面アクセシビリティ・テーマ同期・回復導線・未使用 Props 整理（`BacklinkInspectorPanel` 44px 是正・解錠後 `<LandingPage>` ダークモード同期・`AppShell` 死蔵 Props 削除・`U-09` 片側 0 件時 44px 主張起票回復 CTA）
  - 根拠: `src/components/BacklinkInspectorPanel.tsx`, `src/App.tsx`, `src/components/LandingPage.tsx`, `src/components/AppShell.tsx`, `src/components/pure/ClaimsMatrixPerspectiveView.tsx` (`U-09 Rev.5`), `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`（全 118 ファイル / 1,886 テスト 100% 合格・Phase 10 検収済）
- [x] **REQ-181** 完全純粋な基礎 UI コンポーネント層 `src/components/primitives/` 全 11 カテゴリ（`U-17〜U-27`：個別 IF 定義書・co-located `*.contract.ts`・独立単体テスト 11 ファイル完備・外部ストア/I/O/暗黙時刻/グローバル DOM 参照ゼロ）の独立構築
  - 根拠: `src/components/primitives/{UiButton,UiDropdownMenu,UiSegmentedTabs,UiCommandBar,UiFormControls,UiOverlayContainers,UiGlobalMessageDock,UiSheetTabBar,UiFeedbackPrimitives,UiSurfaceCard,UiBadgeAndSvgText}.tsx` & `*.contract.ts` & `__tests__/*.test.tsx`（Phase 10 検収済）
- [x] **REQ-182** 厳密 3 層空間シェル 9 段階単調 Z-Index（`10 < 20 < 25 < 28 < 35 < 38 < 40 < 45 < 50`）・サイドバー追従 1〜3 行メッセージ表示エリア `UiGlobalMessageDock`（`expanded`/`collapsed`/`hidden`・グローバルメニュー再表示トグル）・外側縦スクロール完全廃止（`h-dvh overflow-hidden`・`Alt+ホイール` 非実装）
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.18`), `src/components/primitives/UiGlobalMessageDock.tsx` (`U-23`), `src/components/AppShell.tsx`, `src/components/AiConsultantPanel.tsx`, `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14 Rev.2`)（Phase 10 検収済）
- [x] **REQ-183** Excel / draw.io 型 12 種細分化マルチシート基盤（`D-37`・初回 `関係マップ` 1 枚・案 2 全 12 種複数作成可［上限 64 枚］・任意名/複製/D&D 並び替え/最後 1 枚削除保護・`relation-map` 独立 `nodeScopeMode`/`includedNodeIds`/`nodePositionsById`・SSOT 即時連動・`CaseRecord.workspaceSheets` 暗号化 `.shokoban-vault 1.0.0` 後方互換保存）
  - 根拠: `src/domain/graph/workspaceSheetEngine.ts` (`D-37 Rev.1`), `src/components/primitives/UiSheetTabBar.tsx` (`U-24`), `src/components/pure/CanvasDualFilterBar.tsx` (`U-06 Rev.4`), `src/components/NodeGraphView.tsx`, `src/store/slices/useWorkspaceSlice.ts`, `src/domain/graph/__tests__/workspaceSheetEngine.test.ts`（Phase 10 検収済）
- [x] **REQ-184** 左サイドメニュー専門画面の「完全に閉じられる通常 Web ページタブ」統合（`UiSheetTabBar` 縦区切り線右ゾーン・破線淡色ドキュメント型・選択時下線・`×` 完全閉鎖で直前永続シートへ復帰・同一画面重複防止・旧サイドバー時系列の時系列シート統合）
  - 根拠: `src/domain/graph/workspaceSheetEngine.ts` (`D-37`), `src/components/primitives/UiSheetTabBar.tsx` (`U-24`), `src/App.tsx`, `src/components/AppShell.tsx`（Phase 10 検収済）
- [x] **REQ-185** モーダレス窓の起動配置厳格化（`D-33.resolveModelessWindowLaunchPlacement`＋`originSheetId` 紐づけによる非 `relation-map`/ページタブ/作業台窓内からの `viewport` 即時描画）＆ 時系列 `D-34 Rev.7` 年/月/日軸目盛り連動・カード/前提選択ミニバー＆ダブルクリック編集・`timeline-unplaced` `Result` 失敗の `UiGlobalMessageDock` 通知・`actor-dossier` 編集＆項目ジャンプ完備
  - 根拠: `src/domain/config/workspaceFlowAndWindowPolicy.ts` (`D-33 Rev.18`), `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts` (`D-34 Rev.7`), `src/components/modeless/{ModelessWindowContext,ModelessWindowHost}.tsx`, `src/components/pure/TimelinePerspectiveView.tsx` (`U-07 Rev.8`), `src/components/TimelinePersonOrgView.tsx`（Phase 10 検収済）
- [x] **REQ-186** `shokoban-canvas-dock-slot` 54px 帯・25/11 ボタン展開帯・`U-14` `top-bar` 説明帯・ホイール `<select>`・個別画面上部常設警告帯の全廃 ＆ スリム 1 行 `UiCommandBar`＋`UiDropdownMenu`/`UiPopoverPanel`＋右下ミニズーム群＋`?` `UiHelpPopover` 統一
  - 根拠: `src/components/primitives/{UiCommandBar,UiDropdownMenu,UiFeedbackPrimitives}.tsx` (`U-20`/`U-18`/`U-25`), `src/components/AppShell.tsx`, `src/components/NodeGraphView.tsx`, `src/components/pure/{CanvasDualFilterBar,TimelinePerspectiveView,ActorRelationPerspectiveView,ClaimsMatrixPerspectiveView,UnifiedInteractiveCanvasViewport}.tsx`（Phase 10 検収済）
- [x] **REQ-187** HTML カード（`UiSurfaceCard`/`UiListRow`/`U-04`/`U-15`）および SVG 全図表（`UiSvgClippedText` `<clipPath>`＋実幅省略＋`<title>` 全文：時系列・組織図・相関図・エゴネットワーク・複数エッジ）の 60 文字超無空白タイトル右側 はみ出しゼロ保証
  - 根拠: `src/components/primitives/{UiSurfaceCard,UiBadgeAndSvgText}.tsx` (`U-26`/`U-27`), `src/components/pure/{CanvasNodeCardAndOnNodeMenu,MultiEdgeSvgLayer,TimelinePerspectiveView,ActorRelationPerspectiveView,HumanFirstEntityTitle}.tsx`（Phase 10 検収済）
- [x] **REQ-189** 未解錠状態での外観テーマ（ライト／ダーク・約 5 秒緩やかフェード）＆ 3 段階文字サイズ（`14 / 16 / 19px`）即時反映・非機密 2 項目端末ローカル保持・新規金庫作成時初期値引継・既存金庫解錠時暗号化設定優先整合
  - 根拠: `src/domain/config/vaultConfigPolicy.ts` (`D-30 Rev.6` `validateNonSensitiveDisplayPreferences`), `src/adapters/storage/browserDisplayPreferenceStore.ts` (`B-17 Rev.1` `shokoban.display_prefs.v1` 非機密 2 項目限定), `src/store/slices/{useSyncSlice,useSessionSlice}.ts`, `src/App.tsx`, `src/components/pure/StandaloneTopBar.tsx` (`U-28`), `src/components/{LandingPage,HelpPage,VaultGateScreen,ShareGuestViewer}.tsx`, `src/adapters/storage/__tests__/browserDisplayPreferenceStore.test.ts`（Phase 10 検収済）
- [x] **REQ-190** モバイル狭幅（`375×812`・`19px`）を含む全独立 4 画面・統合シェルの横はみ出し `0px`・44px タップ領域・固定ヘッダー占有率 `<= 15%`・関係マップノードカード幅保護・モバイル通知ドック折り返し＆非重複保証
  - 根拠: `src/components/pure/StandaloneTopBar.tsx` (`U-28 Rev.1`), `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04` 外側 `max-w-full` 除去), `src/components/primitives/UiGlobalMessageDock.tsx` (`U-23` `flex-wrap`＋`min-w-[160px]`), `src/components/{AppShell,LandingPage,HelpPage,VaultGateScreen,ShareGuestViewer}.tsx`, `src/components/pure/__tests__/StandaloneTopBar.test.tsx`, `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx`（実ブラウザ 28/28 Pass・`maxOverflow=0`/`clipped=0`/`overlap=0`/`undersized=0`・Phase 10 検収済）

---

## K. 3 抽象層実稼働接続・Firestore 規則・ドキュメント・CI・品質検証（11 項目）

- [x] **REQ-086** 3 抽象層アーキテクチャの実稼働接続（`O-01`〜`O-07` オーケストレータおよび `D-01`〜`D-31` 純粋部品群を実 UI・ストアへ接続し、モノリシック `vaultStore.tsx` と旧 `src/domain/*.ts`・`src/adapters/*.ts` の二重構造を解消）
  - 根拠: `src/store/runtime/vaultOrchestratorRuntime.ts`（`O-01`〜`O-07`＋`B-01`〜`B-14`＋`D-01`〜`D-31` ライブ組成・`bindContextPorts`・冪等 `dispose()` Zeroize）、`src/store/vaultStore.tsx`（500 行未満の薄い合成ルート）＋`src/store/slices/*.ts`（7 ドメインスライス分解）、`src/adapters/firebase/firebaseVaultGateway.ts` (`B-06`)＋`browserFirebaseSdkPort.ts`、`src/domain/crypto/cascadeAeadCipher.ts` (`D-01` `decryptLegacyV1Envelope` 読取互換)、旧レガシー実装 17 本（`src/domain/*.ts` 13 本・`src/adapters/*.ts` 4 本）完全削除、`scripts/check-architecture.mjs` 機械的再侵入ガード完備
- [x] **REQ-087** Firestore セキュリティ規則（`firestore.rules`）＋ Dirty Dozen 12 種攻撃テスト全 `PERMISSION_DENIED` ＋ 5 大データ不変条件
  - 根拠: `firestore.rules`, `security_spec.md`, `src/adapters/__tests__/firebaseSecurityRules.test.ts`
- [x] **REQ-088** 必須ドキュメント整備（`README.md`・`SECURITY.md`・`security_spec.md`・`firebase-blueprint.json`・`docs/USER_GUIDE.md`）
  - 根拠: 各ドキュメント実在・整合確認済み
- [x] **REQ-089** CI 多層検証ゲート（`format:check` / `lint` / `test` / `build`）整備・通過
  - 根拠: `.github/workflows/ci.yml`
- [x] **REQ-117** ユーザー向け UI・操作ヘルプ KB からの内部管理 ID（`REQ-*`・`D-*`・`O-*`・`B-*`・`A-*`・`Phase *`・`SSOT`・`Rev.*` 等）完全排除 ＆ 恒久静的 CI 検査・Phase 8/9 最終検収チェックリストゲート化
  - 根拠: `scripts/check-architecture.mjs`（全 `src/components/**`・`shokobanHelpKnowledgeBase.ts` に対する内部管理 ID 静的 CI 検出ガード・0件合格）, `docs/norms/TDD_AND_INTERFACE_DESIGN.md`（Phase 8/9 最終検収項目化）
- [x] **REQ-122** 再発防止テスト網羅拡充 ＆ 回帰防止 CI ゲート強化（窓状態保持・ヘッダー全説明メニュー・認証境界・非重複レイアウト・初回 TOP・横断仮名管理・シナリオ貫通の自動テスト拡充）
  - 根拠: `src/components/ui/__tests__/v16UiAndUxInvariants.test.ts`, `src/components/ui/__tests__/v16Phase9RemandUiWiring.test.ts` ほか全 83 テストファイル・1,433 テスト全通過（`npm run format:check` / `npm run lint` / `npm run test` / `npm run build` 0 エラー）
- [x] **REQ-142** 実暗号化・仮想保存結合検証（原本/Office→完全コピー→復号/監査/チェックアウト、バックアップ→認証失敗非破壊＆正復元クリーン置換、Mode B/C `vault-config` 同期＆シュレッディング伝播＆パスフレーズ変更ロック）・実画面 DOM 操作検証・未カバー状態管理領域（分析・精算・提出共有・UI フィードバック）の自動テスト網羅拡充
  - 根拠: `src/store/__tests__/v18CryptoAndStorageIntegration.test.ts`（IT-01〜03 実暗号・仮想保存結合）, `src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx`（実 React 19 レンダリング・44px・文書整合検証）, `src/store/slices/__tests__/useAnalysisLedgerSlice.test.ts`・`useSubmissionShareSlice.test.ts`・`useUiFeedbackSlice.test.ts`（全92テストファイル・1,523テスト100%合格・Phase 9 検収済）
- [x] **REQ-155** 全コードベースのハードコーディング根絶・テーマ無視画面の一掃（一時目隠しオーバーレイ・対面プレゼンオーバーレイ・`<pre>` 7 箇所・関係線ラベルのライト/ダーク完全追従）・定数/選択肢/色/Z-Index 正本一元化（`blockSize` 定数集約・手書き `<option>` 228 箇所の正本カタログ `.map()` 化・無検証 `e.target.value as ...` 56 箇所の型ガード化・生 Z-Index 廃止・UI/SVG 固定色トークン化・空 `catch {}` 根絶・`Result` チェック徹底・`.pb-safe` の `@layer utilities` 収容）＆ 恒久 CI 静的ガード（`[THEME/DARK-LOCKED]` 含む・許可境界明示・`L1` 事前承認前提）完備
  - 根拠: `scripts/check-architecture.mjs`（0 違反）, `src/components/ui/selectCatalogs.ts`, `src/components/**`（手書き `<option value="...">` 0 件・暗黙現在時刻 0 件・ダーク固定テーマ無視 0 件）, `src/store/__tests__/v19UiWiringAndStoreIntegration.test.tsx`（Phase 9 検収済）
- [x] **REQ-156** UI 純粋部品原則（`pure-logic-boundary / ui-components`：`U-xx` の個別 IF 定義書 `docs/interfaces/Uxx-*.md`・co-located `*.contract.ts`・独立単体テスト完備・サイドバー画面との同一部品共有）の全面適用 ＆ 既存 UI からの直接 `src/adapters/*` インポート（7 ファイル）および暗黙現在時刻（10 ファイル）の根絶 ＆ CI 静的ガード（`[UI/ADAPTER-IMPORT]`・`[UI/PURE-COMPONENT]`）完備
  - 根拠: `docs/interfaces/U01〜U11*.md`, `src/components/pure/*.tsx` & `*.contract.ts` & `__tests__/*.test.tsx`（全 11 部品独立単体テスト＋本番全結線）, `scripts/check-architecture.mjs`（`[UI/ADAPTER-IMPORT]`・`[UI/PURE-COMPONENT]` 0 違反）, 全 106 テストファイル・1,611 テスト 100% 合格（Phase 9 検収済）
- [x] **REQ-168** 無反応ボタン再発防止・実 UI 結線検証テストの拡充（`REQ-166` 時系列 5 点修正および `REQ-167` 全画面 14 項目すべて各 1 件以上の純粋単体＋実 DOM クリック結線検証テスト整備）
  - 根拠: `src/components/graph/__tests__/nodeGraphViewMappers.test.ts`, `src/components/ui/__tests__/v22UiActionWiringIntegration.test.tsx`, `src/domain/graph/__tests__/{factEvidenceGraphEngine,nodeMultiPerspectiveLayoutEngine}.test.ts`, `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`, `src/components/pure/__tests__/{EntityFullEditorForm,GraphEdgeEditorForm,CanvasNodeCardAndOnNodeMenu,TimelinePerspectiveView,ActorRelationPerspectiveView,ClaimsMatrixPerspectiveView}.test.tsx`（全 114 テストファイル・1,763 テスト 100% 合格・Phase 9 検収済）
- [x] **REQ-188** 承認済 L1 `[UI/FOUNDATION-ONLY]` 機械禁止 CI 強制（`docs/norms/ENGINEERING_PRINCIPLES.md` ＆ `scripts/check-architecture.mjs`：新設 11 部品＋中核ワークスペース 25 ファイル即時 0 違反ロック、残 17 専門画面のみ明示的移行台帳 `UI_FOUNDATION_STAGE1_ALLOWLIST` 管理、ライブ仮名保護・内部 ID 0 件・既存 180 要件非削除・全 4 自動検証ゲート全緑）
  - 根拠: `docs/norms/ENGINEERING_PRINCIPLES.md`, `scripts/check-architecture.mjs`（`extractJsxOpeningTag` 含む・0 違反・Phase 7 `WB-V25-01` 検出バグ根治済）, `src/components/ui/__tests__/v25SpatialShellMultiSheetAndPrimitives.test.tsx`（全 131 テストファイル・1,959 テスト 100% 合格・Phase 10 全 55 行検収済）
- [x] **REQ-192** 実ブラウザ視覚・アクセシビリティ・品質検証スイート全面拡充 ＆ `docs/TEST_DESIGN.md` 正式仕様化 ＆ 公開 GitHub Pages ギャラリー（100% 合成デモデータ限定・4 カテゴリ全 28 シナリオ・7 大機械品質アサーション＋`@axe-core/playwright`・失敗先頭表示＆違反要素詳細 `schemaVersion: 2` レポート・画像非コミット）
  - 根拠: `docs/TEST_DESIGN.md` §41, `docs/test-designs/v26-visual-verify-and-defect-remediation.md`, `e2e/visual-verify.e2e.ts`, `e2e/helpers/{qualityMetrics,reportGenerator,syntheticVaultSeed}.ts`, `.github/workflows/ci.yml`（統合 `ShokoBan CI` commit `5ef7b6d` / Run `53278620928` 全 3 ジョブ `success`・28/28 全 Pass・全メトリクス/axe 違反 0 件・AI 実 PNG 目視確認 0 崩れ・全 134 テストファイル / 2,080 テスト合格・Phase 10 検収済）
- [x] **REQ-193** `README.md` への公開画面イメージギャラリーリンク（`https://jakenjarvis.github.io/ShokoBan/`）および合成デモデータ自動撮影注記の追加
  - 根拠: `README.md`, `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx`（リポジトリ内スクリーンショット画像 0 件確認済・Phase 10 検収済）
