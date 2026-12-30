# IF定義書: D-01 CascadeAeadCipher

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-01`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-crypto`
- **目標契約ファイル**: `src/domain/crypto/cascadeAeadCipher.contract.ts`
- **選択理由**: 外部 I/O・暗黙乱数を一切持たず、注入された鍵・Nonce・Salt・AAD から決定論的に二重カスケード AEAD 暗号化/復号を遂行する純粋ドメイン部品であるため。
- **責務の要約**: 注入済 Nonce/Salt と HKDF-SHA-512 独立2鍵・固定パディング・全コンテキスト結合 AAD により、`AES-256-GCM × XChaCha20-Poly1305` 二重カスケード暗号化・復号およびバッファ Zeroize を行う。
- **非責務 (Non-Responsibilities)**:
  - 鍵の永続化・ストレージ I/O・Web Worker 制御（`B-01`, `B-02` の責務）
  - 乱数生成器の暗黙呼び出し（`CsprngPort` 引数注入必須）
  - 原本ハッシュ算出・重複検証（`D-02` の責務）
  - 3層鍵階層のラップ戦略管理（`D-03` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const LEGACY_V1_CIPHER_SUITE =
  'shokoban-cascade-aes256gcm-xchacha20poly1305-v1' as const;

export const MIN_PADDING_BLOCK_SIZE_BYTES = 256 as const;
export const KEY_WRAP_BLOCK_SIZE_BYTES = 256 as const;
export const PAYLOAD_BLOCK_SIZE_BYTES = 4096 as const;
export const BLOB_BLOCK_SIZE_BYTES = 4096 as const;

export interface LegacyV1AadContext {
  readonly suite: typeof LEGACY_V1_CIPHER_SUITE;
  readonly tenantUid: string;
  readonly scope: VaultScope;
  readonly caseId: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly version: number;
}

