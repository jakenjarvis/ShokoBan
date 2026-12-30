/**
 * U-05 MultiEdgeSvgLayer 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U05-C01, U05-F01（REQ-148, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createWorkspaceFlowAndWindowPolicy } from '../../../domain/config/workspaceFlowAndWindowPolicy';
import type { RoutedGraphEdgeGeometry } from '../../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { MultiEdgeSvgLayer } from '../MultiEdgeSvgLayer';

const SAMPLE_EDGES: readonly RoutedGraphEdgeGeometry[] = [
  {
    edgeId: 'EDGE-1',
    fromId: 'N-1',
    toId: 'N-2',
    kind: 'supports',
    label: '非常に長い関係線ラベルで二十文字を超えているテスト文字列です',
    displayLabel: '非常に長い関係線ラベルで二十文字を超え…',
    fullLabel: '非常に長い関係線ラベルで二十文字を超えているテスト文字列です',
    direction: 'directed',
    resolvedAnchorMode: 'border-port',
    isCurvedFanOut: false,
    startPoint: { x: 240, y: 120 },
    endPoint: { x: 460, y: 120 },
    controlPoint: { x: 350, y: 120 },
    svgPathD: 'M 240 120 Q 350 120 460 120',
    labelPoint: { x: 350, y: 120 },
    labelWidthPx: 200,
    labelHeightPx: 22,
    parallelIndex: 0,
    parallelTotal: 2,
    hasStartArrow: false,
    hasEndArrow: true,
  },
  {
    edgeId: 'EDGE-2',
    fromId: 'N-2',
    toId: 'N-1',
    kind: 'contradicts',
    label: '反論関係',
    displayLabel: '反論関係',
    fullLabel: '反論関係',
    direction: 'bidirectional',
    resolvedAnchorMode: 'border-port',
    isCurvedFanOut: true,
    startPoint: { x: 460, y: 142 },
    endPoint: { x: 240, y: 142 },
    controlPoint: { x: 350, y: 164 },
    svgPathD: 'M 460 142 Q 350 164 240 142',
    labelPoint: { x: 350, y: 153 },
    labelWidthPx: 80,
    labelHeightPx: 22,
    parallelIndex: 1,
    parallelTotal: 2,
    hasStartArrow: true,
    hasEndArrow: true,
  },
];

describe('U-05 MultiEdgeSvgLayer (REQ-148, REQ-155)', () => {
  const policy = createWorkspaceFlowAndWindowPolicy();

  it('U05-C01: 複数平行/双方向エッジ・矢印マーカー・14pxヒットパス・全文<title>ツールチップを描画する', () => {
    const tokens = policy.resolveCanvasSvgThemeTokens(false);
    const html = renderToStaticMarkup(
      <MultiEdgeSvgLayer
        widthPx={1200}
        heightPx={800}
        edges={SAMPLE_EDGES}
        themeTokens={tokens}
        selectedEdgeId="EDGE-1"
        onSelectEdge={vi.fn()}
        onDoubleClickEdge={vi.fn()}
      />,
    );

    expect(html).toContain('<marker');
    expect(html).toContain('stroke-width="14"');
    expect(html).toContain('marker-end=');
    expect(html).toContain('marker-start=');
    expect(html).toContain(
      '<title>非常に長い関係線ラベルで二十文字を超えているテスト文字列です</title>',
    );
    expect(html).toContain(tokens.edgeLabelBackground);
    expect(html).toContain(tokens.edgeLabelText);
  });

  it('U05-F01: ダークモード時はダーク用テーマトークンへ切替わり固定ライト色ハードコードを持たない', () => {
    const darkTokens = policy.resolveCanvasSvgThemeTokens(true);
    const lightTokens = policy.resolveCanvasSvgThemeTokens(false);
    expect(darkTokens.edgeLabelBackground).not.toBe(lightTokens.edgeLabelBackground);

    const darkHtml = renderToStaticMarkup(
      <MultiEdgeSvgLayer
        widthPx={1200}
        heightPx={800}
        edges={SAMPLE_EDGES}
        themeTokens={darkTokens}
        selectedEdgeId={null}
        onSelectEdge={vi.fn()}
        onDoubleClickEdge={vi.fn()}
      />,
    );

    expect(darkHtml).toContain(darkTokens.edgeLabelBackground);
    expect(darkHtml).toContain(darkTokens.edgeLabelText);
  });
});
