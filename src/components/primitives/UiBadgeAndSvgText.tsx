/**
 * 純粋基礎 UI 部品: UiBadge & UiSvgClippedText
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { type JSX, useId } from 'react';
import {
  SVG_TEXT_ASCII_WIDTH_RATIO,
  SVG_TEXT_ELLIPSIS_WIDTH_RATIO,
  SVG_TEXT_FULLWIDTH_WIDTH_RATIO,
  type UiBadgeProps,
  type UiBadgeTone,
  type UiSvgClippedTextProps,
} from './uiBadgeAndSvgText.contract';

const BADGE_TONE_CLASS_MAP: Readonly<Record<UiBadgeTone, string>> = {
  neutral:
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  brand:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  warn: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  danger:
    'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
  info: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
};

export function UiBadge({ label, tone, title, testId, className }: UiBadgeProps): JSX.Element {
  return (
    <span
      title={title ?? label}
      data-testid={testId}
      className={[
        'inline-flex max-w-full items-center truncate rounded border px-1.5 py-0.5 text-[11px] font-medium leading-tight',
        BADGE_TONE_CLASS_MAP[tone],
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {label}
    </span>
  );
}

function estimateCodePointWidthPx(ch: string, fontSizePx: number): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code <= 0x7f) {
    return fontSizePx * SVG_TEXT_ASCII_WIDTH_RATIO;
  }
  return fontSizePx * SVG_TEXT_FULLWIDTH_WIDTH_RATIO;
}

export function truncateSvgTextToWidth(
  text: string,
  maxWidthPx: number,
  fontSizePx: number,
): string {
  if (
    typeof text !== 'string' ||
    text.length === 0 ||
    !Number.isFinite(maxWidthPx) ||
    maxWidthPx <= 0 ||
    !Number.isFinite(fontSizePx) ||
    fontSizePx <= 0
  ) {
    return '';
  }

  const chars = Array.from(text);
  let totalWidth = 0;
  for (const ch of chars) {
    totalWidth += estimateCodePointWidthPx(ch, fontSizePx);
  }
  if (totalWidth <= maxWidthPx) {
    return text;
  }

  const ellipsisWidth = fontSizePx * SVG_TEXT_ELLIPSIS_WIDTH_RATIO;
  const budget = maxWidthPx - ellipsisWidth;
  if (budget <= 0) {
    return '…';
  }

  let acc = 0;
  const kept: string[] = [];
  for (const ch of chars) {
    const chWidth = estimateCodePointWidthPx(ch, fontSizePx);
    if (acc + chWidth > budget) {
      break;
    }
    acc += chWidth;
    kept.push(ch);
  }
  return `${kept.join('')}…`;
}

export function UiSvgClippedText({
  text,
  x,
  y,
  maxWidthPx,
  fontSizePx,
  fill,
  fontWeight = 500,
  textAnchor = 'start',
  dominantBaseline = 'auto',
  clipHeightPx,
  fullTooltipText,
  clipIdPrefix,
  testId,
}: UiSvgClippedTextProps): JSX.Element {
  const reactId = useId();
  const safePrefix = (clipIdPrefix ?? 'svg-clip').replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `${safePrefix}-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const safeWidth = Number.isFinite(maxWidthPx) && maxWidthPx > 0 ? Math.round(maxWidthPx) : 1;
  const safeFontSize = Number.isFinite(fontSizePx) && fontSizePx > 0 ? fontSizePx : 12;
  const safeHeight =
    typeof clipHeightPx === 'number' && Number.isFinite(clipHeightPx) && clipHeightPx > 0
      ? clipHeightPx
      : Math.ceil(safeFontSize * 1.6);

  const clipX =
    textAnchor === 'middle' ? x - safeWidth / 2 : textAnchor === 'end' ? x - safeWidth : x;
  const clipY =
    dominantBaseline === 'hanging'
      ? y - 2
      : dominantBaseline === 'middle' || dominantBaseline === 'central'
        ? y - safeHeight / 2
        : y - safeHeight * 0.8;

  const displayText = truncateSvgTextToWidth(text, safeWidth, safeFontSize);
  const tooltip = fullTooltipText ?? text;

  return (
    <g data-testid={testId}>
      <defs>
        <clipPath id={clipId}>
          <rect x={clipX} y={clipY} width={safeWidth} height={safeHeight} />
        </clipPath>
      </defs>
      <text
        x={x}
        y={y}
        fill={fill}
        fontSize={safeFontSize}
        fontWeight={fontWeight}
        textAnchor={textAnchor}
        dominantBaseline={dominantBaseline}
        clipPath={`url(#${clipId})`}
      >
        {displayText}
        <title>{tooltip}</title>
      </text>
    </g>
  );
}
