# IF定義書: D-29 ScopedSharePolicyEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-29`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-share`
- **目標契約ファイル**: `src/domain/share/scopedSharePolicyEngine.contract.ts`
- **選択理由**: 弁護士・相談先向け限定 E2EE 共有のセキュリティ不変条件（使い捨て鍵 `SK` の `#fragment` 限定、任意パスコード KDF 結合、期限/単調回数上限/失効終端状態）を Firestore/HTML I/O から独立して厳密検証するため。
- **責務の要約**: 使い捨て共有鍵（`SK`）による限定 E2EE 共有のパッケージ契約・URL `#key=` フラグメント生成/解析・任意パスコード KDF 結合・閲覧権限/期限/単調回数上限の不変条件を検証する。
- **非責務 (Non-Responsibilities)**:
  - Firestore `/shares/{shareId}` への保存・`viewCount + 1` 更新（`B-06` の責務）
  - オフライン HTML ファイル構築（`B-14` の責務）
  - 暗号化 Worker 実行（`B-01` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type ShareDeliveryMode = 'offline-html' | 'firestore-link';
export type SharePermissionMode = 'view-only' | 'download-allowed';

export interface ScopedShareSpec {
  readonly shareId: string; // 256bit相当高エントロピーID
  readonly caseId: string;
  readonly title: string;
  readonly mode: ShareDeliveryMode;
  readonly permission: SharePermissionMode;
  readonly maxViews: number; // 1..100
  readonly expiresAtIso: string;
  readonly passcodeRequired: boolean;
  readonly watermarkText?: string; // 任意透かし文字列（トリム後 120文字以内）
}

export interface ShareAccessMetadata {
  readonly revoked: boolean;
  readonly viewCount: number;
  readonly maxViews: number;
  readonly expiresAtIso: string;
}

export const SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES = 358_400 as const; // 350 KiB（二重Base64+AEAD+メタ込みで firestore.rules 750,000B 上限未満を保証）
export const SHARE_OFFLINE_MAX_ATTACHMENT_BYTES = 15_728_640 as const; // 15 MiB

export type AllowedShareAttachmentMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'application/pdf'
  | 'text/plain';

export interface SharedEvidenceAttachment {
  readonly evidenceId: string;
  readonly title: string;
  readonly fileName: string; // パス区切り('/', '\'), '..', 制御文字を含まない単一ファイル名（1..180文字）
  readonly mimeType: AllowedShareAttachmentMimeType;
  readonly sha256: string;
  readonly byteSize: number; // 正の安全整数かつ contentBase64 デコード後実バイト長と完全一致必須
  readonly redactedForShare: boolean;
  readonly contentBase64: string; // 生 Base64（空白・data URI プレフィックス不可）
}

export interface SharePermissionCapabilities {
  readonly permission: SharePermissionMode;
  readonly canPreviewAttachments: boolean;
  readonly canDownloadAttachments: boolean;
  readonly canPrintOrSaveRaw: boolean;
  readonly requireWatermarkOverlay: boolean;
}

export interface ScopedSharePolicyEngine {
  validateShareSpec(spec: ScopedShareSpec, nowIso: string): Result<ScopedShareSpec>;
  buildShareUrlWithFragment(baseOriginUrl: string, shareId: string, encodedShareKey: string): Result<string>;
  parseShareFragmentKey(hashFragment: string): Result<string>;
  buildPasscodeBindingSalt(shareId: string): Result<Uint8Array>;
  derivePasscodeBoundKey(baseShareKey: Uint8Array, passcode: string, salt: Uint8Array): Result<Uint8Array>;
  evaluateAccessState(meta: ShareAccessMetadata, nowIso: string): Result<{ readonly accessible: boolean; readonly terminalReason: 'revoked' | 'max-views-reached' | 'expired' | null }>;
  validateShareAttachments(
    attachments: readonly SharedEvidenceAttachment[],
    maxTotalBytes?: number,
  ): Result<readonly SharedEvidenceAttachment[]>;
  resolvePermissionCapabilities(
    permission: SharePermissionMode,
  ): Result<SharePermissionCapabilities>;
}
```
- **入力 (Inputs)**: 共有仕様、ベース URL、共有鍵文字列、URL フラグメント文字列、任意パスコード、共有アクセス状態、注入現在時刻、共有証跡添付配列（`SharedEvidenceAttachment[]`）および合計サイズ上限（`maxTotalBytes`：既定 `SHARE_OFFLINE_MAX_ATTACHMENT_BYTES = 15,728,640`）、閲覧権限モード（`SharePermissionMode`）。
- **出力 (Outputs)**: 検証済共有仕様（`watermarkText` トリム済・空文字は `undefined` 正規化）、`#key=` フラグメント付 URL、抽出した共有鍵、`shareId` 由来ドメイン分離ソルト（>= 48byte）、パスコード結合済 32byte 鍵、アクセス可否＆終端理由、検証済共有添付配列、権限別ケイパビリティ（`SharePermissionCapabilities`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `maxViews < 1 || maxViews > 100`、`expiresAtIso <= nowIso`、不正 `shareId`（`^[a-zA-Z0-9_-]{16,128}$` 外）、空パスコード（結合時）、`watermarkText` が 120 文字超過、クエリパラメータへの鍵混入、非許可 MIME タイプ（`text/html` / `image/svg+xml` / `application/javascript` 等）、空 `evidenceId`・空 `title`・空/180文字超/パストラバーサル（`/`, `\`, `..`, NUL/制御文字）を含む `fileName`、不正 `sha256`（64桁小文字16進外）、空/不正 Base64（空白・`data:` URI 含む）の `contentBase64`、非正/非整数 `byteSize` または **`byteSize` と `contentBase64` デコード後実バイト長の不一致**、非正/非整数/`NaN`/`Infinity` の `maxTotalBytes`、未知の `permission`。
  - `DUPLICATE_ENTITY`: `attachments` 内の重複 `evidenceId`。
  - `SIZE_LIMIT_EXCEEDED`: `attachments` のデコード後実バイト長合計が `maxTotalBytes`（既定 15 MiB）を超過した場合。
  - `TERMINAL_STATE_LOCKED`: 失効済・閲覧上限到達済・期限切れ。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- オンラインリンク生成時にオーナー権限（Mode C）が有効であること。
