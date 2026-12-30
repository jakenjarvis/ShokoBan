# IF定義書 U-27: UiBadge ＆ UiSvgClippedText（ゼロピル統一バッジ ＆ SVG クリップ省略テキスト部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiBadgeAndSvgText.contract.ts`

## 1. 基本属性
- **責務ID**: `U-27`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-187`
- **選択理由**: ゼロピル規律に準拠した統一ステータス/件数バッジ `UiBadge` を提供するとともに、これまで `<clipPath>` がゼロで長文タイトルが右枠や `▾` ボタンを突き抜けていた全 SVG 図表（時系列・組織図・相関図・エゴネットワーク・エッジラベル）のテキスト描画を、`<clipPath>`＋実幅ベース省略＋`<title>` 全文ツールチップ内蔵の単一基礎部品 `UiSvgClippedText` へ完全統一するため。
- **責務の要約**: 6 トーン統一ゼロピルバッジ `UiBadge`、および任意 SVG 領域幅 `maxWidthPx` 内へ物理的にクリップ＆実幅省略しつつ全文 `<title>` を保持する `UiSvgClippedText`（および純粋省略関数 `truncateSvgTextToWidth`）を提供する。
- **非責務 (Non-Responsibilities)**: SVG レイアウト座標計算（`D-34`）、仮名マスク変換（呼び出し元/`D-19`）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiBadgeAndSvgText.contract.ts` 定義の `UiBadgeProps` / `UiSvgClippedTextProps` / `TruncateSvgTextToWidthFn` を正とする。
- `UiBadge`: 必須 `label`, `tone`（`'neutral' | 'brand' | 'success' | 'warn' | 'danger' | 'info'`）。`rounded`（非ピル）＋`max-w-full truncate`。
- `UiSvgClippedText`: 必須 `text`, `x`, `y`, `maxWidthPx`, `fontSizePx`, `fill`。
  - 内部で一意 ID（React `useId()` ベース、`Math.random()` 禁止）の `<defs><clipPath id={clipId}><rect ... width={safeMaxWidth} ... /></clipPath></defs>` と `<text clipPath={`url(#${clipId})`} ...><title>{fullTooltipText ?? text}</title>{truncated}</text>` を描画する。
  - `textAnchor === 'middle'` 時はクリップ矩形 `x = x - safeMaxWidth / 2`、`textAnchor === 'end'` 時は `x = x - safeMaxWidth`、`start`（既定）時は `x = x` とする。
  - `truncateSvgTextToWidth(text, maxWidthPx, fontSizePx)`: ASCII 可視文字 `0.58 * fontSizePx`、それ以外（全角日本語等）`1.0 * fontSizePx`、省略記号 `…` を `0.9 * fontSizePx` として `maxWidthPx` 以下へ決定論的に収める。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- SVG テーマトークン（`D-33.resolvePerspectiveSvgThemeTokens`）由来の `fill` 色と仮名マスク済 `text` の供給。
### 3.2 内部不変条件
- `maxWidthPx <= 0` や `NaN`・負値でも例外を投げず安全に空描画／クランプする。
- `<clipPath>` の `<rect width>` は常に `maxWidthPx` 以下であり、文字が物理的に右枠外へ描画されない。
- `<title>` には必ず省略前の全文（`fullTooltipText ?? text`）を保持し、ホバー時に情報損失ゼロとする。
- `rounded-full`・Hex/`rgba` 直書き・`Math.random()`・Store/Adapter 依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋基礎部品）。
- **交換境界**: 将来 SVG 複数行ラップ（`<tspan>` 2 行折返し）へ拡張する際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 各 SVG コンポーネントで `.slice(0, 16)` のような固定文字数切り詰めを行う案。
- **棄却理由**: 全角 16 文字と半角 16 文字では幅が約 1.7 倍異なり、さらにフォントサイズ拡大（19px）時に右はみ出し・`▾` 重なりが発生していた。`<clipPath>`＋全角/半角幅推定＋`<title>` の 3 重防御を基礎部品として一元化した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
