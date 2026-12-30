# テスト設計書: v2.3 時系列最上位原則・統一日時表現（相対/範囲）・双方向同期・タイトル最優先 UI（`REQ-169〜174`）

> **対応 CHANGE 仕様**: [`docs/changes/CHANGE-v2.3-timeline-relative-temporal-expression.md`](../changes/CHANGE-v2.3-timeline-relative-temporal-expression.md)（ユーザー承認済・`AC-1〜AC-7`）  
> **対応 SSOT IF 定義書（Phase 2 最終再監査 10/10 Pass 確定）**:
> - 共通契約: [`00-common-contracts.md`](../interfaces/00-common-contracts.md)
> - 純粋ドメイン部品: [`D-14 Rev.2`](../interfaces/D14-multi-scale-timeline-engine.md) / [`D-33 Rev.17`](../interfaces/D33-workspace-flow-and-window-policy.md) / [`D-34 Rev.6`](../interfaces/D34-node-multi-perspective-layout-engine.md) / [`D-35 Rev.9`](../interfaces/D35-ai-consultant-tool-engine.md)
> - オーケストレータ: [`O-07 Rev.6`](../interfaces/O07-case-analysis-and-ledger-orchestrator.md)
> - 純粋 UI 部品: [`U-02 Rev.4`](../interfaces/U02-entity-full-editor-form.md) / [`U-03 Rev.3`](../interfaces/U03-graph-edge-editor-form.md) / [`U-04 Rev.4`](../interfaces/U04-canvas-node-card-and-on-node-menu.md) / [`U-07 Rev.6`](../interfaces/U07-timeline-perspective-view.md) / [`U-08 Rev.6`](../interfaces/U08-actor-relation-perspective-view.md) / [`U-09 Rev.4`](../interfaces/U09-claims-matrix-perspective-view.md)
> - テスト設計親目次: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) §38

---

# Stage A: Phase 4A — Confirmation テスト設計（確証ペルソナ）

> **ペルソナ**: Confirmation Tester（Phase 2 最終 Pass 確定 IF 契約および `CHANGE-v2.3` の `REQ-169〜174` / `AC-1〜AC-7` が設計通りに動作することを体系的に証明する）

## 1. Step 1: コンテキスト＆既存テスト資産分析

### 1.1 テスト環境・ツールチェーン
- **ランナー**: Vitest（`npx vitest run`）
- **UI テスト**: `@testing-library/react` + `jsdom`（実 DOM レンダリング・ユーザーイベント検証）
- **既存ベースライン**: 全 114 テストファイル / 1,763 テスト（ゼロリグレッション必須）
- **純粋性・規約検証**:
  - `D-14`/`D-33`/`D-34`/`D-35` および `U-02`/`U-03`/`U-04`/`U-07`/`U-08`/`U-09` は外部 I/O ゼロ・暗黙時刻ゼロ（`todayYmd` 明示注入、`2026-04-01` 等の決定論固定値を使用）。
  - 既存 v2.2 以前のテストのうち、**旧 `REQ-166` #3（有日付 0 件は一律案内表示）および旧 `REQ-167` #7（トレイの相対順序ボタンを `fact` のみに限定）を前提としていたアサーション**は、v2.3 `REQ-169` / `REQ-173`（ユーザー承認済仕様改定）との整合を確認し、Phase 5 で新契約へ更新しつつそれ以外の既存テスト 100% 通過を維持する。

### 1.2 対象テストファイル配置計画（Phase 5 Red で作成・拡張）
| 種別 | テストファイルパス | 主な対象責務・ID 範囲 |
| :--- | :--- | :--- |
| 既存拡張 | `src/domain/timeline/__tests__/multiScaleTimelineEngine.test.ts` | `D-14 Rev.2`（`D14-C01〜C12` / `D14-F*`） |
| 既存拡張 | `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts` | `D-33 Rev.17`（`D33-C01〜C04` / `D33-F*`） |
| 既存拡張 | `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts` | `D-34 Rev.6`（`D34-C01〜C10` / `D34-F*`） |
| 既存拡張 | `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts` | `D-35 Rev.9`（`D35-C01〜C04` / `D35-F*`） |
| 既存拡張 | `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts` | `O-07 Rev.6`（`O07-C01〜C06` / `O07-F*`） |
| 既存拡張 | `src/components/graph/__tests__/nodeGraphViewMappers.test.ts` | 全 9 種 `temporalExpression` 投影・未配置統合解決（`V23-INT-C01` 等） |
| 既存拡張 | `src/components/pure/__tests__/EntityFullEditorForm.test.tsx` | `U-02 Rev.4`（`U02-C01〜C04` / `U02-F*`） |
| 既存拡張 | `src/components/pure/__tests__/GraphEdgeEditorForm.test.tsx` | `U-03 Rev.3`（`U03-C01〜C02` / `U03-F*`） |
| 既存拡張 | `src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx` | `U-04 Rev.4`（`U04-C01〜C02` / `U04-F*`） |
| 既存拡張 | `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` | `U-07 Rev.6`（`U07-C01〜C06` / `U07-F*`） |
| 既存拡張 | `src/components/pure/__tests__/ActorRelationPerspectiveView.test.tsx` | `U-08 Rev.6`（`U08-C01` / `U08-F*`） |
| 既存拡張 | `src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx` | `U-09 Rev.4`（`U09-C01` / `U09-F*`） |
| 新規作成 | `src/components/ui/__tests__/v23TimelineTemporalAndTitleFirst.test.tsx` | Store＋コンテナ画面統合（`V23-INT-C02〜C07` / `V23-INT-F*`） |

---

## 2. Step 2: 要件・ドメインモデル・状態遷移＆デシジョンテーブル

### 2.1 `TemporalExpression`（10 種）× `TemporalBound`（2 種）ドメインモデル（`REQ-170`）
- **対象エンティティ（全 9 種）**: `fact` (`EVT`), `context` (`CTX`), `claim` (`CLM`), `deadline` (`DDL`), `agreement` (`AGR`), `transaction` (`TX`), `message` (`MSG`), `evidence` (`E`), `document` (`DOC`)。設定対象・アンカー参照対象の双方で全 9 種対等。`actor` (`ACT`)・`law` (`LAW`) は時系列対象外。
- **10 種別**:
  - 暦日 5 種: `'second' | 'minute' | 'day' | 'month' | 'year'`（`{ kind, dateText, displayLabel? }`）
  - 範囲・相対 4 種: `'between'` (`{ kind: 'between', lower, upper }`), `'after'` (`{ kind: 'after', lower }`), `'before'` (`{ kind: 'before', upper }`), `'around'` (`{ kind: 'around', anchor }`)
  - 未指定 1 種: `'unknown'` (`{ kind: 'unknown' }`)
- **`between` の 4 組み合わせ**:
  1. `entity × entity`（例: 賃貸借契約 〜 督促送付 の間）
  2. `date × entity`（例: 2025-10-15 〜 督促送付 の間）
  3. `entity × date`（例: 賃貸借契約 〜 2025-10-30 の間）
  4. `date × date`（例: 2025-10-15 〜 2025-10-30 の間）— 期間（Duration：`endDateYmd`）と明確に分離された存在可能範囲（Uncertainty Window）。

### 2.2 時系列軸モード `TimelineAxisMode` デシジョンテーブル（`REQ-169` / `D-34` / `U-07`）
| 条件: 暦日確定項目数（または有効 `date` 境界数） | 条件: 相対日時表現（4 種）または時系列エッジ（`timeline-next`/`causes`）参加項目数 | `axisMode` | `datedBuckets` / `axisTicks` | `rangeItems` / `uncertaintyBands` | `undatedItems`（下段トレイ） | `U-07` 3 モード描画 |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- |
| `>= 1` | `0` | `'calendar'` | 暦日バケット＆暦日目盛り | 空 | 完全孤立項目のみ | 暦日軸で全 3 モード描画 |
| `>= 1` | `>= 1` | `'calendar'` | 暦日バケット＆暦日目盛り | 範囲項目＆レーン内破線バー | 完全孤立項目のみ | 暦日軸＋範囲バー/連動で全 3 モード描画 |
| **`0`** | **`>= 1`** | **`'relative-order'`** | **Kahn 法による相対順序バケット（`順序 1`, `順序 2`, ...）＆等間隔順序目盛り** | **範囲指定項目＆レーン内破線バー** | **完全孤立項目のみ** | **案内へ逃がさず相対順序軸＋注記で全 3 モード正常描画** |
| `0` | `0` | `'empty'` | 空 | 空 | 全孤立項目（0 件以上） | 案内パネル＋クイック追加 CTA＋トレイ |

### 2.3 時系列関連エッジ双方向同期デシジョンテーブル（`REQ-171` / `D-14` / `O-07`）

