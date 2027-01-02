# 証拠番（ShokoBan）責務設計書（IF設計原本 / SSOT）

> **位置づけ**: 本書は、最上位プロダクト正本 [`docs/SPECIFICATION.md`](./SPECIFICATION.md)・[`docs/UX_UI_SPEC.md`](./UX_UI_SPEC.md)・バイナリコンテナ正本 [`docs/DATA_FORMAT_SPEC.md`](./DATA_FORMAT_SPEC.md)（および稼働中 `CHANGE.md`・`security_spec.md`・`firebase-blueprint.json`）の全要件を、[設計・開発原則](./norms/ENGINEERING_PRINCIPLES.md) および [責務分割・責務割当規範](./norms/RESPONSIBILITY_ALLOCATION.md) に基づき設計し、**SDD ステージ（Phase 0A/0B/0C → Phase 1: IF設計 → Phase 2: IF監査 ⇄ Phase 3: IFリファクタリング → Phase 2 最終監査 Pass）で全 91 部品（`A-01〜A-02`, `D-01〜D-37`, `B-01〜B-17`, `O-01〜O-07`, `U-01〜U-28`）へ確定する責務設計の唯一の正（原本）** である。
> **後続工程との関係**: 全 91 個別 IF 定義書（`docs/interfaces/*.md`）および [`docs/ARCHITECTURE_LAYERS.md`](./ARCHITECTURE_LAYERS.md)・[`docs/INTERFACE_SPEC.md`](./INTERFACE_SPEC.md)（Phase 3 同期対象）は本書と対応し、後続の **Phase 4A/4B/4C（テスト＆UX/UIチェックリスト設計：`docs/TEST_DESIGN.md`）〜Phase 10（検収）** の設計原本となる。

---

## 1. ドメイン概念・制約・外部システムおよび責務候補の抽出（Step 1〜2）

### 1.1 中核ドメイン概念・不変制約
- **運用モード（4経路・開発者枠消費ゼロ保護）**:
  - `Mode A`（完全ローカル完結・アカウント不要・外部通信ゼロ）
  - `Mode B`（BYOクラウド専用：Google Drive `drive.file` / Dropbox OAuth 2.0 PKCE / Cloudflare R2・S3 SigV4）
  - `Mode C-1`（BYO Firebase 動的接続）
  - `Mode C-2`（標準ホスト Firebase・`/system/instanceConfig.ownerUid`＋Auth新規登録停止の2重ロック）
- **超高強度ゼロナレッジ E2EE**:
  - Web Worker 隔離の Argon2id（64〜128 MiB・安全下限フォールバック）
  - 3層鍵階層（`MVK → GLK / CK / SK → 独立DEK`）、24語リカバリーキー、パスフレーズ変更時 MVK 再ラップ、自動ロック／即時 Zeroize（`Uint8Array.fill(0)`）
  - HKDF-SHA-512 独立2鍵による二重カスケード AEAD（`AES-256-GCM × XChaCha20-Poly1305`）、固定ブロックパディング、全コンテキスト結合 AAD
  - 共通（`GLK`）⇄事案別（`CK`）の 2フェーズ原子的双方向移設・再暗号化（他事案参照ガード付）
- **全11種の統一ユニーク ID・サブアンカー・枝番**:
  - `E-`（客観証跡・不変原本＋枝番 `-1,-2`＋`@mm:ss`/`#pN`/`#rowN`）、`DOC-`（作成文書・Canvas・Office＋`#heading`/`vN`）、`MSG-`（チャット個別発言）、`AGR-`（契約・支払条件＋`#clauseN`）、`TX-`（お金の動き）、`EVT-`（出来事＋イミュータブル編集差分監査履歴 `auditHistory[]`）、`CTX-`（前提・背景・状態：継続状況・契約前提・物件状況）、`CLM-`（主張・争点）、`ACT-`（人物・組織・口座）、`LAW-`（e-Gov根拠法令＋`#artN-pM`）、`DDL-`（法的期限・消滅時効）
- **原本不変・非破壊加工・二層 PDF 出力**:
  - 原本 `E-` は EXIF 含め 1バイトも改変せず `SHA-256`/`SHA-512` 二重ハッシュで保全（重複検知・一括再検証・パスワード保護 PDF 警告・`DOC → E` 確定昇格）。
  - 提出用 PDF は「黒塗りありページ＝ラスタライズ焼き込み（下層テキスト物理除去）」「黒塗りなし通常ページ＝検索可能な透明 OCR テキスト層埋め込み」を厳格に使い分ける。
- **立場ニュートラル収集 ＆ 出力時切替**:
  - 金庫内は中立保持。出力時のみ「中立（資料1〜）／原告（甲第1号証〜）／被告（乙第1号証〜）」（枝番自動体系化）×「実名／仮名」を切替。
- **ライブ仮名 5大実名漏洩ガード**:
  - ①タブタイトル中立固定、②進捗・エラー文言の自動マスク、③未黒塗り画像/PDFサムネイルぼかしシールド、④URL への実名/事案名非含有、⑤残存 PII 警告。
- **法務・金銭・UX 制約**:
  - 弁護士法72条免責、金額・遅延損害金・印紙代の厳密整数円演算、全非同期処理の常設進捗可視化、3段階文字サイズ（14/16/19px）、ゼロピル規律、`window.alert`/`confirm`/`open`/`dangerouslySetInnerHTML` 禁止、AI未登録・オフラインでも定型事件類型チェックリスト・主要簡裁検索・Excel計算書・ブラウザ内 OCR で実用完結。

### 1.2 外部システム・境界I/O一覧
1. Web Worker（ブラウザ暗号演算隔離）
2. IndexedDB（端末内暗号化チャンク・オフラインキャッシュ）
3. Google Drive API（`drive.file` / BYO Client ID）
4. Dropbox API（App Folder / OAuth 2.0 PKCE）
5. Cloudflare R2 / S3 互換オブジェクトストレージ（AWS SigV4 直接通信）
6. Firebase Auth ＆ Cloud Firestore（オーナー限定ロック・BYO 動的接続・暗号化チャンク・限定共有）
7. デジタル庁 e-Gov 法令 API v2（JSON→XMLフォールバック）
8. 利用者自身の BYO-AI（ローカル LLM 直接 / クラウド AI 直接またはゼロログ CORS リレー経由）
9. ブラウザ内 OCR・PDF 暗号化検査・Canvas ラスタライズ
10. PDF バイナリ生成（`pdf-lib`）・Excel バイナリ生成（`xlsx`）・ZIP バイナリ生成（`jszip`）・Office 読取専用パーサー・オフライン共有 HTML 出力
11. 最小 HTTP 境界（Express / Vercel Serverless：`/api/ai/relay` ゼロログ CORS 中継のみ）

---

## 2. 外部コンテキストと内部不変条件の二分法（Step 3）

[責務分割・責務割当規範 §3](./norms/RESPONSIBILITY_ALLOCATION.md) に従い、システム内の全条件を **「外部コンテキスト（オーケストレータ層が判定）」** と **「内部不変条件（下位部品がカプセル化して検証）」** に厳格二分する。

| 条件カテゴリ | 外部コンテキスト（`orchestrator` 層で判定） | 内部不変条件（`pure-logic-boundary` 部品内部で検証） |
| :--- | :--- | :--- |
| **運用モード・認証・アクセス権** | 現在の運用モードが Mode A / B / C-1 / C-2 のいずれか、Firebase ログイン済か、オーナーロック一致か、メール認証済か、オンライン接続中か | BYO Firebase 公開設定の必須キー形式、運用モード識別子の妥当性、Firestore ルール違反時の型安全エラー変換 |
| **金庫セッション・鍵状態** | 金庫が解錠済か、自動ロック期限を過ぎたか、パスフレーズ変更フロー中か、対象事案が選択されているか | 鍵長（32byte）・Nonce/IV長・AAD 正規化形式・24語チェックサム整合・Argon2id パラメータ安全下限・途中失敗時 Zeroize |
| **共通⇄事案別 移設** | ユーザーが移設・独立コピーのいずれを選択したか、確認モーダルで承認されたか、対象クラウドが同期対象か | 他事案からの参照残存有無（移設ブロック判定）、2フェーズ移設ステップ順序、再暗号化前後の原本ハッシュ一致 |
| **証跡・文書・加工** | 原本登録か文書昇格か、ゴミ箱表示中か、どの証跡を出力対象に含めるか | ID 形式・重複 SHA-256 検出・黒塗り座標 `[0,1]` 範囲・黒塗り理由非空・黒塗りページのラスタライズ必須判定・`DOC` 版整合 |
| **契約・金銭・損害金** | どの事案の請求額を計算対象にするか、遅延損害金計算の基準日（呼び出し元から注入） | 金額の非負整数円制約、日付妥当性（月末クランプ）、うるう年/端数切捨て規則、残高検算差分、M:N 充当上限、60万円上限・印紙代区分 |
| **時系列・監査・期限・グラフ** | どのビュー（時系列／人物別／組織図／相関図／ノード）を表示中か、現在日時（注入） | 6段階精度と日時文字列整合、LexoRank 順序キー単調性、`auditHistory[]` 追記専用不変性、循環親子検知、根拠なし関係線・孤立主張検知 |
| **仮名化・5大漏洩ガード** | ライブ仮名表示トグルが ON か、出力時に仮名化が選択されたか、AI 送信先が外部クラウドかローカルか | 辞書優先合成（事案優先）、最長一致単一パス置換、トークン往復復元整合、残存 PII パターン検知、URL 実名非含有、未黒塗りサムネイル保護判定 |
| **AI・e-Gov・出力・共有** | BYO-AI が登録済か、ユーザーが出力立場（中立/原告/被告）や共有方式（リンク/オフラインHTML/対面）を選択したか、確認承認済か | SSRF 禁止アドレス遮断、e-Gov JSON/XML 構造妥当性、枝番連番整合、内容証明20字×26行＆不許可文字、mints 100文字/200MB 分割、共有鍵長・期限・単調上限 |

---

## 3. 大枠3抽象層 × プロジェクト内サブ層マッピング

[設計・開発原則 §4](./norms/ENGINEERING_PRINCIPLES.md) に基づき、大枠の 3抽象層と各層内のプロジェクトサブ層を定義する。抽象層間の依存は **上位から下位への一方向のみ** 許可する。

```text
[1] survival-arbiter（生存調停層）
    ├─ A-01: ClientBootstrapAndErrorBoundary（src/main.tsx, src/App.tsx）
    └─ A-02: ZeroLogHttpServerBoundary（server.ts, server/app.ts, api/index.ts）
          │
          ▼
[2] orchestrator（調停層）
    ├─ 調停サブ層（O-01〜O-07：src/orchestrators/*）
    └─ UIプレゼンテーションサブ層（React Views / Custom Hooks：src/components/*, src/hooks/*）
          │
          ▼
[3] pure-logic-boundary（純粋論理・境界防壁層）
    ├─ 純粋 UI 部品サブ層（U-01〜U-16, U-28：src/components/pure/*）
    │     （複合ドメイン純粋 UI。U-17〜U-27 基礎部品＋Domain 契約のみ参照）
    ├─ UI 基礎部品サブ層（U-17〜U-27：src/components/primitives/*）
    │     （生 HTML コントロール・モーダル/ドロワー/メニュー/シートタブバー/メッセージドックの単一正本基礎層）
    ├─ 境界防壁アダプタサブ層（B-01〜B-17：src/adapters/*, src/workers/*）
    │     │  （Boundary は同層内の Domain/Policy のみ参照可。他 Boundary 間の無秩序な相互依存は禁止）
    │     ▼
    └─ 純粋ドメイン・ポリシーサブ層（D-01〜D-37：src/domain/*）
          （外部I/Oゼロ・暗黙時刻/乱数ゼロ・全エラーを Result<T, DomainError> で返却）
```

### 層間依存・純粋性の機械検証ルール
- `D-01〜D-37`（`src/domain/*`）: 同一サブ層内の契約・純粋部品のみ参照可。`fetch` / IndexedDB / Firestore / DOM / `fs` / `Date.now()` / 引数なし `new Date()` / `Math.random()` / `crypto.getRandomValues()` を全面禁止（時刻・乱数はポート注入。暦日計算の `new Date(Date.UTC(...))` のみ許可）。
- `U-17〜U-27`（`src/components/primitives/*`）: Domain 型契約・正本定数および同一 `primitives/` 内のみ参照可。`src/components/pure/*` への逆流参照、`src/store/*`/`orchestrators/*`/`adapters/*`/`hooks/*` 参照、`window.`/`document.`・暗黙時刻/乱数・生 HEX/rgba・生 z-index・`rounded-full`・`border-l-4` を全面禁止。
- `U-01〜U-16, U-28`（`src/components/pure/*`）: `U-17〜U-27` 基礎部品・Domain 型契約・正本定数・純粋ロジックおよび同一サブ層内純粋 UI 部品のみ参照可。生基礎 HTML コントロール直書き・ハードコーディング・Store/Adapter 参照を全面禁止（`REQ-155`, `REQ-156`, `REQ-181`）。
- `B-01〜B-17`（`src/adapters/*`, `src/workers/*`）: `src/domain/*` のみ参照可。`orchestrator` / `components` / `hooks` への逆流依存を禁止。外部例外はすべて境界で捕捉し `Result<T, DomainError>` へ変換する。
- `O-01〜O-07`（`src/orchestrators/*`）: `D-*` と `B-*` を組み合わせ、外部コンテキスト判定（早期リターン・ガード句）と実行順序のみを記述する。暗号詳細・金銭計算・APIプロトコル詳細を直接記述しない。
- UI コンテナ / Hooks（`src/components/*`［`pure/`・`primitives/` 除く］, `src/hooks/*`）: `O-01〜O-07`・ポリシー部品・純粋 UI 部品（`U-01〜U-16, U-28`）・基礎 UI 部品（`U-17〜U-27`）へ操作・描画を委譲し、`src/adapters/*` への直接インポート・基礎部品外での生 `<button>`/`<input>`/`<select>`/`<textarea>` 直書き（`[UI/FOUNDATION-ONLY]`）・カタログ/色/z-index の直書きを禁止する。

---

## 4. 全91責務部品カタログ（Step 4〜6：拡張 CRC 定義・v2.6 Phase 1 起草済）

### 4.1 生存調停層（`survival-arbiter`：2部品）

| ID | 部品名 | 責務（1文） | 非責務 | 協調部品 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A-01** | `ClientBootstrapAndErrorBoundary` | PWA クライアントを起動し、未捕捉の致命例外を React Error Boundary で捕捉して安全な復旧導線を表示する。 | 業務フロー判断、暗号演算、データ永続化。 | `O-01`, `O-05`, UI Shell | フロントエンド起動基盤・ホスティング形態変更時 |
| **A-02** | `ZeroLogHttpServerBoundary` | Express / Vercel Serverless の HTTP 生存境界を提供し、SSRF 検証済みの `/api/ai/relay` のみを完全無ログ・安全クランプ済タイムアウト（既定 120 秒・`15..300` 秒）・`ABORTED → 499` マッピングで中継する。 | 平文データ保存、APIキー保管・ログ出力、業務ロジック。 | `D-31` | サーバーレス基盤（Vercel / Cloud Run 等）変更時 |

---

### 4.2 純粋ドメイン・ポリシー部品サブ層（`pure-logic-boundary` / Domain：37部品）

すべて **外部 I/O ゼロ・時刻/乱数引数注入・`Result<T, DomainError>` 返却・YAGNI 否定による契約完全実装** とする。

