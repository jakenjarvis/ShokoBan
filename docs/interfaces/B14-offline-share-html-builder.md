# IF定義書: B-14 OfflineShareHtmlBuilder

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-14`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/offlineShareHtmlBuilder.contract.ts`
- **選択理由**: サーバー不要・全モード対応の「オフライン暗号化共有 HTML」の生成と厳密な `<script>`/HTML XSS エスケープを境界部品として隔離検証するため。
- **責務の要約**: 暗号化済共有エンベロープを自己完結オフライン復号 HTML（厳密な XSS エスケープ付）として組み立てる。
- **非責務 (Non-Responsibilities)**:
  - 使い捨て共有鍵（`SK`）の生成・暗号化・期限検証（`D-29`, `B-01` の責務）
  - 共有鍵（`SK`）そのものの HTML 内埋め込み（鍵は別経路伝達、HTML 内には暗号文のみ格納）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface B14OfflineShareHtmlInput {
  readonly shareTitle: string; // 仮名化済可・表示見出しのみ
  readonly exportedAtIso: string;
  readonly permission: SharePermissionMode;
  readonly passcodeRequired: boolean;
  readonly envelope: CascadeEnvelope;
}

export interface OfflineShareZipOutput {
  readonly archiveFileName: string;
  readonly zipBytes: Uint8Array;
}

export interface OfflineShareHtmlBuilder {
  buildSelfContainedHtml(input: B14OfflineShareHtmlInput): Result<string>;
  buildOfflineShareZip(input: B14OfflineShareHtmlInput): Promise<Result<OfflineShareZipOutput>>;
}
```
- **入力 (Inputs)**: 共有見出し、出力日時、権限区分（`SharePermissionMode`）、パスコード要否、暗号化済 `CascadeEnvelope`。
- **出力 (Outputs)**:
  - `buildSelfContainedHtml`: オフライン単体 HTML 文字列（`<script id="shokoban-encrypted-envelope" type="application/json">` 埋込済＋Web Crypto API & 純 JS XChaCha20-Poly1305 による単体ブラウザ完結復号スクリプト同梱）。
  - `buildOfflineShareZip`: 自己完結 HTML（`index.html`）・アプリ読込用エンベロープ JSON（`envelope.shokoban-share.json`）・復号手順書（`README_HOW_TO_OPEN.txt`）を格納した ZIP バイト列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空 `shareTitle`、`envelope.ciphertextBase64` 空、不正 `exportedAtIso`、不正 `permission`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーがオフライン共有 HTML または ZIP 出力を選択し、ペイロードが使い捨て鍵 `SK`（および任意パスコード結合鍵）で二重カスケード暗号化済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- HTML テキスト部は `&`, `<`, `>`, `"`, `'` を完全エスケープし、JSON 埋込部は `<` → `\u003c`, `>` → `\u003e`, `&` → `\u0026`, `\u2028`/`\u2029` を必ずエスケープして `</script>` ブレークアウト XSS を構造的に防止する。
- 同梱する単体復号スクリプトは外部 CDN・ネットワーク通信を一切行わず、`innerHTML` を一切使用せず（`textContent` / `createElement` のみ）、`SKB-...` 共有鍵（および任意パスコード）から `CascadeEnvelope`（HKDF-SHA-512 → XChaCha20-Poly1305 → AES-256-GCM → 長さパディング除去）をブラウザ単体で復号・表示できる。
- 復号済ペイロードに `attachments[]`（`D-29.SharedEvidenceAttachment` 互換）が含まれる場合、単体復号スクリプトは以下を厳密に強制する：
  - 許可 5 MIME タイプ（`D-29.AllowedShareAttachmentMimeType`：`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`）のみプレビュー描画し、`text/html` / `image/svg+xml` 等のスクリプト実行可能 MIME は一切描画しない。
  - MIME 別安全描画規則：① `image/*` は Blob URL を `<img>` へ描画、② `application/pdf` は Blob URL を `<iframe>` へ描画（`'view-only'` 時は `#toolbar=0&navpanes=0` フラグメント付与）、③ `text/plain` は UTF-8 デコード結果を `<pre>` の `textContent` のみで描画する。
  - 実効権限は常に **認証済暗号ペイロード内の `permission` を最優先**（未指定時のみ外側メタデータの `permission` へフォールバック）し、改ざんによる権限昇格を防ぐ。
  - `'view-only'` 時：ダウンロードボタン・`<a download>` リンクを一切生成せず、プレビュー領域へ透かしオーバーレイ（ペイロード `watermarkText`、未指定時は既定 `'閲覧専用（無断転載・ダウンロード禁止）'`）＋右クリック保存抑止（`contextmenu` preventDefault）・テキスト選択抑止（`user-select: none`）を適用する。
  - `'download-allowed'` 時：ファイル名からパス区切り（`/`, `\`）・`..`・制御文字を除去した安全なファイル名で個別ダウンロードボタンを生成する。
- 共有鍵や平文証跡を HTML・ZIP 内へ 1 バイトも含めない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-29`（`SharePermissionMode` / `AllowedShareAttachmentMimeType` / `SharedEvidenceAttachment` 型契約）、`jszip`（ZIP 梱包）。
- **交換境界**: オフライン共有形式や単体復号 UI 構成を刷新する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① テンプレートリテラルへ `JSON.stringify(envelope)` を無エスケープで直接埋め込む案、および外部 CDN から暗号ライブラリを読み込む案。② `permission` を表示ラベルのみに留め、添付プレビューとダウンロード制御を実装しない旧構成。
- **棄却理由**: XSS およびオフライン環境での読込不能・鍵漏洩リスクを構造的に排除し、さらに Wave 6 Phase 1（REQ-077）にて単体 HTML 復号ビューア内での安全な証跡添付プレビューおよび `view-only` / `download-allowed` 実効制御を `B-14` 契約へ明文化した。
- **Wave 6 Phase 3 リファクタリング記録（F-06 解消）**: 入力型名を既存契約と一致する `B14OfflineShareHtmlInput` へ統一し、認証済内側 `permission` 最優先規則・既定透かし文言・MIME 別安全描画規則・ダウンロードファイル名サニタイズ基準を明文化した。

## 6. ステータス（Wave 6 改定）
- **現在フェーズ**: Wave 6 Phase 8（検証）完了（Phase 2 最終監査 10/10 Pass → Phase 4〜7 通過・CI 4 層検証ゲート合格）。
