/**
 * IF契約 U-01: CreateWorkspaceModal
 * 参照IF定義書: docs/interfaces/U01-create-workspace-modal.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-143, REQ-144, REQ-155, REQ-156
 *
 * 純粋 UI 部品規約:
 * - Store / Context / Adapter への依存ゼロ（Props 入力・コールバック出力のみ）
 * - 暗黙の現在時刻取得・乱数生成・window.alert / confirm / open 禁止
 * - 紛争類型選択肢は D-22 正本カタログ（DisputeTypeCatalogEntry[]）を Props 経由で受領する
 * - ビューポート中央固定（max-w-lg w-[calc(100vw-2rem)] max-h-[85vh] overflow-y-auto）
 */
import type {
  CanonicalDisputeTypeKey,
  DisputeTypeCatalogEntry,
} from '../../domain/legal/disputeProcedureGuideEngine.contract';

export interface CreateWorkspaceFormValues {
  readonly title: string;
  readonly disputeType: CanonicalDisputeTypeKey;
  readonly summary: string;
}

export interface CreateWorkspaceModalProps {
  readonly isOpen: boolean;
  readonly zIndex: number;
  readonly disputeTypeOptions: readonly DisputeTypeCatalogEntry[];
  readonly initialTitle?: string;
  readonly initialDisputeType?: CanonicalDisputeTypeKey;
  readonly initialSummary?: string;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: CreateWorkspaceFormValues) => void | Promise<void>;
  readonly onClose: () => void;
}
