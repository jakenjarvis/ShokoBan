/**
 * U-02 EntityFullEditorForm 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U02-C01, U02-F01（REQ-145, REQ-146, REQ-151, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CLAIM_ADMISSION_STATUS_CATALOG,
  CLAIM_SIDE_CATALOG,
  CONTEXT_CATEGORY_CATALOG,
  TIME_PRECISION_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { CANONICAL_LEGAL_DEADLINE_CATEGORIES } from '../../../domain/timeline/legalDeadlineEngine.contract';
import { EntityFullEditorForm } from '../EntityFullEditorForm';
import type {
  EntityEditorActorOption,
  EntityEditorCatalogs,
  EntityFullEditorDraft,
} from '../entityFullEditorForm.contract';

const ACTORS: readonly EntityEditorActorOption[] = [
  { actorId: 'ACT-001', displayName: '当事者A', roleLabel: '借主' },
  { actorId: 'ACT-002', displayName: '管理会社B', roleLabel: '管理会社' },
];

const CATALOGS: EntityEditorCatalogs = {
  contextCategories: CONTEXT_CATEGORY_CATALOG,
  deadlineCategories: CANONICAL_LEGAL_DEADLINE_CATEGORIES,
  actorKinds: [
    { value: 'unset', label: '未設定' },
    { value: 'person', label: '個人' },
    { value: 'organization', label: '法人・組織' },
  ],
  evidenceCategories: [
    { value: 'unset', label: '未設定' },
    { value: 'contract', label: '契約書' },
  ],
  transactionKinds: [
    { value: 'unset', label: '未設定' },
    { value: 'actual-payment', label: '実支払' },
  ],
  scheduleTypes: [
    { value: 'lump-sum', label: '一括' },
    { value: 'monthly-recurring', label: '毎月定期' },
  ],
  claimSides: CLAIM_SIDE_CATALOG,
  admissionStatuses: CLAIM_ADMISSION_STATUS_CATALOG,
  timePrecisions: TIME_PRECISION_CATALOG,
};

const ALL_11_DRAFTS: readonly EntityFullEditorDraft[] = [
  {
    kind: 'fact',
    refId: 'EVT-20260110-001',
    title: '漏水発生',
    description: '天井から漏水を確認',
    occurredAt: '2026-01-10',
    precision: 'date',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['E-001'],
    editReason: '表現修正',
  },
  {
    kind: 'context',
    refId: 'CTX-001',
    title: '築30年木造物件',
    description: '配管老朽化が背景',
    category: 'property-condition',
    periodNote: '入居前〜現在',
    involvedActorIds: ['ACT-002'],
    linkedRefs: ['E-001'],
  },
  {
    kind: 'claim',
    refId: 'CLM-001',
    title: '修繕義務違反',
    description: '貸主は修繕義務を負う',
    side: 'self-claim',
    admissionStatus: 'pending',
    referenceDateYmd: '2026-01-15',
    rebuttalNote: '',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['LAW-001'],
  },
  {
    kind: 'actor',
    refId: 'ACT-001',
    displayName: '当事者A',
    roleLabel: '借主',
    actorKind: 'person',
    parentActorId: '',
    bankAccountMemo: 'メモ',
    notes: '備考',
    aliasDisplayName: '借主A',
  },
  {
    kind: 'evidence',
    refId: 'E-001',
    title: '賃貸借契約書',
    description: '修繕条項の記載',
    category: 'contract',
    groupKey: 'contract-main',
    branchIndex: '1',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['AGR-001'],
    fileNameReadOnly: 'lease.pdf',
    sha256ReadOnly: 'sha256-immutable-digest',
    sha512ReadOnly: 'sha512-immutable-digest',
    mimeTypeReadOnly: 'application/pdf',
    recordedAtIsoReadOnly: '2026-01-01T00:00:00.000Z',
  },
  {
    kind: 'document',
    refId: 'DOC-001',
    title: '内容証明案',
    description: '修繕請求の下書き',
    bodyMarkdown: '# 修繕請求書',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['EVT-20260110-001'],
  },
  {
    kind: 'message',
    refId: 'MSG-001',
    title: '修繕依頼の連絡',
    memo: '重要発言',
    actorId: 'ACT-001',
    involvedActorIds: ['ACT-001', 'ACT-002'],
    linkedRefs: ['EVT-20260110-001'],
    senderRawReadOnly: '管理会社担当（原本送信者）',
    bodyReadOnly: '確認のうえ折り返します（原本本文）',
    occurredAtIsoReadOnly: '2026-01-11T09:30:00.000Z',
    fingerprintReadOnly: 'msg-fp-immutable-001',
  },
  {
    kind: 'agreement',
    refId: 'AGR-001',
    title: '賃貸借契約',
    description: '月額家賃10万円',
    startDateYmd: '2025-04-01',
    maturityDateYmd: '2027-03-31',
    scheduleType: 'monthly-recurring',
    amountYen: '100000',
    totalInstallments: '24',
    dueDayOfMonth: '27',
    annualInterestRateBps: '300',
    payerActorId: 'ACT-001',
    payeeActorId: 'ACT-002',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['E-001'],
  },
  {
    kind: 'transaction',
    refId: 'TX-001',
    title: '1月分家賃',
    transactionKind: 'actual-payment',
    amountYen: '100000',
    dueDateYmd: '2026-01-27',
    actualDateYmd: '2026-01-26',
    payerActorId: 'ACT-001',
    payeeActorId: 'ACT-002',
    memo: '振込済',
    involvedActorIds: ['ACT-001'],
    linkedRefs: ['AGR-001'],
  },
  {
    kind: 'deadline',
    refId: 'DL-001',
    title: '回答期限',
    description: '通知から14日以内',
    category: 'notice-response',
    dueDateYmd: '2026-02-01',
    lawRef: 'LAW-001',
    completed: false,
    involvedActorIds: ['ACT-002'],
  },
  {
    kind: 'law',
    refId: 'LAW-001',
    title: '民法606条',
    description: '賃貸物の修繕義務',
    lawTitle: '民法',
    lawNum: '明治二十九年法律第八十九号',
    articleNum: '606',
    excerpt: '賃貸人は、賃貸物の使用及び収益に必要な修繕をする義務を負う。',
    officialAttributionReadOnly: 'e-Gov法令検索（デジタル庁）',
    involvedActorIds: ['ACT-002'],
    linkedRefs: ['CLM-001'],
  },
];

describe('U-02 EntityFullEditorForm (REQ-145, REQ-146, REQ-151)', () => {
  it.each(ALL_11_DRAFTS)(
    'U02-C01: 全11種 %j フォームが編集可能かつゼロピル規律で描画される',
    (draft) => {
      const html = renderToStaticMarkup(
        <EntityFullEditorForm
          draft={draft}
          availableActors={ACTORS}
          catalogs={CATALOGS}
          isSaving={false}
          errorMessage={null}
          onChange={vi.fn()}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );

      expect(html).toContain(draft.refId);
      expect(html).toContain('保存');
      expect(html).not.toContain('rounded-full');
    },
  );

  it('U02-F01: E- 原本ハッシュ/ファイル情報および MSG- 原本5項目は必ず読取専用で保護される', () => {
    const evidenceDraft = ALL_11_DRAFTS.find((d) => d.kind === 'evidence')!;
    const evidenceHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={evidenceDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        onOpenOriginView={vi.fn()}
      />,
    );
    expect(evidenceHtml).toContain('sha256-immutable-digest');
    expect(evidenceHtml).toContain('sha512-immutable-digest');
    expect(evidenceHtml).toContain('lease.pdf');
    expect(evidenceHtml).toContain('原本不変');

    const messageDraft = ALL_11_DRAFTS.find((d) => d.kind === 'message')!;
    const messageHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={messageDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        onOpenOriginView={vi.fn()}
      />,
    );
    expect(messageHtml).toContain('管理会社担当（原本送信者）');
    expect(messageHtml).toContain('確認のうえ折り返します（原本本文）');
    expect(messageHtml).toContain('2026-01-11T09:30:00.000Z');
    expect(messageHtml).toContain('msg-fp-immutable-001');
    expect(messageHtml).toContain('原本不変');
    expect(messageHtml).toContain('readOnly');
  });

  it('U02-C04 / U02-F03 (v2.2 REQ-167): 未配置非actorレコード編集時のみ明示「マップへ配置」ボタンを表示し、配置済・actor・コールバック未指定時は非表示にする', () => {
    const factDraft = ALL_11_DRAFTS.find((d) => d.kind === 'fact')!;
    const actorDraft = ALL_11_DRAFTS.find((d) => d.kind === 'actor')!;

    const unplacedFactHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        isPlacedOnMap={false}
        onPlaceOnMap={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(unplacedFactHtml).toContain('マップへ配置');
    expect(unplacedFactHtml).not.toContain('rounded-full');

    const placedFactHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        isPlacedOnMap={true}
        onPlaceOnMap={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(placedFactHtml).not.toContain('マップへ配置');

    const unplacedActorHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={actorDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        isPlacedOnMap={false}
        onPlaceOnMap={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(unplacedActorHtml).not.toContain('マップへ配置');

    const noHandlerHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factDraft}
        availableActors={ACTORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        isPlacedOnMap={false}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(noHandlerHtml).not.toContain('マップへ配置');
  });
});

describe('U-02 EntityFullEditorForm (v2.3 Rev.4: 9種統一日時表現・タイトル最優先 UI / REQ-170, REQ-173, REQ-174)', () => {
  const ANCHORS = [
    {
      refId: 'EVT-20260110-001',
      title: '漏水発生',
      kindLabel: '出来事',
      dateSummary: '2026-01-10',
    },
    { refId: 'AGR-001', title: '賃貸借契約', kindLabel: '契約・合意', dateSummary: '2025-04-01' },
    {
      refId: 'MSG-001',
      title: '修繕依頼の連絡',
      kindLabel: 'メッセージ',
      dateSummary: '2026-01-11',
    },
    { refId: 'E-001', title: '賃貸借契約書', kindLabel: '原本証跡', dateSummary: null },
    { refId: 'DOC-001', title: '内容証明案', kindLabel: '作成文書', dateSummary: null },
  ] as const;

  it('U02-C01 (v2.3): 全9種（actor/law 除く）で統一「日時・相対時期」編集セクションが描画され、actor/law では非表示になる', () => {
    const timelineKinds = new Set([
      'fact',
      'context',
      'claim',
      'evidence',
      'document',
      'message',
      'agreement',
      'transaction',
      'deadline',
    ]);
    for (const draft of ALL_11_DRAFTS) {
      const html = renderToStaticMarkup(
        <EntityFullEditorForm
          draft={draft}
          availableActors={ACTORS}
          availableTemporalAnchors={ANCHORS}
          catalogs={CATALOGS}
          isSaving={false}
          errorMessage={null}
          onChange={vi.fn()}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      if (timelineKinds.has(draft.kind)) {
        expect(html, draft.kind).toContain('data-temporal-expression-editor="true"');
        expect(html, draft.kind).toContain('AとBの間');
      } else {
        expect(html, draft.kind).not.toContain('data-temporal-expression-editor="true"');
      }
    }
  });

  it('U02-C02 (v2.3): fact ドラフトで between(date, entity) / day の双方を描画・編集可能とし、fact ドラフト整合（occurredAt/precision 同期）をソース契約レベルで保証する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/EntityFullEditorForm.tsx'),
      'utf8',
    );
    expect(src).toContain('temporalExpression');
    expect(src).toMatch(/precision:\s*['"]unknown['"]/);

    const factBetweenDraft: EntityFullEditorDraft = {
      kind: 'fact',
      refId: 'EVT-20260110-001',
      title: '漏水発生',
      description: '天井から漏水',
      occurredAt: '',
      precision: 'unknown',
      temporalExpression: {
        kind: 'between',
        lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
        upper: { kind: 'entity', refId: 'MSG-001' },
      },
      involvedActorIds: ['ACT-001'],
      linkedRefs: [],
      editReason: '',
    };
    const html = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factBetweenDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={ANCHORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(html).toContain('data-temporal-expression-editor="true"');
    expect(html).toContain('2025-10-15');
    expect(html).toContain('修繕依頼の連絡');
  });

  it('U02-C03 (v2.3): evidence / message に temporalExpression を設定しても *ReadOnly 原本フィールドが100%不変表示される', () => {
    const evidenceBase = ALL_11_DRAFTS.find((d) => d.kind === 'evidence')!;
    const msgBase = ALL_11_DRAFTS.find((d) => d.kind === 'message')!;
    const evDraft: EntityFullEditorDraft = {
      ...evidenceBase,
      kind: 'evidence',
      temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-20260110-001' } },
    } as EntityFullEditorDraft;
    const msgDraft: EntityFullEditorDraft = {
      ...msgBase,
      kind: 'message',
      temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-20260110-001' } },
    } as EntityFullEditorDraft;

    const evHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={evDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={ANCHORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(evHtml).toContain('data-temporal-expression-editor="true"');
    expect(evHtml).toContain('sha256-immutable-digest');
    expect(evHtml).toContain('lease.pdf');
    expect(evHtml).toContain('原本不変');

    const msgHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={msgDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={ANCHORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(msgHtml).toContain('data-temporal-expression-editor="true"');
    expect(msgHtml).toContain('msg-fp-immutable-001');
    expect(msgHtml).toContain('確認のうえ折り返します（原本本文）');
  });

  it('U02-C04 (v2.3): フォームヘッダおよびアンカー選択肢がタイトル最優先・ID控えめ（[EVT-...] 先頭連結や太字ブランド色 ID なし）で描画される', () => {
    const factDraft: EntityFullEditorDraft = {
      ...(ALL_11_DRAFTS.find((d) => d.kind === 'fact') as Extract<
        EntityFullEditorDraft,
        { kind: 'fact' }
      >),
      temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } },
    };
    const html = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={ANCHORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(html).toContain('漏水発生');
    expect(html).toContain('賃貸借契約（契約・合意）');
    expect(html).not.toContain('[EVT-20260110-001]');
    expect(html).not.toContain('[AGR-001]');
    expect(html).not.toMatch(/font-(?:bold|semibold)[^>]*>EVT-20260110-001/);
  });

  it('U02-F01 / U02-F02 (v2.3 Falsification): 自己 refId をアンカー候補から除外し、XSS 文字列を安全エスケープ・ゼロピルを維持する', () => {
    const factDraft: EntityFullEditorDraft = {
      ...(ALL_11_DRAFTS.find((d) => d.kind === 'fact') as Extract<
        EntityFullEditorDraft,
        { kind: 'fact' }
      >),
      title: '<script>alert(1)</script>漏水',
      temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } },
    };
    const html = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={factDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={[
          ...ANCHORS,
          { refId: 'DOC-XSS', title: '<img src=x onerror=alert(1)>資料', kindLabel: '作成文書' },
        ]}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    // 自己 refId (EVT-20260110-001) がアンカー <option value="..."> に混入しない
    expect(html).not.toContain('<option value="EVT-20260110-001"');
    expect(html).toContain('<option value="AGR-001"');
    // XSS 無害化
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('rounded-full');
  });

  it('U02-WF01 (v2.3 White-Box Falsification): between(entity, entity) 描画時に上下限の両ドロップダウンから自己 refId を完全除外し、actor/law へエディタを決して露出しない', () => {
    const betweenSelfDraft: EntityFullEditorDraft = {
      ...(ALL_11_DRAFTS.find((d) => d.kind === 'claim') as Extract<
        EntityFullEditorDraft,
        { kind: 'claim' }
      >),
      temporalExpression: {
        kind: 'between',
        lower: { kind: 'entity', refId: 'EVT-20260110-001' },
        upper: { kind: 'entity', refId: 'AGR-001' },
      },
    };
    const claimHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={betweenSelfDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={[
          ...ANCHORS,
          { refId: betweenSelfDraft.refId, title: '自分自身の主張', kindLabel: '主張・争点' },
        ]}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(claimHtml).toContain('data-temporal-expression-editor="true"');
    expect(claimHtml).not.toContain(`<option value="${betweenSelfDraft.refId}"`);

    for (const nonTimelineKind of ['actor', 'law'] as const) {
      const draft = ALL_11_DRAFTS.find((d) => d.kind === nonTimelineKind)!;
      const html = renderToStaticMarkup(
        <EntityFullEditorForm
          draft={draft}
          availableActors={ACTORS}
          availableTemporalAnchors={ANCHORS}
          catalogs={CATALOGS}
          isSaving={false}
          errorMessage={null}
          onChange={vi.fn()}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      expect(html, nonTimelineKind).not.toContain('data-temporal-expression-editor="true"');
    }
  });

  it('[Confirmation / Falsification / UXL1-05] U02-C01〜03 / U02-F01〜02 (v2.4 Rev.5 REQ-178, REQ-179): U-16 共通時期ピッカーおよび U-15 見出しへ委譲し、U-16 検証不正時の保存抑止ガードを備える', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/EntityFullEditorForm.tsx'),
      'utf8',
    );
    expect(src).toContain('UnifiedTemporalExpressionPicker');
    expect(src).toContain('evaluateTemporalExpressionPickerValidation');
    expect(src).toContain('HumanFirstEntityTitle');

    // 不正時期（逆転 between）を保持したドラフトを描画した際、U-16 インライン警告(role="alert")が表示される
    const invalidBetweenDraft: EntityFullEditorDraft = {
      ...(ALL_11_DRAFTS.find((d) => d.kind === 'fact') as Extract<
        EntityFullEditorDraft,
        { kind: 'fact' }
      >),
      temporalExpression: {
        kind: 'between',
        lower: { kind: 'date', dateText: '2026-10-20', precision: 'day' },
        upper: { kind: 'date', dateText: '2026-10-10', precision: 'day' },
      },
    };
    const invalidHtml = renderToStaticMarkup(
      <EntityFullEditorForm
        draft={invalidBetweenDraft}
        availableActors={ACTORS}
        availableTemporalAnchors={ANCHORS}
        catalogs={CATALOGS}
        isSaving={false}
        errorMessage={null}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(invalidHtml).toContain('role="alert"');
    expect(invalidHtml).toContain('data-human-first-entity-title="true"');
    expect(invalidHtml).not.toContain('rounded-full');
  });
});
