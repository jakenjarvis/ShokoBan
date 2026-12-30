# 証拠番（ShokoBan）データフォーマット正本仕様書（SSOT）

> **位置づけ**: 本ドキュメントは、証拠番（ShokoBan）が読み書きする永続データ交換・完全バックアップコンテナ（`.shokoban-vault`）の **データフォーマット構造・暗号フレーミング・独立セマンティックバージョニング・全バージョン読み書き互換維持層** を規定する **唯一の正本（Single Source of Truth / SSOT）** である。
> **現行データフォーマットバージョン**: **`1.0.0`**（※アプリケーションバージョンとは完全に独立して管理する）
> **旧形式の扱い**: 旧 `.shokoban-vault.json`（v1 / v2）は実運用開始前の開発暫定形式であり、**廃止（非互換・非対応）** とする。本仕様書で定める `.shokoban-vault` バージョン `1.0.0` を正式な起点とする。

---

## 1. 独立セマンティックバージョニング規約（Data Format SemVer）

本データフォーマットのバージョンは、アプリケーションのリリース版（例：`v1.7`）とは独立した **セマンティックバージョニング `MAJOR.MINOR.PATCH`**（例：`1.0.0`）で管理する。

| 桁 | 更新条件 | 互換性要件 |
| :--- | :--- | :--- |
| **`MAJOR`** | バイナリコンテナの外層ヘッダ構造変更、暗号スイート変更、内層フレーム構造の破壊的変更、必須フィールドの意味変更・削除 | **互換維持層に旧 `MAJOR` 系の読み書きコーデックを永続保持**し、新 `MAJOR` コーデックを追加登録する |
| **`MINOR`** | 同一 `MAJOR` 内で後方互換な任意フィールド追加、新任意セクション／圧縮方式／メタデータ項目の追加 | 同一 `MAJOR` コーデックの既定値補完またはバージョン別読み書きコーデックで**双方向（読込・書出）互換を維持**する |
| **`PATCH`** | バイナリレイアウトを変更しない仕様明確化、検証条件の厳密化、誤記訂正 | ワイヤフォーマット完全同一 |

### 1.1 仕様変更時の絶対ルール（SDD 連携）
1. データフォーマットのレイアウト・項目・暗号フレーミング・圧縮方式を変更する場合は、**必ず Phase 0 で本仕様書（`docs/DATA_FORMAT_SPEC.md`）のバージョン番号とレイアウト定義を先行更新・承認**すること。
2. リリース済みバージョン（`1.0.0` 以降）の仕様セクションおよび対応コーデックは **絶対に削除してはならない**。
3. 互換維持層に登録された全バージョンについて、**読み込み（`read`）・書き出し（`write`）・往復（`write -> read`）の自動テスト**を CI（Phase 8）で毎ビルド検証する。

---

## 2. バージョン履歴台帳（Format Version Registry）

| Data Format Version | 制定日 | 初導入アプリ版 | ステータス | 変更概要 |
| :--- | :--- | :--- | :--- | :--- |
| **`1.0.0`** | 2026-12-22 | v1.7 | **現行最新（Phase 9 検収済）** | 初版。`.shokoban-vault` 不透明バイナリ暗号化コンテナ（152B 固定外層ヘッダ・外層二重カスケード AEAD＋64KiB パディング・認証後 DEFLATE 展開・原本暗号化バイナリ生フレーム格納・内層 `manifestSha256` 検証）。全バージョン読み書き互換維持層の導入。 |

---

## 3. 全バージョン読み書き互換維持層（Versioned Format Compatibility Layer）設計要件

将来のフォーマットレイアウト変更（例：`1.0.0` → `1.1.0` → `2.0.0`）に備え、アプリケーション内部の正規ドメインモデル（`CanonicalVaultBackupBundle`）とバイナリワイヤ表現（`Uint8Array`）の間に **バージョン互換維持層（Format Compatibility Layer）** を独立部品として常設する。

### 3.1 互換維持層の 4 大契約
1. **バージョン別双方向コーデック登録（Read ＆ Write 必須）**:
   - 登録される各フォーマットバージョン `V` は、必ず **読込（`decode(bytes, outerKey) -> Result<CanonicalVaultBackupBundle>`）** と **書出（`encode(bundle, outerKey, options) -> Result<Uint8Array>`）** の双方を実装する。
   - 「旧バージョンは読めるが書けない（片方向互換）」を禁止し、**サポート対象として台帳記載された全バージョンでの読み書き**を構造的に保証する。
