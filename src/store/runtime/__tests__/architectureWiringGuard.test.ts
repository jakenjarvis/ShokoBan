/**
 * Wave 8 Phase 5 (Red) テスト: REQ-086 3抽象層実稼働接続 ＆ 旧二重構造完全廃止 構造ガード
 * 参照文書: docs/ARCHITECTURE_LAYERS.md §2
 * テスト設計: docs/test-designs/wave8-live-architecture-wiring.md (ARCH-C01..C02, ARCH-F01..F02)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

const RETIRED_LEGACY_MODULES: readonly string[] = [
  'domain/canvasDiff',
  'domain/cryptoPrimitives',
  'domain/egovAndGuide',
  'domain/evidenceIntegrity',
  'domain/factGraph',
  'domain/financialLedger',
  'domain/keyHierarchy',
  'domain/multiChatDiff',
  'domain/outputFormatting',
  'domain/pseudonymEngine',
  'domain/routerAndSync',
  'domain/timelineDuration',
  'domain/unifiedId',
  'adapters/firebaseAdapter',
  'adapters/egovAiExportAdapter',
  'adapters/cloudStorageAdapter',
  'adapters/cryptoClient',
];

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('REQ-086: 3抽象層実稼働接続 ＆ 旧二重構造完全廃止ガード', () => {
  describe('[Confirmation] 構造不変条件の充足', () => {
    it('[Confirmation] ARCH-C01: src/domain/ と src/adapters/ 直下に contracts.ts 以外の旧実装ファイルが 0 件である', () => {
      // Arrange
      const domainTopLevel = fs
        .readdirSync(path.join(ROOT, 'src/domain'), { withFileTypes: true })
        .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name) && e.name !== 'contracts.ts')
        .map((e) => `src/domain/${e.name}`);

      const adaptersTopLevel = fs
        .readdirSync(path.join(ROOT, 'src/adapters'), { withFileTypes: true })
        .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name) && e.name !== 'contracts.ts')
        .map((e) => `src/adapters/${e.name}`);

      // Assert
      expect(domainTopLevel).toEqual([]);
      expect(adaptersTopLevel).toEqual([]);
    });

    it('[Confirmation] ARCH-C02: src/store/vaultStore.tsx は 500 行未満で VaultOrchestratorRuntime と 7 ドメインスライスをライブ接続している', () => {
      // Arrange
      const storePath = path.join(ROOT, 'src/store/vaultStore.tsx');
      const content = fs.readFileSync(storePath, 'utf8');
      const lineCount = content.split('\n').length;
      const slicesDir = path.join(ROOT, 'src/store/slices');
      const sliceFiles = fs.existsSync(slicesDir)
        ? fs.readdirSync(slicesDir).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts'))
        : [];

      // Assert
      expect(lineCount).toBeLessThan(500);
      expect(content).toContain('createVaultOrchestratorRuntime');
      expect(sliceFiles.length).toBeGreaterThanOrEqual(7);
    });
  });

  describe('[Falsification] レガシー残存インポートおよび静的アーキテクチャガード破壊検知', () => {
    it('[Falsification #11] ARCH-F01: 非テストの全 src/ ファイルに廃止対象 17 モジュールへの import が 0 件である', () => {
      // Arrange
      const nonTestFiles = walkSourceFiles(path.join(ROOT, 'src')).filter(
        (f) => !f.replaceAll('\\', '/').includes('/__tests__/'),
      );
      const pattern = new RegExp(
        `from\\s+['"][^'"]*(?:${RETIRED_LEGACY_MODULES.join('|')})(?:\\.ts)?['"]`,
        'g',
      );
      const offending: string[] = [];

      // Act
      for (const file of nonTestFiles) {
        const text = fs.readFileSync(file, 'utf8');
        for (const match of text.matchAll(pattern)) {
          offending.push(`${path.relative(ROOT, file)}: ${match[0]}`);
        }
      }

      // Assert
      expect(offending).toEqual([]);
    });

    it('[Falsification #2/#10] ARCH-F02: scripts/check-architecture.mjs が Wave 8 構造ガードを含め違反 0 件で終了する', () => {
      // Arrange
      const scriptText = fs.readFileSync(path.join(ROOT, 'scripts/check-architecture.mjs'), 'utf8');

      // Act
      const output = execFileSync(
        process.execPath,
        [path.join(ROOT, 'scripts/check-architecture.mjs')],
        {
          cwd: ROOT,
          encoding: 'utf8',
        },
      );

      // Assert
      expect(scriptText).toContain('vaultStore.tsx');
      expect(scriptText).toContain('createVaultOrchestratorRuntime');
      expect(output).toContain('0 violations');
    });
  });
});
