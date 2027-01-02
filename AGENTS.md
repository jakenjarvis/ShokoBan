# AGENTS.md — 証拠番（ShokoBan）AIエージェント憲法（概要・目次）

> **位置づけ**: 本ファイルは、本リポジトリに関わるすべてのAIエージェントおよび開発者が**絶対遵守すべき最高規範（憲法）の概要および目次**である。
> **開発方式（SDD＋TDD）**: 本プロジェクトは **SDD（Spec-Driven Development / 仕様駆動開発）＋ TDD（Test-Driven Development / テスト駆動開発）** を採用する。**常に仕様ドキュメント群が唯一の正本（Single Source of Truth / SSOT）** であり、テストコードおよびプロダクションコードは確定した正本ドキュメントに従属する派生物（実装投影）とする。
> **運用鉄則**: AIエージェントは本ファイルの要約だけで作業してはならない。各工程の着手前に**必ず該当するリンク先ドキュメントの原文を参照**し、挙動・契約・UI振る舞いの変更や仕様の矛盾・不足を発見した場合は**絶対にコード先行で変更せず**、まず正本ドキュメント群（個別IF定義書および上位SSOT一式）を改定・同期・監査確定させてから TDD 工程へ進むこと。

---

## 1. 規範の優先順位（憲法階層）

ルール間で解釈が衝突した場合は、以下の上位から順に優先する。コーディング規約の基本方針は **Google TypeScript Style Guide** を採用し、本プロジェクト独自の [設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md) を最上位の実効規範とする。

1. **最上位実効規範（本プロジェクト固有の憲法文書群：`docs/norms/`）**
   - [証拠番（ShokoBan）設計・開発原則（Google TypeScript Style Guide 準拠）](./docs/norms/ENGINEERING_PRINCIPLES.md) — **衝突時の最優先規範**
   - [ドキュメント・資産編集権限ガバナンス規範（権限 SSOT）](./docs/norms/DOCUMENT_GOVERNANCE.md) — **全ファイルの承認レベル（L0〜L4）× フェーズ編集権限正本（L1 無断編集禁止）**
   - [責務分割・責務割当規範](./docs/norms/RESPONSIBILITY_ALLOCATION.md)
   - [IF監査・リファクタリング規範](./docs/norms/IF_REFACTORING_GUIDE.md)
   - [SDD ＆ TDD 実践規範（IF設計・テスト駆動開発）](./docs/norms/TDD_AND_INTERFACE_DESIGN.md)
   - [網羅的テストコード生成ガイドライン](./docs/norms/TEST_GENERATION_GUIDE.md)
2. **プロジェクト正本仕様・構造・個別IF定義書（SSOT）**
   - [プロダクト・機能・UI 正本仕様書（`docs/SPECIFICATION.md`）](./docs/SPECIFICATION.md) — **最上位プロダクト正本（Phase 11 統合確定・Phase 0A〜10 は読取専用）**
   - [UX/UI 正本仕様書・全画面サーフェス台帳（`docs/UX_UI_SPEC.md`）](./docs/UX_UI_SPEC.md) — **UX 原則・全画面サーフェス台帳・状態マトリクス・`U-xx` 抽出基準の正本（Phase 11 統合確定・Phase 0A〜10 は読取専用）**
   - 稼働中差分仕様書（`docs/changes/*.md`） — **Phase 0A/0B/0C で起草・承認される変更差分＆UX/UI 設計正本（Phase 11 統合後に `Merged` 凍結）**
   - [バイナリ暗号化コンテナ仕様書（`docs/DATA_FORMAT_SPEC.md`）](./docs/DATA_FORMAT_SPEC.md) — **独立データフォーマット正本（SemVer `1.0.0`・全バージョン双方向読み書き互換規定）**
   - [要件実装・実稼働監査チェックリスト（`docs/REQUIREMENTS_CHECKLIST.md`）](./docs/REQUIREMENTS_CHECKLIST.md)
   - [責務設計書（`docs/RESPONSIBILITY_DESIGN.md`）](./docs/RESPONSIBILITY_DESIGN.md) / [アーキテクチャ層マッピング ＆ 意味的最小責務カタログ](./docs/ARCHITECTURE_LAYERS.md)
   - [個別IF定義書群（`docs/interfaces/`・全責務部品索引）](./docs/INTERFACE_SPEC.md) および co-located `*.contract.ts`
3. **セキュリティ・データ不変条件・検証ゲート**
   - [セキュリティ仕様書 & Dirty Dozen 攻撃テスト規範（`security_spec.md`）](./security_spec.md)
   - [セキュリティ方針（`SECURITY.md`）](./SECURITY.md) / [Firestoreスキーマ定義（`firebase-blueprint.json`）](./firebase-blueprint.json) / [CI検証定義（`.github/workflows/ci.yml`）](./.github/workflows/ci.yml)
4. **ドメイン要件・免責・運用基準**
   - [プロダクト概要・免責事項（`README.md`）](./README.md) / [利用者・セルフホストガイド（`docs/USER_GUIDE.md`）](./docs/USER_GUIDE.md) / [初期要件調査ログ](./docs/reference/INITIAL_REQUIREMENTS_LOG.md)

---

## 2. 憲法骨子（絶対遵守の5大原則）

### 原則 1：責務設計・3抽象層（内部多層許容）・YAGNI否定（詳細は [設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md)・[責務分割・割当規範](./docs/norms/RESPONSIBILITY_ALLOCATION.md)・[層マッピング](./docs/ARCHITECTURE_LAYERS.md)）
- **判断の順序**: 「利用者の安全・セキュリティ・構造の完全性」を最優先とし、現実と調整するのは「スコープ（範囲）」のみとする。
- **責務の定義**: メソッド数ではなく「あるドメイン概念または技術的役割が、契約に基づいて一貫して遂行すべき仕事の集合（意味的最小責務）」を部品単位とする。
- **外部判断と内部不変条件の分離**: 外部コンテキスト（権限・モード・ユースケース分岐・実行順序）は `orchestrator` が判定し、部品内部の条件分岐へ混入させない。内部状態・整合性・不変条件は部品内部に閉じ込める。
- **大枠の3抽象層（各層内の複数サブ層を許容）**: `survival-arbiter` → `orchestrator` → `pure-logic-boundary` の一方向依存のみ許可し、逆流インポート・層跨ぎ捏造を禁止する。各抽象層の内部に複数のプロジェクト固有サブ層を設けることができる。
- **標準部品層モデル・UI 純粋部品原則（`Phase 0C` → `Phase 1` 必須抽出 ＆ 必須 Props 原則）・YAGNI 原則否定と偶発的 DRY 回避**: 純粋部品層は汎用フレームワークの標準クラスライブラリのように独立・完結した基盤部品群として構築する。**この純粋部品原則および IF 設計（`docs/interfaces/Uxx-*.md`・`*.contract.ts`）の対象化は UI コンポーネントにも等しく適用**し、UI を「薄い調停コンテナ（`orchestrator`・`adapters/` 直接参照禁止）」と「外部ストア・外部 I/O・暗黙時刻ゼロで Props＋コールバックのみで描画する **純粋 UI 部品（`pure-logic-boundary` / `U-xx`）**」へ厳格分離する。**UI 変更時は `Phase 0C` で純粋部品候補を列挙し、`Phase 1` 冒頭で必ず既存 `U-xx` 拡張／新規 `U-xx` 抽出／コンテナ留置（要理由）へ仕分ける**。また **`U-xx` へ新 Props を追加する際は原則必須（non-optional）** とし、親コンテナでの渡し漏れを TypeScript コンパイラで機械的に封殺する。「今使わないから削る（YAGNI）」を原則禁止し、採用した責務内では契約を欠落なく完全実装・検証する。同一責務内の改善は既存部品を安全に改修し、責務を超える場合は新部品へ分離して `orchestrator` で切り替える。

