/**
 * Phase 3: 5-Step Red Tests — オーケストレーション補助 S1 (VaultStateHelpersContract)
 *
 * 規約準拠:
 * - Phase 1-2 確定契約 (src/store/contracts.ts) のみを正として先行Redテストを作成する。
 * - 双方向マスタ移設（case-to-global / global-to-case + 他事案参照ガード + コピー化）、
 *   進捗タスクの5大漏洩ガード、暗号化バックアップ構造検証を1テスト1責務で網羅する。
 */
import { describe, expect, it } from 'vitest';
import type { CanonicalVaultBackupBundle } from '../../domain/backup/vaultBackupSerializer.contract';
import { CIPHER_SUITE_VERSION, type PseudonymRule } from '../../domain/contracts';
import type { ActorRecord, BackgroundTaskProgress, CaseRecord, VaultKeyHeader } from '../contracts';
import { vaultStateHelpers } from '../vaultStateHelpers';

function makeActor(overrides: Partial<ActorRecord> = {}): ActorRecord {
  return {
    id: 'ACT-001',
    scope: 'case',
    caseId: 'case_a',
    kind: 'person',
    realName: '佐藤花子',
    aliasName: '関係者A',
    roleLabel: '契約相手',
    chatAliases: ['花子'],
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

describe('オーケストレーション S1: VaultStateHelpersContract', () => {
  it('[Confirmation] 共通人物IDを参照している複数事案（出来事・取引・メッセージ・ノード）を漏れなく検出する', () => {
    // Arrange
    const caseA = makeCase('case_a', {
      timelineEvents: [
        {
          id: 'EVT-20260410-0001',
          title: '契約',
          description: '',
          occurredAt: '2026-04-10',
          precision: 'date',
          recordedAtIso: '2026-04-10T00:00:00Z',
          timelineOrder: 'm0',
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
    });
    const caseB = makeCase('case_b', {
      transactions: [
        {
          id: 'TX-20260410-0001',
          kind: 'actual-payment',
          recordedAtIso: '2026-04-10T00:00:00Z',
          amountYen: 10000,
          payerActorId: 'ACT-001',
        },
      ],
    });
    const caseC = makeCase('case_c');
    // Act
    const refs = vaultStateHelpers.findCasesReferencingGlobalActor('ACT-001', [
      caseA,
      caseB,
      caseC,
    ]);
    // Assert
    expect(refs).toEqual(['case_a', 'case_b']);
  });

  it('[Confirmation] 事案別人物マスタを共通人物マスタへ昇格移設(case-to-global)できる', () => {
    // Arrange
    const actor = makeActor({ id: 'ACT-001', scope: 'case', caseId: 'case_a' });
    const cases = [makeCase('case_a', { actors: [actor] })];
    // Act
    const res = vaultStateHelpers.executeBidirectionalActorMigration({
      direction: 'case-to-global',
      actorId: 'ACT-001',
      sourceCaseId: 'case_a',
      targetCaseId: 'GLOBAL',
      globalActors: [],
      cases,
      nowIso: '2026-04-15T00:00:00Z',
    });
    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.mode).toBe('moved');
    expect(res.value.nextGlobalActors).toHaveLength(1);
    expect(res.value.nextGlobalActors[0].scope).toBe('global');
    expect(res.value.nextGlobalActors[0].caseId).toBeUndefined();
    expect(res.value.nextCases[0].actors).toHaveLength(0);
  });

  it('[Confirmation] 他事案から参照されていない共通人物マスタを特定事案へ個別移設(global-to-case)できる', () => {
    // Arrange
    const globalActor = makeActor({ id: 'ACT-001', scope: 'global', caseId: undefined });
    const cases = [makeCase('case_a'), makeCase('case_b')];
    // Act
    const res = vaultStateHelpers.executeBidirectionalActorMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: [globalActor],
      cases,
      nowIso: '2026-04-15T00:00:00Z',
    });
    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.mode).toBe('moved');
    expect(res.value.nextGlobalActors).toHaveLength(0);
    expect(res.value.nextCases[0].actors).toHaveLength(1);
    expect(res.value.nextCases[0].actors[0].scope).toBe('case');
    expect(res.value.nextCases[0].actors[0].caseId).toBe('case_a');
  });

  it('[Falsification #7] 他事案から参照中の共通人物マスタの個別移設を MIGRATION_REFERENCED_BY_OTHER_CASES でブロックする', () => {
    // Arrange
    const globalActor = makeActor({ id: 'ACT-001', scope: 'global', caseId: undefined });
    const caseA = makeCase('case_a');
    const caseB = makeCase('case_b', {
      graphNodes: [{ id: 'n1', refId: 'ACT-001', type: 'actor', label: '佐藤花子', x: 0, y: 0 }],
    });
    // Act
    const res = vaultStateHelpers.executeBidirectionalActorMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: [globalActor],
      cases: [caseA, caseB],
      nowIso: '2026-04-15T00:00:00Z',
      forceCopyIfShared: false,
    });
    // Assert
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe('MIGRATION_REFERENCED_BY_OTHER_CASES');
  });

  it('[Confirmation] 他事案参照中でも forceCopyIfShared=true の場合は共通を残したまま事案別コピーを作成する', () => {
    // Arrange
    const globalActor = makeActor({ id: 'ACT-001', scope: 'global', caseId: undefined });
    const caseA = makeCase('case_a');
    const caseB = makeCase('case_b', {
      graphNodes: [{ id: 'n1', refId: 'ACT-001', type: 'actor', label: '佐藤花子', x: 0, y: 0 }],
    });
    // Act
    const res = vaultStateHelpers.executeBidirectionalActorMigration({
      direction: 'global-to-case',
      actorId: 'ACT-001',
      sourceCaseId: 'GLOBAL',
      targetCaseId: 'case_a',
      globalActors: [globalActor],
      cases: [caseA, caseB],
      nowIso: '2026-04-15T00:00:00Z',
      forceCopyIfShared: true,
    });
    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.mode).toBe('copied-due-to-shared-refs');
    expect(res.value.nextGlobalActors).toHaveLength(1);
    expect(res.value.nextCases[0].actors).toHaveLength(1);
    expect(res.value.nextCases[0].actors[0].scope).toBe('case');
  });

  it('[Falsification #11] 仮名モードON時のバックグラウンド進捗タスク文言から実名を仮名へ置換する', () => {
    // Arrange
    const task: BackgroundTaskProgress = {
      id: 't1',
      rawLabel: '佐藤花子 の時系列データを暗号化保存中',
      percent: 45,
      status: 'running',
    };
    const rules: PseudonymRule[] = [
      { id: 'r1', realValue: '佐藤花子', aliasValue: '当事者A', scope: 'case', category: 'person' },
    ];
    // Act
    const label = vaultStateHelpers.sanitizeBackgroundTaskLabel(task, true, rules);
    // Assert
    expect(label).not.toContain('佐藤花子');
    expect(label).toContain('当事者A');
  });

  it('[Falsification #11] 仮名モードON時の進捗タスクに含まれるファイル名全体が保護対象ファイル名へ置換される', () => {
    // Arrange
    const task: BackgroundTaskProgress = {
      id: 't2',
      rawLabel: '佐藤花子_通帳写し.pdf を暗号化保存中',
      percent: 60,
      status: 'running',
    };
    const rules: PseudonymRule[] = [
      { id: 'r1', realValue: '佐藤花子', aliasValue: '当事者A', scope: 'case', category: 'person' },
    ];
    // Act
    const label = vaultStateHelpers.sanitizeBackgroundTaskLabel(task, true, rules);
    // Assert
    expect(label).toBe('保護対象ファイル.pdf を暗号化保存中');
  });

  it('[Falsification #1 & #11] 形式不正または旧JSON形式のバックアップ構造を INVALID_INPUT で拒否する', () => {
    // Act
    const bad = vaultStateHelpers.validateCanonicalBackupBundle({
      format: 'shokoban-vault-backup-v1',
    });
    // Assert
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.error.code).toBe('INVALID_INPUT');
  });

  it('[Confirmation] 仕様通りの正規暗号化バックアップ束（CanonicalVaultBackupBundle）を受理する', () => {
    // Arrange
    const dummyEnvelope = {
      suite: CIPHER_SUITE_VERSION,
      saltBase64: 'AA==',
      aesIvBase64: 'AA==',
      xchachaNonceBase64: 'AA==',
      ciphertextBase64: 'AA==',
      aadCanonical: 'u|global|GLOBAL|g|g|1|' + CIPHER_SUITE_VERSION,
      blockSize: 256,
    };
    const valid: CanonicalVaultBackupBundle<VaultKeyHeader> = {
      exportedAtIso: '2026-04-15T00:00:00Z',
      header: {
        version: 1,
        tenantUid: 'local_user',
        operationMode: 'local',
        argon2Params: { memoryKiB: 65536, iterations: 4, parallelism: 1, saltBase64: 'AA==' },
        wrappedMvkByKek: { keyId: 'mvk', envelope: dummyEnvelope },
        wrappedMvkByRecovery: { keyId: 'mvk-r', envelope: dummyEnvelope },
        wrappedGlkByMvk: { keyId: 'glk', envelope: dummyEnvelope },
        wrappedCaseKeysByMvk: {},
        createdAtIso: '2026-04-15T00:00:00Z',
        updatedAtIso: '2026-04-15T00:00:00Z',
      },
      encryptedGlobal: dummyEnvelope,
      encryptedCases: {},
      encryptedBlobs: {},
    };
    // Act
    const res = vaultStateHelpers.validateCanonicalBackupBundle(valid);
    // Assert
    expect(res.ok).toBe(true);
  });
});
