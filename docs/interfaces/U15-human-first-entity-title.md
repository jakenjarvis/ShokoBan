# IF定義書 U-15: HumanFirstEntityTitle（タイトル最優先・控えめ ID・はみ出しゼロ共通表示部品・Rev.2）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/humanFirstEntityTitle.contract.ts`

## 1. 基本属性
- **責務ID**: `U-15`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-174`, `REQ-179`, `REQ-181`, `REQ-187`
- **選択理由（なぜ独立部品か）**: 全 14 箇所以上の画面・検索結果・逆引き一覧・ドロワー・カード見出し・編集窓ヘッダーに重複出現する「短い日本語タイトルを第 1 視覚要素（主役）とし、種別ラベルと極小・低コントラストの統一 ID を後置補助表示する」表現を単一正本部品へ集約し、太字・ブランド色・先頭連結の ID 強調が各画面へ再侵入するのを構造的に防止するため。
- **責務の要約**: 仮名マスク済みの人間向けタイトル・種別ラベル・控えめ補助 ID・表示モード（`inline` / `stacked` / `compact`）・ID 表示フラグを受け取り、タイトル最優先・控えめ後置 ID・ゼロピル・テーマトークン準拠の見出し要素を純粋描画する。
- **非責務 (Non-Responsibilities)**: ライブ仮名マスク変換（呼び出し元コンテナ／`D-19` の責務）、エンティティ参照の解決（`D-05` / `O-02`）、クリック遷移やツールチップ状態管理、法廷提出用の甲/乙号証番号や原本 SHA ハッシュ監査・ゴミ箱完全消去プレビュー等の法務/機械識別専用表示の代替。

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const HUMAN_FIRST_EMPTY_TITLE_FALLBACK = '無題の記録' as const;

export type HumanFirstEntityTitleDisplayMode = 'inline' | 'stacked' | 'compact';

export interface HumanFirstEntityTitleProps {
  /** 仮名マスク済みの人間向け短いタイトル（空または空白のみ時は '無題の記録' へ安全フォールバック） */
  readonly title: string;
  /** 控えめ補助表示用の統一識別子（例: EVT-20250401-0001 / CTX-001）。空白のみ時は ID 要素を描画しない */
  readonly entityId: string;
  /** 種別表示ラベル（例: '出来事' / '前提・背景'）。不要時は明示的に null を渡す */
  readonly kindLabel: string | null;
  /** 配置レイアウトモード: inline（横並び）/ stacked（タイトル下段補助）/ compact（狭幅単行省略） */
  readonly displayMode: HumanFirstEntityTitleDisplayMode;
  /** 極小・低コントラスト補助 ID を表示するか（原則必須指定） */
  readonly showSubtleId: boolean;
}
```
- **入力 (Inputs)**: すべて必須（非オプショナル）の 5 項目（`title`, `entityId`, `kindLabel`, `displayMode`, `showSubtleId`）。呼び出し元が意図せず `kindLabel` や `showSubtleId` を渡し忘れることを TypeScript コンパイラで封殺する。
- **出力 (Outputs)**: 純粋 React 要素（`React.ReactElement`）。
  - **タイトル正規化**: `title.trim()` が空のときは `HUMAN_FIRST_EMPTY_TITLE_FALLBACK`（`'無題の記録'`）を描画する。空タイトル時に `entityId` を太字タイトル代わりへ昇格させてはならない。
  - **第 1 視覚要素（タイトル）＆ 右側文字はみ出し物理ゼロ契約（Rev.2・`REQ-187`）**: 標準本文色（`text-ink` 相当）かつ視認性の高いウェイト（`font-medium` / `font-semibold`）で必ず先頭に配置する。ルート要素へ **`min-w-0 max-w-full overflow-hidden`** を常時付与し、タイトル要素へ **`min-w-0 [overflow-wrap:anywhere]`** および **`title={resolvedTitle}`（全文ホバーツールチップ）** を必須装備する（`compact` は `block truncate`、`stacked` は `line-clamp-2 break-words [overflow-wrap:anywhere]`、`inline` は `min-w-0 break-words [overflow-wrap:anywhere]`）。空白なし 60 文字超の日本語・長大 URL でも右側枠外へはみ出さないことを保証する。
  - **第 2 視覚要素（種別ラベル）**: `kindLabel?.trim()` が非空のときのみ、基礎部品 `UiBadge`（`U-27`）または同等トークンによるゼロピル規律（`rounded` / `rounded-md`・`rounded-full` 禁止・`shrink-0`）の控えめな中立補助チップでタイトルの後方または下段に描画する。
  - **第 3 視覚要素（控えめ補助 ID）**: `showSubtleId === true` かつ `entityId.trim().length > 0` のときのみ、タイトルより必ず後方（`inline`/`compact`）または下段（`stacked`）へ極小・低コントラストのモノスペース（`text-[10px] font-mono text-ink-faint shrink-0` 相当）で描画する。`font-bold`・`font-semibold`・ブランド色（`text-brand-*` / `text-indigo-*` / `text-blue-*` 等）および `[ID]` 先頭連結を絶対に使用しない。
