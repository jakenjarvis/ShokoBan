# IF定義書: D-21 EgovLawParser

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-21`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-legal`
- **目標契約ファイル**: `src/domain/legal/egovLawParser.contract.ts`
- **選択理由**: デジタル庁 e-Gov 法令 API v2 の JSON/XML スキーマ解析・条文アンカー正規化・出典表記生成を、HTTP 通信およびオフライン事件類型ガイドから分離して独立検証するため。
- **責務の要約**: e-Gov 法令 API v2 の JSON/XML 応答を正規化法令ツリー・条文アンカー（`#artN-pM`）・改正履歴・公式出典表記へ変換する。
- **非責務 (Non-Responsibilities)**:
  - e-Gov API への HTTP リクエスト実行（`B-07` の責務）
  - オフライン事件類型チェックリスト・主要簡易裁判所検索（`D-22` の責務）
  - AI による法令平易解説生成（`B-08`, `O-04` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface EgovLawSearchHit {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly promulgationDateYmd: string;
  readonly revisionId?: string;
  readonly repealStatus?: string;
  readonly currentRevisionStatus?: string;
}

export interface EgovKeywordSnippet {
  readonly position: number;
  readonly text: string; // HTML タグ（<span> 等）除去・エンティティ復号済プレーンテキスト
}

export interface EgovKeywordSearchHit {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly promulgationDateYmd: string;
  readonly revisionId?: string;
  readonly repealStatus?: string;
  readonly currentRevisionStatus?: string;
  readonly snippets: readonly EgovKeywordSnippet[];
}

export interface LawArticleExtractionQuery {
  readonly articleNums?: readonly string[]; // 例: ["404", "第622条の2", "622_2"]
  readonly keyword?: string;
  readonly maxArticles?: number; // 既定 5、上限 20
}

export interface NormalizedLawParagraph {
  readonly paragraphNum: number;
  readonly anchor: string; // e.g. "#art404-p2"
  readonly text: string;
}

export interface NormalizedLawArticle {
  readonly articleNum: string; // e.g. "404" or "404_2"
  readonly caption?: string;
  readonly title: string;
  readonly paragraphs: readonly NormalizedLawParagraph[];
}

export type LawTreeNodeKind =
  | 'part'
  | 'chapter'
  | 'section'
  | 'subsection'
  | 'division'
  | 'article';

export interface NormalizedLawTreeNode {
  readonly kind: LawTreeNodeKind;
  readonly num: string;
  readonly title: string;
  readonly articleNum?: string;
  readonly children: readonly NormalizedLawTreeNode[];
}

export interface LawRevisionSummary {
  readonly revisionId: string;
  readonly amendmentLawTitle?: string;
  readonly amendmentLawNum?: string;
  readonly amendmentPromulgateDateYmd?: string;
  readonly enforcementDateYmd?: string;
  readonly currentRevisionStatus?: string;
}

export interface NormalizedLawDocument {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly revisionId?: string;
  readonly promulgationDateYmd?: string;
  readonly enforcementDateYmd?: string;
  readonly structureTree?: readonly NormalizedLawTreeNode[];
  readonly revisionHistory?: readonly LawRevisionSummary[];
  readonly articles: readonly NormalizedLawArticle[];
  readonly officialAttribution: string;
}

export interface EgovLawParser {
  parseSearchJson(rawJson: unknown): Result<readonly EgovLawSearchHit[]>;
  parseKeywordSearchJson(rawJson: unknown): Result<readonly EgovKeywordSearchHit[]>;
  parseLawDataJson(rawJson: unknown, fetchedAtIso: string): Result<NormalizedLawDocument>;
  parseLawDataXml(rawXml: string, fetchedAtIso: string): Result<NormalizedLawDocument>;
  parseRevisionsJson(rawJson: unknown): Result<readonly LawRevisionSummary[]>;
  extractArticles(
    document: NormalizedLawDocument,
    query: LawArticleExtractionQuery,
  ): Result<readonly NormalizedLawArticle[]>;
  buildParagraphCitation(
    lawEntityId: string,
    articleNum: string,
    paragraphNum: number,
  ): Result<{ readonly anchor: string; readonly fullCitation: string }>;
  formatOfficialAttribution(lawTitle: string, lawNum: string, fetchedAtIso: string): string;
}
```
- **入力 (Inputs)**: e-Gov API v2 の法令名検索 JSON、条文本文キーワード検索 JSON（`/api/2/keyword`）、法令本文 JSON または XML 文字列、改正履歴 JSON（`/law_revisions/{law_id}`）、条文抽出クエリ（条番号配列または条文内キーワード）、法令エンティティ ID・条番号・項番号、取得日時 ISO（注入）。
- **出力 (Outputs)**: 正規化法令名検索ヒット一覧（廃止/現行ステータス付）、HTML タグ除去済の条文本文キーワード検索ヒット一覧（`EgovKeywordSearchHit[]`）、編・章・節・款・目・条の階層ツリー（`structureTree`）および改正履歴メタ・公式出典表記を含む `NormalizedLawDocument`、ピンポイント抽出条文配列（`NormalizedLawArticle[]`）、改正履歴一覧（`LawRevisionSummary[]`）、または厳密検証済アンカー＆引用文字列（`#artN-pM` / `[LAW-NNN#artN-pM]`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空 XML、`fetchedAtIso` 不正、必須メタ情報（`lawId`, `lawTitle`）欠落、`extractArticles` で `articleNums` と `keyword` の双方が未指定/空または `maxArticles` が `1..20` 整数範囲外、`buildParagraphCitation` におけるトリム後 `lawEntityId` の `/^LAW-\d{3,}$/` 違反・トリム後 `articleNum` の `/^[1-9]\d*(?:_[1-9]\d*)*$/` 違反・正整数でない `paragraphNum`（`!Number.isInteger(paragraphNum) || paragraphNum <= 0`）。
  - `UNSUPPORTED_FORMAT`: e-Gov API v2 JSON/XML/キーワード検索 JSON/改正履歴 JSON 構造として解釈不能なペイロード、`items` または `revisions` 配列欠落、`law_revision_id` 欠落要素。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- JSON 取得失敗時に XML へフォールバックする通信判断（`B-07` / `O-04` の責務）。
