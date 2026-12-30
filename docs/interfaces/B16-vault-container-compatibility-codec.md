# IF定義書: B-16 VaultContainerCompatibilityCodec (Rev.1)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / データフォーマット正本: [`docs/DATA_FORMAT_SPEC.md`](../DATA_FORMAT_SPEC.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-16`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-backup`
- **目標契約ファイル**: `src/adapters/backup/vaultContainerCompatibilityCodec.contract.ts`
- **選択理由**: `.shokoban-vault` 不透明バイナリ暗号化コンテナ（`docs/DATA_FORMAT_SPEC.md` SemVer `1.0.0` 起点）の非同期 DEFLATE 圧縮/展開・Web Worker 外層 Argon2id 鍵導出・外層二重カスケード AEAD（152B ヘッダ全体 AAD バインド＋64KiB パディング＋即時 Zeroize）・および将来のデータフォーマット改定時にも登録済み全バージョンの**双方向読み書き互換**を永続保証するバージョン別コーデックレジストリを、純粋同期ドメイン部品（`D-28`）およびオーケストレータ（`O-03`）から分離して境界部品化するため。
- **責務の要約**: 全バージョン双方向読み書きコーデックレジストリ（現行 `1.0.0` 標準登録・すべての登録バージョンが `encode` / `decode` 双方必須）を管理し、`inspectContainerHeader` による先行バージョン判別、`encodeContainer` による任意ターゲットバージョン（既定最新）の `.shokoban-vault` 不透明暗号化バイナリ生成、および `decodeContainer` による「認証後展開（Authenticate-then-Decompress）」復元・即時 Zeroize を遂行する。
- **非責務 (Non-Responsibilities)**:
  - マスターパスフレーズと現行金庫 `MVK` の照合・クラウド未キャッシュ原本の補完取得・IndexedDB への書込/復元反映・進捗 UI 通知（`O-03` / `O-01` / `O-05` の責務）
  - 152B/52B ヘッダおよび生バイナリ原本フレームの純粋シリアライズ/検証アルゴリズム本体（`D-28` へ委譲）
  - ブラウザファイルダウンロード・ファイル選択ダイアログ（UI / `browserDownload.ts` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface DeflateCodecPort {
  compressRaw(input: Uint8Array): Promise<Result<Uint8Array>>;
  decompressRaw(input: Uint8Array, maxOutputBytes: number): Promise<Result<Uint8Array>>;
}

export interface VaultContainerHeaderSummary {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly cipherSuiteId: number;
  readonly compressionId: number;
  readonly paddingBlockSize: number;
  readonly outerArgon2Params: Argon2Params;
  readonly outerCiphertextLength: number;
  readonly totalContainerBytes: number;
}

export interface EncodeVaultContainerInput {
  readonly bundle: CanonicalVaultBackupBundle;
  readonly passphrase: string;
  readonly outerArgon2Params: Argon2Params;
  readonly targetFormatVersion?: DataFormatSemVer;
  readonly paddingBlockSize?: number;
  readonly strictCompatibility?: boolean;
}

export interface EncodedVaultContainerResult {
  readonly bytes: Uint8Array;
  readonly formatVersion: DataFormatSemVer;
  readonly bundledBlobCount: number;
  readonly totalBytes: number;
  readonly compatibilityWarnings: readonly string[];
}

export interface DecodeVaultContainerInput {
  readonly containerBytes: Uint8Array;
  readonly passphrase: string;
}

export interface DecodedVaultContainerResult {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly bundle: CanonicalVaultBackupBundle;
  readonly bundledBlobCount: number;
}

export interface OuterKdfSpec {
  readonly outerArgon2Params: Argon2Params;
  readonly outerArgon2Salt32: Uint8Array;
}

