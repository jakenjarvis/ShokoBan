/**
 * Phase 4 (Red) テスト: D-17 FactEvidenceGraphEngine
 * SSOT: docs/interfaces/D17-fact-evidence-graph-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D17-C01..C03, D17-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { factEvidenceGraphEngine } from '../factEvidenceGraphEngine';
import type {
  ClaimAdmissionStatus,
  ClaimRecord,
  ClaimSide,
  FactGraphEdge,
  FactGraphNode,
} from '../factEvidenceGraphEngine.contract';

const BASE_NODES: readonly FactGraphNode[] = [
  { id: 'E-001', entityKind: 'evidence', label: '賃貸借契約書', verificationFlags: [] },
  { id: 'EVT-20260401-0001', entityKind: 'event', label: '退去立会い', verificationFlags: [] },
  { id: 'CLM-001', entityKind: 'claim', label: '敷金返還請求', verificationFlags: [] },
  { id: 'CLM-002', entityKind: 'claim', label: '未裏付け慰謝料請求', verificationFlags: [] },
  { id: 'LAW-001', entityKind: 'law', label: '民法622条の2', verificationFlags: [] },
];

describe('D-17: FactEvidenceGraphEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D17-C01: validateAndAddEdge は各種エッジを元配列非破壊で追加する', () => {
      // Arrange
      const initialEdges: readonly FactGraphEdge[] = [];
      const candidate: FactGraphEdge = {
        edgeId: 'edge-1',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'supports',
        label: '敷金約定',
      };

      // Act
      const result = factEvidenceGraphEngine.validateAndAddEdge(
        BASE_NODES,
        initialEdges,
        candidate,
      );

      // Assert
      expect(initialEdges).toHaveLength(0);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(1);
        expect(result.value[0]).toEqual(candidate);
      }
    });

    it('[Confirmation] D17-C02: auditFactGraph は孤立主張 CLM-002 と矛盾エッジを漏れなく抽出する', () => {
      // Arrange
      const edges: readonly FactGraphEdge[] = [
        { edgeId: 'edge-1', fromId: 'E-001', toId: 'CLM-001', kind: 'supports' },
        { edgeId: 'edge-2', fromId: 'EVT-20260401-0001', toId: 'CLM-001', kind: 'contradicts' },
      ];

      // Act
      const result = factEvidenceGraphEngine.auditFactGraph(BASE_NODES, edges);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.orphanClaimIds).toEqual(['CLM-002']);
        expect(result.value.contradictionEdgeIds).toEqual(['edge-2']);
        expect(result.value.danglingEdgeIds).toEqual([]);
      }
    });

    it('[Confirmation] D17-C03: attachVerificationFlag は対象ノードのみにフラグを追記した新配列を返す', () => {
      // Act
      const result = factEvidenceGraphEngine.attachVerificationFlag(BASE_NODES, 'CLM-002', {
        flagId: 'flag-1',
        severity: 'warning',
        note: '客観的裏付け証跡が未接続です',
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        const updated = result.value.find((node: FactGraphNode) => node.id === 'CLM-002');
        const untouched = result.value.find((node: FactGraphNode) => node.id === 'CLM-001');
        expect(updated?.verificationFlags).toHaveLength(1);
        expect(untouched?.verificationFlags).toHaveLength(0);
        expect(BASE_NODES[3]?.verificationFlags).toHaveLength(0);
      }
    });

    it('[Confirmation] D17-C04: validateClaimRecord は有効な CLM-・4種認否・基準日(暦日/null)を受理し空白トリムと linkedRefs 初出順重複除去を行う', () => {
      // Arrange
      const statuses: readonly ClaimAdmissionStatus[] = [
        'admitted',
        'denied',
        'unknown',
        'pending',
      ];
      const sides: readonly ClaimSide[] = ['self-claim', 'opponent-allegation'];

      // Act & Assert
      for (const [idx, admissionStatus] of statuses.entries()) {
        const candidate: ClaimRecord = {
          claimId: `  CLM-00${idx + 1} `,
          side: sides[idx % 2] ?? 'self-claim',
          title: '  敷金返還義務の存在  ',
          statement: '  契約終了により敷金20万円の返還義務が発生した。  ',
          admissionStatus,
          referenceDateYmd: idx % 2 === 0 ? '2026-04-01' : null,
          linkedRefs: [' E-001#p3 ', 'LAW-001#art622-2-p1', 'E-001#p3'],
          rebuttalNote: '  特約の記載なし  ',
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
        };
        const res = factEvidenceGraphEngine.validateClaimRecord(candidate);
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value.claimId).toBe(`CLM-00${idx + 1}`);
          expect(res.value.title).toBe('敷金返還義務の存在');
          expect(res.value.statement).toBe('契約終了により敷金20万円の返還義務が発生した。');
          expect(res.value.rebuttalNote).toBe('特約の記載なし');
          expect(res.value.linkedRefs).toEqual(['E-001#p3', 'LAW-001#art622-2-p1']);
        }
      }
    });

    it('[Confirmation] D17-C05: summarizeClaimsAndAdmissions は softDeleted を除外し、linkedRefs(サブアンカー/枝番)とグラフ間接接続を裏付け認定し認否・争点・未立証を昇順集計する', () => {
      // Arrange
      const claims: readonly ClaimRecord[] = [
        {
          claimId: 'CLM-003',
          side: 'opponent-allegation',
          title: '原状回復費用の相殺主張',
          statement: '壁紙全面張替費用を主張している。',
          admissionStatus: 'denied',
          referenceDateYmd: '2026-04-05',
          linkedRefs: [],
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-05T00:00:00.000Z',
        },
        {
          claimId: 'CLM-001',
          side: 'self-claim',
          title: '敷金返還請求',
          statement: '賃貸借契約書に基づき敷金返還を求める。',
          admissionStatus: 'admitted',
          referenceDateYmd: '2026-04-01',
          linkedRefs: ['E-001#p3', 'LAW-001#art622-2-p1'],
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
        },
        {
          claimId: 'CLM-002',
          side: 'opponent-allegation',
          title: '退去立会い時の合意主張',
          statement: '口頭合意があったと主張。',
          admissionStatus: 'unknown',
          referenceDateYmd: null,
          linkedRefs: [],
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-02T00:00:00.000Z',
        },
        {
          claimId: 'CLM-099',
          side: 'self-claim',
          title: '論理削除済の旧主張',
          statement: '取り下げ済。',
          admissionStatus: 'pending',
          referenceDateYmd: null,
          linkedRefs: [],
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
          softDeleted: true,
        },
      ];
      // CLM-002 はグラフ上で EVT 経由 E-001 へ間接接続
      const edges: readonly FactGraphEdge[] = [
        { edgeId: 'e-1', fromId: 'E-001', toId: 'EVT-20260401-0001', kind: 'supports' },
        { edgeId: 'e-2', fromId: 'EVT-20260401-0001', toId: 'CLM-002', kind: 'supports' },
      ];

      // Act
      const res = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(claims, BASE_NODES, edges);

      // Assert
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toEqual({
          totalActiveCount: 3,
          selfClaimCount: 1,
          opponentAllegationCount: 2,
          neutralClaimCount: 0,
          admittedCount: 1,
          deniedCount: 1,
          unknownCount: 1,
          pendingCount: 0,
          unbackedClaimIds: ['CLM-003'],
          disputedClaimIds: ['CLM-002', 'CLM-003'],
        });
      }
    });
  });

  describe('[Falsification] 破壊的テスト・自己ループ・空フラグ・未知ノード・重複エッジ', () => {
    it('[Falsification #1/#7] D17-F01: 自己ループおよび空フラグ文言は INVALID_INPUT を返す', () => {
      // Act
      const selfLoop = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, [], {
        edgeId: 'e-self',
        fromId: 'CLM-001',
        toId: 'CLM-001',
        kind: 'supports',
      });
      const emptyFlag = factEvidenceGraphEngine.attachVerificationFlag(BASE_NODES, 'CLM-001', {
        flagId: 'f-empty',
        severity: 'warning',
        note: '   ',
      });

      // Assert
      for (const failure of [selfLoop, emptyFlag]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #4/#7] D17-F02: 未知ノードID参照は NOT_FOUND、同一(fromId,toId,kind)重複は DUPLICATE_ENTITY を返す', () => {
      // Arrange
      const existing: readonly FactGraphEdge[] = [
        { edgeId: 'edge-1', fromId: 'E-001', toId: 'CLM-001', kind: 'supports' },
      ];

      // Act
      const missingNode = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, existing, {
        edgeId: 'edge-missing',
        fromId: 'E-999',
        toId: 'CLM-001',
        kind: 'supports',
      });
      const duplicateEdge = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, existing, {
        edgeId: 'edge-dup',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'supports',
      });

      // Assert
      expect(missingNode.ok).toBe(false);
      if (!missingNode.ok) expect(missingNode.error.code).toBe('NOT_FOUND');

      expect(duplicateEdge.ok).toBe(false);
      if (!duplicateEdge.ok) expect(duplicateEdge.error.code).toBe('DUPLICATE_ENTITY');
    });

    it.each([
      ['非準拠ID CLAIM-1', { claimId: 'CLAIM-1' }],
      ['桁不足ID CLM-1', { claimId: 'CLM-1' }],
      ['別種別ID E-001', { claimId: 'E-001' }],
      ['空タイトル', { title: '   ' }],
      ['空主張本文', { statement: '' }],
      ['存在しない暦日 2026-02-30', { referenceDateYmd: '2026-02-30' }],
      ['スラッシュ日付', { referenceDateYmd: '2026/04/01' }],
      ['空文字基準日', { referenceDateYmd: '' }],
      ['時刻逆転 updatedAt < createdAt', { updatedAtIso: '2026-03-31T23:59:59.000Z' }],
      ['linkedRefs 内空白要素', { linkedRefs: ['E-001', '   '] }],
    ])(
      '[Falsification #1/#2/#3] D17-F03: validateClaimRecord は不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, patch) => {
        // Arrange
        const base: ClaimRecord = {
          claimId: 'CLM-001',
          side: 'self-claim',
          title: '有効なタイトル',
          statement: '有効な主張本文',
          admissionStatus: 'pending',
          referenceDateYmd: '2026-04-01',
          linkedRefs: ['E-001'],
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-01T12:00:00.000Z',
        };

        // Act
        const res = factEvidenceGraphEngine.validateClaimRecord({ ...base, ...patch });

        // Assert
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #4/#9/#11] D17-F04: DOC-/EVT-/ACT- のみ参照は未裏付け扱いとし、重複有効 claimId は DUPLICATE_ENTITY・無効有効レコードは INVALID_INPUT を返す', () => {
      // Arrange: DOC-001 (作成文書) のみの主張は客観裏付けと認めない
      const draftOnlyClaim: ClaimRecord = {
        claimId: 'CLM-001',
        side: 'self-claim',
        title: '草案のみ参照する主張',
        statement: '作成文書 DOC-001 のみ紐づけ',
        admissionStatus: 'pending',
        referenceDateYmd: null,
        linkedRefs: ['DOC-001', 'EVT-20260401-0001', 'ACT-001'],
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      };
      const softDeletedInvalid: ClaimRecord = {
        ...draftOnlyClaim,
        claimId: 'CLAIM-BROKEN',
        softDeleted: true,
      };

      // Act
      const draftSummary = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(
        [draftOnlyClaim, softDeletedInvalid],
        BASE_NODES,
        [],
      );
      const dupResult = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(
        [draftOnlyClaim, { ...draftOnlyClaim, title: '重複主張' }],
        BASE_NODES,
        [],
      );
      const invalidActiveResult = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(
        [{ ...draftOnlyClaim, claimId: 'CLAIM-1' }],
        BASE_NODES,
        [],
      );

      // Assert
      expect(draftSummary.ok).toBe(true);
      if (draftSummary.ok) {
        expect(draftSummary.value.totalActiveCount).toBe(1);
        expect(draftSummary.value.unbackedClaimIds).toEqual(['CLM-001']);
      }
      expect(dupResult.ok).toBe(false);
      if (!dupResult.ok) {
        expect(dupResult.error.code).toBe('DUPLICATE_ENTITY');
      }
      expect(invalidActiveResult.ok).toBe(false);
      if (!invalidActiveResult.ok) {
        expect(invalidActiveResult.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.6] 統一12種 FactGraphEdgeKind（unset/involves含む）契約', () => {
    const allTwelveKinds: readonly FactGraphEdge['kind'][] = [
      'unset',
      'supports',
      'contradicts',
      'money-flow',
      'legal-basis',
      'hierarchy',
      'causes',
      'timeline-next',
      'communication',
      'affiliated',
      'involves',
      'relation',
    ];

    it.each(allTwelveKinds)(
      '[Confirmation] D17-C06: validateAndAddEdge は統一12種エッジ (%s) すべてを受理する',
      (kind) => {
        // Act
        const res = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, [], {
          edgeId: `edge-${kind}`,
          fromId: 'E-001',
          toId: 'CLM-001',
          kind,
        });

        // Assert
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value).toHaveLength(1);
          expect(res.value[0]?.kind).toBe(kind);
        }
      },
    );

    it('[Falsification #3] D17-F05: 規定外エッジ種別は INVALID_INPUT で拒否する', () => {
      // Act
      const res = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, [], {
        edgeId: 'edge-invalid',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'bogus-edge-kind' as unknown as FactGraphEdge['kind'],
      });

      // Assert
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.9] REQ-146/148/150 複数平行・双方向エッジ＆案A射影＆エッジ編集', () => {
    it('[Confirmation] D17-C07: 同一ペア異種/異ラベル/逆方向エッジの共存と updateEdge/flipDirection が成功する', () => {
      const e1: FactGraphEdge = {
        edgeId: 'e1',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'supports',
        label: '条項A',
        direction: 'directed',
        anchorMode: 'auto',
      };
      const add1 = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, [], e1);
      expect(add1.ok).toBe(true);
      if (!add1.ok) return;

      const add2 = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, add1.value, {
        edgeId: 'e2',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'supports',
        label: '条項B',
        direction: 'bidirectional',
      });
      expect(add2.ok).toBe(true);
      if (!add2.ok) return;

      const add3 = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, add2.value, {
        edgeId: 'e3',
        fromId: 'CLM-001',
        toId: 'E-001',
        kind: 'legal-basis',
        label: '参照逆方向',
      });
      expect(add3.ok).toBe(true);
      if (!add3.ok) return;
      expect(add3.value).toHaveLength(3);

      const updated = factEvidenceGraphEngine.updateEdge(BASE_NODES, add3.value, 'e1', {
        label: '条項A改定',
        direction: 'undirected',
        anchorMode: 'border-port',
        flipDirection: true,
      });
      expect(updated.ok).toBe(true);
      if (!updated.ok) return;
      const target = updated.value.find((e) => e.edgeId === 'e1');
      expect(target?.fromId).toBe('CLM-001');
      expect(target?.toId).toBe('E-001');
      expect(target?.direction).toBe('undirected');
      expect(target?.anchorMode).toBe('border-port');
      expect(target?.label).toBe('条項A改定');
    });

    it('[Confirmation] D17-C08: projectAndNormalizeLegacyActorEdges が ACT↔他 を射影し ACT↔ACT を保持する', () => {
      const nodes: readonly FactGraphNode[] = [
        ...BASE_NODES,
        { id: 'ACT-001', entityKind: 'actor', label: '本社', verificationFlags: [] },
        { id: 'ACT-002', entityKind: 'actor', label: '支店', verificationFlags: [] },
        { id: 'CTX-001', entityKind: 'context', label: '物件背景', verificationFlags: [] },
      ];
      const edges: readonly FactGraphEdge[] = [
        {
          edgeId: 'e-org',
          fromId: 'ACT-001',
          toId: 'ACT-002',
          kind: 'hierarchy',
          label: '指揮命令',
        },
        { edgeId: 'e-inv', fromId: 'ACT-001', toId: 'CTX-001', kind: 'involves', label: '担当' },
      ];

      const res = factEvidenceGraphEngine.projectAndNormalizeLegacyActorEdges(nodes, edges);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.projectedActorIdsByNodeId['CTX-001']).toContain('ACT-001');
      expect(res.value.legacyActorEdgeIds).toContain('e-inv');
      expect(res.value.remainingEdgesAfterNormalization.some((e) => e.edgeId === 'e-org')).toBe(
        true,
      );
      expect(res.value.remainingEdgesAfterNormalization.some((e) => e.edgeId === 'e-inv')).toBe(
        false,
      );
    });

    it('[Falsification] D17-F07: 自己ループ・完全4要素重複・存在しない edgeId 更新・非客観のみ主張の誤認定を遮断する', () => {
      const selfLoop = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, [], {
        edgeId: 'e-self',
        fromId: 'CLM-001',
        toId: 'CLM-001',
        kind: 'relation',
      });
      expect(selfLoop.ok).toBe(false);
      if (!selfLoop.ok) expect(selfLoop.error.code).toBe('INVALID_INPUT');

      const base: readonly FactGraphEdge[] = [
        { edgeId: 'e1', fromId: 'E-001', toId: 'CLM-001', kind: 'supports', label: '立証' },
      ];
      const dup = factEvidenceGraphEngine.validateAndAddEdge(BASE_NODES, base, {
        edgeId: 'e2',
        fromId: 'E-001',
        toId: 'CLM-001',
        kind: 'supports',
        label: '  立証  ',
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.error.code).toBe('DUPLICATE_ENTITY');

      const missing = factEvidenceGraphEngine.updateEdge(BASE_NODES, base, 'no-such-edge', {
        label: '変更',
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.code).toBe('NOT_FOUND');

      const summary = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(
        [
          {
            claimId: 'CLM-002',
            side: 'neutral',
            title: '背景のみ紐付く主張',
            statement: '客観証跡なし',
            admissionStatus: 'pending',
            referenceDateYmd: null,
            linkedRefs: ['CTX-001'],
            createdAtIso: '2026-01-01T00:00:00.000Z',
            updatedAtIso: '2026-01-01T00:00:00.000Z',
          },
        ],
        [
          ...BASE_NODES,
          { id: 'CTX-001', entityKind: 'context', label: '背景', verificationFlags: [] },
        ],
        [{ edgeId: 'e-ctx', fromId: 'CTX-001', toId: 'CLM-002', kind: 'supports' }],
      );
      expect(summary.ok).toBe(true);
      if (summary.ok) {
        expect(summary.value.unbackedClaimIds).toContain('CLM-002');
      }
    });
  });

  describe('[v2.2] REQ-167 #9: 案A knownActorIds 対応 ACT-↔ACT- エッジ追加/更新/監査＆期間・根拠編集', () => {
    it('[Confirmation] D17-C14: knownActorIds 指定時に ACT-↔ACT- エッジの追加・端点/期間/根拠更新・非誤検知監査が成立する', () => {
      const options = { knownActorIds: ['ACT-001', 'ACT-002', 'ACT-003'] };
      const added = factEvidenceGraphEngine.validateAndAddEdge(
        BASE_NODES,
        [],
        {
          edgeId: 'rel-1',
          fromId: 'ACT-001',
          toId: 'ACT-002',
          kind: 'hierarchy',
          label: '指揮命令',
          periodLabel: '2024/04〜2026/03',
          basisRefs: ['E-001'],
        },
        options,
      );
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      expect(added.value[0]?.periodLabel).toBe('2024/04〜2026/03');
      expect(added.value[0]?.basisRefs).toEqual(['E-001']);

      // 監査で有効な ACT-↔ACT- エッジが danglingEdgeIds に誤検知されないこと
      const audit = factEvidenceGraphEngine.auditFactGraph(BASE_NODES, added.value, options);
      expect(audit.ok).toBe(true);
      if (audit.ok) {
        expect(audit.value.danglingEdgeIds).toEqual([]);
      }

      // 端点(fromId/toId)・期間・根拠参照の更新
      const updated = factEvidenceGraphEngine.updateEdge(
        BASE_NODES,
        added.value,
        'rel-1',
        {
          fromId: 'ACT-001',
          toId: 'ACT-003',
          periodLabel: '2025/01〜現在',
          basisRefs: ['E-001', 'MSG-001'],
        },
        options,
      );
      expect(updated.ok).toBe(true);
      if (!updated.ok) return;
      expect(updated.value[0]?.toId).toBe('ACT-003');
      expect(updated.value[0]?.periodLabel).toBe('2025/01〜現在');
      expect(updated.value[0]?.basisRefs).toEqual(['E-001', 'MSG-001']);
    });

    it('[Falsification #4/#6/#9] D17-F10: 未登録/削除 ACT- は追加/更新拒否＆監査でダングリング検知し、端点更新自己ループ・4要素重複・空白basisRefsを拒否する', () => {
      const options = { knownActorIds: ['ACT-001', 'ACT-002'] };

      // 未登録 ACT-999 は拒否
      const missingActorAdd = factEvidenceGraphEngine.validateAndAddEdge(
        BASE_NODES,
        [],
        {
          edgeId: 'rel-bad',
          fromId: 'ACT-001',
          toId: 'ACT-999',
          kind: 'relation',
        },
        options,
      );
      expect(missingActorAdd.ok).toBe(false);
      if (!missingActorAdd.ok) expect(missingActorAdd.error.code).toBe('NOT_FOUND');

      // 監査では未登録 ACT-999 を確実に danglingEdgeIds として検知
      const auditDangling = factEvidenceGraphEngine.auditFactGraph(
        BASE_NODES,
        [{ edgeId: 'rel-dangling', fromId: 'ACT-001', toId: 'ACT-999', kind: 'relation' }],
        options,
      );
      expect(auditDangling.ok).toBe(true);
      if (auditDangling.ok) {
        expect(auditDangling.value.danglingEdgeIds).toContain('rel-dangling');
      }

      const validEdges: readonly FactGraphEdge[] = [
        {
          edgeId: 'rel-1',
          fromId: 'ACT-001',
          toId: 'ACT-002',
          kind: 'relation',
          label: '業務委託',
        },
        {
          edgeId: 'rel-2',
          fromId: 'ACT-001',
          toId: 'ACT-002',
          kind: 'relation',
          label: '顧問契約',
        },
      ];

      // 端点更新による自己ループ拒否
      const selfLoopUpdate = factEvidenceGraphEngine.updateEdge(
        BASE_NODES,
        validEdges,
        'rel-1',
        { toId: 'ACT-001' },
        options,
      );
      expect(selfLoopUpdate.ok).toBe(false);
      if (!selfLoopUpdate.ok) expect(selfLoopUpdate.error.code).toBe('INVALID_INPUT');

      // 4要素完全重複となる更新を DUPLICATE_ENTITY で拒否
      const dupUpdate = factEvidenceGraphEngine.updateEdge(
        BASE_NODES,
        validEdges,
        'rel-2',
        { label: ' 業務委託 ' },
        options,
      );
      expect(dupUpdate.ok).toBe(false);
      if (!dupUpdate.ok) expect(dupUpdate.error.code).toBe('DUPLICATE_ENTITY');

      // 空白 basisRefs を含む追加を INVALID_INPUT で拒否
      const blankBasis = factEvidenceGraphEngine.validateAndAddEdge(
        BASE_NODES,
        [],
        {
          edgeId: 'rel-basis-bad',
          fromId: 'ACT-001',
          toId: 'ACT-002',
          kind: 'relation',
          basisRefs: ['E-001', '   '],
        },
        options,
      );
      expect(blankBasis.ok).toBe(false);
      if (!blankBasis.ok) expect(blankBasis.error.code).toBe('INVALID_INPUT');
    });
  });
});
