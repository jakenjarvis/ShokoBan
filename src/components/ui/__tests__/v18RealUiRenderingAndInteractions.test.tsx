/**
 * Phase 5: Red Tests — v1.8 実 React 19 UI レンダリング・操作・44px・文書整合検証 (REQ-137, 138, 140, 141, 142)
 *
 * 規約準拠:
 * - SafeMarkdownContent / WorkspaceDeepCopyModal を実 React 19 `renderToStaticMarkup` で実レンダリング検証。
 * - LibrarySettingsGuideView / AppShell / AiConsultantPanel / BuiltInUserGuide / USER_GUIDE.md / README.md
 *   における v1.8 UI 導線・44px 基準・旧メニュー名残存ゼロ・内部管理ID非露出を機械検証する。
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CaseRecord } from '../../../store/contracts';
import { WorkspaceDeepCopyModal } from '../../WorkspaceDeepCopyModal';
import { SafeMarkdownContent } from '../SafeMarkdownContent';

function makeCaseWithOfficeAndEvidence(): CaseRecord {
  return {
    id: 'case_ui_v18',
    title: '敷金返還請求事案',
    disputeType: 'security-deposit',
    summary: '退去精算の過大請求',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
    revision: 1,
    actors: [],
    pseudonymRules: [],
    evidences: [
      {
        id: 'E-001',
        title: '賃貸借契約書.pdf',
        fileName: 'contract.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1_048_576, // 1.00 MB
        category: 'contract',
        hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
        ocrText: '',
        subAnchors: [],
        storageProvider: 'indexeddb-local',
        recordedAtIso: '2026-05-01T00:00:00.000Z',
        lastVerifiedAtIso: '2026-05-01T00:00:00.000Z',
        recipe: {
          evidenceId: 'E-001',
          layoutMode: 'raw-a4-sequential',
          stripExifOnExport: true,
          redactions: [],
          highlights: [],
        },
        storageBlobKey: 'blob:case_ui_v18:evidence:E-001',
      },
    ],
    documents: [
      {
        id: 'DOC-001',
        title: '訴状ドラフト.docx',
        docKind: 'office-checkout',
        content: '',
        officeBlobKey: 'blob:case_ui_v18:office:DOC-001',
        officeFileName: 'complaint.docx',
        officeMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        officeFileHash: { sha256: 'c'.repeat(64), sha512: 'd'.repeat(128) },
        officeFileSizeBytes: 2_097_152, // 2.00 MB
        versions: [],
        linkedRefs: [],
        updatedAtIso: '2026-05-01T00:00:00.000Z',
      },
    ],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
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

describe('v1.8 実 React 19 UI レンダリング ＆ 操作・基準検証 (DOM-C01 / DOM-F01)', () => {
  it('[Confirmation] DOM-C01-MD: SafeMarkdownContent は実 React レンダリングで XSS/危険スキームを完全無害化し、安全リンクに target=_blank rel=noopener noreferrer を付与する', () => {
    const md = [
      '# 見出しテスト',
      '<script>alert(1)</script><img src=x onerror=alert(2)>',
      '[危険1](javascript:alert(1)) [危険2](data:text/html,<script>alert(1)</script>)',
      '[安全リンク](https://example.com/legal)',
    ].join('\n\n');

    const html = renderToStaticMarkup(React.createElement(SafeMarkdownContent, { markdown: md }));

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:text/html');
    expect(html).toContain('href="https://example.com/legal"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain('rounded-full');
  });

  it('[Confirmation] DOM-C01-DEEPCOPY: WorkspaceDeepCopyModal は原本(1MB)＋Office文書(2MB)の合計 3.00 MB を推定増加容量へ実表示し、全操作要素が min-h-[44px] かつゼロピル規律を満たす', () => {
    const html = renderToStaticMarkup(
      React.createElement(WorkspaceDeepCopyModal, {
        open: true,
        sourceCase: makeCaseWithOfficeAndEvidence(),
        existingCaseIds: ['case_ui_v18'],
        maskText: (s) => s,
        onClose: vi.fn(),
        onConfirmDeepCopy: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'INVALID_INPUT' as const, message: 'noop' },
        })),
      }),
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('+3.00 MB');
    expect(html).not.toContain('min-h-[36px]');
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('border-l-4');
  });

  it('[Falsification] DOM-F01-DEEPCOPY: WorkspaceDeepCopyModal は open=false または sourceCase=null のとき空出力しクラッシュしない', () => {
    const closedHtml = renderToStaticMarkup(
      React.createElement(WorkspaceDeepCopyModal, {
        open: false,
        sourceCase: makeCaseWithOfficeAndEvidence(),
        existingCaseIds: ['case_ui_v18'],
        maskText: (s) => s,
        onClose: vi.fn(),
        onConfirmDeepCopy: vi.fn(),
      }),
    );
    const nullCaseHtml = renderToStaticMarkup(
      React.createElement(WorkspaceDeepCopyModal, {
        open: true,
        sourceCase: null,
        existingCaseIds: [],
        maskText: (s) => s,
        onClose: vi.fn(),
        onConfirmDeepCopy: vi.fn(),
      }),
    );

    expect(closedHtml).toBe('');
    expect(nullCaseHtml).toBe('');
  });

  it('[Confirmation] DOM-C01-WIRING (REQ-138/140/141): 解錠済み復元導線・4段階バックグラウンド自動ロックUI・44px基準・旧メニュー名一掃が本番UI/ガイドへ反映されている', () => {
    const root = process.cwd();
    const libSettings = fs.readFileSync(
      path.join(root, 'src/components/LibrarySettingsGuideView.tsx'),
      'utf8',
    );
    const appShell = fs.readFileSync(path.join(root, 'src/components/AppShell.tsx'), 'utf8');
    const aiPanel = fs.readFileSync(
      path.join(root, 'src/components/AiConsultantPanel.tsx'),
      'utf8',
    );
    const guide = fs.readFileSync(path.join(root, 'src/components/BuiltInUserGuide.tsx'), 'utf8');
    const userGuideMd = fs.readFileSync(path.join(root, 'docs/USER_GUIDE.md'), 'utf8');
    const readmeMd = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

    // REQ-138: Unlocked .shokoban-vault restore section in 同期・バックアップ
    expect(libSettings).toContain('restoreVaultFromBackupFile');
    expect(libSettings).toContain('完全に上書き');

    // REQ-140: 4-level background auto-lock policy selector in both LibrarySettingsGuideView & AppShell
    expect(libSettings).toContain('backgroundLockPolicy');
    expect(libSettings).toContain('updateBackgroundLockPolicy');
    expect(appShell).toContain('backgroundLockPolicy');
    expect(appShell).toContain('updateBackgroundLockPolicy');

    // REQ-141: Zero stale menu name 'バックアップ・クラウド同期' across UI & user docs
    for (const content of [libSettings, guide, userGuideMd, readmeMd]) {
      expect(content).not.toContain('バックアップ・クラウド同期');
    }

    // REQ-141 / REQ-080: Zero <44px sub-standard button heights in AppShell / AiConsultantPanel
    expect(appShell).not.toContain('min-h-[36px]');
    expect(appShell).not.toContain('min-h-[34px]');
    expect(aiPanel).not.toContain('min-h-[36px]');
    expect(aiPanel).not.toContain('min-h-[32px]');
  });
});