#### グループ A：暗号・鍵階層・双方向移設・完全性（`D-01〜D-04`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-01** | `CascadeAeadCipher` | 注入済 Nonce/Salt と HKDF-SHA-512 独立2鍵・固定パディング・全コンテキスト結合 AAD により、`AES-256-GCM × XChaCha20-Poly1305` 二重カスケード暗号化・復号およびバッファ Zeroize を行う。 | 鍵の保管、ストレージ I/O、CSPRNG 暗黙呼出、ハッシュ照合。 | 使用する鍵の選択、処理タイミング。 | 鍵長32byte、Salt/IV/Nonce長、パディングブロック整合、AAD非空、認証タグ改ざん拒否、中間鍵 Zeroize。 | `encryptCascade`, `decryptCascade`, `canonicalizeAad`, `zeroize` | 暗号スイート更新（例：耐量子KEM併用）時 |
| **D-02** | `DualHashDigestEngine` | バイト列から `SHA-256` / `SHA-512` 二重ハッシュダイジェストを算出し、定数時間比較による改ざん・重複照合を行う。 | 暗号化/復号、ファイル I/O、原本メタデータ管理。 | ハッシュ対象バイト列の読み込み。 | 入力バイト列妥当性、16進小文字長（64/128文字）検証、定数時間等値比較。 | `computeDualHash`, `verifyDualHash`, `constantTimeEqual` | ハッシュアルゴリズム世代更新（例：SHA-3追加）時 |
| **D-03** | `KeyHierarchyEngine` | 3層鍵階層（`MVK → GLK / CK / SK → 独立DEK`）のラップ/アンラップ、24語リカバリーキー符号化/復号、パスフレーズ変更時 MVK 再ラップ、途中失敗時 Zeroize を遂行する。 | Argon2id Worker 実行、Firestore/IDB 通信、自動ロックタイマー制御。 | 解錠/再ラップの実行判断、ユーザー認証状態。 | 鍵階層コンテキスト一致、24語語彙・チェックサム検証、失敗時確保済全鍵バッファ Zeroize。 | `initializeKeyHierarchy`, `unlockKeyHierarchy`, `wrapKey`, `unwrapKey`, `rewrapMvk`, `encodeRecoveryKey`, `decodeRecoveryKey` | 鍵階層モデル変更・24語規約変更時 |
| **D-04** | `CrossCaseMigrationPlanner` | 人物(`ACT`)・法令(`LAW`)・PII辞書・基礎書類(`E`/`DOC`)・テンプレート/AI指示集の共通(`GLK`)⇄事案(`CK`)および事案間(`CK_A ⇄ CK_B`)の双方向移設・独立コピー計画に加え、事案ワークスペース丸ごとの完全コピー（ディープコピー：`CK_new` 独立発行・原本証跡 `'evidence-blob'` と Office 文書 `'office-doc'` の厳密 AAD 決定・ゴミ箱除外時のグラフノード/エッジ整合フィルタ・容量増加注意メッセージ算出・共有リンク全リセット）の純粋実行計画を生成する。 | 実際の暗号化実行、クラウド書込、確認モーダル表示。 | 移設/複製モード・対象方向（共通→事案／事案→共通／事案間）選択、ディープコピー実行オプション（`includeTrash`/`includeAiChatHistory`）、ユーザー承認。 | 共通→事案移設時の他事案参照ゼロ保証（残存時は `REFERENCED_BY_OTHER_CASE`＋独立コピー誘導）、事案間移設時の異事案検証・移設前後ハッシュ一致検証、ディープコピー時の新旧 `caseId` 非同一・重複 Blob 排除・種別別 `sourceAad`/`targetAad` 厳密一致（旧 `'blob'` 排除）・`includeTrash: false` 時の除外エンティティ関連グラフノード/エッジ連動除外・`shares` 強制空配列・容量増加注意文言（内部 ID ゼロ）生成。 | `scanCrossCaseReferences`, `planMigration`, `verifyReencryptedCommit`, `resolveBlobAadSpec`, `filterGraphForWorkspaceDeepCopy`, `planWorkspaceDeepCopy` | 共有・隔離モデル変更時 |

#### グループ B：統一 ID・逆引き・横断検索（`D-05〜D-06`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-05** | `UnifiedIdAndBacklinkEngine` | 全11種統一 ID（`CTX-NNN`・`EVT-UNDATED-NNNN`・旧 `EVT-YYYYMMDD-<id>` 読込互換含む）・サブアンカー（`@mm:ss`/`#pN`/`#rowN`/`#clauseN`/`#heading`/`#artN-pM`/`vN`）・枝番（`-1,-2`）の形式検証・採番・全11種エンティティ横断逆引きグラフ構築/クエリ・論理削除時の参照影響判定を行う。 | UI 表示、永続化、全文検索ランキング。 | どの事案スコープで採番・照会するか。 | 全11種正規表現厳密一致（旧 `EVT` 互換読込許可）、単調連番（欠番再利用禁止）、自己参照・不正アンカー拒否、被参照/参照先両方向の決定論ソート・削除対象への残存参照列挙。 | `validateEntityId`, `parseSubAnchor`, `formatReference`, `allocateNextId`, `buildBacklinkGraph`, `queryBacklinksForEntity`, `evaluateSoftDeleteImpact` | ID 体系・サブアンカー・逆引き仕様拡張時 |
| **D-06** | `VaultSearchIndexEngine` | メモリ上のドキュメント群から表示モード（`real-name` / `pseudonym`）別に独立した横断検索インデックスを構築し、全11種 ID（`CTX-` 含む）・サブアンカー・本文キーワードによる決定論的検索およびフォーカス遷移先解決を行う。 | 永続インデックス保存、DOM 描画、復号処理、ライブ仮名トグル状態の保持。 | 金庫解錠済であること、`O-02` が表示モード別の独立インデックスを構築・選択すること。 | 空クエリ正規化、スコア決定論性、インデックス内の `indexMode` 整合、全11種 `EntityKind`→`WorkspaceSubTabId` 固定写像。 | `buildSearchIndex`, `querySearchIndex`, `resolveFocusRoute` | 全文検索方式（形態素・N-gram等）差し替え時 |

#### グループ C：証跡完全性・非破壊加工・文書版管理・Markdown Canvas（`D-07〜D-10`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-07** | `EvidenceIntegrityEngine` | 客観証跡（`E-`）の原本不変性（SHA-256/512 重複検知・一括再検証判定）、パスワード保護 PDF 警告評価、およびゴミ箱論理削除/復元状態遷移を検証・記録する。 | バイナリ読込、ハッシュ計算 I/O、UI 警告表示。 | 再検証対象一覧の供給、確認承認。 | 原本ハッシュ不変（上書き禁止）、同一ハッシュ重複検知、パスワード保護 PDF 時の提出前解除警告フラグ付与、状態遷移整合。 | `detectDuplicateEvidence`, `evaluateBatchReverification`, `assessPasswordProtectedPdf`, `transitionEvidenceTrashState` | 原本保全・再検証監査基準変更時 |
| **D-08** | `RedactionRecipeEngine` | 原本非破壊の加工レシピ（黒塗り・理由＆根拠法令 `LAW-` 記録・赤枠・矢印・テキスト注釈・EXIF除去・A3/A4分割・複数スクショ配置）を検証し、黒塗りページのラスタライズ焼き込み必須判定・非黒塗りページの透明 OCR 層判定・証拠説明書加工サマリを生成する。 | PDF/画像バイナリ描画、Canvas 操作、OCR 実行。 | 加工対象ページの選択、出力実行判断。 | 座標 `[0,1]` 範囲・幅高さ正値・ゼロ長矢印拒否・注釈200字＆`#RRGGBB`検証、黒塗り理由非空、黒塗り1箇所以上＝ラスタライズ焼き込み必須（テキスト層除去）、非黒塗り＝透明OCR層推奨、スクショ結合時の無加工A4推奨警告。 | `validateRedactionRecipe`, `planPageProcessingModes`, `summarizeProcessingForBrief` | 裁判所提出加工要件・黒塗り規格変更時 |
| **D-09** | `DocumentRevisionEngine` | 作成文書（`DOC-`）の版スナップショット履歴・巻き戻し、Word/Excel チェックアウト/チェックイン版整合、Google Docs/Sheets リンク保全、共通テンプレート＆AI指示プロンプト集の双方向変換（雛形化⇄個別化）、および不変証跡（`E-`）への確定昇格パッケージ生成を遂行する。 | ファイルダウンロード/アップロード、Office パース、PDF 変換。 | チェックアウト/昇格/テンプレート変換の実行指示、注入時刻。 | 版番号単調増加、チェックイン時の原本ハッシュ変化検証、テンプレート種別 `ReusableTemplateKind`（`'document-template' \| 'ai-prompt'`）＆残存 PII 検知、昇格元 `DOC` と昇格先 `E-` の双方向トレース記録、原本不変保証。 | `appendRevision`, `rollbackToVersion`, `markOfficeCheckedOut`, `validateAndApplyOfficeCheckin`, `buildPromotionToEvidencePlan`, `buildDocumentFromTemplate`, `buildTemplateFromDocument`, `buildTemplateFromAiPrompt`, `applyAiPromptTemplate` | 文書ライフサイクル・テンプレート・昇格仕様変更時 |
| **D-10** | `MarkdownCanvasDiffEngine` | 原文 Markdown と AI 提案の構造 Diff を算出し、ハンク単位の部分承認/却下マージ、全11種 ID 引用検証、および出力時の引用自動置換を行う。 | AI 通信、エディタ DOM 制御、文書永続化。 | AI 提案テキストの取得、ユーザー承認ハンク一覧。 | 行範囲重複・境界外ハンク拒否、未解決 ID 引用の明示的警告、決定論的マージ結果。 | `computeCanvasHunks`, `applyCanvasHunkDecisions`, `extractAndValidateCitations`, `renderCitationsForOutput` | Diff アルゴリズム・Markdown 引用記法変更時 |

#### グループ D：マルチチャット差分抽出（`D-11`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-11** | `MultiChatDiffEngine` | 拡充 12 種チャット媒体（LINE・SMS・Google Chat・Slack・Discord・Microsoft Teams・Chatwork・メール・X/Instagram DM・その他・未分類等）のログをタイムゾーン明示正規化し、同一秒連投保護アンカーによる重複除外・新規差分抽出・改変/削除検知・人物エイリアス名寄せ候補生成を行う。 | ファイル読込、文字コードI/O、保存処理。 | 対象サービス種別・基準タイムゾーン指定。 | タイムゾーン明示必須、同一秒連投の順序・件数保護、既存発言との改変/削除差分検知、`MSG-YYYYMMDD-NNNN` 整合。 | `parseChatTranscript`, `diffChatMessages`, `suggestActorAliases` | 新規チャット媒体フォーマット追加・分離時 |

#### グループ E：契約・金銭台帳・法的請求算定（`D-12〜D-13`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-12** | `ContractPaymentLedgerEngine` | 拡充 10 種支払方式（一括・毎月分割・隔月・四半期・半年・年次・出来高・従量・その他・未分類）の契約条件（`AGR-`）からの支払予定 `TX-` 展開（月末クランプ付）、拡充 16 種取引種別を含む通帳明細の自動残高検算、M:N 予定⇄実績充当突合、および支払経過・未払残高一覧表データを算出する。 | CSV/XLSX ファイル I/O、OCR 実行、法定利率・印紙代算定。 | 対象契約と実取引一覧の供給。 | 金額すべて非負整数円、約定日 1〜31 の月末クランプ、残高検算（前期残高±入出金＝現在残高）不一致検知、充当合計≦予定/実績金額。 | `expandPaymentSchedule`, `auditPassbookBalances`, `reconcileTransactionsMn`, `buildPaymentLedgerTable`, `parsePassbookOcrText` | 充当規則（法定充当・指定充当等）拡張時 |
| **D-13** | `StatutoryClaimCalculator` | 厳密整数円演算により、法定/約定遅延損害金（うるう年設定・1円未満切捨て）、少額訴訟60万円上限の一部請求判定、および訴額に応じた収入印紙代を算出する。 | 取引台帳管理、現在日時の暗黙取得、Excel/PDF 書出。 | 計算基準日の注入、適用利率・うるう年モード選択。 | 元本・利率(bps)・日数の非負整数制約、年率法定上限/入力検証、1円未満切捨て、60万円超過時の一部請求/通常訴訟案内判定、民訴費用法別表準拠の印紙代。 | `calculateDelayDamages`, `evaluateSmallClaimsCap`, `calculateCourtStampFee` | 民法法定利率（3年見直し）・民訴費用法改正時 |

#### グループ F：多尺度時系列・監査履歴・法的期限・事実グラフ・組織/人物相関図（`D-14〜D-18`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-14** | `MultiScaleTimelineEngine` | 統一日時表現（暦日 5 精度＋範囲・相対 4 種 `between`/`after`/`before`/`around`＋`unknown`・ハイブリッド日時/記録アンカー・全 9 種エンティティ対応）の検証・後方互換実効解決・人間向けタイトル最優先ラベル整形、関係マップの時系列関連 2 種エッジ（`timeline-next`/`causes`）限定双方向同期計画（非時系列 10 種完全保護・Plan A 未配置非自動配置・`causes` 非自動削除）、LexoRank 中点採番、時期不明推定レンジ、適応経過期間、および確定行＋存在可能範囲行の統合テキスト年表投影を純粋算出する。 | `Date.now()` 暗黙参照、UI 描画、監査履歴管理、関係マップ座標計算（`D-34`）、エッジ永続化（`O-07`）。 | 時系列へ統合する全 9 種エンティティ群・仮名適用済タイトル辞書・配置済ノード ID 集合の供給。 | 自己参照・`between(dateA > dateB)`・不正暦日の拒否、暦日確定レコードへのエッジ上書き禁止、`timeline-next`/`causes` 以外の非時系列 10 種エッジ無改変、`update` 端点変更時の直列マージ決定論性、LexoRank 厳密単調性、異粒度間の誠実な最小〜最大経過期間算出。 | `projectUnifiedTimeline`, `projectUnifiedTimelineWithRanges`, `generateMidpointLexoRank`, `computeEstimatedRangeForUnknown`, `formatAdaptiveElapsedDuration`, `validateTemporalExpression`, `resolveEffectiveTemporalExpression`, `formatTemporalExpressionLabel`, `planTemporalToEdgeSync`, `planEdgeToTemporalSync` | 時系列日時表現・順序キー・エッジ同期規則変更時 |
| **D-15** | `ImmutableAuditTrailEngine` | 出来事（`EVT-`）およびメモの作成・追記・修正に対するイミュータブル編集差分監査履歴（`auditHistory[]`）を追記・検証し、経緯書添付用の変更履歴サマリを生成する。 | 永続化、時刻暗黙取得、UI 差分描画。 | 編集アクションの実行、注入タイムスタンプ。 | 過去エントリの削除・改変禁止（追記専用）、連番・時刻単調性検証、フィールド単位の変更前/変更後差分記録。 | `appendAuditEntry`, `verifyAuditTrailIntegrity`, `formatAuditSummaryForBrief` | 監査ログ形式・ハッシュ連鎖強化時 |
| **D-16** | `LegalDeadlineEngine` | 正規 11 種期限カテゴリ正本カタログ（消滅時効・裁判期日・控訴/上告・書面提出・支払期限・異議申立・調停/和解・内容証明応答・行政不服・保全/執行・その他）および旧エイリアス正規化（`normalizeCategory`）に基づき、法的期限・期日（`DDL-`）の起算出来事・根拠法令からの満了日計算、基準日からの残日数カウントダウン、および切迫アラート水準を判定する。 | `Date.now()` 暗黙参照、通知送信、法律判断断定。 | 計算基準日の注入、対象事案の期限一覧。 | 起算日・満了日の暦日妥当性、残日数整数演算、期限超過/切迫/余裕の確定的分類、免責フラグ付与。 | `evaluateDeadlines`, `computeRemainingDays`, `classifyUrgency`, `listDeadlineCategoryCatalog`, `normalizeCategory` | 時効起算ルール・通知閾値体系変更時 |
| **D-17** | `FactEvidenceGraphEngine` | 全11種エンティティ統合ノードグラフ（`context` 含む）の構造整合（`knownActorIds` による案 A 人物間 `ACT-↔ACT-` エッジの非宙ぶらりん許可含む）、全12種エッジ・複数平行/逆方向エッジ（自己ループ禁止・同一方向完全重複のみ拒否）・矢印方向/アンカー方式/期間(`periodLabel`)/根拠参照(`basisRefs`)検証、3値 `ClaimSide`（`self-claim` / `opponent-allegation` / `neutral`・`neutralClaimCount`）対応の孤立主張検知、案 A 人物属性タグ抽出（`ACT↔ACT` 関係線保全）、および AI 検証フラグの紐づけを検証・算出する。 | SVG/Canvas 描画、物理レイアウト計算、組織図階層管理。 | グラフ表示フィルタ、対象事案データ、`knownActorIds`。 | 存在しないノード間エッジ・自己ループ拒否（有効 `knownActorIds` に含まれる `ACT-` 端点は許可）、同一 `(fromId,toId,kind,normalizedLabel)` 完全重複のみ防止（異種・異ラベル・逆方向複数本許可）、全12種 `FactGraphEdgeKind`・3値 `ClaimSide` 厳密検証、裏付け証跡ゼロの主張（`CLM`）の孤立警告抽出。 | `validateAndAddEdge`, `updateEdge`, `auditFactGraph`, `attachVerificationFlag`, `validateClaimRecord`, `summarizeClaimsAndAdmissions`, `projectAndNormalizeLegacyActorEdges` | グラフ推論・論証構造モデル拡張時 |
| **D-18** | `OrgAndRelationChartEngine` | 事実ベースの階層型「組織図」（循環親子検知付）とネットワーク型「人物相関図」（根拠 ID 検証・根拠なし「要裏付け」警告）、人物別ビュー横断集約、および決定論的 Mermaid コード／関係一覧表を生成する。 | SVG/PNG レンダリング、仮名化辞書管理、永続化。 | 選択人物・仮名モード適用済ラベルの供給。 | 組織図の循環親子・自己親検知、関係線期間（開始≦終了）検証、根拠 ID 未設定関係線への「要裏付け」警告、Mermaid 構文エスケープ。 | `auditOrgHierarchy`, `auditRelationEvidence`, `aggregateActorView`, `generateMermaidAndRelationTable` | 図表記法（Mermaid / Graphviz 等）変更時 |

