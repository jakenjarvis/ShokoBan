# IF定義書 U-14: UnifiedInteractiveCanvasViewport（全キャンバスシート共通 純粋インタラクティブ操作ビューポート・Rev.2）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/unifiedInteractiveCanvasViewport.contract.ts`

## 1. 基本属性
- **責務ID**: `U-14`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-163`, `REQ-164`, `REQ-165`, `REQ-181`, `REQ-182`, `REQ-186`
- **選択理由（なぜ独立部品か）**: 全グラフィカルキャンバスシート（`relation-map`・`timeline-swimlane`・`timeline-vertical`・`actor-org-chart`・`actor-sociogram`・`actor-ego-network`）で完全に同一のパン／ズーム／フィット／ピンチ／キーボード操作体験を提供しつつ、`REQ-182` の 3 層空間シェル（外側ページ縦スクロールゼロ＝`h-dvh overflow-hidden`）によりホイール競合を根治し、上部常設説明帯（旧 `controlsPlacement="top-bar"`）およびホイールモード切替セレクトを全廃して **右下フローティングミニ操作群（ズーム −/100%/＋・全体表示・手のひら・`UiHelpPopover` `?`）** へ一元化するため。
- **責務の要約**: 制御/非制御両対応の 2D パン・2 本指ピンチ・ローカル座標基準ズーム（`20%〜300%`）・`Shift+ホイール` 水平パン・`D-33.computeFitBoundsCamera` 全体表示＆自動フィット・右下フローティングミニ操作ドック（`U-17`/`U-25` 基礎部品のみ）・キーボード操作・追従ドットグリッド背景を純粋描画する。
- **非責務**: ドメインデータ永続化・Store 参照・ノード個別ドラッグ（上位コンテナ）・モーダレス窓配置（`D-33`）・SVG 座標計算（`D-34`）・`window.`/`document.` 参照。

## 2. 契約 (Contract)
```ts
export type InteractiveCanvasPanSurfaceMode = 'anywhere' | 'background-only';

/** REQ-186: 上部常設 top-bar を廃止し右下フローティングミニ操作群へ一元化 */
export type InteractiveCanvasControlsPlacement = 'floating-bottom-right';

export const INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX = 960 as const;
export const INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX = 520 as const;
export const INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX = 24 as const;
export const INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX = 12 as const;

export interface UnifiedInteractiveCanvasViewportProps {
  readonly children: ReactNode;
  readonly overlay?: ReactNode;
  readonly ariaLabel: string;
  readonly viewportTestId?: string;
  readonly panSurfaceMode?: InteractiveCanvasPanSurfaceMode;
  readonly camera?: CanvasCameraState;
  readonly defaultCamera?: CanvasCameraState;
  readonly onCameraChange?: (next: CanvasCameraState) => void;
  readonly contentBounds?: CanvasContentBounds | null;
  readonly fitInsets?: CanvasFitBoundsInsets;
  readonly fitMinScale?: number;
  readonly fitMaxScale?: number;
  readonly fitPaddingPx?: number;
  readonly autoFitKey?: string | number | null;
  readonly defaultWheelBehavior?: InteractiveCanvasWheelBehavior;
  readonly wheelBehavior?: InteractiveCanvasWheelBehavior;
  readonly onWheelBehaviorChange?: (next: InteractiveCanvasWheelBehavior) => void;
  readonly showResetOriginButton?: boolean;
  readonly controlsPlacement?: InteractiveCanvasControlsPlacement;
  /** 右下 `?` ヘルプポップオーバーへ表示する操作ヒント項目（未指定時は標準キャンバス操作ヒント） */
  readonly helpItems?: readonly UiHelpPopoverItem[];
  readonly fullBleed?: boolean;
  readonly showDotGrid?: boolean;
  readonly onBackgroundClick?: () => void;
  readonly className?: string;
}
```
- **入力**: ワールド層 `children`、任意固定 `overlay`、カメラ制御/非制御 Props、`contentBounds` / `fitInsets` / `autoFitKey`、`panSurfaceMode`、右下ミニ操作ドック設定（`showResetOriginButton`・`helpItems`）、`onBackgroundClick`。
- **出力**: カメラ更新（`onCameraChange`）、空き領域クリック（`onBackgroundClick`）を通知し、ワールド層へ `translate3d(panX, panY, 0) scale(scale)` を適用する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／呼び出し元が判定・供給）
- 最背面レイヤー（`h-full w-full`・外側ページ縦スクロールゼロ）の確保、各シート別カメラ状態保持（`D-37`）、`contentBounds`・`autoFitKey`・`fitInsets` の供給。

### 3.2 内部不変条件（部品内部で検証・保証）
1. **上部常設帯廃止 ＆ 右下ミニ操作群一元化（`REQ-186`）**: 上部常設 `top-bar` 説明帯・ホイールモード `<select>`・高さ拡大トグルを一切描画しない。既存の任意 Props `defaultWheelBehavior?` / `wheelBehavior?` / `onWheelBehaviorChange?` は既存呼出元・既存テスト互換のため受理維持（未指定時既定 `'zoom'`）するが、UI 上の切替セレクトは表示しない。操作ボタンはすべて右下フローティングミニ操作ドック（`data-canvas-overlay="true"`, `zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud`［`20`］）内へ基礎部品 **`UiIconButton` / `UiButton`（`U-17`）** および **`UiHelpPopover`（`U-25`）** のみで配置する。
2. **ホイール競合根治（`Alt+ホイール` 不採用）**: キャンバス素地上では通常ホイール＝カーソル直下ズーム、`Shift+ホイール`＝水平パンとして動作し、モーダレス窓（`[data-modeless-window="true"]`）や内部スクロール領域・オーバーレイ上ではネイティブスクロールへ委譲する（ユーザー取消済の `Alt+ホイール` 制限は実装しない）。
3. **純粋性・ドラッグ/クリック分離・ローカル座標 0px ズレズーム・全体表示フィット・入力欄保護・追従ドットグリッド**: Rev.1 の全不変条件（`3px` 閾値、`setPointerCapture`、2 本指ピンチ、入力欄キーボード保護、`min-h-[44px]`、ゼロピル、生 HEX/z-index/生 `<button>` ゼロ）を 100% 維持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`createWorkspaceFlowAndWindowPolicy`, カメラ/ズーム定数, `WORKSPACE_LAYER_Z_INDEX`）、基礎 UI 部品 `U-17`（`UiButton`/`UiIconButton`）・`U-25`（`UiHelpPopover`）。
- **交換境界**: 将来的にミニマップ・Canvas2D/WebGL 仮想化レンダラへ置換可能。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 埋め込み図へ `controlsPlacement="top-bar"` 説明帯＋ホイール動作切替 `<select>` を常設する Rev.1 設計。② `Alt+ホイール` でページスクロールを限定する一時案。
- **棄却理由**: 3 層空間シェルにより外側ページ縦スクロール自体を廃止したためホイール競合が根本解消し、ユーザーにより `Alt+ホイール` 案は取り消された。また上部説明帯は画面を圧迫するため全廃し、右下ミニ操作群＋`UiHelpPopover` `?` へ統一した。
- **v2.5 Rev.2 Phase 1〜3 改定（REQ-181, REQ-182, REQ-186）**: `controlsPlacement` を `'floating-bottom-right'` 一元化、不要 Props 撤去、`helpItems` 追加、`U-17`/`U-25` 基礎部品化、および互換 `wheelBehavior?` Props の非表示受理方針（F-06 解消）を契約化。

## 6. ステータス（v2.5 Rev.2）
- **現在フェーズ**: v2.5 Rev.2 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
