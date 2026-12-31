# 証拠番（ShokoBan）網羅的テストコード生成ガイドライン

> **位置づけ**: 本書は、Phase 2（IF監査）で最終確定した個別 IF 定義書（`docs/interfaces/*.md`）および `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md`＋承認済 `docs/changes/*.md` を SSOT として、**Phase 4A（Confirmation テスト設計：Step 1〜3）**・**Phase 4B（Black-Box Falsification テスト設計：Step 4）**・**Phase 4C（UX/UI 検証テスト＆チェックリスト設計：Step 4C）**・**Phase 5（Red テストコード生成：Step 5）**・**Phase 7（White-Box Falsification：Green 実装コード＆親コンテナ UI 配線敵対破壊テスト）** を厳格に独立分離し、**仕様確証（Confirmation）**・**契約破壊（Black-Box Falsification）**・**UX/UI 全数検証（5 層自動テスト＋検収チェックリスト）**・**実装構造破壊（White-Box Falsification）** の四層で網羅的なテストを設計・実装するためのガイドラインである。

AI にドキュメントからテストコードを生成させる際、単に「テストを書いて」と指示すると正常系中心の表面的なコードしか生成されず、さらに UI 改修では一部画面だけの実装漏れ・親コンテナでの Props 渡し忘れ・画面間の表記揺れが頻発する。必ず **Phase 4A（Confirmation テスト設計）** → **Phase 4B（Black-Box Falsification テスト設計）** → **Phase 4C（UX/UI 検証テスト＆チェックリスト設計）** → **Phase 5（Red テスト生成＆失敗観測）** → **Phase 6（Green 実装＋全数 `grep` 監査）** → **Phase 7（White-Box Falsification 敵対破壊テスト）** を 1 フェーズずつ独立実行すること。これらを 1 工程へ結合してはならない。

---

## 1. 基本方針と 4 ペルソナ定義

**【Phase 4A：Confirmation 担当】仕様準拠の確認（Black-Box）**
- ドメインアナリスト（暗黙の仕様・AC・ビジネスルールの抽出）
- テストアーキテクト（テストピラミッドと保守性の設計）

**【Phase 4B：Black-Box Falsification 担当】仕様・契約の破壊（実装を見ない反証）**
- Adversarial Tester（仕様・IF 契約の穴や境界違反を突く破壊的テスター）
- シニア QA エンジニア（11 項目エッジケース・セキュリティ攻撃の網羅）

**【Phase 4C：UX/UI 品質検証アーキテクト】UX/UI 仕様の全数自動化＆検収チェックリスト設計**
- UX/UI テスタビリティ設計者（`Phase 0C` の UX ジャーニー・UI 影響全数インベントリ・状態マトリクス・実ブラウザ撮影対象リストから、純粋 `U-xx` 単体・**全対象親コンテナ配線**・UX ジャーニー・機械 `grep`・**Playwright 実ブラウザ視覚＆DOM 実測**の 5 層テスト仕様と 1 対 1 検収チェックリストを設計する）

**【Phase 7：White-Box Falsification 担当】Green 実装コードの敵対的破壊（実装精読反証）**
- Red Team / 敵対的コード監査者（Green 実装コードおよび全親コンテナの呼び出し箇所を直接精読し、実装固有の分岐ミス・レース条件・Props 渡し漏れ・一部画面の直書き JSX 残存・Zeroize 漏れ・例外握りつぶし・Mutation 抜けを悪意を持って潰す）

---

## 2. 事前テスト設計・Red 生成プロセス（Phase 4A・4B・4C・5 の厳格分離）

