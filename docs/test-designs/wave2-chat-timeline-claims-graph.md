# Wave 2 詳細テスト設計書（7 大チャット接続・時系列・主張 `CLM-`・人物ドシエ）

> **フェーズ**: Phase 4（テスト設計 — テストコード・実装コード編集禁止）
> **対象要件**: `REQ-029`, `REQ-045`, `REQ-049`, `REQ-050`, `REQ-052`, `REQ-055`, `REQ-056`
> **確定 SSOT（Phase 2 再監査 10 / 10 Pass）**:
> - [`docs/interfaces/D11-multi-chat-diff-engine.md`](../interfaces/D11-multi-chat-diff-engine.md)
> - [`docs/interfaces/D14-multi-scale-timeline-engine.md`](../interfaces/D14-multi-scale-timeline-engine.md)
> - [`docs/interfaces/D17-fact-evidence-graph-engine.md`](../interfaces/D17-fact-evidence-graph-engine.md)
> - [`docs/interfaces/D18-org-and-relation-chart-engine.md`](../interfaces/D18-org-and-relation-chart-engine.md)
> - [`docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md`](../interfaces/O07-case-analysis-and-ledger-orchestrator.md)

---

## Stage A（Confirmation 担当ペルソナ）：コンテキスト分析・仕様モデル化・仕様準拠マトリクス

### 1. Step 1：既存テストコンテキスト分析
- **フレームワーク・規約**: Vitest (`vitest run`), AAA パターン、`[Confirmation]` / `[Falsification #N]` プレフィックス、1 テスト 1 責務、`it.each` による境界値網羅。
- **既存テスト資産の確認**:
  - `src/domain/chat/__tests__/multiChatDiffEngine.test.ts` (`D-11`): 全 7 媒体（`line`/`sms`/`google-chat`/`slack`/`discord`/`email`/`generic-csv`）、TZ 正規化、同一秒連投保護、`tamperedCandidates`/`deletedCandidates`/`aliasSuggestions`、BOM・複数行継続まで既存テストで網羅済。
  - `src/domain/timeline/__tests__/multiScaleTimelineEngine.test.ts` (`D-14`): 既存 `D14-C01..C04`, `D14-F01..F03` が稼働。`entityKind: 'relation'`、前後アンカー拘束（過去日付後発追加・逆転・自己アンカー）、および `projectUnifiedTimelineWithRanges` が未カバー。
  - `src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts` (`D-17`): 既存 `D17-C01..C03`, `D17-F01..F02` が稼働。`validateClaimRecord` および `summarizeClaimsAndAdmissions` が未カバー。
  - `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts` (`O-07`): 既存 `O07-C01..C03`, `O07-F01..F02` が稼働。
    - **重要発見（既存 Fixture 整合）**: `O07-C01` の Fixture は `events` 2 件（`EVT-001`, `EVT-002`）に加えて `deadlines` 1 件（`DL-001`: `2026-04-05`）を初期保持している。旧実装が `events` のみ投影していたため `toHaveLength(3)` となっていたが、Phase 2 確定 SSOT（全 6 種統合年表）に従い `DL-001` が含まれるため、Phase 5（Red）で `O07-C01` の期待件数を `4`（`EVT-001`, 挿入 `unknown`, `EVT-002`, `DL-001`）へ SSOT 整合させる。

### 2. Step 2：仕様解析・状態遷移・仮定明示
- **D-14 アンカー配置優先順位（決定論的 5 段階判定表）**:

| 条件 | 配置位置 | `estimatedRange`（`projectUnifiedTimelineWithRanges`） |
| :--- | :--- | :--- |
| `anchorPrevId === id` または `anchorNextId === id` | エラー（`INVALID_INPUT`） | — |
| 前後アンカー双方存在 ＆ `prevIdx < nextIdx` | `(prevIdx + 1 .. nextIdx)` 内で `(lexoRank, id)` 昇順 | 配置後の直近前後既知項目から算出 |
| 前後アンカー双方存在 ＆ `prevIdx >= nextIdx`（逆転） | 無効対を無視し純粋 `lexoRank` 比較フォールバック | 配置後の直近前後既知項目から算出 |
| `anchorPrevId` のみ存在 | `prevIdx` 直後（連続 `unknown` 間で `(lexoRank, id)` 昇順） | 配置後の直近前後既知項目から算出 |
| `anchorNextId` のみ存在 | `nextIdx` 直前（連続 `unknown` 間で `(lexoRank, id)` 昇順） | 配置後の直近前後既知項目から算出 |
| 上記以外（未指定または欠損） | 先頭から `unknown.lexoRank < candidate.lexoRank` 位置（なければ末尾） | 配置後の直近前後既知項目から算出 |

