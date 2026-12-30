/**
 * Phase 5 (Red) テスト: UI-C07, UI-C08, UI-F01 — v1.7 UI不変条件・安全Markdown・仮名コピー・.shokoban-vault・完全コピー注意書き
 * SSOT: docs/SPECIFICATION.md REQ-129〜136 / docs/TEST_DESIGN.md §31.2
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('UI-C07 / UI-C08 / UI-F01: v1.7 UI・セキュリティ・安全Markdown不変条件 (REQ-129〜136)', () => {
  it('[Confirmation] UI-C07: ヘッダー/サイドバー層制御・自動ロック専用メニュー・製品概要2表示・AI待機文言簡潔化＆リアルタイム通知＆既存ログ維持・安全Markdown切替＆コピー', () => {
    // 1. REQ-129 & REQ-131: AppShell layer z-index + auto-lock dedicated menu right next to reauth
    const shell = readSrc('src/components/AppShell.tsx');
    expect(shell).toContain('WORKSPACE_LAYER_Z_INDEX.foregroundSidebar');
    expect(shell).toContain('WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav');
    expect(shell).toContain('data-header-menu-id={spec.id}');
    expect(shell).toContain("spec.id === 'auto-lock'");
    expect(shell).toContain('listAutoLockPresets');
    expect(shell).toContain('describeSecurityTimerRoles');

    // 2. REQ-130: LandingPage differentiates standalone vs embedded-guide-document via D-33
    const landing = readSrc('src/components/LandingPage.tsx');
    expect(landing).toContain('resolveOverviewPresentationMode');
    expect(landing).toContain('embedded-guide-document');

    // 3. REQ-134 & REQ-136: AiConsultantPanel waiting text, live tool activity, kept <details> log, SafeMarkdownContent, Preview/Source toggle, masked clipboard copy
    const aiPanel = readSrc('src/components/AiConsultantPanel.tsx');
    expect(aiPanel).toContain('応答を生成中...');
    expect(aiPanel).not.toContain('AI が事案・操作ヘルプ・e-Gov 法令を確認して応答を生成中...');
    expect(aiPanel).toContain('ツール実行ログ');
    expect(aiPanel).toContain('<details');
    expect(aiPanel).toContain('liveToolActivities');
    expect(aiPanel).toContain('SafeMarkdownContent');
    expect(aiPanel).toMatch(/プレビュー/);
    expect(aiPanel).toMatch(/ソース/);
    expect(aiPanel).toContain('safeCopyToClipboard');

    // 4. REQ-136: AiConsultantLogViewer also uses SafeMarkdownContent + Preview/Source toggle + masked copy
    const aiLog = readSrc('src/components/AiConsultantLogViewer.tsx');
    expect(aiLog).toContain('SafeMarkdownContent');
    expect(aiLog).toMatch(/プレビュー/);
    expect(aiLog).toMatch(/ソース/);
    expect(aiLog).toContain('safeCopyToClipboard');

    // 5. REQ-136: SafeMarkdownContent exists and renders via D-36 pure AST without dangerouslySetInnerHTML
    const safeMd = readSrc('src/components/ui/SafeMarkdownContent.tsx');
    expect(safeMd).toContain('safeMarkdownDocumentEngine');
    expect(safeMd).toContain('noopener noreferrer');
    expect(safeMd).not.toContain('dangerouslySetInnerHTML');
  });

  it('[Confirmation] UI-C08: ワークスペース完全コピー注意書きモーダル・.shokoban-vault バイナリ入出力・無日付ノード接続非消失 (REQ-132, 133, 135)', () => {
    // 1. REQ-133: WorkspaceDeepCopyModal prominent storage-growth warning + options
    const deepCopyModal = readSrc('src/components/WorkspaceDeepCopyModal.tsx');
    expect(deepCopyModal).toContain('planWorkspaceDeepCopy');
    expect(deepCopyModal).toContain('storageGrowthWarning');
    expect(deepCopyModal).toContain('includeTrash');
    expect(deepCopyModal).toContain('includeAiChatHistory');

    // 2. REQ-132: LibrarySettingsGuideView uses .shokoban-vault (zero legacy .shokoban-vault.json) + deep copy trigger
    const settings = readSrc('src/components/LibrarySettingsGuideView.tsx');
    expect(settings).toContain('.shokoban-vault');
    expect(settings).not.toContain('.shokoban-vault.json');
    expect(settings).toContain('WorkspaceDeepCopyModal');

    // 3. REQ-135: NodeGraphView displays inline relative undated nodes & inferredRangeLabel
    const graphView = readSrc('src/components/NodeGraphView.tsx');
    expect(graphView).toContain('inferredRangeLabel');
    expect(graphView).toContain('isRelativeUndatedSlot');
  });

  it('[Falsification #11] UI-F01: 新規・変更全UIファイルで dangerouslySetInnerHTML / window.alert / window.confirm / window.open / 内部管理ID が 0 件であり、AIコピーが maskText 経由である', () => {
    const targetFiles = [
      'src/components/ui/SafeMarkdownContent.tsx',
      'src/components/WorkspaceDeepCopyModal.tsx',
      'src/components/AppShell.tsx',
      'src/components/LandingPage.tsx',
      'src/components/AiConsultantPanel.tsx',
      'src/components/AiConsultantLogViewer.tsx',
      'src/components/LibrarySettingsGuideView.tsx',
      'src/components/NodeGraphView.tsx',
    ];
    for (const rel of targetFiles) {
      const src = readSrc(rel);
      expect(src, `${rel} must not use dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(src, `${rel} must not use window.alert`).not.toContain('window.alert');
      expect(src, `${rel} must not use window.confirm`).not.toContain('window.confirm');
      expect(src, `${rel} must not use window.open`).not.toContain('window.open');
      expect(src, `${rel} must not expose REQ-NNN`).not.toMatch(/REQ-\d{3}/);
    }

    // Clipboard copy in both AI components must pass text through maskText for live pseudonym protection
    const aiPanel = readSrc('src/components/AiConsultantPanel.tsx');
    const aiLog = readSrc('src/components/AiConsultantLogViewer.tsx');
    expect(aiPanel).toMatch(/safeCopyToClipboard\(\s*maskText\(/);
    expect(aiLog).toMatch(/safeCopyToClipboard\(\s*maskText\(/);
  });

  it('[Confirmation] UI-C09(Phase9差戻回帰): AppShell のワークスペース完全コピー2導線（サイドバー＆ヘッダー）・再認証側対比説明・ヘッダー⇄サイドバー相互排他 (REQ-129, 131, 133)', () => {
    const shell = readSrc('src/components/AppShell.tsx');

    // NG-1 (REQ-133): AppShell mounts WorkspaceDeepCopyModal wired to deepCopyCaseWorkspace,
    // with entry triggers in BOTH left sidebar workspace switcher AND header workspace dropdown.
    expect(shell).toContain("import { WorkspaceDeepCopyModal } from './WorkspaceDeepCopyModal';");
    expect(shell).toContain('<WorkspaceDeepCopyModal');
    expect(shell).toContain('deepCopyCaseWorkspace');
    expect(shell).toContain('data-workspace-deepcopy-trigger="sidebar"');
    expect(shell).toContain('data-workspace-deepcopy-trigger="header"');

    // NG-2 (REQ-131): Re-auth popover explicitly explains the contrast with Auto-Lock (Zeroize) timer
    const reauthSectionStart = shell.lastIndexOf("spec.id === 'reauth'");
    const autoLockSectionStart = shell.indexOf("spec.id === 'auto-lock'", reauthSectionStart);
    expect(reauthSectionStart).toBeGreaterThan(-1);
    expect(autoLockSectionStart).toBeGreaterThan(reauthSectionStart);
    const reauthPopoverCode = shell.slice(reauthSectionStart, autoLockSectionStart);
    expect(reauthPopoverCode).toContain('SECURITY_TIMER_ROLES.autoLockTitle');
    expect(reauthPopoverCode).toContain('SECURITY_TIMER_ROLES.reauthDifferenceNote');

    // NG-3 (REQ-129): Mutual exclusion between header menus and left sidebar workspace switcher
    const toggleFnStart = shell.indexOf('const handleHeaderMenuOpenChange');
    const toggleFnEnd = shell.indexOf('const renderSidebarInner', toggleFnStart);
    expect(toggleFnStart).toBeGreaterThan(-1);
    const toggleFnCode = shell.slice(toggleFnStart, toggleFnEnd);
    expect(toggleFnCode).toContain('setWorkspaceMenuOpen(false)');

    const sidebarSwitcherStart = shell.indexOf('ariaLabel="ワークスペースを切り替え・管理"');
    const sidebarSwitcherEnd = shell.indexOf('className="justify-between', sidebarSwitcherStart);
    expect(sidebarSwitcherStart).toBeGreaterThan(-1);
    const sidebarSwitcherCode = shell.slice(sidebarSwitcherStart, sidebarSwitcherEnd);
    expect(sidebarSwitcherCode).toContain('setOpenHeaderMenuId(null)');
    expect(sidebarSwitcherCode).toContain('setDisplayMenuOpen(false)');
  });
});
