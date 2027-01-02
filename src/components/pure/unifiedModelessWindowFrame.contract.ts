/**
 * IF契約 U-11: UnifiedModelessWindowFrame (Rev.5)
 * 参照IF定義書: docs/interfaces/U11-unified-modeless-window-frame.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-147, REQ-154, REQ-155, REQ-156, REQ-157, REQ-181, REQ-182, REQ-185, REQ-187, REQ-195, REQ-197
 *
 * 全モーダレス窓（ノード/エッジ/人物編集窓・ノード接続/詳細コンパクト窓・作業台窓等）で
 * 共通使用する 4 配置切替対応フレームの純粋 UI 部品契約。
 * - 配置モード 4 状態（1クリック切替）：
 *   1. `canvas`（キャンバス上配置・対象 relation-map シート限定：ズーム/パン連動、`position: absolute`、最大6窓同時展開）
 *   2. `viewport`（中間レイヤー画面固定浮動：`position: fixed`、`WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel: 25` 帯）
 *   3. `dock-left` / `dock-right` / `dock-bottom`（画面端ドッキング・幅/高さリサイズ可、中間レイヤー `z=25` 帯）
 *   4. `maximized`（メイン領域最大化：最前面3要素・下部シートタブバー・右AI相談パネルを覆わない安全領域へ収容）
 * - Rev.4 (REQ-181, REQ-182, REQ-187): ヘッダー操作を基礎部品 `UiIconButton`（U-17）・`UiDropdownMenu`（U-18）へ統一（44px 保証）、
 *   タイトル部へ `min-w-0 flex-1 truncate`＋`title` 全文ツールチップを適用し長文タイトルによるボタン押し出しをゼロ化。
 * - Rev.5 (REQ-195): 窓内フォーカス時の `Escape` キー押下で `onClose(instance.id)` を呼び出す（内側ドロップダウン等が開いている場合は内側が先に閉鎖し `stopPropagation` により窓自体は誤閉鎖しない）。またヘッダー「ウィンドウ配置」メニュー（`U-18`）は `layer="foreground"` ポータル描画により窓本体の `overflow-hidden` に切り取られず展開される。
 * - 本文領域に `@container`・`min-h-0`・`overflow-y-auto`・`overscroll-contain` を備え、ルート要素へ `data-modeless-window="true"` を必ず付与する（REQ-157）。
 */
import type { ReactNode } from 'react';
import type {
  CatalogOption,
  ModelessWindowBounds,
  ModelessWindowInstance,
  ModelessWindowPlacement,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

export interface UnifiedModelessWindowFrameProps {
  readonly instance: ModelessWindowInstance;
  readonly maximizedBounds: ModelessWindowBounds;
  readonly effectiveZIndex: number;
  readonly placementOptions: readonly CatalogOption<ModelessWindowPlacement>[];
  /** 非キャンバス画面（時系列・精算・提出等）では `'canvas'` 配置を無効化する */
  readonly canPlaceOnCanvas: boolean;
  /** `placement === 'canvas'` 時の現在ズーム倍率（ドラッグ・リサイズ移動量補正用） */
  readonly canvasScale?: number;
  readonly subtitle?: string | null;
  readonly children: ReactNode;
  readonly onFocus: (windowId: string) => void;
  readonly onMove: (windowId: string, nextX: number, nextY: number) => void;
  readonly onResize: (windowId: string, nextWidth: number, nextHeight: number) => void;
  readonly onChangePlacement: (windowId: string, nextPlacement: ModelessWindowPlacement) => void;
  readonly onResizeDock?: (windowId: string, nextDockSizePx: number) => void;
  readonly onToggleMinimize: (windowId: string) => void;
  readonly onToggleMaximize: (windowId: string) => void;
  readonly onClose: (windowId: string) => void;
}