export interface LegacyV1CascadeEnvelope {
  readonly suite: typeof LEGACY_V1_CIPHER_SUITE;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

export interface CascadeEncryptOptions {
  readonly blockSize?: number; // default: 4096, allowed: 256..65536 (power of 2)
}

export interface CascadeAeadCipher {
  canonicalizeAad(ctx: AadContext): Result<string>;
  padBytes(plaintext: Uint8Array, blockSize: number): Result<Uint8Array>;
  unpadBytes(padded: Uint8Array, blockSize: number): Result<Uint8Array>;
  encryptCascade(
    plaintext: Uint8Array,
    masterOrDekKey: Uint8Array,
    aad: AadContext,
    rng: CsprngPort,
    options?: CascadeEncryptOptions,
  ): Result<CascadeEnvelope>;
  decryptCascade(
    envelope: CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: AadContext,
  ): Result<Uint8Array>;
  /**
   * 読取専用の後方互換復号（旧 `src/domain/cryptoPrimitives.ts` で暗号化された既存端末/共有データ救済用）。
   * 暗号化は常に正規 `encryptCascade` のみを発行し、本メソッドは `LEGACY_V1_CIPHER_SUITE` 以外の suite を厳格拒否する。
   */
  decryptLegacyV1Envelope(
    envelope: LegacyV1CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: LegacyV1AadContext,
  ): Result<Uint8Array>;
  zeroize(buffer: Uint8Array): void;
}
```
- **入力 (Inputs)**: 平文バイト列または `CascadeEnvelope`（または移行期読取専用の `LegacyV1CascadeEnvelope`）、32バイト鍵、`AadContext`（または `LegacyV1AadContext`）、`CsprngPort`、パディングブロック長。
- **出力 (Outputs)**: `CascadeEnvelope`（暗号化時・常に正規 `CIPHER_SUITE_VERSION`）、復号平文 `Uint8Array`（復号時）、正規化 AAD 文字列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 鍵長 ≠ 32byte、`blockSize` 範囲外（256..65536 の2の冪乗以外）、AAD フィールド空文字・空白のみ・区切り文字 `|` 混入、`version` 非整数または `< 1`、`suite` 不一致、Base64 不正、デコード後バイト長不正（`salt.length < 16` / `aesIv.length !== 12` / `xchachaNonce.length !== 24`）。
  - `CRYPTO_FAILURE`: 認証タグ不一致、AAD 不一致（`envelope.aadCanonical !== canonical`）、パディング破損、暗号文切り詰め/改ざん。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象レコードが `global` / `case` / `scoped-share` のいずれのスコープに属し、どの鍵（`GLK`/`CK`/`SK`/`DEK`）を使用するか。
- 暗号化・復号を実行するユースケースタイミング、および既存エンベロープの `suite` 識別子に応じた `decryptCascade` / `decryptLegacyV1Envelope` の選択。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- HKDF-SHA-512 により単一入力鍵と32byte Salt から **独立した2鍵**（`kAes` 32byte, `kXChaCha` 32byte）を導出し、内側 AES-256-GCM（12byte IV）→ 外側 XChaCha20-Poly1305（24byte Nonce）の順で認証暗号化する。
- 双方の AEAD へ同一の正規化 AAD バイト列を結合し、スコープ/事案/レコード種別/ID/鍵世代のすり替えを必ず `CRYPTO_FAILURE` で拒否する。
- `decryptCascade` は正規 `CIPHER_SUITE_VERSION` のみを受理し、旧 suite 文字列を受け入れない。
- `decryptLegacyV1Envelope` は以下の厳密不変条件を順に検証・保証する：
  1. `envelope.suite !== LEGACY_V1_CIPHER_SUITE || expectedAad.suite !== LEGACY_V1_CIPHER_SUITE` は `INVALID_INPUT` で拒否する。
  2. `expectedAad` の各文字列セグメント（`tenantUid` / `caseId` / `entityType` / `entityId`）が空文字・空白のみ・`|` を含む場合、または `expectedAad.version` が正の整数（`Number.isInteger(version) && version >= 1`）でない場合は `INVALID_INPUT` で拒否する。
  3. `masterOrDekKey.length !== 32`、`blockSize` が `256..65536` の2の冪乗以外、または各 Base64 フィールド（`saltBase64` / `aesIvBase64` / `xchachaNonceBase64` / `ciphertextBase64`）のデコード失敗、あるいはデコード長が `salt.length < 16` / `aesIv.length !== 12` / `xchachaNonce.length !== 24` の場合は `INVALID_INPUT` で拒否する。
  4. 7 要素の正規旧 AAD 文字列 `[suite, tenantUid, scope, caseId, entityType, entityId, String(version)].join('|')` を構築し、`envelope.aadCanonical !== canonical` は `CRYPTO_FAILURE` で拒否する。
  5. 旧 HKDF info（`shokoban-aes-256-gcm-v1` / `shokoban-xchacha20-poly1305-v1`）で独立 2 鍵を導出し、外側 XChaCha20-Poly1305 → 内側 AES-256-GCM → `unpadBytes(padded, envelope.blockSize)` を実行する（タグ・パディング不一致時は `CRYPTO_FAILURE`）。
- `encryptCascade`・`decryptCascade`・`decryptLegacyV1Envelope` のすべてにおいて、処理完了および例外・失敗パスを含む `finally` ブロックで、導出した `kAes`・`kXChaCha`・中間パディング/復号バッファを必ず `zeroize` する（設計原則 §3.3 の明示的副作用例外）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋暗号プリミティブライブラリ `@noble/ciphers`, `@noble/hashes` および共通純粋 Base64 変換 `src/domain/common/base64.contract.ts` のみ）。
- **交換境界**: 暗号スイート世代更新（例：`SHOKOBAN-V2` での耐量子 KEM 併用やアルゴリズム切替）時に新部品として分離・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧 `D-01 (cryptoPrimitives)` のように、AEAD 暗号化と原本 `SHA-256/512` ハッシュ照合を同一部品に同居させる案、および `decryptCascade` 内で暗黙に旧 suite をフォールバック受理する案。
- **棄却理由**: 原本ハッシュ照合は鍵・AAD・パディングに一切依存せず変更理由も独立しているため `D-02` へ分離した。また旧 suite の暗黙受理は正規 `decryptCascade` の厳格検証契約を弱めるため、読取専用の明示メソッド `decryptLegacyV1Envelope` として分離した。
- **Wave 8 Phase 1 改定（REQ-086）**: 旧 `src/domain/cryptoPrimitives.ts` の完全廃止にあたり、既存利用者の端末内金庫・共有リンクのゼロ損失移行を保証するため `decryptLegacyV1Envelope` を追加起草。
- **Wave 8 Phase 3 リファクタリング（F-02 対応）**: `decryptLegacyV1Envelope` の検証順序・`INVALID_INPUT` と `CRYPTO_FAILURE` の厳格区分（7 要素 AAD・`salt >= 16`・`aesIv === 12`・`xchachaNonce === 24`・`version >= 1` 整数）・`finally` Zeroize 保証、および `Base64Codec` の厳格検証規約を明文化。

- **v1.9 Phase 1 改定（REQ-143, REQ-155）**: 鍵ラップ・チャンク・ブロブ暗号化でハードコードされていたパディング長（旧 `64` 混入による新規事案作成不能バグの再発防止）を排除し、`MIN_PADDING_BLOCK_SIZE_BYTES = 256` / `KEY_WRAP_BLOCK_SIZE_BYTES = 256` / `PAYLOAD_BLOCK_SIZE_BYTES = 4096` / `BLOB_BLOCK_SIZE_BYTES = 4096` を `D-01` 契約の単一正本定数として公開。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **v1.9 ステータス**: Phase 1（IF設計）完了・Phase 2（IF監査）待ち。