2. **ヘッダ先行判別 ＆ 自動ディスパッチ**:
   - 読み込み時は固定マジックバイト（`SHKBVLT\0`）と SemVer タプル（`formatMajor` / `formatMinor` / `formatPatch`）を検証し、該当バージョンのコーデックへ自動ディスパッチする。
   - 返却値には正規化済みデータに加えて `detectedFormatVersion: DataFormatSemVer` を必ず含める。
3. **明示的ターゲットバージョン指定書出**:
   - 書き出し時の既定バージョンは常に `LATEST_DATA_FORMAT_VERSION`（現行 `1.0.0`）とする。
   - 呼び出し元（移行ツール・互換検証・明示エクスポート）が `targetFormatVersion` を指定した場合は、そのバージョンのコーデックを用いて仕様どおりのバイナリレイアウトを正確に書き出す。上位バージョンの拡張項目を下位バージョンへ書き出す際に表現不能な情報が生じる場合は、サイレント欠落させず `compatibilityWarnings`（または厳格モード時の明示エラー）を返却する。
4. **未対応バージョンの安全拒否**:
   - 台帳に存在しない未来のバージョン（例：`99.0.0`）や不正マジックバイトを受信した場合は、復号・解凍へ進まず明確なエラー（`UNSUPPORTED_FORMAT_VERSION` / `INVALID_INPUT`）を返却する。

---

## 4. フォーマット仕様：`1.0.0`（`.shokoban-vault` 不透明バイナリ暗号化コンテナ）

- **標準拡張子**: `.shokoban-vault`
- **MIME タイプ**: `application/octet-stream`
- **エンディアン**: すべてのマルチバイト整数は **ビッグエンディアン（Big-Endian / ネットワークバイトオーダー）** とする。

### 4.1 セキュリティ設計目標
1. **ゼロメタデータ漏洩**: 外部からファイルを入手しても、事案件数・証拠ファイル数・個別ファイルサイズ・出力日時・`tenantUid`・鍵階層ヘッダを含め一切の内容を判別できないこと。
2. **認証後展開（Authenticate-then-Decompress）**: 外層二重カスケード AEAD の認証タグ検証に合格するまで、1 バイトたりとも解凍処理を実行しないこと（展開爆弾／Zip Bomb 攻撃を物理遮断）。
3. **高圧縮効率 ＆ Base64 膨張ゼロ**: JSON・メタデータ構造は DEFLATE 圧縮（約 70〜85% 削減）し、既存の二重暗号化済み原本バイナリは Base64 を剥がした **生バイナリ（`Uint8Array`）** として格納すること（+33% の Base64 膨張および `JSON.stringify` 巨大文字列メモリ逼迫を排除）。
4. **二重防御（Defense-in-Depth）**: 外層コンテナ暗号化（マスターパスフレーズ由来独立外層鍵による `AES-256-GCM × XChaCha20-Poly1305` ＋ 64 KiB パディング）の内側に、既存の 3 層鍵階層 E2EE（`MVK → GLK / CK → 独立 DEK`）および内層 `manifestSha256` 検証をそのまま維持する。

### 4.2 外層コンテナ構造（全 152 バイト固定ヘッダ ＋ 外層暗号文）