> **編集境界**: Step 1〜3 は **Phase 4A（Confirmation テスト設計）**、Step 4 は独立した **Phase 4B（Black-Box Falsification テスト設計）**、Step 4C は独立した **Phase 4C（UX/UI 検証テスト＆チェックリスト設計）** としてテスト設計書（`docs/TEST_DESIGN.md` / `docs/test-designs/**`）のみを編集し、`*.test.ts` / `*.test.tsx` は記述しない。Step 5 は独立した **Phase 5（Red）** として `4A`＋`4B`＋`4C` を統合したテストコードを生成し、実行して失敗（Red）を観測する（全フェーズの編集権限正本は [ドキュメント・資産編集権限ガバナンス規範](./DOCUMENT_GOVERNANCE.md)）。

### 【Phase 4A: Confirmation テスト設計】Step 1: コンテキストと既存コードの分析（最重要）
仕様書を読む前に既存のテストコードを確認する。
- 既存のテストファイル構造、命名規則
- 使用しているテストフレームワーク（Vitest）、アサーション手法、モック／ポート注入パターン
- 既にカバーされているシナリオ

### 【Phase 4A: Confirmation テスト設計】Step 2: 仕様解析とドメインモデル化
確定した個別 IF 定義書および `SPECIFICATION.md`＋`CHANGE.md` から以下を抽出・整理する。
- 機能一覧、受け入れ条件（AC）、入力 / 出力、制約条件、エラー契約
- 状態遷移（State Machine）
- 暗黙の仕様・不明点（`Missing Requirements` として仮定を明示。重大な仕様未定義は `Phase 0B`、IF 曖昧さは `Phase 1` へ即差戻）

### 【Phase 4A: Confirmation テスト設計】Step 3: Confirmation 観点の抽出とマトリクス作成
Confirmation 担当ペルソナとして、仕様準拠の観点でテストマトリクスを作成する。
- 正常系（Happy Path）
- 仕様で定義された入力 / 出力の全有効組み合わせ
- 状態遷移に基づく正当な遷移パス
- 制約条件・ビジネスルール・`CHANGE.md` の全 AC の充足確認

---

### 【Phase 4B: Black-Box Falsification テスト設計】Step 4: Black-Box Falsification 観点の抽出とマトリクス作成
`Phase 4A` 完了後、独立フェーズとして **Black-Box Falsification 担当ペルソナ** へ完全切替し、実装コードを見ずに「この契約・仕様を破る入力やシナリオ」を設計する。
- 異常系（Invalid Input, Permission Denied, External Failure）
- 境界値（Min, Max, Over, Under, Empty, Null）
- 状態遷移（不正な遷移、途中失敗時のロールバック／Zeroize）
- 非機能・非同期系（並行実行、タイムアウト、冪等性、リトライ、クロックスキュー）
- ※ Section 3 のエッジケース 11 項目チェックリストを 1 つずつ検証し、Mutation Testing 観点で設計漏れを自己監査する。
- ※ IF 定義書で「外部コンテキスト（呼び出し元事前条件）」に分類された条件の違反は対象外とする。

---

### 【Phase 4C: UX/UI 検証テスト＆チェックリスト設計】Step 4C: 5 層 UX/UI 自動テスト仕様 ＆ 検収チェックリスト作成
`Phase 4B` 完了後、独立フェーズとして **UX/UI 品質検証アーキテクト** へ切替し、`Phase 0C` の UX/UI 設計仕様（`docs/UX_UI_SPEC.md`＋稼働中 `CHANGE.md` の UX/UI 設計仕様）および確定済 `U-xx` IF 定義書を入力に、以下の **2 種類の成果物** を `docs/TEST_DESIGN.md` / `docs/test-designs/**` へ設計する（※ `Phase 0C` で「UI/UX 影響なし」と確認された純粋バックエンド変更のみ、理由を明記して省略可）。