#### グループ G：仮名化・5大実名漏洩ガード（`D-19〜D-20`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-19** | `PseudonymMappingEngine` | 共通/事案 PII 辞書と人物マスタ（事案側優先）を合成し、最長一致単一パス置換・AI 送受信トークン往復復元・残存 PII（電話/メール/口座/住所等）警告検知・共通⇄事案＆事案間（`case-to-case`）の双方向移設/独立コピーおよびインライン編集を遂行する。 | AI 通信、DOM 制御、進捗キュー管理。 | 仮名化実行の有無、共通/事案辞書の供給、移設方向選択。 | 事案側優先合成、最長一致かつ多重置換防止（単一パス）、トークン衝突禁止、残存 PII パターン漏れ検出、移設前後整合。 | `mergeRules`, `applyPseudonyms`, `tokenizeForAiRoundTrip`, `restoreAiTokens`, `detectResidualPii`, `resolveActorCaseOverride`, `applyRuleScopeMigration`, `applyCaseToCaseRuleMigration`, `updateRuleInList` | PII 検知ルール・トークン規約変更時 |
| **D-20** | `LiveLeakGuardPolicy` | 仮名保護下の 5大実名漏洩ガード（①中立タブタイトル生成、②進捗・エラー文言の無条件マスク、③未黒塗り画像/PDF サムネイル保護判定、④URL 非含有検証、⑤残存 PII 警告統合）を無条件の純粋プライバシー保護ポリシーとして遂行する。 | `document.title` 直接書換、UI ぼかし CSS 描画、ライブ仮名 ON/OFF や一時解除状態の保持（`O-05` の責務）。 | 仮名保護を適用すべき場面の判定と一時解除状態の管理（`O-05`）。 | 中立タブタイトル定数返却、実名/事案名ゼロ露出、未黒塗り画像/PDF のぼかし必須判定、URL パス/クエリへの実名混入拒否。 | `resolveNeutralDocumentTitle`, `sanitizeOperationalText`, `evaluateThumbnailShield`, `auditUrlForLeak` | 漏洩防止ポリシー拡張（第6ガード追加等）時 |

#### グループ H：e-Gov 法令パーサー・事件類型別ガイド（`D-21〜D-22`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-21** | `EgovLawParser` | e-Gov 法令 API v2 の JSON/XML 応答を正規化法令ツリー・条文アンカー（`#artN-pM`）・改正履歴・公式出典表記へ変換する。 | HTTP 通信、キャッシュ永続化、AI 法令解説生成。 | 取得済の API 応答ペイロードの供給。 | 必須法令識別子・条文構造検証、JSON/XML 不正構文時の型安全エラー、デジタル庁 e-Gov 出典表記の欠落禁止。 | `parseLawSearchResponse`, `parseLawFullTextJson`, `parseLawFullTextXml`, `formatOfficialAttribution` | e-Gov API v3 等へのスキーマ移行時 |
| **D-22** | `DisputeProcedureGuideEngine` | オフライン完結で、正規 21 紛争類型正本カタログ（`CANONICAL_DISPUTE_TYPE_CATALOG`・既存13キー互換＋新規8類型・カテゴリグループ付）および旧互換/誤記 10 エイリアス正規化（`normalizeDisputeType`）・必要証拠チェックリスト不足警告・少額訴訟年間10回上限案内・全国 705 庁（簡裁 438・地裁本庁 50・地裁支部 203・高裁 14）公式裁判所プリセット検索・手入力補正・予納郵券目安を提供する。 | 外部 HTTP 通信、AI 分析、法的判断の断定。 | 対象事案の紛争類型・保有証跡・検索フィルタ・選択モード。 | 全 21 類型重複ゼロ＆10 旧エイリアス安全正規化、必須書類の不足自動警告（`unset` 時汎用案内）、少額訴訟年間利用回数上限（10回）判定、全国 705 庁重複ゼロ＆全 47 都道府県網羅・JIS 順整列、弁護士法72条免責注記の同梱。 | `listDisputeTypeCatalog`, `normalizeDisputeType`, `evaluateChecklist`, `evaluateSmallClaimsAnnualLimit`, `searchSummaryCourts`, `searchCourts`, `listPrefectures`, `getCourtCatalogStats`, `resolveSummaryCourtSelection` | 紛争類型拡充・全国裁判所管轄/郵券マスタ改定時 |

#### グループ I：立場別出力・内容証明・mints/TreeeS 整形（`D-23〜D-25`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-23** | `ExhibitNumberingAndBriefEngine` | 出力立場（中立/原告/被告）×実名/仮名に基づき、枝番付号証採番（`資料1-1` / `甲第1号証の1` / `乙第1号証の1`）、証拠説明書構造、認否一覧、実 `CLM-` 認否連動の被告答弁書草案、および対面プレゼン用表示モデルを生成する。 | PDF/ZIP 書出、ダウンロード I/O、原本書換。 | 出力立場・実名/仮名切替・対象証跡・実 `CLM-` 主張一覧の供給。 | 枝番グループ連番整合、未黒塗り画像への仮名出力時実名映り込み警告、証拠説明書必須項目（原本ハッシュ・最終再検証日時・加工理由・根拠法令・監査履歴サマリ）完備、被告答弁書の `admit/deny/unknown/partial` 全件反映＆未登録時注記。 | `assignExhibitsWithBranches`, `buildEvidenceDescriptionModel`, `buildAdmissionDenialTable`, `buildDefendantAnswerDraft`, `buildPresentationViewModel` | 裁判書面様式・号証表記基準変更時 |
| **D-24** | `CertifiedMailFormatter` | 書面内容証明郵便規格（書記素単位 20字×26行・不許可文字検知）および e内容証明規格（A4縦横・10.5〜145pt・余白15mm/70mm・5枚上限・当事者必須・JIS文字＆図表禁止検査）を完全分離して検証・計画算出する。 | ファイル出力（`B-10`/`B-15`）、郵送手配、仮名化実行（`D-19`）。 | 整形対象本文・書式入力（必要に応じ仮名化済）の供給。 | 書面は厳密 20字×26行＆不許可文字警告、e内容証明は 5枚上限・15mm/70mm余白・10.5〜145pt・当事者必須・JIS/禁止構造の決定論判定。 | `formatCertifiedMail`, `getDefaultECertifiedMailSettings`, `evaluateECertifiedMail` | 日本郵便・e内容証明規格改定時 |
| **D-25** | `MintsSubmissionPlanner` | mints / TreeeS 提出規約に基づき、拡張子含め厳密100文字以内リネーム、A4/A3 規格適合判定、200MB 単位バッチ分割計画、400/10,000字貼付テキスト検証、および多数当事者 CSV データを生成する。 | ZIP/PDF バイナリ生成、ファイル I/O。 | 提出対象ファイルメタデータ一覧の供給。 | 制御文字・禁止記号除去、拡張子含め厳密100文字以内＋重複ファイル名回避、1バッチ厳密200MB上限（単体超過時エラー）、CSV セルインジェクション防御。 | `planMintsBatchSubmission`, `sanitizeMintsFileName`, `validateMintsPasteLimits`, `buildMultiPartyCsv` | 裁判所 mints / TreeeS 提出技術仕様改定時 |

#### グループ J：マルチクラウドルーター・競合解決・バックアップ・限定共有・設定・SSRF 防御（`D-26〜D-31`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-26** | `MultiCloudStorageRouter` | 各クラウド（Google Drive / Dropbox / R2 / IndexedDB）の残容量・上限・優先度から保存先ルーティング・フェイルオーバー・クラウド間データ移行計画・孤立 Blob 抽出を決定する。 | OAuth 認証、HTTP 送受信、IndexedDB 操作。 | 利用可能プロバイダ一覧と最新残容量の供給。 | 必要容量＋安全マージン判定、全プロバイダ容量不足時の明確なエラー、現行参照マニフェストに存在しない孤立 Blob の厳密抽出。 | `selectStorageRoute`, `planCloudMigration`, `detectOrphanBlobs` | クラウド配分ポリシー・ストレージ種別追加時 |
| **D-27** | `SyncConflictResolver` | オフライン/マルチデバイス同期時のリビジョン番号・ETag・更新ハッシュ比較による高速前進／非破壊競合コピー保全／マージ要確認判定、オフラインキュー重複統合、および暗号化鍵ヘッダー（`vault-config`）の決定的マージ計画（Tombstone-Wins 消去追従・新規事案アンラップ対象抽出・リモートパスフレーズ/Argon2id 変更検知時安全ロック誘導）を行う。 | ネットワーク同期実行、UI 競合ダイアログ表示、暗号復号/アンラップ実行。 | ローカル・リモート双方のメタデータおよび復号済鍵ヘッダースナップショット供給。 | リビジョン単調性検証、データ上書き損失ゼロ、鍵ヘッダーのテナント不一致拒否（`INVARIANT_VIOLATION`）・プロトタイプ汚染拒否・`shreddedCaseIds` 和集合優先（Tombstone-Wins）・リモート認証世代進捗時は旧セッションでの新規事案アンラップを停止し再解錠要求フラグを返却。 | `evaluateSyncState`, `coalesceOfflineQueueEntry`, `planConflictResolution`, `planVaultKeyHeaderMerge` | 競合解決・鍵ヘッダー同期アルゴリズム変更時 |
| **D-28** | `VaultBackupSerializer` | `.shokoban-vault` バイナリ暗号化コンテナ（[`docs/DATA_FORMAT_SPEC.md`](./DATA_FORMAT_SPEC.md)）のバージョン共通 14B プレフィックス・152B 外層ヘッダ・64KiB パディング・52B 内層ヘッダ＆生バイナリ原本フレーム・`manifestSha256` 定数時間検証・正規化バンドル検証・参照中 Blob キー網羅列挙を純粋同期関数で遂行する（旧 `.shokoban-vault.json` v1/v2 互換は完全廃止）。 | ファイルダウンロード/読込、外側コンテナ暗号化・DEFLATE 圧縮/展開・SemVer 双方向互換ディスパッチ（`B-16`）。 | バックアップ対象の全暗号化チャンク・全暗号化 Blob（クラウド未キャッシュ事前取得済）の供給、注入時刻。 | SemVer `1.0.0` 一致、14B/152B/52B 固定長＆ビッグエンディアン整合、末尾ゴミ禁止、禁止プロトタイプキー拒否、Base64 剥離生バイナリ長一致、`manifestSha256` 定数時間比較一致。 | `parseDataFormatSemVer`, `formatDataFormatSemVer`, `validateCanonicalBundle`, `parseContainerVersionPrefix`, `serializeOuterHeaderV1`, `parseOuterHeader`, `padOuterPlaintext`, `unpadOuterPlaintext`, `prepareInnerPayloadV1`, `assembleInnerPayloadV1`, `parseInnerHeaderV1`, `decodeAndVerifyInnerPayloadV1`, `collectReferencedBlobKeys` | バックアップ正規バンドル・ワイヤフレーム構造改定時 |
| **D-29** | `ScopedSharePolicyEngine` | 使い捨て共有鍵（`SK`）による限定 E2EE 共有のパッケージ契約・URL `#key=` フラグメント生成/解析・任意パスコード KDF 結合・閲覧権限/期限/単調回数上限の不変条件を検証する。 | Firestore 通信、HTML ファイル書出、暗号化 Worker 実行。 | 共有モード選択、現在時刻の注入、オーナー確認。 | 鍵の URL クエリ非含有（`#fragment` 限定）、`maxViews` 範囲（1〜100）、有効期限未来日、失効/上限到達時の終端状態判定。 | `validateScopedShareSpec`, `buildShareUrlWithFragment`, `parseShareFragmentKey`, `derivePasscodeBoundShareKey`, `evaluateShareAccessState` | 共有トークン規約・パスコードKDF方式変更時 |
| **D-30** | `VaultConfigPolicy` | 金庫運用設定（Mode A/B/C-1/C-2 遷移制約、Argon2id メモリ/反復安全下限、自動ロック時間範囲＆5 段階プリセット `5 / 15 / 30 / 60 / 120` 分［パスフレーズ不要即時切替］、バックグラウンド自動ロック 4 段階設定 `disabled` / `immediate` / `1m` / `5m`［既定 `'5m'`・パスフレーズ不要切替・`visibilitychange` 評価］、マスターパスフレーズ再認証猶予プリセット `always`/`5m`/`15m`/`30m`/`until-lock` の有効性・厳格化時セッション破棄、2 種セキュリティタイマーの役割対比記述子 `describeSecurityTimerRoles`、保護操作別認証要否判定 `evaluateProtectedActionReauth`、ロック方式 2 種記述子 `listLockModeDescriptors`、配色切替緩やかフェード時間 `resolveThemeTransitionTiming`、3段階フォントサイズ正本カタログ `DISPLAY_FONT_SIZE_CATALOG` ＆ 未解錠非機密表示プリファレンス 2 項目限定の検証/JSON解析/シリアライズ［`DISPLAY_PREFERENCE_STORAGE_KEY`］、BYO Firebase 公開設定構造）を検証・正規化する。 | Firebase 初期化、永続化（`B-02` / `B-17`）、認証実行、Argon2id Worker 実行。 | 設定変更操作の受付、対象アクション種別、視覚軽減設定、タブ非表示時刻＆現在時刻・再認証済タイムスタンプ注入。 | Argon2id 安全下限（低性能端末フォールバック下限割れ拒否）、自動ロック秒数境界＆5プリセット昇順一意、バックグラウンド自動ロック 4 方針検証＆経過時間判定、2種タイマー役割説明文の内部 ID ゼロ、再認証プリセット切替はパスフレーズ不要（厳格化/`always`時は既存セッション即時破棄）、完全消去は常時認証必須、非機密表示プリファレンスは `{ darkMode, fontSize }` 2 キー厳格限定＆プロトタイプ汚染/1024文字超過拒否＆PII 1 バイトも平文出力禁止、BYO Firebase 必須フィールド形式検証。 | `validateRuntimeConfig`, `validateByoFirebaseConfig`, `resolveSafeArgon2Params`, `listArgon2Presets`, `classifyArgon2Preset`, `validateAutoLockMinutes`, `listAutoLockPresets`, `listBackgroundLockPolicies`, `validateBackgroundLockPolicy`, `evaluateBackgroundLock`, `describeSecurityTimerRoles`, `validateFontSizePreset`, `listDisplayFontSizeOptions`, `validateDisplayFontSizeKey`, `resolveDisplayFontSizePx`, `toFontSizePreset`, `fromFontSizePreset`, `validateLocalDisplayPreferences`, `parseLocalDisplayPreferencesJson`, `serializeLocalDisplayPreferences`, `resolveSafeLocalDisplayPreferences`, `listReauthTimeoutPresets`, `validateReauthTimeoutPreset`, `evaluateReauthSessionValid`, `evaluateReauthPolicyTransition`, `evaluateProtectedActionReauth`, `listLockModeDescriptors`, `resolveThemeTransitionTiming` | 運用設定項目・再認証/自動ロック/バックグラウンド自動ロックポリシー・非機密表示プリファレンス・暗号強化基準改定時 |
| **D-31** | `RelayUrlSecurityPolicy` | BYO-AI 直接接続およびゼロログ CORS リレー（`/api/ai/relay`）の転送先 URL について、HTTPS 強制およびプライベート IP・ループバック・リンクローカル・クラウドメタデータ IP 遮断（SSRF 防御）を検証する。 | HTTP リクエスト実行、DNS 解決 I/O、API キー保管。 | ローカル LLM 直接接続（ブラウザ内）かリレー経由かの区別。 | リレー経由時は `https:` 限定、IPv4/IPv6 プライベート・`127.0.0.0/8`・`169.254.169.254`・`localhost`・資格情報埋込 URL 全面拒否。 | `validateRelayTargetUrl`, `validateLocalLlmEndpoint` | SSRF 遮断ポリシー・許可プロトコル更新時 |