#### 表 A: 日時表現変更 → 関係マップエッジ差分計画（`D-14.planTemporalToEdgeSync`）
| 対象表現の変化（`previousExpression` → `nextExpression`） | 両端が `placedRefIds` に存在？ | 同方向に既存 `timeline-next` または `causes` あり？ | `edgesToCreate` | `edgeIdsToRemove` | `causes` / 非時系列 10 種エッジへの影響 |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `unknown` → `between(entity:A, entity:B)` | 両方配置済 | なし | `(A→T, timeline-next)`, `(T→B, timeline-next)` | `[]` | 一切変更なし |
| `unknown` → `between(entity:A, entity:B)` | `A` 配置済・`B` 未配置 | なし | `(A→T, timeline-next)` のみ（`B` 側は作らない・案 A 厳守） | `[]` | 一切変更なし |
| `unknown` → `after(entity:A)` | 両方配置済 | `A→T` に `causes` が既存 | `[]`（重複作成しない） | `[]` | 既存 `causes` 保護 |
| `between(entity:A, entity:B)` → `day(2025-10-20)` | 両方配置済 | `A→T` が `timeline-next`、`T→B` が `causes` | `[]` | `A→T` の `timeline-next` のみ削除 | **`T→B` の `causes` は絶対に削除しない** |
| `unknown` → `around(entity:A)` または `between(date, date)` | 両方配置済 | なし | `[]`（無方向/`date` 境界はエッジ非生成） | `[]` | 一切変更なし |
| `after(entity:A)` → `unknown` | 両方配置済 | `A→T` に `supports` と `timeline-next` 併存 | `[]` | `timeline-next` のみ削除 | `supports`（非時系列 10 種）は完全保護 |

#### 表 B: 関係マップエッジ変更 → 日時表現差分計画（`D-14.planEdgeToTemporalSync`）
| `changeKind` | エッジ種別（旧 → 新） | 端点状態（`A`, `B`） | 返却 `EdgeToTemporalSyncPatch[]` |
| :--- | :--- | :--- | :--- |
| `'add'` / `'update'` / `'remove'` | 非時系列 10 種のみ（`supports`, `contradicts`, `money-flow`, `legal-basis`, `hierarchy`, `communication`, `affiliated`, `involves`, `relation`, `unset`） | 任意 | `ok([])`（**日時表現を 1 バイトも変更しない**） |
| `'add'` | `timeline-next` または `causes`（`A → B`） | `A` 任意、`B` は `unknown` | `[patch(B → after(entity:A))]` |
| `'add'` | `timeline-next` または `causes`（`A → B`） | `A` 任意、`B` は `before(entity:C)` または `before(date)` | `[patch(B → between(entity:A, existingUpper))]` |
| `'add'` | `timeline-next` または `causes`（`A → B`） | `B` が確定暦日（5 種）かつ `A` が `unknown` | `[patch(A → before(entity:B))]`（`B` 確定暦日は保護） |
| `'add'` | `timeline-next` または `causes`（`A → B`） | `B` が確定暦日かつ `A` が `after(entity:D)` | **`[patch(A → between(entity:D, entity:B))]`**（`datedD → X → datedB` 自動合成） |
| `'add'` | `timeline-next` または `causes`（`A → B`） | `A`・`B` ともに確定暦日 | `ok([])`（確定暦日上書き厳禁） |
| `'remove'`（または時系列→非時系列 `'update'`） | `timeline-next` / `causes`（`A → B`） | `B` が `between(entity:A, date:2025-10-30)` | `[patch(B → before(date:2025-10-30))]`（暦日上限は保全） |
| `'remove'`（または時系列→非時系列 `'update'`） | `timeline-next` / `causes`（`A → B`） | `B` が `after(entity:A)` | `[patch(B → unknown)]` |
| `'update'`（端点変更 / 方向反転） | `timeline-next`（`A→B` → `B→A` 等） | 任意（非確定暦日） | 旧エッジ解除 → 新エッジ適用を直列実行し、**変化した `targetRefId` ごとに最大 1 パッチ**へ集約 |

### 2.4 `verticalSplitRangeEntries[].coveredEntryIds` 決定表（`D-34 Rev.6`）
| 相対表現種別 | 境界解決状態 | `coveredEntryIds` 算出規則（`verticalSplitEntries` 登場順維持） | `hasConflict` |
| :--- | :--- | :--- | :---: |
| `between(lower, upper)` | 双方解決・`pos(lower) <= pos(upper)` | `pos(lower) <= pos(e) <= pos(upper)` の全エントリ | `false` |
| `between(lower, upper)` | 双方解決・`pos(lower) > pos(upper)`（逆転） | 両端アンカー自体（存在時）を含め消失ゼロ | **`true`** |
| `between(lower, upper)` | 片側のみ解決 | 解決側を基準に `after`/`before` 準拠収集 | `false` |
| `after(lower)` | 解決済 | `pos(e) >= pos(lower)` の全エントリ | `false` |
| `before(upper)` | 解決済 | `pos(e) <= pos(upper)` の全エントリ | `false` |
| `around(anchor)` | 解決済 | `anchor` 自体＋同バケット/同 `relativeOrderStep` エントリ | `false` |
| いずれも | 全境界未解決（削除・フィルタ除外等） | `[]`（範囲エントリ自体は消失させない） | `false`（または警告注記） |

### 2.5 `U-02` `fact` ドラフト整合 ＆ `U-07` トレイ適用ボタン有効条件（F-05 確定仕様）
- **`U-02` `fact` 整合規則**:
  - `temporalExpression.kind` ∈ `CalendarDatePrecision`（5 種）→ `occurredAt = dateText`, `precision = (kind === 'day' ? 'date' : kind)`。
  - `temporalExpression.kind` ∈ `RelativeTemporalExpressionKind`（4 種）または `'unknown'` → `occurredAt = ''`, `precision = 'unknown'`。
  - `evidence` / `message` の `*ReadOnly` フィールド（ハッシュ・本文・原本日時等）は 1 バイトも変更不可。
- **`U-07` 下段トレイ適用ボタン有効条件**:
  - `between`: `lowerRefId !== '' && upperRefId !== '' && lowerRefId !== upperRefId && lowerRefId !== item.refId && upperRefId !== item.refId`
  - `after` / `before` / `around`: `anchorRefId !== '' && anchorRefId !== item.refId`
  - 発火引数: `onSetTemporalExpression(item.refId, expression)`（第 1 引数は常に `unplaced:` 非付与の実 ID `item.refId`）。

### 2.6 `REQ-174` 人間向け「タイトル最優先・ID 控えめ」 vs 機械/AI/法務 ID 維持区分
| 領域 | 適用方針 | 検証ポイント |
| :--- | :--- | :--- |
| 人間向け UI 全般（`U-02`, `U-03`, `U-04`, `U-07`, `U-08`, `U-09`, 期限基準線, 画面一覧/ヘッダ/セレクト） | **タイトル最優先・ID 控えめ** | 主表示は短いタイトル＋種別ラベル。先頭 `[EVT-001]`・`DDL-001:`・太字/ブランド色 ID を排除。ID は補助テキスト（`text-[10px]/text-[11px] text-slate-400` 相当）へ後退。 |
| AI 相談プロンプト/ツール引数・`Cmd/Ctrl+K` 検索・Markdown 引用（`[E-001#p3]`）・ハッシュ監査・裁判所甲号証/提出出力・ライブ仮名マスク | **ID・マスク規則を維持** | AI 送付文への ID 維持、ツール引数 ID、引用/ハッシュ/仮名保護が 100% 維持されること。 |

---

## 3. Step 3: Confirmation テストマトリクス（確証ペルソナ）