- **想定内エラー**: 例外を一切投げない全関数（Total Component）。空文字・空白・長文・記号/HTML 文字列は React 標準エスケープと安全なフォールバックで描画する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ライブ仮名モード ON 時の `title` マスク適用（`maskText` 済み文字列を渡すこと）。
- 法務・機械例外境界（原本 SHA ハッシュ監査、ゴミ箱完全消去プレビュー、甲/乙号証番号、AI ツール引数）において本部品を使うか専用表示を維持するかの判定。
- クリック時の遷移・フォーカス・編集窓起動などのインタラクション制御。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API・`window.`/`document.` 参照ゼロ。
- 色コード（Hex/`rgba`）直書き禁止・テーマセマンティックトークンのみ使用（ライト／ダーク完全追従）。
- ゼロピル規律（`rounded-full` 禁止）・内部管理 ID（`REQ-*` / `U-*` 等）非露出・`dangerouslySetInnerHTML` 禁止。
- `title.trim() === ''` 時に `entityId` を主表示へ昇格せず、必ず `'無題の記録'` を描画する。
- `showSubtleId === false` または `entityId.trim() === ''` のとき、DOM 内に ID 用 `<span>` を描画しない。
- 狭幅（375px）および 3 段階フォントサイズ（14 / 16 / 19px）で `min-w-0` により横はみ出しゼロを保つ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋 Props 契約完結）。
- **交換境界**: 将来的に種別アイコン併用やコピー機能付きインスペクタ見出しを追加する場合に本部品を拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 各画面の JSX 内で `className="text-[10px] font-mono text-ink-faint"` を手書きコピーして統一する案。② `D-33.formatHumanFirstEntityLabel` の単一文字列出力だけで済ませる案。③ `kindLabel?`・`showSubtleId?`・`displayMode?` をすべてオプショナル `?` にする案。
- **棄却理由**: ① では実際に 10 画面以上で太字青字 ID 強調が再侵入・残存した（`GAP-12`）。② は `<option>` や窓タイトルには適するが、一覧行・カード・検索結果における「タイトル主役 × 控えめ種別 × 極小モノスペース ID」の視覚階層を表現できない。③ は呼び出し元の渡し忘れや意図しない省略を招くため、全 5 Props を原則必須（non-optional）として型レベルで規律を固定した。
- **v2.4 Rev.1 Phase 1 起草（REQ-179 / GAP-12, GAP-15）**: `CHANGE-v2.4` Phase 0C 全画面 UI 影響全数インベントリに基づき新規純粋 UI 部品 `U-15` として起草。

- **v2.4 Rev.1 Phase 3 リファクタリング記録（F-05 解消）**: 利用元部品（`U-02` / `U-04` / `U-07` / `U-09`）側の `displayMode` / `showSubtleId` 規約と全 77 部品索引を同期した。
- **v2.5 Rev.2 Phase 1〜3 改定（REQ-187）**: ルート `min-w-0 max-w-full overflow-hidden`・タイトル `[overflow-wrap:anywhere]`＋`title` 全文ホバーツールチップを標準装備し、空白なし長文タイトルによる右側文字はみ出しを物理ゼロ化した（Phase 3 F-02 解消にて `UiBadge` 正規名へ統一）。

## 6. ステータス（v2.5 Rev.2）
- **現在フェーズ**: v2.5 Rev.2 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
