/**
 * IF契約 U-03: GraphEdgeEditorForm (Rev.3)
 * 参照IF定義書: docs/interfaces/U03-graph-edge-editor-form.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-148, REQ-155, REQ-156, REQ-167, REQ-171, REQ-174
 *
 * ノード間および人物・組織間（ACT-↔ACT-）の関係線（エッジ）の作成・属性編集・
 * 矢印方向切替・向き反転・アンカーモード切替・期間/根拠参照編集・削除を行う純粋 UI フォーム部品契約。
 * - Rev.3 (REQ-171, REQ-174): 起点/終点 `<option>` および方向プレビューを「タイトル（種別）」最優先表示
 *   （先頭 `[EVT-001]` ID 結合廃止）とし、`timeline-next` / `causes` 選択時は時系列との双方向同期対象である旨を補助表示。
 */
import type { GraphEdgeAnchorMode, GraphEdgeDirection } from '../../domain/common/contracts';
import type {
  CatalogOption,
  GraphEdgeKind,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

export interface EdgeEditorNodeOption {
  readonly nodeId: string;
  readonly refId: string;
  readonly label: string;
  readonly kindLabel: string;
}

export interface GraphEdgeEditorDraft {
  readonly edgeId?: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly kind: GraphEdgeKind;
  readonly label: string;
  readonly direction: GraphEdgeDirection;
  readonly anchorMode: GraphEdgeAnchorMode;
  /** 関係期間（任意・例: 2024/04〜2025/03） */
  readonly periodLabel?: string;
  /** 根拠資料ID群のカンマ区切り編集テキスト（任意・例: E-001, MSG-20260410-0001） */
  readonly basisRefsText?: string;
}

export interface GraphEdgeEditorFormProps {
  readonly mode: 'create' | 'edit';
  readonly draft: GraphEdgeEditorDraft;
  readonly nodeOptions: readonly EdgeEditorNodeOption[];
  readonly edgeKindOptions: readonly CatalogOption<GraphEdgeKind>[];
  readonly directionOptions: readonly CatalogOption<GraphEdgeDirection>[];
  readonly anchorModeOptions: readonly CatalogOption<GraphEdgeAnchorMode>[];
  /** 期間・根拠参照の拡張入力欄を明示表示するか（省略時は draft に当該フィールドが存在する場合に表示） */
  readonly showExtendedFields?: boolean;
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly onChange: (nextDraft: GraphEdgeEditorDraft) => void;
  readonly onFlipDirection: () => void;
  readonly onSave: (finalDraft: GraphEdgeEditorDraft) => void | Promise<void>;
  readonly onDelete?: () => void | Promise<void>;
  readonly onCancel: () => void;
}
