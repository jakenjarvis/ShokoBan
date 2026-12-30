# IF定義書: B-07 EgovLawApiClient (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-07`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-egov`
- **目標契約ファイル**: `src/adapters/egov/egovLawApiClient.contract.ts`
- **選択理由**: デジタル庁 e-Gov 法令 API v2 へのブラウザ直接 HTTP 通信と、JSON 失敗時の XML フォールバック通信制御を境界隔離するため。
- **責務の要約**: デジタル庁 e-Gov 法令 API v2 の全 4 エンドポイント（法令名検索・条文本文キーワード検索・法令本文取得＋XML フォールバック・改正履歴取得）へブラウザから直接通信し、タイムアウト/エラー正規化を行う。
- **非責務 (Non-Responsibilities)**:
  - JSON/XML 文字列の構造解析・出典整形ロジック（`D-21` へ委譲）
  - IndexedDB オフラインキャッシュの保存・TTL 判定（`O-04`, `B-02` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface EgovCacheKeyNormalizer {
  normalizeKeywordForCacheKey(rawKeyword: string): string; // NFKC正規化＋前後トリム＋連続空白単一化＋小文字化
}

export interface EgovLawApiClient {
  searchLaws(
    keyword: string,
    options?: { readonly limit?: number; readonly timeoutMs?: number },
  ): Promise<Result<readonly EgovLawSearchHit[]>>;
  searchLawKeyword(
    keyword: string,
    options?: { readonly limit?: number; readonly timeoutMs?: number },
  ): Promise<Result<readonly EgovKeywordSearchHit[]>>;
  fetchLawDocument(
    lawId: string,
    fetchedAtIso: string,
    options?: { readonly timeoutMs?: number },
  ): Promise<Result<NormalizedLawDocument>>;
  fetchLawRevisions(
    lawId: string,
    options?: { readonly timeoutMs?: number },
  ): Promise<Result<readonly LawRevisionSummary[]>>;
}
```
- **入力 (Inputs)**: 法令名検索キーワード・条文本文横断キーワード・または法令 ID、注入取得時刻、件数上限、タイムアウト ms。
- **出力 (Outputs)**: 正規化法令名検索ヒット一覧、条文本文キーワード検索ヒット一覧（`EgovKeywordSearchHit[]`）、`NormalizedLawDocument`（階層ツリー・改正履歴・出典明記済）、または改正履歴一覧（`LawRevisionSummary[]`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空キーワード、範囲外 `limit`（`searchLaws`: `1..100`, `searchLawKeyword`: `1..50`）、不正 `lawId`。
  - `NOT_FOUND`: HTTP 404。
  - `UNSUPPORTED_FORMAT`: JSON・XML 双方またはキーワード検索/改正履歴 JSON のパースに失敗。
  - `TIMEOUT` / `EXTERNAL_IO_ERROR`: e-Gov API タイムアウト・通信障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- オンライン接続中であること（オフライン時は `O-04` が `B-02` 金庫外グローバルキャッシュを優先参照する）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 通信先はデジタル庁公式エンドポイント（`https://laws.e-gov.go.jp/api/2/...`）のみに固定する。
- `fetchLawDocument` は JSON 応答を優先取得し、JSON パース失敗または非 JSON 応答時は自動的に XML エンドポイントへフォールバックして `D-21` でパースする。
- `fetchLawRevisions` はトリム後空の `lawId` を `INVALID_INPUT` で拒否し、`https://laws.e-gov.go.jp/api/2/law_revisions/${encodeURIComponent(trimmedLawId)}` へ GET 送信する。HTTP 404 は `NOT_FOUND`、タイムアウト/Abort は `TIMEOUT`、その他通信失敗・非 2xx は `EXTERNAL_IO_ERROR` へ正規化し、200 JSON 応答を `D-21.parseRevisionsJson` へ委譲する（不正 JSON は `UNSUPPORTED_FORMAT`）。
- `searchLawKeyword` はトリム後空の `keyword` または `1..50` 整数外の `limit`（既定 `10`）を `INVALID_INPUT` で拒否し、`https://laws.e-gov.go.jp/api/2/keyword?keyword=...&limit=...` へ GET 送信する。HTTP 404 は `ok([])` ではなく `NOT_FOUND`、タイムアウト/Abort は `TIMEOUT`、その他通信失敗・非 2xx は `EXTERNAL_IO_ERROR` へ正規化し、200 JSON 応答を `D-21.parseKeywordSearchJson` へ委譲する（不正 JSON は `UNSUPPORTED_FORMAT`）。標準ファクトリ `createB07EgovLawApiClient` は `searchLawKeyword` を常時実装する（F-02）。
- API キーを要求・送信せず、リクエストに個人情報・事案名を含めない。
- `EgovCacheKeyNormalizer.normalizeKeywordForCacheKey` は全角/半角表記揺れや余分な空白によるキャッシュミスを防ぐため、NFKC 正規化・前後トリム・連続空白の単一スペース化・小文字化を決定論的に行う。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-21`（`EgovLawParser`）。
- **交換境界**: e-Gov 法令 API エンドポイント変更や独自ミラーキャッシュ導入時に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① サーバー経由で e-Gov API をプロキシ取得する案。② `searchLaws`（法令名検索）のみで AI に法令を探させる案。
- **棄却理由**: ① e-Gov API v2 は CORS 対応・無料・認証不要であり、ブラウザ直接通信によりサーバー帯域負荷とプライバシー露出をゼロにできるため。② 相談文の語句（「敷金」「遅延損害金」「解雇予告」等）から該当する現行条文を直接引き当てるには `/api/2/keyword` が不可欠であり、同一公式エンドポイント責務として `B-07` へ `searchLawKeyword` を追加した。

## 6. ステータス（v1.9 Rev.3）
- **現在フェーズ**: v1.9 Rev.3 Phase 1（IF設計起草完了・Phase 2 IF監査待ち。全 4 メソッドを非任意標準契約へ昇格・`EgovCacheKeyNormalizer` 追加）。