1. **自動化 UX/UI テストマトリクス（Phase 5 Red でコード化する 5 層）**
   - **層 1：純粋 UI 部品（`U-xx`）単体テスト** — Props・状態マトリクス（通常／空／大量／エラー／実行前無効／ライブ仮名／ライト＆ダーク／モバイル）・コールバック契約を全ケース検証。
   - **層 2：全対象親コンテナ実配線・描画テスト（最重要・実装漏れ封殺）** — `Phase 0C` の UI 影響全数インベントリで「対象」とした **すべての親画面・モーダレス窓・クイック登録フォーム・ドロワー・モーダル** について、「実際に変更後 UI が描画され、必須 Props が渡され、操作がストア／アクションへ到達すること」をテストケースとして 1 画面も欠かさず列挙する（代表 1 画面サンプリング禁止）。
   - **層 3：UX ジャーニー貫通テスト** — ユーザーの主要タスク（例：作成→編集→別ビュー確認→切替→保存→再表示）が途切れず、導線対称性マトリクスの全入口から一貫した UX で完遂できることを検証。
   - **層 4：横断 UI ルール機械スキャン仕様（`grep` / AST ガード）** — ID 控えめ表示・直書き `<option>` 禁止・色コード／Z-index 直書き禁止・禁止 API（`window.alert` 等）・ゼロピル・旧用語／旧 UI 残骸を検出するための正確な正規表現パターンと「正当な例外の判定基準」を定義。
   - **層 5：Playwright 実ブラウザ視覚＆DOM 実測検証仕様（`e2e/**/*.e2e.ts`、合成データ限定）** — `Phase 0C` の実ブラウザ撮影対象リストに基づき、デスクトップ（`1280×800`）・モバイル（`375×812`）× ライト／ダークの各シナリオで、横はみ出し `0px`（`scrollWidth <= clientWidth`）・コンソール/ページエラー `0` 件・実クリック状態反映・タップ領域等の DOM 実測検証と、GitHub Pages 公開用 PNG＋`manifest.json` 出力仕様を定義する（実データ・PII・機密の投入禁止）。
2. **UX/UI 検収チェックリスト（Phase 7 攻撃＆Phase 10 検収の公式採点表）**
   - `Phase 0C` の **UI 影響全数インベントリの全対象行と 1 対 1 で対応** する確認行（対象コンポーネント・期待 UI／導線・確認方法：自動テストID／grep／目視コード検証／**実画面撮影 URL・DOM 実測結果・AI 目視確認欄**）。
   - 状態マトリクス網羅・ライブ仮名 5 大ガード・情報優先度・文言一貫性・タッチ領域 44px／モバイル制約・ダークモード視認性・実ブラウザ横はみ出し `0px` ＆見切れ/重なりゼロの個別チェック項目。

---

### 【Phase 5: Red テスト生成】Step 5: テストコード生成 ＆ 失敗（Red）観測
`Phase 4C` 完了（ハイブリッド時は停止①でのモデル確定）後、独立した `Phase 5` として Step 3（Confirmation）・Step 4（Black-Box Falsification）・Step 4C（UX/UI 5 層テスト）の全マトリクスを統合し、以下を厳守してテストコード（`*.test.ts(x)` および UI/UX 変更時の `e2e/**/*.e2e.ts`）を生成・実行して失敗（Red）を観測する（Google TypeScript Style Guide 準拠）。
- **AAA パターン**（Arrange-Act-Assert）の厳守
- **1 テスト 1 責務**（複数の無関係な検証を 1 ケースに詰め込まない）
- **Parameterized Test**（`it.each` 等）の積極活用による境界値・組み合わせ網羅
- **Fixture の最小化**とテスト間の完全独立性維持
- **可読性優先**（テストコード自体が仕様書として読めること）
- **実ブラウザ検証テスト（`e2e/**/*.e2e.ts`）の同期**: 合成データのみで動作する撮影・DOM 実測シナリオを追加/更新し、型整合（`tsc --noEmit`）を確認する（実ブラウザ実行・Pages 公開は Phase 9 後の停止ゲート②-V にて CI で実行する）

---

## 3. 見落としやすいエッジケースチェックリスト（Phase 4B 必須検証）

Phase 4B（Black-Box Falsification テスト設計）では、以下 11 項目を 1 つずつ点検し、該当する攻撃・境界ケースに漏れがないか確認する。

