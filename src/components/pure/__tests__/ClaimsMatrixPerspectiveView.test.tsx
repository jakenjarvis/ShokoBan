/**
 * U-09 ClaimsMatrixPerspectiveView 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U09-C01, U09-F01（REQ-150, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CLAIM_ADMISSION_STATUS_CATALOG,
  CLAIM_SIDE_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { ClaimsMatrixPerspectiveView } from '../ClaimsMatrixPerspectiveView';

describe('U-09 ClaimsMatrixPerspectiveView (REQ-150, REQ-156)', () => {
  it('U09-C01: 3値 ClaimSide の3列ボード・対立ペア・客観裏付け欠落警告を描画する', () => {
    const html = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [
            {
              claimId: 'CLM-001',
              side: 'self-claim',
              title: '貸主修繕義務違反',
              statement: '必要な修繕を怠った',
              admissionStatus: 'pending',
              backingRefs: [{ refId: 'E-001', kind: 'evidence', label: '賃貸借契約書' }],
              opposingClaimIds: ['CLM-002'],
              hasObjectiveBacking: true,
              actorIds: ['ACT-001'],
            },
          ],
          opponentClaims: [
            {
              claimId: 'CLM-002',
              side: 'opponent-allegation',
              title: '借主管理不良の主張',
              statement: '結露が原因と反論',
              admissionStatus: 'denied',
              backingRefs: [{ refId: 'CTX-001', kind: 'context', label: '物件背景メモ' }],
              opposingClaimIds: ['CLM-001'],
              hasObjectiveBacking: false,
              actorIds: ['ACT-002'],
            },
          ],
          neutralClaims: [
            {
              claimId: 'CLM-003',
              side: 'neutral',
              title: '原因調査の必要性',
              statement: '共通整理事項',
              admissionStatus: 'unknown',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
          ],
          contradictionPairs: [
            {
              edgeId: 'EDGE-C1',
              selfClaimId: 'CLM-001',
              opponentClaimId: 'CLM-002',
              label: '原因帰責の対立',
            },
          ],
          unbackedClaimIds: ['CLM-002', 'CLM-003'],
          disputedCount: 1,
          totalClaimCount: 3,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );

    expect(html).toContain('当方の主張');
    expect(html).toContain('相手方の主張');
    expect(html).toContain('中立整理・共通争点');
    expect(html).toContain('原因帰責の対立');
    expect(html).toContain('客観裏付け未紐づけ');
    expect(html).not.toContain('rounded-full');
  });

  it('U09-F01: 主張0件時でも3列と追加ボタンが安全に描画される', () => {
    const html = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [],
          opponentClaims: [],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: [],
          disputedCount: 0,
          totalClaimCount: 0,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(html).toContain('当方の主張');
    expect(html).toContain('相手方の主張');
    expect(html).toContain('中立整理・共通争点');
  });

  it('U09-C02 / U09-F02 (v2.2 REQ-167 #8): 片側主張 0 件時は対立関係追加を disabled＋理由表示とし、双方 1 件以上時は任意の自方/相手方主張を選択できるピッカーを提供する', () => {
    const oneSideEmptyHtml = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [
            {
              claimId: 'CLM-001',
              side: 'self-claim',
              title: '自方主張1',
              statement: '本文',
              admissionStatus: 'pending',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
          ],
          opponentClaims: [],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: ['CLM-001'],
          disputedCount: 0,
          totalClaimCount: 1,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(oneSideEmptyHtml).toMatch(/disabled=""[^>]*>(?:<[^>]+>)*\s*対立関係を追加/);
    expect(oneSideEmptyHtml).toContain('当方・相手方の双方に主張を登録すると追加できます');

    const bothSidesHtml = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [
            {
              claimId: 'CLM-S1',
              side: 'self-claim',
              title: '自方主張1',
              statement: 's1',
              admissionStatus: 'pending',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
            {
              claimId: 'CLM-S2',
              side: 'self-claim',
              title: '自方主張2',
              statement: 's2',
              admissionStatus: 'pending',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
          ],
          opponentClaims: [
            {
              claimId: 'CLM-O1',
              side: 'opponent-allegation',
              title: '相手方主張1',
              statement: 'o1',
              admissionStatus: 'denied',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
            {
              claimId: 'CLM-O2',
              side: 'opponent-allegation',
              title: '相手方主張2',
              statement: 'o2',
              admissionStatus: 'denied',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
          ],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: [],
          disputedCount: 2,
          totalClaimCount: 4,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    // 2件目以降の主張も選択可能な <select>/<option> ピッカーが提供されること
    expect(bothSidesHtml).toContain('value="CLM-S2"');
    expect(bothSidesHtml).toContain('value="CLM-O2"');
  });

  it('U09-C01 / U09-F01 (v2.3 Rev.4 REQ-174): 主張カード・裏付けチップ・対立ピッカー選択肢がタイトル最優先・ID控えめ（CLM-/E- 先頭連結・太字強調なし）で描画される', () => {
    const html = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [
            {
              claimId: 'CLM-001',
              side: 'self-claim',
              title: '貸主修繕義務違反',
              statement: '必要な修繕を怠った',
              admissionStatus: 'pending',
              backingRefs: [{ refId: 'E-001', kind: 'evidence', label: '賃貸借契約書' }],
              opposingClaimIds: ['CLM-002'],
              hasObjectiveBacking: true,
              actorIds: ['ACT-001'],
            },
          ],
          opponentClaims: [
            {
              claimId: 'CLM-002',
              side: 'opponent-allegation',
              title: '借主管理不良の主張',
              statement: '結露が原因と反論',
              admissionStatus: 'denied',
              backingRefs: [{ refId: 'CTX-001', kind: 'context', label: '物件背景メモ' }],
              opposingClaimIds: ['CLM-001'],
              hasObjectiveBacking: false,
              actorIds: ['ACT-002'],
            },
          ],
          neutralClaims: [],
          contradictionPairs: [
            {
              edgeId: 'EDGE-C1',
              selfClaimId: 'CLM-001',
              opponentClaimId: 'CLM-002',
              label: '原因帰責の対立',
            },
          ],
          unbackedClaimIds: ['CLM-002'],
          disputedCount: 1,
          totalClaimCount: 2,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );

    expect(html).toContain('貸主修繕義務違反');
    expect(html).toContain('賃貸借契約書');
    expect(html).toContain('借主管理不良の主張');
    expect(html).not.toContain('[CLM-001]');
    expect(html).not.toContain('[CLM-002]');
    expect(html).not.toContain('[E-001]');
    expect(html).not.toMatch(/font-(?:bold|semibold)[^>]*>CLM-001/);
    expect(html).not.toMatch(/font-(?:bold|semibold)[^>]*>E-001/);
    expect(html).not.toContain('rounded-full');
  });

  it('[Confirmation / Falsification / UXL1-07] U09-C01 / U09-C02 / U09-F01 (v2.4 REQ-179, REQ-180 / GAP-14): 片側0件・双方0件の3パターンで対立追加 disabled＋不足側 44px 隣接起票ボタンを描画し、U-15 委譲を検証する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/ClaimsMatrixPerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('HumanFirstEntityTitle');

    const baseClaim = {
      claimId: 'CLM-1',
      side: 'self-claim' as const,
      title: '自方主張',
      statement: '本文',
      admissionStatus: 'pending' as const,
      backingRefs: [],
      opposingClaimIds: [],
      hasObjectiveBacking: false,
      actorIds: [],
    };
    const oppClaim = {
      ...baseClaim,
      claimId: 'CLM-2',
      side: 'opponent-allegation' as const,
      title: '相手方主張',
    };

    // パターン 1: 当方 1・相手方 0 -> 相手方起票 CTA が隣接表示
    const missingOppHtml = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [baseClaim],
          opponentClaims: [],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: ['CLM-1'],
          disputedCount: 0,
          totalClaimCount: 1,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(missingOppHtml).toContain('data-missing-side-cta="opponent-allegation"');
    expect(missingOppHtml).not.toContain('data-missing-side-cta="self-claim"');
    expect(missingOppHtml).toContain('相手方の主張を起票');
    expect(missingOppHtml).toContain('min-h-[44px]');

    // パターン 2: 当方 0・相手方 1 -> 当方起票 CTA が隣接表示
    const missingSelfHtml = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [],
          opponentClaims: [oppClaim],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: ['CLM-2'],
          disputedCount: 0,
          totalClaimCount: 1,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(missingSelfHtml).toContain('data-missing-side-cta="self-claim"');
    expect(missingSelfHtml).not.toContain('data-missing-side-cta="opponent-allegation"');
    expect(missingSelfHtml).toContain('当方の主張を起票');

    // パターン 3: 双方 0 -> 両側の隣接起票 CTA を表示
    const bothZeroHtml = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [],
          opponentClaims: [],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: [],
          disputedCount: 0,
          totalClaimCount: 0,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(bothZeroHtml).toContain('data-missing-side-cta="self-claim"');
    expect(bothZeroHtml).toContain('data-missing-side-cta="opponent-allegation"');
    expect(bothZeroHtml).not.toContain('rounded-full');
  });

  it('[Confirmation / UXL1-16] U09-C01 (v2.5 Rev.6 REQ-181, REQ-183, REQ-186, REQ-187): 1行UiCommandBar・UiSurfaceCard・フルハイト独立スクロール・長文折り返し・生タグ0件を満たす', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/ClaimsMatrixPerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('UiCommandBar');
    expect(src).toContain('UiSurfaceCard');
    expect(src).toContain('UiButton');
    expect(src).toContain('UiSelect');
    expect(src).not.toMatch(/<button\b|<select\b|<input\b|<textarea\b/);

    const longTitle =
      '無空白の長大な争点主張タイトル文字列が連続してもカード枠から右にはみ出さず安全に折り返される検証用テキスト';
    const html = renderToStaticMarkup(
      <ClaimsMatrixPerspectiveView
        viewModel={{
          selfClaims: [
            {
              claimId: 'CLM-LONG',
              side: 'self-claim',
              title: longTitle,
              statement: 'https://example.com/' + 'longpathsegment'.repeat(8),
              admissionStatus: 'pending',
              backingRefs: [],
              opposingClaimIds: [],
              hasObjectiveBacking: false,
              actorIds: [],
            },
          ],
          opponentClaims: [],
          neutralClaims: [],
          contradictionPairs: [],
          unbackedClaimIds: ['CLM-LONG'],
          disputedCount: 0,
          totalClaimCount: 1,
        }}
        claimSideOptions={CLAIM_SIDE_CATALOG}
        admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
        onEditClaim={vi.fn()}
        onAddClaim={vi.fn()}
        onChangeAdmissionStatus={vi.fn()}
        onOpenBackingRef={vi.fn()}
        onLinkBackingToClaim={vi.fn()}
        onAddContradictionEdge={vi.fn()}
      />,
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('overflow-hidden');
    expect(html).toContain('overscroll-contain');
    expect(html).toContain('[overflow-wrap:anywhere]');
    expect(html).not.toContain('rounded-full');
  });
});
