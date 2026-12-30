/**
 * IF契約 U-23: UiGlobalMessageDock (Rev.1)
 * 参照IF定義書: docs/interfaces/U23-ui-global-message-dock.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-182, REQ-186
 *
 * 最前面レイヤー（`WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock: 38`）の
 * 最上部グローバルメニュー直下に配置し、左サイドメニューの開閉（256px ⇄ 56px）に追従して
 * 左端・幅が自動リサイズ（サイドバーと被りゼロ）する専用メッセージ表示エリアの純粋基礎 UI 部品契約。
 * - 表示モード 3 状態（`expanded`: 1〜3 行相当の最大高 108px＋内部スクロール / `collapsed`: 1 行サマリ / `hidden`: 非表示）
 * - ライブ仮名マスク済みテキストのみ受け取り、解決アクション CTA・個別閉じる・状態切替を提供する。
 */

export type UiGlobalMessageTone = 'info' | 'success' | 'warn' | 'error';

export type UiGlobalMessageDockMode = 'expanded' | 'collapsed' | 'hidden';

export interface UiGlobalMessageItem {
  readonly id: string;
  readonly tone: UiGlobalMessageTone;
  /** 仮名マスク済み本文（内部管理 ID 非含有） */
  readonly text: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly dismissible: boolean;
}

export interface UiGlobalMessageDockProps {
  readonly messages: readonly UiGlobalMessageItem[];
  readonly mode: UiGlobalMessageDockMode;
  readonly onChangeMode: (nextMode: UiGlobalMessageDockMode) => void;
  readonly onDismissMessage: (messageId: string) => void;
  readonly onDismissAll: () => void;
  /** デスクトップ表示時に左サイドメニューと被らないための左オフセット（例: 256 / 56 / 0） */
  readonly sidebarInsetPx: number;
  readonly testId?: string;
}