- [ ] Null / Empty / Blank
- [ ] 最小値 / 最大値 / 範囲外
- [ ] フォーマットエラー / 文字コード / タイムゾーン / ロケール
- [ ] 重複データ / 一意性制約違反
- [ ] 競合状態（Race Condition） / 同時更新
- [ ] リトライ / タイムアウト / 部分失敗
- [ ] トランザクションロールバック / 整合性破綻（鍵初期化途中失敗時の Zeroize 等）
- [ ] 外部サービス障害 / 遅延
- [ ] 権限エラー / 期限切れデータ / 論理削除データ
- [ ] 大容量データ / メモリ枯渇
- [ ] セキュリティ攻撃ベクトル（XSS / SSRF / AAD 改ざん / Dirty Dozen 等）

---

## 4. テスト設計・生成・敵対破壊の標準思考テンプレート

```text
## Stage A（Phase 4A: Confirmation テスト設計）: 仕様準拠の確認
1. Context & Existing Tests Analysis（既存テスト構造と方針）
2. Requirements & Domain Model（原本＋CHANGE 要件・契約・ドメインモデル）
3. State Machine & Decision Table（状態遷移と判定表）
4. Confirmation Test Matrix（仕様準拠・AC 1対1 テストマトリクス）
5. Missing Requirements（仕様の曖昧さと明示した仮定／差戻要否判定）

---（Phase 4A 完了ゲート：Confirmation 確定後に独立フェーズ Phase 4B へ遷移）---

## Stage B（Phase 4B: Black-Box Falsification テスト設計）: 契約・仕様の破壊
6. Edge Cases & Failure Scenarios（11項目チェックリストに基づく破壊シナリオ）
7. Black-Box Falsification Test Matrix（破壊的テストマトリクス）
8. Risk Assessment（Mutation Testing 観点による設計漏れ自己レビュー）

---（Phase 4B 完了ゲート：Black-Box Falsification 確定後に独立フェーズ Phase 4C へ遷移）---

## Stage B-2（Phase 4C: UX/UI 検証テスト＆チェックリスト設計）: 全画面 UI 網羅＆UX 検証
9. Automated UX/UI Test Matrix（層 1: 純粋 U-xx / 層 2: 全対象親コンテナ配線 / 層 3: UX ジャーニー / 層 4: grep スキャン仕様 / 層 5: Playwright 実ブラウザ視覚＆DOM 実測）
10. UX/UI Acceptance Checklist（Phase 0C 全数インベントリ 1 対 1 チェック表＋状態・品質確認項目＋実画面 URL・DOM 実測・AI 目視確認欄）

---（Phase 4C 完了ゲート：ハイブリッド時は停止① → 独立フェーズ Phase 5 へ遷移）---

## Stage C（Phase 5: Red テスト生成）: 統合テストコード生成 ＆ Red 実測
11. Generated Test Code（4A + 4B + 4C を統合した独立・高可読テスト：`*.test.ts(x)` ＆ UI 変更時の `e2e/**/*.e2e.ts`）
12. Red Observation（Vitest 実行による期待どおりの失敗観測 ＆ `e2e/**/*.e2e.ts` 型整合確認）

---（Phase 6: Green 本実装＋全数 grep 監査完了後に独立フェーズ Phase 7 へ遷移）---

## Stage D（Phase 7: White-Box Falsification）: Green 実装コード＆親コンテナ UI 配線敵対破壊テスト
13. Implementation & UI Container Wiring Attack Surface Audit（Green 実装コード＋全親コンテナ呼び出し箇所精読による分岐死角・競合・Props 渡し漏れ・直書き JSX 残存・Zeroize 漏れ抽出）
14. White-Box Adversarial Tests（Read White-Box, Assert Black-Box で記述した破壊テスト追加＆実行）
15. Attack Verdict（攻撃成功〔Red〕→ Phase 6 / 0B / 0C へ差戻、攻撃不発〔全 Green〕→ Phase 8 Refactor へ）
```

---

