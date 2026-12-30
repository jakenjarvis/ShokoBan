# IF定義書: D-31 RelayUrlSecurityPolicy

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-31`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-security`
- **目標契約ファイル**: `src/domain/security/relayUrlSecurityPolicy.contract.ts`
- **選択理由**: ゼロログ CORS リレー（`A-02`）とクライアント BYO-AI（`B-08`）の双方で適用する SSRF 防御・ローカル LLM 許可境界を、HTTP I/O なしの単一純粋セキュリティ部品として厳密検証するため。
- **責務の要約**: BYO-AI 直接接続およびゼロログ CORS リレー（`/api/ai/relay`）の転送先 URL について、HTTPS 強制およびプライベート IP・ループバック・リンクローカル・クラウドメタデータ IP 遮断（SSRF 防御）を検証する。
- **非責務 (Non-Responsibilities)**:
  - 実際の HTTP リクエスト送信（`A-02`, `B-08` の責務）
  - DNS 解決 I/O・API キー管理

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface ValidatedEndpointUrl {
  readonly normalizedUrl: string;
  readonly hostname: string;
  readonly port: string;
  readonly isLocalLoopback: boolean;
}

export interface RelayUrlSecurityPolicy {
  validateRelayTargetUrl(rawUrl: string): Result<ValidatedEndpointUrl>;
  validateBrowserDirectLocalLlmUrl(rawUrl: string): Result<ValidatedEndpointUrl>;
}
```
- **入力 (Inputs)**: 転送先またはブラウザ直接接続先の URL 文字列。
- **出力 (Outputs)**: 正規化済 `ValidatedEndpointUrl`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: URL パース不能、空文字、2048文字超過。
  - `SSRF_BLOCKED`: リレー向けで `https:` 以外、URL 資格情報（`user:pass@`）埋込、`localhost`・`*.local`・`*.internal`、IPv4 プライベート（`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`）・ループバック（`127.0.0.0/8`, `0.0.0.0/8`）・リンクローカル/メタデータ（`169.254.0.0/16`）・CGNAT（`100.64.0.0/10`）、IPv6 ループバック（`::1`）・ユニークローカル（`fc00::/7`）・リンクローカル（`fe80::/10`）・IPv4射影IPv6（`::ffff:127.0.0.1` 等）、10進/8進/16進表記 IP バイパス試行。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- サーバーリレー経由（`validateRelayTargetUrl`）か、利用者ブラウザからローカル Ollama/LM Studio への直接通信（`validateBrowserDirectLocalLlmUrl`）かの選択。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `validateRelayTargetUrl` はパブリック HTTPS エンドポイントのみ許可し、あらゆる内部ネットワーク・メタデータ IP・URL 難読化バイパスを確実に `SSRF_BLOCKED` で遮断する。
- `validateBrowserDirectLocalLlmUrl` は利用者自身の端末内ループバック（`http://localhost:*`, `http://127.0.0.1:*`）またはパブリック HTTPS のみを許可し、他 LAN 機器やメタデータ IP への意図しない送信を防止する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: クラウドプロバイダ許可リスト制へ強化する場合や IPv6/SSRF 規定更新時に本部品のみ交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `server/app.ts` と `byoAiClient.ts` に別々の簡易 URL チェックを重複記述する旧構成。
- **棄却理由**: クライアントとサーバーで判定差異が生じると SSRF 抜け穴の温床になるため、共有純粋ポリシー `D-31` へ一元化した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