#### グループ K：PWA 両 OS 導入案内・UI 動線/モーダレス窓・多角視点ノードレイアウト・対話型 AI ツール基盤・安全 Markdown AST・マルチシート管理（`D-32〜D-37`）

| ID | 部品名 | 責務（1文） | 非責務 | 外部前提（Orchestrator） | 内部不変条件（部品検証） | 主要契約概要 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **D-32** | `PwaInstallPolicy` | 明示的に渡された環境スナップショットから OS・ブラウザ種別を分類し、既インストール判定・ネイティブプロンプト可否・Android/iOS/iPadOS 別マニュアル導入手順を判別共用体として決定論的に解決する。 | `window.navigator` / `matchMedia` 参照、インストールモーダル描画、金庫暗号設定（`D-30`）。 | ブラウザ環境スナップショット取得、表示箇所とモーダル開閉制御。 | `Windows Phone` 最優先除外、iPhone (`ios`) → iPadOS デスクトップモード判定順序、`;\s*wv[;)]` WebView 検出、`isStandalone` 最優先判定、非空手順 2 件以上保証。 | `classifyEnvironment`, `resolveInstallGuidance` | OS/ブラウザ仕様変更・案内多言語化時 |
| **D-33** | `WorkspaceFlowAndWindowPolicy` | 単一統合シェルの左階層サイドバー（4 スコープ・22 項目）・独立未解錠/製品概要表示切替・左寄せ全 6 項目説明付きメニュー・モバイル下部タブバー・動的ブレッドクラム・初回ビュー決定・**厳密 3 層空間シェル 9 段階単調 `WORKSPACE_LAYER_Z_INDEX`（最背面 10 < 中間層 20/25/28 < 最前面 35/38/40/45/50、`MODELESS_BASE_Z_INDEX = 25`）**・**ポータルポップオーバー安全配置算出（`computeAnchoredPopoverLayout`：上下反転 Flip・左右クランプ Clamp・最大幅/最大高制限）**・全 11 種 `GraphNodeKind`・全 12 種 `GraphEdgeKind`・全 28 種モーダレス窓（4 配置モード切替・同時最大 6 窓・**誤画面モーダレス防止 `resolveModelessWindowLaunchPlacement` ＆ `originSheetId`**・最大化境界・`showNodeInspector: false`）・全キャンバスシート共通カメラ操作ポリシー（`zoomCanvasCamera` `0.2..3.0`・`computeFitBoundsCamera`・`evaluateInteractiveViewportWheel`・`evaluateCanvasWheelRouting`）・ライト/ダーク SVG テーマトークン・全 17 種正本カタログ＆7 ストレージキー・人間向け「タイトル最優先・ID 控えめ」ラベル整形・全 9 種コントロール視覚分類・全画面 10 種実行前ガード判定を決定論的に算出する。 | React/DOM 描画、`window.history` / `localStorage` 操作、多角視点ノード座標計算（`D-34`）、シート CRUD（`D-37`）、エンティティ CRUD・暗号化。 | ビューポート計測、コンテナクエリ（`@container`）描画、ポインタ/ホイール/キーボードイベント捕捉、9 段階 3 層空間シェル遵守。 | 4 スコープ全 22 項目重複ゼロ・内部 ID/「本体」文言禁止、同時最大 6 窓上限＆重複キー再利用、非 `relation-map`/ページタブ/作業台二次起動時の強制 `viewport` 解決、ポータルポップオーバー 4 辺ビューポート収容＆反転/クランプ決定論性、9 段階 Z-Index 厳密単調順序、全 17 種正本カタログ＆7 ストレージキー一意性、全 10 種実行前ガード決定論判定。 | `resolveEntryPageRoute`, `resolveShellPresentationMode`, `resolveOverviewPresentationMode`, `listGlobalHeaderLeftMenus`, `listMobileBottomTabs`, `listUnifiedSidebarItems`, `resolveUnifiedViewFromLegacyTarget`, `buildUnifiedBreadcrumb`, `resolveUnifiedShellInitialView`, `listNavigationDescriptors`, `listScreenWorkflowSpecs`, `resolveScreenFormDisclosure`, `resolveModeSettingsVisibility`, `listUserScenarios`, `recommendScenarios`, `listNodeContextActions`, `openModelessWindow`, `openCanvasModelessWindow`, `moveModelessWindow`, `moveCanvasModelessWindow`, `resizeModelessWindow`, `resizeCanvasModelessWindow`, `setModelessWindowPlacement`, `resizeDockedModelessWindow`, `computeMaximizedModelessBounds`, `toggleMaximizeModelessWindow`, `toggleMaximizeCanvasModelessWindow`, `resolveModelessWindowLaunchPlacement`, `computeAnchoredPopoverLayout`, `zoomCanvasCamera`, `computeFitBoundsCamera`, `evaluateCanvasWheelRouting`, `evaluateInteractiveViewportWheel`, `resolveCanvasInteractionPolicy`, `computeDraggedNodePosition`, `listToolbarButtonGroups`, `resolveInitialCanvasHudDockState`, `setCanvasHudMenuDock`, `toggleCanvasHudMenuDock`, `computeCanvasHudTopSafePx`, `resolveCanvasSvgThemeTokens`, `resolvePerspectiveSvgThemeTokens`, `formatHumanFirstEntityLabel`, `evaluateActionPreconditions` | 統合シェル IA・3 層空間シェル・ポップオーバー/ウィンドウ/共通キャンバス操作仕様・正本カタログ改定時 |
| **D-34** | `NodeMultiPerspectiveLayoutEngine` | 全 11 種エンティティノード群（`context` 含む・全 9 種 `temporalExpression` ＆未配置仮想投影 `unplaced:${refId}` 含む）・全 12 種エッジ群・デュアルフィルタ状態から、関係マップの非重複 2D 座標、複数平行/逆方向エッジのスマートアンカー・非重複ラベル座標、フィルタ後 Mermaid 出力、非ノード型 3 目的特化視点ビューモデル（`axisMode`・`rangeItems`・`displayDateLabel`・`undatedItems`）、ならびにグラフィカル時系列 SVG レイアウトおよびグラフィカル人物/組織図 SVG レイアウトを純粋算出する。 | SVG/HTML 描画、ズーム/パン操作、主張認否 CRUD（`D-17` / `O-07`）、シート管理（`D-37`）、LexoRank 年表・エッジ双方向同期計画（`D-14`）。 | 仮名適用済ラベル・代表暦日・元精度表示ラベル・`temporalExpression`・`edges`・終了日・4 値立場・現在日・ズーム範囲・選択中心人物の供給。 | 入力非破壊・決定論出力、全 11 種ノード＆全 12 種エッジ受理、重複ノード/エッジ ID 拒否、日付 0 件でも相対順序軸構築、存在可能範囲の単一点捏造禁止、右端厳密内包、循環安全組織包含ツリー構築、ヒートマップ 0..4 正規化。 | `computePerspectiveLayout`, `computeRoutedGraphEdges`, `computeEdgeLabelWidthPx`, `filterCanvasNodesAndEdges`, `exportFilteredGraphMermaid`, `projectTimelinePerspectiveViewModel`, `projectActorRelationPerspectiveViewModel`, `projectClaimsMatrixPerspectiveViewModel`, `computeGraphicalTimelineLayout`, `computeGraphicalActorRelationLayout` | 新視点・グラフィカル描画アルゴリズム・エッジルーティング方式交換時 |
| **D-35** | `AiConsultantToolEngine` | 対話型 AI 相談の MCP 型 27 ツールカタログ・公式操作ヘルプ構造化 KB・3 段階記載基準＆相対日時表現優先指針システムプロンプト・プロバイダ別実効ツールモード解決・同一ターン `tempId` 仮参照検証＆バッチ依存順トポロジカル計画・推論ラウンド設定・ツール結果 4,000 文字トリミング・3 段階安全策＆6 禁止領域ハードブロック・セッション Compaction・過去ログ検索・パネル幅/入力欄高さクランプを純粋遂行する。 | HTTP 通信（`B-08`/`B-07`）、仮名化置換（`D-19`）、SSRF IP 検証（`D-31`）、事案ストア書込・UI 描画。 | ローカル/クラウド判別、外部送信承認、自動反映トグル有無、ツール開始/完了イベントの配信制御（`O-04`）。 | 原本 `E-` バイナリ改変・完全消去・6 禁止領域拒否、出典なき `law` ノード作成の型排除、全 27 ツール非空説明、`temporalExpression` 検証、同一ターン `tempId` 順序・一括承認隔離、パネル幅 `340..680px`・入力欄高さ `60..420px` クランプ。 | `listToolDefinitions`, `listHearingPresets`, `normalizeOpenAiEndpointUrl`, `diagnoseConnectionFailure`, `validateAiRuntimeSettings`, `resolveEffectiveToolCallMode`, `listShokobanHelpTopics`, `searchShokobanHelpTopics`, `getShokobanHelpTopic`, `buildConsultantSystemPrompt`, `parseFallbackToolCalls`, `validateToolCallAndBuildProposal`, `planProposalBatchExecutionOrder`, `trimToolResultForLlmContext`, `buildDeterministicToolSynthesisFallback`, `computePanelWidth`, `computeComposerHeightPx`, `evaluateSessionLengthStatus`, `buildCompactionPrompt`, `buildDeterministicCompactionSummary`, `summarizeChatSessions`, `searchChatSessionLogs`, `sliceChatSessionMessages`, `formatSessionLogsAsMarkdown`, `formatLiveToolActivityMessage` | 外部 MCP プロトコル連携・操作ヘルプ KB・ツール/推論設定仕様拡張時 |
| **D-36** | `SafeMarkdownDocumentEngine` | AI 相談チャット応答等の Markdown テキストを、生 HTML 注入および危険 URL スキームを構造的に排除した純粋型安全 AST へ決定論的に構文解析し、URL スキーム許可検証を提供する。 | DOM / React JSX 描画、`dangerouslySetInnerHTML` 生成、仮名化置換（`D-19`）、クリップボード I/O。 | 描画前に `maskText` 済テキストを供給すること、プレビュー/ソース表示切替およびコピー操作 UI（React 層）。 | 生 HTML タグの完全プレーンテキスト化、リンク URL の `https:`/`http:` 厳格許可リスト、最大入力長 200,000 文字・ネスト深度 8 上限、決定論 AST 出力。 | `parseMarkdown`, `sanitizeLinkUrl` | Markdown 方言拡充・構文パーサ置換時 |
| **D-37** | `WorkspaceSheetEngine` | 細分化 12 種マルチシート（全 12 種同種複数作成・初回 `relation-map` 1 枚生成・追加/複製/リネーム/並び替え/最後 1 枚削除保護/状態更新・案 2 関係マップシート別 `nodeScopeMode`・`includedNodeIds`・独立座標 `nodePositionsById` の解決＆フォールバック更新・既存旧データ自動正規化）および左サイドバー専門 Web ページタブ（重複フォーカス・完全クローズ・右ゾーン内並び替え・タブ閉じ後のアクティブシート自動復帰）を純粋状態遷移関数として算出する。 | React UI 描画（`U-24`）、IndexedDB/Firestore 永続化（`O-02`/`vaultStore`）、D&D ポインタ捕捉、暗号化。 | 対象事案の `CaseRecord`・現在シート配列/アクティブ ID・ページタブ配列・操作種別の供給。 | 全 12 種 `WORKSPACE_SHEET_KIND_CATALOG` 一意網羅・内部 ID ゼロ、最低 1 枚シート不変条件（最後 1 枚削除時は `INVARIANT_VIOLATION`）、リネーム 1..60 文字トリム必須、並び替えインデックス範囲検証、ページタブは右ゾーン内で重複ゼロ＆完全クローズ可能、案 2 独立座標未設定ノードは `GraphNode.x/y` へ決定論フォールバック、入力配列非破壊。 | `listWorkspaceSheetKindCatalog`, `createDefaultWorkspaceSheets`, `normalizeWorkspaceSheets`, `addWorkspaceSheet`, `duplicateWorkspaceSheet`, `renameWorkspaceSheet`, `deleteWorkspaceSheet`, `reorderWorkspaceSheets`, `updateWorkspaceSheetViewState`, `updateRelationSheetNodePosition`, `resolveEffectiveRelationSheetNodes`, `openOrFocusPageTab`, `closePageTab`, `reorderPageTabs` | シート種別追加・シート間テンプレート共有拡張時 |

---

### 4.3 境界防壁アダプタサブ層（`pure-logic-boundary` / Boundary：17部品）

すべて **1外部技術／1プロトコル＝1部品** の原則に従い、外部例外をすべて `Result<T, DomainError>` へ変換する。上位層（`orchestrator` / UI）への依存を禁止する。