- **D-17 客観裏付け判定表（`unbackedClaimIds`）**:
  - 客観参照（`linkedRefs`）: `/^(?:E|MSG|TX|AGR|LAW)-\d+(?:-\d+)?(?:[#@][^\s]+)?$/` に一致する要素が 1 件以上あれば裏付けあり。
  - 非客観参照のみ（`DOC-`, `EVT-`, `ACT-`, `CLM-` のみ）: グラフ上に客観ノード（`evidence`/`message`/`transaction`/`agreement`/`law`）との直接または `event` 経由の接続がなければ `unbackedClaimIds` へ必ず抽出。
- **O-07 `REL` 期間 4 パターン投影表**:
  1. `validFromYmd` ＆ `validToYmd` あり → `occurredAt: validFromYmd`, タイトルに `(${validFromYmd}〜${validToYmd})` 付記。
  2. `validFromYmd` のみ → `occurredAt: validFromYmd`, タイトルに `(${validFromYmd}〜)` 付記。
  3. `validToYmd` のみ → `occurredAt: validToYmd`, タイトルに `(〜${validToYmd})` 付記。
  4. 両方なし → 時系列投影から除外。
- **明示した仮定**:
  - 既存 `O-07` テストとの後方互換のため、`CaseAnalysisStateSnapshot` の新設フィールド（`claims?`, `messages?`, `actorLinkedEntities?`）が未指定の場合は空配列 `[]` として扱う。
  - `O-07.upsertClaim` での暗号化チャンク永続化は `recordType: 'claims'` / `chunkId: 'claims'` として CK 暗号化委譲する。

### 3. Step 3：Confirmation テストマトリクス（仕様準拠）

| Case ID | 対象部品 | 検証シナリオ（正常系・全組合せ・状態遷移） | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D14-C05** | `D-14` | `projectUnifiedTimeline` / `projectUnifiedTimelineWithRanges` に `EVT`/`MSG`（秒精度）/`AGR`/`TX`/`DDL`/`REL`（`entityKind: 'relation'`）を混在入力する | 全 6 種を受理し、秒精度を丸めず決定論的時系列順で返却、既知日時の `estimatedRange` はすべて `null` |
| **D14-C06** | `D-14` | A(`2026-04-01`, rank=`m`)・B(`2026-04-10`, rank=`s`) 間に `unknown` U1(`p`), U2(`q`) を `anchorPrevId: A, anchorNextId: B` で配置した状態で、過去日付 C(`2026-03-01`, rank=`v`) を後発追加して `projectUnifiedTimelineWithRanges` を呼ぶ | 順序が `[C, A, U1, U2, B]` となり、U1/U2 双方に `earliestBound: '2026-04-01'`, `latestBound: '2026-04-10'` が付与される |
| **D14-C07** | `D-14` | 片側アンカーのみ（`anchorPrevId` のみ指定 / `anchorNextId` のみ指定）の `unknown` 項目を `projectUnifiedTimelineWithRanges` へ渡す | `anchorPrevId` のみは直後配置（`〜以降`）、`anchorNextId` のみは直前配置（`〜以前`）となる |
| **D17-C04** | `D-17` | `validateClaimRecord` に有効な `CLM-001`（`self-claim`/`opponent-allegation`、4 種 `ClaimAdmissionStatus`、実在 `referenceDateYmd` と `null`、前後空白・重複含む `linkedRefs`）を渡す | `ok: true`・全文字列トリム済・`linkedRefs` 初出順重複除去済の正規化 `ClaimRecord` を返却 |
| **D17-C05** | `D-17` | `summarizeClaimsAndAdmissions` に有効主張群（直接 `linkedRefs` サブアンカー `E-001#p3`/`LAW-001#art404-p1` 裏付け、グラフ `event` 経由裏付け、未裏付け、`denied`/`unknown` 争点）および `softDeleted: true` 主張を渡す | `softDeleted` 除外・全件数一致・`unbackedClaimIds`/`disputedClaimIds` が `claimId` 昇順で完全一致 |
| **O07-C01** | `O-07` | （SSOT 整合更新）`upsertEventWithAudit`・`insertUnknownDateEvent` 後の `buildUnifiedTimeline('case-1')` | `EVT-001`, 挿入 `unknown`, `EVT-002`, `DL-001` の 4 件を返却（`timeline[1]` が `unknown`） |
| **O07-C04** | `O-07` | `events`/`messages`(秒精度)/`agreements`/`scheduledTransactions`/`actualTransactions`/`deadlines`/`relations`(4 パターン) を持つ事案で `buildUnifiedTimeline` ＆ `buildUnifiedTimelineWithRanges` を呼ぶ | `EVT`/`MSG`(秒精度保持)/`AGR`/`TX`(予定＆実績双方)/`DDL`/`REL`(期間あり 3 件、期間なし 1 件除外) 全 6 種が投影され、`unknown` に推定レンジが付与される |
| **O07-C05** | `O-07` | 過去日付 `EVT-LATE-ADDED`(`2026-01-05`, rank=`z`) を `EVT-LATER`(`2026-02-01`, rank=`a`) より後に登録した非単調ランク状態で `insertUnknownDateEvent(prev: EVT-LATE-ADDED, next: EVT-LATER)` を実行し、さらに過去日付 `EVT-EARLIEST`(`2025-12-01`, rank=`zz`) を追加後に `buildUnifiedTimelineWithRanges` を呼ぶ | 非単調ランクでも `INVALID_INPUT` にならず成功し、順序 `[EVT-EARLIEST, EVT-LATE-ADDED, unknown, EVT-LATER]` および推定レンジ `2026-01-05 〜 2026-02-01` を維持 |
| **O07-C06** | `O-07` | `upsertClaim` で新規主張を作成（`CLM-` 自動採番・グラフノード追加・CK 暗号化保存）、続いて既存検証フラグ付主張を更新し、`evaluateClaimsAndAdmissions` を呼ぶ | 新規 `CLM-002` 採番・更新時 `verificationFlags` 保持・`label` 同期・`persistEncryptedChunk` 呼出・正確な `ClaimPleadingSummary` 返却 |
| **O07-C07** | `O-07` | `buildActorDossier('case-1', 'ACT-001')` に `events`/`messages`/`claims` と `actorLinkedEntities`(`evidence`/`document`/`agreement`/`transaction`) を設定して呼ぶ | `event`/`message`/`evidence`/`agreement`/`transaction`/`document`/`claim` 全種別の重複除去済 ID と正確な `linkedCounts` および関連 `relations` を返却 |