- 取得した法令をオフラインキャッシュまたは `LAW-` スナップショットへ保存するかどうかの判断。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- すべての条文項に決定論的アンカー `#art{articleNum}-p{paragraphNum}` を付与する。
- `parseLawDataJson` / `parseLawDataXml` は以下の厳密タグ写像に従い、JSON ツリー（`tag` / `attr.Num` / `children`）および XML 要素（`<Part Num="...">` 等）から `structureTree` を文書出現順で再帰抽出する（コンテナ階層タグが存在しない単純法令ではトップレベル `Article` ノード配列を返す）：
  - `Part` → `'part'`（見出し `PartTitle`）
  - `Chapter` → `'chapter'`（見出し `ChapterTitle`）
  - `Section` → `'section'`（見出し `SectionTitle`）
  - `Subsection` → `'subsection'`（見出し `SubsectionTitle`）
  - `Division` → `'division'`（見出し `DivisionTitle`）
  - `Article` → `'article'`（見出し `ArticleTitle`、`ArticleCaption` 併記可、`articleNum` 必須設定）
- `revision_info` から公布日・施行日・改正法令メタを `revisionHistory` 初期要素として正規化する。
- `parseRevisionsJson` はオブジェクトかつ `revisions` 配列であることを検証し、空配列 `revisions: []` はエラーにせず `ok([])` を返す。各要素に非空の `law_revision_id` を必須とし、欠落要素があれば `UNSUPPORTED_FORMAT` で拒否する。返却順は `enforcementDateYmd` 降順（施行日未設定要素は日付あり要素の後ろ）とし、同率時は `revisionId` 降順で決定論ソートする。
- `buildParagraphCitation` は `lawEntityId.trim()`（`/^LAW-\d{3,}$/`）・`articleNum.trim()`（`/^[1-9]\d*(?:_[1-9]\d*)*$/`）・正整数 `paragraphNum`（`Number.isInteger(n) && n >= 1`）を検証し、`{ anchor: "#art${articleNum}-p${paragraphNum}", fullCitation: "[${lawEntityId}#art${articleNum}-p${paragraphNum}]" }` を決定論生成する（固定 `#artN-p1` のハードコードを排除）。
- `parseSearchJson` は `revision_info.repeal_status`・`revision_info.current_revision_status`・`revision_info.law_revision_id` が存在する場合に欠落なく保持し、呼び出し元が廃止法令を現行法と誤認しないようにする。
- `parseKeywordSearchJson` は e-Gov API v2 `/api/2/keyword` 応答オブジェクトの `items` 配列（空配列は `ok([])`）を解析し、各 `sentences[].text` に含まれる HTML マークアップ（`<span>` 等）をすべて安全に除去してプレーンテキスト化（`&lt;`/`&gt;`/`&amp;`/`&quot;`/`&#39;` を復号）する。`law_id` または法令名が欠落する不正アイテムはスキップし、全体がオブジェクトでないか `items` が配列でない場合は `UNSUPPORTED_FORMAT` を返す。
- `extractArticles` は条番号表記ゆれ（全角数字、`"第404条"`, `"第622条の2"`, `"622-2"`, `"622の2"` → `"404"`, `"622_2"`）を決定論的に正規化して `document.articles` と照合する。`keyword` 指定時は見出し（`caption`/`title`）および全 `paragraphs[].text` への部分一致（大文字小文字非区別）を行い、`maxArticles`（既定 `5`、上限 `20`）以内で出現順に返却する（`articleNums` と `keyword` 双方指定時は `articleNums` 一致を優先し、一致しない場合に `keyword` で補完する）。
- 生成する `NormalizedLawDocument` には必ず「出典：e-Gov法令検索（デジタル庁）＋法令名・法令番号・取得日時」を欠落なく含める。
- 悪意ある XML 入力（外部エンティティ XXE / 制御文字等）を安全に無害化・拒否する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: デジタル庁 e-Gov 法令 API v3 等へのスキーマ移行時に本部品のみ交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `D-10 (egovAndGuide)` のように e-Gov パースと少額訴訟チェックリスト・簡裁検索を1部品に同居させる案。② UI 側で常に `#artN-p1` をハードコード連結し、階層構造・改正履歴を破棄する案。③ AI 向けに法令全文（民法 1,000 条超）をそのままプロンプトへ投入する案。
- **棄却理由**: ① 外部 API スキーマ解析とオフライン実務ガイドは変更理由が異なるため `D-21` と `D-22` へ分離した。② Wave 5 Phase 1（REQ-063）で階層ツリー・改正履歴・条項引用生成を `D-21` に追加し厳密化した。③ v1.2（REQ-093 / REQ-095）ではローカル LLM のコンテキスト上限圧迫を防ぎつつ正確な現行原文を供給するため、`/api/2/keyword` 応答の HTML 無害化パーサー（`parseKeywordSearchJson`）および条番号表記ゆれ対応のピンポイント抽出（`extractArticles`）を `D-21` の同一責務内へ統合した。

## 6. ステータス（v1.2 Rev.2 Phase 1 起草）
- **現在フェーズ**: v1.2 Rev.2 Phase 1（IF設計）起草完了（次：Phase 2 IF監査）。
