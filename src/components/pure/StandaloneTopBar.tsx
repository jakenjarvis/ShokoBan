/**
 * 純粋 UI 部品 U-28: StandaloneTopBar (Rev.1)
 * 参照IF定義書: docs/interfaces/U28-standalone-top-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-189, REQ-190
 */
import { Check, Moon, Sun } from 'lucide-react';
import { type JSX, useState } from 'react';
import { DISPLAY_FONT_SIZE_CATALOG } from '../../domain/config/vaultConfigPolicy.contract';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiIconButton } from '../primitives/UiButton';
import { UiPopoverPanel } from '../primitives/UiDropdownMenu';
import type { StandaloneTopBarProps } from './standaloneTopBar.contract';

export function StandaloneTopBar({
  brandTitleFull,
  brandTitleCompact,
  brandIconSrc,
  brandIconAlt,
  onBrandClick,
  sectionLabel,
  darkMode,
  fontSize,
  onToggleDarkMode,
  onChangeFontSize,
  secondaryAction,
  primaryAction,
  testIdPrefix,
}: StandaloneTopBarProps): JSX.Element {
  const [fontSizePopoverOpen, setFontSizePopoverOpen] = useState(false);

  const resolvedCompactTitle =
    brandTitleCompact.trim().length > 0 ? brandTitleCompact : brandTitleFull;
  const resolvedSectionLabel =
    typeof sectionLabel === 'string' && sectionLabel.trim().length > 0 ? sectionLabel.trim() : null;

  const themeToggleLabel = darkMode ? 'ライトモードに切替' : 'ダークモードに切替';

  const brandContent = (
    <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
      <img
        src={brandIconSrc}
        alt={brandIconAlt}
        className="h-6 w-6 shrink-0 rounded-md sm:h-7 sm:w-7"
      />
      <span className="shrink-0 whitespace-nowrap text-[0.875rem] font-bold tracking-tight text-slate-900 sm:hidden dark:text-slate-100">
        {resolvedCompactTitle}
      </span>
      <span className="hidden min-w-0 truncate text-base font-bold tracking-tight text-slate-900 sm:inline dark:text-slate-100">
        {brandTitleFull}
      </span>
    </span>
  );

  return (
    <header
      data-testid={testIdPrefix}
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav }}
      className="sticky top-0 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-1 px-2 py-1.5 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          {onBrandClick ? (
            <UiButton
              variant="ghost"
              size="sm"
              onClick={onBrandClick}
              ariaLabel={brandTitleFull}
              testId={`${testIdPrefix}-brand`}
              className="min-h-[44px] min-w-0 max-w-full justify-start px-1 sm:px-2"
            >
              {brandContent}
            </UiButton>
          ) : (
            <div
              data-testid={`${testIdPrefix}-brand`}
              className="flex min-h-[44px] min-w-0 items-center px-1"
            >
              {brandContent}
            </div>
          )}

          {resolvedSectionLabel ? (
            <span
              data-testid={`${testIdPrefix}-section-label`}
              className="hidden min-w-0 truncate border-l border-slate-200 pl-2 text-xs font-medium text-slate-600 md:inline dark:border-slate-700 dark:text-slate-300"
            >
              {resolvedSectionLabel}
            </span>
          ) : null}
        </div>

        <nav aria-label="画面共通操作" className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={
              darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
              )
            }
            ariaLabel={themeToggleLabel}
            title={themeToggleLabel}
            onClick={onToggleDarkMode}
            testId={`${testIdPrefix}-theme-toggle`}
            className="min-h-[44px] min-w-[44px]"
          />

          <UiPopoverPanel
            open={fontSizePopoverOpen}
            onOpenChange={setFontSizePopoverOpen}
            panelTitle="文字サイズ"
            placement="bottom-end"
            layer="foreground"
            panelWidthClassName="w-56 max-w-[calc(100vw-1.5rem)]"
            panelTestId={`${testIdPrefix}-font-size-popover`}
            trigger={
              <UiButton
                variant="ghost"
                size="sm"
                active={fontSizePopoverOpen}
                onClick={() => setFontSizePopoverOpen((prev) => !prev)}
                ariaLabel="文字サイズを変更"
                ariaExpanded={fontSizePopoverOpen}
                ariaHaspopup="dialog"
                title="文字サイズを変更"
                testId={`${testIdPrefix}-font-size-trigger`}
                className="min-h-[44px] min-w-[44px] whitespace-nowrap px-2 font-semibold"
              >
                Aa
              </UiButton>
            }
          >
            <div className="flex flex-col gap-1">
              {DISPLAY_FONT_SIZE_CATALOG.map((option) => {
                const isSelected = fontSize === option.key;
                return (
                  <UiButton
                    key={option.key}
                    variant={isSelected ? 'primary' : 'ghost'}
                    size="sm"
                    fullWidth
                    active={isSelected}
                    ariaLabel={`文字サイズを${option.label}に変更`}
                    testId={`${testIdPrefix}-font-size-option-${option.key}`}
                    trailingIcon={
                      isSelected ? <Check className="h-4 w-4" aria-hidden="true" /> : undefined
                    }
                    onClick={() => {
                      onChangeFontSize(option.key);
                      setFontSizePopoverOpen(false);
                    }}
                    className="min-h-[44px] justify-between whitespace-nowrap"
                  >
                    {option.label}
                  </UiButton>
                );
              })}
            </div>
          </UiPopoverPanel>

          {secondaryAction ? (
            <UiButton
              variant="ghost"
              size="sm"
              onClick={secondaryAction.onClick}
              leadingIcon={
                secondaryAction.icon ? (
                  <span className="hidden sm:inline-flex shrink-0" aria-hidden="true">
                    {secondaryAction.icon}
                  </span>
                ) : undefined
              }
              ariaLabel={secondaryAction.ariaLabel}
              testId={`${testIdPrefix}-secondary-action`}
              className="min-h-[44px] min-w-[44px] whitespace-nowrap px-1.5 text-[0.8125rem] sm:px-3 sm:text-sm"
            >
              <span className="sm:hidden">{secondaryAction.compactLabel}</span>
              <span className="hidden sm:inline">{secondaryAction.label}</span>
            </UiButton>
          ) : null}

          {primaryAction ? (
            <UiButton
              variant="primary"
              size="sm"
              onClick={primaryAction.onClick}
              leadingIcon={primaryAction.icon ?? undefined}
              ariaLabel={primaryAction.ariaLabel}
              testId={`${testIdPrefix}-primary-action`}
              className="min-h-[44px] min-w-[44px] whitespace-nowrap px-2 text-[0.8125rem] sm:px-3.5 sm:text-sm"
            >
              <span className="sm:hidden">{primaryAction.compactLabel}</span>
              <span className="hidden sm:inline">{primaryAction.label}</span>
            </UiButton>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
