/**
 * IF契約 U-28: StandaloneTopBar (Rev.1)
 * 参照IF定義書: docs/interfaces/U28-standalone-top-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-189, REQ-190
 *
 * 未解錠・独立 4 画面（LandingPage / HelpPage / VaultGateScreen / ShareGuestViewer）で
 * 共通使用するレスポンシブ 1 行トップバー純粋 UI 部品契約。
 * すべての Props を必須（非オプショナル）とし、親画面でのテーマ/文字サイズ配線漏れを
 * TypeScript コンパイラで機械封殺する。
 */
import type { ReactNode } from 'react';
import type { DisplayFontSizeKey } from '../../domain/config/vaultConfigPolicy.contract';

export interface StandaloneTopBarAction {
  /** デスクトップ幅（>= 640px）向けボタン表示ラベル */
  readonly label: string;
  /** モバイル狭幅（< 640px）向け簡潔ラベル（375px 横はみ出し 0px 保証用） */
  readonly compactLabel: string;
  /** アクセシビリティ用ラベル（非空必須） */
  readonly ariaLabel: string;
  /** クリック時コールバック */
  readonly onClick: () => void;
  /** 先頭アイコン（不要時は明示的に null を渡す） */
  readonly icon: ReactNode | null;
}

export interface StandaloneTopBarProps {
  /** デスクトップ幅（>= 640px）向けブランド表記（例: '証拠番（ShokoBan）'） */
  readonly brandTitleFull: string;
  /** モバイル狭幅（< 640px）向け簡潔ブランド表記（例: '証拠番'） */
  readonly brandTitleCompact: string;
  /** ブランドアイコン画像パス（例: '/icon.svg'） */
  readonly brandIconSrc: string;
  /** ブランドアイコン代替テキスト（装飾時は '' または適切な alt） */
  readonly brandIconAlt: string;
  /** ブランド領域クリック時の遷移先コールバック（遷移不要画面では明示的に null を渡す） */
  readonly onBrandClick: (() => void) | null;
  /** ブランド横に補助表示する画面セクション名（例: 'ヘルプ'・不要時は明示的に null） */
  readonly sectionLabel: string | null;
  /** 現在のダークモード状態（必須・未解錠時も即時反映） */
  readonly darkMode: boolean;
  /** 現在の 3 段階文字サイズ（'sm' | 'md' | 'lg'・必須） */
  readonly fontSize: DisplayFontSizeKey;
  /** ライト／ダーク 1 クリック切替コールバック（必須） */
  readonly onToggleDarkMode: () => void;
  /** 文字サイズ変更コールバック（必須） */
  readonly onChangeFontSize: (nextFontSize: DisplayFontSizeKey) => void;
  /** 副ナビゲーション操作（例: ヘルプ／トップに戻る・不要時は明示的に null） */
  readonly secondaryAction: StandaloneTopBarAction | null;
  /** 主アクション CTA（例: はじめる／金庫を開く・不要時は明示的に null） */
  readonly primaryAction: StandaloneTopBarAction | null;
  /** E2E / 単体テスト用の安定した data-testid 接頭辞（例: 'landing-topbar'） */
  readonly testIdPrefix: string;
}