| オフセット (Byte) | 長さ (Byte) | 型 | フィールド名 | 説明・不変条件 |
| :--- | :--- | :--- | :--- | :--- |
| `0..7` | 8 | ASCII bytes | `magic` | 固定マジックバイト `SHKBVLT\0`（`0x53 0x48 0x4B 0x42 0x56 0x4C 0x54 0x00`）。全将来バージョン共通。 |
| `8..9` | 2 | `uint16` BE | `formatMajor` | フォーマット MAJOR バージョン（`1.0.0` では `1`）。 |
| `10..11` | 2 | `uint16` BE | `formatMinor` | フォーマット MINOR バージョン（`1.0.0` では `0`）。 |
| `12..13` | 2 | `uint16` BE | `formatPatch` | フォーマット PATCH バージョン（`1.0.0` では `0`）。 |
| `14` | 1 | `uint8` | `cipherSuiteId` | 外層暗号スイート ID。`0x01` = `HKDF-SHA-512 + AES-256-GCM × XChaCha20-Poly1305`。 |
| `15` | 1 | `uint8` | `compressionId` | 内層メタデータ圧縮方式 ID。`0x01` = `DEFLATE (RFC 1951)`。 |
| `16..19` | 4 | `uint32` BE | `paddingBlockSize` | 外層パディング境界サイズ（既定 `65536` = 64 KiB、許容範囲 `4096..1048576` の 2 の冪または正整数）。 |
| `20..23` | 4 | `uint32` BE | `outerArgon2MemoryKiB` | 外層 KDF 用 Argon2id メモリ（KiB）。 |
| `24..27` | 4 | `uint32` BE | `outerArgon2TimeCost` | 外層 KDF 用 Argon2id 反復回数。 |
| `28..31` | 4 | `uint32` BE | `outerArgon2Parallelism` | 外層 KDF 用 Argon2id 並列度。 |
| `32..63` | 32 | raw bytes | `outerArgon2Salt` | 外層 KDF 専用の CSPRNG 32 バイトソルト（金庫本体のソルトと独立）。 |
| `64..95` | 32 | raw bytes | `outerHkdfSalt` | 外層 HKDF-SHA-512 専用の CSPRNG 32 バイトソルト。 |
| `96..107` | 12 | raw bytes | `outerAesGcmIv` | 外層 AES-256-GCM 専用の CSPRNG 12 バイト IV。 |
| `108..131` | 24 | raw bytes | `outerXChaChaNonce` | 外層 XChaCha20-Poly1305 専用の CSPRNG 24 バイト Nonce。 |
| `132..139` | 8 | `uint64` BE | `outerCiphertextLength` | 後続 `outerCiphertext` の厳密バイト長（JS 安全整数上限および最大コンテナ容量上限を検証）。 |
| `140..151` | 12 | raw bytes | `reserved` | 予約領域（`1.0.0` では全 12 バイト `0x00` 必須）。 |
| `152..(152+L-1)` | `L` | raw bytes | `outerCiphertext` | 外層二重カスケード AEAD 暗号文。ファイル総バイト長は **厳密に `152 + L`** であること（末尾ゴミバイト厳禁）。 |

#### 外層鍵導出 ＆ 外層 AAD バインディング
1. **外層マスター鍵導出**: Web Worker 隔離の Argon2id により `outerKey = Argon2id(masterPassphrase, outerArgon2Salt, outerArgon2Params, 32B)` を導出する（使用後は即座に `outerKey.fill(0)` で Zeroize）。
2. **HKDF-SHA-512 独立 2 鍵分離**: `outerKey` と `outerHkdfSalt` からドメイン分離ラベル（`SHOKOBAN-VAULT-CONTAINER-V1-OUTER-AEAD`）を用いて、互いに独立した 32B `K_aes` と 32B `K_xchacha` を導出する。
3. **外層 AAD**: **ヘッダ先頭 152 バイトの生バイト列そのもの（`bytes[0..151]`）** を外層 AES-256-GCM および XChaCha20-Poly1305 双方の AAD として結合する。これにより、バージョン番号・暗号スイート ID・Argon2id パラメータ・パディング長・予約領域の **1 ビットでも改ざんされた場合は復号・解凍前に即座に認証失敗** となる。
4. **外層パディング**: 内層バイナリ列 `P` に対し、`[originalLength: uint64 BE (8B)][P][zeroPadding...]` を `paddingBlockSize`（既定 64 KiB）の倍数長へパディングしてから二重暗号化する。復号後は先頭 8 バイト長と末尾ゼロパディングの厳密整合を検証する。

### 4.3 内層ペイロード構造（外層復号・アンパディング後の認証済みバイナリストリーム）

外層 AEAD の検証・復号・アンパディングを通過したバイト列は、以下の構造を持つ。

#### (A) 内層ヘッダ（52 バイト固定）
| オフセット | 長さ | 型 | フィールド名 | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| `0..3` | 4 | ASCII bytes | `innerMagic` | 固定 `SHKI`（`0x53 0x48 0x4B 0x49`） |
| `4..7` | 4 | `uint32` BE | `innerFlags` | 予約フラグ（`1.0.0` では `0x00000000` 必須） |
| `8..11` | 4 | `uint32` BE | `compressedMetaLen` | 後続の DEFLATE 圧縮済みメタデータ JSON のバイト長 |
| `12..15` | 4 | `uint32` BE | `uncompressedMetaLen` | 展開後メタデータ JSON の厳密バイト長（展開上限ガード：`<= 128 MiB`） |
| `16..19` | 4 | `uint32` BE | `blobFrameCount` | 後続の暗号化原本バイナリフレーム数 |
| `20..51` | 32 | raw bytes | `manifestSha256` | 「展開後メタデータ JSON 生バイト列 ＋ 全原本フレーム列」の SHA-256 ダイジェスト（定数時間比較で検証） |

