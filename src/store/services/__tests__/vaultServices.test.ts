/**
 * Phase 3 Red Tests: S-01 (ActorMigrationPlanner), S-02 (VaultBackupSerializer),
 *                    S-03 (ProgressMaskingPolicy), S-04 (VaultKeyLifecycleService)
 * 参照IF定義書:
 * - docs/interfaces/S01-actor-migration-planner.md
 * - docs/interfaces/S02-vault-backup-serializer.md
 * - docs/interfaces/S03-progress-masking-policy.md
 * - docs/interfaces/S04-vault-key-lifecycle-service.md
 */
import { describe, expect, it } from 'vitest';
import type { PseudonymRule, RandomPort } from '../../../domain/contracts';
import type {
  ActorRecord,
  BackgroundTaskProgress,
  CaseRecord,
  VaultKeyHeader,
} from '../../contracts';
import { actorMigrationPlanner } from '../actorMigrationPlanner';
import { progressMaskingPolicy } from '../progressMaskingPolicy';
import { vaultBackupSerializer } from '../vaultBackupSerializer';
import { vaultKeyLifecycleService } from '../vaultKeyLifecycleService';

function makeDeterministicRng(seed = 55): RandomPort {
  let state = seed >>> 0;
  return {
    getBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        out[i] = (state >>> 24) & 0xff;
      }
      return out;
    },
  };
}

function makeActor(overrides: Partial<ActorRecord> = {}): ActorRecord {
  return {
    id: 'ACT-001',
    scope: 'case',
    caseId: 'case_a',
    kind: 'person',
    realName: '佐藤花子',
    aliasName: '関係者A',
    roleLabel: '契約相手',
    chatAliases: [],
    notes: '',
    createdAtIso: '2026-04-01T00:00:00Z',
    updatedAtIso: '2026-04-01T00:00:00Z',
    ...overrides,
  };
}

function makeCase(id: string, overrides: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id,
    title: `事案_${id}`,
    disputeType: 'loan',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00Z',
    updatedAtIso: '2026-04-01T00:00:00Z',
    revision: 1,
    actors: [],
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
    ...overrides,
  };
}

