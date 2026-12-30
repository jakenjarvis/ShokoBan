/**
 * IF契約 U-15: HumanFirstEntityTitle (Rev.2)
 * 参照IF定義書: docs/interfaces/U15-human-first-entity-title.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-174, REQ-179, REQ-187
 *
 * 全画面のエンティティ行・カード見出し・横断検索結果・逆引き一覧・ドロワー一覧で
 * 「短い日本語タイトルを最優先（主役）とし、種別ラベルと極小・低コントラストの統一 ID を
 * 後置補助表示する」表現を一元保証する純粋 UI 部品契約。
 * - 全 5 Props を原則必須（non-optional）とし、親コンテナでの渡し忘れを型レベルで封殺する。
 * - 空タイトル時は `entityId` を主表示へ昇格させず `HUMAN_FIRST_EMPTY_TITLE_FALLBACK`（'無題の記録'）を表示する。
 * - Rev.2 (REQ-187): 全 `displayMode` でルートへ `min-w-0 max-w-full overflow-hidden`・タイトルへ
 *   `[overflow-wrap:anywhere]`＋最大行数クランプ＋`title` 全文ホバーツールチップを標準装備し、
 *   空白なし 60 文字超の長文タイトル・URL による右側 はみ出しを物理的にゼロ化する。
 * - ゼロピル規律（rounded-full 禁止）・テーマセマンティックトークン使用・Hex/rgba 直書き禁止。
 */

export const HUMAN_FIRST_EMPTY_TITLE_FALLBACK = '無題の記録' as const;

export type HumanFirstEntityTitleDisplayMode = 'inline' | 'stacked' | 'compact';

export interface HumanFirstEntityTitleProps {
  /** ライブ仮名適用済みの人間向け短いタイトル（空または空白のみ時は '無題の記録' へ安全フォールバック） */
  readonly title: string;
  /** 控えめ補助表示用の統一識別子（例: EVT-20250401-0001 / CTX-001）。空白のみ時は ID 要素を描画しない */
  readonly entityId: string;
  /** 種別表示ラベル（例: '出来事' / '前提・背景'）。不要時は明示的に null を渡す */
  readonly kindLabel: string | null;
  /** 配置レイアウトモード: inline（横並び）/ stacked（タイトル下段補助）/ compact（狭幅単行省略） */
  readonly displayMode: HumanFirstEntityTitleDisplayMode;
  /** 極小・低コントラスト補助 ID（text-[10px] font-mono text-ink-faint 相当）を表示するか */
  readonly showSubtleId: boolean;
}
