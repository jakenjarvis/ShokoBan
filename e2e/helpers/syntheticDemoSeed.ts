import type { Page } from '@playwright/test';

/**
 * 100% synthetic demo dataset exclusively for automated visual & quality verification.
 * Strictly zero real personal data, real case data, API keys, or secrets.
 */
export const SYNTHETIC_DEMO_DATA = {
  passphrase: 'Synthetic-Demo-Vault-2026!#99',
  caseTitle: '架空・賃貸敷金返還整理サンプル事案（合成デモ）',
  caseSummary: '合成デモデータによる自動画面検証用の模擬事案です。',
  dummyPersonRealName: '架空太郎',
  dummyPersonAlias: '当事者A',
  dummyOrgRealName: '架空商事株式会社',
  dummyOrgAlias: '相手方管理会社B',
  longNoSpaceEventTitle:
    '原状回復費用の負担区分に関する退去立会い時の合意確認および敷金返還請求書面の送付経緯についての詳細記録テスト項目',
  longEventDescription:
    '架空太郎は架空商事株式会社の担当者と退去立会いを実施し、経年劣化部分の費用負担と敷金180,000円の返還期限について書面確認を求めた。',
  secondEventTitle: '敷金返還請求の内容証明送付（合成デモ）',
  secondEventDescription:
    '架空太郎から架空商事株式会社宛てに、敷金180,000円の返還を求める書面を送付した。',
  claimTitle: '通常損耗の原状回復費用は貸主負担である旨の主張',
  claimDetail:
    '国土交通省ガイドラインおよび契約特約の記載に基づき、架空商事株式会社からの過大請求は根拠がない。',
  transactionAmountYen: '180000',
  transactionMemo: '敷金預託金（架空商事株式会社へ振込済・合成デモ）',
  deadlineTitle: '敷金返還回答期限（合成デモ）',
} as const;

export const SYNTHETIC_SENSITIVE_TOKENS: readonly string[] = [
  SYNTHETIC_DEMO_DATA.dummyPersonRealName,
  SYNTHETIC_DEMO_DATA.dummyOrgRealName,
];

/**
 * Create a brand-new encrypted vault in the browser using 100% synthetic passphrase
 * and Argon2id mobile-safe preset (32 MiB) so CI stays fast and deterministic.
 */
export async function createSyntheticVaultViaUi(page: Page): Promise<void> {
  await page.goto('/app', { waitUntil: 'networkidle' });
  await page.waitForSelector('#new-pass', { state: 'visible', timeout: 20_000 });

  await page.fill('#new-pass', SYNTHETIC_DEMO_DATA.passphrase);
  await page.fill('#confirm-pass', SYNTHETIC_DEMO_DATA.passphrase);

  const detailsSummary = page.locator('summary', { hasText: '初期設定' }).first();
  if (await detailsSummary.isVisible()) {
    await detailsSummary.click();
    const argon2Select = page.locator('#init-argon2');
    if (await argon2Select.isVisible()) {
      await argon2Select.selectOption('mobile-safe-32mib');
    }
  }

  const createBtn = page.getByRole('button', { name: '暗号化金庫を作成して始める' });
  await createBtn.click();

  // Wait until unlocked shell header appears (Argon2id KDF may take several seconds in CI)
  await page.waitForSelector('nav[aria-label="統合サイドバーナビゲーション"], header button[aria-label="表示・環境設定を開く"]', {
    state: 'visible',
    timeout: 60_000,
  });

  // Dismiss recovery key modal if present (must check confirmation checkbox before close button enables)
  const recoveryCheckbox = page
    .getByLabel('24語リカバリーキーを安全な場所へ控え終えました')
    .first();
  if (await recoveryCheckbox.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await recoveryCheckbox.check();
    const confirmCloseBtn = page.getByRole('button', { name: '確認して閉じる' }).first();
    await confirmCloseBtn.click();
    await page.waitForTimeout(250);
  }
}

/**
 * Navigate using the unified sidebar (desktop) or mobile drawer.
 */
export async function navigateUnifiedView(page: Page, sidebarLabel: string): Promise<void> {
  const sidebarNav = page.locator('aside nav[aria-label="統合サイドバーナビゲーション"]');
  if (await sidebarNav.isVisible().catch(() => false)) {
    const btn = sidebarNav.getByRole('button', { name: sidebarLabel, exact: false }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(300);
    return;
  }

  const mobileMenuBtn = page.getByRole('button', { name: 'ナビゲーションメニューを開く' });
  if (await mobileMenuBtn.isVisible().catch(() => false)) {
    await mobileMenuBtn.click();
    await page.waitForTimeout(200);
    const drawerBtn = page
      .locator(
        '[data-testid="mobile-sidebar-drawer"] nav[aria-label="統合サイドバーナビゲーション"]',
      )
      .getByRole('button', { name: sidebarLabel, exact: false })
      .first();
    await drawerBtn.click();
    await page.waitForTimeout(300);
  }
}

async function runSeedStep(stepName: string, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`[seed:${stepName}] ${detail}`);
  }
}