### 原則 2：Google TypeScript Style Guide 準拠・ハードコーディング厳格禁止・再発防止規約（詳細は [設計・開発原則 §3](./docs/norms/ENGINEERING_PRINCIPLES.md)）
- **早期リターン・ガード句・`continue` の許容**: 単一リターン原則は採用しない。ガード句・早期リターンを用いてネストを浅く保ち、一読しやすい制御フローとする（オーケストレータ層でも深いネストを避ける）。
- **命名・型安全・ハードコーディング厳格禁止**: Google TypeScript Style Guide に従い、ドメイン変数は記述的命名を徹底する。**暗号/通信/レイアウトの契約数値・ドメイン列挙選択肢（手書き `<option value="...">` 禁止・正本カタログ `.map()` 強制）・Z-index 数値（`WORKSPACE_LAYER_Z_INDEX` 強制）・色コード（Hex/`rgba` 直書き禁止・テーマトークン強制）・ストレージキー/ID 接頭辞のハードコーディングを厳格禁止**する。無検証 `e.target.value as ...` キャスト、`Result` 戻り値無視、空 `catch {}`、Create-Only 片側フォーム（CRUD 対称性違反）、無層 CSS ユーティリティ（`@layer` 違反）を禁止する。引数変更は原則避けつつ、暗号鍵・平文の Zeroize（`Uint8Array.fill(0)`）や性能上必須の局所バイナリ操作は明示例外とする。
- **検査基準の不変性・事実主義表現・未確認断定＆失敗状態の「正常」表現禁止**: テスト・Lint・セキュリティルールを通すための安易な基準緩和を禁止する。コード・コメント・ドキュメント・検証報告は情緒的メタファーを避け、事実ベースの工学的表現のみ記述する。**直接取得・実読していない項目（ログ本文・各ケースの `errors`・実 PNG 等）を推測で断定する行為を絶対禁止**とし、確認済の事実と未確認の範囲を必ず明示分離する。また、**CI の Run・ジョブ・ステップ・テストに 1 件でも失敗・未実行が残る状態を「正常」「正常稼働」「問題なし」等の誤解を与える表現で報告することを絶対禁止**とする（全ジョブ `success` かつ期待全件 Pass・失敗 0・未実行 0 を直接確認するまでは常に「失敗（不合格）」として扱う。詳細は [設計・開発原則 §6.1](./docs/norms/ENGINEERING_PRINCIPLES.md)）。

### 原則 3：SDD＋TDD 16独立フェーズワークフロー（Phase 0A/0B/0C 要求＆UX/UI仕様＋IF策定ループ＋4A/4B/4C＆7四層検証＋Phase 10 検収＋Phase 11 原本仕様統合＋問題種別手戻りルール）（詳細は [設計・開発原則 §1.5](./docs/norms/ENGINEERING_PRINCIPLES.md)・[SDD ＆ TDD 実践規範](./docs/norms/TDD_AND_INTERFACE_DESIGN.md)・[IF監査・リファクタリング規範](./docs/norms/IF_REFACTORING_GUIDE.md)・[テスト生成ガイドライン](./docs/norms/TEST_GENERATION_GUIDE.md)）
本プロジェクトは **ステージ 0（SDD / ヒアリング・CHANGE差分仕様・UX/UI設計仕様：Phase 0A・0B・0C）**・**ステージ I（SDD / `U-xx` 抽出含む IF 策定ループ：Phase 1〜3）**・**ステージ II（TDD / 三分割テスト＆UX/UIチェックリスト設計・実装・敵対的破壊テスト・リファクタリング・自動検証：Phase 4A・4B・4C・5〜9）**・**ステージ III（最終検収＆原本仕様書統合：Phase 10・11）** を結合した **16 の独立フェーズ（`Phase 0A / 0B / 0C・1〜3・4A / 4B / 4C・5〜11`）** で開発する。各フェーズの境界と編集許可範囲を厳守し、**複数フェーズを「Phase 0A–0B」「Phase 0B–0C」「Phase 1–2」「Phase 4A–4C」「Phase 4–5」「Phase 6–7」「Phase 10–11」のように 1 工程・1 ステップへまとめて表記・同時実行することを絶対禁止** とする（常に 1 フェーズずつ独立宣言・完了判定を行う）。

- **SDD 正本主義（原本直接編集禁止・CHANGE差分＆UX/UI設計駆動・コード先行/部分同期/無断機能削減/L1無断編集の禁止）**: 機能追加・仕様変更・UI の振る舞い/レイアウト規則変更・バグ修正（挙動や契約が変わるもの）は、必ず **Phase 0A（ヒアリング）** で要求・不具合を構造化して認識合わせし、**Phase 0B（CHANGE仕様策定）** で原本仕様書 [`docs/SPECIFICATION.md`](./docs/SPECIFICATION.md)・[`docs/UX_UI_SPEC.md`](./docs/UX_UI_SPEC.md) を直接改変せず **`docs/changes/<id>.md`（CHANGE 差分正本）** を起草・ユーザー承認したうえ、**Phase 0C（UX/UI設計仕様策定）** で UX ジャーニー・**全画面 UI 影響全数インベントリ（対象/非対象＋理由の全数表）**・導線対称性・状態マトリクス・純粋 UI 部品（`U-xx`）抽出候補を確定・ユーザー承認する。`Phase 1〜10` の全工程では **`docs/SPECIFICATION.md`＋`docs/UX_UI_SPEC.md`（現行正本・読取専用）＋ 承認済 `docs/changes/<id>.md`（＋必要時 `<id>-ux-ui.md`）** を仕様 SSOT として扱い、最終検収（`Phase 10`）に合格した後にのみ **Phase 11（原本仕様書統合・アーカイブ）** で両原本仕様書へクリーン統合する。「UI 変更だから既存仕様の範囲内」と自己判断してコード先行で変更する行為、既存機能を明示承認なく削減・到達不能にする行為、個別 IF のみ更新して上位正本の同期を後回しにする行為、および [`docs/norms/DOCUMENT_GOVERNANCE.md`](./docs/norms/DOCUMENT_GOVERNANCE.md) で `L1` に分類される憲法・規範・セキュリティ・CI 定義等を事前許可なく編集する行為を禁止する。
- **ステージ 0（SDD / 要求整理・差分仕様・UX/UI設計：Phase 0A → Phase 0B → Phase 0C）**:
  - **Phase 0A（ヒアリング）**: ユーザーから不具合（「ここがおかしい」）や新要望（「こうしてほしい」）を聞き取り、要求事項・課題・疑問点を `docs/changes/<id>.md` のヒアリング節へ構造化して **停止ゲート⓪-A（認識合わせ）** を行う。ハイブリッド運用時は **Helium での開始・実施を許容・推奨** する。
  - **Phase 0B（CHANGE仕様策定）**: 現行仕様との差分（Before/After・機能/データ/用語・既存機能非削除確認・受け入れ条件 AC）を `docs/changes/<id>.md` へ確定し、**必ず一旦停止（必須承認ゲート⓪-B：`status: awaiting_phase0_approval`）** してユーザーの明示承認を得てから `Phase 0C` へ進む（全モード共通・無断着工禁止）。仕様変更を伴わない純粋な内部修正時のみ `Phase 0A/0B` で「仕様変更なし」を明示確認して次へ進む。
  - **Phase 0C（UX/UI設計仕様策定）**: 承認済 CHANGE 仕様に基づき、`docs/UX_UI_SPEC.md` は直接編集せず `docs/changes/<id>.md`（または `docs/changes/<id>-ux-ui.md`）に **UX ジャーニー・UI 影響全数インベントリ（全画面・モーダレス窓・フォーム・モーダルの対象/非対象と理由）・導線対称性マトリクス・状態マトリクス・純粋 UI 部品（`U-xx`）候補リスト・実ブラウザ撮影対象リスト（対象画面／主要操作手順／成功・空・失敗時の期待表示／`1280×800`・`375×812`×明暗）** を確定し、既存 GitHub Pages 最新画像がある場合は AI が取得・確認したうえで **必ず一旦停止（必須承認ゲート⓪-C：`status: awaiting_ux_ui_approval`）** してユーザー承認を得てから `Phase 1` へ進む（※公開 Pages には合成データのみ使用・実データ/秘密情報厳禁。UI/UX 影響がゼロの純粋バックエンド変更のみ根拠明記で省略可）。
