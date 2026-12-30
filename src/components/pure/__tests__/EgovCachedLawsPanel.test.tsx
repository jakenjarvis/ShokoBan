/**
 * U-10 EgovCachedLawsPanel 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U10-C01, U10-F01（REQ-152, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EGOV_CACHE_KIND_CATALOG } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { EgovCachedLawsPanel } from '../EgovCachedLawsPanel';

describe('U-10 EgovCachedLawsPanel (REQ-152, REQ-156)', () => {
  it('U10-C01: 金庫外グローバルe-Govキャッシュ4種・鮮度表示・登録/削除/全消去導線を描画する', () => {
    const html = renderToStaticMarkup(
      <EgovCachedLawsPanel
        items={[
          {
            cacheKey: 'law-data:129AC0000000089',
            kind: 'law-data',
            kindLabel: '法令本文・条文',
            title: '民法',
            querySummary: '129AC0000000089',
            lawId: '129AC0000000089',
            lawNum: '明治二十九年法律第八十九号',
            snippet: '賃貸人は、賃貸物の使用及び収益に必要な修繕をする義務を負う。',
            fetchedAtLabel: '2026-12-01',
            expiresAtLabel: '2027-03-01',
            isExpired: false,
            canPinDirectly: true,
          },
          {
            cacheKey: 'title-search:民法:10',
            kind: 'title-search',
            kindLabel: '法令名検索',
            title: '民法 検索結果',
            querySummary: '民法',
            snippet: '3件一致',
            fetchedAtLabel: '2026-10-01',
            expiresAtLabel: '2026-11-01',
            isExpired: true,
            isStaleFallback: true,
            canPinDirectly: false,
            searchHitChoices: [
              { lawId: '129AC0000000089', lawTitle: '民法', lawNum: '明治二十九年法律第八十九号' },
            ],
          },
        ]}
        kindOptions={EGOV_CACHE_KIND_CATALOG}
        selectedKind="all"
        searchQuery=""
        isLoading={false}
        statusMessage={null}
        onSelectKind={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onInspectItem={vi.fn()}
        onPinToCaseAsLawNode={vi.fn()}
        onPinSearchHitAsLawNode={vi.fn()}
        onRefreshItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onClearAllCache={vi.fn()}
      />,
    );

    expect(html).toContain('民法');
    expect(html).toContain('公開情報');
    expect(html).toContain('期限切れ');
    expect(html).toContain('全消去');
    expect(html).toContain('LAW-');
    expect(html).not.toContain('rounded-full');
  });

  it('U10-F01: キャッシュ0件状態・読み込み中状態でも安全に描画される', () => {
    const html = renderToStaticMarkup(
      <EgovCachedLawsPanel
        items={[]}
        kindOptions={EGOV_CACHE_KIND_CATALOG}
        selectedKind="all"
        searchQuery=""
        isLoading={true}
        statusMessage="読み込み中..."
        onSelectKind={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onInspectItem={vi.fn()}
        onPinToCaseAsLawNode={vi.fn()}
        onRefreshItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onClearAllCache={vi.fn()}
      />,
    );
    expect(html).toContain('読み込み中...');
  });
});
