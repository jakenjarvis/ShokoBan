# 証拠番（ShokoBan）SDD ＆ TDD 実践規範（IF設計・テスト駆動開発）

> **位置づけ**: 本書は、証拠番（ShokoBan）における **SDD（Spec-Driven Development / 仕様駆動開発）＋ TDD（Test-Driven Development / テスト駆動開発）** の標準ワークフロー、**CHANGE 差分仕様駆動による正本ドキュメント群（SSOT）の管理規則**、および **問題種別ごとの手戻りルール** を定めるプロジェクト固有規範である。
> **上位文書**: [証拠番（ShokoBan）設計・開発原則](./ENGINEERING_PRINCIPLES.md)、[責務分割・責務割当規範](./RESPONSIBILITY_ALLOCATION.md)、[ドキュメント・資産編集権限ガバナンス規範](./DOCUMENT_GOVERNANCE.md)

---

## 0. 目的：SDD＋TDD による仕様と実装の乖離防止・フェーズ分離・手戻り規律の徹底

「AI が先にコードを生成 → 仕様認識ズレ・UX/UI 実装漏れ・共通部品化の放棄によるコンテナ重複直書き・既存機能脱落・責務混在・契約不整合・テスト自己完結バイアス・ドキュメント陳腐化 → 大規模な手戻り」という問題は、**「原本仕様書を保護せずコード先行で進めること」**、**「機能仕様と UX/UI 設計仕様を分離せず全画面インベントリを持たないこと」**、**「UX/UI 仕様から純粋 UI 部品（`U-xx`）を計画的に抽出しないこと」**、**「確認テスト・破壊テスト・UX/UI 実結線＆チェックリスト・実装後敵対テストの混同」**、および **「フェーズ権限を破った場当たり修正」** に起因する。本書は、開発工程を **ステージ 0（Phase 0A・0B・0C：ヒアリング・機能 CHANGE 仕様・UX/UI 設計仕様）**・**ステージ I（Phase 1〜3：IF 策定ループ［冒頭に `U-xx` 抽出判定必須］）**・**ステージ II（Phase 4A・4B・4C・5〜9：三分割テスト＆UX/UI チェックリスト設計・実装・機械スキャン全数消込み・敵対的破壊テスト・リファクタリング・自動検証）**・**ステージ III（Phase 10・11：最終検収［UI インベントリ 1 対 1 消込み必須］＆原本仕様書統合）** の **16 の独立フェーズ（`Phase 0A / 0B / 0C・1〜3・4A / 4B / 4C・5〜11`）** へ厳密分離し、各フェーズの思考モード・編集権限・完了ゲート・手戻り先・ハイブリッドモデル切替ポイントを固定することで、ドキュメント・UX/UI・実装が常に構造的に一致する状態を保証する。

---

## 1. SDD＋TDD 16の独立フェーズによる開発ライフサイクル（1フェーズ = 1独立工程）

本プロジェクトの開発プロセスは、**ステージ 0（Phase 0A・0B・0C）**、**ステージ I（Phase 1〜3）**、**ステージ II（Phase 4A・4B・4C・5〜9）**、および **ステージ III（Phase 10・11）** の **16 の独立したフェーズ** で構成する。

```text
【ステージ 0：SDD / 要求整理・CHANGE 機能仕様・UX/UI 設計仕様（原本仕様書は直接編集しない）】
  Phase 0A: ヒアリング（不具合・新要望の聞き取り、要求・課題・疑問点を docs/changes/<id>.md ヒアリング節へ構造化 ※Helium 可）
     │
     ├─【停止ゲート⓪-A（全モード共通：ヒアリング認識合わせ＆任意モデル切替）】
     │   docs/WORKFLOW_STATE.md を awaiting_hearing_confirmation へ更新し、整理結果を提示して一旦停止。
     │   Helium 開始時は Phase 0B から Neon へ切替（hybrid 移行）または Helium 継続（standalone）を選択可能。
     ▼
  Phase 0B: CHANGE仕様策定（docs/SPECIFICATION.md は読取専用とし、docs/changes/<id>.md へ機能差分 Before/After・AC を確定）
     │
     ├─【必須承認ゲート⓪-B（全モード共通・機能仕様変更時必須）】
     │   docs/WORKFLOW_STATE.md を awaiting_phase0_approval へ更新し、CHANGE 機能仕様案を提示して必ず一旦停止。
     │   ユーザーの明示承認を得てから Phase 0C へ進む（※無断着工禁止。純粋内部修正で仕様変更なし時のみ例外）
     ▼
  Phase 0C: UX/UI設計仕様策定（docs/UX_UI_SPEC.md は読取専用とし、docs/changes/<id>-ux-ui.md［または CHANGE 内 UX/UI 仕様節］へ
            UX フロー・全画面 UI 影響インベントリ［対象/対象外＋理由］・導線対称性・状態マトリクス・共通純粋 UI 部品候補・実ブラウザ撮影対象リスト［合成データ限定］を確定）
     │      ※UI/UX に一切影響しない純粋バックエンド・暗号・内部改修のみ「UI/UX 影響なし」を明記して簡潔通過可
     │
     ├─【必須承認ゲート⓪-C（全モード共通・UI/UX 変更時必須）】
     │   docs/WORKFLOW_STATE.md を awaiting_ux_ui_approval へ更新し、UX/UI 仕様・全画面インベントリ・純粋部品候補・撮影対象リストを提示して一旦停止。
     │   ユーザーの明示承認を得てから Phase 1 へ進む（※無断着工禁止）
     ▼
【ステージ I：SDD / IF策定ループ（入力 SSOT = docs/SPECIFICATION.md ＋ docs/UX_UI_SPEC.md ＋ 承認済 CHANGE / UX-UI 差分仕様）】
  Phase 1: IF設計（冒頭に「UI純粋部品 U-xx 抽出・判定ステップ」を必須実施 → 責務・層・契約・必須 Props 原則・外部/内部境界・来歴の起草）
     │
     ▼
  Phase 2: IF監査（原本＋UX/UI＋CHANGE 照合・U-xx 抽出妥当性＆必須 Props・整合性・責務・セキュリティ横断監査 ※完全読取専用）
     ├─ [指摘あり / IF改善が必要]     ──▶ Phase 3: IFリファクタリング（監査指摘の修正・IF正本SSOT同期）
     │                                        │
     │                                        └──▶ 必ず Phase 2（再監査）へ戻る（※Phase 4A 直行厳禁）
     ├─ [根本的な責務・IF起草不足]    ──▶ Phase 1（IF設計へ差戻）
     ├─ [UX/UI 設計不足・矛盾]        ──▶ Phase 0C（UX/UI設計仕様策定へ差戻）
     ├─ [機能仕様不足・矛盾 / 要求変化] ──▶ Phase 0B（または Phase 0A）へ差戻
     │
     └─ [全 11 項目 Pass / 指摘 0 件] ──▶ IF定義書（SSOT）確定・ロック
                                            │
                                            ▼
【ステージ II：TDD / 三分割テスト＆UX/UIチェック設計・実装・敵対的破壊テスト・リファクタリング・自動検証】
  Phase 4A: Confirmationテスト設計（機能・IF 仕様確証：正常系・有効組合せ・正当遷移・業務ルール・AC ※コード禁止）
     │
     ▼
  Phase 4B: Black-Box Falsificationテスト設計（機能・IF 仕様反証：実装を見ず 11 項目エッジケース・攻撃・Mutation 観点 ※コード禁止）
     │
     ▼
  Phase 4C: UX/UI検証テスト＆チェックリスト設計（Phase 0C 仕様を正本に ①自動テスト設計［層1: U-xx単体 / 層2: 全対象親コンテナ実結線 / 層3: UXジャーニー / 層4: 機械スキャン / 層5: Playwright 実ブラウザ視覚＆DOM実測］と
            ②UX/UI検収チェックリスト［全画面インベントリ1対1消込み行＋状態マトリクス＋実画面URL・DOM実測・AI目視確認欄］を生成 ※コード禁止・UI/UX影響なし時は該当なし確認）
     │
     ├─【ハイブリッド停止①（orchestration_mode: hybrid 時必須）】
     │   docs/WORKFLOW_STATE.md を awaiting_model_switch へ更新し、Phase 5〜9 の推奨モデルと理由を提示して一旦停止
     ▼
  Phase 5: Red（4A＋4B＋4C 自動テスト項目を統合したテストコード *.test.ts(x) ＆ e2e/**/*.e2e.ts 生成・失敗観測 ※実装コード編集禁止）
     │
     ▼
  Phase 6: Green（IF契約＆UX/UI仕様の完全実装・Red全通過・横断UI要件時の全 UI ファイル機械スキャン全数消込み ※テスト改変・YAGNI省略禁止）
     │
     ├─【ハイブリッド任意停止（高リスク案件かつ Phase 6 を軽量モデル実装時）】
     │   実装者（Helium）と攻撃者（Neon）を分離するため lead_model 切替を提案可能
     ▼
  Phase 7: White-Box Falsification（Green 実装コードを精読し、ロジック死角＋全親コンテナ呼び出し箇所の Props 渡し漏れ・未配線・直書き残存を悪意を持って潰す ※実装編集禁止）
     ├─ [攻撃成功（Red 観測）] ──▶ 実装・結線欠陥は Phase 6（Green）へ差戻 / UX/UI 仕様未定義は Phase 0C / 機能仕様未定義は Phase 0B へ差戻
     └─ [攻撃不発（全 Green）] ──▶ Phase 8（Refactor）へ
     ▼
  Phase 8: Refactor（Phase 5＋7 全テスト Green 維持のまま内部実装純化 ※公開IF変更・テスト改変禁止）
     │
     ▼
  Phase 9: 自動検証（format / tsc / lint / rules / arch / test / build の機械的品質ゲート全通過 ※読取専用）
     │
     ├─【停止ゲート②-V（全モード共通・UI/UX 変更時必須：実ブラウザ視覚検証 Push ＆ CI 完了待機）】
     │   docs/WORKFLOW_STATE.md を awaiting_visual_ci へ更新し、ユーザーの手動 Push（コミットメッセージ提示不要）を依頼して一旦停止。
     │   統合 CI（ShokoBan CI: verify → visual-verify → deploy-pages）完了後、Run 結果と GitHub Pages の latest/manifest.json ＆ PNG を直接取得して次へ進む
     ├─【ハイブリッド停止②（hybrid かつ軽量モデル実行中のみ必須）】
     │   docs/WORKFLOW_STATE.md を awaiting_model_switch へ更新し、Phase 10 検収のため lead_model 切替を案内して一旦停止
     ▼
【ステージ III：最終検収 ＆ 原本仕様書統合】
  Phase 10: 検収（上位モデルによる最終審査：原本＋CHANGE＋UX/UI 一致・Phase 4C UIインベントリ1対1消込み表全行検証・実ブラウザ視覚検収［GitHub Pages PNG AI目視＋DOM実測］・非デグレ・セキュリティ ※完全読取専用）
     ├─ [NG / 差戻あり] ──▶ §2.2 問題種別ごとの手戻り表に従い差戻先と推奨モデルを WORKFLOW_STATE.md へ記録し停止③
     └─ [Pass / 全合格] ──▶ Phase 11（原本仕様書統合・アーカイブ）へ
     ▼
  Phase 11: 原本仕様書統合・アーカイブ（検収済 CHANGE / UX-UI 差分を docs/SPECIFICATION.md・docs/UX_UI_SPEC.md 等へ統合・Merged 凍結・idle リセット ※コード編集禁止）
```

