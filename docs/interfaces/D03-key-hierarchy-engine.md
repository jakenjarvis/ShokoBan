# IF定義書: D-03 KeyHierarchyEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-03`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-crypto`
- **目標契約ファイル**: `src/domain/crypto/keyHierarchyEngine.contract.ts`
- **選択理由**: 3層鍵階層（`MVK → GLK / CK / SK → DEK`）と24語リカバリーキーの数理的・暗号学的整合性を外部 I/O なしで完全検証できる純粋部品であるため。
- **責務の要約**: 3層鍵階層（`MVK → GLK / CK / SK → 独立DEK`）のラップ/アンラップ、24語リカバリーキー符号化/復号、パスフレーズ変更時 MVK 再ラップ、途中失敗時 Zeroize を遂行する。
- **非責務 (Non-Responsibilities)**:
  - Argon2id 鍵派生の Web Worker 実行（`B-01` の責務）
  - クラウド/IndexedDB へのラップ鍵保存（`B-02`, `B-06` の責務）
  - 共通⇄事案別の他事案参照走査・移設計画（`D-04` の責務）
  - 自動ロックタイマー制御（`O-01` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface WrappedKeySet {
  readonly tenantUid: string;
  readonly keyVersion: number;
  readonly wrappedGlk: CascadeEnvelope;
  readonly wrappedCaseKeys: Readonly<Record<string, CascadeEnvelope>>;
  readonly recoveryWrappedMvk?: CascadeEnvelope;
}

export interface UnlockedKeyRing {
  readonly mvk: Uint8Array;
  readonly glk: Uint8Array;
  readonly caseKeys: Readonly<Record<string, Uint8Array>>;
}

export interface KeyHierarchyEngine {
  buildKeyWrapAad(
    tenantUid: string,
    scope: VaultScope,
    caseId: string,
    keyRole: 'glk' | 'ck' | 'sk' | 'dek' | 'mvk-recovery',
    recordId: string,
    keyVersion: number,
  ): Result<AadContext>;
  initializeHierarchy(
    tenantUid: string,
    mvk: Uint8Array,
    initialCaseIds: readonly string[],
    rng: CsprngPort,
  ): Result<{ readonly keyRing: UnlockedKeyRing; readonly wrapped: WrappedKeySet; readonly recoveryWords: readonly string[] }>;
  unlockHierarchy(
    mvk: Uint8Array,
    wrapped: WrappedKeySet,
  ): Result<UnlockedKeyRing>;
  createWrappedCaseKey(
    tenantUid: string,
    caseId: string,
    mvk: Uint8Array,
    keyVersion: number,
    rng: CsprngPort,
  ): Result<{ readonly caseKey: Uint8Array; readonly wrappedCaseKey: CascadeEnvelope }>;
  rewrapMvk(
    currentMvk: Uint8Array,
    newMvk: Uint8Array,
    wrapped: WrappedKeySet,
    rng: CsprngPort,
  ): Result<WrappedKeySet>;
  encodeRecoveryKey(keyBytes: Uint8Array): Result<readonly string[]>;
  decodeRecoveryKey(wordsOrText: string | readonly string[]): Result<Uint8Array>;
  zeroizeKeyRing(keyRing: UnlockedKeyRing): void;
}
```
- **入力 (Inputs)**: 32byte `MVK`、ラップ済鍵集合 `WrappedKeySet`、事案 ID、`CsprngPort`、24語リカバリーフレーズ。
- **出力 (Outputs)**: 解錠済 `UnlockedKeyRing`、ラップ済 `WrappedKeySet`、24語リカバリーワード配列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 鍵長 ≠ 32byte、空 `tenantUid` / `caseId`、24語以外の語数・未登録語彙。
  - `CRYPTO_FAILURE`: チェックサム不一致、アンラップ時の認証失敗・AAD 不一致。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーがパスフレーズ入力または24語リカバリー復元を選択したこと。
- `B-01` により Argon2id で `MVK` が導出済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `unlockHierarchy` や `rewrapMvk` の途中で1つでも鍵のアンラップに失敗した場合、既に復号済みの `GLK` および全 `CK` バッファを即座に `zeroize` してから `CRYPTO_FAILURE` を返す（半端な鍵残存ゼロ保証）。
- 各事案 `CK` は独立した32byte鍵であり、事案削除時は対象 `CK` 破棄により暗号学的完全消去が成立する。
- 24語リカバリーキーは 256bit エントロピー＋チェックサムを検証し、1語誤り・順序入替を確実に検知する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-01`（`CascadeAeadCipher`）。
- **交換境界**: 鍵階層モデル（例：複数デバイス公開鍵ラップやハードウェアキー対応）を導入する際に交換・拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧設計のように `D-02 (keyHierarchy)` と `S-04 (vaultKeyLifecycleService)` に鍵ラップと解錠/Zeroize を二重分散させる案。
- **棄却理由**: 鍵階層ラップと途中失敗時 Zeroize は単一の暗号不変条件を形成するため、`D-03` へ統合して意味的完全性を確保した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
