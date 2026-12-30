# Phase 3 テスト設計書 — Batch 3：金銭台帳・遅延損害金・時系列・監査履歴・期限・グラフ・仮名漏洩ガード

> **マスター設計書**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) / **規範**: [`TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md)
> **対象部品（9部品）**: `D-12`, `D-13`, `D-14`, `D-15`, `D-16`, `D-17`, `D-18`, `D-19`, `D-20`

---

## D-12: `ContractPaymentLedgerEngine`
- **SSOT**: [`docs/interfaces/D12-contract-payment-ledger-engine.md`](../interfaces/D12-contract-payment-ledger-engine.md)
- **目標テストファイル**: `src/domain/finance/__tests__/contractPaymentLedgerEngine.test.ts`
- **Step 2**: すべて整数円。月末クランプ（例：31 日約定 → 2 月は 28 日／うるう年は 29 日、4 月は 30 日）。通帳検算（前期残高 ± 入出金 ＝ 現在残高）。M:N 充当突合（合計充当 ≦ 予定額かつ ≦ 実績額）。
- **§3.1 対象外**: 対象契約の選択、OCR/CSV 読込。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D12-C01` | `expandPaymentSchedule` | 2024-01-31 開始（うるう年）・31 日約定・4 回分割・整数円 | `2024-01-31`, `2024-02-29`, `2024-03-31`, `2024-04-30` へ正確に月末クランプ展開 |
| `D12-C02` | `auditPassbookBalances` | 整合する連続 5 行の通帳明細、および 3 行目で 1 円ズレのある明細 | 整合時は `balanced: true`、ズレ時は 3 行目の `expectedYen` / `actualYen` / 差額を正確に報告 |
| `D12-C03` | `reconcileMn` | 1 予定に対し 2 分割払、および 2 予定を 1 括振込（M:N）＋一部未払 | 各予定行の `paidYen`・`remainingYen`・`status`（`paid`/`partial`/`unpaid`）を整数円で正確算出 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ（`it.each`） | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D12-F01` | `#2 非整数/負数` | 金額 `-1`, `100.5`, `NaN`, `Infinity`、`monthlyDueDay = 0, 32`、`installmentCount = 0` | `INVALID_INPUT` |
| `D12-F02` | `#3 暦日` | 不正日付 `2026-02-30`, `2026-13-01` | `INVALID_INPUT` |
| `D12-F03` | `#7 過剰充当` | 存在しない `scheduledTxId` / `actualTxId`、予定額超過充当、実績額超過充当 | `INVARIANT_VIOLATION` |
- **Mutation 監査**: 2 月月末クランプで常に 28 日固定にするバグを `D12-C01`（2024 年うるう年 2/29）で確実に殺す。

---

## D-13: `StatutoryClaimCalculator`
- **SSOT**: [`docs/interfaces/D13-statutory-claim-calculator.md`](../interfaces/D13-statutory-claim-calculator.md)
- **目標テストファイル**: `src/domain/finance/__tests__/statutoryClaimCalculator.test.ts`
- **Step 2**: 厳密整数円・1 円未満切捨て（`BigInt` または安全整数演算）。少額訴訟 60 万円上限判定、民訴費用法別表準拠の印紙代算出。
- **§3.1 対象外**: 計算基準日の選択（呼び出し元注入）、利率選択。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D13-C01` | `calculateDelayDamages` | 元本 300,000 円・年 3%(300bps)・365 日 (`fixed-365`) およびうるう年跨ぎ (`actual-year-days`) | 厳密整数円（1 円未満切捨て）・日数整合 |
| `D13-C02` | `evaluateSmallClaimsCap` | `599,999` / `600,000` / `600,001` / `1,400,000` / `1,400,001` 円（`it.each`） | 60 万円以下は少額訴訟可、60 万円超は一部請求/通常訴訟案内を返却 |
| `D13-C03` | `calculateCourtStampFee` | 10 万円・50 万円・60 万円・100 万円・140 万円（`it.each`） | 民訴費用法別表の 10 万円刻み階段表に完全一致（1,000 / 5,000 / 6,000 / 10,000 / 12,000 円等） |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D13-F01` | `#2 境界/負数` | 元本 `-1` / `0.5`、`annualRateBps = -1` / 異常高利率、訴額 `0` / `-100` | `INVALID_INPUT` |
| `D13-F02` | `#2/#3 日付逆転` | 起算日 > 基準日、不正暦日 `2025-02-29` | 遅延日数 0（または `INVALID_INPUT`、IF 契約厳守）、不正暦日は `INVALID_INPUT` |
| `D13-F03` | `#10 大金額精度` | 1 億円規模の遅延損害金計算 | 浮動小数誤差ゼロ（整数演算で厳密一致） |

---

## D-14: `MultiScaleTimelineEngine`
- **SSOT**: [`docs/interfaces/D14-multi-scale-timeline-engine.md`](../interfaces/D14-multi-scale-timeline-engine.md)
- **目標テストファイル**: `src/domain/timeline/__tests__/multiScaleTimelineEngine.test.ts`
- **Step 2**: 6 段階精度（`second`/`minute`/`day`/`month`/`year`/`unknown`）＋ LexoRank 単調順序キー＋異粒度経過期間の誠実な最小〜最大レンジ表記。
- **§3.1 対象外**: `Date.now()` 取得、ビュー表示フィルタ。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D14-C01` | `projectUnifiedTimeline` | 6 段階精度混在＋`unknown`（`lexoRank` 付）イベント配列 | 決定論的時系列順序へ整列（`occurredAt` と `recordedAtIso` を分離保持） |
| `D14-C02` | `generateMidpointLexoRank` | `(null, null)`, `('a', null)`, `(null, 'm')`, `('a', 'b')`, `('aa', 'ab')`（隣接連続挿入 20 回） | 常に `prev < mid < next` の厳密狭義単調文字列を生成 |
| `D14-C03` | `computeEstimatedRangeForUnknown` | 前後既知イベントあり／片側のみ／両側なし | 推定期間レンジを正確に算出 |
| `D14-C04` | `formatAdaptiveElapsedDuration` | 30 秒差・2 時間差・10 日差・3 年差・12 年差・異粒度（`year` と `day`）（`it.each`） | 秒〜10 年以上の適応単位および異粒度時の最小〜最大レンジ表記を返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D14-F01` | `#1/#3` | `precision: 'day'` なのに `occurredAt: null`、空 `recordedAtIso`、不正日時形式 | `INVALID_INPUT` |
| `D14-F02` | `#2 順序逆転` | `generateMidpointLexoRank('m', 'a')` または `('a', 'a')` | `INVALID_INPUT` |
| `D14-F03` | `#2 未知粒度経過` | `formatAdaptiveElapsedDuration` に `precision: 'unknown'` を渡す／日時逆転 | 誠実な不明表記または `INVALID_INPUT`（例外送出なし） |

---

## D-15: `ImmutableAuditTrailEngine`
- **SSOT**: [`docs/interfaces/D15-immutable-audit-trail-engine.md`](../interfaces/D15-immutable-audit-trail-engine.md)
- **目標テストファイル**: `src/domain/timeline/__tests__/immutableAuditTrailEngine.test.ts`
- **Step 2**: ハッシュ連鎖型追記専用履歴（`revision = 1, 2, 3...`、`prevEntryHashSha256` 結合）。
- **§3.1 対象外**: 編集確定タイミング、注入時刻の取得。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D15-C01` | `createInitialEntry` / `appendAuditEntry` | 初回作成 → `append-note` → `edit-fact`（理由付） | `revision` 単調増加、元配列非破壊、`diffs` に変更フィールドのみ記録、`prevEntryHashSha256` 連鎖 |
| `D15-C02` | `verifyTrailIntegrity` / `formatSummaryForBrief` | 正常な 3 版履歴 | `valid: true, brokenAtRevision: null` および経緯書用変更履歴サマリ生成 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D15-F01` | `#1 空白・無変更` | `edit-fact` で `reason: "   "`、`beforeFields` と `afterFields` の差分ゼロ、不正 ISO 時刻 | `INVALID_INPUT` |
| `D15-F02` | `#7/#11 改ざん・逆転` | 既存履歴の中間エントリ `diffs` を 1 文字改変、`revision` 欠番、`editedAtIso < prev.editedAtIso` | `verifyTrailIntegrity` で `valid: false, brokenAtRevision: 2` / `appendAuditEntry` で `INVARIANT_VIOLATION` |

---

## D-16: `LegalDeadlineEngine`
- **SSOT**: [`docs/interfaces/D16-legal-deadline-engine.md`](../interfaces/D16-legal-deadline-engine.md)
- **目標テストファイル**: `src/domain/timeline/__tests__/legalDeadlineEngine.test.ts`
- **Step 2**: 基準日 `asOfDateYmd` からの残日数整数計算と 5 段階緊急度（`overdue` < 0 / `critical-7d` 0..7 / `warning-30d` 8..30 / `upcoming-90d` 31..90 / `normal` > 90）。
- **§3.1 対象外**: 現在日時の取得（注入必須）、通知送信。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D16-C01` | `evaluateDeadlines` | 残日数 `-1, 0, 7, 8, 30, 31, 90, 91` 日（`it.each`） | 5 段階 `DeadlineUrgency` へ境界誤差なく分類、免責フラグ同梱 |
| `D16-C02` | `computeDueDateByYears` | `2024-02-29` 起算 × 5 年（消滅時効） | `2029-02-28`（非うるう年クランプ）を正確に算出 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D16-F01` | `#2/#3` | 不正暦日 `2026-02-30`、`years = 0, -1, 1.5` | `INVALID_INPUT` |

---

## D-17: `FactEvidenceGraphEngine`
- **SSOT**: [`docs/interfaces/D17-fact-evidence-graph-engine.md`](../interfaces/D17-fact-evidence-graph-engine.md)
- **目標テストファイル**: `src/domain/graph/__tests__/factEvidenceGraphEngine.test.ts`
- **Step 2**: 有向グラフ整合（存在ノード検証・自己ループ禁止・重複エッジ禁止）および孤立主張（`claim` ノードで `supports` 入エッジ 0 件）監査。
- **§3.1 対象外**: レイアウト座標計算、SVG 描画。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D17-C01` | `validateAndAddEdge` | 正常な `supports` / `contradicts` / `money-flow` / `legal-basis` / `involves` エッジ | 元配列非破壊でエッジ追加 |
| `D17-C02` | `auditFactGraph` | 裏付けあり主張 `CLM-001` と裏付けなし主張 `CLM-002`、矛盾エッジあり | `orphanClaimIds: ['CLM-002']`、矛盾エッジ数正確に算出 |
| `D17-C03` | `attachVerificationFlag` | 既存ノードへ `severity: 'warning'` フラグ付与 | 対象ノードのみ更新した新配列返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D17-F01` | `#1/#7` | 自己ループ（`fromId === toId`）、空フラグ文言 | `INVALID_INPUT` |
| `D17-F02` | `#4/#7` | 存在しないノード ID 参照、同一 `(fromId, toId, kind)` 重複エッジ | `NOT_FOUND` / `DUPLICATE_ENTITY` |

---

## D-18: `OrgAndRelationChartEngine`
- **SSOT**: [`docs/interfaces/D18-org-and-relation-chart-engine.md`](../interfaces/D18-org-and-relation-chart-engine.md)
- **目標テストファイル**: `src/domain/graph/__tests__/orgAndRelationChartEngine.test.ts`
- **Step 2**: 階層型組織図（DAG 検証・循環親子検知）と人物相関図（根拠 ID 欠落「要裏付け」警告・期間逆転検知）、Mermaid 構文安全エスケープ。
- **§3.1 対象外**: SVG/PNG 描画、仮名辞書の管理。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D18-C01` | `auditOrgAndRelations` | 正常な 3 階層組織＋根拠 `E-001` 付関係線 | 循環なし・要裏付け 0 件 |
| `D18-C02` | `generateChartExports` | `org-hierarchy` および `actor-network` モード | 決定論的 Mermaid コードと関係一覧表行を生成 |
| `D18-C03` | `aggregateActorDossier` | 既存 `ACT-001`＋関連エンティティ ID マップ | 該当人物の所属・関係線・関連全種別 ID を集約返却 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D18-F01` | `#7 循環・根拠欠落` | 親子循環（A→B→C→A）、自己親（A→A）、根拠 ID 空配列の関係線、期間逆転（`from > to`） | `auditOrgAndRelations` が循環 ID・要裏付け関係 ID・期間不整合を漏れなく検出 |
| `D18-F02` | `#11 Mermaid注入` | `displayName` に `"`, `]`, `;`, `-->`, `<script>` を含む人物名 | Mermaid 構文破壊・HTML 注入を安全エスケープ |
| `D18-F03` | `#1/#7` | 空 `displayName`、自己関係線、存在しない `actorId` での `aggregateActorDossier` | `INVALID_INPUT` / `NOT_FOUND` |

---

## D-19: `PseudonymMappingEngine`
- **SSOT**: [`docs/interfaces/D19-pseudonym-mapping-engine.md`](../interfaces/D19-pseudonym-mapping-engine.md)
- **目標テストファイル**: `src/domain/privacy/__tests__/pseudonymMappingEngine.test.ts`
- **Step 2**: 共通＋事案ルール合成（事案優先・最長一致単一パス）、AI 往復トークン置換/復元、未登録 PII（電話・メール・口座番号・郵便番号等）警告検知。
- **§3.1 対象外**: 仮名化を実行するかどうかの判断（`O-04`/`O-05`/`O-06`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D19-C01` | `mergeRules` / `applyPseudonyms` | 共通「山田→人物X」＋事案「山田→相手方A」＋「山田太郎→相手方代表」の競合＆包含ルール | 事案優先かつ最長一致単一パス（「山田太郎」が「相手方A太郎」に壊れない） |
| `D19-C02` | `tokenizeForAiRoundTrip` / `restoreAiTokens` | 実名混在テキスト → トークン化 → AI 応答内トークン復元 | トークン化後テキストに生実名ゼロ、復元後に元の実名へ完全一致 |
| `D19-C03` | `detectResidualPii` | 未登録の携帯番号 `090-1234-5678`・メール・口座番号・マイナンバー様桁列を含む文 | 全パターンを `ResidualPiiWarning[]` として検知 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D19-F01` | `#1/#3` | `sourceText: ""` / `replacementText: ""`、正規表現メタ文字（`[`, `(`, `*`, `.`, `$`）を含む実名（例：`株式会社(仮)`） | 空文字は `INVALID_INPUT`、メタ文字含有名はリテラル安全エスケープ置換 |
| `D19-F02` | `#7 多重置換防止` | A→B かつ B→C の連鎖ルールを適用 | 単一パスのため A は B で止まり C へ連鎖しない |
| `D19-F03` | `#11 残存漏洩` | 置換後の出力に未登録電話番号が残っている場合 | `residualPiiWarnings` が非空で返却される |

---

## D-20: `LiveLeakGuardPolicy`
- **SSOT**: [`docs/interfaces/D20-live-leak-guard-policy.md`](../interfaces/D20-live-leak-guard-policy.md)
- **目標テストファイル**: `src/domain/privacy/__tests__/liveLeakGuardPolicy.test.ts`
- **Step 2**: Phase 2 純化済の無条件プライバシー保護部品（外部コンテキスト boolean を一切受け取らない）。
- **§3.1 対象外**: ライブ仮名モード ON/OFF の判定・サムネイル一時解除状態の管理（`O-05` の責務）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D20-C01` | `resolveNeutralDocumentTitle` | 引数なし呼出 | 常に事案名・実名を含まない固定中立タイトル（例：`証拠番 — プライベートワークスペース`）を返却 |
| `D20-C02` | `sanitizeOperationalText` | 実名・事案名・ファイル名・未登録電話番号を含む進捗/エラー文言 | ルール置換＋未登録 PII 伏字化済テキストを返却（生実名露出ゼロ） |
| `D20-C03` | `evaluateThumbnailShield` | 画像/PDF × `hasBurnedInRedactionPreview: false` vs `true` vs テキスト MIME | 未黒塗り画像/PDF は `shouldBlur: true`、焼き込み済または非視覚 MIME は `shouldBlur: false` |
| `D20-C04` | `auditUrlForLeak` | 中立ハッシュ URL（`/cases/case_123`） | `hasLeak: false, leakedTerms: []` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D20-F01` | `#11 URLエンコード漏洩` | URL パス・クエリに実名が生文字または URL パーセントエンコード（`%E5%B1%B1%E7%94%B0`）で混入 | `auditUrlForLeak` がデコード検査し `hasLeak: true` と該当語を検出 |
| `D20-F02` | `#1/#3` | 不正な `mergedRules`（空 `sourceText`）、空 `mimeType`・不正パーセント記号 `%ZZ` 含有 URL | ルール不正は `INVALID_INPUT`、不正 URL 文字列でも例外送出せず安全判定 |