/**
 * Populate synthetic demo entities (workspace case, actors, long-title event, claim, transaction, pseudonym rules)
 * strictly via real UI interactions so the app's encryption & state pipelines run end-to-end.
 */
export async function seedSyntheticDemoCaseViaUi(page: Page): Promise<void> {
  const stepTimeout = 8_000;

  // 1. Open create-workspace modal (prefer direct sidebar button to avoid popover backdrop; fallback to header popover with exact: true)
  await runSeedStep('create-case', async () => {
    let modalOpened = false;
    const sidebarCreateBtn = page
      .locator('aside[aria-label="左階層サイドバー"]')
      .getByRole('button', { name: '新規作成', exact: true })
      .first();

    if (await sidebarCreateBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await sidebarCreateBtn.click({ timeout: stepTimeout });
      modalOpened = true;
    } else {
      const workspaceTrigger = page.locator('[data-header-menu-id="workspace"] button').first();
      if (await workspaceTrigger.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await workspaceTrigger.click({ timeout: stepTimeout });
        await page.waitForTimeout(150);
        const popoverCreateBtn = page
          .getByRole('button', { name: '新規作成', exact: true })
          .first();
        if (await popoverCreateBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await popoverCreateBtn.click({ timeout: stepTimeout });
          modalOpened = true;
        } else {
          await page.keyboard.press('Escape');
        }
      }
    }

    if (modalOpened) {
      await page.waitForSelector('#create-workspace-title', {
        state: 'visible',
        timeout: stepTimeout,
      });
      await page.fill('#create-workspace-title', SYNTHETIC_DEMO_DATA.caseTitle, {
        timeout: stepTimeout,
      });
      await page.fill(
        'textarea[aria-label="概要メモ（任意）"]',
        SYNTHETIC_DEMO_DATA.caseSummary,
        { timeout: stepTimeout },
      );
      await page.getByRole('button', { name: '作成する', exact: true }).click({
        timeout: stepTimeout,
      });
      await page.waitForTimeout(400);
    }
  });

  // Ensure we are on NodeGraphView
  await runSeedStep('nav-node-graph', async () => {
    await navigateUnifiedView(page, 'ノードキャンバス');
  });

  // Helper to open the "+ 追加" menu on NodeGraphView and pick an item
  const openAddMenuAndPick = async (itemLabel: string): Promise<boolean> => {
    const addTrigger = page.getByRole('button', { name: 'ノードを追加' }).first();
    if (!(await addTrigger.isVisible({ timeout: 2_000 }).catch(() => false))) return false;
    await addTrigger.click({ timeout: stepTimeout });
    await page.waitForTimeout(150);
    const item = page.getByRole('menuitem', { name: itemLabel }).first();
    if (await item.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await item.click({ timeout: stepTimeout });
      await page.waitForTimeout(200);
      return true;
    }
    const fallbackBtn = page.getByRole('button', { name: itemLabel }).first();
    if (await fallbackBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await fallbackBtn.click({ timeout: stepTimeout });
      await page.waitForTimeout(200);
      return true;
    }
    await page.keyboard.press('Escape');
    return false;
  };

  // 2. Add long-title event containing dummy real names
  await runSeedStep('add-event', async () => {
    if (await openAddMenuAndPick('出来事を記録')) {
      await page
        .locator('input[aria-label="出来事タイトル"]')
        .fill(SYNTHETIC_DEMO_DATA.longNoSpaceEventTitle, { timeout: stepTimeout });
      await page
        .locator('textarea[aria-label="客観的な事実経過"]')
        .fill(SYNTHETIC_DEMO_DATA.longEventDescription, { timeout: stepTimeout });
      await page
        .getByRole('button', { name: '出来事を記録してマップへ配置' })
        .click({ timeout: stepTimeout });
      await page.waitForTimeout(300);
    }
  });

  // 3. Add dummy person actor
  await runSeedStep('add-person-actor', async () => {
    if (await openAddMenuAndPick('人物・法人を登録')) {
      await page
        .locator('input[aria-label="氏名・法人名"]')
        .fill(SYNTHETIC_DEMO_DATA.dummyPersonRealName, { timeout: stepTimeout });
      await page
        .locator('input[aria-label="ライブ仮名表示名"]')
        .fill(SYNTHETIC_DEMO_DATA.dummyPersonAlias, { timeout: stepTimeout });
      await page
        .locator('input[aria-label="立場ニュートラル役割"]')
        .fill('賃借人（合成デモ）', { timeout: stepTimeout });
      await page
        .getByRole('button', { name: '人物・法人を登録してマップへ配置' })
        .click({ timeout: stepTimeout });
      await page.waitForTimeout(300);
    }
  });

  // 4. Add dummy org actor
  await runSeedStep('add-org-actor', async () => {
    if (await openAddMenuAndPick('人物・法人を登録')) {
      await page
        .locator('input[aria-label="氏名・法人名"]')
        .fill(SYNTHETIC_DEMO_DATA.dummyOrgRealName, { timeout: stepTimeout });
      await page
        .locator('input[aria-label="ライブ仮名表示名"]')
        .fill(SYNTHETIC_DEMO_DATA.dummyOrgAlias, { timeout: stepTimeout });
      await page
        .locator('input[aria-label="立場ニュートラル役割"]')
        .fill('管理会社（合成デモ）', { timeout: stepTimeout });
      await page
        .getByRole('button', { name: '人物・法人を登録してマップへ配置' })
        .click({ timeout: stepTimeout });
      await page.waitForTimeout(300);
    }
  });

  // 5. Add synthetic claim
  await runSeedStep('add-claim', async () => {
    if (await openAddMenuAndPick('主張・争点を起票')) {
      const titleInput = page.locator('input[aria-label="主張タイトル"]').first();
      if (await titleInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await titleInput.fill(SYNTHETIC_DEMO_DATA.claimTitle, { timeout: stepTimeout });
      }
      const detailArea = page.locator('textarea[aria-label="主張の具体的な要旨"]').first();
      if (await detailArea.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await detailArea.fill(SYNTHETIC_DEMO_DATA.claimDetail, { timeout: stepTimeout });
      }
      const submitClaim = page
        .getByRole('button', { name: '主張を起票してマップへ配置' })
        .first();
      if (await submitClaim.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await submitClaim.click({ timeout: stepTimeout });
        await page.waitForTimeout(300);
      }
    }
  });

  // 6. Add synthetic integer-yen financial transaction
  await runSeedStep('add-transaction', async () => {
    if (await openAddMenuAndPick('金銭取引を記録')) {
      const amountInput = page.locator('input[aria-label="金額"]').first();
      if (await amountInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await amountInput.fill(SYNTHETIC_DEMO_DATA.transactionAmountYen, {
          timeout: stepTimeout,
        });
      }
      const memoInput = page.locator('input[aria-label="取引内容メモ"]').first();
      if (await memoInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await memoInput.fill(SYNTHETIC_DEMO_DATA.transactionMemo, { timeout: stepTimeout });
      }
      const submitTx = page
        .getByRole('button', { name: '金銭取引を記録してマップへ配置' })
        .first();
      if (await submitTx.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await submitTx.click({ timeout: stepTimeout });
        await page.waitForTimeout(300);
      }
    }
  });

  // 7. Register 2 synthetic pseudonym rules in cross-pseudonyms
  await runSeedStep('add-pseudonyms', async () => {
    await navigateUnifiedView(page, '仮名ルール横断管理');
    const realInput = page.locator('#ps-real');
    const aliasInput = page.locator('#ps-alias');
    const addRuleBtn = page.getByRole('button', { name: 'ルール追加' });

    if (await realInput.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await realInput.fill(SYNTHETIC_DEMO_DATA.dummyPersonRealName, { timeout: stepTimeout });
      await aliasInput.fill(SYNTHETIC_DEMO_DATA.dummyPersonAlias, { timeout: stepTimeout });
      await addRuleBtn.click({ timeout: stepTimeout });
      await page.waitForTimeout(250);

      await realInput.fill(SYNTHETIC_DEMO_DATA.dummyOrgRealName, { timeout: stepTimeout });
      await aliasInput.fill(SYNTHETIC_DEMO_DATA.dummyOrgAlias, { timeout: stepTimeout });
      await addRuleBtn.click({ timeout: stepTimeout });
      await page.waitForTimeout(250);
    }
  });

  // Return to NodeGraphView as clean baseline
  await runSeedStep('return-node-graph', async () => {
    await navigateUnifiedView(page, 'ノードキャンバス');
  });
}