describe('S-01: ActorMigrationPlanner (docs/interfaces/S01-actor-migration-planner.md)', () => {
  it('[Confirmation] 事案別→共通および参照なしの共通→事案別の双方向移設を正確に算出する', () => {
    const actor = makeActor({ id: 'ACT-001', scope: 'case', caseId: 'case_a' });
    const toGlobal = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-global',
      actorId: 'ACT-001',
      sourceCaseId: 'case_a',
      targetCaseId: 'GLOBAL',
      globalActors: [],
      cases: [makeCase('case_a', { actors: [actor] })],
      nowIso: '2026-04-15T00:00:00Z',
    });
    expect(toGlobal.ok).toBe(true);
    if (!toGlobal.ok) return;
    expect(toGlobal.value.nextGlobalActors[0].scope).toBe('global');

    const backToCase = actorMigrationPlanner.planAndApplyMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: toGlobal.value.nextGlobalActors,
      cases: toGlobal.value.nextCases,
      nowIso: '2026-04-16T00:00:00Z',
    });
    expect(backToCase.ok).toBe(true);
    if (!backToCase.ok) return;
    expect(backToCase.value.nextGlobalActors).toHaveLength(0);
    expect(backToCase.value.nextCases[0].actors[0].scope).toBe('case');
  });

  it('[Falsification #7] 他事案参照ありの共通→個別移設はブロックし forceCopyIfShared=true 時のみ安全コピーする', () => {
    const globalActor = makeActor({ id: 'ACT-001', scope: 'global', caseId: undefined });
    const cases = [
      makeCase('case_a'),
      makeCase('case_b', {
        agreements: [
          {
            id: 'AGR-001',
            title: '返済合意',
            startDateYmd: '2026-04-01',
            totalInstallments: 1,
            dueDayOfMonth: 25,
            amountYen: 10000,
            annualInterestRateBps: 300,
            payerActorId: 'ACT-001',
          },
        ],
      }),
    ];

    const blocked = actorMigrationPlanner.planAndApplyMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: [globalActor],
      cases,
      nowIso: '2026-04-16T00:00:00Z',
      forceCopyIfShared: false,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe('MIGRATION_REFERENCED_BY_OTHER_CASES');

    const copied = actorMigrationPlanner.planAndApplyMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: [globalActor],
      cases,
      nowIso: '2026-04-16T00:00:00Z',
      forceCopyIfShared: true,
    });
    expect(copied.ok).toBe(true);
    if (!copied.ok) return;
    expect(copied.value.mode).toBe('copied-due-to-shared-refs');
    expect(copied.value.nextGlobalActors).toHaveLength(1);
    expect(copied.value.nextCases[0].actors).toHaveLength(1);
  });

  it('[Confirmation] S01-C03: case-to-case 移設（移動・明示独立コピー）と global<->case の明示独立コピー、bankAccountMemo 保持・同一事案拒否を保証する', () => {
    const actorWithBank = makeActor({
      id: 'ACT-BANK-1',
      scope: 'case',
      caseId: 'case_a',
      bankAccountMemo: 'みずほ銀行 新宿支店 普通 1234567',
    });
    const cases = [makeCase('case_a', { actors: [actorWithBank] }), makeCase('case_b')];

    // 1. case-to-case independent-copy
    const c2cCopy = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-case',
      mode: 'independent-copy',
      actorId: 'ACT-BANK-1',
      sourceCaseId: 'case_a',
      targetCaseId: 'case_b',
      globalActors: [],
      cases,
      nowIso: '2026-04-17T00:00:00Z',
    });
    expect(c2cCopy.ok).toBe(true);
    if (!c2cCopy.ok) return;
    expect(c2cCopy.value.mode).toBe('copied');
    expect(c2cCopy.value.nextCases[0].actors).toHaveLength(1);
    expect(c2cCopy.value.nextCases[1].actors).toHaveLength(1);
    expect(c2cCopy.value.nextCases[1].actors[0].caseId).toBe('case_b');
    expect(c2cCopy.value.nextCases[1].actors[0].bankAccountMemo).toBe(
      'みずほ銀行 新宿支店 普通 1234567',
    );

    // 2. case-to-case move
    const c2cMove = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-case',
      mode: 'move',
      actorId: 'ACT-BANK-1',
      sourceCaseId: 'case_a',
      targetCaseId: 'case_b',
      globalActors: [],
      cases,
      nowIso: '2026-04-17T00:00:00Z',
    });
    expect(c2cMove.ok).toBe(true);
    if (!c2cMove.ok) return;
    expect(c2cMove.value.mode).toBe('moved');
    expect(c2cMove.value.nextCases[0].actors).toHaveLength(0);
    expect(c2cMove.value.nextCases[1].actors).toHaveLength(1);
    expect(c2cMove.value.nextCases[1].actors[0].bankAccountMemo).toBe(
      'みずほ銀行 新宿支店 普通 1234567',
    );

    // 3. case-to-global explicit independent-copy keeps original in source case
    const c2gCopy = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-global',
      mode: 'independent-copy',
      actorId: 'ACT-BANK-1',
      sourceCaseId: 'case_a',
      targetCaseId: 'GLOBAL',
      globalActors: [],
      cases,
      nowIso: '2026-04-17T00:00:00Z',
    });
    expect(c2gCopy.ok).toBe(true);
    if (!c2gCopy.ok) return;
    expect(c2gCopy.value.mode).toBe('copied');
    expect(c2gCopy.value.nextCases[0].actors).toHaveLength(1);
    expect(c2gCopy.value.nextGlobalActors).toHaveLength(1);
    expect(c2gCopy.value.nextGlobalActors[0].bankAccountMemo).toBe(
      'みずほ銀行 新宿支店 普通 1234567',
    );

    // 4. Same source & target case rejected
    const sameCase = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-case',
      mode: 'move',
      actorId: 'ACT-BANK-1',
      sourceCaseId: 'case_a',
      targetCaseId: 'case_a',
      globalActors: [],
      cases,
      nowIso: '2026-04-17T00:00:00Z',
    });
    expect(sameCase.ok).toBe(false);
    if (!sameCase.ok) expect(sameCase.error.code).toBe('INVALID_INPUT');
  });
});