| ID | 部品名 | 責務（1文） | 非責務 | 協調部品 | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **B-01** | `CryptoWorkerClient` | Web Worker 隔離上で Argon2id 鍵派生・二重暗号化/復号・二重ハッシュを実行し、タイムアウト管理・進捗通知・安全なフォールバックを提供する。 | 鍵階層方針決定、永続化、UI 進捗表示。 | `D-01`, `D-02`, `D-30` | Worker 実装・WASM 暗号ライブラリ変更時 |
| **B-02** | `IndexedDbVaultStore` | ブラウザ内 IndexedDB へ暗号化チャンク・暗号化 Blob を永続化・読込・完全消去し、さらに金庫外の独立グローバル非暗号化ストア（E2EE 金庫・クラウド同期・バックアップ対象外、TTL 30日/90日/90日・LRU 150/80/80 件上限）として公開 e-Gov 法令キャッシュ全 4 種を保存・取得・一覧・削除する。 | 暗号化判断、クラウド同期、金庫平文データの保存。 | `D-01`（型） | ローカル永続基盤（OPFS / SQLite-WASM 等）移行時 |
| **B-03** | `GoogleDriveClient` | Google Drive API（`drive.file` スコープ・BYO Client ID 対応）で残容量取得・暗号化ファイル送受信・ETag 確認・削除を行う。 | 他クラウド処理、ルーティング判断、復号。 | なし（Domain型のみ） | Google Drive API 仕様変更時 |
| **B-04** | `DropboxClient` | Dropbox App Folder に対し OAuth 2.0 PKCE 認証フローおよび暗号化ファイル送受信・rev/ETag 確認・削除を行う。 | サーバー側秘密鍵保持、他クラウド処理、復号。 | なし（Domain型のみ） | Dropbox API / PKCE 仕様変更時 |
| **B-05** | `R2SigV4Client` | Cloudflare R2 / S3 互換ストレージへブラウザ内 AWS SigV4 署名による直接 PUT/GET/DELETE・CORS 到達性確認を行う。 | 資格情報の平文永続化、他クラウド処理。 | なし（Domain型のみ） | S3/R2 署名・エンドポイント仕様変更時 |
| **B-06** | `FirebaseVaultGateway` | Firebase Auth（Google ログイン・認証済メール確認）・`/system/instanceConfig` オーナーロック取得/照合・BYO Firebase 動的接続・暗号化チャンク/限定共有の CRUD および `onSnapshot` 購読を行う。 | 運用モード切替判断、平文処理、ルール緩和。 | `D-29`, `D-30` | Firebase SDK 刷新・代替 BaaS 置換時 |
| **B-07** | `EgovLawApiClient` | デジタル庁 e-Gov 法令 API v2 へブラウザから直接通信し、NFKC 正規化キャッシュキー生成（`EgovCacheKeyNormalizer`）と連動して法令名検索・条文本文キーワード検索（`/api/2/keyword`）・本文取得（JSON→XML フォールバック）・改正履歴取得を行う。 | 法令ツリー解析（`D-21`）、キャッシュ保存判断。 | `D-21` | e-Gov API 通信仕様・エンドポイント変更時 |
| **B-08** | `ByoAiClient` | 利用者登録済の任意 AI（ローカル LLM 直接 / クラウド AI 直接または `/api/ai/relay` 経由）へ単発完了・マルチターン＋OpenAI `tools` 対話・4 段階接続診断テスト・プロバイダ別ネイティブ `tools` 送信対応可否判定（`supportsNativeToolCalling`）を実行し、`content: null`・マルチパート配列・`reasoningText` 抽出・`truncatedByTokenLimit` 判定・プロファイル別タイムアウト・`maxTokens`・リレー `timeoutMs` 転送・外部 `AbortSignal` 中断（`ABORTED`）を処理する。 | 開発者 API キー保持、仮名化ルール計算（`D-19`）、プロンプト UI。 | `D-31`, `D-35` | AI プロバイダプロトコル（OpenAI/Anthropic/Gemini/Ollama）拡張時 |
| **B-09** | `BrowserOcrAndPdfInspectAdapter` | ブラウザ完結の OCR テキスト抽出、PDF バイナリのパスワード保護暗号化辞書検査、および黒塗り・赤枠・矢印・テキスト注釈を含む画像/PDF ラスタライズ焼き込み変換を実行する。 | 加工レシピ検証（`D-08`）、原本改変。 | なし（Domain型のみ） | OCR エンジン（Tesseract.js 等）・PDF レンダラ変更時 |
| **B-10** | `CourtPdfExportAdapter` | 提出用印刷 PDF（黒塗りページ＝ラスタライズ焼き込み、非黒塗りページ＝透明 OCR テキスト層埋め込み、証拠説明書・右上スタンプ・通しページ・組織図 PDF・支払計算書 PDF）のバイナリを、画面・本番 PDF・テスト 3 者統一の同梱日本語フォント（`BIZ UDPGothic`・`BIZ_UDP_GOTHIC_PUBLIC_FONT_URL`）で生成する。 | 号証採番・加工可否判断（`D-08`, `D-23`）、ダウンロード UI。 | `D-08`, `D-23`, `B-09` | PDF 生成ライブラリ（`pdf-lib` 等）・同梱日本語フォント更新時 |
| **B-11** | `PaymentExcelExportAdapter` | 支払経過・未払残高・遅延損害金計算書の構造データから Excel（`.xlsx`）ワークブックバイナリを生成する。 | 金額・遅延損害金計算（`D-12`, `D-13`）。 | `D-12`, `D-13` | Excel 生成ライブラリ（`xlsx` 等）変更時 |
| **B-12** | `MintsZipExportAdapter` | mints/TreeeS 分割計画に基づき、メタデータ除去・100文字以内リネーム・多数当事者 CSV 同梱済の 200MB 分割 ZIP バイナリを生成する。 | 分割計画・ファイル名規則計算（`D-25`）。 | `D-25` | ZIP 圧縮ライブラリ（`jszip` 等）変更時 |
| **B-13** | `OfficePreviewAdapter` | Word（`.docx`）/ Excel（`.xlsx`）バイナリからブラウザ内読取専用プレビュー用のテキスト・シート構造を安全に抽出する。 | ファイル編集・保存、原本改変。 | なし（Domain型のみ） | Office パースライブラリ変更時 |
| **B-14** | `OfflineShareHtmlBuilder` | 暗号化済共有エンベロープを自己完結オフライン復号 HTML（厳密な XSS エスケープ付）として組み立てる。 | 共有鍵生成・共有ポリシー判定（`D-29`）、ネットワーク送信。 | `D-29` | オフライン共有パッケージ形式変更時 |
| **B-15** | `ECertifiedMailDocxAdapter` | `D-24` で規格適合確認済みの e内容証明文書計画から、A4縦横・twips余白・half-pointフォント・縦書き指定・XMLエスケープを満たす有効な OOXML Word（`.docx`）バイナリを生成する。 | e内容証明規格判定（`D-24`）、仮名化置換（`D-19`）、ダウンロード UI。 | `D-24` | OOXML 生成ライブラリ変更・日本郵便電子内容証明形式改定時 |
| **B-16** | `VaultContainerCompatibilityCodec` | [`docs/DATA_FORMAT_SPEC.md`](./DATA_FORMAT_SPEC.md) に定義された不透明バイナリ暗号化コンテナ（`.shokoban-vault`）について、152B 外側ヘッダ AAD 結合・外側二重カスケード AEAD・64KiB パディング・Authenticate-then-Decompress（`deflate-raw` 最大 128 MiB 制限）・52B 内側ヘッダ＆`manifestSha256` 定数時間検証・全登録 SemVer（現行 `1.0.0`）に対する双方向読み書き（`encode`/`decode`）互換維持層を提供する。 | 金庫状態管理、クラウド Blob 事前回収（`O-03`）、ブラウザファイルダウンロード UI、旧 `.shokoban-vault.json` 互換処理。 | `D-01`, `D-02`, `D-28`, `B-01` | コンテナ形式メジャー/マイナー世代追加（`2.0.0` 等）・圧縮/暗号スイート追加時 |
| **B-17** | `BrowserDisplayPreferenceStore` | `D-30` 正本キー（`DISPLAY_PREFERENCE_STORAGE_KEY`）と厳密 2 項目シリアライザ／パーサを用い、非機密表示プリファレンス（`darkMode`・`fontSize`）のみを同期 Key-Value ストレージ（ブラウザ `localStorage`）へ例外ゼロで読み書き・消去する。 | 機密データ/PII/事案名保存、暗号化金庫同期優先判定、DOM クラス書換、IndexedDB 永続化（`B-02`）。 | `D-30` | デスクトップ設定ファイル・ブラウザ拡張ストレージ移行時 |

---

### 4.4 調停（オーケストレータ）サブ層（`orchestrator`：7部品）＋ UI プレゼンテーションサブ層

従来の肥大化した単一 Store（旧 `O-01`）を、**意味的ユースケース境界ごとに 7つの調停部品** へ分割する（Phase 2 監査で `O-02` から分析・台帳系を `O-07` へ、`O-04` から提出出力・限定共有を `O-06` へさらに分離確定）。すべてのオーケストレータは **早期リターン・ガード句による浅いネスト** で制御フローを明示し、下位計算ロジックを一切内包しない。

| ID | オーケストレータ名 | 判断・調停責務（1文） | 主な外部コンテキスト判定 | 協調部品（下位呼出先・全件明示） | 非責務 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **O-01** | `VaultSessionOrchestrator` | 運用モード選択（Mode A/B/C-1/C-2）、認証・オーナーロック確認、金庫初期化/解錠/一時プライバシーカバー（鍵維持）/完全ロック（即時鍵破棄）/無操作自動ロック・バックグラウンド自動ロック（`visibilitychange` 4 段階設定）・タブ終了時無条件即時 Zeroize（`pagehide`）、パスフレーズ変更（MVK再ラップ）、マスターパスフレーズ本人再認証（Argon2id＋MVK検証＋即時Zeroize）、24語リカバリー復元を調停する。 | 運用モード、認証状態、オーナーロック一致、解錠/一時カバー状態、無操作タイムアウト、タブ非表示状態・`pagehide` 発火。 | `D-03`, `D-30`, `B-01`, `B-02`, `B-06`, `O-05` | 鍵暗号演算詳細、事案データ編集、UI 描画。 |
| **O-02** | `CaseWorkspaceOrchestrator` | 事案の作成/切替/暗号学的完全消去、ワークスペースの完全コピー（ディープコピー）、証跡・文書・チャット等の蓄積・版管理・黒塗りレシピ・全11種ゴミ箱状態遷移（`'context'` 含む）・旧人物関与エッジの案 A 属性移行（`normalizeLegacyActorEdgesToAttributes`）・Office プレビュー、共通⇄事案別および事案間（`CK_A ⇄ CK_B`）2 フェーズ原子的双方向移設、および実名/仮名分離 RAM 横断検索・全11種逆引きを調停する。 | 選択中事案、解錠状態、確認モーダル承認、移設/独立コピー・方向選択、ディープコピー対象とオプション、検索時 `NameDisplayMode`。 | `D-02`, `D-04`, `D-05`, `D-06`, `D-07`, `D-08`, `D-09`, `D-11`, `D-17`, `D-19`, `B-01`, `B-02`, `B-09`, `B-13`, `O-03`, `O-05` | 時系列/グラフ/金銭台帳分析（`O-07`）、クラウドプロトコル（`O-03`）、AI/出力。 |
| **O-03** | `SyncAndPreservationOrchestrator` | マルチクラウド残量照会・ルーティング保存、ETag/Firestore 同期と `GLK` 暗号化鍵ヘッダー（`vault-config`）自動同期＆決定的マージ調停（Tombstone-Wins 消去追従・パスフレーズ変更時安全ロック誘導）・非破壊競合解決、原本ハッシュ一括再検証、マスターパスフレーズ検証＆クラウド未キャッシュ Blob 事前取得を伴う不透明バイナリ暗号化フルバックアップ/Authenticate-then-Purge-then-Write 完全置換復元（`.shokoban-vault`・全バージョン双方向互換）、クラウド間移行・孤立 Blob 整理を調停する。 | オンライン状態、Mode A/B/C 分岐、同期中排他、確認モーダル承認、マスターパスフレーズ入力、鍵ヘッダー同期 6 種トリガー、目標データフォーマット SemVer 指定。 | `D-02`, `D-07`, `D-26`, `D-27`, `D-28`, `B-01`, `B-02`, `B-03`, `B-04`, `B-05`, `B-06`, `B-16`, `O-05` | 個別クラウド認証プロトコル実装、暗号計算、バイナリコンテナ枠組詳細（`B-16`）。 |
| **O-04** | `AiAndLegalGuidanceOrchestrator` | 定型事件類型オフラインチェック、金庫外グローバル e-Gov 法令キャッシュ（TTL 30日/90日/90日・LRU 150/80/80 件・オフライン期限切れフォールバック・AI/手動/全事案共通再利用）、BYO-AI 接続診断・対話型 AI 相談＆MCP 型 27 ツール連鎖（プロバイダ別 `effectiveToolMode` 自動解決・`listNodes`/`searchCase` ページング＆`totalCount`/`truncated` メタ付与・`listEdges` ＆重複ガード用 `existingEdges` 接続・同一ターン `tempId` 並列プリスキャン＆検証・`executedRounds >= maxToolRounds` 実ラウンド上限判定・LLM 向けツール結果 4,000 文字トリミング・`create-law-node` キャッシュ自動参照・識別子/日付/列挙非破壊トークン復元・ツール結果後の Final Synthesis Turn 強制＆決定論フォールバックによる沈黙ゼロ・リアルタイム簡易通知＆事後詳細ログ・3 段階安全策書込提案）・推論パラメータ伝播＆`AbortSignal` 中断・セッション Compaction 要約・9大気づき分析・Markdown Canvas 差分協働を調停する。 | BYO-AI 登録有無、プロバイダ種別・ローカル/クラウド判別、外部 AI 送信確認承認、オンライン疎通とグローバル法令キャッシュ有無、中断シグナル、リアルタイム通知購読コールバック。 | `D-10`, `D-19`, `D-21`, `D-22`, `D-24`, `D-31`, `D-35`, `B-02`, `B-07`, `B-08`, `O-05` | 仮名置換・Diff・法令パース・ツール検証・Markdown AST（`D-36`）詳細、提出出力・限定共有（`O-06`）。 |
| **O-05** | `WorkspaceUiFeedbackOrchestrator` | 全非同期処理のバックグラウンド進捗キュー（仮名自動マスク付）、確認モーダル制御（`window.confirm` 代替）、ライブ仮名モード状態と 5大実名漏洩ガード起動条件・サムネイル一時解除、3段階フォントサイズ（14/16/19px）およびテーマ状態（ライト/ダーク・Privacy Curtain テーマ連動含む）を調停する。 | 表示モード（`NameDisplayMode`）、サムネイル一時解除 ID、実行中タスク有無、モーダル開閉状態。 | `D-19`, `D-20`, `D-30` | ドメインデータ変更、暗号化、外部通信。 |
| **O-06** | `SubmissionAndShareOrchestrator` | 立場別（中立/原告/被告）かつ表示モード別（実名/仮名）の提出 PDF（黒塗り物理除去付）・金銭一覧 Excel・mints ZIP・書面内容証明・e内容証明 `.docx`・組織図/関係図・プレゼン資料生成、および限定 E2EE 共有の発行/失効を調停する。 | 運用モード（Mode A/B でのリンク共有制御）、出力立場、実名/仮名、正本/副本、確認モーダル承認。 | `D-08`, `D-12`, `D-13`, `D-18`, `D-19`, `D-23`, `D-24`, `D-25`, `D-29`, `B-01`, `B-02`, `B-06`, `B-09`, `B-10`, `B-11`, `B-12`, `B-14`, `B-15`, `O-05` | PDF/Excel/ZIP/`.docx` バイナリ生成詳細、BYO-AI・e-Gov 法令取得（`O-04`）。 |
| **O-07** | `CaseAnalysisAndLedgerOrchestrator` | 出来事の監査履歴付更新・日付不明挿入・統合年表生成・**全 9 種エンティティの統一日時表現更新（`updateEntityTemporalExpression`・`E-`/`DOC-` は非破壊 `temporalExpressionsByRefId` 格納）＆関係マップ時系列関連 2 種エッジ（`timeline-next`/`causes`）限定単一トランザクション双方向同期（非時系列 10 種保護・Plan A 未配置非自動配置・`causes` 非自動削除）**、法定期限登録＆緊急度評価、事実と証跡ネットワークグラフ監査＆関係線作成/更新/削除＆ノード AI 検証フラグ確認状態永続化（`toggleNodeAiFlagResolved`）、組織図/相関図の構築監査、全11種対応の人物ドシエ構築、チャット発言の非破壊整理メタデータ更新（`updateMessageMetadata`・原本絶対不変）、および契約金銭予定展開・実績 M:N 突合・遅延損害金/申立手数料試算を調停する。 | 金庫解錠状態、対象事案選択、基準日・計算パラメータ注入。 | `D-05`, `D-12`, `D-13`, `D-14`, `D-15`, `D-16`, `D-17`, `D-18`, `B-01`, `O-03`, `O-05` | 一次資料蓄積・移設・RAM 検索（`O-02`）、提出ファイル書出（`O-06`）。 |

