/**
 * Phase 4 (Red) テスト: D-23 ExhibitNumberingAndBriefEngine
 * SSOT: docs/interfaces/D23-exhibit-numbering-and-brief-engine.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D23-C01..C03, D23-F01)
 */
import { describe, expect, it } from 'vitest';
import type { OutputPosition } from '../../common/contracts';
import { exhibitNumberingAndBriefEngine } from '../exhibitNumberingAndBriefEngine';
import type { ExhibitSourceItem } from '../exhibitNumberingAndBriefEngine.contract';

const SAMPLE_SOURCES: readonly ExhibitSourceItem[] = [
  {
    evidenceId: 'E-001',
    title: '賃貸借契約書（本文）',
    groupKey: 'contract-bundle',
    branchIndex: 1,
    sha256: 'a'.repeat(64),
    lastVerifiedAtIso: '2026-04-01T00:00:00.000Z',
    processingSummary: '原本無加工',
    basisLawIds: ['LAW-001#art622_2'],
    hasUnredactedImage: false,
  },
  {
    evidenceId: 'E-002',
    title: '賃貸借契約書（特約事項）',
    groupKey: 'contract-bundle',
    branchIndex: 2,
    sha256: 'b'.repeat(64),
    lastVerifiedAtIso: '2026-04-01T00:00:00.000Z',
    processingSummary: '口座番号黒塗り済',
    basisLawIds: ['LAW-001#art622_2'],
    hasUnredactedImage: true,
  },
];

describe('D-23: ExhibitNumberingAndBriefEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it.each<[OutputPosition, string, string]>([
      ['neutral', '資料1-1', '資料1-2'],
      ['plaintiff', '甲第1号証の1', '甲第1号証の2'],
      ['defendant', '乙第1号証の1', '乙第1号証の2'],
    ])(
      '[Confirmation] D23-C01: assignExhibits は立場 %s で枝番付号証 (%s, %s) を正確に採番する',
      (position, expectedFirst, expectedSecond) => {
        // Act
        const result = exhibitNumberingAndBriefEngine.assignExhibits(
          position,
          'real-name',
          SAMPLE_SOURCES,
        );

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value[0]?.displayLabel).toBe(expectedFirst);
          expect(result.value[1]?.displayLabel).toBe(expectedSecond);
          expect(result.value[1]?.pseudonymImageWarning).toBeNull();
        }
      },
    );

    it('[Confirmation] D23-C02: assignExhibits は pseudonym モード時に未黒塗り画像証跡へ警告を必ず付与する', () => {
      // Act
      const result = exhibitNumberingAndBriefEngine.assignExhibits(
        'plaintiff',
        'pseudonym',
        SAMPLE_SOURCES,
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value[0]?.pseudonymImageWarning).toBeNull();
        expect(result.value[1]?.pseudonymImageWarning).not.toBeNull();
      }
    });

    it('[Confirmation] D23-C03: buildEvidenceDescriptionRows・認否表・プレゼンモデルに basisLawIds と auditHistorySummary が欠落ゼロで転記される', () => {
      // Arrange
      const assignedRes = exhibitNumberingAndBriefEngine.assignExhibits(
        'plaintiff',
        'real-name',
        SAMPLE_SOURCES,
      );
      expect(assignedRes.ok).toBe(true);
      if (!assignedRes.ok) return;

      // Act
      const descRes = exhibitNumberingAndBriefEngine.buildEvidenceDescriptionRows(
        assignedRes.value,
        SAMPLE_SOURCES,
        { 'E-001': 'v1初版のみ（改訂なし）' },
      );
      const admitRes = exhibitNumberingAndBriefEngine.buildAdmissionDenialTable('defendant', [
        {
          claimId: 'CLM-001',
          summary: '原告主張の特約成立',
          stance: 'deny',
          counterBasisIds: ['E-002'],
        },
      ]);
      const deckRes = exhibitNumberingAndBriefEngine.buildPresentationDeckModel({
        position: 'plaintiff',
        displayMode: 'pseudonym',
        caseTitle: '事案A 敷金返還請求',
        exhibits: assignedRes.value,
        timelineSummaryLines: ['2024-04-01 契約締結', '2026-03-31 退去'],
      });

      // Assert
      expect(descRes.ok && admitRes.ok && deckRes.ok).toBe(true);
      if (descRes.ok && admitRes.ok && deckRes.ok) {
        expect(descRes.value[0]?.basisLawIds).toEqual(['LAW-001#art622_2']);
        expect(descRes.value[0]?.auditHistorySummary).toBe('v1初版のみ（改訂なし）');
        expect(descRes.value[0]?.sha256).toBe('a'.repeat(64));
        expect(admitRes.value).toHaveLength(1);
        expect(deckRes.value.slides.length).toBeGreaterThan(0);
        expect(deckRes.value.warnings.length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D23-C04: buildEvidenceDescriptionRows は ExhibitSourceItem.redactionDetails と lastVerifiedAtIso を欠落なく EvidenceDescriptionRow へ転記する', () => {
      // Arrange
      const details = [
        {
          pageNumber: 2,
          reason: '第三者口座番号保護',
          basisLawIds: ['個人情報保護法23条', '民訴法92条'],
        },
      ] as const;
      const sourcesWithDetails: readonly ExhibitSourceItem[] = [
        {
          ...SAMPLE_SOURCES[0],
          lastVerifiedAtIso: '2026-04-10T15:30:00.000Z',
          redactionDetails: details,
        },
      ];
      const assignedRes = exhibitNumberingAndBriefEngine.assignExhibits(
        'plaintiff',
        'real-name',
        sourcesWithDetails,
      );
      expect(assignedRes.ok).toBe(true);
      if (!assignedRes.ok) return;

      // Act
      const descRes = exhibitNumberingAndBriefEngine.buildEvidenceDescriptionRows(
        assignedRes.value,
        sourcesWithDetails,
      );

      // Assert
      expect(descRes.ok).toBe(true);
      if (descRes.ok) {
        expect(descRes.value[0]?.lastVerifiedAtIso).toBe('2026-04-10T15:30:00.000Z');
        expect(descRes.value[0]?.redactionDetails).toEqual(details);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・重複ID・不正枝番・空事案名', () => {
    it('[Falsification #1/#2/#4] D23-F01: 重複 evidenceId・branchIndex<=0・空 caseTitle は INVALID_INPUT を返す', () => {
      // Act
      const duplicateIds = exhibitNumberingAndBriefEngine.assignExhibits('neutral', 'real-name', [
        SAMPLE_SOURCES[0],
        SAMPLE_SOURCES[0],
      ]);
      const zeroBranch = exhibitNumberingAndBriefEngine.assignExhibits('neutral', 'real-name', [
        { ...SAMPLE_SOURCES[0], branchIndex: 0 },
      ]);
      const emptyTitleDeck = exhibitNumberingAndBriefEngine.buildPresentationDeckModel({
        position: 'neutral',
        displayMode: 'real-name',
        caseTitle: '   ',
        exhibits: [],
        timelineSummaryLines: [],
      });

      // Assert
      for (const failure of [duplicateIds, zeroBranch, emptyTitleDeck]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #1/#4] D23-F02: lastVerifiedAtIso=null を時刻捏造せず維持し、sources に存在しない assigned ID は INVALID_INPUT で拒否する', () => {
      // Arrange
      const unverifiedSource: ExhibitSourceItem = {
        ...SAMPLE_SOURCES[0],
        lastVerifiedAtIso: null,
        redactionDetails: undefined,
      };
      const assignedRes = exhibitNumberingAndBriefEngine.assignExhibits('neutral', 'real-name', [
        unverifiedSource,
      ]);
      expect(assignedRes.ok).toBe(true);
      if (!assignedRes.ok) return;

      // Act
      const okRows = exhibitNumberingAndBriefEngine.buildEvidenceDescriptionRows(
        assignedRes.value,
        [unverifiedSource],
      );
      const missingSourceRes = exhibitNumberingAndBriefEngine.buildEvidenceDescriptionRows(
        [
          {
            evidenceId: 'E-999',
            mainNumber: 99,
            branchNumber: null,
            displayLabel: '資料99',
            pseudonymImageWarning: null,
          },
        ],
        [unverifiedSource],
      );

      // Assert
      expect(okRows.ok).toBe(true);
      if (okRows.ok) {
        expect(okRows.value[0]?.lastVerifiedAtIso).toBeNull();
      }
      expect(missingSourceRes.ok).toBe(false);
      if (!missingSourceRes.ok) {
        expect(missingSourceRes.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.6] 実CLM認否連動の被告答弁書草案生成 buildDefendantAnswerDraft（REQ-127）', () => {
    it('[Confirmation] D23-C05: 実CLMレコード群の認否区分・反論理由・乙号証ラベルを草案Markdownへ正確に反映し、空claimsでもダミー例文を捏造しない', () => {
      // Act
      const draftRes = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
        caseTitle: '敷金返還請求事件',
        displayMode: 'pseudonym',
        claims: [
          {
            claimId: 'CLM-001',
            summary: '賃貸借契約の締結事実',
            stance: 'admit',
            counterBasisIds: [],
          },
          {
            claimId: 'CLM-002',
            summary: '原状回復費用の負担合意',
            stance: 'deny',
            counterBasisIds: ['E-001'],
            rebuttalNote: '通常損耗の特約合意は存在しない。',
          },
          {
            claimId: 'CLM-003',
            summary: '第三者見積りの作成経緯',
            stance: 'unknown',
            counterBasisIds: [],
          },
          {
            claimId: 'CLM-004',
            summary: '修繕範囲の一部合意',
            stance: 'dispute-partially',
            counterBasisIds: ['E-002'],
            rebuttalNote: '清掃費のみ認めるが張替費は否認する。',
          },
          {
            claimId: 'CLM-005',
            summary: '未精査の追加主張',
            stance: 'pending',
            counterBasisIds: [],
          },
        ],
        exhibitLabelByEvidenceId: {
          'E-001': '乙第1号証',
          'E-002': '乙第2号証',
        },
      });
      const emptyDraftRes = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
        caseTitle: '空主張事案',
        displayMode: 'real-name',
        claims: [],
      });

      // Assert
      expect(draftRes.ok).toBe(true);
      if (draftRes.ok) {
        expect(draftRes.value.totalClaimCount).toBe(5);
        expect(draftRes.value.pendingCount).toBe(1);
        expect(draftRes.value.markdown).toContain('CLM-001');
        expect(draftRes.value.markdown).toContain('CLM-002');
        expect(draftRes.value.markdown).toContain('乙第1号証');
        expect(draftRes.value.markdown).toContain('通常損耗の特約合意は存在しない。');
        expect(draftRes.value.markdown).toContain('乙第2号証');
        expect(draftRes.value.disclaimer).toContain('弁護士法72条');
      }
      expect(emptyDraftRes.ok).toBe(true);
      if (emptyDraftRes.ok) {
        expect(emptyDraftRes.value.totalClaimCount).toBe(0);
        expect(emptyDraftRes.value.pendingCount).toBe(0);
        expect(emptyDraftRes.value.markdown).toContain('未登録');
        expect(emptyDraftRes.value.markdown).not.toContain('CLM-001');
      }
    });

    it('[Falsification #1/#3] D23-F05: 空caseTitle・規定外stance・null入力を INVALID_INPUT で拒否する', () => {
      // Act
      const emptyTitle = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
        caseTitle: '   ',
        displayMode: 'real-name',
        claims: [],
      });
      const invalidStance = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
        caseTitle: '有効事案',
        displayMode: 'real-name',
        claims: [
          {
            claimId: 'CLM-001',
            summary: '不正認否',
            stance: 'invalid-stance' as unknown as 'deny',
            counterBasisIds: [],
          },
        ],
      });
      const nullInput = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft(
        null as unknown as Parameters<
          typeof exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft
        >[0],
      );

      // Assert
      for (const failure of [emptyTitle, invalidStance, nullInput]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });
  });
});
