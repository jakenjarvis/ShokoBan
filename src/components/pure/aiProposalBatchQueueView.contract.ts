/**
 * IF契約 U-12: AiProposalBatchQueueView (Rev.1)
 * 参照IF定義書: docs/interfaces/U12-ai-proposal-batch-queue-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-155, REQ-156, REQ-162
 *
 * AI 相談チャット欄における大量書込提案（1 発言 60〜200 件規模想定）対応の
 * 高密度コンパクト提案キュー＆常設パネル下部一括操作スティッキーバーの純粋 UI 部品契約。
 * - 1 件あたりスリム 1 行アコーディオン表示（選択チェック・種別タグ［CTX 含む全種対応］・1 行要約・状態・承認/却下/Undo・展開トグル）
 * - 6 件以上時の種別グループ自動折りたたみ・内部スクロール領域（`max-h-[340px] overflow-y-auto overscroll-contain`）・内部上下スティッキー操作バー
 * - `explicit-approval-required` / `destructive-soft-delete` は必ず「個別承認必須」グループへ隔離し、一括承認対象外を維持
 * - パネル下部（入力欄直上）の常設スティッキーバー（`AiPendingProposalsStickyBar`）により、上へスクロールせずいつでも一括承認・一括却下・提案一覧移動が可能
 * - Store / Adapter / Hook / 暗黙時刻 / 乱数依存ゼロ（すべて Props 入力・コールバック出力完結）
 */
import type {
  AiConsultantWriteToolName,
  AiProposalSafetyTier,
} from '../../domain/ai/aiConsultantToolEngine.contract';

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
