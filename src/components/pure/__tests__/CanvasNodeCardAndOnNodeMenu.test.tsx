/**
 * U-04 CanvasNodeCardAndOnNodeMenu 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U04-C01, U04-F01（REQ-146, REQ-147, REQ-151, REQ-154, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CanvasNodeCardAndOnNodeMenu,
  NodeConnectionsCompactPanel,
  NodeDetailCompactPanel,
  NodeFlagsCompactPanel,
} from '../CanvasNodeCardAndOnNodeMenu';
import type { CanvasNodeCardModel } from '../canvasNodeCardAndOnNodeMenu.contract';

const SAMPLE_NODE: CanvasNodeCardModel = {
  nodeId: 'N-1',
  refId: 'CLM-001',
  kind: 'claim',
  kindLabel: '主張・争点',
  title: '修繕義務の履行遅滞',
  summaryText: '管理会社へ通知したが2週間放置された',
  dateLabel: '2026-01-10',
  x: 120,
  y: 200,
  widthPx: 260,
  isSelected: true,
  isHighlighted: false,
  isDimmed: false,
  isMissingBacking: true,
  involvedActors: [{ actorId: 'ACT-001', displayName: '借主A', roleLabel: '借主' }],
  connectionCount: 3,
  unresolvedFlagCount: 1,
};

describe('U-04 CanvasNodeCardAndOnNodeMenu (REQ-146, REQ-147)', () => {
  it('U04-C01: 案A関係人物タグと3種のノード上アイコン（接続/詳細/フラグ）を視覚分離描画する', () => {
    const html = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={SAMPLE_NODE}
        activeUtilityWindowKinds={['node-connections']}
        onSelectNode={vi.fn()}
        onDoubleClickNode={vi.fn()}
        onLaunchUtilityWindow={vi.fn()}
        onClickActorBadge={vi.fn()}
      />,
    );

    expect(html).toContain('CLM-001');
    expect(html).toContain('修繕義務の履行遅滞');
    expect(html).toContain('借主A');
    expect(html).toContain('3');
    expect(html).toContain('1');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('rounded-full');
  });

  it('U04-F01: 付属コンパクト3パネルが描画でき、0件状態やマスク表示文字列を壊さない', () => {
    const connHtml = renderToStaticMarkup(
      <NodeConnectionsCompactPanel
        nodeId="N-1"
        nodeTitle="借主Aの主張"
        connections={[]}
        onAddEdgeFromNode={vi.fn()}
        onEditEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
        onFocusPeerNode={vi.fn()}
      />,
    );
    expect(connHtml).toContain('接続');

    const detailHtml = renderToStaticMarkup(
      <NodeDetailCompactPanel
        nodeId="N-1"
        refId="CLM-001"
        kindLabel="主張・争点"
        title="仮名Xの主張"
        fullDescription="詳細説明"
        involvedActors={[]}
        backlinks={[]}
        onOpenFullEditor={vi.fn()}
        onSendToAiConsultant={vi.fn()}
        onSoftDeleteNode={vi.fn()}
        onClickActorBadge={vi.fn()}
        onFocusBacklink={vi.fn()}
      />,
    );
    expect(detailHtml).toContain('仮名Xの主張');
    expect(detailHtml).toContain('編集');

    const flagsHtml = renderToStaticMarkup(
      <NodeFlagsCompactPanel
        nodeId="N-1"
        nodeTitle="借主Aの主張"
        flags={[{ id: 'F-1', severity: 'risk', note: '裏付け不足', resolved: false }]}
        onToggleFlagResolved={vi.fn()}
      />,
    );
    expect(flagsHtml).toContain('裏付け不足');
  });

  it('U04-C03 / U04-F02 (v2.2 REQ-167 #1/#2/#4): 未解決AIフラグ件数バッジが解決状態で同期更新され、0件時は未解決件数バッジを抑止する', () => {
    const withUnresolvedHtml = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={{ ...SAMPLE_NODE, unresolvedFlagCount: 2 }}
        activeUtilityWindowKinds={[]}
        onSelectNode={vi.fn()}
        onDoubleClickNode={vi.fn()}
        onLaunchUtilityWindow={vi.fn()}
        onClickActorBadge={vi.fn()}
      />,
    );
    expect(withUnresolvedHtml).toContain('要確認フラグ（未解決 2件）');

    const resolvedAllHtml = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={{ ...SAMPLE_NODE, unresolvedFlagCount: 0 }}
        activeUtilityWindowKinds={[]}
        onSelectNode={vi.fn()}
        onDoubleClickNode={vi.fn()}
        onLaunchUtilityWindow={vi.fn()}
        onClickActorBadge={vi.fn()}
      />,
    );
    expect(resolvedAllHtml).not.toContain('未解決 2件');

    const resolvedFlagsPanel = renderToStaticMarkup(
      <NodeFlagsCompactPanel
        nodeId="N-1"
        nodeTitle="借主Aの主張"
        flags={[
          { id: 'F-1', severity: 'risk', note: '裏付け不足', resolved: true },
          { id: 'F-2', severity: 'warn', note: '日付確認要', resolved: false },
        ]}
        onToggleFlagResolved={vi.fn()}
      />,
    );
    expect(resolvedFlagsPanel).toContain('解決済');
    expect(resolvedFlagsPanel).toContain('未解決');
  });

  it('U04-C01 / U04-C02 / U04-F01 (v2.3 Rev.4 REQ-174): カード・詳細窓・逆引き参照をタイトル最優先・ID控えめとし、backlinks の sourceTitle 優先と空白/未指定フォールバックを保証する', () => {
    const cardHtml = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={SAMPLE_NODE}
        activeUtilityWindowKinds={[]}
        onSelectNode={vi.fn()}
        onDoubleClickNode={vi.fn()}
        onLaunchUtilityWindow={vi.fn()}
        onClickActorBadge={vi.fn()}
      />,
    );
    expect(cardHtml).toContain('修繕義務の履行遅滞');
    expect(cardHtml).not.toContain('[CLM-001]');
    expect(cardHtml).not.toMatch(/font-(?:bold|semibold)[^>]*>CLM-001/);

    const detailHtml = renderToStaticMarkup(
      <NodeDetailCompactPanel
        nodeId="N-1"
        refId="CLM-001"
        kindLabel="主張・争点"
        title="修繕義務の履行遅滞"
        fullDescription="詳細説明"
        involvedActors={[]}
        backlinks={[
          {
            sourceId: 'DOC-001',
            sourceTitle: '内容証明郵便',
            sourceKindLabel: '作成文書',
            relationLabel: '引用',
            targetRef: 'CLM-001',
          },
          {
            sourceId: 'EVT-999',
            sourceTitle: '   ',
            sourceKindLabel: '出来事',
            relationLabel: '関連',
            targetRef: 'CLM-001',
          },
          {
            sourceId: 'E-777',
            sourceKindLabel: '原本証跡',
            relationLabel: '裏付け',
            targetRef: 'CLM-001',
          },
        ]}
        onOpenFullEditor={vi.fn()}
        onSendToAiConsultant={vi.fn()}
        onSoftDeleteNode={vi.fn()}
        onClickActorBadge={vi.fn()}
        onFocusBacklink={vi.fn()}
      />,
    );
    expect(detailHtml).toContain('内容証明郵便');
    expect(detailHtml).not.toContain('[CLM-001]');
    expect(detailHtml).not.toContain('[DOC-001]');
    expect(detailHtml).not.toMatch(/font-(?:bold|semibold)[^>]*>CLM-001/);
    expect(detailHtml).not.toMatch(/font-(?:bold|semibold)[^>]*>DOC-001/);
    // 空白/未指定 sourceTitle 時もクラッシュせず控えめフォールバック
    expect(detailHtml).toContain('EVT-999');
    expect(detailHtml).toContain('E-777');
    expect(detailHtml).not.toContain('rounded-full');
  });

  it('[Confirmation / Falsification / UXL1-06] U04-C01 / U04-F01 (v2.4 Rev.5 REQ-179): カード・詳細窓・逆引き参照の見出しを U-15 (HumanFirstEntityTitle) へ委譲し、XSS や未指定 sourceTitle を安全描画する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx'),
      'utf8',
    );
    expect(src).toContain('HumanFirstEntityTitle');

    const xssDetailHtml = renderToStaticMarkup(
      <NodeDetailCompactPanel
        nodeId="N-XSS"
        refId="CLM-001"
        kindLabel="主張・争点"
        title="<img src=x onerror=alert(1)>危険タイトル"
        fullDescription="詳細"
        involvedActors={[]}
        backlinks={[
          {
            sourceId: 'CTX-001',
            sourceKindLabel: '前提・背景',
            relationLabel: '関連',
            targetRef: 'CLM-001',
          },
        ]}
        onOpenFullEditor={vi.fn()}
        onSendToAiConsultant={vi.fn()}
        onSoftDeleteNode={vi.fn()}
        onClickActorBadge={vi.fn()}
        onFocusBacklink={vi.fn()}
      />,
    );
    expect(xssDetailHtml).toContain('data-human-first-entity-title="true"');
    expect(xssDetailHtml).not.toContain('<img src=x onerror=alert(1)>');
    expect(xssDetailHtml).toContain('CTX-001');
    expect(xssDetailHtml).not.toContain('rounded-full');
  });

  it('[Confirmation / Falsification / UXL1-12] U04-C01 / U04-F01 (v2.5 Rev.6 REQ-181, REQ-187): 60文字超無空白日本語・120文字URLでも UiSurfaceCard 外枠＋U-15 折り返しで破綻せず、生<button>をゼロにして基礎部品へ統一する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx'),
      'utf8',
    );
    expect(src).toContain('UiSurfaceCard');
    expect(src).toContain('UiIconButton');
    expect(src).toContain('UiBadge');
    expect(src).not.toMatch(/<button\b/);

    const longJpTitle =
      '賃貸借契約上の修繕義務違反に基づく損害賠償請求権および敷金返還請求権の相殺主張に関する事実経過整理記録の補足事項一覧';
    const longUrl = `https://example.com/legal-evidence/${'very-long-segment-without-spaces-'.repeat(4)}`;
    const html = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={{
          ...SAMPLE_NODE,
          title: longJpTitle,
          summaryText: longUrl,
        }}
        activeUtilityWindowKinds={[]}
        onSelectNode={vi.fn()}
        onDoubleClickNode={vi.fn()}
        onLaunchUtilityWindow={vi.fn()}
        onClickActorBadge={vi.fn()}
      />,
    );

    expect(html).toContain('overflow-hidden');
    expect(html).toContain('min-w-0');
    expect(html).toContain('[overflow-wrap:anywhere]');
    expect(html).toContain(`title="${longJpTitle}"`);
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('border-l-4');
  });
});
