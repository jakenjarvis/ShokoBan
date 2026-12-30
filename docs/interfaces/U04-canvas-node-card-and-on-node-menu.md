# IF定義書 U-04: CanvasNodeCardAndOnNodeMenu（ノードカード＆オンノードコンパクト窓起動メニュー・Rev.6）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/canvasNodeCardAndOnNodeMenu.contract.ts`

## 1. 基本属性
- **責務ID**: `U-04`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-146`, `REQ-147`, `REQ-151`, `REQ-154`, `REQ-156`, `REQ-167`, `REQ-174`, `REQ-179`, `REQ-181`, `REQ-187`
- **選択理由（なぜ独立部品か）**: キャンバス上の個別ノードカードは、タイトル＋1〜2 行概要・案 A 関与人物タグ（最大 3 件＋`+N`）に加え、廃止された常設右インスペクタを代替するオンノード起動アイコン群（接続関係・詳細/逆引き/編集・AI 検証フラグ）を備え、クリック時にノード脇へ既定 `placement: 'canvas'` のコンパクトモーダレス窓（`360×400px`・`U-11` 内包・ズーム連動/画面固定/ドッキング切替可）を起動する一貫契約が必要なため。
- **責務の要約**: 単一ノードカードの描画、案 A 関与人物バッジの描画、オンノード起動アイコン（接続件数・詳細/編集・未解決フラグ件数）によるコンパクトモーダレス窓起動通知、および 3 種のコンパクト窓内部純粋パネル（`NodeConnectionsCompactPanel` / `NodeDetailCompactPanel` / `NodeFlagsCompactPanel`）の描画を純粋に行う。
- **非責務**: ドラッグ座標計算・モーダレス窓の配置/リサイズ/4 モード切替管理（`D-33`・`U-11` の責務）、ノード配置算出（`D-34`）、ストア更新（`O-02`/`O-07`）。

## 2. 契約 (Contract)
```ts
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

export interface NodeConnectionsCompactPanelProps {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly connections: readonly NodeCardConnectionItem[];
  readonly onAddEdgeFromNode: (nodeId: string) => void;
  readonly onEditEdge: (edgeId: string) => void;
  readonly onDeleteEdge: (edgeId: string) => void;
  readonly onFocusPeerNode: (peerNodeId: string) => void;
}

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

