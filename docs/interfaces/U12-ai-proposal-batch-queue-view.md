# IF定義書 U-12: AiProposalBatchQueueView（大量AI提案コンパクトキュー＆常設一括操作バー・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/aiProposalBatchQueueView.contract.ts`

## 1. 基本属性
- **責務ID**: `U-12`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-155`, `REQ-156`, `REQ-162`
- **選択理由（なぜ独立部品か）**: AI が 1 回の発言で 60〜200 件規模の原子ノード・関係線を提案する実運用において、従来の大型カード縦積み＆最上部のみ一括承認ボタン方式ではチャットが極端に縦長化し、承認操作のたびに最上部へスクロール往復する必要が生じる。大量提案を高密度 1 行アコーディオン＋種別グループ折りたたみ＋内部スクロールキュー＋パネル下部常設スティッキーバーへ分離設計し、安全ティア分離（`standard-graph` vs `explicit-approval-required` vs `destructive-soft-delete`）を視覚的・操作的に強制する独立純粋 UI 部品とするため。
- **責務の要約**: 1 メッセージ内の大量書込提案をスリム 1 行アコーディオン・種別グループ自動折りたたみ（`>= groupingThreshold`）・内部上下スティッキー操作バー付スクロール領域（`max-h-[340px] overflow-y-auto overscroll-contain`）で描画する `AiProposalBatchQueueView`、およびチャットパネル下部（コンポーザー直上）に未承認総件数・種別内訳・一括承認/却下/移動ボタンを常設表示する `AiPendingProposalsStickyBar` を純粋描画する。
- **非責務**: 提案のトポロジカル適用順序計画（`D-35`）、実データ書込・`tempId` 実 ID 解決・Undo・再認証パスフレーズ検証（`useAiLegalSlice` / `O-01` / `D-30`）、ライブ仮名テキスト変換（上位コンテナ `AiConsultantPanel` が `maskText` 済テキストを注入）。

## 2. 契約 (Contract)
```ts
export type AiProposalQueueItemStatus = 'pending' | 'applied' | 'rejected' | 'undone';

export interface AiProposalQueueItemViewModel {
  readonly proposalId: string;
  readonly messageId: string;
  readonly toolName: AiConsultantWriteToolName;
  readonly safetyTier: AiProposalSafetyTier;
  readonly status: AiProposalQueueItemStatus;
  readonly kindBadgeLabel: string;
  readonly groupKey: string;
  readonly groupLabel: string;
  readonly summary: string;
  readonly detailLines: readonly string[];
  readonly reason?: string;
  readonly requiresReauth: boolean;
  readonly canUndo: boolean;
  readonly isTempIdDependent?: boolean;
}

export interface AiProposalKindCountEntry {
  readonly key: string;
  readonly label: string;
  readonly count: number;
}

export interface AiProposalBatchQueueViewProps {
  readonly messageId: string;
  readonly items: readonly AiProposalQueueItemViewModel[];
  readonly groupingThreshold: number;
  readonly busyProposalId: string | null;
  readonly isBatchApplying: boolean;
  readonly reauthTargetProposalId: string | null;
  readonly reauthPassphrase: string;
  readonly reauthError: string | null;
  readonly onReauthPassphraseChange: (value: string) => void;
  readonly onSubmitReauthApprove: (messageId: string, proposalId: string) => void;
  readonly onCancelReauth: () => void;
  readonly onApproveOne: (messageId: string, proposalId: string) => void;
  readonly onRejectOne: (messageId: string, proposalId: string) => void;
  readonly onUndoOne: (messageId: string, proposalId: string) => void;
  readonly onApproveBatch: (messageId: string, proposalIds: readonly string[]) => void;
  readonly onRejectBatch: (messageId: string, proposalIds: readonly string[]) => void;
  readonly onUndoBatch?: (messageId: string, proposalIds: readonly string[]) => void;
}

