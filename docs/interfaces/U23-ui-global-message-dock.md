# IF定義書 U-23: UiGlobalMessageDock（最前面・サイドバー追従メッセージ表示エリア部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiGlobalMessageDock.contract.ts`

## 1. 基本属性
- **責務ID**: `U-23`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-182`, `REQ-186`
- **選択理由**: 旧全幅 Row 2 グローバルバナー（サイドバーへ被る・折りたたみ不可）および各画面上部に乱立していた個別メッセージ帯をすべて廃止し、最前面レイヤーのグローバルメニュー直下・左サイドメニュー右端〜画面右端でサイドバー開閉に追従リサイズする 1〜3 行メッセージドックを一元提供するため。
- **責務の要約**: 仮名マスク済みメッセージ一覧・表示モード 3 状態（`expanded`［1〜3 行・最大 108px］ / `collapsed`［1 行サマリ］ / `hidden`［高さ 0］）・左サイドバー幅オフセット `sidebarInsetPx` を受け取り、サイドバーと絶対に被らないメッセージ表示エリアを `WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock`（38）で純粋描画する。
- **非責務 (Non-Responsibilities)**: メッセージキュー状態保持・自動復帰ルール判定（`AppShell` / `O-05`）、仮名マスク変換（呼び出し元/`D-19`）、業務アクション実行。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiGlobalMessageDock.contract.ts` 定義の `UiGlobalMessageDockProps` を正とする。
- **必須 Props**: `messages`, `mode`, `onChangeMode`, `onDismissMessage`, `onDismissAll`, `sidebarInsetPx`（サイドバー追従リサイズ漏れをコンパイル時封殺）。
- **出力**:
  - `mode === 'hidden'` または `messages.length === 0` のときは `null`（高さ 0・余白占有ゼロ）。
  - `mode === 'collapsed'` 時は 1 行サマリ帯（最新メッセージ 1 行省略＋`全 N 件` バッジ＋「展開」「非表示」ボタン）。
  - `mode === 'expanded'` 時は最大 3 行相当（`max-h-[108px] overflow-y-auto overscroll-contain`）でメッセージ一覧（トーン別色枠・本文・解決 CTA・個別閉じる）＋「折りたたみ」「非表示」ボタンを描画。
  - 配置：`left: sidebarInsetPx`（デスクトップ）・`right: 0`・`top: UNIFIED_SHELL_LAYOUT.headerHeightPx`（52px）・`zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock`（38）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- デスクトップ／モバイル判定および左サイドメニュー開閉幅（`256` / `56` / `0`）の算出と `sidebarInsetPx` 供給。
- 全メッセージ本文への `maskText` 適用、および重大エラー新規発生時の `mode` 自動復帰制御。
- 非表示（`hidden`）状態からの再表示トリガー（最上部グローバルメニュー右端のメッセージ件数ボタン）。

### 3.2 内部不変条件
- サイドバー領域（`0 .. sidebarInsetPx`）へ一切侵入しない。
- `WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock`（38）固定（最前面グローバルナビ 40 背面・中間レイヤーパネル 25 前面）。
- 4 件以上のメッセージでも高さが `UNIFIED_SHELL_LAYOUT.messageDockMaxHeightPx`（108px）を超えず内部スクロールで収容する。
- 全操作ボタン 44px 以上・ゼロピル・テーマトークン準拠・Store/Adapter/DOM グローバル依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`, `UNIFIED_SHELL_LAYOUT`）・`U-17`（`UiButton`, `UiIconButton`）・`U-27`（`UiBadge`）。
- **交換境界**: 将来メッセージ種別フィルタ・履歴ドロワー連動を追加する際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `AppShell.tsx` 内に直接 JSX でバナーを描画し続ける案。
- **棄却理由**: サイドバー開閉追従・3 状態切替・3 行上限スクロール・仮名保護・ライト/ダーク対応を単独単体テスト可能な純粋基礎部品として独立保証するため `U-23` へ抽出した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
