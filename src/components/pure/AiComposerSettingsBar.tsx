/**
 * 実装: U-13 AiComposerSettingsBar & AiComposerResizeHandle
 * 参照IF定義書: docs/interfaces/U13-ai-composer-settings-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */

import { Settings2 } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  UiButton,
  UiIconButton,
  UiNoticeBanner,
  UiPopoverPanel,
  UiSelect,
  UiToggle,
} from '../primitives';
import type {
  AiComposerResizeHandleProps,
  AiComposerSettingsBarProps,
} from './aiComposerSettingsBar.contract';

function clampHeight(next: number, minHeightPx: number, maxHeightPx: number): number {
  if (!Number.isFinite(next)) return minHeightPx;
  return Math.min(maxHeightPx, Math.max(minHeightPx, Math.round(next)));
}

export function AiComposerSettingsBar({
  profiles,
  selectedProfileId,
  isCloudProfile,
  pseudonymizeBeforeSend,
  autoApplyProposals,
  disabled = false,
  onSelectProfile,
  onOpenAiSettings,
  onChangePseudonymize,
  onChangeAutoApply,
}: AiComposerSettingsBarProps) {
  const [confirmPlaintextOpen, setConfirmPlaintextOpen] = useState(false);
  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;

  const handlePseudonymizeChange = (nextChecked: boolean) => {
    if (isCloudProfile) return;
    if (!nextChecked) {
      setConfirmPlaintextOpen(true);
      return;
    }
    setConfirmPlaintextOpen(false);
    onChangePseudonymize(true);
  };

  const profileSelectOptions = profiles.map((profile) => ({
    value: profile.id,
    label: `${profile.label} (${profile.model}・${profile.isLocal ? 'ローカル' : 'クラウド'})`,
  }));

  return (
    <div
      data-testid="ai-composer-settings-bar"
      className="relative flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-2 py-1 text-xs dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {selectedProfile ? (
          <>
            <UiSelect
              ariaLabel="AIモデルプロファイル"
              value={selectedProfile.id}
              options={profileSelectOptions}
              disabled={disabled}
              onChange={onSelectProfile}
              className="max-w-[240px]"
            />
            <UiIconButton
              variant="ghost"
              size="sm"
              icon={<Settings2 className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="AIプロファイル設定を開く"
              onClick={onOpenAiSettings}
            />
          </>
        ) : (
          <UiButton
            variant="secondary"
            size="sm"
            leadingIcon={<Settings2 className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onOpenAiSettings}
          >
            AI未設定（設定を開く）
          </UiButton>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <UiPopoverPanel
          open={confirmPlaintextOpen && !isCloudProfile}
          onOpenChange={setConfirmPlaintextOpen}
          panelTitle="仮名化解除の確認"
          placement="top-end"
          layer="middle"
          panelWidthClassName="w-72 max-w-[calc(100vw-2rem)]"
          trigger={
            <UiToggle
              variant="checkbox"
              checked={isCloudProfile ? true : pseudonymizeBeforeSend}
              disabled={disabled || isCloudProfile}
              onChange={handlePseudonymizeChange}
              label={isCloudProfile ? '仮名化固定' : '仮名化'}
            />
          }
        >
          <div className="space-y-2.5">
            <UiNoticeBanner
              tone="warn"
              message="ローカルLLMへ仮名化なしで実名を送信します。端末内ローカルサーバー宛てであることを確認してください。"
            />
            <div className="flex justify-end gap-1.5">
              <UiButton
                variant="secondary"
                size="sm"
                onClick={() => setConfirmPlaintextOpen(false)}
              >
                キャンセル
              </UiButton>
              <UiButton
                variant="danger"
                size="sm"
                onClick={() => {
                  setConfirmPlaintextOpen(false);
                  onChangePseudonymize(false);
                }}
              >
                仮名化OFFにする
              </UiButton>
            </div>
          </div>
        </UiPopoverPanel>

        <UiToggle
          variant="checkbox"
          checked={autoApplyProposals}
          disabled={disabled}
          onChange={onChangeAutoApply}
          label="自動反映"
        />
      </div>
    </div>
  );
}

export function AiComposerResizeHandle({
  heightPx,
  minHeightPx,
  maxHeightPx,
  onResizeHeight,
  onResetHeight,
}: AiComposerResizeHandleProps) {
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLHRElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStateRef.current = { startY: e.clientY, startHeight: heightPx };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLHRElement>) => {
    const state = dragStateRef.current;
    if (!state) return;
    const deltaUp = state.startY - e.clientY;
    onResizeHeight(clampHeight(state.startHeight + deltaUp, minHeightPx, maxHeightPx));
  };

  const handlePointerEnd = () => {
    dragStateRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLHRElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      onResizeHeight(clampHeight(heightPx + 24, minHeightPx, maxHeightPx));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onResizeHeight(clampHeight(heightPx - 24, minHeightPx, maxHeightPx));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onResizeHeight(minHeightPx);
    } else if (e.key === 'End') {
      e.preventDefault();
      onResizeHeight(maxHeightPx);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onResetHeight();
    }
  };

  return (
    <hr
      // biome-ignore lint/a11y/noRedundantRoles: explicit role="separator" is required by U-13 ARIA contract
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label="入力欄の高さを調整（上下キー・ドラッグ、ダブルクリックで初期値）"
      aria-valuenow={heightPx}
      aria-valuemin={minHeightPx}
      aria-valuemax={maxHeightPx}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onDoubleClick={onResetHeight}
      onKeyDown={handleKeyDown}
      className="group m-0 flex h-3 w-full cursor-ns-resize touch-none items-center justify-center border-0 bg-transparent before:block before:h-1 before:w-10 before:rounded before:bg-slate-300 before:transition-colors before:content-[''] hover:bg-indigo-50/70 hover:before:bg-indigo-500 focus:outline-none focus-visible:bg-indigo-100/70 dark:before:bg-slate-600 dark:hover:bg-indigo-950/40"
    />
  );
}
