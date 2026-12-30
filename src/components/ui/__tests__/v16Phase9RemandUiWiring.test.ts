/**
 * Phase 5 (Red) 回帰テスト: Phase 9 検収差戻し UI 結線 7 件（NG-1〜NG-7）
 * SSOT: docs/SPECIFICATION.md REQ-112, 114, 116, 119, 121, 123, 125, 126, 127, 128
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('Phase 9 検収差戻し回帰テスト (NG-1〜NG-7): UI 横断結線ガード', () => {
  it('[Falsification] NG-1 (REQ-116/121): OutputAndShareView の対面相談プレゼン画面で仮名→実名切替が再認証なしに直接 setLivePseudonymMode(!livePseudonymMode) を呼ばず、evaluateProtectedActionReauth + verifyMasterPassphrase を経由する', () => {
    const out = readSrc('src/components/OutputAndShareView.tsx');
    expect(out).not.toContain('onClick={() => setLivePseudonymMode(!livePseudonymMode)}');
    expect(out).toContain("evaluateProtectedActionReauth('reveal-real-names')");
    expect(out).toContain('verifyMasterPassphrase');
  });

  it('[Confirmation] NG-2 (REQ-126): EvidenceWorkspaceView に黒塗り根拠法令・矢印・テキスト注釈の入力/表示が配線され、OutputAndShareView の toD08Recipe ＆ PDF ラスタライズへ伝達される', () => {
    const ev = readSrc('src/components/EvidenceWorkspaceView.tsx');
    expect(ev).toContain('legalBasis');
    expect(ev).toContain('arrows');
    expect(ev).toContain('annotations');
    expect(ev).toContain('handleAddArrow');
    expect(ev).toContain('handleAddAnnotation');

    const out = readSrc('src/components/OutputAndShareView.tsx');
    expect(out).toContain('legalBasis');
    expect(out).toContain('arrows:');
    expect(out).toContain('annotations:');
  });

  it('[Confirmation] NG-3 (REQ-127): OutputAndShareView の被告答弁書・認否一覧ドラフト出力が D-23 buildDefendantAnswerDraft と実主張(activeCase.claims)へ接続され、旧固定（要記入）タイムライン流用を廃止する', () => {
    const out = readSrc('src/components/OutputAndShareView.tsx');
    const startIdx = out.indexOf('const handleDownloadDefendantAnswerDraft');
    const endIdx = out.indexOf('const handleFormatCertifiedMail');
    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);
    const fnBody = out.slice(startIdx, endIdx);
    expect(fnBody).toContain('buildDefendantAnswerDraft');
    expect(fnBody).toContain('activeCase.claims');
    expect(fnBody).not.toContain('| （要記入） |');
  });

  it('[Confirmation] NG-4 (REQ-128/112): TimelinePersonOrgView が人物口座メモ(bankAccountMemo)および拡充後の人物区分・法的期限カテゴリ(unset/other含む)に対応する', () => {
    const tl = readSrc('src/components/TimelinePersonOrgView.tsx');
    expect(tl).toContain('bankAccountMemo');
    expect(tl).toContain("'unset'");
    expect(tl).toContain("'public-agency'");
    expect(tl).toContain("'professional'");
    expect(tl).toContain("'account-anonymous'");
    expect(tl).toContain("'exclusion-period'");
    expect(tl).toContain("'contract-cancellation'");
    expect(tl).toContain("'payment-due'");
  });

  it('[Confirmation] NG-5 (REQ-125): 全10種逆引きパネル(BacklinkInspectorPanel)がノード画面に加え、証跡・時系列・精算・法令の各詳細画面すべてに配置されている', () => {
    for (const viewFile of [
      'src/components/NodeGraphView.tsx',
      'src/components/EvidenceWorkspaceView.tsx',
      'src/components/TimelinePersonOrgView.tsx',
      'src/components/PaymentsLedgerView.tsx',
      'src/components/AiAndLawView.tsx',
    ]) {
      const src = readSrc(viewFile);
      expect(src, `${viewFile} should render BacklinkInspectorPanel`).toContain(
        '<BacklinkInspectorPanel',
      );
    }
  });

  it('[Confirmation] NG-6 (REQ-123): AppShell のモバイル下部バー中央「+ 登録」がボトムシート登録ドロワー(data-mobile-quick-drawer)を開閉し複数エンティティを1タップ選択できる', () => {
    const shell = readSrc('src/components/AppShell.tsx');
    expect(shell).toContain('data-mobile-quick-drawer="true"');
    expect(shell).toContain('mobileQuickDrawerOpen');
  });

  it('[Confirmation] NG-7 (REQ-114/119): 独立TOP画面(LandingPage)および未解錠ゲート(VaultGateScreen)にテーマ切替導線があり、useUiFeedbackSlice 経由の緩やかフェード(.theme-transitioning)と連動する', () => {
    const landing = readSrc('src/components/LandingPage.tsx');
    const gate = readSrc('src/components/VaultGateScreen.tsx');
    const feedback = readSrc('src/store/slices/useUiFeedbackSlice.ts');
    expect(landing).toContain('onToggleDarkMode');
    expect(gate).toContain('onToggleDarkMode');
    expect(feedback).toContain('theme-transitioning');
  });
});