### 1.1 フェーズ統合・同時実行・スキップの絶対禁止（厳守規則）

以下はすべて **重大な規範違反** とし、一切禁止する。

1. **フェーズ統合表記・一括実行の禁止**: タスク管理・進捗チェックリスト・実行ログ・フェーズ宣言において、「`Phase 0A–0B`」「`Phase 0B–0C`」「`Phase 1–2`」「`Phase 1〜3`」「`Phase 4A–4B`」「`Phase 4B–4C`」「`Phase 4–5`」「`Phase 6–7`」「`Phase 8–9`」「`Phase 10–11`」のように **複数のフェーズを 1 ステップへ束ねる表記や同時実行を行ってはならない**。
2. **原本仕様書の直接編集禁止 ＆ 停止ゲート⓪-A / ⓪-B / ⓪-C 無断通過禁止**: `Phase 0A〜10` の途中で `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` 等の原本仕様書を直接編集してはならない。また、`Phase 0A` 後の認識合わせ（停止ゲート⓪-A）、`Phase 0B` 後の機能仕様承認（必須承認ゲート⓪-B）、および `Phase 0C` 後の UX/UI 設計承認（必須承認ゲート⓪-C）を得ずに無断で次フェーズへ自動進行してはならない。
3. **監査と修正の混同禁止**: `Phase 2（IF監査）` の最中に仕様・CHANGE・UX/UI・IF・型契約を修正してはならない。監査は完全読取専用で指摘事項を確定し、修正は必ず独立した `Phase 3（IFリファクタリング）`（根本不足・仕様不足なら `Phase 1` / `0C` / `0B` / `0A`）で行う。
4. **IF リファクタリングからの直行禁止（ループ強制）**: `Phase 3` の完了後に再監査なしで直接 `Phase 4A` へ進んではならない。修正後は **必ず `Phase 2（IF監査）` へ戻り、全 11 項目 Pass（指摘 0 件）を確認する**。
5. **Confirmation（4A）・Black-Box Falsification（4B）・UX/UI 検証設計（4C）・Red（5）の混同禁止**: `Phase 4A`・`Phase 4B`・`Phase 4C` は必ず独立して実施し、いずれのフェーズでもテストコード（`*.test.ts(x)`）を書いてはならない。テストコード生成と失敗観測は独立した `Phase 5（Red）` で行う。
6. **Green / Refactor でのテスト直接改変禁止 ＆ White-Box 攻撃での実装直接修正禁止**: `Phase 6（Green）`・`Phase 8（Refactor）` の中で `*.test.ts(x)` を直接書き換えてはならない（テスト自体に誤りがある場合は必ず `Phase 5` へ差し戻す）。逆に `Phase 7（White-Box Falsification）` の中でプロダクションコードを直接修正してはならない（攻撃成功〔Red〕時は必ず `Phase 6` 等へ差し戻す）。
7. **検収での直接修正禁止 ＆ 検収と原本統合の混同禁止**: `Phase 10（検収）` は完全読取専用とし、不備検出時は必ず §2.2 の手戻りルールに従い差し戻す。合格後の原本仕様書統合は独立した `Phase 11` で実施する。

---

## 2. 各フェーズの定義と実行規則

### 【ステージ 0：SDD / 要求整理・CHANGE 差分仕様】

#### Phase 0A: ヒアリング（要求・不具合の収集と構造化）

ユーザーから「ここがおかしい（不具合・違和感）」および「新たにこうしてほしい（機能要望・改善）」を聞き取り、要件・課題・確認事項を構造化して認識合わせを行うフェーズである。

- **役割**: 要件ヒアリング担当（Requirements Interviewer）
- **目的**: 曖昧な口頭要望・不具合症状・期待挙動・制約条件を質問と整理で明確化し、稼働中 CHANGE 文書（`docs/changes/<change-id>.md`、例：`docs/changes/CHANGE-v2.3-example.md`）の「ヒアリング・要求整理」セクションへ記録する。
- **編集権限**: `docs/changes/**`（稼働中 CHANGE 文書のヒアリング／要求整理節のみ。原本仕様書・IF・型契約・テスト・実装コードは編集禁止）。
- **ハイブリッド時のモデル適性**: 多往復の対話・論点整理が中心であるため、**Helium での開始・実施を推奨／許容** する（すでに Neon で開始した短い 1〜2 往復の要望であれば Neon 継続でもよい）。
- **停止ゲート⓪-A（全モード共通）**: ヒアリング整理が完了したら `docs/WORKFLOW_STATE.md` を `status: awaiting_hearing_confirmation` へ更新し、整理した要求・不具合一覧を提示して **一旦停止** する。ユーザーの認識合意を得てから `Phase 0B` へ進む。Helium で開始した場合は、この停止時に「`Phase 0B` から Neon へ切替（`hybrid` 移行）を推奨／このまま Helium 単体（`standalone`）継続も可」を明示案内する。

---

#### Phase 0B: CHANGE 仕様策定（差分仕様正本の確定）

原本仕様書 [`docs/SPECIFICATION.md`](../SPECIFICATION.md) を直接改変せず、「何を変更するか」を `docs/changes/<change-id>.md` へ差分仕様として確定するフェーズである。

- **役割**: 仕様策定者（Product / Spec Author）
- **目的**: 現行の `docs/SPECIFICATION.md`・`docs/DATA_FORMAT_SPEC.md`・`docs/REQUIREMENTS_CHECKLIST.md`・既存実装との矛盾・考慮不足を精査したうえで、以下 6 項目を `docs/changes/<change-id>.md` に厳密定義する：
  1. **メタ情報＆ステータス**（`Draft` / `Approved` / `Merged`・対象原本仕様節）
  2. **ヒアリング確定要件・不具合一覧**（Phase 0A の確定結果）
  3. **変更差分（Before / After）**（現行 `docs/SPECIFICATION.md` 該当節に対する追加・変更・挙動定義）
  4. **画面・操作・用語・制約詳細**（UI 振る舞い・レイアウト規則・セキュリティ不変条件への影響）
  5. **既存機能非削除確認**（既存機能の到達不能化・無断削減がないことの明記）
  6. **受け入れ条件（Acceptance Criteria / AC）**（Phase 4A・Phase 10 で 1 対 1 検証可能な完了条件）
- **編集権限**: `docs/changes/**`（稼働中 CHANGE 文書）のみ。**`docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md`・`docs/DATA_FORMAT_SPEC.md`・`docs/REQUIREMENTS_CHECKLIST.md`・IF・型契約・テスト・実装コードの編集は厳禁**。
- **仕様変更なし時の扱い**: 既存仕様どおりの純粋な内部バグ修正・内部リファクタリングでは、`Phase 0A/0B/0C` として「`docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` に対する仕様変更なし」を明示確認したうえで `Phase 1` へ進む。
- **必須承認ゲート⓪-B（全モード共通）**: 機能仕様の新規策定・改定を行った場合は、`docs/WORKFLOW_STATE.md` を `status: awaiting_phase0_approval`（`active_change_doc: docs/changes/<change-id>.md`、`next_phase: Phase 0C`）へ更新して **必ず一旦停止** し、CHANGE 機能仕様案の要点をユーザーへ提示する。**ユーザーの明示承認を得てから** `Phase 0C（UX/UI 設計仕様策定）` へ進む。

---

#### Phase 0C: UX/UI 設計仕様策定（UX フロー・全画面 UI 影響インベントリ・純粋 UI 部品候補の確定）

`Phase 0B` で承認された機能差分仕様を前提に、**UX（利用者の操作体験・情報階層・回復導線）** と **UI（リポジトリ内全画面・全モーダレス窓・全クイックフォーム・全ドロワーの具体仕様）** を独立した正本差分として確定するフェーズである。

