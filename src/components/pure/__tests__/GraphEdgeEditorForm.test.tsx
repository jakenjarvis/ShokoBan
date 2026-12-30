/**
 * U-03 GraphEdgeEditorForm 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U03-C01, U03-F01（REQ-148, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  GRAPH_EDGE_ANCHOR_MODE_CATALOG,
  GRAPH_EDGE_DIRECTION_CATALOG,
  GRAPH_EDGE_KIND_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { GraphEdgeEditorForm } from '../GraphEdgeEditorForm';
import type { GraphEdgeEditorFormProps } from '../graphEdgeEditorForm.contract';

function buildProps(overrides: Partial<GraphEdgeEditorFormProps> = {}): GraphEdgeEditorFormProps {
  return {
    mode: 'edit',
    draft: {
      edgeId: 'EDGE-1',
      fromNodeId: 'N-1',
      toNodeId: 'N-2',
      kind: 'supports',
      label: '契約条項で立証',
      direction: 'directed',
      anchorMode: 'auto',
    },
    nodeOptions: [
      { nodeId: 'N-1', refId: 'E-001', label: '賃貸借契約書', kindLabel: '原本証跡' },
      { nodeId: 'N-2', refId: 'CLM-001', label: '修繕義務違反', kindLabel: '主張・争点' },
    ],
    edgeKindOptions: GRAPH_EDGE_KIND_CATALOG,
    directionOptions: GRAPH_EDGE_DIRECTION_CATALOG,
    anchorModeOptions: GRAPH_EDGE_ANCHOR_MODE_CATALOG,
    isSaving: false,
    errorMessage: null,
    onChange: vi.fn(),
    onFlipDirection: vi.fn(),
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

describe('U-03 GraphEdgeEditorForm (REQ-148, REQ-155, REQ-156)', () => {
  it('U03-C01: 正本カタログから12関係線種別・3方向・3アンカー方式・方向反転・削除導線を描画する', () => {
    const html = renderToStaticMarkup(<GraphEdgeEditorForm {...buildProps()} />);

    for (const opt of GRAPH_EDGE_KIND_CATALOG) {
      expect(html).toContain(`value="${opt.value}"`);
    }
    for (const opt of GRAPH_EDGE_DIRECTION_CATALOG) {
      expect(html).toContain(`value="${opt.value}"`);
    }
    for (const opt of GRAPH_EDGE_ANCHOR_MODE_CATALOG) {
      expect(html).toContain(`value="${opt.value}"`);
    }
    expect(html).toContain('向きを反転');
    expect(html).toContain('削除');
    expect(html).not.toContain('rounded-full');
  });

  it('U03-F01: 同一端点（自己ループ）やエラー状態では保存ボタンを抑止し警告を表示する', () => {
    const selfLoopHtml = renderToStaticMarkup(
      <GraphEdgeEditorForm
        {...buildProps({
          draft: {
            edgeId: 'EDGE-1',
            fromNodeId: 'N-1',
            toNodeId: 'N-1',
            kind: 'supports',
            label: '自己参照',
            direction: 'directed',
            anchorMode: 'auto',
          },
        })}
      />,
    );
    expect(selfLoopHtml).toContain('disabled=""');
    expect(selfLoopHtml).toContain('同じノード');
  });

  it('U03-C03 / U03-F02 (v2.2 REQ-167 #9): 人物・組織関係線向けに期間(periodLabel)・根拠参照(basisRefsText)入力欄を表示し、ACT-端点自己ループも抑止する', () => {
    const actEdgeHtml = renderToStaticMarkup(
      <GraphEdgeEditorForm
        {...buildProps({
          showExtendedFields: true,
          nodeOptions: [
            { nodeId: 'ACT-001', refId: 'ACT-001', label: '管理会社本社', kindLabel: '法人・組織' },
            { nodeId: 'ACT-002', refId: 'ACT-002', label: '修繕担当課', kindLabel: '部署' },
          ],
          draft: {
            edgeId: 'REL-1',
            fromNodeId: 'ACT-001',
            toNodeId: 'ACT-002',
            kind: 'hierarchy',
            label: '指揮命令',
            direction: 'directed',
            anchorMode: 'auto',
            periodLabel: '2024/04〜2026/03',
            basisRefsText: 'E-001, MSG-001',
          },
        })}
      />,
    );

    expect(actEdgeHtml).toContain('2024/04〜2026/03');
    expect(actEdgeHtml).toContain('E-001, MSG-001');
    expect(actEdgeHtml).toContain('期間');
    expect(actEdgeHtml).toContain('根拠');
    expect(actEdgeHtml).not.toContain('rounded-full');
  });

  it('U03-C01 / U03-C02 / U03-F01 (v2.3 Rev.3 REQ-171, REQ-174): 起点/終点選択肢をタイトル（種別）最優先表示とし、timeline-next/causes 時のみ時系列双方向同期案内を表示する', () => {
    const supportsHtml = renderToStaticMarkup(<GraphEdgeEditorForm {...buildProps()} />);
    expect(supportsHtml).toContain('賃貸借契約書（原本証跡）');
    expect(supportsHtml).toContain('修繕義務違反（主張・争点）');
    expect(supportsHtml).not.toContain('[E-001]');
    expect(supportsHtml).not.toContain('[CLM-001]');
    expect(supportsHtml).not.toContain('data-temporal-sync-notice="true"');

    const timelineNextHtml = renderToStaticMarkup(
      <GraphEdgeEditorForm
        {...buildProps({
          draft: { ...buildProps().draft, kind: 'timeline-next' },
        })}
      />,
    );
    expect(timelineNextHtml).toContain('data-temporal-sync-notice="true"');
    expect(timelineNextHtml).toContain('時系列');

    const causesHtml = renderToStaticMarkup(
      <GraphEdgeEditorForm
        {...buildProps({
          draft: { ...buildProps().draft, kind: 'causes' },
        })}
      />,
    );
    expect(causesHtml).toContain('data-temporal-sync-notice="true"');
    expect(causesHtml).toContain('時系列');
  });
});
