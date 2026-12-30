/**
 * IF契約 U-27: UiBadge & UiSvgClippedText (Rev.1)
 * 参照IF定義書: docs/interfaces/U27-ui-badge-and-svg-text.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-187
 *
 * ゼロピル統一バッジ `UiBadge` と、全 SVG 図表（時系列スイムレーン・ガントバー・曖昧帯・
 * イベントカード・組織図ノード・囲み枠・相関図・エゴネットワーク・エッジラベル）から
 * テキストの右側 はみ出しを物理的に根絶する `UiSvgClippedText` の純粋基礎 UI 部品契約。
 * - `UiSvgClippedText` は一意な `<clipPath>` 矩形＋実幅推定による省略（`…`）＋`<title>` 全文ツールチップを標準付与する。
 */

export type UiBadgeTone = 'neutral' | 'brand' | 'success' | 'warn' | 'danger' | 'info';

export interface UiBadgeProps {
  readonly label: string;
  readonly tone: UiBadgeTone;
  readonly title?: string;
  readonly testId?: string;
  readonly className?: string;
}

export interface UiSvgClippedTextProps {
  /** 表示文字列（ライブ仮名適用済） */
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** クリップ＆省略を適用する最大幅（px・正値必須） */
  readonly maxWidthPx: number;
  readonly fontSizePx: number;
  readonly fill: string;
  readonly fontWeight?: 400 | 500 | 600 | 700;
  readonly textAnchor?: 'start' | 'middle' | 'end';
  readonly dominantBaseline?: 'auto' | 'middle' | 'central' | 'hanging';
  /** クリップ領域の縦高さ（px・省略時は fontSizePx * 1.6） */
  readonly clipHeightPx?: number;
  /** ホバー時 `<title>` に表示する全文（省略時は `text` 全文） */
  readonly fullTooltipText?: string;
  /** 任意の一意クリップ ID 接頭辞（未指定時は React useId で決定論生成） */
  readonly clipIdPrefix?: string;
  readonly testId?: string;
}

export const SVG_TEXT_ASCII_WIDTH_RATIO = 0.58 as const;
export const SVG_TEXT_FULLWIDTH_WIDTH_RATIO = 1.0 as const;
export const SVG_TEXT_ELLIPSIS_WIDTH_RATIO = 0.9 as const;

/**
 * 純粋ヘルパー関数シグネチャ契約（実装は UiBadgeAndSvgText.tsx で提供）：
 * SVG 最大幅（px）とフォントサイズ（px）から安全省略文字列を決定論算出する。
 */
export type TruncateSvgTextToWidthFn = (
  text: string,
  maxWidthPx: number,
  fontSizePx: number,
) => string;