### 3.1 `D-14 Rev.2`（`MultiScaleTimelineEngine`）
| Case ID | 対応 AC/REQ | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`D14-C01`** | AC-2 / `REQ-170` | `validateTemporalExpression` に 10 種すべて（暦日 5 種 `second`/`minute`/`day`/`month`/`year`、範囲相対 4 種 `between`［`entity×entity`, `date×entity`, `entity×date`, `date×date`］/`after`/`before`/`around`、`unknown`）の正常入力と非一致 `selfRefId` を渡す | 全件 `ok: true` で正規化済 `TemporalExpression` が返却される |
| **`D14-C02`** | AC-2 / `REQ-170` | `validateTemporalExpression` にうるう日 `2024-02-29`（`day`）および同日 `between(date:2025-10-15, date:2025-10-15)` を渡す | 正常な実在暦日および `lower === upper` の同日範囲は `ok: true` |
| **`D14-C03`** | AC-2 / `REQ-170` | `resolveEffectiveTemporalExpression` に①有効 `temporalExpression`、②未指定＋`legacyDateText: '2025-04'`＋`legacyPrecision: 'month'`、③未指定＋`legacyPrecision: 'date'`、④未指定＋`legacyAnchorPrevId`/`legacyAnchorNextId`（両側/前のみ/後のみ）、⑤すべて空 を渡す | ①優先返却、②`{ kind: 'month', dateText: '2025-04' }`、③`'day'` 写像、④`between`/`after`/`before` 自動解釈、⑤`{ kind: 'unknown' }` |
| **`D14-C04`** | AC-5, AC-7 / `REQ-173`, `REQ-174` | `formatTemporalExpressionLabel` に 10 種表現と `titleByRefId: { 'AGR-001': '賃貸借契約', 'MSG-20251020-0001': '督促メール' }` を渡す | `between`=`'賃貸借契約 〜 督促メール の間'`、`date×entity`=`'2025-10-15 〜 督促メール の間'`、`after`=`'賃貸借契約 より後'`、`before`=`'督促メール より前'`、`around`=`'賃貸借契約 と同時期'`、`unknown`=`'時期・順序未指定'`、暦日=`displayLabel ?? dateText`。`[AGR-001]` 等の ID 先頭連結ゼロ |
| **`D14-C05`** | AC-3 / `REQ-171` | `planTemporalToEdgeSync`: `unknown` → `between(entity:EVT-1, entity:MSG-1)`（`placedRefIds` に 3 者すべて存在・既存エッジなし） | `edgesToCreate` に `(EVT-1→T, 'timeline-next')`・`(T→MSG-1, 'timeline-next')` の 2 件、`edgeIdsToRemove: []`、`legacyEventAnchors: { anchorPrevEventId: 'EVT-1', anchorNextEventId: null }` |
| **`D14-C06`** | AC-3 / `REQ-171` | `planTemporalToEdgeSync`: `between(entity:EVT-1, entity:EVT-2)` → `day('2025-10-20')`（既存に `EVT-1→T: timeline-next`, `T→EVT-2: causes`, `EVT-1→T: supports`） | `edgeIdsToRemove` は `timeline-next` の 1 件のみ。`causes` と `supports` は一切含まれない |
| **`D14-C07`** | AC-3 / `REQ-171` | `planTemporalToEdgeSync`: 既存同方向に `causes` がある状態で `after(entity:A)` を設定、および `between(date, entity:B)` で `B` が `placedRefIds` に含まれないケース | 既存 `causes` 方向には重複 `timeline-next` を作らない。未配置 `B` 向けエッジも生成しない（案 A 厳守） |
| **`D14-C08`** | AC-3 / `REQ-171` | `planEdgeToTemporalSync`: `add` で `timeline-next`（`A → X`、`X` は `unknown`）および `causes`（`A → Y`、`Y` は `unknown`） | それぞれ `X`/`Y` に対し `after(entity:A)` パッチが返却される |
| **`D14-C09`** | AC-3 / `REQ-171` | `planEdgeToTemporalSync`: `datedA → undatedX`（`X` は `after(datedA)` 済）の状態で `add` `timeline-next`（`undatedX → datedB`、`datedB` は確定暦日 `day`） | `datedB` の確定暦日は変更されず、`undatedX` に対し **`between(entity:datedA, entity:datedB)`** パッチが合成生成される |
| **`D14-C10`** | AC-3 / `REQ-171` | `planEdgeToTemporalSync`: `remove` で `timeline-next`（`A → X`、`X` は `between(entity:A, date:2025-10-30)`）および非時系列への `'update'`（`timeline-next` → `supports`） | `X` の `lower` のみ解除され `before(date:2025-10-30)` となる（暦日上限保全） |
| **`D14-C11`** | AC-3 / `REQ-171` | `planEdgeToTemporalSync`: `'update'` で `timeline-next` の方向反転（`A → B` → `B → A`、両方非確定暦日） | 旧エッジ解除 → 新エッジ追加が直列実行され、各変更対象 `targetRefId` あたり最大 1 パッチへ正規化集約される |
| **`D14-C12`** | AC-5 / `REQ-173` | `projectUnifiedTimelineWithRanges` に `temporalExpression: between(entity:EVT-1, date:2025-10-30)` を持つ項目を渡す | `estimatedRange.displayLabel` が `formatTemporalExpressionLabel` 準拠のタイトル最優先誠実表記になる |

### 3.2 `D-33 Rev.17`（`WorkspaceFlowAndWindowPolicy`）
| Case ID | 対応 AC/REQ | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`D33-C01`** | AC-2, AC-5 / `REQ-170`, `REQ-173` | `TEMPORAL_EXPRESSION_KIND_CATALOG`（10 種）・`RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG`（4 種）・`TEMPORAL_BOUND_KIND_CATALOG`（2 種）の内容と不変性を検証 | 全件非空日本語 `label`・重複キー 0 件・定義種別と 1 対 1 一致 |
| **`D33-C02`** | AC-4 / `REQ-172` | `resolvePerspectiveSvgThemeTokens(false)`（ライト）および `resolvePerspectiveSvgThemeTokens(true)`（ダーク）を実行 | `uncertaintyBandFill`, `uncertaintyBandStroke`, `uncertaintyBandText`, `uncertaintyConflictFill`, `uncertaintyConflictStroke`, `verticalRangeBracketStroke` の全 6 トークンが必須非空文字列で返却され、ライト/ダークで適切に差別化される |
| **`D33-C03`** | AC-7 / `REQ-174` | `formatHumanFirstEntityLabel` に `{ title: '敷金返還請求', kindLabel: '主張', refId: 'CLM-001', includeKindLabel: true }` 等を渡す | `'敷金返還請求（主張）'`（`includeKindLabel: false` 時は `'敷金返還請求'`）となり、`CLM-001` を先頭・本文へ混ぜない |
| **`D33-C04`** | AC-7 / `REQ-174` | `formatHumanFirstEntityLabel` に `maxChars` 指定で長文タイトルを渡す | 指定文字数以内＋`'…'` で安全に切り詰められ、`refId` 露出ゼロ |

### 3.3 `D-34 Rev.6`（`NodeMultiPerspectiveLayoutEngine`）
| Case ID | 対応 AC/REQ | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`D34-C01`** | AC-1 / `REQ-169` | 暦日確定 0 件、`A → B → C`（`timeline-next` 2 本または `after` 連鎖）のみで `projectTimelinePerspectiveViewModel` と `computeGraphicalTimelineLayout` を実行 | `axisMode === 'relative-order'`、`datedBuckets` に順序ステップ `1, 2, 3` が昇順配置、`graphicalLayout.axisTicks` に `順序 1`〜`順序 3`、`swimlanes` と `verticalSplitEntries` がすべて非空で正常算出される |
| **`D34-C02`** | AC-1, AC-4 / `REQ-169`, `REQ-172` | 暦日確定 0 件、`A → B` の `causes` エッジ＋`X`（`between(entity:A, entity:B)`）のみで実行 | `axisMode === 'relative-order'`、`X` は `rangeItems`（`isUncertaintyRange: true`, `rangeDisplayLabel` はタイトル表記）へ収録、`uncertaintyBands` に 1 本生成、`undatedItems` は `[]` |
| **`D34-C03`** | AC-4 / `REQ-172` | 暦日確定 2 件（`A: 2025-10-01`, `B: 2025-10-31`）＋`X: between(A, B)`＋`Y: after(B)`＋`Z: before(A)`＋`W: around(A)`＋完全孤立 `U: unknown` で実行 | `axisMode === 'calendar'`、`rangeItems` に `X, Y, Z, W` の 4 件、`undatedItems` には完全孤立の `U` のみ（1 件） |
| **`D34-C04`** | AC-2, AC-4 / `REQ-170`, `REQ-172` | `between` のハイブリッド境界（`date:2025-10-15` 〜 `entity:B(2025-10-30)` および `date:2025-10-15` 〜 `date:2025-10-30`）で `computeGraphicalTimelineLayout` を実行 | 暦日軸上に正確な `startX`/`widthPx` で `uncertaintyBands` が生成され、`openStart: false, openEnd: false` |
| **`D34-C05`** | AC-4 / `REQ-172` | `uncertaintyBands` の 4 種幾何規則検証（`between`: 両閉端、`after`: `openEnd: true`、`before`: `openStart: true`、`around`: 両閉端対称帯）および同一レーン内の点イベントとの段組み非重複 | 各バンドの `openStart`/`openEnd` 厳密一致、同一レーンの点イベントと `staggerRow` が衝突せずレーン高さが自動拡張、全バンドで `startX >= laneLabelWidthPx && startX + widthPx <= svgWidth && widthPx > 0` |
| **`D34-C06`** | AC-4 / `REQ-172` | `verticalSplitRangeEntries` の 4 種 `coveredEntryIds` 検証（`between(A, B)` で A〜B 間の全エントリ、`after(B)` で B 以降、`before(A)` で A 以前、`around(A)` で A 同バケット） | すべて `verticalSplitEntries` の登場順で厳密一致し、`rangeItems` が `verticalSplitEntries` の点行へ架空混入しない |
| **`D34-C07`** | AC-1 / `REQ-169` | 全項目が完全孤立（暦日 0・相対表現 0・時系列エッジ 0）の入力で実行 | `axisMode === 'empty'`、`datedBuckets: []`、`rangeItems: []`、`undatedItems` に全孤立項目 |
| **`D34-C08`** | AC-2 / `REQ-170` | 全 9 種（`fact`, `context`, `claim`, `deadline`, `agreement`, `transaction`, `message`, `evidence`, `document`）すべてが相対表現対象・アンカー対象として混在する入力で実行 | 全 9 種が漏れなく `rangeItems` / `datedBuckets` へ統合投影・アンカー解決される |
| **`D34-C09`** | AC-7 / `REQ-174` | `deadline` ノード（`refId: 'DDL-20251020-001'`, `label: '消滅時効満了'`）を含むレイアウトで `referenceLines` と `rangeDisplayLabel` を検証 | 期限基準線 `label === '期限: 消滅時効満了'`（`DDL-...` 非含有）。`rangeDisplayLabel` も人間向けタイトル表記 |
| **`D34-C10`** | AC-3 / `REQ-171` | `projectTimelinePerspectiveViewModel` に非時系列エッジ（`supports`, `contradicts`, `money-flow` 等）のみ接続された無日付ノードを渡す | 非時系列エッジは順序制約に一切混入せず、当該無日付ノードは完全孤立として `undatedItems` に留まり `axisMode === 'empty'`（暦日 0 件時） |

