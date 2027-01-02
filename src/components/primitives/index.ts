/**
 * 共通基礎 UI コンポーネント層（src/components/primitives/）バレルエクスポート
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
export { UiBadge, UiSvgClippedText, truncateSvgTextToWidth } from './UiBadgeAndSvgText';
export type {
  TruncateSvgTextToWidthFn,
  UiBadgeProps,
  UiBadgeTone,
  UiSvgClippedTextProps,
} from './uiBadgeAndSvgText.contract';
export { UiButton, UiIconButton } from './UiButton';
export type {
  UiButtonProps,
  UiButtonSize,
  UiButtonVariant,
  UiIconButtonProps,
} from './uiButton.contract';
export { UiCommandBar } from './UiCommandBar';
export type { UiCommandBarProps } from './uiCommandBar.contract';
export { UiDropdownMenu, UiPopoverPanel } from './UiDropdownMenu';
export type {
  UiDropdownMenuItem,
  UiDropdownMenuProps,
  UiPopoverLayer,
  UiPopoverPanelProps,
  UiPopoverPlacement,
} from './uiDropdownMenu.contract';
export { UiEmptyState, UiHelpPopover, UiNoticeBanner } from './UiFeedbackPrimitives';
export type {
  UiEmptyStateAction,
  UiEmptyStateProps,
  UiHelpPopoverItem,
  UiHelpPopoverProps,
  UiNoticeBannerProps,
} from './uiFeedbackPrimitives.contract';
export {
  UiSelect,
  UiTextArea,
  UiTextField,
  UiToggle,
  resolveCatalogSelectValue,
} from './UiFormControls';
export type {
  UiSelectOptionGroup,
  UiSelectProps,
  UiTextAreaProps,
  UiTextFieldProps,
  UiToggleProps,
} from './uiFormControls.contract';
export { UiGlobalMessageDock } from './UiGlobalMessageDock';
export type {
  UiGlobalMessageDockMode,
  UiGlobalMessageDockProps,
  UiGlobalMessageItem,
  UiGlobalMessageTone,
} from './uiGlobalMessageDock.contract';
export { UiDrawerPanel, UiModalDialog } from './UiOverlayContainers';
export type {
  UiDrawerLayer,
  UiDrawerPanelProps,
  UiDrawerSide,
  UiModalDialogProps,
  UiModalSize,
} from './uiOverlayContainers.contract';
export { UiSegmentedTabs, resolveNextSegmentedTabValue } from './UiSegmentedTabs';
export type {
  UiSegmentedTabOption,
  UiSegmentedTabsAppearance,
  UiSegmentedTabsProps,
} from './uiSegmentedTabs.contract';
export { UiSheetTabBar, resolveSheetTabDropDecision } from './UiSheetTabBar';
export type {
  SheetTabDropDecision,
  SheetTabDropInput,
  SheetTabZone,
} from './UiSheetTabBar';
export type { UiSheetTabBarProps } from './uiSheetTabBar.contract';
export { UiListRow, UiSurfaceCard } from './UiSurfaceCard';
export type {
  UiListRowProps,
  UiSurfaceCardPadding,
  UiSurfaceCardProps,
} from './uiSurfaceCard.contract';