## 5. Phase 7: White-Box Falsification（Green 実装コード敵対的破壊テスト指針）

`Phase 6（Green）` で実装が完成した直後に、**実装コードそのものを精読して悪意を持って潰しにかかる** 敵対テストフェーズである。事前 Black-Box テスト（`Phase 4B`）では原理的に見抜けない「実装して初めて生まれる構造的欠陥」を捕捉する。

### 5.1 必須 3 ガードレール

1. **Read White-Box, Assert Black-Box 原則（脆いテストの厳禁）**
   - 弱点探索は実装コードの内部ロジック・分岐・状態管理・React フック・非同期フローを精読して行う。
   - ただし、追加する攻撃テスト自体は **必ず公開 IF 呼び出しまたはユーザー操作（DOM/イベント）経由のブラックボックス契約** として記述する。private 関数や内部状態へ直接結合させ、`Phase 8（Refactor）` で壊れる脆いテストを作ってはならない。
2. **編集権限の厳守（実装コード編集禁止）**
   - 編集許可は `*.test.ts`（新規攻撃テスト追加のみ。既存テストの緩和・削除は禁止）および必要に応じた `docs/TEST_DESIGN.md`（White-Box 攻撃ケース追記）のみ。
   - **プロダクション実装コードは一切編集禁止** とする。
3. **攻撃結果の判定と差戻し**
   - **攻撃成功（追加テストが Red に落ちた）**:
     - 実装の欠陥（バグ・境界ミス・未結線・競合・Zeroize 漏れ等）→ **`Phase 6（Green）` へ差戻し**（修正後、必要に応じ `Phase 7` 再攻撃）。
     - 仕様自体が未定義・矛盾していることが判明 → **`Phase 0B（CHANGE仕様策定）` へ差戻し**。
   - **攻撃不発（全テスト Green・弱点解消）**: 追加した破壊テストを `Phase 8（Refactor）` の回帰安全網として保持したまま進行する。

### 5.2 White-Box 実装攻撃チェックリスト（Phase 7 必須点検）

- [ ] **分岐・境界条件の死角**: `<` vs `<=`、`&&` vs `||`、早期リターン順序ミス、到達不能分岐、Mutation（条件反転・定数 `+1/-1`）しても既存テストが落ちない箇所
- [ ] **非同期・React 状態競合**: 連打による二重実行、古いリクエストが新しい状態を上書きするレース条件、stale closure、アンマウント後 `setState`、イベントバブリング／Capture 順による操作不能
- [ ] **UI 親コンテナ配線・全数実装漏れ攻撃（最重要）**: `U-xx` 純粋部品を呼び出すすべての親コンテナ（`NodeGraphView` / `TimelinePersonOrgView` / `ModelessWindowForms` / `EvidenceWorkspaceView` / `PaymentsLedgerView` / `CrossScopeManagementHub` 等）の呼び出し箇所を 1 つずつ精読し、①新 Props の渡し漏れ・安易な `undefined` 逃げ、②一部画面だけ旧直書き JSX が残存して共通 `U-xx` へ置換されていない箇所、③別画面・モーダレス窓・サイドバー単体ビュー間での機能差・ラベル揺れ・ID 強調の残存、④死んだボタン・ダミーハンドラ・仮名マスク漏れを悪意を持って攻撃する
- [ ] **例外握りつぶし・サイレント補完**: `catch` での暗黙フォールバック、`??` による不正入力の黙殺、戻り値 `Result` の未検査
- [ ] **暗号・プライバシー・メモリ衛生**: `Uint8Array.slice()` 等で作られた一時バッファの `finally` Zeroize 漏れ、エラー文言・進捗表示・クリップボードへの実名 PII 漏洩、途中失敗時の状態半壊
- [ ] **セキュリティ・境界すり抜け**: 正規表現 ReDoS、型ガードすり抜け（`__proto__` / 不正列挙値 / 極端配列長）、権限チェックの UI 側のみ実装（ストア・ドメイン層での多層防御漏れ）
