/**
 * IF契約 U-20: UiCommandBar (Rev.1)
 * 参照IF定義書: docs/interfaces/U20-ui-command-bar.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-186
 *
 * 各シート中間レイヤー上部に配置するスリム 1 行コマンドバーの基礎 UI 部品契約。
 * 旧 54px 空ドック帯・多段ツールバー・ボタン羅列を廃止し、
 * 左＝シートタイトル／主操作スロット、右＝検索・絞り込み・追加・メニュー集約スロットを
 * `WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud` 上に 1 行で整列させる。
 */
import type { ReactNode } from 'react';

export interface UiCommandBarProps {
  readonly ariaLabel: string;
  readonly leadingSlot: ReactNode;
  readonly trailingSlot: ReactNode;
  readonly centerSlot?: ReactNode;
  readonly sticky?: boolean;
  readonly testId?: string;
  readonly className?: string;
}
