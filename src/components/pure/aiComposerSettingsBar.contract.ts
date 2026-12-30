/**
 * IF契約 U-13: AiComposerSettingsBar (Rev.1)
 * 参照IF定義書: docs/interfaces/U13-ai-composer-settings-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-155, REQ-156, REQ-162
 *
 * AI 相談チャット欄専用・コンポーザー直下 1 行コンパクト設定バー（モデル選択ポップオーバー・
 * 仮名化送信トグル／クラウド強制ロック＋平文確認ポップオーバー・自動反映トグル）および
 * 入力欄上辺ドラッグによる上方向リサイズハンドルの純粋 UI 部品契約。
 * - パネル上部の肥大グレー設定帯を撤去し、他画面の汎用フォーム部品と独立したチャット専用スリム設計とする
 * - ゼロピル規律準拠、モバイル 44px タッチ領域保証、デスクトップ高密度 1 行収容
 * - Store / Adapter / Hook / 暗黙時刻 / 乱数依存ゼロ（z-index 等もすべて Props 経由）
 */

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