---

## Stage B（Falsification 担当ペルソナ）：エッジケース 11 項目監査・破壊的マトリクス・Mutation 自己レビュー

### 4. Step 4：Falsification テストマトリクス（実装破壊）

> ※ IF 定義書 §3.1 外部コンテキスト（仮名表示適用済文字列の事前変換・UI フィルタ選択）は下位 `D-14`/`D-17` の責務外として除外し、金庫ロック等のオーケストレータ外部ガードは `O-07` で検証する。

| Case ID | 対象部品 | チェックリスト番号 | 破壊的検証シナリオ（異常系・境界値・攻撃ベクトル） | 期待結果 |
| :--- | :---: | :---: | :--- | :--- |
| **D14-F04** | `D-14` | `#1/#4/#7` | `projectUnifiedTimeline` / `projectUnifiedTimelineWithRanges` に自己アンカー（`anchorPrevId === id` または `anchorNextId === id`）または空白 `lexoRank` を渡す | `ok: false`, `error.code === 'INVALID_INPUT'` |
| **D14-F05** | `D-14` | `#2/#7` | 日時編集等で `anchorPrevId` の位置が `anchorNextId` より後へ逆転した項目（`prevIdx >= nextIdx`）を `projectUnifiedTimelineWithRanges` へ渡す | 例外・エラーにせず純粋 `lexoRank` 比較へフォールバックし、最終隣接既知項目から妥当な `estimatedRange` を算出 |
| **D14-F06** | `D-14` | `#1/#9` | 削除済等で配列内に存在しない `anchorPrevId` / `anchorNextId` を指定した `unknown` 項目を `projectUnifiedTimelineWithRanges` へ渡す | エラーにせず純粋 `lexoRank` フォールバック配置し、推定レンジを算出 |
| **D17-F03** | `D-17` | `#1/#2/#3` | `validateClaimRecord` へ非準拠 ID（`CLAIM-1`/`CLM-1`/`E-001`/空文字）、空白 `title`/`statement`、不正 `side`/`admissionStatus`、不正暦日 `referenceDateYmd`（`2026-02-30`/`2026/04/01`/空文字）、不正 ISO、`updatedAtIso < createdAtIso`、空白混入 `linkedRefs` を `it.each` で投入 | 全ケース `ok: false`, `error.code === 'INVALID_INPUT'` |
| **D17-F04** | `D-17` | `#4/#9/#11` | `summarizeClaimsAndAdmissions` で ① `DOC-001`・`EVT-20260401-0001`・`ACT-001` のみを `linkedRefs` に持つ主張（作成文書は客観証跡ではない）、② 重複有効 `claimId`、③ 無効 `claimId`（`CLAIM-1`）混入（有効 vs `softDeleted: true`）を投入 | ① `unbackedClaimIds` に必ず含まれる、② `DUPLICATE_ENTITY`、③ 有効時は `INVALID_INPUT`・`softDeleted: true` は無視 |
| **O07-F03** | `O-07` | `#1/#3/#9` | `upsertClaim` に ① 金庫ロック中、② 存在しない `caseId`、③ 未存在 `claimId` 更新、④ `softDeleted: true` の `claimId` 更新、⑤ 不正 `referenceDateYmd`（`2026-02-30`）を投入 | ① `AUTHORIZATION_DENIED`、②③④ `NOT_FOUND`、⑤ `INVALID_INPUT`。いずれも `persistEncryptedChunk` 呼出 0 回かつスナップショット無改変 |
| **O07-F04** | `O-07` | `#4/#9` | `buildActorDossier` に ① 金庫ロック中、② 未存在 `caseId`、③ 未存在 `actorId` を投入、さらに重複 ID を含む `actorLinkedEntities` の重複排除を確認 | ① `AUTHORIZATION_DENIED`、②③ `NOT_FOUND`、重複 ID は 1 件へ正規化 |