export interface AiPendingProposalsStickyBarProps {
  readonly totalPendingCount: number;
  readonly standardPendingCount: number;
  readonly explicitPendingCount: number;
  readonly destructivePendingCount: number;
  readonly kindBreakdown: readonly AiProposalKindCountEntry[];
  readonly isBatchApplying: boolean;
  readonly onApproveAllStandard: () => void;
  readonly onRejectAllPending: () => void;
  readonly onJumpToLatestQueue: () => void;
}
```
- **入力**: 仮名マスク済みの提案表示モデル配列 `items`、`groupingThreshold`（`D-35` 定数 `AI_PROPOSAL_GROUPING_THRESHOLD = 6`）、処理中フラグ・再認証状態・各承認/却下/Undo/一括操作コールバック、およびスティッキーバー用集計値。
- **出力**: 個別承認・個別却下・Undo・選択 ID 配列に対する一括承認/一括却下・再認証承認確定/キャンセル・全標準提案承認・全却下・最新キューへのジャンプをコールバックへ通知する。
- **レイアウト・安全不変条件契約（`REQ-162`）**:
  - **スリム 1 行アコーディオン**: 各提案は `[選択チェックボックス]`・`[種別短縮タグ（背景 CTX 含む全種対応）]`・`[1 行要約]`・`[状態]`・`[承認 ✓ / 却下 × / Undo]`・`[▸ 詳細展開]` の 1 行表示（モバイル 44px タッチ領域保証、デスクトップは `lg:min-h-8` で高密度圧縮）。展開時のみ `detailLines`・`reason`・再認証フォームを表示。
  - **大量件数時グループ化＆内部スクロール＆まとめて取り消し**: `items.length >= groupingThreshold`（6 件以上）時は `groupKey`（種別単位）でグループ化し、グループヘッダーで開閉・グループ単位選択が可能。一覧コンテナは `max-h-[340px] overflow-y-auto overscroll-contain` を強制し、内部上端にスティッキーヘッダー（種別フィルタ・全選択/解除・すべて展開/折りたたみ・`status === 'applied' && canUndo` が 2 件以上かつ `onUndoBatch` 指定時の「この応答の反映をまとめて取り消す」）、内部下端にスティッキーフッター（「選択中 K 件を承認」「標準提案をすべて承認 M 件」「選択中を却下」）を配置する。
  - **安全ティア厳格隔離**: `safetyTier === 'explicit-approval-required'` および `'destructive-soft-delete'` は必ず独立した「個別承認必須」セクションへ分離し、一括選択チェックボックス対象および「標準提案をすべて承認」から構造的に除外する。
  - **常設スティッキーバー（`AiPendingProposalsStickyBar`）**: `totalPendingCount === 0` 時は描画しない（`null`）。1 件以上時は未承認総件数・種別内訳・「標準提案をすべて承認（M件）」・確認ステップ付き「すべて却下」・「提案一覧へ移動」を常設表示する（確認は `window.confirm` を使わずインライン 2 段階確認で完結）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- `AiConsultantProposalRecord` から `AiProposalQueueItemViewModel` への変換と `maskText` 適用、`D-35.planProposalBatchExecutionOrder` に基づく一括適用実行・再認証検証・スクロール位置移動。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API（`window.confirm` 等）ゼロ。
- `explicit-approval-required` / `destructive-soft-delete` の提案 ID を `onApproveBatch` へ絶対に混入させない。
- 色コードハードコード禁止・ゼロピル規律・モバイル 44px タッチ領域・内部管理 ID 露出ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-35`（`AiConsultantWriteToolName`, `AiProposalSafetyTier`）の型契約のみ。
- **交換境界**: 大量提案の差分プレビュー高度化や検索フィルタ追加時に本部品内で独立拡張可能。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `AiConsultantPanel.tsx` 内部で 60〜200 件の大型カードをそのまま縦積み描画し、パネル最上部のみに全承認ボタンを置く旧実装。
- **棄却理由**: 実案件分析で 60 件超の提案が 1 発言で発生し、上まで戻るスクロール負担とカード肥大が深刻化したため（`REQ-162`）、高密度キューと常設スティッキーバーを独立純粋 UI 部品 `U-12` へ分離した。

## 6. ステータス（v2.0 Rev.1）
- **現在フェーズ**: v2.0 Rev.1 Phase 9 検収済。
