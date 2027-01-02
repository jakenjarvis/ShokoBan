# WORKFLOW_STATE.md — アクティブ作業・モデル協調チェックポイント（Compaction 耐性状態ファイル）

> **位置づけ**: 本ファイルは、AI Studio 等の継続チャット環境で内部 Compaction が発生しても **現在フェーズ・稼働中 CHANGE 文書・ハイブリッドモデル運用モード・上位モデル（Lead Model）・差戻内容** を見失わないための永続チェックポイントである。
> **運用鉄則**: AI エージェントは作業着手・再開前に必ず [`AGENTS.md`](../AGENTS.md) と本ファイルを読み込み、`P0A〜P11` のフェーズ遷移・停止・差戻・完了時に `## 現在の実行状態` フィールド値のみを更新すること（`L4` 自動更新対象／`Idle` の質問応答・単発監査ターンでは更新禁止）。同ファイル内の `## 自動モード判定・停止ルール` 本文は `L1`（事前明示指示＋許可必須・無断編集禁止。詳細は [`docs/norms/DOCUMENT_GOVERNANCE.md`](./norms/DOCUMENT_GOVERNANCE.md)）。

---

## 現在の実行状態

- **status**: `awaiting_visual_ci`
- **orchestration_mode**: `hybrid`（`hybrid` / `standalone` / `none`）
- **lead_model**: `models/gemini-4-neon`（`hybrid` 時の上位モデル名。例: `models/gemini-4-neon`）
- **active_change_doc**: `docs/changes/CHANGE-v2.6-visual-verify-and-defect-remediation.md`
- **current_phase**: `Phase 9: 自動検証`
- **next_phase**: `Phase 10: 検収`
- **recommended_next_model**: `models/gemini-4-neon`
- **recommendation_reason**: `第5回差戻（Phase 5〜9）にて、全56コンポーネントのボタン・リンク・ドロップダウン・SVG role="button" を横断全数スキャンし、WCAG 2.5.3 label-content-name-mismatch 対象8箇所（UiIconButton/UiDropdownMenu/AppShell 2箇所/UnifiedInteractiveCanvasViewport/TimelinePerspectiveView 2箇所/ActorRelationPerspectiveView 2箇所/MultiEdgeSvgLayer）を axe-core の curateTokens+連続一致ルール準拠で完全是正し、qualityMetrics.ts の複数ノード報告拡充も完了。ローカル4ゲート（format:check / lint 0件 / test 134 files・2,076 tests 全Pass / build 成功）通過済。停止ゲート②-V として GitHub Push・統合 ShokoBan CI 完了後に Neon で Phase 10 検収へ進む。`
- **task_summary**: `CHANGE-v2.6（REQ-189〜REQ-193）: 未解錠テーマ/文字サイズ修正・モバイル横溢れ修正・画面/PDF/テスト BIZ UDPGothic 統一・実ブラウザ視覚品質検証スイート全面拡充・README画面ギャラリー導線`
- **target_ssot_docs**: `["docs/changes/CHANGE-v2.6-visual-verify-and-defect-remediation.md", "docs/changes/CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md", "docs/SPECIFICATION.md", "docs/UX_UI_SPEC.md", "docs/TEST_DESIGN.md", "docs/REQUIREMENTS_CHECKLIST.md", "README.md"]`
- **visual_ci_evidence**: `{ "pendingPushFor": "remand-5-fix", "previousRun": { "commitSha": "2dc5be03047440cbbd2bbeae7f15383191e47b45", "runId": "53246753583", "workflow": "ShokoBan CI (unified)", "jobs": { "verify": "success", "visual-verify": "failure", "deploy-pages": "success" }, "expectedTotal": 28, "executed": 28, "passed": 10, "failed": 18, "skipped": 0, "unexecuted": 0, "remainingFailureRule": "label-content-name-mismatch only" }, "localGatesVerified": { "formatCheck": "pass", "lint": "pass (0 errors)", "test": "pass (134 files, 2076 tests)", "build": "pass" } }`
- **remand_history**: `["#1 (commit 9e7a6a4 / run 52947788523): Phase 10 NG 6件→是正済", "#2 (commit 27304fb / run 52950567211): Phase 10 NG 4件→是正済", "#3 (commit df6c19f→ca461e9 / run 53241515878): Phase 10 NG 3件→是正済（28/28全実行達成）", "#4 (commit e176a6b / run 53244709570): Phase 10 NG 18件＋実PNG2件→コントラスト/nested-interactive/モバイル重なり/サイドバーはみ出し/ドロワー全解消", "#5 (commit 2dc5be0 / run 53246753583): Phase 10 NG（全18件が label-content-name-mismatch のみ）→ 全56コンポーネント横断監査の上8箇所完全是正・Phase 5〜9 全4ゲート通過済・停止ゲート②-V（Push待機中）"]`
- **remand_notes**: `第5回差戻（Phase 5〜9 完了・Push待機中）: 全56コンポーネントの button/a/UiButton/UiIconButton/UiDropdownMenu/SVG role="button" を全数監査し、WCAG 2.5.3 label-content-name-mismatch（axe curateTokens+連続一致）対象8箇所をすべて是正済。(1) UiIconButton: showBadge時 `${ariaLabel} ${badgeCount}`（括弧なし）; (2) UiDropdownMenu: showBadge・動的triggerLabel含め連続一致する resolvedTriggerAriaLabel を部品レベルで自動保証（ツール1・UnifiedModelessWindowFrame 浮動/右ドック等全網羅）; (3) AppShell サイドバーブランドボタン: !collapsed時は ariaLabel省略＋img alt="" aria-hidden="true"; (4) AppShell 展開時事案切替 UiButton: ariaLabel省略; (5) UnifiedInteractiveCanvasViewport ズームボタン: `${zoomPercent}% 倍率を100%へ戻す`; (6) TimelinePerspectiveView 出来事/不確実期間帯 <g role="button">: dateText先頭配置・括弧なしrangeLabel; (7) ActorRelationPerspectiveView 組織図ノード <g role="button">: roleLabel/kindLabel含有＋折りたたみ<text role="button">の入れ子解消; (8) MultiEdgeSvgLayer: 省略時 displayLabel 先頭付与; (9) qualityMetrics.ts: 違反あたり最大5ノード＋総ノード数を出力。Phase 11 統合メモは継続保持。`

