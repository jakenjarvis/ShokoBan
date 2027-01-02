/**
 * 純粋 UI 部品 U-05: MultiEdgeSvgLayer
 * 参照IF定義書: docs/interfaces/U05-multi-edge-svg-layer.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { UiSvgClippedText } from '../primitives';
import type { MultiEdgeSvgLayerProps } from './multiEdgeSvgLayer.contract';

export function MultiEdgeSvgLayer({
  widthPx,
  heightPx,
  edges,
  themeTokens,
  selectedEdgeId,
  highlightedEdgeIds,
  dimmedEdgeIds,
  onSelectEdge,
  onDoubleClickEdge,
}: MultiEdgeSvgLayerProps): React.ReactElement {
  return (
    <svg
      width={widthPx}
      height={heightPx}
      viewBox={`0 0 ${widthPx} ${heightPx}`}
      className="pointer-events-none absolute inset-0 overflow-visible"
      aria-label="関係線レイヤー"
    >
      <defs>
        <marker
          id="edge-arrow-end"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill={themeTokens.edgeDefaultStroke} />
        </marker>
        <marker
          id="edge-arrow-end-selected"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill={themeTokens.edgeSelectedStroke} />
        </marker>
        <marker
          id="edge-arrow-start"
          viewBox="0 0 10 10"
          refX="1"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M 10 1 L 0 5 L 10 9 z" fill={themeTokens.edgeDefaultStroke} />
        </marker>
      </defs>

      {edges.map((edge) => {
        const isSelected = edge.edgeId === selectedEdgeId;
        const isHighlighted = highlightedEdgeIds?.has(edge.edgeId) ?? false;
        const isDimmed = dimmedEdgeIds?.has(edge.edgeId) ?? false;
        const stroke = isSelected
          ? themeTokens.edgeSelectedStroke
          : isHighlighted
            ? themeTokens.edgeSelectedStroke
            : themeTokens.edgeDefaultStroke;
        const endMarker = edge.hasEndArrow
          ? isSelected
            ? 'url(#edge-arrow-end-selected)'
            : 'url(#edge-arrow-end)'
          : undefined;
        const startMarker = edge.hasStartArrow ? 'url(#edge-arrow-start)' : undefined;

        return (
          // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML <button>
          <g
            key={edge.edgeId}
            role="button"
            tabIndex={0}
            aria-label={
              edge.displayLabel === edge.fullLabel
                ? edge.fullLabel
                : `${edge.displayLabel} ${edge.fullLabel}`
            }
            opacity={isDimmed ? 0.25 : 1}
            className="pointer-events-auto cursor-pointer"
            onClick={(event) => {
              event.stopPropagation();
              onSelectEdge(edge.edgeId);
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              onDoubleClickEdge(edge.edgeId);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onSelectEdge(edge.edgeId);
              }
            }}
          >
            <title>{edge.fullLabel}</title>
            <path
              d={edge.svgPathD}
              fill="none"
              stroke="transparent"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d={edge.svgPathD}
              fill="none"
              stroke={stroke}
              strokeWidth={isSelected ? 2.5 : 1.75}
              markerEnd={endMarker}
              markerStart={startMarker}
            />
            <g transform={`translate(${edge.labelPoint.x}, ${edge.labelPoint.y})`}>
              <rect
                x={-edge.labelWidthPx / 2}
                y={-edge.labelHeightPx / 2}
                width={edge.labelWidthPx}
                height={edge.labelHeightPx}
                rx={4}
                fill={themeTokens.edgeLabelBackground}
                stroke={isSelected ? themeTokens.edgeSelectedStroke : themeTokens.edgeLabelBorder}
                strokeWidth={1}
              />
              <UiSvgClippedText
                text={edge.displayLabel}
                fullTooltipText={edge.fullLabel}
                x={0}
                y={4}
                maxWidthPx={Math.max(24, edge.labelWidthPx - 8)}
                clipHeightPx={edge.labelHeightPx}
                fontSizePx={11}
                textAnchor="middle"
                fill={themeTokens.edgeLabelText}
                clipIdPrefix={`edge-${edge.edgeId}`}
              />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
