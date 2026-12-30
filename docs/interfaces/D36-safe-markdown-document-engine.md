# IF定義書: D-36 SafeMarkdownDocumentEngine (Rev.1)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-36`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-document`
- **目標契約ファイル**: `src/domain/document/safeMarkdownDocumentEngine.contract.ts`
- **選択理由**: AI 相談チャット（`AiConsultantPanel` / `AiConsultantLogViewer`）の発言内容を `dangerouslySetInnerHTML` を一切使わずに安全に Markdown 構造化表示するため、Markdown ブロック/インライン構文解析・リンク URL スキーム無害化・生 HTML テキスト中立化を React DOM 描画から分離し、純粋関数として網羅テスト可能にするため。
- **責務の要約**: Markdown テキストを入力として、`dangerouslySetInnerHTML` 不要で React 仮想 DOM へ直接描画できる型安全なブロック/インライン AST（見出し・段落・太字/斜体/取消線・インラインコード・フェンスドコードブロック・箇条書き/番号付きリスト・引用・水平線・GFM テーブル・安全な `http:`/`https:` リンク）を決定論的に構築し、生 HTML タグおよび危険スキームリンクを無害なテキストとして中立化する。
- **非責務 (Non-Responsibilities)**:
  - React コンポーネント描画・プレビュー⇄ソース切替 UI 状態・クリップボードコピー I/O（`SafeMarkdownContent.tsx` / `AiConsultantPanel.tsx` / `AiConsultantLogViewer.tsx` の責務）
  - ライブ仮名モードでの実名マスク適用（呼び出し元が `D-19` / `maskText` 適用済テキストを渡す責務）
  - 文書版差分（Diff）や ID 引用置換（`D-10` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
import type { Result } from '../common/contracts';

export const SAFE_MARKDOWN_MAX_INPUT_CHARS = 200_000 as const;
export const SAFE_MARKDOWN_MAX_NESTING_DEPTH = 8 as const;

export type MarkdownInlineNode =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'strong'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'emphasis'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'strikethrough'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'inline-code'; readonly code: string }
  | {
      readonly kind: 'link';
      readonly href: string;
      readonly children: readonly MarkdownInlineNode[];
    }
  | { readonly kind: 'line-break' };

export type MarkdownTableAlignment = 'left' | 'center' | 'right' | null;

export interface MarkdownListItemNode {
  readonly children: readonly MarkdownInlineNode[];
  readonly subBlocks?: readonly MarkdownBlockNode[];
}

export type MarkdownBlockNode =
  | {
      readonly kind: 'heading';
      readonly level: 1 | 2 | 3 | 4 | 5 | 6;
      readonly children: readonly MarkdownInlineNode[];
    }
  | {
      readonly kind: 'paragraph';
      readonly children: readonly MarkdownInlineNode[];
    }
  | {
      readonly kind: 'code-block';
      readonly language: string | null;
      readonly code: string;
    }
  | {
      readonly kind: 'blockquote';
      readonly blocks: readonly MarkdownBlockNode[];
    }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly MarkdownListItemNode[];
    }
  | {
      readonly kind: 'table';
      readonly alignments: readonly MarkdownTableAlignment[];
      readonly headers: readonly (readonly MarkdownInlineNode[])[];
      readonly rows: readonly (readonly (readonly MarkdownInlineNode[])[])[];
    }
  | {
      readonly kind: 'thematic-break';
    };

export interface SafeMarkdownDocument {
  readonly blocks: readonly MarkdownBlockNode[];
  readonly rawLength: number;
  readonly neutralizedUnsafeLinkCount: number;
}

