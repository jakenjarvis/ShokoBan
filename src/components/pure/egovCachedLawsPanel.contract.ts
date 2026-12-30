/**
 * IF契約 U-10: EgovCachedLawsPanel (Rev.2)
 * 参照IF定義書: docs/interfaces/U10-egov-cached-laws-panel.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-152, REQ-155, REQ-156
 *
 * 金庫外・独立グローバル IndexedDB ストアに保存された e-Gov 法令応答全 4 種
 * （AI 相談・手動検索・全ワークスペース共通再利用、E2EE 金庫・同期・バックアップ対象外）の
 * 閲覧・絞り込み・鮮度/期限切れ確認・最新化・ワンクリック LAW- ノード登録・削除を担う純粋 UI 部品契約。
 * 層隔離規律により `src/adapters/*` への直接インポートを一切持たない。
 */
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

export type EgovCachedLawKind = 'title-search' | 'keyword-search' | 'law-data' | 'law-revisions';

export interface EgovCachedSearchHitChoice {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
}

export interface EgovCachedLawItemView {
  readonly cacheKey: string;
  readonly kind: EgovCachedLawKind;
  readonly kindLabel: string;
  readonly title: string;
  readonly querySummary: string;
  readonly lawId?: string;
  readonly lawNum?: string;
  readonly snippet: string;
  readonly fetchedAtLabel: string;
  readonly expiresAtLabel: string;
  readonly isExpired: boolean;
  readonly isStaleFallback?: boolean;
  /** `law-data` は 1 クリック直接登録可。検索キャッシュは `searchHitChoices` から法令選択→取得→登録可 */
  readonly canPinDirectly: boolean;
  readonly searchHitChoices?: readonly EgovCachedSearchHitChoice[];
}

export interface EgovCachedLawsPanelProps {
  readonly items: readonly EgovCachedLawItemView[];
  readonly kindOptions: readonly CatalogOption<EgovCachedLawKind>[];
  readonly selectedKind: EgovCachedLawKind | 'all';
  readonly searchQuery: string;
  readonly isLoading: boolean;
  readonly statusMessage: string | null;
  readonly onSelectKind: (kind: EgovCachedLawKind | 'all') => void;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onInspectItem: (cacheKey: string) => void;
  readonly onPinToCaseAsLawNode: (cacheKey: string) => void | Promise<void>;
  readonly onPinSearchHitAsLawNode?: (lawId: string) => void | Promise<void>;
  readonly onRefreshItem: (cacheKey: string) => void | Promise<void>;
  readonly onDeleteItem: (cacheKey: string) => void | Promise<void>;
  readonly onClearAllCache: () => void | Promise<void>;
}
