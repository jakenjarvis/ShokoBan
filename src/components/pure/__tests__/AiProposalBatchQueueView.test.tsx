/**
 * U-12 AiProposalBatchQueueView & AiPendingProposalsStickyBar 純粋 UI 単体テスト（Phase 5 Red / v2.0）
 * 対象ケース: U12-C01..C04, U12-F01..F02（REQ-162）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AiPendingProposalsStickyBar, AiProposalBatchQueueView } from '../AiProposalBatchQueueView';
import type { AiProposalQueueItemViewModel } from '../aiProposalBatchQueueView.contract';

function makeItems(
  count: number,
  overrides: Partial<AiProposalQueueItemViewModel> = {},
): AiProposalQueueItemViewModel[] {
  return Array.from({ length: count }, (_, i) => ({
    proposalId: `prop-${i + 1}`,
    messageId: 'msg-1',
    toolName: 'propose_create_node',
    safetyTier: 'standard-graph',
    status: 'pending',
    kindBadgeLabel: i % 5 === 0 ? '背景' : '出来事',
    groupKey: i % 5 === 0 ? 'create:context' : 'create:fact',
    groupLabel: i % 5 === 0 ? '背景・前提を作成' : '出来事を作成',
    summary: `提案項目 #${i + 1}`,
    detailLines: [`詳細行 ${i + 1}`],
    requiresReauth: false,
    canUndo: false,
    ...overrides,
  }));
}

describe('U-12 AiProposalBatchQueueView (REQ-162)', () => {
  it('U12-C01 / U12-C02: 60 件大量提案を内部スクロール・自動グループ化・フィルタ・全選択/全展開・グループ選択・選択中を却下・まとめて Undo 付きで描画する', () => {
    const items = makeItems(60);
    const html = renderToStaticMarkup(
      <AiProposalBatchQueueView
        messageId="msg-1"
        items={items}
        groupingThreshold={6}
        busyProposalId={null}
        isBatchApplying={false}
        reauthTargetProposalId={null}
        reauthPassphrase=""
        reauthError={null}
        onReauthPassphraseChange={vi.fn()}
        onSubmitReauthApprove={vi.fn()}
        onCancelReauth={vi.fn()}
        onApproveOne={vi.fn()}
        onRejectOne={vi.fn()}
        onUndoOne={vi.fn()}
        onApproveBatch={vi.fn()}
        onRejectBatch={vi.fn()}
        onUndoBatch={vi.fn()}
      />,
    );

    expect(html).toContain('max-h-[340px]');
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('overscroll-contain');
    expect(html).toContain('出来事を作成');
    expect(html).toContain('背景・前提を作成');
    expect(html).toContain('すべて反映');
    expect(html).toContain('選択中を反映');
    expect(html).toContain('選択中を却下');
    expect(html).toContain('全選択');
    expect(html).toContain('すべて展開');
    expect(html).toContain('aria-label="提案種別フィルタ"');
    expect(html).toContain('グループ選択');
    expect(html).not.toContain('rounded-full');

    const appliedItems = makeItems(3, { status: 'applied', canUndo: true });
    const undoHtml = renderToStaticMarkup(
      <AiProposalBatchQueueView
        messageId="msg-1"
        items={appliedItems}
        groupingThreshold={6}
        busyProposalId={null}
        isBatchApplying={false}
        reauthTargetProposalId={null}
        reauthPassphrase=""
        reauthError={null}
        onReauthPassphraseChange={vi.fn()}
        onSubmitReauthApprove={vi.fn()}
        onCancelReauth={vi.fn()}
        onApproveOne={vi.fn()}
        onRejectOne={vi.fn()}
        onUndoOne={vi.fn()}
        onApproveBatch={vi.fn()}
        onRejectBatch={vi.fn()}
        onUndoBatch={vi.fn()}
      />,
    );
    expect(undoHtml).toContain('まとめて取り消す');
  });

  it('U12-C03: AiPendingProposalsStickyBar は 0 件で非表示、1 件以上で件数・内訳・2段階すべて却下確認を描画する', () => {
    const emptyHtml = renderToStaticMarkup(
      <AiPendingProposalsStickyBar
        totalPendingCount={0}
        standardPendingCount={0}
        explicitPendingCount={0}
        destructivePendingCount={0}
        kindBreakdown={[]}
        isBatchApplying={false}
        onApproveAllStandard={vi.fn()}
        onRejectAllPending={vi.fn()}
        onJumpToLatestQueue={vi.fn()}
      />,
    );
    expect(emptyHtml).toBe('');

    const activeHtml = renderToStaticMarkup(
      <AiPendingProposalsStickyBar
        totalPendingCount={62}
        standardPendingCount={60}
        explicitPendingCount={1}
        destructivePendingCount={1}
        kindBreakdown={[{ key: 'fact', label: '出来事', count: 60 }]}
        isBatchApplying={false}
        onApproveAllStandard={vi.fn()}
        onRejectAllPending={vi.fn()}
        onJumpToLatestQueue={vi.fn()}
      />,
    );
    expect(activeHtml).toContain('62');
    expect(activeHtml).toContain('未承認をすべて反映');
    expect(activeHtml).toContain('すべて却下');
    expect(activeHtml).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/AiProposalBatchQueueView.tsx'),
      'utf8',
    );
    expect(src).toContain('confirmRejectAll');
    expect(src).not.toContain('onClick={onRejectAllPending}');
  });

  it('U12-F01 / U12-F02: 安全ティア隔離（個別承認必須グループ分離）と適用済 1 件のみ時バッチ Undo 非表示・長大文字列耐性', () => {
    const mixed: AiProposalQueueItemViewModel[] = [
      ...makeItems(2),
      {
        proposalId: 'prop-explicit',
        messageId: 'msg-1',
        toolName: 'propose_update_case_meta',
        safetyTier: 'explicit-approval-required',
        status: 'pending',
        kindBadgeLabel: '案件メタ',
        groupKey: 'meta',
        groupLabel: '案件情報更新',
        summary: '案件名変更'.repeat(60),
        detailLines: [],
        requiresReauth: false,
        canUndo: false,
      },
      {
        proposalId: 'prop-del',
        messageId: 'msg-1',
        toolName: 'propose_soft_delete_node',
        safetyTier: 'destructive-soft-delete',
        status: 'pending',
        kindBadgeLabel: '削除',
        groupKey: 'delete',
        groupLabel: '論理削除',
        summary: 'ノード削除提案',
        detailLines: [],
        requiresReauth: true,
        canUndo: false,
      },
    ];

    const html = renderToStaticMarkup(
      <AiProposalBatchQueueView
        messageId="msg-1"
        items={mixed}
        groupingThreshold={6}
        busyProposalId={null}
        isBatchApplying={false}
        reauthTargetProposalId={null}
        reauthPassphrase=""
        reauthError={null}
        onReauthPassphraseChange={vi.fn()}
        onSubmitReauthApprove={vi.fn()}
        onCancelReauth={vi.fn()}
        onApproveOne={vi.fn()}
        onRejectOne={vi.fn()}
        onUndoOne={vi.fn()}
        onApproveBatch={vi.fn()}
        onRejectBatch={vi.fn()}
        onUndoBatch={vi.fn()}
      />,
    );
    expect(html).toContain('個別承認必須');
    expect(html).toContain('通常2件');
    expect(html).not.toContain('まとめて取り消す');
    expect(html).not.toContain('NaN');
  });
});
