# IF定義書: B-01 CryptoWorkerClient

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-01`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-crypto`
- **目標契約ファイル**: `src/adapters/crypto/cryptoWorkerClient.contract.ts`
- **選択理由**: Web Worker 隔離実行・`postMessage` 通信・タイムアウト・安全なメインスレッドフォールバックというブラウザランタイム境界をカプセル化し、型安全な `Result` へ変換するため。
- **責務の要約**: Web Worker 隔離上で Argon2id 鍵派生・二重暗号化/復号・二重ハッシュを実行し、タイムアウト管理・進捗通知・安全なフォールバックを提供する。
- **非責務 (Non-Responsibilities)**:
  - 3層鍵階層のラップ戦略（`D-03` の責務）
  - 暗号化データの IndexedDB/クラウド保存（`B-02〜B-06` の責務）
  - 自動ロックや UI 進捗バー制御（`O-01`, `O-05` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface CryptoProgressEvent {
  readonly phase: 'argon2-kdf' | 'encrypt' | 'decrypt' | 'dual-hash';
  readonly percent: number; // 0..100
}

export interface CryptoWorkerClient {
  deriveMvkAsync(
    passphrase: string,
    salt: Uint8Array,
    params: Argon2Params,
    onProgress?: (ev: CryptoProgressEvent) => void,
    timeoutMs?: number,
  ): Promise<Result<Uint8Array>>;
  encryptBytesAsync(
    plaintext: Uint8Array,
    key: Uint8Array,
    aad: AadContext,
    blockSize?: number,
  ): Promise<Result<CascadeEnvelope>>;
  decryptBytesAsync(
    envelope: CascadeEnvelope,
    key: Uint8Array,
    expectedAad: AadContext,
  ): Promise<Result<Uint8Array>>;
  computeDualHashAsync(data: Uint8Array): Promise<Result<DualHashDigest>>;
  terminateWorker(): void;
}
```
- **入力 (Inputs)**: パスフレーズ・Salt・検証済 `Argon2Params`、平文または暗号エンベロープ、32byte 鍵、`AadContext`、進捗コールバック、タイムアウト ms。
- **出力 (Outputs)**: 32byte `MVK`、`CascadeEnvelope`、復号平文、`DualHashDigest`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空パスフレーズ、Salt 長 < 16byte、鍵長 ≠ 32byte、安全下限未満の `Argon2Params`。
  - `CRYPTO_FAILURE`: 認証タグ不一致、AAD 不一致、復号失敗。
  - `TIMEOUT`: Worker が `timeoutMs` 以内に応答しない（Worker を強制終了しクリーン再起動）。
  - `EXTERNAL_IO_ERROR`: Worker 実行環境の致命障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 処理開始前後の進捗 UI 表示（`O-05`）および呼び出しタイミング。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- Web Worker 非対応環境（テスト環境等）でのみ安全にインプロセスフォールバックし、暗号プリミティブ（`D-01`/`D-02`）と完全に同一の結果を返す。
- Worker 応答完了およびエラー/タイムアウト時に内部の鍵/平文バッファを `zeroize` する。
- タイムアウト超過時は応答待ち Promise を放置せず `TIMEOUT` を返却し、ハングした Worker を `terminate()` する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-01`（`CascadeAeadCipher`）、`D-02`（`DualHashDigestEngine`）、`D-30`（`Argon2Params` 安全下限）。
- **交換境界**: WASM Argon2id 実装や WebGPU/SharedArrayBuffer 等の並列暗号基盤へ移行する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: メインスレッド同期実行のみで Argon2id（64〜128 MiB）を実行する案。
- **棄却理由**: ブラウザ UI スレッドが数秒間フリーズし常設進捗バー要件に違反するため、Web Worker 隔離境界アダプタを独立設計した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
