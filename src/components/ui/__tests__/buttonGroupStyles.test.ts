/**
 * Phase 5 (Red) テスト: buttonGroupStyles 非ボタン視覚分離 (REQ-096)
 * SSOT: docs/interfaces/D33-workspace-flow-and-window-policy.md Rev.9 / docs/TEST_DESIGN.md §27.1.4 (UI-C01)
 */
import { describe, expect, it } from 'vitest';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from '../buttonGroupStyles';

describe('buttonGroupStyles (v1.3 REQ-096 non-button visual separation)', () => {
  it('[Confirmation] UI-C01: メニューは下線タブ文法、フィルタは非ボタンインライン文法、実行のみ濃紺ボタン、全クラスにゼロピル規律を適用する', () => {
    const navTrack = BUTTON_GROUP_TRACK.navSegment;
    const navActive = BUTTON_ROLE_CLASS.navSegmentItem(true);
    const navIdle = BUTTON_ROLE_CLASS.navSegmentItem(false);
    const filterActive = BUTTON_ROLE_CLASS.filterToggleItem(true);
    const filterIdle = BUTTON_ROLE_CLASS.filterToggleItem(false);
    const primary = BUTTON_ROLE_CLASS.primaryCreate;

    // Navigation menu must NOT look like a solid navy button or rounded boxed pill track
    expect(navTrack).toContain('border-b');
    expect(navTrack).not.toContain('bg-slate-100');
    expect(navActive).toContain('border-b-2');
    expect(navActive).not.toContain('bg-[#1E3A5F]');
    expect(navIdle).toContain('border-b-2');
    expect(navIdle).not.toContain('bg-[#1E3A5F]');

    // Filter toggles must use inline low-chrome strip grammar, not filled dark button boxes
    expect(filterActive).not.toContain('bg-slate-800');
    expect(filterActive).not.toContain('bg-[#1E3A5F]');
    expect(filterIdle).not.toContain('bg-[#1E3A5F]');

    // Primary create action stays solid brand navy button token
    expect(primary).toContain('bg-brand');

    // Zero-pill & no border-l-4 across all style strings
    const allClasses = [
      ...Object.values(BUTTON_GROUP_TRACK),
      BUTTON_ROLE_CLASS.navSegmentItem(true),
      BUTTON_ROLE_CLASS.navSegmentItem(false),
      BUTTON_ROLE_CLASS.primaryCreate,
      BUTTON_ROLE_CLASS.workbenchLaunch,
      BUTTON_ROLE_CLASS.panelToggleItem(true),
      BUTTON_ROLE_CLASS.panelToggleItem(false),
      BUTTON_ROLE_CLASS.filterToggleItem(true),
      BUTTON_ROLE_CLASS.filterToggleItem(false),
      BUTTON_ROLE_CLASS.exportUtility,
      BUTTON_ROLE_CLASS.quietUtility,
      BUTTON_ROLE_CLASS.privacyToggle(true),
      BUTTON_ROLE_CLASS.privacyToggle(false),
      BUTTON_ROLE_CLASS.dangerAction,
    ];
    for (const cls of allClasses) {
      expect(cls).not.toContain('rounded-full');
      expect(cls).not.toContain('border-l-4');
    }
  });
});
