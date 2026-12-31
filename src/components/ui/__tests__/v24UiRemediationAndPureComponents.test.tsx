/**
 * Phase 5 (Red) 統合・4層UX/UI・横断機械スキャンテスト:
 * v2.4 既存 UI 不具合修復・操作性最適化・共通純粋 UI 部品（U-15 / U-16 / U-06 / U-07 / U-02 / U-04 / U-09）
 *
 * 対象ケース:
 * - Confirmation: V24-C01〜V24-C09（AC-01〜AC-14）
 * - Black-Box Falsification: V24-F01〜V24-F07
 * - Phase 4C 層2（全対象 17 親コンテナ全数配線）: UXL2-01〜UXL2-17
 * - Phase 4C 層3（全 6 UX ジャーニー）: UXL3-01〜UXL3-06
 * - Phase 4C 層4（横断 UI ルール機械スキャン 8 規則）: UXL4-01〜UXL4-08
 * 参照設計書: docs/test-designs/v24-ui-remediation-and-pure-components.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CaseRecord } from '../../../store/contracts';
import { BacklinkInspectorPanel } from '../../BacklinkInspectorPanel';
import { LandingPage } from '../../LandingPage';

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

function collectComponentFiles(dirRel: string): string[] {
  const root = path.join(REPO_ROOT, dirRel);
  const out: string[] = [];
  const walk = (cur: string) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.name === '__tests__') continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        out.push(path.relative(REPO_ROOT, full));
      }
    }
  };
  walk(root);
  return out;
}

describe('v2.4 UI 不具合修復・操作性最適化・共通純粋 UI 部品 統合＆4層UX/UI検証 (REQ-175〜180)', () => {
  // --------------------------------------------------------------------------
  // P0 不具合 5 件根治 & TimelinePersonOrgView 重複レガシー UI 撤廃
  // --------------------------------------------------------------------------
  it('[Confirmation / Falsification / UXL2-05 / UXL3-01] V24-C01 / V24-C02 / V24-F01 (AC-01, AC-02, AC-03, AC-08 / GAP-01, GAP-04, GAP-06): TimelinePersonOrgView が未配置全9種編集 payload・U-07 必須5 Props・未マップ時編集フォールバック・重複レガシー一覧撤廃・固有機能100%維持を満たす', () => {
    const src = read('src/components/TimelinePersonOrgView.tsx');

    // GAP-01: 未配置トレイ全9種別で正規 payload: { editingEntityKind, editingEntityRefId } を渡して entity-full-editor を開くこと
    expect(src).toContain('editingEntityKind');
    expect(src).toContain('editingEntityRefId');
    // payload なしの旧壊れ呼び出しが残っていないこと
    expect(src).not.toMatch(
      /kind:\s*['"]entity-full-editor['"],\s*\n?\s*title:[^\n]*,\s*\n?\s*originRefId:[^}]*\}\)/,
    );

    // GAP-04: U-07 必須5 Props の完全結線
    expect(src).toContain('selectedNodeId=');
    expect(src).toContain('onSelectItem=');
    expect(src).toContain('temporalAnchorOptions=');
    expect(src).toContain('onAddDeadline=');
    expect(src).toContain('onSetTemporalExpression=');

    // GAP-04: onOpenActivityItem が未マップ/onJumpToGraph不在時に無反応にせず編集窓起動へフォールバックすること
    expect(src).toMatch(/openEntityEditorForRef|editingEntityRefId/);

    // GAP-06: 時系列タブ下部の重複レガシー統合タイムライン一覧フィードを撤廃し、固有機能（法的期限専用管理・人物ドシエ/口座メモ・組織図4形式出力）を維持
    expect(src).not.toContain('data-legacy-unified-timeline-feed="true"');
    expect(src).not.toContain('統合タイムライン（全イベント一覧）');
    expect(src).toContain('deadlines');
    expect(src).toContain('bankAccountMemo');
    expect(src).toContain('ActorRelationPerspectiveView');
    expect(src).toContain('org-relation-record');

    // GAP-12 / GAP-13: U-15 統一 & 旧「6粒度」コピー撤廃
    expect(src).toContain('HumanFirstEntityTitle');
    expect(src).not.toMatch(/6\s*粒度/);
  });

  it('[Confirmation / Falsification / UXL2-15 / UXL3-04 / UXL4-06] V24-C03 / V24-F02 (AC-04, AC-10, AC-12 / GAP-03, GAP-09, GAP-12): BacklinkInspectorPanel が CTX- 収集（論理削除除外）・U-15 タイトル最優先・44px タッチ領域を満たす', () => {
    const src = read('src/components/BacklinkInspectorPanel.tsx');

    // GAP-03: activeCase.contexts（CTX-）の収集と softDeleted 除外
    expect(src).toContain('activeCase.contexts');
    expect(src).toMatch(/contexts[\s\S]{0,200}softDeleted/);
    // GAP-09: 36px 禁止・44px 準拠
    expect(src).not.toMatch(/min-h-\[36px\]|min-w-\[36px\]/);
    expect(src).toContain('min-h-[44px]');
    expect(src).toContain('min-w-[44px]');
    // GAP-12: U-15 タイトル最優先委譲
    expect(src).toContain('HumanFirstEntityTitle');
  });

  it('[Confirmation / Falsification / UXL2-17 / UXL4-02] V24-C04 / V24-F03 (AC-05 / GAP-05): ModelessWindowContext および全コンポーネントに旧タブ ID "ai-pseudo" が 0 件となり現行ビュー ID "cross-pseudonyms" へ遷移する', () => {
    const ctxSrc = read('src/components/modeless/ModelessWindowContext.tsx');
    expect(ctxSrc).not.toContain('ai-pseudo');
    expect(ctxSrc).toContain('cross-pseudonyms');

    const files = collectComponentFiles('src/components');
    for (const rel of files) {
      const content = read(rel);
      expect(content, rel).not.toMatch(/['"]ai-pseudo['"]/);
    }
  });

  // --------------------------------------------------------------------------
  // 関係マップ U-06 ドッキング/フロート統合・44px・U-07/U-09/U-15 結線
  // --------------------------------------------------------------------------
  it('[Confirmation / Falsification / UXL2-03 / UXL3-02 / UXL3-05 / UXL4-03] V24-C05 / V24-F05 (AC-06, AC-07, AC-13 / GAP-02, GAP-08, GAP-12, GAP-14): NodeGraphView が独自8種別ハードコードを全廃して U-06 をドッキング/フロート単一正本化し、44px・U-07 必須5 Props・U-15 を完全結線する', () => {
    const src = read('src/components/NodeGraphView.tsx');

    // GAP-02: ハードコード 8 種別配列の全廃と U-06 popover 単一正本結線
    expect(src).not.toContain('FILTER_NODE_KIND_OPTIONS');
    expect(src).toContain('<CanvasDualFilterBar');
    expect(src).toContain('layoutMode="popover"');

    // GAP-08: ドッキングバー・コマンドバー内の極小 h-7/h-8 ボタン撤廃（44px 基準）
    expect(src).not.toMatch(/data-docked-command-bar[^>]*\bh-[78]\b/);

    // REQ-175: U-07 必須5 Props の完全結線
    expect(src).toContain('selectedNodeId=');
    expect(src).toContain('onSelectItem=');
    expect(src).toContain('temporalAnchorOptions=');
    expect(src).toContain('onAddDeadline=');
    expect(src).toContain('onSetTemporalExpression=');

    // GAP-12: U-15 適用
    expect(src).toContain('HumanFirstEntityTitle');
  });

  // --------------------------------------------------------------------------
  // U-16 全 8 クイック登録フォーム CRUD 対称化（ModelessWindowForms）
  // --------------------------------------------------------------------------
  it('[Confirmation / Falsification / UXL2-16 / UXL3-03] V24-C06 / V24-F04 (AC-09, AC-10 / GAP-07, GAP-12): ModelessWindowForms の全 8 時系列対象クイック登録フォームが U-16 (UnifiedTemporalExpressionPicker) と U-15 を統合し、保存時検証ガードと temporalExpression 永続化を結線する', () => {
    const src = read('src/components/modeless/ModelessWindowForms.tsx');

    expect(src).toContain('UnifiedTemporalExpressionPicker');
    expect(src).toContain('evaluateTemporalExpressionPickerValidation');
    expect(src).toContain('HumanFirstEntityTitle');

    // 全 8 クイック登録フォームすべてで UnifiedTemporalExpressionPicker が利用されていること（>= 8 箇所）
    const pickerUsages = (src.match(/<UnifiedTemporalExpressionPicker\b/g) ?? []).length;
    expect(pickerUsages).toBeGreaterThanOrEqual(8);

    const requiredQuickForms = [
      'EventQuickRecordForm',
      'ContextQuickRecordForm',
      'DeadlineQuickRecordForm',
      'ClaimEditorForm',
      'EvidenceQuickIngestForm',
      'DocQuickCreateForm',
      'AgreementQuickRegisterForm',
      'TransactionQuickRecordForm',
    ] as const;
    for (const formName of requiredQuickForms) {
      expect(src, formName).toContain(formName);
    }
    // 論理削除レコードをアンカー候補から除外していること
    expect(src).toMatch(/!e\.softDeleted|softDeleted/);
    // 時系列表現の永続化（updateEntityTemporalExpression 等）が配線されていること
    expect(src).toContain('updateEntityTemporalExpression');
  });

  // --------------------------------------------------------------------------
  // App.tsx / AppShell.tsx / LandingPage.tsx（GAP-10, GAP-11, GAP-12, GAP-13）
  // --------------------------------------------------------------------------
  it('[Confirmation / Falsification / UXL2-01 / UXL2-02 / UXL2-11 / UXL3-06 / UXL4-05] V24-C07 / V24-F06 (AC-10, AC-12 / GAP-10, GAP-11): 解錠後 LandingPage のダークモード同期・AppShell 未使用死蔵 Props 撤廃・Cmd+K の U-15 化を満たす', () => {
    const appSrc = read('src/App.tsx');
    const shellSrc = read('src/components/AppShell.tsx');
    const landingSrc = read('src/components/LandingPage.tsx');

    // GAP-10: App.tsx の解錠後 LandingPage へ darkMode と onToggleDarkMode を結線
    const landingTags = appSrc.match(/<LandingPage[\s\S]*?\/>/g) ?? [];
    expect(landingTags.length).toBeGreaterThanOrEqual(2);
    for (const tag of landingTags) {
      expect(tag).toContain('darkMode=');
      expect(tag).toContain('onToggleDarkMode=');
    }
    expect(landingSrc).toContain('darkMode');

    // GAP-11: AppShell / App の未使用死蔵 Props 0 件
    expect(shellSrc).not.toMatch(/_onOpenHelp|_onSendToAiConsultant|_onOpenAiConsultant/);
    expect(appSrc).not.toMatch(/_onOpenHelp|_onSendToAiConsultant|_onOpenAiConsultant/);

    // GAP-12: Cmd+K 検索結果へ U-15 適用
    expect(shellSrc).toContain('HumanFirstEntityTitle');
  });

  // --------------------------------------------------------------------------
  // 全専用画面 8 種（UXL2-04, 06〜10, 12〜14）の U-15 化 & 旧コピー一掃
  // --------------------------------------------------------------------------
  it('[Confirmation / UXL2-04 / UXL2-06〜10 / UXL2-12〜14] V24-C08 (AC-10, AC-11 / GAP-12, GAP-13): 全対象専用画面が U-15 を適用し、ガイド/ヘルプ/AI画面の旧コピーを最新正本へ統一している', () => {
    const u15TargetViews = [
      'src/components/EvidenceWorkspaceView.tsx',
      'src/components/PaymentsLedgerView.tsx',
      'src/components/OutputAndShareView.tsx',
      'src/components/CrossScopeManagementHub.tsx',
      'src/components/LibrarySettingsGuideView.tsx',
      'src/components/ShareGuestViewer.tsx',
    ] as const;

    for (const rel of u15TargetViews) {
      const content = read(rel);
      expect(content, rel).toContain('HumanFirstEntityTitle');
    }

    const aiLaw = read('src/components/AiAndLawView.tsx');
    const guide = read('src/components/BuiltInUserGuide.tsx');
    const help = read('src/components/HelpPage.tsx');
    expect(aiLaw).not.toMatch(/7\s*大気づき/);
    expect(guide).not.toMatch(/全\s*10\s*種|7\s*大気づき/);
    expect(help).not.toMatch(/全\s*10\s*種|6\s*粒度|7\s*大気づき/);
  });

  // --------------------------------------------------------------------------
  // Phase 4C 層 4：横断 UI ルール機械スキャン（UXL4-01〜UXL4-08）＆仮名ガード
  // --------------------------------------------------------------------------
  it('[Falsification / UXL4-01 / UXL4-04 / UXL4-07 / UXL4-08] V24-C09 / V24-F07 (AC-11, AC-14): src/components/** 全体で旧コピー 0 件・純粋部品規約違反 0 件・人間向け太字青字 ID 強調残存 0 件・ライブ仮名マスク維持を検証する', () => {
    const files = collectComponentFiles('src/components');

    // UXL4-01: 全 UI ファイルで旧コピー 0 件
    for (const rel of files) {
      const content = read(rel);
      expect(content, `旧コピー残存: ${rel}`).not.toMatch(/全\s*10\s*種|6\s*粒度|7\s*大気づき/);
    }

    // UXL4-04 & UXL4-07: 新設・拡張純粋部品（U-15 / U-16 / U-06）の純粋性・ゼロピル・トークン規約
    const pureTargets = [
      'src/components/pure/HumanFirstEntityTitle.tsx',
      'src/components/pure/UnifiedTemporalExpressionPicker.tsx',
      'src/components/pure/CanvasDualFilterBar.tsx',
    ] as const;
    for (const rel of pureTargets) {
      const content = read(rel);
      expect(content, rel).not.toMatch(/rounded-full|#[0-9a-fA-F]{3,8}|rgba\(/);
      expect(content, rel).not.toMatch(
        /window\.|document\.|Date\.now\b|new Date\(\)|useVault|useModeless/,
      );
    }

    // V24-C09: 主要コンテナでライブ仮名マスク（maskText）がアンカー・タイトル・逆引きへ適用されていること
    for (const rel of [
      'src/components/NodeGraphView.tsx',
      'src/components/TimelinePersonOrgView.tsx',
      'src/components/BacklinkInspectorPanel.tsx',
      'src/components/modeless/ModelessWindowForms.tsx',
    ]) {
      expect(read(rel), rel).toContain('maskText');
    }
  });

  // --------------------------------------------------------------------------
  // Phase 7: White-Box Falsification（WB-04〜WB-08: 実装精読ベース敵対的テスト）
  // --------------------------------------------------------------------------
  it('[Phase 7 White-Box WB-04] BacklinkInspectorPanel が実行時に有効な CTX- を U-15＋maskText＋44px で描画し、softDeleted な CTX- を完全に除外する', () => {
    const fakeCase = {
      id: 'case_wb',
      title: 'テスト事案',
      createdAtIso: '2025-01-01T00:00:00.000Z',
      updatedAtIso: '2025-01-01T00:00:00.000Z',
      evidences: [
        {
          id: 'E-001',
          title: '契約書原本',
          fileName: 'contract.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
          recordedAtIso: '2025-01-01T00:00:00.000Z',
          category: 'contract',
          recipe: { redactions: [], highlights: [] },
        },
      ],
      documents: [],
      messages: [],
      agreements: [],
      transactions: [],
      timelineEvents: [],
      contexts: [
        {
          id: 'CTX-001',
          title: '山田太郎との入居前合意の背景',
          description: '説明',
          category: 'background',
          involvedActorIds: [],
          evidenceIds: ['E-001'],
          createdAtIso: '2025-01-01T00:00:00.000Z',
          updatedAtIso: '2025-01-01T00:00:00.000Z',
        },
        {
          id: 'CTX-DEL',
          title: '削除済みの背景事情',
          description: '表示されてはならない',
          category: 'background',
          involvedActorIds: [],
          evidenceIds: ['E-001'],
          createdAtIso: '2025-01-01T00:00:00.000Z',
          updatedAtIso: '2025-01-01T00:00:00.000Z',
          softDeleted: true,
        },
      ],
      claims: [],
      actors: [],
      lawRefs: [],
      deadlines: [],
      graphNodes: [],
      graphEdges: [],
      pseudonymRules: [],
    } as unknown as CaseRecord;

    const html = renderToStaticMarkup(
      <BacklinkInspectorPanel
        activeCase={fakeCase}
        targetEntityId="E-001"
        maskText={(text) => text.replace(/山田太郎/g, '相手方A')}
        onJumpToEntity={vi.fn()}
      />,
    );

    expect(html).toContain('相手方Aとの入居前合意の背景');
    expect(html).not.toContain('山田太郎');
    expect(html).not.toContain('CTX-DEL');
    expect(html).not.toContain('削除済みの背景事情');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[44px]');
  });

  it('[Phase 7 White-Box WB-05] LandingPage が解錠後埋め込みモードでも darkMode / onToggleDarkMode を正しく描画・反映する', () => {
    const htmlDark = renderToStaticMarkup(
      <LandingPage
        hasExistingVault={true}
        isUnlocked={true}
        embeddedInUnifiedShell={true}
        darkMode={true}
        fontSize="md"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onStartApp={vi.fn()}
        onRestoreBackup={vi.fn()}
        onOpenHelp={vi.fn()}
        onOpenGuestShare={vi.fn()}
      />,
    );
    expect(htmlDark).toContain('data-overview-presentation="embedded-guide-document"');
    expect(htmlDark).toContain('ライト表示');

    const htmlLight = renderToStaticMarkup(
      <LandingPage
        hasExistingVault={true}
        isUnlocked={true}
        embeddedInUnifiedShell={true}
        darkMode={false}
        fontSize="md"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onStartApp={vi.fn()}
        onRestoreBackup={vi.fn()}
        onOpenHelp={vi.fn()}
        onOpenGuestShare={vi.fn()}
      />,
    );
    expect(htmlLight).toContain('ダーク表示');
  });

  it('[Phase 7 White-Box WB-06] ModelessWindowForms の全 8 時系列クイック登録フォームすべてに submit 検証ガードと button disabled ガードが 8 箇所ずつ対称配線されている', () => {
    const src = read('src/components/modeless/ModelessWindowForms.tsx');
    const submitGuards = (src.match(/if\s*\(\s*!temporalValidation\.isValid\s*\)/g) ?? []).length;
    const buttonGuards = (
      src.match(/disabled=\{submitting\s*\|\|\s*!temporalValidation\.isValid\}/g) ?? []
    ).length;
    expect(submitGuards).toBeGreaterThanOrEqual(8);
    expect(buttonGuards).toBeGreaterThanOrEqual(8);
    expect(src).toContain('TEMPORAL_EXPRESSION_KIND_CATALOG');
    expect(src).toContain('TEMPORAL_BOUND_KIND_CATALOG');
  });

  it('[Phase 7 White-Box WB-07] TimelinePersonOrgView の resolveEntityKindFromRefId が全 11 統一 ID プレフィックス（特に E- vs EVT- 衝突なし）を完全網羅している', () => {
    const src = read('src/components/TimelinePersonOrgView.tsx');
    const requiredPrefixes = [
      'EVT-',
      'CTX-',
      'CLM-',
      'E-',
      'DOC-',
      'MSG-',
      'AGR-',
      'TX-',
      'DDL-',
      'ACT-',
      'LAW-',
    ] as const;
    for (const prefix of requiredPrefixes) {
      expect(src, prefix).toContain(`refId.startsWith('${prefix}')`);
    }
  });

  it('[Phase 7 White-Box WB-08] NodeGraphView に旧 dockedSearch 状態やハードコード 8 種別が 0 件であり、U-06 を popover 単一正本として描画している', () => {
    const src = read('src/components/NodeGraphView.tsx');
    expect(src).not.toContain('setDockedSearchOpen');
    expect(src).not.toContain('FILTER_NODE_KIND_OPTIONS');
    expect(src).toContain('layoutMode="popover"');
  });
});
