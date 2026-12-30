/**
 * Phase 5 (Red) テスト: v2.2 REQ-167 全14項目 UI 結線・クリック応答＆用語統一・安全クリップボード検証 (REQ-168)
 * 対象ケース: V22-UI-01〜V22-UI-14, V22-UI-F01〜V22-UI-F06 (docs/TEST_DESIGN.md §37.2.4)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { safeCopyToClipboard } from '../safeClipboard';

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

function collectFiles(dirRel: string): string[] {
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

describe('v2.2 REQ-167 全UI画面14項目 結線・操作レスポンス・用語統一・安全クリップボード検証 (REQ-168)', () => {
  it('[Confirmation] V22-UI-01 (項目1): ノード詳細「相談パネルへ渡す」がAI相談パネル自動展開・既存入力追記・仮名マスク・AI未設定バナー連携を配線する', () => {
    const appShell = read('src/components/AppShell.tsx');
    const aiPanel = read('src/components/AiConsultantPanel.tsx');
    const nodeGraph = read('src/components/NodeGraphView.tsx');

    // AppShell がパネル自動オープン＆追記ハンドラを供給し、NodeGraphView へ接続していること
    expect(appShell).toContain('onSendToAiConsultant');
    expect(nodeGraph).toContain('onSendToAiConsultant');
    // 既存入力がある場合に上書きせず追記する契約（pendingExternalPrompt / append）
    expect(aiPanel).toMatch(/prev\.trim\(\)\s*\?|append|pendingExternalPrompt/);
    // NodeGraphView 側で maskText を適用して渡すこと
    expect(nodeGraph).toMatch(/maskText\(/);
  });

  it('[Confirmation] V22-UI-02 (項目2): ノード接続相手＆D-05逆引き参照が統一未配置ジャンプ原則および遮蔽フィルタ自動解除＋通知を実行する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).toContain('フィルタを解除して対象を表示しました');
    // 配置済ノード・未配置ACT-(人物相関)・その他未配置(entity-full-editor)の統一ジャンプ関数を持つこと
    expect(nodeGraph).toMatch(/jumpToEntityOrNode|handleUnifiedJump/);
  });

  it('[Confirmation] V22-UI-03 (項目3): クイック登録(DDL/AGR/DOC)が実採番IDで台帳登録＋マップ配置＋起点自動接続を対称実行する', () => {
    const storeContracts = read('src/store/contracts.ts');
    const analysisSlice = read('src/store/slices/useAnalysisLedgerSlice.ts');
    const quickForms = read('src/components/modeless/ModelessWindowForms.tsx');

    // addLegalDeadline が Promise<Result<LegalDeadline>> を返却する契約
    expect(storeContracts).toMatch(/addLegalDeadline[\s\S]{0,300}Promise<Result<LegalDeadline>>/);
    expect(analysisSlice).toContain('addLegalDeadline');
    // DDL / AGR / DOC クイックフォームすべてが onCreated で実IDとマップ配置へ接続されること
    expect(quickForms).toContain('DeadlineQuickRecordForm');
    expect(quickForms).toContain('AgreementQuickRegisterForm');
    expect(quickForms).toContain('DocQuickCreateForm');
    expect(quickForms).toMatch(/addLegalDeadline[\s\S]{0,400}res\.ok/);
  });

  it('[Confirmation] V22-UI-04 (項目4): ノードAI検証フラグ解決トグルがストア永続アクション toggleNodeAiFlagResolved 経由で永続化される', () => {
    const storeContracts = read('src/store/contracts.ts');
    const analysisSlice = read('src/store/slices/useAnalysisLedgerSlice.ts');
    const nodeGraph = read('src/components/NodeGraphView.tsx');

    expect(storeContracts).toContain('toggleNodeAiFlagResolved');
    expect(analysisSlice).toContain('toggleNodeAiFlagResolved');
    expect(nodeGraph).toContain('toggleNodeAiFlagResolved');
  });

  it('[Confirmation] V22-UI-05 (項目5): 全8モーダレス作業台＋下部ドロワーAiAndLawViewへonJumpToGraphが配線され、最大化窓からのジャンプ時に当該最大化窓を自動最小化する', () => {
    const modelessBody = read('src/components/modeless/ModelessWindowForms.tsx');
    const nodeGraph = read('src/components/NodeGraphView.tsx');

    // ModelessWindowBody が onJumpToGraph を受け取り各作業台へ供給していること
    expect(modelessBody).toContain('onJumpToGraph');
    const jumpPropsCount = (modelessBody.match(/onJumpToGraph=/g) ?? []).length;
    expect(jumpPropsCount).toBeGreaterThanOrEqual(7);
    // 最大化ウィンドウ自動最小化ロジックが存在すること
    expect(nodeGraph).toMatch(/maximized[\s\S]{0,200}minimized:\s*true|minimizeWindow/);
  });

  it('[Confirmation] V22-UI-06 (項目6): ノード一覧ドロワー逆引き参照が全11種別に対応し統一ジャンプ原則へ結線されている', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    // ノード一覧ドロワーが統一ジャンプ関数を使用していること
    expect(nodeGraph).toMatch(/jumpToEntityOrNode|handleUnifiedJump/);
  });

  it('[Confirmation] V22-UI-07 (項目7): 時系列ビュー（NodeGraphView・TimelinePersonOrgView双方）が未配置9系統の編集・未配置EVT相対順序・includeUnplacedRecords投影を配線する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    const timelineOrg = read('src/components/TimelinePersonOrgView.tsx');

    expect(nodeGraph).toContain('includeUnplacedRecords: true');
    expect(timelineOrg).toContain('includeUnplacedRecords: true');
    // 未配置仮想ID `unplaced:` を refId へ復元して entity-full-editor / 相対順序編集へ繋ぐこと
    expect(nodeGraph).toContain('unplaced:');
    expect(timelineOrg).toContain('unplaced:');
  });

  it('[Confirmation] V22-UI-08 (項目8): 争点認否マトリクスが未配置裏付けオープン・裏付け紐づけ(linkedRefs+supports同期)・選択式対立関係(配置済contradicts/未配置linkedRefs)を配線する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).toContain('onOpenBackingRef');
    expect(nodeGraph).toContain('onLinkBackingToClaim');
    expect(nodeGraph).toContain('onAddContradictionEdge');
    // 裏付け紐づけや未配置対立時の linkedRefs 更新導線が存在すること
    expect(nodeGraph).toContain('linkedRefs');
  });

  it('[Confirmation] V22-UI-09 (項目9): 人物・組織相関図がACT-エッジ完全編集/削除・両画面org-relation-record統一・直接出力(useEffect二重出力廃止)を配線する', () => {
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    const timelineOrg = read('src/components/TimelinePersonOrgView.tsx');
    const modelessBody = read('src/components/modeless/ModelessWindowForms.tsx');

    // 両画面で org-relation-record を使用し、期間/根拠(periodLabel/basisRefs)編集をサポートすること
    expect(nodeGraph).toContain('org-relation-record');
    expect(timelineOrg).toContain('org-relation-record');
    expect(modelessBody).toContain('periodLabel');
    expect(modelessBody).toContain('basisRefs');
    // TimelinePersonOrgView の旧 useEffect による二重出力パターンが存在しないこと
    expect(timelineOrg).not.toContain('pendingExportFormat');
  });

  it('[Confirmation] V22-UI-10 (項目10): AI・法令画面のラベルが「AI解説」「条文AI解説」へ統一され、AI未設定時disabled＋設定導線・失敗時エラー表示を備える', () => {
    const aiLaw = read('src/components/AiAndLawView.tsx');
    expect(aiLaw).toContain('AI解説');
    expect(aiLaw).not.toContain('AI平易解説');
    expect(aiLaw).not.toContain('条文平易解説');
    expect(aiLaw).toContain('hasUsableLlmProfile');
    expect(aiLaw).toContain('onOpenAiSettings');
  });

  it('[Confirmation] V22-UI-11 (項目11): 解錠後トップ「バックアップから復元」が global-sync へ遷移し復元パネル自動スクロール＆ハイライトを実行する', () => {
    const app = read('src/App.tsx');
    const landing = read('src/components/LandingPage.tsx');
    const syncView = read('src/components/LibrarySettingsGuideView.tsx');

    expect(landing).toContain('バックアップから復元');
    expect(app).toMatch(/focusRestorePanel|highlightRestorePanel|restoreFocusToken/);
    expect(syncView).toContain('scrollIntoView');
  });

  it('[Confirmation] V22-UI-12 (項目12): 設定→AI相談ログ「パネルで再開」がAppShellからonOpenAiConsultantへ配線され、!activeCase時はdisabled＋理由表示になる', () => {
    const appShell = read('src/components/AppShell.tsx');
    const settings = read('src/components/LibrarySettingsGuideView.tsx');

    expect(appShell).toContain('onOpenAiConsultant');
    expect(settings).toContain('onOpenAiConsultant');
    expect(settings).toMatch(/disabled=\{!activeCase\}/);
  });

  it('[Confirmation] V22-UI-13 (項目13): 共通マスタ＆CrossScopeManagementHub が !activeCase / 0件時に事案依存ボタンを disabled＋案内表示する', () => {
    const hub = read('src/components/CrossScopeManagementHub.tsx');
    expect(hub).toContain('先に事案を作成・選択してください');
  });

  it('[Confirmation] V22-UI-14 & [Falsification] V22-UI-F06 (項目14): 共通 safeCopyToClipboard ヘルパーが成功/失敗/未定義環境を安全に処理し、全UIの裸 clipboard.writeText 呼び出しを撲滅する', async () => {
    // 1. 成功ケース
    const writeTextOk = vi.fn(async () => undefined);
    const okRes = await safeCopyToClipboard('テスト文字列', {
      clipboard: { writeText: writeTextOk },
    });
    expect(okRes).toEqual({ ok: true });
    expect(writeTextOk).toHaveBeenCalledWith('テスト文字列');

    // 2. 拒否エラーケース（DOMException）
    const writeTextFail = vi.fn(async () => {
      throw new Error('NotAllowedError');
    });
    const failRes = await safeCopyToClipboard('テスト文字列', {
      clipboard: { writeText: writeTextFail },
    });
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.errorMessage.length).toBeGreaterThan(0);
    }

    // 3. clipboard API 未定義環境でも例外送出せず安全失敗を返す
    const unsupportedRes = await safeCopyToClipboard('テスト文字列', {
      clipboard: undefined,
    });
    expect(unsupportedRes.ok).toBe(false);

    // 4. src/components/** 内で safeClipboard.ts 以外の裸 navigator.clipboard.writeText が 0 件であること
    const compFiles = collectFiles('src/components');
    const rawClipboardCallers = compFiles.filter((relPath) => {
      if (relPath === 'src/components/ui/safeClipboard.ts') return false;
      const content = read(relPath);
      return content.includes('navigator.clipboard.writeText');
    });
    expect(rawClipboardCallers).toEqual([]);
  });

  it('[Falsification #1/#11] V22-UI-F01: src/components/** 全体およびヘルプKBに旧表記「AI平易解説」「条文平易解説」の残存が 0 件であること', () => {
    const targets = [
      ...collectFiles('src/components'),
      'src/domain/ai/shokobanHelpKnowledgeBase.ts',
    ];
    const offending = targets.filter((relPath) => {
      const content = read(relPath);
      return content.includes('AI平易解説') || content.includes('条文平易解説');
    });
    expect(offending).toEqual([]);
  });
});