#### (B) 圧縮メタデータ領域（`compressedMetaLen` バイト）
DEFLATE（RFC 1951）で圧縮された UTF-8 JSON（禁止プロトタイプキー `__proto__` / `constructor` / `prototype` 厳禁）：
```json
{
  "dataFormatVersion": "1.0.0",
  "exportedAtIso": "2026-12-22T01:00:00.000Z",
  "header": { "...VaultKeyHeader..." },
  "encryptedGlobal": { "...CascadeEnvelope..." },
  "encryptedCases": {
    "CASE-001": { "...CascadeEnvelope..." }
  },
  "blobManifest": [
    {
      "storageBlobKey": "blob/CASE-001/E-001",
      "suite": "SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305",
      "saltBase64": "...",
      "aesIvBase64": "...",
      "xchachaNonceBase64": "...",
      "aadCanonical": "...",
      "blockSize": 4096,
      "rawCiphertextByteLength": 123456
    }
  ]
}
```
- `blobManifest` は `storageBlobKey` のコードポイント昇順で正規化ソートする。
- 重い原本ファイルの暗号文本体（`ciphertext`）は JSON へ入れず、後続の (C) 生バイナリフレーム領域へ格納する（Base64 による +33% 膨張を完全排除）。

#### (C) 暗号化原本生バイナリフレーム領域（`blobFrameCount` 件連続）
`blobManifest` と同一順序で、各原本ファイルにつき以下のバイナリフレームを連続格納する：
| 順序 | 長さ | 型 | フィールド | 説明 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 4B | `uint32` BE | `keyByteLength` | `storageBlobKey`（UTF-8）のバイト長 |
| 2 | `keyByteLength` | UTF-8 bytes | `storageBlobKey` | `blobManifest[i].storageBlobKey` と完全一致必須 |
| 3 | 4B | `uint32` BE | `rawCiphertextByteLength` | 暗号文生バイト長（`blobManifest[i].rawCiphertextByteLength` と完全一致必須） |
| 4 | `rawCiphertextByteLength` | raw bytes | `rawCiphertextBytes` | 原本の 3 層鍵階層 E2EE 暗号文の生バイト列（`Uint8Array`） |

#### (D) 内層完全性検証（`manifestSha256`）
- 内層ヘッダの `manifestSha256` は、展開後メタデータ JSON の正確な UTF-8 バイト列に続けて、全 `blobFrames` の生バイト列を連結したストリームの SHA-256 と定数時間比較で完全一致しなければならない。
- 展開後サイズが `uncompressedMetaLen` と一致しない場合・上限（128 MiB）を超過する場合は `SIZE_LIMIT_EXCEEDED`、フレーム終端がアンパディング後バイト列の終端と厳密に一致しない場合は `INVALID_INPUT`、`manifestSha256` が不一致の場合は `AUTHENTICATION_FAILED` で即座に拒否する。

---

## 5. 原本同梱網羅性・クラウド未キャッシュ補完規約

1. バックアップ書き出し時、オーケストレータは共通ライブラリ（`global.evidences`）および全ワークスペース（`cases[*].evidences`）が参照するすべての `storageBlobKey` を列挙する。
2. ローカル IndexedDB にキャッシュされていない原本が存在し、クラウド同期先が接続済みの場合は、自動的にクラウドから暗号化バイナリを取得してコンテナへ同梱する。
3. 取得不能な欠損ファイルが存在する場合はサイレントスキップせず、欠損件数と対象 ID を明示通知する。

---

## 6. 検証・CI 恒久不変条件

以下を Phase 8（自動検証）および Phase 9（検収）の必須確認項目とする：
1. `docs/DATA_FORMAT_SPEC.md` に記載された `CURRENT_DATA_FORMAT_VERSION` と実装定数が完全一致していること。
2. 互換維持層のレジストリに登録された **すべてのバージョン** について、`write -> read` 往復テスト・改ざん検知テスト（外層ヘッダ 1bit 改ざん・外層暗号文 1bit 改ざん・末尾ゴミ付与・誤パスフレーズ・未対応バージョン拒否）が全件通過すること。
3. 出力バイナリに平文の事案名・実名・`tenantUid`・`storageBlobKey`・`header` 文字列が 1 バイトも含まれていないことをテストで検証すること。
