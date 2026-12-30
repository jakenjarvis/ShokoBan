/**
 * IF契約 U-22: UiOverlayContainers (Rev.1)
 * 参照IF定義書: docs/interfaces/U22-ui-overlay-containers.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-182
 *
 * 手書き `role="dialog"` モーダルや非統一サイドドロワーを禁止するための基礎オーバーレイ部品契約。
 * - `UiModalDialog`: 最前面レイヤー（`WORKSPACE_LAYER_Z_INDEX.foregroundModal`）の中央モーダル。
 * - `UiDrawerPanel`: 中間レイヤー（`WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel`）の左右/下部ドロワー
 *   （最前面 3 要素に絶対に被らず、`overscroll-contain` でキャンバスホイール衝突を遮断）。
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

export interface UiDrawerPanelProps {
  readonly open: boolean;
  readonly side: UiDrawerSide;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly onClose: () => void;
  readonly headerActions?: ReactNode;
  readonly widthPx?: number;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testId?: string;
  readonly className?: string;
}
