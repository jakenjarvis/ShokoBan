/**
 * Phase 5 (Red) テスト: UI-C05 v1.6 UI不変条件（キャンバス収納メニュー非重複・5秒フェードテーマ切替・
 * 左寄せ5項目説明付メニュー・ガイドフラット化・未作成独立TOP・金庫作成初期パラメータ設定）
 * SSOT: docs/SPECIFICATION.md REQ-113, 115, 118, 119, 122, 127 / docs/TEST_DESIGN.md §30.3 (UI-C05)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('UI-C05: v1.6 レイアウト・ヘッダー・テーマ遷移・独立TOP・ガイドフラット化不変条件', () => {
  it('[Confirmation] REQ-113a: NodeGraphView のキャンバス上部収納メニュー2種は同一座標重複せず flex-col 縦積みコンテナ内で独立配置される', () => {
    const source = readSrc('src/components/NodeGraphView.tsx');
    expect(source).toContain('data-canvas-hud-stack="true"');
    expect(source).toMatch(
      /data-canvas-hud-stack="true"[^>]*flex-col|flex-col[^>]*data-canvas-hud-stack="true"/,
    );
  });

  it('[Confirmation] REQ-113b: src/index.css が 4800ms（約5秒）双方向テーマ遷移クラスと prefers-reduced-motion: reduce 短縮フォールバックを定義する', () => {
    const css = readSrc('src/index.css');
    expect(css).toContain('theme-transitioning');
    expect(css).toMatch(/4800ms|4\.8s/);
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('[Confirmation] REQ-115 / REQ-131: AppShell ヘッダーが左寄せ6項目説明付メニュー（auto-lock含む）・中央検索・右寄せAI/設定の3ゾーン構成を採用し、クリック即時発動を排除する', () => {
    const shell = readSrc('src/components/AppShell.tsx');
    expect(shell).toContain('listGlobalHeaderLeftMenus');
    expect(shell).toContain('data-header-zone="left"');
    expect(shell).toContain('data-header-zone="center"');
    expect(shell).toContain('data-header-zone="right"');
    expect(shell).toContain('data-header-menu-id={spec.id}');
    expect(shell).toContain("spec.id === 'lock'");
    expect(shell).toContain("spec.id === 'name-display'");
    expect(shell).toContain("spec.id === 'reauth'");
    expect(shell).toContain("spec.id === 'auto-lock'");
  });

  it('[Confirmation] REQ-118 / REQ-119: App.tsx が resolveShellPresentationMode で未解錠時の独立TOP/ヘルプ/金庫ゲートを分離し、HelpPage が単一セクション直接表示へフラット化されている', () => {
    const app = readSrc('src/App.tsx');
    expect(app).toContain('resolveShellPresentationMode');
    expect(app).toContain('standalone-landing');
    expect(app).toContain('CrossScopeManagementHub');

    const help = readSrc('src/components/HelpPage.tsx');
    expect(help).toContain('activeSection');
    expect(help).not.toContain('内蔵ユーザーガイド');
  });

  it('[Confirmation] REQ-127: VaultGateScreen の金庫作成画面が初期運用モード・自動ロック時間・Argon2id パラメータ設定UIを備える', () => {
    const gate = readSrc('src/components/VaultGateScreen.tsx');
    expect(gate).toContain('autoLockMinutes');
    expect(gate).toContain('argon2');
  });
});
