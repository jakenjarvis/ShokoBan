/**
 * Phase 5 (Red) テスト: nodeGraphViewMappers (v2.2 REQ-166 時系列5点根治)
 * 対象ケース: V22-TL-C01, V22-TL-C02, V22-TL-F01 (docs/TEST_DESIGN.md §37.2.1 & §36.2.1)
 */
import { describe, expect, it } from 'vitest';
import type { GraphEdge, GraphNode } from '../../../domain/contracts';
import type { CaseRecord } from '../../../store/contracts';
import { buildPerspectiveInputsFromCase, normalizeToValidYmd } from '../nodeGraphViewMappers';

const EDGE_KIND_LABELS: Readonly<Record<GraphEdge['type'], string>> = {
  unset: '未設定',
  supports: '裏付け',
  contradicts: '対立',
  'money-flow': '金銭移動',
  'legal-basis': '法的根拠',
  hierarchy: '上位・下位',
  causes: '起因',
  'timeline-next': '時系列次',
  communication: '連絡',
  affiliated: '所属',
  involves: '関与',
  relation: '関連',
};

function makeEmptyCase(): CaseRecord {
  return {
    id: 'case_v22_mapper',
    title: 'テスト事案',
    disputeType: 'security-deposit',
    summary: '',
    targetCourtName: '',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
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
    contexts: [],
    claims: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

describe('nodeGraphViewMappers (v2.2 REQ-166 時系列5点根治)', () => {
  it.each([
    ['YYYY-MM-DD', '2026-03-15', '2026-03-15'],
    ['ISO-T', '2026-03-15T09:30:00.000Z', '2026-03-15'],
    ['空白区切り日時', '2026-03-15 14:20', '2026-03-15'],
    ['スラッシュ YYYY/MM/DD', '2026/03/15', '2026-03-15'],
    ['スラッシュ1桁 YYYY/M/D', '2026/3/5', '2026-03-05'],
    ['ハイフン1桁 YYYY-M-D', '2026-3-5', '2026-03-05'],
    ['ドット区切り YYYY.M.D', '2026.3.5', '2026-03-05'],
    ['和文年月日', '2026年3月5日', '2026-03-05'],
    ['概算接頭辞＋和文', '約2026年3月5日', '2026-03-05'],
    ['全角数字', '２０２６／０３／１５', '2026-03-15'],
    ['部分精度 YYYY-MM', '2026-03', '2026-03-01'],
    ['部分精度 YYYY/MM', '2026/3', '2026-03-01'],
    ['部分精度 YYYY年M月', '2026年3月', '2026-03-01'],
    ['部分精度 YYYY', '2026', '2026-01-01'],
    ['部分精度 YYYY年', '2026年', '2026-01-01'],
    ['うるう年 2024-02-29', '2024-02-29', '2024-02-29'],
  ])(
    '[Confirmation] V22-TL-C01a: normalizeToValidYmd は %s (%s) を %s へ正規化する',
    (_label, input, expected) => {
      expect(normalizeToValidYmd(input)).toBe(expected);
    },
  );

  it('[Confirmation] V22-TL-C01b: 部分精度日付（YYYY / YYYY-MM / YYYY年M月）は軸計算用 canonicalDateYmd とは別に displayDateLabel に元精度を保持し、元 occurredAt を非破壊維持する', () => {
    const baseCase = makeEmptyCase();
    const rawYearMonth = '2026年3月';
    const rawYearOnly = '2025年';
    const c: CaseRecord = {
      ...baseCase,
      timelineEvents: [
        {
          id: 'EVT-YM',
          title: '3月頃の交渉',
          description: '月単位の記録',
          occurredAt: rawYearMonth,
          recordedAtIso: '2026-03-01T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'month',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-Y',
          title: '2025年の経緯',
          description: '年単位の記録',
          occurredAt: rawYearOnly,
          recordedAtIso: '2025-01-01T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'year',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
    };

    const res = buildPerspectiveInputsFromCase({
      activeCase: c,
      nodes: [],
      edges: [],
      maskText: (s) => s,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });

    const ym = res.nodes.find((n) => n.refId === 'EVT-YM');
    const y = res.nodes.find((n) => n.refId === 'EVT-Y');
    expect(ym?.canonicalDateYmd).toBe('2026-03-01');
    expect(ym?.displayDateLabel).toBe('2026年3月');
    expect(y?.canonicalDateYmd).toBe('2025-01-01');
    expect(y?.displayDateLabel).toBe('2025年');
    // REQ-160: 元データの occurredAt は 1 バイトも書き換えない
    expect(c.timelineEvents[0]?.occurredAt).toBe(rawYearMonth);
    expect(c.timelineEvents[1]?.occurredAt).toBe(rawYearOnly);
  });

  it('[Confirmation] V22-TL-C02: includeUnplacedRecords: true で全9系統（EVT/CTX/CLM/DDL/AGR/TX/MSG/E/DOC）を仮想ID unplaced:${refId} で投影し、ACT/LAW除外・endDateYmd・partySide・統合アンカー解決・仮名マスクを行う', () => {
    const baseCase = makeEmptyCase();
    const c: CaseRecord = {
      ...baseCase,
      actors: [
        {
          id: 'ACT-001',
          scope: 'case',
          caseId: baseCase.id,
          kind: 'person',
          realName: '山田太郎',
          aliasName: '相手方A',
          roleLabel: '貸主',
          chatAliases: [],
          notes: '',
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
        },
      ],
      lawRefs: [
        {
          scope: 'case',
          caseId: baseCase.id,
          userMemo: '民法606条',
          linkedRefs: [],
          savedAtIso: '2026-01-01T00:00:00.000Z',
          snapshot: {
            lawRefId: 'LAW-001',
            lawId: '129AC0000000089',
            lawTitle: '民法',
            lawNum: '明治二十九年法律第八十九号',
            articleNum: '606',
            articleCaption: '賃貸物の修繕等',
            paragraphs: ['修繕義務'],
            attribution: 'e-Gov',
          },
        },
      ],
      timelineEvents: [
        {
          id: 'EVT-001',
          title: '山田太郎との契約',
          description: '初回締結',
          occurredAt: '2026/01/10',
          endDateYmd: '2026/01/20',
          recordedAtIso: '2026-01-10T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'date',
          partySide: 'self',
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-002',
          title: '時期不明の交渉',
          description: '契約後の連絡',
          occurredAt: null,
          recordedAtIso: '2026-01-11T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'unknown',
          anchorPrevEventId: 'EVT-001',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
      contexts: [
        {
          id: 'CTX-001',
          title: '築30年木造',
          description: '老朽化背景',
          category: 'property-condition',
          periodNote: '2025/04/01〜2026/03/31',
          evidenceIds: [],
          involvedActorIds: ['ACT-001'],
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
        },
      ],
      claims: [
        {
          claimId: 'CLM-001',
          side: 'opponent-allegation',
          title: '相手方の過失主張',
          statement: '山田太郎側の反論',
          admissionStatus: 'denied',
          referenceDateYmd: '2026-02-01',
          linkedRefs: [],
          createdAtIso: '2026-02-01T00:00:00.000Z',
          updatedAtIso: '2026-02-01T00:00:00.000Z',
        },
      ],
      deadlines: [
        {
          id: 'DDL-001',
          title: '回答期限',
          dueDateYmd: '2026-04-15',
          category: 'notice-response',
        },
      ],
      agreements: [
        {
          id: 'AGR-001',
          title: '賃貸借契約',
          startDateYmd: '2025-04-01',
          maturityDateYmd: '2027-03-31',
          totalInstallments: 24,
          dueDayOfMonth: 27,
          amountYen: 100000,
          annualInterestRateBps: 0,
          scheduleType: 'monthly-recurring',
        },
      ],
      transactions: [
        {
          id: 'TX-001',
          kind: 'actual-payment',
          actualDateYmd: '2026-02-27',
          recordedAtIso: '2026-02-27T10:00:00.000Z',
          amountYen: 100000,
          memo: '家賃振込',
        },
      ],
      messages: [
        {
          id: 'MSG-001',
          threadId: 'th-1',
          platform: 'line',
          occurredAtIso: '2026-03-01 09:15',
          secondSeq: 1,
          senderRaw: '山田太郎',
          body: '確認します',
          fingerprint: 'fp1',
          status: 'active',
        },
      ],
      evidences: [
        {
          id: 'E-001',
          title: '契約書PDF',
          category: 'contract',
          fileName: 'c.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
          hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
          storageProvider: 'indexeddb-local',
          ocrText: '',
          subAnchors: [],
          recipe: {
            evidenceId: 'E-001',
            layoutMode: 'raw-a4-sequential',
            stripExifOnExport: true,
            redactions: [],
            highlights: [],
          },
          recordedAtIso: '2026-01-10T00:00:00.000Z',
        },
      ],
      documents: [
        {
          id: 'DOC-001',
          title: '内容証明案',
          docKind: 'markdown',
          content: '本文',
          versions: [],
          linkedRefs: [],
          updatedAtIso: '2026-03-05T00:00:00.000Z',
        },
      ],
    };

    const maskText = (raw: string) => raw.replaceAll('山田太郎', '相手方A');
    const res = buildPerspectiveInputsFromCase({
      activeCase: c,
      nodes: [],
      edges: [],
      maskText,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });

    const byRef = new Map(res.nodes.map((n) => [n.refId, n]));
    // 9系統すべてが unplaced:${refId} で投影される
    for (const refId of [
      'EVT-001',
      'EVT-002',
      'CTX-001',
      'CLM-001',
      'DDL-001',
      'AGR-001',
      'TX-001',
      'MSG-001',
      'E-001',
      'DOC-001',
    ]) {
      expect(byRef.has(refId), refId).toBe(true);
      expect(byRef.get(refId)?.id).toBe(`unplaced:${refId}`);
    }
    // ACT / LAW は時系列対象外のため除外
    expect(byRef.has('ACT-001')).toBe(false);
    expect(byRef.has('LAW-001')).toBe(false);

    // endDateYmd・partySide・統合アンカー・仮名マスクの検証
    expect(byRef.get('EVT-001')?.canonicalDateYmd).toBe('2026-01-10');
    expect(byRef.get('EVT-001')?.endDateYmd).toBe('2026-01-20');
    expect(byRef.get('EVT-001')?.partySide).toBe('self');
    expect(byRef.get('EVT-001')?.label).toContain('相手方A');
    expect(byRef.get('EVT-001')?.label).not.toContain('山田太郎');
    expect(byRef.get('EVT-002')?.afterNodeId).toBe('unplaced:EVT-001');
    expect(byRef.get('AGR-001')?.endDateYmd).toBe('2027-03-31');
    expect(byRef.get('CLM-001')?.partySide).toBe('opponent');
    expect(byRef.get('MSG-001')?.canonicalDateYmd).toBe('2026-03-01');
  });

  it('[Falsification #1/#3/#9] V22-TL-F01: 不正日付拒否・softDeleted除外・既定(includeUnplacedRecords省略)での関係マップ非汚染・配置済重複排除を保証する', () => {
    for (const bad of [
      null,
      undefined,
      '',
      '   ',
      '2026-02-30',
      '2025-02-29',
      '2026-13-01',
      '2026-00-10',
      '不明',
      '令和8年3月',
    ]) {
      expect(normalizeToValidYmd(bad), String(bad)).toBeNull();
    }

    const baseCase = makeEmptyCase();
    const placedNode: GraphNode = {
      id: 'node-evt-1',
      refId: 'EVT-001',
      type: 'fact',
      label: '配置済出来事',
      x: 100,
      y: 100,
    };
    const c: CaseRecord = {
      ...baseCase,
      timelineEvents: [
        {
          id: 'EVT-001',
          title: '配置済出来事',
          description: '',
          occurredAt: '2026-01-10',
          recordedAtIso: '2026-01-10T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'date',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-DEL',
          title: '論理削除済',
          description: '',
          occurredAt: '2026-01-11',
          recordedAtIso: '2026-01-11T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'date',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
          softDeleted: true,
        },
      ],
      deadlines: [
        {
          id: 'DDL-UNPLACED',
          title: '未配置期限',
          dueDateYmd: '2026-05-01',
          category: 'notice-response',
        },
      ],
    };

    // 既定（includeUnplacedRecords 省略 / false）: 関係マップには配置済ノードのみ
    const relationMapRes = buildPerspectiveInputsFromCase({
      activeCase: c,
      nodes: [placedNode],
      edges: [],
      maskText: (s) => s,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
    });
    expect(relationMapRes.nodes.map((n) => n.refId)).toEqual(['EVT-001']);

    // includeUnplacedRecords: true: 配置済と重複せず、softDeleted は除外される
    const timelineRes = buildPerspectiveInputsFromCase({
      activeCase: c,
      nodes: [placedNode],
      edges: [],
      maskText: (s) => s,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });
    expect(timelineRes.nodes.map((n) => n.refId).sort()).toEqual(['DDL-UNPLACED', 'EVT-001']);
    expect(timelineRes.nodes.filter((n) => n.refId === 'EVT-001')).toHaveLength(1);
    expect(timelineRes.nodes.find((n) => n.refId === 'EVT-001')?.id).toBe('node-evt-1');
  });

  it('[Confirmation] V23-INT-C01 (REQ-170): 配置済・未配置を含む全9系統の temporalExpression を欠落なく射影し、ACT/LAW・softDeleted を除外かつ仮名マスクを適用する', () => {
    const baseCase = makeEmptyCase();
    const placedFact: GraphNode = {
      id: 'node-evt-placed',
      refId: 'EVT-001',
      type: 'fact',
      label: '山田太郎との面談',
      x: 100,
      y: 120,
    };
    const c: CaseRecord = {
      ...baseCase,
      actors: [
        {
          id: 'ACT-001',
          scope: 'case',
          caseId: baseCase.id,
          kind: 'person',
          realName: '山田太郎',
          aliasName: '相手方A',
          roleLabel: '貸主',
          chatAliases: [],
          notes: '',
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
        },
      ],
      lawRefs: [
        {
          scope: 'case',
          caseId: baseCase.id,
          userMemo: '民法606条',
          linkedRefs: [],
          savedAtIso: '2026-01-01T00:00:00.000Z',
          snapshot: {
            lawRefId: 'LAW-001',
            lawId: '129AC0000000089',
            lawTitle: '民法',
            lawNum: '明治二十九年法律第八十九号',
            articleNum: '606',
            articleCaption: '賃貸物の修繕等',
            paragraphs: ['修繕義務'],
            attribution: 'e-Gov',
          },
        },
      ],
      timelineEvents: [
        {
          id: 'EVT-001',
          title: '山田太郎との面談',
          description: '',
          occurredAt: null,
          recordedAtIso: '2026-01-01T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'unknown',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
            upper: { kind: 'entity', refId: 'MSG-001' },
          },
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-DEL',
          title: '削除済出来事',
          description: '',
          occurredAt: null,
          recordedAtIso: '2026-01-01T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'unknown',
          temporalExpression: {
            kind: 'after',
            lower: { kind: 'entity', refId: 'EVT-001' },
          },
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
          softDeleted: true,
        },
      ],
      contexts: [
        {
          id: 'CTX-001',
          title: '配管劣化状況',
          description: '',
          category: 'property-condition',
          evidenceIds: [],
          involvedActorIds: [],
          temporalExpression: { kind: 'before', upper: { kind: 'entity', refId: 'EVT-001' } },
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
        },
      ],
      claims: [
        {
          claimId: 'CLM-001',
          side: 'self-claim',
          title: '修繕義務違反',
          statement: '',
          admissionStatus: 'pending',
          referenceDateYmd: null,
          linkedRefs: [],
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } },
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
        },
      ],
      deadlines: [
        {
          id: 'DDL-001',
          title: '回答期限',
          dueDateYmd: '2026-04-15',
          category: 'notice-response',
          temporalExpression: { kind: 'day', dateText: '2026-04-15' },
        },
      ],
      agreements: [
        {
          id: 'AGR-001',
          title: '賃貸借契約',
          startDateYmd: '2025-04-01',
          totalInstallments: 24,
          dueDayOfMonth: 27,
          amountYen: 100000,
          annualInterestRateBps: 0,
          scheduleType: 'monthly-recurring',
          temporalExpression: { kind: 'day', dateText: '2025-04-01' },
        },
      ],
      transactions: [
        {
          id: 'TX-001',
          kind: 'actual-payment',
          recordedAtIso: '2026-02-27T10:00:00.000Z',
          amountYen: 100000,
          memo: '修理費用立替',
          temporalExpression: { kind: 'around', anchor: { kind: 'entity', refId: 'EVT-001' } },
        },
      ],
      messages: [
        {
          id: 'MSG-001',
          threadId: 'th-1',
          platform: 'line',
          occurredAtIso: '2025-10-30T09:00:00.000Z',
          secondSeq: 1,
          senderRaw: '山田太郎',
          body: '確認しました',
          fingerprint: 'fp-v23',
          status: 'active',
          temporalExpression: { kind: 'day', dateText: '2025-10-30' },
        },
      ],
      evidences: [
        {
          id: 'E-001',
          title: '現場写真',
          category: 'photo-video',
          fileName: 'photo.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 120,
          hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
          storageProvider: 'indexeddb-local',
          ocrText: '',
          subAnchors: [],
          recipe: {
            evidenceId: 'E-001',
            layoutMode: 'raw-a4-sequential',
            stripExifOnExport: true,
            redactions: [],
            highlights: [],
          },
          recordedAtIso: '2026-01-10T00:00:00.000Z',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'AGR-001' },
            upper: { kind: 'entity', refId: 'MSG-001' },
          },
        },
      ],
      documents: [
        {
          id: 'DOC-001',
          title: '催告書ドラフト',
          docKind: 'markdown',
          content: '',
          versions: [],
          linkedRefs: [],
          updatedAtIso: '2026-03-05T00:00:00.000Z',
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'MSG-001' } },
        },
      ],
    };

    const res = buildPerspectiveInputsFromCase({
      activeCase: c,
      nodes: [placedFact],
      edges: [],
      maskText: (raw) => raw.replaceAll('山田太郎', '相手方A'),
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });

    const byRef = new Map(res.nodes.map((n) => [n.refId, n]));
    for (const refId of [
      'EVT-001',
      'CTX-001',
      'CLM-001',
      'DDL-001',
      'AGR-001',
      'TX-001',
      'MSG-001',
      'E-001',
      'DOC-001',
    ]) {
      expect(byRef.get(refId)?.temporalExpression, refId).toBeDefined();
    }
    expect(byRef.get('EVT-001')?.temporalExpression?.kind).toBe('between');
    expect(byRef.get('CTX-001')?.temporalExpression?.kind).toBe('before');
    expect(byRef.get('CLM-001')?.temporalExpression?.kind).toBe('after');
    expect(byRef.get('TX-001')?.temporalExpression?.kind).toBe('around');
    expect(byRef.get('E-001')?.temporalExpression?.kind).toBe('between');
    expect(byRef.get('DOC-001')?.temporalExpression?.kind).toBe('after');
    expect(byRef.get('EVT-001')?.label).toContain('相手方A');
    expect(byRef.get('EVT-001')?.label).not.toContain('山田太郎');
    expect(byRef.has('EVT-DEL')).toBe(false);
    expect(byRef.has('ACT-001')).toBe(false);
    expect(byRef.has('LAW-001')).toBe(false);
  });
});