---

## 自動モード判定・停止ルール（要約・正本は `AGENTS.md` および `docs/norms/TDD_AND_INTERFACE_DESIGN.md`）

0. **ステージ 0 の必須停止ゲート（全モード共通）**:
   - **停止ゲート⓪-A（Phase 0A ヒアリング完了 → Phase 0B 開始前）**: 要求・不具合を `docs/changes/<id>.md` ヒアリング節へ整理したら本ファイルを `status: awaiting_hearing_confirmation` へ更新し、**必ず一旦停止してユーザーと認識合わせ**を行う。Helium で開始した場合は「`Phase 0B` から Neon へ切替（`hybrid` 移行・推奨）／このまま軽量単体（`standalone`）継続」を案内する。
   - **必須承認ゲート⓪-B（Phase 0B CHANGE 仕様策定完了 → Phase 0C 開始前）**: `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` は直接編集せず `docs/changes/<id>.md` に変更差分・AC を確定したうえで、本ファイルを `status: awaiting_phase0_approval` へ更新し、**必ず一旦停止してユーザーの明示承認を得てから `Phase 0C` へ進む**（無断着工禁止。仕様変更のない純粋な内部修正のみ例外）。
   - **必須承認ゲート⓪-C（Phase 0C UX/UI 設計仕様策定完了 → Phase 1 開始前）**: `docs/UX_UI_SPEC.md` は直接編集せず、UX ジャーニー・UI 影響全数インベントリ（対象/非対象＋理由）・導線対称性・状態マトリクス・`U-xx` 抽出候補・**実ブラウザ撮影対象リスト（合成データ限定）** を `docs/changes/<id>.md`（または `<id>-ux-ui.md`）へ確定し、本ファイルを `status: awaiting_ux_ui_approval` へ更新して **必ず一旦停止し、ユーザーの明示承認を得てから `Phase 1` へ進む**（※UI/UX 影響がゼロの純粋バックエンド変更のみ根拠明記で省略可）。
1. **新規タスク着手時（`status: idle`）の自動モード判定**:
   - 現在モデルが上位モデル（**Neon / Carbon**）→ `orchestration_mode: hybrid`、`lead_model: <現在モデル>` を設定して開始。
   - 現在モデルが軽量モデル（**Helium** 等、Neon/Carbon 以外）→ `Phase 0A（ヒアリング）` を実施し、停止ゲート⓪-A 後に **Neon / Carbon へ切り替えて `Phase 0B` を再開した場合は `orchestration_mode: hybrid`・`lead_model: <切替後の上位モデル>` へ移行**する。軽量モデルのまま `Phase 0B` を続行した場合は `orchestration_mode: standalone`、`lead_model: <現在モデル>` を確定し、モデル切替のための停止を行わず `Phase 0B〜11` を単体完走する（※停止ゲート⓪-A / ⓪-B / ⓪-C および UI/UX 変更時の②-V は全モード共通必須）。