### 5. 見落としやすいエッジケース 11 項目チェックリスト監査（Wave 2 対象分）
- [x] **#1 Null / Empty / Blank**: `D14-F04/F06`, `D17-F03`, `O07-F03`（空 `title`/`statement`/`referenceDateYmd: ""`/空白 `linkedRefs`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `D14-F05`, `D17-F03`（`CLM-1` 桁不足・`2026-02-30` 暦日境界）
- [x] **#3 フォーマット / 文字コード / TZ / ロケール**: `D11-C01/F02`（既存 7 媒体＋BOM＋TZ）、`D17-F03`（ISO 順序逆転・スラッシュ日付拒否）
- [x] **#4 重複データ / 一意性制約**: `D17-C04/F04`（`linkedRefs` 重複除去・重複 `claimId` 拒否）、`O07-F04`（ドシエ重複 ID 除去）
- [x] **#5 競合状態 / 順序変動**: `D14-C06`, `O07-C05`（過去日付イベント後発追加時の非単調 `lexoRank` 競合）
- [x] **#6 部分失敗**: `O07-F03`（検証失敗時に永続化・状態更新を行わない原子性）
- [x] **#7 整合性破綻**: `D14-F04/F05`（自己アンカー拒否・逆転アンカー安全フォールバック）、`O07-C06`（`verificationFlags` 消失防止）
- [x] **#8 外部サービス障害**: 既存 `O-07` / `O-03` テストで網羅済（本 Wave 新規永続化は `persistCaseStateChunk` 共通経路を使用）
- [x] **#9 権限エラー / 論理削除**: `D17-C05/F04`, `O07-F03/F04`（ロック中遮断・`softDeleted` 除外および更新拒否）
- [x] **#10 大容量**: `D-14` 複数連続挿入（既存 `D14-C02` 20 回連続＋同一スロット複数 `unknown` `D14-C06`）
- [x] **#11 セキュリティ / 証跡不変条件**: `D17-F04`（作成文書 `DOC-` を客観裏付けと誤認する偽装防止）、`O07-C06`（`CLM-` の CK 暗号化永続化）

### 6. Mutation Testing 観点の自己レビュー
- **条件反転変異**: `D-14` の `prevIdx < nextIdx` を `<=` へ反転する変異は `D14-F05` で殺傷。`D-17` の `Date.parse(updatedAtIso) < Date.parse(createdAtIso)` を `<=` へ反転する変異は同一時刻 `createdAtIso === updatedAtIso` の正常系 `D17-C04` で殺傷。
- **正規表現緩和変異**: `D-17` の `/^CLM-\d{3,}$/` を `/^CLM/` や `/^CLAIM/` へ緩和する変異は `D17-F03`（`CLAIM-1`, `CLM-1`）で殺傷。客観参照正規表現へ `DOC` を誤混入する変異は `D17-F04` で殺傷。
- **副作用・保持削除変異**: `O-07.upsertClaim` で既存 `verificationFlags` を空配列で上書きする変異は `O07-C06` で殺傷。`O-07.buildUnifiedTimeline` で `MSG` を `slice(0, 16)` 分丸めする変異および `scheduledTransactions` を除外する変異は `O07-C04` で殺傷。