- **役割**: UX/UI 設計アーキテクト（UX/UI Spec Author）
- **目的**: 原本 [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md) は直接改変せず、`docs/changes/<change-id>-ux-ui.md`（または稼働中 `CHANGE.md` 内の独立 UX/UI 設計仕様セクション）へ以下 6 項目を厳密定義する（既存画面の現行見た目を確認できる場合は、公開 GitHub Pages `https://jakenjarvis.github.io/ShokoBan/latest/manifest.json` の最新撮影結果も参照し、改修前の実画面状態を把握したうえで設計する）：
  1. **UX ジャーニー ＆ 情報優先順位**: ユーザーの入口 → 操作 → フィードバック → 結果反映 → 他画面/別視点での見え方、主役/控えめ情報の階層（タイトル最優先・ID 控えめ等）、空/エラー/前提不足/仮名時の回復導線。
  2. **UI 影響全数インベントリ（UI Surface Matrix — 代表列挙禁止）**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md) の全画面・全モーダレス作業台・全クイック登録フォーム・全ドロワー・全モーダルを漏れなく表に載せ、**1 件ごとに「対象（具体的な変更内容）／対象外（除外理由）」** を全数明記する。
  3. **導線対称性マトリクス**: 新規作成・完全編集・一覧/カード・関係マップ・時系列・サイドバー独立画面・モーダレス作業台・AI 相談の間で機能や表記の片手落ちがないことを定義する。
  4. **状態マトリクス**: 通常／空／大量件数／エラー／ライブ仮名／ライト＆ダーク／狭幅モバイル（44px）の各状態での見え方・活性/非活性条件を定義する。
  5. **純粋 UI 部品（`U-xx`）抽出候補リスト**: 2 箇所以上で共通出現する UI パーツ、または独自の状態・入力検証・複雑描画を持つ UI パーツを「`Phase 1` で `U-xx` 抽出・統一利用を検討すべき候補」として明示列挙する。
  6. **実ブラウザ撮影対象リスト（合成データ限定）**: CI 上の Playwright 実ブラウザ検証（`e2e/**/*.e2e.ts` → GitHub Pages）で撮影・DOM 実測すべき画面・ビューポート（基本：`1280×800` デスクトップ / `375×812` モバイル × ライト / ダーク）・操作手順・成功/空/失敗時の期待表示を列挙する。公開 Pages に掲載されるため **実データ・個人情報（PII）・機密情報の混入を絶対禁止し、合成デモデータのみを使用する** ことを明記する。
- **編集権限**: `docs/changes/**` のみ（`docs/UX_UI_SPEC.md`・`docs/SPECIFICATION.md`・IF・型契約・テスト・実装コードは編集禁止）。
- **UI/UX 影響なし時の扱い**: UI/UX に一切影響しない純粋バックエンド・暗号・内部データ処理のみのタスクは、`Phase 0C` にて「UI/UX 影響なし（該当なし）」を明示確認して停止ゲート⓪-C を省略し `Phase 1` へ進める。
- **必須承認ゲート⓪-C（全モード共通・UI/UX 変更時必須）**: UI/UX 設計仕様を起草したら、`docs/WORKFLOW_STATE.md` を `status: awaiting_ux_ui_approval`（`next_phase: Phase 1`）へ更新して **必ず一旦停止** し、UX フロー・UI 影響全数インベントリ・純粋 UI 部品抽出候補・実ブラウザ撮影対象リストをユーザーへ提示する。**ユーザーの明示承認を得てから** `Phase 1（IF設計）` へ進む。

---

### 【ステージ I：SDD / IF策定ループ】

> **Phase 1〜10 の仕様入力 SSOT**: この区間では常に **`docs/SPECIFICATION.md`＋`docs/UX_UI_SPEC.md`（現行正本・読取専用）＋ 承認済 `docs/changes/<change-id>*.md`（機能 CHANGE ＆ UX/UI 差分正本）** を仕様の唯一の正本として参照する。

#### Phase 1: IF設計（`U-xx` 抽出・判定ステップ ＆ 責務と契約の起草）

`docs/SPECIFICATION.md`＋`docs/UX_UI_SPEC.md`＋承認済 `CHANGE` / `UX-UI` 差分仕様を仕様入力として、対象部品の IF 定義書（および型契約）の初版または改定案を起草する。

- **役割**: IF 設計者（IF Designer）
- **必須冒頭工程：UI 純粋部品（`U-xx`）抽出・判定ステップ（UI 変更時必須）**:
  - `Phase 0C` の UI 影響全数インベントリおよび純粋 UI 部品候補の全項目を、IF 起草前に必ず以下の **3 区分** へ振り分ける（親コンテナへの重複直書きをデフォルト禁止とする）：
    1. **既存 `U-xx` の拡張・統一適用**: 既存部品の責務内なら既存 `U-xx` を拡張し、別画面に散らばる直書き JSX もその `U-xx` へ統一する。
    2. **新規 `U-xx` 純粋 UI 部品として抽出・IF 設計**: 以下のいずれかに該当する場合は必ず新規 `U-xx`（`docs/interfaces/Uxx-*.md`・`*.contract.ts`）として設計する：
       - 2 箇所以上の画面／視点／モーダレス窓／クイックフォームで同種の表示・操作が出るもの
       - 独自の入力検証・状態遷移・キーボード操作・SVG/複雑描画を持つもの
       - 既存巨大コンテナ画面の重複直書きや肥大化を増やすもの
    3. **薄いコンテナ調停 JSX に据え置く**: ストア接続やレイアウト配置のみの単純な糊（グルー）に限り許可し、**なぜ `U-xx` に抽出しないかの理由を設計書へ明記** する。
  - **新規 `U-xx` Props の原則オプショナル禁止**: 親コンテナの渡し忘れによるサイレント結線漏れを型レベルで防ぐため、新機能で `U-xx` へ追加する Props（コールバック・表示データ等）は **原則必須 Props（非オプショナル）** として設計する（真に不要な呼び出し元のみ明示的に `undefined` または判別モードを渡す）。
- **目的**: 確定仕様を満たすための意味的最小責務、外部/内部条件の二分法、抽象層マッピング、公開契約、交換境界、設計判断の来歴を個別 IF 定義書および型契約へ起草する（純粋ドメイン `D-xx`・境界アダプタ `B-xx`・調停 `O-xx`・純粋 UI 部品 `U-xx` すべて対象）。
- **編集権限**: 責務設計書・個別 IF 定義書・型契約ファイル・層カタログのみ（原本仕様書・UX/UI 原本・CHANGE 文書・テスト設計書・テストコード・プロダクション実装の編集禁止）。
- **次フェーズ遷移**: 起草完了後は必ず **Phase 2（IF監査）** へ進む（自己承認で `Phase 4A` へ進むことを禁止）。
- **成果物の配置先**:
  - 個別 IF 定義書：`docs/interfaces/` 配下（1部品1ファイル：`Dxx` / `Bxx` / `Oxx` / `Axx` / `Uxx`）
  - 型契約ファイル：実装と同階層の `*.contract.ts`（または `src/domain/common/contracts.ts`）
  - カタログ登録：`docs/ARCHITECTURE_LAYERS.md`
- **IF定義書の必須5セクションテンプレート**:

```markdown
# IF定義書: [部品名 / モジュール名]

## 1. 基本属性
- **所属抽象層**: [ survival-arbiter / orchestrator / pure-logic-boundary ]
- **プロジェクトサブ層**: [ 例: domain / adapters-storage / orchestrators / ui-components ]
- **選択理由**: [ この抽象層に分類する根拠を1文で記述 ]
- **責務の要約**: [ この部品が完全に遂行する仕事を1文で記述 ]
- **非責務 (Non-Responsibilities)**: [ この部品が絶対にやってはいけないこと ]

## 2. 契約 (Contract)
### 2.1 シグネチャ
- **入力 (Inputs)**: [ 型と意味 ]
- **出力 (Outputs)**: [ 正常時の戻り値の型と意味 ]
- **想定内エラー (Result Errors)**: [ Result<T, DomainError> 等で返すエラーの列挙と発生条件 ]

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- [ 条件1 ]
- [ 条件2 ]
※ これらは部品内部で判定せず、呼び出し元（オーケストレータ）が判定したうえで呼び出す。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- [ 条件1 ]
- [ 条件2 ]
※ これらは部品内部で検証し、不一致の場合は契約エラーとして返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: [ 内部で呼び出す他部品のIF名 ]
- **交換境界**: [ どのような仕様変更時に、別部品へ分離・交換するか ]

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: [ 検討したが採用しなかった分割案や層配置案 ]
- **棄却理由**: [ 現在のIF定義を選択した根拠（交換可能性・外部判断分離等の観点） ]
```

---

#### Phase 2: IF監査（整合性・責務・セキュリティ横断監査 — 完全読取専用）

Phase 1 で起草された IF 定義書群、または Phase 3 でリファクタリングされた IF 定義書群を、起草者バイアスから切り離して批判的に横断監査し、**Pass / Fail および指摘一覧を確定する読取専用フェーズ**である。

- **役割**: 設計監査者（Adversarial Reviewer）
- **目的**: `docs/SPECIFICATION.md`＋`CHANGE.md` との照合および部品間・層間・ユースケース貫通の視点で IF 定義書群と共通型契約を横断監査し、整合性不備・責務過不足・外部コンテキスト漏洩・型/エラー揺れ・曖昧仕様・セキュリティ欠落を漏れなく検出する。
- **編集権限**: **仕様・CHANGE・IF・型契約・テスト・実装コードは完全読取専用（一切の編集を禁止）**（※監査終了時の遷移・任意停止に伴う `docs/WORKFLOW_STATE.md` 状態値更新のみ例外）。
- **詳細規範**: [IF監査・リファクタリング規範 §2・§3・§4（Phase 2）・§5](./IF_REFACTORING_GUIDE.md)、[責務分割・責務割当規範 §11・§15](./RESPONSIBILITY_ALLOCATION.md)、本書付録 B「Phase 2 完了ゲート」
- **完了ゲートと遷移分岐**:
  - **1 項目でも Fail / 指摘あり（構造・型・契約の改善）** → **Phase 3（IFリファクタリング）** へ進む。
  - **根本的な責務・IF 起草不足 / `U-xx` 抽出漏れ** → **Phase 1（IF設計）** へ差し戻す。
  - **UX/UI 設計仕様の不足・矛盾** → **Phase 0C（UX/UI 設計仕様策定）** へ差し戻す。
  - **機能仕様矛盾・考慮不足 / 要求変更** → **Phase 0B（または Phase 0A）** へ差し戻す。
  - **全 11 項目 Pass（指摘 0 件）** → IF 定義書を **確定 SSOT** としてロックし、初めて **Phase 4A（Confirmation テスト設計）** へ進行可能とする。

---

#### Phase 3: IFリファクタリング（監査指摘に基づく IF 構造最適化）

Phase 2（IF監査）で記録された指摘事項に基づき、IF 定義書群・共通型契約・関連 IF 正本 SSOT 文書を構造最適化し、整合性を回復する専用フェーズである。Phase 8（実装リファクタリング）では公開 IF を変更できないため、公開 IF の構造負債はこのフェーズで完全に解消する。