describe('S-02: VaultBackupSerializer (v1.7 D-28 Rev.2 / .shokoban-vault SemVer 1.0.0)', () => {
  it('[Confirmation] S02-C01: assembleCanonicalBundle・validateCanonicalBundle・collectReferencedBlobKeysFromVault・computeBackupBundlePreview が v1.7 バイナリコンテナ束へ整合する', () => {
    const rng = makeDeterministicRng(19);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'u1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek: rng.getBytes(32),
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-12-22T00:00:00.000Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    const validEnv = init.value.header.wrappedGlkByMvk.envelope;

    const assembled = vaultBackupSerializer.assembleCanonicalBundle({
      header: init.value.header,
      encryptedGlobal: validEnv,
      encryptedCases: { case_001: validEnv },
      encryptedBlobs: { 'blob:E-001': validEnv },
      exportedAtIso: '2026-12-22T00:00:00.000Z',
    });
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    expect(assembled.value.encryptedBlobs['blob:E-001']).toEqual(validEnv);
    expect(vaultBackupSerializer.validateCanonicalBundle(assembled.value).ok).toBe(true);

    const caseWithEvidence = makeCase('case_001', {
      evidences: [
        {
          id: 'E-001',
          title: '原本契約書',
          category: 'contract',
          fileName: 'contract.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 102_400,
          hashes: {
            sha256: 'a'.repeat(64),
            sha512: 'b'.repeat(128),
          },
          storageProvider: 'indexeddb-local',
          storageBlobKey: 'blob:E-001',
          isPasswordProtectedPdf: false,
          ocrText: '',
          subAnchors: [],
          recipe: {
            evidenceId: 'E-001',
            redactions: [],
            highlights: [],
            stripExifOnExport: true,
            layoutMode: 'a4-split',
          },
          recordedAtIso: '2026-12-22T00:00:00.000Z',
        },
      ],
    });
    const keys = vaultBackupSerializer.collectReferencedBlobKeysFromVault({
      globalPayload: null,
      cases: [caseWithEvidence],
    });
    expect(keys).toEqual(['blob:E-001']);

    const preview = vaultBackupSerializer.computeBackupBundlePreview({
      globalPayload: null,
      cases: [caseWithEvidence],
    });
    expect(preview.formatVersion).toBe('1.0.0');
    expect(preview.caseCount).toBe(1);
    expect(preview.blobCount).toBe(1);
    expect(preview.totalEncryptedBlobBytes).toBe(102_400);
  });

  it('[Falsification #1/#3/#11] S02-F01: スイート改ざん・プロトタイプ汚染・旧JSON v1/v2 形式を INVALID_INPUT で拒否する', () => {
    const rng = makeDeterministicRng(29);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'u1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek: rng.getBytes(32),
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-12-22T00:00:00.000Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    const validEnv = init.value.header.wrappedGlkByMvk.envelope;

    const assembled = vaultBackupSerializer.assembleCanonicalBundle({
      header: init.value.header,
      encryptedGlobal: validEnv,
      encryptedCases: { case_001: validEnv },
      encryptedBlobs: { 'blob:E-001': validEnv },
      exportedAtIso: '2026-12-22T00:00:00.000Z',
    });
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;

    const tamperedSuite = vaultBackupSerializer.validateCanonicalBundle({
      ...assembled.value,
      encryptedGlobal: { ...validEnv, suite: 'tampered-suite' },
    });
    const pollutedBlobs = JSON.parse(`{"constructor": ${JSON.stringify(validEnv)}}`) as Record<
      string,
      unknown
    >;
    const pollutedRes = vaultBackupSerializer.validateCanonicalBundle({
      ...assembled.value,
      encryptedBlobs: pollutedBlobs,
    });
    const legacyV1 = vaultBackupSerializer.validateCanonicalBundle({
      format: 'shokoban-vault-backup-v1',
      exportedAtIso: '2026-12-22T00:00:00.000Z',
      header: init.value.header,
      encryptedGlobal: validEnv,
      encryptedCases: { case_001: validEnv },
    });

    for (const failure of [tamperedSuite, pollutedRes, legacyV1]) {
      expect(failure.ok).toBe(false);
      if (!failure.ok) {
        expect(failure.error.code).toBe('INVALID_INPUT');
      }
    }
  });
});

