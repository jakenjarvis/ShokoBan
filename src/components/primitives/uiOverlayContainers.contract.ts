/**
 * IF契約 U-22: UiOverlayContainers (Rev.2)
 * 参照IF定義書: docs/interfaces/U22-ui-overlay-containers.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-182, REQ-195, REQ-197
 *
 * 手書き `role="dialog"` モーダルや非統一サイドドロワーを禁止するための基礎オーバーレイ部品契約。
 * - `UiModalDialog`: 最前面レイヤー（`WORKSPACE_LAYER_Z_INDEX.foregroundModal: 50`）の中央モーダル。
 * - `UiDrawerPanel`: 必須 `layer: 'middle' | 'foreground'` に応じて
 *   - `'middle'`: 中間レイヤー（`WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel: 25`・ワークスペース内補助ドロワー/右 AI パネル向け、最前面 3 要素に被らない）
 *   - `'foreground'`: 最前面モバイル/オーバーレイドロワー（`WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover: 45`・`position: fixed`＋外側クリック閉鎖バックドロップ付き、モバイル上部ヘッダー/下部タブバー `z=40` より前面に展開）
 *   を描画し、`overscroll-contain` と `data-overlay-scroll-container="true"` でキャンバスホイール衝突を遮断する。
 */
import type { ReactNode } from 'react';

export type UiModalSize = 'sm' | 'md' | 'lg' | 'xl';

export interface UiModalDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly size: UiModalSize;
  readonly onClose: () => void;
  readonly closeOnBackdropClick?: boolean;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testId?: string;
}

export type UiDrawerSide = 'left' | 'right' | 'bottom';

export type UiDrawerLayer = 'middle' | 'foreground';

export interface UiDrawerPanelProps {
  readonly open: boolean;
  readonly side: UiDrawerSide;
  /** 必須（非オプショナル）：中間レイヤー（`canvasMiddlePanel: 25`）か最前面モバイル/オーバーレイ（`foregroundGlobalPopover: 45`）かを明示指定する */
  readonly layer: UiDrawerLayer;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly onClose: () => void;
  /** `layer === 'foreground'` 時の外側バックドロップクリック閉鎖可否（既定 `true`） */
  readonly closeOnBackdropClick?: boolean;
  readonly headerActions?: ReactNode;
  readonly widthPx?: number;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testId?: string;
  readonly className?: string;
}