export interface NodeFlagsCompactPanelProps {
  readonly nodeId: string;
  readonly nodeTitle: string;
  readonly flags: readonly NodeCardFlagItem[];
  readonly onToggleFlagResolved: (nodeId: string, flagId: string) => void;
}
```
- **入力**: 描画済みノードカードモデル `node`、現在開いている当該ノード向けコンパクトモーダレス窓種別一覧 `activeUtilityWindowKinds`（`'node-connections' | 'node-detail' | 'node-flag'`）、各操作コールバック、および 3 種の付属純粋パネル用 Props。
- **出力**: カードクリックで `onSelectNode`、ダブルクリックで `onDoubleClickNode`、オンノードアイコン押下で `onLaunchUtilityWindow(nodeId, windowKind)`、人物タグ押下で `onClickActorBadge` を通知する。コンパクト窓内パネルでは接続追加/編集/削除/相手ノードフォーカス、全属性編集/AI相談送付/論理削除/逆引きフォーカス、フラグ解決切替を通知する。
- **視覚・操作差別化契約（`REQ-146` / `REQ-147` / `REQ-154`）**:
  - 案 A の関与人物タグはカード下部フッターへ小型インラインチップ（角丸四角・ゼロピル）で表示し、4 件以上は先頭 3 件＋`+N` で省略する。
  - オンノード起動アイコン群はカード右上ヘッダーへ区切り付きアクションアイコン（接続関係 `node-connections`・詳細/逆引き/編集 `node-detail`・AI フラグ `node-flag`）として配置し、人物タグとは位置・見た目・役割を明確に差別化する。
  - 単一ノードクリックだけではいかなる詳細・接続パネルも自動展開せず、オンノードアイコン押下時のみ上位コンテナ経由で `U-11` コンパクトモーダレス窓（既定 `placement: 'canvas'`・`360×400px`）を起動・フォーカスする。
  - **タイトル最優先・ID 控えめ表示 ＆ 右側文字はみ出し物理ゼロ契約（Rev.6・`REQ-174`, `REQ-179`, `REQ-181`, `REQ-187`）**:
    - カード外枠は基礎部品 **`UiSurfaceCard`（`U-26`）** を使用し、`overflow-hidden min-w-0` およびカード幅 `node.widthPx` の厳密枠内収容を保証する。
    - ヘッダー左タイトル領域へ必ず `min-w-0 flex-1 overflow-hidden`、右上オンノード起動アイコン群へ `shrink-0` を付与し、60 文字超の空白なし日本語長文タイトル・URL でもアイコン群を右側へ押し出さない。
    - カード見出し（`displayMode="stacked"`, `showSubtleId={true}`）・詳細窓ヘッダー（`displayMode="inline"`, `showSubtleId={true}`）・逆引き一覧行（`displayMode="compact"`, `showSubtleId={true}`）のタイトル／種別／控えめ ID 表示を **`U-15`（`HumanFirstEntityTitle` Rev.2：`[overflow-wrap:anywhere]`＋`title` 全文ツールチップ）** へ統一委譲する。
    - 内部の全ボタン・バッジは基礎部品 **`UiButton` / `UiIconButton`（`U-17`）** および **`UiBadge`（`U-27`）** のみで構成し、生 `<button>` 直書きを禁止する（`[UI/FOUNDATION-ONLY]`）。
    - `NodeDetailCompactPanel` の逆引き一覧では `item.sourceTitle?.trim()`（＋`sourceKindLabel`）を主表示とし、`sourceTitle` が未提供または空白のみの既存データに限り `U-15` の空タイトルフォールバック＋控えめ補助 ID で安全表示する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- ライブ仮名モード変換（`title` / `summaryText` / `involvedActors[].displayName` / `fullDescription` / `backlinks[].sourceTitle` は表示前に上位でマスク済み文字列を注入）、`D-33.openModelessWindow` による最大 6 窓同時管理・4 配置切替（`canvas` ⇄ `viewport` ⇄ `dock-*` ⇄ `maximized`）、ドラッグ開始/移動処理、エッジ編集・全属性編集窓の起動。
- **`REQ-167` 操作結線保証**:
  - `NodeDetailCompactPanel.onSendToAiConsultant`: AI 相談パネル（デスクトップ右ドック・モバイル下部シート双方）を自動で開き、対象ノードの ID（AI ツール照合用として維持）・種別・仮名マスク済みタイトルを既存入力欄へ安全追記（空なら挿入・入力済なら改行末尾追記）する。AI 未設定時も下書きを保持して設定導線バナーを表示する。
  - `NodeConnectionsCompactPanel.onFocusPeerNode` / `NodeDetailCompactPanel.onFocusBacklink`: `graphEdges` 相手および `D-05` 逆引き参照元を含め、統一未配置ジャンプポリシー（配置済は `relation` 視点選択＆カメラ中央移動［フィルタ遮蔽時は自動解除＋通知］、未配置 `ACT-` は `actor` 視点選択、その他未配置は `entity-full-editor` 直接オープン）を実行する。
  - `NodeFlagsCompactPanel.onToggleFlagResolved`: 実フラグ ID（`flag.id`・旧データ欠損時はインデックスフォールバック解決）を用いて `O-07` / ストア `toggleNodeAiFlagResolved(nodeId, flagId)` で E2EE 永続化し、`node.unresolvedFlagCount` バッジ件数と即時同期する。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- アイコンボタン押下時に `stopPropagation()` を行い、親のノード選択・ドラッグと誤競合させない。
- `activeUtilityWindowKinds` に含まれる起動アイコンへ `aria-pressed="true"` を出力する。
- ゼロピル規律（`rounded-full` 禁止、`rounded` / `rounded-md` のみ使用）、操作ボタンの最小クリック/タッチ性確保、タイトル最優先・ID 控えめ表示。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`GraphNodeKind`, `NodeUtilityWindowKind` の型契約）、純粋 UI 部品 `U-15`（`HumanFirstEntityTitle`）、および基礎 UI 部品 `U-17`（`UiButton`/`UiIconButton`）・`U-26`（`UiSurfaceCard`）・`U-27`（`UiBadge`）。
- **交換境界**: ノードカードの視覚密度切替（標準/コンパクト）やキーボードショートカット対応を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① ノード単一クリックのたびにキャンバス右端へ大型インスペクタパネルを常駐展開する旧設計。② オンノードアイコン押下時にリサイズ・移動不可の単一ポップオーバーのみを開く案。
- **棄却理由**: ① は作業領域を圧迫する（`REQ-147`）。② ではキャンバス拡大縮小で見切れた詳細・接続を任意サイズ・配置で確認できる既存のキャンバス配置モーダレス窓の利便性を損なうため、ノード上の起動アイコンから既定 `placement: 'canvas'`（`360×400px`、画面固定・ドッキング切替可）の `U-11` コンパクトモーダレス窓を起動する設計へ確定した。
- **v2.2 Rev.3〜v2.4 Rev.5 改定記録**: 前版記載のとおり（`REQ-167`, `REQ-174`, `REQ-179`）。
- **v2.5 Rev.6 Phase 1〜3 改定（REQ-181, REQ-187）**: `UiSurfaceCard`（`U-26`）・`U-17`・`U-27`（`UiBadge` へ正規統一：F-02 解消）への基礎部品統一、およびヘッダー `min-w-0 flex-1 overflow-hidden`＋アイコン `shrink-0` による長文タイトル右側文字はみ出し物理ゼロ化を契約化した。

## 6. ステータス（v2.5 Rev.6）
- **現在フェーズ**: v2.5 Rev.6 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
