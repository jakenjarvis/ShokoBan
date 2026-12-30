# IF定義書: A-02 ZeroLogHttpServerBoundary

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `A-02`
- **所属抽象層**: `survival-arbiter`
- **プロジェクトサブ層**: `http-server-boundary`
- **目標契約ファイル**: `server/zeroLogHttpServer.contract.ts`（実装: `server.ts`, `server/app.ts`, `api/index.ts`）
- **選択理由**: Express（ローカル/AI Studio）および Vercel Serverless Function の HTTP 生存境界として、未捕捉例外の安全なエラー化と完全無ログ中継を担保するため。
- **責務の要約**: Express / Vercel Serverless の HTTP 生存境界を提供し、SSRF 検証済みの `/api/ai/relay` のみを完全無ログ・安全クランプ済タイムアウト（既定 120 秒・`15..300` 秒）・`ABORTED → 499` マッピングで中継する。
- **非責務 (Non-Responsibilities)**:
  - ユーザー API キー・プロンプト本文・応答本文のログ出力または永続化
  - 開発者自身の AI API キー注入・第三者課金代行
  - URL の SSRF 判定ルール実装（`D-31` へ委譲）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS = 120_000 as const;
export const RELAY_MIN_UPSTREAM_TIMEOUT_MS = 15_000 as const;
export const RELAY_MAX_UPSTREAM_TIMEOUT_MS = 300_000 as const;

export interface AiRelayRequestPayload {
  readonly targetUrl: string;
  readonly method: 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly timeoutMs?: number; // 任意指定時は resolveRelayTimeoutMs で [15_000, 300_000] へ安全クランプ
}

export interface AiRelayHttpResponse {
  readonly status: number;
  readonly contentType: string;
  readonly bodyText: string;
}

export interface ZeroLogRelayOptions {
  readonly maxBodyBytes: number; // default: 4 * 1024 * 1024 (4 MiB, Vercel 4.5MB制限内)
  readonly upstreamTimeoutMs: number; // default: RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS (120_000)
}

export interface RelayOriginPolicyInput {
  readonly originHeader: string | undefined;
  readonly hostHeader: string | undefined;
  readonly allowedOrigins: readonly string[];
}

export type RelayOriginDecision =
  | { readonly allowed: true; readonly allowOriginHeader: string | null }
  | { readonly allowed: false; readonly error: DomainError };