describe('S-03: ProgressMaskingPolicy (docs/interfaces/S03-progress-masking-policy.md)', () => {
  it('[Confirmation & Falsification #11] 仮名ON時はファイル名全体保護・実名仮名化・未登録電話伏字を適用し、OFF時は無改変とする', () => {
    const rules: PseudonymRule[] = [
      { id: 'r1', realValue: '佐藤花子', aliasValue: '当事者A', scope: 'case', category: 'person' },
    ];
    const taskFile: BackgroundTaskProgress = {
      id: 't1',
      rawLabel: '佐藤花子_通帳.pdf を保存中',
      percent: 50,
      status: 'running',
    };
    const taskInline: BackgroundTaskProgress = {
      id: 't2',
      rawLabel: '佐藤花子 090-1111-2222 を同期中',
      percent: 50,
      status: 'running',
    };

    expect(progressMaskingPolicy.sanitizeTaskLabel(taskFile, true, rules)).toBe(
      '保護対象ファイル.pdf を保存中',
    );
    const maskedInline = progressMaskingPolicy.sanitizeTaskLabel(taskInline, true, rules);
    expect(maskedInline).toContain('当事者A');
    expect(maskedInline).not.toContain('佐藤花子');
    expect(maskedInline).not.toContain('090-1111-2222');
    expect(progressMaskingPolicy.sanitizeTaskLabel(taskFile, false, rules)).toBe(
      '佐藤花子_通帳.pdf を保存中',
    );
  });
});