export interface SafeMarkdownDocumentEngine {
  parseMarkdown(rawMarkdown: string): Result<SafeMarkdownDocument>;
  sanitizeLinkUrl(rawUrl: string): string | null;
}
```
- **入力 (Inputs)**: Markdown 原文文字列（`rawMarkdown`）またはリンク候補 URL 文字列（`rawUrl`）。
- **出力 (Outputs)**: 型安全なブロック/インライン AST（`SafeMarkdownDocument`）および無害化された安全な `http:`/`https:` URL（または拒否時 `null`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `rawMarkdown` が文字列でない場合（`field: 'rawMarkdown'`）。
  - `SIZE_LIMIT_EXCEEDED`: `rawMarkdown.length > SAFE_MARKDOWN_MAX_INPUT_CHARS`（200,000 文字超過、`field: 'rawMarkdown'`）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ライブ仮名表示 ON 時は、呼び出し元（UI）が `maskText` 適用済みの Markdown テキストを `parseMarkdown` へ渡すこと。
- UI コンポーネント（`SafeMarkdownContent`）は `parseMarkdown` が返した AST を React 要素として安全に描画し、リンクには `rel="noopener noreferrer"` を付与し、`dangerouslySetInnerHTML` を一切使用しないこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **XSS ゼロ・生 HTML 中立化**:
   - `<script>...</script>`, `<img onerror=...>`, `<iframe ...>`, `<b>...</b>` を含む一切の生 HTML タグを解釈せず、通常のリテラルテキストノード（`kind: 'text'`）として保持する。
2. **厳格 URL スキーム許可リスト (`sanitizeLinkUrl`)**:
   - トリムおよび制御文字除去後、厳密に `https://` または `http://` スキームかつ `new URL(...)` で解析可能な URL のみ受理する。
   - `javascript:`, `vbscript:`, `data:`, `file:`, `blob:`, 相対スキーム（`//evil.example`）, 空白/制御文字混入（`java\tscript:`）はすべて `null` を返す。
   - Markdown リンク `[label](unsafeUrl)` の `sanitizeLinkUrl(unsafeUrl)` が `null` の場合、`kind: 'link'` ノードを生成せず、リンクテキスト（`children`）のみを通常インラインノードへ展開し `neutralizedUnsafeLinkCount` を +1 カウントする。
3. **対応構文の決定論パース**:
   - 改行は `\r\n` / `\r` を `\n` へ正規化する。空文字列・空白のみ入力は `{ blocks: [], rawLength, neutralizedUnsafeLinkCount: 0 }` を返す。
   - **見出し**: 行頭 `#` 1〜6 個＋空白 1 個以上（ATX 見出し）。
   - **フェンスドコードブロック**: 行頭 ```` ``` ```` または `~~~`（言語タグ任意）。内部テキストはインライン解析せず生文字列として保持。未閉鎖フェンスは末尾までをコードブロックとして安全に閉じる。
   - **水平線**: `---`, `***`, `___`（空白許容、3 文字以上）。
   - **引用**: 行頭 `>`（ネストは `SAFE_MARKDOWN_MAX_NESTING_DEPTH = 8` で打ち切り、それ以上は段落テキストへ安全フォールバックしてスタックオーバーフローを防止）。
   - **リスト**: 箇条書き（`- `, `* `, `+ `）および番号付き（`1. `, `2) ` 等、`start` 保持）。インデントによるネストは最大深さ `8` まで。
   - **GFM テーブル**: ヘッダ行（`|` 区切り）＋区切り行（`---`, `:---`, `:---:`, `---:`）＋0 行以上のデータ行。列数はヘッダ列数に合わせて不足セルを空配列で補完・超過セルを安全に切り詰める。
   - **インライン要素**: インラインコード（`` `code` ``）、安全リンク（`[text](url)`）、太字（`**text**` / `__text__`）、斜体（`*text*` / `_text_`）、取消線（`~~text~~`）、ハード改行（末尾半角スペース 2 個以上または `\`＋改行）。未閉鎖の区切り記号は通常テキストとして安全に出力し、ReDoS（指数バックトラック正規表現）を構造的に回避する線形走査アルゴリズムを採用する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（完全純粋・ゼロ I/O・外部依存ゼロ）。
- **交換境界**: 将来的に数式ブロックや脚注構文を追加する場合は、AST ノード共用体を拡張しつつ XSS・ReDoS 不変条件を維持する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `marked` や `markdown-it` で HTML 文字列を生成し `dangerouslySetInnerHTML` に渡す案。② React コンポーネント内で簡易正規表現置換を直書きする案。
- **棄却理由**: ① 本プロジェクト憲法（`AGENTS.md` 原則 5・`scripts/check-architecture.mjs`）により `dangerouslySetInnerHTML` は絶対禁止である。② 正規表現直書きはネスト・テーブル・ReDoS・`javascript:` スキーム回避の網羅テストが困難であるため、外部依存ゼロの純粋線形スキャン AST エンジン `D-36` を新設した（`REQ-136`）。

## 6. ステータス（v1.7 Rev.1）
- **現在フェーズ**: v1.7 Rev.1 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
