/**
 * v2.1 (REQ-163〜REQ-165) グラフィカル 3 画面 U-14 統合・スクロール構造根治・動的 HUD 安全余白ガード（Phase 5 Red）
 * 対象ケース: UI-V21-C01〜C03, UI-V21-F01〜F02
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('v2.1 Unified Interactive Canvas Viewport & Scroll Integration (REQ-163〜REQ-165)', () => {
  it('UI-V21-C01: NodeGraphView 関係マップが U-14 を fullBleed・background-only・floating-bottom-right で統合する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).toContain('UnifiedInteractiveCanvasViewport');
    expect(nodeGraph).toContain('panSurfaceMode="background-only"');
    expect(nodeGraph).toContain('controlsPlacement="floating-bottom-right"');
    expect(nodeGraph).toContain('fullBleed={true}');
    expect(nodeGraph).toContain('showResetOriginButton={true}');
    expect(nodeGraph).toContain('WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud');
    expect(nodeGraph).toContain('computeDraggedNodePosition');
    expect(nodeGraph).toContain('data-canvas-node="true"');
    expect(nodeGraph).toContain('onBackgroundClick');
  });

  it('UI-V21-C02: v2.5 厳密3層空間シェルで全12シートが最背面フルキャンバスに収まり、AppShell の timeline/graph は max-w-6xl を適用せずフル幅化する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).not.toMatch(/perspective !== 'relation'[\s\S]{0,200}\bpt-24\b/);
    const appShell = read('src/components/AppShell.tsx');
    expect(appShell).toContain('WORKSPACE_LAYER_Z_INDEX.canvasBackLayer');
    expect(appShell).toContain('isFullBleedCanvas');
    const app = read('src/App.tsx');
    expect(app).toContain('TimelinePersonOrgView');
  });

  it('UI-V21-C03: グラフィカル 3 画面すべてが単一共通部品 UnifiedInteractiveCanvasViewport を共有する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    const timeline = read('src/components/pure/TimelinePerspectiveView.tsx');
    const actor = read('src/components/pure/ActorRelationPerspectiveView.tsx');
    const timelineContainer = read('src/components/TimelinePersonOrgView.tsx');

    expect(nodeGraph).toContain('UnifiedInteractiveCanvasViewport');
    expect(timeline).toContain('UnifiedInteractiveCanvasViewport');
    expect(actor).toContain('UnifiedInteractiveCanvasViewport');
    expect(timelineContainer).toContain('TimelinePerspectiveView');
    expect(timelineContainer).toContain('ActorRelationPerspectiveView');
  });

  it('UI-V21-F01: 関係マップの U-14 統合下でも U-11 キャンバス配置モーダレス窓の非干渉ガードが維持される', () => {
    const viewport = read('src/components/pure/UnifiedInteractiveCanvasViewport.tsx');
    expect(viewport).toContain('[data-modeless-window="true"]');
    expect(viewport).toContain('isInsideModelessWindow');

    const modelessHost = read('src/components/modeless/ModelessWindowHost.tsx');
    const frame = read('src/components/pure/UnifiedModelessWindowFrame.tsx');
    expect(modelessHost).toContain('UnifiedModelessWindowFrame');
    expect(frame).toContain('data-modeless-window="true"');
  });

  it('UI-V21-F02: 旧入れ子縦スクロールトラップ・固定 pt-24・非オフセットズーム・禁止API/ハードコードが 0 件', () => {
    const timeline = stripComments(read('src/components/pure/TimelinePerspectiveView.tsx'));
    const actor = stripComments(read('src/components/pure/ActorRelationPerspectiveView.tsx'));
    const viewport = stripComments(
      read('src/components/pure/UnifiedInteractiveCanvasViewport.tsx'),
    );
    const nodeGraph = stripComments(read('src/components/NodeGraphView.tsx'));

    expect(timeline).not.toContain('flex-1 min-h-0 overflow-y-auto overscroll-contain');
    expect(actor).not.toContain('flex-1 min-h-0 overflow-y-auto overscroll-contain');
    expect(actor).not.toContain('lg:grid-cols-[220px_1fr_280px]');
    expect(nodeGraph).not.toMatch(/anchorClientX:\s*event\.clientX\b/);
    expect(nodeGraph).not.toMatch(/anchorClientX:\s*e\.clientX\b/);

    for (const [name, code] of [
      ['U-14', viewport],
      ['U-07', timeline],
      ['U-08', actor],
    ] as const) {
      expect(code, name).not.toMatch(
        /\b(?:window\.|document\.|localStorage|Date\.now\s*\(|Math\.random\s*\()/,
      );
      expect(code, name).not.toMatch(/#[0-9a-fA-F]{6}\b/);
      expect(code, name).not.toMatch(/\bWORKSPACE_LAYER_Z_INDEX\.[A-Za-z0-9_]+\s*[+-]\s*\d+/);
      expect(code, name).not.toMatch(/\b(?:rounded-full|border-l-4)\b/);
      expect(code, name).not.toMatch(
        /\b(?:REQ-\d+|[DOBAU]-\d{2}|Phase\s*\d+|SSOT|Rev\.\d+)\b|本体/,
      );
    }
  });
});