- **役割**: 構造最適化エンジニア（IF Refactorer）
- **編集権限**: 個別 IF 定義書（`docs/interfaces/**`）・責務設計書・層カタログ・IF 監査サマリ（`docs/INTERFACE_SPEC.md`）・型契約ファイル（`*.contract.ts`）のみ（原本仕様書・CHANGE 文書・テスト設計書・テストコード・プロダクション実装・`L1` 文書の編集厳禁）。
- **必須戻り遷移（ループ強制）**:
  - **Phase 3 完了後は、必ず Phase 2（IF監査）へ戻って再監査を実施する。**
  - **Phase 3 から Phase 4A へ直接遷移することを絶対禁止とする。**

---

### 【ステージ II：TDD / 二分割テスト設計・実装・敵対的破壊テスト・リファクタリング・自動検証】

#### Phase 4A: Confirmation テスト設計（仕様確証マトリクス作成）

Phase 2 最終 Pass 確定 IF 定義書および `docs/SPECIFICATION.md`＋`CHANGE.md` を SSOT とし、[網羅的テストコード生成ガイドライン](./TEST_GENERATION_GUIDE.md) の **Step 1〜3（Confirmation 担当ペルソナ）** のみを独立実行して `docs/TEST_DESIGN.md`（および `docs/test-designs/*.md`）へ仕様確証マトリクスを作成する。

- **役割**: Confirmation 担当（ドメインアナリスト／テストアーキテクト）
- **活動（Step 1〜3）**:
  1. **Step 1（既存テストコンテキスト分析）**: 既存 `*.test.ts` の命名・Fixture 構成・モック／ポート注入パターンを確認。
  2. **Step 2（仕様解析・状態遷移・仮定明示）**: 確定 IF 定義書と `CHANGE.md` から入出力・状態遷移・不変条件を抽出し、曖昧な仕様や未定義前提を `Missing Requirements` として明示（重大な仕様不足は `Phase 0B`、IF 曖昧さは `Phase 1` へ即差し戻す）。
  3. **Step 3（Confirmation マトリクス）**: 正常系（Happy Path）、仕様上の全有効入出力組合せ、正当な状態遷移、業務ルールおよび `CHANGE.md` の全 AC を 1 対 1 で網羅するテストマトリクスを設計。
- **編集権限**: テスト設計書（`docs/TEST_DESIGN.md`, `docs/test-designs/*.md`）のみ。
- **禁止事項**: **テストコード（`*.test.ts`）・実装コードの記述禁止**、および **`Phase 4B` との統合実行禁止**。完了後は独立した `Phase 4B` へ進む。

---

#### Phase 4B: Black-Box Falsification テスト設計（実装を見ない仕様・契約破壊マトリクス作成）

`Phase 4A` 完了後、思考モードを **反証者（Adversarial Tester / シニア QA）** へ完全切替し、実装コードを書かず見ない純粋なブラックボックス視点で、[網羅的テストコード生成ガイドライン](./TEST_GENERATION_GUIDE.md) の **Step 4 および §3（11 項目エッジケースチェックリスト）** を独立実行する。

- **役割**: Black-Box Falsification 担当（Adversarial Tester / シニア QA）
- **活動（Step 4）**:
  - 異常系（Invalid Input, Permission Denied, External Failure）、境界値（Min/Max/Over/Under/Empty/Null）、不正状態遷移・途中失敗時ロールバック／Zeroize、非機能・非同期系（並行実行・タイムアウト・冪等性・クロックスキュー）、セキュリティ攻撃ベクトル（XSS/SSRF/AAD 改ざん/Dirty Dozen 等）を **11 項目チェックリスト** で 1 項目ずつ検証してマトリクス化。
  - Mutation Testing 観点で設計漏れを自己レビュー。
  - ※ IF 定義書「3.1 外部コンテキスト」の違反は呼び出し元の責務であるため対象外とする。
  - ※ 破壊検討中に仕様の穴・矛盾を発見した場合は `Phase 0B`、IF 契約の穴を発見した場合は `Phase 1` へ即差し戻す。
- **編集権限**: テスト設計書（`docs/TEST_DESIGN.md`, `docs/test-designs/*.md`）のみ（テストコード・実装コード編集禁止）。完了後は独立した `Phase 4C` へ進む。

---

#### Phase 4C: UX/UI 検証テスト ＆ チェックリスト設計（全画面実結線・UX ジャーニー・検収採点表の生成）

`Phase 4A`・`Phase 4B`（機能・IF 検証）とは厳格に分離し、**`Phase 0C` の UX/UI 設計仕様書（および `docs/UX_UI_SPEC.md`）を唯一の正本として**、UI 実装漏れ・親コンテナ結線漏れ・表記ブレ・体験破綻を 0 件にするための「自動テスト設計」と「UX/UI 検収チェックリスト」を独立生成するフェーズである。

- **役割**: UX/UI 品質検証アーキテクト（UX/UI Verification Designer）
- **生成する 2 種の必須成果物**（`docs/TEST_DESIGN.md` / `docs/test-designs/*.md` へ記録）：
  1. **UX/UI 自動テストマトリクス（`Phase 5` Red で全件コード化する 5 層）**:
     - **層 1（純粋 UI 部品 `U-xx` 単体テスト）**: Props 契約・状態マトリクス・入力検証・仮名マスク・ゼロピル・キーボード操作。
     - **層 2（全対象親コンテナ／全導線の実結線・実描画テスト）**: `Phase 0C` の UI 影響全数インベントリで「対象」とされた **すべての親画面・モーダレス窓・サイドバー版画面・クイックフォーム** について、抽出した `U-xx` の共通利用・Props 受け渡し・ボタン/フォーム操作のストア貫通・実表示ラベルを検証。
     - **層 3（UX ジャーニー貫通テスト）**: 入口 → 操作 → フィードバック → 別画面/別視点での反映 → 編集/Undo の一連ユーザー体験フローを検証。
     - **層 4（機械スキャン `grep` 消込み対象パターン定義）**: 横断 UI ルール（例：禁止表記、旧 ID 連結パターン、旧直書き JSX、無反応ハンドラ等）に対する `src/components/**` 全ファイル検索パターンと許可例外基準を明文化。
     - **層 5（Playwright 実ブラウザ視覚＆DOM 実測検証：`e2e/**/*.e2e.ts`）**: `Phase 0C` の実ブラウザ撮影対象リスト（合成データ限定）に基づき、実ブラウザ上での横はみ出し `0px`（`scrollWidth <= clientWidth`）・コンソール/ページエラー `0` 件・実クリック/テーマ切替等の状態反映・ボタンタップ領域等の DOM 実測指標、および GitHub Pages 公開用 PNG＋`manifest.json` 出力シナリオを定義。
  2. **UX/UI 検収チェックリスト（`Phase 7` 攻撃・`Phase 10` 検収の公式採点表）**:
     - `Phase 0C` の **UI 影響全数インベントリ全行と 1 対 1 で対応する消込み行**（画面・導線名／使用すべき `U-xx`／対応実結線テスト ID／`grep` 残存 0 件確認欄／実ブラウザ撮影 URL・DOM 実測結果・AI 目視確認欄）。
     - 状態マトリクス（通常・空・大量・エラー・仮名・ライト＆ダーク・モバイル 44px）および視覚・UX 品質（タイトル最優先・ID 控えめ・文言統一・見切れ/重なりゼロ）の点検項目。
- **UI/UX 影響なし時の扱い**: `Phase 0C` で「UI/UX 影響なし」と確定済みのタスクのみ、`Phase 4C` でも「UI/UX 検証該当なし」を明記して簡潔通過する。
- **編集権限**: テスト設計書（`docs/TEST_DESIGN.md`, `docs/test-designs/*.md`）のみ（テストコード・実装コード編集禁止）。
- **ハイブリッド停止①（必須）**: `orchestration_mode: hybrid` の場合、`Phase 4C` 完了時点で `docs/WORKFLOW_STATE.md` を `status: awaiting_model_switch`（`next_phase: Phase 5`）へ更新し、[`docs/reference/HYBRID_WORKFLOW_LOG.md`](../reference/HYBRID_WORKFLOW_LOG.md) §1・§1.5 の基準に基づき `Phase 5〜9` の推奨モデルと理由を提示して **必ず一旦停止** する。

---

#### Phase 5: Red（失敗テストコードの生成 ＆ 失敗観測）

Phase 4A（Confirmation）・Phase 4B（Black-Box Falsification）・Phase 4C（UX/UI 5 層自動テストマトリクス）で確定した全マトリクスを、実行可能なテストコード（`*.test.ts` / `*.test.tsx` および UI/UX 変更時の `e2e/**/*.e2e.ts`）へ変換し、実装前に失敗（Red）を実際に観測する。

- **入力**: Phase 2 確定済みの個別 IF 定義書、Phase 4A/4B/4C テスト設計マトリクス。
- **活動（Step 5）**: Google TypeScript Style Guide 準拠（AAA パターン・1 テスト 1 責務・Parameterized Test `it.each`・テスト間完全独立）でテストコードを生成し、Vitest を実行して期待どおりの失敗（Red）を観測する。あわせて UI/UX 変更時は `e2e/**/*.e2e.ts`（合成データ限定・PNG ＆ DOM 実測出力）を追加/更新し、型整合（`tsc --noEmit`）を確認する（実ブラウザ起動は CI / GitHub Pages で実行する）。
- **編集権限**: テストコード（`*.test.ts` / `*.test.tsx` / `e2e/**/*.e2e.ts`）およびテスト専用ヘルパーのみ。
- **禁止事項**: **プロダクション実装コードの編集禁止**。必ずテスト失敗（Red）を実行観測してから `Phase 6` へ進む。

---

#### Phase 6: Green（IF契約 ＆ UX/UI 仕様の完全実装 ＆ 全 UI 機械スキャン消込み）

- **目的**: Phase 5 の Red テストを全件通過させつつ、確定 IF 定義書の契約（内部不変条件・全 Result エラー）および `Phase 0C` UX/UI 設計仕様を欠落なく完全に実装する（YAGNI 原則否定）。
- **横断 UI 変更時の必須完了条件（全 UI ファイル機械スキャン全数消込み）**:
  - `Phase 4C` で定義された機械スキャン対象パターン（禁止表記・旧 ID 連結・抽出済 `U-xx` の未置換直書き JSX 等）について、`src/components/**` 全体へ `grep` を実行し、**ヒットした全箇所を 1 件ずつ「修正済／機械・法務用途等の正当例外（理由付き）」へ 100% 消込み** してから `Phase 6` を完了する（代表数画面のみ修正して残存箇所を放置することを厳禁とする）。