#### UI プレゼンテーションサブ層（`orchestrator` / UI Views ＆ Hooks）の委譲先
- **独立シェル（金庫未作成 TOP `overview`・未解錠ゲート・テーマ連動型一時目隠し Privacy Curtain［`REQ-155`］・単体ヘルプ・ゲスト共有 `guest-share`［`U-15` 適用］）＆ ワークスペース統合シェル（解錠後：`h-dvh`＋`min-h-0` 全画面スクロール整合・52px 3 ゾーン上部ヘッダー＋折りたたみ左階層サイドバー［4 スコープ・全 22 項目］＋`Cmd+K` 検索［`U-15` 適用］＋新規ワークスペース作成モーダル `U-01`［ビューポート中央 Portal・全 21 類型］＋約 5 秒緩やかダーク⇄ライトフェード＆組み込み LP テーマ同期＋8 段階単調 z-index 体系＋モバイル下部タブバー＆登録ボトムシート＋進捗バー＋確認モーダル）**: `D-22`, `D-30`, `D-32`, `D-33`, `D-35`, `O-01`, `O-02`, `O-03`, `O-04`, `O-05`, `U-01`, `U-15`
- **右端ドック型 AI 相談サイドパネル（`AiConsultantPanel`・フレックス並列配置・`U-12` 大量提案アコーディオン＆固定下部一括操作バー・`U-13` 入力欄上部辺リサイズハンドル＆下部 1 行コンパクト設定バー・リアルタイム簡易ツール実行表示・事後折りたたみ詳細ログ・安全 Markdown プレビュー/ソース切替＆コピー・経過秒表示＆中断ボタン）＆ AI 相談ログ確認画面（`AiConsultantLogViewer`）**: `D-33`, `D-35`, `D-36`, `O-04`, `O-05`, `U-12`, `U-13`, `vaultStore`
- **主操作エリア：無限ノードキャンバス（`graph`・`U-14` 共通純粋操作ビューポート統合による空き領域左/中/右/`Space+左`/手のひら/タッチピンチ・ローカル座標カーソル基準 `20%〜300%` ズーム・全体表示フィット・統一キーボード・`U-04` ノードカード＆オンノードコンパクト窓起動・`U-05` 複数平行/矢印/テーマ連動 SVG レイヤー・`U-06` ドッキング/フロート統合デュアルフィルタ・`U-15` タイトル最優先ドロワー/カード・案 A 人物カード属性化）＆ 非関係 3 目的特化視点（`D-33` `computeCanvasHudTopSafePx` 動的余白連動・単一親縦スクロール・`U-07` 必須 Props 厳格化 3 モード時系列ビュー［`swimlane-gantt` に `U-14` 統合］・`U-08` 4 モード人物/組織図ビュー［3 種 SVG に `U-14` 統合］・`U-09` 3 値争点認否マトリクス＆片側 0 件時隣接起票回復導線）**: `D-33`, `D-34`, `O-07`, `O-05`, `U-04`, `U-05`, `U-06`, `U-07`, `U-08`, `U-09`, `U-14`, `U-15`
- **統一 4 配置モーダレスウィンドウ群（`U-11`・`data-modeless-window="true"` ＆ `overscroll-contain`・全 28 種・同時最大 6 窓・`canvas` 既定／`viewport`／`dock-left`/`dock-right`/`dock-bottom`／`maximized`［右 AI パネル非干渉］自在切替・単一マウント入力保持・`@container` レスポンシブ：`U-02` 全 11 種完全属性編集［`U-15`/`U-16` 委譲］、全 8 種クイック登録フォーム［`U-16` 共通組込］、`U-03` 関係線方向/アンカー編集、`U-04` 付属 3 種コンパクトパネル、各種作業台・`CTX-` 含む全 11 種逆引きパネル［`U-15`/44px］）**: `D-05`, `D-33`, `O-02`, `O-04`, `O-06`, `O-07`, `O-05`, `U-02`, `U-03`, `U-04`, `U-11`, `U-15`, `U-16`
- **事案別コアモジュール直結画面（`evidence`［`U-15`］, `timeline`［`AppShell` フル幅化＋`U-07`/`U-08`＋`U-14`＋`U-15` 単一正本・重複レガシー一覧廃止］, `payments`［`U-15`］, `law-ai`［`U-10` 統合＋`U-15`］, `output`［`U-15`］, `workspace-settings`, `workspace-trash`［`U-15`］）**: `D-04`, `D-05`, `D-08`, `D-23`, `D-33`, `O-02`, `O-04`, `O-06`, `O-07`, `O-05`, `U-07`, `U-08`, `U-10`, `U-14`, `U-15`
- **共通⇄事案 横断管理ハブ（全 5 領域 2 ペイン並列画面：`cross-pseudonyms`, `cross-actors`, `cross-laws`［`U-10` 統合］, `cross-assets`, `cross-templates`・全一覧 `U-15` 適用）**: `D-04`, `D-09`, `D-19`, `D-33`, `O-02`, `O-05`, `U-10`, `U-15`
- **全体設定・金庫（`global-ai`, `global-sync`, `global-vault`）＆ 操作ガイド・概要独立画面（`help-guide`, `help-security`, `help-modes`, `help-faq`, `overview`［テーマ同期］, `guest-share`［`U-15`］）**: `D-04`, `D-28`, `D-30`, `D-33`, `D-35`, `B-16`, `O-01`, `O-02`, `O-03`, `O-04`, `O-05`, `U-15`

### 4.5 純粋 UI 部品サブ層（`pure-logic-boundary` / UI Components：17部品・v1.9〜v2.6）

すべて **Store/Adapter/Hook 依存ゼロ・暗黙時刻/乱数ゼロ・正本カタログ/色/z-index/生基礎 HTML 要素のハードコードゼロ・Props 入力/コールバック出力完結** の複合ドメイン純粋プレゼンテーション部品とする（`REQ-155`, `REQ-156`, `REQ-174`, `REQ-178`, `REQ-179`, `REQ-181〜REQ-190`）。

| ID | 部品名 | 責務（1文） | 非責務 | 協調部品（型契約のみ） | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **U-01** | `CreateWorkspaceModal` | `D-22` 正規全 21 紛争類型カタログを `categoryGroup` 別にグループ表示し、基礎部品 `UiModalDialog`（`U-22`）等で新規ワークスペース（事案）作成入力を受け付ける。 | 事案作成永続化（`O-02`）、Portal 制御。 | `D-22`, `U-17`, `U-21`, `U-22` | 作成ウィザード化・雛形同時選択追加時 |
| **U-02** | `EntityFullEditorForm` | 全 11 種エンティティの全属性・AI 生成文言・全 9 種共通の `U-16` 委譲統一時期入力・案 A 関与人物チップ・関連参照を `U-15` 委譲および基礎部品（`U-17`/`U-21`/`U-27`）で編集描画し、原本項目を読取専用保全する。 | 永続化・監査履歴追記・エッジ双方向同期（`O-07`）・窓制御。 | `D-12`, `D-16`, `D-17`, `D-33`, `D-35`, `U-15`, `U-16`, `U-17`, `U-21`, `U-27` | 新エンティティ種別追加・エディタ拡張時 |
| **U-03** | `GraphEdgeEditorForm` | 関係線の起点/終点・全 12 種別・ラベル・矢印方向・向き反転・アンカー方式・期間・根拠参照および削除操作を基礎部品（`U-17`/`U-21`）で編集描画する。 | 重複判定（`D-17`）、永続化・時系列同期（`O-07`）。 | `D-33`, `U-17`, `U-21`, 共通契約 | 関係線重み/確度属性追加時 |
| **U-04** | `CanvasNodeCardAndOnNodeMenu` | `UiSurfaceCard`（`U-26`）・`U-15`（Rev.2）・`U-17`・`U-27` により右側文字はみ出し物理ゼロのノードカード本体とオンノードコンパクト窓起動アイコン群および 3 種のコンパクト窓内部純粋パネルを純粋描画する。 | ドラッグ計算・4 配置モーダレス窓制御（`D-33`/`U-11`）。 | `D-33`, `U-15`, `U-17`, `U-26`, `U-27` | ノード視覚密度切替・ショートカット追加時 |
| **U-05** | `MultiEdgeSvgLayer` | `D-34` 算出の複数平行/逆方向/5本以上扇状曲線ジオメトリと `D-33` ライト/ダーク SVG テーマトークンを受け取り、矢印マーカー・14px 透明ヒット領域・省略＋全文ツールチップ付高コントラストラベルを純粋描画する。 | 幾何計算（`D-34`）、テーマ判定。 | `D-33`, `D-34` | 大規模グラフ Canvas2D/WebGL 置換時 |
| **U-06** | `CanvasDualFilterBar` | 必須 `layoutMode: 'popover'` へ一元化し、旧 25 ボタン常時展開帯を廃止した `UiPopoverPanel`（`U-18`）ベースの絞り込み＆必須案 2 シート表示範囲（`nodeScopeMode`/`includedNodeIds`/ノードピッカー）を基礎部品のみで純粋描画する。 | フィルタ計算（`D-34`）、シート状態保持（`D-37`）。 | `00-common-contracts`, `D-33`, `D-34`, `D-37`, `U-17`, `U-18`, `U-19`, `U-21`, `U-27` | フィルタプリセット保存追加時 |
| **U-07** | `TimelinePerspectiveView` | 必須 `activeSheetKind`（時系列 4 シート）・必須 `onNotifyMessage`・必須 5 Props により、上部 1 行 `UiCommandBar`＋絞り込み/前提ポップオーバー・粒度（年/月/日）実視覚連動・選択ミニ操作バー＆ダブルクリック即編集・`UiSvgClippedText`（`U-27`）はみ出しゼロで細分化時系列 4 シートを専任純粋描画する。 | 時系列集計・レイアウト座標計算（`D-34`）、カメラ操作（`U-14`）、永続化＆エッジ同期（`O-07`）、中間層モーダレス起動解決（`D-33`）。 | `00-common-contracts`, `D-33`, `D-34`, `U-14`, `U-15`, `U-17`, `U-18`, `U-19`, `U-20`, `U-21`, `U-23`, `U-25`, `U-26`, `U-27` | 印刷年表・一括日付編集追加時 |
| **U-08** | `ActorRelationPerspectiveView` | 必須 `activeSheetKind`（人物・組織 4 シート）により、上部 1 行 `UiCommandBar`・折りたたみ左右補助パネル・`U-14`（右下ミニ操作群）・`UiSvgClippedText`（`U-27`）はみ出し＆`▾` 衝突ゼロで細分化人物 4 シートを専任純粋描画する。 | 集計・レイアウト座標計算（`D-34`）、カメラ操作（`U-14`）、書出実処理（`D-18`/`O-06`/`O-07`）。 | `D-33`, `D-34`, `D-37`, `U-14`, `U-15`, `U-17`, `U-18`, `U-20`, `U-21`, `U-22`, `U-25`, `U-26`, `U-27` | 組織図直接ドラッグ編集追加時 |
| **U-09** | `ClaimsMatrixPerspectiveView` | 基礎部品（`U-17`/`U-20`/`U-21`/`U-26`/`U-27`）と `U-15`（Rev.2）により、フル高さ争点・認否マトリクス＆裏付け不足チェックシートを長文はみ出しゼロで純粋描画する。 | 集計計算（`D-34`）、認否・裏付け・矛盾永続化（`O-07`）。 | `D-17`, `D-33`, `D-34`, `U-15`, `U-17`, `U-20`, `U-21`, `U-26`, `U-27` | 準備書面出力直結ボタン追加時 |
| **U-10** | `EgovCachedLawsPanel` | 金庫外グローバル IndexedDB キャッシュされた e-Gov 法令全 4 種の絞り込み・検索・鮮度表示・`LAW-` ノード化・再取得・削除操作を基礎部品で純粋描画する。 | IndexedDB 読書き（`B-02`）、API 通信（`B-07`/`O-04`）。 | `D-33`, `U-17`, `U-21`, `U-26`, `U-27` | 条文全文差分比較ビュー追加時 |
| **U-11** | `UnifiedModelessWindowFrame` | 3 層空間シェル中間レイヤー（`z=25` 帯）・4 配置モード切替・タイトル長文省略＋`U-17`/`U-18`（`layer="foreground"` ポータル配置メニュー）ヘッダー・`Escape` キー閉鎖（内側メニュー優先保護）・`data-modeless-window="true"`・`@container` 本文枠を純粋描画する。 | 窓配列状態保持・クランプ・起動配置解決（`D-33`）。 | `D-33`, `U-17`, `U-18` | モバイルボトムシート自動切替追加時 |
| **U-12** | `AiProposalBatchQueueView` | AI 相談の大量書込提案をスリムアコーディオン＋一括操作バーで純粋描画する。 | 提案適用・Undo 永続化（`useAiLegalSlice`）、依存順序計算（`D-35`）。 | `D-35`, `U-17`, `U-21`, `U-27` | 提案検索フィルタ追加時 |
| **U-13** | `AiComposerSettingsBar` | AI チャット入力欄直下の 1 行コンパクト設定ストリップおよびリサイズハンドルを純粋描画する。 | 高さクランプ計算（`D-35`）、プロファイル永続化・送信処理（`O-04`）。 | `U-17`, `U-18`, `U-21` | 添付ファイル選択ボタン追加時 |
| **U-14** | `UnifiedInteractiveCanvasViewport` | 全グラフィカルキャンバスシート共通の純粋操作ビューポート。旧 `top-bar` 説明帯・ホイール切替セレクトを廃止し、右下フローティングミニ操作ドック（`U-17`＋`UiHelpPopover` `U-25`）へ一元化する。 | カメラ数学/ルーティング計算（`D-33`）、図レイアウト計算（`D-34`）、ノードドラッグ。 | `D-33`, `U-17`, `U-25` | WebGL/Canvas2D 加速置換時 |
| **U-15** | `HumanFirstEntityTitle` | 全画面のエンティティ見出しを「タイトル最優先・種別・極小控えめ ID」かつルート `min-w-0 max-w-full overflow-hidden`・`[overflow-wrap:anywhere]`＋`title` ツールチップで右側文字はみ出し物理ゼロ描画する。 | 仮名マスク変換（上位コンテナ/`D-19`）、遷移制御。 | `U-27` | 種別アイコン併用拡張時 |
| **U-16** | `UnifiedTemporalExpressionPicker` | 全 9 種統一日時表現（全 10 種・日時×記録混在端点）入力ピッカーを基礎部品（`U-17`/`U-21`）で純粋描画する。 | 永続化・時系列エッジ双方向同期（`O-07`）。 | `00-common-contracts`, `D-14`, `D-33`, `U-17`, `U-21` | 和暦直接入力補助追加時 |
| **U-28** | `StandaloneTopBar` | 未解錠・独立 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）共通のレスポンシブ 1 行トップバーを基礎部品（`U-17` / `U-18`）と `D-30` 正本カタログのみで必須 Props 描画し、ライト/ダーク切替・3 段階文字サイズ・`375×812` 横溢れ 0px・44px タップ領域・`<= 15%` 固定高を全 4 画面へ一括保証する。 | ストア購読、ローカル保存（`B-17`）、`document.documentElement` 書換、独立/組み込み表示切替判定、解錠後シェルナビ。 | `D-30`, `D-33`, `U-17`, `U-18` | 未解錠ヘッダー共通ユーティリティ拡張時 |

### 4.6 UI 基礎部品サブ層（`pure-logic-boundary` / UI Primitives Foundation：11部品・v2.5 新設・`REQ-181`）

本プロジェクト全画面の操作統一性・視覚統一性・はみ出しゼロ・レイヤー秩序を単一正本で保証する基礎部品群（`src/components/primitives/*`）。基礎層外での生 `<button>`/`<input>`/`<select>`/`<textarea>`・手書きダイアログ/タブ/ポップオーバーは `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]`）で機械禁止する。