### 3.4 `D-35 Rev.9`（`AiConsultantToolEngine`）
| Case ID | 対応 AC/REQ | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`D35-C01`** | AC-5 / `REQ-173` | `listToolDefinitions()` の `propose_create_node`・`propose_update_node` スキーマを検証 | 双方の `parametersJsonSchema.properties.temporalExpression` が定義され、全 27 ツール全パラメータの非空 `description` 不変条件を満たす |
| **`D35-C02`** | AC-5 / `REQ-173` | `buildConsultantSystemPrompt()` を検証 | 「複数日付＆相対日時表現（`temporalExpression`）」ガイドおよび `between`/`after`/`before`/`around` の Few-Shot 登録例が出力に含まれる |
| **`D35-C03`** | AC-5 / `REQ-173` | `validateToolCallAndBuildProposal` で①`propose_create_node` に `temporalExpression: between(entity:temp-a, date:2025-10-30)`（`pendingTempIds` に `temp-a`）、②`propose_update_node` で `temporalExpression` 単体更新、③マップ未配置の既存 `MSG-20251001-0001` を `temporalExpression` のアンカーに指定（`existingNodeIds` に不在）を検証 | ①②③すべて `ok: true` で受理され、③が `NOT_FOUND` で誤拒否されない |
| **`D35-C04`** | AC-5 / `REQ-173` | `planProposalBatchExecutionOrder` に、新規作成 `P1`（`temporalExpression: after(entity:temp-base)`）→ 新規作成 `P2`（`tempId: 'temp-base'`）の順で渡す | `orderedProposalIds` が `P2` 先行 → `P1` 後続のトポロジカル順序へ自動整列される |

