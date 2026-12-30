/**
 * IF契約 U-04: CanvasNodeCardAndOnNodeMenu (Rev.6)
 * 参照IF定義書: docs/interfaces/U04-canvas-node-card-and-on-node-menu.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-146, REQ-147, REQ-151, REQ-154, REQ-156, REQ-167, REQ-174, REQ-179, REQ-181, REQ-187
 *
 * ノードカード本体（タイトル・1〜2行概要・案A関与人物タグ帯）と、
 * 人物タグとは視覚的に明確に分離されたオンノード操作起動アイコン群
 * （接続関係・詳細/逆引き/編集・AI検証フラグ）を描画する純粋 UI 部品契約。
 * アイコンクリック時は常駐右インスペクタではなく、当該ノード脇へ
 * 既定 `placement: 'canvas'`（ズーム連動・画面固定/ドッキング切替可）の
 * コンパクトモーダレス窓（360×400px・`U-11` 内包）を起動する。
 * Rev.3 (REQ-167): 相談パネル引継（パネル自動オープン＋既存入力追記＋仮名マスク）、
 * 相手ノード/D-05逆引きフォーカス（フィルタ自動解除＋通知・統一未配置ジャンプ）、
 * および AI 検証フラグ解決状態の E2EE 永続化とカードバッジ即時同期を保証。
 * Rev.4 (REQ-174): カード本体・詳細窓・逆引き一覧を「タイトル最優先・ID 控えめ」表示へ統一
 * （`NodeCardBacklinkItem.sourceTitle?` 追加。AI相談プロンプト送付時の ID 付与は 100% 維持）。
 * Rev.5 (REQ-179): カード見出し・詳細窓・逆引き一覧のタイトル／控えめ ID 表示を `U-15`（HumanFirstEntityTitle）へ統一委譲。
 * Rev.6 (REQ-181, REQ-187): 外枠 `UiSurfaceCard`（`U-26`）・基礎部品 `U-17`/`U-27`（`UiBadge`）統一、
 * およびヘッダー `min-w-0 flex-1 overflow-hidden`＋アイコン `shrink-0` による長文タイトル横はみ出し物理ゼロ化。
 */
import type {
  GraphNodeKind,
  NodeUtilityWindowKind,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

export interface NodeCardActorBadge {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel?: string;
}

export interface NodeCardConnectionItem {
  readonly edgeId: string;
  readonly directionSymbol: '→' | '←' | '↔' | '—';
  readonly edgeKindLabel: string;
  readonly edgeLabel: string;
  readonly peerNodeId: string;
  readonly peerTitle: string;
}

export interface NodeCardBacklinkItem {
  readonly sourceId: string;
  /** REQ-174: 参照元エンティティの人間向けタイトル（仮名適用済・未指定時は控えめ補助表示） */
  readonly sourceTitle?: string;
  readonly sourceKindLabel: string;
  readonly relationLabel: string;
  readonly targetRef: string;
}

export interface NodeCardFlagItem {
  readonly id: string;
  readonly severity: 'warn' | 'risk';
  readonly note: string;
  readonly resolved: boolean;
}

export interface CanvasNodeCardModel {
  readonly nodeId: string;
  readonly refId: string;
  readonly kind: GraphNodeKind;
  readonly kindLabel: string;
  readonly title: string;
  readonly summaryText: string;
  readonly dateLabel?: string | null;
  readonly x: number;
  readonly y: number;
  readonly widthPx: number;
  readonly isSelected: boolean;
  readonly isHighlighted: boolean;
  readonly isDimmed: boolean;
  readonly isMissingBacking: boolean;
  /** 案A: 関与人物タグ（論理削除済み人物は事前に除外済み・ライブ仮名保護適用済み） */
  readonly involvedActors: readonly NodeCardActorBadge[];
  readonly connectionCount: number;
  readonly unresolvedFlagCount: number;
}

export interface CanvasNodeCardAndOnNodeMenuProps {
  readonly node: CanvasNodeCardModel;
  /** 当該ノードに対して現在開いているコンパクトモーダレス窓種別（アイコン選択状態表示用） */
  readonly activeUtilityWindowKinds: readonly NodeUtilityWindowKind[];
  readonly onSelectNode: (nodeId: string) => void;
  readonly onDoubleClickNode: (nodeId: string) => void;
  /** 接続関係・詳細/逆引き・要確認フラグの各コンパクトモーダレス窓（既定 canvas 配置）を起動/フォーカス */
  readonly onLaunchUtilityWindow: (nodeId: string, windowKind: NodeUtilityWindowKind) => void;
  readonly onClickActorBadge: (actorId: string) => void;
}

/**
 * U-04 付属純粋コンテンツ契約：コンパクト接続関係モーダレス窓（`kind: 'node-connections'`）の内部表示
 */
export interface NodeConnectionsCompactPanelProps {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly connections: readonly NodeCardConnectionItem[];
  readonly onAddEdgeFromNode: (nodeId: string) => void;
  readonly onEditEdge: (edgeId: string) => void;
  readonly onDeleteEdge: (edgeId: string) => void;
  readonly onFocusPeerNode: (peerNodeId: string) => void;
}

/**
 * U-04 付属純粋コンテンツ契約：コンパクト詳細・逆引き・編集モーダレス窓（`kind: 'node-detail'`）の内部表示
 */
export interface NodeDetailCompactPanelProps {
  readonly nodeId: string;
  readonly refId: string;
  readonly kindLabel: string;
  readonly title: string;
  readonly fullDescription: string;
  readonly involvedActors: readonly NodeCardActorBadge[];
  readonly backlinks: readonly NodeCardBacklinkItem[];
  readonly onOpenFullEditor: (nodeId: string) => void;
  readonly onSendToAiConsultant: (nodeId: string) => void;
  readonly onSoftDeleteNode: (nodeId: string) => void;
  readonly onClickActorBadge: (actorId: string) => void;
  readonly onFocusBacklink: (sourceId: string) => void;
}

/**
 * U-04 付属純粋コンテンツ契約：要確認・AI検証フラグモーダレス窓（`kind: 'node-flag'`）の内部表示
 */
export interface NodeFlagsCompactPanelProps {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly flags: readonly NodeCardFlagItem[];
  readonly onToggleFlagResolved: (nodeId: string, flagId: string) => void;
}
