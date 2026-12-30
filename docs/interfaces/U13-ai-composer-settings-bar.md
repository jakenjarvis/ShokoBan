# IF定義書 U-13: AiComposerSettingsBar（AIチャット専用コンパクト設定バー＆上辺リサイズハンドル・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/aiComposerSettingsBar.contract.ts`

## 1. 基本属性
- **責務ID**: `U-13`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-155`, `REQ-156`, `REQ-162`
- **選択理由（なぜ独立部品か）**: 従来の AI 相談パネル上部では、汎用フォームと同寸のフル幅 `<select>` と 2 行チェックボックスが大きなグレー帯として居座り、チャット閲覧領域を圧迫していた。またチャット入力欄は下に固定されているのに右下角の標準 `resize-y` でしか高さ変更できず不自然であった。モデル選択・仮名化送信・自動反映を他画面の汎用コントロールとは全く異なるチャット専用 1 行スリムバー（コンポーザー直下配置＋上向きポップオーバー）として独立させ、入力欄上辺ドラッグによる上方向リサイズハンドルと併せて純粋 UI 部品化するため。
- **責務の要約**: チャット入力欄直下の 1 行スリムストリップ（コンパクトモデル選択トリガー＋上向きプロファイル切替/設定直行ポップオーバー、仮名化送信トグル／クラウド強制ロック＋ローカル平文確認上向きポップオーバー、自動反映トグル）を描画する `AiComposerSettingsBar`、および入力エリア最上部の全幅上辺ドラッグ＆キーボード上下矢印＆ダブルクリックリセット対応リサイズハンドル `AiComposerResizeHandle` を純粋描画する。
- **非責務**: プロファイル一覧永続化・現在プロファイル切替のストア保存（`vaultStore`）、リサイズ高さクランプ計算（`D-35.computeComposerHeightPx`）、`localStorage` 永続化・設定画面遷移（上位コンテナ `AiConsultantPanel`）。

## 2. 契約 (Contract)
```ts
export interface AiComposerProfileOption {
  readonly id: string;
  readonly label: string;
  readonly model: string;
  readonly isLocal: boolean;
}

export interface AiComposerSettingsBarProps {
  readonly profiles: readonly AiComposerProfileOption[];
  readonly selectedProfileId: string;
  readonly isCloudProfile: boolean;
  readonly pseudonymizeBeforeSend: boolean;
  readonly autoApplyProposals: boolean;
  readonly popoverZIndex: number;
  readonly disabled?: boolean;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onOpenAiSettings: () => void;
  readonly onChangePseudonymize: (next: boolean) => void;
  readonly onChangeAutoApply: (next: boolean) => void;
}

export interface AiComposerResizeHandleProps {
  readonly heightPx: number;
  readonly minHeightPx: number;
  readonly maxHeightPx: number;
  readonly onResizeHeight: (nextHeightPx: number) => void;
  readonly onResetHeight: () => void;
}
```
- **入力**: 登録済プロファイル選択肢配列・選択中 ID・クラウド判定フラグ・仮名化/自動反映フラグ・ポップオーバー用 `popoverZIndex`（`D-33` `WORKSPACE_LAYER_Z_INDEX.headerPopover`）・無効状態・各変更コールバック、およびリサイズハンドル用現在高/最小高/最大高/変更＆リセットコールバック。
- **出力**: プロファイル選択・AI 設定画面オープン・仮名化 ON/OFF（ローカル OFF 時は上向き確認ポップオーバーで明示承諾後に発火）・自動反映 ON/OFF・上方向ドラッグ/キーボードによる高さ変更・ダブルクリックによる既定高リセットを通知する。
- **レイアウト・操作契約（`REQ-162`）**:
  - **1 行スリムコンポーザー下部バー（`AiComposerSettingsBar`）**:
    - ゼロピル規律準拠（`rounded-full` 禁止・角丸矩形・ヘアライン境界）。モバイル/タッチ端末で `min-h-[44px]`、デスクトップ幅では `lg:min-h-7`（28〜32px）の高密度 1 行表示へ収める。
    - モデル選択は短縮モデル名＋ローカル/クラウド区分アイコンを表示し、クリックで **上向き（`bottom-full mb-1`・`zIndex: popoverZIndex`）** ポップオーバーを展開してプロファイル切替および「AI設定を開く」導線を提供する。
    - 仮名化送信は `isCloudProfile === true` のときクリック不可の「仮名必須」ロック表示とし、`isCloudProfile === false`（ローカル LLM）時は ON→OFF 切替時に上向き確認ポップオーバー（`window.confirm` 禁止）を経由して平文送信の明示同意を得る。
    - 自動反映は 1 クリックトグル（ON/OFF 明確表示・安全 2 段階除外注記の `title` ツールチップ付）。
  - **上辺ドラッグ上方向リサイズハンドル（`AiComposerResizeHandle`）**:
    - 入力エリア最上部の全幅へ水平バー（`cursor-ns-resize`・中央横グリップ・`role="separator"`・`aria-orientation="horizontal"`・`aria-valuenow={heightPx}`・`aria-valuemin={minHeightPx}`・`aria-valuemax={maxHeightPx}`）を配置する。
    - 上方向ドラッグ（`deltaY = startClientY - currentClientY`、上へ動かすほど高さ増加）で `onResizeHeight(startHeight + deltaY)` を通知する。
    - キーボード `ArrowUp`（+24px）/ `ArrowDown`（-24px）/ `Home`（最小）/ `End`（最大）およびダブルクリック（`onResetHeight`）に対応する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 登録済 BYO-AI プロファイル一覧の供給、クラウド/ローカル種別判定、`D-35.computeComposerHeightPx` によるクランプ計算と `WORKSPACE_PREF_STORAGE_KEYS.AI_COMPOSER_HEIGHT_PX` への永続化、AI 設定画面への遷移。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API（`window.confirm` 等）ゼロ。
- `isCloudProfile === true` のときは絶対に `onChangePseudonymize(false)` を発火させない。
- z-index 数値・色コードのハードコード禁止（`popoverZIndex` は Props 経由）。
- ポインタリサイズ時の `pointerup` / `pointercancel` クリーンアップ保証、ゼロピル規律、内部管理 ID 露出ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋 Props 契約完結）。
- **交換境界**: 将来的に推論モード（低/中/高）やコンテキスト添付ボタンをコンポーザー下部バーへ追加する場合に本部品内で独立拡張可能。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① パネル上部の大きなグレー設定帯を少し縮めるだけの場当たり修正。② `<textarea>` の標準 `resize-y`（右下角ハンドル）を維持する案。
- **棄却理由**: モデル・仮名化・自動反映は上部ヘッダーに大きく居座る性質のものではなく入力コンポーザーと一体化したスリム専用部品が適切であり、また下端固定チャット入力欄は上辺を上に引っ張って広げるほうが自然であるため（`REQ-162`）、独立純粋 UI 部品 `U-13` を新設した。

## 6. ステータス（v2.0 Rev.1）
- **現在フェーズ**: v2.0 Rev.1 Phase 9 検収済。