- **編集権限**: プロダクション実装コードおよび利用者向け文書（`README.md`・`docs/USER_GUIDE.md`）のみ。
- **禁止事項**: **テストコード（`*.test.ts(x)`）の直接改変・緩和（テスト自体に誤りがある場合は必ず `Phase 5` へ差し戻す）**、YAGNI 的ハードコード、エラー握りつぶし。契約矛盾や仕様不足を発見した場合は §2.2 の手戻りルールに従い即差し戻す。
- **起草検査表（作業単位ごとの自己点検）**:
  - 早期リターン・ガード句を活用し、不必要に深いネストを避ける。
  - 文脈から自明な値（`0` / `1` 等）を除く直接数値・列挙選択肢・Z-index・固定色は正本定数・カタログ・トークンから参照する。
  - `Result` 戻り値の未検査・空 `catch`・無検証 `as` キャストを禁止する。
  - 複雑化した処理は Phase 8 での内部構造整理対象として記録する。

---

#### Phase 7: White-Box Falsification（Green 実装コード敵対的破壊テスト ＆ UI コンテナ結線攻撃）

`Phase 6（Green）` で完成した実装コードを直接精読し、「悪意を持ってこの実装を潰す・すり抜ける・状態半壊させる・UI 結線漏れを暴く」視点から、事前 Black-Box テスト（`Phase 4B`）だけでは見抜けない **実装固有の構造的欠陥および UI 横断の取りこぼし** を暴く敵対的攻撃テストを追加・実行する独立フェーズである。

- **役割**: 敵対的コード攻撃者（White-Box Adversarial Tester）
- **主な攻撃対象（詳細チェックリストは [テスト生成ガイドライン §5](./TEST_GENERATION_GUIDE.md)）**:
  - 実装コード上の分岐死角・境界比較ミス（`<` vs `<=`）・早期リターン漏れ・Mutation（条件反転・演算子変更）で生き残る条件式
  - **UI コンテナ結線・横断漏れの精読攻撃（UI 変更時必須）**: `Phase 0C` の UI 影響全数インベントリおよび `Phase 4C` チェックリストを突き合わせ、全親コンテナ（ノードグラフ／サイドバー独立画面／モーダレス作業台／クイックフォーム／ドロワー）の呼び出し箇所を直接精読し、①`U-xx` への Props 渡し忘れ・`undefined` 逃げ、②一部画面だけの古い直書き JSX 残存、③別画面間の機能差・表記ブレ、④無反応ボタン／未結線ハンドラ、⑤イベントバブリング・stale closure・仮名マスク漏れを攻撃テスト化する。
  - セキュリティ・堅牢性の抜け道（例外の暗黙フォールバック、`slice()` 等で複製された一時バッファの Zeroize 漏れ、正規表現異常入力、途中失敗による状態半壊）
- **3 大必須ガードレール**:
  1. **Read White-Box, Assert Black-Box（脆いテストの防止）**: 弱点の特定は実装コード精読で行うが、**追加する攻撃テスト自体は必ず公開 IF またはユーザー操作経由のブラックボックス契約として記述**し、private 実装詳細へ密結合させない。
  2. **厳格な編集境界（実装コード編集禁止）**: 編集許可は `*.test.ts(x)`（新規攻撃テスト追加のみ・既存テスト緩和禁止）および必要に応じた `docs/TEST_DESIGN.md`（White-Box 攻撃ケース追記）のみ。**プロダクション実装コードは一切編集禁止**。
  3. **攻撃結果の判定と差戻し**:
     - **攻撃成功（テストが Red に落ちた）**: 実装・UI 結線欠陥が証明された場合は **`Phase 6（Green）` へ差戻し**（実装修正→再通過→必要に応じ `Phase 7` 再攻撃）。UX/UI 仕様未定義が原因なら **`Phase 0C`**、機能仕様未定義・矛盾が原因なら **`Phase 0B`** へ差戻す。
     - **攻撃不発（全テスト Green・弱点なし）**: 追加した破壊テストを強力な回帰安全網として保持したまま **Phase 8（Refactor）** へ進む。
- **ハイブリッド運用ルール（高リスク時の別モデル攻撃）**:
  - `orchestration_mode: hybrid` かつ `Phase 6` を軽量モデル（Helium）が実装した場合、高リスク案件（暗号・認証・`firestore.rules`・大規模 UI 横断配線・複雑な状態遷移）に該当するなら、**`Phase 6` 完了時点で任意停止し、`Phase 7` の敵対的攻撃を `lead_model`（Neon / Carbon）で実施することを推奨**する（実装者と攻撃者の別モデル分離）。通常・低リスク案件は担当モデルのまま `Phase 7` を実施し、`Phase 10` で `lead_model` が最終監査する。

---

#### Phase 8: Refactor（実装内部構造の純化）

- **目的**: Phase 5 および Phase 7 の全テストを常に Green に保ったまま、Google TypeScript Style Guide 準拠・浅いネスト・可読性向上・責務純化へ内部実装を整える。
- **活動**:
  - 早期リターン・ガード句の整理、重複・ハードコーディングの解消、記述的な命名への統一。
  - 部品内部への外部コンテキスト判定混入がないことの再確認。
  - 同一責務内の改善は既存部品を安全にリファクタリングし、責務超過や公開 IF 変更の必要性が見つかった場合は **Phase 1（IF設計）** へ差し戻す。
- **編集権限**: プロダクション実装コードおよび利用者向け文書のみ。
- **禁止事項**: **テストコード（`*.test.ts`）の改変**、公開 IF の無断変更。

---

#### Phase 9: 自動検証（機械的品質保証ゲート — 読取専用）

以下 3 層の機械的検証すべてをエラー 0 件で通過するまで Phase 10（検収）へ進んではならない。本フェーズ内でコードやテストを直接修正してはならず、失敗時は §2.2 の手戻りルールに従って該当フェーズへ差し戻す。

1. **構文・型・スタイル検証**: `npm run format:check`（Biome フォーマット）、`npm run lint:types`（`tsc --noEmit`）、`npm run lint:code`（Biome Lint）、`npm run lint:rules`（`eslint firestore.rules`）すべてエラー 0 件。
2. **動的検証**: `npm run test`（Vitest 全単体・契約・White-Box 攻撃・セキュリティルールテスト全通過）。
3. **構造的一貫性・ビルド検証**: `npm run lint:arch`（`scripts/check-architecture.mjs` による 3 抽象層依存方向違反ゼロ、純粋部品［ドメイン・純粋 UI `U-xx`］の外部 I/O・暗黙時刻・暗黙乱数・外部ストア参照ゼロ、UI からの `adapters/` 直接参照ゼロ、ハードコーディング禁止・ゼロピル規律・禁止ブラウザ API・UI/ヘルプ KB 内内部管理 ID 露出ゼロの機械検証）および本番ビルド `npm run build` 通過。

```bash
npm run format:check         # Phase 9-1: Biome コードフォーマット検査
npm run lint                 # Phase 9-1 & 9-3: tsc + Biome Lint + ESLint(firestore.rules) + 層依存ガード一括検証
npm run test                 # Phase 9-2: Vitest 全単体・契約・White-Box攻撃・ルールテスト
npm run build                # Phase 9-3: 本番 PWA ビルド検証
```

- **停止ゲート②-V（全モード共通・UI/UX 変更時必須：実ブラウザ視覚検証 Push ＆ CI 完了待機）**:
  - `Phase 0C` で UI/UX 影響ありとされたタスクは、`Phase 9` の全ローカル検証通過後に `docs/WORKFLOW_STATE.md` を `status: awaiting_visual_ci`（`next_phase: Phase 10`）へ更新し、**必ず一旦停止** してユーザーに AI Studio の GitHub 連携 UI から手動 Push を依頼する（※AI Studio 側でコミットメッセージは自動入力されるため、推奨コミットメッセージの提示は不要。また、スクリーンショット画像はリポジトリへ一切コミットしない）。
  - ユーザーの Push 完了報告後、統合 `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）の Run 完了および全ジョブ／全ステップの `conclusion` を直接確認し、GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`）から最新 `commit` SHA・全ケースの `errors` 明細を含む DOM 実測メトリクス（`expectedTotal === passed` / `failed === 0` / `unexecuted === 0`）および対象 PNG スクリーンショットを取得して `Phase 10（検収）` へ進む。**直接確認していない項目（ステップ標準出力ログ本文や各ケースの `errors` 等）を推測で断定してはならず、また失敗ジョブ・失敗ステップ・失敗/未実行ケースが 1 件でも残る状態を「正常」「正常稼働」等と表現することを絶対禁止とする**（UI/UX 影響が一切ない純粋バックエンド変更のみ、根拠を明記して省略可）。
- **ハイブリッド停止②（必須）**: `docs/WORKFLOW_STATE.md` が `orchestration_mode: hybrid` かつ現在モデルが `lead_model`（Neon / Carbon）でない場合、Phase 9 全通過（および停止ゲート②-V の Push 依頼案内と同時、または CI 完了後の検収開始前）に `docs/WORKFLOW_STATE.md` を `status: awaiting_model_switch`（`next_phase: Phase 10`）へ更新し、検収のため `lead_model` へのモデル切替を案内して **必ず一旦停止** する（すでに `lead_model` で実行中の場合はモデル切替停止なしで独立した `Phase 10` へ進む）。

---

### 【ステージ III：最終検収 ＆ 原本仕様書統合】

#### Phase 10: 検収（最終審査 — 完全読取専用）

`Phase 9（自動検証）` 全通過（および UI/UX 変更時は停止ゲート②-V の実ブラウザ視覚検証 CI 完了）後、上位モデル（ハイブリッド時は `lead_model` である Neon / Carbon、単体モード時は現在モデル）が、実装者バイアスから切り離して以下 6 観点を最終審査する。