export interface VersionedVaultContainerCodec {
  readonly formatVersion: DataFormatSemVer;
  inspectHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary>;
  extractOuterKdfSpec(containerBytes: Uint8Array): Result<OuterKdfSpec>;
  encode(input: {
    readonly bundle: CanonicalVaultBackupBundle;
    readonly outerKey32: Uint8Array;
    readonly outerArgon2Params: Argon2Params;
    readonly outerArgon2Salt32: Uint8Array;
    readonly paddingBlockSize: number;
    readonly strictCompatibility: boolean;
  }): Promise<Result<{ readonly bytes: Uint8Array; readonly compatibilityWarnings: readonly string[] }>>;
  decode(input: {
    readonly containerBytes: Uint8Array;
    readonly outerKey32: Uint8Array;
  }): Promise<Result<CanonicalVaultBackupBundle>>;
}

export interface VaultContainerCompatibilityCodec {
  getLatestFormatVersion(): DataFormatSemVer;
  listSupportedFormatVersions(): readonly DataFormatSemVer[];
  inspectContainerHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary>;
  encodeContainer(input: EncodeVaultContainerInput): Promise<Result<EncodedVaultContainerResult>>;
  decodeContainer(input: DecodeVaultContainerInput): Promise<Result<DecodedVaultContainerResult>>;
}
```
（※依存注入型 `VaultContainerCompatibilityCodecDeps` を含む完全型定義は `src/adapters/backup/vaultContainerCompatibilityCodec.contract.ts` が正本。）

- **入力 (Inputs)**: 正規化済み `CanonicalVaultBackupBundle`＋マスターパスフレーズ＋外層 Argon2id パラメータ＋任意ターゲットフォーマット SemVer・パディング長、または `.shokoban-vault` バイナリバイト列＋パスフレーズ。
- **出力 (Outputs)**: 対応フォーマット版一覧、ヘッダ先行判別サマリ、暗号化済 `.shokoban-vault` バイナリ（`bytes`・`formatVersion`・`bundledBlobCount`・`compatibilityWarnings`）、または復号・検証済 `DecodedVaultContainerResult`（`detectedFormatVersion`・`bundle`・`bundledBlobCount`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空パスフレーズ、不正 `outerArgon2Params`、不正 `paddingBlockSize`、不正マジックバイト・旧 JSON テキスト・末尾ゴミバイト、破損内層フレーム。
  - `UNSUPPORTED_FORMAT_VERSION`: 書き出し時の `targetFormatVersion` または読み込み時のヘッダ SemVer がレジストリ未登録の場合（`details: { requestedVersion | detectedVersion, supportedVersions }`）。
  - `AUTHENTICATION_FAILED`: 誤パスフレーズ、外層 152B ヘッダ 1bit 改ざん、外層暗号文 1bit 改ざん、または内層 `manifestSha256` 不一致。
  - `SIZE_LIMIT_EXCEEDED`: 展開後メタデータ長が `MAX_UNCOMPRESSED_META_BYTES`（128 MiB）または `innerHeader.uncompressedMetaLen` を超過した場合。
  - `CRYPTO_FAILURE` / `EXTERNAL_IO_ERROR`: Web Worker Argon2id または DEFLATE ストリーム失敗時。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 呼び出し元（`O-03`）がマスターパスフレーズの正当性確認およびユーザー確認モーダル承認を完了していること。
- `bundle` に含まれる全チャンク・全原本 Blob がすでに内層 3 層鍵階層 E2EE で暗号化済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **全バージョン双方向読み書き互換レジストリ（バージョン非依存ディスパッチ）**:
   - 登録される全 `VersionedVaultContainerCodec` は型レベルで `inspectHeader`・`extractOuterKdfSpec`・`encode`・`decode` のすべてを必須とし、特定バージョン固有ヘッダ型（`OuterContainerHeaderV1` 等）へ密結合させない。これにより将来 `2.0.0` で外層ヘッダ長や構造が変更されてもレジストリ契約無変更で共存できる。
   - `inspectContainerHeader` および `decodeContainer` は最初に `D-28.parseContainerVersionPrefix` で全バージョン共通の先頭 14B（`SHKBVLT\0` ＋ SemVer 6B）のみを判別し、該当バージョンのコーデックへディスパッチする（未登録 SemVer は即座に `UNSUPPORTED_FORMAT_VERSION`）。
   - `listSupportedFormatVersions()` は登録済全バージョンを昇順決定論リストで返し、`getLatestFormatVersion()` は `CURRENT_DATA_FORMAT_VERSION`（`'1.0.0'`）を返す。
2. **ゼロメタデータ漏洩 ＆ 外層 152B ヘッダ全体 AAD バインディング（`1.0.0` 標準コーデック）**:
   - 外層暗号化時は、`outerArgon2Salt`（32B）・`outerHkdfSalt`（32B）・`outerAesGcmIv`（12B）・`outerXChaChaNonce`（24B）を毎回 `CsprngPort` から独立生成する（金庫本体ソルトの流用禁止）。
   - `outerKey32` から HKDF-SHA-512（info: `SHOKOBAN-VAULT-CONTAINER-V1-OUTER-AEAD`）で互いに独立した 32B `K_aes` と 32B `K_xchacha` を導出し、152B 外層ヘッダ生バイト列そのもの（`bytes[0..151]`）を AES-256-GCM および XChaCha20-Poly1305 双方の AAD として結合する。
   - 出力 `.shokoban-vault` バイナリには平文の事案名・実名・`tenantUid`・`storageBlobKey`・`header` JSON キー文字列を 1 バイトも露出させない。
3. **認証後展開（Authenticate-then-Decompress）厳格保証**:
   - `decodeContainer` は先頭 14B プレフィックス判別 → レジストリディスパッチ → `codec.extractOuterKdfSpec` → 外層 Argon2id 導出（`B-16` が `finally` で `outerKey32` を集中 Zeroize）→ **外層 XChaCha20-Poly1305 ＆ AES-256-GCM タグ検証・復号**のすべてに合格するまで、`DeflateCodecPort.decompressRaw` を 1 回も呼び出さない（改ざん/誤パスフレーズ時の展開爆弾リスクを物理遮断）。
   - 展開時も `maxOutputBytes = Math.min(innerHeader.uncompressedMetaLen, MAX_UNCOMPRESSED_META_BYTES)` を渡し、上限超過ストリームを即時遮断する。
4. **例外・失敗経路を含む完全 Zeroize (`finally`)**:
   - `outerKey32`, `K_aes`, `K_xchacha`, パディング済内層バイト列, 展開済メタデータ JSON バイト列等の機密一時バッファは、正常終了・認証失敗・例外発生を問わず `finally` で必ず `fill(0)` 消去する。
5. **Web Standard DEFLATE 境界フォールバック耐性**:
   - 既定 `DeflateCodecPort` は `CompressionStream('deflate-raw')` / `DecompressionStream('deflate-raw')` を使用し、ストリーム読取中に累積出力バイト数が `maxOutputBytes` を超えた瞬間にリーダーをキャンセルして `SIZE_LIMIT_EXCEEDED` を返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-28`（`VaultBackupSerializer`）, `D-01`（`CascadeAeadCipher`）, `B-01`（`CryptoWorkerClient`）, `DeflateCodecPort`, `CsprngPort`。
- **交換境界**: 将来データフォーマット `1.1.0` / `2.0.0`（例：Zstd 圧縮や耐量子ハイブリッド外層鍵交換）を追加する際は、既存 `'1.0.0'` コーデックを無変更で保持したまま新 `VersionedVaultContainerCodec` を追加登録する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `O-03` 内に直接 DEFLATE・外層 Argon2id・外層 AEAD を記述する案。② 現行バージョンの読み込み専用レガシー変換関数だけを用意する案。
- **棄却理由**: ① 外層コンテナの暗号・圧縮・フォーマット互換ロジックをオーケストレータへ混入させると、将来フォーマット追加時に `O-03` が肥大化し単体検証も困難になるため独立境界部品 `B-16` へ分離した。② ユーザー要件（`REQ-132`・`docs/DATA_FORMAT_SPEC.md` §3）により、全バージョンの読み書き双方を必須とする `VersionedVaultContainerCodec` 契約を設計した。

## 6. ステータス（v1.7 Rev.1）
- **現在フェーズ**: v1.7 Rev.1 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
