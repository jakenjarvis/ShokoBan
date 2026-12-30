# Wave 5 詳細テスト設計書（検索遷移・Canvas差分・全エンティティゴミ箱・組織図レイアウト・e-Gov階層/改正・BYO-AI 7大モード・全国簡裁）

> **位置づけ**: Wave 5 Phase 2 最終再監査（10 / 10 Pass）で確定・ロックされた 8 個別 IF 定義書（`D-06`, `D-10`, `D-18`, `D-21`, `B-07`, `D-22`, `O-02`, `O-04`）のみを SSOT とし、`docs/norms/TEST_GENERATION_GUIDE.md` の Step 1〜4 に基づいて Confirmation（仕様準拠）と Falsification（実装破壊）を分離設計した Phase 4 成果物である。
> **対象要件**: `REQ-034`, `REQ-042`, `REQ-044`, `REQ-053`, `REQ-063`, `REQ-065`, `REQ-074`（7 件）
> **次工程**: Phase 5（Red：失敗テストコード生成 ＆ 失敗実測）の唯一入力。

---

## Stage A（Phase 4: テスト設計）：Confirmation（仕様準拠の確認）

### 1. Context & Existing Tests Analysis（Step 1：既存テスト分析）
Wave 5 対象の 8 部品はいずれも既存テストファイルが存在し、Vitest 5.1.2・AAA パターン・`[Confirmation]` / `[Falsification #N]` プレフィックス・固定 `ClockPort`・`vi.fn()` ポート注入が確立している。既存ケース ID と重複しない連番で Wave 5 ケースを追記する。

| 部品ID | 既存テストファイル | 既存ケース ID 範囲 | Wave 5 追加ケース ID |
| :---: | :--- | :--- | :--- |
| **D-06** | `src/domain/search/__tests__/vaultSearchIndexEngine.test.ts` | `D06-C01..C03`, `D06-F01..F04` | `D06-C04..C05`, `D06-F05` |
| **D-10** | `src/domain/document/__tests__/markdownCanvasDiffEngine.test.ts` | `D10-C01..C03`, `D10-F01..F03` | `D10-C04..C05`, `D10-F04..F05` |
| **D-18** | `src/domain/graph/__tests__/orgAndRelationChartEngine.test.ts` | `D18-C01..C05`, `D18-F01..F04` | `D18-C06..C08`, `D18-F05..F06` |
| **D-21** | `src/domain/legal/__tests__/egovLawParser.test.ts` | `D21-C01..C02`, `D21-F01..F02` | `D21-C03..C05`, `D21-F03..F04` |
| **B-07** | `src/adapters/egov/__tests__/b07EgovLawApiClient.test.ts` | `B07-C01`, `B07-F01` | `B07-C02`, `B07-F02` |
| **D-22** | `src/domain/legal/__tests__/disputeProcedureGuideEngine.test.ts` | `D22-C01..C03`, `D22-F01` | `D22-C04..C06`, `D22-F02..F03` |
| **O-02** | `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts` | `O02-C01..C06`, `O02-F01..F06` | `O02-C07..C09`, `O02-F07..F09` |
| **O-04** | `src/orchestrators/__tests__/aiAndLegalGuidanceOrchestrator.test.ts` | `O04-C01..C04`, `O04-F01..F03` | `O04-C05..C08`, `O04-F04..F06` |