- **役割**: 最終検収責任者（Acceptance Reviewer）
- **審査 6 観点**:
  1. **仕様・CHANGE・UX/UI・SSOT 意味的一致と非デグレ**: `docs/SPECIFICATION.md`＋`docs/UX_UI_SPEC.md`＋承認済 `CHANGE` / `UX-UI` 差分・個別 IF 定義書と実装挙動に意味的な乖離・手抜き・既存機能の隠れた到達不能化がないか。
  2. **UI 影響全数インベントリ ＆ UX/UI 検収チェックリストの 1 対 1 消込み（UI 変更時必須）**: AC 単位の要約合格を禁止し、`Phase 0C` の UI 影響全数インベントリおよび `Phase 4C` の UX/UI 検収チェックリストの **全行に対して「実装ファイル／共通 `U-xx` 適用／実結線テスト ID／機械スキャン残存 0 件／実画面撮影・目視結果」を 1 行ずつ突き合わせ**、1 行でも漏れがあれば NG 差戻しとする。
  3. **多層テスト妥当性**: Phase 4A（Confirmation）・Phase 4B（Black-Box Falsification）・Phase 4C（UX/UI 5 層自動テスト）・Phase 7（White-Box Falsification）の観点が欠落なくテスト化され、テスト緩和・アサーション形骸化・YAGNI 的ハードコードがないか。
  4. **責務・セキュリティ不変条件**: 外部/内部二分法、3 抽象層境界、E2EE・Zeroize・仮名 5 大漏洩ガード＆仮名→実名復帰パスフレーズ認証・SSRF・Firestore 不変条件・UX 規律に違反がないか。
  5. **自動検証証跡**: Phase 9 の全コマンド（`format:check` / `lint` / `test` / `build`）が最新コードで通過しているか。
  6. **実ブラウザ視覚検収（UI/UX 変更時必須）**: GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`）の最新実行結果について、①対象コミット SHA の一致、②全ケースの DOM 実測（横はみ出し `0px`・コンソール/ページエラー `0` 件・実クリック状態反映・タップ領域等）が全 Pass であること、③AI が対象 PNG スクリーンショットを直接視覚確認し、見切れ・重なり・文字潰れ・テーマ崩れ・横溢れ・無反応 UI が 0 件であること、④ユーザーへ確認用ギャラリー URL（`https://jakenjarvis.github.io/ShokoBan/`）を提示することを必須とする。**UI/UX 変更があるにもかかわらず実画像未確認のまま Pass・完了宣言することを厳禁とする**（確認後に一時ダウンロードしたローカル画像は必ず削除する）。
- **編集権限**: **仕様書・UX/UI 原本・CHANGE・IF・テスト・プロダクションコードすべて完全読取専用（一切の編集禁止）**（※終了時の遷移・停止・差戻記録に伴う `docs/WORKFLOW_STATE.md` 状態値更新のみ例外）。
- **判定結果と遷移**:
  - **Pass（全 6 観点合格）**: 検収合格を宣言し、独立した **Phase 11（原本仕様書統合・アーカイブ）** へ進む（※Phase 10 と Phase 11 を統合しない）。
  - **NG（1 点でも不備あり → 差戻）**: 具体的な NG 指摘・§2.2 に基づく差戻先フェーズ・推奨モデルと理由を `docs/WORKFLOW_STATE.md` へ記録し、**ハイブリッド時は必ず一旦停止（停止③）してモデル切替タイミングを提供する**。

---

#### Phase 11: 原本仕様書統合・アーカイブ（SSOT 統合完了）

`Phase 10（検収）` に合格した変更差分（`docs/changes/<change-id>.md` および UX/UI 差分仕様）を最上位原本仕様書群へ統合し、リポジトリの AS-IS SSOT を最新状態へ確定する最終フェーズである。