2. **ハイブリッド停止ポイント ＆ 実画面検証待機ゲート**:
   - **停止①（Phase 4C UX/UI 検証テスト＆チェックリスト設計完了 → Phase 5 開始前・`hybrid` 時必須）**: 本ファイルを `status: awaiting_model_switch` に更新し、作業難易度・リスク・5 大破綻パターンと変更規模（5 ファイル以上・約 300 行以上の標準実装は `Helium` 推奨／小規模修正や暗号・`firestore.rules`・高難度横断改修は `Neon` 継続推奨）を明示して必ず一旦停止する。
   - **任意停止（Phase 6 Green 完了 → Phase 7 White-Box Falsification 開始前・`hybrid` 高リスク案件時）**: `Phase 6` を軽量モデルが実装し、高リスク領域（暗号・認証・`firestore.rules`・大規模 UI 配線・複雑な状態遷移）に該当する場合は、実装者（Helium）と攻撃者（Neon）を分離するため `lead_model` 切替を推奨停止できる。
   - **任意停止（Phase 2 Fail → Phase 3 開始前・`hybrid` 時）**: Phase 3 が大量の定型文書同期のみである場合は任意で切替提案可（Helium 実施後は `Phase 2 再監査` 前に `lead_model` 復帰のため一旦停止する）。
   - **停止②-V（Phase 9 ローカル自動検証完了 → GitHub Push ＆ 統合 CI 実画面確認待機・UI/UX 変更時は全モード必須）**: AI Studio 作業コンテナからは実ブラウザ撮影および `git push` ができないため、UI/UX 変更を含むタスクではローカル 4 ゲート通過時点で本ファイルを `status: awaiting_visual_ci`（`next_phase: Phase 10`）へ更新して **必ず一旦停止し、ユーザーに AI Studio の GitHub 連携から Push を依頼する**（コミットメッセージ提示は不要）。統合 `ShokoBan CI`（`verify` → `visual-verify` → `deploy-pages`）完了通知後、AI は最新コミット SHA の Run ID・全ジョブ `conclusion`・`https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`（`expectedTotal === passed`・`failed === 0`・`unexecuted === 0`）と対象 PNG を直接取得して `Phase 10` へ進む（※UI/UX 影響ゼロの純粋バックエンド変更のみ省略可。`hybrid` かつ軽量実行中なら停止②-V と停止②の `lead_model` 切替案内を同時提示してよい）。
   - **停止②（Phase 9 自動検証完了 → Phase 10 検収前・`hybrid` かつ軽量モデル実行中のみ必須）**: 現在モデルが `lead_model`（Neon/Carbon）でない場合、本ファイルを `status: awaiting_model_switch` に更新し、`lead_model` への切り替えを案内して必ず一旦停止する（※すでに `lead_model` で実行中かつ停止②-V 完了済みなら停止せず独立した `Phase 10` へ進む）。
   - **停止③（Phase 10 検収 NG または軽量モデル実行中の上流差戻時・必須）**: 問題種別ごとの手戻りルール（`TDD_AND_INTERFACE_DESIGN.md §2.2`）に従い、差戻先フェーズ・NG 指摘・推奨モデルと理由を本ファイルへ記録し、モデル切替タイミングとして必ず一旦停止する。
3. **誤モデル防護（Compaction 復帰時）**:
   - `orchestration_mode: hybrid` かつ `next_phase` が `Phase 10（検収）`・`Phase 11（原本仕様書統合）`・`Phase 2（再監査）` の状態で現在モデルが `lead_model` でない場合は、実行へ進まず `lead_model` への切り替えを案内して停止する。
4. **タスク完了時（Phase 10 検収 Pass → Phase 11 原本仕様書統合完了後）**:
   - `Phase 11` で検収済 `CHANGE.md` を `docs/SPECIFICATION.md`・`docs/UX_UI_SPEC.md` 等へ統合し、`CHANGE.md` を `Merged（L0 凍結）`、関連 SSOT ステータスを「検収済」へ同期、`hybrid` 時は [`docs/reference/HYBRID_WORKFLOW_LOG.md`](./reference/HYBRID_WORKFLOW_LOG.md) 末尾へ運用ログ 1 行を追記したうえで、本ファイルを `status: idle` / `orchestration_mode: none` / `lead_model: none` / `active_change_doc: none` へリセットする。
