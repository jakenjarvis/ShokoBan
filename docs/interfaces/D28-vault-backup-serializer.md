# IF定義書: D-28 VaultBackupSerializer (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / データフォーマット正本: [`docs/DATA_FORMAT_SPEC.md`](../DATA_FORMAT_SPEC.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-28`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-backup`
- **目標契約ファイル**: `src/domain/backup/vaultBackupSerializer.contract.ts`
- **選択理由**: 完全ローカル完結（Mode A）および災害復旧の要である `.shokoban-vault` 不透明バイナリ暗号化コンテナ（データフォーマット正本 `docs/DATA_FORMAT_SPEC.md` SemVer `1.0.0`）の外層 152B ヘッダ、64KiB 境界パディング、内層 52B ヘッダ、生バイナリ原本フレーム、および内層 `manifestSha256` 定数時間照合を、非同期暗号 Worker・DEFLATE ストリーム・ブラウザ I/O から完全分離して純粋決定論で検証するため。
- **責務の要約**: データフォーマット SemVer 定数・変換、正規化済みバックアップ束（`CanonicalVaultBackupBundle`）の構造・プロトタイプ汚染検証、152B 固定外層ヘッダのエンコード/パース（マジック・SemVer・予約ゼロ領域・末尾ゴミ遮断）、外層 64KiB パディング/アンパディング、内層 52B ヘッダ＋Base64 剥離生バイナリ原本フレーム＋`manifestSha256` 決定論組立て/定数時間検証、および参照中全原本 Blob キー網羅列挙を純粋同期関数で遂行する。旧 `.shokoban-vault.json`（v1/v2）は完全廃止とする。
- **非責務 (Non-Responsibilities)**:
  - 外層 Argon2id Worker 導出・外層二重カスケード AEAD 暗号化/復号・DEFLATE 圧縮/展開・全バージョン読み書きコーデックディスパッチ（`B-16` の責務）
  - ブラウザダウンロード・ファイル選択 I/O・クラウド未キャッシュ Blob 補完取得（`O-03` / UI の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const CURRENT_DATA_FORMAT_VERSION: DataFormatSemVer = '1.0.0';
export const SUPPORTED_DATA_FORMAT_VERSIONS: readonly DataFormatSemVer[] = ['1.0.0'] as const;

export const SHOKOBAN_VAULT_MAGIC_BYTES: readonly number[] = [
  0x53, 0x48, 0x4b, 0x42, 0x56, 0x4c, 0x54, 0x00, // "SHKBVLT\0"
] as const;
export const SHOKOBAN_INNER_MAGIC_BYTES: readonly number[] = [
  0x53, 0x48, 0x4b, 0x49, // "SHKI"
] as const;

export const OUTER_HEADER_BYTE_LENGTH = 152 as const;
export const INNER_HEADER_BYTE_LENGTH = 52 as const;
export const OUTER_CIPHER_SUITE_ID_CASCADE_V1 = 0x01 as const;
export const OUTER_COMPRESSION_ID_DEFLATE_RAW = 0x01 as const;
export const DEFAULT_OUTER_PADDING_BLOCK_SIZE = 65_536 as const;
export const MIN_OUTER_PADDING_BLOCK_SIZE = 4_096 as const;
export const MAX_OUTER_PADDING_BLOCK_SIZE = 1_048_576 as const;
export const MAX_UNCOMPRESSED_META_BYTES = 134_217_728 as const; // 128 MiB
export const OUTER_HKDF_INFO_LABEL = 'SHOKOBAN-VAULT-CONTAINER-V1-OUTER-AEAD' as const;