describe('S-04: VaultKeyLifecycleService (docs/interfaces/S04-vault-key-lifecycle-service.md)', () => {
  it('[Confirmation] 3層鍵初期化→KEK解錠→新KEKへのMVK再ラップ（GLK/CK不変）→Zeroizeが一貫成立する', () => {
    const rng = makeDeterministicRng(77);
    const kek1 = rng.getBytes(32);
    const kek2 = rng.getBytes(32);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek: kek1,
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-04-15T00:00:00Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    const unlocked1 = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(init.value.header, kek1);
    expect(unlocked1.ok).toBe(true);
    if (!unlocked1.ok) return;
    expect(Buffer.from(unlocked1.value.glk).equals(Buffer.from(init.value.keyMaterial.glk))).toBe(
      true,
    );

    // パスフレーズ変更（MVK再ラップのみ）
    const rewrapped = vaultKeyLifecycleService.rewrapMvkWithNewKek({
      header: init.value.header,
      mvk: unlocked1.value.mvk,
      newKek: kek2,
      newArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'BB==' },
      nowIso: '2026-04-16T00:00:00Z',
      rng,
    });
    expect(rewrapped.ok).toBe(true);
    if (!rewrapped.ok) return;

    // 旧KEKは拒否、新KEKで同一GLK/CKが復号できる
    expect(vaultKeyLifecycleService.unlockKeyHierarchyWithKek(rewrapped.value, kek1).ok).toBe(
      false,
    );
    const unlocked2 = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(rewrapped.value, kek2);
    expect(unlocked2.ok).toBe(true);
    if (!unlocked2.ok) return;
    expect(Buffer.from(unlocked2.value.glk).equals(Buffer.from(init.value.keyMaterial.glk))).toBe(
      true,
    );

    // Zeroize検証
    const mvkRef = unlocked2.value.mvk;
    const glkRef = unlocked2.value.glk;
    vaultKeyLifecycleService.zeroizeKeyMaterial(unlocked2.value);
    expect(Array.from(mvkRef).every((b) => b === 0)).toBe(true);
    expect(Array.from(glkRef).every((b) => b === 0)).toBe(true);
    expect(unlocked2.value.caseKeys.size).toBe(0);
  });

  it('[Falsification #11] CaseKeyの1つが改ざんされている場合、解錠は失敗し部分復号鍵を残さない', () => {
    const rng = makeDeterministicRng(88);
    const kek = rng.getBytes(32);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek,
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-04-15T00:00:00Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    const brokenHeader: VaultKeyHeader = {
      ...init.value.header,
      wrappedCaseKeysByMvk: {
        ...init.value.header.wrappedCaseKeysByMvk,
        case_001: {
          ...init.value.header.wrappedCaseKeysByMvk.case_001,
          envelope: {
            ...init.value.header.wrappedCaseKeysByMvk.case_001.envelope,
            ciphertextBase64: 'AAAA',
          },
        },
      },
    };
    const res = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(brokenHeader, kek);
    expect(res.ok).toBe(false);
  });

  it('[Falsification #1 & #11] 不正鍵長(16B)のKEKを CRYPTO_INVALID_KEY で拒否する', () => {
    const rng = makeDeterministicRng(99);
    const res = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek: new Uint8Array(16),
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-04-15T00:00:00Z',
      rng,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe('CRYPTO_INVALID_KEY');
  });

  it('[Confirmation] S04-C02: 24語リカバリーフレーズと旧 SKB- 形式の双方を decodeRecoveryKeyWithLegacyFallback で 32byte 鍵へ復元し MVK をアンラップできる', async () => {
    const { cascadeAeadCipher } = await import('../../../domain/crypto/cascadeAeadCipher');
    const { encodeShareKeyBase32 } = await import('../../slices/vaultStoreTypes');
    const rng = makeDeterministicRng(101);
    const kek = rng.getBytes(32);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek,
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-04-15T00:00:00Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    // 24語形式であること
    expect(init.value.recoveryKey.trim().split(/\s+/)).toHaveLength(24);

    // 24語からの復元で wrappedMvkByRecovery がアンラップできる
    const decoded24 = vaultKeyLifecycleService.decodeRecoveryKeyWithLegacyFallback(
      init.value.recoveryKey,
    );
    expect(decoded24.ok).toBe(true);
    if (decoded24.ok) {
      const aadCtx = vaultKeyLifecycleService.buildAad(
        'owner_1',
        'global',
        'GLOBAL',
        'mvk',
        'recovery',
      );
      const unwrapped = cascadeAeadCipher.decryptCascade(
        init.value.header.wrappedMvkByRecovery.envelope as Parameters<
          typeof cascadeAeadCipher.decryptCascade
        >[0],
        decoded24.value,
        {
          tenantUid: aadCtx.tenantUid,
          scope: aadCtx.scope,
          caseId: aadCtx.caseId,
          recordType: aadCtx.entityType,
          recordId: aadCtx.entityId,
          keyVersion: aadCtx.version,
        },
      );
      expect(unwrapped.ok).toBe(true);
      if (unwrapped.ok) {
        expect(Array.from(unwrapped.value)).toEqual(Array.from(init.value.keyMaterial.mvk));
      }
    }

    // 旧 SKB-... 形式からの後方互換復元
    const sampleRaw = rng.getBytes(32);
    const legacyEncoded = encodeShareKeyBase32(sampleRaw);
    expect(legacyEncoded.startsWith('SKB-')).toBe(true);
    const decodedLegacy =
      vaultKeyLifecycleService.decodeRecoveryKeyWithLegacyFallback(legacyEncoded);
    expect(decodedLegacy.ok).toBe(true);
    if (decodedLegacy.ok) {
      expect(Array.from(decodedLegacy.value)).toEqual(Array.from(sampleRaw));
    }
  });

  it('[Falsification #1/#3/#11] S04-F03: 空文字・23語・チェックサム改ざん・破損SKB形式は CRYPTO_INVALID_KEY で拒否する', () => {
    const rng = makeDeterministicRng(102);
    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_1',
      operationMode: 'local',
      initialCaseId: 'case_001',
      kek: rng.getBytes(32),
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-04-15T00:00:00Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    const words = init.value.recoveryKey.trim().split(/\s+/);
    const truncated23 = words.slice(0, 23).join(' ');
    const tampered24 = [...words.slice(0, 23), words[23] === words[0] ? words[1] : words[0]].join(
      ' ',
    );

    for (const invalid of ['', '   ', truncated23, tampered24, 'SKB-INVALID-0000']) {
      const res = vaultKeyLifecycleService.decodeRecoveryKeyWithLegacyFallback(invalid);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('CRYPTO_INVALID_KEY');
      }
    }
  });

  it('[Confirmation] S02-C03 (v1.8 REQ-137): computeBackupBundlePreview は原本証跡 sizeBytes に加え Office 文書 officeFileSizeBytes を合算する', () => {
    const c1 = makeCase('case_office_1', {
      evidences: [
        {
          id: 'E-001',
          title: '原本PDF',
          category: 'contract',
          fileName: 'a.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1_500_000,
          hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
          storageProvider: 'indexeddb-local',
          storageBlobKey: 'blob:case_office_1:E-001',
          ocrText: '',
          subAnchors: [],
          recipe: {
            evidenceId: 'E-001',
            stripExifOnExport: true,
            layoutMode: 'raw-a4-sequential',
            redactions: [],
            highlights: [],
          },
          recordedAtIso: '2026-04-01T00:00:00Z',
        },
      ],
      documents: [
        {
          id: 'DOC-001',
          title: '訴状Word',
          docKind: 'office-checkout',
          content: '',
          officeBlobKey: 'office:case_office_1:DOC-001:v1',
          officeFileName: 'complaint.docx',
          officeFileSizeBytes: 2_500_000,
          versions: [],
          linkedRefs: [],
          updatedAtIso: '2026-04-01T00:00:00Z',
        },
        {
          id: 'DOC-002',
          title: '旧Office(サイズ未記録)',
          docKind: 'office-checkout',
          content: '',
          officeBlobKey: 'office:case_office_1:DOC-002:v1',
          versions: [],
          linkedRefs: [],
          updatedAtIso: '2026-04-01T00:00:00Z',
        },
      ],
    });
    const preview = vaultBackupSerializer.computeBackupBundlePreview({
      cases: [c1],
      globalPayload: {
        revision: 1,
        actors: [],
        pseudonymRules: [],
        lawBookmarks: [],
        aiProfiles: [],
        activeAiProfileId: 'ai-browser-rules',
        evidences: [],
        documents: [
          {
            id: 'DOC-G1',
            title: '共通Office雛形',
            docKind: 'office-checkout',
            content: '',
            officeBlobKey: 'office:global:DOC-G1:v1',
            officeFileSizeBytes: 500_000,
            versions: [],
            linkedRefs: [],
            updatedAtIso: '2026-04-01T00:00:00Z',
          },
        ],
        templates: [],
        autoLockMinutes: 15,
        backgroundLockPolicy: '5m',
        fontSize: 'md',
        darkMode: false,
        defaultOutputPosition: 'neutral',
      },
    });

    expect(preview.caseCount).toBe(1);
    expect(preview.blobCount).toBe(4);
    expect(preview.totalEncryptedBlobBytes).toBe(4_500_000);
  });

  it('[Confirmation] S04-C03 (v1.8 REQ-139): initializeKeyHierarchy は headerRevision=1/kdfGeneration=1/shreddedCaseIds=[] を設定し、rewrapMvkWithNewKek は MVK/GLK/shreddedCaseIds を維持したまま世代と版を+1する', () => {
    const rng = makeDeterministicRng(108);
    const kek1 = rng.getBytes(32);
    const kek2 = rng.getBytes(32);

    const init = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: 'owner_sync',
      operationMode: 'byo-cloud',
      initialCaseId: 'case_001',
      kek: kek1,
      usedArgon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
      nowIso: '2026-12-23T00:00:00.000Z',
      rng,
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    expect(init.value.header.headerRevision).toBe(1);
    expect(init.value.header.kdfGeneration).toBe(1);
    expect(init.value.header.shreddedCaseIds).toEqual([]);

    const headerWithShred: VaultKeyHeader = {
      ...init.value.header,
      shreddedCaseIds: ['case_shredded_old'],
    };
    const rewrapped = vaultKeyLifecycleService.rewrapMvkWithNewKek({
      header: headerWithShred,
      mvk: init.value.keyMaterial.mvk,
      newKek: kek2,
      newArgon2Params: { memoryKiB: 131072, iterations: 4, parallelism: 2, saltBase64: 'BB==' },
      nowIso: '2026-12-23T01:00:00.000Z',
      rng,
    });
    expect(rewrapped.ok).toBe(true);
    if (!rewrapped.ok) return;

    expect(rewrapped.value.headerRevision).toBe(2);
    expect(rewrapped.value.kdfGeneration).toBe(2);
    expect(rewrapped.value.shreddedCaseIds).toEqual(['case_shredded_old']);

    // Unlock with kek2 yields exact same MVK and GLK
    const unlocked2 = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(rewrapped.value, kek2);
    expect(unlocked2.ok).toBe(true);
    if (unlocked2.ok) {
      expect(Array.from(unlocked2.value.mvk)).toEqual(Array.from(init.value.keyMaterial.mvk));
      expect(Array.from(unlocked2.value.glk)).toEqual(Array.from(init.value.keyMaterial.glk));
    }
  });
});