- 現在時刻が `ClockPort` から注入されること。
- 共有方式（`firestore-link` → `SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES` / `offline-html` → `SHARE_OFFLINE_MAX_ATTACHMENT_BYTES`）に応じた `maxTotalBytes` 上限値をオーケストレータ（`O-06`）が決定して渡すこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 共有鍵（`SK`）は絶対に URL クエリ文字列やパスへ含めず、`#key=` フラグメント専用とする（サーバーへ 1 バイトも送信されない契約保証）。
- `passcodeRequired === true` の場合、暗号化・復号鍵は生の共有鍵ではなく必ず `buildPasscodeBindingSalt(shareId)` で導出したドメイン分離ソルトと `derivePasscodeBoundKey(baseShareKey, passcode, salt)` で結合した 32byte 鍵を用いる（Firestore `/shares/{shareId}` の `hasOnly()` スキーマを緩和せずに作成側・閲覧側で決定論的再現し、フラグのみ `true` にする擬似保護を禁止する）。
- `revoked === true || viewCount >= maxViews || nowIso >= expiresAtIso` の場合は常に `accessible === false`（終端状態ロック）と判定する。
- `validateShareAttachments` は以下の不変条件をすべて強制する：
  1. XSS / スクリプト実行防止のため、安全なプレビュー可能 5 MIME タイプ（`image/png` / `image/jpeg` / `image/webp` / `application/pdf` / `text/plain`）のみを許可し、`text/html`・`image/svg+xml` 等を無条件に拒否する。
  2. `contentBase64` が正規生 Base64（`/^[A-Za-z0-9+/]+={0,2}$/` かつ `length % 4 === 0`）であることを検証し、デコード後実バイト長（`decodedBytes`）を算出して `decodedBytes > 0 && decodedBytes === attachment.byteSize` を強制する（申告 `byteSize` 過小詐称による上限回避を防止）。
  3. 全添付の `decodedBytes` 合計が正の安全整数 `maxTotalBytes` 以下であることを検証し、超過時は `SIZE_LIMIT_EXCEEDED` を返す。
  4. `fileName` にパス区切り文字（`/`, `\`）・`..`・制御文字（`\u0000-\u001f`, `\u007f`）を一切許容しない。
- `resolvePermissionCapabilities` は `'view-only'` で `{ permission: 'view-only', canPreviewAttachments: true, canDownloadAttachments: false, canPrintOrSaveRaw: false, requireWatermarkOverlay: true }`、`'download-allowed'` で `{ permission: 'download-allowed', canPreviewAttachments: true, canDownloadAttachments: true, canPrintOrSaveRaw: true, requireWatermarkOverlay: false }` を一意に返す。
- `derivePasscodeBoundKey` 実行後の中間バッファは `D-01.zeroize` で即時消去する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-01`（Zeroize / HKDF）。
- **交換境界**: 共有トークン形式・許可添付 MIME ポリシー・ワンタイム署名検証方式を変更する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① URL 生成・フラグメント解析・期限判定を `OutputAndShareView.tsx` や `ShareGuestViewer.tsx` の UI 側へ散在させる旧構成。② `permission` を単なる表示ラベルに留め、添付プレビュー可否・ダウンロード禁止・透かし強制をビューア側の場当たり分岐に任せる旧構成。
- **棄却理由**: `#key=` 漏洩防止・パスコード結合鍵・終端状態ロックと同様に、共有添付の安全 MIME 制約・サイズ上限・`view-only` / `download-allowed` 権限制御も純粋セキュリティ不変条件である。Wave 6 Phase 1（REQ-077）にて `validateShareAttachments` と `resolvePermissionCapabilities` を `D-29` へ追加し、`ShareGuestViewer` と `B-14` オフライン HTML 双方の単一ポリシー基盤とした。
- **Wave 6 Phase 3 リファクタリング記録（F-05 解消）**: 申告 `byteSize` と `contentBase64` デコード後実バイト長の一致強制（上限詐称防止）、`fileName` パストラバーサル/制御文字拒否、`maxTotalBytes` 正の安全整数検証、および `SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES`（350 KiB）/ `SHARE_OFFLINE_MAX_ATTACHMENT_BYTES`（15 MiB）定数を確定した。

## 6. ステータス（Wave 6 改定）
- **現在フェーズ**: Wave 6 Phase 8（検証）完了（Phase 2 最終監査 10/10 Pass → Phase 4〜7 通過・CI 4 層検証ゲート合格）。
