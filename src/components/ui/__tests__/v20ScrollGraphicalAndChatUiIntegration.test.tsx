/**
 * v2.0 (REQ-157..REQ-162) 全画面スクロール・dvh 統一・グラフィカル U-07/U-08 共有・旧重複撤去・チャット UX 統合ガード（Phase 5 Red）
 * 対象ケース: UI-V20-C01..C05
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

describe('v2.0 UI Integration & Architectural Guards (REQ-157..REQ-162)', () => {
  it('UI-V20-C01: AppShell は h-dvh ＆ min-h-0 を保持し、NodeGraphView は UnifiedInteractiveCanvasViewport を使用する', () => {
    const appShell = read('src/components/AppShell.tsx');
    expect(appShell).toContain('h-dvh');
    expect(appShell).not.toContain('h-screen');

    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).toContain('UnifiedInteractiveCanvasViewport');
    expect(nodeGraph).not.toContain('h-screen');

    const aiPanel = read('src/components/AiConsultantPanel.tsx');
    expect(aiPanel).not.toContain('100vh');

    const logViewer = read('src/components/AiConsultantLogViewer.tsx');
    expect(logViewer).not.toContain('100vh');
  });

  it('UI-V20-C02: TimelinePersonOrgView と NodeGraphView が U-07/U-08 グラフィカル版を共有し旧重複組織図カードを撤去する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    const timelineView = read('src/components/TimelinePersonOrgView.tsx');

    expect(nodeGraph).toContain('computeGraphicalTimelineLayout');
    expect(nodeGraph).toContain('computeGraphicalActorRelationLayout');
    expect(nodeGraph).toContain('TIMELINE_SWIMLANE_GROUP_BY');

    expect(timelineView).toContain('computeGraphicalTimelineLayout');
    expect(timelineView).toContain('computeGraphicalActorRelationLayout');
    expect(timelineView).toContain('TimelinePerspectiveView');
    expect(timelineView).toContain('ActorRelationPerspectiveView');
    expect(timelineView).not.toContain('旧組織図');
    expect(timelineView).not.toContain('org-tree');
  });

  it('UI-V20-C03: 全主要モーダルが max-h-[90dvh] overflow-y-auto overscroll-contain を備える', () => {
    for (const file of [
      'src/components/TrashPermanentDeleteModal.tsx',
      'src/components/WorkspaceDeepCopyModal.tsx',
      'src/components/PwaInstallControl.tsx',
    ]) {
      const src = read(file);
      expect(src, file).toContain('max-h-[90dvh]');
      expect(src, file).toContain('overflow-y-auto');
      expect(src, file).toContain('overscroll-contain');
    }
  });

  it('UI-V20-C04: AiConsultantPanel が U-12/U-13・バッチ Undo・進捗 5 件圧縮・上辺リサイズを統合する', () => {
    const aiPanel = read('src/components/AiConsultantPanel.tsx');
    expect(aiPanel).toContain('AiProposalBatchQueueView');
    expect(aiPanel).toContain('AiPendingProposalsStickyBar');
    expect(aiPanel).toContain('AiComposerSettingsBar');
    expect(aiPanel).toContain('AiComposerResizeHandle');
    expect(aiPanel).toContain('AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT');
    expect(aiPanel).toContain('AI_COMPOSER_HEIGHT_PX');
    expect(aiPanel).toContain('applyAiProposalsBatch');
    expect(aiPanel).toContain('undoAiProposalsBatch');
  });

  it('UI-V20-C05: v18 回帰制約および新規純粋 UI U-12/U-13 の純粋性・ゼロピル規律を守る', () => {
    const aiPanel = read('src/components/AiConsultantPanel.tsx');
    expect(aiPanel).not.toContain('min-h-[36px]');
    expect(aiPanel).not.toContain('min-h-[32px]');

    const appShell = read('src/components/AppShell.tsx');
    expect(appShell).not.toContain('min-h-[36px]');
    expect(appShell).not.toContain('min-h-[34px]');

    for (const pureFile of [
      'src/components/pure/AiProposalBatchQueueView.tsx',
      'src/components/pure/AiComposerSettingsBar.tsx',
    ]) {
      const src = read(pureFile);
      expect(src, pureFile).not.toMatch(/from\s+['"]\.\.\/\.\.\/(store|adapters|orchestrators)/);
      expect(src, pureFile).not.toContain('Date.now(');
      expect(src, pureFile).not.toContain('Math.random(');
      expect(src, pureFile).not.toContain('rounded-full');
      expect(src, pureFile).not.toContain('window.confirm');
      expect(src, pureFile).not.toMatch(/#[0-9a-fA-F]{6}/);
    }
  });

  it('UI-V20-C06: dvh統一・ホイールactiveCase依存・非関係max-w-6xl撤廃・AppShellスクロール・旧重複出力撤去・format連携・動的tempId判定', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).not.toContain('max-h-[70vh]');
    expect(nodeGraph).not.toContain('max-h-[55vh]');
    expect(nodeGraph).not.toContain('max-h-[60vh]');
    expect(nodeGraph).toContain('UnifiedInteractiveCanvasViewport');
    expect(nodeGraph).toContain('viewportTestId="relation-canvas-viewport"');
    expect(read('src/components/pure/UnifiedInteractiveCanvasViewport.tsx')).toMatch(
      /addEventListener\('wheel',\s*handleWheel,\s*\{\s*passive:\s*false\s*\}\)/,
    );
    expect(nodeGraph).not.toContain('max-w-6xl');
    expect(nodeGraph).toMatch(/onExportOrgChart=\{\(format\)/);

    const appShell = read('src/components/AppShell.tsx');
    expect(appShell).toMatch(
      /aria-label="統合サイドバーナビゲーション"[\s\S]{0,120}min-h-0[\s\S]{0,120}overscroll-contain/,
    );
    expect(appShell).toMatch(
      /aria-label="横断検索モーダル"|data-search-modal|max-h-\[90dvh\] overflow-y-auto overscroll-contain/,
    );

    const timelineView = read('src/components/TimelinePersonOrgView.tsx');
    expect(timelineView).not.toContain('onExportOrgChartSvg');
    expect(timelineView).not.toContain('onExportOrgChartPng');
    expect(timelineView).not.toContain('org-legacy-actor-grid');

    const aiPanel = read('src/components/AiConsultantPanel.tsx');
    expect(aiPanel).not.toContain("startsWith('TEMP-')");
    expect(aiPanel).not.toContain('showPlaintextConfirmSheet');
  });
});
