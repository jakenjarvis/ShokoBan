/**
 * Phase 4 (Red) テスト: D-05 UnifiedIdAndBacklinkEngine
 * SSOT: docs/interfaces/D05-unified-id-and-backlink-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D05-C01..C04, D05-F01..F04)
 */
import { describe, expect, it } from 'vitest';
import type { EntityKind } from '../../common/contracts';
import { unifiedIdAndBacklinkEngine } from '../unifiedIdAndBacklinkEngine';
import type { BacklinkEntry } from '../unifiedIdAndBacklinkEngine.contract';

describe('D-05: UnifiedIdAndBacklinkEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    const validIdCases: ReadonlyArray<readonly [string, EntityKind, string, number | undefined]> = [
      ['E-001', 'evidence', 'E-001', undefined],
      ['E-001-2', 'evidence', 'E-001', 2],
      ['DOC-001', 'document', 'DOC-001', undefined],
      ['MSG-20260401-0001', 'message', 'MSG-20260401-0001', undefined],
      ['AGR-001', 'agreement', 'AGR-001', undefined],
      ['TX-20260401-0001', 'transaction', 'TX-20260401-0001', undefined],
      ['EVT-20260401-0001', 'event', 'EVT-20260401-0001', undefined],
      ['CLM-001', 'claim', 'CLM-001', undefined],
      ['ACT-001', 'actor', 'ACT-001', undefined],
      ['LAW-001', 'law', 'LAW-001', undefined],
      ['DDL-20260401-001', 'deadline', 'DDL-20260401-001', undefined],
    ];

    it.each(validIdCases)(
      '[Confirmation] D05-C01: validateEntityId は %s を %s として正確に検証する',
      (id, expectedKind, expectedBaseId, expectedBranch) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.validateEntityId(id);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.entityKind).toBe(expectedKind);
          expect(result.value.baseId).toBe(expectedBaseId);
          expect(result.value.branchNumber).toBe(expectedBranch);
        }
      },
    );

    const subAnchorCases: ReadonlyArray<readonly [string, string, string, string]> = [
      ['E-001@01:10-01:45', 'E-001', 'audio-range', '01:10-01:45'],
      ['E-002#p3', 'E-002', 'pdf-page', 'p3'],
      ['E-003#row12', 'E-003', 'passbook-row', 'row12'],
      ['AGR-001#clause4', 'AGR-001', 'clause', 'clause4'],
      ['DOC-001#heading-1', 'DOC-001', 'heading', 'heading-1'],
      ['DOC-001#v2', 'DOC-001', 'doc-version', 'v2'],
      ['LAW-001#art415-p2', 'LAW-001', 'law-article', 'art415-p2'],
    ];

    it.each(subAnchorCases)(
      '[Confirmation] D05-C02: parseReference はサブアンカー付参照 %s を正確に分解する',
      (rawRef, expectedBaseId, expectedAnchorKind, expectedNormalized) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.parseReference(rawRef);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.baseId).toBe(expectedBaseId);
          expect(result.value.subAnchor?.kind).toBe(expectedAnchorKind);
          expect(result.value.subAnchor?.normalizedValue).toBe(expectedNormalized);
        }
      },
    );

    it('[Confirmation] D05-C03: allocateNextId は欠番を再利用せず最大番号+1を採番し、日付必須種別も所定書式で採番する', () => {
      // Act
      const nextEvidence = unifiedIdAndBacklinkEngine.allocateNextId('evidence', [
        'E-001',
        'E-005',
      ]);
      const nextDeadline = unifiedIdAndBacklinkEngine.allocateNextId(
        'deadline',
        ['DDL-20260401-002'],
        '20260401',
      );
      const firstMessage = unifiedIdAndBacklinkEngine.allocateNextId('message', [], '20260401');

      // Assert
      expect(nextEvidence.ok).toBe(true);
      expect(nextDeadline.ok).toBe(true);
      expect(firstMessage.ok).toBe(true);
      if (nextEvidence.ok && nextDeadline.ok && firstMessage.ok) {
        expect(nextEvidence.value).toBe('E-006');
        expect(nextDeadline.value).toBe('DDL-20260401-003');
        expect(firstMessage.value).toBe('MSG-20260401-0001');
      }
    });

    it('[Confirmation] D05-C04: buildBacklinkGraph と evaluateSoftDeleteImpact は重複排除・決定論ソート済の逆引き参照と影響件数を返す', () => {
      // Arrange
      const links = [
        {
          sourceId: 'EVT-20260401-0002',
          sourceKind: 'event' as const,
          relationLabel: '立証資料',
          targetRefs: ['E-001#p2', 'E-001#p2'],
        },
        {
          sourceId: 'DOC-001',
          sourceKind: 'document' as const,
          relationLabel: '引用',
          targetRefs: ['E-001'],
        },
      ];

      // Act
      const graphRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph(links);

      // Assert
      expect(graphRes.ok).toBe(true);
      if (!graphRes.ok) {
        return;
      }
      const impactRes = unifiedIdAndBacklinkEngine.evaluateSoftDeleteImpact(
        'E-001',
        graphRes.value,
      );
      expect(impactRes.ok).toBe(true);
      if (impactRes.ok) {
        expect(impactRes.value.impactedCount).toBe(2);
        expect(impactRes.value.requiresWarning).toBe(true);
        const sources = impactRes.value.references.map((entry: BacklinkEntry) => entry.sourceId);
        expect(sources).toEqual(['DOC-001', 'EVT-20260401-0002']);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・異常ID/アンカー/自己参照/上限超過', () => {
    it.each([
      '',
      '   ',
      'E-01',
      'e-001',
      'X-001',
      'MSG-20260230-0001',
      'DDL-20261301-001',
      'E-001-0',
    ])(
      '[Falsification #1/#3] D05-F01: 不正ID形式 (%s) は validateEntityId で INVALID_INPUT を返す',
      (invalidId) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.validateEntityId(invalidId);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([
      'E-001@02:00-01:00',
      'E-002#p0',
      'E-003#row-1',
      'AGR-001#clause0',
      'LAW-001#art0-p1',
      'DOC-001#v0',
    ])(
      '[Falsification #2] D05-F02: 不正サブアンカー (%s) は parseReference で INVALID_INPUT を返す',
      (invalidRef) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.parseReference(invalidRef);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #2/#7] D05-F03: 自己参照リンクと連番上限超過は INVARIANT_VIOLATION を返す', () => {
      // Act
      const selfLinkRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph([
        {
          sourceId: 'E-001',
          sourceKind: 'evidence',
          relationLabel: '自己参照',
          targetRefs: ['E-001#p1'],
        },
      ]);
      const msgOverflowRes = unifiedIdAndBacklinkEngine.allocateNextId(
        'message',
        ['MSG-20260401-9999'],
        '20260401',
      );
      const ddlOverflowRes = unifiedIdAndBacklinkEngine.allocateNextId(
        'deadline',
        ['DDL-20260401-999'],
        '20260401',
      );

      // Assert
      for (const failure of [selfLinkRes, msgOverflowRes, ddlOverflowRes]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVARIANT_VIOLATION');
        }
      }
    });

    it.each(['message', 'transaction', 'deadline'] as const)(
      '[Falsification #1] D05-F04: 日付必須種別 (%s) で dateYmd 欠落時は INVALID_INPUT を返す',
      (datedKind) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.allocateNextId(datedKind, []);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[Wave 6] サブアンカー生成 formatReference ＆ 厳格往復解析', () => {
    it.each<
      readonly [
        string,
        Parameters<typeof unifiedIdAndBacklinkEngine.formatReference>[0],
        string,
        string,
        string,
      ]
    >([
      [
        'pdf-page',
        { baseId: 'E-001', subAnchor: { kind: 'pdf-page', pageNumber: 3 } },
        'E-001#p3',
        '[E-001#p3]',
        '#p3',
      ],
      [
        'evidence branch + pdf-page',
        { baseId: 'E-001', branchNumber: 2, subAnchor: { kind: 'pdf-page', pageNumber: 1 } },
        'E-001-2#p1',
        '[E-001-2#p1]',
        '#p1',
      ],
      [
        'audio-range MM:SS',
        { baseId: 'E-002', subAnchor: { kind: 'audio-range', startSeconds: 70, endSeconds: 105 } },
        'E-002@01:10-01:45',
        '[E-002@01:10-01:45]',
        '@01:10-01:45',
      ],
      [
        'audio-range same second',
        { baseId: 'E-002', subAnchor: { kind: 'audio-range', startSeconds: 15, endSeconds: 15 } },
        'E-002@00:15-00:15',
        '[E-002@00:15-00:15]',
        '@00:15-00:15',
      ],
      [
        'audio-range HH:MM:SS (>=3600s)',
        {
          baseId: 'E-002',
          subAnchor: { kind: 'audio-range', startSeconds: 3605, endSeconds: 3900 },
        },
        'E-002@01:00:05-01:05:00',
        '[E-002@01:00:05-01:05:00]',
        '@01:00:05-01:05:00',
      ],
      [
        'passbook-row',
        { baseId: 'E-003', subAnchor: { kind: 'passbook-row', rowNumber: 12 } },
        'E-003#row12',
        '[E-003#row12]',
        '#row12',
      ],
      [
        'clause with branch',
        { baseId: 'AGR-001', subAnchor: { kind: 'clause', clauseNumber: '4-2' } },
        'AGR-001#clause4-2',
        '[AGR-001#clause4-2]',
        '#clause4-2',
      ],
      [
        'doc-version without #',
        { baseId: 'DOC-001', subAnchor: { kind: 'doc-version', version: 2 } },
        'DOC-001v2',
        '[DOC-001v2]',
        'v2',
      ],
      [
        'law-article with paragraph',
        {
          baseId: 'LAW-001',
          subAnchor: { kind: 'law-article', articleNum: '404_2', paragraphNum: 2 },
        },
        'LAW-001#art404_2-p2',
        '[LAW-001#art404_2-p2]',
        '#art404_2-p2',
      ],
      [
        'law-article without paragraph',
        { baseId: 'LAW-001', subAnchor: { kind: 'law-article', articleNum: '415' } },
        'LAW-001#art415',
        '[LAW-001#art415]',
        '#art415',
      ],
      [
        'heading with slug',
        { baseId: 'DOC-001', subAnchor: { kind: 'heading', headingSlug: 'sec_1-A' } },
        'DOC-001#heading-sec_1-A',
        '[DOC-001#heading-sec_1-A]',
        '#heading-sec_1-A',
      ],
      [
        'heading without slug',
        { baseId: 'DOC-001', subAnchor: { kind: 'heading' } },
        'DOC-001#heading',
        '[DOC-001#heading]',
        '#heading',
      ],
      ['no subAnchor with existing branch', { baseId: 'E-001-2' }, 'E-001-2', '[E-001-2]', ''],
    ])(
      '[Confirmation] D05-C05: formatReference は %s を正規表記で生成する',
      (_label, input, expectedRaw, expectedBracketed, expectedAnchor) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.formatReference(input);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.rawRef).toBe(expectedRaw);
          expect(result.value.bracketedRef).toBe(expectedBracketed);
          expect(result.value.anchorOnly).toBe(expectedAnchor);
        }
      },
    );

    it('[Confirmation] D05-C06: formatReference が生成した全7種 rawRef は parseReference で完全往復復元できる', () => {
      // Arrange
      const inputs: ReadonlyArray<
        Parameters<typeof unifiedIdAndBacklinkEngine.formatReference>[0]
      > = [
        { baseId: 'E-001', branchNumber: 2, subAnchor: { kind: 'pdf-page', pageNumber: 4 } },
        {
          baseId: 'E-002',
          subAnchor: { kind: 'audio-range', startSeconds: 120, endSeconds: 245 },
        },
        { baseId: 'E-003', subAnchor: { kind: 'passbook-row', rowNumber: 8 } },
        { baseId: 'AGR-001', subAnchor: { kind: 'clause', clauseNumber: '3-1' } },
        { baseId: 'DOC-001', subAnchor: { kind: 'doc-version', version: 5 } },
        {
          baseId: 'LAW-001',
          subAnchor: { kind: 'law-article', articleNum: '404_2', paragraphNum: 1 },
        },
        { baseId: 'DOC-002', subAnchor: { kind: 'heading', headingSlug: 'intro' } },
      ];

      // Act & Assert
      for (const input of inputs) {
        const formatted = unifiedIdAndBacklinkEngine.formatReference(input);
        expect(formatted.ok).toBe(true);
        if (!formatted.ok) continue;

        const parsed = unifiedIdAndBacklinkEngine.parseReference(formatted.value.rawRef);
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) continue;

        expect(parsed.value.baseId).toBe(input.baseId);
        expect(parsed.value.branchNumber).toBe(input.branchNumber);
        expect(parsed.value.subAnchor?.kind).toBe(input.subAnchor?.kind);
      }
    });

    it.each<readonly [string, string, string, string]>([
      ['DOC-001v2', 'DOC-001', 'doc-version', 'v2'],
      ['DOC-001#v2', 'DOC-001', 'doc-version', 'v2'],
      ['AGR-001#clause4-2', 'AGR-001', 'clause', 'clause4-2'],
      ['LAW-001#art404_2-p2', 'LAW-001', 'law-article', 'art404_2-p2'],
      ['E-001@01:02:03-01:05:00', 'E-001', 'audio-range', '01:02:03-01:05:00'],
    ])(
      '[Confirmation] D05-C07: parseReference は %s を正確に解析する',
      (rawRef, expectedBaseId, expectedKind, expectedNormalized) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.parseReference(rawRef);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.baseId).toBe(expectedBaseId);
          expect(result.value.subAnchor?.kind).toBe(expectedKind);
          expect(result.value.subAnchor?.normalizedValue).toBe(expectedNormalized);
        }
      },
    );

    it.each<readonly [string, Parameters<typeof unifiedIdAndBacklinkEngine.formatReference>[0]]>([
      ['既枝番へのbranchNumber重複指定', { baseId: 'E-001-1', branchNumber: 2 }],
      ['非evidenceへのbranchNumber指定', { baseId: 'DOC-001', branchNumber: 2 }],
      [
        'evidenceへのdoc-version指定',
        { baseId: 'E-001', subAnchor: { kind: 'doc-version', version: 1 } },
      ],
      [
        'documentへのclause指定',
        { baseId: 'DOC-001', subAnchor: { kind: 'clause', clauseNumber: '1' } },
      ],
      [
        'evidenceへのlaw-article指定',
        { baseId: 'E-001', subAnchor: { kind: 'law-article', articleNum: '415' } },
      ],
      [
        'agreementへのpdf-page指定',
        { baseId: 'AGR-001', subAnchor: { kind: 'pdf-page', pageNumber: 1 } },
      ],
      [
        'actorへのheading指定',
        { baseId: 'ACT-001', subAnchor: { kind: 'heading', headingSlug: 'top' } },
      ],
    ])(
      '[Falsification #1/#3/#4] D05-F05: formatReference の種別/枝番違反 (%s) は INVALID_INPUT を返す',
      (_label, input) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.formatReference(input);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT');
      },
    );

    it.each<readonly [string, Parameters<typeof unifiedIdAndBacklinkEngine.formatReference>[0]]>([
      ['pageNumber=0', { baseId: 'E-001', subAnchor: { kind: 'pdf-page', pageNumber: 0 } }],
      ['rowNumber非整数', { baseId: 'E-001', subAnchor: { kind: 'passbook-row', rowNumber: 1.5 } }],
      ['version負数', { baseId: 'DOC-001', subAnchor: { kind: 'doc-version', version: -1 } }],
      [
        'audio負数',
        { baseId: 'E-001', subAnchor: { kind: 'audio-range', startSeconds: -1, endSeconds: 10 } },
      ],
      [
        'audio逆転',
        { baseId: 'E-001', subAnchor: { kind: 'audio-range', startSeconds: 20, endSeconds: 10 } },
      ],
      [
        'audio 360000秒以上',
        {
          baseId: 'E-001',
          subAnchor: { kind: 'audio-range', startSeconds: 0, endSeconds: 360_000 },
        },
      ],
      ['clause先頭ゼロ', { baseId: 'AGR-001', subAnchor: { kind: 'clause', clauseNumber: '01' } }],
      [
        'clause末尾ハイフン',
        { baseId: 'AGR-001', subAnchor: { kind: 'clause', clauseNumber: '1-' } },
      ],
      [
        'article先頭ゼロ',
        { baseId: 'LAW-001', subAnchor: { kind: 'law-article', articleNum: '0415' } },
      ],
      [
        'article末尾アンダースコア',
        { baseId: 'LAW-001', subAnchor: { kind: 'law-article', articleNum: '415_' } },
      ],
      ['heading空スラッグ', { baseId: 'DOC-001', subAnchor: { kind: 'heading', headingSlug: '' } }],
      [
        'heading禁止文字',
        { baseId: 'DOC-001', subAnchor: { kind: 'heading', headingSlug: 'bad slug!' } },
      ],
      [
        'heading 65文字超過',
        { baseId: 'DOC-001', subAnchor: { kind: 'heading', headingSlug: 'a'.repeat(65) } },
      ],
    ])(
      '[Falsification #1/#2/#3] D05-F06: formatReference の範囲外/形式違反 (%s) は INVALID_INPUT を返す',
      (_label, input) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.formatReference(input);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT');
      },
    );

    it.each([
      'DOC-001v0',
      'DOC-001v01',
      'E-001#p01',
      'E-001#row01',
      'AGR-001#clause01',
      'LAW-001#art01',
      'E-001@00:60-01:00',
      'E-001@01:00-00:59',
      'DOC-001#heading-bad!slug',
    ])(
      '[Falsification #2/#3] D05-F07: parseReference の先頭ゼロ・範囲外表記 (%s) は INVALID_INPUT を返す',
      (invalidRef) => {
        // Act
        const result = unifiedIdAndBacklinkEngine.parseReference(invalidRef);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT');
      },
    );
  });

  describe('[v1.6] 全10種エンティティ横断逆引きクエリ queryBacklinksForEntity', () => {
    const allTenEntityIds: ReadonlyArray<readonly [string, EntityKind]> = [
      ['E-001', 'evidence'],
      ['DOC-001', 'document'],
      ['MSG-20260401-0001', 'message'],
      ['AGR-001', 'agreement'],
      ['TX-20260401-0001', 'transaction'],
      ['EVT-20260401-0001', 'event'],
      ['CLM-001', 'claim'],
      ['ACT-001', 'actor'],
      ['LAW-001', 'law'],
      ['DDL-20260401-001', 'deadline'],
    ];

    it.each(allTenEntityIds)(
      '[Confirmation] D05-C08: queryBacklinksForEntity は %s (%s) に対する被参照一覧を重複ゼロ・決定論ソート・サブアンカー保持で返す',
      (targetId) => {
        // Arrange
        const sourceA = targetId === 'EVT-20260401-0001' ? 'DOC-099' : 'EVT-20260401-0001';
        const sourceAKind: EntityKind = targetId === 'EVT-20260401-0001' ? 'document' : 'event';
        const sourceB = targetId === 'CLM-001' ? 'ACT-099' : 'CLM-001';
        const sourceBKind: EntityKind = targetId === 'CLM-001' ? 'actor' : 'claim';
        const targetRefWithAnchor = targetId === 'E-001' ? 'E-001#p3' : targetId;
        const graphRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph([
          {
            sourceId: sourceA,
            sourceKind: sourceAKind,
            relationLabel: '関連参照',
            targetRefs: [targetRefWithAnchor, targetRefWithAnchor],
          },
          {
            sourceId: sourceB,
            sourceKind: sourceBKind,
            relationLabel: '主張引用',
            targetRefs: [targetId],
          },
        ]);
        expect(graphRes.ok).toBe(true);
        if (!graphRes.ok) return;

        // Act
        const queried = unifiedIdAndBacklinkEngine.queryBacklinksForEntity(
          targetId,
          graphRes.value,
        );

        // Assert
        expect(queried.ok).toBe(true);
        if (!queried.ok) return;
        expect(queried.value).toHaveLength(2);
        const sortedExpected = [sourceA, sourceB].sort();
        expect(queried.value.map((entry) => entry.sourceId)).toEqual(sortedExpected);
        const anchorEntry = queried.value.find((entry) => entry.sourceId === sourceA);
        expect(anchorEntry?.targetRef).toBe(targetRefWithAnchor);
      },
    );

    it('[Confirmation] D05-C09: 未参照エンティティに対して queryBacklinksForEntity は空配列を返し元グラフを破壊しない', () => {
      // Arrange
      const graphRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph([
        {
          sourceId: 'DOC-001',
          sourceKind: 'document',
          relationLabel: '引用',
          targetRefs: ['E-001'],
        },
      ]);
      expect(graphRes.ok).toBe(true);
      if (!graphRes.ok) return;
      const before = structuredClone(graphRes.value);

      // Act
      const queried = unifiedIdAndBacklinkEngine.queryBacklinksForEntity('LAW-999', graphRes.value);

      // Assert
      expect(queried.ok).toBe(true);
      if (queried.ok) {
        expect(queried.value).toEqual([]);
      }
      expect(graphRes.value).toEqual(before);
    });

    it.each(['', '   ', 'INVALID-1', 'E-01', 'unknown'])(
      '[Falsification #1/#3] D05-F08: 不正ID (%s) の queryBacklinksForEntity は INVALID_INPUT を返す',
      (invalidId) => {
        // Act
        const queried = unifiedIdAndBacklinkEngine.queryBacklinksForEntity(invalidId, {});

        // Assert
        expect(queried.ok).toBe(false);
        if (!queried.ok) {
          expect(queried.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[v1.9] REQ-151 context(CTX-NNN) および無日付 EVT-UNDATED-NNNN', () => {
    it('[Confirmation] D05-C08: CTX 採番・無日付 EVT 採番・旧 AI 乱数サフィックス互換解析が成功する', () => {
      const nextCtx = unifiedIdAndBacklinkEngine.allocateNextId('context', ['CTX-001']);
      expect(nextCtx).toEqual({ ok: true, value: 'CTX-002' });

      const nextUndated = unifiedIdAndBacklinkEngine.allocateNextId('event', ['EVT-UNDATED-0001']);
      expect(nextUndated).toEqual({ ok: true, value: 'EVT-UNDATED-0002' });

      const parsedCtx = unifiedIdAndBacklinkEngine.parseReference('CTX-003');
      expect(parsedCtx.ok).toBe(true);
      if (parsedCtx.ok) expect(parsedCtx.value.entityKind).toBe('context');

      const parsedUndated = unifiedIdAndBacklinkEngine.parseReference('EVT-UNDATED-0001');
      expect(parsedUndated.ok).toBe(true);
      if (parsedUndated.ok) expect(parsedUndated.value.entityKind).toBe('event');

      const parsedLegacyAi = unifiedIdAndBacklinkEngine.parseReference('EVT-20261222-mxyhkwzd_0');
      expect(parsedLegacyAi.ok).toBe(true);
      if (parsedLegacyAi.ok) expect(parsedLegacyAi.value.entityKind).toBe('event');
    });

    it.each(['CTX-', 'CTX-0', 'CTX-abc', 'EVT-UNDATED-', 'EVT-UNDATED-0000', 'FOO-001'])(
      '[Falsification] D05-F08: 不正ID書式 %s は INVALID_INPUT で拒否される',
      (badId) => {
        const res = unifiedIdAndBacklinkEngine.parseReference(badId);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      },
    );
  });
});