### 2. Requirements & Domain Model（Step 2：仕様解析・ドメインモデル）
- **D-06 (`resolveFocusRoute`)**: 全 10 種 `EntityKind` を `WorkspaceSectionId` × `WorkspaceSubTabId` の閉ユニオンへ完全写像し、`hit.id.trim()` を `entityId` として返却。
- **D-10 (`buildVisualDiffLines`)**: 原文・ハンク一覧・ハンク決定から `CanvasVisualDiffLine` 判別共用体（`context` / `removed` / `added`）を投影。未ソートハンクは内部整列し、削除行を先・追加行を後に出力し未決定ハンクへ `'pending'` を付与。
- **D-18 (`computeChartLayout`)**: `'org-hierarchy'`（親子深さ別トップダウン行配置・`org:${parent}->${child}` エッジ）と `'actor-network'`（円周ネットワーク配置・`relationId` 昇順・3 パターン `periodLabel`・根拠なし破線）を純粋幾何計算で生成し、全ノードを `widthPx >= 760, heightPx >= 320` の整数矩形内に内包。
- **D-21 (`structureTree` / `parseRevisionsJson` / `buildParagraphCitation`)**: JSON/XML の 6 階層タグ（`Part`/`Chapter`/`Section`/`Subsection`/`Division`/`Article`）を文書出現順で再帰抽出。改正履歴は施行日降順（日付なし末尾）・`revisionId` 降順。条項引用はトリム後厳密正規表現（`/^LAW-\d{3,}$/`, `/^[1-9]\d*(?:_[1-9]\d*)*$/`, 正整数項）で `#artN-pM` と `[LAW-NNN#artN-pM]` を生成。
- **B-07 (`fetchLawRevisions`)**: `https://laws.e-gov.go.jp/api/2/law_revisions/${encodeURIComponent(lawId)}` 固定エンドポイント GET、HTTP 404/タイムアウト/障害正規化、`D-21.parseRevisionsJson` 委譲。
- **D-22 (`searchSummaryCourts` / `resolveSummaryCourtSelection`)**: 全国 47 都道府県（JIS 都道府県コード順）網羅プリセット検索＋判別共用体（`'preset'` / `'manual'`）による裁判所名・予納郵券（非負整数 `0` 円有効）・管轄メモ・公式 URL・弁護士法 72 条免責の解決。
- **O-02 (`listTrashItems` / `transitionEntityTrashState`)**: 全 9 主要エンティティ（`evidence`/`document`/`event`/`actor`/`agreement`/`transaction`/`claim`/`deadline`/`law`）の 2 段階安全ゴミ箱ライフサイクル（論理削除→復元または確認承認付完全消去）・冪等性・重複統合ソート・RAM 検索再構築。
- **O-04 (`listCanonicalAiInsightModes` / `fetchEgovLawRevisions` / `runByoAiAnalysis` / `proposeCanvasDiffWithAi`)**: 7 大気づき・検証モードの完全カタログと `systemPromptDirective` バインド、e-Gov 改正履歴のオンライン/オフライン/未実装ポートフォールバック、Canvas マルチターン対話履歴＋指示＋本文の一括仮名化・ビジュアル差分投影・不変履歴追記。

### 3. State Machine & Decision Table（状態遷移と判定表）