export interface ZeroLogHttpServerBoundary {
  parseAllowedOrigins(rawEnvValue: string | undefined): readonly string[];
  evaluateRelayOrigin(input: RelayOriginPolicyInput): RelayOriginDecision;
  resolveRelayTimeoutMs(requestedTimeoutMs: unknown, fallbackTimeoutMs?: number): Result<number>;
  mapErrorCodeToHttpStatus(code: DomainErrorCode): number;
  handleAiRelay(
    payload: AiRelayRequestPayload,
    options: ZeroLogRelayOptions,
  ): Promise<Result<AiRelayHttpResponse>>;
}
```
- **入力 (Inputs)**: 転送先 URL・`POST` メソッド・許可ヘッダ（`Authorization`, `x-api-key`, `anthropic-version`, `Content-Type` 等）・JSON 本文・任意 `timeoutMs`、サイズ/タイムアウト上限、および HTTP `Origin` / `Host` / `AI_RELAY_ALLOWED_ORIGINS` 設定。
- **出力 (Outputs)**: 上流 AI サーバーからの HTTP ステータス・Content-Type・応答テキスト、許可オリジン判定結果、クランプ検証済みリレータイムアウト（ms）、および正規 HTTP ステータスコード。
- **想定内エラー (Result Errors)**:
  - `AUTHORIZATION_DENIED`: `Origin` ヘッダが同一ホストでも `AI_RELAY_ALLOWED_ORIGINS` にも一致しない、または不正な URL 形式の場合（HTTP `403`）。
  - `INVALID_INPUT`: JSON 形式不正、`method !== 'POST'`、必須項目欠落、または `timeoutMs` に非有限数値・非整数・`<= 0` 等の不正型/不正値を指定した場合（HTTP `400`）。
  - `SIZE_LIMIT_EXCEEDED`: リクエストまたは応答が `maxBodyBytes` を超過（HTTP `413`）。
  - `SSRF_BLOCKED`: `D-31` による HTTPS 以外・プライベート IP・ループバック・メタデータ IP の遮断（HTTP `403`）。
  - `TIMEOUT`: 上流 AI サーバーが解決済タイムアウト以内に応答しない（HTTP `504`）。
  - `ABORTED`: クライアント側切断・明示中断（HTTP `499`）。
  - `EXTERNAL_IO_ERROR`: 上流ネットワーク接続失敗（HTTP `502`）。
- **決定論的判定規則**:
  - `parseAllowedOrigins`: カンマ区切りを分割・トリムし、`http:` / `https:` の有効 URL のみを `.origin` 形式へ正規化して重複除去する（不正要素は無視）。
  - `evaluateRelayOrigin`: `originHeader` 未指定時は `{ allowed: true, allowOriginHeader: null }`。`originHeader` が `http:`/`https:` URL でない場合は `AUTHORIZATION_DENIED`。`parsedOrigin.host.toLowerCase() === hostHeader.trim().toLowerCase()` または `allowedOrigins.includes(parsedOrigin.origin)` なら `{ allowed: true, allowOriginHeader: parsedOrigin.origin }`、それ以外は `AUTHORIZATION_DENIED`。
  - `resolveRelayTimeoutMs(requestedTimeoutMs, fallbackTimeoutMs)`:
    - `fallback` は `fallbackTimeoutMs ?? RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS`（`fallbackTimeoutMs` 指定時に有限正数でない場合は `INVALID_INPUT`, `field: 'fallbackTimeoutMs'`）。
    - `requestedTimeoutMs === undefined || requestedTimeoutMs === null` のときは `fallback` を `[RELAY_MIN_UPSTREAM_TIMEOUT_MS (15_000), RELAY_MAX_UPSTREAM_TIMEOUT_MS (300_000)]` へ整数丸めクランプして返す。
    - `requestedTimeoutMs` が指定された場合は有限の正の整数であることを検証し（文字列・`NaN`・`Infinity`・`<= 0`・小数は `INVALID_INPUT`, `field: 'timeoutMs'`）、`[15_000, 300_000]` へ安全クランプした値を返す（DoS 防止のため 300 秒超の接続占有を拒否・制限）。
    - `handleAiRelay` は `payload.timeoutMs` が指定されている場合に `resolveRelayTimeoutMs(payload.timeoutMs, options.upstreamTimeoutMs)` で解決した値を上流フェッチタイムアウトとして使用する（未指定時は既存の `options.upstreamTimeoutMs` をそのまま使用し、既存単体テストとの互換性を保持する）。
  - `mapErrorCodeToHttpStatus`: `INVALID_INPUT→400`, `AUTHORIZATION_DENIED|SSRF_BLOCKED→403`, `NOT_FOUND→404`, `CONFLICT→409`, `SIZE_LIMIT_EXCEEDED→413`, `ABORTED→499`, `TIMEOUT→504`, その他→`502`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- クライアント側で仮名化およびユーザー送信承認が完了したプロンプトのみ送信されること。
- 実行環境（ポート 3000 開発サーバまたは Vercel Serverless）が起動されていること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 転送実行前に必ず `D-31.validateRelayTargetUrl(targetUrl)` を通過させる。
- リダイレクト追従（`redirect: 'manual'`）による SSRF 迂回を禁止する。
- `Authorization` / `x-api-key` / リクエスト本文 / 応答本文を `console.*` やエラー応答へ一切出力しない。
- 許可ヘッダ以外の危険なホップバイホップヘッダ（`Host`, `Cookie`, `Forwarded` 等）を除去する。
- クライアント指定 `timeoutMs` は常に `resolveRelayTimeoutMs` で検証・`[15_000, 300_000]` へクランプし、無制限ハングによる DoS を構造的に防止する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-31`（`RelayUrlSecurityPolicy`）。
- **交換境界**: サーバレス実行基盤（Express / Vercel / Cloudflare Workers / Cloud Run）を変更する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: SSRF 判定やオリジン許可判定・HTTP ステータス変換・リレータイムアウト上限判定を Express ルータ（`server/app.ts`）内へアドホック直書きする案。
- **棄却理由**: SSRF 防御はクライアント側 `B-08` とサーバ側 `A-02` の双方で同一規則を単体テスト可能にするため `D-31` へ純粋分離し、オリジン制限（`AI_RELAY_ALLOWED_ORIGINS`）・タイムアウトクランプ（`resolveRelayTimeoutMs`）・正規 `DomainErrorCode` → HTTP ステータス変換は `A-02` 契約へ正式化することで Express 非依存に網羅テスト可能とした。
- **v1.5 Rev.2 Phase 1 改定（REQ-108）**: 長時間推論モデル対応のため既定リレータイムアウトを `120_000ms` へ延長し、クライアント指定 `timeoutMs` の検証・`[15_000, 300_000]` 安全クランプ契約および `ABORTED → 499` マッピングを追加起草。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **v1.5 Rev.2 ステータス**: Phase 2 最終IF監査 10/10 Pass 確定（次：Phase 4 テスト設計）。
