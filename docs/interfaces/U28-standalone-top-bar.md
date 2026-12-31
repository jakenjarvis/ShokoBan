# IF定義書 U-28: StandaloneTopBar（未解錠独立 4 画面共通レスポンシブトップバー・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/standaloneTopBar.contract.ts`

## 1. 基本属性
- **部品ID**: `U-28`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-189`, `REQ-190`
- **選択理由（なぜ独立部品か）**: 未解錠・独立表示の 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）でそれぞれ重複直書きされていた `<header>` が、`375×812` モバイル幅での `+79px` 横はみ出し（`BUG-02`）および画面ごとのテーマ/3 段階文字サイズ操作欠落（`BUG-01` 周辺不整合）を生んでいたため、基礎 UI 部品（`U-17`・`U-18`）のみで構成される単一純粋トップバーへ統一し、全 4 画面のレイアウト・タップ領域・テーマ/文字サイズ操作対称性を構造保証するため。
- **責務の要約**: 未解錠独立画面向けに、ブランド表示（デスクトップ表記／モバイル狭幅簡潔表記）・ライト/ダーク 1 クリック切替・3 段階文字サイズ（`14 / 16 / 19px`）ポップオーバー・任意の副ナビ/主 CTA を、基礎 UI 部品（`U-17` / `U-18`）と `D-30` 正本カタログのみでレスポンシブ 1 行描画する。
- **非責務 (Non-Responsibilities)**:
  - ストア購読（`useVault`）・ローカル保存（`B-17`）・`document.documentElement` 直接書換（`useUiFeedbackSlice` の責務）
  - 独立表示か `AppShell` 組み込み表示かの切替判定（親コンテナ `LandingPage` / `HelpPage` / `ShareGuestViewer` の責務）
  - URL 遷移・履歴操作（`App.tsx` の責務）
  - 解錠後統合シェルの多機能グローバルナビゲーション（`AppShell.tsx` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface StandaloneTopBarAction {
  readonly label: string;
  readonly compactLabel: string;
  readonly ariaLabel: string;
  readonly onClick: () => void;
  readonly icon: ReactNode | null;
}

export interface StandaloneTopBarProps {
  readonly brandTitleFull: string;
  readonly brandTitleCompact: string;
  readonly brandIconSrc: string;
  readonly brandIconAlt: string;
  readonly onBrandClick: (() => void) | null;
  readonly sectionLabel: string | null;
  readonly darkMode: boolean;
  readonly fontSize: DisplayFontSizeKey;
  readonly onToggleDarkMode: () => void;
  readonly onChangeFontSize: (nextFontSize: DisplayFontSizeKey) => void;
  readonly secondaryAction: StandaloneTopBarAction | null;
  readonly primaryAction: StandaloneTopBarAction | null;
  readonly testIdPrefix: string;
}
```
- **入力 (Inputs)**: 全 13 項目（および `StandaloneTopBarAction` 全 5 項目）を **原則必須（非オプショナル `?` 禁止）** とし、該当画面で不要な要素のみ明示的に `null` を渡す。これにより 4 つの親画面すべてで `darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize`・モバイル簡潔表記の渡し漏れを TypeScript コンパイラで機械封殺する。
- **出力 (Outputs)**: 純粋 React 要素（`<header>` ランドマーク要素）。
  - **基礎部品 100% 構成（生基礎タグ 0 件）**:
    - テーマ切替は `UiIconButton`（`U-17`、`ariaLabel` は `darkMode ? 'ライトモードに切替' : 'ダークモードに切替'`、`aria-pressed` 相当の明確なラベル、`min-w-[44px] min-h-[44px]`）。
    - 文字サイズ 3 段階選択は `UiPopoverPanel`（`U-18`、`layer="foreground"`、`placement="bottom-end"`、トリガーは `U-17` `UiButton` `Aa` `min-w-[44px] min-h-[44px]`）内に `D-30` `DISPLAY_FONT_SIZE_CATALOG.map(...)` で 3 選択肢（`小 14px` / `標準 16px` / `大 19px`、各 `min-h-[44px]`・現在選択強調 `active={option.key === fontSize}`）を描画し、選択時に `onChangeFontSize(option.key)` を呼び出してポップオーバーを閉じる。
    - 副ナビ・主 CTA・クリック可能ブランドはいずれも `U-17` `UiButton` のみを使用し、生 `<button>` / `<select>` / `<input>` / `<textarea>` を 1 件も記述しない。
  - **レスポンシブ 1 行 ＆ `375×812` 横はみ出し 0px 保証**:
    - `<header>` は `.chrome-topbar sticky top-0 w-full max-w-full` および `zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav` を適用し、高さを `50〜58px`（`375×812` 占有率 `<= 7.2%`、上限 `15%` 厳守）へ収める。
    - 左ブランド領域は `min-w-0 flex-1` かつ狭幅（`< 640px`）で `brandTitleCompact`（例：`証拠番`）、広幅（`>= 640px`）で `brandTitleFull`（例：`証拠番（ShokoBan）`）を表示し、長文時でも `truncate` で右側を押し出さない。`sectionLabel` は狭幅で折り返し・押し出しを起こさないよう `hidden sm:inline`（または十分な余裕時のみ控えめ表示）とする。
    - 右アクション領域は `shrink-0 flex items-center gap-1 sm:gap-2` で構成し、副ナビ・主 CTA は狭幅で `compactLabel`、広幅で `label` を `whitespace-nowrap` 表示する。全操作ボタンは `>= 44×44px` を満たす。
  - **決定論 `data-testid` 契約（`testIdPrefix` 派生・単体／E2E セレクタ統一）**:
    - ルート `<header>`: `${testIdPrefix}`
    - ブランド要素（ボタンまたは見出しラッパ）: `${testIdPrefix}-brand`
    - 補助セクションラベル（非空時のみ描画）: `${testIdPrefix}-section-label`
    - ライト／ダーク 1 クリック切替ボタン: `${testIdPrefix}-theme-toggle`
    - 文字サイズ 3 段階ポップオーバートリガーボタン: `${testIdPrefix}-font-size-trigger`
    - 文字サイズポップオーバー本体（開時のみ描画）: `${testIdPrefix}-font-size-popover`
    - 各文字サイズ選択肢（`sm` / `md` / `lg`）: `${testIdPrefix}-font-size-option-${option.key}`
    - 副ナビゲーションボタン（`secondaryAction !== null` 時のみ描画）: `${testIdPrefix}-secondary-action`
    - 主 CTA ボタン（`primaryAction !== null` 時のみ描画）: `${testIdPrefix}-primary-action`