| ID | 部品名 | 責務（1文） | 非責務 | 協調部品（型契約のみ） | 交換境界 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **U-17** | `UiButton` / `UiIconButton` | 全アプリ共通のボタン（`primary`/`secondary`/`ghost`/`danger`×`sm`/`md`）および `ariaLabel` 必須アイコンボタンを 44px タッチ基準・ゼロピル・テーマトークンで純粋描画する。 | ドメイン操作実行、確認モーダル表示。 | なし | デザインシステム改定時 |
| **U-18** | `UiDropdownMenu` / `UiPopoverPanel` | 必須 `layer: 'middle' | 'foreground'`（`WORKSPACE_LAYER_Z_INDEX` `28`/`45`）と React Portal（`ownerDocument.body`・`position: fixed`）・`D-33.computeAnchoredPopoverLayout` による上下自動反転＆左右クランプ・`defaultView` リサイズ/スクロール追従・Esc 閉鎖＆フォーカス復帰を備えた統一メニューおよびポップオーバーを純粋描画する。 | ドメインフィルタ計算、配置幾何計算本体（`D-33`）、グローバル `window.`/`document.` 直接参照。 | `D-33`, `U-17` | ポータル配置戦略拡張時 |
| **U-19** | `UiSegmentedTabs` | `role="tablist"` / `role="tab"`・`aria-selected`・矢印キー移動を備えた統一水平セグメント/下線タブ切替部品を純粋描画する。 | シート配列管理（`D-37`）、最下部シートタブバー（`U-24`）。 | なし | 縦タブバリアント追加時 |
| **U-20** | `UiCommandBar` | キャンバス上部最大 1 行（高さ 44〜48px・`flex-nowrap`）に収まる中間レイヤー（`z=20`）統一コマンドバー（`left`/`center`/`right` スロット）を純粋描画する。 | 25 ボタン横並び展開、上部説明帯描画。 | `D-33` | 狭幅自動オーバーフロー収納追加時 |
| **U-21** | `UiTextField` / `UiTextArea` / `UiSelect` / `UiToggle` | ラベル・インラインエラー・44px タッチ基準・ゼロピル・フォーカスリング・正本カタログ型安全選択・`checkbox`/`switch` 切替を統一した基礎フォーム入力部品 4 種を純粋描画する。 | フォーム送信・ドメイン検証（`D-*`）・永続化。 | `D-33` | コンボボックス/オートコンプリート追加時 |
| **U-22** | `UiModalDialog` / `UiDrawerPanel` | 最前面確認/入力モーダル（`z=50`・`role="dialog"`・Esc 閉）および必須 `layer: 'middle' | 'foreground'` 指定ドロワー（`middle: z=25` ワークスペース補助/右 AI パネル、`foreground: z=45` `position: fixed`＋外側クリック閉鎖バックドロップ付モバイル最前面ドロワー）を純粋描画する。 | モーダレス浮動窓（`U-11`）、Portal 制御。 | `D-33`, `U-17` | フォーカストラップ・アニメーション共通強化時 |
| **U-23** | `UiGlobalMessageDock` | 最前面レイヤー（`z=38`）のグローバルメニュー直下・左サイドバー右側（非重複・幅追従）に 1〜3 行上限（`max-h-[108px]`）のメッセージを `expanded`/`collapsed`/`hidden` 切替で純粋描画する。 | メッセージ配列永続化、仮名マスク生成（`O-05`）。 | `D-33`, `U-17`, `U-27` | 通知履歴一覧ドロワー連携追加時 |
| **U-24** | `UiSheetTabBar` | 最下部（`44px`・`z=20`）に左ゾーン（永続 12 種シート：実線カード・上辺アクセント・アイコン・インライン名編集・D&D 順替・`＋` 追加・複製/削除、`⋯`/`＋` メニューは `U-18` `layer="foreground"` ポータル展開）と右ゾーン（専門 Web ページタブ：破線控えめ・下線・`×` 完全クローズ・右ゾーン内 D&D 順替）を境界線 `│` で明確分離して純粋描画する。 | シート/タブ状態遷移ロジック（`D-37`）、ストア保存。 | `D-33`, `D-37`, `U-17`, `U-18`, `U-21` | シート色ラベル・ピン留め機能追加時 |
| **U-25** | `UiHelpPopover` / `UiEmptyState` / `UiNoticeBanner` | キャンバス右下 `?` 操作ヘルプポップオーバー、空状態案内（アイコン＋説明＋CTA）、インライン簡潔注意バナーを純粋描画する。 | 永続通知ドック（`U-23`）、常設上部説明帯。 | `U-17`, `U-18` | 動画チュートリアル埋込追加時 |
| **U-26** | `UiSurfaceCard` / `UiListRow` | 全カード・パネル・一覧行の共通外枠として `overflow-hidden min-w-0`・`[overflow-wrap:anywhere]`・ゼロピル・テーマトークン枠線・選択/強調トーンを標準保証する。 | テキスト折返し詳細（`U-15`）、SVG 描画（`U-27`）。 | なし | カード密度プリセット追加時 |
| **U-27** | `UiBadge` / `UiSvgClippedText` | ゼロピル統一状態バッジおよび SVG `<clipPath>`＋幅ベース自動省略＋`<title>` 全文ツールチップを一体提供する SVG クリップテキスト部品を純粋描画する。 | HTML タイトル表示（`U-15`）、テーマ色解決（`D-33`）。 | なし | 多行 SVG テキスト折返し追加時 |

#### Phase 1 冒頭実施：`Phase 0C` 全 UI 変更の純粋部品（`U-xx`）3 区分仕分け台帳（`CHANGE-v2.5`）
| 仕分け区分 | 対象 UI 要素 / 画面 | 割当先・理由 |
| :--- | :--- | :--- |
| **新規 `U-xx` 抽出（11 部品）** | 基礎ボタン/メニュー/タブ/コマンドバー/フォーム/モーダル・ドロワー/メッセージドック/シートタブバー/ヘルプ＆空状態/カード＆一覧行枠/バッジ＆SVG クリップテキスト | `U-17〜U-27`（`src/components/primitives/*`）へ独立抽出。全画面で共通利用し、機械検証 `[UI/FOUNDATION-ONLY]` の単一正本とする。 |
| **既存 `U-xx` 拡張（8 部品）** | `U-04`, `U-06`, `U-07`, `U-08`, `U-09`, `U-11`, `U-14`, `U-15`（＋v2.5 第 1 弾基礎部品移行対象 `U-01〜U-03`, `U-05`, `U-12`, `U-13`, `U-16`；※`U-10` は v2.6 移行台帳） | 既存純粋 UI 部品の責務境界を維持しつつ、`activeSheetKind`/`onNotifyMessage`/`nodeScopeMode` 等の必須 Props 化・基礎部品 `U-17〜U-27` 統一・SVG/HTML 横はみ出しゼロ化へ拡張。 |
| **薄いコンテナ留置（要理由）** | `App.tsx`（トップ遷移・ページタブ開閉調停）、`AppShell.tsx`（3 層空間シェル・サイドバー幅同期・シート/ページタブ切替・`UiGlobalMessageDock`/`UiSheetTabBar`・確認/検索/一時カバー/クイック登録モーダル配線）、`NodeGraphView.tsx`（12 種シートディスパッチ・`relation-map` 独立ボード/座標＆ノードドラッグ・`D-33` 起動配置解決）、`TimelinePersonOrgView.tsx`（`timeline-deadlines` 期限シート／専門ページタブ配線）、`AiConsultantPanel.tsx`（`O-04` ストリーム/ストア購読＋`UiDrawerPanel` 配線）、`BacklinkInspectorPanel.tsx`（逆引き一覧・`UiSurfaceCard`/`U-15` 配線）、`ModelessWindowContext.tsx` / `ModelessWindowFrame.tsx` / `ModelessWindowHost.tsx` / `ModelessWindowForms.tsx`（窓状態配列・`originSheetId` 解決・中間レイヤー Portal 振分け・全編集フォーム/作業台結線） | いずれも Store / Context / ポインタ・キーボード・ResizeObserver の外部コンテキスト調停が必須であるため薄いコンテナ（`orchestrator` 層）へ留置し、すべての描画プリミティブは `U-17〜U-27`・複合描画は `U-01〜U-16` へ完全委譲する。 |

#### Phase 1 冒頭実施：`Phase 0C` 全 UI 変更の純粋部品（`U-xx`）3 区分仕分け台帳（`CHANGE-v2.6`）
| 仕分け区分 | 対象 UI 要素 / 画面 | 割当先・理由 |
| :--- | :--- | :--- |
| **新規 `U-xx` 抽出（1 部品）** | 未解錠独立 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）共通のレスポンシブ 1 行トップバー（ブランド表示＋ライト/ダーク 1 クリック切替＋3 段階文字サイズポップオーバー＋副ナビ/主 CTA） | **`U-28`（`StandaloneTopBar`：`src/components/pure/StandaloneTopBar.tsx`）** へ独立抽出。`U-17`（`UiButton`/`UiIconButton`）＋`U-18`（`UiPopoverPanel`）＋`D-30` `DISPLAY_FONT_SIZE_CATALOG` のみで構成し、全 13 Props を必須（非オプショナル）とすることで 4 画面の配線漏れ・`375×812` 横溢れ・44px タップ違反を一括封殺する。 |
| **既存 `U-xx` 拡張（0 部品）** | `U-17`（`UiButton`/`UiIconButton`）、`U-18`（`UiPopoverPanel`） | 既存契約で `44×44px`・`layer="foreground"`・Esc/外側クリック閉じを完全充足するため変更不要。`U-28` から直接利用する。 |
| **薄いコンテナ留置（5 画面・要理由）** | `App.tsx`（ルート状態と `updateGlobalSettings` 結線・4 画面へ必須 Props 配線）、`LandingPage.tsx` / `HelpPage.tsx` / `VaultGateScreen.tsx` / `ShareGuestViewer.tsx`（各画面固有本文とストア/遷移調停、独立表示時のみ `U-28` 描画） | いずれもストア購読・ルーティング・ファイル/復号・画面固有本文の調停コンテナ（`orchestrator` 層）であるため留置し、重複していた独立 `<header>` 描画を全面的に `U-28` へ委譲する。 |

#### Phase 1 冒頭実施：`Phase 0C` 全 UI 変更の純粋部品（`U-xx`）3 区分仕分け台帳（`CHANGE-v2.7`）
| 仕分け区分 | 対象 UI 要素 / 画面 | 割当先・理由 |
| :--- | :--- | :--- |
| **新規 `U-xx` 抽出（0 部品）** | 該当なし | 今回解消すべきポップアップ切り取り・背後潜り込み・反転クランプ・Esc 閉鎖・モバイルドロワー Z-Index 不整合は、すべて既存の基礎/純粋部品（`U-18`・`U-22`・`U-24`・`U-11`）と純粋配置ポリシー（`D-33`）の責務範囲内で単一正本化でき、新規 `U-xx` 乱立を回避できるため。 |
| **既存 `U-xx` 拡張（4 部品＋`D-33`）** | `D-33`（`computeAnchoredPopoverLayout` 純粋配置計算）、`U-18`（`UiDropdownMenu`/`UiPopoverPanel` ポータル描画＋Flip/Clamp＋追従＋フォーカス復帰）、`U-22`（`UiDrawerPanel` 必須 `layer: UiDrawerLayer` 導入＆最前面バックドロップ）、`U-24`（`UiSheetTabBar` `⋯`/`＋` メニュー `layer="foreground"` 化）、`U-11`（`UnifiedModelessWindowFrame` `Escape` 閉鎖＆配置メニューポータル化） | 全画面のポップオーバー・シートメニュー・ドロワー・モーダレス窓に共通する表示構造欠陥を既存純粋/基礎部品の契約拡張で一括根治する。特に `U-22` の `layer` は必須（非オプショナル）とし、親コンテナでの渡し漏れを TypeScript で機械封殺する。 |
| **薄いコンテナ留置（3 画面・要理由）** | `AppShell.tsx`（モバイル最前面ドロワー 2 種へ `layer="foreground"` 配線）、`NodeGraphView.tsx`（下部 3 ドロワーへ `layer="middle"` 配線、および単一クリック時コンテキストノードアクションバーの右下ズーム HUD `U-14` 非重複配置・狭幅クランプ調整）、`AiConsultantPanel.tsx`（デスクトップ右ドック `layer="middle"` 配線） | いずれも Store / Context / 選択ノード状態・複数ツールアクション調停を行うコンテナ（`orchestrator` 層）であるため留置する。特に `NodeGraphView` 下部コンテキストノードアクションバーは `D-33.listNodeContextActions`＋`selectedNode` 固有アクション調停に密結合する単一画面専用バーであり、新規 `U-xx` 化せず位置・狭幅・44px 保護をコンテナ内で完結させる。 |

---

## 5. 主要ユースケース別オーケストレーション制御フロー（Step 7）

すべてのオーケストレータは以下の通り「外部コンテキストを先頭で早期リターン検証 → 純粋部品・境界部品を順次呼び出し → `O-05` で進捗を可視化」する浅い構造を厳守する。

1. **初回起動・運用モード選択・金庫解錠（`O-01`）**
   - ガード：`D-30` で運用モード・Argon2id パラメータ・BYO Firebase 設定検証 → Mode C なら `B-06` で認証・メール確認・`/system/instanceConfig` オーナーロック検証（不一致なら即終了し Mode A/B/C-1 へ誘導）。
   - 遂行：`O-05` 進捗開始 → `B-01`（Worker Argon2id）で `MVK` 派生 → `D-03` で `GLK/CK` アンラップ（失敗時 Zeroize）→ `B-02`（および Mode B/C 同期）読込 → `O-02` が `D-06` で実名・仮名独立 RAM 検索インデックスを構築。
2. **原本証跡（`E-`）登録・重複/パスワードPDF検知・非破壊加工（`O-02`）**
   - ガード：金庫解錠済・対象事案選択済を確認。
   - 遂行：`O-05` 進捗開始 → `B-01`（`D-02`）で原本 `SHA-256/512` 算出 → `D-07` で重複検知＆`B-09` でパスワード保護 PDF 検査 → `D-05` で `E-` ID 採番 → `B-01`（`D-01`）で独立 DEK 暗号化 → `O-03` でローカル＋クラウド保存。
3. **共通（`GLK`）⇄事案別（`CK`）2フェーズ原子的双方向移設（`O-02`）**
   - ガード：確認モーダル承認確認 → `D-04` で他事案参照走査（共通→事案で参照残存時は移設をブロックし独立コピーへ誘導）。
   - 遂行：`O-05` 進捗開始 → `D-04` 2フェーズ計画生成 → `B-01` で新 DEK・新 AAD による再暗号化 → `D-02`/`D-04` で前後ハッシュ一致検証 → 新スコープ書込確認後に旧スコープ削除コミット（途中失敗時は旧スコープ無傷でロールバック）。
4. **時系列・監査履歴・期限・グラフ・金銭台帳分析（`O-07`）**
   - ガード：金庫解錠済・対象事案存在を確認。
   - 遂行：`D-14`/`D-15` で監査履歴付出来事更新・統合年表構築、`D-16` で法定期限緊急度評価、`D-17`/`D-18` で事実グラフ・組織図/関係図監査、`D-12`/`D-13` で契約支払予定展開・M:N 突合・遅延損害金/印紙代試算を行い、永続化対象は `B-01` 暗号化後に `O-03` へ委譲。
5. **BYO-AI 気づき分析・e-Gov 法令取得・Markdown Canvas 差分協働（`O-04`）**
   - ガード：BYO-AI 登録確認（未登録時は `D-22` のオフライン定型チェックリストまたは仮名化プロンプト出力へ分岐）→ 外部クラウド送信時は `D-31` SSRF 検証＋確認モーダル承認。
   - 遂行：e-Gov は `B-07` 取得＋`D-21` 正規化＋`B-02.putPublicLawCache` へ分離キャッシュ。AI は `D-19` で仮名化トークン置換＆残存 PII 警告確認 → `B-08` で AI 呼出 → `D-19` でトークン往復復元 → `D-10` でハンク単位 Diff 算出・引用整合検証。