export interface BackupCascadeEnvelope {
  readonly suite: string;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

export interface CanonicalVaultBackupBundle<
  THeader extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> {
  readonly exportedAtIso: string;
  readonly header: THeader;
  readonly encryptedGlobal: BackupCascadeEnvelope;
  readonly encryptedCases: Readonly<Record<string, BackupCascadeEnvelope>>;
  readonly encryptedBlobs: Readonly<Record<string, BackupCascadeEnvelope>>;
}

export interface VaultBackupSerializer {
  parseDataFormatSemVer(raw: string): Result<DataFormatSemVerTuple>;
  formatDataFormatSemVer(tuple: DataFormatSemVerTuple): Result<DataFormatSemVer>;
  validateCanonicalBundle(bundle: unknown): Result<CanonicalVaultBackupBundle>;
  parseContainerVersionPrefix(containerBytes: Uint8Array): Result<ContainerVersionPrefix>;
  serializeOuterHeaderV1(header: OuterContainerHeaderV1): Result<Uint8Array>;
  parseOuterHeader(containerBytes: Uint8Array): Result<ParsedOuterContainerV1>;
  padOuterPlaintext(innerBytes: Uint8Array, paddingBlockSize?: number): Result<Uint8Array>;
  unpadOuterPlaintext(paddedBytes: Uint8Array, paddingBlockSize: number): Result<Uint8Array>;
  prepareInnerPayloadV1(bundle: CanonicalVaultBackupBundle): Result<PreparedInnerPayloadV1>;
  assembleInnerPayloadV1(input: {
    readonly compressedMetaBytes: Uint8Array;
    readonly uncompressedMetaLen: number;
    readonly rawBlobFramesBytes: Uint8Array;
    readonly blobFrameCount: number;
    readonly manifestSha256: Uint8Array;
  }): Result<Uint8Array>;
  parseInnerHeaderV1(innerPayloadBytes: Uint8Array): Result<ParsedInnerPayloadSectionsV1>;
  decodeAndVerifyInnerPayloadV1(input: {
    readonly innerHeader: InnerContainerHeaderV1;
    readonly uncompressedMetaBytes: Uint8Array;
    readonly rawBlobFramesBytes: Uint8Array;
  }): Result<CanonicalVaultBackupBundle>;
  collectReferencedBlobKeys(input: ReferencedBlobKeyCollectionInput): readonly string[];
}
```
（※完全な補助インターフェイス型は `src/domain/backup/vaultBackupSerializer.contract.ts` が正本。）

- **入力 (Inputs)**: 正規化済みバックアップ束（`CanonicalVaultBackupBundle`）、152B 外層ヘッダ構造体、生コンテナバイト列（`Uint8Array`）、内層バイナリ・圧縮済メタデータバイト列、および共通/全事案の参照中 Blob キー一覧。
- **出力 (Outputs)**: 152B 外層ヘッダ生バイト列、パース済外層ヘッダ＋生ヘッダ AAD＋暗号文スライス、パディング済/アンパディング済バイト列、内層メタ JSON＋Base64 剥離生原本フレーム列＋32B `manifestSha256`、52B 内層ヘッダ付内層ペイロード、検証済 `CanonicalVaultBackupBundle`、重複排除＆昇順ソート済参照 Blob キー配列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: SemVer 形式不正、152B 未満・不正マジックバイト（`SHKBVLT\0` 不一致）・旧 JSON テキスト入力、予約領域非ゼロ、パディング境界範囲外（`4096..1048576` 外）・末尾ゴミバイト検出、アンパディング長不整合・非ゼロパディングバイト検出、必須エンベロープ欠落・禁止プロトタイプ汚染キー（`__proto__`, `constructor`, `prototype`）検出、内層マジック（`SHKI`）不一致・`innerFlags !== 0`・フレーム終端不一致・マニフェストとフレームキー/長不一致。
  - `UNSUPPORTED_FORMAT_VERSION`: 外層ヘッダの SemVer タプルが台帳登録済バージョン一覧（現行 `1.0.0`）に存在しない場合（`details: { detectedVersion, supportedVersions }`）。
  - `SIZE_LIMIT_EXCEEDED`: `uncompressedMetaLen > MAX_UNCOMPRESSED_META_BYTES`（128 MiB 超過）または安全整数上限超過。
  - `AUTHENTICATION_FAILED`: 内層 `manifestSha256` の定数時間比較不一致（展開後メタデータまたは生原本フレームの破損・改ざん検知）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- バックアップ対象の全チャンクおよび全原本 Blob がすでに 3 層鍵階層 E2EE で暗号化済み（平文ゼロ）であること。
- `parseInnerHeaderV1` / `decodeAndVerifyInnerPayloadV1` は、呼び出し元（`B-16`）が外層二重カスケード AEAD の認証検証を通過した後でのみ呼び出すこと（Authenticate-then-Decompress）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **データフォーマット SSOT 完全一致**: `CURRENT_DATA_FORMAT_VERSION` は `docs/DATA_FORMAT_SPEC.md` 現行最新（`'1.0.0'`）と完全一致し、すべてのマルチバイト整数をビッグエンディアン（Big-Endian）で読み書きする。
2. **バージョン共通 14B プレフィックス ＆ V1 外層ヘッダ 152B 厳密検証**:
   - `parseContainerVersionPrefix` は全将来バージョン共通の先頭 14 バイト（8B マジック `SHKBVLT\0` ＋ 6B SemVer タプル `major/minor/patch` BE）のみを検証・抽出し、V1 固有の 152B 長制約を持ち込まずに `B-16` が任意バージョンコーデックへディスパッチできるようにする（14B 未満またはマジック不一致は `INVALID_INPUT`）。
   - `parseOuterHeader` は先頭 14B プレフィックス検証後、未対応バージョンは即座に `UNSUPPORTED_FORMAT_VERSION` を返す。
   - `cipherSuiteId === 0x01`・`compressionId === 0x01`・`paddingBlockSize` 範囲（`4096..1048576`）・Argon2id パラメータ下限（`memoryKiB >= 32768`, `iterations >= 3`, `parallelism >= 1`）・予約 12 バイト全 `0x00`・`containerBytes.byteLength === 152 + outerCiphertextLength`（末尾 1 バイトのゴミも禁止）を厳格検証する。
   - `headerRawBytes` は `containerBytes.subarray(0, 152)` の独立ビュー/コピーとして返し、`B-16` がそのまま外層 AAD に結合できるようにする。
3. **外層パディング厳密性**:
   - `padOuterPlaintext` は `[originalLength: uint64 BE (8B)][innerBytes][0x00...]` を `paddingBlockSize` の最小正倍数長へパディングする。
   - `unpadOuterPlaintext` は全長が `paddingBlockSize` の正倍数であること、`originalLength <= paddedBytes.byteLength - 8`、および `paddedBytes[8 + originalLength .. end]` が全バイト `0x00` であることを厳格検証する。
4. **Base64 膨張ゼロ ＆ 内層 `manifestSha256` 定数時間検証**:
   - `prepareInnerPayloadV1` は `encryptedBlobs` を `storageBlobKey` のコードポイント昇順で正規化ソートし、各エンベロープの `ciphertextBase64` を `base64.decode` で生 `Uint8Array` へ変換して `(C)` 生バイナリフレームへ出力し、JSON 側 `blobManifest` にはメタデータと `rawCiphertextByteLength` のみを格納する。
   - `manifestSha256` は `D-02`（SHA-256）により `metadataJsonBytes || rawBlobFramesBytes` から算出し、復元時は `D-02` 定数時間比較で照合する（不一致は `AUTHENTICATION_FAILED`）。
   - JSON 構文解析時は禁止プロトタイプ汚染キー（`__proto__`, `constructor`, `prototype`）を全階層で再帰拒否し、全 `blobManifest[i]` と全フレーム `i` の `storageBlobKey`・`rawCiphertextByteLength` の 1 対 1 一致および余剰バイト 0 を検証したうえで `base64.encode` により `CanonicalVaultBackupBundle` を復元する。
5. **参照 Blob キー網羅列挙**:
   - `collectReferencedBlobKeys` は空/空白/`null`/`undefined` を除外し、重複排除してコードポイント昇順で返す（原本 `E-` の `storageBlobKey` および作成文書 `DOC-` の `officeBlobKey` を漏れなく対象とする）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（`DualHashDigestEngine`：SHA-256 算出・定数時間比較）、`src/domain/common/base64.ts`（純粋 Base64 エンコード/デコード）。
- **交換境界**: 将来データフォーマット `1.1.0` / `2.0.0` を追加する際は、`1.0.0` フレーミング関数を一切削除・破壊せず、新バージョン用フレーミング関数を追加して `B-16` 互換維持層へ登録する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `.shokoban-vault.json`（v1 / v2）互換パーサを維持する案。② 汎用 ZIP（`JSZip`）へそのまま固めて暗号化する案。③ `D-28` 内部で Web `CompressionStream` や `CryptoWorker` を直接呼ぶ案。
- **棄却理由**: ① 利用者確認（Phase 0 確定）により実運用開始前の旧 JSON 形式は互換不要・完全廃止とし、独立 SSOT `docs/DATA_FORMAT_SPEC.md` (`1.0.0`) を正式起点とした（`REQ-132`）。② 汎用 ZIP は中央ディレクトリにファイル名・件数・サイズ等のメタデータが平文露出しやすく Zip Bomb リスクもあるため、152B 固定ヘッダ以外すべて暗号化・64KiB パディング・認証後展開を行う不透明バイナリコンテナを採用した。③ `D-28` の純粋同期ドメイン性（外部 I/O ゼロ）を維持するため、非同期 DEFLATE・Worker Argon2id・バージョン別双方向コーデックレジストリを境界アダプタ `B-16` へ明確分離した。

## 6. ステータス（v1.7 Rev.2）
- **現在フェーズ**: v1.7 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