#### 3.1 `O-02` 全主要エンティティゴミ箱状態遷移
| 現在状態 | `action` | 確認モーダル | 結果 | 状態変化 |
| :--- | :--- | :---: | :--- | :--- |
| Active (`softDeleted: false`) | `move-to-trash` | 不要 | `ok` + `impactedBacklinkIds` | `softDeleted: true`, `deletedAtIso: now`, RAM 再構築 |
| Trashed (`softDeleted: true`) | `move-to-trash` | 不要 | `ok` + `impactedBacklinkIds`（冪等） | 維持 |
| Trashed (`softDeleted: true`) | `restore-from-trash` | 不要 | `ok` (`impactedBacklinkIds: []`) | `softDeleted: false`, `deletedAtIso: null`, RAM 再構築 |
| Active (`softDeleted: false`) | `restore-from-trash` | 不要 | `ok` (`impactedBacklinkIds: []`, 冪等） | 維持 |
| Active (`softDeleted: false`) | `permanently-delete` | 任意 | `err('INVARIANT_VIOLATION')` | 無改変 |
| Trashed (`softDeleted: true`) | `permanently-delete` | 未承認 | `err('AUTHORIZATION_DENIED')` | 無改変 |
| Trashed (`softDeleted: true`) | `permanently-delete` | 承認済 | `ok` | 物理除去・RAM 再構築 |

#### 3.2 `O-04.fetchEgovLawRevisions` 判定表
| オンライン | `egovApiClient.fetchLawRevisions` | API 結果 | `B-02` キャッシュ | 期待結果 |
| :---: | :---: | :--- | :---: | :--- |
| `false` | 任意 | 呼出 0 回 | あり | `ok({ revisions: cached.revisionHistory ?? [], fromOfflineCache: true })` |
| `false` | 任意 | 呼出 0 回 | なし | `err('NOT_FOUND')` |
| `true` | あり | `ok(revs)` | 任意 | `ok({ revisions: revs, fromOfflineCache: false })` |
| `true` | あり | `EXTERNAL_IO_ERROR`/`TIMEOUT` | あり | `ok({ revisions: cached.revisionHistory ?? [], fromOfflineCache: true })` |
| `true` | あり | `EXTERNAL_IO_ERROR`/`TIMEOUT` | なし | 元エラー伝播 |
| `true` | なし | — | あり | `ok({ revisions: cached.revisionHistory ?? [], fromOfflineCache: true })` |
| `true` | なし | — | なし | `err('INVARIANT_VIOLATION')` |

### 4. Confirmation Test Matrix（Step 3：仕様準拠テストマトリクス）

| Case ID | 対象 | 検証シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D06-C04** | `D-06` | `resolveFocusRoute` を全 10 種 `EntityKind`（`evidence`/`document`/`message`/`event`/`deadline`/`actor`/`claim`/`agreement`/`transaction`/`law`）に対して `it.each` で呼び出し、前後空白付 `id` のトリムも確認する | 全 10 種が IF §3.2 写像表どおりの `{ section, subTab, entityKind, entityId }` を返却 |
| **D06-C05** | `D-06` | `agreement` (`AGR-001`)・`claim` (`CLM-001`)・`deadline` (`DDL-20260501-001`) を含む全 10 種混在インデックスで横断検索・ID 完全一致検索を実行する | 10 種すべて検索ヒットし ID 完全一致が最優先・`matchedExactId: true` |
| **D10-C04** | `D-10` | `buildVisualDiffLines` に原文・複数ハンク（変更・純削除・純追加）・部分決定（`accept`/`reject`/未指定）を渡し、判別共用体の全 3 種別を検証する | `context`（1始まり行番号）・`removed`（先に出力・行番号付）・`added`（後に出力・`baseLineNumber`なし）が欠落なく出力され、未決定ハンクは `decision: 'pending'` |
| **D10-C05** | `D-10` | `buildVisualDiffLines` へ逆順（未ソート）の非重複ハンク配列および空原文＋空ハンクを渡す | 未ソートハンクは `baseStartLine` 昇順で決定論投影、`('', [], [])` は `ok([])` |
| **D18-C06** | `D-18` | `computeChartLayout('org-hierarchy', ...)` で 3 階層組織＋同階層複数ノード（逆順入力）の座標・`depth`・`column`・`org:${parent}->${child}` エッジを検証する | 同階層は `actorId` 昇順、`depth` 0/1/2 ごとに `y` 厳密増加、`widthPx >= 760`/`heightPx >= 320`・全ノード内包 |
| **D18-C07** | `D-18` | `computeChartLayout('actor-network', ...)` で円周ネットワーク配置（`org-hierarchy` と異なる座標系）、根拠あり/なし（`isSubstantiated`/`isDashed`）、および 3 パターン＋省略 `periodLabel`（両端・開始のみ・終了のみ・なし）を検証する | `depth === 0`・`actorId` 昇順配置、`relationId` 昇順エッジ、全 4 期間表記が仕様完全一致 |
| **D18-C08** | `D-18` | `computeChartLayout('org-hierarchy', ...)` に存在しない親 ID・自己親・2 ノード循環を含む入力を渡す | 無限再帰ゼロで孤立/自己親/循環ノードが `depth = 0` 配置され不要レイアウトエッジなし |
| **D21-C03** | `D-21` | `parseLawDataJson` と `parseLawDataXml` に `Part > Chapter > Section > Subsection > Division > Article` 全 6 階層＋`revision_info` を渡し `structureTree` と `revisionHistory` を検証する | JSON/XML 双方で同一 6 階層 `structureTree`・文書出現順・`revisionHistory` 初期要素が抽出される |
| **D21-C04** | `D-21` | `parseRevisionsJson` に複数改正（施行日不同・同日タイ・施行日欠落）および空配列 `revisions: []` を渡す | 施行日降順（日付なし末尾）・同日 `revisionId` 降順、空配列は `ok([])` |
| **D21-C05** | `D-21` | `buildParagraphCitation` に通常条・枝番条（`404_2`）・複数項（`p2`, `p10`）・前後空白付入力を渡す | `{ anchor: '#art404_2-p2', fullCitation: '[LAW-001#art404_2-p2]' }` を決定論返却 |
| **B07-C02** | `B-07` | `fetchLawRevisions` が `https://laws.e-gov.go.jp/api/2/law_revisions/{encoded}` を GET し、`D-21.parseRevisionsJson` 経由でソート済改正履歴を返す | 固定 URL 一致・API キー非送信・施行日降順 `LawRevisionSummary[]` 返却 |
| **D22-C04** | `D-22` | `searchSummaryCourts('')` が全 47 都道府県を JIS 都道府県コード順（北海道→沖縄県）で網羅し、政令指定都市・市区町村名・NFKC 全角クエリ（例：`さっぽろ` / `ＮＡＨＡ` / `新宿` / `横浜` / `福岡`）に一致する | 47 都道府県すべて 1 件以上存在・順序不変・市区町村ヒット |
| **D22-C05** | `D-22` | `resolveSummaryCourtSelection` の `mode: 'preset'`（標準郵券・`postageOverrideYen` 上書き・`0` 円上書き・`jurisdictionMemo` トリム）を検証する | プリセット情報＋上書き値＋公式 URL＋弁護士法 72 条免責を返却 |
| **D22-C06** | `D-22` | `resolveSummaryCourtSelection` の `mode: 'manual'`（自由裁判所名・任意都道府県・`0` 円含む整数郵券・管轄メモ）を検証する | トリム正規化値＋裁判所公式管轄一覧 URL＋弁護士法 72 条免責を返却 |
| **O02-C07** | `O-02` | `listTrashItems` が内部 `evidence` と外部セッションの複数種別（`document`/`event`/`actor`/`agreement`/`transaction`/`claim`/`deadline`/`law`）を `${entityKind}:${entityId}` で重複排除統合し、`backlinkCount` 付・`deletedAtIso` 降順（`null` 末尾）・`entityId` 昇順で返す | 重複時はセッション側優先・決定論ソート・正確な `backlinkCount` |
| **O02-C08** | `O-02` | `transitionEntityTrashState` が全 9 種中 `document`/`event`/`claim`/`deadline`/`law` 等に対して `move-to-trash` → `restore-from-trash` → `move-to-trash` → 承認付 `permanently-delete` の完全ライフサイクルと冪等遷移・RAM 検索再構築を実行する | 各遷移で期待どおりのフック呼出・`impactedBacklinkIds`・冪等成功・検索反映 |
| **O02-C09** | `O-02` | `transitionEntityTrashState` の `entityKind: 'evidence'` が外部フック未提供でも内部証跡に対して単独動作し、`permanently-delete-evidence` 承認でも完全消去できる | 単独ライフサイクル完了・ゴミ箱一覧から除去 |
| **O04-C05** | `O-04` | `listCanonicalAiInsightModes` が仕様 7 大モード①〜⑦を順序 1〜7 で漏れなく返し、すべての `systemPromptDirective` に弁護士法 72 条非弁制約を含む | 長さ 7・`order` 1..7 連番・全 7 モード ID 一致・全件免責文言含有 |
| **O04-C06** | `O-04` | `runByoAiAnalysis` が 7 大 `CanonicalAiInsightMode` 指定時、ライブ AI の `systemPrompt` およびプロファイル未登録時の `maskedPromptForCopy` 双方へ該当 `systemPromptDirective` を組み込む | ライブ送信・フォールバック双方に該当モード指令と非弁制約が含まれ生実名ゼロ |
| **O04-C07** | `O-04` | `fetchEgovLawRevisions` がオンライン取得成功（`fromOfflineCache: false`・`O-05` 進捗報告）、オフライン時キャッシュ返却（`fromOfflineCache: true`）、およびオンライン障害時キャッシュフォールバックを実行する | 3 経路すべて期待どおりの `fromOfflineCache` と `revisions` を返却 |
| **O04-C08** | `O-04` | `proposeCanvasDiffWithAi` に `conversationHistory`（実名含む）と `instruction`（実名含む）を渡し、3 要素一括仮名化・`visualDiffLines`・`residualPiiWarnings`・不変 `updatedConversationHistory`（入力非破壊）を検証する | 送信プロンプトに過去履歴/指示/本文の生実名ゼロ、`visualDiffLines` 正常、元配列不変で 2 ターン追記 |

### 5. Missing Requirements（仮定の明示）
- 仮定なし（Wave 5 Phase 2 再監査で F-01〜F-07 を全解消し、IF 定義書上で全境界・タイブレーク・フォールバックが一意確定済み）。

---

## Stage B（Phase 4: テスト設計）：Falsification（実装の破壊）

### 6. Edge Cases & Failure Scenarios（11 項目チェックリスト監査）
1. **Null / Empty / Blank**: `D-06` 空白 `id`、`D-10` 空原文、`D-18` 空 `actors`、`D-21` 空 `lawEntityId`/空 `articleNum`、`B-07` 空白 `lawId`、`D-22` 空白 `presetName`/`courtName`、`O-02` 空白 `entityId`、`O-04` 空白 `lawId`/`sourceText`/`instruction`/空 `conversationHistory.content`。
2. **Min / Max / Out-of-bounds**: `D-10` 負数/逆転/行数超過ハンク、`D-18` キャンバス最小幅 760・高さ 320 内包違反、`D-21` `paragraphNum: 0 / -1 / 1.5 / NaN`、`D-22` `postageOverrideYen` / `postageHintYen` 境界（`-1`, `1.5`, `NaN`, `Infinity` vs 有効 `0`）。
3. **Format / Charset / Locale**: `D-21` 先頭ゼロ `articleNum: "0415"`・非準拠 `LAW-1`・`LAW-001` 前後空白、`D-22` 全角 NFKC クエリ。
4. **Duplicate / Uniqueness**: `D-10` 重複 `hunkId`（`hunks` 内および `decisions` 内）、`O-02` 内部/外部重複 `${entityKind}:${entityId}` 統合。
5. **Race / Concurrent**: 該当なし（純粋同期計算および単一非同期呼び出し）。
6. **Retry / Timeout / Partial Failure**: `B-07` Abort/Timeout → `TIMEOUT`、HTTP 500 → `EXTERNAL_IO_ERROR`、`O-04` オンライン障害時のキャッシュ不在エラー伝播と `O-05` 失敗通知。
7. **Rollback / Invariant Break**: `O-02` アクティブ項目（`softDeleted: false`）への直接 `permanently-delete` 拒否、`O-04` 入力 `conversationHistory` 配列の非破壊不変性。
8. **External Service Failure**: `B-07` 404 → `NOT_FOUND`、破損 JSON → `UNSUPPORTED_FORMAT`、`O-04` `egovApiClient.fetchLawRevisions` 未実装かつキャッシュ不在 → `INVARIANT_VIOLATION`。
9. **Auth / Soft-Deleted**: `O-02` ロック中 `listTrashItems`/`transitionEntityTrashState` → `AUTHORIZATION_DENIED`、アクティブ事案未選択 → `INVARIANT_VIOLATION`、確認未承認 `permanently-delete` → `AUTHORIZATION_DENIED`、非 `evidence` フック欠落 → `INVARIANT_VIOLATION`。
10. **Large Data**: `D-18` 多数ノード配置でも全ノード矩形がキャンバス境界内包、`D-22` 47 都道府県全件検索の高速決定論動作。
11. **Security Attack Vectors**: `O-04` Canvas 対話履歴中の生実名・電話番号が仮名化/残存 PII 警告をすり抜けて外部 AI へ漏洩しないこと、`B-07` パストラバーサル `../` 注入拒否。

### 7. Falsification Test Matrix（Step 4：破壊的テストマトリクス）

| Case ID | 対象 | チェック項目 | 破壊シナリオ | 期待結果 |
| :--- | :---: | :---: | :--- | :--- |
| **D06-F05** | `D-06` | #1/#3 | `resolveFocusRoute` へ空文字 `id`・空白のみ `id`・未知 `entityKind`（`'unknown'`）を渡す | 全件 `INVALID_INPUT` |
| **D10-F04** | `D-10` | #2/#4 | `buildVisualDiffLines` へ範囲重複ハンク・負数開始・逆転範囲・行数超過・`hunks` 内重複 `hunkId` を渡す | 全件 `INVALID_INPUT` |
| **D10-F05** | `D-10` | #4 | `buildVisualDiffLines` と `applyHunkDecisions` へ `decisions` 内重複 `hunkId` および未知 `hunkId` を渡す | 全件 `INVALID_INPUT` |
| **D18-F05** | `D-18` | #1/#3/#4 | `computeChartLayout` へ空 `actors`・重複 `actorId`・空白 `displayName`・自己関係線・未知 `mode` を渡す | 全件 `INVALID_INPUT` |
| **D18-F06** | `D-18` | #1/#2 | `computeChartLayout` で存在しない端点を持つ関係線がエッジに混入せず、全ノード矩形が `0 <= x`, `x + width <= widthPx`, `0 <= y`, `y + height <= heightPx` を厳守することを多ノード（12 ノード）で検証 | 不正端点エッジ 0 件・全ノード境界内包 |
| **D21-F03** | `D-21` | #1/#3 | `parseRevisionsJson` へ非オブジェクト・`revisions` 非配列・`law_revision_id` 欠落または空白要素を渡す | 全件 `UNSUPPORTED_FORMAT` |
| **D21-F04** | `D-21` | #1/#2/#3 | `buildParagraphCitation` へ不正 `lawEntityId`（`'LAW-1'`, `'E-001'`, `''`）・不正 `articleNum`（`'0'`, `'0415'`, `'415_'`, `'415a'`, `''`）・不正 `paragraphNum`（`0`, `-1`, `1.5`, `NaN`）を `it.each` で渡す | 全件 `INVALID_INPUT` |
| **B07-F02** | `B-07` | #1/#6/#8/#11 | `fetchLawRevisions` へ空白 `lawId`・`../evil`（通信 0 回）、HTTP 404、HTTP 503、Abort タイムアウト、破損 JSON 200 を渡す | `INVALID_INPUT`（fetch 0 回）/ `NOT_FOUND` / `EXTERNAL_IO_ERROR` / `TIMEOUT` / `UNSUPPORTED_FORMAT` |
| **D22-F02** | `D-22` | #1/#2 | `resolveSummaryCourtSelection` (`mode: 'preset'`) へ空白 `presetName`・未存在プリセット・不正 `postageOverrideYen`（`-1`, `1.5`, `NaN`, `Infinity`）を渡す | 未存在は `NOT_FOUND`、その他すべて `INVALID_INPUT` |
| **D22-F03** | `D-22` | #1/#2/#3 | `resolveSummaryCourtSelection` (`mode: 'manual'` および未知 `mode`) へ空白 `courtName`・不正 `postageHintYen`（`-100`, `10.5`, `NaN`）・未知 `mode` を渡す | 全件 `INVALID_INPUT` |
| **O02-F07** | `O-02` | #9 | `listTrashItems` および `transitionEntityTrashState` を金庫ロック中・アクティブ事案未選択時に呼び出す | ロック中は `AUTHORIZATION_DENIED`、事案未選択は `INVARIANT_VIOLATION` |
| **O02-F08** | `O-02` | #1/#3/#9 | `transitionEntityTrashState` へ未知 `entityKind`・空白 `entityId`・未知 `action`・非 `evidence` でセッションフック欠落・未存在 `entityId` を渡す | 不正引数は `INVALID_INPUT`、フック欠落は `INVARIANT_VIOLATION`、不在は `NOT_FOUND` |
| **O02-F09** | `O-02` | #7/#9 | `transitionEntityTrashState` でアクティブ項目（`softDeleted: false`）へ直接 `'permanently-delete'`、またはゴミ箱項目へ確認未承認で `'permanently-delete'` を試行する | アクティブは `INVARIANT_VIOLATION`、未承認は `AUTHORIZATION_DENIED`（物理削除フック呼出 0 回） |
| **O04-F04** | `O-04` | #1/#8 | `fetchEgovLawRevisions` へ空白 `lawId`、オフライン＋キャッシュ不在、オンライン＋`fetchLawRevisions` 未実装＋キャッシュ不在を渡す | `INVALID_INPUT` / `NOT_FOUND` / `INVARIANT_VIOLATION` |
| **O04-F05** | `O-04` | #1/#3 | `runByoAiAnalysis` へ空白 `sourceText`・未知 `taskKind` を渡し、`proposeCanvasDiffWithAi` へ空白 `instruction`・不正 `conversationHistory`（不正 `role`・空白 `content`・空白 `createdAtIso`）を渡す | 全件 `INVALID_INPUT`（`B-08` 呼出 0 回） |
| **O04-F06** | `O-04` | #7/#11 | `proposeCanvasDiffWithAi` の `conversationHistory` 内に含まれる実名・電話番号（`090-1234-5678`）について、送信プロンプトへ生実名が残存せず `residualPiiWarnings` に電話番号警告が必ず含まれ、かつ外部 AI 未承認時は `B-08` 呼出 0 回で遮断されることを検証 | 生実名送信ゼロ・電話番号 PII 警告検知・未承認時 `AUTHORIZATION_DENIED` |

### 8. Risk Assessment（Mutation Testing 観点の自己レビュー）
- **境界変異（`0` vs `1` / `>=` vs `>`）**: `D-22` の `0` 円有効 vs `-1` 拒否、`D-21` の `paragraphNum: 1` vs `0` および `articleNum: "0415"` vs `"415"`、`D-18` の `widthPx >= 760`/`heightPx >= 320` 境界を明示アサートで殺傷する。
- **条件削除変異（サイレントスキップ）**: `O-02` の `softDeleted === true` 確認削除（`O02-F09`）、`O-04` の履歴仮名化漏れ（`O04-C08`/`O04-F06`）、`D-10` の `removedLines` 出力欠落（`D10-C04`）を、具体的な値一致とスパイ呼出回数 `0` 回検証で確実に検出する。
- **外部コンテキスト境界遵守**: 下位部品（`D-06`, `D-10`, `D-18`, `D-21`, `D-22`, `B-07`）には認証・確認承認・オフライン判断を混ぜず、すべて `O-02`/`O-04` 側テストで検証している。