- **想定内エラー**: 例外を一切投げない全関数（Total Component）。空文字 `brandTitleCompact` の場合は `brandTitleFull` へフォールバックし、空 `sectionLabel`（空白のみ）は描画しない。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 親コンテナ（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）は独立表示時（`!embeddedInUnifiedShell`）のみ本部品を描画し、解錠後 `AppShell` 組み込み表示時は描画しないこと（二重ヘッダー防止）。
- `onToggleDarkMode` / `onChangeFontSize` は未解錠状態でも即座にストアおよび DOM・ローカル非機密プリファレンス（`B-17`）へ反映するハンドラを渡すこと。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、`window.` / `document.` / `localStorage` / 暗黙時刻・乱数 / 禁止ブラウザ API ゼロ。
- 生基礎 HTML コントロール（`<button>` / `<input>` / `<select>` / `<textarea>`）ゼロ（`U-17` / `U-18` のみ使用し、`UI_FOUNDATION_STAGE1_ALLOWLIST` へ一切追加しない）。
- `D-30` `DISPLAY_FONT_SIZE_CATALOG` の `.map()` 描画を強制し、文字サイズ選択肢を手書きハードコードしない。
- `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav` および `UiPopoverPanel` `layer="foreground"` を使用し、生 z-index・生 HEX/rgba 色コード・`rounded-full`・`border-l-4`・内部管理 ID（`REQ-*` / `U-*` 等）を一切使用しない。
- ポップオーバー開閉状態は純粋なローカル UI 状態（`useState<boolean>`）のみで管理し、項目選択・Esc・外側クリック（`U-18` 標準機能）で確実に閉じる。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-30`（`DisplayFontSizeKey`, `DISPLAY_FONT_SIZE_CATALOG`）、`D-33`（`WORKSPACE_LAYER_Z_INDEX`）、`U-17`（`UiButton`, `UiIconButton`）、`U-18`（`UiPopoverPanel`）。
- **交換境界**: 未解錠独立画面のヘッダー共通仕様（例：言語切替や追加ユーティリティ項目の導入）を拡張・刷新する場合に本部品のみ改修・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `LandingPage.tsx` の `<header>` CSS クラスだけ局所修正し、`HelpPage` / `VaultGateScreen` / `ShareGuestViewer` の重複 `<header>` を放置する案。② `AppShell.tsx` の多機能解錠後ヘッダーを未解錠画面へ流用する案。③ `fontSize` / `onChangeFontSize` をオプショナル `?` Props にする案。
- **棄却理由**: ① では `HelpPage` / `ShareGuestViewer` にテーマ/文字サイズ切替が欠落したままとなり、`375×812` 横溢れが再発する。② は事案切替・仮名モード・自動ロック等、解錠後専用要素が未解錠画面へ混入し情報設計を壊す。③ は 4 親画面のいずれかでの配線漏れを型検査で見逃す。全 13 Props を必須とした純粋 UI 部品 `U-28` として分離することで、4 画面の完全対称性と型安全を同時に達成した。
- **v2.6 Phase 3 リファクタリング記録（F-04 解消）**: `testIdPrefix` から決定論的に導出される全 9 種 `data-testid` 接尾辞規約を明文化し、Phase 4C/5 の単体テストおよび Playwright 実ブラウザ E2E テストのセレクタを一意化した。

## 6. ステータス（v2.6 Rev.1）
- **現在フェーズ**: v2.6 Rev.1 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
