/**
 * IF契約 U-09: ClaimsMatrixPerspectiveView (Rev.6)
 * 参照IF定義書: docs/interfaces/U09-claims-matrix-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-150, REQ-155, REQ-156, REQ-167, REQ-174, REQ-179, REQ-180, REQ-181, REQ-182, REQ-183, REQ-187
 *
 * 非ノード型・争点・認否・立証対照マトリクスボード（細分化 12 種の `claims-matrix` シート）の純粋 UI 部品契約。
 * - 3値立場区分（`self-claim` 当方の主張 ／ `opponent-allegation` 相手方の主張 ／ `neutral` 中立整理・共通争点）
 * - インライン認否ステータス即時切替（`pending` / `admitted` / `denied` / `unknown`）
 * - 対立関係（`contradicts`）追加：当方・相手方のいずれかが 0 件時は `disabled`＋理由明示に加え、
 *   不足側の直接起票ボタン（44px・既存必須 `onAddClaim` 発火）を隣接配置（Rev.5 / REQ-180 / GAP-14）。
 *   双方 1 件以上時は選択式ピッカーで任意の組を確定し `onAddContradictionEdge(selfClaimId, opponentClaimId)` を通知。
 * - 裏付け・反証一覧チェックリスト＋客観証跡 0 件時の「客観裏付け未紐づけ」警告（未配置裏付けも `onOpenBackingRef` で編集窓へ接続）
 * - Rev.5 (REQ-179): 主張カード・裏付け項目の見出しを `U-15`（HumanFirstEntityTitle）へ統一委譲。
 * - Rev.6 (REQ-181, REQ-182, REQ-183, REQ-187): フル高さ独立シート描画、基礎部品（`U-17`/`U-20`/`U-21`/`U-26`/`U-27`）統一、
 *   および `UiSurfaceCard`＋`U-15` Rev.2 による長文主張タイトル右側文字はみ出し物理ゼロ化。
 */
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  ClaimAdmissionStatus,
  ClaimSide,
} from '../../domain/graph/factEvidenceGraphEngine.contract';
import type { ClaimsMatrixPerspectiveViewModel } from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';

export interface ClaimsMatrixPerspectiveViewProps {
  readonly viewModel: ClaimsMatrixPerspectiveViewModel;
  readonly claimSideOptions: readonly CatalogOption<ClaimSide>[];
  readonly admissionStatusOptions: readonly CatalogOption<ClaimAdmissionStatus>[];
  readonly onEditClaim: (claimId: string) => void;
  readonly onAddClaim: (side: ClaimSide) => void;
  readonly onChangeAdmissionStatus: (
    claimId: string,
    nextStatus: ClaimAdmissionStatus,
  ) => void | Promise<void>;
  readonly onOpenBackingRef: (refId: string) => void;
  readonly onLinkBackingToClaim: (claimId: string) => void;
  readonly onAddContradictionEdge: (selfClaimId: string, opponentClaimId: string) => void;
}