- **役割**: 仕様書統合・完了管理者（Master Spec Integrator）
- **活動**:
  1. 検収済 `docs/changes/<change-id>.md` および UX/UI 差分仕様の全変更内容を [`docs/SPECIFICATION.md`](../SPECIFICATION.md)・[`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（および該当時は [`docs/DATA_FORMAT_SPEC.md`](../DATA_FORMAT_SPEC.md)・[`docs/REQUIREMENTS_CHECKLIST.md`](../REQUIREMENTS_CHECKLIST.md) の `[x]` 実績と証跡）へ矛盾・統合漏れなく反映する。
  2. 関連 SSOT（`RESPONSIBILITY_DESIGN.md` / `ARCHITECTURE_LAYERS.md` / `INTERFACE_SPEC.md` / `docs/interfaces/**` / `TEST_DESIGN.md` / `README.md` / `USER_GUIDE.md`）の検収済ステータス・最終表記を同期する。
  3. 統合後の `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` に旧記述との矛盾や統合漏れがないことを検証する（記述ミスは Phase 11 内で修正、仕様自体の本質的矛盾が判明した場合は `Phase 0B` / `0C` へ差戻し）。
  4. 稼働中 `docs/changes/<change-id>*.md` のステータスを **`Merged（アーカイブ済・L0 凍結）`** へ更新する。
  5. `orchestration_mode: hybrid` の場合は [`docs/reference/HYBRID_WORKFLOW_LOG.md`](../reference/HYBRID_WORKFLOW_LOG.md) 末尾へ実運用ログ 1 行を追記する。
  6. [`docs/WORKFLOW_STATE.md`](../WORKFLOW_STATE.md) を `status: idle` / `orchestration_mode: none` / `lead_model: none` / `active_change_doc: none` へリセットし、全工程完了を報告する。
- **編集権限**: `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md`・`docs/DATA_FORMAT_SPEC.md`・`docs/REQUIREMENTS_CHECKLIST.md`・稼働中 `CHANGE` / `UX-UI` 差分のステータス更新・関連 SSOT ステータス同期・`HYBRID_WORKFLOW_LOG.md` 末尾 1 行追記（`hybrid` 時）・`WORKFLOW_STATE.md` 状態値リセットのみ。**テストコード・プロダクションコード・型契約ファイルの編集は絶対禁止**。

---

### 2.1 ハイブリッドモデル協調 ＆ Compaction 耐性運用

AI Studio の継続チャット環境では内部 Compaction が非明示に発生するため、現在進行中の運用モード・稼働中 `CHANGE.md`・フェーズを会話記憶に依存させず、ワークスペース上の [`docs/WORKFLOW_STATE.md`](../WORKFLOW_STATE.md) へ永続化する。

1. **自動モード判定（ユーザー無宣言で動作 ＆ Phase 0A Helium 起動対応）**:
   - **新規タスク着手時（`docs/WORKFLOW_STATE.md` が `status: idle`）**:
     - 現在モデルが上位モデル（**Neon / Carbon**）→ `orchestration_mode: hybrid`、`lead_model: <現在モデル>` を記録して `Phase 0A`（または要求明確なら `0A` 確認後 `0B`）を開始。
     - 現在モデルが軽量モデル（**Helium** 等）→ `Phase 0A（ヒアリング）` は軽量モデルで効率よく実行し、**停止ゲート⓪-A（認識合わせ）** にて「`Phase 0B` から上位モデル（Neon / Carbon）へ切り替えて `hybrid` へ移行（推奨）／このまま軽量単体（`standalone`）で完走」の選択肢を明示案内する。
       - ユーザーが **Neon / Carbon へ切り替えて `Phase 0B` を再開した場合** → `orchestration_mode: hybrid`・`lead_model: <切替後の上位モデル>` へ自動確定。
       - ユーザーが **軽量モデルのまま `Phase 0B` を続行した場合** → `orchestration_mode: standalone`・`lead_model: <現在モデル>` を確定し、モデル切替のための停止を行わず `Phase 0B〜11` を単体完走する（※停止ゲート⓪-B・⓪-C は全モード共通必須）。
2. **標準停止ポイント一覧**:
   - **停止ゲート⓪-A（Phase 0A 完了 → Phase 0B 開始前・全モード共通）**: ヒアリング結果の認識合わせ。Helium 起動時は Neon 切替を案内。
   - **必須承認ゲート⓪-B（Phase 0B 完了 → Phase 0C 開始前・全モード共通）**: `CHANGE.md` 機能仕様案のユーザー明示承認。
   - **必須承認ゲート⓪-C（Phase 0C 完了 → Phase 1 開始前・全モード共通・UI/UX 変更時必須）**: UX/UI 設計仕様・UI 影響全数インベントリ・`U-xx` 抽出候補のユーザー明示承認。
   - **停止①（Phase 4C 完了 → Phase 5 開始前・`hybrid` 時必須）**: 作業難易度・リスク・変更規模の損益分岐および 5 大破綻パターンに基づき、`Phase 5〜9` の推奨モデルと理由を提示して必ず一旦停止。
   - **任意停止（Phase 6 完了 → Phase 7 開始前・`hybrid` かつ軽量モデル実装・高リスク案件時）**: 暗号・認証・`firestore.rules`・大規模 UI 配線・複雑な状態遷移では、`Phase 7（White-Box Falsification）` の敵対的攻撃を `lead_model` で実施する切替を提案可能。
   - **任意停止（Phase 2 Fail → Phase 3 開始前・`hybrid` 時）**: Phase 3 が大量の定型文書同期のみなら任意で切替提案可（Helium 実施後は `Phase 2 再監査` 前に `lead_model` 復帰のため一旦停止する）。
   - **停止ゲート②-V（Phase 9 自動検証完了 → 手動 Push ＆ CI 実画面確認待機・UI/UX 変更時は全モード共通必須）**: `docs/WORKFLOW_STATE.md` を `status: awaiting_visual_ci` へ更新し、ユーザーに Push（コミットメッセージ提示不要）を依頼して一旦停止。統合 `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）完了後、Run 結果と GitHub Pages の `latest/manifest.json` ＆ PNG を直接確認してから `Phase 10` へ進む。
   - **停止②（Phase 9 自動検証完了 → Phase 10 検収前・`hybrid` かつ軽量モデル実行中のみ必須）**: `lead_model` への復帰を案内して必ず一旦停止。
   - **停止③（Phase 10 検収 NG または軽量モデル実行中の上流差戻時・`hybrid` 時必須）**: 差戻先フェーズ・理由・推奨モデルを `WORKFLOW_STATE.md` へ記録して必ず一旦停止。
3. **誤モデル進行ガード**:
   - `orchestration_mode: hybrid` で `next_phase` が `Phase 10（検収）`・`Phase 11（原本統合）`・`Phase 2（再監査）` のときに現在モデルが `lead_model` でない場合は、実行へ進まず `lead_model` への切り替えを案内して停止する。
4. **モデル推奨時の損益分岐判定 ＆ 運用知見ログ**:
   - 損益分岐基準（5 ファイル以上・約 300 行以上 vs 小規模・高リスク・5 大破綻パターン）は [`docs/reference/HYBRID_WORKFLOW_LOG.md`](../reference/HYBRID_WORKFLOW_LOG.md) §1・§1.5 に従い、`Phase 11` 完了時に実測プロキシ指標を 1 行追記する。

---

### 2.2 問題種別ごとの手戻り（差戻）ルール表（全フェーズ厳守）

いずれのフェーズで問題が発覚した場合も、**現在フェーズの編集権限を超えた直接修正（例：`Phase 6/8` でのテスト改変、`Phase 7/10` での実装修正、`Phase 0B/0C` での原本直接改変）を絶対禁止**とし、発覚した問題の種別に応じて以下の差戻先へ必ず戻す。

| 問題種別 | 具体的な症状・例 | 差戻先フェーズ | 必須再実行ルート | 厳禁事項・ハイブリッド時の扱い |
| :--- | :--- | :---: | :--- | :--- |
| **1. 要求の誤認・新課題発覚・スコープ変更** | ユーザー意図との齟齬、追加要望、新たな不具合群の発見、対象範囲の拡大・縮小 | **Phase 0A**（ヒアリング） | `0A`（停止⓪-A）→ `0B`（承認⓪-B）→ `0C`（承認⓪-C）→ `1〜11` | 独断で要件を拡大・縮小・解釈確定しない。`hybrid` で軽量実行中なら停止③で上位モデル確認を案内 |
| **2. 機能仕様の矛盾・考慮不足・未定義・既存影響漏れ** | 業務ルール・制約・データ仕様の未定義、`CHANGE.md` 内の矛盾、既存機能との競合・非削除違反 | **Phase 0B**（CHANGE 仕様策定） | `0B`（CHANGE 改定→承認⓪-B）→ `0C`（UX/UI 整合）→ `1〜11` | コード・IF 側で暗黙補完しない。`SPECIFICATION.md` は直接触らず `CHANGE.md` のみ改定 |
| **3. UX/UI 設計の不足・対象画面漏れ・導線不整合** | UX フロー欠落、UI 影響全数インベントリへの画面・窓・フォーム記載漏れ、状態マトリクス未定義、表示優先順位矛盾 | **Phase 0C**（UX/UI 設計仕様策定） | `0C`（UX/UI 改定→承認⓪-C）→ `1〜11` | 実装側で場当たりに UI を足さない。`UX_UI_SPEC.md` は直接触らず差分仕様のみ改定 |
| **4. 公開 IF 不足/変更・`U-xx` 抽出漏れ・責務分割誤り** | 公開シグネチャ変更、新部品・新 `U-xx` 抽出漏れ、オプショナル Props 逃げ、外部コンテキスト漏洩、層逆流依存、IF 曖昧仕様 | **Phase 1**（IF 設計）<br>※Phase 2 指摘の枠内調整なら **Phase 3** | `1`（または `3`）→ **必ず `2` 再監査 Pass** → `4A〜11` | `Phase 3` から `4A` への直行厳禁。`Phase 8`（Refactor）内で公開 IF を無断変更しない |
| **5. 正常系・AC・有効組合せのテスト観点漏れ** | `CHANGE.md` の AC や正当遷移・ビジネスルールの検証観点が `TEST_DESIGN.md` に欠落 | **Phase 4A**（Confirmation テスト設計） | `4A` → `4B` / `4C`（影響確認）→ `5〜11` | テスト設計書を更新せずにテストコードだけ場当たり追加しない |
| **6. 異常系・境界値・攻撃の設計観点漏れ** | 11 項目エッジケース・Dirty Dozen・不正遷移・Mutation 観点のブラックボックス設計漏れ | **Phase 4B**（Black-Box Falsification テスト設計） | `4B` → `4C`（影響確認）→ `5〜11` | テスト設計書を更新せずにテストコードだけ場当たり追加しない |
| **7. UX/UI 検証テスト・実結線・実ブラウザ撮影・チェックリスト設計漏れ** | 対象親コンテナの実結線テスト漏れ、UX ジャーニー欠落、機械スキャン対象漏れ、Playwright 実ブラウザ撮影・DOM 実測シナリオ漏れ、検収チェックリスト行不足 | **Phase 4C**（UX/UI 検証テスト＆チェックリスト設計） | `4C`（必要時停止①）→ `5〜11` | `U-xx` 単体テストのみで親コンテナ実結線や実ブラウザ撮影設計を省かない |
| **8. テストコードの不備** | パス誤り・Fixture 型不整合・正規表現ミス・Red 未観測・アサーション形骸化・テスト間依存・`e2e/**/*.e2e.ts` のセレクタ/シナリオ誤り | **Phase 5**（Red） | `5`（テスト修正＆Red 再観測）→ `6〜11` | **`Phase 6（Green）`・`Phase 8（Refactor）` 内での `*.test.ts(x)` / `e2e/**/*.e2e.ts` 直接修正は絶対禁止**。既存セキュリティ検証の緩和禁止 |
| **9. 実装バグ・UI 結線/展開漏れ・実ブラウザ視覚崩れ・White-Box 攻撃成功** | Red テスト未通過、Phase 7 攻撃テストで Red 観測（分岐死角・レース条件・Props 渡し忘れ・一部画面未対応・直書き JSX 残存・Zeroize 漏れ等）、Visual Verify / Phase 10 で検出された実ブラウザ上の横はみ出し・重なり・見切れ・テーマ崩れ・操作無反応・コンソールエラー、契約エラー未返却 | **Phase 6**（Green） | `6`（修正・全数消込み＆全 Green）→ `7`（必要時再攻撃）→ `8〜9`（停止②-V 再撮影）→ `10〜11` | テストを緩和して通す行為、`Phase 7` / `9` / `10` 内での実装直接修正を厳禁 |
| **10. コードスタイル・品質・静的ガード違反** | Biome フォーマット/Lint エラー、過大なネスト、重複、ハードコーディング、アーキテクチャガード違反（公開 IF・テスト不変） | **Phase 8**（Refactor） | `8` → `9` → `10` → `11` | `Phase 9（自動検証）` 内での直接修正禁止。公開 IF 変更が必要なら問題種別 4（`Phase 1`）へ差戻 |
| **11. 原本仕様書統合時の不整合（Phase 11 作業中）** | `SPECIFICATION.md` / `UX_UI_SPEC.md` への転記漏れ・リンク切れ・表記ゆれ／または統合時に発覚した原本仕様との本質的矛盾 | 記述ミス：**Phase 11** 内修正<br>仕様矛盾：**Phase 0B / 0C** | 記述ミス：`11` 内で再検証完了<br>仕様矛盾：`0B / 0C` → 承認 → `1〜11` | `Phase 11` でのコード・テスト編集厳禁 |

---

## 3. 大枠の3抽象層マッピング規則

本プロジェクトは依存方向を制御する **大枠の3抽象層** を定義し、各抽象層の内部に複数のプロジェクト固有サブ層（ディレクトリ・モジュール）を設けることを認める。すべてのプロジェクト層はいずれか 1 つの抽象層へ所属させ、[`docs/ARCHITECTURE_LAYERS.md`](../ARCHITECTURE_LAYERS.md) にマッピングを宣言する。

1. **第一位：生存調停層 (`survival-arbiter`)**: エントリポイント、致命例外の捕捉、HTTP サーバ境界。
2. **第二位：調停層 (`orchestrator`)**: 状態管理・制御フロー・部品ルーティング・UI コンテナ（薄い画面調停）・Hooks 等のサブ層（※`src/adapters/*` への直接依存禁止）。
3. **第三位：純粋論理・境界防壁・純粋 UI 層 (`pure-logic-boundary`)**: 純粋ドメインエンジン（`D-xx`）・ドメインサービス・境界アダプタ（`B-xx`）・Web Worker・**純粋 UI 部品（`U-xx`：Props＋コールバックのみで描画・外部ストア/I/O/暗黙時刻ゼロ・IF 設計必須）** 等のサブ層。

依存方向は `survival-arbiter` → `orchestrator` → `pure-logic-boundary` の一方向のみ許可する。未定義ディレクトリを追加する際は、コード生成前に `docs/ARCHITECTURE_LAYERS.md` へマッピング宣言を追記する。

---

## 4. AIエージェントへの絶対制約

AI がヒアリング・仕様策定・IF 設計・監査・テスト・実装・敵対破壊・検収・統合を行う際は、以下 10 項目を常時遵守する。

1. **SDD CHANGE ＆ UX/UI 差分駆動（原本保護・コード先行および部分同期の禁止）**: `Phase 0A〜10` の間、原本仕様書 `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` は読取専用とし、変更仕様は必ず `docs/changes/<id>*.md` で合意・管理し、`Phase 10` 検収 Pass 後の `Phase 11` でのみ原本へ統合する。承認済 `CHANGE` / `UX-UI` 仕様および `Phase 2` IF 監査確定なしにテストや実装コードを先に変更してはならない。
2. **単一フェーズ厳守（統合禁止）**: 現在のフェーズ（`Phase 0A / 0B / 0C・1〜3・4A / 4B / 4C・5〜11` のいずれか 1 つ）を明示宣言し、複数フェーズを 1 ステップ・1 工程へまとめない。
3. **読取専用フェーズの厳守**: `Phase 2（IF監査）`・`Phase 9（自動検証）`・`Phase 10（検収）` では仕様・UX/UI・IF・テスト・実装コードの一切の編集を行わない。
4. **Phase 3 → Phase 2 ループ強制**: `Phase 3（IFリファクタリング）` の完了後は必ず `Phase 2（再監査）` へ戻り、全 11 項目 Pass となるまで `Phase 4A` へ進まない。
5. **多層テスト分離・UI 純粋部品抽出 ＆ Read White-Box, Assert Black-Box の遵守**: `Phase 1` での `U-xx` 抽出・必須 Props 原則、および `Phase 4A`・`4B`・`4C`・`5`・`7` の厳格分離を徹底し、`Phase 7` の敵対テストも公開 IF / ユーザー操作経由で記述する。
6. **層ルールの遵守**: IF 定義書の「所属抽象層」および `docs/ARCHITECTURE_LAYERS.md` の依存方向に反するインポートを行わない。
7. **外部/内部条件分離の遵守**: IF 定義書の「外部コンテキスト」を部品内部の条件分岐へ持ち込まない。
8. **言語規約の遵守**: 実装・テストともに [設計・開発原則](./ENGINEERING_PRINCIPLES.md) および Google TypeScript Style Guide に従う。
9. **問題種別ごとの手戻りルール厳守**: どのフェーズで問題を発見しても、権限外ファイルを直接書き換えず、§2.2 の手戻りルール表に従って正しい差戻先フェーズへ戻す（特に `Phase 6/8` でのテスト直接編集と `Phase 7` での実装直接修正を厳禁）。
10. **Compaction 耐性チェックポイント ＆ 全停止ゲート厳守**: 着手・再開前に必ず [`docs/WORKFLOW_STATE.md`](../WORKFLOW_STATE.md) を参照し、停止ゲート（⓪-A・⓪-B・⓪-C・①・②-V・②・③・高リスク任意停止）および誤モデル進行ガードを厳守する。

---

## 付録A: フェーズ別参照ドキュメントマップ（全16独立フェーズ個別定義）

| フェーズ | 必読ドキュメント |
| :--- | :--- |
| **Phase 0A: ヒアリング** | [設計・開発原則 §1.5](./ENGINEERING_PRINCIPLES.md), [プロダクト・機能正本仕様書](../SPECIFICATION.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), [ワークフロー状態](../WORKFLOW_STATE.md), [ハイブリッド運用ログ §1](../reference/HYBRID_WORKFLOW_LOG.md) |
| **Phase 0B: CHANGE仕様策定** | [設計・開発原則 §1.5](./ENGINEERING_PRINCIPLES.md), [プロダクト・機能正本仕様書](../SPECIFICATION.md), 稼働中 `docs/changes/*.md`, [要件チェックリスト](../REQUIREMENTS_CHECKLIST.md), [セキュリティ仕様書](../../security_spec.md), [ワークフロー状態](../WORKFLOW_STATE.md) |
| **Phase 0C: UX/UI設計仕様策定** | [設計・開発原則 §1.5・§2.2](./ENGINEERING_PRINCIPLES.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), [プロダクト・機能正本仕様書](../SPECIFICATION.md), 稼働中 `docs/changes/*.md`, [ワークフロー状態](../WORKFLOW_STATE.md) |
| **Phase 1: IF設計** | [プロダクト・機能正本仕様書](../SPECIFICATION.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), 稼働中 `docs/changes/*.md`, [設計・開発原則](./ENGINEERING_PRINCIPLES.md), [責務分割・責務割当規範](./RESPONSIBILITY_ALLOCATION.md), [責務設計書](../RESPONSIBILITY_DESIGN.md), [アーキテクチャ層マッピング](../ARCHITECTURE_LAYERS.md) |
| **Phase 2: IF監査** | [IF監査・リファクタリング規範](./IF_REFACTORING_GUIDE.md), [プロダクト・機能正本仕様書](../SPECIFICATION.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), 稼働中 `docs/changes/*.md`, [設計・開発原則](./ENGINEERING_PRINCIPLES.md), [責務分割・責務割当規範 §11・§15](./RESPONSIBILITY_ALLOCATION.md), 本書 §2 Phase 2・付録B, 全関連 IF 定義書, [セキュリティ仕様書](../../security_spec.md) |
| **Phase 3: IFリファクタリング** | [IF監査・リファクタリング規範](./IF_REFACTORING_GUIDE.md), [責務分割・責務割当規範](./RESPONSIBILITY_ALLOCATION.md), Phase 2 監査指摘一覧, 全関連 IF 定義書, [アーキテクチャ層マッピング](../ARCHITECTURE_LAYERS.md) |
| **Phase 4A: Confirmationテスト設計** | [網羅的テストコード生成ガイドライン §2(Step 1〜3)](./TEST_GENERATION_GUIDE.md), [テスト設計書](../TEST_DESIGN.md), Phase 2 最終 Pass 確定済 IF 定義書, [プロダクト・機能正本仕様書](../SPECIFICATION.md), 稼働中 `docs/changes/*.md` |
| **Phase 4B: Black-Box Falsificationテスト設計** | [網羅的テストコード生成ガイドライン §2(Step 4)・§3](./TEST_GENERATION_GUIDE.md), [テスト設計書](../TEST_DESIGN.md), Phase 2 確定済 IF 定義書, 稼働中 `docs/changes/*.md`, [セキュリティ仕様書](../../security_spec.md) |
| **Phase 4C: UX/UI検証テスト＆チェックリスト設計** | [網羅的テストコード生成ガイドライン §2(Phase 4C)](./TEST_GENERATION_GUIDE.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), 稼働中 `docs/changes/*`（UX/UI 設計仕様）, Phase 2 確定済 `U-xx` IF 定義書, [テスト設計書](../TEST_DESIGN.md), [統合CI・視覚検証定義](../../.github/workflows/ci.yml), [ワークフロー状態](../WORKFLOW_STATE.md) |
| **Phase 5: Red** | [網羅的テストコード生成ガイドライン §2(Step 5)](./TEST_GENERATION_GUIDE.md), 本書 §2 Phase 5, Phase 2 確定済 IF 定義書, Phase 4A/4B/4C テスト設計書 |
| **Phase 6: Green** | [設計・開発原則](./ENGINEERING_PRINCIPLES.md), 本書 §2 Phase 6・§2.2, Phase 2 確定済 IF 定義書, 稼働中 UX/UI 設計仕様 ＆ Phase 4C 機械スキャン対象 |
| **Phase 7: White-Box Falsification** | [網羅的テストコード生成ガイドライン §5](./TEST_GENERATION_GUIDE.md), 本書 §2 Phase 7・§2.2, Phase 2 確定済 IF 定義書, Phase 4C UX/UI チェックリスト, Green 実装コード, [セキュリティ仕様書](../../security_spec.md) |
| **Phase 8: Refactor** | [設計・開発原則](./ENGINEERING_PRINCIPLES.md), [責務分割・責務割当規範](./RESPONSIBILITY_ALLOCATION.md), 本書 §2 Phase 8・§2.2, Phase 2 確定済 IF 定義書 |
| **Phase 9: 自動検証** | 本書 §2 Phase 9・§2.2, [統合CI・視覚検証定義](../../.github/workflows/ci.yml), [ワークフロー状態](../WORKFLOW_STATE.md) |
| **Phase 10: 検収** | 本書 §2 Phase 10・§2.1・§2.2, [プロダクト・機能正本仕様書](../SPECIFICATION.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), 稼働中 `docs/changes/*.md`, 全関連 IF 定義書, Phase 4C UX/UI 検収チェックリスト, [テスト設計書](../TEST_DESIGN.md), [統合CI・視覚検証定義](../../.github/workflows/ci.yml), [セキュリティ仕様書](../../security_spec.md), [ワークフロー状態](../WORKFLOW_STATE.md) |
| **Phase 11: 原本仕様書統合** | 本書 §2 Phase 11, [プロダクト・機能正本仕様書](../SPECIFICATION.md), [UX/UI 正本仕様書](../UX_UI_SPEC.md), 稼働中 `docs/changes/*.md`, [データフォーマット仕様書](../DATA_FORMAT_SPEC.md), [要件チェックリスト](../REQUIREMENTS_CHECKLIST.md), [ワークフロー状態](../WORKFLOW_STATE.md), [ハイブリッド運用ログ](../reference/HYBRID_WORKFLOW_LOG.md) |

---

## 付録B: Phase 2（IF監査）完了ゲート・クイックチェック

```text
Phase 2（IF監査）完了ゲート QUICK CHECK（完全読取専用・判定のみ）

[1] 所属抽象層とサブ層が定義され、docs/ARCHITECTURE_LAYERS.md と整合しているか？
[2] 責務を一文で説明でき、異なる変更理由や別ドメイン概念が混在していないか？
[3] 非責務（やらないこと）が明記されているか？
[4] 外部コンテキストと内部不変条件が明確に分離され、下位部品へ漏洩していないか？
[5] 契約（入力・出力・想定内エラー）が共通型および協調部品間と矛盾なく型レベルで完全定義されているか？
[6] docs/SPECIFICATION.md ＋ docs/UX_UI_SPEC.md ＋ 承認済 CHANGE / UX-UI 差分の機能・UI仕様・既存機能非削除制約、交換境界、純粋性・セキュリティ不変条件（E2EE/事案隔離/SSRF等）が欠落なく反映されているか？
[7] 設計判断の来歴（棄却候補および Phase 3 での統合・分割・改定理由）が記録されているか？
[8] 主要ユースケースの貫通ウォークスルーで引数の過不足・無駄な変換・ロールバック断絶がないか？
[9] 独立価値 4 判定質問に基づき、標準部品の独立性・完全性を損なわずに薄い中継部品やオーケストレータの配線過密化が解消されているか？
[10] 入力が Narrow Interface 化され曖昧な自然言語仕様がなく、全 IF 正本 SSOT 文書が同期され、過剰モックなしで Phase 4A/4B/4C テストを一意に設計できるか？
[11] （UI 変更時）Phase 0C の全 UI 対象要素について「既存 U-xx 拡張 / 新規 U-xx 抽出 / 薄いコンテナ据置（理由明記）」の判定が完了し、複数画面の重複直書き JSX 放置ゼロ・新規 U-xx Props の原則必須化（オプショナル逃げ禁止）が満たされているか？

全 11 項目 Yes（指摘 0 件） → IF定義書を確定 SSOT としてロックし Phase 4A（Confirmation テスト設計）へ進行可能
1 項目でも No / 指摘あり → §2.2 手戻りルールに従い Phase 3 / Phase 1 / Phase 0C / Phase 0B / Phase 0A へ遷移し、修正後に必ず Phase 2 で再監査する
```
