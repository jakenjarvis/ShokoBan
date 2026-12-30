# IF定義書 U-25: UiFeedbackPrimitives（局所通知・空状態・操作ヒントポップオーバー部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiFeedbackPrimitives.contract.ts`

## 1. 基本属性
- **責務ID**: `U-25`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-186`
- **選択理由**: 各画面上部の常設操作説明文（`ドラッグ移動 · ホイール拡大縮小…` 等）や不統一な 0 件表示・局所フォームエラーを廃止し、`UiNoticeBanner`（局所専用）・`UiEmptyState`（回復 CTA 付 0 件案内）・`UiHelpPopover`（`?` 押下時のみ開くヒント）の 3 基礎フィードバック部品へ統一するため。
- **責務の要約**: フォーム内局所通知 `UiNoticeBanner`、回復導線付 0 件案内 `UiEmptyState`、オンデマンド操作ヒント `UiHelpPopover` を純粋描画する。
- **非責務 (Non-Responsibilities)**: グローバル通知キュー管理（`U-23` / `O-05`）、画面最上部への常設説明帯の代替利用。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiFeedbackPrimitives.contract.ts` 定義の 3 インターフェースを正とする。
- `UiNoticeBanner`: 必須 `tone`, `message`。
- `UiEmptyState`: 必須 `title`, `description`, `actions`（回復 CTA 配列）。
- `UiHelpPopover`: 必須 `ariaLabel`, `title`, `items`, `placement`, `layer`（初期状態は必ず閉じた `?` アイコンボタンのみ表示し常時占有ゼロ）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- 仮名マスク済みテキストおよび回復 CTA ハンドラの供給。
### 3.2 内部不変条件
- `UiHelpPopover` は `U-18`（`UiPopoverPanel`）＋`U-17`（`UiIconButton`）で構成し、開くまでキャンバス空間を一切圧迫しない。
- 全ボタン 44px 以上・ゼロピル・テーマトークン準拠・Store/Adapter/DOM グローバル依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `U-17`（`UiButton`, `UiIconButton`）・`U-18`（`UiPopoverPanel`）。
- **交換境界**: 全画面の空状態イラストや操作ヒント体系を一括更新する単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: キャンバス上部に短い 1 行ヒントを残す案。
- **棄却理由**: ユーザーから「場所を取りすぎている上部メニュー・メッセージを撤去しキャンバスを広く使いたい」と明確指示があり、ヒントは `?` ポップオーバーへ完全集約した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
