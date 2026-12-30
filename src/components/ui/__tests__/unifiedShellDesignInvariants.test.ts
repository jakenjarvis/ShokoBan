/**
 * Phase 5 (Red) テスト: 左階層サイドバー非ボタン規律・ゼロピル・border-l-4禁止 ＆ 現物目視プレビューデータ契約 (REQ-104 / REQ-110 / UI-C03)
 * SSOT: docs/TEST_DESIGN.md §29.2 (UI-C03)
 */
import { describe, expect, it } from 'vitest';
import type { CaseRecord } from '../../../store/contracts';
import { buildTrashVisualInspectionSummary, UNIFIED_SIDEBAR_CLASS } from '../unifiedShellStyles';

function makeInspectionCase(): CaseRecord {
  return {
    id: 'case_ui_1',
    title: '山田太郎 請求事案',
    disputeType: 'unpaid-invoice',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    revision: 1,
    actors: [
      {
        id: 'ACT-001',
        scope: 'case',
        caseId: 'case_ui_1',
        kind: 'person',
        realName: '山田太郎',
        aliasName: '甲氏',
        roleLabel: '取引先',
        chatAliases: [],
        notes: '山田太郎の担当者メモ',
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    pseudonymRules: [],
    evidences: [
      {
        id: 'E-001',
        title: '山田太郎宛 請求書原本',
        category: 'contract',
        fileName: 'yamada_invoice.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
        hashes: { sha256: 'deadbeef0123456789'.padEnd(64, 'a'), sha512: 'b'.repeat(128) },
        storageProvider: 'indexeddb-local',
        ocrText: '請求金額 150,000円 山田太郎殿',
        subAnchors: [],
        recipe: {
          evidenceId: 'E-001',
          stripExifOnExport: true,
          layoutMode: 'raw-a4-sequential',
          redactions: [],
          highlights: [],
        },
        recordedAtIso: '2026-04-01T00:00:00.000Z',
        softDeleted: true,
        deletedAtIso: '2026-05-01T00:00:00.000Z',
      },
    ],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [
      {
        id: 'TX-001',
        kind: 'one-time',
        actualDateYmd: '2026-04-10',
        recordedAtIso: '2026-04-10T00:00:00.000Z',
        amountYen: 150000,
        memo: '山田太郎への振込履歴',
        softDeleted: true,
        deletedAtIso: '2026-05-01T00:00:00.000Z',
      },
    ],
    allocations: [],
    timelineEvents: [],
    deadlines: [],
    claims: [],
    lawRefs: [],
    graphNodes: [
      {
        id: 'n_ev',
        refId: 'E-001',
        type: 'evidence',
        label: '請求書',
        x: 0,
        y: 0,
        softDeleted: true,
      },
      {
        id: 'n_tx',
        refId: 'TX-001',
        type: 'transaction',
        label: '振込',
        x: 100,
        y: 0,
        softDeleted: true,
      },
    ],
    graphEdges: [
      {
        id: 'e-1',
        sourceId: 'n_ev',
        targetId: 'n_tx',
        type: 'supports',
        label: '裏付け',
        basisRefs: ['E-001'],
      },
    ],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

describe('unifiedShellStyles (v1.5 REQ-104 / REQ-110 / UI-C03)', () => {
  it('[Confirmation] UI-C03a: 左階層サイドバー項目スタイルは rounded-full・border-l-4 を一切含まず、選択時に border-l-2 + ソフトティントを用いる', () => {
    const activeExpanded = UNIFIED_SIDEBAR_CLASS.navItem(true, false);
    const idleExpanded = UNIFIED_SIDEBAR_CLASS.navItem(false, false);
    const activeCollapsed = UNIFIED_SIDEBAR_CLASS.navItem(true, true);
    const idleCollapsed = UNIFIED_SIDEBAR_CLASS.navItem(false, true);

    expect(activeExpanded).toContain('border-l-2');
    expect(activeExpanded).not.toContain('bg-[#1E3A5F]');

    const allStyles = [
      UNIFIED_SIDEBAR_CLASS.container(false),
      UNIFIED_SIDEBAR_CLASS.container(true),
      UNIFIED_SIDEBAR_CLASS.sectionHeading,
      UNIFIED_SIDEBAR_CLASS.workspaceSwitcherButton,
      UNIFIED_SIDEBAR_CLASS.reauthTriggerButton('always'),
      UNIFIED_SIDEBAR_CLASS.reauthTriggerButton('5m'),
      UNIFIED_SIDEBAR_CLASS.reauthTriggerButton('until-lock'),
      activeExpanded,
      idleExpanded,
      activeCollapsed,
      idleCollapsed,
    ];
    for (const cls of allStyles) {
      expect(cls).not.toContain('rounded-full');
      expect(cls).not.toContain('border-l-4');
    }
  });

  it('[Confirmation] UI-C03b: buildTrashVisualInspectionSummary が原本 E- とその他エンティティの現物目視プレビューを構築し、ライブ仮名 maskText を厳格適用する', () => {
    const c = makeInspectionCase();
    const maskText = (text: string) => text.replaceAll('山田太郎', '甲氏');

    const evSummary = buildTrashVisualInspectionSummary(c, 'evidence', 'E-001', maskText);
    expect(evSummary).not.toBeNull();
    expect(evSummary?.previewKind).toBe('pdf');
    expect(evSummary?.fileName).toBe('yamada_invoice.pdf');
    expect(evSummary?.sizeBytes).toBe(4096);
    expect(evSummary?.sha256Prefix).toBe('deadbeef01234567');
    expect(evSummary?.bodyExcerpt).toContain('甲氏');
    expect(evSummary?.bodyExcerpt).not.toContain('山田太郎');
    expect(evSummary?.title).toContain('甲氏');
    expect(evSummary?.title).not.toContain('山田太郎');
    expect(evSummary?.relatedEdgeCount).toBe(1);

    const txSummary = buildTrashVisualInspectionSummary(c, 'transaction', 'TX-001', maskText);
    expect(txSummary).not.toBeNull();
    expect(txSummary?.previewKind).toBe('text-entity');
    expect(txSummary?.amountYen).toBe(150000);
    expect(txSummary?.dateLabel).toBe('2026-04-10');
    expect(txSummary?.bodyExcerpt).toContain('甲氏');
    expect(txSummary?.bodyExcerpt).not.toContain('山田太郎');
    expect(txSummary?.relatedEdgeCount).toBe(1);
  });
});
