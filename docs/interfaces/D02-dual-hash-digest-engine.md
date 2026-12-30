# IF定義書: D-02 DualHashDigestEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-02`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-crypto`
- **目標契約ファイル**: `src/domain/crypto/dualHashDigestEngine.contract.ts`
- **選択理由**: 暗号鍵や外部 I/O に依存せず、原本バイト列の完全性証明（二重ハッシュ計算と定数時間比較）のみを独立して検証できる純粋ドメイン部品であるため。
- **責務の要約**: バイト列から `SHA-256` / `SHA-512` 二重ハッシュダイジェストを算出し、定数時間比較による改ざん・重複照合を行う。
- **非責務 (Non-Responsibilities)**:
  - ファイル読込・ストリーム I/O・Web Worker 管理
  - 暗号化・復号・鍵ラップ（`D-01`, `D-03` の責務）
  - 重複証跡レコード管理・再検証履歴構築（`D-07` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface DualHashVerificationResult {
  readonly matched: boolean;
  readonly sha256Matched: boolean;
  readonly sha512Matched: boolean;
  readonly actual: DualHashDigest;
}

export interface DualHashDigestEngine {
  computeDualHash(data: Uint8Array): Result<DualHashDigest>;
  verifyDualHash(data: Uint8Array, expected: DualHashDigest): Result<DualHashVerificationResult>;
  validateDigestFormat(digest: DualHashDigest): Result<DualHashDigest>;
  constantTimeEqualHex(a: string, b: string): boolean;
}
```
- **入力 (Inputs)**: 原本バイト列 `Uint8Array`、期待される `DualHashDigest`、比較対象 16進文字列。
- **出力 (Outputs)**: 64文字小文字 Hex（SHA-256）および 128文字小文字 Hex（SHA-512）の `DualHashDigest`、または定数時間照合結果。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `expected.sha256` が `^[0-9a-f]{64}$` に不一致、`expected.sha512` が `^[0-9a-f]{128}$` に不一致、または入力が `Uint8Array` でない場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ハッシュ対象ファイルの原本バイト列を改変せずに読み込み済みであること。
- 一括再検証を実行すべきタイミングであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 空バイト列（0 byte）でも決定論的に正当な `SHA-256` / `SHA-512` を返す。
- 比較は常に固定時間（`constantTimeEqualHex`）で実行し、短絡評価によるタイミング漏洩を排除する。
- `matched === (sha256Matched && sha512Matched)` を常に保証する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋ハッシュ実装 `@noble/hashes` のみ）。
- **交換境界**: 将来的なハッシュアルゴリズム追加（例：SHA-3 / BLAKE3 併記）時に交換・拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `D-01`（AEAD 暗号）または `D-07`（証跡完全性管理）へハッシュ計算を吸収する案。
- **棄却理由**: ハッシュ計算は原本証跡・文書昇格・2フェーズ移設・バックアップ検証の複数部品から共通利用される独立プリミティブであるため。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