/**
 * Configure theme ('light' | 'dark') and font size ('sm' | 'md' | 'lg') inside unlocked AppShell settings popover.
 */
export async function setWorkspaceDisplaySettings(
  page: Page,
  targetTheme: 'light' | 'dark',
  targetFontSize: 'sm' | 'md' | 'lg',
): Promise<void> {
  const settingsBtn = page.getByRole('button', { name: '表示・環境設定を開く' }).first();
  await settingsBtn.click();
  await page.waitForTimeout(150);

  const fontLabel =
    targetFontSize === 'sm' ? '小 (14px)' : targetFontSize === 'lg' ? '大 (19px)' : '中 (16px)';
  const fontTab = page.getByRole('tab', { name: fontLabel }).first();
  if (await fontTab.isVisible().catch(() => false)) {
    await fontTab.click();
    await page.waitForTimeout(120);
  }

  const currentlyDark = await page.evaluate(() =>
    document.documentElement.classList.contains('dark'),
  );
  if ((targetTheme === 'dark' && !currentlyDark) || (targetTheme === 'light' && currentlyDark)) {
    const themeBtn = page
      .getByRole('button', { name: targetTheme === 'dark' ? 'ダークへ切替' : 'ライトへ切替' })
      .first();
    if (await themeBtn.isVisible().catch(() => false)) {
      await themeBtn.click();
      await page.waitForTimeout(250);
    }
  }

  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}
