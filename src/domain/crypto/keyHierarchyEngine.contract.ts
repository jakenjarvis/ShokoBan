/**
 * IF契約 D-03: KeyHierarchyEngine
 * 参照IF定義書: docs/interfaces/D03-key-hierarchy-engine.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import type {
  AadContext,
  CascadeEnvelope,
  CsprngPort,
  Result,
  VaultScope,
} from '../common/contracts';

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
  ): Result<{
    readonly keyRing: UnlockedKeyRing;
    readonly wrapped: WrappedKeySet;
    readonly recoveryWords: readonly string[];
  }>;
  unlockHierarchy(mvk: Uint8Array, wrapped: WrappedKeySet): Result<UnlockedKeyRing>;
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