- **ステージ I（SDD / `U-xx` 抽出＆IF策定ループ：Phase 1 → Phase 2 ⇄ Phase 3）**: `Phase 1（IF設計）` 冒頭で **`Phase 0C` 全 UI 変更の `U-xx` 純粋部品仕分け（既存拡張／新規抽出／コンテナ留置＋理由）と必須 Props 原則** を必ず実施する。`Phase 2（IF監査）` は**読取専用（修正禁止）**で、`SPECIFICATION.md`・`UX_UI_SPEC.md`＋`CHANGE.md` との照合および **完了ゲート全 11 項目（項目 `[11]`：`U-xx` 抽出・必須 Props 監査を含む）** で判定する。指摘が 1 件でもあれば `Phase 3（IFリファクタリング）` で修正（または問題種別に応じ `Phase 1` / `0C` / `0B` / `0A` へ差戻）し、**修正後は必ず `Phase 2（IF監査）` へ戻って再監査**する。`Phase 3` から `Phase 4A` への直行は厳禁とし、`Phase 2` 完了ゲート全 11 項目 Pass（指摘 0 件）をもって IF 正本（SSOT）を確定する。
- **ステージ II（TDD / 五層検証設計・実装・敵対破壊・自動検証：Phase 4A → 4B → 4C → 5 → 6 → 7 → 8 → 9）**:
  - 事前テスト設計を **Phase 4A（Confirmation テスト設計：仕様確証）**・**Phase 4B（Black-Box Falsification テスト設計：実装を見ない契約破壊）**・**Phase 4C（UX/UI 検証テスト＆チェックリスト設計：純粋 `U-xx` 単体／全対象親コンテナ実配線／UX ジャーニー／機械 `grep`／Playwright 実ブラウザ視覚＆DOM 実測の 5 層自動テスト仕様＋全数インベントリ＆実画像確認欄付き 1 対 1 検収チェックリスト）** へ独立三分割する。
  - **Phase 5（Red）** で `4A`＋`4B`＋`4C` 統合テスト（Vitest＋UI 変更時は `e2e/**/*.e2e.ts`）の失敗観測および型検査通過 → **Phase 6（Green）** で完全実装＋横断 UI ルールに対する **`src/components/**` 全数 `grep` 監査** を実施した後、**Phase 7（White-Box Falsification：実装コード＆親コンテナ UI 配線敵対破壊テスト）** にて Green 実装コードと全親コンテナ呼び出し箇所を精読し、分岐死角・非同期競合・Props 渡し漏れ・直書き JSX 残存・画面間の機能/表記差・Zeroize 漏れ・Mutation 抜けを悪意を持って潰す攻撃テストを追加する（**Read White-Box, Assert Black-Box 原則**・実装コード編集禁止・攻撃成功〔Red〕時は `Phase 6` 等へ差戻し）。
  - その後 **Phase 8（Refactor）** → **Phase 9（自動検証）** を各 1 フェーズずつ単独実行する。UI/UX 変更を含むタスクでは、Phase 9 のローカル 4 ゲート通過後に **停止ゲート②-V（`status: awaiting_visual_ci`）** で一旦停止し、ユーザーの手動 Push による統合ワークフロー `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）完了後に、Run 全体の `conclusion` と GitHub Pages 公開 URL（`latest/manifest.json` ＆ PNG）を直接取得して次工程へ進む（※画像のリポジトリ自動コミット禁止）。
- **ステージ III（最終検収・原本仕様書統合：Phase 10 → Phase 11）**:
  - **Phase 10（検収）** は上位モデル（単体時は現在モデル）による最終審査（完全読取専用）。`Phase 0C` UI 影響全数インベントリ＋`Phase 4C` UX/UI 検収チェックリストを **1 行ずつ全数照合** し（要約合否禁止・1 画面漏れでも即 NG 差戻）、UI/UX 変更時は **GitHub Pages 最新コミットの DOM 実測全 Pass かつ AI 自身による PNG 実画像目視確認（見切れ・重なり・配色断絶・崩れなし）** を必須合格条件とする（実画像未確認のままコード・Vitest 合格のみで「検収 Pass」「完了」と宣言することを絶対禁止）。合格（Pass）後に **Phase 11（原本仕様書統合・アーカイブ）** で承認・検収済 `CHANGE.md` を `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` 等へ統合し、`CHANGE.md` を `Merged（L0 凍結）`、`WORKFLOW_STATE.md` を `idle` へリセットして完了とする。
- **問題種別ごとの手戻りルール（厳守）**: どのフェーズで問題が発覚しても、現在フェーズの編集権限を超えた直接修正（特に `Phase 6/8` での `*.test.ts` / `e2e/*.e2e.ts` 直接書き換えや `Phase 7/10` での実装コード直接修正）を厳禁とし、問題の種類に応じて規定の差戻先（要求変更→`0A`、機能仕様不足→`0B`、UX/UI 設計不備・画面列挙漏れ→`0C`、公開 IF・`U-xx` 抽出不備→`1` or `3`→`2`、正常系設計漏れ→`4A`、異常/攻撃設計漏れ→`4B`、UX/UI・実画面撮影テスト設計不備→`4C`、テストコード/`e2e` 記述不備→`5`、実装バグ・親コンテナ配線/grep 漏れ・White-Box 攻撃成功・実ブラウザ崩れ/DOM 実測失敗→`6`、品質/Lint 違反→`8`、統合記述ミス→`11`）へ戻す（完全表は [SDD ＆ TDD 実践規範 §2.2](./docs/norms/TDD_AND_INTERFACE_DESIGN.md)）。
- **ハイブリッドモデル協調 ＆ Compaction 耐性運用**:
  - `status: idle` から上位モデル（**Neon / Carbon**）で着手した場合は `orchestration_mode: hybrid` を自動有効化する。軽量モデル（**Helium**）で `Phase 0A（ヒアリング）` から着手した場合も、`Phase 0A` 認識合わせ停止時に「`Phase 0B` から Neon へ切り替えて `hybrid` へ移行」を選択できる（切替せず軽量モデルのまま `Phase 0B` へ進んだ場合は `standalone` としてモデル切替停止なしで完走する。※停止ゲート⓪-A/⓪-B/⓪-C および UI 変更時の②-V は全モード共通必須）。
  - ハイブリッドモードの停止ポイント：**⓪-A（0A→0B 認識合わせ＆任意 Neon 切替）**、**⓪-B（0B→0C CHANGE 仕様承認・必須）**、**⓪-C（0C→1 UX/UI 設計仕様承認・UI 変更時必須）**、**①（4C→5 実装モデル推奨・必須）**、**任意（6→7 高リスク案件の Neon 敵対攻撃切替推奨）**、**②-V（9→10 Push ＆ CI 実画面確認待機・UI 変更時全モード必須）**、**②（9→10 検収のため `lead_model` 切替・軽量実行時必須）**、**③（10 NG 差戻／上流差戻時・必須）**（基準・実測ログは [`docs/reference/HYBRID_WORKFLOW_LOG.md`](./docs/reference/HYBRID_WORKFLOW_LOG.md)）。

| フェーズ | 区分 | 目的 | 必読ドキュメント | 主な禁止事項 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0A: ヒアリング** | SDD 要求整理 | 不具合・新要望を聞き取り、要求事項・課題・疑問点を `docs/changes/<id>.md` ヒアリング節へ構造化し、**停止ゲート⓪-A（認識合わせ）** を実施（ハイブリッド時は Helium 可） | [設計・開発原則 §1.5](./docs/norms/ENGINEERING_PRINCIPLES.md), [正本仕様書](./docs/SPECIFICATION.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), [ワークフロー状態](./docs/WORKFLOW_STATE.md) | **原本仕様書・IF・型契約・テスト・実装コードの編集**、認識合わせ前の `0B` 自動進行 |
| **Phase 0B: CHANGE仕様策定** | SDD 差分仕様 | 原本仕様書は直接触らず、`docs/changes/<id>.md` に変更差分（Before/After・機能/データ/用語・既存機能非削除制約・AC）を確定し、**必ず停止（承認ゲート⓪-B）** してユーザー承認を得る | [設計・開発原則 §1.5](./docs/norms/ENGINEERING_PRINCIPLES.md), [正本仕様書](./docs/SPECIFICATION.md), 稼働中 `CHANGE.md`, [要件チェックリスト](./docs/REQUIREMENTS_CHECKLIST.md), [セキュリティ仕様](./security_spec.md) | **`docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` 直接編集・IF/型契約/テスト/実装の編集**、既存機能の無断削減、**承認前の `Phase 0C` 自動進行** |
| **Phase 0C: UX/UI設計仕様策定** | SDD UX/UI仕様 | `docs/UX_UI_SPEC.md` は直接触らず、UX ジャーニー・**全画面 UI 影響全数インベントリ（対象/非対象＋理由）**・導線対称性・状態マトリクス・`U-xx` 抽出候補・**実ブラウザ撮影対象リスト（操作手順・期待表示・`1280×800`/`375×812`×明暗・合成データ限定）** を `docs/changes/<id>.md`（または `<id>-ux-ui.md`）へ確定し、**必ず停止（承認ゲート⓪-C）** してユーザー承認を得る（UI 影響ゼロ時のみ根拠明記で省略可） | [設計・開発原則 §1.5](./docs/norms/ENGINEERING_PRINCIPLES.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), [正本仕様書](./docs/SPECIFICATION.md), 稼働中 `CHANGE.md` | **`docs/UX_UI_SPEC.md`・`docs/SPECIFICATION.md` 直接編集・IF/型契約/テスト/実装の編集**、代表画面だけの抜粋、実データ撮影指定、**承認前の `Phase 1` 自動進行** |
| **Phase 1: IF設計** | SDD IFループ | `SPECIFICATION.md`＋`UX_UI_SPEC.md`＋承認済 `CHANGE.md` を入力とし、**冒頭で全 UI 変更の `U-xx` 抽出仕分け＆必須 Props 設計を実施**したうえ、意味的最小責務・所属抽象層・契約・外部/内部二分法・設計来歴を個別 IF 定義書と型契約に起草する | [正本仕様書](./docs/SPECIFICATION.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), 稼働中 `CHANGE.md`, [設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md), [責務分割・割当規範](./docs/norms/RESPONSIBILITY_ALLOCATION.md), [責務設計書](./docs/RESPONSIBILITY_DESIGN.md), [層マッピング](./docs/ARCHITECTURE_LAYERS.md) | テスト設計・テストコード・実装・原本仕様書の編集、`U-xx` 抽出検討の省略・安易な任意 `?` Props 逃げ、監査の自己免除 |
| **Phase 2: IF監査** | SDD IFループ | 起草/修正済み IF を `SPECIFICATION.md`・`UX_UI_SPEC.md`＋`CHANGE.md` との整合性・機能脱落ゼロ・責務・外部/内部二分法・`U-xx` 抽出＆必須 Props・ユースケース貫通・セキュリティ・完了ゲート（全 11 項目）で批判的に横断監査する | [IF監査・リファクタリング規範](./docs/norms/IF_REFACTORING_GUIDE.md), [正本仕様書](./docs/SPECIFICATION.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), 稼働中 `CHANGE.md`, [責務分割・割当規範 §11・§15](./docs/norms/RESPONSIBILITY_ALLOCATION.md), [SDD ＆ TDD 実践規範 §2・付録B](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), 全関連IF定義書, [セキュリティ仕様](./security_spec.md) | **本フェーズ内での仕様書・CHANGE・IF・型契約・コードの一切の編集（完全読取専用）**、不合格 IF での `Phase 4A` 進行 |
| **Phase 3: IFリファクタリング** | SDD IFループ | Phase 2 指摘に基づき統合・分割・`U-xx` 抽出是正・型/エラー正規化・境界調整・曖昧仕様厳密化・IF 正本 SSOT 同期を行う（完了後は**必ず Phase 2 へ戻る**） | [IF監査・リファクタリング規範](./docs/norms/IF_REFACTORING_GUIDE.md), [責務分割・割当規範](./docs/norms/RESPONSIBILITY_ALLOCATION.md), Phase 2 監査指摘一覧, 全関連IF定義書 | **Phase 2 再監査を経ない `Phase 4A` への直行**、テスト/実装/原本仕様書の編集、機能要件・標準部品契約の無断削減 |
| **Phase 4A: Confirmationテスト設計** | TDD 設計（確証） | Phase 2 Pass 確定 IF＋`SPECIFICATION.md`＋`CHANGE.md` から、正常系・全有効入出力組合せ・正当遷移・業務ルール・AC のテストマトリクスと `Missing Requirements` を設計する | [テスト生成ガイドライン](./docs/norms/TEST_GENERATION_GUIDE.md), [テスト設計書](./docs/TEST_DESIGN.md), 確定IF定義書, [正本仕様書](./docs/SPECIFICATION.md), 稼働中 `CHANGE.md` | **テストコード（`*.test.ts`）・実装コードの記述**、`Phase 4B/4C` との統合実行 |
| **Phase 4B: Black-Box Falsificationテスト設計** | TDD 設計（反証） | 反証ペルソナへ完全切替し、実装を見ずに 11 項目エッジケース・異常遷移・攻撃（Dirty Dozen 等）・Mutation 観点の破壊テストマトリクスを設計する | [テスト生成ガイドライン §3](./docs/norms/TEST_GENERATION_GUIDE.md), [テスト設計書](./docs/TEST_DESIGN.md), 確定IF定義書, 稼働中 `CHANGE.md`, [セキュリティ仕様](./security_spec.md) | **テストコード（`*.test.ts`）・実装コードの記述**、外部コンテキスト違反テストの混入、`Phase 4C` との統合実行 |
| **Phase 4C: UX/UI検証テスト＆チェックリスト設計** | TDD 設計（UX/UI） | `Phase 0C` UX/UI 仕様＋確定 `U-xx` IF から、**5 層自動 UX/UI テストマトリクス（純粋 `U-xx` 単体／全対象親コンテナ実配線／UX ジャーニー／機械 `grep`／Playwright 実ブラウザ視覚＆DOM 実測）** と **全数インベントリ＆実画像確認欄付き 1 対 1 UX/UI 検収チェックリスト** を設計（※ハイブリッド時は完了後 **停止①**） | [テスト生成ガイドライン §2](./docs/norms/TEST_GENERATION_GUIDE.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), 稼働中 `CHANGE.md`（0C節）, 確定 `U-xx` IF定義書, [テスト設計書](./docs/TEST_DESIGN.md) | **テストコード（`*.test.ts` / `e2e/*.e2e.ts`）・実装コードの記述**、代表 1 画面だけの配線テスト抜粋、停止①の省略 |
| **Phase 5: Red** | TDD 実装 | `4A`＋`4B`＋`4C` マトリクスに基づき失敗するテストコード（`*.test.ts` / `*.test.tsx`・UI 変更時は `e2e/**/*.e2e.ts`）を生成し、Vitest 失敗（Red）観測および Playwright 型検査通過を確認する（AAA・1テスト1責務・独立性） | [SDD ＆ TDD 実践規範](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), [テスト生成ガイドライン](./docs/norms/TEST_GENERATION_GUIDE.md), 確定IF定義書, [テスト設計書](./docs/TEST_DESIGN.md) | **プロダクション実装コードの編集**、失敗未観測での `Phase 6` 進行 |
| **Phase 6: Green** | TDD 実装 | Phase 5 の Red テスト全通過＋確定 IF 契約（内部不変条件・Result エラー網羅）を完全実装し、横断 UI ルールは **`src/components/**` 全数 `grep` 監査（全ヒットを修正済／正当例外＋理由へ分類）** を完遂する | [設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md), [SDD ＆ TDD 実践規範](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), 確定IF定義書, 稼働中 `CHANGE.md`（0C節） | **テストコード（`*.test.ts(x)` / `e2e/*.e2e.ts`）の直接改変・緩和**（テスト不備時は `Phase 5` へ差戻）、YAGNI 的ハードコード、全数 `grep` 監査の省略、エラー握りつぶし |
| **Phase 7: White-Box Falsification** | TDD 敵対破壊 | Green 実装コードと **全親コンテナの UI 呼び出し箇所** を直接精読し、分岐死角・非同期競合・Props 渡し漏れ・直書き JSX 残存・画面間機能/表記差・Zeroize 漏れ・Mutation 抜けを悪意を持って潰す攻撃テストを追加・実行する（高リスク時は Neon 切替推奨） | [テスト生成ガイドライン §5](./docs/norms/TEST_GENERATION_GUIDE.md), [SDD ＆ TDD 実践規範 §2 Phase 7](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), 確定IF定義書, 稼働中 `CHANGE.md`（0C/4Cチェックリスト）, Green 実装コード | **プロダクション実装コードの編集**（攻撃成功〔Red〕時は `Phase 6` 等へ差戻）、内部実装詳細へ密結合した脆いテスト記述（Read White-Box, Assert Black-Box 厳守）、既存テスト緩和 |
| **Phase 8: Refactor** | TDD 実装 | 全テスト（Phase 5＋7）Green 維持のまま Google TS Style Guide・浅いネスト・外部条件排除・可読性・責務純化へ内部実装を整理する | [設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md), [責務分割・割当規範](./docs/norms/RESPONSIBILITY_ALLOCATION.md) | **テストコードの改変**、公開 IF の無断変更（必要時は `Phase 1` へ差戻） |
| **Phase 9: 自動検証** | TDD 検証 | `format:check` / `lint`（型・Biome・Rules・層/純粋/ハードコード/UI ID ガード）/ `test` / `build` の機械的品質ゲートを全通過させる。**UI/UX 変更時は停止②-V（`awaiting_visual_ci`）で一旦停止**し、ユーザー手動 Push による統合 `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）完了後に Run 結果と `manifest.json`・PNG を直接取得する（※ハイブリッドかつ軽量実行時は **停止②**） | [SDD ＆ TDD 実践規範 §2 Phase 9](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), [統合CI・視覚検証定義](./.github/workflows/ci.yml), [ワークフロー状態](./docs/WORKFLOW_STATE.md) | 本フェーズ内での直接編集、未通過での `Phase 10` 進行、検証基準の緩和、画像のリポジトリコミット |
| **Phase 10: 検収** | 最終検収 | 上位モデル（単体時は現在モデル）が `SPECIFICATION.md`・`UX_UI_SPEC.md`＋`CHANGE.md`・IF 契約・テスト妥当性・セキュリティ不変条件・**UI 全数インベントリ＆UX/UI チェックリスト 1 対 1 照合**・**GitHub Pages 実画面スクショ目視＆DOM 実測結果（UI 変更時必須）** を最終審査し、Pass で `Phase 11` へ、NG で問題種別に応じた差戻＋**停止③** | [正本仕様書](./docs/SPECIFICATION.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), 稼働中 `CHANGE.md`, [SDD ＆ TDD 実践規範 §2 Phase 10](./docs/norms/TDD_AND_INTERFACE_DESIGN.md), 全関連IF定義書, [テスト設計書](./docs/TEST_DESIGN.md), [ワークフロー状態](./docs/WORKFLOW_STATE.md) | **仕様・IF・テスト・コードの一切の編集（完全読取専用）**、UI 全数表を飛ばした要約合否、**実画像未確認での「検収 Pass」「完了」宣言**、NG 放置での `Phase 11` 進行 |
| **Phase 11: 原本仕様書統合** | SDD 統合完了 | 検収 Pass 済 `CHANGE.md` を `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md`（および必要時 `DATA_FORMAT_SPEC.md` / `REQUIREMENTS_CHECKLIST.md` 等）へ統合し、整合確認後に `CHANGE.md` を `Merged（L0 凍結）`・関連 SSOT 検収済同期・`WORKFLOW_STATE.md` を `idle` リセット | [正本仕様書](./docs/SPECIFICATION.md), [UX/UI正本仕様書](./docs/UX_UI_SPEC.md), 稼働中 `CHANGE.md`, [要件チェックリスト](./docs/REQUIREMENTS_CHECKLIST.md), [ワークフロー状態](./docs/WORKFLOW_STATE.md), [ハイブリッド運用ログ](./docs/reference/HYBRID_WORKFLOW_LOG.md) | **テストコード・プロダクションコード・型契約の編集**、未検収仕様の統合、`Phase 10` との統合実行 |

### 原則 4：純粋性・エラー境界・金銭精度の不変条件
- `src/domain/` および `src/store/services/` の純粋部品は **外部I/O（fetch / IndexedDB / Firestore / DOM / fs）ゼロ**、暗黙の `Date.now()` / 引数なしの `new Date()` / `Math.random()` / `crypto.getRandomValues()` 禁止（時刻・乱数はポート注入。暦日計算用の引数指定 `new Date(Date.UTC(...))` のみ許可）。
- ドメイン部品・ドメインサービス・境界アダプタの公開契約における想定内エラーは型安全な `Result<T, DomainError>` で返却する（フレームワーク標準の Error Boundary・Express ミドルウェア・回復不能な致命例外は言語標準の例外機構を使用可）。
- 金額・遅延損害金・印紙代はすべて **整数（円単位）** で演算する。

### 原則 5：証拠番（ShokoBan）固有のセキュリティ・証跡・UX不変条件（詳細は [security_spec.md](./security_spec.md)・[SECURITY.md](./SECURITY.md)）
- **超高強度ゼロナレッジE2EE**: Web Worker隔離 Argon2id ＋ 3層鍵階層（`MVK → GLK / CK / SK → 独立DEK`）＋ HKDF-SHA-512独立2鍵二重カスケードAEAD（`AES-256-GCM × XChaCha20-Poly1305`）＋ パディング ＋ 全コンテキスト結合AAD ＋ 即時Zeroize ＋ 2フェーズ双方向移設（他事案参照ガード）。
- **原本不変 ＆ 非破壊加工分離**: 原本証跡（`E-`）は1バイトも改変せず `SHA-256` / `SHA-512` 二重ハッシュで保全し作成文書（`DOC-`）と分離。PDF黒塗りページはラスタライズ焼き込み必須、通常ページは透明OCR層埋め込み。出来事（`EVT`）は編集差分監査履歴（`auditHistory[]`）を保持。
- **開発者リソース保護・BYO原則**: 開発者APIキーの第三者共有禁止（BYO-AI必須・鍵は本人金庫内のみ）。ホストFirebaseは `/system/instanceConfig.ownerUid` オーナー限定ロック＋Dirty Dozen 12種攻撃すべて `PERMISSION_DENIED`。サーバーログへの復号データ・認証情報・AIキー出力厳禁。
- **ライブ仮名5大実名漏洩ガード**: ①タブタイトル中立固定、②進捗・エラー文言マスク、③未黒塗りサムネイル保護、④URL非含有、⑤残存PII警告。
- **法務・UX規律**: 弁護士法72条免責の遵守、収集時は立場ニュートラル（原告/被告は出力時のみ切替）、全非同期処理の進捗可視化、3段階フォントサイズ（14/16/19px）、ゼロピル規律、モバイル固定UI15%以内・タッチ領域44px以上、および `window.alert` / `window.confirm` / `window.open` / `dangerouslySetInnerHTML` の使用禁止。

---

## 3. AIが遵守すべき全ドキュメント目次（完全リンク一覧）

### 3.1 プロジェクト憲法文書群（`docs/norms/`）
| 文書名 | リンク | AIが守るべき内容 | 参照タイミング |
| :--- | :--- | :--- | :--- |
| **証拠番（ShokoBan）設計・開発原則** | [docs/norms/ENGINEERING_PRINCIPLES.md](./docs/norms/ENGINEERING_PRINCIPLES.md) | **最優先適用原則**。SDD＋TDD（ドキュメント正本主義・仕様先行）、3コスト構造と利用者の負債ゼロ・AI既定バイアス自己点検・自工程完結、標準クラスライブラリ型純粋部品層とYAGNI否定、Google TS Style Guide準拠、3抽象層と非同期フロー追跡性、検査基準不変性、事実主義表現 | **全フェーズ常時（最優先）** |
| **ドキュメント・資産編集権限ガバナンス規範（SSOT）** | [docs/norms/DOCUMENT_GOVERNANCE.md](./docs/norms/DOCUMENT_GOVERNANCE.md) | **編集権限の唯一の正本**。承認レベル（`L0〜L4`）× フェーズ（`Idle / Phase 0A〜11`〔`0C`/`4C` 含む 16 フェーズ〕）の 2 軸 AND 判定、`SPECIFICATION.md`/`UX_UI_SPEC.md` と `docs/changes/**` の権限分離、リポジトリ全域 Default Deny、`L1` 事前承認プロトコル、セクション分割ロック | **全フェーズ・全ファイル編集前常時** |
| **責務分割・責務割当規範** | [docs/norms/RESPONSIBILITY_ALLOCATION.md](./docs/norms/RESPONSIBILITY_ALLOCATION.md) | 責務の定義、外部/内部条件二分法、意味的最小責務、責務境界7質問、AI必須8手順、責務レビュー表（§11）、アンチパターン（§12）、仕様変更時の分離交換判定（§13）、クイックチェック（§15） | Phase 1 / 2 / 3 / 8 / 9・仕様変更時 |
| **IF監査・リファクタリング規範** | [docs/norms/IF_REFACTORING_GUIDE.md](./docs/norms/IF_REFACTORING_GUIDE.md) | SDD ステージ I における Phase 2（IF監査・読取専用）と Phase 3（IFリファクタリング・IF正本SSOT同期）の分離と反復ループ規則、`U-xx` 抽出・必須 Props 監査、標準部品層原則と YAGNI 否定の両立、独立価値 4 判定質問、7 大視点、IF スメル処方カタログ、完了ゲート（全 11 項目） | **Phase 2・Phase 3 必読** / IF ループ差戻時 |
| **SDD ＆ TDD 実践規範（IF設計・テスト駆動開発）** | [docs/norms/TDD_AND_INTERFACE_DESIGN.md](./docs/norms/TDD_AND_INTERFACE_DESIGN.md) | SDD＋TDD 16独立フェーズ定義（Phase 0A/0B/0C ヒアリング・CHANGE・UX/UI仕様＋`U-xx` 抽出含む IF策定ループ＋4A/4B/4C＆7四層検証＋Phase 10 検収＋Phase 11 原本仕様統合＋ハイブリッドモデル協調＋問題種別手戻りルール表＋フェーズ結合禁止規則）、IF定義書必須テンプレート、Phase 6起草検査表、3抽象層マッピング規則（§3）、AIエージェント絶対制約10項目（§4）、Phase 2監査完了ゲート（付録B・全 11 項目） | **全フェーズ常時** |
| **網羅的テストコード生成ガイドライン** | [docs/norms/TEST_GENERATION_GUIDE.md](./docs/norms/TEST_GENERATION_GUIDE.md) | Confirmation（Phase 4A）/ Black-Box Falsification（Phase 4B）/ UX/UI 4層テスト＆検収チェックリスト（Phase 4C）/ Red テスト生成（Phase 5）/ White-Box Falsification ＆親コンテナ UI 配線敵対破壊テスト（Phase 7）の厳格分離、エッジケース11項目チェックリスト、Read White-Box Assert Black-Box 原則、Mutation Testing 観点自己レビュー、AAA・1テスト1責務 | Phase 4A / 4B / 4C / 5 / 7 |

### 3.2 プロジェクト正本仕様・構造・アーキテクチャ・個別IF定義書（SSOT）
| 文書名 | リンク | AIが守るべき内容 | 参照タイミング |
| :--- | :--- | :--- | :--- |
| **プロダクト・機能・UI 正本仕様書（SSOT）** | [docs/SPECIFICATION.md](./docs/SPECIFICATION.md) | **最上位プロダクト正本（AS-IS SSOT）**。全機能仕様・3ページ構成・固定グローバルナビ・無限ノードキャンバス・モーダレス窓・操作系・非削除制約・受け入れ条件（Phase 0A〜10 は読取専用・Phase 11 のみ統合更新） | **全フェーズ基準・Phase 11 統合対象** |
| **UX/UI 正本仕様書・全画面サーフェス台帳（SSOT）** | [docs/UX_UI_SPEC.md](./docs/UX_UI_SPEC.md) | **UX/UI 正本（AS-IS SSOT）**。UX 原則・全 41 コンポーネントの全画面 UI サーフェス台帳・標準状態マトリクス・導線対称性・`U-xx` 純粋 UI 部品抽出基準＆必須 Props 原則（Phase 0A〜10 は読取専用・Phase 11 のみ統合更新） | **Phase 0A / 0C / 1 / 2 / 4C / 6 / 7 / 10 / 11** |
| **稼働中 CHANGE 差分仕様書（`docs/changes/`）** | `docs/changes/*.md` | **変更差分＆UX/UI 設計正本**。Phase 0A ヒアリング整理・Phase 0B 変更差分（Before/After）・Phase 0C UX/UI 設計仕様（全数インベントリ・状態マトリクス・`U-xx` 候補）・受け入れ条件・統合ステータス（Phase 11 統合後に `Merged` 凍結） | **Phase 0A〜11 常時** |
| **バイナリ暗号化コンテナ仕様書（SSOT）** | [docs/DATA_FORMAT_SPEC.md](./docs/DATA_FORMAT_SPEC.md) | **独立データフォーマット正本（SemVer 管理）**。`.shokoban-vault` バイナリヘッダ・二重暗号化・圧縮/パディング・全バージョン双方向読み書き互換規約（Phase 11 で統合更新） | バックアップ/コンテナ変更時・Phase 0B〜11 |
| **要件実装・実稼働監査チェックリスト** | [docs/REQUIREMENTS_CHECKLIST.md](./docs/REQUIREMENTS_CHECKLIST.md) | 承認済み全要件の個別トレーサビリティと実稼働検証証跡（最新件数は本台帳を正とし Phase 11 で統合更新） | Phase 0B / 2 / 9 / 10 / 11 |
| **責務設計書（IF設計原本 / SSOT）** | [docs/RESPONSIBILITY_DESIGN.md](./docs/RESPONSIBILITY_DESIGN.md) | 正本仕様＋CHANGE から憲法準拠で設計・IF監査確定した全責務部品・外部/内部二分法・オーケストレーション制御フロー・要件トレーサビリティ | **Phase 1 / 2 / 3 必読** |
| **アーキテクチャ層マッピング ＆ 意味的最小責務カタログ** | [docs/ARCHITECTURE_LAYERS.md](./docs/ARCHITECTURE_LAYERS.md) | 大枠3抽象層と各層内のプロジェクトサブ層マッピング、許可/禁止インポート規則、現行実装カタログ | **全フェーズ常時** |
| **IF契約 ＆ 責務監査サマリ** | [docs/INTERFACE_SPEC.md](./docs/INTERFACE_SPEC.md) | 全責務部品の契約・純粋性・主要不変条件監査サマリ（最新部品数・索引の正本） | Phase 1 / 2 / 3 / 9 / 11 |
| **テスト設計書（トレーサビリティマップ）** | [docs/TEST_DESIGN.md](./docs/TEST_DESIGN.md) | IF定義書・`UX_UI_SPEC.md` とテストファイルの対応関係、Confirmation / Black-Box Falsification / UX/UI 4層テスト＆検収チェックリスト / White-Box Falsification 検証観点一覧 | Phase 4A / 4B / 4C / 5 / 7 / 10 |
| **ワークフロー実行状態（Compaction耐性チェックポイント）** | [docs/WORKFLOW_STATE.md](./docs/WORKFLOW_STATE.md) | 現在フェーズ・稼働中 CHANGE 文書・ハイブリッド/単体モード・上位モデル（Lead Model）・モデル推奨・差戻内容の永続引き継ぎ | **全フェーズ着手・再開・切替・完了時（必読・更新）** |

#### 個別IF定義書一覧（`docs/interfaces/` — 部品ごとの唯一の正・SSOT）
対象部品のテスト設計・実装・修正を行う際は、**必ず共通契約型（[`docs/interfaces/00-common-contracts.md`](./docs/interfaces/00-common-contracts.md)）と該当する個別IF定義書を先に読むこと**。全責務部品の最新件数および完全リンク一覧は [**IF契約 ＆ 責務監査サマリ（`docs/INTERFACE_SPEC.md`）**](./docs/INTERFACE_SPEC.md) を参照する。

### 3.3 セキュリティ・データスキーマ・検証ゲート規範
| 文書名 | リンク | AIが守るべき内容 | 参照タイミング |
| :--- | :--- | :--- | :--- |
| **セキュリティ仕様書 ＆ Payload-First Security TDD** | [security_spec.md](./security_spec.md) | Firestore 5大データ不変条件と `PERMISSION_DENIED` 必須の Dirty Dozen 12種攻撃ペイロード | Firebase/認証/共有変更時・Phase 2 / 4B / 7 / 9 |
| **セキュリティ方針** | [SECURITY.md](./SECURITY.md) | E2EE暗号構成、オーナー限定ロック、ゼロログCORSリレーのSSRF防御・無ログ規約 | サーバー/API/暗号変更時 |
| **Firestore スキーマ設計書** | [firebase-blueprint.json](./firebase-blueprint.json) | 全Firestoreコレクションの許可フィールド・必須項目・型・サイズ上限・ID正規表現制約 | Firestore読み書き・ルール変更時 |
| **統合 CI 多層検証 ＆ 実ブラウザ視覚検証パイプライン（GitHub Pages）** | [.github/workflows/ci.yml](./.github/workflows/ci.yml) | 単一ワークフロー `ShokoBan CI`（`verify`［`format:check` / `lint` / `test` / `build`］→ `visual-verify`［Playwright `e2e/**/*.e2e.ts` 実ブラウザ撮影・DOM 実測・axe 検証］→ `deploy-pages`［GitHub Pages `latest/manifest.json`＋PNG 公開、画像コミット禁止・合成データ限定］） | Phase 0C / 4C / 5 / 9 / 10 必須 |

### 3.4 プロダクト要件・免責・ドメイン背景（仕様整合の確認用）
| 文書名 | リンク | 確認すべき内容 |
| :--- | :--- | :--- |
| **プロダクト概要・免責事項** | [README.md](./README.md) | 4運用モード（Mode A/B/C-1/C-2）、全10種統一ID、弁護士法72条免責事項 |
| **利用者ガイド・セルフホスト手順** | [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) | 裁判実務の運用ルール、Firebase/Google Drive/Dropbox/R2 設定要件 |
| **初期調査・機能要件検討ログ** | [docs/reference/INITIAL_REQUIREMENTS_LOG.md](./docs/reference/INITIAL_REQUIREMENTS_LOG.md) | 少額訴訟・mints/TreeeS仕様・弁護士法72条配慮・ゼロナレッジ＋ローカルLLM構成のドメイン背景 |
| **ハイブリッドモデル協調運用・知見ログ** | [docs/reference/HYBRID_WORKFLOW_LOG.md](./docs/reference/HYBRID_WORKFLOW_LOG.md) | モデル切替の損益分岐基準（規模・往復コスト vs 削減効果）、代替計測指標、実運用ログ |

---

## 4. 作業開始前・完了前の絶対チェック（AIエージェント実行規約）

1. **着手・再開前（Compaction耐性チェックポイント・編集権限確認・SDD正本確認・単一フェーズ宣言＆統合禁止）**:
   - 新規実装・既存ファイル改修・UI 振る舞い/レイアウト変更を問わず、着手・再開前に必ず **[`docs/WORKFLOW_STATE.md`](./docs/WORKFLOW_STATE.md)** と **[`docs/norms/DOCUMENT_GOVERNANCE.md`](./docs/norms/DOCUMENT_GOVERNANCE.md)** を読み込み、現在モデル名と突き合わせて `hybrid` / `standalone`、稼働中 `active_change_doc`、および対象ファイルの承認レベル（`L0〜L4`）・フェーズ編集権限を確認する（`L1` 文書の無断編集厳禁）。
   - 挙動または契約変更を伴う作業は **SDD＋TDD に従い必ず CHANGE 差分仕様＆UX/UI 設計仕様先行（原本直接改変・コード先行禁止）** とし、**単一の現在フェーズ（`Phase 0A / 0B / 0C・1〜3・4A / 4B / 4C・5〜11` のいずれか 1 つ）** を明示宣言し、[設計・開発原則](./docs/norms/ENGINEERING_PRINCIPLES.md)・[正本仕様書](./docs/SPECIFICATION.md)・[UX/UI正本仕様書](./docs/UX_UI_SPEC.md)・稼働中 `CHANGE.md` および対象部品の個別 IF 定義書（`docs/interfaces/*.md`）を読み込んでから着手する。進捗チェックリスト（作業ステップ）・計画・実行では、**複数フェーズを 1 ステップへ統合する行為およびフェーズの無断省略を絶対禁止** とし、何の工程を実施しているか利用者が視覚的に把握できるよう **必ずフェーズ単位（1 対 1 対応）で日本語記載** する（例：`Phase 5: Red（失敗テスト追加）`、`Phase 6: Green（実装修正）`）。
2. **設計・実装・破壊テスト・モデル切替中（厳格な編集境界＆停止・ループ・問題種別手戻り — 権限正本は [`docs/norms/DOCUMENT_GOVERNANCE.md`](./docs/norms/DOCUMENT_GOVERNANCE.md)）**:
   - **Phase 0A（ヒアリング）**: 不具合・要望を聞き取り `docs/changes/<id>.md` ヒアリング節へ整理し、**停止ゲート⓪-A（認識合わせ）** を実施（ハイブリッド時は Helium 可・終了時に Neon 切替を任意案内）。原本仕様書・IF・コード編集禁止。
   - **Phase 0B（CHANGE仕様策定）**: 原本仕様書は触らず `docs/changes/<id>.md` に変更差分と AC を確定し、**必ず停止（承認ゲート⓪-B）** してユーザー承認を得る（仕様変更なしの純粋な内部修正時のみ「仕様変更なし」確認）。
   - **Phase 0C（UX/UI設計仕様策定）**: `docs/UX_UI_SPEC.md` は触らず、UX ジャーニー・**全画面 UI 影響全数インベントリ**・導線対称性・状態マトリクス・`U-xx` 抽出候補・**実ブラウザ撮影対象リスト（操作手順・成功/空/失敗時の期待表示・`1280×800`/`375×812`×明暗・合成データ限定）** を `docs/changes/<id>.md`（または `<id>-ux-ui.md`）へ確定し、既存 GitHub Pages 最新画像がある場合は AI が取得・確認したうえで **必ず停止（承認ゲート⓪-C：`status: awaiting_ux_ui_approval`）** してユーザー承認を得る（UI 影響ゼロ時のみ根拠明記で省略可）。
   - **Phase 1（IF設計）**: `SPECIFICATION.md`・`UX_UI_SPEC.md`＋`CHANGE.md` に基づき、**冒頭で全 UI 変更の `U-xx` 純粋部品仕分け＆必須 Props 設計を実施**したうえ、IF 定義書・型契約を起草する。
   - **Phase 2（IF監査）**: **仕様・CHANGE・IF・型契約・テスト・実装コードは完全読取専用（編集禁止）**（遷移・停止に伴う `WORKFLOW_STATE.md` 状態値更新のみ例外）。全 11 項目（項目 `[11]` `U-xx` 抽出・必須 Props 含む）で監査し、指摘があれば `Phase 3`（または問題種別に応じ `1` / `0C` / `0B` / `0A`）へ遷移。
   - **Phase 3（IFリファクタリング）**: Phase 2 指摘に基づく IF 修正・IF 正本 SSOT 同期のみ。完了後は **必ず Phase 2（再監査）へ戻り**、全 11 項目 Pass まで `Phase 4A` へ進まない。
   - **Phase 4A（Confirmationテスト設計）**: 正常系・有効組合せ・正当遷移・AC のマトリクス設計のみ（`*.test.ts`・実装禁止）。
   - **Phase 4B（Black-Box Falsificationテスト設計）**: 反証ペルソナで 11 項目エッジケース・異常遷移・攻撃・Mutation 観点の破壊マトリクスを設計（`*.test.ts`・実装禁止）。
   - **Phase 4C（UX/UI検証テスト＆チェックリスト設計）**: `Phase 0C` UX/UI 仕様から 5 層自動 UX/UI テストマトリクス（純粋 `U-xx` 単体／**全対象親コンテナ実配線**／UX ジャーニー／機械 `grep` パターン／**Playwright 実ブラウザ視覚＆DOM 実測**）＋全数インベントリ＆実画像確認欄付き 1 対 1 検収チェックリストを設計（`*.test.ts` / `e2e/*.e2e.ts`・実装禁止・UI 影響ゼロ時のみ根拠明記で省略可）。**`orchestration_mode: hybrid` の場合は完了時点で `WORKFLOW_STATE.md` を `awaiting_model_switch` へ更新し、推奨モデルと理由を提示して必ず一旦停止（停止①）** する。
   - **Phase 5（Red）**: `4A`＋`4B`＋`4C` に基づき `*.test.ts` / `*.test.tsx`（UI 変更時は `e2e/**/*.e2e.ts` を含む）を生成し、Vitest 失敗（Red）実測および Playwright 型検査通過を確認する。実装コード編集禁止。
   - **Phase 6（Green）**: Red テスト全通過＋IF 契約完全実装に加え、横断 UI ルールについて **`src/components/**` 全数 `grep` 監査（100% 修正済／正当例外＋理由分類）** を完遂する。**テストコード（`*.test.ts(x)` / `e2e/*.e2e.ts`）の直接書き換え禁止**（テスト不備時は必ず `Phase 5` へ差戻）。
   - **Phase 7（White-Box Falsification）**: Green 実装コードと **全親コンテナの UI 呼び出し箇所** を精読し、実装固有の弱点・Props 渡し漏れ・直書き JSX 残存・画面間差異を悪意を持って潰す攻撃テストを追加・実行する（**Read White-Box, Assert Black-Box**・実装コード編集禁止）。攻撃成功（Red）時は **`Phase 6`（実装・配線欠陥）** または **`Phase 0B/0C`（仕様・UX/UI 未定義）** へ差戻す。高リスク案件で軽量モデルが Phase 6 を実装した場合は、開始前に `lead_model` への任意切替停止を推奨する。
   - **Phase 8（Refactor）**: 全テスト Green 維持のまま内部構造純化。テスト改変・公開 IF 無断変更禁止。
   - **Phase 9（自動検証）**: 以下すべての機械的検証ゲートを通過させる（本フェーズ内での直接修正禁止）。
     - `npm run format:check`（Biome フォーマット準拠・差分 0 件）
     - `npm run lint`（`tsc --noEmit` ＋ `biome lint` ＋ `eslint firestore.rules` ＋ `scripts/check-architecture.mjs` 層依存・純粋性・ゼロピル・禁止 API・UI 内部 ID ガード エラー 0 件）
     - `npm run test`（全単体・契約・UX/UI 親コンテナ配線・White-Box 攻撃・セキュリティルールテスト通過）
     - `npm run build`（本番 PWA ビルド通過）
     - **停止ゲート②-V（UI/UX 変更時・全モード必須）**: ローカル 4 ゲート通過後、`WORKFLOW_STATE.md` を `status: awaiting_visual_ci` へ更新して一旦停止し、ユーザーに AI Studio の GitHub 連携から Push を依頼する。統合 `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）完了通知後、AI は最新コミット SHA の Run ID・全ジョブ／全ステップ `conclusion`・`https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`（全ケースの `errors` 明細を含む `expectedTotal === passed`・`failed === 0`・`unexecuted === 0`）・対象 PNG を直接取得して確認する（未確認事項の推測断定、および失敗ステップ・失敗ケースが 1 件でも残る状態を「正常」と表現することを絶対禁止。UI 影響ゼロ時のみ省略可）。
     - **停止②（`orchestration_mode: hybrid` かつ現在モデルが `lead_model` でない場合必須）**: 完了時点で `WORKFLOW_STATE.md` を `awaiting_model_switch` へ更新し、`lead_model` 切替を案内して必ず一旦停止する。
3. **完了前（Phase 10 検収 → Phase 11 原本仕様書統合ゲート）**:
   - **Phase 10（検収）**: `orchestration_mode: hybrid` の場合は必ず `lead_model`（Neon / Carbon）で実行する（軽量モデルのまま到達した場合は実行せず切替案内して停止）。`SPECIFICATION.md`・`UX_UI_SPEC.md`＋`CHANGE.md`・IF 契約・テスト妥当性・セキュリティ不変条件・自動検証証跡、**`Phase 0C` 全数インベントリ＋`Phase 4C` UX/UI チェックリストの 1 対 1 全行照合**、および **（UI/UX 変更時必須）GitHub Pages 最新コミットの DOM 実測全 Pass ＆ AI 自身による PNG 実画像目視確認** を **完全読取専用** で最終審査する。**実画像の取得・目視確認なしに、コードや Vitest の合格だけで「検収 Pass」「完了」と宣言することを絶対禁止**とする。
     - **不合格（NG）**: 直接修正せず、問題種別ごとの手戻りルール（[SDD ＆ TDD 実践規範 §2.2](./docs/norms/TDD_AND_INTERFACE_DESIGN.md)）に従い差戻先フェーズ・NG 指摘・推奨モデル（理由付き）を `docs/WORKFLOW_STATE.md` へ記録して **必ず一旦停止（停止③）** する。
     - **合格（Pass）**: 独立した **Phase 11（原本仕様書統合・アーカイブ）** へ進む。
   - **Phase 11（原本仕様書統合・アーカイブ）**: 検収 Pass 済 `docs/changes/<id>.md`（＋`<id>-ux-ui.md`）を [`docs/SPECIFICATION.md`](./docs/SPECIFICATION.md)・[`docs/UX_UI_SPEC.md`](./docs/UX_UI_SPEC.md)（必要に応じ `DATA_FORMAT_SPEC.md`・`REQUIREMENTS_CHECKLIST.md`・利用者向け文書）へ矛盾なく統合し、関連 SSOT ステータスを「検収済」へ同期、`CHANGE.md` を **`Merged（L0 凍結）`** へ更新、`hybrid` 時は `HYBRID_WORKFLOW_LOG.md` 末尾へ 1 行追記、`docs/WORKFLOW_STATE.md` を `status: idle` へリセットしたうえで完了報告を行う。
