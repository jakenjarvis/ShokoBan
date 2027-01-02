/**
 * IF契約 U-24: UiSheetTabBar (Rev.2)
 * 参照IF定義書: docs/interfaces/U24-ui-sheet-tab-bar.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-183, REQ-184, REQ-195, REQ-197
 *
 * 中間レイヤー最下部（高さ 44px・`WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud`）に配置する
 * Excel / draw.io 型マルチシートタブバーの純粋基礎 UI 部品契約。
 * - 左ゾーン（永続ワークスペースシート 12 種）：ソリッドカード型・上辺 2px カテゴリ色アクセント・
 *   種別アイコン・任意名称（ダブルクリック／`⋯` で編集）・ドラッグ＆ドロップ並び替え・`＋` シート追加メニュー・
 *   複製・削除（最後 1 枚保護）。
 * - 縦区切り線 `│` を挟んだ右ゾーン（左サイドメニュー専門画面の通常 Web ページタブ）：
 *   破線枠・淡色ドキュメント型・選択時下線・タブ右端 `×` ボタンで完全閉鎖・右ゾーン内 D&D 並び替え。
 * - Rev.2 (REQ-195): 各シートの `⋯` 操作メニューおよび `＋ シート追加` メニューは `U-18`（`layer="foreground"`・
 *   `foregroundGlobalPopover: 45`）により `overflow-x-auto` バー外かつ左サイドバー（`z=35`）前面へポータル展開し、
 *   ビューポート 4 辺へ完全収容する。
 */
import type { UnifiedShellViewId } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  OpenPageTab,
  WorkspaceSheet,
  WorkspaceSheetKind,
  WorkspaceSheetKindDescriptor,
} from '../../domain/graph/workspaceSheetEngine.contract';

export interface UiSheetTabBarProps {
  /** 左ゾーン：永続ワークスペースシート一覧（order 昇順・ライブ仮名マスクは displayTitleResolver で適用） */
  readonly sheets: readonly WorkspaceSheet[];
  readonly activeSheetId: string;
  /** 右ゾーン：セッション一時専門 Web ページタブ一覧 */
  readonly openPageTabs: readonly OpenPageTab[];
  /** 非 null のとき通常 Web ページタブがアクティブ、null のとき永続シートがアクティブ */
  readonly activePageViewId: UnifiedShellViewId | null;
  /** `＋` 追加メニューに表示する全 12 種シート正本カタログ */
  readonly sheetKindCatalog: readonly WorkspaceSheetKindDescriptor[];
  /** ライブ仮名モード対応の表示タイトル解決関数（必須・親が maskText を注入） */
  readonly formatSheetTitle: (rawTitle: string) => string;
  readonly onSelectSheet: (sheetId: string) => void;
  readonly onAddSheet: (sheetKind: WorkspaceSheetKind) => void;
  readonly onRenameSheet: (sheetId: string, nextTitle: string) => void;
  readonly onDuplicateSheet: (sheetId: string) => void;
  readonly onDeleteSheet: (sheetId: string) => void;
  readonly onReorderSheets: (fromIndex: number, toIndex: number) => void;
  readonly onSelectPageTab: (viewId: UnifiedShellViewId) => void;
  readonly onClosePageTab: (viewId: UnifiedShellViewId) => void;
  readonly onReorderPageTabs: (fromIndex: number, toIndex: number) => void;
  readonly testId?: string;
}