### 3.5 `O-07 Rev.6`（`CaseAnalysisAndLedgerOrchestrator`）
| Case ID | 対応 AC/REQ | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`O07-C01`** | AC-2, AC-3 / `REQ-170`, `REQ-171` | `updateEntityTemporalExpression` で出来事（`EVT-`）へ `between(entity:EVT-1, entity:MSG-1)` を設定（`EVT-1` 配置済、`MSG-1` 未配置） | `ok: true`、`D-15` 監査履歴が追記、後方互換 `anchorPrevEventId = 'EVT-1'` / `anchorNextEventId = null` が同期、配置済 `EVT-1 → EVT` のみ `timeline-next` 作成、未配置 `MSG-1` は `graphNodes` へ無断追加されない（案 A）、単一トランザクションで CK 永続化 |
| **`O07-C02`** | AC-2 / `REQ-170` | `updateEntityTemporalExpression` で全 9 種（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`）それぞれに対し相対日時表現を設定 | 全 9 種すべて `ok: true` で保存され、`E-`/`MSG-` の原本フィールド（ハッシュ・本文・元発言日時）は 1 バイトも改変されない |
| **`O07-C03`** | AC-3 / `REQ-171` | `updateEntityTemporalExpression` で既存 `between(A, B)`（`A→T: timeline-next`, `T→B: causes`, `A→T: supports`）を `day('2025-10-20')` へ変更 | `A→T` の `timeline-next` のみ削除、`T→B` の `causes` および `A→T` の `supports` は完全残存 |
| **`O07-C04`** | AC-3 / `REQ-171` | `updateFactGraphEdge` で非時系列エッジ（`supports`）を `timeline-next` へ変更（終点 `B` は `unknown`） | `B` の `temporalExpression` が `after(entity:A)` へ単一トランザクションで同期更新される |
| **`O07-C05`** | AC-3 / `REQ-171` | `updateFactGraphEdge` で `timeline-next` を `supports` へ変更または方向反転（`flipDirection: true`） | 解除→適用が単一トランザクションで整合同期され、確定暦日を持つ端点は一切上書きされない |
| **`O07-C06`** | AC-3 / `REQ-171` | `updateFactGraphEdge` で非時系列エッジ（`supports` → `contradicts` 等）を更新 | 両端エンティティの `temporalExpression` / `occurredAt` に 1 バイトも変更が発生しない |

### 3.6 純粋 UI 部品（`U-02`, `U-03`, `U-04`, `U-07`, `U-08`, `U-09`）
| Case ID | 対象部品 / AC | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`U02-C01`** | `U-02 Rev.4` / AC-5 | 全 9 種（`fact`/`context`/`claim`/`evidence`/`document`/`message`/`agreement`/`transaction`/`deadline`）のドラフトで「日時・相対時期」編集セクションが描画され、`actor`/`law` では非表示であること | 全 9 種表示・`actor`/`law` 非表示、アンカー候補から自身 `draft.refId` 除外 |
| **`U02-C02`** | `U-02 Rev.4` / AC-5 | `fact` ドラフトで `temporalExpression` を `between(date:2025-10-15, entity:MSG-1)` へ変更 → 保存、続いて `day('2025-10-20')` へ変更 → 保存 | 前者は `occurredAt: '', precision: 'unknown'`＋`temporalExpression` 同期、後者は `occurredAt: '2025-10-20', precision: 'date'`＋`temporalExpression` 同期 |
| **`U02-C03`** | `U-02 Rev.4` / AC-2 | `evidence` / `message` ドラフトで `temporalExpression` を `after(entity:EVT-1)` へ変更して保存 | `fileNameReadOnly`/`sha256ReadOnly`/`bodyReadOnly`/`occurredAtIsoReadOnly` 等すべての `*ReadOnly` 値が一切変化せず不変保持される |
| **`U02-C04`** | `U-02 Rev.4` / AC-7 | フォームヘッダおよびアンカー `<option>` の表示テキストを検証 | タイトル＋種別ラベルが主表示、`[EVT-001]` 先頭結合や太字/ブランド色 ID なし、`refId` は控えめ補助テキスト |
| **`U03-C01`** | `U-03 Rev.3` / AC-7 | `GraphEdgeEditorForm` の起点/終点 `<option>` および方向プレビューを検証 | `label（kindLabel）` のタイトル最優先表示、`[EVT-...]` 等の管理 ID 接頭辞なし |
| **`U03-C02`** | `U-03 Rev.3` / AC-3 | `draft.kind` を `'timeline-next'`・`'causes'`・`'supports'` へ切替 | `'timeline-next'` / `'causes'` 時のみ時系列同期案内文言が表示され、`'supports'` 時は非表示 |
| **`U04-C01`** | `U-04 Rev.4` / AC-7 | `CanvasNodeCard` および `NodeDetailCompactPanel` を描画 | 主表示が `title`＋`kindLabel`、`refId` がヘッダ/太字/ブランド色に露出しない |
| **`U04-C02`** | `U-04 Rev.4` / AC-7 | `NodeDetailCompactPanel` の `backlinks` に `sourceTitle: '内容証明郵便'` あり項目と未指定項目を渡す | あり項目は `'内容証明郵便'` が主表示、未指定項目のみ `sourceId` 控えめフォールバック |
| **`U07-C01`** | `U-07 Rev.6` / AC-1 | `axisMode: 'relative-order'`（有日付 0 件・相対順序あり）を `swimlane-gantt` / `vertical-split` / `compact-list` の 3 モードで描画 | 空白案内へ逃がさず、3 モードすべてで相対順序図/リスト＋「日付未確定（前後・範囲順で表示中）」注記が描画される |
| **`U07-C02`** | `U-07 Rev.6` / AC-4 | `swimlane-gantt` で `uncertaintyBands`（`between`・`after` 開端・`hasConflict` 警告）を描画 | レーン内破線バー＋タイトル表記範囲ラベルが描画され、クリックで `onSelectItem`・ダブルクリックで `onEditItem` 発火、色コード直書きゼロ |
| **`U07-C03`** | `U-07 Rev.6` / AC-4 | `vertical-split` で `verticalSplitRangeEntries` を描画し範囲項目をクリック/選択 | 範囲指定セクションが表示され、対応 `coveredEntryIds` の中央時系列行群が連動ハイライトされる |
| **`U07-C04`** | `U-07 Rev.6` / AC-4 | `compact-list` で `viewModel.rangeItems` ありを描画 | 「時期範囲指定」セクションに範囲項目がタイトル最優先表記で描画される |
| **`U07-C05`** | `U-07 Rev.6` / AC-5 | 下段「時期・順序未指定」トレイに非 `fact`（`claim` / `evidence` / `message`・`id: 'unplaced:CLM-001', refId: 'CLM-001'`）を表示し、`between` で 2 アンカー選択→適用 | 全 9 種すべてでクイック相対時期コントロールが操作可能、`onSetTemporalExpression` 第 1 引数が `'CLM-001'`（`unplaced:` 非付与）で正確な `between` 表現が通知される |
| **`U07-C06`** | `U-07 Rev.6` / AC-1, AC-7 | `axisMode: 'empty'` 時の案内パネルおよび全 3 モードのタイトル最優先表示を検証 | `empty` 時のみ案内パネル表示。全カード/範囲バー/トレイ/アンカー `<option>` に `[EVT-...]` 先頭 ID や強調 ID なし |
| **`U08-C01`** | `U-08 Rev.6` / AC-7 | `ActorRelationPerspectiveView` の人物一覧・詳細カルテ・横断アクティビティを描画 | 氏名/タイトルが主表示、`ACT-...`/`EVT-...` 先頭連結や強調表示なし |
| **`U09-C01`** | `U-09 Rev.4` / AC-7 | `ClaimsMatrixPerspectiveView` の主張カード・裏付けチップ・対立ピッカーを描画 | 主張タイトル・裏付けタイトルが主表示、`CLM-...`/`E-...` 先頭連結や強調表示なし |

### 3.7 コンテナ・ストア・全画面統合テスト（`V23-INT-C*`）
| Case ID | 対応 AC/REQ | 対象モジュール | 検証シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- | :--- |
| **`V23-INT-C01`** | AC-2 / `REQ-170` | `nodeGraphViewMappers.ts` | 未配置含む全 9 種に `temporalExpression` を設定した事案スナップショットを投影 | 全 9 種の `temporalExpression` が `PerspectiveGraphNodeInput` へ欠落なく射影され、`ACT`/`LAW` と `softDeleted` は除外 |
| **`V23-INT-C02`** | AC-1 / `REQ-169` | `NodeGraphView` / `TimelinePersonOrgView` | カレンダー日付 0 件・相対順序のみ（`A → B → C` ＋ `X = between(A, B)`）のストア状態で時系列 3 モードを切替描画 | 3 モードすべて空白にならず正常描画され、相対順序注記と範囲バー/範囲セクションが表示される |
| **`V23-INT-C03`** | AC-3 / `REQ-171` | `useVaultStore` / `NodeGraphView` | ①関係マップで `A → B` の `timeline-next` と `supports` を追加、②`B` の日時表現を編集、③`supports` を削除、④`timeline-next` を削除 | `timeline-next` のみ双方向同期し、`supports` 追加・削除では日時表現不変、確定暦日不変、無限ループ・二重保存ゼロ |
| **`V23-INT-C04`** | AC-5 / `REQ-173` | `NodeGraphView` / `U-07` トレイ | 下段トレイの未配置 `DOC-001` に対しクイック相対時期「`EVT-001` と `MSG-001` の間」を適用 | ストア上の `DOC-001` の `temporalExpression` が永続更新され、トレイから外れて範囲セクション/バーへ移動する |
| **`V23-INT-C05`** | AC-5 / `REQ-173` | `NodeGraphView` / `U-02` 編集窓 | `U-02` から `claim` および `evidence` の `temporalExpression` を編集して保存 | ストアへ永続反映され、`evidence` 原本ハッシュ・ファイル名は不変保持 |
| **`V23-INT-C06`** | AC-7 / `REQ-174` | `NodeGraphView` / `TimelinePersonOrgView` / `EvidenceWorkspaceView` / `PaymentsLedgerView` / `ModelessWindowForms` / `CrossScopeManagementHub` / `ShareGuestViewer` | 主要画面を実レンダリングし、見出し・カード・テーブル・`<option>` の表示形式を検証 | タイトル最優先・ID 控えめ表示が徹底され、`[EVT-...]` / `DDL-...:` 形式の主見出しや太字ブランド色 ID が排除されている |
| **`V23-INT-C07`** | AC-7 / `REQ-174` | `NodeGraphView`（AI 相談送付・`Cmd/Ctrl+K`）・Markdown 引用・ハッシュ監査・提出出力 | ID 維持が必要な機械/AI/法務導線を検証 | AI 相談送付プロンプトの ID、`Cmd/Ctrl+K` での ID 検索ヒット、Markdown 引用 `[E-001#p3]`、原本ハッシュ監査、ライブ仮名マスクが 100% 維持される |

---

## 4. 曖昧仕様・不足要件の監査（Phase 4A 終了時点）

- Phase 3 リファクタリング（F-01〜F-07 解消）および Phase 2 最終再監査（10/10 Pass）を経て、ブロッキングとなる曖昧仕様・契約矛盾は **0 件** であることを確認した。
- **テスト前提条件の明示**:
  - 純粋関数テストの基準日 `todayYmd` は決定論固定値 `'2026-04-01'` を注入する（暗黙 `Date.now()` 不使用）。
  - 既存テスト（`TimelinePerspectiveView.test.tsx` 等）のうち、旧 `REQ-166` #3（有日付 0 件は一律案内）および旧 `REQ-167` #7（非 `fact` は相対設定不可）を検証していたテストケースは、v2.3 承認仕様（`REQ-169`, `REQ-173`）に合わせて `axisMode: 'empty'` 案内および全 9 種相対時期トレイ検証へ更新する（既存機能劣化ではなく承認済仕様改定への整合）。

---

# Stage B: Phase 4B — Black-Box Falsification テスト設計（敵対的ブラックボックステスター）

> **ペルソナ**: Adversarial Black-Box Tester（確定 IF 契約の境界値・異常系・順序逆転・循環・部分欠損・非時系列エッジ誤破壊・実名/ID 漏洩をブラックボックス視点から徹底的に破壊検証する。§3.1 外部コンテキスト前提を侵害する不当テストは除外し、純粋部品の責務境界とコンテナ統合の責務境界を厳密に分離して攻撃する）

## 5. 11 項目エッジケースチェックリスト検証（v2.3）

| # | カテゴリ | v2.3 における具体的破壊観点 | 対応 Falsification Case ID |
| :---: | :--- | :--- | :--- |
| **#1** | **Null / Empty / Blank** | `null`/`undefined` `temporalExpression`、空/空白 `refId`・`title`、空 `nodes`/`edges`、空白 `sourceTitle` | `D14-F01`, `D33-F01`, `D34-F01`, `U04-F01`, `U07-F01` |
| **#2** | **最小値 / 最大値 / 範囲外** | 暦日 0 件＋相対 1 件、`between(dateA > dateB)` 逆転、`between(entity:X, entity:X)` 同一端点、狭幅 `viewportWidthPx: 480` での `uncertaintyBands` 右端 SVG 見切れ・`widthPx <= 0` | `D14-F02`, `D14-F03`, `D34-F05`, `U07-F01` |
| **#3** | **フォーマット / ロケール / 暦日** | 非うるう年 `2025-02-29`・`2025-04-31`・`2025-13-01`・非日付文字列、部分精度 `2025-04` の `2025-04-01` 捏造禁止 | `D14-F02`, `D14-F08`, `D35-F01` |
| **#4** | **重複 / 一意性制約** | `D-34` `edges?` 内の重複エッジ ID（`DUPLICATE_ENTITY`）、既存 `timeline-next`/`causes` 同方向への重複エッジ非生成 | `D14-F04`, `D34-F01`, `D35-F03` |
| **#5** | **競合 / 冪等性 / 無限ループ** | `planTemporalToEdgeSync` / `planEdgeToTemporalSync` の同一入力反復冪等性、双方向同期の単一トランザクション非ループ、`'update'` 端点入替/方向反転の `targetRefId` 1 パッチ集約 | `D14-F06`, `D14-F07`, `V23-INT-F01` |
| **#6** | **部分失敗 / ダングリング参照** | 論理削除・フィルタ除外アンカー参照時の非クラッシュ＆ノード非消失（`coveredEntryIds: []`・`'（基準記録なし）'`）、`D-35` 未配置 9 種 `entity.refId` の `NOT_FOUND` 非誤拒否 | `D14-F08`, `D34-F04`, `D35-F02`, `O07-F01` |
| **#7** | **ロールバック / 整合性 / 循環・逆転** | 2 ノード/3 ノード相対循環（`A after B`, `B after A`）、事後編集による境界逆転（`pos(lower) > pos(upper)`）、`O-07` `INVALID_INPUT` 時の台帳無変更、`E-`/`MSG-` 原本不変、旧 `.shokoban-vault 1.0.0` 後方互換 | `D34-F02`, `D34-F03`, `O07-F02`, `O07-F03`, `V23-INT-F04` |
| **#8** | **外部境界 / 不正型入力** | `D-34` の非配列 `edges?` / 未知 `edge.kind`（`INVALID_INPUT`）、`O-07` ロック中（`AUTHORIZATION_DENIED`）・不在事案/レコード（`NOT_FOUND`）、`D-14` 自己ループエッジ拒否 | `D14-F05`, `D34-F01`, `O07-F01` |
| **#9** | **権限 / 非時系列保護 / 論理削除** | 非時系列 10 種エッジ（`supports`〜`unset`）の完全不変、`causes` 自動削除厳禁、確定暦日の上書き厳禁、案 A 未配置ノード無断配置禁止、`U-07` トレイからの `unplaced:` 接頭辞送出厳禁 | `D14-F04`, `D14-F05`, `D34-F07`, `O07-F04`, `U07-F01`, `U07-F02`, `V23-INT-F01` |
| **#10** | **大容量 / 過密区間** | `A` と `B` の間に **`N = 30` 件**の他出来事が存在する状態で `X = between(A, B)` を配置（点行捏造ゼロ・`coveredEntryIds` 全 30+2 件完全一致・SVG 水平内包＆非重複） | `D34-F06` |
| **#11** | **セキュリティ / プライバシー / UI 規約** | ライブ仮名マスク（アンカー選択肢・範囲ラベル・バーに実名 0 文字漏洩）、タイトル内 XSS 文字列のテキスト無害化、全画面 `[EVT-...]`/`DDL-...:`/太字ブランド色 ID 漏洩ゼロ、存在可能範囲バーの生 HEX/`rgba` 禁止、ゼロピル・`overscroll-contain` 禁止、AI/Cmd+K/引用/ハッシュ ID 維持 | `D33-F02`, `U02-F01`, `U02-F02`, `U03-F01`, `U04-F01`, `U07-F03`, `U08-F01`, `U09-F01`, `V23-INT-F02`, `V23-INT-F03` |

---

## 6. Black-Box Falsification テストマトリクス（敵対的テストケース一覧）

### 6.1 `D-14 Rev.2` Falsification
| Case ID | 該当チェック | 敵対的入力・攻撃シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`D14-F01`** | `#1` | `validateTemporalExpression` に `null` / 非オブジェクト / 未知 `kind: 'circa'` / `between` の `upper` 欠落 / `entity` の `refId: '   '` を渡す | すべて `ok: false`, `error.code === 'INVALID_INPUT'`（例外送出ゼロ） |
| **`D14-F02`** | `#2/#3` | `validateTemporalExpression` に非実在暦日（`2025-02-29`, `2025-04-31`, `2025-13-01`, `2025-00-10`, `invalid`）を暦日 5 種および `TemporalBound(date)` の双方で渡す | すべて `ok: false`, `error.code === 'INVALID_INPUT'` |
| **`D14-F03`** | `#2` | `validateTemporalExpression` に①自己参照（`after(entity:' EVT-1 ')`, `before(entity:'EVT-1')`, `around(entity:'EVT-1')`, `between(entity:'EVT-1', entity:'EVT-2')` に `selfRefId: 'EVT-1'`）、②同一エンティティ挟み込み（`between(entity:'EVT-2', entity:'EVT-2')`）、③暦日境界逆転（`between(date:'2025-10-30', date:'2025-10-15')` および `between(month:'2025-11', month:'2025-10')`）を渡す | すべて `ok: false`, `error.code === 'INVALID_INPUT'` |
| **`D14-F04`** | `#4/#9` | `planTemporalToEdgeSync` で①空 `targetRefId` / 非配列 `existingEdges`（`INVALID_INPUT`）、②`between(A, B)` → `unknown` 変更時に `A→T` に `causes` と非時系列 10 種（`supports`..`unset`）が混在、③`placedRefIds` に片端不在、④既存同方向 `timeline-next` あり | ①`INVALID_INPUT`、②`edgeIdsToRemove` に `causes` および非時系列 10 種が **1 件も含まれない**、③未配置向けエッジ 0 件、④重複エッジ 0 件 |
| **`D14-F05`** | `#8/#9` | `planEdgeToTemporalSync` で①非時系列 10 種（`supports`, `contradicts`, `money-flow`, `legal-basis`, `hierarchy`, `communication`, `affiliated`, `involves`, `relation`, `unset`）全種に対し `add`/`update`/`remove` を全実行、②自己ループ `fromRefId === toRefId`・空 ID・不正 `changeKind`、③確定暦日（5 種すべて）を持つ `A`/`B` への `timeline-next`/`causes` 追加・削除 | ①全 10 種 × 3 操作すべて `ok([])`、②`INVALID_INPUT`、③確定暦日エンティティ向けパッチ 0 件（確定暦日完全保護） |
| **`D14-F06`** | `#5` | `planEdgeToTemporalSync` で `'update'` による①端点変更（`A→B` → `A→C`）、②方向反転（`A→B` → `B→A`）、③両端変更（`A→B` → `C→D`）、④無変更再投入を実行 | 返却パッチ内で同一 `targetRefId` が重複出現せず（最大 1 パッチ/レコード）、変化なしエンティティは 0 件、同一入力 2 回連続適用で完全冪等 |
| **`D14-F07`** | `#5` | `planTemporalToEdgeSync` で `previousExpression === nextExpression`（同一表現を 2 回適用）および `planEdgeToTemporalSync` → 結果適用後の再計算を実行 | 差分 0（`edgesToCreate: []`, `edgeIdsToRemove: []` / パッチ 0 件）となり循環・ピンポン更新が発生しない |
| **`D14-F08`** | `#3/#6` | `formatTemporalExpressionLabel` に①存在しない/論理削除済 `refId` を指す `between`/`after`/`before`/`around`、②部分精度 `{ kind: 'month', dateText: '2025-04' }`・`{ kind: 'year', dateText: '2025' }` を渡す | ①`'（基準記録なし）'` フォールバックでクラッシュゼロ、②`'2025-04'` / `'2025'` がそのまま出力され `'2025-04-01'` 等の捏造ゼロ |

### 6.2 `D-33 Rev.17` Falsification
| Case ID | 該当チェック | 敵対的入力・攻撃シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`D33-F01`** | `#1/#11` | `formatHumanFirstEntityLabel` に `title: ''`・`'   '`・`null`・`undefined`＋`refId: 'EVT-20251015-0001'` を渡す | `'無題の記録'`（`includeKindLabel: true` 時は `'無題の記録（種別）'`）へフォールバックし、生の `EVT-20251015-0001` を主見出しへ露出しない |
| **`D33-F02`** | `#11` | `resolvePerspectiveSvgThemeTokens(false)` / `(true)` の全トークンと 3 新日時カタログを検査 | 全トークンが非空・未定義 0 件・不変、3 カタログすべて `value` 一意かつ空 `label` 0 件 |

### 6.3 `D-34 Rev.6` Falsification
| Case ID | 該当チェック | 敵対的入力・攻撃シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`D34-F01`** | `#1/#4/#8` | `projectTimelinePerspectiveViewModel` に①非配列 `edges`（`'invalid'`）、②未知 `edge.kind: 'bogus'`、③`edges` 内重複 `id: 'EDGE-1'` を渡す | ①②は `INVALID_INPUT`、③は `DUPLICATE_ENTITY`（未処理例外ゼロ） |
| **`D34-F02`** | `#7` | 暦日 0 件で 2 ノード循環（`A: after(B)`, `B: after(A)`）および 3 ノード循環（`A → B → C → A` の `timeline-next`）を `projectTimelinePerspectiveViewModel`＋`computeGraphicalTimelineLayout` へ投入 | 無限ループせず決定論終了、**消失ノード 0 件**、循環関与ノードに `hasTemporalConflict: true`＋日本語 `temporalConflictNote` 付与、全座標 `Number.isFinite` |
| **`D34-F03`** | `#7` | 暦日確定 `A (2025-10-30)`・`B (2025-10-01)` に対し `X = between(entity:A, entity:B)`（事後編集で `pos(lower) > pos(upper)` に逆転）を投入 | **ノード消失ゼロ**、`X` に `hasTemporalConflict: true`、`uncertaintyBands` の `hasConflict: true` かつ `widthPx > 0`・SVG 内包維持、`verticalSplitRangeEntries` の `hasConflict: true` かつ両端 `A`/`B` が存在すれば `coveredEntryIds` に含まれる |
| **`D34-F04`** | `#6` | 論理削除またはフィルタ除外された `MISSING-999` を指す `between(MISSING-999, MISSING-888)` および片側欠損 `between(EVT-1, MISSING-999)` を投入 | 例外・`INVALID_INPUT`・ノード消失すべて 0 件。全欠損は `coveredEntryIds: []` かつ `'（基準記録なし）'`、片側欠損は解決側 `EVT-1` 基準で `after` 準拠収集 |
| **`D34-F05`** | `#2` | 極端狭幅 `viewportWidthPx: 480`・ズーム窓 `[0.7, 1.0]`・単日（`minDay === maxDay`）＋右端 `after(maxNode)`＋左端 `before(minNode)`＋`around(maxNode)` を同時投入 | 全 `uncertaintyBands` で `Number.isFinite`・`band.widthPx > 0`・`band.startX >= laneLabelWidthPx`・`band.startX + band.widthPx <= svgWidth` が 100% 成立 |
| **`D34-F06`** | `#10` | **`N = 30` 件の出来事**（`2025-10-02`〜`2025-10-31`）が `A (2025-10-01)` と `B (2025-11-01)` の間に存在する状態で、`X = between(entity:A, entity:B)` を投入 | ①`X` は `verticalSplitEntries` の点行へ **一切捏造混入しない**、②`verticalSplitRangeEntries` の `X.coveredEntryIds` が `A`＋30 件＋`B` の **計 32 件**を厳密登場順で包含、③`uncertaintyBands` の `X` バンドが `A..B` を跨ぎ既存 32 点と段組み衝突 0 件＆SVG 水平内包 |
| **`D34-F07`** | `#9` | 非時系列 10 種エッジ（`supports`..`unset`）全種で結ばれた暦日なし 10 ノード群を投入 | 1 本も順序制約へ混入せず `axisMode === 'empty'`・`datedBuckets: []`・`rangeItems: []`・全 10 ノードが `undatedItems` |

### 6.4 `D-35 Rev.9` Falsification
| Case ID | 該当チェック | 敵対的入力・攻撃シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`D35-F01`** | `#2/#3` | `validateToolCallAndBuildProposal` で `propose_create_node`/`propose_update_node` に①未知 `temporalExpression.kind`、②非実在日 `2025-02-29`、③逆転 `between(date:'2025-10-30', date:'2025-10-15')`、④`update-node` 自己参照（`targetNodeId` / `targetRefId` 一致）、⑤`create-node` 自己 `tempId` 参照を渡す | すべて `ok: false`, `error.code === 'INVALID_INPUT'`, `error.field === 'temporalExpression'` |
| **`D35-F02`** | `#6/#9` | ①`propose_update_node` で `E-001` に対し `temporalExpression` 付き更新を試行、②`propose_create_node` で `existingNodeIds: new Set(['NODE-1'])` 下に未配置 `AGR-001` を指す `temporalExpression: after(entity:'AGR-001')` を渡す | ①`INVARIANT_VIOLATION`（`E-` 原本改変禁止維持）、②`ok: true`（未配置 9 種アンカーを `NOT_FOUND` で誤拒否しない） |
| **`D35-F03`** | `#4/#7` | `planProposalBatchExecutionOrder` に `P1(tempId:'t1', temporalExpression: after('t2'))` と `P2(tempId:'t2', temporalExpression: after('t1'))` の循環依存を渡す | 無限ループせず全件が `orderedProposalIds` に決定論的に収まる |

### 6.5 `O-07 Rev.6` Falsification
| Case ID | 該当チェック | 敵対的入力・攻撃シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`O07-F01`** | `#6/#8` | `updateEntityTemporalExpression` を①金庫ロック状態で呼出、②不在 `caseId` で呼出、③不在 `entityRefId: 'EVT-99999999-9999'` で呼出 | ①`AUTHORIZATION_DENIED`、②③`NOT_FOUND`（例外ゼロ・永続化呼出 0 回） |
| **`O07-F02`** | `#7` | `updateEntityTemporalExpression` に自己参照・不正暦日 `2025-02-29`・逆転 `between(dateA > dateB)` を渡す | `INVALID_INPUT` を返却し、事案スナップショット・既存エッジ・監査履歴が **1 バイトも変更されず** 永続化呼出 0 回 |
| **`O07-F03`** | `#7/#9` | `E-001`（ハッシュ・ファイル名付）および `MSG-20251001-0001`（元本文・発言者・指紋付）に `updateEntityTemporalExpression` を連続実行 | 原本証跡フィールドおよび `fingerprint` が 100% 不変、配置済でない場合 `graphNodes` へ無断追加されない |
| **`O07-F04`** | `#9` | `updateFactGraphEdge` で非時系列 10 種すべてを更新・削除、および `updateEntityTemporalExpression` で `causes` エッジがある方向を解除 | 非時系列 10 種では `temporalExpression` 変更 0 件、`causes` エッジは 1 本も自動削除されない |

### 6.6 純粋 UI 部品（`U-02`, `U-03`, `U-04`, `U-07`, `U-08`, `U-09`）Falsification
| Case ID | 対象 / チェック | 敵対的シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`U02-F01`** | `U-02` / `#1/#11` | `availableTemporalAnchors` に意図的に操作対象自身（`refId === draft.refId`）を混入して描画、および必須 `title` を空白にして保存試行 | 自身 `draft.refId` が `<option>` から確実に除外され、空白 `title` では保存抑止＋インライン警告、`window.alert`/`window.confirm` 呼出 0 回 |
| **`U02-F02`** | `U-02` / `#11` | タイトルに `<script>alert(1)</script>` を含むドラフトおよび `availableTemporalAnchors` を描画 | 生 HTML 実行ゼロ（テキストエスケープ）、ゼロピル（`rounded-full` 0 件）、管理 ID の太字/ブランド色強調 0 件 |
| **`U03-F01`** | `U-03` / `#2/#11` | `fromNodeId === toNodeId` の自己ループ選択、および非時系列 `supports` 選択時の表示検証 | 自己ループは保存抑止＋警告、`supports` 選択時は時系列同期注記が出ず、選択肢に `[EVT-...]` 先頭 ID なし |
| **`U04-F01`** | `U-04` / `#1/#11` | `backlinks` に `sourceTitle: '   '`（空白のみ）および `sourceTitle: undefined` を混在させて描画 | クラッシュせず控えめフォールバック表示、カードヘッダに太字/ブランド色 `refId` なし、`rounded-full` 0 件 |
| **`U07-F01`** | `U-07` / `#1/#2/#9` | 下段トレイ（`id: 'unplaced:MSG-1', refId: 'MSG-1'`）で①`between` 選択＋片側のみ選択、②`between` 選択＋両側に同一アンカー `EVT-1` を選択、③`temporalAnchorOptions` に自身 `MSG-1` を混入 | ①②では「適用」ボタンが `disabled` でクリックしても `onSetTemporalExpression` 呼出 0 回、③自身は選択肢から除外 |
| **`U07-F02`** | `U-07` / `#9` | 下段トレイの未配置項目（`id: 'unplaced:E-001', refId: 'E-001'`）で `after(EVT-1)` を適用 | `onSetTemporalExpression` 第 1 引数が必ず `'E-001'` であり、`'unplaced:'` 接頭辞が絶対に含まれない |
| **`U07-F03`** | `U-07` / `#11` | `uncertaintyBands` を含む全 3 モードおよび `axisMode: 'empty'` を描画し規約監査 | `U-07` コンポーネント実装・描画内に生 HEX/`rgba` ハードコード 0 件、`rounded-full` 0 件、ルート `overscroll-contain` 0 件、`empty` 時に空 `<svg>` 単体放置なし |
| **`U08-F01`** | `U-08` / `#11` | 人物名・活動タイトルに XSS 文字列を含め、人物一覧・詳細カルテ・横断アクティビティを描画 | 安全テキスト描画、`ACT-...`/`EVT-...` 先頭連結・太字強調 0 件 |
| **`U09-F01`** | `U-09` / `#11` | 主張カード・裏付けチップ・対立ピッカーを描画 | `CLM-...`/`E-...` 先頭連結・太字強調 0 件、片側 0 件時の対立ボタン `disabled` 維持 |

### 6.7 コンテナ・ストア統合 Falsification（`V23-INT-F*`）
| Case ID | 該当チェック | 敵対的シナリオ | 期待結果（不変条件） |
| :--- | :--- | :--- | :--- |
| **`V23-INT-F01`** | `#5/#9` | ストア上で①`updateEntityTemporalExpression` と②エッジ追加/更新/削除を連続実行（非時系列 10 種＋`causes`＋未配置ノード＋確定暦日ノード混在） | 永続化保存は 1 操作 1 トランザクション（無限ループ・二重保存ゼロ）、非時系列 10 種・`causes`・確定暦日・未配置 `graphNodes` が 1 件も不当変更されない |
| **`V23-INT-F02`** | `#11` | ライブ仮名モード ON（実名 `山田太郎` → 仮名 `人物A`）で時系列 3 モード・`U-02` アンカー選択肢・`U-07` トレイ・`rangeDisplayLabel`・`uncertaintyBands` を実レンダリング | 描画 DOM 全体に実名 `'山田太郎'` が **0 文字**（完全仮名マスク） |
| **`V23-INT-F03`** | `#11` | 人間向け主要画面群の DOM テキストおよびクラス監査（`[EVT-` / `[CLM-` / `DDL-...:` 等の先頭 ID 結合および `font-bold`/`font-semibold` 付き ID 検出） | 人間向け UI の ID 強調漏洩 0 件、一方 AI 相談送付・`Cmd/Ctrl+K`・Markdown `[E-001#p3]`・ハッシュ監査では ID 機能 100% 維持 |
| **`V23-INT-F04`** | `#7` | `temporalExpression` フィールドを一切持たない旧 `.shokoban-vault 1.0.0` スナップショット（`occurredAt`・`anchorPrevEventId`/`anchorNextEventId` のみ）をそのまま読み込み時系列 3 モードへ投影 | クラッシュ 0 件、旧データが自動解釈され全項目が損失ゼロで正常表示される |

---

## 7. Mutation Testing 観点自己レビュー（Phase 4B）

以下の代表的ミュータント（実装ミス）がすべて本テストスイートで確実に殺傷されることを確認した：

| 想定ミュータント（欠陥パターン） | 殺傷するテストケース ID |
| :--- | :--- |
| **`axisMode` 判定で有日付 0 件を一律 `'empty'` に戻す（旧 `REQ-166` #3 残存）** | `D34-C01`, `D34-C02`, `U07-C01`, `V23-INT-C02` |
| **`between(dateA, dateB)` の比較を `>` ではなく `>=` にして同日範囲を誤拒否、または比較を削除して逆転を通過させる** | `D14-C02`（同日受理）, `D14-F03`（逆転拒否）, `D35-F01` |
| **うるう年/実在暦日検証を正規表現 `\d{4}-\d{2}-\d{2}` のみへ緩める** | `D14-C02`（`2024-02-29`）, `D14-F02`（`2025-02-29`, `2025-04-31`） |
| **`planTemporalToEdgeSync` で `causes` エッジまで削除してしまう、または未配置ノード向けエッジを生成する** | `D14-C06`, `D14-C07`, `D14-F04`, `O07-C01`, `O07-C03`, `O07-F04` |
| **`planEdgeToTemporalSync` で非時系列エッジ（例: `supports`）に反応する、または確定暦日を上書きする、または `'update'` 方向反転で同一 `targetRefId` パッチを 2 件重複出力する** | `D14-C09`, `D14-C11`, `D14-F05`, `D14-F06`, `O07-C05`, `O07-C06`, `V23-INT-F01` |
| **`D-34` で `between(A, B)` の項目を `A` 直後や中点へ 1 点捏造して `verticalSplitEntries` へ混ぜる** | `D34-C06`, `D34-F06`（`N = 30` 検証） |
| **`D-34` `uncertaintyBands` の右端クランプを外して `startX + widthPx > svgWidth` を起こす** | `D34-C05`, `D34-F05` |
| **`D-35` で `temporalExpression` 内未配置 `entity.refId` を `existingNodeIds` 不在で `NOT_FOUND` 誤拒否する** | `D35-C03`, `D35-F02` |
| **`U-02` `fact` ドラフトで `temporalExpression` 変更時に旧 `occurredAt`/`precision` をクリアせず矛盾データを送出する** | `U02-C02` |
| **`U-07` トレイが `unplaced:` 接頭辞付き `item.id` をそのまま `onSetTemporalExpression` へ渡す、または `between` 同一アンカーを許可する** | `U07-C05`, `U07-F01`, `U07-F02` |
| **人間向け UI に `[EVT-001] タイトル` や `DDL-...:` の先頭 ID 連結を残す、またはライブ仮名マスクを忘れる** | `D14-C04`, `D33-C03`, `D33-F01`, `D34-C09`, `U02-C04`, `U03-C01`, `U04-C01`, `U07-C06`, `U08-C01`, `U09-C01`, `V23-INT-C06`, `V23-INT-F02`, `V23-INT-F03` |

---

# Stage C: Phase 7 — White-Box Falsification テスト記録（実装コード精読に基づく構造攻撃）

> **実施結果**: Phase 6 Green 実装コードの条件分岐・キャッシュ境界・数値境界・状態遷移を直接精読し、以下 8 件のホワイトボックス攻撃テストを追加実行。全 8 件が実装の堅牢性を証明（0 件不整合）し、全 115 ファイル / **1,825 テスト 100% 合格**。

| Case ID | 対象ファイル / 部品 | ホワイトボックス攻撃観点 | 結果 |
| :--- | :--- | :--- | :---: |
| **`D14-WF01`** | `D-14` (`multiScaleTimelineEngine.test.ts`) | `planEdgeToTemporalSync` の `'update'` で非時系列 `supports` ⇄ `timeline-next` へ種別切替した際の片側反映・解除整合 | **PASS** |
| **`D14-WF02`** | `D-14` (`multiScaleTimelineEngine.test.ts`) | `between(date: '2025-10-15', date: '2025-10-15')` の同日境界と部分精度混在 `between(month: '2025-10', day: '2025-10-01')` の正規化比較境界 | **PASS** |
| **`D34-WF01`** | `D-34` (`nodeMultiPerspectiveLayoutEngine.test.ts`) | `relative-order` 軸で同一ステップへ複数範囲バンドと点項目が重なる場合の段組み非重複・`svgWidth`/`svgHeight` 有限境界 | **PASS** |
| **`D34-WF02`** | `D-34` (`nodeMultiPerspectiveLayoutEngine.test.ts`) | `verticalSplitRangeEntries` で `after`/`before`/`around` 各 3 種の開放・近傍区間に対する `coveredEntryIds` 決定論収集境界 | **PASS** |
| **`D35-WF01`** | `D-35` (`aiConsultantToolEngine.test.ts`) | `propose_update_node` で `temporalExpression` 内の未配置 9 種参照および `tempId` チェーン解決・不正 `kind` 混入の多層境界 | **PASS** |
| **`O07-WF01`** | `O-07` (`caseAnalysisAndLedgerOrchestrator.test.ts`) | 全 9 種（`TX`/`AGR`/`DDL`/`E`/`DOC`/`MSG` 含む）に対する `updateEntityTemporalExpression` と配置済み `timeline-next` 同期・`causes` 非削除の単一トランザクション検証 | **PASS** |
| **`U02-WF01`** | `U-02` (`EntityFullEditorForm.test.tsx`) | `between` から暦日・`unknown` へ複数回モード往復した際の旧 `occurredAt`/`precision`・ドラフト整合と保存ペイロード検証 | **PASS** |
| **`U07-WF01`** | `U-07` (`TimelinePerspectiveView.test.tsx`) | `vertical-split` 範囲カードへのホバー／フォーカス時の `coveredEntryIds` 一括ハイライト連動と解除・キーボード操作アクセシビリティ検証 | **PASS** |

---

## 8. 最終検証・検収結果（Phase 9〜11）

- **Phase 9 自動検証（2026-12-28）**: `format:check`（355 ファイル 0 エラー）・`lint`（`tsc` + `biome` + `eslint firestore.rules` + `check-architecture.mjs` すべて 0 エラー）・`test`（**115 ファイル / 1,825 テスト 100% 合格**）・`build`（Vite 8.4.2 + PWA SW 正常生成）全 4 ゲート通過。
- **Phase 10 検収（2026-12-28・Lead Model `models/gemini-4-neon`・完全読取専用）**: `AC-1〜AC-7`・全 12 IF 契約・3 層テスト（4A + 4B + 7）・セキュリティ/UX 不変条件の全 4 観点 **PASS（指摘 0 件）**。
- **ステータス**: **検収済（Phase 11 原本仕様書統合完了）**