6. **立場別提出出力（紙 PDF・Excel・mints ZIP・内容証明・組織図・プレゼン）＆限定 E2EE 共有（`O-06`）**
   - ガード：出力立場（中立/原告/被告）・`NameDisplayMode` 選択確認 → 仮名出力かつ未黒塗り画像ありの場合は `D-23`/`D-20` の警告表示。
   - 遂行：`D-23` 枝番付号証採番＋`EvidenceDescriptionRow` 生成 → 紙 PDF は `D-08` ページ処理判定＋`B-09` ラスタライズ＋`B-10`（黒塗り＝焼込 / 通常＝透明 OCR 層）、Excel は `D-12`/`D-13`＋`B-11`、mints ZIP は `D-25`＋`B-12`、内容証明は `D-24`、組織図は `D-18`、限定共有は `D-29`＋`B-01`＋（オンラインは `B-06`、オフラインは `B-14`）。

---

## 6. 責務超過検査・旧29部品からの再設計来歴（Step 8 ＆ Provenance）

旧設計（29部品：`D-01〜D-13`, `B-01〜B-11`, `S-01〜S-04`, `O-01`）に対して [責務分割・責務割当規範 §5（7質問）・§10 Step 8・§12（アンチパターン）](./norms/RESPONSIBILITY_ALLOCATION.md) を適用した結果、以下の責務混在・欠落を解消した。

| 旧設計の課題（棄却理由） | 新設計での解決（採用した責務境界） |
| :--- | :--- |
| 旧 `D-01` が AEAD 暗号化と原本二重ハッシュを混在（変更理由・契約が異なる） | `D-01: CascadeAeadCipher` と `D-02: DualHashDigestEngine` へ分離 |
| 旧 `D-02`・`S-01`・`S-04` 間で鍵階層と移設計画が重複・分散 | `D-03: KeyHierarchyEngine` と `D-04: CrossCaseMigrationPlanner` へ責務統合・純化 |
| 旧 `D-05` が契約/M:N台帳と法定遅延損害金/印紙代（法改正で変動）を混在 | `D-12: ContractPaymentLedgerEngine` と `D-13: StatutoryClaimCalculator` へ分離 |
| 旧 `D-06` が多尺度時系列・監査履歴・法的期限の 3 責務を混在 | `D-14: MultiScaleTimelineEngine` / `D-15: ImmutableAuditTrailEngine` / `D-16: LegalDeadlineEngine` へ分離 |
| 旧 `D-07` が統合ノードグラフと組織図/人物相関図を混在 | `D-17: FactEvidenceGraphEngine` と `D-18: OrgAndRelationChartEngine` へ分離 |
| 旧 `D-08`・`S-03` でライブ仮名 5 大ガードのうち進捗文言以外が UI へ散在 | `D-19: PseudonymMappingEngine` と `D-20: LiveLeakGuardPolicy`（5大ガード統合）へ再編 |
| 旧 `D-09` が原本完全性検証と非破壊加工レシピ/二層PDF判定を混在 | `D-07: EvidenceIntegrityEngine` と `D-08: RedactionRecipeEngine` へ分離 |
| 旧 `D-10` が e-Gov XML/JSON パースとオフライン事件類型チェック・簡裁検索を混在 | `D-21: EgovLawParser` と `D-22: DisputeProcedureGuideEngine` へ分離 |
| 旧 `D-11` が `DOC` 版管理/Officeチェックアウト/昇格と Markdown Diff を混在 | `D-09: DocumentRevisionEngine` と `D-10: MarkdownCanvasDiffEngine` へ分離 |
| 旧 `D-12` が立場別採番・内容証明(20×26)・mints(100文字/200MB)の3規格を混在 | `D-23: ExhibitNumberingAndBriefEngine` / `D-24: CertifiedMailFormatter` / `D-25: MintsSubmissionPlanner` へ分離 |
| 旧 `D-13` がクラウド容量ルーティングとリビジョン競合解決を混在 | `D-26: MultiCloudStorageRouter` と `D-27: SyncConflictResolver` へ分離 |
| 旧 `B-07` が PDF・Excel・mints ZIP の 3 バイナリ生成ライブラリを混在 | `B-10: CourtPdfExportAdapter` / `B-11: PaymentExcelExportAdapter` / `B-12: MintsZipExportAdapter` へ分離 |
| 欠落していた責務（RAM横断検索、限定共有ポリシー、金庫設定検証、SSRF検証、ブラウザOCR/PW-PDF検査、生存調停層） | `D-06`, `D-29`, `D-30`, `D-31`, `B-09`, `A-01`, `A-02` として正式部品化 |
| 旧 `O-01`（単一 Store）および Phase 1 時点の過密 `O-02`・`O-04`（各 22 協調部品） | 7つの凝集オーケストレータ（`O-01〜O-07`）へ分割し全 E2E 入口を完備 |

### 責務レビュー表 ＆ クイックチェック判定（規範 §11・§15・v2.7 Phase 3 同期済）

| 監査項目 | 判定 | 根拠 |
| :--- | :---: | :--- |
| 全91部品の責務を一文で説明できるか | **Yes** | §4 カタログおよび全91個別IF定義書で 1 文責務を明記（`CHANGE-v2.7` は既存 5 部品 `D-33`/`U-11`/`U-18`/`U-22`/`U-24` の契約拡張で完結し部品数 91 維持） |
| 責務はドメイン上または技術境界上の明確な意味を持つか | **Yes** | 1 概念／1 外部規格／1 外部プロトコル（`B-17` 同期 KV 境界含む）／1 UI 基礎・共通ヘッダー単位（`U-28`）へ分離済 |
| 責務は契約・境界条件・エラー型を含め欠落なく定義したか（YAGNI否定） | **Yes** | `docs/SPECIFICATION.md`（`REQ-001〜193`）＋`CHANGE-v2.7`（`REQ-194〜197`）および `docs/DATA_FORMAT_SPEC.md` 全機能・全不変条件を 100% 網羅（§7 参照） |
| 外部コンテキスト判断が下位部品へ混入していないか | **Yes** | §2 二分法で全外部判断を `O-01〜O-07` および薄い UI コンテナへ隔離し、`D-01〜D-37` と `U-01〜U-28` を純粋保持（`U-18` ポータルは Ref 由来 `ownerDocument`/`defaultView` のみ使用） |
| 内部不変条件が部品内部にカプセル化されているか | **Yes** | §4 各部品の内部不変条件列および判別共用体・必須 Props 契約（`U-22` `layer` 必須・`U-28` 全 13 項目必須含む）で型レベル強制 |
| 下位部品を単独で完全検証できるか | **Yes** | `D-01〜D-37` および `U-01〜U-28` は外部 I/O・Store/Adapter・暗黙時刻/乱数・グローバル `window.`/`document.` ゼロ、`B-17` は `KeyValueStoragePort` 注入で単体テスト完結 |
| 協調相手が必要最小限かつ交換可能か | **Yes** | 全部品に交換境界を明記し、層間一方向依存・UI→Adapter 直接依存ゼロ・基礎層→複合層逆流ゼロを厳守 |
| オーケストレータに下位計算・プロトコル詳細が漏れていないか | **Yes** | `O-01〜O-07` は外部判断と部品呼出順序のみを担当 |

---

## 7. 承認済み `docs/SPECIFICATION.md` 要件トレーサビリティマトリクス

| 要件領域（`docs/SPECIFICATION.md` / `docs/DATA_FORMAT_SPEC.md` / `security_spec.md` / `CHANGE-v2.6`） | 担当部品 ID |
| :--- | :--- |
| 4運用モード（Mode A/B/C-1/C-2）・オーナー限定 2 重ロック・Dirty Dozen 防御 | `D-30`, `B-02〜B-06`, `O-01`, `O-03`, `firestore.rules` |
| 超高強度 E2EE（Argon2id・3層鍵階層・24語・二重AEAD・AAD・Zeroize） | `D-01`, `D-03`, `D-30`, `B-01`, `O-01` |
| 共通（`GLK`）⇄事案別（`CK`）＆事案間（`CK_A ⇄ CK_B`）2フェーズ原子的双方向移設・ワークスペース完全コピー・5領域横断管理ハブ・参照ガード | `D-02`, `D-03`, `D-04`, `D-09`, `D-19`, `B-01`, `O-02` |
| 全11種統一 ID（`CTX-` 含む）・サブアンカー・枝番・全11種横断逆引き・`Cmd/Ctrl+K` 横断検索 | `D-05`, `D-06`, `O-02`, `O-07` |
| 原本不変 `E-`・重複/一括ハッシュ再検証・PW保護PDF検知・非破壊加工＆二層PDF | `D-02`, `D-07`, `D-08`, `B-09`, `B-10`, `O-02`, `O-03`, `O-06` |
| 作成文書 `DOC-`・Markdown Canvas 差分承認・Officeチェックアウト・共通雛形＆AI指示集双方向変換・`E-` 昇格 | `D-09`, `D-10`, `B-08`, `B-13`, `O-02`, `O-04` |
| マルチチャット差分抽出（`MSG-`・拡充12媒体・同一秒連投保護・改変/削除検知・名寄せ） | `D-11`, `O-02` |
| 契約（`AGR-`）・お金の動き（`TX-`）・残高検算・M:N突合・遅延損害金・60万円・印紙代・Excel | `D-12`, `D-13`, `B-11`, `O-07`, `O-06` |
| 多尺度時系列（`EVT-`・`CTX-`・統一日時表現・双方向同期）・監査履歴・法的期限（`DDL-`）・細分化時系列 4 シート（`U-07`・粒度実反映・選択ミニ操作バー・`onNotifyMessage`） | `D-14`, `D-15`, `D-16`, `D-33`, `D-34`, `D-37`, `O-07`, `U-07`, `U-14`, `U-17〜U-27` |
| ノードグラフ・案 A 人物属性タグ・細分化人物/組織 4 シート（`U-08`）・争点認否 1 シート（`U-09`: `claims-matrix`）・事実ベース組織図/相関図 | `D-17`, `D-18`, `D-33`, `D-34`, `D-37`, `B-10`, `O-07`, `O-06`, `U-03`, `U-04`, `U-05`, `U-06`, `U-07`, `U-08`, `U-09`, `U-14`, `U-17〜U-27` |
| 仮名化辞書合成・AI往復トークン・ライブ仮名 5 大実名漏洩ガード・仮名→実名復帰パスフレーズ認証 | `D-19`, `D-20`, `D-30`, `O-01`, `O-02`, `O-04`, `O-05`, `O-06` |
| e-Gov 法令 API v2＆グローバル IndexedDB キャッシュ・正規全 21 紛争類型・全国 705 庁裁判所検索 | `D-21`, `D-22`, `B-02`, `B-07`, `O-04`, `U-01`, `U-10` |
| BYO-AI 9大気づき分析・対話型 AI 相談（27 ツール・`U-12`/`U-13`）・ゼロログ CORS リレー | `D-19`, `D-22`, `D-24`, `D-31`, `D-35`, `D-36`, `B-08`, `A-02`, `O-04`, `U-12`, `U-13`, `U-22` |
| 出力時立場切替・枝番・紙PDF・書面内容証明・e内容証明・mints/TreeeS ZIP・限定 E2EE 共有 | `D-08`, `D-23`, `D-24`, `D-25`, `D-29`, `B-01`, `B-06`, `B-10`, `B-12`, `B-14`, `B-15`, `O-06` |
| マルチクラウドルーティング・競合解決・鍵ヘッダー自動同期・`.shokoban-vault` バイナリ暗号化コンテナ（SemVer `1.0.0`） | `D-26`, `D-27`, `D-28`, `B-02〜B-06`, `B-16`, `O-03` |
| 常設進捗・確認モーダル・3段階文字サイズ・テーマ連動 Privacy Curtain・タイマー/自動ロック/Zeroize・ゴミ箱完全消去・エラー境界 | `D-05`, `D-07`, `D-20`, `D-30`, `B-01`, `O-01`, `O-02`, `O-05`, `A-01`, `U-22`, `U-23` |
| Android / iOS / iPadOS / デスクトップ両対応 PWA 導入案内 | `D-32` |
| v2.5 共通基礎 UI 部品層（11 カテゴリ `U-17〜U-27`）＆ `[UI/FOUNDATION-ONLY]` 機械禁止（`REQ-181`, `REQ-188`）・厳密 3 層空間シェル（9 段階 z-index・外側縦スクロール廃止・最前面 `UiGlobalMessageDock`・`REQ-182`）・細分化 12 種マルチシート＆完全クローズ可能 Web ページタブ（`REQ-183`, `REQ-184`）・誤画面モーダレス根治＆時系列粒度連動（`REQ-185`）・上部メニュー簡潔化（`REQ-186`）・HTML/SVG 長文はみ出し物理ゼロ（`REQ-187`） | `D-33`, `D-34`, `D-37`, `U-01〜U-27` |
| **v2.6 未解錠外観テーマ/3 段階文字サイズ即時反映＆非機密 2 項目ローカル永続・金庫整合（`REQ-189`）・未解錠独立 4 画面共通トップバー `U-28` による `375×812` 横溢れ 0px＆44px タップ保証（`REQ-190`）・画面/本番 PDF/テスト `BIZ UDPGothic` 3 者書体完全統一（`REQ-191`）・合成データ限定 28 シナリオ実ブラウザ視覚＆7 大品質ゲート＆公開 GitHub Pages ギャラリー（`REQ-192`）・README 画面ギャラリー導線（`REQ-193`）** | `D-30`, `B-10`, `B-17`, `O-05`, `U-17`, `U-18`, `U-28`, `A-01` |
| **v2.7 全ポップアップ・メニュー・シート・ノード操作・モーダル実ブラウザ 60 シナリオ網羅検証＆新設ポップアップ専用品質ゲート `M-08`（`REQ-194`, `REQ-196`）・共通オーバーレイ表示構造一括根治（`D-33.computeAnchoredPopoverLayout`・`U-18` ポータル＋Flip/Clamp・`U-22` 必須 `layer`・`U-24` シートメニュー最前面ポータル・`U-11` Esc閉鎖＆配置メニューポータル・`NodeGraphView` アクションバー非重複・`REQ-195`, `REQ-197`）** | `D-33`, `U-11`, `U-18`, `U-22`, `U-24` |

---

## 8. 次工程（Phase 4A/4B/4C: テスト設計）へのハンドオフ指針

1. **IF策定ループ確定対象 SSOT**: 全 91 個別 IF 定義書（`docs/interfaces/*.md`）・共通契約型（`docs/interfaces/00-common-contracts.md`）・[`docs/DATA_FORMAT_SPEC.md`](./DATA_FORMAT_SPEC.md)・[`docs/ARCHITECTURE_LAYERS.md`](./ARCHITECTURE_LAYERS.md)・[`docs/INTERFACE_SPEC.md`](./INTERFACE_SPEC.md)（Phase 3 同期）は Phase 2（最終 IF 監査）完了ゲート（全 11 項目）を通過して確定する。
2. **Phase 4（テスト設計）の推奨バッチ順序（依存の下位から上位へ）**:
   - **Batch 1（基盤・暗号・安全・UI/PWA ポリシー・マルチシート）**: `D-01〜D-04`, `D-30`, `D-31`, `D-32`, `D-33`, `D-37`, `B-01`, `B-17`, `A-02`
   - **Batch 2（ID・証跡・文書・安全Markdown・チャット）**: `D-05〜D-11`, `D-36`, `B-09`, `B-13`
   - **Batch 3（金銭・時系列・監査・グラフ・多角投影・仮名）**: `D-12〜D-20`, `D-34`
   - **Batch 4（e-Gov・出力・AIツール・クラウド・バイナリコンテナ・共有）**: `D-21〜D-29`, `D-35`, `B-02〜B-08`, `B-10〜B-12`, `B-14`, `B-15`, `B-16`
   - **Batch 5（調停層・生存境界）**: `O-01〜O-07`, `A-01`
   - **Batch 6（基礎 UI 部品＆純粋 UI 部品・v1.9〜v2.6）**: `U-17〜U-27`, `U-01〜U-16`, `U-28`
3. **ファイル命名規約**: 1 責務部品につき 1 ファイル（例：`docs/interfaces/B17-browser-display-preference-store.md`, `docs/interfaces/U28-standalone-top-bar.md`）を維持する。
