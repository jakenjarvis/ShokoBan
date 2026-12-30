/**
 * IF契約 S-04: VaultKeyLifecycleService（過渡期ストアサービス）
 * 参照IF定義書: docs/interfaces/D03-key-hierarchy-engine.md / docs/ARCHITECTURE_LAYERS.md
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type {
  AadContext,
  Argon2Params,
  DataScope,
  OperationMode,
  RandomPort,
  Result,
} from '../../domain/contracts';
import type { VaultKeyHeader } from '../contracts';

export interface UnlockedKeyMaterial {
  readonly mvk: Uint8Array;
  readonly glk: Uint8Array;
  readonly caseKeys: Map<string, Uint8Array>;
}

export interface VaultKeyLifecycleServiceContract {
  buildAad(
    tenantUid: string,
    scope: DataScope,
    caseId: string,
    entityType: string,
    entityId: string,
    version?: number,
  ): AadContext;
  /**
   * 新規3層鍵階層（MVK → GLK / 初期CK）と VaultKeyHeader を初期化する。
   * REQ-139: 初期ヘッダーには headerRevision: 1, kdfGeneration: 1, shreddedCaseIds: [] を設定する。
   */
  initializeKeyHierarchy(params: {
    readonly tenantUid: string;
    readonly operationMode: OperationMode;
    readonly initialCaseId: string;
    readonly kek: Uint8Array;
    readonly usedArgon2Params: Argon2Params;
    readonly nowIso: string;
    readonly rng: RandomPort;
  }): Result<{
    readonly header: VaultKeyHeader;
    readonly recoveryKey: string;
    readonly keyMaterial: UnlockedKeyMaterial;
  }>;
  unlockKeyHierarchyWithKek(header: VaultKeyHeader, kek: Uint8Array): Result<UnlockedKeyMaterial>;
  /**
   * 現行 MVK を新 KEK / 新 Argon2id パラメータで再ラップする（パスフレーズ変更・Argon2id 再設定）。
   * REQ-139: kdfGeneration と headerRevision をそれぞれ +1（未設定時は 1 起点 → 2）し、
   * 既存の shreddedCaseIds・wrappedGlkByMvk・wrappedCaseKeysByMvk を保持する。
   */
  rewrapMvkWithNewKek(params: {
    readonly header: VaultKeyHeader;
    readonly mvk: Uint8Array;
    readonly newKek: Uint8Array;
    readonly newArgon2Params: Argon2Params;
    readonly nowIso: string;
    readonly rng: RandomPort;
  }): Result<VaultKeyHeader>;
  /**
   * 24語リカバリーフレーズ（D-03 規約）を優先復号し、旧形式 SKB-... 文字列にも後方互換フォールバックする。
   * 不正形式・チェックサム不一致時は Result<never>（CRYPTO_INVALID_KEY）を返す。
   */
  decodeRecoveryKeyWithLegacyFallback(formatted: string): Result<Uint8Array>;
  zeroizeKeyMaterial(material: UnlockedKeyMaterial): void;
}
